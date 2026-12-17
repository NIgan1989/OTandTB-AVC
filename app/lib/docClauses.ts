// Пункты инструкций в базе данных: чтение из загруженных файлов, подбор к нарушению,
// привязка к предписанию. Сам разбор текста лежит в clauses.ts.
import { clauseRef, fileText, rankClauses, splitClauses } from "./clauses";
import { q, tx, type Q } from "./db";
import { readUpload } from "./storage";

export interface DocClause {
  id: number;
  docId: number;
  num: string;
  text: string;
  heading: boolean;
}

export interface ClauseHit {
  id: number;
  docId: number;
  code: string;
  title: string;
  edition: string;
  num: string;
  text: string;
  ref: string;
}

export interface ItemClause {
  docId: number;
  num: string;
  text: string;
  ref: string;
  docTitle: string;
  docEdition: string;
  /** Пункт есть в действующей редакции документа (для ссылки на него). */
  current: boolean;
}

/**
 * Записывает текст документа и заново собирает его пункты. Замена идёт в одной транзакции
 * под блокировкой строки документа, поэтому два одновременных запроса не задвоят пункты,
 * а подбор не увидит список наполовину. С `onlyUnread` документ, который уже успел
 * прочитать другой запрос, не трогается.
 */
export async function setDocText(docId: number, text: string, onlyUnread = false): Promise<number> {
  const list = splitClauses(text);
  return tx(async (tq) => {
    const [row] = await tq<{ text_state: string }>("SELECT text_state FROM doc WHERE id = ? FOR UPDATE", [docId]);
    if (!row || (onlyUnread && row.text_state !== "")) return 0;
    await tq("DELETE FROM doc_clause WHERE doc_id = ?", [docId]);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      await tq("INSERT INTO doc_clause (doc_id, pos, num, text, heading) VALUES (?,?,?,?,?)", [docId, i, c.num, c.text, c.heading ? 1 : 0]);
    }
    await tq("UPDATE doc SET body = ?, text_state = ? WHERE id = ?", [text, list.length ? "ok" : "none", docId]);
    return list.length;
  });
}

/** Текст из файла документа (PDF или Word). */
export async function readDocText(fileId: string | null, mime: string | null): Promise<string> {
  if (!fileId || !mime) return "";
  const data = await readUpload(fileId);
  return data ? fileText(data, mime) : "";
}

/**
 * Документы, загруженные до появления пунктов или только что, читаются один раз.
 * Вызывается перед подбором и на странице документа, поэтому база заполняется сама.
 */
export async function ensureDocTexts(limit = 5, docId?: number) {
  const rows = await q<{ id: number; file_id: string | null; file_mime: string | null }>(
    `SELECT id, file_id, file_mime FROM doc WHERE text_state = '' AND archived = 0 ${docId ? "AND id = ?" : ""} ORDER BY id LIMIT ?`,
    docId ? [docId, limit] : [limit]
  );
  for (const r of rows) {
    const text = await readDocText(r.file_id, r.file_mime);
    // Повторно не читаем, даже если текста нет: такой документ инженер дополнит вручную.
    if (text.trim()) await setDocText(r.id, text, true);
    else await q("UPDATE doc SET text_state = 'none' WHERE id = ? AND text_state = ''", [r.id]);
  }
}

export async function listDocClauses(docId: number): Promise<DocClause[]> {
  const rows = await q("SELECT * FROM doc_clause WHERE doc_id = ? ORDER BY pos", [docId]);
  return rows.map((r) => ({
    id: r.id as number,
    docId: r.doc_id as number,
    num: r.num as string,
    text: r.text as string,
    heading: !!r.heading,
  }));
}

const HIT_SQL = `
  SELECT c.id, c.doc_id, c.num, c.text, d.code, d.title, d.edition
  FROM doc_clause c JOIN doc d ON d.id = c.doc_id
  WHERE d.archived = 0 AND c.heading = 0`;

const toHit = (r: Record<string, unknown>): ClauseHit => ({
  id: r.id as number,
  docId: r.doc_id as number,
  code: r.code as string,
  title: r.title as string,
  edition: r.edition as string,
  num: r.num as string,
  text: r.text as string,
  ref: clauseRef(r.code as string, r.title as string, r.num as string),
});

/** Пункты действующих инструкций, подходящие к описанию нарушения или к запросу поиска. */
export async function suggestClauses(query: string, limit = 6): Promise<ClauseHit[]> {
  if (!query.trim()) return [];
  await ensureDocTexts();
  const hits = (await q(HIT_SQL)).map(toHit);
  // Один и тот же пункт из двух загруженных копий документа показываем один раз.
  const seen = new Set<string>();
  return rankClauses(query, hits, limit * 2)
    .map((h) => h.clause)
    .filter((h) => !seen.has(h.ref) && !!seen.add(h.ref))
    .slice(0, limit);
}

/** Есть ли в базе хоть один пункт: иначе подбор не показывается. */
export async function hasClauses(): Promise<boolean> {
  await ensureDocTexts();
  const [r] = await q<{ n: number }>(`SELECT COUNT(*)::int AS n FROM (${HIT_SQL} LIMIT 1) x`);
  return (r?.n ?? 0) > 0;
}

export async function getClauseHits(ids: number[]): Promise<ClauseHit[]> {
  const clean = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 10);
  if (clean.length === 0) return [];
  const rows = await q(`${HIT_SQL} AND c.id IN (${clean.map(() => "?").join(",")})`, clean);
  const byId = new Map(rows.map((r) => [r.id as number, toHit(r)]));
  return clean.map((id) => byId.get(id)).filter((h): h is ClauseHit => !!h);
}

/**
 * Привязывает выбранные пункты к предписанию. Текст пункта и редакция сохраняются как есть,
 * чтобы предписание не менялось, когда инструкцию заменят новой редакцией.
 */
export async function attachClauses(tq: Q, itemId: number, hits: ClauseHit[]) {
  await tq("DELETE FROM item_clause WHERE item_id = ?", [itemId]);
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    await tq(
      "INSERT INTO item_clause (item_id, pos, doc_id, num, text, ref, doc_title, doc_edition) VALUES (?,?,?,?,?,?,?,?)",
      [itemId, i, h.docId, h.num, h.text, h.ref, h.title, h.edition]
    );
  }
}

export async function listItemClauses(itemId: number): Promise<ItemClause[]> {
  const rows = await q(
    `SELECT ic.*, EXISTS (SELECT 1 FROM doc_clause c WHERE c.doc_id = ic.doc_id AND c.num = ic.num) AS current
     FROM item_clause ic WHERE ic.item_id = ? ORDER BY ic.pos`,
    [itemId]
  );
  return rows.map((r) => ({
    docId: r.doc_id as number,
    num: r.num as string,
    text: r.text as string,
    ref: r.ref as string,
    docTitle: r.doc_title as string,
    docEdition: r.doc_edition as string,
    current: !!r.current,
  }));
}

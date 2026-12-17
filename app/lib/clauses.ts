// Пункты инструкций: текст документа читается из файла (PDF или Word), делится на пункты
// по нумерации «3.2.», «3.2.1», «5.», а затем пункты подбираются к описанию нарушения.
// Модуль не зависит от базы данных, поэтому его легко проверять отдельно.
import zlib from "node:zlib";
import { stems } from "./stems.ts";

export interface ParsedClause {
  num: string;
  text: string;
  /** Заголовок раздела («3. Требования безопасности во время работы»): в подборе не участвует. */
  heading: boolean;
}

const MAX_CLAUSE = 3000;
const MAX_CLAUSES = 3000;

// Начало пункта: «3.2.», «3.2», «3.2.1.», «5.». Одно число без точки («12 человек») пунктом не считается.
const CLAUSE_START = /^\s*(\d{1,2}(?:\.\d{1,3}){0,4})(\.?)\s+(\S.*)$/;

/** Делит текст инструкции на пункты. Строки без номера дописываются к предыдущему пункту. */
export function splitClauses(text: string): ParsedClause[] {
  const out: ParsedClause[] = [];
  let cur: { num: string; lines: string[] } | null = null;
  const flush = () => {
    if (!cur) return;
    const body = cur.lines.join(" ").replace(/\s+/g, " ").trim();
    if (body) {
      const nested = cur.num.includes(".");
      const heading = !nested && body.length < 100 && !/[.;:!?)]$/.test(body) && !body.includes(":");
      out.push({ num: cur.num, text: body.slice(0, MAX_CLAUSE), heading });
    }
    cur = null;
  };
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.replace(/\u00a0/g, " ").trim();
    if (!line) continue;
    const m = CLAUSE_START.exec(line);
    // «3.2» без точки после номера признаём пунктом, «5» без точки нет.
    if (m && (m[1].includes(".") || m[2] === ".") && !/^(0?[1-9]|[12]\d|3[01])\.(0?[1-9]|1[0-2])\.(19|20)\d{2}(?!\d)/.test(line)) {
      flush();
      cur = { num: m[1], lines: [m[3]] };
    } else if (cur) {
      cur.lines.push(line);
    }
    if (out.length >= MAX_CLAUSES) break;
  }
  flush();
  // Один и тот же номер может встретиться дважды (например, в оглавлении): оставляем более длинный текст.
  const seen = new Map<string, number>();
  const res: ParsedClause[] = [];
  for (const c of out) {
    const at = seen.get(c.num);
    if (at === undefined) {
      seen.set(c.num, res.length);
      res.push(c);
    } else if (c.text.length > res[at].text.length) {
      res[at] = c;
    }
  }
  return res;
}

// ---------- Чтение текста из файлов ----------

/** Текст PDF по строкам. Для сканов без текстового слоя вернёт пустую строку. */
export async function pdfText(data: Buffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(data),
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  const doc = await task.promise;
  const lines: string[] = [];
  try {
    for (let p = 1; p <= Math.min(doc.numPages, 300); p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      let line = "";
      let lastY: number | null = null;
      for (const it of tc.items) {
        if (!("str" in it)) continue;
        const y = Math.round(it.transform[5]);
        if (lastY !== null && Math.abs(y - lastY) > 2 && line.trim()) {
          lines.push(line);
          line = "";
        }
        line += it.str;
        lastY = y;
        if (it.hasEOL) {
          lines.push(line);
          line = "";
          lastY = null;
        }
      }
      if (line.trim()) lines.push(line);
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  return lines.join("\n");
}

/** Один файл из zip-архива (docx устроен как zip). */
export function unzipEntry(zip: Buffer, name: string): Buffer | null {
  // Конец центрального каталога ищем с конца файла.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && p + 46 <= zip.length; n++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) return null;
    const method = zip.readUInt16LE(p + 10);
    const size = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const entry = zip.toString("utf8", p + 46, p + 46 + nameLen);
    if (entry === name) {
      const lNameLen = zip.readUInt16LE(local + 26);
      const lExtraLen = zip.readUInt16LE(local + 28);
      const start = local + 30 + lNameLen + lExtraLen;
      const raw = zip.subarray(start, start + size);
      if (method === 0) return Buffer.from(raw);
      if (method === 8) return zlib.inflateRawSync(raw);
      return null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

const xmlText = (s: string) =>
  s
    .replace(/<w:tab\/>/g, " ")
    .replace(/<w:br[^>]*\/>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

/**
 * Текст документа Word по абзацам. Автоматическая нумерация Word в тексте не хранится,
 * поэтому номера вида «3.2.» восстанавливаются по numbering.xml (только числовые списки).
 */
export function docxText(data: Buffer): string {
  const doc = unzipEntry(data, "word/document.xml")?.toString("utf8");
  if (!doc) return "";
  const numbering = unzipEntry(data, "word/numbering.xml")?.toString("utf8") ?? "";

  // abstractNumId → уровень → { формат, шаблон, начало }
  const abstract = new Map<string, Map<number, { fmt: string; text: string; start: number }>>();
  for (const a of numbering.matchAll(/<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g)) {
    const lv = new Map<number, { fmt: string; text: string; start: number }>();
    for (const l of a[2].matchAll(/<w:lvl\b[^>]*w:ilvl="(\d+)"[^>]*>([\s\S]*?)<\/w:lvl>/g)) {
      const fmt = /<w:numFmt w:val="([^"]+)"/.exec(l[2])?.[1] ?? "decimal";
      const text = /<w:lvlText w:val="([^"]*)"/.exec(l[2])?.[1] ?? "";
      const start = Number(/<w:start w:val="(\d+)"/.exec(l[2])?.[1] ?? 1);
      lv.set(Number(l[1]), { fmt, text, start });
    }
    abstract.set(a[1], lv);
  }
  // Списки с одним шаблоном продолжают общую нумерацию, как в Word, а «начать заново»
  // Word записывает как startOverride у конкретного списка (numId).
  const numToAbs = new Map<string, string>();
  const overrides = new Map<string, Map<number, number>>();
  for (const n of numbering.matchAll(/<w:num\b[^>]*w:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/g)) {
    const a = /<w:abstractNumId w:val="(\d+)"/.exec(n[2])?.[1];
    if (a) numToAbs.set(n[1], a);
    const ov = new Map<number, number>();
    for (const o of n[2].matchAll(/<w:lvlOverride\b[^>]*w:ilvl="(\d+)"[^>]*>([\s\S]*?)<\/w:lvlOverride>/g)) {
      const st = /<w:startOverride w:val="(\d+)"/.exec(o[2])?.[1];
      if (st) ov.set(Number(o[1]), Number(st));
    }
    if (ov.size) overrides.set(n[1], ov);
  }
  const started = new Set<string>();
  const counters = new Map<string, number[]>();

  const out: string[] = [];
  for (const p of doc.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    const body = p[1];
    const texts = [...body.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>/g)].map((m) => (m[1] === undefined ? " " : xmlText(m[1])));
    let line = texts.join("").trim();
    const numId = /<w:numId w:val="(\d+)"/.exec(body)?.[1];
    const ilvl = Number(/<w:ilvl w:val="(\d+)"/.exec(body)?.[1] ?? 0);
    const absId = numId ? numToAbs.get(numId) : undefined;
    const levels = absId ? abstract.get(absId) : undefined;
    if (numId && numId !== "0" && absId && levels && line) {
      let c = counters.get(absId) ?? [];
      // Первый абзац списка с «начать заново»: счётчик этого уровня начинается с указанного числа.
      if (!started.has(numId)) {
        started.add(numId);
        const ov = overrides.get(numId);
        if (ov) {
          c = c.slice(0, Math.min(...ov.keys()));
          for (const [lvl, st] of ov) if (lvl < ilvl) c[lvl] = st;
          if (ov.has(ilvl)) c[ilvl] = ov.get(ilvl)! - 1;
        }
      }
      for (let i = 0; i < ilvl; i++) if (c[i] === undefined) c[i] = (levels.get(i)?.start ?? 1);
      c[ilvl] = c[ilvl] === undefined ? (levels.get(ilvl)?.start ?? 1) : c[ilvl] + 1;
      c.length = ilvl + 1;
      counters.set(absId, c);
      const lv = levels.get(ilvl);
      if (lv && lv.fmt === "decimal" && lv.text) {
        const label = lv.text.replace(/%(\d)/g, (_, k) => String(c[Number(k) - 1] ?? 1));
        line = `${label} ${line}`;
      }
    }
    if (line) out.push(line);
  }
  return out.join("\n");
}

/** Текст файла инструкции. Для форматов, которые не читаются (сканы, Excel, старый .doc), пустая строка. */
export async function fileText(data: Buffer, mime: string): Promise<string> {
  try {
    if (mime === "application/pdf") return await pdfText(data);
    if (mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return docxText(data);
  } catch (e) {
    console.error("[clauses] не удалось прочитать файл", e);
  }
  return "";
}

// ---------- Подбор пунктов к описанию нарушения ----------

export interface ClauseForRank {
  id: number;
  text: string;
  num: string;
  code: string;
}

/**
 * Пункты, похожие на запрос. Редкие слова весят больше частых (idf), поэтому «каска»
 * важнее, чем «безопасность». Запрос «п. 3.2» или номер документа находят пункт по номеру.
 */
export function rankClauses<T extends ClauseForRank>(query: string, clauses: T[], limit = 8): { clause: T; score: number }[] {
  const qs = [...new Set(stems(query))];
  const numQ = /(\d{1,2}(?:\.\d{1,3})+)/.exec(query)?.[1];
  const low = query.toLowerCase();
  if (qs.length === 0 && !numQ) return [];
  const sets = clauses.map((c) => new Set(stems(c.text)));
  const df = new Map<string, number>();
  for (const s of sets) for (const w of qs) if (s.has(w)) df.set(w, (df.get(w) ?? 0) + 1);
  const n = clauses.length;
  const res: { clause: T; score: number }[] = [];
  clauses.forEach((c, i) => {
    let score = 0;
    let hits = 0;
    for (const w of qs) {
      if (sets[i].has(w)) {
        score += Math.log(1 + n / (df.get(w) ?? 1));
        hits++;
      }
    }
    if (hits > 0) score *= 1 + 0.15 * (hits - 1);
    const codeHit = c.code.length >= 3 && low.includes(c.code.toLowerCase());
    if (numQ && c.num === numQ) score += codeHit || qs.length === 0 ? 50 : 6;
    if (codeHit) score += 3;
    if (score > 0) res.push({ clause: c, score });
  });
  return res.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Короткая ссылка на пункт: «ИОТ-05 п. 3.2» или ««Название» п. 3.2». */
export function clauseRef(code: string, title: string, num: string): string {
  return `${code || `«${title}»`} п. ${num}`;
}

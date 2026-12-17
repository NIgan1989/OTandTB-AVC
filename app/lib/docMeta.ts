// Карточка документа из его текста: номер, название, кем утверждён, редакция, даты, раздел
// и ключевые слова. Инженер ТБ только загружает файл, а реестр заполняется сам.
// Модуль не обращается к базе и файлам, поэтому проверяется отдельно.

export interface DocMeta {
  code: string;
  title: string;
  issuer: string;
  edition: string;
  effectiveOn: string | null;
  reviewOn: string | null;
  summary: string;
  /** Вид документа по содержанию: охрана труда, пожарная или промышленная безопасность. */
  kind: "ot" | "fire" | "prom";
}

const HEAD_LINES = 80;

const MONTHS: Record<string, string> = {
  январ: "01", феврал: "02", март: "03", апрел: "04", ма: "05", июн: "06",
  июл: "07", август: "08", сентябр: "09", октябр: "10", ноябр: "11", декабр: "12",
};

/** Первая дата в строке: 12.03.2024 или «12» марта 2024 г. Результат в виде 2024-03-12. */
export function dateIn(line: string): string | null {
  const m = /\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/.exec(line);
  if (m) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 1990 && y <= 2100) return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const w = /[«"]?\s*(\d{1,2})\s*[»"]?\s+([а-яё]+)\s+(\d{4})/i.exec(line);
  if (w) {
    const word = w[2].toLowerCase();
    const key = Object.keys(MONTHS).sort((a, b) => b.length - a.length).find((k) => word.startsWith(k));
    const d = Number(w[1]);
    const y = Number(w[3]);
    if (key && d >= 1 && d <= 31 && y >= 1990 && y <= 2100) return `${y}-${MONTHS[key]}-${String(d).padStart(2, "0")}`;
  }
  return null;
}

// Шифр документа: ИОТ-015-2024, ПР-III-ЗУ-01.09-05, СТ-ПНХЗ-12, ИОТ № 15.
const CODE = /(?<![А-ЯЁA-Zа-яё])([А-ЯЁA-Z]{2,6}(?:\s?[-–—]\s?[А-ЯЁA-Z0-9IVX][А-ЯЁA-Z0-9IVX.]{0,11}){1,5})(?![А-ЯЁA-Zа-яё0-9])/;
const CODE_NO = /(?<![А-ЯЁа-яё])(ИОТ|ИПБ|ИБ|ИБОТ|ПОТ|ИОТиПБ)\s*№\s*([\d][\d\-./]*)/i;
const NOT_CODE = /^(ТОО|АО|ИП|РК|РФ|ГОСТ|СТ РК|СНиП|СП|ПНХЗ|ПХЗ)$/;

function findCode(lines: string[]): string {
  for (const l of lines) {
    const n = CODE_NO.exec(l);
    if (n) return `${n[1].toUpperCase()}-${n[2].replace(/[.\-/]$/, "")}`;
  }
  // Сначала строки с названием документа или «№», затем остальные.
  const ordered = [...lines.filter((l) => /инструкц|правил|положени|стандарт|№|шифр|нұсқаул/i.test(l)), ...lines];
  for (const l of ordered) {
    const m = CODE.exec(l);
    if (!m) continue;
    const code = m[1].replace(/\s?[-–—]\s?/g, "-");
    if (NOT_CODE.test(code.split("-")[0]) || /^ГОСТ/.test(code)) continue;
    return code;
  }
  return "";
}

const TITLE_START = /^(инструкция|правила|положение|стандарт|порядок|регламент|программа|методика|памятка|перечень|нұсқаулық|қағидалар)(?![а-яёәғқңөұүһі])/i;

/** Строка написана заглавными буквами: переводим в обычный вид, сохраняя названия в «кавычках». */
function normCase(s: string): string {
  const letters = s.replace(/[^А-ЯЁа-яёA-Za-z]/g, "");
  const upper = letters.replace(/[^А-ЯЁA-Z]/g, "");
  if (letters.length < 6 || upper.length / letters.length < 0.8) return s;
  const kept: string[] = [];
  const low = s.replace(/«[^»]*»/g, (m) => {
    kept.push(m);
    return `\u0000${kept.length - 1}\u0000`;
  }).toLowerCase();
  const back = low.replace(/\u0000(\d+)\u0000/g, (_, i) => kept[Number(i)]);
  return back.charAt(0).toUpperCase() + back.slice(1);
}

function findTitle(lines: string[], code: string): string {
  const i = lines.findIndex((l) => TITLE_START.test(l.replace(code, "").trim()));
  if (i < 0) return "";
  const parts = [lines[i].replace(code, "").trim()];
  for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
    const l = lines[j];
    if (!l || /^\d{1,2}(\.\d+)*\.?\s/.test(l) || /^(утвержд|бекіт|согласован|введен|вводится|дата|срок|редакц|ред\.|изм|верси|г\.|город|\d{4}\s*г)/i.test(l) || dateIn(l)) break;
    if (/^(ИОТ|ИПБ|ИБ)/.test(l) && l.length < 30) break;
    if (parts.join(" ").length + l.length > 280) break;
    parts.push(l);
  }
  return normCase(parts.join(" ").replace(/\s+/g, " ").replace(/[\s.:]+$/, "")).slice(0, 300);
}

const ORG = /((?:ТОО|АО|ИП|ГКП|РГП|ЖШС|АҚ)\s*[«"][^»"]{2,80}[»"])/;

function findIssuer(lines: string[]): string {
  const at = lines.findIndex((l) => /^(утверждаю|утверждено|утверждена|бекітемін|бекітілген)/i.test(l));
  if (at >= 0) {
    for (let j = at; j < Math.min(lines.length, at + 8); j++) {
      const m = ORG.exec(lines[j]);
      if (m) return m[1].replace(/"([^"]+)"/, "«$1»");
    }
  }
  for (const l of lines.slice(0, 30)) {
    const m = ORG.exec(l);
    if (m) return m[1].replace(/"([^"]+)"/, "«$1»");
  }
  return "";
}

function findEdition(lines: string[]): string {
  for (const l of lines) {
    const m = /(редакци[яи]\s*№?\s*\d+|ред\.\s*№?\s*\d+|изменени[еяй]\s*№\s*\d+|изм\.\s*№?\s*\d+|верси[яи]\s*\d+(?:\.\d+)?)/i.exec(l);
    if (m) return m[1].replace(/\s+/g, " ");
  }
  return "";
}

function findDates(lines: string[]): { effectiveOn: string | null; reviewOn: string | null } {
  let effectiveOn: string | null = null;
  let reviewOn: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const both = `${l} ${lines[i + 1] ?? ""}`;
    if (!reviewOn && /(пересмотр|действует до|срок действия|қайта қарау)/i.test(l)) reviewOn = dateIn(both);
    else if (!effectiveOn && /(введ|вводится|действ|күшіне)/i.test(l)) effectiveOn = dateIn(both);
  }
  if (!effectiveOn) {
    const at = lines.findIndex((l) => /^(утверждаю|утверждено|утверждена|бекітемін)/i.test(l));
    if (at >= 0) for (let j = at; j < Math.min(lines.length, at + 8) && !effectiveOn; j++) effectiveOn = dateIn(lines[j]);
  }
  return { effectiveOn, reviewOn };
}

function findKind(text: string): DocMeta["kind"] {
  const low = text.toLowerCase();
  const count = (re: RegExp) => (low.match(re) ?? []).length;
  const fire = count(/пожар|огнетуш|возгоран|огнеопас|өрт/g);
  const prom = count(/промышленн\w* безопас|опасн\w* производствен|грузоподъ[её]м|сосуд\w* под давлен|котл\w|газопровод|взрывоопас|нефтепродукт|подъ[её]мн\w* сооружен/g);
  const words = Math.max(1, low.split(/\s+/).length);
  if (fire / words > 0.004 && fire >= prom) return "fire";
  if (prom / words > 0.004) return "prom";
  return "ot";
}

/** Название из имени файла, если в тексте его найти не удалось. */
export function titleFromFile(name: string): string {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  return normCase(base).slice(0, 300) || "Документ";
}

export function extractDocMeta(text: string, fileName = ""): DocMeta {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  const head = lines.slice(0, HEAD_LINES);
  const code = findCode(head) || findCode([fileName]);
  const title = findTitle(head, code) || titleFromFile(fileName.replace(code, "").replace(/^[\s_\-–]+/, ""));
  return {
    code,
    title,
    issuer: findIssuer(head),
    edition: findEdition(head),
    ...findDates(head),
    // Поиск по базе идёт по всему тексту инструкции, поэтому описание инженер пишет сам, если нужно.
    summary: "",
    kind: findKind(text),
  };
}

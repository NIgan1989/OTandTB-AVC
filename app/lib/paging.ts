/** Строк на одной странице списка, чтобы страницы не росли вниз. */
export const PAGE_SIZE = 10;

/** Номер страницы из адреса, в пределах от 1 до последней. */
export function pageOf(raw: string | undefined, total: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(total / size));
  const n = Number(raw);
  const page = Number.isInteger(n) && n >= 1 ? Math.min(n, pages) : 1;
  return { page, pages, from: (page - 1) * size, to: page * size };
}

/** Адрес с параметрами: пустые значения и первая страница в адрес не попадают. */
export function urlWith(base: string, params: Record<string, string | number | undefined | null>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "" || v === 0) continue;
    if (k === "p" && Number(v) <= 1) continue;
    s.set(k, String(v));
  }
  const str = s.toString();
  return str ? `${base}?${str}` : base;
}

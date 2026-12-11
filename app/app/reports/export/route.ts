import writeXlsxFile, { type Row } from "write-excel-file/node";
import { reportActor } from "@/lib/access";
import { isDay } from "@/lib/attendance";
import { getUser } from "@/lib/auth";
import { todayKz } from "@/lib/db";
import { fmtDate, t } from "@/lib/i18n";
import { buildReport, REPORT_TABS, reportOrgs, type ReportTab } from "@/lib/reports";

const BRAND = "#8E1638";

/** Имя листа Excel: до 31 знака, без символов []:*?/\. */
const sheetName = (s: string, used: Set<string>) => {
  let n = s.replace(/[[\]:*?/\\]/g, " ").slice(0, 31).trim() || "Лист";
  for (let i = 2; used.has(n); i++) n = `${n.slice(0, 28)} ${i}`;
  used.add(n);
  return n;
};
/** Значения, которые Excel может принять за формулу, обезвреживаются апострофом. */
const safe = (v: string | number) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);

// Отчёт в файле Excel: первый лист — показатели и сводные таблицы, далее по листу на каждую таблицу.
export async function GET(req: Request) {
  const u = await getUser();
  if (!u) return new Response(null, { status: 401 });
  const a = await reportActor(u);
  if (!a) return new Response(null, { status: 403 });
  const L = u.lang;
  const sp = new URL(req.url).searchParams;
  const tab: ReportTab = (REPORT_TABS as readonly string[]).includes(sp.get("tab") ?? "") ? (sp.get("tab") as ReportTab) : "att";
  const today = todayKz();
  let from = isDay(sp.get("from") ?? undefined) ? sp.get("from")! : `${today.slice(0, 7)}-01`;
  let to = isDay(sp.get("to") ?? undefined) ? sp.get("to")! : today;
  if (from > to) [from, to] = [to, from];
  const orgs = await reportOrgs(a);
  const orgId = orgs.some((o) => o.id === Number(sp.get("org"))) ? Number(sp.get("org")) : 0;
  const report = await buildReport(tab, a, L, { from, to, orgId });

  const title = `${t(L, "navReports")}: ${t(L, tab === "att" ? "rpTabAtt" : tab === "items" ? "navItems" : tab === "briefings" ? "navBriefings" : tab === "ppe" ? "navPpe" : tab === "hot" ? "navHot" : tab === "permits" ? "navPermits" : "navWorkers")}`;
  const headCell = (v: string) => ({ value: v, fontWeight: "bold" as const, textColor: "#FFFFFF", backgroundColor: BRAND, wrap: true });
  const summary: Row[] = [
    [{ value: title, fontWeight: "bold", fontSize: 14, textColor: BRAND }],
    [`${fmtDate(from)} – ${fmtDate(to)} · ${orgs.find((o) => o.id === orgId)?.name ?? t(L, "wkAllOrgs")}`],
    [`${t(L, "rpMade")} ${fmtDate(today)}, ${u.name}`],
    [null],
    ...report.stats.map((s) => [{ value: s.label, fontWeight: "bold" as const }, { value: s.value }] as Row),
  ];
  for (const tb of report.tables.filter((x) => !x.detail)) {
    summary.push([null], [{ value: tb.title, fontWeight: "bold", textColor: BRAND }], tb.head.map(headCell));
    for (const r of tb.rows) summary.push(r.map((c) => ({ value: safe(c) })));
  }
  const used = new Set<string>();
  const sheets = [
    { sheet: sheetName(t(L, "rpSummary"), used), data: summary, columns: [{ width: 40 }, { width: 16 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }] },
    ...report.tables.filter((x) => x.detail).map((tb) => ({
      sheet: sheetName(tb.title, used),
      data: [tb.head.map(headCell), ...tb.rows.map((r) => r.map((c) => ({ value: safe(c) })))] as Row[],
      columns: tb.head.map((h, i) => ({ width: i === 0 ? 30 : tb.num[i] && tb.head.length > 12 ? 6 : Math.max(12, Math.min(40, h.length + 4)) })),
      stickyRowsCount: 1,
      stickyColumnsCount: tb.head.length > 12 ? 1 : 0,
    })),
  ];
  const buf = await writeXlsxFile(sheets).toBuffer();
  const file = `report-${tab}-${from}_${to}.xlsx`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    },
  });
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarCheck, Download, FileCheck2, ClipboardList, FileSpreadsheet, GraduationCap, HardHat, KeyRound, TriangleAlert, Users, type LucideIcon } from "lucide-react";
import { FilterSelect } from "@/components/FilterSelect";
import { PrintButton } from "@/components/PrintButton";
import { Empty, PageHeader, Pager, pagerLabels, SubTabs } from "@/components/ui";
import { reportActor } from "@/lib/access";
import { addDays, isDay, monthRange, shiftMonth } from "@/lib/attendance";
import { requireUser } from "@/lib/auth";
import { todayKz } from "@/lib/db";
import { fmtDate, t, type Key } from "@/lib/i18n";
import { pageOf, urlWith } from "@/lib/paging";
import { buildReport, REPORT_TABS, reportOrgs, type ReportTab } from "@/lib/reports";
import { canManageLists } from "@/lib/rules";

const TAB_LABEL: Record<ReportTab, Key> = {
  att: "rpTabAtt", items: "navItems", briefings: "navBriefings", ppe: "navPpe", hot: "navHot", permits: "navPermits", workers: "navWorkers",
};

const TAB_ICON: Record<ReportTab, LucideIcon> = {
  att: CalendarCheck, items: TriangleAlert, briefings: GraduationCap, ppe: HardHat, hot: ClipboardList, permits: FileCheck2, workers: Users,
};

// Отчёты по всем разделам: период, организация, показатели и таблицы. Печать и выгрузка в Excel.
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const u = await requireUser();
  const a = await reportActor(u);
  if (!a) notFound();
  const L = u.lang;
  const sp = await searchParams;
  const today = todayKz();
  const tab: ReportTab = (REPORT_TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as ReportTab) : "att";
  const month = monthRange(today.slice(0, 7));
  let from = isDay(sp.from) ? sp.from : month.from;
  let to = isDay(sp.to) ? sp.to : today;
  if (from > to) [from, to] = [to, from];
  const orgs = await reportOrgs(a);
  const orgId = orgs.some((o) => o.id === Number(sp.org)) ? Number(sp.org) : 0;
  const report = await buildReport(tab, a, L, { from, to, orgId });
  const base = { tab: tab === "att" ? undefined : tab, from, to, org: orgId || undefined };
  const href = (p: Record<string, string | number | undefined>) => urlWith("/reports", { ...base, ...p });
  const prev = monthRange(shiftMonth(today.slice(0, 7), -1));
  const presets: [string, string, string][] = [
    [t(L, "hotToday"), today, today],
    [t(L, "rpLast7"), addDays(today, -6), today],
    [t(L, "rpThisMonth"), month.from, today],
    [t(L, "rpPrevMonth"), prev.from, prev.to],
    [t(L, "rpThisYear"), `${today.slice(0, 4)}-01-01`, today],
  ];
  const period = from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`;
  const orgLabel = orgs.find((o) => o.id === orgId)?.name ?? t(L, "wkAllOrgs");
  const shown = report.tables.filter((x) => !x.detail);
  const detail = report.tables.filter((x) => x.detail);

  return (
    <>
      <PageHeader className="noprint" title={t(L, "navReports")} hint={t(L, "rpSub")}>
        {canManageLists(u) && <Link href="/access" className="btn ghost small"><KeyRound size={16} aria-hidden />{t(L, "accTitle")}</Link>}
      </PageHeader>

      <div className="noprint">
        <SubTabs active={tab} label={t(L, "navReports")} tabs={REPORT_TABS.map((k) => ({ key: k, href: urlWith("/reports", { ...base, tab: k === "att" ? undefined : k }), label: t(L, TAB_LABEL[k]), icon: TAB_ICON[k] }))} />
      </div>

      <section className="card noprint rp-filter">
        <div className="pills">
          {presets.map(([label, f, tt]) => (
            <Link key={label} className={`pill ${from === f && to === tt ? "on" : ""}`} href={href({ from: f, to: tt })}>{label}</Link>
          ))}
        </div>
        <form method="get" className="row rp-range">
          {tab !== "att" && <input type="hidden" name="tab" value={tab} />}
          {orgId > 0 && <input type="hidden" name="org" value={orgId} />}
          <label className="field"><span>{t(L, "rpFrom")}</span><input type="date" name="from" defaultValue={from} max={today} /></label>
          <label className="field"><span>{t(L, "rpTo")}</span><input type="date" name="to" defaultValue={to} /></label>
          <button className="btn ghost">{t(L, "hotShow")}</button>
        </form>
        {orgs.length > 1 && (
          <FilterSelect
            label={t(L, "org")}
            value={String(orgId || "")}
            options={[{ value: "", href: href({ org: undefined }), label: t(L, "wkAllOrgs") }, ...orgs.map((o) => ({ value: String(o.id), href: href({ org: o.id }), label: o.name }))]}
          />
        )}
      </section>

      <article className="report">
        <header className="rp-head">
          <div>
            <span className="eyebrow">{t(L, "navReports")} · {t(L, TAB_LABEL[tab])}</span>
            <h2>{period}</h2>
            <p className="muted small">{orgLabel} · {t(L, "rpMade")} {fmtDate(today)}, {u.name}</p>
          </div>
          <div className="row noprint">
            <PrintButton label={t(L, "print")} />
            <a className="btn small" href={urlWith("/reports/export", { ...base, tab })} download><Download size={16} aria-hidden />Excel</a>
          </div>
        </header>

        <div className="stats rp-stats">
          {report.stats.map((s) => (
            <div key={s.label} className={`stat ${s.tone ?? ""}`}>
              <span className="stat-label">{s.label}</span>
              <span className="stat-value">{s.value}</span>
            </div>
          ))}
        </div>

        {shown.map((tb, idx) => {
          const pg = pageOf(sp[`p${idx}`], tb.rows.length);
          const max = tb.bar !== undefined ? Math.max(1, ...tb.rows.map((r) => Number(r[tb.bar!]) || 0)) : 1;
          return (
            <section key={tb.title} className="card rp-table">
              <h3>{tb.title} <span className="count">{tb.rows.length}</span></h3>
              {tb.rows.length === 0 ? (
                <Empty icon={FileSpreadsheet} title={t(L, "rpNoData")} compact />
              ) : (
                <div className="scroll">
                  <table>
                    <thead><tr>{tb.head.map((h, i) => <th key={h + i} className={tb.num[i] ? "num" : ""}>{h}</th>)}</tr></thead>
                    <tbody>
                      {tb.rows.map((r, ri) => (
                        // Строки за пределами страницы скрыты на экране, но печатаются все.
                        <tr key={ri} className={ri < pg.from || ri >= pg.to ? "screen-hide" : ""}>
                          {r.map((c, ci) => (
                            <td key={ci} className={tb.num[ci] ? "num" : ""}>
                              {ci === tb.bar ? (
                                <span className="rp-bar"><span className="track"><span className="fill" style={{ width: `${((Number(c) || 0) / max) * 100}%` }} /></span><b>{c}</b></span>
                              ) : c}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="noprint">
                <Pager page={pg.page} pages={pg.pages} total={tb.rows.length} labels={pagerLabels(L)} href={(n) => href({ [`p${idx}`]: n })} />
              </div>
            </section>
          );
        })}

        {detail.length > 0 && (
          <section className="card noprint rp-detail">
            <FileSpreadsheet size={20} aria-hidden />
            <div>
              <b>{t(L, "rpDetailTitle")}</b>
              <p className="muted small">{detail.map((d) => `${d.title}: ${d.rows.length}`).join(" · ")}</p>
            </div>
            <a className="btn ghost small" href={urlWith("/reports/export", { ...base, tab })} download><Download size={16} aria-hidden />{t(L, "rpDownload")}</a>
          </section>
        )}
      </article>
    </>
  );
}

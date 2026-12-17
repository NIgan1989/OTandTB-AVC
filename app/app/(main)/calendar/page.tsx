import Link from "next/link";
import { BarChart3, CalendarCheck2, ChevronLeft, ChevronRight, CircleDashed, UserCheck, Users } from "lucide-react";
import { CardHead, Empty, PageHeader, Pager, pagerLabels } from "@/components/ui";
import { sectionAllowed, reportActor } from "@/lib/access";
import {
  attendanceCounts, attendanceList, dayInfo, dayTitle, isDay, monthName, monthRange, shiftMonth, weekday, workerTotals,
} from "@/lib/attendance";
import { requireUser } from "@/lib/auth";
import { listOrgs } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { t } from "@/lib/i18n";
import { pageOf, urlWith } from "@/lib/paging";
import { reportOrgs } from "@/lib/reports";
import { canManageWorkers, tracksAttendance } from "@/lib/rules";

// Календарь выхода на работу: виден всем пользователям. В клетке дня число вышедших людей,
// под календарём разбивка выбранного дня по организациям.
export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string; d?: string; org?: string; p?: string; pn?: string }>;
}) {
  const u = await requireUser();
  const L = u.lang;
  const sp = await searchParams;
  const today = todayKz();
  const day = isDay(sp.d) ? sp.d : today;
  const month = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : day.slice(0, 7);
  const { from, to } = monthRange(month);

  const orgs = await listOrgs();
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const counts = await attendanceCounts(from, to);
  const perDay = new Map<string, { people: number; orgs: number }>();
  for (const c of counts) {
    const x = perDay.get(c.day) ?? { people: 0, orgs: 0 };
    x.people += c.count;
    x.orgs += 1;
    perDay.set(c.day, x);
  }
  const peak = Math.max(1, ...[...perDay.values()].map((x) => x.people));

  // Выбранный день: организации с отметкой и те, у кого есть сотрудники, но отметки нет.
  const info = (await dayInfo(day)).sort((a, b) => b.count - a.count);
  const totals = await workerTotals();
  const missing = day <= today
    ? orgs.filter((o) => tracksAttendance(o) && (totals.get(o.id) ?? 0) > 0 && !info.some((i) => i.orgId === o.id))
    : [];
  const dayPeople = info.reduce((s, i) => s + i.count, 0);
  const dayMax = Math.max(1, ...info.map((i) => i.count));

  const markable = orgs.filter((o) => canManageWorkers(u, o));
  // Отмечают только субподрядчики; свои компании и партнёры не отмечают.
  const canMark = markable.some(tracksAttendance);
  // Фамилии: своя организация или организации в пределах выданных отчётов.
  const ra = await reportActor(u);
  const reports = !!ra;
  const reportIds = new Set(ra ? (await reportOrgs(ra)).map((o) => o.id) : []);
  const canNames = (orgId: number) => reportIds.has(orgId) || markable.some((o) => o.id === orgId);
  const notMarkedMine = day === today ? markable.filter((o) => tracksAttendance(o)).filter((o) => !info.some((i) => i.orgId === o.id) && (totals.get(o.id) ?? 0) > 0) : [];
  const workersOpen = await sectionAllowed(u, "workers");

  const sel = Number(sp.org) || 0;
  const names = sel && canNames(sel) ? await attendanceList(day, day, [sel]) : [];
  const href = (p: Record<string, string | number | undefined>) => urlWith("/calendar", { m: month, d: day, ...p });
  const orgPage = pageOf(sp.p, info.length);
  const namePage = pageOf(sp.pn, names.length);

  // Сетка месяца с понедельника; пустые клетки до первого числа.
  const lead = weekday(from);
  const days: string[] = [];
  for (let d = from; d <= to; d = new Date(Date.parse(d + "T00:00:00Z") + 864e5).toISOString().slice(0, 10)) days.push(d);
  const wd = t(L, "calWeekdays").split(",");

  return (
    <>
      <PageHeader title={t(L, "navCalendar")} hint={t(L, "calSub")}>
        {reports && (
          <Link href={urlWith("/reports", { tab: "att", from, to })} className="btn ghost small"><BarChart3 size={16} aria-hidden />{t(L, "navReports")}</Link>
        )}
        {canMark && (
          <Link href={urlWith("/calendar/mark", { d: day <= today ? day : today })} className="btn small"><UserCheck size={16} aria-hidden />{t(L, "calMark")}</Link>
        )}
      </PageHeader>

      {notMarkedMine.length > 0 && (
        <Link href="/calendar/mark" className="card alert banner">
          <CalendarCheck2 size={20} aria-hidden />
          <span><b>{t(L, "calNotMarkedToday")}</b>: {notMarkedMine.map((o) => o.name).join(", ")}</span>
          <ChevronRight size={16} aria-hidden />
        </Link>
      )}

      <div className="cal-layout">
        <section className="card cal">
          <div className="cal-head">
            <Link className="icon-btn" href={urlWith("/calendar", { m: shiftMonth(month, -1) })} aria-label={t(L, "calPrev")}><ChevronLeft size={20} aria-hidden /></Link>
            <h2>{monthName(L, month)}</h2>
            <Link className="icon-btn" href={urlWith("/calendar", { m: shiftMonth(month, 1) })} aria-label={t(L, "calNext")}><ChevronRight size={20} aria-hidden /></Link>
            {(month !== today.slice(0, 7) || day !== today) && <Link className="pill cal-today" href="/calendar">{t(L, "hotToday")}</Link>}
          </div>
          <div className="cal-grid" role="grid" aria-label={monthName(L, month)}>
            {wd.map((w, i) => <div key={w} className={`cal-wd ${i > 4 ? "we" : ""}`} role="columnheader">{w}</div>)}
            {Array.from({ length: lead }, (_, i) => <div key={`e${i}`} aria-hidden />)}
            {days.map((d) => {
              const x = perDay.get(d);
              const level = x ? Math.max(1, Math.ceil((x.people / peak) * 4)) : 0;
              const cls = ["cal-day", `l${level}`, d === day ? "on" : "", d === today ? "today" : "", d > today ? "future" : "", weekday(d) > 4 ? "we" : ""].join(" ");
              return (
                <Link key={d} href={href({ d, org: undefined })} className={cls} aria-current={d === day ? "date" : undefined}
                  aria-label={`${dayTitle(L, d)}: ${x ? `${x.people} ${t(L, "calPeopleShort")}` : t(L, "calNoData")}`}>
                  <span className="n">{Number(d.slice(8))}</span>
                  <span className="v">{x ? x.people : ""}</span>
                </Link>
              );
            })}
          </div>
          <p className="hint cal-legend"><span className="cal-swatch" aria-hidden />{t(L, "calLegend")}</p>
        </section>

        <section className="card cal-dayp">
          <div className="cal-dayhead">
            <span className="eyebrow">{day === today ? t(L, "hotToday") : day.split("-").reverse().join(".")}</span>
            <h2>{dayTitle(L, day)}</h2>
            <div className="cal-kpi">
              <div><b>{dayPeople}</b><span>{t(L, "calPeople")}</span></div>
              <div><b>{info.length}</b><span>{t(L, "calOrgs")}</span></div>
              {missing.length > 0 && <div className="warn"><b>{missing.length}</b><span>{t(L, "calMissing")}</span></div>}
            </div>
          </div>

          {sel > 0 && canNames(sel) ? (
            <>
              <CardHead title={orgName.get(sel) ?? ""}>
                <Link className="link" href={href({ org: undefined })}><ChevronLeft size={15} aria-hidden />{t(L, "back")}</Link>
              </CardHead>
              {names.length === 0 ? (
                <Empty icon={Users} title={t(L, "calNoNames")} compact />
              ) : (
                <ol className="cal-names" start={namePage.from + 1}>
                  {names.slice(namePage.from, namePage.to).map((n) => (
                    <li key={n.workerId}>
                      {workersOpen && markable.some((o) => o.id === sel) ? <Link className="link" href={`/workers/${n.workerId}`}>{n.fullName}</Link> : <b>{n.fullName}</b>}
                      {n.position && <span className="muted small"> · {n.position}</span>}
                    </li>
                  ))}
                </ol>
              )}
              <Pager page={namePage.page} pages={namePage.pages} total={names.length} labels={pagerLabels(L)} href={(n) => href({ org: sel, pn: n })} />
            </>
          ) : info.length === 0 ? (
            <Empty
              icon={CircleDashed}
              title={day > today ? t(L, "calFuture") : t(L, "calNoData")}
              text={day > today ? undefined : t(L, "calNoDataText")}
              href={canMark && day <= today ? urlWith("/calendar/mark", { d: day }) : undefined}
              action={t(L, "calMark")}
              compact
            />
          ) : (
            <>
              <ul className="cal-orgs">
                {info.slice(orgPage.from, orgPage.to).map((i) => {
                  const body = (
                    <>
                      <span className="nm">{orgName.get(i.orgId) ?? "—"}</span>
                      <span className="ct">{i.count}<small> / {totals.get(i.orgId) ?? i.count}</small></span>
                      <span className="track"><span className="fill" style={{ width: `${(i.count / dayMax) * 100}%` }} /></span>
                      <span className="who">{t(L, "calMarkedBy")} {i.markedBy}, {i.markedAt.slice(11, 16)}</span>
                    </>
                  );
                  return (
                    <li key={i.orgId}>
                      {canNames(i.orgId) ? <Link href={href({ org: i.orgId })} className="cal-org">{body}<ChevronRight size={16} className="go" aria-hidden /></Link> : <div className="cal-org">{body}</div>}
                    </li>
                  );
                })}
              </ul>
              <Pager page={orgPage.page} pages={orgPage.pages} total={info.length} labels={pagerLabels(L)} href={(n) => href({ p: n })} />
            </>
          )}

          {!sel && missing.length > 0 && (
            <div className="cal-miss">
              <span className="section-title">{t(L, "calMissingTitle")}</span>
              <div className="pills">{missing.slice(0, 20).map((o) => <span key={o.id} className="pill">{o.name}</span>)}</div>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

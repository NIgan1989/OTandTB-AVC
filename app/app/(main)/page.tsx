import Link from "next/link";
import { ItemList } from "@/components/ItemList";
import { requireUser } from "@/lib/auth";
import { listItems, listSignups, listOrgs, listWorkers, needsMyAction, paramedicCoverage } from "@/lib/data";
import { t, tk } from "@/lib/i18n";
import { canExport, canManageLists, canReviewSignup, canManageWorkers } from "@/lib/rules";
import {
  AlarmClock, ArrowRight, HeartPulse, IdCard, CheckCircle2, ClipboardCheck, Download, Flame, GraduationCap, HardHat, Inbox, ShieldAlert, TriangleAlert,
} from "lucide-react";
import { CardHead, Empty, PageHeader, Stat } from "@/components/ui";
import { sectionAllowed } from "@/lib/access";
import { dayInfo, workerTotals } from "@/lib/attendance";
import { todayKz } from "@/lib/db";
import { CalendarDays, UserCheck } from "lucide-react";

const OPEN = ["ISSUED", "IN_WORK", "ON_REVIEW", "RETURNED"];

export default async function HomePage() {
  const u = await requireUser();
  const L = u.lang;
  const items = await listItems(u);
  const open = items.filter((i) => OPEN.includes(i.status));
  const overdue = open.filter((i) => i.overdue);
  const mine = items.filter((i) => needsMyAction(u, i));
  const count = (s: string) => items.filter((i) => i.status === s).length;

  const live = items.filter((i) => i.status !== "REJECTED");
  const byCat = new Map<string, number>();
  const byOrg = new Map<string, { total: number; open: number; overdue: number }>();
  for (const i of live) {
    const c = L === "kk" && i.categoryKk ? i.categoryKk : i.categoryRu;
    byCat.set(c, (byCat.get(c) ?? 0) + 1);
    const o = byOrg.get(i.targetOrgName) ?? { total: 0, open: 0, overdue: 0 };
    o.total++;
    if (OPEN.includes(i.status)) o.open++;
    if (i.overdue) o.overdue++;
    byOrg.set(i.targetOrgName, o);
  }
  const cats = [...byCat].sort((a, b) => b[1] - a[1]);
  const max = cats[0]?.[1] ?? 1;
  const orgs = [...byOrg].sort((a, b) => b[1].overdue - a[1].overdue || b[1].open - a[1].open);

  // Удостоверения сотрудников: показываются тем, кто ведёт реестр хотя бы одной организации.
  const allOrgs = await listOrgs();
  const seesWorkers = (await sectionAllowed(u, "workers")) && allOrgs.some((o) => canManageWorkers(u, o));
  // Выход на работу сегодня: видят все; руководителю напоминание отметить своих.
  const todayInfo = await dayInfo(todayKz());
  const totals = await workerTotals();
  const todayPeople = todayInfo.reduce((s, i) => s + i.count, 0);
  const toMark = allOrgs.filter((o) => canManageWorkers(u, o) && (totals.get(o.id) ?? 0) > 0 && !todayInfo.some((i) => i.orgId === o.id));
  const orgName = new Map(allOrgs.map((o) => [o.id, o.name]));
  const workers = seesWorkers ? await listWorkers(u) : [];
  const badWorkers = workers.filter((w) => w.state === "EXPIRED" || w.state === "MISSING").length;
  const soonWorkers = workers.filter((w) => w.state === "SOON").length;
  const noPara = seesWorkers ? (await paramedicCoverage(u, workers)).filter((c) => c.paramedics === 0) : [];

  const signups = canManageLists(u) || u.role === "ADMIN"
    ? (await listSignups()).filter((x) => canReviewSignup(u, x.companyId)).length
    : 0;
  const first = u.name.replace(/\(.*?\)/g, "").trim().split(/\s+/)[1] ?? u.name.replace(/\(.*?\)/g, "").trim();
  const quick: [string, string, typeof Flame][] = [[ "/items/new", t(L, "reportViolation"), TriangleAlert ]];
  if (allOrgs.some((o) => canManageWorkers(u, o))) quick.push(["/calendar/mark", t(L, "calMark"), UserCheck]);
  if (await sectionAllowed(u, "briefings")) quick.push(["/briefings/new", t(L, "brNew"), GraduationCap]);
  if (await sectionAllowed(u, "ppe")) quick.push(["/ppe", t(L, "ppeTitleShort"), HardHat]);
  if (await sectionAllowed(u, "hotworks")) quick.push(["/hotworks", t(L, "hotNew"), Flame]);

  return (
    <>
      <PageHeader
        title={`${t(L, "hello")}, ${first}`}
        sub={
          open.length === 0
            ? t(L, "headlineNone")
            : `${t(L, "headlineOpen")}: ${open.length}${overdue.length ? ` · ${t(L, "headlineOverdue")}: ${overdue.length}` : ""}`
        }
      >
        {canExport(u) && (
          <a className="btn ghost small" href="/export"><Download size={16} aria-hidden />{t(L, "export")}</a>
        )}
      </PageHeader>

      {u.requestedRole && (
        <p className="msg banner-link">{t(L, "rolePending").replace("{role}", tk(L, "role", u.requestedRole))}</p>
      )}

      {signups > 0 && (
        <Link className="msg banner-link" href="/lists?tab=users">
          {t(L, "signupRequests")}: <b>{signups}</b> · {t(L, "signupPendingNote").toLowerCase()}
        </Link>
      )}

      <div className={`stats ${seesWorkers ? "five" : ""}`}>
        <Stat icon={ShieldAlert} tone="orange" label={t(L, "statOpen")} value={open.length} href="/items?f=open" />
        <Stat icon={AlarmClock} tone="red" label={t(L, "overdue")} value={overdue.length} href="/items?f=overdue" />
        <Stat icon={Inbox} tone="blue" label={t(L, "st_REPORTED")} value={count("REPORTED")} href="/items?f=REPORTED" />
        <Stat icon={CheckCircle2} tone="green" label={t(L, "closed")} value={count("CLOSED")} href="/items?f=CLOSED" />
        {seesWorkers && (
          <Stat
            icon={IdCard}
            tone={badWorkers ? "red" : soonWorkers ? "orange" : "green"}
            label={t(L, "wkExpiring")}
            value={badWorkers}
            note={`${t(L, "wkExpiringNote")}${soonWorkers ? ` · ${t(L, "cs_SOON").toLowerCase()}: ${soonWorkers}` : ""}`}
            href="/workers?f=bad"
          />
        )}
      </div>

      {toMark.length > 0 && (
        <Link href="/calendar/mark" className="card alert banner">
          <UserCheck size={20} aria-hidden />
          <span><b>{t(L, "calNotMarkedToday")}</b>: {toMark.map((o) => o.name).join(", ")}</span>
          <ArrowRight size={16} aria-hidden />
        </Link>
      )}

      {noPara.length > 0 && (
        <Link href="/workers?f=cover" className="card alert banner">
          <HeartPulse size={20} aria-hidden />
          <span><b>{t(L, "wkParaMissing")}</b>: {noPara.map((c) => c.orgName).join(", ")}</span>
          <ArrowRight size={16} aria-hidden />
        </Link>
      )}

      <div className="grid-main">
        <div>
          <section className={`card ${mine.some((i) => i.overdue) ? "alert" : ""}`}>
            <CardHead title={<>{t(L, "mine")} <span className={`count ${mine.length ? "on" : ""}`}>{mine.length}</span></>}>
              {mine.length > 0 && (
                <Link className="link" href="/items?f=mine">{t(L, "showAll")}<ArrowRight size={15} aria-hidden /></Link>
              )}
            </CardHead>
            <ItemList items={mine.slice(0, 6)} lang={L} emptyTitle={t(L, "mineEmpty")} emptyText={t(L, "mineEmptyText")} />
          </section>

          {canExport(u) && (
            <section className="card">
              <CardHead title={t(L, "byOrg")} />
              {orgs.length === 0 ? (
                <Empty icon={ClipboardCheck} title={t(L, "empty")} text={t(L, "byOrgEmpty")} compact />
              ) : (
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>{t(L, "org")}</th>
                        <th className="num">{t(L, "total")}</th>
                        <th className="num">{t(L, "open")}</th>
                        <th className="num">{t(L, "overdue")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orgs.map(([name, o]) => (
                        <tr key={name}>
                          <td>{name}</td>
                          <td className="num">{o.total}</td>
                          <td className="num">{o.open}</td>
                          <td className="num">{o.overdue > 0 ? <span className="pill red">{o.overdue}</span> : <span className="muted">0</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>

        <div>
          <section className="card today-att">
            <CardHead title={t(L, "calTodayTitle")}>
              <Link className="link" href="/calendar">{t(L, "navCalendar")}<ArrowRight size={15} aria-hidden /></Link>
            </CardHead>
            {todayInfo.length === 0 ? (
              <Empty icon={CalendarDays} title={t(L, "calNoData")} text={t(L, "calNoDataText")} compact />
            ) : (
              <>
                <div className="cal-kpi">
                  <div><b>{todayPeople}</b><span>{t(L, "calPeople")}</span></div>
                  <div><b>{todayInfo.length}</b><span>{t(L, "calOrgs")}</span></div>
                </div>
                {todayInfo.sort((a, b) => b.count - a.count).slice(0, 5).map((i) => (
                  <div className="bar" key={i.orgId}>
                    <span>{orgName.get(i.orgId)}</span>
                    <span className="n">{i.count}</span>
                    <div className="track"><div className="fill" style={{ width: `${(i.count / Math.max(1, todayInfo[0].count)) * 100}%` }} /></div>
                  </div>
                ))}
              </>
            )}
          </section>

          <section className="card">
            <CardHead title={t(L, "quickActions")} />
            <div className="quick">
              {quick.map(([href, label, I]) => (
                <Link key={href} href={href}><I size={20} strokeWidth={1.9} aria-hidden />{label}</Link>
              ))}
            </div>
          </section>

          <section className="card">
            <CardHead title={t(L, "byCategory")} />
            {cats.length === 0 ? (
              <Empty icon={ClipboardCheck} title={t(L, "empty")} text={t(L, "byCatEmpty")} compact />
            ) : (
              cats.slice(0, 8).map(([name, n]) => (
                <div className="bar" key={name}>
                  <span>{name}</span>
                  <span className="n">{n}</span>
                  <div className="track"><div className="fill" style={{ width: `${(n / max) * 100}%` }} /></div>
                </div>
              ))
            )}
          </section>
        </div>
      </div>
    </>
  );
}

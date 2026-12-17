import Link from "next/link";
import { redirect } from "next/navigation";
import { AlarmClock, ArrowRight, Bell, Building2, CheckCircle2, ClipboardCheck, Clock, Download, HeartPulse, UserCheck, type LucideIcon } from "lucide-react";
import { ItemList } from "@/components/ItemList";
import { AlertBanners, NewsDigest } from "@/components/News";
import { Empty, PageHeader, Pager, pagerLabels, SubTabs, type SubTab } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listItems, listNews, listSignups, listOrgs, listWorkers, needsMyAction, paramedicCoverage, type Item } from "@/lib/data";
import { t, tk, type Key } from "@/lib/i18n";
import { pageOf, urlWith } from "@/lib/paging";
import { alertActive, canExport, canManageLists, canMarkAttendance, canReviewSignup, canManageWorkers } from "@/lib/rules";
import { sectionAllowed } from "@/lib/access";
import { dayInfo, lastMarking, quickLabel, workerTotals } from "@/lib/attendance";
import { quickAttendanceAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PushToggle } from "@/components/PushToggle";
import { vapidPublicKey } from "@/lib/push";
import { todayKz } from "@/lib/db";

const OPEN = ["ISSUED", "IN_WORK", "ON_REVIEW", "RETURNED"];

// Просроченные сверху, затем по ближайшему сроку, без срока в конце.
const byUrgency = (a: Item, b: Item) =>
  Number(b.overdue) - Number(a.overdue) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || b.id - a.id;

/**
 * Стартовая страница «Задачи» вместо сводки. Своя для каждой стороны:
 * подрядчику его предписания к исполнению, инженеру ТБ и администратору входящие на решение,
 * просрочки по всем организациям и таблица по организациям. Показатели и графики живут в «Отчётах».
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<{ tab?: string; p?: string; marked?: string; org?: string }> }) {
  const u = await requireUser();
  // «Задачи» строятся из нарушений. Кому раздел закрыт (пожарная служба), стартовая — первый открытый раздел.
  if (!(await sectionAllowed(u, "items"))) redirect((await sectionAllowed(u, "hotworks")) ? "/hotworks" : "/profile");
  const L = u.lang;
  const sp = await searchParams;
  const items = await listItems(u);
  // Сотрудники компаний группы (инженеры ТБ, руководители) и администраторы: входящие; подрядчики: свои предписания.
  const supervisor = u.role === "ADMIN" || u.orgKind === "GROUP_COMPANY";

  const mine = items.filter((i) => needsMyAction(u, i)).sort(byUrgency);
  const open = items.filter((i) => OPEN.includes(i.status)).sort(byUrgency);
  const overdue = open.filter((i) => i.overdue);

  const lists: Record<string, Item[]> = { mine, open, overdue };
  const tabDefs: [string, Key, LucideIcon][] = supervisor
    ? [["mine", "mine", Bell], ["overdue", "overdue", AlarmClock]]
    : [["mine", "mine", Bell], ["open", "open", Clock], ["overdue", "overdue", AlarmClock]];
  const showOrgs = supervisor && canExport(u);
  const tabs: SubTab[] = tabDefs.map(([key, label, icon]) => ({
    key, href: key === "mine" ? "/" : `/?tab=${key}`, label: t(L, label), icon, count: lists[key].length, warn: key === "overdue",
  }));
  if (showOrgs) tabs.push({ key: "orgs", href: "/?tab=orgs", label: t(L, "byOrg"), icon: Building2 });
  const tab = tabs.some((x) => x.key === sp.tab) ? sp.tab! : "mine";

  // Напоминания, которые раньше были на сводке: запросы ролей, отметка выхода, парамедики.
  const allOrgs = await listOrgs();
  const seesWorkers = (await sectionAllowed(u, "workers")) && allOrgs.some((o) => canManageWorkers(u, o));
  const todayInfo = await dayInfo(todayKz());
  const totals = await workerTotals();
  const toMark = allOrgs.filter((o) => canMarkAttendance(u, o) && (totals.get(o.id) ?? 0) > 0 && !todayInfo.some((i) => i.orgId === o.id));
  // Для каждой неотмеченной организации готовим «как в прошлый раз»: отметить одним нажатием.
  const quick = await Promise.all(toMark.slice(0, 10).map(async (o) => ({ org: o, total: totals.get(o.id) ?? 0, last: await lastMarking(o.id, todayKz()) })));
  const justMarked = sp.marked !== undefined ? allOrgs.find((o) => o.id === Number(sp.org)) : undefined;
  const noPara = seesWorkers ? (await paramedicCoverage(u, await listWorkers(u))).filter((c) => c.paramedics === 0) : [];
  const signups = canManageLists(u) || u.role === "ADMIN"
    ? (await listSignups()).filter((x) => canReviewSignup(u, x.companyId)).length
    : 0;

  // Новости и оповещения ТБ: оповещения висят вверху, пока их не закроют; новые новости собраны в карточку.
  const unreadNews = await listNews(u.id, { unreadOnly: true });
  const today = todayKz();
  const alerts = unreadNews.filter((n) => alertActive(n, today)).slice(0, 3);
  const fresh = unreadNews.filter((n) => n.kind === "NEWS");

  let body: React.ReactNode;
  if (tab === "orgs") {
    const byOrg = new Map<string, { total: number; open: number; overdue: number }>();
    for (const i of items) {
      if (i.status === "REJECTED") continue;
      const o = byOrg.get(i.targetOrgName) ?? { total: 0, open: 0, overdue: 0 };
      o.total++;
      if (OPEN.includes(i.status)) o.open++;
      if (i.overdue) o.overdue++;
      byOrg.set(i.targetOrgName, o);
    }
    const orgs = [...byOrg].sort((a, b) => b[1].overdue - a[1].overdue || b[1].open - a[1].open);
    const { page, pages, from, to } = pageOf(sp.p, orgs.length);
    body = orgs.length === 0 ? (
      <Empty icon={ClipboardCheck} title={t(L, "empty")} text={t(L, "byOrgEmpty")} />
    ) : (
      <>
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
              {orgs.slice(from, to).map(([name, o]) => (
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
        <Pager page={page} pages={pages} total={orgs.length} labels={pagerLabels(L)} href={(n) => urlWith("/", { tab, p: n })} />
      </>
    );
  } else {
    const list = lists[tab];
    const { page, pages, from, to } = pageOf(sp.p, list.length);
    body = list.length === 0 ? (
      tab === "mine"
        ? <Empty icon={CheckCircle2} title={t(L, "mineEmpty")} text={t(L, "mineEmptyText")} />
        : <Empty icon={CheckCircle2} title={t(L, tab === "overdue" ? "overdueNone" : "headlineNone")} />
    ) : (
      <>
        <ItemList items={list.slice(from, to)} lang={L} />
        <Pager page={page} pages={pages} total={list.length} labels={pagerLabels(L)} href={(n) => urlWith("/", { tab: tab === "mine" ? undefined : tab, p: n })} />
      </>
    );
  }

  return (
    <>
      <PageHeader title={t(L, supervisor ? "homeTb" : "homePartner")}>
        {canExport(u) && (
          <a className="btn ghost small" href="/export" data-more><Download size={16} aria-hidden />{t(L, "export")}</a>
        )}
      </PageHeader>

      <PushToggle publicKey={await vapidPublicKey()} lang={L} variant="banner" />
      <AlertBanners list={alerts} lang={L} />

      {u.requestedRole && (
        <p className="msg banner-link">{t(L, "rolePending").replace("{role}", tk(L, "role", u.requestedRole))}</p>
      )}
      {signups > 0 && (
        <Link className="msg banner-link" href="/lists?tab=users">
          {t(L, "signupRequests")}: <b>{signups}</b> · {t(L, "signupPendingNote").toLowerCase()}
        </Link>
      )}
      {justMarked && (
        <Link href={`/calendar?d=${todayKz()}`} className="card banner ok-banner" role="status">
          <CheckCircle2 size={20} aria-hidden />
          <span><b>{t(L, "calSaved").replace("{n}", String(Number(sp.marked) || 0))}</b> · {justMarked.name}</span>
          <ArrowRight size={16} aria-hidden />
        </Link>
      )}
      {toMark.length > 0 && (
        <section className="card alert quick-mark">
          <div className="qm-head">
            <UserCheck size={20} aria-hidden />
            <b>{t(L, "calNotMarkedToday")}</b>
          </div>
          <ul>
            {quick.map(({ org, total, last }) => (
              <li key={org.id}>
                <div className="qm-org">
                  <b>{org.name}</b>
                  <span className="small muted">{t(L, "calRemindBase").replace("{n}", String(total))}</span>
                </div>
                <div className="qm-acts">
                  {last && last.ids.length > 0 && (
                    <ActionForm action={quickAttendanceAction}>
                      <input type="hidden" name="orgId" value={org.id} />
                      <button className="btn small" title={t(L, "calQuickHint")}>
                        <CheckCircle2 size={16} aria-hidden />
                        {quickLabel(L, last.day, last.ids.length, todayKz())}
                      </button>
                    </ActionForm>
                  )}
                  <Link href={`/calendar/mark?org=${org.id}`} className={`btn small ${last && last.ids.length > 0 ? "ghost" : ""}`}>
                    {t(L, last && last.ids.length > 0 ? "calChange" : "calMark")}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
          {toMark.length > quick.length && <Link href="/calendar/mark" className="link small">{t(L, "all")}: {toMark.length} →</Link>}
        </section>
      )}
      {noPara.length > 0 && (
        <Link href="/workers?f=cover" className="card alert banner">
          <HeartPulse size={20} aria-hidden />
          <span><b>{t(L, "wkParaMissing")}</b>: {noPara.map((c) => c.orgName).join(", ")}</span>
          <ArrowRight size={16} aria-hidden />
        </Link>
      )}

      <NewsDigest list={fresh.slice(0, 3)} total={fresh.length} lang={L} />

      <SubTabs tabs={tabs} active={tab} label={t(L, "navHome")} />
      <section className="card flush">{body}</section>
    </>
  );
}

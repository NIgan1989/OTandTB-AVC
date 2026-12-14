import Link from "next/link";
import { AlarmClock, Bell, CheckCircle2, Clock, HardHat, Inbox, List, PenLine, Plus, Search, SearchX, ShieldAlert, Undo2, XCircle, type LucideIcon } from "lucide-react";
import { FilterSelect } from "@/components/FilterSelect";
import { ItemList } from "@/components/ItemList";
import { Empty, PageHeader, Pager, pagerLabels, TabBody } from "@/components/ui";
import { pageOf, urlWith } from "@/lib/paging";
import { requireUser } from "@/lib/auth";
import { listItems, needsMyAction, type Item } from "@/lib/data";
import { t, tk } from "@/lib/i18n";
import { STATUSES } from "@/lib/rules";

const OPEN = ["ISSUED", "IN_WORK", "ON_REVIEW", "RETURNED"];

const STATUS_ICON: Record<string, LucideIcon> = {
  REPORTED: Inbox, REJECTED: XCircle, ISSUED: ShieldAlert, IN_WORK: HardHat, ON_REVIEW: Search, RETURNED: Undo2, CLOSED: CheckCircle2,
};

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ f?: string; p?: string }> }) {
  const u = await requireUser();
  const L = u.lang;
  const sp = await searchParams;
  const f = sp.f ?? "all";
  const all = await listItems(u);
  const test = (v: string) => (i: Item) => {
    if (v === "mine") return needsMyAction(u, i);
    if (v === "reported") return i.reporterId === u.id;
    if (v === "overdue") return i.overdue;
    if (v === "open") return OPEN.includes(i.status);
    if ((STATUSES as string[]).includes(v)) return i.status === v;
    return true;
  };
  const items = all.filter(test(f));
  const { page, pages, from, to } = pageOf(sp.p, items.length);
  const href = (v: string) => (v === "all" ? "/items" : `/items?f=${v}`);
  // Основные срезы вкладками, отдельные статусы в выпадающем списке, чтобы не было двух строк кнопок.
  const tabs: [string, string, LucideIcon][] = [
    ["all", t(L, "all"), List],
    ["mine", t(L, "mine"), Bell],
    ["open", t(L, "open"), Clock],
    ["overdue", t(L, "overdue"), AlarmClock],
    ["reported", t(L, "profReported"), PenLine],
  ];
  const isStatus = (STATUSES as string[]).includes(f);
  return (
    <>
      <PageHeader title={t(L, "navItems")} hint={t(L, "itemsSub")}>
        <Link href="/items/new" className="btn small"><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "navNew")}</Link>
      </PageHeader>
      {/* На телефоне срезы и статусы одной строкой значков со счётчиками вместо выпадающего списка. */}
      <div className="tabs ico" role="tablist">
        {tabs.map(([v, label, icon]) => {
          const n = all.filter(test(v)).length;
          return (
            <Link key={v} href={href(v)} className={f === v ? "on" : ""} aria-current={f === v ? "page" : undefined} title={label}>
              <TabBody icon={icon} label={label} count={n} red={v === "overdue" && n > 0 && f !== v} />
            </Link>
          );
        })}
        {STATUSES.map((s) => {
          const n = all.filter((i) => i.status === s).length;
          if (n === 0 && f !== s) return null;
          const label = tk(L, "st", s);
          return (
            <Link key={s} href={href(s)} className={`phone-only ${f === s ? "on" : ""}`} aria-current={f === s ? "page" : undefined} title={label}>
              <TabBody icon={STATUS_ICON[s]} label={label} count={n} />
            </Link>
          );
        })}
      </div>
      <div className="toolbar phone-hide">
        <FilterSelect
          label={t(L, "status")}
          value={isStatus ? f : ""}
          options={[
            { value: "", href: "/items", label: t(L, "anyStatus") },
            ...STATUSES.map((s) => ({ value: s, href: href(s), label: `${tk(L, "st", s)} (${all.filter((i) => i.status === s).length})` })),
          ]}
        />
      </div>
      <section className="card flush">
        {items.length === 0 ? (
          <Empty
            icon={all.length === 0 ? Plus : SearchX}
            title={all.length === 0 ? t(L, "itemsNone") : t(L, "itemsNoneFilter")}
            text={all.length === 0 ? t(L, "itemsNoneText") : undefined}
            href={all.length === 0 ? "/items/new" : "/items"}
            action={all.length === 0 ? t(L, "reportViolation") : t(L, "resetFilter")}
          />
        ) : (
          <>
            <ItemList items={items.slice(from, to)} lang={L} />
            <Pager page={page} pages={pages} total={items.length} labels={pagerLabels(L)}
              href={(n) => urlWith("/items", { f: f === "all" ? undefined : f, p: n })} />
          </>
        )}
      </section>
    </>
  );
}

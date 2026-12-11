import Link from "next/link";
import { Plus, SearchX } from "lucide-react";
import { FilterSelect } from "@/components/FilterSelect";
import { ItemList } from "@/components/ItemList";
import { Empty, PageHeader, Pager, pagerLabels } from "@/components/ui";
import { pageOf, urlWith } from "@/lib/paging";
import { requireUser } from "@/lib/auth";
import { listItems, needsMyAction, type Item } from "@/lib/data";
import { t, tk } from "@/lib/i18n";
import { STATUSES } from "@/lib/rules";

const OPEN = ["ISSUED", "IN_WORK", "ON_REVIEW", "RETURNED"];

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
  const tabs: [string, string][] = [
    ["all", t(L, "all")],
    ["mine", t(L, "mine")],
    ["open", t(L, "open")],
    ["overdue", t(L, "overdue")],
    ["reported", t(L, "profReported")],
  ];
  const isStatus = (STATUSES as string[]).includes(f);
  return (
    <>
      <PageHeader title={t(L, "navItems")} sub={t(L, "itemsSub")}>
        <Link href="/items/new" className="btn small"><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "navNew")}</Link>
      </PageHeader>
      <div className="tabs" role="tablist">
        {tabs.map(([v, label]) => {
          const n = all.filter(test(v)).length;
          return (
            <Link key={v} href={href(v)} className={f === v ? "on" : ""} aria-current={f === v ? "page" : undefined}>
              {label}
              <span className={`count ${v === "overdue" && n > 0 && f !== v ? "red" : ""}`}>{n}</span>
            </Link>
          );
        })}
      </div>
      <div className="toolbar">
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

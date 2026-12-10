import Link from "next/link";
import { ItemList } from "@/components/ItemList";
import { requireUser } from "@/lib/auth";
import { listItems, needsMyAction } from "@/lib/data";
import { t, tk } from "@/lib/i18n";
import { STATUSES } from "@/lib/rules";

const OPEN = ["ISSUED", "IN_WORK", "ON_REVIEW", "RETURNED"];

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const u = await requireUser();
  const L = u.lang;
  const f = (await searchParams).f ?? "all";
  const all = await listItems(u);
  const items = all.filter((i) => {
    if (f === "mine") return needsMyAction(u, i);
    if (f === "reported") return i.reporterId === u.id;
    if (f === "overdue") return i.overdue;
    if (f === "open") return OPEN.includes(i.status);
    if ((STATUSES as string[]).includes(f)) return i.status === f;
    return true;
  });
  const filters: [string, string][] = [
    ["all", t(L, "all")],
    ["mine", t(L, "mine")],
    ["reported", t(L, "profReported")],
    ["overdue", t(L, "overdue")],
    ["open", t(L, "open")],
    ...STATUSES.map((s): [string, string] => [s, tk(L, "st", s)]),
  ];
  return (
    <>
      <h1>{t(L, "navItems")}</h1>
      <div className="pills" style={{ marginBottom: 14 }}>
        {filters.map(([v, label]) => (
          <Link key={v} href={v === "all" ? "/items" : `/items?f=${v}`} className={`pill ${f === v ? "on" : ""}`}>
            {label}
          </Link>
        ))}
      </div>
      <section className="card">
        <ItemList items={items} lang={L} />
      </section>
    </>
  );
}

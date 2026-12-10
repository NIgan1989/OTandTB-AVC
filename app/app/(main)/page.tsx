import Link from "next/link";
import { ItemList } from "@/components/ItemList";
import { requireUser } from "@/lib/auth";
import { listItems, needsMyAction } from "@/lib/data";
import { t } from "@/lib/i18n";
import { canExport } from "@/lib/rules";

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

  return (
    <>
      <section className={`card ${overdue.length ? "alert" : ""}`}>
        {open.length === 0 ? (
          <div className="headline">{t(L, "headlineNone")}</div>
        ) : (
          <>
            <div className={`headline ${overdue.length ? "bad" : ""}`}>{open.length}</div>
            <div>
              {t(L, "headlineOpen")}
              {overdue.length > 0 && `, ${t(L, "headlineOverdue")}: ${overdue.length}`}
            </div>
          </>
        )}
        <div className="pills">
          <Link className="pill red" href="/items?f=overdue">{t(L, "overdue")}: {overdue.length}</Link>
          <Link className="pill blue" href="/items?f=REPORTED">{t(L, "st_REPORTED")}: {count("REPORTED")}</Link>
          <Link className="pill blue" href="/items?f=ON_REVIEW">{t(L, "st_ON_REVIEW")}: {count("ON_REVIEW")}</Link>
          <Link className="pill green" href="/items?f=CLOSED">{t(L, "closed")}: {count("CLOSED")}</Link>
        </div>
      </section>

      <section className="card">
        <h2>{t(L, "mine")}: {mine.length}</h2>
        <ItemList items={mine.slice(0, 8)} lang={L} />
      </section>

      {cats.length > 0 && (
        <section className="card">
          <h2>{t(L, "byCategory")}</h2>
          {cats.map(([name, n]) => (
            <div className="bar" key={name}>
              <span>{name}</span>
              <span className="n">{n}</span>
              <div className="track"><div className="fill" style={{ width: `${(n / max) * 100}%` }} /></div>
            </div>
          ))}
        </section>
      )}

      {canExport(u) && orgs.length > 0 && (
        <section className="card">
          <div className="row between">
            <h2>{t(L, "byOrg")}</h2>
            <a className="btn ghost small" href="/export">{t(L, "export")}</a>
          </div>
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
                    <td className="num">{o.overdue > 0 ? <span className="pill red">{o.overdue}</span> : 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

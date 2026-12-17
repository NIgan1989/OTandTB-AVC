import Link from "next/link";
import { AlertTriangle, Boxes, ClipboardList, PackageOpen, PackagePlus, SearchX, UserCheck } from "lucide-react";
import { Empty, PageHeader, Pager, Stat } from "@/components/ui";
import { nowKz } from "@/lib/db";
import { t } from "@/lib/i18n";
import { loadPpe, pageOf, PpeTabs } from "./shared";

/** СИЗ, вкладка «Склад»: показатели и остатки постранично. */
export default async function PpeStockPage({ searchParams }: { searchParams: Promise<{ q?: string; low?: string; p?: string; deleted?: string }> }) {
  const { L, ppe, issues, many } = await loadPpe();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const onlyLow = sp.low === "1";
  const lowCount = ppe.filter((p) => p.low).length;
  const since = new Date(Date.parse(nowKz().replace(" ", "T") + "Z") - 30 * 86400000).toISOString().slice(0, 10);
  const given30 = issues.filter((i) => i.createdAt >= since).reduce((s, i) => s + i.qty, 0);
  const people = new Set(issues.map((i) => i.recipientName.trim().toLowerCase())).size;

  const ql = q.toLowerCase();
  const rows = ppe.filter((p) => (!onlyLow || p.low) && (!ql || `${p.name} ${p.orgName}`.toLowerCase().includes(ql)));
  const { page, pages, from, to } = pageOf(sp.p, rows.length);
  const href = (n: number, low = onlyLow) => {
    const s = new URLSearchParams();
    if (q) s.set("q", q);
    if (low) s.set("low", "1");
    if (n > 1) s.set("p", String(n));
    const str = s.toString();
    return str ? `/ppe?${str}` : "/ppe";
  };

  return (
    <>
      <PageHeader title={t(L, "ppeTitle")} hint={t(L, "ppeSub")} />
      <PpeTabs active="stock" L={L} ppe={ppe} issues={issues.length} />
      {sp.deleted === "1" && <p className="msg ok" role="status">{t(L, "ppeDeleted")}</p>}

      <div className="stats tight">
        <Stat icon={Boxes} label={t(L, "ppeStatItems")} value={ppe.length} />
        <Stat icon={AlertTriangle} label={t(L, "ppeStatLow")} value={lowCount} tone={lowCount ? "red" : "green"} href={lowCount ? href(1, true) : undefined} />
        <Stat icon={UserCheck} label={t(L, "ppeStat30")} value={given30} tone="blue" href="/ppe/journal" />
        <Stat icon={ClipboardList} label={t(L, "ppeStatPeople")} value={people} tone="orange" href="/ppe/journal" />
      </div>

      <section className={`card ${lowCount && !onlyLow ? "alert" : ""}`}>
        {ppe.length === 0 ? (
          <Empty icon={PackageOpen} title={t(L, "ppeEmpty")} text={t(L, "ppeEmptyText")} href="/ppe/receive" action={t(L, "ppeAdd")} />
        ) : (
          <>
            <form className="search-row">
              <input type="search" enterKeyHint="search" name="q" defaultValue={q} placeholder={t(L, "ppeSearchItem")} />
              {onlyLow && <input type="hidden" name="low" value="1" />}
              <button className="btn ghost small">{t(L, "find")}</button>
              <Link href={href(1, !onlyLow)} className={`btn small ${onlyLow ? "" : "ghost"}`}>
                {t(L, "ppeOnlyLow")} <span className={`count ${onlyLow ? "on" : lowCount ? "red" : ""}`}>{lowCount}</span>
              </Link>
            </form>
            {rows.length === 0 ? (
              <Empty icon={SearchX} title={t(L, "itemsNoneFilter")} href="/ppe" action={t(L, "resetFilter")} compact />
            ) : (
              <>
              <ul className="stock-list phone-only">
                {rows.slice(from, to).map((p) => (
                  <li key={p.id}>
                    <Link href={`/ppe/${p.id}`} className="sl-name sl-link">
                      <b>{p.name}</b>
                      <span className="small muted">
                        {many ? `${p.orgName} · ` : ""}{t(L, "ppeGiven")}: {p.issued}{p.lent > 0 ? ` · ${t(L, "ppeAtSubs")}: ${p.lent}` : ""}
                      </span>
                    </Link>
                    <div className="sl-qty">
                      <b>{p.stock}</b> {p.unit}
                      {p.low && <div><span className="pill red">{t(L, "ppeLow")}</span></div>}
                    </div>
                    {p.stock > 0
                      ? <Link href={`/ppe/issue?ppe=${p.id}`} className="btn ghost small">{t(L, "ppeIssueShort")}</Link>
                      : <Link href={`/ppe/receive?ppe=${p.id}`} className="btn ghost small">{t(L, "ppeTabReceive")}</Link>}
                  </li>
                ))}
              </ul>
              <div className="scroll desk-only">
                <table>
                  <thead>
                    <tr>
                      <th>{t(L, "ppeItem")}</th>
                      {many && <th>{t(L, "org")}</th>}
                      <th className="num">{t(L, "ppeReceived")}</th>
                      <th className="num">{t(L, "ppeGiven")}</th>
                      <th className="num">{t(L, "ppeAtSubs")}</th>
                      <th className="num">{t(L, "ppeWrittenOffCol")}</th>
                      <th className="num">{t(L, "ppeLeft")}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(from, to).map((p) => (
                      <tr key={p.id}>
                        <td><Link href={`/ppe/${p.id}`} className="row-link">{p.name}</Link></td>
                        {many && <td>{p.orgName}</td>}
                        <td className="num">{p.received}</td>
                        <td className="num">{p.issued}</td>
                        <td className="num">{p.lent || "—"}</td>
                        <td className="num">{p.writtenOff || "—"}</td>
                        <td className="num">
                          <b>{p.stock}</b> {p.unit} {p.low && <span className="pill red">{t(L, "ppeLow")}</span>}
                        </td>
                        <td className="num">
                          <span className="row-actions">
                            {p.low && <Link href={`/ppe/receive?ppe=${p.id}`} className="link"><PackagePlus size={14} aria-hidden />{t(L, "ppeTabReceive")}</Link>}
                            {p.stock > 0 && <Link href={`/ppe/issue?ppe=${p.id}`} className="link">{t(L, "ppeIssueShort")} →</Link>}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
            <Pager page={page} pages={pages} href={href} total={rows.length}
              labels={{ prev: t(L, "pgPrev"), next: t(L, "pgNext"), of: t(L, "pgOf"), shown: t(L, "pgTotal") }} />
          </>
        )}
      </section>
    </>
  );
}

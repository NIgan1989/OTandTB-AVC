import Link from "next/link";
import { HardHat, SearchX } from "lucide-react";
import { Empty, PageHeader, Pager } from "@/components/ui";
import { fmtDate, t } from "@/lib/i18n";
import { loadPpe, MoveEdit, pageOf, PpeTabs } from "../shared";

/** СИЗ, вкладка «Журнал выдачи»: поиск и постраничный вывод. */
export default async function PpeJournalPage({ searchParams }: { searchParams: Promise<{ q?: string; p?: string }> }) {
  const { L, ppe, issues, many } = await loadPpe();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const ql = q.toLowerCase();
  const rows = ql ? issues.filter((i) => `${i.recipientName} ${i.ppeName} ${i.orgName}`.toLowerCase().includes(ql)) : issues;
  const { page, pages, from, to } = pageOf(sp.p, rows.length);
  const href = (n: number) => {
    const s = new URLSearchParams();
    if (q) s.set("q", q);
    if (n > 1) s.set("p", String(n));
    const str = s.toString();
    return str ? `/ppe/journal?${str}` : "/ppe/journal";
  };
  return (
    <>
      <PageHeader title={t(L, "ppeTitle")} hint={t(L, "ppeSub")} />
      <PpeTabs active="journal" L={L} ppe={ppe} issues={issues.length} />
      <section className="card">
        <h2>{t(L, "ppeIssuedList")}: {rows.length}</h2>
        <form className="search-row">
          <input type="search" enterKeyHint="search" name="q" defaultValue={q} placeholder={t(L, "ppeSearch")} />
          <button className="btn ghost small">{t(L, "find")}</button>
        </form>
        {rows.length === 0 ? (
          issues.length === 0
            ? <Empty icon={HardHat} title={t(L, "empty")} href="/ppe/issue" action={t(L, "ppeIssue")} compact />
            : <Empty icon={SearchX} title={t(L, "itemsNoneFilter")} href="/ppe/journal" action={t(L, "resetFilter")} compact />
        ) : (
          <>
          <ul className="stock-list phone-only">
            {rows.slice(from, to).map((i) => (
              <li key={i.id}>
                <div className="sl-name">
                  {i.workerId ? <Link href={`/workers/${i.workerId}`} className="row-link"><b>{i.recipientName}</b></Link> : <b>{i.recipientName}</b>}
                  <span className="small muted">{i.ppeName} · {i.qty} {i.unit}{many ? ` · ${i.orgName}` : ""}</span>
                  <div className="small muted">{fmtDate(i.createdAt)} · {i.issuedBy}</div>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {i.signature && <img className="sigimg" src={i.signature} alt={t(L, "signature")} style={{ marginTop: 0, maxWidth: 90 }} />}
                <MoveEdit L={L} id={i.id} />
              </li>
            ))}
          </ul>
          <div className="scroll desk-only">
            <table>
              <thead>
                <tr>
                  <th>{t(L, "ppeRecipient")}</th>
                  <th>{t(L, "ppeItem")}</th>
                  <th className="num">{t(L, "ppeQty")}</th>
                  <th>{t(L, "date")}</th>
                  <th>{t(L, "signature")}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(from, to).map((i) => (
                  <tr key={i.id}>
                    <td>{i.workerId ? <Link href={`/workers/${i.workerId}`} className="row-link">{i.recipientName}</Link> : i.recipientName}<div className="small muted">{i.recipientPosition}{many ? ` · ${i.orgName}` : ""}</div></td>
                    <td>{i.ppeName}</td>
                    <td className="num">{i.qty} {i.unit}</td>
                    <td>{fmtDate(i.createdAt)}<div className="small muted">{t(L, "ppeIssuedBy")}: {i.issuedBy}</div></td>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <td>{i.signature && <img className="sigimg" src={i.signature} alt={t(L, "signature")} style={{ marginTop: 0 }} />}</td>
                    <td className="num"><MoveEdit L={L} id={i.id} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
        <Pager page={page} pages={pages} href={href} total={rows.length}
          labels={{ prev: t(L, "pgPrev"), next: t(L, "pgNext"), of: t(L, "pgOf"), shown: t(L, "pgTotal") }} />
      </section>
    </>
  );
}

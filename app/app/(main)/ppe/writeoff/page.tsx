import Link from "next/link";
import { PackageMinus, SearchX } from "lucide-react";
import { AutoOpen } from "@/components/Modal";
import { CardHead, Empty, PageHeader, Pager, pagerLabels } from "@/components/ui";
import { listPpeMoves } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { urlWith } from "@/lib/paging";
import { MODAL, WriteoffModal } from "../forms";
import { loadPpe, MoveEdit, pageOf, PpeTabs } from "../shared";

/** СИЗ, вкладка «Списание»: износ, брак, утилизация с причиной и журнал списания. */
export default async function PpeWriteoffPage({ searchParams }: { searchParams: Promise<{ ppe?: string; q?: string; p?: string }> }) {
  const { L, all, ppe, issues, many } = await loadPpe();
  const sp = await searchParams;
  const pre = Number(sp.ppe) || undefined;
  const inStock = ppe.filter((p) => p.stock > 0);
  const rows = await listPpeMoves(all, ["WRITEOFF"]);
  const q = (sp.q ?? "").trim();
  const ql = q.toLowerCase();
  const shown = ql ? rows.filter((m) => `${m.ppeName} ${m.docNo} ${m.orgName} ${m.note}`.toLowerCase().includes(ql)) : rows;
  const { page, pages, from, to } = pageOf(sp.p, shown.length);
  const href = (n: number) => urlWith("/ppe/writeoff", { q, p: n });

  return (
    <>
      <PageHeader title={t(L, "ppeTitle")} hint={t(L, "ppeSub")} />
      <PpeTabs active="writeoff" L={L} ppe={ppe} issues={issues.length}
        actions={inStock.length > 0 ? <WriteoffModal L={L} ppe={ppe} many={many} trigger /> : undefined} />
      {pre && inStock.some((p) => p.id === pre) && <AutoOpen target={MODAL.writeoff} values={{ ppeId: pre }} />}
      <div>
        <section className="card">
          <CardHead title={<>{t(L, "ppeWriteoffList")} <span className="count">{rows.length}</span></>} />
          {rows.length > 0 && (
            <form className="search-row">
              <input type="search" enterKeyHint="search" name="q" defaultValue={q} placeholder={t(L, "ppeSearchWo")} />
              <button className="btn ghost small">{t(L, "find")}</button>
            </form>
          )}
          {shown.length === 0 ? (
            rows.length === 0
              ? <Empty icon={PackageMinus} title={t(L, "ppeWriteoffNone")} compact />
              : <Empty icon={SearchX} title={t(L, "itemsNoneFilter")} href="/ppe/writeoff" action={t(L, "resetFilter")} compact />
          ) : (
            <ul className="stock-list">
              {shown.slice(from, to).map((m) => (
                <li key={m.id}>
                  <div className="sl-name">
                    <Link href={`/ppe/${m.ppeId}`} className="row-link"><b>{m.ppeName}</b></Link>
                    <span className="small muted">
                      {tk(L, "pwr", m.reason)}{m.docNo ? ` · № ${m.docNo}` : ""}{many ? ` · ${m.orgName}` : ""}
                    </span>
                    {m.note && <span className="small">{m.note}</span>}
                    <div className="small muted">{fmtDate(m.createdAt)} · {m.issuedBy}</div>
                  </div>
                  <div className="sl-qty"><b>−{m.qty}</b> {m.unit}</div>
                  <MoveEdit L={L} id={m.id} />
                </li>
              ))}
            </ul>
          )}
          <Pager page={page} pages={pages} href={href} total={shown.length} labels={pagerLabels(L)} />
        </section>
      </div>
    </>
  );
}

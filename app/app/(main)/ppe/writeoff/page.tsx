import Link from "next/link";
import { PackageMinus, PackageOpen, SearchX } from "lucide-react";
import { writeOffPpeAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { CardHead, Empty, PageHeader, Pager, pagerLabels } from "@/components/ui";
import { listPpeMoves } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { urlWith } from "@/lib/paging";
import { PPE_WRITEOFF_REASONS } from "@/lib/rules";
import { loadPpe, MoveEdit, pageOf, PpeSelect, PpeTabs } from "../shared";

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
      <PpeTabs active="writeoff" L={L} ppe={ppe} issues={issues.length} />
      <div className="ppe-issue">
        <section className="card">
          <h2>{t(L, "ppeWriteoff")}</h2>
          <p className="hint">{t(L, "ppeWriteoffHint")}</p>
          {inStock.length === 0 ? (
            <Empty icon={PackageOpen} title={t(L, "ppeNothing")} text={t(L, "ppeNothingText")} href="/ppe/receive" action={t(L, "ppeReceive")} compact />
          ) : (
            <ActionForm action={writeOffPpeAction}>
              <div className="grid2">
                <label className="field"><span>{t(L, "ppeItem")}</span><PpeSelect list={inStock} L={L} many={many} value={pre} /></label>
                <label className="field"><span>{t(L, "ppeQty")}</span><input type="number" name="qty" min={1} defaultValue={1} required inputMode="numeric" /></label>
              </div>
              <div className="field" role="radiogroup" aria-label={t(L, "ppeReason")}>
                <span>{t(L, "ppeReason")}</span>
                <div className="opts">
                  {PPE_WRITEOFF_REASONS.map((r) => (
                    <label key={r} className="opt">
                      <input type="radio" name="reason" value={r} required />
                      <span className="opt-body"><b>{tk(L, "pwr", r)}</b></span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="grid2">
                <label className="field"><span>{t(L, "ppeDocNo")}</span><input type="text" name="docNo" maxLength={100} autoComplete="off" /></label>
                <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={500} /></label>
              </div>
              <button className="btn wide mt submit"><PackageMinus size={18} aria-hidden />{t(L, "ppeWriteoff")}</button>
            </ActionForm>
          )}
        </section>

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

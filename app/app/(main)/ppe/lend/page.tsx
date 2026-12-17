import Link from "next/link";
import { Handshake, PackageOpen, SearchX } from "lucide-react";
import { lendPpeAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PpeRecipient } from "@/components/PpeRecipient";
import { SignaturePad } from "@/components/SignaturePad";
import { CardHead, Empty, PageHeader, Pager, pagerLabels } from "@/components/ui";
import { listOrgs, listPpeMoves, listWorkerRefs } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { fmtDate, t, tk } from "@/lib/i18n";
import { urlWith } from "@/lib/paging";
import { lendState, type LendState } from "@/lib/rules";
import { fmtDay, LendPill, loadPpe, pageOf, PpeSelect, PpeTabs } from "../shared";

const FILTERS: ("ALL" | LendState)[] = ["ALL", "OPEN", "OVERDUE", "RETURNED"];

/** СИЗ, вкладка «Передача»: временная передача субподрядчикам на срок, журнал и возвраты. */
export default async function PpeLendPage({ searchParams }: { searchParams: Promise<{ ppe?: string; q?: string; s?: string; p?: string }> }) {
  const { u, L, all, ppe, issues, many } = await loadPpe();
  const sp = await searchParams;
  const pre = Number(sp.ppe) || undefined;
  const today = todayKz();
  const inStock = ppe.filter((p) => p.stock > 0);
  const kindOrder = { SUBCONTRACTOR: 0, PARTNER: 1, GROUP_COMPANY: 2 } as const;
  const orgs = (await listOrgs()).sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || a.name.localeCompare(b.name));
  const workers = await listWorkerRefs(u);

  const rows = await listPpeMoves(all, ["LEND"]);
  const filter = (FILTERS as string[]).includes(sp.s ?? "") ? (sp.s as (typeof FILTERS)[number]) : "ALL";
  const count = (f: (typeof FILTERS)[number]) => (f === "ALL" ? rows.length : rows.filter((m) => lendState(m, today) === f).length);
  const q = (sp.q ?? "").trim();
  const ql = q.toLowerCase();
  const shown = rows
    .filter((m) => filter === "ALL" || lendState(m, today) === filter)
    .filter((m) => !ql || `${m.toOrgName} ${m.recipientName} ${m.ppeName} ${m.note}`.toLowerCase().includes(ql));
  const { page, pages, from, to } = pageOf(sp.p, shown.length);
  const href = (n: number, s: string = filter) => urlWith("/ppe/lend", { s: s === "ALL" ? "" : s, q, p: n });

  return (
    <>
      <PageHeader title={t(L, "ppeTitle")} hint={t(L, "ppeSub")} />
      <PpeTabs active="lend" L={L} ppe={ppe} issues={issues.length} />
      <div className="ppe-issue">
        <section className="card">
          <h2>{t(L, "ppeLend")}</h2>
          <p className="hint">{t(L, "ppeLendHint")}</p>
          {inStock.length === 0 ? (
            <Empty icon={PackageOpen} title={t(L, "ppeNothing")} text={t(L, "ppeNothingText")} href="/ppe/receive" action={t(L, "ppeReceive")} compact />
          ) : (
            <ActionForm action={lendPpeAction} key={rows.length}>
              <div className="grid2">
                <label className="field"><span>{t(L, "ppeItem")}</span><PpeSelect list={inStock} L={L} many={many} value={pre} /></label>
                <label className="field"><span>{t(L, "ppeQty")}</span><input type="number" name="qty" min={1} defaultValue={1} required inputMode="numeric" /></label>
              </div>
              <label className="field">
                <span>{t(L, "ppeToOrg")}</span>
                <select name="toOrgId" required defaultValue="">
                  <option value="" disabled></option>
                  {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </label>
              <div className="grid2">
                <PpeRecipient workers={workers} labels={{ name: t(L, "ppeTaker"), position: t(L, "position"), linked: t(L, "ppeLinked") }} />
                <label className="field"><span>{t(L, "ppePeriod")}: {t(L, "ppeFrom").toLowerCase()}</span><input type="date" name="dateFrom" required defaultValue={today} /></label>
                <label className="field"><span>{t(L, "ppePeriod")}: {t(L, "ppeTo").toLowerCase()}</span><input type="date" name="dateTo" required min={today} /></label>
              </div>
              <label className="field">
                <span>{t(L, "ppePurpose")}</span>
                <textarea name="note" required maxLength={1000} rows={3} placeholder={t(L, "ppePurposePh")} />
              </label>
              <div className="field">
                <span>{t(L, "ppeTakerSign")}</span>
                <SignaturePad labels={{ hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: "" }} />
              </div>
              <button className="btn wide mt submit"><Handshake size={18} aria-hidden />{t(L, "ppeLend")}</button>
            </ActionForm>
          )}
        </section>

        <section className="card">
          <CardHead title={<>{t(L, "ppeLendList")} <span className="count">{rows.length}</span></>} />
          {rows.length > 0 && (
            <>
              <nav className="seg seg-links" aria-label={t(L, "status")}>
                {FILTERS.map((f) => (
                  <Link key={f} href={href(1, f)} className={filter === f ? "on" : ""} aria-current={filter === f ? "true" : undefined}>
                    {f === "ALL" ? t(L, "all") : tk(L, "lst", f)} <span className={`count ${f === "OVERDUE" && count(f) ? "red" : ""}`}>{count(f)}</span>
                  </Link>
                ))}
              </nav>
              <form className="search-row">
                <input type="search" enterKeyHint="search" name="q" defaultValue={q} placeholder={t(L, "ppeSearchLend")} />
                {filter !== "ALL" && <input type="hidden" name="s" value={filter} />}
                <button className="btn ghost small">{t(L, "find")}</button>
              </form>
            </>
          )}
          {shown.length === 0 ? (
            rows.length === 0
              ? <Empty icon={Handshake} title={t(L, "ppeLendNone")} compact />
              : <Empty icon={SearchX} title={t(L, "itemsNoneFilter")} href="/ppe/lend" action={t(L, "resetFilter")} compact />
          ) : (
            <ul className="stock-list">
              {shown.slice(from, to).map((m) => (
                <li key={m.id}>
                  <Link href={`/ppe/lend/${m.id}`} className="sl-name sl-link">
                    <b>{m.toOrgName}</b>
                    <span className="small muted">{m.ppeName} · {m.qty} {m.unit}{m.returned > 0 && m.returned < m.qty ? ` · ${t(L, "ppeOutstanding").toLowerCase()}: ${m.qty - m.returned}` : ""}</span>
                    <span className="small muted">{m.recipientName} · {fmtDay(m.dateFrom)} – {fmtDay(m.dateTo)}</span>
                  </Link>
                  <div className="sl-qty">
                    <LendPill L={L} m={m} today={today} />
                    <div className="small muted">{fmtDate(m.createdAt)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Pager page={page} pages={pages} href={(n) => href(n)} total={shown.length} labels={pagerLabels(L)} />
        </section>
      </div>
    </>
  );
}

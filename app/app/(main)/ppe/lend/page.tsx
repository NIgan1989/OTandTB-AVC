import Link from "next/link";
import { Handshake, SearchX } from "lucide-react";
import { AutoOpen } from "@/components/Modal";
import { CardHead, Empty, PageHeader, Pager, pagerLabels } from "@/components/ui";
import { listOrgs, listPpeMoves, listWorkerRefs } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { fmtDate, t, tk } from "@/lib/i18n";
import { urlWith } from "@/lib/paging";
import { lendState, type LendState } from "@/lib/rules";
import { LendModal, MODAL } from "../forms";
import { fmtDay, LendPill, loadPpe, pageOf, PpeTabs } from "../shared";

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
      <PpeTabs active="lend" L={L} ppe={ppe} issues={issues.length}
        actions={inStock.length > 0 ? <LendModal L={L} ppe={ppe} many={many} orgs={orgs} workers={workers} today={today} formKey={rows.length} trigger /> : undefined} />
      {pre && inStock.some((p) => p.id === pre) && <AutoOpen target={MODAL.lend} values={{ ppeId: pre }} />}
      <div>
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

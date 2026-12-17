import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil, Undo2 } from "lucide-react";
import { returnPpeAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { CardHead, PageHeader } from "@/components/ui";
import { listPpeMoves } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { fmtDate, t } from "@/lib/i18n";
import { fmtDay, LendPill, loadPpe, MoveEdit } from "../../shared";

/** Одна передача субподрядчику: подробности, возвраты и форма возврата. */
export default async function PpeLendItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { L, all } = await loadPpe();
  const id = Number((await params).id);
  const moves = await listPpeMoves(all, ["LEND", "RETURN"]);
  const m = moves.find((x) => x.id === id && x.kind === "LEND");
  if (!m) notFound();
  const returns = moves.filter((x) => x.kind === "RETURN" && x.lendId === m.id).reverse();
  const left = m.qty - m.returned;
  const today = todayKz();
  const row = (label: string, value: React.ReactNode) => value ? <div className="kv"><span className="muted">{label}</span><span>{value}</span></div> : null;

  return (
    <>
      <Link href="/ppe/lend" className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{t(L, "ppeLendList")}</Link>
      <PageHeader title={`${t(L, "ppeLendNo")} №${m.id}`} sub={`${m.toOrgName} · ${fmtDay(m.dateFrom)} – ${fmtDay(m.dateTo)}`}>
        <LendPill L={L} m={m} today={today} />
        <Link href={`/ppe/move/${m.id}`} className="btn ghost small" data-more><Pencil size={16} aria-hidden />{t(L, "ppeMoveOpen")}</Link>
      </PageHeader>
      <div className="ppe-issue">
        <section className="card">
          <div className="kv-list">
            {row(t(L, "ppeItem"), <Link href={`/ppe/${m.ppeId}`} className="row-link">{m.ppeName}</Link>)}
            {row(t(L, "ppeQty"), `${m.qty} ${m.unit}`)}
            {row(t(L, "ppeOutstanding"), `${left} ${m.unit}`)}
            {row(t(L, "ppeToOrg"), m.toOrgName)}
            {row(t(L, "ppeTaker"), m.workerId
              ? <Link href={`/workers/${m.workerId}`} className="row-link">{m.recipientName}</Link>
              : m.recipientName)}
            {row(t(L, "position"), m.recipientPosition)}
            {row(t(L, "ppePeriod"), `${fmtDay(m.dateFrom)} – ${fmtDay(m.dateTo)}`)}
            {row(t(L, "ppePurpose"), m.note)}
            {row(t(L, "ppeIssuedBy"), `${m.issuedBy}, ${fmtDate(m.createdAt)}`)}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {row(t(L, "signature"), m.signature && <img className="sigimg" src={m.signature} alt={t(L, "signature")} style={{ marginTop: 0 }} />)}
          </div>
        </section>
        <div>
          {left > 0 && (
            <section className="card">
              <h2>{t(L, "ppeReturnTitle")}</h2>
              <p className="hint">{t(L, "ppeReturnHint")}</p>
              <ActionForm action={returnPpeAction}>
                <input type="hidden" name="lendId" value={m.id} />
                <div className="grid2">
                  <label className="field"><span>{t(L, "ppeQty")}, {m.unit}</span><input type="number" name="qty" min={1} max={left} defaultValue={left} required inputMode="numeric" /></label>
                  <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>
                </div>
                <button className="btn wide submit"><Undo2 size={18} aria-hidden />{t(L, "ppeReturn")}</button>
              </ActionForm>
            </section>
          )}
          <section className="card">
            <CardHead title={<>{t(L, "ppeReturns")} <span className="count">{returns.length}</span></>} />
            {returns.length === 0 ? (
              <p className="muted small">{t(L, "empty")}</p>
            ) : (
              <ul className="mini-list">
                {returns.map((r) => (
                  <li key={r.id}>
                    <div>
                      <b>+{r.qty} {r.unit}</b>
                      <div className="small muted">{r.issuedBy}{r.note ? ` · ${r.note}` : ""}</div>
                    </div>
                    <span className="small muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(r.createdAt)}</span>
                    <MoveEdit L={L} id={r.id} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

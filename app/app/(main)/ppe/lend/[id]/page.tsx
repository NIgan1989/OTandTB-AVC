import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { ArrowLeft, Handshake, Pencil, Undo2 } from "lucide-react";
import { returnPpeAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Modal, ModalCancel } from "@/components/Modal";
import { listPpeMoves } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { fmtDate, t } from "@/lib/i18n";
import { fmtDay, LendPill, loadPpe, MoveEdit } from "../../shared";

const M_RETURN = "m-lend-return";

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
      <section className="card wk-hero">
        <div className="wk-hero-top">
          <span className="avatar xl orange" aria-hidden><Handshake size={28} strokeWidth={1.9} /></span>
          <div className="wk-hero-text">
            <h1>{t(L, "ppeLendNo")} №{m.id}</h1>
            <p className="wk-hero-sub">{m.ppeName} · {m.toOrgName}</p>
            <div className="wk-hero-pills"><LendPill L={L} m={m} today={today} /></div>
          </div>
        </div>
        <nav className="qa" aria-label={t(L, "ppeLendNo")}>
          {left > 0 && (
            <Modal id={M_RETURN} title={t(L, "ppeReturnTitle")} closeLabel={t(L, "close")} triggerClass="qa-btn primary"
              trigger={<><span className="qa-ico" aria-hidden><Undo2 size={20} strokeWidth={2} /></span><span className="qa-label">{t(L, "ppeReturn")}</span></>}>
              <p className="hint">{t(L, "ppeReturnHint")}</p>
              <ActionForm action={returnPpeAction}>
                <Fragment key={left}>
                  <input type="hidden" name="lendId" value={m.id} />
                  <div className="grid2">
                    <label className="field"><span>{t(L, "ppeQty")}, {m.unit}</span><input type="number" name="qty" min={1} max={left} defaultValue={left} required inputMode="numeric" /></label>
                    <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>
                  </div>
                </Fragment>
                <div className="form-actions modal-foot">
                  <ModalCancel label={t(L, "cancel")} />
                  <button className="btn submit"><Undo2 size={18} aria-hidden />{t(L, "ppeReturn")}</button>
                </div>
              </ActionForm>
            </Modal>
          )}
          <Link href={`/ppe/move/${m.id}`} className={`qa-btn ${left > 0 ? "" : "primary"}`}>
            <span className="qa-ico" aria-hidden><Pencil size={20} strokeWidth={2} /></span><span className="qa-label">{t(L, "ppeMoveOpen")}</span>
          </Link>
        </nav>
        <div className="kv-list hero-kv">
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
        {returns.length > 0 && (
          <>
            <h2 className="hero-sub-h">{t(L, "ppeReturns")} <span className="count">{returns.length}</span></h2>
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
          </>
        )}
      </section>
    </>
  );
}

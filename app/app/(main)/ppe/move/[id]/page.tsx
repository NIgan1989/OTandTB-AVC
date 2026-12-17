import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Handshake, PackageMinus, PackagePlus, Pencil, Trash2, Undo2, UserCheck, type LucideIcon } from "lucide-react";
import { editPpeMoveAction, removePpeMoveAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Modal, ModalCancel } from "@/components/Modal";
import { PpeRecipient } from "@/components/PpeRecipient";
import { listOrgs, listPpeMoves, listWorkerRefs } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { PPE_WRITEOFF_REASONS } from "@/lib/rules";
import { fmtDay, loadPpe } from "../../shared";

const BACK = { IN: "/ppe", OUT: "/ppe/journal", WRITEOFF: "/ppe/writeoff", LEND: "/ppe/lend", RETURN: "/ppe/lend" } as const;
const ICON: Record<string, LucideIcon> = { IN: PackagePlus, OUT: UserCheck, WRITEOFF: PackageMinus, LEND: Handshake, RETURN: Undo2 };
const TONE: Record<string, string> = { IN: "green", OUT: "blue", WRITEOFF: "grey", LEND: "orange", RETURN: "green" };
const M_EDIT = "m-move-edit";
const M_DEL = "m-move-del";

/**
 * Одна запись журнала СИЗ списком «поле — значение».
 * Кнопки «Изменить» и «Удалить» под шапкой открывают всплывающие окна; удаление возвращает остаток.
 */
export default async function PpeMovePage({ params }: { params: Promise<{ id: string }> }) {
  const { u, L, all, many } = await loadPpe();
  const id = Number((await params).id);
  const m = (await listPpeMoves(all)).find((x) => x.id === id);
  if (!m) notFound();
  const p = all.find((x) => x.id === m.ppeId)!;
  const system = m.reason === "RECOUNT" || m.reason === "DELETE";
  const back = m.kind === "LEND" ? `/ppe/lend/${m.id}` : m.kind === "RETURN" ? `/ppe/lend/${m.lendId}` : p.active ? `/ppe/${p.id}` : BACK[m.kind];
  const needsWorkers = m.kind === "OUT" || m.kind === "LEND";
  const workers = needsWorkers ? await listWorkerRefs(u) : [];
  const linked = workers.find((w) => w.id === m.workerId);
  const orgs = m.kind === "LEND" ? (await listOrgs()).filter((o) => o.id !== p.orgId) : [];
  const recipient = needsWorkers && (
    <PpeRecipient workers={workers}
      initial={linked && { ...linked, position: m.recipientPosition || linked.position }} defaultName={m.recipientName} defaultPosition={m.recipientPosition}
      labels={{ name: t(L, m.kind === "LEND" ? "ppeTaker" : "ppeRecipient"), position: t(L, "position"), linked: t(L, "ppeLinked") }} />
  );
  const Icon = ICON[m.kind];
  const row = (label: string, value: React.ReactNode) =>
    value ? <div className="kv"><span className="muted">{label}</span><span>{value}</span></div> : null;
  const person = m.recipientName && (m.workerId
    ? <Link href={`/workers/${m.workerId}`} className="row-link">{m.recipientName}</Link>
    : m.recipientName);

  return (
    <>
      <Link href={back} className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{t(L, "back")}</Link>
      <section className="card wk-hero">
        <div className="wk-hero-top">
          <span className={`avatar xl ${TONE[m.kind]}`} aria-hidden><Icon size={28} strokeWidth={1.9} /></span>
          <div className="wk-hero-text">
            <h1>{tk(L, "mk", m.kind)} №{m.id}</h1>
            <p className="wk-hero-sub">{m.ppeName} · {m.kind === "IN" || m.kind === "RETURN" ? "+" : "−"}{m.qty} {m.unit}</p>
          </div>
        </div>
        <nav className="qa" aria-label={t(L, "ppeMoveOpen")}>
          {!system && (
            <Modal id={M_EDIT} title={t(L, "ppeMoveEdit")} closeLabel={t(L, "close")} triggerClass="qa-btn primary"
              trigger={<><span className="qa-ico" aria-hidden><Pencil size={20} strokeWidth={2} /></span><span className="qa-label">{t(L, "edit")}</span></>}>
              <ActionForm action={editPpeMoveAction}>
                <input type="hidden" name="id" value={m.id} />
                <div className="grid2">
                  <label className="field"><span>{t(L, "ppeQty")}, {m.unit}</span><input type="number" name="qty" min={1} required defaultValue={m.qty} inputMode="numeric" /></label>
                  {m.kind === "WRITEOFF" && <label className="field"><span>{t(L, "ppeDocNo")}</span><input type="text" name="docNo" maxLength={100} defaultValue={m.docNo} /></label>}
                </div>
                {m.kind === "OUT" && recipient}
                {m.kind === "WRITEOFF" && (
                  <label className="field">
                    <span>{t(L, "ppeReason")}</span>
                    <select name="reason" required defaultValue={m.reason}>
                      {PPE_WRITEOFF_REASONS.map((r) => <option key={r} value={r}>{tk(L, "pwr", r)}</option>)}
                    </select>
                  </label>
                )}
                {m.kind === "LEND" && (
                  <>
                    <label className="field">
                      <span>{t(L, "ppeToOrg")}</span>
                      <select name="toOrgId" required defaultValue={m.toOrgId ?? ""}>
                        {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                      </select>
                    </label>
                    {recipient}
                    <div className="grid2">
                      <label className="field"><span>{t(L, "ppeFrom")}</span><input type="date" name="dateFrom" required defaultValue={m.dateFrom ?? ""} /></label>
                      <label className="field"><span>{t(L, "ppeTo")}</span><input type="date" name="dateTo" required defaultValue={m.dateTo ?? ""} /></label>
                    </div>
                  </>
                )}
                {m.kind === "LEND" ? (
                  <label className="field"><span>{t(L, "ppePurpose")}</span><textarea name="note" required maxLength={1000} rows={3} defaultValue={m.note} /></label>
                ) : (
                  <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={500} defaultValue={m.note} /></label>
                )}
                <div className="form-actions modal-foot">
                  <ModalCancel label={t(L, "cancel")} />
                  <button className="btn submit">{t(L, "save")}</button>
                </div>
              </ActionForm>
            </Modal>
          )}
          <Modal id={M_DEL} title={t(L, "ppeMoveRemove")} closeLabel={t(L, "close")} triggerClass="qa-btn danger"
            trigger={<><span className="qa-ico" aria-hidden><Trash2 size={20} strokeWidth={2} /></span><span className="qa-label">{t(L, "delete")}</span></>}>
            <p className="hint">{t(L, "ppeMoveRemoveHint")} {m.kind === "LEND" && m.returned > 0 ? t(L, "ppeMoveRemoveLend") : ""}</p>
            <ActionForm action={removePpeMoveAction}>
              <input type="hidden" name="id" value={m.id} />
              <div className="form-actions modal-foot">
                <ModalCancel label={t(L, "cancel")} />
                <button className="btn danger submit"><Trash2 size={16} aria-hidden />{t(L, "ppeDeleteConfirm")}</button>
              </div>
            </ActionForm>
          </Modal>
        </nav>
        {system && <p className="hint" style={{ margin: "12px 0 0" }}>{t(L, "ppeMoveLocked")}</p>}
      </section>

      <section className="card">
        <div className="kv-list">
          {row(t(L, "kind"), tk(L, "mk", m.kind))}
          {row(t(L, "ppeItem"), p.active ? <Link href={`/ppe/${m.ppeId}`} className="row-link">{m.ppeName}</Link> : m.ppeName)}
          {row(t(L, "ppeQty"), `${m.qty} ${m.unit}`)}
          {many && row(t(L, "org"), m.orgName)}
          {m.kind === "WRITEOFF" && row(t(L, "ppeReason"), tk(L, "pwr", m.reason))}
          {row(t(L, "ppeDocNo"), m.docNo && `№ ${m.docNo}`)}
          {row(t(L, "ppeToOrg"), m.toOrgName)}
          {row(t(L, m.kind === "LEND" ? "ppeTaker" : "ppeRecipient"), person)}
          {row(t(L, "position"), m.recipientPosition)}
          {row(t(L, "ppePeriod"), m.dateFrom && `${fmtDay(m.dateFrom)} – ${fmtDay(m.dateTo)}`)}
          {m.kind === "LEND" && row(t(L, "ppeOutstanding"), `${m.qty - m.returned} ${m.unit}`)}
          {row(t(L, m.kind === "LEND" ? "ppePurpose" : "note"), m.note)}
          {row(t(L, "ppeMoveBy"), `${m.issuedBy}, ${fmtDate(m.createdAt)}`)}
          {row(t(L, "ppeMoveEdited"), m.editedAt && fmtDate(m.editedAt))}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {row(t(L, "signature"), m.signature && <img className="sigimg" src={m.signature} alt={t(L, "signature")} style={{ marginTop: 0 }} />)}
        </div>
      </section>
    </>
  );
}

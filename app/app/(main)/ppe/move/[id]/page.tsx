import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { editPpeMoveAction, removePpeMoveAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PpeRecipient } from "@/components/PpeRecipient";
import { PageHeader } from "@/components/ui";
import { listOrgs, listPpeMoves, listWorkerRefs } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { PPE_WRITEOFF_REASONS } from "@/lib/rules";
import { loadPpe } from "../../shared";

const BACK = { IN: "/ppe/receive", OUT: "/ppe/journal", WRITEOFF: "/ppe/writeoff", LEND: "/ppe/lend", RETURN: "/ppe/lend" } as const;

/** Одна запись журнала СИЗ: правка полей и удаление с возвратом остатка. */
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

  return (
    <>
      <Link href={back} className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{t(L, "back")}</Link>
      <PageHeader
        title={`${tk(L, "mk", m.kind)} №${m.id}`}
        sub={[m.ppeName, many && m.orgName, `${fmtDate(m.createdAt)} · ${m.issuedBy}`, m.editedAt && `${t(L, "ppeMoveEdited")} ${fmtDate(m.editedAt)}`].filter(Boolean).join(" · ")}
      />
      <div className="ppe-forms">
        <section className="card">
          <h2>{t(L, "ppeMoveEdit")}</h2>
          {system ? (
            <p className="hint">{t(L, "ppeMoveLocked")}</p>
          ) : (
            <ActionForm action={editPpeMoveAction}>
              <input type="hidden" name="id" value={m.id} />
              <div className="grid2">
                <label className="field"><span>{t(L, "ppeQty")}, {m.unit}</span><input type="number" name="qty" min={1} required defaultValue={m.qty} inputMode="numeric" /></label>
                {m.kind === "WRITEOFF" && <label className="field"><span>{t(L, "ppeDocNo")}</span><input type="text" name="docNo" maxLength={100} defaultValue={m.docNo} /></label>}
                {m.kind === "OUT" && recipient}
              </div>
              {m.kind === "WRITEOFF" && (
                <div className="field" role="radiogroup" aria-label={t(L, "ppeReason")}>
                  <span>{t(L, "ppeReason")}</span>
                  <div className="opts">
                    {PPE_WRITEOFF_REASONS.map((r) => (
                      <label key={r} className="opt">
                        <input type="radio" name="reason" value={r} required defaultChecked={m.reason === r} />
                        <span className="opt-body"><b>{tk(L, "pwr", r)}</b></span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {m.kind === "LEND" && (
                <>
                  <label className="field">
                    <span>{t(L, "ppeToOrg")}</span>
                    <select name="toOrgId" required defaultValue={m.toOrgId ?? ""}>
                      {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </label>
                  <div className="grid2">
                    {recipient}
                    <label className="field"><span>{t(L, "ppePeriod")}: {t(L, "ppeFrom").toLowerCase()}</span><input type="date" name="dateFrom" required defaultValue={m.dateFrom ?? ""} /></label>
                    <label className="field"><span>{t(L, "ppePeriod")}: {t(L, "ppeTo").toLowerCase()}</span><input type="date" name="dateTo" required defaultValue={m.dateTo ?? ""} /></label>
                  </div>
                </>
              )}
              {m.kind === "LEND" ? (
                <label className="field"><span>{t(L, "ppePurpose")}</span><textarea name="note" required maxLength={1000} rows={3} defaultValue={m.note} /></label>
              ) : (
                <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={500} defaultValue={m.note} /></label>
              )}
              <button className="btn">{t(L, "save")}</button>
            </ActionForm>
          )}
        </section>
        <section className="card">
          <details className="danger-zone">
            <summary>{t(L, "ppeMoveRemove")}</summary>
            <p className="hint">{t(L, "ppeMoveRemoveHint")} {m.kind === "LEND" && m.returned > 0 ? t(L, "ppeMoveRemoveLend") : ""}</p>
            <ActionForm action={removePpeMoveAction}>
              <input type="hidden" name="id" value={m.id} />
              <button className="btn danger"><Trash2 size={16} aria-hidden />{t(L, "ppeDeleteConfirm")}</button>
            </ActionForm>
          </details>
        </section>
      </div>
    </>
  );
}

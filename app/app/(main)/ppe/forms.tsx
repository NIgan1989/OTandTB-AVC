import { Fragment } from "react";
import { Handshake, PackageMinus, PackagePlus, Plus, Trash2, UserCheck } from "lucide-react";
import { addPpeAction, deletePpeAction, issuePpeAction, lendPpeAction, receivePpeAction, updatePpeAction, writeOffPpeAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Modal, ModalCancel } from "@/components/Modal";
import { PpeRecipient } from "@/components/PpeRecipient";
import { SignaturePad } from "@/components/SignaturePad";
import type { Org, PpeRow, WorkerRef } from "@/lib/data";
import { t, tk, type Lang } from "@/lib/i18n";
import { PPE_WRITEOFF_REASONS } from "@/lib/rules";
import { PpeSelect } from "./shared";

/**
 * Формы склада СИЗ во всплывающих окнах. Одно окно на действие: кнопки в строках списка
 * открывают его с уже выбранной позицией (OpenModal values={{ ppeId }}).
 */
export const MODAL = { edit: "m-ppe-edit", del: "m-ppe-del", add: "m-ppe-add", receive: "m-ppe-receive", issue: "m-ppe-issue", writeoff: "m-ppe-writeoff", lend: "m-ppe-lend" } as const;

function Foot({ L, label, icon }: { L: Lang; label: string; icon?: React.ReactNode }) {
  return (
    <div className="form-actions modal-foot">
      <ModalCancel label={t(L, "cancel")} />
      <button className="btn submit">{icon}{label}</button>
    </div>
  );
}

export function AddPpeModal({ L, orgs, orgId, trigger = true }: { L: Lang; orgs: Org[]; orgId: number; trigger?: boolean }) {
  return (
    <Modal id={MODAL.add} title={t(L, "ppeAdd")} closeLabel={t(L, "close")}
      trigger={trigger ? <><Plus size={18} aria-hidden />{t(L, "add")}</> : undefined} triggerClass="btn ghost small">
      <p className="hint">{t(L, "ppeAddHint")}</p>
      <ActionForm action={addPpeAction}>
        <div className="fields-row add-row">
          <label className="field"><span>{t(L, "ppeItem")}</span><input type="text" name="name" required maxLength={200} /></label>
          <label className="field"><span>{t(L, "ppeUnit")}</span><input type="text" name="unit" defaultValue="шт" maxLength={20} /></label>
        </div>
        {orgs.length > 1 && (
          <label className="field">
            <span>{t(L, "org")}</span>
            <select name="orgId" required defaultValue={orgs.some((o) => o.id === orgId) ? orgId : orgs[0].id}>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
        )}
        {orgs.length === 1 && <input type="hidden" name="orgId" value={orgs[0].id} />}
        <div className="grid2">
          <label className="field"><span>{t(L, "ppeStartQty")}</span><input type="number" name="qty" min={0} defaultValue={0} inputMode="numeric" /></label>
          <label className="field"><span>{t(L, "ppeMin")}</span><input type="number" name="minQty" min={0} defaultValue={0} inputMode="numeric" /></label>
        </div>
        <Foot L={L} label={t(L, "add")} />
      </ActionForm>
    </Modal>
  );
}

export function ReceiveModal({ L, ppe, many }: { L: Lang; ppe: PpeRow[]; many: boolean }) {
  return (
    <Modal id={MODAL.receive} title={t(L, "ppeReceive")} closeLabel={t(L, "close")}>
      <p className="hint">{t(L, "ppeReceiveHint")}</p>
      <ActionForm action={receivePpeAction}>
        <label className="field"><span>{t(L, "ppeItem")}</span><PpeSelect list={ppe} L={L} many={many} /></label>
        <div className="fields-row qty-row">
          <label className="field"><span>{t(L, "ppeQty")}</span><input type="number" name="qty" min={1} required inputMode="numeric" /></label>
          <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>
        </div>
        <Foot L={L} label={t(L, "ppeTabReceive")} icon={<PackagePlus size={18} aria-hidden />} />
      </ActionForm>
    </Modal>
  );
}

export function IssueModal({ L, ppe, many, workers, formKey, trigger }: { L: Lang; ppe: PpeRow[]; many: boolean; workers: WorkerRef[]; formKey: number; trigger?: boolean }) {
  const inStock = ppe.filter((p) => p.stock > 0);
  return (
    <Modal id={MODAL.issue} title={t(L, "ppeIssue")} closeLabel={t(L, "close")}
      trigger={trigger ? <><UserCheck size={18} aria-hidden />{t(L, "ppeIssueShort")}</> : undefined} triggerClass="btn small" fab>
      <ActionForm action={issuePpeAction}>
        <div className="fields-row qty-row">
          <label className="field"><span>{t(L, "ppeItem")}</span><PpeSelect list={inStock} L={L} many={many} /></label>
          <label className="field"><span>{t(L, "ppeQty")}</span><input type="number" name="qty" min={1} defaultValue={1} required inputMode="numeric" /></label>
        </div>
        {/* key сбрасывает получателя и поле подписи после каждой выдачи; сама форма остаётся, чтобы окно закрылось */}
        <Fragment key={formKey}>
          <div className="grid2">
            <PpeRecipient workers={workers} labels={{ name: t(L, "ppeRecipient"), position: t(L, "position"), linked: t(L, "ppeLinked") }} />
          </div>
          <SignaturePad labels={{ hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: "" }} />
        </Fragment>
        <Foot L={L} label={t(L, "ppeIssueShort")} icon={<UserCheck size={18} aria-hidden />} />
      </ActionForm>
    </Modal>
  );
}

export function WriteoffModal({ L, ppe, many, trigger }: { L: Lang; ppe: PpeRow[]; many: boolean; trigger?: boolean }) {
  const inStock = ppe.filter((p) => p.stock > 0);
  return (
    <Modal id={MODAL.writeoff} title={t(L, "ppeWriteoff")} closeLabel={t(L, "close")}
      trigger={trigger ? <><PackageMinus size={18} aria-hidden />{t(L, "ppeWriteoffShort")}</> : undefined} triggerClass="btn small">
      <p className="hint">{t(L, "ppeWriteoffHint")}</p>
      <ActionForm action={writeOffPpeAction}>
        <div className="fields-row qty-row">
          <label className="field"><span>{t(L, "ppeItem")}</span><PpeSelect list={inStock} L={L} many={many} /></label>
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
        <Foot L={L} label={t(L, "ppeWriteoffShort")} icon={<PackageMinus size={18} aria-hidden />} />
      </ActionForm>
    </Modal>
  );
}

export function LendModal({ L, ppe, many, orgs, workers, today, formKey, trigger }: {
  L: Lang; ppe: PpeRow[]; many: boolean; orgs: Org[]; workers: WorkerRef[]; today: string; formKey: number; trigger?: boolean;
}) {
  const inStock = ppe.filter((p) => p.stock > 0);
  return (
    <Modal id={MODAL.lend} title={t(L, "ppeLend")} closeLabel={t(L, "close")}
      trigger={trigger ? <><Handshake size={18} aria-hidden />{t(L, "ppeLendShort")}</> : undefined} triggerClass="btn small">
      <p className="hint">{t(L, "ppeLendHint")}</p>
      <ActionForm action={lendPpeAction}>
        <Fragment key={formKey}>
        <div className="fields-row qty-row">
          <label className="field"><span>{t(L, "ppeItem")}</span><PpeSelect list={inStock} L={L} many={many} /></label>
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
          <textarea name="note" required maxLength={1000} rows={2} placeholder={t(L, "ppePurposePh")} />
        </label>
        <div className="field">
          <span>{t(L, "ppeTakerSign")}</span>
          <SignaturePad labels={{ hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: "" }} />
        </div>
        </Fragment>
        <Foot L={L} label={t(L, "ppeLendShort")} icon={<Handshake size={18} aria-hidden />} />
      </ActionForm>
    </Modal>
  );
}

/** Правка позиции и пересчёт остатка. Поля заполняет кнопка строки. */
export function EditPpeModal({ L }: { L: Lang }) {
  return (
    <Modal id={MODAL.edit} title={t(L, "ppeEdit")} closeLabel={t(L, "close")}>
      <ActionForm action={updatePpeAction}>
        <input type="hidden" name="id" />
        <div className="fields-row add-row">
          <label className="field"><span>{t(L, "ppeItem")}</span><input type="text" name="name" required maxLength={200} /></label>
          <label className="field"><span>{t(L, "ppeUnit")}</span><input type="text" name="unit" maxLength={20} /></label>
        </div>
        <div className="grid2">
          <label className="field"><span>{t(L, "ppeMin")}</span><input type="number" name="minQty" min={0} inputMode="numeric" /></label>
          <label className="field"><span>{t(L, "ppeActual")}</span><input type="number" name="actual" min={0} inputMode="numeric" /></label>
        </div>
        <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>
        <p className="hint">{t(L, "ppeRecountHint")}</p>
        <Foot L={L} label={t(L, "save")} />
      </ActionForm>
    </Modal>
  );
}

/** Подтверждение удаления позиции. Остаток списывается с причиной «удаление позиции». */
export function DeletePpeModal({ L }: { L: Lang }) {
  return (
    <Modal id={MODAL.del} title={t(L, "ppeDelete")} closeLabel={t(L, "close")}>
      <ActionForm action={deletePpeAction}>
        <input type="hidden" name="id" />
        <label className="field"><span>{t(L, "ppeItem")}</span><input type="text" name="title" readOnly tabIndex={-1} /></label>
        <p className="hint">{t(L, "ppeDeleteHint")} {t(L, "ppeDeleteStockAll")}</p>
        <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>
        <div className="form-actions modal-foot">
          <ModalCancel label={t(L, "cancel")} />
          <button className="btn danger"><Trash2 size={18} aria-hidden />{t(L, "ppeDeleteConfirm")}</button>
        </div>
      </ActionForm>
    </Modal>
  );
}

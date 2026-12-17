import Link from "next/link";
import { Modal } from "@/components/Modal";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2, UserCheck, UserMinus } from "lucide-react";
import { deleteWorkerAction, toggleWorkerAction, updateWorkerAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { CardHead, PageHeader } from "@/components/ui";
import { ProfessionChecks } from "@/components/Workers";
import { requireUser } from "@/lib/auth";
import { getWorker, listCertTypes, listProfessions } from "@/lib/data";
import { t } from "@/lib/i18n";

/**
 * Правка данных сотрудника отдельным экраном: открывается кнопкой «Изменить» в шапке карточки.
 * После сохранения возвращает на карточку. Внизу увольнение и удаление, как в «Контактах» телефона.
 */
export default async function EditWorkerPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const w = await getWorker(u, Number((await params).id));
  if (!w) notFound();
  const L = u.lang;
  const profs = await listProfessions();
  const personal = (await listCertTypes()).filter((c) => !c.forAll);
  const back = `/workers/${w.id}`;
  return (
    <div className="form-wrap">
      <Link href={back} className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{w.fullName}</Link>
      <PageHeader title={t(L, "wkEdit")} sub={[w.fullName, w.orgName].join(" · ")} />
      <ActionForm action={updateWorkerAction}>
        <input type="hidden" name="id" value={w.id} />
        <input type="hidden" name="back" value={back} />
        <section className="card">
          <label className="field"><span>{t(L, "fullName")}</span><input type="text" name="fullName" required maxLength={200} defaultValue={w.fullName} autoComplete="off" /></label>
          <div className="grid2">
            <label className="field"><span>{t(L, "wkIin")}</span><input type="text" name="iin" inputMode="numeric" maxLength={14} defaultValue={w.iin} autoComplete="off" /></label>
            <label className="field"><span>{t(L, "wkPhone")}</span><input type="tel" name="phone" maxLength={40} defaultValue={w.phone} /></label>
          </div>
          <label className="field"><span>{t(L, "position")}</span><input type="text" name="position" maxLength={200} defaultValue={w.position} /></label>
          <ProfessionChecks profs={profs} lang={L} selected={w.professionIds} />
          {/* Документы, обязательные лично этому сотруднику: то, что не требуется всем и не следует из профессии. */}
          <input type="hidden" name="withCerts" value="1" />
          {personal.length > 0 && (
            <div className="field">
              <span>{t(L, "wkExtraCerts")}</span>
              <div className="chips">
                {personal.map((c) => (
                  <label key={c.id} className="chip">
                    <input type="checkbox" name="certs" value={c.id} defaultChecked={w.extraCertIds.includes(c.id)} />
                    <span>{L === "kk" && c.nameKk ? c.nameKk : c.nameRu}</span>
                  </label>
                ))}
              </div>
              <p className="hint">{t(L, "wkExtraHint")}</p>
            </div>
          )}
          <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={500} defaultValue={w.note} /></label>
        </section>
        <div className="form-actions">
          <Link href={back} className="btn ghost">{t(L, "cancel")}</Link>
          <button className="btn submit">{t(L, "save")}</button>
        </div>
      </ActionForm>

      <section className="card mt">
        <CardHead title={t(L, "wkLeaveTitle")} />
        <p className="hint" style={{ marginTop: -6 }}>{t(L, w.active ? "wkDismissHint" : "wkRestoreHint")}</p>
        <form action={toggleWorkerAction}>
          <input type="hidden" name="id" value={w.id} />
          <button className="btn ghost small">{w.active ? <UserMinus size={16} aria-hidden /> : <UserCheck size={16} aria-hidden />}{t(L, w.active ? "wkDismiss" : "wkRestore")}</button>
        </form>
        <Modal id="m-wk-del" title={t(L, "wkDelete")} closeLabel={t(L, "close")} triggerClass="btn ghost small danger-text" trigger={<><Trash2 size={16} aria-hidden />{t(L, "wkDelete")}</>}>
          <p className="hint">{t(L, "wkDeleteHint")}</p>
          <ActionForm action={deleteWorkerAction}>
            <input type="hidden" name="id" value={w.id} />
            <button className="btn danger">{t(L, "wkDeleteConfirm")}</button>
          </ActionForm>
        </Modal>
      </section>
    </div>
  );
}

import { notFound } from "next/navigation";
import { createWorkerAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PageHeader } from "@/components/ui";
import { ProfessionChecks } from "@/components/Workers";
import { requireUser } from "@/lib/auth";
import { listOrgs, listProfessions } from "@/lib/data";
import { t } from "@/lib/i18n";
import { canManageWorkers } from "@/lib/rules";

export default async function NewWorkerPage() {
  const u = await requireUser();
  const orgs = (await listOrgs()).filter((o) => canManageWorkers(u, o));
  if (orgs.length === 0) notFound();
  const L = u.lang;
  const profs = await listProfessions();
  return (
    <div className="form-wrap">
      <PageHeader title={t(L, "wkAdd")} hint={t(L, "wkSub")} />
      <ActionForm action={createWorkerAction}>
        <section className="card">
          <label className="field">
            <span>{t(L, "org")}</span>
            <select name="orgId" required defaultValue={orgs.some((o) => o.id === u.orgId) ? u.orgId : ""}>
              <option value="" disabled></option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          <div className="grid2">
            <label className="field"><span>{t(L, "fullName")}</span><input type="text" name="fullName" required maxLength={200} autoComplete="off" /></label>
            <label className="field"><span>{t(L, "wkIin")}</span><input type="text" name="iin" inputMode="numeric" maxLength={14} pattern="\d{12}" autoComplete="off" /></label>
            <label className="field"><span>{t(L, "position")}</span><input type="text" name="position" maxLength={200} /></label>
            <label className="field"><span>{t(L, "wkPhone")}</span><input type="tel" name="phone" maxLength={40} /></label>
          </div>
          <ProfessionChecks profs={profs} lang={L} />
          <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={500} /></label>
        </section>
        <button className="btn wide submit">{t(L, "wkAdd")}</button>
      </ActionForm>
    </div>
  );
}

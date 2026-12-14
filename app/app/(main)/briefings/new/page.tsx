import { Empty, PageHeader } from "@/components/ui";
import { notFound } from "next/navigation";
import { createBriefingAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { requireUser } from "@/lib/auth";
import { listOrgs } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { t, tk } from "@/lib/i18n";
import { BRIEFING_TYPES, canConductBriefing } from "@/lib/rules";

export default async function NewBriefingPage() {
  const u = await requireUser();
  const orgs = (await listOrgs()).filter((o) => canConductBriefing(u, o));
  if (orgs.length === 0) notFound();
  const L = u.lang;
  const today = todayKz();
  return (
    <div className="form-wrap">
      <PageHeader title={t(L, "brNew")} hint={t(L, "brNewSub")} />
      <section className="card">
        <h2>{t(L, "brProcedure")}</h2>
        <ol style={{ margin: 0, paddingLeft: 20 }}>
          <li>{t(L, "brStep1")}</li>
          <li>{t(L, "brStep2")}</li>
          <li>{t(L, "brStep3")}</li>
          <li>{t(L, "brStep4")}</li>
        </ol>
      </section>
      <ActionForm action={createBriefingAction}>
        <section className="card">
          <div className="field" role="radiogroup" aria-label={t(L, "brType")}>
            <span>{t(L, "brType")}</span>
            <div className="opts">
              {BRIEFING_TYPES.map((bt) => (
                <label key={bt} className="opt">
                  <input type="radio" name="type" value={bt} required />
                  <span className="opt-body">
                    <b>{tk(L, "bt", bt)}</b>
                    <span className="small muted">{tk(L, "bh", bt)}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <label className="field">
            <span>{t(L, "brOrg")}</span>
            <select name="orgId" required defaultValue={orgs.some((o) => o.id === u.orgId) ? u.orgId : ""}>
              <option value="" disabled></option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t(L, "brTopic")}</span>
            <textarea name="topic" rows={3} required />
          </label>
          <label className="field">
            <span>{t(L, "brReason")}</span>
            <textarea name="reason" rows={2} />
          </label>
          <label className="field">
            <span>{t(L, "place")}</span>
            <input type="text" name="place" maxLength={300} />
          </label>
          <label className="field">
            <span>{t(L, "brHeldOn")}</span>
            <input type="date" name="heldOn" defaultValue={today} max={today} required />
          </label>
        </section>
        <button className="btn wide submit">{t(L, "brStart")}</button>
      </ActionForm>
    </div>
  );
}

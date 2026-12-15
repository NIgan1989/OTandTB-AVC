import Link from "next/link";
import { notFound } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { createPermitAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { FileDrop } from "@/components/FileDrop";
import { FormSteps } from "@/components/FormSteps";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getPermit, getPermitParts, listOrgs, listPeopleNames, listPermits } from "@/lib/data";
import { t, tk } from "@/lib/i18n";
import { ABVR_MEASURES, ABVR_RISKS, REPAIR_EXTRA_DEFAULT, REPAIR_MEASURES } from "@/lib/permitTemplate";
import {
  APPROVERS, canEditPermit, canWritePermit, canWritePermitFor, CONTROL_HOURS, requiredApprovers, WORK_TYPES,
} from "@/lib/rules";

// Оформление наряда-допуска по Правилам ПР-III-ЗУ-01.09-05 в четыре шага: участники, работы и мероприятия,
// анализ безопасного выполнения работ (АБВР), схема. Тот же экран исправляет наряд до его выдачи.
export default async function NewPermitPage({ searchParams }: { searchParams: Promise<{ from?: string; edit?: string }> }) {
  const u = await requireUser();
  if (!canWritePermit(u)) notFound();
  const L = u.lang;
  const sp = await searchParams;

  const edit = sp.edit ? await getPermit(u, Number(sp.edit)) : null;
  if (sp.edit) {
    if (!edit) notFound();
    const parts = await getPermitParts(edit.id);
    if (!canEditPermit(u, edit, new Set(parts.sign.keys()))) notFound();
  }
  const orgs = (await listOrgs()).filter((o) => o.active && canWritePermitFor(u, o));
  if (orgs.length === 0) notFound();
  const earlier = edit ? [] : (await listPermits(u)).filter((p) => p.status !== "CANCELLED").slice(0, 30);
  const src = edit ?? (sp.from ? await getPermit(u, Number(sp.from)) : null);
  const people = await listPeopleNames();
  const d = src?.data ?? {};
  const x = src && !src.legacy ? src.extra : null;
  const types = new Set(x?.types ?? []);
  const approvals = new Set(x?.approvals ?? []);
  const risks = new Set(x?.abvr?.risks ?? []);
  const measures = new Set(x?.abvr?.measures ?? []);
  const required = new Set(requiredApprovers(x?.types ?? []));

  const person = (n: string, title: string, role: string, posLabel: string, name: string, pos: string, posKey = `${role}Position`, hint?: string) => (
    <fieldset className="pperson">
      <legend>{n}. {title}</legend>
      {hint && <p className="hint">{hint}</p>}
      <div className="grid2">
        <label className="field">
          <span>{t(L, "permFio")}</span>
          <input type="text" name={`${role}Name`} list="permit-people" required maxLength={200} defaultValue={name} autoComplete="off" />
        </label>
        <label className="field">
          <span>{posLabel}</span>
          <input type="text" name={posKey} maxLength={400} defaultValue={pos} />
        </label>
      </div>
    </fieldset>
  );

  const stepPeople = (
    <section className="card">
      <h2>{t(L, "permPeople")}</h2>
      <p className="hint">{t(L, "permPeopleHint")}</p>
      <label className="field">
        <span>{t(L, "permOrg")}</span>
        <select name="orgId" required defaultValue={src?.orgId ?? (orgs.some((o) => o.id === u.orgId) ? u.orgId : "")}>
          <option value="" disabled></option>
          {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </label>
      {person("6", t(L, "permIssuer"), "issuer", t(L, "permPosition"), src?.issuerName ?? "", src?.issuerPosition ?? "")}
      {person("3", t(L, "permAdmitter"), "admitter", t(L, "permPosition"), src?.admitterName ?? u.name, src?.admitterPosition ?? u.position)}
      {person("4", t(L, "permManager"), "manager", t(L, "permPosition"), src?.managerName ?? "", src?.managerPosition ?? "")}
      {person("1", t(L, "permProducer"), "producer", t(L, "permProducerInfo"), src?.producerName ?? "", src?.producerInfo ?? "", "producerInfo", t(L, "permProducerRule"))}
      <p className="hint"><TriangleAlert size={14} aria-hidden /> {t(L, "permRolesRule")}</p>
    </section>
  );

  const stepWork = (
    <>
      <section className="card">
        <h2>{t(L, "permTypes")}</h2>
        <p className="hint">{t(L, "permTypesHint")}</p>
        <div className="chips">
          {WORK_TYPES.map((k) => (
            <label key={k} className="chip">
              <input type="checkbox" name={`type_${k}`} defaultChecked={types.has(k)} />
              <span>{tk(L, "wt", k)}</span>
            </label>
          ))}
        </div>
        <label className="check mt">
          <input type="checkbox" name="hose" defaultChecked={x?.hose ?? false} />
          <span>{t(L, "permHose")}</span>
        </label>
      </section>

      <section className="card">
        <h2>{t(L, "permWork")}</h2>
        <label className="field">
          <span>2. Допускается к выполнению</span>
          <textarea name="place" rows={3} required maxLength={6000} defaultValue={d.place ?? ""}
            placeholder="Место работы, наименование оборудования, краткое содержание объема работ" />
        </label>
        <h3 className="section-title">5. Мероприятия для обеспечения безопасности работ</h3>
        {REPAIR_MEASURES.map((m) => (
          <label key={m.key} className="field">
            <span>{m.no}. {m.label.replace(/:$/, "")}</span>
            <textarea name={m.key} rows={m.key === "extra" ? 8 : 2} maxLength={6000} placeholder={m.cap.replace(/^\(|\)$/g, "")}
              defaultValue={d[m.key] ?? (m.key === "extra" ? REPAIR_EXTRA_DEFAULT : "")} />
          </label>
        ))}
        <label className="field">
          <span>{t(L, "permControl")}</span>
          <select name="control" defaultValue={x?.control || "4"}>
            {CONTROL_HOURS.map((h) => <option key={h} value={h}>{t(L, "permControlEvery").replace("{h}", h)}</option>)}
          </select>
          <small className="hint">{t(L, "permControlHint")}</small>
        </label>
      </section>

      <section className="card">
        <h2>8. {t(L, "permApprovals")}</h2>
        <p className="hint">{t(L, "permApprovalsHint")}</p>
        <div className="chips">
          {APPROVERS.map((k) => (
            <label key={k} className="chip">
              <input type="checkbox" name={`appr_${k}`} defaultChecked={approvals.has(k) || required.has(k)} />
              <span>{tk(L, "appr", k)}</span>
            </label>
          ))}
        </div>
      </section>
    </>
  );

  const group = (title: string, prefix: "risk" | "measure", cols: { title: string; items: string[] }[], on: Set<string>, other: string, otherName: string) => (
    <section className="card">
      <h2>{title}</h2>
      {cols.map((c) => (
        <details key={c.title} className="abvr-col" open={c.items.some((i) => on.has(i))}>
          <summary>{c.title} <span className="count">{c.items.filter((i) => on.has(i)).length || ""}</span></summary>
          <div className="chips">
            {c.items.map((i) => (
              <label key={i} className="chip wide">
                <input type="checkbox" name={prefix} value={i} defaultChecked={on.has(i)} />
                <span>{i}</span>
              </label>
            ))}
          </div>
        </details>
      ))}
      <label className="field mt">
        <span>{t(L, "permAbvrOther")}</span>
        <textarea name={otherName} rows={2} maxLength={2000} defaultValue={other} />
      </label>
    </section>
  );

  const stepAbvr = (
    <>
      <p className="hint">{t(L, "permAbvrHint")}</p>
      {group(t(L, "permAbvrRisks"), "risk", ABVR_RISKS, risks, x?.abvr?.otherRisks ?? "", "otherRisks")}
      {group(t(L, "permAbvrMeasures"), "measure", ABVR_MEASURES, measures, x?.abvr?.otherMeasures ?? "", "otherMeasures")}
    </>
  );

  const stepScheme = (
    <section className="card">
      <h2>{t(L, "permScheme")}</h2>
      <p className="hint">{t(L, "permSchemeRule")}</p>
      {edit?.schemeId && <p className="hint">{t(L, "permSchemeKept")}</p>}
      <FileDrop name="scheme" accept="image/jpeg,image/png,image/webp,application/pdf" label={t(L, "filePick")} hint={t(L, "fileDrag")} />
      <p className="hint mt">{t(L, edit ? "permEditHint" : "permCreateHint")}</p>
    </section>
  );

  return (
    <div className="form-wrap">
      <p className="back"><Link href={edit ? `/permits/${edit.id}` : "/permits"}>{edit ? `${t(L, "permNumber")} ${edit.number}` : t(L, "permTitle")}</Link></p>
      <PageHeader title={edit ? t(L, "permEdit") : t(L, "permNew")} hint={t(L, "permRulesRef")} />

      {!edit && earlier.length > 0 && (
        <section className="card">
          <form method="get" className="row">
            <select name="from" defaultValue={src?.id ?? ""} style={{ flex: 1, minWidth: 200 }} aria-label={t(L, "permCopy")}>
              <option value="">{t(L, "permCopy")}…</option>
              {earlier.map((p) => (
                <option key={p.id} value={p.id}>{p.number} · {(p.data.place ?? "").slice(0, 60)}</option>
              ))}
            </select>
            <button className="btn ghost">{t(L, "permCopy")}</button>
          </form>
          <p className="hint">{t(L, "permCopyHint")}</p>
        </section>
      )}

      <datalist id="permit-people">
        {people.map((p) => <option key={p.name} value={p.name}>{p.position}</option>)}
      </datalist>

      <ActionForm action={createPermitAction}>
        {edit && <input type="hidden" name="editId" value={edit.id} />}
        <FormSteps
          labels={{ next: t(L, "next"), back: t(L, "back"), step: t(L, "permStepsLabel") }}
          steps={[
            { key: "people", title: t(L, "permStepPeople"), content: stepPeople },
            { key: "work", title: t(L, "permStepWork"), content: stepWork },
            { key: "abvr", title: t(L, "permStepAbvr"), content: stepAbvr },
            { key: "scheme", title: t(L, "permScheme"), content: stepScheme },
          ]}
          submit={<button className="btn submit">{t(L, edit ? "permSaveEdit" : "permCreate")}</button>}
        />
      </ActionForm>
    </div>
  );
}

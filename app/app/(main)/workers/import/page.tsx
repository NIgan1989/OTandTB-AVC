import { notFound } from "next/navigation";
import { Download, FileSpreadsheet, Lightbulb, Upload } from "lucide-react";
import { importWorkersAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { ExcelSample } from "@/components/ExcelSample";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listCertTypes, listOrgs, listProfessions } from "@/lib/data";
import { t } from "@/lib/i18n";
import { canManageWorkers } from "@/lib/rules";

export default async function ImportWorkersPage() {
  const u = await requireUser();
  const orgs = (await listOrgs()).filter((o) => canManageWorkers(u, o));
  if (orgs.length === 0) notFound();
  const types = await listCertTypes();
  const crane = (await listProfessions()).find((p) => p.nameRu.startsWith("Машинист"));
  const L = u.lang;
  // Колонки шаблона с пояснением: что обязательно и как писать.
  const cols: [string, string, boolean][] = [
    [t(L, "impColName"), t(L, "impColNameHint"), true],
    [t(L, "impColIin"), t(L, "impColIinHint"), false],
    [t(L, "impColPos"), t(L, "impColPosHint"), false],
    [t(L, "impColPhone"), t(L, "impColPhoneHint"), false],
    [t(L, "impColProf"), t(L, "impColProfHint"), false],
    [t(L, "impColOrg"), t(L, "impColOrgHint"), false],
    [`${types.slice(0, 2).map((x) => x.nameRu).join(", ")}${types.length > 2 ? "…" : ""} ${t(L, "impColDocSuffix")}`, t(L, "impColDocHint"), false],
  ];
  return (
    <div className="form-wrap">
      <PageHeader title={t(L, "wkImport")} hint={t(L, "wkImportSub")} />

      <ol className="steps">
        <li>
          <span className="step-n">1</span>
          <div>
            <b>{t(L, "impStep1")}</b>
            <p className="muted small">{t(L, "impStep1Text")}</p>
            <div className="row">
              <a className="btn small" href="/workers-template" download><Download size={16} aria-hidden />{t(L, "impDownloadXlsx")}</a>
              <a className="link small" href="/workers-template?csv=1" download>{t(L, "impDownloadCsv")}</a>
            </div>
          </div>
        </li>
        <li>
          <span className="step-n">2</span>
          <div>
            <b>{t(L, "impStep2")}</b>
            <p className="muted small">{t(L, "impStep2Text")}</p>
          </div>
        </li>
        <li>
          <span className="step-n">3</span>
          <div>
            <b>{t(L, "impStep3")}</b>
            <p className="muted small">{t(L, "impStep3Text")}</p>
          </div>
        </li>
      </ol>

      <section className="card">
        <ExcelSample lang={L} docCol={types[0] ? `${types[0].nameRu} до` : undefined} prof={crane?.nameRu} download={false} />
      </section>

      <ActionForm action={importWorkersAction}>
        <section className="card">
          <label className="field">
            <span>{t(L, "wkDefaultOrg")}</span>
            <select name="orgId" defaultValue={orgs.some((o) => o.id === u.orgId) ? u.orgId : orgs.length === 1 ? orgs[0].id : ""}>
              <option value="">—</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <small className="hint">{t(L, "impOrgHint")}</small>
          </label>
          <label className="field drop">
            <FileSpreadsheet size={28} strokeWidth={1.6} aria-hidden />
            <span>{t(L, "wkFile")}</span>
            <small className="hint">{t(L, "impFileHint")}</small>
            <input type="file" name="file" required accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" />
          </label>
        </section>
        <button className="btn wide submit"><Upload size={18} aria-hidden />{t(L, "wkUpload")}</button>
      </ActionForm>

      <section className="card">
        <h2 className="row" style={{ gap: 8, marginTop: 0 }}><Lightbulb size={18} aria-hidden />{t(L, "impColsTitle")}</h2>
        <ul className="cols-help">
          {cols.map(([name, hint, req]) => (
            <li key={name}>
              <b>{name}</b>{req && <span className="pill red">{t(L, "impRequired")}</span>}
              <span className="muted small">{hint}</span>
            </li>
          ))}
        </ul>
        <p className="hint">{t(L, "impRepeatHint")}</p>
      </section>

    </div>
  );
}

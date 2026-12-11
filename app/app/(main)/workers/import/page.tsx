import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { importWorkersAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listOrgs } from "@/lib/data";
import { t } from "@/lib/i18n";
import { canManageWorkers } from "@/lib/rules";
import { FileDrop } from "@/components/FileDrop";

export default async function ImportWorkersPage() {
  const u = await requireUser();
  const orgs = (await listOrgs()).filter((o) => canManageWorkers(u, o));
  if (orgs.length === 0) notFound();
  const L = u.lang;
  return (
    <div className="form-wrap">
      <PageHeader title={t(L, "wkImport")} sub={t(L, "wkImportSub")} />
      <section className="card">
        <p style={{ marginTop: 0 }}>{t(L, "wkTemplateHint")}</p>
        <a className="btn ghost small" href="/workers-template" download><Download size={16} aria-hidden />{t(L, "wkTemplate")}</a>
      </section>
      <ActionForm action={importWorkersAction}>
        <section className="card">
          <label className="field">
            <span>{t(L, "wkDefaultOrg")}</span>
            <select name="orgId" defaultValue={orgs.some((o) => o.id === u.orgId) ? u.orgId : ""}>
              <option value="">—</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{t(L, "wkFile")}</span>
            <FileDrop name="file" required accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" label={t(L, "filePick")} hint={t(L, "fileDrag")} />
          </label>
        </section>
        <button className="btn wide submit">{t(L, "wkUpload")}</button>
      </ActionForm>
    </div>
  );
}

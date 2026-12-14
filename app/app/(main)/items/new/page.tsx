import { Empty, PageHeader } from "@/components/ui";
import { createItemAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { IssueFields } from "@/components/IssueFields";
import { PhotoInput } from "@/components/PhotoInput";
import { requireUser } from "@/lib/auth";
import { listCategories, listOrgs } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { t, tk } from "@/lib/i18n";
import { canReportOn, ORG_KINDS } from "@/lib/rules";

export default async function NewItemPage() {
  const u = await requireUser();
  const L = u.lang;
  const orgs = (await listOrgs()).filter((o) => canReportOn(u, o));
  const categories = await listCategories();
  // Инженер ТБ и администратор могут выдать предписание сразу, остальные отправляют сообщение на рассмотрение.
  const mayIssue = u.role === "ADMIN" || (u.role === "TB" && u.orgKind === "GROUP_COMPANY");
  return (
    <div className="form-wrap">
      <PageHeader title={t(L, "reportViolation")} hint={t(L, "newItemSub")} />
      <ActionForm action={createItemAction}>
        <section className="card">
          <div className="field">
            <span>{t(L, "photo")}</span>
            <PhotoInput label={t(L, "photoGallery")} camera={t(L, "photoCamera")} hint={t(L, "photoHint")} />
          </div>
          <label className="field">
            <span>{t(L, "category")}</span>
            <select name="categoryId" required defaultValue="">
              <option value="" disabled>{t(L, "categoryPick")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{L === "kk" && c.nameKk ? c.nameKk : c.nameRu}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t(L, "whoViolated")}</span>
            <select name="targetOrgId" required defaultValue="">
              <option value="" disabled></option>
              {ORG_KINDS.map((k) => {
                const list = orgs.filter((o) => o.kind === k);
                return list.length ? (
                  <optgroup key={k} label={tk(L, "kind", k)}>
                    {list.map((o) => (
                      <option key={o.id} value={o.id}>{o.name}</option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
          </label>
          <label className="field">
            <span>{t(L, "place")}</span>
            <input type="text" name="place" placeholder={t(L, "placeHint")} required maxLength={300} />
          </label>
          <label className="field">
            <span>{t(L, "description")}</span>
            <textarea name="description" rows={3} required />
          </label>
        </section>
        {mayIssue && (
          <section className="card">
            <details>
              <summary>{t(L, "issueNow")}</summary>
              <label className="check">
                <input type="checkbox" name="issueNow" value="1" />
                <span>{t(L, "issueNow")}</span>
              </label>
              <IssueFields lang={L} today={todayKz()} />
            </details>
          </section>
        )}
        <div>
          <button className="btn wide submit">{t(L, "send")}</button>
        </div>
      </ActionForm>
    </div>
  );
}

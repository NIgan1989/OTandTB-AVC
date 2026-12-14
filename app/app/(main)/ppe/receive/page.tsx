import { addPpeAction, receivePpeAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PageHeader } from "@/components/ui";
import { t } from "@/lib/i18n";
import { loadPpe, PpeSelect, PpeTabs } from "../shared";

/** СИЗ, вкладка «Приход»: поступление на склад и новая позиция рядом. */
export default async function PpeReceivePage({ searchParams }: { searchParams: Promise<{ ppe?: string }> }) {
  const { u, L, orgs, ppe, issues, many } = await loadPpe();
  const pre = Number((await searchParams).ppe) || undefined;
  return (
    <>
      <PageHeader title={t(L, "ppeTitle")} hint={t(L, "ppeSub")} />
      <PpeTabs active="receive" L={L} ppe={ppe} issues={issues.length} />
      <div className="ppe-forms">
        {ppe.length > 0 && (
          <section className="card">
            <h2>{t(L, "ppeReceive")}</h2>
            <p className="hint">{t(L, "ppeReceiveHint")}</p>
            <ActionForm action={receivePpeAction}>
              <label className="field"><span>{t(L, "ppeItem")}</span><PpeSelect list={ppe} L={L} many={many} value={pre} /></label>
              <div className="grid2">
                <label className="field"><span>{t(L, "ppeQty")}</span><input type="number" name="qty" min={1} required /></label>
                <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>
              </div>
              <button className="btn">{t(L, "save")}</button>
            </ActionForm>
          </section>
        )}
        <section className="card">
          <h2>{t(L, "ppeAdd")}</h2>
          <p className="hint">{t(L, "ppeAddHint")}</p>
          <ActionForm action={addPpeAction}>
            <div className="grid2">
              <label className="field"><span>{t(L, "ppeItem")}</span><input type="text" name="name" required maxLength={200} /></label>
              <label className="field">
                <span>{t(L, "org")}</span>
                <select name="orgId" required defaultValue={orgs.some((o) => o.id === u.orgId) ? u.orgId : orgs[0].id}>
                  {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </label>
              <label className="field"><span>{t(L, "ppeUnit")}</span><input type="text" name="unit" defaultValue="шт" maxLength={20} /></label>
              <label className="field"><span>{t(L, "ppeStartQty")}</span><input type="number" name="qty" min={0} defaultValue={0} /></label>
              <label className="field"><span>{t(L, "ppeMin")}</span><input type="number" name="minQty" min={0} defaultValue={0} /></label>
            </div>
            <button className="btn">{t(L, "add")}</button>
          </ActionForm>
        </section>
      </div>
    </>
  );
}

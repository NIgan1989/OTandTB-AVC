import { Empty, PageHeader } from "@/components/ui";
import { HardHat, PackageOpen } from "lucide-react";
import { notFound } from "next/navigation";
import { addPpeAction, issuePpeAction, receivePpeAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { SignaturePad } from "@/components/SignaturePad";
import { requireUser } from "@/lib/auth";
import { listOrgs, listPpe, listPpeIssues } from "@/lib/data";
import { fmtDate, t } from "@/lib/i18n";
import { canManagePpe } from "@/lib/rules";

export default async function PpePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const u = await requireUser();
  const orgs = (await listOrgs()).filter((o) => canManagePpe(u, o));
  if (orgs.length === 0) notFound();
  const L = u.lang;
  const q = ((await searchParams).q ?? "").trim().toLowerCase();
  const ppe = await listPpe(u);
  const allIssues = await listPpeIssues(ppe);
  const issues = q
    ? allIssues.filter((i) => `${i.recipientName} ${i.ppeName} ${i.orgName}`.toLowerCase().includes(q))
    : allIssues;
  const inStock = ppe.filter((p) => p.stock > 0);
  const many = orgs.length > 1;
  const PpeSelect = ({ list }: { list: typeof ppe }) => (
    <select name="ppeId" required defaultValue="">
      <option value="" disabled></option>
      {list.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}{many ? ` · ${p.orgName}` : ""} ({t(L, "ppeLeft").toLowerCase()}: {p.stock} {p.unit})
        </option>
      ))}
    </select>
  );
  return (
    <>
      <PageHeader title={t(L, "ppeTitle")} sub={t(L, "ppeSub")} />

      <section className={`card ${ppe.some((p) => p.low) ? "alert" : ""}`}>
        <h2>{t(L, "ppeStock")}</h2>
        {ppe.length === 0 ? (
          <Empty icon={PackageOpen} title={t(L, "ppeEmpty")} text={t(L, "ppeEmptyText")} compact />
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>{t(L, "ppeItem")}</th>
                  {many && <th>{t(L, "org")}</th>}
                  <th className="num">{t(L, "ppeReceived")}</th>
                  <th className="num">{t(L, "ppeGiven")}</th>
                  <th className="num">{t(L, "ppeLeft")}</th>
                </tr>
              </thead>
              <tbody>
                {ppe.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    {many && <td>{p.orgName}</td>}
                    <td className="num">{p.received}</td>
                    <td className="num">{p.issued}</td>
                    <td className="num">
                      <b>{p.stock}</b> {p.unit} {p.low && <span className="pill red">{t(L, "ppeLow")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <details className="mt">
          <summary>{t(L, "ppeAdd")}</summary>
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
        </details>
        {ppe.length > 0 && (
          <details>
            <summary>{t(L, "ppeReceive")}</summary>
            <ActionForm action={receivePpeAction}>
              <div className="grid2">
                <label className="field"><span>{t(L, "ppeItem")}</span><PpeSelect list={ppe} /></label>
                <label className="field"><span>{t(L, "ppeQty")}</span><input type="number" name="qty" min={1} required /></label>
                <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>
              </div>
              <button className="btn">{t(L, "save")}</button>
            </ActionForm>
          </details>
        )}
      </section>

      {inStock.length > 0 && (
        <section className="card">
          <h2>{t(L, "ppeIssue")}</h2>
          {/* key сбрасывает поле подписи после каждой выдачи */}
          <ActionForm action={issuePpeAction} key={allIssues.length}>
            <div className="grid2">
              <label className="field"><span>{t(L, "ppeItem")}</span><PpeSelect list={inStock} /></label>
              <label className="field"><span>{t(L, "ppeQty")}</span><input type="number" name="qty" min={1} defaultValue={1} required /></label>
              <label className="field"><span>{t(L, "ppeRecipient")}</span><input type="text" name="recipientName" required maxLength={200} autoComplete="off" /></label>
              <label className="field"><span>{t(L, "position")}</span><input type="text" name="recipientPosition" maxLength={200} autoComplete="off" /></label>
            </div>
            <SignaturePad labels={{ hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: "" }} />
            <button className="btn wide mt">{t(L, "ppeIssue")}</button>
          </ActionForm>
        </section>
      )}

      <section className="card">
        <h2>{t(L, "ppeIssuedList")}: {issues.length}</h2>
        <form className="row" style={{ marginBottom: 12 }}>
          <input type="search" name="q" defaultValue={q} placeholder={t(L, "ppeSearch")} style={{ flex: 1, minWidth: 180 }} />
          <button className="btn ghost small">{t(L, "find")}</button>
        </form>
        {issues.length === 0 ? (
          <Empty icon={HardHat} title={t(L, "empty")} compact />
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>{t(L, "ppeRecipient")}</th>
                  <th>{t(L, "ppeItem")}</th>
                  <th className="num">{t(L, "ppeQty")}</th>
                  <th>{t(L, "date")}</th>
                  <th>{t(L, "signature")}</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((i) => (
                  <tr key={i.id}>
                    <td>{i.recipientName}<div className="small muted">{i.recipientPosition}{many ? ` · ${i.orgName}` : ""}</div></td>
                    <td>{i.ppeName}</td>
                    <td className="num">{i.qty} {i.unit}</td>
                    <td>{fmtDate(i.createdAt)}<div className="small muted">{t(L, "ppeIssuedBy")}: {i.issuedBy}</div></td>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <td>{i.signature && <img className="sigimg" src={i.signature} alt={t(L, "signature")} style={{ marginTop: 0 }} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

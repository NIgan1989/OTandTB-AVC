import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { addCertAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { FileDrop } from "@/components/FileDrop";
import { PageHeader } from "@/components/ui";
import { nameOf } from "@/components/Workers";
import { requireUser } from "@/lib/auth";
import { getWorker, listCertTypes } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { t } from "@/lib/i18n";

/** Внести удостоверение, медосмотр или допуск сотрудника. Открывается из карточки; вид документа можно передать в адресе. */
export default async function WorkerDocPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ type?: string }> }) {
  const u = await requireUser();
  const w = await getWorker(u, Number((await params).id));
  if (!w) notFound();
  const L = u.lang;
  const today = todayKz();
  const types = (await listCertTypes(true)).filter((x) => x.active);
  const asked = Number((await searchParams).type);
  const firstProblem = [...w.states].find(([, s]) => s !== "OK")?.[0];
  const preset = types.some((x) => x.id === asked) ? asked : firstProblem ?? "";
  const back = `/workers/${w.id}`;
  return (
    <div className="form-wrap">
      <Link href={back} className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{w.fullName}</Link>
      <PageHeader title={t(L, "wkAddDoc")} sub={[w.fullName, w.position].filter(Boolean).join(" · ")} />
      <ActionForm action={addCertAction}>
        <input type="hidden" name="workerId" value={w.id} />
        <input type="hidden" name="back" value={back} />
        <section className="card">
          <label className="field">
            <span>{t(L, "wkDocType")}</span>
            <select name="typeId" required defaultValue={preset}>
              <option value="" disabled></option>
              {types.map((x) => (
                <option key={x.id} value={x.id}>{nameOf(L, x)}{x.months ? ` (${x.months} ${t(L, "certMonths").split(",")[1]?.trim() ?? ""})` : ""}</option>
              ))}
            </select>
          </label>
          <label className="field"><span>{t(L, "wkNumber")}</span><input type="text" name="number" maxLength={100} autoComplete="off" /></label>
          <div className="grid2">
            <label className="field"><span>{t(L, "wkIssued")}</span><input type="date" name="issuedOn" max={today} /></label>
            <label className="field"><span>{t(L, "wkUntil")}</span><input type="date" name="validUntil" /></label>
          </div>
          <p className="hint" style={{ marginTop: -6 }}>{t(L, "wkUntilHint")}</p>
          <label className="field"><span>{t(L, "wkScan")}</span><FileDrop name="file" accept="image/*,application/pdf" label={t(L, "filePick")} hint={t(L, "fileDrag")} /></label>
        </section>
        <div className="form-actions">
          <Link href={back} className="btn ghost">{t(L, "cancel")}</Link>
          <button className="btn submit">{t(L, "save")}</button>
        </div>
      </ActionForm>
    </div>
  );
}

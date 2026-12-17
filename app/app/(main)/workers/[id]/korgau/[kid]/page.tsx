import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { removeKorgauAction, reviewKorgauAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { KorgauPaper } from "@/components/KorgauPaper";
import { PrintButton } from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { getWorker, listKorgau } from "@/lib/data";
import { t } from "@/lib/i18n";

// Карта «Қорғау» из личного дела для просмотра и печати. Адрес …/korgau/blank печатает бланк с данными сотрудника.
export default async function KorgauPage({ params }: { params: Promise<{ id: string; kid: string }> }) {
  const u = await requireUser();
  const p = await params;
  const w = await getWorker(u, Number(p.id), true);
  if (!w) notFound();
  const L = u.lang;
  const blank = p.kid === "blank";
  const k = blank ? null : (await listKorgau(w.id)).find((x) => x.id === Number(p.kid));
  if (!blank && !k) notFound();
  const fio = [w.fullName, w.position].filter(Boolean).join(", ");
  return (
    <>
      <div className="row noprint" style={{ marginBottom: 12, justifyContent: "space-between" }}>
        <Link href={`/workers/${w.id}`} className="link back-m"><ArrowLeft size={15} aria-hidden />{w.fullName}</Link>
        <div className="row">
          {k?.scanId && (
            <a className="btn ghost small" href={`/files/${k.scanId}`} target="_blank" rel="noreferrer"><FileText size={16} aria-hidden />{t(L, "kgOpenScan")}</a>
          )}
          <PrintButton label={t(L, "kgPrint")} />
        </div>
      </div>
      <article lang="ru">
        <KorgauPaper k={k ?? {}} fio={fio} org={w.orgName} />
      </article>
      {k && (
        <section className="card noprint" style={{ marginTop: 16 }}>
          <h2>{t(L, "kgReview")}</h2>
          <ActionForm action={reviewKorgauAction}>
            <input type="hidden" name="id" value={k.id} />
            <label className="field"><span>{t(L, "kgCorrective")}</span><textarea name="corrective" rows={3} defaultValue={k.corrective} /></label>
            <div className="grid2">
              <label className="field"><span>{t(L, "fullName")}</span><input type="text" name="respName" maxLength={200} defaultValue={k.respName || u.name} /></label>
              <label className="field"><span>{t(L, "kgDate")}</span><input type="date" name="respDate" defaultValue={k.respDate} /></label>
              <label className="field"><span>{t(L, "kgEbd")}</span><input type="text" name="ebdNumber" maxLength={100} defaultValue={k.ebdNumber} /></label>
              <div className="field">
                <span>{t(L, "kgPotential")}</span>
                <div className="chips">
                  <label className="chip"><input type="radio" name="potential" value="Y" defaultChecked={k.potential === "Y"} /><span>{t(L, "yesShort")}</span></label>
                  <label className="chip"><input type="radio" name="potential" value="N" defaultChecked={k.potential === "N"} /><span>{t(L, "noShort")}</span></label>
                </div>
              </div>
            </div>
            <button className="btn">{t(L, "save")}</button>
          </ActionForm>
          <form action={removeKorgauAction} className="mt">
            <input type="hidden" name="id" value={k.id} />
            <button className="btn ghost small">{t(L, "kgRemove")}</button>
          </form>
        </section>
      )}
    </>
  );
}

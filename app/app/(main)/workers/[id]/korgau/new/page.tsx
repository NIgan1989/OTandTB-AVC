import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createKorgauAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getWorker } from "@/lib/data";
import { nowKz, todayKz } from "@/lib/db";
import { t } from "@/lib/i18n";
import { KG_CATEGORIES, KG_TYPES } from "@/lib/korgau";
import { FileDrop } from "@/components/FileDrop";

function YesNo({ name, label, yes, no }: { name: string; label: string; yes: string; no: string }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="chips">
        <label className="chip"><input type="radio" name={name} value="Y" /><span>{yes}</span></label>
        <label className="chip"><input type="radio" name={name} value="N" /><span>{no}</span></label>
      </div>
    </div>
  );
}

// Новая карта «Қорғау» в личное дело. ФИО, организация, дата и время подставлены, остальное заполняется вручную.
export default async function NewKorgauPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const w = await getWorker(u, Number((await params).id));
  if (!w) notFound();
  const L = u.lang;
  const yes = t(L, "yesShort");
  const no = t(L, "noShort");
  return (
    <div className="form-wrap">
      <Link href={`/workers/${w.id}`} className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{w.fullName}</Link>
      <PageHeader title={`${t(L, "kgNew")} «Қорғау»`} hint={t(L, "kgSub")} />
      <ActionForm action={createKorgauAction}>
        <input type="hidden" name="workerId" value={w.id} />
        <section className="card">
          <div className="grid2">
            <label className="field"><span>{t(L, "fullName")}</span><input type="text" value={w.fullName} readOnly /></label>
            <label className="field"><span>{t(L, "org")}</span><input type="text" value={w.orgName} readOnly /></label>
            <label className="field"><span>{t(L, "kgDate")}</span><input type="date" name="date" defaultValue={todayKz()} max={todayKz()} required /></label>
            <label className="field"><span>{t(L, "kgTime")}</span><input type="time" name="time" defaultValue={nowKz().slice(11, 16)} /></label>
            <label className="field"><span>{t(L, "kgPlace")}</span><input type="text" name="place" maxLength={300} /></label>
            <label className="field"><span>{t(L, "kgObserved")}</span><input type="text" name="observedOrg" maxLength={300} /></label>
          </div>
          <div className="field">
            <span>{t(L, "kgType")}</span>
            <div className="chips">
              {KG_TYPES.map((name, i) => (
                <label key={i} className="chip"><input type="checkbox" name="types" value={i} /><span>{name}</span></label>
              ))}
            </div>
          </div>
        </section>
        <section className="card">
          <div className="field">
            <span>{t(L, "kgCategories")}</span>
            <div className="chips">
              {KG_CATEGORIES.map((name, i) => (
                <label key={i} className="chip"><input type="checkbox" name="categories" value={i} /><span>{name}</span></label>
              ))}
            </div>
          </div>
          <label className="field"><span>{t(L, "kgDescription")}</span><textarea name="description" rows={4} /></label>
          <label className="field"><span>{t(L, "kgConsequences")}</span><textarea name="consequences" rows={3} /></label>
          <label className="field"><span>{t(L, "kgMeasures")}</span><textarea name="measures" rows={2} /></label>
          <label className="field"><span>{t(L, "kgEncourage")}</span><textarea name="encourage" rows={2} /></label>
        </section>
        <section className="card">
          <YesNo name="discussed" label={t(L, "kgDiscussed")} yes={yes} no={no} />
          <YesNo name="reported" label={t(L, "kgReported")} yes={yes} no={no} />
          <label className="field"><span>{t(L, "kgReportedTo")}</span><input type="text" name="reportedTo" maxLength={500} /></label>
          <YesNo name="fixed" label={t(L, "kgFixed")} yes={yes} no={no} />
          <label className="field"><span>{t(L, "kgScan")}</span><FileDrop name="scan" accept="image/*,application/pdf" label={t(L, "filePick")} hint={t(L, "fileDrag")} /></label>
        </section>
        <button className="btn wide submit">{t(L, "kgSave")}</button>
      </ActionForm>
    </div>
  );
}

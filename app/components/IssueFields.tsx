import { BasisPicker } from "./BasisPicker";
import { TermPicker } from "./TermPicker";
import { docRef, listDocs } from "@/lib/data";
import { t, type Lang } from "@/lib/i18n";

/** Поля предписания: основание (можно выбрать из базы инструкций), мероприятия, срок, приостановка работ. */
export async function IssueFields({ lang, today }: { lang: Lang; today: string }) {
  const docs = (await listDocs()).filter((d) => !d.archived);
  const options = docs.map((d) => ({ ref: docRef(d), group: lang === "kk" && d.sectionKk ? d.sectionKk : d.sectionRu }));
  return (
    <>
      <label className="field">
        <span>{t(lang, "basis")}</span>
        <textarea name="basis" rows={2} />
      </label>
      <BasisPicker label={t(lang, "docFromBase")} options={options} />
      <label className="field">
        <span>{t(lang, "measures")}</span>
        <textarea name="measures" rows={3} />
      </label>
      <div className="field">
        <span>{t(lang, "due")}</span>
        <TermPicker
          minDate={today}
          labels={{ immediately: t(lang, "immediately"), days: t(lang, "days"), date: t(lang, "date") }}
        />
      </div>
      <label className="check">
        <input type="checkbox" name="stopWork" value="1" />
        <span>{t(lang, "stopWork")}</span>
      </label>
    </>
  );
}

import { TermPicker } from "./TermPicker";
import { t, type Lang } from "@/lib/i18n";

/** Поля предписания: основание, мероприятия, срок, приостановка работ. */
export function IssueFields({ lang, today }: { lang: Lang; today: string }) {
  return (
    <>
      <label className="field">
        <span>{t(lang, "basis")}</span>
        <textarea name="basis" rows={2} />
      </label>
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

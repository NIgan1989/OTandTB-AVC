import { BasisPicker } from "./BasisPicker";
import { ClausePicker } from "./ClausePicker";
import { TermPicker } from "./TermPicker";
import { docRef, listDocs } from "@/lib/data";
import { hasClauses, suggestClauses } from "@/lib/docClauses";
import { t, type Lang } from "@/lib/i18n";

/**
 * Поля предписания: пункты инструкций (подбираются по описанию нарушения), основание вручную,
 * мероприятия, срок, приостановка работ.
 */
export async function IssueFields({ lang, today, context = "" }: { lang: Lang; today: string; context?: string }) {
  const docs = (await listDocs()).filter((d) => !d.archived);
  const options = docs.map((d) => ({ ref: docRef(d), group: lang === "kk" && d.sectionKk ? d.sectionKk : d.sectionRu }));
  const withClauses = await hasClauses();
  const initial = withClauses && context ? await suggestClauses(context, 6) : [];
  return (
    <>
      {withClauses && (
        <ClausePicker
          context={context}
          initial={initial}
          labels={{
            title: t(lang, "clausePick"),
            suggested: t(lang, "clauseSuggested"),
            found: t(lang, "clauseFound"),
            hint: t(lang, "clauseHint"),
            nothing: t(lang, "clauseNothing"),
            search: t(lang, "clausesSearch"),
            add: t(lang, "clauseAdd"),
            remove: t(lang, "clauseRemove"),
            selected: t(lang, "clauseSelected"),
            measuresAuto: t(lang, "measuresAuto"),
            more: t(lang, "clauseMore"),
          }}
        />
      )}
      <label className="field">
        <span>{t(lang, "basis")}</span>
        <textarea name="basis" rows={2} placeholder={withClauses ? t(lang, "basisExtraHint") : undefined} />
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

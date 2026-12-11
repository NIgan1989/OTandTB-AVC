import { t, type Lang } from "@/lib/i18n";
import type { Profession } from "@/lib/data";
import type { CertState } from "@/lib/rules";

const TONE: Record<CertState, string> = { OK: "green", SOON: "orange", EXPIRED: "red", MISSING: "red" };

/** Отметка состояния документа: действует, скоро истекает, просрочен, нет документа. */
export function CertPill({ state, lang, label }: { state: CertState; lang: Lang; label?: string }) {
  return <span className={`pill dot ${TONE[state]}`}>{label ?? t(lang, `cs_${state}` as never)}</span>;
}

/** Выбор профессий сотрудника; от них зависят обязательные удостоверения. */
export function ProfessionChecks({ profs, lang, selected = [] }: { profs: Profession[]; lang: Lang; selected?: number[] }) {
  return (
    <div className="field">
      <span>{t(lang, "wkProfessions")}</span>
      <div className="chips">
        {profs.map((p) => (
          <label key={p.id} className="chip">
            <input type="checkbox" name="professions" value={p.id} defaultChecked={selected.includes(p.id)} />
            <span>{lang === "kk" && p.nameKk ? p.nameKk : p.nameRu}</span>
          </label>
        ))}
      </div>
      <p className="hint">{t(lang, "wkProfHint")}</p>
    </div>
  );
}

export const nameOf = (lang: Lang, x: { nameRu: string; nameKk: string }) => (lang === "kk" && x.nameKk ? x.nameKk : x.nameRu);

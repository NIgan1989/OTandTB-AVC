import { Check, X } from "lucide-react";
import { t, tk, type Lang } from "@/lib/i18n";
import { PERMIT_STAGES, type PermitStage } from "@/lib/rules";

/**
 * Этапы наряда-допуска для подрядных организаций по п. 6.5.1 Правил: оформление → выдача → допуск →
 * производство работ → завершён. Тот же вид, что у хода предписания: пройденные с галочкой, текущий выделен.
 */
export function PermitSteps({ stage, L, warn = false }: { stage: PermitStage; L: Lang; warn?: boolean }) {
  if (stage === "CANCELLED") {
    return (
      <div className="isteps rejected" role="status">
        <span className="istep-dot bad"><X size={14} strokeWidth={3} /></span>
        <span>{tk(L, "permSt", "CANCELLED")}</span>
      </div>
    );
  }
  const cur = stage === "DONE" ? PERMIT_STAGES.length : PERMIT_STAGES.indexOf(stage);
  const k = Math.min(cur, 4) / 4;
  return (
    <ol className="isteps" aria-label={t(L, "permStagesLabel")} style={{ "--k": k } as React.CSSProperties}>
      {PERMIT_STAGES.map((s, i) => {
        const state = i < cur ? "done" : i === cur ? (warn ? "warn" : "cur") : "";
        return (
          <li key={s} className={`istep ${state}`} aria-current={i === cur ? "step" : undefined}>
            <span className="istep-dot">{i < cur ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
            <span className="istep-label">{tk(L, "pstage", s)}</span>
          </li>
        );
      })}
    </ol>
  );
}

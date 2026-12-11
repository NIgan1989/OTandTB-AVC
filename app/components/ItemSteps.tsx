import { Check, X } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import type { Status } from "@/lib/rules";

const STEPS = ["stpReported", "stpIssued", "stpWork", "stpReview", "stpClosed"] as const;

/** Номер текущего шага для статуса предписания (0…4). */
function stepOf(s: Status): number {
  switch (s) {
    case "REPORTED": return 0;
    case "ISSUED": return 1;
    case "IN_WORK":
    case "RETURNED": return 2;
    case "ON_REVIEW": return 3;
    case "CLOSED": return 5; // все шаги пройдены
    default: return 0;
  }
}

/** Срок словами: «Осталось 3 дн.», «Срок сегодня», «Просрочено на 2 дн.». */
export function dueCountdown(due: string | null, status: Status, today: string, L: Lang): { text: string; tone: "" | "orange" | "red" } | null {
  if (!due || status === "CLOSED" || status === "REJECTED" || status === "REPORTED") return null;
  const days = Math.round((Date.parse(due.slice(0, 10)) - Date.parse(today)) / 86400000);
  if (days < 0) return { text: t(L, "dueOver").replace("{n}", String(-days)), tone: "red" };
  if (days === 0) return { text: t(L, "dueToday"), tone: "orange" };
  if (days === 1) return { text: t(L, "dueTomorrow"), tone: "orange" };
  return { text: t(L, "dueLeft").replace("{n}", String(days)), tone: days <= 3 ? "orange" : "" };
}

/**
 * Ход исполнения предписания пятью шагами (как трекинг заказа в CVS Health и Bumble):
 * пройденные отмечены галочкой, текущий пульсирует, возврат на доработку подсвечен оранжевым.
 */
export function ItemSteps({ status, overdue, L }: { status: Status; overdue: boolean; L: Lang }) {
  if (status === "REJECTED") {
    return (
      <div className="isteps rejected" role="status">
        <span className="istep-dot bad"><X size={14} strokeWidth={3} /></span>
        <span>{t(L, "stpRejected")}</span>
      </div>
    );
  }
  const cur = stepOf(status);
  const k = Math.min(cur, 4) / 4;
  return (
    <ol className="isteps" aria-label={t(L, "stepsLabel")} style={{ "--k": k } as React.CSSProperties}>
      {STEPS.map((k, i) => {
        const state = i < cur ? "done" : i === cur ? (overdue || status === "RETURNED" ? "warn" : "cur") : "";
        return (
          <li key={k} className={`istep ${state}`} aria-current={i === cur ? "step" : undefined}>
            <span className="istep-dot">{i < cur ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
            <span className="istep-label">{t(L, k)}</span>
          </li>
        );
      })}
    </ol>
  );
}

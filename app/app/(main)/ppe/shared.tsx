import Link from "next/link";
import { Boxes, ClipboardList, Handshake, PackageMinus, PackagePlus, Pencil, UserCheck, type LucideIcon } from "lucide-react";
import { TabBody } from "@/components/ui";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listOrgs, listPpe, listPpeIssues, type PpeMove, type PpeRow } from "@/lib/data";
import { t, tk, type Lang } from "@/lib/i18n";
import { canManagePpe, lendState } from "@/lib/rules";

export { PAGE_SIZE, pageOf } from "@/lib/paging";

/** Общие данные раздела СИЗ. Нет доступного склада, значит раздела для пользователя нет. */
export async function loadPpe() {
  const u = await requireUser();
  const orgs = (await listOrgs()).filter((o) => canManagePpe(u, o));
  if (orgs.length === 0) notFound();
  // Удалённые позиции нужны журналам: их история не пропадает.
  const all = await listPpe(u, undefined, true);
  const ppe = all.filter((p) => p.active);
  const issues = await listPpeIssues(all);
  return { u, L: u.lang, orgs, all, ppe, issues, many: orgs.length > 1 };
}

type Tab = "stock" | "issue" | "lend" | "writeoff" | "journal" | "receive";

/** Подстраницы раздела СИЗ вкладками. */
export function PpeTabs({ active, L, ppe, issues }: { active: Tab; L: Lang; ppe: PpeRow[]; issues: number }) {
  const low = ppe.filter((p) => p.low).length;
  // Сначала то, что смотрят (склад, журнал), затем операции. «Выдать» — главная кнопка справа от вкладок.
  const tabs: [Tab, string, string, number | null, boolean, LucideIcon][] = [
    ["stock", "/ppe", t(L, "ppeTabStock"), ppe.length, low > 0, Boxes],
    ["journal", "/ppe/journal", t(L, "ppeTabJournal"), issues, false, ClipboardList],
    ["receive", "/ppe/receive", t(L, "ppeTabReceive"), null, false, PackagePlus],
    ["lend", "/ppe/lend", t(L, "ppeTabLend"), null, false, Handshake],
    ["writeoff", "/ppe/writeoff", t(L, "ppeTabWriteoff"), null, false, PackageMinus],
    ["issue", "/ppe/issue", t(L, "ppeIssueShort"), null, false, UserCheck],
  ];
  return (
    <div className="tabs-row">
      <nav className="tabs ico" aria-label={t(L, "ppeTitle")}>
        {tabs
          .filter(([k]) => k !== "issue" || active === "issue")
          .map(([k, href, label, n, warn, icon]) => (
            <Link key={k} href={href} className={active === k ? "on" : ""} aria-current={active === k ? "page" : undefined} title={label}>
              <TabBody icon={icon} label={label} count={n ?? undefined} red={warn && active !== k} />
            </Link>
          ))}
      </nav>
      {/* На телефоне эта кнопка становится центральной кнопкой нижней панели. */}
      {active !== "issue" && (
        <Link href="/ppe/issue" data-fab className="btn small">
          <UserCheck size={18} aria-hidden />{t(L, "ppeIssueShort")}
        </Link>
      )}
    </div>
  );
}

/** Выбор позиции склада с остатком в подписи. */
export function PpeSelect({ list, L, many, value }: { list: PpeRow[]; L: Lang; many: boolean; value?: number }) {
  const def = value && list.some((p) => p.id === value) ? String(value) : "";
  return (
    <select name="ppeId" required defaultValue={def}>
      <option value="" disabled></option>
      {list.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}{many ? ` · ${p.orgName}` : ""} ({t(L, "ppeLeft").toLowerCase()}: {p.stock} {p.unit})
        </option>
      ))}
    </select>
  );
}

/** Строка движения склада: вид, кто и что, со знаком количества. */
export function moveText(L: Lang, m: PpeMove): string {
  switch (m.kind) {
    case "IN": return m.reason === "RECOUNT" ? tk(L, "pwr", "RECOUNT") : m.note;
    case "OUT": return [m.recipientName, m.recipientPosition].filter(Boolean).join(", ");
    case "WRITEOFF": return [tk(L, "pwr", m.reason), m.docNo && `№ ${m.docNo}`, m.note].filter(Boolean).join(" · ");
    case "LEND": return [m.toOrgName, m.recipientName, `${fmtDay(m.dateFrom)} – ${fmtDay(m.dateTo)}`].filter(Boolean).join(" · ");
    case "RETURN": return [`${t(L, "ppeLendNo")} №${m.lendId}`, m.note].filter(Boolean).join(" · ");
  }
}

export const moveSign = (m: PpeMove) => (m.kind === "IN" || m.kind === "RETURN" ? "+" : "−");
export const moveTone: Record<PpeMove["kind"], string> = { IN: "green", RETURN: "green", OUT: "blue", LEND: "orange", WRITEOFF: "red" };

const fmtDay = (d: string | null) => (d ? d.split("-").reverse().join(".") : "");
export { fmtDay };

/** Отметка состояния передачи субподрядчику. */
export function LendPill({ L, m, today }: { L: Lang; m: Pick<PpeMove, "qty" | "returned" | "dateTo">; today: string }) {
  const s = lendState(m, today);
  return <span className={`pill ${s === "RETURNED" ? "green" : s === "OVERDUE" ? "red" : "orange"}`}>{tk(L, "lst", s)}</span>;
}

/** Значок-ссылка на правку или удаление записи журнала. */
export function MoveEdit({ L, id }: { L: Lang; id: number }) {
  return (
    <Link href={`/ppe/move/${id}`} className="icon-btn sm" title={t(L, "ppeMoveOpen")} aria-label={t(L, "ppeMoveOpen")}>
      <Pencil size={16} aria-hidden />
    </Link>
  );
}

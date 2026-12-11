import Link from "next/link";
import { Boxes, ClipboardList, PackagePlus, UserCheck, type LucideIcon } from "lucide-react";
import { TabBody } from "@/components/ui";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listOrgs, listPpe, listPpeIssues, type PpeRow } from "@/lib/data";
import { t, type Lang } from "@/lib/i18n";
import { canManagePpe } from "@/lib/rules";

export { PAGE_SIZE, pageOf } from "@/lib/paging";

/** Общие данные раздела СИЗ. Нет доступного склада, значит раздела для пользователя нет. */
export async function loadPpe() {
  const u = await requireUser();
  const orgs = (await listOrgs()).filter((o) => canManagePpe(u, o));
  if (orgs.length === 0) notFound();
  const ppe = await listPpe(u);
  const issues = await listPpeIssues(ppe);
  return { u, L: u.lang, orgs, ppe, issues, many: orgs.length > 1 };
}

type Tab = "stock" | "issue" | "journal" | "receive";

/** Подстраницы раздела СИЗ вкладками. */
export function PpeTabs({ active, L, ppe, issues }: { active: Tab; L: Lang; ppe: PpeRow[]; issues: number }) {
  const low = ppe.filter((p) => p.low).length;
  const tabs: [Tab, string, string, number | null, boolean, LucideIcon][] = [
    ["stock", "/ppe", t(L, "ppeTabStock"), ppe.length, low > 0, Boxes],
    ["issue", "/ppe/issue", t(L, "ppeIssueShort"), null, false, UserCheck],
    ["journal", "/ppe/journal", t(L, "ppeTabJournal"), issues, false, ClipboardList],
    ["receive", "/ppe/receive", t(L, "ppeTabReceive"), null, false, PackagePlus],
  ];
  return (
    <>
      <nav className="tabs ico" aria-label={t(L, "ppeTitle")}>
        {tabs.map(([k, href, label, n, warn, icon]) => (
          // На телефоне «Выдать» стоит центральной кнопкой нижней панели, поэтому вкладки нет.
          <Link key={k} href={href} className={`${active === k ? "on" : ""} ${k === "issue" && active !== k ? "phone-hide" : ""}`} aria-current={active === k ? "page" : undefined} title={label}>
            <TabBody icon={icon} label={label} count={n ?? undefined} red={warn && active !== k} />
          </Link>
        ))}
      </nav>
      {active !== "issue" && (
        <Link href="/ppe/issue" data-fab className="btn small phone-only">
          <UserCheck size={18} aria-hidden />{t(L, "ppeIssueShort")}
        </Link>
      )}
    </>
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

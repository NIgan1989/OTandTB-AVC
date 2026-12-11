import Link from "next/link";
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
  const tabs: [Tab, string, string, number | null, boolean][] = [
    ["stock", "/ppe", t(L, "ppeTabStock"), ppe.length, low > 0],
    ["issue", "/ppe/issue", t(L, "ppeIssueShort"), null, false],
    ["journal", "/ppe/journal", t(L, "ppeTabJournal"), issues, false],
    ["receive", "/ppe/receive", t(L, "ppeTabReceive"), null, false],
  ];
  return (
    <nav className="tabs" aria-label={t(L, "ppeTitle")}>
      {tabs.map(([k, href, label, n, warn]) => (
        <Link key={k} href={href} className={active === k ? "on" : ""} aria-current={active === k ? "page" : undefined}>
          {label}
          {n !== null && <span className={`count ${warn && active !== k ? "red" : ""}`}>{n}</span>}
        </Link>
      ))}
    </nav>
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

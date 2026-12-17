import { cache } from "react";
import { notFound } from "next/navigation";
import { requireUser, type SessionUser } from "./auth";
import { q } from "./db";
import { canSubmitHotwork, canWritePermit, isPlantService, type Actor, type Role } from "./rules";

// Доступ к разделам сайта. У каждой роли есть разделы по умолчанию; инженер ТБ может открыть или закрыть
// раздел для всей организации или для отдельного пользователя. Правило пользователя важнее правила организации.
// Открыть можно только раздел, с которым роль умеет работать (рядовой сотрудник не оформляет наряды),
// кроме отчётов: их ТБ выдаёт кому угодно. Администратора правила не ограничивают.

// news, items, calendar, docs раньше были открыты всем всегда; теперь ими тоже управляет ТБ (пожарной службе они закрыты).
export const SECTIONS = ["news", "items", "calendar", "docs", "workers", "briefings", "ppe", "hotworks", "permits", "reports"] as const;
export type Section = (typeof SECTIONS)[number];
export const isSection = (s: string): s is Section => (SECTIONS as readonly string[]).includes(s);

/** Умеет ли роль работать с разделом. */
export function capable(a: Pick<Actor, "role">, s: Section): boolean {
  switch (s) {
    case "news":
    case "items":
    case "calendar":
    case "docs":
      return true;
    case "workers":
    case "briefings":
    case "ppe":
      return a.role !== "STAFF" && !isPlantService(a);
    case "hotworks":
      return canSubmitHotwork(a as Actor) || isPlantService(a);
    case "permits":
      return canWritePermit(a as Actor);
    case "reports":
      return true;
  }
}

/** Открыт ли раздел роли без отдельных настроек. Отчёты по умолчанию у администратора и инженера ТБ компании группы. */
export function roleDefault(a: Pick<Actor, "role" | "orgKind">, s: Section): boolean {
  // Службы завода: пожарной и газоспасательной — заявки, новости и календарь, заводскому ТБ — ещё нарушения, новости и календарь.
  // Остальное ТБ может открыть в «Доступе к разделам».
  if (a.role === "PLANT_TB") return ["news", "items", "calendar", "hotworks"].includes(s);
  if (isPlantService(a)) return ["news", "calendar", "hotworks"].includes(s);
  if (s === "reports") return a.role === "ADMIN" || (a.role === "TB" && a.orgKind === "GROUP_COMPANY");
  return capable(a, s);
}

export interface Rule {
  kind: "ORG" | "USER";
  subjectId: number;
  section: Section;
  allowed: boolean;
  /** Отчёты по какой компании группы видит получивший доступ; пусто означает всю группу. */
  scopeCompanyId: number | null;
  setByName: string;
  setAt: string;
}

export async function listRules(): Promise<Rule[]> {
  const rows = await q(
    `SELECT r.*, u.name AS set_by_name FROM access_rule r JOIN users u ON u.id = r.set_by ORDER BY r.set_at DESC`
  );
  return rows
    .filter((r) => isSection(r.section as string))
    .map((r) => ({
      kind: r.kind as "ORG" | "USER",
      subjectId: r.subject_id as number,
      section: r.section as Section,
      allowed: !!r.allowed,
      scopeCompanyId: (r.scope_company_id as number | null) ?? null,
      setByName: r.set_by_name as string,
      setAt: r.set_at as string,
    }));
}

/** Настройки видимости нарушений (раздел items_scope): номер варианта из ITEM_SCOPES хранится в allowed. */
export interface ScopeRule { kind: "ORG" | "USER"; subjectId: number; scopeIndex: number; setByName: string; setAt: string }
export async function listScopeRules(): Promise<ScopeRule[]> {
  const rows = await q(
    `SELECT r.*, u.name AS set_by_name FROM access_rule r JOIN users u ON u.id = r.set_by WHERE r.section = 'items_scope'`
  );
  return rows.map((r) => ({
    kind: r.kind as "ORG" | "USER", subjectId: r.subject_id as number, scopeIndex: Number(r.allowed),
    setByName: r.set_by_name as string, setAt: r.set_at as string,
  }));
}

/** Какое правило действует для пользователя по разделу: пользователя, затем организации. */
export function ruleFor(rules: Rule[], user: { id: number; orgId: number }, s: Section): Rule | undefined {
  return (
    rules.find((r) => r.kind === "USER" && r.subjectId === user.id && r.section === s) ??
    rules.find((r) => r.kind === "ORG" && r.subjectId === user.orgId && r.section === s)
  );
}

/** Итог: открыт ли раздел пользователю с учётом роли и правил. */
export function allowedBy(rules: Rule[], a: { id: number; orgId: number; role: Role; orgKind: Actor["orgKind"] }, s: Section): boolean {
  if (a.role === "ADMIN") return true;
  if (!capable(a, s)) return false;
  const r = ruleFor(rules, a, s);
  return r ? r.allowed : roleDefault(a, s);
}

const myRules = cache(async (userId: number, orgId: number): Promise<Rule[]> => {
  const rows = await q(
    `SELECT r.*, '' AS set_by_name FROM access_rule r
     WHERE (r.kind = 'USER' AND r.subject_id = ?) OR (r.kind = 'ORG' AND r.subject_id = ?)`,
    [userId, orgId]
  );
  return rows.filter((r) => isSection(r.section as string)).map((r) => ({
    kind: r.kind as "ORG" | "USER",
    subjectId: r.subject_id as number,
    section: r.section as Section,
    allowed: !!r.allowed,
    scopeCompanyId: (r.scope_company_id as number | null) ?? null,
    setByName: "",
    setAt: r.set_at as string,
  }));
});

export async function sectionAllowed(u: SessionUser, s: Section): Promise<boolean> {
  // Пока инженер ТБ не проверил регистрацию и не выдал запрошенную роль, лишнего не показываем:
  // только профиль и то, что ТБ открыл правилом пользователю или его организации.
  if (u.requestedRole) {
    const r = ruleFor(await myRules(u.id, u.orgId), u, s);
    return r ? r.allowed && capable(u, s) : false;
  }
  return allowedBy(await myRules(u.id, u.orgId), u, s);
}

/** Для страниц раздела: закрытый раздел отвечает «не найдено». */
export async function requireSection(s: Section): Promise<SessionUser> {
  const u = await requireUser();
  if (!(await sectionAllowed(u, s))) notFound();
  return u;
}

/**
 * От чьего имени строятся отчёты. Администратор и ТБ компании группы видят свои данные как обычно.
 * Тот, кому отчёты выдал ТБ, видит данные компании выдавшего (или всей группы, если выдавал ТБ всей группы).
 */
export async function reportActor(u: SessionUser): Promise<Actor | null> {
  if (!(await sectionAllowed(u, "reports"))) return null;
  if (u.role === "ADMIN" || (u.role === "TB" && u.orgKind === "GROUP_COMPANY")) return u;
  const r = ruleFor(await myRules(u.id, u.orgId), u, "reports");
  const company = r?.scopeCompanyId ?? null;
  return {
    id: u.id,
    role: "TB",
    orgKind: "GROUP_COMPANY",
    orgId: company ?? (u.orgKind === "GROUP_COMPANY" ? u.orgId : u.orgParentId ?? u.orgId),
    orgParentId: null,
    groupWide: company === null,
  };
}

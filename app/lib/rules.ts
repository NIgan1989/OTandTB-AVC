// Правила доступа и переходов статусов. Чистые функции без зависимостей, покрыты тестами.
// Заказчик (ПНХЗ) не является пользователем системы: ролей и организаций для него нет.

export type Role =
  | "ADMIN"
  | "TB"
  | "MANAGER"
  | "LINE"
  | "SUB_MANAGER"
  | "SUB_TB"
  | "MECHANIC"
  /** Пожарная служба (ТОО «Өрт сөндіруші»): видит заявки на огневые и газоопасные работы всего завода. */
  | "FIRE"
  /** Газоспасательная служба: заявки на газоопасные работы. */
  | "GAS_RESCUE"
  /** Заводской инженер ТБ (заказчика): смотрит нарушения и заявки по всему заводу. */
  | "PLANT_TB"
  | "STAFF";

export type OrgKind = "GROUP_COMPANY" | "SUBCONTRACTOR" | "PARTNER";

export type Status =
  | "REPORTED"
  | "REJECTED"
  | "ISSUED"
  | "IN_WORK"
  | "ON_REVIEW"
  | "RETURNED"
  | "CLOSED";

export const ROLES: Role[] = ["ADMIN", "TB", "MANAGER", "LINE", "SUB_MANAGER", "SUB_TB", "MECHANIC", "FIRE", "GAS_RESCUE", "PLANT_TB", "STAFF"];
export const ORG_KINDS: OrgKind[] = ["GROUP_COMPANY", "SUBCONTRACTOR", "PARTNER"];
export const STATUSES: Status[] = ["REPORTED", "ISSUED", "IN_WORK", "ON_REVIEW", "RETURNED", "CLOSED", "REJECTED"];

export interface Actor {
  id: number;
  role: Role;
  orgId: number;
  orgKind: OrgKind;
  orgParentId: number | null;
  groupWide: boolean;
  /** Ф.И.О. пользователя: по нему находятся наряды, где он указан участником. */
  name?: string;
  /** Видимость нарушений, настроенная инженером ТБ для пользователя или его организации; пусто — по роли. */
  itemScope?: ItemScope | null;
}

/**
 * Какие нарушения видит пользователь сверх тех, что подал сам, выданных его организации и тех, что он рассматривает как ТБ:
 * OWN — больше ничего; ORG — всё по своей организации (поданное её людьми и выданное ей);
 * COMPANY — всё по своей компании группы и её подрядчикам; ALL — по всему заводу.
 */
export type ItemScope = "OWN" | "ORG" | "COMPANY" | "ALL";
export const ITEM_SCOPES: ItemScope[] = ["OWN", "ORG", "COMPANY", "ALL"];

export interface ItemRef {
  reporterId: number;
  /** Организация подавшего (для видимости «по своей организации»). */
  reporterOrgId?: number;
  companyId: number;
  targetOrgId: number;
  status: Status;
  due: string | null;
}

export interface OrgRef {
  id: number;
  kind: OrgKind;
  parentId: number | null;
}

/** Службы завода (не подрядчики): обслуживают весь завод, видят заявки всех организаций, сами заявок не подают. */
export const PLANT_SERVICE_ROLES: Role[] = ["FIRE", "GAS_RESCUE", "PLANT_TB"];
export const isPlantService = (a: Pick<Actor, "role">) => PLANT_SERVICE_ROLES.includes(a.role);

const RESPONDER_ROLES: Role[] = ["SUB_MANAGER", "SUB_TB", "MANAGER", "LINE", "MECHANIC"];
const SUPERVISOR_ROLES: Role[] = ["TB", "MANAGER", "LINE"];

/** Инженер ТБ компании группы, отвечающей за запись (или администратор). */
export function isInspector(a: Actor, it: ItemRef): boolean {
  if (a.role === "ADMIN") return true;
  if (a.role !== "TB" || a.orgKind !== "GROUP_COMPANY") return false;
  return a.groupWide || it.companyId === a.orgId;
}

/** Ответственный со стороны организации, которой выдано предписание. */
export function isResponder(a: Actor, it: ItemRef): boolean {
  return a.orgId === it.targetOrgId && RESPONDER_ROLES.includes(a.role);
}

/**
 * Видимость нарушений по умолчанию (инженер ТБ может изменить в «Доступе к разделам»):
 * наш коллектив видит нарушения своей компании, подрядчики — своей организации,
 * службы завода (заводской ТБ, пожарные, газоспасатели) — только поданные ими.
 */
export function defaultItemScope(a: Pick<Actor, "role" | "orgKind" | "groupWide">): ItemScope {
  if (a.role === "ADMIN") return "ALL";
  if (isPlantService(a)) return "OWN";
  if (a.orgKind === "GROUP_COMPANY") return a.groupWide ? "ALL" : "COMPANY";
  return "ORG";
}

export function canSeeItem(a: Actor, it: ItemRef): boolean {
  if (a.role === "ADMIN") return true;
  if (it.reporterId === a.id) return true;
  // ТБ, который рассматривает запись, видит её всегда.
  if (isInspector(a, it)) return true;
  // Выданное организации предписание видят её ответственные (черновые сообщения — нет).
  const issued = it.status !== "REPORTED" && it.status !== "REJECTED";
  if (isResponder(a, it) && issued) return true;
  switch (a.itemScope ?? defaultItemScope(a)) {
    case "ALL":
      return true;
    case "COMPANY": {
      const company = a.orgKind === "GROUP_COMPANY" ? a.orgId : a.orgParentId;
      return it.companyId === company || it.targetOrgId === a.orgId || it.reporterOrgId === a.orgId;
    }
    case "ORG":
      return (it.targetOrgId === a.orgId && (issued || a.orgKind === "GROUP_COMPANY")) || it.reporterOrgId === a.orgId;
    case "OWN":
      return false;
  }
}

export const canIssue = (a: Actor, it: ItemRef) => it.status === "REPORTED" && isInspector(a, it);
export const canReject = canIssue;
export const canAcknowledge = (a: Actor, it: ItemRef) => it.status === "ISSUED" && isResponder(a, it);
export const canSubmitFix = (a: Actor, it: ItemRef) =>
  (it.status === "IN_WORK" || it.status === "RETURNED") && isResponder(a, it);
export const canReview = (a: Actor, it: ItemRef) => it.status === "ON_REVIEW" && isInspector(a, it);

/** Может ли пользователь сразу выдать предписание при создании записи для этой компании. */
export function canIssueFor(a: Actor, companyId: number): boolean {
  return isInspector(a, { reporterId: a.id, companyId, targetOrgId: 0, status: "REPORTED", due: null });
}

export function isOverdue(it: Pick<ItemRef, "status" | "due">, today: string): boolean {
  if (!it.due) return false;
  if (it.status === "CLOSED" || it.status === "REJECTED" || it.status === "REPORTED") return false;
  return it.due < today;
}

/** Компания группы, к которой относится организация пользователя. */
export function homeCompanyId(a: Actor): number | null {
  return a.orgKind === "GROUP_COMPANY" ? a.orgId : a.orgParentId;
}

/** На какие организации пользователь может сообщить о нарушении. */
export function canReportOn(a: Actor, org: OrgRef): boolean {
  // Заводской ТБ сообщает о нарушениях любой организации на заводе; видит потом только свои сообщения.
  if (a.role === "ADMIN" || a.role === "PLANT_TB" || a.orgKind === "GROUP_COMPANY") return true;
  return org.id === a.orgId || org.id === a.orgParentId;
}

/** Компания группы, чей ТБ рассматривает нарушение на данной организации. */
export function responsibleCompanyId(a: Actor, target: OrgRef): number | null {
  if (target.kind === "GROUP_COMPANY") return target.id;
  return target.parentId ?? homeCompanyId(a);
}

// ---------- Справочники ----------

export function canManageLists(a: Actor): boolean {
  return a.role === "ADMIN" || (a.role === "TB" && a.orgKind === "GROUP_COMPANY");
}

/** Может ли пользователь создать организацию такого вида с таким родителем. */
export function canCreateOrg(a: Actor, kind: OrgKind, parentId: number | null): boolean {
  if (a.role === "ADMIN") return true;
  if (!canManageLists(a)) return false;
  if (kind === "GROUP_COMPANY") return false;
  return a.groupWide || parentId === a.orgId;
}

/** Может ли пользователь завести учётную запись в данной организации с данной ролью. */
export function canCreateUser(a: Actor, org: OrgRef, role: Role, groupWide: boolean): boolean {
  if (a.role === "ADMIN") return true;
  if (!canManageLists(a)) return false;
  if (role === "ADMIN" || groupWide) return false;
  if (a.groupWide) return true;
  return org.id === a.orgId || org.parentId === a.orgId;
}

/**
 * Кто выдаёт запрошенную роль: администратор и инженер ТБ компании группы, к которой относится
 * организация пользователя (ТБ с доступом ко всей группе выдаёт роли во всех компаниях).
 */
export function canReviewSignup(a: Actor, companyId: number): boolean {
  if (a.role === "ADMIN") return true;
  if (!canManageLists(a)) return false;
  return a.groupWide || a.orgId === companyId;
}

/** Роль, с которой пользователь входит сразу после регистрации, пока ТБ не выдаст запрошенную. */
export const BASE_ROLE: Role = "STAFF";

/** Роли, допустимые для организации данного вида. */
export function rolesForOrgKind(kind: OrgKind): Role[] {
  if (kind === "GROUP_COMPANY") return ["ADMIN", "TB", "MANAGER", "LINE", "MECHANIC", "STAFF"];
  if (kind === "SUBCONTRACTOR") return ["SUB_MANAGER", "SUB_TB", "LINE", "MECHANIC", "STAFF"];
  // Службы завода заводятся партнёрами: пожарная, газоспасательная, заводской ТБ.
  return ["SUB_MANAGER", "SUB_TB", "LINE", "MECHANIC", ...PLANT_SERVICE_ROLES, "STAFF"];
}

export const canExport = (a: Actor) =>
  a.role === "ADMIN" || (a.orgKind === "GROUP_COMPANY" && SUPERVISOR_ROLES.includes(a.role));

// ---------- Инструктажи ----------

export type BriefingType = "INTRO" | "PRIMARY" | "REPEAT" | "UNSCHEDULED" | "TARGET";
export const BRIEFING_TYPES: BriefingType[] = ["INTRO", "PRIMARY", "REPEAT", "UNSCHEDULED", "TARGET"];
/** Виды, для которых обязательно указать причину или вид работ. */
export const BRIEFING_NEEDS_REASON: BriefingType[] = ["UNSCHEDULED", "TARGET"];

export interface BriefingRef {
  conductorId: number;
  orgId: number;
  companyId: number;
  status: "OPEN" | "CLOSED";
}

/** Может ли пользователь провести инструктаж для работников данной организации. */
export function canConductBriefing(a: Actor, org: OrgRef): boolean {
  if (a.role === "STAFF") return false;
  if (a.role === "ADMIN") return true;
  if (org.id === a.orgId) return true;
  if (a.orgKind !== "GROUP_COMPANY" || !SUPERVISOR_ROLES.includes(a.role)) return false;
  return a.groupWide || org.parentId === a.orgId;
}

export function canSeeBriefing(a: Actor, b: BriefingRef): boolean {
  if (a.role === "ADMIN" || b.conductorId === a.id) return true;
  if (a.role === "STAFF") return false;
  if (b.orgId === a.orgId) return true;
  if (a.orgKind === "GROUP_COMPANY" && SUPERVISOR_ROLES.includes(a.role)) {
    return a.groupWide || b.companyId === a.orgId;
  }
  return false;
}

/** Добавлять участников и закрывать запись может только проводивший, пока запись открыта. */
export const canEditBriefing = (a: Actor, b: BriefingRef) =>
  b.status === "OPEN" && (b.conductorId === a.id || a.role === "ADMIN");

/** Дата, до которой нужен следующий повторный инструктаж. */
export function nextRepeatDue(lastHeld: string, months: number): string {
  const [y, m, d] = lastHeld.slice(0, 10).split("-").map(Number);
  const total = m - 1 + months;
  const ny = y + Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

// ---------- СИЗ ----------

/** Склад СИЗ организации ведут и видят её ответственные и ТБ компании группы, к которой она относится. */
export const canManagePpe = (a: Actor, org: OrgRef) => canConductBriefing(a, org);

// ---------- Акт о нарушении ----------

/** Акт составляет инженер ТБ компании, отвечающей за запись. По отклонённому сообщению акт не составляется. */
export const canMakeAct = (a: Actor, it: ItemRef) => it.status !== "REJECTED" && isInspector(a, it);

/** Подписи нарушителя и представителя организации собирает ТБ или представитель самой организации, на своём устройстве. */
export const canCollectActSign = (a: Actor, it: ItemRef) => isInspector(a, it) || isResponder(a, it);

// ---------- Заявки на огневые и газоопасные работы ----------

export const HOTWORK_KINDS = ["FIRE", "GAS"] as const;
export type HotworkKind = (typeof HOTWORK_KINDS)[number];

export interface HotworkRef {
  orgId: number;
  companyId: number;
  createdBy: number;
}

/** Заявку подают руководители и специалисты; рядовой работник заявок не подаёт. */
export const canSubmitHotwork = (a: Actor) => a.role !== "STAFF" && !isPlantService(a);

/** На какую организацию пользователь может подать заявку: на свою, а компания группы ещё и на своих субподрядчиков. */
export function canSubmitHotworkFor(a: Actor, org: OrgRef): boolean {
  if (!canSubmitHotwork(a)) return false;
  if (a.role === "ADMIN" || org.id === a.orgId) return true;
  if (a.orgKind !== "GROUP_COMPANY") return false;
  return a.groupWide || org.parentId === a.orgId;
}

export function canSeeHotwork(a: Actor, h: HotworkRef): boolean {
  if (a.role === "ADMIN" || isPlantService(a) || h.createdBy === a.id) return true;
  if (a.role === "STAFF") return false;
  if (h.orgId === a.orgId) return true;
  return a.orgKind === "GROUP_COMPANY" && (a.groupWide || h.companyId === a.orgId);
}

/** Отменить заявку может подавший её, а также инженер ТБ компании группы. */
export function canCancelHotwork(a: Actor, h: HotworkRef): boolean {
  if (a.role === "ADMIN" || h.createdBy === a.id) return true;
  return a.role === "TB" && a.orgKind === "GROUP_COMPANY" && (a.groupWide || h.companyId === a.orgId);
}

// ---------- Наряды-допуски на работы повышенной опасности ----------
// По Правилам оформления и применения нарядов-допусков ПР-III-ЗУ-01.09-05 (с 10.12.2026): один бланк (Приложение В)
// для всех работ повышенной опасности, вид работ отмечается галочками. Для огневых и газоопасных работ к наряду
// ведётся Приложение (Приложение Д), к каждому наряду обязательны схема и анализ безопасного выполнения работ (АБВР).

export const PERMIT_KINDS = ["REPAIR", "GAS"] as const;
export type PermitKind = (typeof PERMIT_KINDS)[number];
/** Новые наряды оформляются одним бланком; GAS остался только у прежних записей. */
export const PERMIT_READY: PermitKind[] = ["REPAIR"];

/** Виды работ повышенной опасности в наряде: огневые, газоопасные, на высоте, с ГПМ, земляные, ремонтные. */
export const WORK_TYPES = ["HOT", "GAS", "HEIGHT", "LIFT", "EARTH", "REPAIR"] as const;
export type WorkType = (typeof WORK_TYPES)[number];

/**
 * Кто согласует наряд в п. 8 (п. 4.4.13): ОПБ при огневых, ГСС при газоопасных, служба БиОТ при огневых внутри
 * обвалования резервуара, электротехнический персонал при отключении/подключении электрооборудования, начальник
 * смежного СП, организации, обслуживающие дороги и коммуникации (обязательно при земляных работах).
 */
export const APPROVERS = ["OPB", "GSS", "BIOT", "ELEC", "NEIGHBOR", "SERVICE"] as const;
export type Approver = (typeof APPROVERS)[number];

/** Согласования, без которых наряд не выдать, исходя из видов работ. */
export function requiredApprovers(types: readonly WorkType[]): Approver[] {
  const out: Approver[] = [];
  if (types.includes("HOT")) out.push("OPB");
  if (types.includes("GAS")) out.push("GSS");
  if (types.includes("EARTH")) out.push("SERVICE");
  return out;
}

/** Приложение к наряду (Приложение Д) обязательно для огневых и газоопасных работ (п. 4.4.11.1). */
export const needsAnnex = (types: readonly WorkType[]) => types.includes("HOT") || types.includes("GAS");

/**
 * Сколько исполнителей, кроме производителя работ, нужно внести в бригаду до начала работ.
 * Работы ведут не менее двух человек вместе с производителем (п. 4.4.9); газоопасные — не менее двух исполнителей,
 * в шланговых противогазах ПШ-2 или ШССВ — не менее трёх (п. 4.4.9.1).
 */
export function minCrew(types: readonly WorkType[], hose: boolean): number {
  if (types.includes("GAS")) return hose ? 3 : 2;
  return 1;
}

/** Периодичность контроля допускающим: не реже 1 раза в 4 часа (п. 5.8.5). */
export const CONTROL_HOURS = ["1", "2", "4"] as const;

/** Перерыв в работах от 10 календарных дней: наряд закрывают и при необходимости открывают новый (п. 4.4.7.1). */
export const PERMIT_MAX_PAUSE_DAYS = 10;
export function permitPaused(lastWorkDay: string | null, today: string): boolean {
  if (!lastWorkDay) return false;
  return (Date.parse(today) - Date.parse(lastWorkDay.slice(0, 10))) / 86400000 >= PERMIT_MAX_PAUSE_DAYS;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase() && a.trim() !== "";

/**
 * Совмещение обязанностей (п. 4.2.5, 4.2.6): производитель работ не может быть выдающим, допускающим или
 * ответственным руководителем; один человек может совмещать не более двух из этих трёх обязанностей
 * (тройное совмещение на сторонние организации не распространяется).
 */
export function permitRoleConflict(p: { producer: string; issuer: string; admitter: string; manager: string }): "producer" | "three" | null {
  if ([p.issuer, p.admitter, p.manager].some((x) => same(x, p.producer))) return "producer";
  if (same(p.issuer, p.admitter) && same(p.admitter, p.manager)) return "three";
  return null;
}

/** Оформлен (ждёт допуска) → открыт (допуск разрешён, работы идут) → закрыт; до закрытия можно аннулировать. */
export const PERMIT_STATUSES = ["DRAFT", "OPEN", "CLOSED", "CANCELLED"] as const;
export type PermitStatus = (typeof PERMIT_STATUSES)[number];

/**
 * Подписи по пунктам бланка:
 * MANAGER п. 4 ответственный руководитель (подтверждает квалификацию исполнителей), MEASURES п. 7 мероприятия выполнил,
 * AGREE1…AGREE6 п. 8 согласовано, ISSUER п. 6 наряд выдал (вместе с ним подписаны АБВР и схема), ADMIT п. 9 допуск разрешаю,
 * PRODUCER п. 10 рабочее место принял, START п. 11 бригаду проинструктировал, к работе приступил,
 * HANDOVER п. 13 наряд сдал, ACCEPT п. 13 наряд принял.
 */
export const PERMIT_STEPS = [
  "MANAGER", "MEASURES", "AGREE1", "AGREE2", "AGREE3", "AGREE4", "AGREE5", "AGREE6", "ISSUER",
  "ADMIT", "PRODUCER", "START", "HANDOVER", "ACCEPT",
] as const;
export type PermitStep = (typeof PERMIT_STEPS)[number];
export const AGREE_STEPS: PermitStep[] = ["AGREE1", "AGREE2", "AGREE3", "AGREE4", "AGREE5", "AGREE6"];
/** Подписи, где Ф.И.О. вводится при подписании; в остальных подставляется единый участник наряда. */
export const PERMIT_FREE_STEPS: PermitStep[] = ["MEASURES", ...AGREE_STEPS];

/**
 * Этапы наряда для подрядных организаций (п. 6.5.1): оформление (заполнение, п. 4, 7, 8) → выдача (п. 6) →
 * допуск (инструктаж производителя и бригады) → производство работ → завершён.
 */
export const PERMIT_STAGES = ["PREPARE", "ISSUE", "ADMIT", "WORK", "DONE"] as const;
export type PermitStage = (typeof PERMIT_STAGES)[number] | "CANCELLED";

export function permitStage(status: PermitStatus, signed: ReadonlySet<PermitStep>, readyToIssue: boolean): PermitStage {
  if (status === "CANCELLED") return "CANCELLED";
  if (status === "CLOSED") return "DONE";
  if (status === "OPEN") return signed.has("START") ? "WORK" : "ADMIT";
  if (signed.has("ISSUER")) return "ADMIT";
  return readyToIssue ? "ISSUE" : "PREPARE";
}

/**
 * Чего не хватает, чтобы выдать наряд (п. 4.4.4, 4.4.12, 4.4.13, 6.10.1–6.10.5): схема, АБВР, подпись ответственного
 * руководителя (п. 4), отметка о выполненных мероприятиях (п. 7) и все нужные согласования (п. 8).
 */
export function permitIssueBlockers(x: {
  hasScheme: boolean;
  abvrDone: boolean;
  approvals: readonly Approver[];
  signed: ReadonlySet<PermitStep>;
}): string[] {
  const out: string[] = [];
  if (!x.hasScheme) out.push("scheme");
  if (!x.abvrDone) out.push("abvr");
  if (!x.signed.has("MANAGER")) out.push("manager");
  if (!x.signed.has("MEASURES")) out.push("measures");
  x.approvals.forEach((a, i) => {
    if (!x.signed.has(AGREE_STEPS[i])) out.push(`agree:${a}`);
  });
  return out;
}

export interface PermitRef {
  orgId: number;
  companyId: number;
  createdBy: number;
  status: PermitStatus;
  /** Ф.И.О. выдающего, допускающего, ответственного руководителя и производителя работ. */
  people?: readonly string[];
}

/** Наряд оформляют руководители, ТБ и линейные руководители; рядовой работник и механик наряд не выдают. */
export const canWritePermit = (a: Actor) => a.role !== "STAFF" && a.role !== "MECHANIC" && !isPlantService(a);

/** На какую организацию можно оформить наряд: на свою, а компания группы ещё и на своих субподрядчиков. */
export function canWritePermitFor(a: Actor, org: OrgRef): boolean {
  if (!canWritePermit(a)) return false;
  if (a.role === "ADMIN" || org.id === a.orgId) return true;
  if (a.orgKind !== "GROUP_COMPANY") return false;
  return a.groupWide || org.parentId === a.orgId;
}

/** Инженеры ТБ и администратор видят всю историю нарядов в своей зоне. */
export const seesAllPermits = (a: Actor) => a.role === "ADMIN" || a.role === "TB" || a.role === "SUB_TB";

const samePerson = (a: string, b: string) => {
  const n = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  return n(a) !== "" && n(a) === n(b);
};

/**
 * История нарядов у каждого своя: оформленные им и те, где он указан участником.
 * Инженер ТБ видит все наряды своей организации (ТБ компании группы ещё и субподрядчиков), администратор все.
 */
export function canSeePermit(a: Actor, p: PermitRef): boolean {
  if (a.role === "ADMIN" || p.createdBy === a.id) return true;
  if (a.role === "STAFF") return false;
  const inScope = p.orgId === a.orgId || (a.orgKind === "GROUP_COMPANY" && (a.groupWide || p.companyId === a.orgId));
  if (!inScope) return false;
  if (seesAllPermits(a)) return true;
  return Boolean(a.name && p.people?.some((n) => samePerson(n, a.name!)));
}

/** Собирать подписи, добавлять бригаду и продления можно, пока наряд не закрыт, на устройстве того, кто ведёт наряд. */
export function canWorkOnPermit(a: Actor, p: PermitRef): boolean {
  if (p.status !== "DRAFT" && p.status !== "OPEN") return false;
  return canWritePermit(a) && canSeePermit(a, p);
}

/** Инженер ТБ компании группы, отвечающей за работы (или администратор). */
function isPermitInspector(a: Actor, p: PermitRef): boolean {
  if (a.role === "ADMIN") return true;
  return a.role === "TB" && a.orgKind === "GROUP_COMPANY" && (a.groupWide || p.companyId === a.orgId);
}

/** Аннулировать наряд может оформивший его (пока допуск не дан) и инженер ТБ компании группы. */
export function canCancelPermit(a: Actor, p: PermitRef): boolean {
  if (p.status === "CLOSED" || p.status === "CANCELLED") return false;
  if (isPermitInspector(a, p)) return true;
  return p.status === "DRAFT" && p.createdBy === a.id;
}

/**
 * Исправлять наряд можно только до выдачи (после допуска дописывать запрещено, п. 4.4.19):
 * оформивший его или инженер ТБ компании группы. Исправление снимает собранные подписи п. 4, 7, 8.
 */
export function canEditPermit(a: Actor, p: PermitRef, signed: ReadonlySet<PermitStep>): boolean {
  if (p.status !== "DRAFT" || signed.has("ISSUER")) return false;
  return p.createdBy === a.id || isPermitInspector(a, p);
}

/** Вернуть наряд на доработку с причиной (п. 6.7) может любой участник, пока допуск не дан. */
export const canReturnPermit = (a: Actor, p: PermitRef, signed: ReadonlySet<PermitStep>) =>
  p.status === "DRAFT" && signed.size > 0 && canWorkOnPermit(a, p);

/** Порядок подписей как в бланке: согласования до выдачи, допуск после выдачи, приёмка места после допуска. */
export function canSignPermitStep(
  step: PermitStep, status: PermitStatus, signed: ReadonlySet<PermitStep>, members: number, minMembers = 1
): boolean {
  if (signed.has(step) || status === "CLOSED" || status === "CANCELLED") return false;
  switch (step) {
    case "MANAGER":
    case "MEASURES":
    case "AGREE1":
    case "AGREE2":
    case "AGREE3":
    case "AGREE4":
    case "AGREE5":
    case "AGREE6":
      return status === "DRAFT";
    case "ISSUER":
      return status === "DRAFT";
    case "ADMIT":
      return status === "DRAFT" && signed.has("ISSUER");
    case "PRODUCER":
      return status === "OPEN";
    case "START":
      return status === "OPEN" && signed.has("PRODUCER") && members >= minMembers;
    case "HANDOVER":
      return status === "OPEN" && signed.has("START");
    case "ACCEPT":
      return status === "OPEN" && signed.has("HANDOVER");
  }
}

/** Бригаду инструктируют и вносят после того, как производитель работ принял рабочее место. */
export const canAddPermitMember = (status: PermitStatus, signed: ReadonlySet<PermitStep>) =>
  status === "OPEN" && signed.has("PRODUCER") && !signed.has("HANDOVER");
/** Продление наряда перед каждой сменой, пока работы идут. */
export const canAddPermitShift = (status: PermitStatus, signed: ReadonlySet<PermitStep>) =>
  status === "OPEN" && signed.has("START") && !signed.has("HANDOVER");

/** Записи Приложения Д: анализ воздуха, подтверждение ОПБ/ГСС, предупреждение начальника смены, контроль допускающим, контроль места огневых работ. */
export const ANNEX_KINDS = ["AIR", "EXTEND", "WARN", "CONTROL", "FIRE"] as const;
export type AnnexKind = (typeof ANNEX_KINDS)[number];
/** Записи Приложения Д можно вносить с выдачи наряда до его закрытия; контроль места огневых работ — и после окончания. */
export const canAddAnnex = (kind: AnnexKind, status: PermitStatus, signed: ReadonlySet<PermitStep>) => {
  if (status === "CANCELLED" || (status === "CLOSED" && kind !== "FIRE")) return false;
  if (kind === "FIRE") return signed.has("START");
  return signed.has("ISSUER");
};

/**
 * Без каких записей Приложения Д на эту дату нельзя начать или продлить огневые/газоопасные работы (п. 4.4.11):
 * анализ воздушной среды, предупреждение начальника смены, а при продлении — подтверждение ОПБ/ГСС.
 */
export function annexMissing(dayKinds: ReadonlySet<AnnexKind>, extension: boolean): AnnexKind[] {
  const need: AnnexKind[] = extension ? ["AIR", "EXTEND", "WARN"] : ["AIR", "WARN"];
  return need.filter((k) => !dayKinds.has(k));
}
// ---------- Уведомления ----------

export type NotifyEvent = "REPORTED" | "ISSUED" | "REJECTED" | "FIX_SUBMITTED" | "RETURNED" | "ACCEPTED";

/**
 * Кому сообщить о шаге по записи. Автор действия не получает сообщение о собственном шаге.
 * Отчёт об устранении и закрытие доходят до всех, кто должен знать итог: ТБ компании, подавшего нарушение
 * и администраторов. Остальные шаги администраторам не шлём, чтобы не было потока.
 */
export function shouldNotify(a: Actor, it: ItemRef, event: NotifyEvent, actorId: number): boolean {
  if (a.id === actorId) return false;
  if (a.role === "ADMIN") return event === "FIX_SUBMITTED" || event === "ACCEPTED";
  switch (event) {
    case "REPORTED":
      return isInspector(a, it);
    case "FIX_SUBMITTED":
      return isInspector(a, it) || a.id === it.reporterId;
    case "ISSUED":
      // Подавший видит, что по его сообщению выдано предписание
      return isResponder(a, it) || a.id === it.reporterId;
    case "RETURNED":
      return isResponder(a, it);
    case "ACCEPTED":
      return isResponder(a, it) || a.id === it.reporterId;
    case "REJECTED":
      return a.id === it.reporterId;
  }
}

/**
 * Кому напомнить о просроченном предписании: ответственным подрядчика и инженерам ТБ компании;
 * после порога эскалации ещё и руководителям компании группы.
 */
export function shouldRemindOverdue(a: Actor, it: ItemRef, daysOverdue: number, escalateAfter: number): boolean {
  if (a.role === "ADMIN") return false;
  if (isResponder(a, it) || isInspector(a, it)) return true;
  return (
    daysOverdue >= escalateAfter && a.role === "MANAGER" && a.orgKind === "GROUP_COMPANY" &&
    (a.orgId === it.companyId || a.groupWide)
  );
}

// ---------- Реестр сотрудников и удостоверения ----------

/** Список сотрудников организации ведут её руководители и ТБ, а также ТБ и руководители компании группы над ней. */
export const canManageWorkers = (a: Actor, org: OrgRef) => canConductBriefing(a, org);

/** Выход на работу отмечают только субподрядчики: компании группы и партнёры (развозка и т. п.) не отмечают. */
export const tracksAttendance = (org: OrgRef) => org.kind === "SUBCONTRACTOR";
/** Кто может отметить выход за организацию. */
export const canMarkAttendance = (a: Actor, org: OrgRef) => tracksAttendance(org) && canManageWorkers(a, org);

/**
 * Кому напоминать отметить выход за организацию: её собственным руководителям и ТБ,
 * а если своих нет (подрядчика ведёт компания группы), руководителям и ТБ компании группы над ней.
 * Администраторам не напоминаем.
 */
export function attendanceMarkers<A extends Actor>(org: OrgRef, users: A[]): A[] {
  const can = users.filter((u) => u.role !== "ADMIN" && canManageWorkers(u, org));
  const own = can.filter((u) => u.orgId === org.id);
  return own.length > 0 ? own : can;
}

export type CertState = "OK" | "SOON" | "EXPIRED" | "MISSING";
/** Чем хуже состояние, тем больше число. */
export const CERT_RANK: Record<CertState, number> = { OK: 0, SOON: 1, EXPIRED: 2, MISSING: 3 };
/** За сколько дней до окончания срока документ считается истекающим. */
export const CERT_SOON_DAYS = 30;

function addDays(date: string, days: number): string {
  const d = new Date(date.slice(0, 10) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Состояние документа по сроку действия. Пустой срок означает бессрочный документ. */
export function certState(validUntil: string | null | undefined, today: string, soonDays = CERT_SOON_DAYS): Exclude<CertState, "MISSING"> {
  if (!validUntil) return "OK";
  if (validUntil < today) return "EXPIRED";
  return validUntil <= addDays(today, soonDays) ? "SOON" : "OK";
}

/** Срок действия по дате выдачи и сроку в месяцах. 0 месяцев означает бессрочный документ. */
export function certValidUntil(issuedOn: string, months: number): string | null {
  if (!months) return null;
  // Документ действует до дня, предшествующего той же дате через N месяцев.
  return addDays(nextRepeatDue(issuedOn, months), -1);
}

export interface CertReq {
  typeId: number;
  forAll: boolean;
}
export interface HeldCert {
  typeId: number;
  validUntil: string | null;
}

/**
 * Какие документы обязательны сотруднику: общие для всех и те, что требуют его профессии,
 * и в каком они состоянии. По каждому виду берётся документ с самым поздним сроком.
 */
export function workerCertStates(
  types: CertReq[],
  professionTypeIds: number[],
  held: HeldCert[],
  today: string,
  soonDays = CERT_SOON_DAYS
): Map<number, CertState> {
  const need = new Set<number>(professionTypeIds);
  for (const ct of types) if (ct.forAll) need.add(ct.typeId);
  const out = new Map<number, CertState>();
  for (const id of need) {
    const mine = held.filter((h) => h.typeId === id);
    if (mine.length === 0) {
      out.set(id, "MISSING");
      continue;
    }
    const best = mine.some((h) => !h.validUntil)
      ? null
      : mine.map((h) => h.validUntil as string).sort().at(-1)!;
    out.set(id, certState(best, today, soonDays));
  }
  return out;
}

/** Общее состояние сотрудника: худшее из состояний его обязательных документов. */
export function worstState(states: Iterable<CertState>): CertState {
  let w: CertState = "OK";
  for (const s of states) if (CERT_RANK[s] > CERT_RANK[w]) w = s;
  return w;
}

/** Дата из Excel или текста: 31.12.2026, 31/12/2026, 2026-12-31 или объект Date. */
export function parseDate(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/.exec(s);
  if (m) return valid(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}
function valid(y: number, mo: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/** ИИН: 12 цифр. Пустое значение допустимо. */
export const isIin = (s: string) => /^\d{12}$/.test(s);

/** Разбор CSV: разделитель «;» или «,», кавычки по правилам Excel. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const first = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

// ---------- Замечания по проекту ----------

export type FeedbackStatus = "NEW" | "IN_WORK" | "DONE" | "DECLINED";
export const FEEDBACK_STATUSES: FeedbackStatus[] = ["NEW", "IN_WORK", "DONE", "DECLINED"];

/** Замечания по работе платформы может оставить и прочитать любой пользователь (решение владельца 2026-12-11). */
/** Замечания по платформе пишут все, кроме служб завода: у них только разделы, открытые ТБ. */
export const canUseFeedback = (a: Actor) => !isPlantService(a);

/**
 * Кто видит все замечания с ответами (просьба Дулата 2026-12-17): только он сам и встроенная учётная запись admin.
 * Остальные видят только свои замечания. Список меняется переменной FEEDBACK_OWNERS (почты через запятую).
 */
export const FEEDBACK_OWNERS = (process.env.FEEDBACK_OWNERS || "dulat.abdugalimov@avc.kz,admin")
  .split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
export const canSeeAllFeedback = (u: { login: string }) => FEEDBACK_OWNERS.includes(u.login.trim().toLowerCase());

// ---------- База инструкций заказчика ----------

/** Читают базу все пользователи платформы; пополняют и правят инженеры ТБ компаний группы и администратор. */
export const canManageDocs = (a: Actor) => canManageLists(a);

/** Срок пересмотра документа прошёл. */
export const isReviewDue = (d: { reviewOn: string | null; archived: boolean }, today: string) =>
  !d.archived && !!d.reviewOn && d.reviewOn < today;

// ---------- Новости и оповещения ----------

/** NEWS: новость в ленте. ALERT: оповещение, которое висит на главном экране у каждого, пока он его не закроет или не выйдет срок. */
export const NEWS_KINDS = ["NEWS", "ALERT"] as const;
export type NewsKind = (typeof NEWS_KINDS)[number];

/** Публикуют для всех участников инженеры ТБ компаний группы и администратор. */
export const canPublishNews = (a: Actor) => canManageLists(a);

/** Снять публикацию может её автор и администратор. */
export const canArchiveNews = (a: Actor, authorId: number) => a.role === "ADMIN" || (canPublishNews(a) && a.id === authorId);

/** Висит ли оповещение на главном экране в этот день: только ALERT и только до даты show_until включительно. */
export const alertActive = (n: { kind: NewsKind; showUntil: string | null; archived: boolean }, today: string) =>
  n.kind === "ALERT" && !n.archived && (!n.showUntil || n.showUntil >= today);

// ---------- СИЗ: списание и передача ----------

/** Причины списания, которые выбирает пользователь. RECOUNT и DELETE ставит сама система. */
export const PPE_WRITEOFF_REASONS = ["WEAR", "EXPIRED", "DEFECT", "DISPOSAL", "LOST", "OTHER"] as const;
export type PpeWriteoffReason = (typeof PPE_WRITEOFF_REASONS)[number] | "RECOUNT" | "DELETE";

export type LendState = "OPEN" | "OVERDUE" | "RETURNED";

/** Состояние передачи субподрядчику: всё вернули, срок прошёл или ещё на руках. */
export function lendState(m: { qty: number; returned: number; dateTo: string | null }, today: string): LendState {
  if (m.returned >= m.qty) return "RETURNED";
  return m.dateTo && m.dateTo < today ? "OVERDUE" : "OPEN";
}

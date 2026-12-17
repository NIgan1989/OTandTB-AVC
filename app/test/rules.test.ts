import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canSeeItem, canIssue, canAcknowledge, canSubmitFix, canReview, isOverdue,
  canReportOn, responsibleCompanyId, canCreateOrg, canCreateUser, canExport, canReviewSignup,
  canConductBriefing, canSeeBriefing, canEditBriefing, nextRepeatDue,
  type Actor, type ItemRef,
} from "../lib/rules.ts";

// Организации: 1 AVC Production, 2 ЭОН Энерго, 10 ГидТек (суб AVC), 11 другой суб AVC, 20 суб ЭОН
const actor = (p: Partial<Actor>): Actor => ({
  id: 1, role: "STAFF", orgId: 1, orgKind: "GROUP_COMPANY", orgParentId: null, groupWide: false, ...p,
});
const item = (p: Partial<ItemRef>): ItemRef => ({
  reporterId: 99, companyId: 1, targetOrgId: 10, status: "ISSUED", due: "2026-12-15", ...p,
});

const admin = actor({ id: 2, role: "ADMIN" });
const tbAvc = actor({ id: 3, role: "TB" });
const tbEon = actor({ id: 4, role: "TB", orgId: 2 });
const tbGroup = actor({ id: 5, role: "TB", orgId: 2, groupWide: true });
const subMgr = actor({ id: 6, role: "SUB_MANAGER", orgId: 10, orgKind: "SUBCONTRACTOR", orgParentId: 1 });
const otherSub = actor({ id: 7, role: "SUB_TB", orgId: 11, orgKind: "SUBCONTRACTOR", orgParentId: 1 });
const subWorker = actor({ id: 8, role: "STAFF", orgId: 10, orgKind: "SUBCONTRACTOR", orgParentId: 1 });
const staffAvc = actor({ id: 9, role: "STAFF" });

test("субподрядчик видит только свои выданные предписания", () => {
  assert.equal(canSeeItem(subMgr, item({})), true);
  assert.equal(canSeeItem(otherSub, item({})), false);
  // Заводской ТБ видит только свои сообщения, но сообщать может о любой организации
  const plantTb = actor({ id: 77, role: "PLANT_TB", orgId: 50, orgKind: "PARTNER", orgParentId: 1 });
  assert.equal(canSeeItem(plantTb, item({})), false);
  assert.equal(canSeeItem(plantTb, item({ reporterId: 77, status: "ON_REVIEW" })), true);
  // ТБ может расширить видимость: заводскому ТБ — все нарушения на заводе
  assert.equal(canSeeItem({ ...plantTb, itemScope: "ALL" }, item({})), true);
  // Наш коллектив по умолчанию видит нарушения своей компании, подрядчик — только своей организации
  assert.equal(canSeeItem(staffAvc, item({})), true);
  assert.equal(canSeeItem(otherSub, item({})), false);
  assert.equal(canSeeItem({ ...staffAvc, itemScope: "OWN" }, item({})), false);
  assert.equal(canSeeItem(subMgr, item({ status: "REPORTED" })), false);
  assert.equal(canSeeItem(subMgr, item({ status: "REJECTED" })), false);
  // Рядовой работник подрядчика видит выданные своей организации предписания (видимость «своей организации»)
  assert.equal(canSeeItem(subWorker, item({})), true);
  assert.equal(canSeeItem({ ...subWorker, itemScope: "OWN" }, item({})), false);
});

test("автор сообщения всегда видит свою запись", () => {
  assert.equal(canSeeItem(subWorker, item({ reporterId: 8, status: "REPORTED" })), true);
  assert.equal(canSeeItem(staffAvc, item({ reporterId: 9 })), true);
  assert.equal(canSeeItem({ ...staffAvc, itemScope: "OWN" }, item({})), false);
});

test("ТБ видит свою компанию, чужую только с доступом на всю группу", () => {
  assert.equal(canSeeItem(tbAvc, item({})), true);
  assert.equal(canSeeItem(tbEon, item({})), false);
  assert.equal(canSeeItem(tbGroup, item({})), true);
  assert.equal(canSeeItem(admin, item({ companyId: 2, targetOrgId: 20 })), true);
});

test("предписание выдаёт только ТБ ответственной компании", () => {
  const reported = item({ status: "REPORTED" });
  assert.equal(canIssue(tbAvc, reported), true);
  assert.equal(canIssue(tbEon, reported), false);
  assert.equal(canIssue(tbGroup, reported), true);
  assert.equal(canIssue(admin, reported), true);
  assert.equal(canIssue(subMgr, reported), false);
  assert.equal(canIssue(actor({ role: "MANAGER" }), reported), false);
  assert.equal(canIssue(tbAvc, item({ status: "ISSUED" })), false);
});

test("цикл: ознакомление, отчёт, проверка", () => {
  assert.equal(canAcknowledge(subMgr, item({})), true);
  assert.equal(canAcknowledge(tbAvc, item({})), false);
  assert.equal(canAcknowledge(otherSub, item({})), false);
  assert.equal(canSubmitFix(subMgr, item({})), false);
  assert.equal(canSubmitFix(subMgr, item({ status: "IN_WORK" })), true);
  assert.equal(canSubmitFix(subMgr, item({ status: "RETURNED" })), true);
  assert.equal(canSubmitFix(subWorker, item({ status: "IN_WORK" })), false);
  assert.equal(canReview(tbAvc, item({ status: "ON_REVIEW" })), true);
  assert.equal(canReview(subMgr, item({ status: "ON_REVIEW" })), false);
  assert.equal(canReview(tbAvc, item({ status: "IN_WORK" })), false);
});

test("просрочка", () => {
  assert.equal(isOverdue({ status: "IN_WORK", due: "2026-12-09" }, "2026-12-10"), true);
  assert.equal(isOverdue({ status: "IN_WORK", due: "2026-12-10" }, "2026-12-10"), false);
  assert.equal(isOverdue({ status: "CLOSED", due: "2026-12-01" }, "2026-12-10"), false);
  assert.equal(isOverdue({ status: "ISSUED", due: null }, "2026-12-10"), false);
});

test("о чём можно сообщить и кто рассматривает", () => {
  const gidtek = { id: 10, kind: "SUBCONTRACTOR" as const, parentId: 1 };
  const sub11 = { id: 11, kind: "SUBCONTRACTOR" as const, parentId: 1 };
  const avc = { id: 1, kind: "GROUP_COMPANY" as const, parentId: null };
  const partner = { id: 30, kind: "PARTNER" as const, parentId: null };
  assert.equal(canReportOn(staffAvc, sub11), true);
  assert.equal(canReportOn(subWorker, gidtek), true);
  assert.equal(canReportOn(subWorker, avc), true);
  assert.equal(canReportOn(subWorker, sub11), false);
  assert.equal(responsibleCompanyId(staffAvc, gidtek), 1);
  assert.equal(responsibleCompanyId(tbEon, avc), 1);
  assert.equal(responsibleCompanyId(tbEon, partner), 2);
  assert.equal(responsibleCompanyId(subWorker, partner), 1);
});

test("справочники", () => {
  assert.equal(canCreateOrg(admin, "GROUP_COMPANY", null), true);
  assert.equal(canCreateOrg(tbAvc, "GROUP_COMPANY", null), false);
  assert.equal(canCreateOrg(tbAvc, "SUBCONTRACTOR", 1), true);
  assert.equal(canCreateOrg(tbAvc, "SUBCONTRACTOR", 2), false);
  assert.equal(canCreateOrg(subMgr, "SUBCONTRACTOR", 1), false);
  const gidtek = { id: 10, kind: "SUBCONTRACTOR" as const, parentId: 1 };
  const sub20 = { id: 20, kind: "SUBCONTRACTOR" as const, parentId: 2 };
  assert.equal(canCreateUser(tbAvc, gidtek, "SUB_TB", false), true);
  assert.equal(canCreateUser(tbAvc, sub20, "SUB_TB", false), false);
  assert.equal(canCreateUser(tbAvc, gidtek, "ADMIN", false), false);
  assert.equal(canCreateUser(tbAvc, gidtek, "SUB_TB", true), false);
  assert.equal(canCreateUser(subMgr, gidtek, "STAFF", false), false);
  assert.equal(canExport(tbAvc), true);
  assert.equal(canExport(subMgr), false);
});

test("инструктажи: кто проводит, кто видит журнал", () => {
  const gidtek = { id: 10, kind: "SUBCONTRACTOR" as const, parentId: 1 };
  const sub20 = { id: 20, kind: "SUBCONTRACTOR" as const, parentId: 2 };
  assert.equal(canConductBriefing(otherSub, { id: 11, kind: "SUBCONTRACTOR", parentId: 1 }), true);
  assert.equal(canConductBriefing(otherSub, gidtek), false);
  assert.equal(canConductBriefing(tbAvc, gidtek), true);
  assert.equal(canConductBriefing(tbAvc, sub20), false);
  assert.equal(canConductBriefing(tbGroup, gidtek), true);
  assert.equal(canConductBriefing(subWorker, gidtek), false);
  const b = { conductorId: 6, orgId: 10, companyId: 1, status: "OPEN" as const };
  assert.equal(canSeeBriefing(subMgr, b), true);
  assert.equal(canSeeBriefing(otherSub, b), false);
  assert.equal(canSeeBriefing(subWorker, b), false);
  assert.equal(canSeeBriefing(tbAvc, b), true);
  assert.equal(canSeeBriefing(tbEon, b), false);
  assert.equal(canEditBriefing(subMgr, b), true);
  assert.equal(canEditBriefing(tbAvc, b), false);
  assert.equal(canEditBriefing(subMgr, { ...b, status: "CLOSED" }), false);
});

test("срок повторного инструктажа", () => {
  assert.equal(nextRepeatDue("2026-12-10", 6), "2027-06-10");
  assert.equal(nextRepeatDue("2026-08-31", 6), "2027-02-28");
  assert.equal(nextRepeatDue("2026-01-15", 3), "2026-04-15");
});

test("акт составляет только ТБ ответственной компании, подписи собирает ТБ или сам субподрядчик", async () => {
  const { canMakeAct, canCollectActSign } = await import("../lib/rules.ts");
  assert.equal(canMakeAct(tbAvc, item({})), true);
  assert.equal(canMakeAct(tbEon, item({})), false);
  assert.equal(canMakeAct(subMgr, item({})), false);
  assert.equal(canMakeAct(tbAvc, item({ status: "REJECTED" })), false);
  assert.equal(canCollectActSign(subMgr, item({})), true);
  assert.equal(canCollectActSign(otherSub, item({})), false);
  assert.equal(canCollectActSign(staffAvc, item({})), false);
});

test("заявки на огневые: подаёт на свою организацию, чужой субподрядчик не видит", async () => {
  const { canSubmitHotwork, canSubmitHotworkFor, canSeeHotwork, canCancelHotwork } = await import("../lib/rules.ts");
  const gidtek = { id: 10, kind: "SUBCONTRACTOR" as const, parentId: 1 };
  const avc = { id: 1, kind: "GROUP_COMPANY" as const, parentId: null };
  const h = { orgId: 10, companyId: 1, createdBy: 6 };
  assert.equal(canSubmitHotwork(subWorker), false);
  assert.equal(canSubmitHotworkFor(subMgr, gidtek), true);
  assert.equal(canSubmitHotworkFor(subMgr, avc), false);
  assert.equal(canSubmitHotworkFor(otherSub, gidtek), false);
  assert.equal(canSubmitHotworkFor(tbAvc, gidtek), true);
  assert.equal(canSubmitHotworkFor(tbEon, gidtek), false);
  assert.equal(canSeeHotwork(otherSub, h), false);
  assert.equal(canSeeHotwork(tbAvc, h), true);
  assert.equal(canSeeHotwork(tbEon, h), false);
  assert.equal(canSeeHotwork(tbGroup, h), true);
  assert.equal(canSeeHotwork(subWorker, h), false);
  assert.equal(canCancelHotwork(subMgr, h), true);
  assert.equal(canCancelHotwork(otherSub, h), false);
  assert.equal(canCancelHotwork(tbAvc, h), true);
});

test("уведомления получают нужные люди", async () => {
  const { shouldNotify, shouldRemindOverdue } = await import("../lib/rules.ts");
  const reported = item({ status: "REPORTED", reporterId: staffAvc.id });
  assert.equal(shouldNotify(tbAvc, reported, "REPORTED", staffAvc.id), true);
  assert.equal(shouldNotify(tbEon, reported, "REPORTED", staffAvc.id), false);
  assert.equal(shouldNotify(admin, reported, "REPORTED", staffAvc.id), false);
  assert.equal(shouldNotify(admin, item({}), "FIX_SUBMITTED", subMgr.id), true, "отчёт об устранении доходит до администраторов");
  assert.equal(shouldNotify(admin, item({}), "ACCEPTED", tbAvc.id), true);
  assert.equal(shouldNotify(staffAvc, item({ reporterId: staffAvc.id }), "FIX_SUBMITTED", subMgr.id), true, "и до подавшего");
  assert.equal(shouldNotify(staffAvc, item({ reporterId: staffAvc.id }), "ISSUED", tbAvc.id), true);
  assert.equal(shouldNotify(subMgr, reported, "REPORTED", staffAvc.id), false);
  assert.equal(shouldNotify(subMgr, item({}), "ISSUED", tbAvc.id), true);
  assert.equal(shouldNotify(subWorker, item({}), "ISSUED", tbAvc.id), false);
  assert.equal(shouldNotify(otherSub, item({}), "ISSUED", tbAvc.id), false);
  assert.equal(shouldNotify(tbAvc, item({}), "FIX_SUBMITTED", subMgr.id), true);
  assert.equal(shouldNotify(tbAvc, item({}), "FIX_SUBMITTED", tbAvc.id), false, "о своём шаге не сообщаем");
  assert.equal(shouldNotify(staffAvc, reported, "REJECTED", tbAvc.id), true);
  assert.equal(shouldNotify(staffAvc, item({ reporterId: staffAvc.id }), "ACCEPTED", tbAvc.id), true);
  const mgr = actor({ id: 12, role: "MANAGER" });
  assert.equal(shouldRemindOverdue(subMgr, item({}), 1, 3), true);
  assert.equal(shouldRemindOverdue(mgr, item({}), 1, 3), false);
  assert.equal(shouldRemindOverdue(mgr, item({}), 3, 3), true);
  assert.equal(shouldRemindOverdue(actor({ id: 13, role: "MANAGER", orgId: 2 }), item({}), 5, 3), false);
});

import { certState, certValidUntil, workerCertStates, worstState, parseDate, parseCsv, canManageWorkers } from "../lib/rules.ts";

test("состояние удостоверения по сроку", () => {
  assert.equal(certState("2026-12-10", "2026-12-11"), "EXPIRED");
  assert.equal(certState("2026-12-11", "2026-12-11"), "SOON");
  assert.equal(certState("2027-01-10", "2026-12-11"), "SOON");
  assert.equal(certState("2027-01-11", "2026-12-11"), "OK");
  assert.equal(certState(null, "2026-12-11"), "OK");
});

test("срок действия по дате выдачи", () => {
  assert.equal(certValidUntil("2026-03-15", 12), "2027-03-14");
  assert.equal(certValidUntil("2026-01-31", 1), "2026-02-27");
  assert.equal(certValidUntil("2026-03-15", 0), null);
});

test("обязательные документы сотрудника", () => {
  const types = [{ typeId: 1, forAll: true }, { typeId: 2, forAll: false }, { typeId: 3, forAll: false }];
  // Профессия требует вид 2; вид 3 никому не обязателен.
  const s = workerCertStates(types, [2], [
    { typeId: 1, validUntil: "2026-01-01" },
    { typeId: 1, validUntil: "2027-06-01" },
  ], "2026-12-11");
  assert.equal(s.get(1), "OK"); // старое просроченное перекрыто новым
  assert.equal(s.get(2), "MISSING");
  assert.equal(s.has(3), false);
  assert.equal(worstState(s.values()), "MISSING");
  assert.equal(worstState([]), "OK");
});

test("даты из Excel и текста", () => {
  assert.equal(parseDate("31.12.2026"), "2026-12-31");
  assert.equal(parseDate("1/2/27"), "2027-02-01");
  assert.equal(parseDate("2026-02-30"), null);
  assert.equal(parseDate(new Date(Date.UTC(2027, 0, 5))), "2027-01-05");
  assert.equal(parseDate(""), null);
});

test("CSV из Excel с точкой с запятой и кавычками", () => {
  const rows = parseCsv('﻿ФИО;Должность\r\n"Иванов; И.";"Мастер ""А"""\r\n\r\nПетров;Сварщик');
  assert.deepEqual(rows, [["ФИО", "Должность"], ["Иванов; И.", 'Мастер "А"'], ["Петров", "Сварщик"]]);
});

test("реестр сотрудников ведут своя организация и ТБ компании над ней", () => {
  const gid = { id: 10, kind: "SUBCONTRACTOR" as const, parentId: 1 };
  assert.equal(canManageWorkers(subMgr, gid), true);
  assert.equal(canManageWorkers(tbAvc, gid), true);
  assert.equal(canManageWorkers(otherSub, gid), false);
  assert.equal(canManageWorkers(tbEon, gid), false);
  assert.equal(canManageWorkers(subWorker, gid), false);
});

import { canManageDocs, isReviewDue } from "../lib/rules.ts";

test("базу инструкций пополняют только ТБ компаний группы и администратор", () => {
  assert.equal(canManageDocs(admin), true);
  assert.equal(canManageDocs(tbAvc), true);
  assert.equal(canManageDocs(otherSub), false);
  assert.equal(canManageDocs(subMgr), false);
  assert.equal(canManageDocs(staffAvc), false);
});

test("срок пересмотра документа", () => {
  assert.equal(isReviewDue({ reviewOn: "2026-12-01", archived: false }, "2026-12-11"), true);
  assert.equal(isReviewDue({ reviewOn: "2026-12-11", archived: false }, "2026-12-11"), false);
  assert.equal(isReviewDue({ reviewOn: "2026-12-01", archived: true }, "2026-12-11"), false);
  assert.equal(isReviewDue({ reviewOn: null, archived: false }, "2026-12-11"), false);
});

// ---------- Наряды-допуски ----------
import {
  canWritePermit, canWritePermitFor, canSeePermit, canCancelPermit, canWorkOnPermit, canSignPermitStep, canAddPermitMember, canAddPermitShift,
  requiredApprovers, needsAnnex, minCrew, permitPaused, permitRoleConflict, permitIssueBlockers, permitStage, annexMissing, canAddAnnex,
  canEditPermit, canReturnPermit,
  type PermitRef, type PermitStep,
} from "../lib/rules.ts";

const permit = (p: Partial<PermitRef>): PermitRef => ({ orgId: 10, companyId: 1, createdBy: 6, status: "OPEN", ...p });

test("наряд оформляют руководители и ТБ, но не рядовой работник и не механик", () => {
  assert.equal(canWritePermit(tbAvc), true);
  assert.equal(canWritePermit(subMgr), true);
  assert.equal(canWritePermit(staffAvc), false);
  assert.equal(canWritePermit(actor({ role: "MECHANIC" })), false);
});

test("наряд на организацию: своя, а компания группы и на своих субподрядчиков", () => {
  const gidtek = { id: 10, kind: "SUBCONTRACTOR" as const, parentId: 1 };
  const eonSub = { id: 20, kind: "SUBCONTRACTOR" as const, parentId: 2 };
  assert.equal(canWritePermitFor(tbAvc, gidtek), true);
  assert.equal(canWritePermitFor(tbAvc, eonSub), false);
  assert.equal(canWritePermitFor(tbGroup, eonSub), true);
  assert.equal(canWritePermitFor(subMgr, gidtek), true);
  assert.equal(canWritePermitFor(subMgr, { id: 11, kind: "SUBCONTRACTOR", parentId: 1 }), false);
});

test("видимость нарядов", () => {
  assert.equal(canSeePermit(subMgr, permit({})), true);
  // Своя история: руководитель видит свои наряды и те, где он участник; ТБ и администратор видят все.
  const mgrAvc = actor({ id: 8, role: "MANAGER", name: "Иванов Иван" });
  assert.equal(canSeePermit(mgrAvc, permit({ orgId: 1, createdBy: 3 })), false);
  assert.equal(canSeePermit(mgrAvc, permit({ orgId: 1, createdBy: 3, people: ["иванов  иван"] })), true);
  assert.equal(canSeePermit(mgrAvc, permit({ orgId: 1, createdBy: 8 })), true);
  assert.equal(canSeePermit(mgrAvc, permit({ orgId: 20, companyId: 2, createdBy: 3, people: ["Иванов Иван"] })), false);
  assert.equal(canSeePermit(subMgr, permit({ createdBy: 3 })), false);
  assert.equal(canSeePermit(actor({ id: 9, role: "SUB_TB", orgId: 10, orgKind: "SUBCONTRACTOR", orgParentId: 1 }), permit({ createdBy: 3 })), true);
  assert.equal(canSeePermit(admin, permit({ orgId: 99, createdBy: 3 })), true);
  assert.equal(canSeePermit(otherSub, permit({})), false);
  assert.equal(canSeePermit(tbAvc, permit({})), true);
  assert.equal(canSeePermit(tbEon, permit({})), false);
  assert.equal(canSeePermit(tbGroup, permit({})), true);
  assert.equal(canSeePermit(subWorker, permit({})), false);
});

test("аннулирование наряда", () => {
  assert.equal(canCancelPermit(tbAvc, permit({})), true);
  assert.equal(canCancelPermit(subMgr, permit({})), false);
  assert.equal(canCancelPermit(subMgr, permit({ status: "DRAFT" })), true);
  assert.equal(canCancelPermit(tbAvc, permit({ status: "CLOSED" })), false);
  assert.equal(canCancelPermit(admin, permit({ status: "CANCELLED" })), false);
});

test("наряд ведут только пока он не закрыт", () => {
  assert.equal(canWorkOnPermit(subMgr, permit({})), true);
  assert.equal(canWorkOnPermit(subMgr, permit({ status: "CLOSED" })), false);
  assert.equal(canWorkOnPermit(subWorker, permit({})), false);
});

test("порядок подписей в наряде как в бланке", () => {
  const s = (...x: PermitStep[]) => new Set<PermitStep>(x);
  assert.equal(canSignPermitStep("ISSUER", "DRAFT", s(), 0), true);
  assert.equal(canSignPermitStep("ISSUER", "DRAFT", s("ISSUER"), 0), false);
  assert.equal(canSignPermitStep("ADMIT", "DRAFT", s("ISSUER"), 0), true);
  assert.equal(canSignPermitStep("ADMIT", "DRAFT", s("ISSUER", "ADMIT"), 0), false);
  assert.equal(canSignPermitStep("PRODUCER", "DRAFT", s("ISSUER"), 0), false);
  assert.equal(canSignPermitStep("PRODUCER", "OPEN", s("ISSUER", "ADMIT"), 0), true);
  assert.equal(canSignPermitStep("START", "OPEN", s("ISSUER", "ADMIT", "PRODUCER"), 0), false);
  assert.equal(canSignPermitStep("START", "OPEN", s("ISSUER", "ADMIT", "PRODUCER"), 3), true);
  assert.equal(canSignPermitStep("ACCEPT", "OPEN", s("ISSUER", "ADMIT", "PRODUCER", "START"), 3), false);
  assert.equal(canSignPermitStep("ACCEPT", "OPEN", s("ISSUER", "ADMIT", "PRODUCER", "START", "HANDOVER"), 3), true);
  assert.equal(canSignPermitStep("AGREE2", "DRAFT", s("ISSUER"), 0), true);
  assert.equal(canSignPermitStep("AGREE2", "OPEN", s("ISSUER", "ADMIT"), 0), false);
  assert.equal(canSignPermitStep("START", "OPEN", s("ISSUER", "ADMIT", "PRODUCER"), 2, 3), false);
  assert.equal(canSignPermitStep("MANAGER", "CLOSED", s("ISSUER"), 0), false);
  assert.equal(canAddPermitMember("OPEN", s("ISSUER", "ADMIT")), false);
  assert.equal(canAddPermitMember("OPEN", s("ISSUER", "ADMIT", "PRODUCER")), true);
  assert.equal(canAddPermitShift("OPEN", s("ISSUER", "ADMIT", "PRODUCER", "START")), true);
  assert.equal(canAddPermitShift("OPEN", s("ISSUER", "ADMIT", "PRODUCER", "START", "HANDOVER")), false);
});

test("заявку на регистрацию рассматривает администратор и ТБ выбранной компании", () => {
  assert.equal(canReviewSignup(admin, 2), true);
  assert.equal(canReviewSignup(tbAvc, 1), true);
  assert.equal(canReviewSignup(tbAvc, 2), false);
  assert.equal(canReviewSignup(tbGroup, 1), true);
  assert.equal(canReviewSignup(subMgr, 1), false);
  assert.equal(canReviewSignup(staffAvc, 1), false);
});

test("наряд по Правилам ПР-III-ЗУ-01.09-05: согласования, бригада, приложение, перерыв", () => {
  assert.deepEqual(requiredApprovers(["HOT", "GAS", "EARTH"]), ["OPB", "GSS", "SERVICE"]);
  assert.deepEqual(requiredApprovers(["HEIGHT"]), []);
  assert.equal(needsAnnex(["HOT"]), true);
  assert.equal(needsAnnex(["REPAIR", "HEIGHT"]), false);
  assert.equal(minCrew(["REPAIR"], false), 1);
  assert.equal(minCrew(["GAS"], false), 2);
  assert.equal(minCrew(["GAS"], true), 3);
  assert.equal(permitPaused("2026-12-01 08:00", "2026-12-10"), false);
  assert.equal(permitPaused("2026-12-01 08:00", "2026-12-11"), true);
  assert.equal(permitPaused(null, "2026-12-11"), false);
});

test("совмещение обязанностей в наряде", () => {
  const base = { producer: "Иванов", issuer: "Петров", admitter: "Сидоров", manager: "Ким" };
  assert.equal(permitRoleConflict(base), null);
  assert.equal(permitRoleConflict({ ...base, admitter: "иванов " }), "producer");
  assert.equal(permitRoleConflict({ ...base, admitter: "Петров" }), null);
  assert.equal(permitRoleConflict({ ...base, admitter: "Петров", manager: "Петров" }), "three");
});

test("этапы наряда и что мешает выдаче", () => {
  const s = (...x: PermitStep[]) => new Set<PermitStep>(x);
  const b = permitIssueBlockers({ hasScheme: false, abvrDone: true, approvals: ["OPB"], signed: s("MANAGER") });
  assert.deepEqual(b, ["scheme", "measures", "agree:OPB"]);
  assert.deepEqual(permitIssueBlockers({ hasScheme: true, abvrDone: true, approvals: ["OPB"], signed: s("MANAGER", "MEASURES", "AGREE1") }), []);
  assert.equal(permitStage("DRAFT", s(), false), "PREPARE");
  assert.equal(permitStage("DRAFT", s("MANAGER"), true), "ISSUE");
  assert.equal(permitStage("DRAFT", s("ISSUER"), true), "ADMIT");
  assert.equal(permitStage("OPEN", s("ISSUER", "ADMIT"), true), "ADMIT");
  assert.equal(permitStage("OPEN", s("ISSUER", "ADMIT", "START"), true), "WORK");
  assert.equal(permitStage("CLOSED", s(), true), "DONE");
  assert.deepEqual(annexMissing(new Set(["AIR"]), false), ["WARN"]);
  assert.deepEqual(annexMissing(new Set(["AIR", "WARN"]), true), ["EXTEND"]);
  assert.equal(canAddAnnex("AIR", "DRAFT", s()), false);
  assert.equal(canAddAnnex("AIR", "DRAFT", s("ISSUER")), true);
  assert.equal(canAddAnnex("FIRE", "CLOSED", s("ISSUER", "START")), true);
  assert.equal(canAddAnnex("AIR", "CLOSED", s("ISSUER", "START")), false);
});

test("исправить наряд можно только до выдачи, вернуть — до допуска", () => {
  const s = (...x: PermitStep[]) => new Set<PermitStep>(x);
  assert.equal(canEditPermit(subMgr, permit({ status: "DRAFT" }), s("MANAGER")), true);
  assert.equal(canEditPermit(subMgr, permit({ status: "DRAFT" }), s("ISSUER")), false);
  assert.equal(canEditPermit(otherSub, permit({ status: "DRAFT" }), s()), false);
  assert.equal(canReturnPermit(subMgr, permit({ status: "DRAFT" }), s("ISSUER")), true);
  assert.equal(canReturnPermit(subMgr, permit({ status: "OPEN" }), s("ISSUER", "ADMIT")), false);
});

import { lendState } from "../lib/rules.ts";

test("lendState: на руках, просрочено, возвращено", () => {
  const today = "2026-12-17";
  assert.equal(lendState({ qty: 5, returned: 0, dateTo: "2026-12-31" }, today), "OPEN");
  assert.equal(lendState({ qty: 5, returned: 2, dateTo: "2026-12-16" }, today), "OVERDUE");
  assert.equal(lendState({ qty: 5, returned: 5, dateTo: "2026-12-01" }, today), "RETURNED");
  assert.equal(lendState({ qty: 5, returned: 0, dateTo: today }, today), "OPEN");
});

import { attendanceMarkers } from "../lib/rules.ts";

test("напоминание об отметке выхода: свои руководители подрядчика, иначе ТБ компании группы", () => {
  const sub = { id: 20, kind: "SUBCONTRACTOR" as const, parentId: 10 };
  const tb = { id: 1, role: "TB" as const, orgId: 10, orgKind: "GROUP_COMPANY" as const, orgParentId: null, groupWide: false };
  const admin = { id: 2, role: "ADMIN" as const, orgId: 10, orgKind: "GROUP_COMPANY" as const, orgParentId: null, groupWide: true };
  const boss = { id: 3, role: "MANAGER" as const, orgId: 20, orgKind: "SUBCONTRACTOR" as const, orgParentId: 10, groupWide: false };
  const worker = { id: 4, role: "STAFF" as const, orgId: 20, orgKind: "SUBCONTRACTOR" as const, orgParentId: 10, groupWide: false };
  const otherTb = { id: 5, role: "TB" as const, orgId: 11, orgKind: "GROUP_COMPANY" as const, orgParentId: null, groupWide: false };
  assert.deepEqual(attendanceMarkers(sub, [tb, admin, boss, worker, otherTb]).map((u) => u.id), [3]);
  assert.deepEqual(attendanceMarkers(sub, [tb, admin, worker, otherTb]).map((u) => u.id), [1]);
});

import { canMarkAttendance } from "../lib/rules.ts";

test("выход отмечают только субподрядчики, свои компании и партнёры нет", () => {
  const tb = { id: 1, role: "TB" as const, orgId: 10, orgKind: "GROUP_COMPANY" as const, orgParentId: null, groupWide: true };
  assert.equal(canMarkAttendance(tb, { id: 20, kind: "SUBCONTRACTOR", parentId: 10 }), true);
  assert.equal(canMarkAttendance(tb, { id: 10, kind: "GROUP_COMPANY", parentId: null }), false);
  assert.equal(canMarkAttendance(tb, { id: 30, kind: "PARTNER", parentId: 10 }), false);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canSeeItem, canIssue, canAcknowledge, canSubmitFix, canReview, isOverdue,
  canReportOn, responsibleCompanyId, canCreateOrg, canCreateUser, canExport,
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
  assert.equal(canSeeItem(subMgr, item({ status: "REPORTED" })), false);
  assert.equal(canSeeItem(subMgr, item({ status: "REJECTED" })), false);
  assert.equal(canSeeItem(subWorker, item({})), false);
});

test("автор сообщения всегда видит свою запись", () => {
  assert.equal(canSeeItem(subWorker, item({ reporterId: 8, status: "REPORTED" })), true);
  assert.equal(canSeeItem(staffAvc, item({ reporterId: 9 })), true);
  assert.equal(canSeeItem(staffAvc, item({})), false);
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

// ---------- Наряды-допуски ----------
import {
  canWritePermit, canWritePermitFor, canSeePermit, canCancelPermit, canWorkOnPermit, canSignPermitStep, canAddPermitMember, canAddPermitShift,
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
  assert.equal(canSignPermitStep("ISSUER", "DRAFT", s(), 0), false);
  assert.equal(canSignPermitStep("ADMIT", "DRAFT", s("ISSUER"), 0), true);
  assert.equal(canSignPermitStep("ADMIT", "DRAFT", s("ISSUER", "ADMIT"), 0), false);
  assert.equal(canSignPermitStep("PRODUCER", "DRAFT", s("ISSUER"), 0), false);
  assert.equal(canSignPermitStep("PRODUCER", "OPEN", s("ISSUER", "ADMIT"), 0), true);
  assert.equal(canSignPermitStep("START", "OPEN", s("ISSUER", "ADMIT", "PRODUCER"), 0), false);
  assert.equal(canSignPermitStep("START", "OPEN", s("ISSUER", "ADMIT", "PRODUCER"), 3), true);
  assert.equal(canSignPermitStep("ACCEPT", "OPEN", s("ISSUER", "ADMIT", "PRODUCER", "START"), 3), false);
  assert.equal(canSignPermitStep("ACCEPT", "OPEN", s("ISSUER", "ADMIT", "PRODUCER", "START", "HANDOVER"), 3), true);
  assert.equal(canSignPermitStep("AGREE2", "DRAFT", s("ISSUER"), 0), false);
  assert.equal(canSignPermitStep("MANAGER", "CLOSED", s("ISSUER"), 0), false);
  assert.equal(canAddPermitMember("OPEN", s("ISSUER", "ADMIT")), false);
  assert.equal(canAddPermitMember("OPEN", s("ISSUER", "ADMIT", "PRODUCER")), true);
  assert.equal(canAddPermitShift("OPEN", s("ISSUER", "ADMIT", "PRODUCER", "START")), true);
  assert.equal(canAddPermitShift("OPEN", s("ISSUER", "ADMIT", "PRODUCER", "START", "HANDOVER")), false);
});

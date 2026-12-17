import { attendanceCounts, attendanceList, addDays } from "./attendance";
import {
  listBriefings, listCertTypes, listItems, listOrgs, listPermits, listPpe, listPpeIssues, listWorkers, type Org,
} from "./data";
import { q, todayKz } from "./db";
import { fmtDate, t, tk, type Lang } from "./i18n";
import { BRIEFING_TYPES, canManageWorkers, canSeeHotwork, PERMIT_STATUSES, type Actor, type HotworkKind } from "./rules";

// Отчёты по разделам. Каждый отчёт — показатели и таблицы; одни и те же таблицы выводятся на странице,
// на печать и в файл Excel. Таблицы с пометкой detail (поимённые списки) идут только в файл.

export const REPORT_TABS = ["att", "items", "briefings", "ppe", "hot", "permits", "workers"] as const;
export type ReportTab = (typeof REPORT_TABS)[number];

export interface RStat { label: string; value: number | string; tone?: "" | "red" | "orange" | "blue" | "green" }
export interface RTable {
  title: string;
  head: string[];
  /** Какие колонки числовые (выравнивание вправо). */
  num: boolean[];
  rows: (string | number)[][];
  /** Колонка, по которой рисуется полоса относительной величины. */
  bar?: number;
  detail?: boolean;
}
export interface Report { stats: RStat[]; tables: RTable[] }

export interface ReportArgs { from: string; to: string; orgId: number }

/** Организации, по которым пользователь получает отчёты. */
export async function reportOrgs(a: Actor): Promise<Org[]> {
  return (await listOrgs()).filter((o) => canManageWorkers(a, o));
}

const inRange = (d: string | null | undefined, from: string, to: string) => !!d && d.slice(0, 10) >= from && d.slice(0, 10) <= to;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const byDesc = <T,>(m: Map<string, T>, key: (v: T) => number) => [...m].sort((x, y) => key(y[1]) - key(x[1]));

function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

export async function buildReport(tab: ReportTab, a: Actor, L: Lang, args: ReportArgs): Promise<Report> {
  const orgs = await reportOrgs(a);
  const scope = new Set(orgs.filter((o) => !args.orgId || o.id === args.orgId).map((o) => o.id));
  const { from, to } = args;
  const T = (k: Parameters<typeof t>[1]) => t(L, k);

  switch (tab) {
    case "att": {
      const counts = (await attendanceCounts(from, to)).filter((c) => scope.has(c.orgId));
      const name = new Map(orgs.map((o) => [o.id, o.name]));
      const perOrg = new Map<number, { days: number; sum: number; max: number }>();
      const perDay = new Map<string, { sum: number; orgs: number }>();
      for (const c of counts) {
        const o = perOrg.get(c.orgId) ?? { days: 0, sum: 0, max: 0 };
        o.days++; o.sum += c.count; o.max = Math.max(o.max, c.count);
        perOrg.set(c.orgId, o);
        const d = perDay.get(c.day) ?? { sum: 0, orgs: 0 };
        d.sum += c.count; d.orgs++;
        perDay.set(c.day, d);
      }
      const total = counts.reduce((s, c) => s + c.count, 0);
      const days = [...perDay.keys()].sort();
      const list = await attendanceList(from, to, [...scope]);
      // Табель: организации по строкам, дни по колонкам.
      const all = daysBetween(from, to > todayKz() ? todayKz() : to);
      const matrixOrgs = [...perOrg.keys()].sort((x, y) => (name.get(x) ?? "").localeCompare(name.get(y) ?? ""));
      return {
        stats: [
          { label: T("rpManDays"), value: total, tone: "blue" },
          { label: T("rpAvgDay"), value: days.length ? Math.round(total / days.length) : 0 },
          { label: T("rpMaxDay"), value: Math.max(0, ...[...perDay.values()].map((d) => d.sum)), tone: "green" },
          { label: T("rpOrgsMarked"), value: perOrg.size },
        ],
        tables: [
          {
            title: T("rpByOrg"),
            head: [T("org"), T("rpDaysMarked"), T("rpManDays"), T("rpAvgDay"), T("rpMaxDay")],
            num: [false, true, true, true, true],
            rows: [...perOrg].sort((x, y) => y[1].sum - x[1].sum)
              .map(([id, o]) => [name.get(id) ?? "—", o.days, o.sum, Math.round(o.sum / o.days), o.max]),
            bar: 2,
          },
          {
            title: T("rpByDay"),
            head: [T("date"), T("calPeople"), T("calOrgs")],
            num: [false, true, true],
            rows: days.slice().reverse().map((d) => [fmtDate(d), perDay.get(d)!.sum, perDay.get(d)!.orgs]),
            bar: 1,
          },
          {
            title: T("rpTimesheet"),
            head: [T("org"), ...all.map((d) => d.slice(8, 10) + "." + d.slice(5, 7)), T("total")],
            num: [false, ...all.map(() => true), true],
            rows: matrixOrgs.map((id) => [
              name.get(id) ?? "—",
              ...all.map((d) => counts.find((c) => c.orgId === id && c.day === d)?.count ?? ""),
              perOrg.get(id)!.sum,
            ]),
            detail: true,
          },
          {
            title: T("rpPeopleList"),
            head: [T("date"), T("org"), T("fullName"), T("wkIin"), T("position")],
            num: [false, false, false, false, false],
            rows: list.map((r) => [fmtDate(r.day), r.orgName, r.fullName, r.iin, r.position]),
            detail: true,
          },
        ],
      };
    }

    case "items": {
      const items = (await listItems(a)).filter(
        (i) => inRange(i.createdAt, from, to) && (scope.has(i.targetOrgId) || (!args.orgId && scope.has(i.companyId)))
      );
      const live = items.filter((i) => i.status !== "REJECTED");
      const OPEN = ["ISSUED", "IN_WORK", "ON_REVIEW", "RETURNED"];
      const byOrg = new Map<string, { total: number; open: number; overdue: number; closed: number }>();
      const byCat = new Map<string, number>();
      for (const i of live) {
        const o = byOrg.get(i.targetOrgName) ?? { total: 0, open: 0, overdue: 0, closed: 0 };
        o.total++;
        if (OPEN.includes(i.status)) o.open++;
        if (i.overdue) o.overdue++;
        if (i.status === "CLOSED") o.closed++;
        byOrg.set(i.targetOrgName, o);
        const c = L === "kk" && i.categoryKk ? i.categoryKk : i.categoryRu;
        byCat.set(c, (byCat.get(c) ?? 0) + 1);
      }
      const closed = live.filter((i) => i.status === "CLOSED").length;
      return {
        stats: [
          { label: T("rpViolations"), value: live.length, tone: "blue" },
          { label: T("rpOpenNow"), value: live.filter((i) => OPEN.includes(i.status)).length, tone: "orange" },
          { label: T("overdue"), value: live.filter((i) => i.overdue).length, tone: "red" },
          { label: T("rpClosedShare"), value: pct(closed, live.length), tone: "green" },
        ],
        tables: [
          {
            title: T("rpByOrg"),
            head: [T("org"), T("total"), T("open"), T("overdue"), T("closed"), T("rpClosedShare")],
            num: [false, true, true, true, true, true],
            rows: byDesc(byOrg, (o) => o.total).map(([n, o]) => [n, o.total, o.open, o.overdue, o.closed, pct(o.closed, o.total)]),
            bar: 1,
          },
          {
            title: T("byCategory"),
            head: [T("category"), T("total"), T("rpShare")],
            num: [false, true, true],
            rows: byDesc(byCat, (n) => n).map(([n, c]) => [n, c, pct(c, live.length)]),
            bar: 1,
          },
          {
            title: T("rpByStatus"),
            head: [T("status"), T("total")],
            num: [false, true],
            rows: ["REPORTED", "ISSUED", "IN_WORK", "ON_REVIEW", "RETURNED", "CLOSED", "REJECTED"]
              .map((s) => [tk(L, "st", s), items.filter((i) => i.status === s).length] as (string | number)[])
              .filter((r) => (r[1] as number) > 0),
          },
          {
            title: T("rpList"),
            head: [T("number"), T("created"), T("status"), T("whoViolated"), T("category"), T("place"), T("description"), T("due"), T("overdue")],
            num: Array(9).fill(false),
            rows: items.map((i) => [
              i.number ?? `№ ${i.id}`, fmtDate(i.createdAt), tk(L, "st", i.status), i.targetOrgName,
              L === "kk" && i.categoryKk ? i.categoryKk : i.categoryRu, i.place, i.description,
              i.immediate ? T("immediately") : fmtDate(i.due), i.overdue ? T("yes") : "",
            ]),
            detail: true,
          },
        ],
      };
    }

    case "briefings": {
      const list = (await listBriefings(a)).filter((b) => inRange(b.heldOn, from, to) && scope.has(b.orgId));
      const people = list.reduce((s, b) => s + b.attendees, 0);
      const byOrg = new Map<string, { n: number; people: number }>();
      for (const b of list) {
        const o = byOrg.get(b.orgName) ?? { n: 0, people: 0 };
        o.n++; o.people += b.attendees;
        byOrg.set(b.orgName, o);
      }
      return {
        stats: [
          { label: T("rpBriefings"), value: list.length, tone: "blue" },
          { label: T("brAttendees"), value: people, tone: "green" },
          { label: T("brOpen"), value: list.filter((b) => b.status === "OPEN").length, tone: "orange" },
        ],
        tables: [
          {
            title: T("rpByType"),
            head: [T("brType"), T("total"), T("brAttendees")],
            num: [false, true, true],
            rows: BRIEFING_TYPES.map((k) => {
              const x = list.filter((b) => b.type === k);
              return [tk(L, "bt", k), x.length, x.reduce((s, b) => s + b.attendees, 0)];
            }),
            bar: 1,
          },
          {
            title: T("rpByOrg"),
            head: [T("org"), T("total"), T("brAttendees")],
            num: [false, true, true],
            rows: byDesc(byOrg, (o) => o.n).map(([n, o]) => [n, o.n, o.people]),
            bar: 1,
          },
          {
            title: T("rpList"),
            head: [T("date"), T("brType"), T("org"), T("brTopic"), T("brConductor"), T("brAttendees")],
            num: [false, false, false, false, false, true],
            rows: list.map((b) => [fmtDate(b.heldOn), tk(L, "bt", b.type), b.orgName, b.topic, b.conductorName, b.attendees]),
            detail: true,
          },
        ],
      };
    }

    case "ppe": {
      const allStock = (await listPpe(a, undefined, true)).filter((p) => scope.has(p.orgId));
      const stock = allStock.filter((p) => p.active);
      const issues = (await listPpeIssues(allStock)).filter((i) => inRange(i.createdAt, from, to));
      const byItem = new Map<string, { unit: string; qty: number; n: number }>();
      const byOrg = new Map<string, { n: number; qty: number }>();
      for (const i of issues) {
        const x = byItem.get(i.ppeName) ?? { unit: i.unit, qty: 0, n: 0 };
        x.qty += i.qty; x.n++;
        byItem.set(i.ppeName, x);
        const o = byOrg.get(i.orgName) ?? { n: 0, qty: 0 };
        o.n++; o.qty += i.qty;
        byOrg.set(i.orgName, o);
      }
      const low = stock.filter((p) => p.low);
      return {
        stats: [
          { label: T("rpIssues"), value: issues.length, tone: "blue" },
          { label: T("rpUnitsIssued"), value: issues.reduce((s, i) => s + i.qty, 0), tone: "green" },
          { label: T("rpLowStock"), value: low.length, tone: low.length ? "red" : "" },
        ],
        tables: [
          {
            title: T("rpByItem"),
            head: [T("rpPpeName"), T("rpUnit"), T("rpIssues"), T("rpUnitsIssued")],
            num: [false, false, true, true],
            rows: byDesc(byItem, (x) => x.qty).map(([n, x]) => [n, x.unit, x.n, x.qty]),
            bar: 3,
          },
          {
            title: T("rpByOrg"),
            head: [T("org"), T("rpIssues"), T("rpUnitsIssued")],
            num: [false, true, true],
            rows: byDesc(byOrg, (o) => o.qty).map(([n, o]) => [n, o.n, o.qty]),
            bar: 2,
          },
          {
            title: T("rpLowStock"),
            head: [T("org"), T("rpPpeName"), T("rpStock"), T("rpMin")],
            num: [false, false, true, true],
            rows: low.map((p) => [p.orgName, p.name, `${p.stock} ${p.unit}`, `${p.minQty} ${p.unit}`]),
          },
          {
            title: T("rpList"),
            head: [T("date"), T("org"), T("rpPpeName"), T("rpUnitsIssued"), T("fullName"), T("position")],
            num: [false, false, false, true, false, false],
            rows: issues.map((i) => [fmtDate(i.createdAt), i.orgName, i.ppeName, i.qty, i.recipientName, i.recipientPosition]),
            detail: true,
          },
        ],
      };
    }

    case "hot": {
      const rows = await q(
        `SELECT h.*, o.name AS org_name FROM hotwork h JOIN org o ON o.id = h.org_id
         WHERE h.cancelled = 0 AND h.work_date >= ? AND h.work_date <= ? ORDER BY h.work_date, h.time_from`,
        [from, to]
      );
      const list = rows
        .map((r) => ({
          day: r.work_date as string, kind: r.kind as HotworkKind, orgId: r.org_id as number, orgName: r.org_name as string,
          companyId: r.company_id as number, createdBy: r.created_by as number, place: r.place as string,
          time: r.time_from as string, responsible: r.responsible as string,
        }))
        .filter((h) => scope.has(h.orgId) && canSeeHotwork(a, h));
      const byOrg = new Map<string, { fire: number; gas: number }>();
      const byDay = new Map<string, number>();
      for (const h of list) {
        const o = byOrg.get(h.orgName) ?? { fire: 0, gas: 0 };
        if (h.kind === "FIRE") o.fire++; else o.gas++;
        byOrg.set(h.orgName, o);
        byDay.set(h.day, (byDay.get(h.day) ?? 0) + 1);
      }
      return {
        stats: [
          { label: T("rpHotTotal"), value: list.length, tone: "blue" },
          { label: T("hot_FIRE"), value: list.filter((h) => h.kind === "FIRE").length, tone: "orange" },
          { label: T("hot_GAS"), value: list.filter((h) => h.kind === "GAS").length },
          { label: T("rpWorkDays"), value: byDay.size },
        ],
        tables: [
          {
            title: T("rpByOrg"),
            head: [T("org"), T("hot_FIRE"), T("hot_GAS"), T("total")],
            num: [false, true, true, true],
            rows: byDesc(byOrg, (o) => o.fire + o.gas).map(([n, o]) => [n, o.fire, o.gas, o.fire + o.gas]),
            bar: 3,
          },
          {
            title: T("rpByDay"),
            head: [T("date"), T("total")],
            num: [false, true],
            rows: [...byDay].sort((x, y) => y[0].localeCompare(x[0])).map(([d, n]) => [fmtDate(d), n]),
            bar: 1,
          },
          {
            title: T("rpList"),
            head: [T("date"), T("hotKind"), T("org"), T("place"), T("hotTime"), T("hotResponsible")],
            num: Array(6).fill(false),
            rows: list.map((h) => [fmtDate(h.day), tk(L, "hot", h.kind), h.orgName, h.place, h.time, h.responsible]),
            detail: true,
          },
        ],
      };
    }

    case "permits": {
      const list = (await listPermits(a)).filter((p) => inRange(p.createdAt, from, to) && scope.has(p.orgId));
      const byOrg = new Map<string, Record<string, number>>();
      for (const p of list) {
        const o = byOrg.get(p.orgName) ?? {};
        o[p.status] = (o[p.status] ?? 0) + 1;
        byOrg.set(p.orgName, o);
      }
      const n = (s: string) => list.filter((p) => p.status === s).length;
      return {
        stats: [
          { label: T("rpPermits"), value: list.length, tone: "blue" },
          { label: tk(L, "permSt", "OPEN"), value: n("OPEN"), tone: "orange" },
          { label: tk(L, "permSt", "CLOSED"), value: n("CLOSED"), tone: "green" },
          { label: tk(L, "permSt", "CANCELLED"), value: n("CANCELLED") },
        ],
        tables: [
          {
            title: T("rpByOrg"),
            head: [T("org"), ...PERMIT_STATUSES.map((s) => tk(L, "permSt", s)), T("total")],
            num: [false, ...PERMIT_STATUSES.map(() => true), true],
            rows: [...byOrg].map(([name, o]) => [name, ...PERMIT_STATUSES.map((s) => o[s] ?? 0), Object.values(o).reduce((x, y) => x + y, 0)] as (string | number)[])
              .sort((x, y) => (y.at(-1) as number) - (x.at(-1) as number)),
            bar: PERMIT_STATUSES.length + 1,
          },
          {
            title: T("rpList"),
            head: [T("number"), T("created"), T("status"), T("org"), T("rpProducer"), T("rpIssuer")],
            num: Array(6).fill(false),
            rows: list.map((p) => [p.number, fmtDate(p.createdAt), tk(L, "permSt", p.status), p.orgName, p.producerName, p.issuerName]),
            detail: true,
          },
        ],
      };
    }

    case "workers": {
      const list = (await listWorkers(a)).filter((w) => scope.has(w.orgId));
      const types = await listCertTypes();
      const byOrg = new Map<string, { n: number; bad: number; soon: number; para: number }>();
      for (const w of list) {
        const o = byOrg.get(w.orgName) ?? { n: 0, bad: 0, soon: 0, para: 0 };
        o.n++;
        if (w.state === "EXPIRED" || w.state === "MISSING") o.bad++;
        if (w.state === "SOON") o.soon++;
        if (w.paramedicOk) o.para++;
        byOrg.set(w.orgName, o);
      }
      const bad = list.filter((w) => w.state === "EXPIRED" || w.state === "MISSING").length;
      return {
        stats: [
          { label: T("wkTotal"), value: list.length, tone: "blue" },
          { label: T("wkProblems"), value: bad, tone: bad ? "red" : "green" },
          { label: T("wkSoonTab"), value: list.filter((w) => w.state === "SOON").length, tone: "orange" },
          { label: T("wkParamedics"), value: list.filter((w) => w.paramedicOk).length },
        ],
        tables: [
          {
            title: T("rpByOrg"),
            head: [T("org"), T("wkTotal"), T("wkProblems"), T("wkSoonTab"), T("wkParamedics")],
            num: [false, true, true, true, true],
            rows: byDesc(byOrg, (o) => o.n).map(([n, o]) => [n, o.n, o.bad, o.soon, o.para]),
            bar: 1,
          },
          {
            title: T("rpByDoc"),
            head: [T("rpDoc"), T("cs_MISSING"), T("cs_EXPIRED"), T("cs_SOON")],
            num: [false, true, true, true],
            rows: types
              .map((ct) => {
                const st = list.map((w) => w.states.get(ct.id));
                return [ct.nameRu, st.filter((s) => s === "MISSING").length, st.filter((s) => s === "EXPIRED").length, st.filter((s) => s === "SOON").length] as (string | number)[];
              })
              .filter((r) => (r[1] as number) + (r[2] as number) + (r[3] as number) > 0),
          },
          {
            title: T("rpList"),
            head: [T("fullName"), T("wkIin"), T("position"), T("org"), T("status")],
            num: Array(5).fill(false),
            rows: list.map((w) => [w.fullName, w.iin, w.position, w.orgName, tk(L, "cs", w.state)]),
            detail: true,
          },
        ],
      };
    }
  }
}

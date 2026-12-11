import { q } from "./db";
import { t, type Lang } from "./i18n";

// Выход на работу. Число людей по организациям видят все пользователи, фамилии видят те,
// кто ведёт список сотрудников этой организации, и те, у кого есть доступ к отчётам.

export interface DayOrgCount {
  day: string;
  orgId: number;
  count: number;
}

/** Сколько людей вышло по дням и организациям за период (включительно). */
export async function attendanceCounts(from: string, to: string): Promise<DayOrgCount[]> {
  const rows = await q<{ day: string; org_id: number; n: number }>(
    `SELECT day, org_id, COUNT(*)::int AS n FROM attendance WHERE day >= ? AND day <= ? GROUP BY day, org_id ORDER BY day`,
    [from, to]
  );
  return rows.map((r) => ({ day: r.day, orgId: r.org_id, count: r.n }));
}

export interface DayOrgInfo {
  orgId: number;
  count: number;
  markedBy: string;
  markedAt: string;
}

/** Кто и когда последним отмечал организацию в этот день. */
export async function dayInfo(day: string): Promise<DayOrgInfo[]> {
  const rows = await q(
    `SELECT a.org_id, COUNT(*)::int AS n, MAX(a.marked_at) AS at,
            (SELECT u.name FROM attendance b JOIN users u ON u.id = b.marked_by
             WHERE b.day = a.day AND b.org_id = a.org_id ORDER BY b.marked_at DESC LIMIT 1) AS who
     FROM attendance a WHERE a.day = ? GROUP BY a.day, a.org_id`,
    [day]
  );
  return rows.map((r) => ({ orgId: r.org_id as number, count: r.n as number, markedBy: (r.who as string) ?? "", markedAt: r.at as string }));
}

/** Отмеченные в этот день сотрудники организации. */
export async function markedIds(orgId: number, day: string): Promise<number[]> {
  const rows = await q<{ worker_id: number }>("SELECT worker_id FROM attendance WHERE org_id = ? AND day = ?", [orgId, day]);
  return rows.map((r) => r.worker_id);
}

/** Последний день до указанного, когда организация отмечала выход: для кнопки «как в прошлый раз». */
export async function lastMarkedDay(orgId: number, before: string): Promise<string | null> {
  const [r] = await q<{ day: string }>("SELECT MAX(day) AS day FROM attendance WHERE org_id = ? AND day < ?", [orgId, before]);
  return r?.day ?? null;
}

export interface AttendanceRow {
  day: string;
  orgId: number;
  orgName: string;
  workerId: number;
  fullName: string;
  iin: string;
  position: string;
}

/** Поимённый список за период по организациям. */
export async function attendanceList(from: string, to: string, orgIds: number[]): Promise<AttendanceRow[]> {
  if (orgIds.length === 0) return [];
  const rows = await q(
    `SELECT a.day, a.org_id, o.name AS org_name, w.id AS worker_id, w.full_name, w.iin, w.position
     FROM attendance a JOIN worker w ON w.id = a.worker_id JOIN org o ON o.id = a.org_id
     WHERE a.day >= ? AND a.day <= ? AND a.org_id = ANY(?::int[])
     ORDER BY a.day, o.name, w.full_name`,
    [from, to, orgIds]
  );
  return rows.map((r) => ({
    day: r.day as string,
    orgId: r.org_id as number,
    orgName: r.org_name as string,
    workerId: r.worker_id as number,
    fullName: r.full_name as string,
    iin: r.iin as string,
    position: r.position as string,
  }));
}

/** Сколько активных сотрудников в базе каждой организации. */
export async function workerTotals(): Promise<Map<number, number>> {
  const rows = await q<{ org_id: number; n: number }>("SELECT org_id, COUNT(*)::int AS n FROM worker WHERE active = 1 GROUP BY org_id");
  return new Map(rows.map((r) => [r.org_id, r.n]));
}

// ---------- Даты ----------

export const isDay = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));

export function addDays(day: string, n: number): string {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Первый и последний день месяца. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** День недели с понедельника: 0 понедельник, 6 воскресенье. */
export const weekday = (day: string) => (new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7;

/** Сколько дней назад руководитель может поправить отметку. ТБ и администратор правят любой прошедший день. */
export const EDIT_BACK_DAYS = 7;

export function monthName(L: Lang, month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${t(L, "calMonths").split(",")[m - 1]} ${y}`;
}
export function dayTitle(L: Lang, day: string): string {
  const [, m, d] = day.split("-").map(Number);
  return `${t(L, "calWeekdaysLong").split(",")[weekday(day)]}, ${d} ${t(L, "calMonthsGen").split(",")[m - 1]}`;
}


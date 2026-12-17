import { nowKz, q, tx } from "./db";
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

/** Организации, отметившие этот день (в том числе с нулём вышедших): сколько людей, кто и когда сохранил. */
export async function dayInfo(day: string): Promise<DayOrgInfo[]> {
  const rows = await q(
    `SELECT d.org_id, d.marked_at AS at, u.name AS who,
            (SELECT COUNT(*)::int FROM attendance a WHERE a.day = d.day AND a.org_id = d.org_id) AS n
     FROM attendance_day d JOIN users u ON u.id = d.marked_by WHERE d.day = ?`,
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
  const [r] = await q<{ day: string }>("SELECT MAX(day) AS day FROM attendance_day WHERE org_id = ? AND day < ?", [orgId, before]);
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


// ---------- Сохранение отметки ----------

/**
 * Записать, кто из действующих сотрудников организации вышел в этот день. Права проверяет вызывающий.
 * Возвращает число отмеченных.
 */
export async function saveAttendance(
  userId: number, orgId: number, day: string, workerIds: number[], onlyIfUnmarked = false,
): Promise<number | null> {
  const own = await q<{ id: number }>("SELECT id FROM worker WHERE org_id = ? AND active = 1 AND id = ANY(?::int[])", [orgId, workerIds]);
  const ok = own.map((r) => r.id);
  const done = await tx(async (query) => {
    // «Как в прошлый раз» не перезаписывает день, который уже кто-то отметил: проверка и запись под одной блокировкой.
    if (onlyIfUnmarked) {
      const ins = await query(
        "INSERT INTO attendance_day (org_id, day, marked_by, marked_at) VALUES (?,?,?,?) ON CONFLICT (org_id, day) DO NOTHING RETURNING org_id",
        [orgId, day, userId, nowKz()]
      );
      if (!ins.length) return false;
    }
    // Снимаются только отметки действующих сотрудников: уволенные в списке не показываются, их прошлые отметки остаются.
    await query(
      `DELETE FROM attendance WHERE org_id = ? AND day = ? AND NOT (worker_id = ANY(?::int[]))
       AND worker_id IN (SELECT id FROM worker WHERE active = 1)`,
      [orgId, day, ok]
    );
    const now = nowKz();
    await query(
      `INSERT INTO attendance_day (org_id, day, marked_by, marked_at) VALUES (?,?,?,?)
       ON CONFLICT (org_id, day) DO UPDATE SET marked_by = excluded.marked_by, marked_at = excluded.marked_at`,
      [orgId, day, userId, now]
    );
    for (const id of ok) {
      // Если сотрудника в этот день уже отметила другая организация, отметка переходит к этой.
      await query(
        `INSERT INTO attendance (day, worker_id, org_id, marked_by, marked_at) VALUES (?,?,?,?,?)
         ON CONFLICT (day, worker_id) DO UPDATE SET org_id = excluded.org_id, marked_by = excluded.marked_by, marked_at = excluded.marked_at`,
        [day, id, orgId, userId, now]
      );
    }
    return true;
  });
  return done ? ok.length : null;
}

export async function isMarked(orgId: number, day: string): Promise<boolean> {
  return (await q("SELECT 1 AS x FROM attendance_day WHERE org_id = ? AND day = ?", [orgId, day])).length > 0;
}

/** Прошлая отметка организации, которую можно повторить одним нажатием: день и кто из действующих сотрудников вышел. */
export async function lastMarking(orgId: number, before: string): Promise<{ day: string; ids: number[] } | null> {
  const day = await lastMarkedDay(orgId, before);
  if (!day) return null;
  const rows = await q<{ worker_id: number }>(
    "SELECT a.worker_id FROM attendance a JOIN worker w ON w.id = a.worker_id WHERE a.org_id = ? AND a.day = ? AND w.active = 1",
    [orgId, day]
  );
  return { day, ids: rows.map((r) => r.worker_id) };
}

/**
 * Отметить сегодня тех же, кто вышел в прошлый раз, если день ещё никто не отметил.
 * «none»: повторять нечего, «done»: день уже отмечен (старое уведомление или вкладка), прежняя отметка не тронута.
 */
export async function repeatLastMarking(userId: number, orgId: number, day: string): Promise<{ n: number; from: string } | "none" | "done"> {
  const last = await lastMarking(orgId, day);
  if (!last) return "none";
  const n = await saveAttendance(userId, orgId, day, last.ids, true);
  return n === null ? "done" : { n, from: last.day };
}

/** Надпись кнопки «как в прошлый раз»: «Как вчера · 14 чел.» или «Как 12.12 · 14 чел.». */
export function quickLabel(L: Lang, lastDay: string, n: number, today: string): string {
  const d = lastDay === addDays(today, -1) ? t(L, "calYesterday").toLowerCase() : `${lastDay.slice(8, 10)}.${lastDay.slice(5, 7)}`;
  return t(L, "calQuickBtn").replace("{d}", d).replace("{n}", String(n));
}

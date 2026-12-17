import { listOrgs, telegramUsers, type TgUser } from "./data";
import { dayInfo, lastMarking, quickLabel, weekday, workerTotals } from "./attendance";
import { attendanceRemindOn, getSetting, q, setSetting, todayKz } from "./db";
import { fmtDate, t } from "./i18n";
import { attendanceMarkers as markersFor, tracksAttendance, type Actor } from "./rules";
import { appUrl, deliver } from "./telegram";

// Утреннее напоминание отметить выход на работу. Получают те, кто вносит данные за организацию:
// её собственные руководители и ТБ, а если своих нет (подрядчика ведёт наша компания), ТБ и руководители компании группы над ней.

interface Pending { orgId: number; orgName: string; total: number; last: { day: string; n: number } | null }

export async function remindAttendance(force = false): Promise<{ orgs: number; sent: number }> {
  const today = todayKz();
  // В воскресенье не напоминаем: если кто-то работает, отметить можно и без напоминания.
  if (weekday(today) === 6 && !force) return { orgs: 0, sent: 0 };
  if (!force && !(await attendanceRemindOn())) return { orgs: 0, sent: 0 };
  const saved = JSON.parse(await getSetting("attendance_reminded", "{}")) as { date?: string; users?: number[] };
  const done = new Set(!force && saved.date === today ? saved.users ?? [] : []);

  const totals = await workerTotals();
  const marked = new Set((await dayInfo(today)).map((i) => i.orgId));
  const orgs = (await listOrgs()).filter((o) => tracksAttendance(o) && (totals.get(o.id) ?? 0) > 0 && !marked.has(o.id));
  if (orgs.length === 0) return { orgs: 0, sent: 0 };

  // Кто может вносить данные: все действующие руководители и специалисты, а не только подключившие уведомления,
  // чтобы ТБ компании не получал напоминания за подрядчика, у которого есть свой руководитель.
  const all = (await q(
    `SELECT u.id, u.role, u.org_id, u.group_wide, o.kind AS org_kind, o.parent_id AS org_parent_id
     FROM users u JOIN org o ON o.id = u.org_id WHERE u.active = 1 AND u.removed = 0 AND u.pending = 0 AND o.active = 1`
  )).map((r) => ({
    id: r.id as number, role: r.role as Actor["role"], orgId: r.org_id as number, orgKind: r.org_kind as Actor["orgKind"],
    orgParentId: (r.org_parent_id as number | null) ?? null, groupWide: !!r.group_wide,
  }));
  const reachable = new Map((await telegramUsers()).map((u) => [u.id, u]));

  const perUser = new Map<number, Pending[]>();
  for (const o of orgs) {
    const last = await lastMarking(o.id, today);
    const p: Pending = { orgId: o.id, orgName: o.name, total: totals.get(o.id) ?? 0, last: last ? { day: last.day, n: last.ids.length } : null };
    for (const m of markersFor(o, all)) {
      if (!reachable.has(m.id) || done.has(m.id)) continue;
      perUser.set(m.id, [...(perUser.get(m.id) ?? []), p]);
    }
  }

  let sent = 0;
  for (const [id, list] of perUser) {
    const u = reachable.get(id)!;
    if (await deliver(u, telegramText(u, list), pushOf(u, list))) {
      sent++;
      done.add(id);
    }
  }
  await setSetting("attendance_reminded", JSON.stringify({ date: today, users: [...done] }));
  return { orgs: orgs.length, sent };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function line(u: TgUser, p: Pending): string {
  const L = u.lang;
  const base = t(L, "calRemindBase").replace("{n}", String(p.total));
  const prev = p.last ? " · " + t(L, "calRemindPrev").replace("{d}", fmtDate(p.last.day)).replace("{n}", String(p.last.n)) : "";
  return `${p.orgName}: ${base}${prev}`;
}

function telegramText(u: TgUser, list: Pending[]): string {
  const link = appUrl() ? `\n${appUrl()}/calendar/mark${list.length === 1 ? `?org=${list[0].orgId}` : ""}` : "";
  return `📋 <b>${t(u.lang, "calNotMarkedToday")}</b>\n\n${list.map((p) => "• " + esc(line(u, p))).join("\n")}${link}`;
}

function pushOf(u: TgUser, list: Pending[]) {
  const L = u.lang;
  const one = list.length === 1 ? list[0] : null;
  return {
    title: t(L, "calNotMarkedToday"),
    body: list.slice(0, 4).map((p) => line(u, p)).join("\n") + (list.length > 4 ? "\n…" : ""),
    url: one ? `/calendar/mark?org=${one.orgId}` : "/",
    tag: "attendance",
    // На Android и компьютере в уведомлении есть кнопка: сохранить «как в прошлый раз», не открывая приложение.
    actions: one?.last && one.last.n > 0
      ? [{ action: "quick", title: quickLabel(L, one.last.day, one.last.n, todayKz()) }]
      : undefined,
    data: one ? { quickOrg: one.orgId } : undefined,
  };
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { FileSpreadsheet, Info, Users } from "lucide-react";
import { AttendancePicker } from "@/components/AttendancePicker";
import { FilterSelect } from "@/components/FilterSelect";
import { ExcelSample } from "@/components/ExcelSample";
import { Empty, PageHeader } from "@/components/ui";
import { sectionAllowed } from "@/lib/access";
import { addDays, dayTitle, isDay, isMarked, lastMarkedDay, markedIds } from "@/lib/attendance";
import { requireUser } from "@/lib/auth";
import { listOrgs, listProfessions } from "@/lib/data";
import { attendanceEditDays, q, todayKz } from "@/lib/db";
import { fmtDate, t } from "@/lib/i18n";
import { urlWith } from "@/lib/paging";
import { canManageLists, canMarkAttendance } from "@/lib/rules";

// Ежедневная отметка: руководитель выбирает из своей базы сотрудников тех, кто вышел на работу.
export default async function MarkPage({ searchParams }: { searchParams: Promise<{ org?: string; d?: string }> }) {
  const u = await requireUser();
  const L = u.lang;
  const orgs = (await listOrgs()).filter((o) => canMarkAttendance(u, o));
  if (orgs.length === 0) notFound();
  const sp = await searchParams;
  const today = todayKz();
  const minDay = canManageLists(u) ? "2000-01-01" : addDays(today, -(await attendanceEditDays()));
  let day = isDay(sp.d) ? sp.d : today;
  if (day > today) day = today;
  if (day < minDay) day = minDay;
  const org = orgs.find((o) => o.id === Number(sp.org)) ?? orgs.find((o) => o.id === u.orgId) ?? orgs[0];

  const workers = await q<{ id: number; full_name: string; position: string }>(
    "SELECT id, full_name, position FROM worker WHERE org_id = ? AND active = 1 ORDER BY full_name",
    [org.id]
  );
  const marked = await markedIds(org.id, day);
  const prevDay = await lastMarkedDay(org.id, day);
  const prev = prevDay ? await markedIds(org.id, prevDay) : [];
  // День ещё не отмечен: сразу выбраны те, кто вышел в прошлый раз. Обычно остаётся только нажать «Сохранить».
  const dayDone = await isMarked(org.id, day);
  const prefill = !dayDone && prev.length > 0;
  const yesterday = addDays(today, -1);
  const href = (p: Record<string, string | number | undefined>) => urlWith("/calendar/mark", { org: org.id, d: day, ...p });
  const workersOpen = await sectionAllowed(u, "workers");
  const crane = workers.length === 0 ? (await listProfessions()).find((p) => p.nameRu.startsWith("Машинист")) : undefined;

  return (
    <div className="form-wrap">
      <PageHeader title={t(L, "calMark")} sub={`${org.name} · ${dayTitle(L, day)}`} />

      <details className="card howto" open={marked.length === 0 && !prevDay}>
        <summary><Info size={18} aria-hidden />{t(L, "calHowTitle")}</summary>
        <ol>
          <li>{t(L, "calHow1")}</li>
          <li>{t(L, "calHow2")}</li>
          <li>{t(L, "calHow3")}</li>
        </ol>
      </details>

      <section className="card mark-ctl">
        {orgs.length > 1 && (
          <FilterSelect
            label={t(L, "org")}
            value={String(org.id)}
            options={orgs.map((o) => ({ value: String(o.id), href: href({ org: o.id }), label: o.name }))}
          />
        )}
        <form method="get" className="row">
          {orgs.length > 1 && <input type="hidden" name="org" value={org.id} />}
          <input type="date" name="d" defaultValue={day} min={minDay} max={today} aria-label={t(L, "date")} style={{ flex: 1, minWidth: 150 }} />
          <button className="btn ghost">{t(L, "hotShow")}</button>
        </form>
        <div className="pills">
          <Link className={`pill ${day === today ? "on" : ""}`} href={href({ d: today })}>{t(L, "hotToday")}</Link>
          {yesterday >= minDay && <Link className={`pill ${day === yesterday ? "on" : ""}`} href={href({ d: yesterday })}>{t(L, "calYesterday")}</Link>}
        </div>
      </section>

      {workers.length === 0 ? (
        <section className="card">
          <Empty
            icon={Users}
            title={t(L, "calNoWorkers")}
            text={t(L, "calNoWorkersText")}
            href={workersOpen ? "/workers/import" : undefined}
            action={t(L, "wkImport")}
          />
          {workersOpen && <ExcelSample lang={L} prof={crane?.nameRu} compact />}
        </section>
      ) : (
        <>
          {workersOpen && (
            <p className="hint row" style={{ gap: 6 }}>
              <FileSpreadsheet size={15} aria-hidden />
              {t(L, "calNotInList")} <Link className="link" href="/workers/import">{t(L, "wkImport")}</Link>
            </p>
          )}
          <AttendancePicker
            key={`${org.id}-${day}`}
            orgId={org.id}
            day={day}
            workers={workers.map((w) => ({ id: w.id, name: w.full_name, position: w.position }))}
            initial={prefill ? prev : marked}
            prefilled={prefill}
            prev={prev}
            prevLabel={prevDay ? fmtDate(prevDay) : ""}
            lang={L}
          />
        </>
      )}
    </div>
  );
}

import { PageHeader } from "@/components/ui";
import Link from "next/link";
import { ArrowLeft, CalendarX2, Flame, MapPin, Plus, UserRound, Wind, X } from "lucide-react";
import { notFound } from "next/navigation";
import { addHotworkAction, cancelHotworkAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PrintButton } from "@/components/PrintButton";
import { PushToggle } from "@/components/PushToggle";
import { vapidPublicKey } from "@/lib/push";
import { requireUser } from "@/lib/auth";
import { listHotworks, listOrgs } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { fmtDate, t, tk } from "@/lib/i18n";
import { canCancelHotwork, canSubmitHotwork, isPlantService, canSubmitHotworkFor, HOTWORK_KINDS } from "@/lib/rules";

function addDays(date: string, n: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const nextDay = (date: string) => addDays(date, 1);

function weekday(date: string, lang: string): string {
  return new Date(date + "T00:00:00Z").toLocaleDateString(lang === "kk" ? "kk-KZ" : "ru-RU", { weekday: "short", timeZone: "UTC" });
}

// Заявки на огневые и газоопасные работы и сводка на день в форме, принятой в компании.
export default async function HotworksPage({ searchParams }: { searchParams: Promise<{ date?: string; tab?: string }> }) {
  const u = await requireUser();
  if (!canSubmitHotwork(u) && !isPlantService(u)) notFound();
  const L = u.lang;
  const today = todayKz();
  const tomorrow = nextDay(today);
  const sp = await searchParams;
  const asked = sp.date ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today;
  const list = await listHotworks(u, date);
  const orgs = (await listOrgs()).filter((o) => canSubmitHotworkFor(u, o));
  const formDate = date < today ? today : date;
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const fire = list.filter((h) => h.kind === "FIRE").length;
  const gas = list.length - fire;
  const tab = sp.tab === "new" && orgs.length > 0 ? "new" : "day";

  return (
    <>
      {/* Ссылка видна и на телефоне: верхняя строка не знает, что форма открыта поверх сводки (адрес тот же, ?tab=new). */}
      {tab === "new" && (
        <Link href={date === today ? "/hotworks" : `/hotworks?date=${date}`} className="link noprint" style={{ display: "inline-flex", alignItems: "center", gap: 4, marginBottom: 10 }}>
          <ArrowLeft size={15} aria-hidden />{t(L, "hotTabDay")}
        </Link>
      )}
      {/* «Подать заявку» — действие, а не вкладка: главная кнопка в шапке (на телефоне центральная кнопка панели). */}
      <PageHeader className="noprint" title={tab === "new" ? t(L, "hotNew") : t(L, "navHot")} hint={tab === "new" ? undefined : t(L, "hotSub")}>
        {tab === "day" && orgs.length > 0 && (
          <Link href={`/hotworks?tab=new&date=${formDate}`} className="btn small"><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "hotNew")}</Link>
        )}
      </PageHeader>

      {/* Службы завода получают заявки пушем: предлагаем включить уведомления прямо здесь */}
      {tab === "day" && isPlantService(u) && <PushToggle publicKey={await vapidPublicKey()} lang={L} variant="banner" />}
      {tab === "day" && (<>
      {/* Лента дней как в ClassPass: сегодня и 6 дней вперёд, другая дата — через календарь */}
      <nav className="day-strip noprint" aria-label={t(L, "date")}>
        {days.map((d) => (
          <Link key={d} className={`day-chip ${d === date ? "on" : ""}`} href={d === today ? "/hotworks" : `/hotworks?date=${d}`}>
            <small>{d === today ? t(L, "hotToday") : d === tomorrow ? t(L, "hotTomorrow") : weekday(d, L)}</small>
            <b>{Number(d.slice(8))}</b>
          </Link>
        ))}
        <form method="get" className="day-pick">
          <input type="date" name="date" defaultValue={date} aria-label={t(L, "date")} />
          <button className="btn ghost small">{t(L, "hotShow")}</button>
        </form>
      </nav>

      <section className="card noprint">
        <div className="row between" style={{ marginBottom: list.length ? 6 : 0 }}>
          <h2 style={{ margin: 0 }}>{fmtDate(date)}
            {list.length > 0 && <span className="hw-count"> · {fire > 0 && `${tk(L, "hot", "FIRE")} ${fire}`}{fire > 0 && gas > 0 && " · "}{gas > 0 && `${tk(L, "hot", "GAS")} ${gas}`}</span>}
          </h2>
          {list.length > 0 && <PrintButton small label={t(L, "print")} />}
        </div>
        {list.length === 0 ? (
          <div className="empty-mini"><CalendarX2 size={22} aria-hidden /><span>{t(L, "hotEmpty")}</span></div>
        ) : (
          <ul className="hw-list">
            {list.map((h) => (
              <li key={h.id} className="hw-card">
                <div className="hw-time">{h.timeFrom}</div>
                <div className="hw-body">
                  <span className={`hw-kind ${h.kind === "FIRE" ? "fire" : "gas"}`}>
                    {h.kind === "FIRE" ? <Flame size={13} aria-hidden /> : <Wind size={13} aria-hidden />}{tk(L, "hot", h.kind)}
                  </span>
                  <b className="hw-place"><MapPin size={14} aria-hidden />{h.place}</b>
                  <span className="hw-sub">{h.orgName} · <UserRound size={13} aria-hidden /> {h.responsible}</span>
                </div>
                {canCancelHotwork(u, h) && (
                  <ActionForm action={cancelHotworkAction}>
                    <input type="hidden" name="id" value={h.id} />
                    <button className="btn ghost small hw-cancel" aria-label={t(L, "hotCancel")} title={t(L, "hotCancel")}><X size={16} aria-hidden /><span>{t(L, "hotCancel")}</span></button>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="hint" style={{ margin: "10px 0 0" }}>{t(L, "hotSummaryHint")}</p>
      </section>

      {/* Бланк по форме компании — только для печати и PDF */}
      <article className="paper print-only" lang="ru">
        <div className="c"><b>Сведения о месте проведения огневых и газоопасных работ</b></div>
        <div className="c" style={{ marginBottom: 10 }}><b>на {fmtDate(date)} г.</b></div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Вид работ</th>
                <th>Цех, установка, участок</th>
                <th>Место работы</th>
                <th>Время работы</th>
                <th>Ответствен. за проведение</th>
              </tr>
            </thead>
            <tbody>
              {list.map((h) => (
                <tr key={h.id}>
                  <td>{h.kind === "FIRE" ? "О.Р." : "Г.Р."}</td>
                  <td>{h.orgName}</td>
                  <td>{h.place}</td>
                  <td>{h.timeFrom.replace(":", ".")}</td>
                  <td>{h.responsible}</td>
                </tr>
              ))}
              {list.length === 0 && (
                <tr><td colSpan={5} className="c">{t(L, "hotEmpty")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </article>
      </>)}

      {tab === "new" && (
        <section className="card noprint">
          <ActionForm action={addHotworkAction}>
            <div className="field">
              <span>{t(L, "hotKind")}</span>
              <div className="chips">
                {HOTWORK_KINDS.map((k, i) => (
                  <label key={k} className="chip">
                    <input type="radio" name="kind" value={k} required defaultChecked={i === 0} />
                    <span>{tk(L, "hot", k)}</span>
                  </label>
                ))}
              </div>
            </div>
            <label className="field">
              <span>{t(L, "hotOrg")}</span>
              <select name="orgId" required defaultValue={orgs.some((o) => o.id === u.orgId) ? u.orgId : ""}>
                <option value="" disabled></option>
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t(L, "hotPlace")}</span>
              <input type="text" name="place" placeholder={t(L, "hotPlaceHint")} required maxLength={300} />
            </label>
            <div className="grid2">
              <label className="field">
                <span>{t(L, "date")}</span>
                <input type="date" name="workDate" defaultValue={formDate} min={today} required />
              </label>
              <label className="field">
                <span>{t(L, "hotTime")}</span>
                <input type="time" name="timeFrom" defaultValue="08:00" required />
              </label>
            </div>
            <label className="field">
              <span>{t(L, "hotResponsible")}</span>
              <input type="text" name="responsible" required maxLength={200} defaultValue={u.name} />
            </label>
            <button className="btn wide">{t(L, "hotNew")}</button>
          </ActionForm>
        </section>
      )}
    </>
  );
}

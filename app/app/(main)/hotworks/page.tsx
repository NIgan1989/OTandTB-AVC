import { PageHeader } from "@/components/ui";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { addHotworkAction, cancelHotworkAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PrintButton } from "@/components/PrintButton";
import { requireUser } from "@/lib/auth";
import { listHotworks, listOrgs } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { fmtDate, t, tk } from "@/lib/i18n";
import { canCancelHotwork, canSubmitHotwork, canSubmitHotworkFor, HOTWORK_KINDS } from "@/lib/rules";

function nextDay(date: string): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Заявки на огневые и газоопасные работы и сводка на день в форме, принятой в компании.
export default async function HotworksPage({ searchParams }: { searchParams: Promise<{ date?: string; tab?: string }> }) {
  const u = await requireUser();
  if (!canSubmitHotwork(u)) notFound();
  const L = u.lang;
  const today = todayKz();
  const tomorrow = nextDay(today);
  const sp = await searchParams;
  const asked = sp.date ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today;
  const list = await listHotworks(u, date);
  const orgs = (await listOrgs()).filter((o) => canSubmitHotworkFor(u, o));
  const formDate = date < today ? today : date;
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

      {tab === "day" && (<>
      <section className="card noprint">
        <form method="get" className="row">
          <input type="date" name="date" defaultValue={date} style={{ flex: 1, minWidth: 160 }} />
          <button className="btn ghost">{t(L, "hotShow")}</button>
        </form>
        <div className="pills">
          <Link className={`pill ${date === today ? "on" : ""}`} href="/hotworks">{t(L, "hotToday")}</Link>
          <Link className={`pill ${date === tomorrow ? "on" : ""}`} href={`/hotworks?date=${tomorrow}`}>{t(L, "hotTomorrow")}</Link>
        </div>
      </section>

      <div className="row between noprint" style={{ marginBottom: 8 }}>
        <p className="hint" style={{ flex: 1 }}>{t(L, "hotSummaryHint")}</p>
        {list.length > 0 && <PrintButton label={t(L, "print")} />}
      </div>

      <article className="paper" lang="ru">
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
                <th className="noprint"></th>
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
                  <td className="noprint">
                    {canCancelHotwork(u, h) && (
                      <ActionForm action={cancelHotworkAction}>
                        <input type="hidden" name="id" value={h.id} />
                        <button className="btn danger small">{t(L, "hotCancel")}</button>
                      </ActionForm>
                    )}
                  </td>
                </tr>
              ))}
              {list.length === 0 && (
                <tr><td colSpan={6} className="c">{t(L, "hotEmpty")}</td></tr>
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

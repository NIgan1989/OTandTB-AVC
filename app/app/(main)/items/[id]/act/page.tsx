import Link from "next/link";
import { notFound } from "next/navigation";
import { createActAction, signActAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PrintButton } from "@/components/PrintButton";
import { SignaturePad } from "@/components/SignaturePad";
import { requireUser } from "@/lib/auth";
import { getAct, getItem } from "@/lib/data";
import { nowKz, todayKz } from "@/lib/db";
import { listItemClauses } from "@/lib/docClauses";
import { fmtDate, t } from "@/lib/i18n";
import { canCollectActSign, canMakeAct, isResponder } from "@/lib/rules";

const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

// Акт о нарушении по шаблону компании. Текст документа всегда на русском, как в утверждённой форме.
export default async function ActPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const L = u.lang;
  const it = await getItem(u, Number((await params).id));
  if (!it) notFound();
  const act = await getAct(it.id);
  const sig = { hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: t(L, "useSaved") };
  const back = (
    <p className="small noprint"><Link href={`/items/${it.id}`}>← {it.number ?? `№ ${it.id}`}</Link></p>
  );

  if (!act) {
    if (!canMakeAct(u, it)) notFound();
    const clauses = await listItemClauses(it.id);
    const body = [
      it.description,
      it.place && `Место: ${it.place}.`,
      ...clauses.map((c) => `Нарушены требования ${c.ref}: «${c.text}»`),
      it.basisNote && `Основание: ${it.basisNote}`,
    ].filter(Boolean).join("\n");
    return (
      <>
        {back}
        <h1>{t(L, "act")}</h1>
        <section className="card">
          <p className="hint">{t(L, "actHint")}</p>
          <ActionForm action={createActAction}>
            <input type="hidden" name="id" value={it.id} />
            <div className="grid2">
              <label className="field">
                <span>{t(L, "actDate")}</span>
                <input type="date" name="actDate" defaultValue={todayKz()} max={todayKz()} required />
              </label>
              <label className="field">
                <span>{t(L, "actTime")}</span>
                <input type="time" name="actTime" defaultValue={nowKz().slice(11, 16)} required />
              </label>
              <label className="field">
                <span>{t(L, "actViolatorName")}</span>
                <input type="text" name="violatorName" required maxLength={200} />
              </label>
              <label className="field">
                <span>{t(L, "actViolatorPosition")}</span>
                <input type="text" name="violatorPosition" maxLength={200} />
              </label>
            </div>
            <label className="field">
              <span>{t(L, "org")}</span>
              <input type="text" value={it.targetOrgName} readOnly />
            </label>
            <label className="field">
              <span>{t(L, "actBody")}</span>
              <textarea name="body" rows={5} required defaultValue={body} />
            </label>
            <div className="field">
              <span>{t(L, "actAuthorSign")}</span>
              <SignaturePad saved={u.signature} labels={sig} />
            </div>
            <button className="btn wide">{t(L, "actMake")}</button>
          </ActionForm>
        </section>
      </>
    );
  }

  const [y, m, d] = act.actDate.split("-");
  const fullCompany = it.companyName.replace(/^ТОО\s+/, "Товарищество с ограниченной ответственностью ");
  const maySign = canCollectActSign(u, it);
  const Sign = ({ src, at }: { src: string | null; at: string | null }) =>
    src ? (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={t(L, "signature")} />
        <span>{fmtDate(at)}</span>
      </>
    ) : null;

  return (
    <>
      {back}
      <div className="row between noprint" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>{t(L, "act")}</h1>
        <PrintButton label={t(L, "print")} />
      </div>

      <article className="paper" lang="ru">
        <div className="org">{fullCompany}</div>
        <h3>АКТ</h3>
        <div className="c"><b>нарушения требований безопасности и охраны труда</b></div>
        <div className="row between">
          <b>г. Павлодар</b>
          <b>«{d}» {MONTHS[Number(m) - 1]} {y} г.</b>
        </div>
        <div className="fill">{act.authorName}{act.authorPosition ? `, ${act.authorPosition}` : ""}</div>
        <div className="cap">(Ф.И.О. должность уполномоченного лица {it.companyName})</div>
        <div>в <u>&nbsp;{act.actTime}&nbsp;</u> зафиксировал (ли) нарушения работником (и):</div>
        <div className="fill">{act.violator}</div>
        <div className="cap">(Ф.И.О. должность, название подрядной субподрядной организации)</div>
        <div>
          требований правил в области безопасности и охраны труда, промышленной, пожарной, газовой безопасности и других
          требований выразившиеся в нарушении нормативных актов ТОО «ПНХЗ», норм действующего законодательства РК, а именно:
        </div>
        <div className="fill">{act.body}</div>
        <div>
          выявленные нарушения подтверждаются настоящим актом, прилагаемыми фотографиями, объяснением лица, выданным
          предписанием, указанием и другими документами.
        </div>
        <div>Объяснение лица, нарушившего требование правил/ руководителя (специалиста) организации:</div>
        <div className="fill">{act.explanation}</div>

        <div className="signrow">
          <b>Уполномоченное лицо {it.companyName}</b>
          <div className="fill">
            <span>{act.authorName}{act.authorPosition ? `, ${act.authorPosition}` : ""}</span>
            <Sign src={act.authorSignature} at={act.createdAt} />
          </div>
        </div>
        <div className="cap">(Ф.И.О. должность, подпись, дата)</div>
        <div className="signrow">
          <b>С нарушением ознакомлен</b>
          <div className="fill">
            {act.violatorSignature && <span>{act.violator}</span>}
            <Sign src={act.violatorSignature} at={act.violatorSignedAt} />
          </div>
        </div>
        <div className="cap">(Ф.И.О. должность, подпись, дата)</div>
        <div className="signrow">
          <b>Представитель подрядной/субподрядной организации</b>
          <div className="fill">
            <span>{act.repName}</span>
            <Sign src={act.repSignature} at={act.repSignedAt} />
          </div>
        </div>
        <div className="cap">(Ф.И.О. должность, подпись, дата)</div>
      </article>

      {maySign && !act.violatorSignature && (
        <section className="card noprint">
          <h2>{t(L, "actViolatorSign")}</h2>
          <p className="hint">{act.violator}. {t(L, "actSignHint")}</p>
          <ActionForm action={signActAction}>
            <input type="hidden" name="id" value={it.id} />
            <input type="hidden" name="who" value="violator" />
            <label className="field">
              <span>{t(L, "actExplanation")}</span>
              <textarea name="explanation" rows={3} maxLength={2000} />
            </label>
            <SignaturePad labels={sig} />
            <button className="btn wide mt">{t(L, "brSign")}</button>
          </ActionForm>
        </section>
      )}

      {maySign && !act.repSignature && (
        <section className="card noprint">
          <h2>{t(L, "actRepSign")}</h2>
          <p className="hint">{t(L, "actSignHint")}</p>
          <ActionForm action={signActAction}>
            <input type="hidden" name="id" value={it.id} />
            <input type="hidden" name="who" value="rep" />
            <div className="grid2">
              <label className="field">
                <span>{t(L, "actRepName")}</span>
                <input type="text" name="repName" required maxLength={200} defaultValue={isResponder(u, it) ? u.name : ""} />
              </label>
              <label className="field">
                <span>{t(L, "actViolatorPosition")}</span>
                <input type="text" name="repPosition" maxLength={200} defaultValue={isResponder(u, it) ? u.position : ""} />
              </label>
            </div>
            <SignaturePad saved={isResponder(u, it) ? u.signature : null} labels={sig} />
            <button className="btn wide mt">{t(L, "brSign")}</button>
          </ActionForm>
        </section>
      )}
    </>
  );
}

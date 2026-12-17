import Link from "next/link";
import { Modal } from "@/components/Modal";
import { notFound } from "next/navigation";
import { CheckCircle2, Circle, FileText, FlaskConical, LayoutTemplate, ListChecks, Paperclip, PauseCircle, Pencil, Undo2 } from "lucide-react";
import {
  addPermitAnnexAction, addPermitMemberAction, addPermitShiftAction, cancelPermitAction, returnPermitAction, savePermitAsTemplateAction,
  signPermitAction, uploadPermitSchemeAction,
} from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { FileDrop } from "@/components/FileDrop";
import { PdfPages } from "@/components/PdfPages";
import { PermitSteps } from "@/components/PermitSteps";
import { PermitDownloads } from "@/components/PermitDownloads";
import { PrintButton } from "@/components/PrintButton";
import { SignaturePad } from "@/components/SignaturePad";
import { PageHeader, SubTabs, type SubTab } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { abvrDone, getPermit, getPermitParts, type Permit, type PermitAnnex, type PermitSign } from "@/lib/data";
import { nowKz, todayKz } from "@/lib/db";
import { fmtDate, t, tk, type Lang } from "@/lib/i18n";
import { ABVR_MEASURES, ABVR_RISKS, BRIEF_QUESTIONS, CAPS, controlLine, REPAIR_MEASURES } from "@/lib/permitTemplate";
import {
  AGREE_STEPS, ANNEX_KINDS, annexMissing, canAddAnnex, canAddPermitMember, canAddPermitShift, canCancelPermit, canEditPermit,
  canReturnPermit, canSignPermitStep, canWorkOnPermit, canWritePermit, minCrew, needsAnnex, permitIssueBlockers, permitPaused,
  permitStage, PERMIT_FREE_STEPS, type AnnexKind, type PermitStage, type PermitStep,
} from "@/lib/rules";

type Parts = Awaited<ReturnType<typeof getPermitParts>>;
const withPos = (name: string, pos: string) => [name, pos].filter(Boolean).join(", ");
const posFirst = (name: string, pos: string) => [pos, name].filter(Boolean).join(", ");
const STAGE_TONE: Record<PermitStage, string> = { PREPARE: "blue", ISSUE: "blue", ADMIT: "orange", WORK: "orange", DONE: "green", CANCELLED: "red" };

/** Подпись в бланке: картинка и дата. */
function Sig({ s, time = false }: { s?: { signature: string; signedAt: string } | null; time?: boolean }) {
  if (!s) return null;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={s.signature} alt="подпись" />
      <span>{time ? fmtDate(s.signedAt) : fmtDate(s.signedAt.slice(0, 10))}</span>
    </>
  );
}
// eslint-disable-next-line @next/next/no-img-element
const Img = ({ src }: { src: string | null }) => (src ? <img src={src} alt="подпись" /> : null);

/** Строка бланка: подпись слева, заполненная линия справа и пояснение под линией. */
function Line({ label, cap, children, wide = false }: { label: string; cap?: string; children?: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`pl ${wide ? "wide" : ""}`}>
      <div className="pl-row">
        <span className="pl-label">{label}</span>
        <span className="pl-fill">{children}</span>
      </div>
      {cap && <div className="pl-cap">{cap}</div>}
    </div>
  );
}

/** Подписи п. 8: у новых нарядов по списку согласующих служб, у прежних — две строки 8 и 8.1. */
function agreeRows(p: Permit, sign: Map<PermitStep, PermitSign>) {
  const steps = p.legacy ? AGREE_STEPS.slice(0, 2) : AGREE_STEPS.slice(0, Math.max(1, p.extra.approvals.length));
  return steps.map((st, i) => {
    const s = sign.get(st);
    const who = p.legacy ? "" : p.extra.approvals[i] ? `${tk("ru", "appr", p.extra.approvals[i])}: ` : "";
    return (
      <Line key={st} label={i === 0 ? "8. Согласовано:" : `8.${i}`} cap={i === 0 ? "(начальник производства, смены (участка), Ф.И.О. (при его наличии), подпись)" : CAPS.agree}>
        {who}{s && <>{posFirst(s.fullName, s.position)} <Sig s={s} /></>}
      </Line>
    );
  });
}

function Blank({ p, parts }: { p: Permit; parts: Parts }) {
  const { sign, members, shifts } = parts;
  const s = (k: PermitStep) => sign.get(k);
  const pad = (n: number, min: number) => Array.from({ length: Math.max(0, min - n) });
  const accept = s("ACCEPT");
  const extra = [p.data.extra, !p.legacy && p.extra.control ? controlLine(p.extra.control) : ""].filter(Boolean).join(" ");
  return (
    <article className="paper permit" lang="ru">
      <div className="c"><b><u>{p.companyName}</u></b></div>
      <div className="c pt-title"><b>Наряд-допуск № <u>&nbsp;{p.number}&nbsp;</u> на выполнение работ повышенной опасности</b></div>
      {!p.legacy && <div className="c pt-types">{p.extra.types.map((k) => tk("ru", "wt", k)).join(", ")}</div>}

      <Line label="1. Производитель работ:" cap={CAPS.producer}>{withPos(p.producerName, p.producerInfo)}</Line>
      <Line label="2. Допускается к выполнению:" cap={CAPS.place}><i>{p.data.place}</i></Line>
      <Line label="3. Допускающий(ие) к работе:" cap={CAPS.admitter}>{withPos(p.admitterName, p.admitterPosition)}</Line>
      <Line label="4. Ответственный руководитель:" cap={CAPS.manager}>
        {withPos(p.managerName, p.managerPosition)} <Sig s={s("MANAGER")} />
      </Line>
      <div className="pl-head">5. Мероприятия для обеспечения безопасности работ:</div>
      {REPAIR_MEASURES.map((m) => (
        <Line key={m.key} label={`${m.no}. ${m.label}`} cap={m.cap || undefined} wide={m.label.length > 40 || m.key === "extra"}>
          <i>{m.key === "extra" ? extra : p.data[m.key]}</i>
        </Line>
      ))}
      <Line label="6. Наряд-допуск выдал:" cap={CAPS.issuer}>
        {withPos(p.issuerName, p.issuerPosition)} <Sig s={s("ISSUER")} />
      </Line>
      <Line label="7. Мероприятия выполнил(и):" cap={CAPS.measures}>
        {s("MEASURES") && <><i>{s("MEASURES")!.note}</i> {withPos(s("MEASURES")!.fullName, s("MEASURES")!.position)} <Sig s={s("MEASURES")} /></>}
      </Line>
      {agreeRows(p, sign)}
      <Line wide label="9. Мероприятия выполнены, безопасность работ обеспечена, производителя работ с условиями труда ознакомил и проинструктировал, допуск разрешаю — допускающий к работе:" cap="(должность, Ф.И.О. (при его наличии), подпись, дата)">
        {s("ADMIT") && <>{posFirst(p.admitterName, p.admitterPosition)} <Sig s={s("ADMIT")} /></>}
      </Line>
      <Line wide label="10. С условиями работы ознакомлен и проинструктирован, подготовку проверил, рабочее место принял — производитель работ:" cap="(должность, Ф.И.О. (при его наличии), подпись, дата, время)">
        {s("PRODUCER") && <>{posFirst(p.producerName, p.producerInfo)} <Sig s={s("PRODUCER")} time /></>}
      </Line>

      <div className="pl-head">11. Состав бригады и отметка о прохождении инструктажа:</div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>№ п.п.</th><th>Дата и время проведения работ</th><th>Ф.И.О. (при его наличии), членов бригады</th>
              <th>Профессия</th><th>С условиями работы ознакомлен, инструктаж получил (подпись)</th><th>Инструктаж провел (допускающий Ф.И.О. (при его наличии), подпись)</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m, i) => (
              <tr key={m.id}>
                <td>{i + 1}</td><td>{fmtDate(m.workAt)}</td><td>{m.fullName}</td><td>{m.profession}</td>
                <td className="sigcell"><Img src={m.signature} /></td>
                <td className="sigcell">{p.admitterName} <Img src={m.admitterSignature} /></td>
              </tr>
            ))}
            {pad(members.length, 10).map((_, i) => <tr key={`e${i}`} className="empty-row"><td /><td /><td /><td /><td /><td /></tr>)}
          </tbody>
        </table>
      </div>
      <Line label={`Бригада(ы) в количестве ${s("START") ? members.length : "____"} человек проинструктировал, к работе приступил:`} cap="(дата, время)">
        {p.startedAt && fmtDate(p.startedAt)}
      </Line>
      <Line label="Производитель работ:" cap="(Ф.И.О. (при его наличии), подпись)">
        {p.producerName} <Sig s={s("START")} />
      </Line>

      <div className="pl-head">12. Продление наряда-допуска, инструктаж проведен:</div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th rowSpan={2}>Дата, время</th>
              <th colSpan={2}>Условия не изменились, смену сдал — производитель работ</th>
              <th rowSpan={2}>Численный состав заступающей бригады</th>
              <th colSpan={2}>С условиями работ ознакомлен, смену принял — производитель работ</th>
              <th colSpan={2}>Допуск разрешаю/рабочее место принял — допускающий к работе в смене</th>
            </tr>
            <tr><th>Ф.И.О.</th><th>Подпись</th><th>Ф.И.О.</th><th>Подпись</th><th>Ф.И.О.</th><th>Подпись</th></tr>
          </thead>
          <tbody>
            {shifts.map((x) => (
              <tr key={x.id}>
                <td>{fmtDate(x.shiftAt)}</td>
                <td>{x.outName}</td><td className="sigcell"><Img src={x.outSignature} /></td>
                <td>{x.crew}</td>
                <td>{x.inName}</td><td className="sigcell"><Img src={x.inSignature} /></td>
                <td>{x.admitName}</td><td className="sigcell"><Img src={x.admitSignature} /></td>
              </tr>
            ))}
            {pad(shifts.length, 10).map((_, i) => <tr key={`e${i}`} className="empty-row">{Array.from({ length: 8 }, (_, j) => <td key={j} />)}</tr>)}
          </tbody>
        </table>
      </div>

      <p className="pl-text">
        13. Работа окончена <u>&nbsp;{p.finishedAt ? fmtDate(p.finishedAt) : "__________"}&nbsp;</u> рабочее место убрано, персонал с места производства работ выведен
      </p>
      <Line label="Наряд-допуск сдал:" cap="(должность, Ф.И.О. (при его наличии), подпись производителя работ)">
        {s("HANDOVER") && <>{posFirst(p.producerName, p.producerInfo)} <Sig s={s("HANDOVER")} /></>}
      </Line>
      <Line label="Рабочее место, наряд-допуск принял:" cap="(должность, Ф.И.О. (при его наличии), подпись, допускающего к работе)">
        {accept && <>{posFirst(accept.fullName, accept.position)} <Sig s={accept} /></>}
      </Line>
    </article>
  );
}

/** Приложение Г: анализ безопасного выполнения работ, отмеченные факторы и меры по столбцам бланка. */
function AbvrPaper({ p, issuer }: { p: Permit; issuer?: PermitSign }) {
  const a = p.extra.abvr;
  const cols = (src: { title: string; items: string[] }[], on: string[], other: string) => (
    <div className="abvr-grid">
      {src.map((c) => (
        <div key={c.title}>
          <b>{c.title}</b>
          {c.items.map((i) => <div key={i} className={on.includes(i) ? "on" : ""}>{on.includes(i) ? "☒" : "☐"} {i}</div>)}
        </div>
      ))}
      <div><b>Другие</b><div className="pre">{other || "—"}</div></div>
    </div>
  );
  return (
    <article className="paper permit abvr-page" lang="ru">
      <div className="c pt-title"><b>Анализ безопасного выполнения работ в условиях повышенной опасности к наряду-допуску № <u>&nbsp;{p.number}&nbsp;</u></b></div>
      <p className="pl-text"><b>Место проведения работ:</b> {p.data.place}</p>
      <div className="pl-head">Опасные производственные факторы</div>
      {cols(ABVR_RISKS, a?.risks ?? [], a?.otherRisks ?? "")}
      <div className="pl-head">Меры по снижению/минимизации выявленных рисков</div>
      {cols(ABVR_MEASURES, a?.measures ?? [], a?.otherMeasures ?? "")}
      <Line label="Подписан вместе с п. 6 — наряд-допуск выдал:">{withPos(p.issuerName, p.issuerPosition)} <Sig s={issuer} /></Line>
    </article>
  );
}

const annexOf = (annex: PermitAnnex[], k: AnnexKind) => annex.filter((a) => a.kind === k);

/** Приложение Д к наряду-допуску для огневых и газоопасных работ. */
function AnnexPaper({ p, annex }: { p: Permit; annex: PermitAnnex[] }) {
  const d = (a: PermitAnnex) => <><td>{fmtDate(a.at.slice(0, 10))}</td><td>{a.at.slice(11, 16)}</td></>;
  return (
    <article className="paper permit" lang="ru">
      <div className="c pt-title"><b>Приложение к наряду-допуску № <u>&nbsp;{p.number}&nbsp;</u></b></div>
      <div className="pl-head">1. Анализ воздушной среды перед началом и в период производства работ:</div>
      <div className="scroll"><table>
        <thead><tr><th>Дата</th><th>Время</th><th>Место отбора проб</th><th>Определяемые компоненты</th><th>Допустимая концентрация (мг/м3 или %)</th><th>Результаты анализа (мг/м3 или %)</th><th>Анализ выполнил представитель ГСС, Ф.И.О., подпись</th><th>Подпись производителя работ</th></tr></thead>
        <tbody>{annexOf(annex, "AIR").map((a) => (
          <tr key={a.id}>{d(a)}<td>{a.data.place}</td><td>{a.data.components}</td><td>{a.data.limit}</td><td>{a.data.result}</td>
            <td className="sigcell">{a.data.name} <Img src={a.signature} /></td><td className="sigcell"><Img src={a.signature2} /></td></tr>
        ))}</tbody>
      </table></div>
      <div className="pl-head">2. Продление наряда-допуска, возможность производства работ подтверждаю (представитель ОПБ, ГСС):</div>
      <div className="scroll"><table>
        <thead><tr><th>Дата</th><th>Время</th><th>Должность</th><th>Ф.И.О.</th><th>Подпись</th></tr></thead>
        <tbody>{annexOf(annex, "EXTEND").map((a) => <tr key={a.id}>{d(a)}<td>{a.data.position}</td><td>{a.data.name}</td><td className="sigcell"><Img src={a.signature} /></td></tr>)}</tbody>
      </table></div>
      <div className="pl-head">3. О производстве работ предупреждён (начальник смены либо старший по смене):</div>
      <div className="scroll"><table>
        <thead><tr><th>Дата</th><th>Время</th><th>Должность</th><th>Ф.И.О.</th><th>Подпись</th></tr></thead>
        <tbody>{annexOf(annex, "WARN").map((a) => <tr key={a.id}>{d(a)}<td>{a.data.position}</td><td>{a.data.name}</td><td className="sigcell"><Img src={a.signature} /></td></tr>)}</tbody>
      </table></div>
      <div className="pl-head">4. Периодический контроль допускающим к работе ({p.extra.control ? `1 раз в ${p.extra.control} ч.` : "п. 5.10"}):</div>
      <div className="scroll"><table>
        <thead><tr><th>Дата</th><th>Время</th><th>Ф.И.О.</th><th>Подпись</th></tr></thead>
        <tbody>{annexOf(annex, "CONTROL").map((a) => <tr key={a.id}>{d(a)}<td>{a.data.name}</td><td className="sigcell"><Img src={a.signature} /></td></tr>)}</tbody>
      </table></div>
      <div className="pl-head">5. Контроль места проведения огневых работ по окончании работ в течение 3–5 часов:</div>
      <div className="scroll"><table>
        <thead><tr><th>Дата</th><th>Время окончания работ</th><th>Подпись производителя огневых работ</th><th>Ф.И.О., должность, подпись лица, принявшего на контроль место проведения работ</th></tr></thead>
        <tbody>{annexOf(annex, "FIRE").map((a) => (
          <tr key={a.id}>{d(a)}<td className="sigcell"><Img src={a.signature} /></td><td className="sigcell">{withPos(a.data.name, a.data.position)} <Img src={a.signature2} /></td></tr>
        ))}</tbody>
      </table></div>
    </article>
  );
}

function SchemePaper({ p }: { p: Permit }) {
  return (
    <article className="paper permit scheme-page" lang="ru">
      <div className="c"><b><u>{p.companyName}</u></b></div>
      <div className="c pt-title"><b>Схема к наряду-допуску № <u>&nbsp;{p.number}&nbsp;</u></b></div>
      <div className="scheme-people">
        <span>Производитель работ: <b>{p.producerName}</b></span>
        <span>Допускающий: <b>{p.admitterName}</b></span>
        <span>Ответственный руководитель: <b>{p.managerName}</b></span>
        <span>Выдал: <b>{p.issuerName}</b></span>
      </div>
      <div className="scheme-box">
        {p.schemeId && p.schemeMime?.startsWith("image/") ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/files/${p.schemeId}`} alt="Схема" />
        ) : p.schemeId ? (
          <PdfPages src={`/files/${p.schemeId}`} alt="Схема" />
        ) : null}
      </div>
    </article>
  );
}

/** Подпись лица по пункту бланка: имя подставляется из наряда, человек расписывается пальцем сам. */
function SignForm({ p, step, L, saved, open = false, extra }: {
  p: Permit; step: PermitStep; L: Lang; saved: string | null; open?: boolean; extra?: React.ReactNode;
}) {
  const sig = { hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: t(L, "useSaved") };
  const fixed: Partial<Record<PermitStep, string>> = {
    MANAGER: withPos(p.managerName, p.managerPosition),
    ISSUER: withPos(p.issuerName, p.issuerPosition),
    ADMIT: withPos(p.admitterName, p.admitterPosition),
    PRODUCER: withPos(p.producerName, p.producerInfo),
    START: withPos(p.producerName, p.producerInfo),
    HANDOVER: withPos(p.producerName, p.producerInfo),
  };
  const agreeIdx = AGREE_STEPS.indexOf(step);
  const title = agreeIdx >= 0 && !p.legacy && p.extra.approvals[agreeIdx]
    ? `${t(L, "permAgreeBy")}: ${tk(L, "appr", p.extra.approvals[agreeIdx])}`
    : tk(L, "permStep", step);
  const now = nowKz().slice(0, 16).replace(" ", "T");
  return (
    <Modal id={`m-step-${step}`} title={title} closeLabel={t(L, "close")} triggerClass={`btn step-btn ${open ? "" : "ghost"}`} trigger={<>{title}</>}>
      <ActionForm action={signPermitAction}>
        <input type="hidden" name="id" value={p.id} />
        <input type="hidden" name="step" value={step} />
        {PERMIT_FREE_STEPS.includes(step) ? (
          <div className="grid2">
            <label className="field">
              <span>{t(L, "permFio")}</span>
              <input type="text" name="fullName" list="permit-people" required maxLength={200} defaultValue={step === "MEASURES" ? p.admitterName : ""} />
            </label>
            <label className="field">
              <span>{t(L, "permPosition")}</span>
              <input type="text" name="position" maxLength={200} defaultValue={step === "MEASURES" ? p.admitterPosition : ""} />
            </label>
          </div>
        ) : step === "ACCEPT" ? (
          <div className="field">
            <span>{t(L, "permAcceptBy")}</span>
            <label className="check"><input type="radio" name="by" value="admitter" defaultChecked /> <span>{withPos(p.admitterName, p.admitterPosition)} · {t(L, "permAdmitter")}</span></label>
            <label className="check"><input type="radio" name="by" value="issuer" /> <span>{withPos(p.issuerName, p.issuerPosition)} · {t(L, "permAcceptIssuer")}</span></label>
          </div>
        ) : (
          <p className="signer"><b>{fixed[step]}</b></p>
        )}
        {step === "MANAGER" && !p.legacy && <p className="hint">{t(L, "permManagerHint")}</p>}
        {step === "ISSUER" && !p.legacy && <p className="hint">{t(L, "permIssuerHint")}</p>}
        {step === "MEASURES" && (
          <label className="field">
            <span>{t(L, "permMeasuresNote")}</span>
            <input type="text" name="note" maxLength={500} defaultValue="Выполнены: п. 5.1–5.10" />
          </label>
        )}
        {(step === "START" || step === "HANDOVER") && (
          <label className="field">
            <span>{t(L, step === "START" ? "permStartAt" : "permFinishAt")}</span>
            <input type="datetime-local" name="at" required defaultValue={now} />
          </label>
        )}
        {extra}
        <p className="hint">{t(L, "permSignHint")}</p>
        <SignaturePad saved={saved} labels={sig} />
        <button className="btn wide mt">{t(L, "brSign")}</button>
      </ActionForm>
    </Modal>
  );
}

/** Перечень вопросов целевого инструктажа (Приложение Ж). */
function BriefList({ L }: { L: Lang }) {
  return (
    <details className="brief-q">
      <summary>{t(L, "permBriefQuestions")}</summary>
      <ol>{BRIEF_QUESTIONS.map((q) => <li key={q}>{q}</li>)}</ol>
    </details>
  );
}

function Req({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={ok ? "ok" : ""}>
      {ok ? <CheckCircle2 size={18} aria-hidden /> : <Circle size={18} aria-hidden />}
      <span>{children}</span>
    </li>
  );
}

const ANNEX_FIELDS: Record<AnnexKind, string[]> = {
  AIR: ["place", "components", "limit", "result", "name"],
  EXTEND: ["position", "name"],
  WARN: ["position", "name"],
  CONTROL: ["name"],
  FIRE: ["name", "position"],
};

function AnnexForm({ p, kind, L, open }: { p: Permit; kind: AnnexKind; L: Lang; open?: boolean }) {
  const sig = { hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: t(L, "useSaved") };
  const now = nowKz().slice(0, 16).replace(" ", "T");
  const two = kind === "AIR" || kind === "FIRE";
  return (
    <Modal id={`m-annex-${kind}`} title={tk(L, "annex", kind)} closeLabel={t(L, "close")} triggerClass={`btn step-btn ${open ? "" : "ghost"}`} trigger={<>{tk(L, "annex", kind)}</>}>
      <ActionForm action={addPermitAnnexAction}>
        <input type="hidden" name="id" value={p.id} />
        <input type="hidden" name="kind" value={kind} />
        <label className="field"><span>{t(L, kind === "FIRE" ? "permFinishAt" : "permShiftAt")}</span><input type="datetime-local" name="at" required defaultValue={now} /></label>
        <div className="grid2">
          {ANNEX_FIELDS[kind].map((f) => (
            <label key={f} className="field">
              <span>{tk(L, `annexF_${kind}`, f)}</span>
              <input type="text" name={f} maxLength={300} required={f === "name" || (kind === "AIR" && (f === "place" || f === "result"))}
                defaultValue={kind === "CONTROL" && f === "name" ? p.admitterName : ""} list={f === "name" ? "permit-people" : undefined} />
            </label>
          ))}
        </div>
        <div className="field"><span>{tk(L, "annexSig1", kind)}</span><SignaturePad labels={sig} /></div>
        {two && <div className="field"><span>{tk(L, "annexSig2", kind)}</span><SignaturePad name="signature2" labels={sig} /></div>}
        <button className="btn wide mt">{t(L, "permAnnexAdd")}</button>
      </ActionForm>
    </Modal>
  );
}

// Наряд-допуск: ход наряда по этапам, Приложение к наряду, бланк для печати и файлы — на отдельных вкладках.
export default async function PermitPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const u = await requireUser();
  const L = u.lang;
  const p = await getPermit(u, Number((await params).id));
  if (!p) notFound();
  const parts = await getPermitParts(p.id);
  const { sign, members, shifts, annex, files } = parts;
  const signed = new Set(sign.keys());
  const work = canWorkOnPermit(u, p);
  const annexOn = !p.legacy && needsAnnex(p.extra.types);
  const blockers = p.legacy ? [] : permitIssueBlockers({ hasScheme: Boolean(p.schemeId), abvrDone: abvrDone(p.extra.abvr), approvals: p.extra.approvals, signed });
  const stage = permitStage(p.status, signed, blockers.length === 0);
  const minM = p.legacy ? 1 : minCrew(p.extra.types, p.extra.hose);
  const today = todayKz();
  const lastWork = shifts.at(-1)?.shiftAt ?? p.startedAt;
  const paused = p.status === "OPEN" && signed.has("START") && !signed.has("HANDOVER") && permitPaused(lastWork, today);
  const todayKinds = new Set(annex.filter((a) => a.at.slice(0, 10) === today).map((a) => a.kind));
  const missingToday = annexOn ? annexMissing(todayKinds, signed.has("START")) : [];
  const returned = p.status === "DRAFT" && signed.size === 0 ? p.extra.returned : null;

  const tabs: SubTab[] = [
    { key: "flow", href: `/permits/${p.id}`, label: t(L, "permTabFlow"), icon: ListChecks },
    ...(annexOn ? [{ key: "annex", href: `/permits/${p.id}?tab=annex`, label: t(L, "permTabAnnex"), icon: FlaskConical, count: annex.length }] : []),
    { key: "blank", href: `/permits/${p.id}?tab=blank`, label: t(L, "permTabBlank"), icon: FileText },
    { key: "files", href: `/permits/${p.id}?tab=files`, label: t(L, "permTabFiles"), icon: Paperclip, count: files.length + (p.schemeId ? 1 : 0) },
  ];
  const asked = (await searchParams).tab ?? "flow";
  const tab = tabs.some((x) => x.key === asked) ? asked : "flow";

  const mine = (name: string) => name.trim().toLowerCase() === u.name.trim().toLowerCase();
  const savedFor = (s: PermitStep) =>
    (s === "MANAGER" && mine(p.managerName)) || (s === "ISSUER" && mine(p.issuerName)) || ((s === "ADMIT" || s === "ACCEPT") && mine(p.admitterName))
      || ((s === "PRODUCER" || s === "START" || s === "HANDOVER") && mine(p.producerName)) ? u.signature : null;
  const can = (s: PermitStep) => work && canSignPermitStep(s, p.status, signed, members.length, minM)
    && (!AGREE_STEPS.includes(s) || AGREE_STEPS.indexOf(s) < (p.legacy ? 2 : p.extra.approvals.length))
    && (s !== "ISSUER" || (!p.legacy && blockers.length === 0));
  const forms = (steps: PermitStep[], open?: PermitStep) =>
    steps.filter(can).map((s) => (
      <SignForm key={s} p={p} step={s} L={L} saved={savedFor(s)} open={s === open}
        extra={s === "START" && !p.legacy ? (
          <>
            <BriefList L={L} />
            <label className="check"><input type="checkbox" name="briefed" required /> <span>{t(L, "permBriefed")}</span></label>
          </>
        ) : s === "ADMIT" && !p.legacy ? <BriefList L={L} /> : undefined} />
    ));
  const sig = { hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: t(L, "useSaved") };
  const now = nowKz().slice(0, 16).replace(" ", "T");

  const header = (
    <PageHeader
      className="noprint"
      title={`${t(L, "permNumber")} ${p.number}`}
      sub={<>{p.orgName} · <span className={`pill dot ${STAGE_TONE[stage]}`}>{tk(L, "pstage", stage)}</span></>}
    >
      {tab === "blank" && <PrintButton label={t(L, "print")} />}
      {tab === "blank" && (
        <PermitDownloads fileName={`Наряд-допуск ${p.number}`} labels={{ pdf: t(L, "downloadPdf"), word: t(L, "downloadWord"), busy: t(L, "preparing") }} />
      )}
      {canEditPermit(u, p, signed) && !p.legacy && (
        <Link href={`/permits/new?edit=${p.id}`} className="btn ghost small" data-more><Pencil size={16} aria-hidden />{t(L, "permEdit")}</Link>
      )}
    </PageHeader>
  );

  return (
    <>
      <p className="back noprint"><Link href="/permits">{t(L, "permTitle")}</Link></p>
      {header}
      <div className="noprint"><SubTabs tabs={tabs} active={tab} label={t(L, "permTitle")} /></div>

      <datalist id="permit-people">
        {[p.producerName, p.admitterName, p.managerName, p.issuerName].map((n) => <option key={n} value={n} />)}
      </datalist>

      {tab === "flow" && (
        <>
          <PermitSteps stage={stage} L={L} warn={Boolean(returned) || paused} />
          {!p.legacy && (
            <div className="pchips">
              {p.extra.types.map((k) => <span key={k} className={`pill ${k === "HOT" || k === "GAS" ? "orange" : ""}`}>{tk(L, "wt", k)}</span>)}
            </div>
          )}

          {returned && (
            <section className="card note-warn" role="status">
              <Undo2 size={20} aria-hidden />
              <div>
                <b>{t(L, "permReturnedTitle")}</b>
                <p>{returned.reason}</p>
                <p className="muted small">{returned.by} · {fmtDate(returned.at)}</p>
              </div>
            </section>
          )}
          {paused && (
            <section className="card note-warn" role="status">
              <PauseCircle size={20} aria-hidden />
              <div><b>{t(L, "permPausedTitle")}</b><p>{t(L, "permPaused")}</p></div>
            </section>
          )}

          {(stage === "PREPARE" || stage === "ISSUE") && (
            <section className="card">
              <h2>{t(L, stage === "ISSUE" ? "permNowIssue" : "permNowPrepare")}</h2>
              {p.legacy ? null : (
                <ul className="reqs">
                  <Req ok={!blockers.includes("scheme")}>{t(L, "permReqScheme")}</Req>
                  <Req ok={!blockers.includes("abvr")}>{t(L, "permReqAbvr")}</Req>
                  <Req ok={!blockers.includes("manager")}>{t(L, "permReqManager")}</Req>
                  <Req ok={!blockers.includes("measures")}>{t(L, "permReqMeasures")}</Req>
                  {p.extra.approvals.map((a) => <Req key={a} ok={!blockers.includes(`agree:${a}`)}>{t(L, "permAgreeBy")}: {tk(L, "appr", a)}</Req>)}
                  <Req ok={signed.has("ISSUER")}>{t(L, "permReqIssuer")}</Req>
                </ul>
              )}
              {(blockers.includes("scheme") || blockers.includes("abvr")) && canEditPermit(u, p, signed) && (
                <p className="hint">{t(L, "permFixInEdit")} <Link href={blockers.includes("abvr") ? `/permits/new?edit=${p.id}` : `/permits/${p.id}?tab=files`}>{t(L, blockers.includes("abvr") ? "permEdit" : "permTabFiles")}</Link></p>
              )}
              {forms(["MANAGER", "MEASURES", ...AGREE_STEPS, "ISSUER"], stage === "ISSUE" ? "ISSUER" : undefined)}
            </section>
          )}

          {stage === "ADMIT" && (
            <section className="card">
              <h2>{t(L, "permNowAdmit")}</h2>
              <ul className="reqs">
                <Req ok={signed.has("ADMIT")}>{t(L, "permReqAdmit")}</Req>
                <Req ok={signed.has("PRODUCER")}>{t(L, "permReqProducer")}</Req>
                <Req ok={members.length >= minM}>{t(L, "permReqCrew").replace("{n}", String(minM)).replace("{m}", String(members.length))}</Req>
                {annexOn && <Req ok={todayKinds.has("AIR")}>{tk(L, "annex", "AIR")} — {t(L, "today")}</Req>}
                {annexOn && <Req ok={todayKinds.has("WARN")}>{tk(L, "annex", "WARN")} — {t(L, "today")}</Req>}
                <Req ok={signed.has("START")}>{t(L, "permReqStart")}</Req>
              </ul>
              {annexOn && missingToday.length > 0 && signed.has("ADMIT") && (
                <p className="hint">{t(L, "permAnnexNeeded")} <Link href={`/permits/${p.id}?tab=annex`}>{t(L, "permTabAnnex")}</Link></p>
              )}
              {forms(["ADMIT", "PRODUCER", "START"], signed.has("ADMIT") ? (signed.has("PRODUCER") ? undefined : "PRODUCER") : "ADMIT")}
            </section>
          )}

          {stage === "WORK" && (
            <section className="card">
              <h2>{t(L, "permNowWork")}</h2>
              <ul className="reqs">
                <Req ok={shifts.length > 0}>{t(L, "permReqShifts").replace("{n}", String(shifts.length))}</Req>
                {annexOn && <Req ok={annexOf(annex, "CONTROL").some((a) => a.at.slice(0, 10) === today)}>{tk(L, "annex", "CONTROL")} — {t(L, "today")}</Req>}
                <Req ok={signed.has("HANDOVER")}>{t(L, "permReqHandover")}</Req>
                {p.extra.types.includes("HOT") && <Req ok={annexOf(annex, "FIRE").length > 0}>{tk(L, "annex", "FIRE")}</Req>}
                <Req ok={signed.has("ACCEPT")}>{t(L, "permReqAccept")}</Req>
              </ul>
              {forms(["HANDOVER", "ACCEPT"])}
            </section>
          )}

          {stage === "DONE" && (
            <section className="card">
              <h2>{t(L, "permNowDone")}</h2>
              <p className="hint">{t(L, "permDoneHint")} <Link href={`/permits/${p.id}?tab=files`}>{t(L, "permTabFiles")}</Link></p>
            </section>
          )}

          {work && canAddPermitMember(p.status, signed) && (
            <section className="card">
              <Modal id="m-member" title={<>11. {t(L, "permAddMember")} ({members.length})</>} closeLabel={t(L, "close")} triggerClass="btn ghost small" trigger={<>11. {t(L, "permAddMember")} ({members.length})</>}>
                <p className="hint">{t(L, "permBrigadeHint")}</p>
                <ActionForm action={addPermitMemberAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <div className="grid2">
                    <label className="field"><span>{t(L, "permFio")}</span><input type="text" name="fullName" required maxLength={200} /></label>
                    <label className="field"><span>{t(L, "permProfession")}</span><input type="text" name="profession" maxLength={200} /></label>
                  </div>
                  <label className="field"><span>{t(L, "permWorkAt")}</span><input type="datetime-local" name="workAt" required defaultValue={now} /></label>
                  {!p.legacy && <BriefList L={L} />}
                  <div className="field"><span>{t(L, "permWorkerSign")}</span><SignaturePad labels={sig} /></div>
                  <div className="field">
                    <span>{t(L, "permAdmitterSign")} · {p.admitterName}</span>
                    <SignaturePad name="admitterSignature" saved={mine(p.admitterName) ? u.signature : null} labels={sig} />
                  </div>
                  <button className="btn wide">{t(L, "permAddMember")}</button>
                </ActionForm>
              </Modal>
            </section>
          )}

          {work && canAddPermitShift(p.status, signed) && !paused && (
            <section className="card">
              <Modal id="m-shift" title={<>12. {t(L, "permAddShift")} ({shifts.length})</>} closeLabel={t(L, "close")} triggerClass="btn ghost small" trigger={<>12. {t(L, "permAddShift")} ({shifts.length})</>}>
                <p className="hint">{t(L, annexOn ? "permShiftHintAnnex" : "permShiftHint")}</p>
                <ActionForm action={addPermitShiftAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <div className="grid2">
                    <label className="field"><span>{t(L, "permShiftAt")}</span><input type="datetime-local" name="shiftAt" required defaultValue={now} /></label>
                    <label className="field"><span>{t(L, "permCrew")}</span><input type="number" name="crew" min={1} max={500} required defaultValue={members.length || ""} /></label>
                  </div>
                  <label className="field"><span>{t(L, "permOutName")}</span><input type="text" name="outName" list="permit-people" required maxLength={200} defaultValue={p.producerName} /></label>
                  <SignaturePad name="outSignature" labels={sig} />
                  <label className="field mt"><span>{t(L, "permInName")}</span><input type="text" name="inName" list="permit-people" required maxLength={200} /></label>
                  <SignaturePad name="inSignature" labels={sig} />
                  <label className="field mt"><span>{t(L, "permAdmitName")}</span><input type="text" name="admitName" list="permit-people" required maxLength={200} defaultValue={p.admitterName} /></label>
                  <SignaturePad name="admitSignature" labels={sig} />
                  <button className="btn wide mt">{t(L, "permAddShift")}</button>
                </ActionForm>
              </Modal>
            </section>
          )}

          {((!p.legacy && canReturnPermit(u, p, signed)) || canCancelPermit(u, p)) && (
            <section className="card">
              {(!p.legacy && canReturnPermit(u, p, signed)) && (
                <Modal id="m-return" title={t(L, "permReturn")} closeLabel={t(L, "close")} triggerClass="btn ghost small" trigger={<><Undo2 size={16} aria-hidden /> {t(L, "permReturn")}</>}>
                  <p className="hint">{t(L, "permReturnHint")}</p>
                  <ActionForm action={returnPermitAction}>
                    <input type="hidden" name="id" value={p.id} />
                    <label className="field"><span>{t(L, "permReturnReason")}</span><textarea name="reason" rows={2} required maxLength={1000} /></label>
                    <button className="btn ghost wide">{t(L, "permReturn")}</button>
                  </ActionForm>
                </Modal>
              )}
              {canCancelPermit(u, p) && (
                <ActionForm action={cancelPermitAction} className="mt">
                  <input type="hidden" name="id" value={p.id} />
                  <button className="btn danger small">{t(L, "permCancel")}</button>
                </ActionForm>
              )}
            </section>
          )}

          {!p.legacy && canWritePermit(u) && (
            <section className="card">
              <Modal id="m-tpl" title={t(L, "permTplAsTemplate")} closeLabel={t(L, "close")} triggerClass="btn ghost small" trigger={<><LayoutTemplate size={16} aria-hidden /> {t(L, "permTplAsTemplate")}</>}>
                <p className="hint">{t(L, "permTplAsHint")}</p>
                <ActionForm action={savePermitAsTemplateAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <label className="field">
                    <span>{t(L, "permTplName")}</span>
                    <input type="text" name="templateName" maxLength={120} defaultValue={(p.data.place ?? "").split("\n")[0].slice(0, 80)} placeholder={t(L, "permTplNameHint")} />
                  </label>
                  <button className="btn ghost wide">{t(L, "permTplAsTemplate")}</button>
                </ActionForm>
              </Modal>
            </section>
          )}
        </>
      )}

      {tab === "annex" && annexOn && (
        <>
          <section className="card noprint">
            <h2>{t(L, "permTabAnnex")}</h2>
            <p className="hint">{t(L, "permAnnexHint")}</p>
            {canWritePermit(u) && ANNEX_KINDS.filter((k) => canAddAnnex(k, p.status, signed) && (k !== "FIRE" || p.extra.types.includes("HOT"))).map((k) => (
              <AnnexForm key={k} p={p} kind={k} L={L} open={missingToday[0] === k} />
            ))}
            {!signed.has("ISSUER") && <p className="hint">{t(L, "permAnnexAfterIssue")}</p>}
          </section>
          <AnnexPaper p={p} annex={annex} />
        </>
      )}

      {tab === "blank" && (
        <>
          <Blank p={p} parts={parts} />
          {!p.legacy && <AbvrPaper p={p} issuer={sign.get("ISSUER")} />}
          {annexOn && <AnnexPaper p={p} annex={annex} />}
          <SchemePaper p={p} />
        </>
      )}

      {tab === "files" && (
        <section className="card">
          <h2>{t(L, "permTabFiles")}</h2>
          <ul className="pfiles">
            <li>
              <b>{t(L, "permScheme")}</b>
              {p.schemeId ? <a href={`/files/${p.schemeId}`} target="_blank" rel="noreferrer">{t(L, "permSchemeOpen")}</a> : <span className="muted">{t(L, "permSchemeNone")}</span>}
            </li>
            {files.map((f) => (
              <li key={f.id}>
                <b>{tk(L, "pfile", f.kind)}</b>
                <a href={`/files/${f.id}`} target="_blank" rel="noreferrer">{fmtDate(f.createdAt)}</a>
              </li>
            ))}
          </ul>
          {canWritePermit(u) && p.status !== "CANCELLED" && (["SCHEME", "ISOLATION", "SCAN"] as const)
            .filter((w) => (w === "SCAN" ? signed.has("ISSUER") : p.legacy ? work : p.status === "DRAFT" && !signed.has("ISSUER")))
            .map((w) => (
              <Modal id={`m-file-${w}`} key={w} title={tk(L, "pfileUp", w)} closeLabel={t(L, "close")} triggerClass="btn ghost step-btn" trigger={<>{tk(L, "pfileUp", w)}</>}>
                <p className="hint">{tk(L, "pfileHint", w)}</p>
                <ActionForm action={uploadPermitSchemeAction}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="which" value={w} />
                  <FileDrop name="scheme" required accept="image/jpeg,image/png,image/webp,application/pdf" label={t(L, "filePick")} hint={t(L, "fileDrag")} />
                  <button className="btn ghost wide mt">{tk(L, "pfileUp", w)}</button>
                </ActionForm>
              </Modal>
            ))}
        </section>
      )}
    </>
  );
}


import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addPermitMemberAction, addPermitShiftAction, cancelPermitAction, signPermitAction, uploadPermitSchemeAction,
} from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PdfPages } from "@/components/PdfPages";
import { PrintButton } from "@/components/PrintButton";
import { SignaturePad } from "@/components/SignaturePad";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getPermit, getPermitParts, type Permit, type PermitSign } from "@/lib/data";
import { nowKz } from "@/lib/db";
import { fmtDate, t, tk, type Lang } from "@/lib/i18n";
import { REPAIR_MEASURES } from "@/lib/permitTemplate";
import {
  canAddPermitMember, canAddPermitShift, canCancelPermit, canSignPermitStep, canWorkOnPermit,
  PERMIT_FREE_STEPS, PERMIT_STEPS, type PermitStep,
} from "@/lib/rules";
import { FileDrop } from "@/components/FileDrop";

const TONE: Record<string, string> = { DRAFT: "blue", OPEN: "orange", CLOSED: "green", CANCELLED: "red" };
const withPos = (name: string, pos: string) => [name, pos].filter(Boolean).join(", ");
const posFirst = (name: string, pos: string) => [pos, name].filter(Boolean).join(", ");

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

function Blank({ p, sign, members, shifts }: {
  p: Permit;
  sign: Map<PermitStep, PermitSign>;
  members: Awaited<ReturnType<typeof getPermitParts>>["members"];
  shifts: Awaited<ReturnType<typeof getPermitParts>>["shifts"];
}) {
  const s = (k: PermitStep) => sign.get(k);
  const pad = (n: number, min: number) => Array.from({ length: Math.max(0, min - n) });
  return (
    <>
      <article className="paper permit" lang="ru">
        <div className="c"><b><u>{p.companyName}</u></b></div>
        <div className="c pt-title"><b>Наряд - допуск № <u>&nbsp;{p.number}&nbsp;</u> на выполнение работ повышенной опасности</b></div>

        <Line label="1. Производитель работ:" cap="(ФИО (при наличии),организация, участок, цех, должность)">{withPos(p.producerName, p.producerInfo)}</Line>
        <Line label="2. Допускается к выполнению:" cap="(Место работы, наименование оборудования, краткое содержание объема работ)"><i>{p.data.place}</i></Line>
        <Line label="3. Допускающий к работе:" cap="(Ф.И.О. (при его наличии), должность)">{withPos(p.admitterName, p.admitterPosition)}</Line>
        <Line label="4. Ответственный руководитель:" cap="(Ф.И.О. (при наличии), должность, подпись)">
          {withPos(p.managerName, p.managerPosition)} <Sig s={s("MANAGER")} />
        </Line>
        <div className="pl-head">5. Мероприятия для обеспечения безопасности работ:</div>
        {REPAIR_MEASURES.map((m) => (
          <Line key={m.key} label={`${m.no}. ${m.label}`} cap={m.cap || undefined} wide={m.label.length > 40 || m.key === "extra"}>
            <i>{p.data[m.key]}</i>
          </Line>
        ))}
        <Line label="6. Наряд – допуск выдал:" cap="(Ф.И.О. (при наличии), должность, подпись, дата)">
          {withPos(p.issuerName, p.issuerPosition)} <Sig s={s("ISSUER")} />
        </Line>
        <Line label="7. Мероприятия выполнил(и):" cap="(номер мероприятия Ф.И.О. (при наличии), должность, подпись)">
          {s("MEASURES") && <><i>{s("MEASURES")!.note}</i> {withPos(s("MEASURES")!.fullName, s("MEASURES")!.position)} <Sig s={s("MEASURES")} /></>}
        </Line>
        <Line label="8. Согласовано:" cap="(должность, Ф.И.О. (при наличии), подпись)">
          {s("AGREE1") && <>{posFirst(s("AGREE1")!.fullName, s("AGREE1")!.position)} <Sig s={s("AGREE1")} /></>}
        </Line>
        <Line label="8.1">
          {s("AGREE2") && <>{posFirst(s("AGREE2")!.fullName, s("AGREE2")!.position)} <Sig s={s("AGREE2")} /></>}
        </Line>
        <Line wide label="9. Мероприятия выполнены, безопасность работа обеспечена, производителя работ с условиями труда ознакомил и проинструктировал, допуск разрешаю – допускающий к работе:" cap="(должность, Ф.И.О. (при наличии), подпись, дата)">
          {s("ADMIT") && <>{posFirst(p.admitterName, p.admitterPosition)} <Sig s={s("ADMIT")} /></>}
        </Line>
        <Line wide label="10. С условиями работы ознакомлен и проинструктирован, подготовку проверил, рабочее место принял – производитель работ:" cap="(должность, Ф.И.О. (при наличии), подпись, дата, время)">
          {s("PRODUCER") && <>{posFirst(p.producerName, p.producerInfo)} <Sig s={s("PRODUCER")} time /></>}
        </Line>

        <div className="pl-head">11. Состав бригады и отметка о прохождении инструктажа:</div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>№ п/п</th><th>Дата и время проведения работ</th><th>Ф.И.О. (при его, наличии), членов бригады</th>
                <th>Профессия</th><th>С условиями работы ознакомлен, инструктаж получил. (подпись)</th><th>Инструктаж провел (допускающий Ф.И.О., подпись)</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m, i) => (
                <tr key={m.id}>
                  <td>{i + 1}</td><td>{fmtDate(m.workAt)}</td><td>{m.fullName}</td><td>{m.profession}</td>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <td className="sigcell"><img src={m.signature} alt="подпись" /></td>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <td className="sigcell">{p.admitterName} <img src={m.admitterSignature} alt="подпись" /></td>
                </tr>
              ))}
              {pad(members.length, 10).map((_, i) => <tr key={`e${i}`} className="empty-row"><td /><td /><td /><td /><td /><td /></tr>)}
            </tbody>
          </table>
        </div>
        <Line label={`Бригада(ы) в количестве ${s("START") ? members.length : "____"} человек проинструктировал, к работе приступил:`} cap="(дата, время)">
          {p.startedAt && fmtDate(p.startedAt)}
        </Line>
        <Line label="Производитель работ:" cap="(Ф.И.О. (при наличии), подпись)">
          {p.producerName} <Sig s={s("START")} />
        </Line>

        <div className="pl-head">12. Продление наряда-допуска:</div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th rowSpan={2}>Дата, время</th>
                <th colSpan={2}>Условия не изменились, смену сдал - производитель работ</th>
                <th>Численный состав заступающей бригады</th>
                <th colSpan={2}>С условиями работ ознакомлен, смену принял - производитель работ</th>
                <th colSpan={2}>Допуск разрешаю – допускающий к работе в смене</th>
              </tr>
              <tr><th>Ф.И.О.</th><th>Подпись</th><th>количество</th><th>Ф.И.О.</th><th>Подпись</th><th>Ф.И.О.</th><th>Подпись</th></tr>
            </thead>
            <tbody>
              {shifts.map((x) => (
                <tr key={x.id}>
                  <td>{fmtDate(x.shiftAt)}</td>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <td>{x.outName}</td><td className="sigcell"><img src={x.outSignature} alt="подпись" /></td>
                  <td>{x.crew}</td>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <td>{x.inName}</td><td className="sigcell"><img src={x.inSignature} alt="подпись" /></td>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <td>{x.admitName}</td><td className="sigcell"><img src={x.admitSignature} alt="подпись" /></td>
                </tr>
              ))}
              {pad(shifts.length, 10).map((_, i) => <tr key={`e${i}`} className="empty-row">{Array.from({ length: 8 }, (_, j) => <td key={j} />)}</tr>)}
            </tbody>
          </table>
        </div>

        <p className="pl-text">
          13. Работа окончена <u>&nbsp;{p.finishedAt ? fmtDate(p.finishedAt) : "__________"}&nbsp;</u> рабочее место убрано, персонал с места производства выведен
        </p>
        <Line label="Наряд - допуск сдал:" cap="(должность, Ф.И.О., подпись производителя работ)">
          {s("HANDOVER") && <>{posFirst(p.producerName, p.producerInfo)} <Sig s={s("HANDOVER")} /></>}
        </Line>
        <Line label="Рабочее место, наряд-допуск принял:" cap="(должность, Ф.И.О., подпись допускающего к работе)">
          {s("ACCEPT") && <>{posFirst(p.admitterName, p.admitterPosition)} <Sig s={s("ACCEPT")} /></>}
        </Line>
      </article>

      <article className="paper permit scheme-page" lang="ru">
        <div className="c"><b><u>{p.companyName}</u></b></div>
        <div className="c pt-title"><b>Схема к наряду - допуску № <u>&nbsp;{p.number}&nbsp;</u></b></div>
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
    </>
  );
}

function SignForm({ p, step, L, saved, defaults }: { p: Permit; step: PermitStep; L: Lang; saved: string | null; defaults: { name: string; position: string } }) {
  const sig = { hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: t(L, "useSaved") };
  const fixed: Partial<Record<PermitStep, string>> = {
    MANAGER: withPos(p.managerName, p.managerPosition),
    ADMIT: withPos(p.admitterName, p.admitterPosition),
    ACCEPT: withPos(p.admitterName, p.admitterPosition),
    PRODUCER: withPos(p.producerName, p.producerInfo),
    START: withPos(p.producerName, p.producerInfo),
    HANDOVER: withPos(p.producerName, p.producerInfo),
  };
  const now = nowKz().slice(0, 16).replace(" ", "T");
  return (
    <details className="permit-step">
      <summary>{tk(L, "permStep", step)}</summary>
      <ActionForm action={signPermitAction}>
        <input type="hidden" name="id" value={p.id} />
        <input type="hidden" name="step" value={step} />
        {PERMIT_FREE_STEPS.includes(step) ? (
          <div className="grid2">
            <label className="field">
              <span>{t(L, "permFio")}</span>
              <input type="text" name="fullName" list="permit-people" required maxLength={200} defaultValue={defaults.name} />
            </label>
            <label className="field">
              <span>{t(L, "permPosition")}</span>
              <input type="text" name="position" maxLength={200} defaultValue={defaults.position} />
            </label>
          </div>
        ) : (
          <p className="signer"><b>{fixed[step]}</b></p>
        )}
        {step === "MEASURES" && (
          <label className="field">
            <span>{t(L, "permMeasuresNote")}</span>
            <input type="text" name="note" maxLength={500} defaultValue="Выполнены: п.5" />
          </label>
        )}
        {(step === "START" || step === "HANDOVER") && (
          <label className="field">
            <span>{t(L, step === "START" ? "permStartAt" : "permFinishAt")}</span>
            <input type="datetime-local" name="at" required defaultValue={now} />
          </label>
        )}
        <p className="hint">{t(L, "permSignHint")}</p>
        <SignaturePad saved={saved} labels={sig} />
        <button className="btn wide mt">{t(L, "brSign")}</button>
      </ActionForm>
    </details>
  );
}

// Наряд-допуск: действия по наряду и бланк по шаблону компании со схемой на отдельном листе.
export default async function PermitPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const L = u.lang;
  const p = await getPermit(u, Number((await params).id));
  if (!p) notFound();
  const { sign, members, shifts } = await getPermitParts(p.id);
  const signed = new Set(sign.keys());
  const work = canWorkOnPermit(u, p);
  const steps = work ? PERMIT_STEPS.filter((s) => canSignPermitStep(s, p.status, signed, members.length)) : [];
  const sig = { hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: t(L, "useSaved") };
  const now = nowKz().slice(0, 16).replace(" ", "T");
  const mine = (name: string) => name.trim().toLowerCase() === u.name.trim().toLowerCase();

  return (
    <>
      <p className="back noprint"><Link href="/permits">{t(L, "permTitle")}</Link></p>
      <PageHeader
        className="noprint"
        title={`${t(L, "permNumber")} ${p.number}`}
        sub={<>{tk(L, "perm", p.kind)} · {p.orgName} · <span className={`pill dot ${TONE[p.status]}`}>{tk(L, "permSt", p.status)}</span></>}
      >
        <PrintButton label={t(L, "print")} />
      </PageHeader>

      <datalist id="permit-people">
        {[p.producerName, p.admitterName, p.managerName, p.issuerName].map((n) => <option key={n} value={n} />)}
      </datalist>

      {steps.length > 0 && (
        <section className="card noprint">
          <h2>{t(L, "permSignsTitle")}</h2>
          {steps.map((s) => (
            <SignForm key={s} p={p} step={s} L={L}
              saved={(s === "MANAGER" && mine(p.managerName)) || ((s === "ADMIT" || s === "ACCEPT") && mine(p.admitterName))
                || ((s === "PRODUCER" || s === "START" || s === "HANDOVER") && mine(p.producerName)) ? u.signature : null}
              defaults={{ name: "", position: "" }} />
          ))}
        </section>
      )}

      {work && canAddPermitMember(p.status, signed) && (
        <section className="card noprint">
          <details>
            <summary>11. {t(L, "permAddMember")} ({members.length})</summary>
            <p className="hint">{t(L, "permBrigadeHint")}</p>
            <ActionForm action={addPermitMemberAction}>
              <input type="hidden" name="id" value={p.id} />
              <div className="grid2">
                <label className="field"><span>{t(L, "permFio")}</span><input type="text" name="fullName" required maxLength={200} /></label>
                <label className="field"><span>{t(L, "permProfession")}</span><input type="text" name="profession" maxLength={200} /></label>
              </div>
              <label className="field"><span>{t(L, "permWorkAt")}</span><input type="datetime-local" name="workAt" required defaultValue={now} /></label>
              <div className="field"><span>{t(L, "permWorkerSign")}</span><SignaturePad labels={sig} /></div>
              <div className="field">
                <span>{t(L, "permAdmitterSign")} · {p.admitterName}</span>
                <SignaturePad name="admitterSignature" saved={mine(p.admitterName) ? u.signature : null} labels={sig} />
              </div>
              <button className="btn wide">{t(L, "permAddMember")}</button>
            </ActionForm>
          </details>
        </section>
      )}

      {work && canAddPermitShift(p.status, signed) && (
        <section className="card noprint">
          <details>
            <summary>12. {t(L, "permAddShift")} ({shifts.length})</summary>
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
          </details>
        </section>
      )}

      {work && (
        <section className="card noprint">
          <details>
            <summary>{t(L, "permScheme")}: {p.schemeId ? <a href={`/files/${p.schemeId}`} target="_blank" rel="noreferrer">{t(L, "permSchemeOpen")}</a> : t(L, "permSchemeNone")}</summary>
            <p className="hint">{t(L, "permSchemeHint")}</p>
            <ActionForm action={uploadPermitSchemeAction}>
              <input type="hidden" name="id" value={p.id} />
              <FileDrop name="scheme" required accept="image/jpeg,image/png,image/webp,application/pdf" label={t(L, "filePick")} hint={t(L, "fileDrag")} />
              <button className="btn ghost wide mt">{p.schemeId ? t(L, "permSchemeReplace") : t(L, "permSchemeUpload")}</button>
            </ActionForm>
          </details>
        </section>
      )}

      <Blank p={p} sign={sign} members={members} shifts={shifts} />

      {canCancelPermit(u, p) && (
        <section className="card noprint">
          <ActionForm action={cancelPermitAction}>
            <input type="hidden" name="id" value={p.id} />
            <button className="btn danger small">{t(L, "permCancel")}</button>
          </ActionForm>
        </section>
      )}
    </>
  );
}

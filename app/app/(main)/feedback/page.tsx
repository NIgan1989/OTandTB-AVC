import { notFound } from "next/navigation";
import { CheckCircle2, CircleDashed, CircleDot, CircleSlash, ExternalLink, MessageSquareText, Plus } from "lucide-react";
import { addFeedbackAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { Modal, ModalCancel } from "@/components/Modal";
import { PhotoInput } from "@/components/PhotoInput";
import { Empty, PageHeader, Pager, pagerLabels, SubTabs } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listFeedback } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { pageOf, urlWith } from "@/lib/paging";
import { canSeeAllFeedback, canUseFeedback, type FeedbackStatus } from "@/lib/rules";

const TONE: Record<FeedbackStatus, string> = { NEW: "blue", IN_WORK: "orange", DONE: "green", DECLINED: "" };
const ICON = { NEW: CircleDot, IN_WORK: CircleDashed, DONE: CheckCircle2, DECLINED: CircleSlash };
const STATUSES: FeedbackStatus[] = ["NEW", "IN_WORK", "DONE", "DECLINED"];

/**
 * Замечания по платформе: список с вкладками по статусу (как Issues в GitHub и портал Productboard),
 * новое замечание пишется во всплывающем окне по кнопке «Написать».
 */
export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ s?: string; p?: string }> }) {
  const u = await requireUser();
  if (!canUseFeedback(u)) notFound();
  const L = u.lang;
  const sp = await searchParams;
  // Каждый видит только свои замечания и ответы на них; владелец платформы видит все.
  const all = canSeeAllFeedback(u);
  const mine = (await listFeedback()).filter((f) => all || f.userId === u.id);
  const status = STATUSES.find((x) => x === sp.s);
  const list = status ? mine.filter((f) => f.status === status) : mine;
  const paged = pageOf(sp.p, list.length);
  const href = (n: number) => urlWith("/feedback", { s: status, p: n });
  return (
    <>
      <PageHeader title={t(L, "navFeedback")} hint={t(L, "fbSub")} />
      {/* Кнопка стоит вне карточки: на телефоне она становится центральной кнопкой нижней панели. */}
      <div className="tabs-row">
        <SubTabs active={status ?? "all"} label={t(L, "navFeedback")} tabs={[
          { key: "all", href: "/feedback", label: t(L, "all"), count: mine.length },
          ...STATUSES.map((x) => ({ key: x, href: `/feedback?s=${x}`, label: tk(L, "fb", x), count: mine.filter((f) => f.status === x).length })),
        ]} />
        <div className="tabs-actions">
          <Modal id="m-fb-new" title={t(L, "fbNew")} closeLabel={t(L, "close")} fab triggerClass="btn small" trigger={<><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "fbWrite")}</>}>
            <ActionForm action={addFeedbackAction}>
              <label className="field">
                <span>{t(L, "fbPage")}</span>
                <input type="text" name="page" maxLength={200} placeholder={t(L, "fbPageHint")} />
              </label>
              <label className="field">
                <span>{t(L, "fbText")}</span>
                <textarea name="description" rows={5} required />
              </label>
              <div className="field">
                <span>{t(L, "fbShots")}</span>
                <PhotoInput label={t(L, "fbAddShot")} hint={t(L, "fbShotHint")} />
              </div>
              <div className="form-actions modal-foot">
                <ModalCancel label={t(L, "cancel")} />
                <button className="btn submit">{t(L, "fbSend")}</button>
              </div>
            </ActionForm>
          </Modal>
        </div>
      </div>
      <section className="card">
        <h2>{t(L, all ? "fbList" : "fbMine")}</h2>
        {list.length === 0 ? (
          <Empty icon={MessageSquareText} title={t(L, "fbNone")} text={t(L, "fbNoneText")} compact />
        ) : (
          <ul className="dir-list fb-list">
            {list.slice(paged.from, paged.to).map((f) => {
              const Icon = ICON[f.status];
              return (
                <li key={f.id} className="fb">
                  <span className={`dir-ico ${TONE[f.status]}`} aria-hidden><Icon size={18} /></span>
                  <div className="dir-main">
                    <div className="fb-head">
                      <b>№ {f.id}{f.page ? ` · ${f.page}` : ""}</b>
                      <span className={`pill dot ${TONE[f.status]}`}>{tk(L, "fb", f.status)}</span>
                    </div>
                    <p className="fb-text">{f.description}</p>
                    {f.files.length > 0 && (
                      <div className="gallery">
                        {f.files.map((x) => (
                          <a key={x.id} href={`/files/${x.id}`} target="_blank" rel="noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/files/${x.id}`} alt="" loading="lazy" />
                          </a>
                        ))}
                      </div>
                    )}
                    <div className="meta small muted">{f.authorName} · {f.orgName} · {fmtDate(f.createdAt)}</div>
                    {(f.reply || f.prUrl) && (
                      <div className="fb-reply">
                        <b>{t(L, "fbReply")}</b>
                        {f.reply && <p>{f.reply}</p>}
                        {f.prUrl && (
                          <a className="link" href={f.prUrl} target="_blank" rel="noreferrer">
                            {t(L, "fbPr")} <ExternalLink size={14} aria-hidden />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Pager page={paged.page} pages={paged.pages} total={list.length} labels={pagerLabels(L)} href={href} />
      </section>
    </>
  );
}

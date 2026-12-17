import { notFound } from "next/navigation";
import { ExternalLink, MessageSquareText } from "lucide-react";
import { addFeedbackAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PhotoInput } from "@/components/PhotoInput";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listFeedback } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { canSeeAllFeedback, canUseFeedback, type FeedbackStatus } from "@/lib/rules";

const TONE: Record<FeedbackStatus, string> = { NEW: "blue", IN_WORK: "orange", DONE: "green", DECLINED: "" };

export default async function FeedbackPage() {
  const u = await requireUser();
  if (!canUseFeedback(u)) notFound();
  const L = u.lang;
  // Каждый видит только свои замечания и ответы на них; владелец платформы видит все.
  const all = canSeeAllFeedback(u);
  const list = (await listFeedback()).filter((f) => all || f.userId === u.id);
  return (
    <>
      <PageHeader title={t(L, "navFeedback")} hint={t(L, "fbSub")} />
      <div className="grid-main">
        <section className="card">
          <h2>{t(L, all ? "fbList" : "fbMine")}</h2>
          {list.length === 0 ? (
            <Empty icon={MessageSquareText} title={t(L, "fbNone")} text={t(L, "fbNoneText")} compact />
          ) : (
            <ul className="list">
              {list.map((f) => (
                <li key={f.id} className="fb">
                  <div className="vrow-top">
                    <span className="title">№ {f.id}{f.page ? ` · ${f.page}` : ""}</span>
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
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2>{t(L, "fbNew")}</h2>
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
            <button className="btn wide">{t(L, "fbSend")}</button>
          </ActionForm>
        </section>
      </div>
    </>
  );
}

import { BookOpenText } from "lucide-react";
import { Modal } from "@/components/Modal";
import Link from "next/link";
import { notFound } from "next/navigation";
import { acknowledgeAction, issueAction, rejectAction, reviewAction, submitFixAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { IssueFields } from "@/components/IssueFields";
import { dueText, StatusPill } from "@/components/ItemList";
import { dueCountdown, ItemSteps } from "@/components/ItemSteps";
import { PhotoInput } from "@/components/PhotoInput";
import { SignaturePad } from "@/components/SignaturePad";
import { requireUser } from "@/lib/auth";
import { docsMentionedIn, getAct, getItem, listEvents, listPhotos } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { listItemClauses } from "@/lib/docClauses";
import { fmtDate, t, tk } from "@/lib/i18n";
import { canAcknowledge, canIssue, canMakeAct, canReview, canSubmitFix } from "@/lib/rules";

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const L = u.lang;
  const it = await getItem(u, Number((await params).id));
  if (!it) notFound();
  const photos = await listPhotos(it.id);
  const events = await listEvents(it.id);
  const act = await getAct(it.id);
  const basisDocs = await docsMentionedIn(it.basisNote);
  const clauses = await listItemClauses(it.id);
  const before = photos.filter((p) => p.kind === "BEFORE");
  const after = photos.filter((p) => p.kind === "AFTER");
  const countdown = dueCountdown(it.due, it.status, todayKz(), L);
  const sig = { hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: t(L, "useSaved") };

  const Gallery = ({ list }: { list: typeof photos }) => (
    <div className="gallery">
      {list.map((p) => (
        <a key={p.id} href={`/files/${p.id}`} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/files/${p.id}`} alt="" loading="lazy" />
        </a>
      ))}
    </div>
  );

  return (
    <>
      <p className="back"><Link href="/items">{t(L, "navItems")}</Link></p>
      <div className="ph">
        <h1 style={{ margin: 0 }}>{it.number ?? `№ ${it.id}`}</h1>
        <span className="row">
          {countdown && <span className={`pill dot ${countdown.tone}`}>{countdown.text}</span>}
          <StatusPill item={it} lang={L} />
        </span>
      </div>
      <ItemSteps status={it.status} overdue={it.overdue} L={L} />

      <section className={`card ${it.overdue || it.stopWork ? "alert" : ""}`}>
        {it.stopWork && <p><span className="pill red">{t(L, "stopWork")}</span></p>}
        <dl className="dl">
          <div><dt>{t(L, "whoViolated")}</dt><dd>{it.targetOrgName}</dd></div>
          <div><dt>{t(L, "category")}</dt><dd>{L === "kk" && it.categoryKk ? it.categoryKk : it.categoryRu}</dd></div>
          <div><dt>{t(L, "place")}</dt><dd>{it.place}</dd></div>
          <div><dt>{t(L, "due")}</dt><dd>{dueText(it, L) || "—"}</dd></div>
          <div className="full"><dt>{t(L, "description")}</dt><dd>{it.description}</dd></div>
          {(clauses.length > 0 || it.basisNote) && (
            <div className="full">
              <dt>{t(L, "basis")}</dt>
              {clauses.length > 0 && (
                <ul className="iclauses">
                  {clauses.map((c) => (
                    <li key={`${c.docId}-${c.num}`}>
                      <Link href={c.current ? `/docs/${c.docId}?n=${encodeURIComponent(c.num)}#p-${c.num}` : `/docs/${c.docId}`} className="iclause-ref">
                        <BookOpenText size={16} aria-hidden />
                        <span>{c.ref}</span>
                      </Link>
                      <blockquote>{c.text}</blockquote>
                      <small className="muted">
                        {c.docTitle}{c.docEdition ? `, ${c.docEdition}` : ""}{!c.current ? ` · ${t(L, "clauseOld")}` : ""}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
              {it.basisNote && <dd>{it.basisNote}</dd>}
              {basisDocs.length > 0 && (
                <div className="doc-links" aria-label={t(L, "docMentioned")}>
                  {basisDocs.map((d) => (
                    <Link key={d.id} href={`/docs/${d.id}`} className="pill blue">{d.code}</Link>
                  ))}
                </div>
              )}
            </div>
          )}
          {it.measures && <div className="full"><dt>{t(L, "measures")}</dt><dd>{it.measures}</dd></div>}
          <div><dt>{t(L, "reporter")}</dt><dd>{it.reporterName}, {fmtDate(it.createdAt)}</dd></div>
          {it.issuedByName && <div><dt>{t(L, "issuedBy")}</dt><dd>{it.issuedByName}, {fmtDate(it.issuedAt)}</dd></div>}
          <div><dt>{t(L, "company")}</dt><dd>{it.companyName}</dd></div>
        </dl>
        {(act || canMakeAct(u, it)) && (
          <p className="mt">
            <Link className="btn ghost small" data-more href={`/items/${it.id}/act`}>{t(L, act ? "actOpen" : "actMake")}</Link>
          </p>
        )}
      </section>

      {before.length > 0 && (
        <section className="card">
          <h2>{t(L, "photosBefore")}</h2>
          <Gallery list={before} />
        </section>
      )}
      {after.length > 0 && (
        <section className="card">
          <h2>{t(L, "photosAfter")}</h2>
          <Gallery list={after} />
        </section>
      )}

      {canIssue(u, it) && (
        <section className="card">
          <h2>{t(L, "issue")}</h2>
          <ActionForm action={issueAction}>
            <input type="hidden" name="id" value={it.id} />
            <IssueFields lang={L} today={todayKz()} context={it.description} />
            <button className="btn wide" data-fab>{t(L, "issue")}</button>
          </ActionForm>
          <Modal id="m-reject" title={t(L, "reject")} closeLabel={t(L, "close")} triggerClass="btn ghost danger-text wide mt" trigger={<>{t(L, "reject")}</>}>
            <ActionForm action={rejectAction}>
              <input type="hidden" name="id" value={it.id} />
              <label className="field">
                <span>{t(L, "rejectReason")}</span>
                <textarea name="comment" rows={2} required />
              </label>
              <button className="btn danger wide">{t(L, "reject")}</button>
            </ActionForm>
          </Modal>
        </section>
      )}

      {canAcknowledge(u, it) && (
        <section className="card">
          <h2>{t(L, "ackTitle")}</h2>
          <ActionForm action={acknowledgeAction}>
            <input type="hidden" name="id" value={it.id} />
            <SignaturePad saved={u.signature} labels={sig} />
            <button className="btn wide mt" data-fab>{t(L, "acknowledge")}</button>
          </ActionForm>
        </section>
      )}

      {canSubmitFix(u, it) && (
        <section className="card">
          <h2>{t(L, "fixTitle")}</h2>
          <ActionForm action={submitFixAction}>
            <input type="hidden" name="id" value={it.id} />
            <div className="field">
              <span>{t(L, "photosAfter")}</span>
              <PhotoInput label={t(L, "photoGallery")} camera={t(L, "photoCamera")} hint="" />
            </div>
            <label className="field">
              <span>{t(L, "fixComment")}</span>
              <textarea name="comment" rows={3} required />
            </label>
            <button className="btn wide" data-fab>{t(L, "submitFix")}</button>
          </ActionForm>
        </section>
      )}

      {canReview(u, it) && (
        <section className="card">
          <h2>{t(L, "reviewTitle")}</h2>
          <ActionForm action={reviewAction}>
            <input type="hidden" name="id" value={it.id} />
            <label className="field">
              <span>{t(L, "comment")}</span>
              <textarea name="comment" rows={2} />
            </label>
            <SignaturePad saved={u.signature} labels={sig} />
            <div className="row mt">
              <button className="btn" name="decision" value="accept" style={{ flex: 1 }}>{t(L, "accept")}</button>
              <button className="btn danger" name="decision" value="return" style={{ flex: 1 }}>{t(L, "returnBack")}</button>
            </div>
          </ActionForm>
        </section>
      )}

      <section className="card">
        <h2>{t(L, "history")}</h2>
        <ul className="timeline">
          {events.map((e) => (
            <li key={e.id}>
              <div><b>{tk(L, "ev", e.type)}</b></div>
              <div className="small muted">
                {e.userName}{e.userPosition ? `, ${e.userPosition}` : ""} · {e.orgName} · {fmtDate(e.createdAt)}
              </div>
              {e.comment && <div style={{ whiteSpace: "pre-wrap" }}>{e.comment}</div>}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {e.signature && <img className="sigimg" src={e.signature} alt={t(L, "signature")} />}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

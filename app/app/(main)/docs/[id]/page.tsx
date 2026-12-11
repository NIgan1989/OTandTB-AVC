import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, History } from "lucide-react";
import { toggleDocArchiveAction, updateDocAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { DocFields, docHref, docKind, fileSize } from "@/components/Docs";
import { CardHead } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDoc, listDocSections, listDocVersions } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { fmtDate, t } from "@/lib/i18n";
import { canManageDocs, isReviewDue } from "@/lib/rules";

export default async function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const L = u.lang;
  const d = await getDoc(Number((await params).id));
  if (!d) notFound();
  const manage = canManageDocs(u);
  const versions = await listDocVersions(d.id);
  const sections = manage ? await listDocSections() : [];
  const k = docKind(d);
  const href = docHref(d);
  const due = isReviewDue(d, todayKz());
  return (
    <>
      <p className="back"><Link href={`/docs?s=${d.archived ? "archive" : d.sectionId}`}>{t(L, "navDocs")}</Link></p>
      <div className="ph">
        <div className="ph-text">
          {d.code && <p className="doc-code" style={{ margin: "0 0 6px" }}>{d.code}</p>}
          <h1 style={{ margin: 0 }}>{d.title}</h1>
        </div>
        <span className="row">
          {d.archived && <span className="pill">{t(L, "docArchived")}</span>}
          {due && <span className="pill orange">{t(L, "docReviewDue")}</span>}
        </span>
      </div>

      <div className="grid-main">
        <div>
          <section className={`card ${due ? "alert" : ""}`}>
            {href ? (
              <a className="doc-open" href={href} target="_blank" rel="noreferrer">
                <span className={`vrow-ico ${k.tone}`} aria-hidden><k.Icon size={20} strokeWidth={2} /></span>
                <span style={{ minWidth: 0 }}>
                  <b>{d.fileName ?? d.link}</b>
                  <small>{[k.label, fileSize(d.fileSize)].filter(Boolean).join(" · ")}</small>
                </span>
                <span className="btn small"><ExternalLink size={16} aria-hidden />{t(L, "docOpen")}</span>
              </a>
            ) : (
              <p className="hint">{t(L, "docNoFile")}</p>
            )}
            <dl className="dl mt">
              <div><dt>{t(L, "docSection")}</dt><dd>{L === "kk" && d.sectionKk ? d.sectionKk : d.sectionRu}</dd></div>
              <div><dt>{t(L, "docIssuer")}</dt><dd>{d.issuer || "—"}</dd></div>
              <div><dt>{t(L, "docEdition")}</dt><dd>{d.edition || "—"}</dd></div>
              <div><dt>{t(L, "docEffective")}</dt><dd>{fmtDate(d.effectiveOn) || "—"}</dd></div>
              <div><dt>{t(L, "docReview")}</dt><dd>{fmtDate(d.reviewOn) || "—"}</dd></div>
              <div><dt>{t(L, "docAdded")}</dt><dd>{d.createdByName}, {fmtDate(d.createdAt)}</dd></div>
              {d.summary && <div className="full"><dt>{t(L, "docSummary")}</dt><dd>{d.summary}</dd></div>}
              {d.updatedByName && <div><dt>{t(L, "docUpdated")}</dt><dd>{d.updatedByName}, {fmtDate(d.updatedAt)}</dd></div>}
            </dl>
          </section>

          {manage && (
            <section className="card">
              <details>
                <summary>{t(L, "docEdit")}</summary>
                <ActionForm action={updateDocAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <DocFields lang={L} sections={sections} doc={d} editing />
                  <button className="btn">{t(L, "save")}</button>
                </ActionForm>
              </details>
            </section>
          )}
        </div>

        <div>
          <section className="card">
            <CardHead title={t(L, "docHistory")} />
            {versions.length === 0 ? (
              <p className="hint" style={{ display: "flex", gap: 8, alignItems: "center" }}><History size={16} aria-hidden />{t(L, "empty")}</p>
            ) : (
              <ul className="timeline">
                {versions.map((v) => {
                  const vh = docHref(v);
                  return (
                    <li key={v.id}>
                      <b>{v.edition || v.fileName || v.link}</b>
                      <div className="hint">
                        {v.effectiveOn && `${t(L, "docEffective").toLowerCase()} ${fmtDate(v.effectiveOn)} · `}
                        {t(L, "docReplaced").toLowerCase()} {fmtDate(v.replacedAt)}, {v.replacedByName}
                      </div>
                      {vh && <a href={vh} target="_blank" rel="noreferrer" className="link">{t(L, "docOpen")}</a>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          {manage && (
            <section className="card">
              <ActionForm action={toggleDocArchiveAction}>
                <input type="hidden" name="id" value={d.id} />
                <button className={`btn ${d.archived ? "ghost" : "danger"} wide`}>{t(L, d.archived ? "docRestore" : "docToArchive")}</button>
              </ActionForm>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

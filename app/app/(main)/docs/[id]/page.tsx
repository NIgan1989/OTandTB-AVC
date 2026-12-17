import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, History, Search, Sparkles } from "lucide-react";
import { rereadDocAction, setDocBodyAction, toggleDocArchiveAction, updateDocAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { DocFields, docHref, docKind, fileSize } from "@/components/Docs";
import { CardHead, Pager, pagerLabels } from "@/components/ui";
import { ensureDocTexts, listDocClauses } from "@/lib/docClauses";
import { PAGE_SIZE, pageOf, urlWith } from "@/lib/paging";
import { requireUser } from "@/lib/auth";
import { getDoc, listDocs, listDocSections, listDocVersions } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { fmtDate, t } from "@/lib/i18n";
import { canManageDocs, isReviewDue } from "@/lib/rules";

export default async function DocPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cq?: string; cp?: string; n?: string; added?: string }>;
}) {
  const u = await requireUser();
  const L = u.lang;
  const id = Number((await params).id);
  let d = await getDoc(id);
  if (!d) notFound();
  // Документ, загруженный до появления пунктов, читается при первом открытии.
  if (d.textState === "" && !d.archived) {
    await ensureDocTexts(1, id);
    d = (await getDoc(id))!;
  }
  const sp = await searchParams;
  const cq = (sp.cq ?? "").trim().slice(0, 200);
  const hl = (sp.n ?? "").slice(0, 20);
  const allClauses = await listDocClauses(d.id);
  const low = cq.toLowerCase();
  const clauses = cq ? allClauses.filter((c) => c.num.startsWith(cq) || c.text.toLowerCase().includes(low)) : allClauses;
  const at = hl ? clauses.findIndex((c) => c.num === hl) : -1;
  const { page, pages, from, to } = pageOf(at >= 0 && !sp.cp ? String(Math.floor(at / PAGE_SIZE) + 1) : sp.cp, clauses.length);
  const added = sp.added === "1" && canManageDocs(u);
  const dup = added && d.code ? (await listDocs()).find((x) => x.id !== d!.id && !x.archived && x.code.toLowerCase() === d!.code.toLowerCase()) : undefined;
  const readable = d.fileMime === "application/pdf" || (d.fileMime ?? "").includes("wordprocessingml");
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

      {added && (
        <section className="card added-card" role="status">
          <CardHead title={<><Sparkles size={18} aria-hidden /> {t(L, "docAddedTitle")}</>} />
          <p className="hint">{t(L, d.textState === "ok" ? "docAddedHint" : "docAddedScan")}</p>
          {(() => {
            const rows = [
              ["docCode", d.code],
              ["docTitle", d.title],
              ["docIssuer", d.issuer],
              ["docEdition", d.edition],
              ["docEffective", fmtDate(d.effectiveOn)],
              ["docReview", fmtDate(d.reviewOn)],
              ["docSection", L === "kk" && d.sectionKk ? d.sectionKk : d.sectionRu],
              ["clausesTotal", allClauses.length ? String(allClauses.length) : ""],
            ] as const;
            const missing = rows.filter(([, v]) => !v).map(([k]) => t(L, k).toLowerCase());
            return (
              <>
                <dl className="dl">
                  {rows.filter(([, v]) => v).map(([k, v]) => (
                    <div key={k} className={k === "docTitle" ? "full" : ""}><dt>{t(L, k)}</dt><dd>{v}</dd></div>
                  ))}
                </dl>
                {missing.length > 0 && <p className="small miss mt">{t(L, "docNotFound")}: {missing.join(", ")}</p>}
              </>
            );
          })()}
          {dup && (
            <p className="mt"><span className="pill orange">{t(L, "docDupCode")}</span> <Link href={`/docs/${dup.id}`} className="link">{dup.code} · {dup.title}</Link></p>
          )}
        </section>
      )}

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

          <section className="card" id="clauses">
            <CardHead title={t(L, "clauses")}>
              {allClauses.length > 0 && <span className="pill">{t(L, "clausesTotal")}: {allClauses.length}</span>}
            </CardHead>
            {allClauses.length > 0 ? (
              <>
                <form className="search-row" action={`/docs/${d.id}#clauses`}>
                  <label className="cpick-search" style={{ flex: 1 }}>
                    <Search size={18} aria-hidden />
                    <input type="search" name="cq" defaultValue={cq} placeholder={t(L, "clausesSearch")} aria-label={t(L, "clausesSearch")} enterKeyHint="search" />
                  </label>
                </form>
                {clauses.length === 0 ? (
                  <p className="hint">{t(L, "clausesNothing")}</p>
                ) : (
                  <ol className="clist">
                    {clauses.slice(from, to).map((c) => (
                      <li key={c.id} id={`p-${c.num}`} className={`${c.heading ? "head" : ""} ${c.num === hl ? "hl" : ""}`}>
                        <span className="clist-n">{c.num}</span>
                        <p>{c.text}</p>
                      </li>
                    ))}
                  </ol>
                )}
                <Pager
                  page={page}
                  pages={pages}
                  total={clauses.length}
                  labels={pagerLabels(L)}
                  href={(n) => `${urlWith(`/docs/${d.id}`, { cq, cp: n })}#clauses`}
                />
              </>
            ) : (
              <p className="hint">{t(L, manage ? "clausesNoText" : "clausesEmptyReader")}</p>
            )}
            {manage && (
              <details className="mt" open={allClauses.length === 0}>
                <summary>{t(L, "clausesEdit")}</summary>
                <ActionForm action={setDocBodyAction}>
                  <input type="hidden" name="id" value={d.id} />
                  <label className="field">
                    <span>{t(L, "clausesBody")}</span>
                    <textarea name="body" rows={10} defaultValue={d.body} maxLength={400000} />
                    <small className="hint">{t(L, "clausesBodyHint")}</small>
                  </label>
                  <button className="btn">{t(L, "clausesSave")}</button>
                </ActionForm>
                {readable && (
                  <ActionForm action={rereadDocAction}>
                    <input type="hidden" name="id" value={d.id} />
                    <button className="btn ghost small mt">{t(L, "clausesReread")}</button>
                  </ActionForm>
                )}
              </details>
            )}
          </section>

          {manage && (
            <section className="card">
              <details open={added}>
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

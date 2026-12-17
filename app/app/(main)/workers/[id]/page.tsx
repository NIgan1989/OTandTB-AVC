import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ClipboardList, FileText, HardHat, HeartPulse, Plus, Printer, Trash2, UserCheck, UserMinus } from "lucide-react";
import { addCertAction, deleteWorkerAction, removeCertAction, toggleWorkerAction, updateWorkerAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { CardHead, Empty, PageHeader } from "@/components/ui";
import { CertPill, nameOf, ProfessionChecks } from "@/components/Workers";
import { requireUser } from "@/lib/auth";
import { getWorker, listCertTypes, listKorgau, listProfessions, listWorkerPpe } from "@/lib/data";
import { sectionAllowed } from "@/lib/access";
import { KG_TYPES } from "@/lib/korgau";
import { todayKz } from "@/lib/db";
import { fmtDate, t } from "@/lib/i18n";
import { certState, lendState } from "@/lib/rules";
import { FileDrop } from "@/components/FileDrop";

export default async function WorkerPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const w = await getWorker(u, Number((await params).id));
  if (!w) notFound();
  const L = u.lang;
  const today = todayKz();
  const types = await listCertTypes(true);
  const activeTypes = types.filter((x) => x.active);
  const profs = await listProfessions();
  const tName = (id: number) => nameOf(L, types.find((x) => x.id === id) ?? { nameRu: "", nameKk: "" });
  const required = [...w.states].sort((a, b) => {
    const ka = types.findIndex((x) => x.id === a[0]);
    const kb = types.findIndex((x) => x.id === b[0]);
    return ka - kb;
  });
  const cards = await listKorgau(w.id);
  const ppe = await listWorkerPpe(w);
  const ppeOpen = await sectionAllowed(u, "ppe");
  const latest = (typeId: number) => w.certs.find((c) => c.typeId === typeId);
  const fileLink = (c: { fileId: string | null; fileMime: string | null }) =>
    c.fileId ? (
      <a className="link" href={`/files/${c.fileId}`} target="_blank" rel="noreferrer">
        <FileText size={14} aria-hidden />{t(L, "wkScan").split(" ")[0]}
      </a>
    ) : null;

  return (
    <>
      <Link href="/workers" className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{t(L, "navWorkers")}</Link>
      <PageHeader
        title={w.fullName}
        sub={[w.position, w.orgName, w.iin && `${t(L, "wkIin")} ${w.iin}`, w.phone].filter(Boolean).join(" · ")}
      >
        {!w.active && <span className="pill red">{t(L, "wkInactive")}</span>}
        {w.paramedic && <span className={`pill ${w.paramedicOk ? "blue" : "red"}`}><HeartPulse size={13} aria-hidden />{t(L, "profParamedic")}</span>}
        <CertPill state={w.state} lang={L} />
      </PageHeader>

      <section className={`card ${w.state === "EXPIRED" || w.state === "MISSING" ? "alert" : ""}`}>
        <CardHead title={t(L, "wkRequired")} />
        {required.length === 0 ? (
          <p className="hint">{t(L, "wkNoneRequired")}</p>
        ) : (
          <div className="doc-grid">
            {required.map(([typeId, s]) => {
              const c = latest(typeId);
              return (
                <div key={typeId} className={`doc ${s === "EXPIRED" || s === "MISSING" ? "bad" : s === "SOON" ? "soon" : ""}`}>
                  <div className="doc-head"><b>{tName(typeId)}</b><CertPill state={s} lang={L} /></div>
                  {c ? (
                    <div className="small muted">
                      {[c.number, c.issuedOn && `${t(L, "wkIssued").toLowerCase()} ${fmtDate(c.issuedOn)}`, `${t(L, "wkUntil").toLowerCase()} ${c.validUntil ? fmtDate(c.validUntil) : t(L, "wkNoLimit")}`]
                        .filter(Boolean).join(" · ")}
                      {" "}{fileLink(c)}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="card" id="ppe">
        <CardHead title={<>{t(L, "wkPpe")} <span className="count">{ppe.length}</span></>}>
          {ppe.length > 10 && ppeOpen && <Link href={`/ppe/journal?q=${encodeURIComponent(w.fullName)}`} className="link">{t(L, "wkPpeAll")} →</Link>}
          {ppeOpen && w.active && <Link href={`/ppe/issue?worker=${w.id}`} className="btn small"><UserCheck size={16} aria-hidden />{t(L, "wkPpeIssue")}</Link>}
        </CardHead>
        {ppe.length === 0 ? (
          <Empty icon={HardHat} title={t(L, "wkPpeNone")} compact />
        ) : (
          <ul className="stock-list">
            {ppe.slice(0, 10).map((m) => (
              <li key={m.id}>
                <div className="sl-name">
                  <b>{m.ppeName}</b>
                  <span className="small muted">{fmtDate(m.createdAt)} · {t(L, "ppeIssuedBy")}: {m.issuedBy}</span>
                </div>
                <div className="sl-qty">
                  <b>{m.qty}</b> {m.unit}
                  {m.kind === "LEND" && (() => {
                    const st = lendState(m, today);
                    return <div><span className={`pill ${st === "RETURNED" ? "green" : st === "OVERDUE" ? "red" : "orange"}`}>{t(L, "mk_LEND")} · {t(L, `lst_${st}`)}</span></div>;
                  })()}
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {m.signature && <img className="sigimg phone-hide" src={m.signature} alt={t(L, "signature")} style={{ marginTop: 0, maxWidth: 90 }} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" id="add-doc">
        <h2>{t(L, "wkAddDoc")}</h2>
        <ActionForm action={addCertAction}>
          <input type="hidden" name="workerId" value={w.id} />
          <div className="grid2">
            <label className="field">
              <span>{t(L, "wkDocType")}</span>
              <select name="typeId" required defaultValue={required.find(([, s]) => s !== "OK")?.[0] ?? ""}>
                <option value="" disabled></option>
                {activeTypes.map((x) => (
                  <option key={x.id} value={x.id}>{nameOf(L, x)}{x.months ? ` (${x.months} ${t(L, "certMonths").split(",")[1]?.trim() ?? ""})` : ""}</option>
                ))}
              </select>
            </label>
            <label className="field"><span>{t(L, "wkNumber")}</span><input type="text" name="number" maxLength={100} autoComplete="off" /></label>
            <label className="field"><span>{t(L, "wkIssued")}</span><input type="date" name="issuedOn" max={today} /></label>
            <label className="field"><span>{t(L, "wkUntil")}</span><input type="date" name="validUntil" /></label>
          </div>
          <p className="hint" style={{ marginTop: -6 }}>{t(L, "wkUntilHint")}</p>
          <label className="field"><span>{t(L, "wkScan")}</span><FileDrop name="file" accept="image/*,application/pdf" label={t(L, "filePick")} hint={t(L, "fileDrag")} /></label>
          <button className="btn">{t(L, "save")}</button>
        </ActionForm>
      </section>

      <section className="card" id="korgau">
        <CardHead title={<>{t(L, "kgTitle")} <span className="count">{cards.length}</span></>}>
          <div className="row">
            <Link href={`/workers/${w.id}/korgau/blank`} className="btn ghost small"><Printer size={16} aria-hidden />{t(L, "kgBlank")}</Link>
            <Link href={`/workers/${w.id}/korgau/new`} className="btn small"><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "kgNew")}</Link>
          </div>
        </CardHead>
        {cards.length === 0 ? (
          <Empty icon={ClipboardList} title={t(L, "kgNone")} compact />
        ) : (
          <ul className="list">
            {cards.map((k) => (
              <li key={k.id}>
                <Link href={`/workers/${w.id}/korgau/${k.id}`} className="item">
                  <b>{fmtDate(k.observedAt.slice(0, 10))}</b>
                  {k.types.length > 0 && <> · {k.types.map((i) => KG_TYPES[i]).join(", ")}</>}
                  <div className="small muted">
                    {[k.place, k.description.slice(0, 120)].filter(Boolean).join(" · ")}
                    {k.scanId && <> · {t(L, "kgOpenScan")}</>}
                    {k.ebdNumber && <> · ЭБД {k.ebdNumber}</>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {w.certs.length > 0 && (
        <section className="card">
          <h2>{t(L, "wkHistory")}: {w.certs.length}</h2>
          <div className="scroll">
            <table>
              <thead>
                <tr><th>{t(L, "wkDocType")}</th><th>{t(L, "wkNumber")}</th><th>{t(L, "wkIssued")}</th><th>{t(L, "wkUntil")}</th><th /><th /></tr>
              </thead>
              <tbody>
                {w.certs.map((c) => (
                  <tr key={c.id}>
                    <td>{tName(c.typeId)}<div className="small muted">{c.addedBy} · {fmtDate(c.createdAt)}</div></td>
                    <td>{c.number}</td>
                    <td>{fmtDate(c.issuedOn)}</td>
                    <td><CertPill state={certState(c.validUntil, today)} lang={L} label={c.validUntil ? fmtDate(c.validUntil) : t(L, "wkNoLimit")} /></td>
                    <td>{fileLink(c)}</td>
                    <td>
                      <form action={removeCertAction}>
                        <input type="hidden" name="id" value={c.id} />
                        <button className="btn ghost small">{t(L, "wkRemove")}</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card">
        <details>
          <summary>{t(L, "wkEdit")}</summary>
          <ActionForm action={updateWorkerAction}>
            <input type="hidden" name="id" value={w.id} />
            <div className="grid2">
              <label className="field"><span>{t(L, "fullName")}</span><input type="text" name="fullName" required maxLength={200} defaultValue={w.fullName} /></label>
              <label className="field"><span>{t(L, "wkIin")}</span><input type="text" name="iin" inputMode="numeric" maxLength={14} defaultValue={w.iin} /></label>
              <label className="field"><span>{t(L, "position")}</span><input type="text" name="position" maxLength={200} defaultValue={w.position} /></label>
              <label className="field"><span>{t(L, "wkPhone")}</span><input type="tel" name="phone" maxLength={40} defaultValue={w.phone} /></label>
            </div>
            <ProfessionChecks profs={profs} lang={L} selected={w.professionIds} />
            <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={500} defaultValue={w.note} /></label>
            <button className="btn">{t(L, "save")}</button>
          </ActionForm>
        </details>
      </section>

      <section className="card">
        <CardHead title={t(L, "wkLeaveTitle")} />
        <p className="hint" style={{ marginTop: -6 }}>{t(L, w.active ? "wkDismissHint" : "wkRestoreHint")}</p>
        <form action={toggleWorkerAction}>
          <input type="hidden" name="id" value={w.id} />
          <button className="btn ghost small">{w.active ? <UserMinus size={16} aria-hidden /> : <UserCheck size={16} aria-hidden />}{t(L, w.active ? "wkDismiss" : "wkRestore")}</button>
        </form>
        <details className="danger-zone mt">
          <summary><Trash2 size={16} aria-hidden />{t(L, "wkDelete")}</summary>
          <p className="hint">{t(L, "wkDeleteHint")}</p>
          <ActionForm action={deleteWorkerAction}>
            <input type="hidden" name="id" value={w.id} />
            <button className="btn danger">{t(L, "wkDeleteConfirm")}</button>
          </ActionForm>
        </details>
      </section>
    </>
  );
}

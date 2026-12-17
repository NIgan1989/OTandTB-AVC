import Link from "next/link";
import { Modal } from "@/components/Modal";
import { notFound } from "next/navigation";
import { addAttendeeAction, closeBriefingAction, setBriefingVideoAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { SignaturePad } from "@/components/SignaturePad";
import { requireUser } from "@/lib/auth";
import { getBriefing, listAttendees } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { canEditBriefing } from "@/lib/rules";
import { FileDrop } from "@/components/FileDrop";

export default async function BriefingPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const b = await getBriefing(u, Number((await params).id));
  if (!b) notFound();
  const L = u.lang;
  const attendees = await listAttendees(b.id);
  const editable = canEditBriefing(u, b);
  const sig = { hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: t(L, "useSaved") };
  return (
    <>
      <p className="back"><Link href="/briefings">{t(L, "navBriefings")}</Link></p>
      <div className="ph">
        <h1 style={{ margin: 0 }}>{tk(L, "bt", b.type)}</h1>
        <span className={`pill ${b.status === "CLOSED" ? "green" : "orange"}`}>{t(L, b.status === "CLOSED" ? "brClosed" : "brOpen")}</span>
      </div>

      <section className="card">
        <dl className="dl">
          <div><dt>{t(L, "org")}</dt><dd>{b.orgName}</dd></div>
          <div><dt>{t(L, "brHeldOn")}</dt><dd>{fmtDate(b.heldOn)}</dd></div>
          <div className="full"><dt>{t(L, "brTopic")}</dt><dd>{b.topic}</dd></div>
          {b.reason && <div className="full"><dt>{t(L, "brReason")}</dt><dd>{b.reason}</dd></div>}
          {b.place && <div><dt>{t(L, "place")}</dt><dd>{b.place}</dd></div>}
          <div>
            <dt>{t(L, "brConductor")}</dt>
            <dd>
              {b.conductorName}{b.conductorPosition ? `, ${b.conductorPosition}` : ""}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {b.conductorSignature && <img className="sigimg" src={b.conductorSignature} alt={t(L, "signature")} />}
            </dd>
          </div>
        </dl>
      </section>

      {(b.videoId || b.videoUrl || editable) && (
        <section className="card">
          <h2>{t(L, "brVideo")}</h2>
          {b.videoId && <video className="video" controls playsInline preload="metadata" src={`/files/${b.videoId}`} />}
          {b.videoUrl && (
            <p><a className="btn ghost" href={b.videoUrl} target="_blank" rel="noopener noreferrer">{t(L, "brVideoOpen")}</a></p>
          )}
          {editable && (
            <Modal id="m-video" title={t(L, b.videoId || b.videoUrl ? "brVideoReplace" : "brVideoSave")} closeLabel={t(L, "close")} triggerClass="btn ghost small mt" trigger={<>{t(L, b.videoId || b.videoUrl ? "brVideoReplace" : "brVideoSave")}</>}>
              <p className="hint">{t(L, "brVideoHint")}</p>
              <ActionForm action={setBriefingVideoAction}>
                <input type="hidden" name="id" value={b.id} />
                <label className="field">
                  <span>{t(L, "brVideoFile")}</span>
                  <FileDrop name="video" accept="video/mp4,video/webm,video/quicktime" label={t(L, "filePick")} hint={t(L, "fileDrag")} />
                </label>
                <label className="field">
                  <span>{t(L, "brVideoUrl")}</span>
                  <input type="text" name="videoUrl" inputMode="url" placeholder="https://" maxLength={500} />
                </label>
                <button className="btn">{t(L, "brVideoSave")}</button>
              </ActionForm>
            </Modal>
          )}
        </section>
      )}

      <section className="card">
        <h2>{t(L, "brAttendees")}: {attendees.length}</h2>
        {attendees.length > 0 && (
          <div className="scroll">
            <table>
              <thead><tr><th>№</th><th>{t(L, "fullName")}</th><th>{t(L, "position")}</th><th>{t(L, "signature")}</th></tr></thead>
              <tbody>
                {attendees.map((a, i) => (
                  <tr key={a.id}>
                    <td>{i + 1}</td>
                    <td>{a.fullName}<div className="small muted">{fmtDate(a.signedAt)}</div></td>
                    <td>{a.position}</td>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <td><img className="sigimg" src={a.signature} alt={t(L, "signature")} style={{ marginTop: 0 }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editable && (
        <section className="card">
          <h2>{t(L, "brAddAttendee")}</h2>
          <p className="hint">{t(L, "brAttendeeHint")}</p>
          {/* key сбрасывает поле подписи после каждого участника */}
          <ActionForm action={addAttendeeAction} key={attendees.length}>
            <input type="hidden" name="id" value={b.id} />
            <label className="field"><span>{t(L, "fullName")}</span><input type="text" name="fullName" required maxLength={200} autoComplete="off" /></label>
            <label className="field"><span>{t(L, "position")}</span><input type="text" name="position" maxLength={200} autoComplete="off" /></label>
            <SignaturePad labels={{ ...sig, useSaved: "" }} />
            <button className="btn wide mt">{t(L, "brSign")}</button>
          </ActionForm>
        </section>
      )}

      {editable && attendees.length > 0 && (
        <section className="card">
          <h2>{t(L, "brCloseTitle")}</h2>
          <ActionForm action={closeBriefingAction}>
            <input type="hidden" name="id" value={b.id} />
            <SignaturePad saved={u.signature} labels={sig} />
            <button className="btn wide mt">{t(L, "brClose")}</button>
          </ActionForm>
        </section>
      )}
    </>
  );
}

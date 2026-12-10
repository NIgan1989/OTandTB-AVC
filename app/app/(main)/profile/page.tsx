import {
  changePasswordAction, logoutAction, removeSignatureAction, saveSignatureAction, setLangAction,
} from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { SignaturePad } from "@/components/SignaturePad";
import { requireUser } from "@/lib/auth";
import { t, tk } from "@/lib/i18n";

export default async function ProfilePage() {
  const u = await requireUser();
  const L = u.lang;
  return (
    <>
      <h1>{t(L, "navProfile")}</h1>
      <section className="card">
        <div><b>{u.name}</b></div>
        <div className="muted">{u.position}</div>
        <div className="muted">{tk(L, "role", u.role)} · {u.orgName}</div>
        <form action={setLangAction} className="row mt">
          <span className="small muted">{t(L, "language")}:</span>
          <button name="lang" value="ru" className={`pill ${L === "ru" ? "on" : ""}`} style={{ border: 0, cursor: "pointer" }}>Русский</button>
          <button name="lang" value="kk" className={`pill ${L === "kk" ? "on" : ""}`} style={{ border: 0, cursor: "pointer" }}>Қазақша</button>
        </form>
      </section>

      <section className="card">
        <h2>{t(L, "mySignature")}</h2>
        <p className="hint">{t(L, "mySignatureHint")}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {u.signature && <img className="sigimg" src={u.signature} alt={t(L, "signature")} style={{ marginBottom: 12 }} />}
        <ActionForm action={saveSignatureAction}>
          <SignaturePad labels={{ hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: "" }} />
          <button className="btn mt">{t(L, "saveSignature")}</button>
        </ActionForm>
        {u.signature && (
          <form action={removeSignatureAction} className="mt">
            <button className="btn ghost small">{t(L, "removeSignature")}</button>
          </form>
        )}
      </section>

      <section className="card">
        <h2>{t(L, "changePassword")}</h2>
        <ActionForm action={changePasswordAction}>
          <label className="field"><span>{t(L, "currentPassword")}</span><input type="password" name="current" required autoComplete="current-password" /></label>
          <label className="field"><span>{t(L, "newPassword")}</span><input type="password" name="next" required minLength={8} autoComplete="new-password" /></label>
          <button className="btn">{t(L, "save")}</button>
        </ActionForm>
      </section>

      <form action={logoutAction}>
        <button className="btn ghost wide">{t(L, "signOut")}</button>
      </form>
    </>
  );
}

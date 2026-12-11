import Link from "next/link";
import { redirect } from "next/navigation";
import { loginAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PasswordInput } from "@/components/PasswordInput";
import { getUser } from "@/lib/auth";
import { t, type Lang } from "@/lib/i18n";

export default async function LoginPage({
  searchParams,
}: { searchParams: Promise<{ lang?: string; registered?: string; out?: string; next?: string }> }) {
  if (await getUser()) redirect("/");
  const sp = await searchParams;
  const lang: Lang = sp.lang === "kk" ? "kk" : "ru";
  const kk = lang === "kk" ? "?lang=kk" : "";
  const notice = sp.registered ? t(lang, "signupDone") : sp.out === "all" ? t(lang, "signedOutAll") : sp.out ? t(lang, "signedOut") : "";
  return (
    <div className="loginwrap">
    <div className="login">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="logo" src="/logo.svg" alt="AVC Group" />
      <h1>{t(lang, "appName")}</h1>
      <p className="muted">{t(lang, "appSub")}</p>
      {notice && <p className="msg ok mt" role="status">{notice}</p>}
      <div className="card mt">
        <ActionForm action={loginAction}>
          <input type="hidden" name="lang" value={lang} />
          {sp.next && <input type="hidden" name="next" value={sp.next} />}
          <label className="field">
            <span>{t(lang, "email")}</span>
            <input type="text" inputMode="email" name="login" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
          </label>
          <label className="field">
            <span>{t(lang, "password")}</span>
            <PasswordInput name="password" autoComplete="current-password" show={t(lang, "showPassword")} hide={t(lang, "hidePassword")} />
          </label>
          <button className="btn wide">{t(lang, "signIn")}</button>
        </ActionForm>
        <p className="hint" style={{ marginTop: 12, marginBottom: 0 }}>{t(lang, "forgotHint")}</p>
      </div>
      <p className="auth-switch">
        {t(lang, "noAccount")} <Link href={`/register${kk}`}>{t(lang, "signUp")}</Link>
      </p>
      <div className="row">
        <a className={`pill ${lang === "ru" ? "on" : ""}`} href="/login">Русский</a>
        <a className={`pill ${lang === "kk" ? "on" : ""}`} href="/login?lang=kk">Қазақша</a>
      </div>
      <p className="slogan">Amat victoria curam</p>
    </div>
    </div>
  );
}

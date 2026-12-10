import { redirect } from "next/navigation";
import { loginAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { getUser } from "@/lib/auth";
import { t, type Lang } from "@/lib/i18n";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  if (await getUser()) redirect("/");
  const lang: Lang = (await searchParams).lang === "kk" ? "kk" : "ru";
  return (
    <div className="loginwrap">
    <div className="login">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="logo" src="/logo.svg" alt="AVC Group" />
      <h1>{t(lang, "appName")}</h1>
      <p className="muted">{t(lang, "appSub")}</p>
      <div className="card mt">
        <ActionForm action={loginAction}>
          <input type="hidden" name="lang" value={lang} />
          <label className="field">
            <span>{t(lang, "login")}</span>
            <input type="text" name="login" autoComplete="username" autoCapitalize="none" required />
          </label>
          <label className="field">
            <span>{t(lang, "password")}</span>
            <input type="password" name="password" autoComplete="current-password" required />
          </label>
          <button className="btn wide">{t(lang, "signIn")}</button>
        </ActionForm>
      </div>
      <div className="row">
        <a className={`pill ${lang === "ru" ? "on" : ""}`} href="/login">Русский</a>
        <a className={`pill ${lang === "kk" ? "on" : ""}`} href="/login?lang=kk">Қазақша</a>
      </div>
      <p className="slogan">Amat victoria curam</p>
    </div>
    </div>
  );
}

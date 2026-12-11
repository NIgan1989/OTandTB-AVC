import Link from "next/link";
import { redirect } from "next/navigation";
import { registerAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { OrgRolePicker } from "@/components/OrgRolePicker";
import { PasswordInput } from "@/components/PasswordInput";
import { getUser } from "@/lib/auth";
import { t, type Lang } from "@/lib/i18n";
import { signupOrgs } from "@/lib/signup";

export const metadata = { robots: { index: false } };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  if (await getUser()) redirect("/");
  const lang: Lang = (await searchParams).lang === "kk" ? "kk" : "ru";
  const kk = lang === "kk" ? "?lang=kk" : "";
  const orgs = await signupOrgs(lang);
  const pw = { show: t(lang, "showPassword"), hide: t(lang, "hidePassword") };
  return (
    <div className="loginwrap">
    <div className="login wide">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="logo" src="/logo.svg" alt="AVC Group" />
      <h1>{t(lang, "signUpTitle")}</h1>
      <p className="muted">{t(lang, "signUpSub")}</p>
      <div className="card mt">
        <ActionForm action={registerAction}>
          <input type="hidden" name="lang" value={lang} />
          <label className="field"><span>{t(lang, "fullName")}</span><input type="text" name="name" autoComplete="name" required maxLength={200} /></label>
          <label className="field"><span>{t(lang, "position")}</span><input type="text" name="position" autoComplete="organization-title" required maxLength={200} /></label>
          <OrgRolePicker orgs={orgs} orgLabel={t(lang, "org")} roleLabel={t(lang, "role")} hint={t(lang, "signupRoleHint")} />
          <div className="grid2">
            <label className="field"><span>{t(lang, "email")}</span><input type="email" name="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required maxLength={200} /></label>
            <label className="field"><span>{t(lang, "phone")}</span><input type="tel" name="phone" autoComplete="tel" placeholder="+7 7__ ___ __ __" required maxLength={40} /></label>
            <label className="field"><span>{t(lang, "password")}</span><PasswordInput name="password" autoComplete="new-password" minLength={8} {...pw} /></label>
            <label className="field"><span>{t(lang, "passwordRepeat")}</span><PasswordInput name="password2" autoComplete="new-password" minLength={8} {...pw} /></label>
          </div>
          <p className="hint" style={{ marginTop: -4 }}>{t(lang, "passwordRuleHint")}</p>
          <label className="check"><input type="checkbox" name="agree" value="1" required /><span>{t(lang, "signupAgree")}</span></label>
          <button className="btn wide">{t(lang, "signUp")}</button>
        </ActionForm>
      </div>
      <p className="auth-switch">
        {t(lang, "haveAccount")} <Link href={`/login${kk}`}>{t(lang, "signIn")}</Link>
      </p>
      <div className="row">
        <a className={`pill ${lang === "ru" ? "on" : ""}`} href="/register">Русский</a>
        <a className={`pill ${lang === "kk" ? "on" : ""}`} href="/register?lang=kk">Қазақша</a>
      </div>
    </div>
    </div>
  );
}

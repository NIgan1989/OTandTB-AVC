import { Empty, PageHeader } from "@/components/ui";
import { Modal } from "@/components/Modal";
import { BellRing, GraduationCap, HardHat, LogOut, Send } from "lucide-react";
import { PasswordInput } from "@/components/PasswordInput";
import { telegramEnabled } from "@/lib/telegram";
import { PushToggle } from "@/components/PushToggle";
import { vapidPublicKey } from "@/lib/push";
import {
  changeEmailAction, changePasswordAction, connectTelegramAction, disconnectTelegramAction, logoutAction, logoutAllAction, testTelegramAction, removeSignatureAction, saveSignatureAction, setLangAction,
} from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { SignaturePad } from "@/components/SignaturePad";
import { requireUser } from "@/lib/auth";
import Link from "next/link";
import { listItems, listMyBriefings, listMyPpe, listUsers, needsMyAction } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";

function initials(name: string): string {
  const parts = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export default async function ProfilePage() {
  const u = await requireUser();
  const L = u.lang;
  const items = await listItems(u);
  const reported = items.filter((i) => i.reporterId === u.id).length;
  const todo = items.filter((i) => needsMyAction(u, i)).length;
  const briefings = await listMyBriefings(u);
  const ppe = await listMyPpe(u);
  // Список коллег видят руководители и специалисты, рядовой сотрудник видит только себя.
  const team = u.role === "STAFF" ? [] : (await listUsers()).filter((x) => x.orgId === u.orgId && x.active);
  return (
    <div className="cols2">
      <PageHeader title={t(L, "navProfile")}>
        <form action={logoutAction}>
          <button className="btn ghost small"><LogOut size={16} aria-hidden />{t(L, "signOut")}</button>
        </form>
      </PageHeader>
      {u.requestedRole && (
        <p className="msg banner-link" style={{ gridColumn: "1 / -1" }}>{t(L, "rolePending").replace("{role}", tk(L, "role", u.requestedRole))}</p>
      )}
      <section className="card">
        <div className="profile-head">
          <span className="avatar lg" aria-hidden>{initials(u.name)}</span>
          <div>
            <b>{u.name}</b>
            <div className="muted">{u.position}</div>
            <div className="row" style={{ marginTop: 6 }}>
              <span className="pill">{tk(L, "role", u.role)}</span>
              {u.requestedRole && <span className="pill orange">{t(L, "roleAsked")}: {tk(L, "role", u.requestedRole)}</span>}
              <span className="pill">{u.orgName}</span>
            </div>
          </div>
        </div>
        <form action={setLangAction} className="row" style={{ marginTop: 16 }}>
          <span className="small muted">{t(L, "language")}:</span>
          <button name="lang" value="ru" className={`pill ${L === "ru" ? "on" : ""}`} style={{ border: 0, cursor: "pointer" }}>Русский</button>
          <button name="lang" value="kk" className={`pill ${L === "kk" ? "on" : ""}`} style={{ border: 0, cursor: "pointer" }}>Қазақша</button>
        </form>
      </section>

      <PushToggle publicKey={await vapidPublicKey()} lang={L} variant="card" />

      <section className="card tg-card">
        <div className="card-head">
          <h2><Send size={18} aria-hidden /> {t(L, "tgTitle")}</h2>
          {u.telegram && <span className="pill green dot">{t(L, "tgConnected")}</span>}
        </div>
        <p className="hint" style={{ marginTop: -4 }}>{t(L, "tgHint")}</p>
        {!telegramEnabled() ? (
          <p className="msg" style={{ background: "var(--bg)" }}>{t(L, "tgOff")}</p>
        ) : u.telegram ? (
          <div className="row mt">
            <ActionForm action={testTelegramAction}>
              <button className="btn ghost small"><BellRing size={16} aria-hidden />{t(L, "tgTest")}</button>
            </ActionForm>
            <ActionForm action={disconnectTelegramAction}>
              <button className="btn danger small">{t(L, "tgDisconnect")}</button>
            </ActionForm>
          </div>
        ) : (
          <ActionForm action={connectTelegramAction} className="mt">
            <button className="btn tg"><Send size={17} aria-hidden />{t(L, "tgConnect")}</button>
          </ActionForm>
        )}
      </section>

      <section className="card">
        <h2>{t(L, "profWork")}</h2>
        <div className="pills" style={{ marginTop: 0 }}>
          <Link className={`pill ${todo ? "orange" : ""}`} href="/items?f=mine">{t(L, "mine")}: {todo}</Link>
          <Link className="pill" href="/items?f=reported">{t(L, "profReported")}: {reported}</Link>
        </div>
      </section>

      <section className="card">
        <h2>{t(L, "profMyBriefings")}</h2>
        {briefings.length === 0 ? (
          <Empty icon={GraduationCap} title={t(L, "empty")} compact />
        ) : (
          <ul className="list">
            {briefings.map((b) => (
              <li key={b.id} style={{ padding: "10px 0" }}>
                <div className="title"><b>{tk(L, "bt", b.type)}</b> · {fmtDate(b.heldOn)}</div>
                <div className="small muted">{b.topic}</div>
              </li>
            ))}
          </ul>
        )}
        <p className="hint">{t(L, "profByName")}</p>
      </section>

      <section className="card">
        <h2>{t(L, "profMyPpe")}</h2>
        {ppe.length === 0 ? (
          <Empty icon={HardHat} title={t(L, "empty")} compact />
        ) : (
          <ul className="list">
            {ppe.map((p) => (
              <li key={p.id} style={{ padding: "10px 0" }}>
                {p.name}: {p.qty} {p.unit} <span className="small muted">· {fmtDate(p.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {team.length > 0 && (
        <section className="card">
          <h2>{t(L, "profTeam")}</h2>
          <ul className="list">
            {team.map((x) => (
              <li key={x.id} style={{ padding: "10px 0" }}>
                <div><b>{x.name}</b></div>
                <div className="small muted">{[x.position, tk(L, "role", x.role)].filter(Boolean).join(" · ")}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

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

      <section className="card" id="account">
        <h2>{t(L, "account")}</h2>
        <p className="small muted" style={{ marginTop: -4 }}>{t(L, "email")}: <b>{u.login}</b></p>
        <div className="btn-row">
        <Modal id="m-email" title={t(L, "changeEmail")} closeLabel={t(L, "close")} triggerClass="btn ghost small" trigger={<>{t(L, "changeEmail")}</>}>
          <ActionForm action={changeEmailAction}>
            <label className="field"><span>{t(L, "email")}</span><input type="email" name="email" required autoComplete="email" autoCapitalize="none" maxLength={100} /></label>
            <label className="field"><span>{t(L, "currentPassword")}</span><PasswordInput name="current" autoComplete="current-password" show={t(L, "showPassword")} hide={t(L, "hidePassword")} /></label>
            <button className="btn">{t(L, "save")}</button>
          </ActionForm>
        </Modal>
        <Modal id="m-password" title={t(L, "changePassword")} closeLabel={t(L, "close")} triggerClass="btn ghost small" trigger={<>{t(L, "changePassword")}</>}>
          <ActionForm action={changePasswordAction}>
            <label className="field"><span>{t(L, "currentPassword")}</span><PasswordInput name="current" autoComplete="current-password" show={t(L, "showPassword")} hide={t(L, "hidePassword")} /></label>
            <label className="field"><span>{t(L, "newPassword")}</span><PasswordInput name="next" minLength={8} autoComplete="new-password" show={t(L, "showPassword")} hide={t(L, "hidePassword")} /></label>
            <label className="field"><span>{t(L, "passwordRepeat")}</span><PasswordInput name="next2" minLength={8} autoComplete="new-password" show={t(L, "showPassword")} hide={t(L, "hidePassword")} /></label>
            <p className="hint" style={{ marginTop: -4 }}>{t(L, "passwordRuleHint")}</p>
            <button className="btn">{t(L, "save")}</button>
          </ActionForm>
        </Modal>
        </div>
      </section>

      <section className="card signout">
        <form action={logoutAction}>
          <button className="btn danger wide"><LogOut size={18} aria-hidden />{t(L, "signOut")}</button>
        </form>
        <form action={logoutAllAction} className="mt">
          <button className="btn ghost wide">{t(L, "signOutAll")}</button>
        </form>
        <p className="hint" style={{ marginBottom: 0 }}>{t(L, "signOutAllHint")}</p>
      </section>
    </div>
  );
}

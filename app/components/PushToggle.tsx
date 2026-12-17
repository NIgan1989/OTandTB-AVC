"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing, Share, SquarePlus, X } from "lucide-react";
import { removePushAction, savePushAction, testPushAction } from "@/app/actions";
import { t, type Lang } from "@/lib/i18n";

type State = "loading" | "unsupported" | "ios" | "denied" | "off" | "on";

const HIDE_KEY = "push-banner-hidden";

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function detect(): Exclude<State, "loading" | "on" | "off" | "denied"> | null {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  // На iPhone пуши работают только у приложения, добавленного на экран «Домой».
  if (ios && !standalone) return "ios";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return null;
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

/**
 * Включение пуш-уведомлений на этом устройстве. variant="card" для профиля (включить, проверить, выключить),
 * variant="banner" для «Задач»: короткое предложение включить, которое можно скрыть.
 */
export function PushToggle({ publicKey, lang: L, variant }: { publicKey: string; lang: Lang; variant: "card" | "banner" }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      const d = detect();
      if (d) return alive && setState(d);
      if (Notification.permission === "denied") return alive && setState("denied");
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        // Подписка могла смениться (браузер обновил ключи): сервер всегда знает актуальную.
        const j = sub.toJSON();
        await savePushAction({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" });
      }
      if (alive) setState(sub ? "on" : "off");
    })().catch(() => alive && setState("unsupported"));
    setHidden(localStorage.getItem(HIDE_KEY) === "1");
    return () => { alive = false; };
  }, []);

  async function enable() {
    setBusy(true);
    setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "denied" : "off");
        return;
      }
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }));
      const j = sub.toJSON();
      const ok = await savePushAction({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" });
      setState(ok ? "on" : "off");
      if (ok) setMsg(t(L, "pushOnNow"));
    } catch {
      setMsg(t(L, "pushFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const sub = await (await registration()).pushManager.getSubscription();
      if (sub) {
        await removePushAction(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
      setMsg("");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      setMsg((await testPushAction()) > 0 ? t(L, "pushTestSent") : t(L, "pushFailed"));
    } finally {
      setBusy(false);
    }
  }

  const iosHelp = (
    <ol className="push-steps">
      <li><Share size={16} aria-hidden />{t(L, "pushIos1")}</li>
      <li><SquarePlus size={16} aria-hidden />{t(L, "pushIos2")}</li>
      <li><BellRing size={16} aria-hidden />{t(L, "pushIos3")}</li>
    </ol>
  );

  if (variant === "banner") {
    // На «Задачах» показываем только тем, кто ещё не включил и не скрыл предложение.
    if (hidden || state === "loading" || state === "on" || state === "unsupported" || state === "denied") return null;
    return (
      <section className="card push-banner" aria-label={t(L, "pushTitle")}>
        <button type="button" className="push-x" aria-label={t(L, "pushLater")}
          onClick={() => { localStorage.setItem(HIDE_KEY, "1"); setHidden(true); }}>
          <X size={18} aria-hidden />
        </button>
        <span className="push-ico" aria-hidden><BellRing size={22} /></span>
        <div className="push-txt">
          <b>{t(L, "pushBannerTitle")}</b>
          <span>{t(L, "pushBannerText")}</span>
          {state === "ios" && iosHelp}
          {msg && <span className="msg err">{msg}</span>}
        </div>
        {state === "off" && (
          <button type="button" className="btn small" onClick={enable} disabled={busy}>
            {busy ? <span className="spin" aria-hidden /> : <BellRing size={16} aria-hidden />}{t(L, "pushEnable")}
          </button>
        )}
      </section>
    );
  }

  return (
    <section className="card push-card">
      <div className="card-head">
        <h2><BellRing size={18} aria-hidden /> {t(L, "pushTitle")}</h2>
        {state === "on" && <span className="pill green dot">{t(L, "pushOn")}</span>}
      </div>
      <p className="hint" style={{ marginTop: -4 }}>{t(L, "pushHint")}</p>
      {state === "loading" ? null : state === "ios" ? (
        <>
          <p className="small"><b>{t(L, "pushIosTitle")}</b></p>
          {iosHelp}
        </>
      ) : state === "unsupported" ? (
        <p className="msg" style={{ background: "var(--bg)" }}>{t(L, "pushUnsupported")}</p>
      ) : state === "denied" ? (
        <p className="msg" style={{ background: "var(--bg)" }}><BellOff size={16} aria-hidden /> {t(L, "pushDenied")}</p>
      ) : state === "on" ? (
        <div className="row mt">
          <button type="button" className="btn ghost small" onClick={test} disabled={busy}><BellRing size={16} aria-hidden />{t(L, "pushTest")}</button>
          <button type="button" className="btn danger small" onClick={disable} disabled={busy}>{t(L, "pushDisable")}</button>
        </div>
      ) : (
        <button type="button" className="btn mt" onClick={enable} disabled={busy}>
          {busy ? <span className="spin" aria-hidden /> : <BellRing size={17} aria-hidden />}{t(L, "pushEnable")}
        </button>
      )}
      {msg && <p className="msg ok" role="status">{msg}</p>}
    </section>
  );
}

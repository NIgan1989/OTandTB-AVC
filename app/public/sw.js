// Сервис-воркер платформы: принимает пуш-уведомления и открывает нужную страницу по нажатию.
// Страницы не кэшируются: данные по безопасности всегда берутся с сервера.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const ICON = "/icon-192.png";

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: e.data ? e.data.text() : "" }; }
  const title = d.title || "ТБ и ОТ";
  e.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body: d.body || "",
      tag: d.tag || undefined,
      renotify: !!d.tag,
      icon: ICON,
      badge: ICON,
      data: { url: d.url || "/", ...(d.data || {}) },
      actions: Array.isArray(d.actions) ? d.actions.slice(0, 2) : [],
    });
    // Число на иконке приложения, где оно поддерживается.
    if (self.navigator.setAppBadge) {
      const n = (await self.registration.getNotifications()).length;
      self.navigator.setAppBadge(n).catch(() => {});
    }
  })());
});

async function openUrl(url) {
  const target = new URL(url, self.location.origin).href;
  const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const w of wins) {
    if (new URL(w.url).origin === self.location.origin) {
      await w.focus();
      return w.navigate ? w.navigate(target) : undefined;
    }
  }
  return self.clients.openWindow(target);
}

self.addEventListener("notificationclick", (e) => {
  const n = e.notification;
  const d = n.data || {};
  n.close();
  if (self.navigator.clearAppBadge) self.navigator.clearAppBadge().catch(() => {});
  if (e.action === "quick" && d.quickOrg) {
    e.waitUntil((async () => {
      try {
        const r = await fetch("/api/attendance/quick", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ org: d.quickOrg }),
        });
        const j = await r.json();
        if (!r.ok || !j.ok) return openUrl(d.url);
        await self.registration.showNotification(j.title, { body: j.body || "", tag: "attendance-done", icon: ICON, badge: ICON, data: { url: "/calendar" } });
      } catch {
        return openUrl(d.url);
      }
    })());
    return;
  }
  e.waitUntil(openUrl(d.url || "/"));
});

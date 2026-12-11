// Проверка уведомлений в Telegram на поддельном сервере Telegram.
// Запуск: приложение на BASE с чистой DATA_DIR, INSECURE_COOKIES=1 и переменными
//   TELEGRAM_BOT_TOKEN=test TELEGRAM_API_BASE=http://localhost:3201 TELEGRAM_BOT_USERNAME=avc_test_bot
//   TELEGRAM_WEBHOOK_SECRET=hook CRON_SECRET=cron APP_URL=http://localhost:3100
// затем `node test/telegram.cjs`.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs");

const BASE = process.env.BASE || "http://localhost:3100";
const PASS = process.env.SEED_PASSWORD || "demo12345";
const sent = [];

const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const method = req.url.split("/").pop();
    const data = body ? JSON.parse(body) : {};
    if (method === "sendMessage") sent.push(data);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true, result: method === "getMe" ? { username: "avc_test_bot" } : true }));
  });
});

const waitFor = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("timeout");
};

(async () => {
  await new Promise((r) => mock.listen(3201, r));
  const browser = await chromium.launch();
  const photo = path.join(require("node:os").tmpdir(), "tg-photo.png");
  async function session(login) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(BASE + "/login");
    await page.fill('input[name="login"]', login);
    await page.fill('input[name="password"]', PASS);
    await page.click("button.btn");
    await page.waitForURL(BASE + "/");
    if (!fs.existsSync(photo)) await page.screenshot({ path: photo });
    return page;
  }
  const hook = (body, secret = "hook") =>
    fetch(BASE + "/api/telegram", {
      method: "POST",
      headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
      body: JSON.stringify(body),
    });

  /** Привязка чата: кнопка в профиле уводит в t.me с кодом, «бот» получает /start с этим кодом. */
  async function link(page, chatId) {
    await page.goto(BASE + "/profile");
    let target = "";
    await page.route("https://t.me/**", (route) => {
      target = route.request().url();
      route.fulfill({ status: 200, body: "ok" });
    });
    await page.click("text=Подключить Telegram");
    await waitFor(() => target);
    const m = /^https:\/\/t\.me\/avc_test_bot\?start=([a-f0-9]{24})$/.exec(target);
    assert.ok(m, target);
    assert.equal((await hook({ message: { chat: { id: chatId, type: "private" }, text: "/start " + m[1] } })).status, 200);
    await waitFor(() => sent.find((s) => s.chat_id === String(chatId) && /Подключено/.test(s.text)));
    await page.goto(BASE + "/profile");
    await page.waitForSelector("text=Telegram подключён");
  }

  // Чужой запрос без секрета отклоняется
  assert.equal((await hook({ message: { chat: { id: 1, type: "private" }, text: "/start x" } }, "bad")).status, 403);
  assert.equal((await fetch(BASE + "/api/cron/overdue")).status, 403);

  const tb = await session("tb");
  const sub = await session("sub");
  const pto = await session("pto");
  await link(tb, 111);
  await link(sub, 222);
  await link(pto, 333);

  // Проверочное сообщение
  await tb.click("text=Прислать проверочное сообщение");
  await tb.waitForSelector("text=Сообщение отправлено");

  // ПТО сообщает о нарушении: уведомление уходит ТБ, а не подрядчику
  sent.length = 0;
  await pto.goto(BASE + "/items/new");
  await pto.locator('input[type="file"][accept="image/*"]:not([capture])').setInputFiles(photo);
  await pto.waitForSelector(".thumb img");
  await pto.selectOption('select[name="categoryId"]', { label: "Работы на высоте" });
  await pto.selectOption('select[name="targetOrgId"]', { label: "ТОО «ГидТек»" });
  await pto.fill('input[name="place"]', "Установка ЛК-6У");
  await pto.fill('textarea[name="description"]', "Нет ограждения проёма");
  await pto.click("button.btn.wide");
  await pto.waitForURL(/\/items\/\d+$/);
  const url = pto.url();
  const id = url.split("/").pop();
  const toTb = await waitFor(() => sent.find((s) => s.chat_id === "111"));
  assert.match(toTb.text, /нужно рассмотреть/);
  assert.match(toTb.text, new RegExp(`/items/${id}`));
  await new Promise((r) => setTimeout(r, 800));
  assert.equal(sent.filter((s) => s.chat_id !== "111").length, 0, "подрядчик и автор не получают сообщение о новом нарушении");

  // ТБ выдаёт предписание: уведомление получает подрядчик
  sent.length = 0;
  await tb.goto(url);
  await tb.locator(".chip", { hasText: "3 дн." }).click();
  await tb.locator("section", { hasText: "Выдать предписание" }).locator("button.btn.wide").first().click();
  await tb.waitForSelector("text=Выдано, ждёт ознакомления");
  const toSub = await waitFor(() => sent.find((s) => s.chat_id === "222"));
  assert.match(toSub.text, /Вам выдано предписание/);
  assert.match(toSub.text, /П-\d{4}-\d{4}/);
  assert.equal(sent.filter((s) => s.chat_id === "111").length, 0, "автор шага не получает сообщение о себе");

  // Отключение
  await sub.goto(BASE + "/profile");
  await sub.click("text=Отключить");
  await sub.waitForSelector("text=Подключить Telegram");

  // Напоминание о просрочке запускается по секрету (просроченных пока нет)
  const cron = await fetch(BASE + "/api/cron/overdue?force=1", { headers: { authorization: "Bearer cron" } });
  assert.equal(cron.status, 200);
  assert.deepEqual(await cron.json(), { sent: 0, failed: 0, items: 0 });

  await browser.close();
  mock.close();
  console.log("telegram ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

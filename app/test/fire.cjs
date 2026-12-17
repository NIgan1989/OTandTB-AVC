// Роль «Пожарная служба»: видит только заявки (всех организаций), не видит внутренние разделы,
// получает уведомление о новой заявке и её отмене. ТБ может открыть ей другой раздел в «Доступе к разделам».
// Запуск: как test/telegram.cjs (чистая DATA_DIR, SEED_DEMO=1, поддельный Telegram на :3201), затем `node test/fire.cjs`.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const http = require("node:http");

const BASE = process.env.BASE || "http://localhost:3100";
const PASS = process.env.SEED_PASSWORD || "demo12345";
const sent = [];
const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const method = req.url.split("/").pop();
    if (method === "sendMessage") sent.push(JSON.parse(body));
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true, result: method === "getMe" ? { username: "avc_test_bot" } : true }));
  });
});
const waitFor = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error("timeout");
};

(async () => {
  await new Promise((r) => mock.listen(3201, r));
  const browser = await chromium.launch();
  async function session(login, home = "/", viewport = { width: 1280, height: 900 }) {
    const page = await (await browser.newContext({ viewport })).newPage();
    await page.goto(BASE + "/login");
    await page.fill('input[name="login"]', login);
    await page.fill('input[name="password"]', PASS);
    await page.click("button.btn");
    await page.waitForURL(BASE + home);
    return page;
  }
  const hook = (body) => fetch(BASE + "/api/telegram", {
    method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "hook" }, body: JSON.stringify(body),
  });

  // Вход: стартовая страница пожарной службы — «Заявки», в меню только «Заявки» и профиль, кнопки «Сообщить» нет
  const fire = await session("fire", "/hotworks");
  const nav = await fire.textContent(".side-nav");
  assert.match(nav, /Заявки/);
  assert.match(nav, /Новости/);
  assert.match(nav, /Календарь/);
  for (const hidden of ["Задачи", "Нарушения", "Сотрудники", "Наряды", "База инструкций", "Замечания"]) assert.doesNotMatch(nav, new RegExp(hidden));
  for (const url of ["/news", "/calendar"]) assert.equal((await fire.goto(BASE + url)).status(), 200, url);
  assert.equal(await fire.locator(".side-new").count(), 0);
  assert.equal(await fire.locator("text=Подать заявку").count(), 0);
  for (const url of ["/feedback", "/items", "/items/new", "/docs", "/workers", "/permits", "/briefings", "/ppe"]) {
    assert.equal((await fire.goto(BASE + url)).status(), 404, url);
  }
  await fire.goto(BASE + "/");
  await fire.waitForURL(BASE + "/hotworks");

  // Подключение Telegram у пожарной службы
  await fire.goto(BASE + "/profile");
  let target = "";
  await fire.route("https://t.me/**", (route) => { target = route.request().url(); route.fulfill({ status: 200, body: "ok" }); });
  await fire.click("text=Подключить Telegram");
  await waitFor(() => target);
  const code = /start=([a-f0-9]{24})$/.exec(target)[1];
  await hook({ message: { chat: { id: 777, type: "private" }, text: "/start " + code } });
  await waitFor(() => sent.find((s) => s.chat_id === "777"));

  // Подрядчик подаёт заявку — пожарная служба получает уведомление и видит её в сводке
  sent.length = 0;
  const sub = await session("sub");
  await sub.goto(BASE + "/hotworks?tab=new");
  await sub.fill('input[name="place"]', "Р-н УПВ, а/д № 15");
  await sub.fill('input[name="responsible"]', "Исайкин");
  await sub.locator("form", { has: sub.locator('input[name="place"]') }).locator("button.btn.wide").click();
  await sub.waitForSelector(".hw-card:has-text('Исайкин')");
  const msg = await waitFor(() => sent.find((s) => s.chat_id === "777" && /Новая заявка/.test(s.text)));
  assert.match(msg.text, /Огневые работы.*Р-н УПВ, а\/д № 15.*ТОО «ГидТек».*Исайкин/s);
  await fire.goto(BASE + "/hotworks");
  await fire.waitForSelector(".hw-card:has-text('Исайкин')");
  assert.equal(await fire.locator(".hw-cancel").count(), 0);

  // Отмена заявки тоже доходит
  await sub.goto(BASE + "/hotworks");
  await sub.locator(".hw-card .hw-cancel").click();
  await waitFor(() => sent.find((s) => s.chat_id === "777" && /Заявка отменена/.test(s.text)));

  // ТБ открывает пожарной службе «Базу инструкций» через «Доступ к разделам»: в таблице ролей есть пожарная служба
  const tb = await session("tb");
  await tb.goto(BASE + "/access?tab=roles");
  assert.match(await tb.textContent("main"), /Пожарная служба/);
  assert.match(await tb.textContent("main"), /Нарушения видит/);

  // ТБ настраивает видимость нарушений для организации: выбор сохраняется и показывается снова
  await tb.goto(BASE + "/access");
  await tb.locator("a.acc-row", { hasText: "Гара" }).click();
  await tb.waitForSelector(".acc-scope");
  await tb.locator('.acc-scope label', { hasText: "Все на заводе" }).click();
  await tb.locator("button.btn.submit").click();
  await tb.waitForSelector("text=Сохранено");
  await tb.reload();
  assert.equal(await tb.locator('.acc-scope input[value="ALL"]').isChecked(), true);

  // Регистрация с ролью пожарной службы: до выдачи роли лишних разделов не видно
  const reg = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await reg.goto(BASE + "/register");
  const garaOpt = await reg.locator("select[name=orgId] option", { hasText: "Гара" }).getAttribute("value");
  await reg.selectOption("select[name=orgId]", garaOpt);
  await reg.selectOption("select[name=role]", "FIRE");
  await reg.fill('input[name="name"]', "Сериков Ерлан");
  await reg.fill('input[name="email"]', "erlan.fire@example.com");
  const phone = reg.locator('input[name="phone"]');
  if (await phone.count()) await phone.fill("+7 701 000 00 00");
  const pos = reg.locator('input[name="position"]');
  if (await pos.count()) await pos.fill("Пожарный");
  await reg.fill('input[name="password"]', "fire12345");
  await reg.fill('input[name="password2"]', "fire12345");
  await reg.check("input[name=agree]");
  await reg.click("button.btn");
  await reg.waitForURL(/\/profile|\/$/);
  const regNav = await reg.textContent(".side-nav");
  for (const hidden of ["Задачи", "Нарушения", "Календарь", "Новости", "База инструкций"]) assert.doesNotMatch(regNav, new RegExp(hidden));
  assert.equal((await reg.goto(BASE + "/items")).status(), 404);

  await browser.close();
  mock.close();
  console.log("fire ok");
})().catch((e) => { console.error(e); process.exit(1); });

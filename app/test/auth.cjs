// Проверка регистрации (вход сразу), входа по почте и выхода.
// Запуск: собрать приложение, поднять его на BASE (по умолчанию http://localhost:3100)
// с чистой папкой DATA_DIR, INSECURE_COOKIES=1 и без SEED_DEMO, затем `node test/auth.cjs`.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const BASE = process.env.BASE || "http://localhost:3100";
const PASS = process.env.SEED_PASSWORD || "demo12345";
const SHOTS = process.env.SHOTS || "/tmp/ot-shots/auth";

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const page = async (viewport = { width: 390, height: 844 }) => (await browser.newContext({ viewport })).newPage();
  const login = async (p, email, password) => {
    await p.goto(BASE + "/login");
    await p.fill('input[name="login"]', email);
    await p.fill('input[name="password"]', password);
    await p.locator("button.btn.wide").click();
  };
  const register = async (p, data) => {
    await p.goto(BASE + "/register");
    await p.fill('input[name="name"]', data.name);
    await p.fill('input[name="position"]', data.position);
    await p.selectOption('select[name="orgId"]', { label: data.org });
    await p.selectOption('select[name="role"]', { label: data.role });
    await p.fill('input[name="email"]', data.email);
    await p.fill('input[name="phone"]', "+7 701 123 45 67");
    await p.fill('input[name="password"]', data.password);
    await p.fill('input[name="password2"]', data.password2 ?? data.password);
    await p.check('input[name="agree"]');
    await p.locator("button.btn.wide").click();
  };

  // Демо-учётных записей нет.
  const anon = await page();
  await login(anon, "tb", PASS);
  await anon.waitForSelector(".msg.err");

  // Регистрация: проверка совпадения паролей, затем заявка.
  const reg = await page();
  await reg.goto(BASE + "/register");
  await reg.screenshot({ path: path.join(SHOTS, "1-register.png"), fullPage: true });
  await register(reg, { name: "Иванов Пётр", position: "Мастер", org: "ТОО «ГидТек» · субподрядчик", role: "ТБ подрядчика", email: "Petr@Example.kz", password: "secret123", password2: "secret124" });
  await reg.waitForSelector(".msg.err:has-text('не совпадают')");
  await reg.fill('input[name="password2"]', "secret123");
  await reg.locator("button.btn.wide").click();
  // Регистрация сразу открывает систему.
  await reg.waitForURL(BASE + "/");
  await reg.screenshot({ path: path.join(SHOTS, "2-home.png"), fullPage: true });

  // Почта из списка администраторов сразу получает роль администратора.
  const adm = await page();
  await register(adm, { name: "Граков Андрей", position: "Руководитель", org: "ТОО «AVC Group»", role: "Сотрудник", email: "andrei.grakov@avc.kz", password: "admin1234" });
  await adm.waitForURL(BASE + "/");
  await adm.goto(BASE + "/lists?tab=users");
  assert.equal(await adm.locator("h1").first().textContent(), "Справочники");
  assert.ok(await adm.locator("td", { hasText: "petr@example.kz" }).count());

  // Вход по почте в любом регистре.
  const again = await page();
  await login(again, "PETR@example.kz", "secret123");
  await again.waitForURL(BASE + "/");

  // Выход через профиль.
  await reg.goto(BASE + "/profile");
  await reg.screenshot({ path: path.join(SHOTS, "4-profile.png"), fullPage: true });
  await reg.locator(".signout button", { hasText: "Выйти" }).first().click();
  await reg.waitForURL(/\/login\?out=1/);
  await reg.goto(BASE + "/");
  await reg.waitForURL(/\/login/);

  // Выход на всех устройствах завершает сессию и во втором браузере.
  const second = await page();
  await login(second, "andrei.grakov@avc.kz", "admin1234");
  await second.waitForURL(BASE + "/");
  await adm.goto(BASE + "/profile");
  await adm.locator("button", { hasText: "Выйти на всех устройствах" }).click();
  await adm.waitForURL(/out=all/);
  await adm.screenshot({ path: path.join(SHOTS, "5-signed-out.png"), fullPage: true });
  await second.goto(BASE + "/profile");
  await second.waitForURL(/\/login/);

  await browser.close();
  console.log("auth: ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

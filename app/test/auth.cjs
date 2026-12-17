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
  // До проверки инженером ТБ виден только профиль с запрошенной ролью; разделы закрыты.
  await reg.waitForURL(BASE + "/profile");
  await reg.waitForSelector(".banner-link:has-text('ТБ подрядчика')");
  assert.equal((await reg.goto(BASE + "/items")).status(), 404);
  assert.equal((await reg.goto(BASE + "/calendar")).status(), 404);
  await reg.screenshot({ path: path.join(SHOTS, "2-home.png"), fullPage: true });
  assert.equal((await reg.goto(BASE + "/lists")).status(), 404);

  // Почта из списка администраторов сразу получает роль администратора.
  const adm = await page({ width: 1280, height: 900 });
  await register(adm, { name: "Граков Андрей", position: "Руководитель", org: "ТОО «AVC Group»", role: "Сотрудник", email: "andrei.grakov@avc.kz", password: "admin1234" });
  await adm.waitForURL(BASE + "/");

  // Инженер ТБ регистрируется, администратор выдаёт ему роль.
  const tbp = await page({ width: 1280, height: 900 });
  await register(tbp, { name: "Сейтов Арман", position: "Инженер ТБ", org: "ТОО «AVC Production»", role: "Инженер ТБ", email: "arman@example.kz", password: "secret123" });
  await tbp.waitForURL(BASE + "/profile");
  assert.equal((await tbp.goto(BASE + "/lists")).status(), 404);
  await adm.goto(BASE + "/");
  await adm.waitForSelector(".banner-link:has-text('2')");
  await adm.goto(BASE + "/lists?tab=users");
  await adm.screenshot({ path: path.join(SHOTS, "3-requests.png"), fullPage: true });
  const tbReq = adm.locator(".signups li.signup", { hasText: "Сейтов" });
  await tbReq.locator("button", { hasText: "Выдать роль" }).click();
  await adm.waitForFunction(() => document.querySelectorAll(".signups li.signup").length === 1);

  // Новый инженер ТБ сам выдаёт роль работнику подрядчика своей компании.
  await tbp.goto(BASE + "/lists?tab=users");
  const petrReq = tbp.locator(".signups li.signup", { hasText: "Иванов" });
  assert.match(await petrReq.textContent(), /ТБ подрядчика/);
  await petrReq.locator("button", { hasText: "Выдать роль" }).click();
  await tbp.waitForSelector(".signups", { state: "detached" });
  // После выдачи роли разделы открываются
  assert.equal((await reg.goto(BASE + "/items")).status(), 200);
  await reg.goto(BASE + "/profile");
  assert.match(await reg.locator(".profile-head").textContent(), /ТБ подрядчика/);

  // Изменить роль можно и в общем списке; администратора ТБ поменять не может.
  const row = tbp.locator("tr", { hasText: "petr@example.kz" });
  await row.locator('select[name="role"]').selectOption({ label: "Руководитель подрядчика" });
  await tbp.waitForSelector(".toast");
  await reg.goto(BASE + "/profile");
  assert.match(await reg.locator(".profile-head").textContent(), /Руководитель подрядчика/);
  assert.equal(await tbp.locator("tr", { hasText: "andrei.grakov@avc.kz" }).locator('select[name="role"]').count(), 0);
  assert.equal(await tbp.locator("tr", { hasText: "andrei.grakov@avc.kz" }).locator("button.icon-btn.danger").count(), 0);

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

  // Удаление пользователя крестиком: окно с подтверждением, строка пропадает, вход закрыт, почта свободна.
  await tbp.goto(BASE + "/lists?tab=users");
  await tbp.locator("tr", { hasText: "petr@example.kz" }).locator("button.icon-btn.danger").click();
  const delDlg = tbp.locator("dialog[open]");
  assert.match(await delDlg.locator('input[name="title"]').inputValue(), /petr@example\.kz/);
  await delDlg.locator("button.btn.danger").click();
  await tbp.waitForFunction(() => !document.querySelector("dialog[open]"));
  await tbp.locator("tr", { hasText: "petr@example.kz" }).waitFor({ state: "detached" });
  await again.goto(BASE + "/");
  await again.waitForURL(/\/login/);

  await browser.close();
  console.log("auth: ok");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

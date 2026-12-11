import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";

// База данных PostgreSQL. Если задан DATABASE_URL, используется он (сервер или облако).
// Если нет, поднимается встроенная база в папке DATA_DIR, чтобы запуск на компьютере не требовал настройки.

export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");

export type Row = Record<string, unknown>;
/** Запрос с параметрами через знак вопроса. Возвращает строки результата. */
export type Q = <T = Row>(sql: string, params?: unknown[]) => Promise<T[]>;

interface Driver {
  query: Q;
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
}

/** Знаки вопроса в тексте запроса превращаются в $1, $2 и так далее. */
const numbered = (sql: string) => {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
};

async function pgDriver(url: string): Promise<Driver> {
  const { Pool } = await import("pg");
  const local = /localhost|127\.0\.0\.1/.test(url);
  // Режим шифрования задаётся ниже, поэтому параметр sslmode из адреса убирается, чтобы они не спорили.
  const u = new URL(url);
  u.searchParams.delete("sslmode");
  const pool = new Pool({ connectionString: u.toString(), max: 3, ssl: local ? undefined : { rejectUnauthorized: false } });
  return {
    query: async (sql, params = []) => (await pool.query(numbered(sql), params)).rows,
    tx: async (fn) => {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const out = await fn(async (sql, params = []) => (await c.query(numbered(sql), params)).rows);
        await c.query("COMMIT");
        return out;
      } catch (e) {
        await c.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        c.release();
      }
    },
  };
}

async function embeddedDriver(): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  fs.mkdirSync(DATA_DIR, { recursive: true });
  // Первая пробная версия хранила данные в файле app.db. Они не переносятся автоматически.
  if (fs.existsSync(path.join(DATA_DIR, "app.db")) && !fs.existsSync(path.join(DATA_DIR, "pg"))) {
    console.warn(
      `[db] В папке ${DATA_DIR} найден файл app.db от прежней версии. Его данные в новую базу не переносятся: ` +
        "приложение начинает с чистой базы, файл app.db остаётся на месте."
    );
  }
  const db = new PGlite(path.join(DATA_DIR, "pg"));
  await db.waitReady;
  return {
    query: async (sql, params = []) => (await db.query(numbered(sql), params)).rows as never,
    tx: (fn) =>
      db.transaction((t) => fn(async (sql, params = []) => (await t.query(numbered(sql), params)).rows as never)) as never,
  };
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS org (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('GROUP_COMPANY','SUBCONTRACTOR','PARTNER')),
  parent_id INTEGER REFERENCES org(id),
  note TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  login TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL,
  org_id INTEGER NOT NULL REFERENCES org(id),
  lang TEXT NOT NULL DEFAULT 'ru',
  group_wide INTEGER NOT NULL DEFAULT 0,
  signature TEXT,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS category (
  id SERIAL PRIMARY KEY,
  name_ru TEXT NOT NULL,
  name_kk TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS item (
  id SERIAL PRIMARY KEY,
  number TEXT,
  status TEXT NOT NULL,
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  company_id INTEGER NOT NULL REFERENCES org(id),
  target_org_id INTEGER NOT NULL REFERENCES org(id),
  category_id INTEGER NOT NULL REFERENCES category(id),
  place TEXT NOT NULL,
  description TEXT NOT NULL,
  basis TEXT NOT NULL DEFAULT '',
  measures TEXT NOT NULL DEFAULT '',
  due TEXT,
  immediate INTEGER NOT NULL DEFAULT 0,
  stop_work INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  issued_at TEXT,
  issued_by INTEGER REFERENCES users(id),
  closed_at TEXT
);
CREATE TABLE IF NOT EXISTS photo (
  id TEXT PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES item(id),
  kind TEXT NOT NULL CHECK (kind IN ('BEFORE','AFTER')),
  mime TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS event (
  id SERIAL PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES item(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  signature TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS briefing (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('INTRO','PRIMARY','REPEAT','UNSCHEDULED','TARGET')),
  status TEXT NOT NULL DEFAULT 'OPEN',
  org_id INTEGER NOT NULL REFERENCES org(id),
  company_id INTEGER NOT NULL REFERENCES org(id),
  conductor_id INTEGER NOT NULL REFERENCES users(id),
  topic TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  place TEXT NOT NULL DEFAULT '',
  held_on TEXT NOT NULL,
  created_at TEXT NOT NULL,
  closed_at TEXT,
  conductor_signature TEXT
);
CREATE TABLE IF NOT EXISTS briefing_attendee (
  id SERIAL PRIMARY KEY,
  briefing_id INTEGER NOT NULL REFERENCES briefing(id),
  full_name TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL,
  signed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ppe (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES org(id),
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'шт',
  min_qty INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS ppe_move (
  id SERIAL PRIMARY KEY,
  ppe_id INTEGER NOT NULL REFERENCES ppe(id),
  kind TEXT NOT NULL CHECK (kind IN ('IN','OUT')),
  qty INTEGER NOT NULL CHECK (qty > 0),
  recipient_name TEXT NOT NULL DEFAULT '',
  recipient_position TEXT NOT NULL DEFAULT '',
  signature TEXT,
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ppe_org ON ppe(org_id);
CREATE INDEX IF NOT EXISTS ppe_move_ppe ON ppe_move(ppe_id);
CREATE TABLE IF NOT EXISTS upload (
  id TEXT PRIMARY KEY,
  data BYTEA NOT NULL
);
CREATE TABLE IF NOT EXISTS setting (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS act (
  id SERIAL PRIMARY KEY,
  item_id INTEGER NOT NULL UNIQUE REFERENCES item(id),
  author_id INTEGER NOT NULL REFERENCES users(id),
  act_date TEXT NOT NULL,
  act_time TEXT NOT NULL,
  violator TEXT NOT NULL,
  body TEXT NOT NULL,
  explanation TEXT NOT NULL DEFAULT '',
  author_signature TEXT NOT NULL,
  violator_signature TEXT,
  violator_signed_at TEXT,
  rep_name TEXT NOT NULL DEFAULT '',
  rep_signature TEXT,
  rep_signed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS hotwork (
  id SERIAL PRIMARY KEY,
  work_date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('FIRE','GAS')),
  org_id INTEGER NOT NULL REFERENCES org(id),
  company_id INTEGER NOT NULL REFERENCES org(id),
  place TEXT NOT NULL,
  time_from TEXT NOT NULL,
  responsible TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  cancelled INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS hotwork_date ON hotwork(work_date);
-- Наряды-допуски по шаблону компании. Номер и участники (выдающий, допускающий, ответственный руководитель,
-- производитель работ) хранятся один раз и подставляются во все пункты бланка. Тексты пунктов 2 и 5 в data (JSON).
CREATE TABLE IF NOT EXISTS permit (
  id SERIAL PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('REPAIR','GAS')),
  number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','OPEN','CLOSED','CANCELLED')),
  org_id INTEGER NOT NULL REFERENCES org(id),
  company_id INTEGER NOT NULL REFERENCES org(id),
  producer_name TEXT NOT NULL,
  producer_info TEXT NOT NULL DEFAULT '',
  admitter_name TEXT NOT NULL,
  admitter_position TEXT NOT NULL DEFAULT '',
  manager_name TEXT NOT NULL,
  manager_position TEXT NOT NULL DEFAULT '',
  issuer_name TEXT NOT NULL,
  issuer_position TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL DEFAULT '{}',
  scheme_id TEXT,
  scheme_mime TEXT,
  started_at TEXT,
  finished_at TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  opened_at TEXT,
  closed_at TEXT,
  cancelled_at TEXT
);
CREATE INDEX IF NOT EXISTS permit_org ON permit(org_id);
CREATE INDEX IF NOT EXISTS permit_company ON permit(company_id);
CREATE TABLE IF NOT EXISTS permit_sign (
  id SERIAL PRIMARY KEY,
  permit_id INTEGER NOT NULL REFERENCES permit(id),
  step TEXT NOT NULL,
  full_name TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id),
  signed_at TEXT NOT NULL,
  UNIQUE (permit_id, step)
);
CREATE TABLE IF NOT EXISTS permit_member (
  id SERIAL PRIMARY KEY,
  permit_id INTEGER NOT NULL REFERENCES permit(id),
  work_at TEXT NOT NULL,
  full_name TEXT NOT NULL,
  profession TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL,
  admitter_signature TEXT NOT NULL,
  signed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS permit_member_permit ON permit_member(permit_id);
CREATE TABLE IF NOT EXISTS permit_shift (
  id SERIAL PRIMARY KEY,
  permit_id INTEGER NOT NULL REFERENCES permit(id),
  shift_at TEXT NOT NULL,
  out_name TEXT NOT NULL,
  out_signature TEXT NOT NULL,
  crew INTEGER NOT NULL,
  in_name TEXT NOT NULL,
  in_signature TEXT NOT NULL,
  admit_name TEXT NOT NULL,
  admit_signature TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS permit_shift_permit ON permit_shift(permit_id);
ALTER TABLE briefing ADD COLUMN IF NOT EXISTS video_id TEXT;
ALTER TABLE briefing ADD COLUMN IF NOT EXISTS video_mime TEXT;
ALTER TABLE briefing ADD COLUMN IF NOT EXISTS video_url TEXT;
CREATE INDEX IF NOT EXISTS briefing_org ON briefing(org_id);
CREATE INDEX IF NOT EXISTS attendee_briefing ON briefing_attendee(briefing_id);
CREATE INDEX IF NOT EXISTS item_company ON item(company_id);
CREATE INDEX IF NOT EXISTS item_target ON item(target_org_id);
CREATE INDEX IF NOT EXISTS event_item ON event(item_id);
CREATE INDEX IF NOT EXISTS photo_item ON photo(item_id);
`;

// Категории по структуре нарушений заказчика за III квартал 2026 года.
const CATEGORIES: [string, string][] = [
  ["Работы на высоте", "Биіктіктегі жұмыстар"],
  ["Санитарные нормы и бытовые условия", "Санитарлық нормалар және тұрмыстық жағдайлар"],
  ["Пожарная безопасность", "Өрт қауіпсіздігі"],
  ["Транспорт и спецтехника", "Көлік және арнайы техника"],
  ["Промышленная безопасность", "Өнеркәсіптік қауіпсіздік"],
  ["Разрешительные документы", "Рұқсат беру құжаттары"],
  ["Организация рабочего места", "Жұмыс орнын ұйымдастыру"],
  ["Электробезопасность", "Электр қауіпсіздігі"],
  ["Средства индивидуальной защиты", "Жеке қорғаныс құралдары"],
  ["Инструмент и приспособления", "Құрал-саймандар мен айлабұйымдар"],
  ["Газоопасные работы", "Газ қаупі бар жұмыстар"],
];

async function seed(q: Q) {
  const org = async (name: string, kind: string, parent: number | null, note = "") =>
    (await q<{ id: number }>("INSERT INTO org (name, kind, parent_id, note) VALUES (?,?,?,?) RETURNING id", [name, kind, parent, note]))[0].id;
  const avc = await org("ТОО «AVC Production»", "GROUP_COMPANY", null);
  await org("ТОО «ЭОН Энерго»", "GROUP_COMPANY", null);
  await org("ТОО «VC Services»", "GROUP_COMPANY", null);
  await org("ТОО «AVC Group»", "GROUP_COMPANY", null);
  const fd = await org("ТОО «First Delivery»", "GROUP_COMPANY", null, "Спецтехника для субподрядчиков");
  const gidtek = await org("ТОО «ГидТек»", "SUBCONTRACTOR", avc);
  await org("ИП «Гара»", "PARTNER", avc, "Развозка персонала");

  for (const c of CATEGORIES) await q("INSERT INTO category (name_ru, name_kk) VALUES (?,?)", c);

  // Учётные записи для первого входа. Пароль задаётся переменной SEED_PASSWORD
  // и должен быть сменён в профиле после входа.
  const hash = bcrypt.hashSync(process.env.SEED_PASSWORD || "demo12345", 10);
  const user = (login: string, name: string, position: string, role: string, orgId: number, wide = 0) =>
    q("INSERT INTO users (login, password_hash, name, position, role, org_id, group_wide) VALUES (?,?,?,?,?,?,?)", [
      login, hash, name, position, role, orgId, wide,
    ]);
  await user("admin", "Администратор", "Администратор платформы", "ADMIN", avc, 1);
  if (process.env.SEED_DEMO !== "0") {
    await user("tb", "Инженер ТБ (пример)", "Инженер по ТБ и ОТ", "TB", avc);
    await user("ruk", "Руководитель (пример)", "Руководитель проекта", "MANAGER", avc);
    await user("master", "Линейный руководитель (пример)", "Мастер участка", "LINE", avc);
    await user("pto", "Инженер ПТО (пример)", "Инженер ПТО", "STAFF", avc);
    await user("sub", "Руководитель подрядчика (пример)", "Начальник участка", "SUB_MANAGER", gidtek);
    await user("submaster", "Линейный руководитель подрядчика (пример)", "Мастер", "LINE", gidtek);
    await user("subtb", "ТБ подрядчика (пример)", "Ответственный по ТБ", "SUB_TB", gidtek);
    await user("mech", "Механик (пример)", "Механик", "MECHANIC", fd);
  }
}

/**
 * В уже созданной демо-базе добавляет пример линейного руководителя подрядчика, если его ещё нет.
 * Если примеры учётных записей отключены администратором, новая запись не создаётся.
 */
async function addDemoLineManager(q: Q) {
  if (process.env.SEED_DEMO === "0") return;
  const [demo] = await q<{ org_id: number; password_hash: string }>(
    "SELECT org_id, password_hash FROM users WHERE login = 'sub' AND name LIKE '%(пример)' AND active = 1"
  );
  if (!demo) return;
  await q(
    `INSERT INTO users (login, password_hash, name, position, role, org_id, group_wide)
     VALUES ('submaster', ?, 'Линейный руководитель подрядчика (пример)', 'Мастер', 'LINE', ?, 0)
     ON CONFLICT (login) DO NOTHING`,
    [demo.password_hash, demo.org_id]
  );
}

const g = globalThis as unknown as { __otDb?: Promise<Driver> };

async function open(): Promise<Driver> {
  // POSTGRES_URL задают готовые подключения баз в облаке, DATABASE_URL имеет приоритет.
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  const d = url ? await pgDriver(url) : await embeddedDriver();
  await d.tx(async (q) => {
    // Блокировка, чтобы два одновременных запуска не создали таблицы и первые записи дважды.
    await q("SELECT pg_advisory_xact_lock(7302)");
    for (const stmt of SCHEMA.split(";").map((x) => x.trim()).filter(Boolean)) await q(stmt);
    const [{ n }] = await q<{ n: number }>("SELECT COUNT(*)::int AS n FROM org");
    if (n === 0) await seed(q);
    else await addDemoLineManager(q);
  });
  return d;
}

function driver(): Promise<Driver> {
  if (!g.__otDb) {
    g.__otDb = open().catch((e) => {
      g.__otDb = undefined;
      throw e;
    });
  }
  return g.__otDb;
}

export const q: Q = async (sql, params) => (await driver()).query(sql, params);
export const tx = async <T>(fn: (q: Q) => Promise<T>): Promise<T> => (await driver()).tx(fn);

/** Текущее время и дата по времени Казахстана (UTC+5). */
export function nowKz(): string {
  return new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
}
export function todayKz(): string {
  return nowKz().slice(0, 10);
}

export async function getSetting(key: string, fallback: string): Promise<string> {
  const r = await q<{ value: string }>("SELECT value FROM setting WHERE key = ?", [key]);
  return r[0]?.value ?? fallback;
}
export async function setSetting(key: string, value: string) {
  await q("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, value]);
}
/** Через сколько месяцев нужен следующий повторный инструктаж. Настраивается в справочниках. */
export async function repeatMonths(): Promise<number> {
  const n = Number(await getSetting("briefing_repeat_months", "6"));
  return n >= 1 && n <= 36 ? n : 6;
}

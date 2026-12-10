import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS org (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('GROUP_COMPANY','SUBCONTRACTOR','PARTNER')),
  parent_id INTEGER REFERENCES org(id),
  note TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS user (
  id INTEGER PRIMARY KEY,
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
  id INTEGER PRIMARY KEY,
  name_ru TEXT NOT NULL,
  name_kk TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS item (
  id INTEGER PRIMARY KEY,
  number TEXT,
  status TEXT NOT NULL,
  reporter_id INTEGER NOT NULL REFERENCES user(id),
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
  issued_by INTEGER REFERENCES user(id),
  closed_at TEXT
);
CREATE TABLE IF NOT EXISTS photo (
  id TEXT PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES item(id),
  kind TEXT NOT NULL CHECK (kind IN ('BEFORE','AFTER')),
  mime TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS event (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES item(id),
  user_id INTEGER NOT NULL REFERENCES user(id),
  type TEXT NOT NULL,
  comment TEXT NOT NULL DEFAULT '',
  signature TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS briefing (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('INTRO','PRIMARY','REPEAT','UNSCHEDULED','TARGET')),
  status TEXT NOT NULL DEFAULT 'OPEN',
  org_id INTEGER NOT NULL REFERENCES org(id),
  company_id INTEGER NOT NULL REFERENCES org(id),
  conductor_id INTEGER NOT NULL REFERENCES user(id),
  topic TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  place TEXT NOT NULL DEFAULT '',
  held_on TEXT NOT NULL,
  created_at TEXT NOT NULL,
  closed_at TEXT,
  conductor_signature TEXT
);
CREATE TABLE IF NOT EXISTS briefing_attendee (
  id INTEGER PRIMARY KEY,
  briefing_id INTEGER NOT NULL REFERENCES briefing(id),
  full_name TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL,
  signed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ppe (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES org(id),
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'шт',
  min_qty INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS ppe_move (
  id INTEGER PRIMARY KEY,
  ppe_id INTEGER NOT NULL REFERENCES ppe(id),
  kind TEXT NOT NULL CHECK (kind IN ('IN','OUT')),
  qty INTEGER NOT NULL CHECK (qty > 0),
  recipient_name TEXT NOT NULL DEFAULT '',
  recipient_position TEXT NOT NULL DEFAULT '',
  signature TEXT,
  note TEXT NOT NULL DEFAULT '',
  user_id INTEGER NOT NULL REFERENCES user(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ppe_org ON ppe(org_id);
CREATE INDEX IF NOT EXISTS ppe_move_ppe ON ppe_move(ppe_id);
CREATE TABLE IF NOT EXISTS setting (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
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

function seed(db: Database.Database) {
  const org = db.prepare("INSERT INTO org (name, kind, parent_id, note) VALUES (?,?,?,?)");
  const avc = org.run("ТОО «AVC Production»", "GROUP_COMPANY", null, "").lastInsertRowid;
  org.run("ТОО «ЭОН Энерго»", "GROUP_COMPANY", null, "");
  org.run("ТОО «VC Services»", "GROUP_COMPANY", null, "");
  org.run("ТОО «AVC Group»", "GROUP_COMPANY", null, "");
  const fd = org.run("ТОО «First Delivery»", "GROUP_COMPANY", null, "Спецтехника для субподрядчиков").lastInsertRowid;
  const gidtek = org.run("ТОО «ГидТек»", "SUBCONTRACTOR", avc, "").lastInsertRowid;
  org.run("ИП «Гара»", "PARTNER", avc, "Развозка персонала").lastInsertRowid;

  const cat = db.prepare("INSERT INTO category (name_ru, name_kk) VALUES (?,?)");
  for (const c of CATEGORIES) cat.run(c[0], c[1]);

  // Учётные записи для первого входа. Пароль задаётся переменной SEED_PASSWORD
  // и должен быть сменён в профиле после входа.
  const hash = bcrypt.hashSync(process.env.SEED_PASSWORD || "demo12345", 10);
  const user = db.prepare(
    "INSERT INTO user (login, password_hash, name, position, role, org_id, group_wide) VALUES (?,?,?,?,?,?,?)"
  );
  user.run("admin", hash, "Администратор", "Администратор платформы", "ADMIN", avc, 1);
  if (process.env.SEED_DEMO !== "0") {
    user.run("tb", hash, "Инженер ТБ (пример)", "Инженер по ТБ и ОТ", "TB", avc, 0);
    user.run("ruk", hash, "Руководитель (пример)", "Руководитель проекта", "MANAGER", avc, 0);
    user.run("master", hash, "Линейный руководитель (пример)", "Мастер участка", "LINE", avc, 0);
    user.run("pto", hash, "Инженер ПТО (пример)", "Инженер ПТО", "STAFF", avc, 0);
    user.run("sub", hash, "Руководитель подрядчика (пример)", "Начальник участка", "SUB_MANAGER", gidtek, 0);
    user.run("subtb", hash, "ТБ подрядчика (пример)", "Ответственный по ТБ", "SUB_TB", gidtek, 0);
    user.run("mech", hash, "Механик (пример)", "Механик", "MECHANIC", fd, 0);
  }
}

const g = globalThis as unknown as { __otDb?: Database.Database };

export function getDb(): Database.Database {
  if (g.__otDb) return g.__otDb;
  fs.mkdirSync(path.join(DATA_DIR, "uploads"), { recursive: true });
  const db = new Database(path.join(DATA_DIR, "app.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  const n = db.prepare("SELECT COUNT(*) AS n FROM org").get() as { n: number };
  if (n.n === 0) db.transaction(seed)(db);
  g.__otDb = db;
  return db;
}

/** Текущее время и дата по времени Казахстана (UTC+5). */
export function nowKz(): string {
  return new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
}
export function todayKz(): string {
  return nowKz().slice(0, 10);
}

export function getSetting(key: string, fallback: string): string {
  const r = getDb().prepare("SELECT value FROM setting WHERE key = ?").get(key) as { value: string } | undefined;
  return r?.value ?? fallback;
}
export function setSetting(key: string, value: string) {
  getDb()
    .prepare("INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, value);
}
/** Через сколько месяцев нужен следующий повторный инструктаж. Настраивается в справочниках. */
export function repeatMonths(): number {
  const n = Number(getSetting("briefing_repeat_months", "6"));
  return n >= 1 && n <= 36 ? n : 6;
}

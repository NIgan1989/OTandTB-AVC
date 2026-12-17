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
  /** Несколько команд одним обращением к базе, без параметров. */
  exec(sql: string): Promise<void>;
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
    exec: async (sql) => {
      await pool.query(sql);
    },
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
    exec: async (sql) => {
      await db.exec(sql);
    },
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
  kind TEXT NOT NULL CHECK (kind IN ('IN','OUT','WRITEOFF','LEND','RETURN')),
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
CREATE TABLE IF NOT EXISTS permit_template (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  org_id INTEGER NOT NULL REFERENCES org(id),
  producer_name TEXT NOT NULL DEFAULT '',
  producer_info TEXT NOT NULL DEFAULT '',
  admitter_name TEXT NOT NULL DEFAULT '',
  admitter_position TEXT NOT NULL DEFAULT '',
  manager_name TEXT NOT NULL DEFAULT '',
  manager_position TEXT NOT NULL DEFAULT '',
  issuer_name TEXT NOT NULL DEFAULT '',
  issuer_position TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS permit_template_owner ON permit_template(owner_id);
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
-- Приложение к наряду-допуску (Приложение Д) для огневых и газоопасных работ: одна строка на запись любого из пяти пунктов.
CREATE TABLE IF NOT EXISTS permit_annex (
  id SERIAL PRIMARY KEY,
  permit_id INTEGER NOT NULL REFERENCES permit(id),
  kind TEXT NOT NULL CHECK (kind IN ('AIR','EXTEND','WARN','CONTROL','FIRE')),
  at TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  signature TEXT NOT NULL,
  signature2 TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS permit_annex_permit ON permit_annex(permit_id);
-- Файлы к наряду кроме схемы: матрица изоляции источников энергии и скан подписанного бумажного экземпляра.
CREATE TABLE IF NOT EXISTS permit_file (
  id TEXT PRIMARY KEY,
  permit_id INTEGER NOT NULL REFERENCES permit(id),
  kind TEXT NOT NULL CHECK (kind IN ('ISOLATION','SCAN')),
  mime TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS permit_file_permit ON permit_file(permit_id);
CREATE TABLE IF NOT EXISTS doc_section (
  id SERIAL PRIMARY KEY,
  name_ru TEXT NOT NULL,
  name_kk TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS doc (
  id SERIAL PRIMARY KEY,
  section_id INTEGER NOT NULL REFERENCES doc_section(id),
  code TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  issuer TEXT NOT NULL DEFAULT '',
  edition TEXT NOT NULL DEFAULT '',
  effective_on TEXT,
  review_on TEXT,
  summary TEXT NOT NULL DEFAULT '',
  link TEXT,
  file_id TEXT,
  file_mime TEXT,
  file_name TEXT,
  file_size INTEGER,
  archived INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS doc_version (
  id SERIAL PRIMARY KEY,
  doc_id INTEGER NOT NULL REFERENCES doc(id),
  edition TEXT NOT NULL DEFAULT '',
  effective_on TEXT,
  link TEXT,
  file_id TEXT,
  file_mime TEXT,
  file_name TEXT,
  file_size INTEGER,
  replaced_by INTEGER NOT NULL REFERENCES users(id),
  replaced_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS doc_section_idx ON doc(section_id);
CREATE INDEX IF NOT EXISTS doc_version_doc ON doc_version(doc_id);
ALTER TABLE doc ADD COLUMN IF NOT EXISTS body TEXT NOT NULL DEFAULT '';
ALTER TABLE doc ADD COLUMN IF NOT EXISTS text_state TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS doc_clause (
  id SERIAL PRIMARY KEY,
  doc_id INTEGER NOT NULL REFERENCES doc(id),
  pos INTEGER NOT NULL,
  num TEXT NOT NULL,
  text TEXT NOT NULL,
  heading INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS doc_clause_doc ON doc_clause(doc_id);
CREATE TABLE IF NOT EXISTS item_clause (
  id SERIAL PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES item(id),
  pos INTEGER NOT NULL,
  doc_id INTEGER NOT NULL REFERENCES doc(id),
  num TEXT NOT NULL,
  text TEXT NOT NULL,
  ref TEXT NOT NULL,
  doc_title TEXT NOT NULL,
  doc_edition TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS item_clause_item ON item_clause(item_id);
ALTER TABLE org ADD COLUMN IF NOT EXISTS project TEXT NOT NULL DEFAULT '';
ALTER TABLE briefing ADD COLUMN IF NOT EXISTS video_id TEXT;
ALTER TABLE briefing ADD COLUMN IF NOT EXISTS video_mime TEXT;
ALTER TABLE briefing ADD COLUMN IF NOT EXISTS video_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS tg_chat_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS tg_link_code TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS pending INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reg_note TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_ver INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS removed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS requested_role TEXT;
UPDATE users SET requested_role = CASE WHEN role = 'STAFF' THEN NULL ELSE role END, role = 'STAFF', active = 1, pending = 0 WHERE pending = 1;
CREATE TABLE IF NOT EXISTS feedback (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  page TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','IN_WORK','DONE','DECLINED')),
  reply TEXT NOT NULL DEFAULT '',
  pr_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS feedback_file (
  id TEXT PRIMARY KEY,
  feedback_id INTEGER NOT NULL REFERENCES feedback(id),
  mime TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_file_fb ON feedback_file(feedback_id);
CREATE TABLE IF NOT EXISTS news (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL DEFAULT 'NEWS' CHECK (kind IN ('NEWS','ALERT')),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  show_until TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS news_file (
  id TEXT PRIMARY KEY,
  news_id INTEGER NOT NULL REFERENCES news(id),
  mime TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS news_file_news ON news_file(news_id);
CREATE TABLE IF NOT EXISTS news_read (
  news_id INTEGER NOT NULL REFERENCES news(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (news_id, user_id)
);
CREATE TABLE IF NOT EXISTS cert_type (
  id SERIAL PRIMARY KEY,
  name_ru TEXT NOT NULL,
  name_kk TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK (kind IN ('MED','TRAINING','PERMIT')),
  months INTEGER NOT NULL DEFAULT 12,
  for_all INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS profession (
  id SERIAL PRIMARY KEY,
  name_ru TEXT NOT NULL,
  name_kk TEXT NOT NULL DEFAULT '',
  paramedic INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS profession_cert (
  profession_id INTEGER NOT NULL REFERENCES profession(id),
  cert_type_id INTEGER NOT NULL REFERENCES cert_type(id),
  PRIMARY KEY (profession_id, cert_type_id)
);
CREATE TABLE IF NOT EXISTS worker (
  id SERIAL PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES org(id),
  full_name TEXT NOT NULL,
  iin TEXT NOT NULL DEFAULT '',
  position TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS worker_profession (
  worker_id INTEGER NOT NULL REFERENCES worker(id),
  profession_id INTEGER NOT NULL REFERENCES profession(id),
  PRIMARY KEY (worker_id, profession_id)
);
CREATE TABLE IF NOT EXISTS worker_cert (
  id SERIAL PRIMARY KEY,
  worker_id INTEGER NOT NULL REFERENCES worker(id),
  cert_type_id INTEGER NOT NULL REFERENCES cert_type(id),
  number TEXT NOT NULL DEFAULT '',
  issued_on TEXT,
  valid_until TEXT,
  file_id TEXT,
  file_mime TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  removed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS korgau (
  id SERIAL PRIMARY KEY,
  worker_id INTEGER NOT NULL REFERENCES worker(id),
  types TEXT NOT NULL DEFAULT '',
  observed_at TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '',
  observed_org TEXT NOT NULL DEFAULT '',
  categories TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  consequences TEXT NOT NULL DEFAULT '',
  measures TEXT NOT NULL DEFAULT '',
  encourage TEXT NOT NULL DEFAULT '',
  discussed TEXT NOT NULL DEFAULT '',
  reported TEXT NOT NULL DEFAULT '',
  reported_to TEXT NOT NULL DEFAULT '',
  fixed TEXT NOT NULL DEFAULT '',
  corrective TEXT NOT NULL DEFAULT '',
  resp_name TEXT NOT NULL DEFAULT '',
  resp_date TEXT NOT NULL DEFAULT '',
  potential TEXT NOT NULL DEFAULT '',
  ebd_number TEXT NOT NULL DEFAULT '',
  scan_id TEXT,
  scan_mime TEXT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  removed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS korgau_worker ON korgau(worker_id);
-- Выход на работу: кого руководитель организации отметил вышедшим в этот день. Организация запоминается на день отметки.
CREATE TABLE IF NOT EXISTS attendance (
  day TEXT NOT NULL,
  worker_id INTEGER NOT NULL REFERENCES worker(id),
  org_id INTEGER NOT NULL REFERENCES org(id),
  marked_by INTEGER NOT NULL REFERENCES users(id),
  marked_at TEXT NOT NULL,
  PRIMARY KEY (day, worker_id)
);
CREATE INDEX IF NOT EXISTS attendance_org_day ON attendance(org_id, day);
-- Факт отметки организации за день, даже если не вышел никто: так «0 человек» отличается от «не отметили».
CREATE TABLE IF NOT EXISTS attendance_day (
  org_id INTEGER NOT NULL REFERENCES org(id),
  day TEXT NOT NULL,
  marked_by INTEGER NOT NULL REFERENCES users(id),
  marked_at TEXT NOT NULL,
  PRIMARY KEY (org_id, day)
);
-- Доступ к разделам: открыть или закрыть раздел организации (ORG) или пользователю (USER).
CREATE TABLE IF NOT EXISTS access_rule (
  kind TEXT NOT NULL CHECK (kind IN ('ORG','USER')),
  subject_id INTEGER NOT NULL,
  section TEXT NOT NULL,
  allowed INTEGER NOT NULL,
  scope_company_id INTEGER REFERENCES org(id),
  set_by INTEGER NOT NULL REFERENCES users(id),
  set_at TEXT NOT NULL,
  PRIMARY KEY (kind, subject_id, section)
);
CREATE INDEX IF NOT EXISTS worker_org ON worker(org_id);
CREATE INDEX IF NOT EXISTS worker_cert_worker ON worker_cert(worker_id);
CREATE INDEX IF NOT EXISTS briefing_org ON briefing(org_id);
CREATE INDEX IF NOT EXISTS attendee_briefing ON briefing_attendee(briefing_id);
CREATE INDEX IF NOT EXISTS item_company ON item(company_id);
CREATE INDEX IF NOT EXISTS item_target ON item(target_org_id);
CREATE INDEX IF NOT EXISTS event_item ON event(item_id);
CREATE INDEX IF NOT EXISTS photo_item ON photo(item_id);
ALTER TABLE ppe_move DROP CONSTRAINT IF EXISTS ppe_move_kind_check;
ALTER TABLE ppe_move ADD CONSTRAINT ppe_move_kind_check CHECK (kind IN ('IN','OUT','WRITEOFF','LEND','RETURN'));
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS reason TEXT NOT NULL DEFAULT '';
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS doc_no TEXT NOT NULL DEFAULT '';
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS to_org_id INTEGER REFERENCES org(id);
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS date_from TEXT;
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS date_to TEXT;
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS lend_id INTEGER REFERENCES ppe_move(id);
CREATE INDEX IF NOT EXISTS ppe_move_lend ON ppe_move(lend_id);
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS worker_id INTEGER REFERENCES worker(id);
CREATE INDEX IF NOT EXISTS ppe_move_worker ON ppe_move(worker_id);
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS removed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS removed_by INTEGER REFERENCES users(id);
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS removed_at TEXT;
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS edited_by INTEGER REFERENCES users(id);
ALTER TABLE ppe_move ADD COLUMN IF NOT EXISTS edited_at TEXT;
-- Удалён из базы организации: в списках и выборе не показывается, прошлые отметки, выдача СИЗ и карты остаются.
ALTER TABLE worker ADD COLUMN IF NOT EXISTS removed INTEGER NOT NULL DEFAULT 0;
-- Документы, обязательные лично сотруднику (сверх общих и тех, что требует профессия).
CREATE TABLE IF NOT EXISTS worker_req (
  worker_id INTEGER NOT NULL REFERENCES worker(id),
  cert_type_id INTEGER NOT NULL REFERENCES cert_type(id),
  PRIMARY KEY (worker_id, cert_type_id)
);
-- Подписки на пуш-уведомления: по одной на каждое устройство (браузер), где пользователь их включил.
CREATE TABLE IF NOT EXISTS push_sub (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS push_sub_user ON push_sub(user_id);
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

// Виды документов и профессии по умолчанию. Сроки предварительные: инженер ТБ меняет их в справочниках.
// [название, по-казахски, вид, срок в месяцах (0 — бессрочно), обязателен всем]
const CERT_TYPES: [string, string, string, number, number][] = [
  ["Медицинский осмотр (периодический)", "Медициналық тексеру (мерзімдік)", "MED", 12, 1],
  ["Проверка знаний по безопасности и охране труда", "Еңбек қауіпсіздігі және еңбекті қорғау бойынша білімін тексеру", "TRAINING", 12, 1],
  ["Промышленная безопасность", "Өнеркәсіптік қауіпсіздік", "TRAINING", 12, 1],
  ["Пожарно-технический минимум", "Өрт-техникалық минимум", "TRAINING", 12, 1],
  ["Работы на высоте", "Биіктіктегі жұмыстар", "TRAINING", 12, 0],
  ["Рабочий люльки", "Бесік жұмысшысы", "PERMIT", 12, 0],
  ["Машинист крана (крановщик)", "Кран машинисі (крановщик)", "PERMIT", 12, 0],
  ["Стропальщик", "Стропальщик", "PERMIT", 12, 0],
  ["Водительское удостоверение", "Жүргізуші куәлігі", "PERMIT", 0, 0],
  ["Первая помощь (парамедик)", "Алғашқы көмек (парамедик)", "TRAINING", 12, 0],
];
// [название, по-казахски, парамедик, требуемые документы по номерам в списке выше]
const PROFESSIONS: [string, string, number, number[]][] = [
  ["Машинист автокрана", "Автокран машинисі", 0, [6, 8]],
  ["Стропальщик", "Стропальщик", 0, [7]],
  ["Рабочий люльки", "Бесік жұмысшысы", 0, [4, 5]],
  ["Монтажник (работы на высоте)", "Монтажшы (биіктіктегі жұмыстар)", 0, [4]],
  ["Водитель", "Жүргізуші", 0, [8]],
  ["Парамедик", "Парамедик", 1, [9]],
];

/** Виды документов и профессии заводятся один раз, если справочник ещё пуст. */
async function seedCerts(q: Q) {
  const [{ n }] = await q<{ n: number }>("SELECT COUNT(*)::int AS n FROM cert_type");
  if (n > 0) return;
  const ids: number[] = [];
  for (const [ru, kk, kind, months, all] of CERT_TYPES) {
    ids.push((await q<{ id: number }>(
      "INSERT INTO cert_type (name_ru, name_kk, kind, months, for_all) VALUES (?,?,?,?,?) RETURNING id", [ru, kk, kind, months, all]
    ))[0].id);
  }
  for (const [ru, kk, para, req] of PROFESSIONS) {
    const [{ id }] = await q<{ id: number }>("INSERT INTO profession (name_ru, name_kk, paramedic) VALUES (?,?,?) RETURNING id", [ru, kk, para]);
    for (const i of req) await q("INSERT INTO profession_cert (profession_id, cert_type_id) VALUES (?,?)", [id, ids[i]]);
  }
}

/** Несколько примеров сотрудников субподрядчика в демо-базе, чтобы реестр не был пустым. */
async function seedDemoWorkers(q: Q) {
  if (process.env.SEED_DEMO !== "1") return;
  const [{ n }] = await q<{ n: number }>("SELECT COUNT(*)::int AS n FROM worker");
  if (n > 0) return;
  const [demo] = await q<{ id: number; org_id: number }>(
    "SELECT id, org_id FROM users WHERE login = 'sub' AND name LIKE '%(пример)' AND active = 1"
  );
  if (!demo) return;
  const types = await q<{ id: number; name_ru: string }>("SELECT id, name_ru FROM cert_type ORDER BY id");
  const profs = await q<{ id: number; name_ru: string }>("SELECT id, name_ru FROM profession ORDER BY id");
  const tid = (name: string) => types.find((x) => x.name_ru.startsWith(name))?.id;
  const pid = (name: string) => profs.find((x) => x.name_ru.startsWith(name))?.id;
  const today = new Date(Date.now() + 5 * 3600 * 1000);
  const shift = (days: number) => new Date(today.getTime() + days * 86400000).toISOString().slice(0, 10);
  const now = today.toISOString().slice(0, 19).replace("T", " ");
  const people: [string, string, string[], [string, number][]][] = [
    ["Ахметов Ерлан (пример)", "Машинист автокрана", ["Машинист автокрана"],
      [["Медицинский", 200], ["Проверка знаний", 150], ["Промышленная", 20], ["Пожарно", 300], ["Машинист крана", 90], ["Водительское", 0]]],
    ["Сериков Данияр (пример)", "Монтажник", ["Рабочий люльки", "Монтажник"],
      [["Медицинский", -5], ["Проверка знаний", 100], ["Промышленная", 100], ["Пожарно", 100], ["Работы на высоте", 60]]],
    ["Иванов Сергей (пример)", "Мастер, парамедик", ["Парамедик"],
      [["Медицинский", 250], ["Проверка знаний", 250], ["Промышленная", 250], ["Пожарно", 250], ["Первая помощь", 180]]],
  ];
  for (const [name, position, ps, certs] of people) {
    const [{ id }] = await q<{ id: number }>(
      "INSERT INTO worker (org_id, full_name, position, created_by, created_at) VALUES (?,?,?,?,?) RETURNING id",
      [demo.org_id, name, position, demo.id, now]
    );
    for (const p of ps) if (pid(p)) await q("INSERT INTO worker_profession VALUES (?,?)", [id, pid(p)]);
    for (const [c, days] of certs) {
      if (!tid(c)) continue;
      await q(
        "INSERT INTO worker_cert (worker_id, cert_type_id, number, issued_on, valid_until, user_id, created_at) VALUES (?,?,?,?,?,?,?)",
        [id, tid(c), `№ ${100 + id}-${tid(c)}`, shift(days - 365), days ? shift(days) : null, demo.id, now]
      );
    }
  }
}

// Разделы базы инструкций заказчика. Пополняются инженерами ТБ со страницы базы.
const DOC_SECTIONS: [string, string][] = [
  ["Охрана труда и техника безопасности", "Еңбекті қорғау және қауіпсіздік техникасы"],
  ["Пожарная безопасность", "Өрт қауіпсіздігі"],
  ["Промышленная безопасность", "Өнеркәсіптік қауіпсіздік"],
];

/** Разделы базы создаются один раз, в том числе в уже работающей базе. */
async function seedDocSections(q: Q) {
  const [{ n }] = await q<{ n: number }>("SELECT COUNT(*)::int AS n FROM doc_section");
  if (n === 0) for (const s of DOC_SECTIONS) await q("INSERT INTO doc_section (name_ru, name_kk) VALUES (?,?)", s);
}

async function seed(q: Q) {
  const org = async (name: string, kind: string, parent: number | null, note = "") =>
    (await q<{ id: number }>("INSERT INTO org (name, kind, parent_id, note) VALUES (?,?,?,?) RETURNING id", [name, kind, parent, note]))[0].id;
  const avc = await org("ТОО «AVC Production»", "GROUP_COMPANY", null);
  await org("ТОО «ЭОН Энерго»", "GROUP_COMPANY", null);
  await org("ТОО «VC Services»", "GROUP_COMPANY", null);
  await org("ТОО «AVC Group»", "GROUP_COMPANY", null);
  const fd = await org("ТОО «First Delivery»", "GROUP_COMPANY", null, "Спецтехника для субподрядчиков");
  const gidtek = await org("ТОО «ГидТек»", "SUBCONTRACTOR", avc);
  const gara = await org("ИП «Гара»", "PARTNER", avc, "Развозка персонала");

  for (const c of CATEGORIES) await q("INSERT INTO category (name_ru, name_kk) VALUES (?,?)", c);

  // Учётная запись администратора для первого входа. Вход по почте из ADMIN_EMAIL (иначе по логину admin),
  // пароль из SEED_PASSWORD; его нужно сменить в профиле. Остальные пользователи регистрируются сами.
  const hash = bcrypt.hashSync(process.env.SEED_PASSWORD || "demo12345", 10);
  const user = (login: string, name: string, position: string, role: string, orgId: number, wide = 0) =>
    q("INSERT INTO users (login, password_hash, name, position, role, org_id, group_wide) VALUES (?,?,?,?,?,?,?)", [
      login, hash, name, position, role, orgId, wide,
    ]);
  await user((process.env.ADMIN_EMAIL || "admin").trim().toLowerCase(), "Администратор", "Администратор платформы", "ADMIN", avc, 1);
  // Примеры по ролям создаются только для автотестов (SEED_DEMO=1).
  if (process.env.SEED_DEMO === "1") {
    await user("tb", "Инженер ТБ (пример)", "Инженер по ТБ и ОТ", "TB", avc);
    await user("ruk", "Руководитель (пример)", "Руководитель проекта", "MANAGER", avc);
    await user("master", "Линейный руководитель (пример)", "Мастер участка", "LINE", avc);
    await user("pto", "Инженер ПТО (пример)", "Инженер ПТО", "STAFF", avc);
    await user("sub", "Руководитель подрядчика (пример)", "Начальник участка", "SUB_MANAGER", gidtek);
    await user("submaster", "Линейный руководитель подрядчика (пример)", "Мастер", "LINE", gidtek);
    await user("subtb", "ТБ подрядчика (пример)", "Ответственный по ТБ", "SUB_TB", gidtek);
    await user("mech", "Механик (пример)", "Механик", "MECHANIC", fd);
    await user("fire", "Пожарная служба (пример)", "Специалист пожарной службы", "FIRE", gara);
  }
}

/** Почты администраторов платформы: при регистрации и при запуске им выдаётся роль администратора группы. */
export const ADMIN_EMAILS = (process.env.ADMIN_EMAILS ||
  "damilya.tagibergenova@avc.kz,saltanat.ussenova@avc.kz,andrei.grakov@avc.kz,dulat.abdugalimov@avc.kz")
  .split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);

/** Уже зарегистрированным пользователям с почтой из списка выдаётся роль администратора. */
async function promoteAdmins(q: Q) {
  if (!ADMIN_EMAILS.length) return;
  await q(
    `UPDATE users SET role = 'ADMIN', group_wide = 1
     WHERE login IN (${ADMIN_EMAILS.map(() => "?").join(",")}) AND (role <> 'ADMIN' OR group_wide = 0)`,
    ADMIN_EMAILS
  );
}

const DEMO_LOGINS = ["tb", "ruk", "master", "pto", "sub", "submaster", "subtb", "mech", "fire"];

/**
 * Убирает примеры учётных записей и сотрудников «(пример)» из уже работающей базы.
 * Запись, на которую ссылаются пробные данные, не удаляется, а отключается и скрывается из списков
 * (имя остаётся в истории тех записей).
 * Каждое удаление идёт в своей точке сохранения, чтобы ошибка не обрывала запуск.
 */
async function removeDemo(q: Q) {
  if (process.env.SEED_DEMO === "1") return;
  const tryRun = async (stmts: [string, unknown[]][]) => {
    await q("SAVEPOINT demo");
    try {
      for (const [sql, params] of stmts) await q(sql, params);
      await q("RELEASE SAVEPOINT demo");
      return true;
    } catch {
      await q("ROLLBACK TO SAVEPOINT demo");
      return false;
    }
  };
  const workers = await q<{ id: number }>("SELECT id FROM worker WHERE full_name LIKE '%(пример)'");
  for (const w of workers) {
    await tryRun([
      ["DELETE FROM worker_cert WHERE worker_id = ?", [w.id]],
      ["DELETE FROM worker_profession WHERE worker_id = ?", [w.id]],
      ["DELETE FROM worker_req WHERE worker_id = ?", [w.id]],
      ["DELETE FROM worker WHERE id = ?", [w.id]],
    ]);
  }
  const users = await q<{ id: number }>(
    `SELECT id FROM users WHERE name LIKE '%(пример)' AND removed = 0 AND login IN (${DEMO_LOGINS.map(() => "?").join(",")})`,
    DEMO_LOGINS
  );
  for (const u of users) {
    if (!(await tryRun([["DELETE FROM users WHERE id = ?", [u.id]]]))) {
      await q("UPDATE users SET active = 0, removed = 1, session_ver = session_ver + 1 WHERE id = ?", [u.id]);
    }
  }
}

const g = globalThis as unknown as { __otDb?: Promise<Driver> };

async function open(): Promise<Driver> {
  // POSTGRES_URL задают готовые подключения баз в облаке, DATABASE_URL имеет приоритет.
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  const d = url ? await pgDriver(url) : await embeddedDriver();
  // Таблицы создаются одним обращением к базе: раньше каждая команда шла отдельно,
  // и при базе в другом регионе первый запуск занимал несколько секунд.
  // Блокировка не даёт двум одновременным запускам создать таблицы и первые записи дважды.
  await d.exec(`BEGIN; SELECT pg_advisory_xact_lock(7302); ${SCHEMA}; COMMIT;`);
  await d.tx(async (q) => {
    await q("SELECT pg_advisory_xact_lock(7302)");
    const [{ n }] = await q<{ n: number }>("SELECT COUNT(*)::int AS n FROM org");
    if (n === 0) await seed(q);
    else await removeDemo(q);
    await promoteAdmins(q);
    await seedCerts(q);
    await seedDemoWorkers(q);
    await seedDocSections(q);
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
const intSetting = async (key: string, fallback: number, min: number, max: number) => {
  const n = Number(await getSetting(key, String(fallback)));
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};
/** За сколько дней до конца срока документ сотрудника помечается «скоро истекает». */
export const certSoonDays = () => intSetting("cert_soon_days", 30, 1, 180);
/** За сколько прошедших дней подрядчик может править отметки выхода. */
export const attendanceEditDays = () => intSetting("attendance_edit_days", 7, 0, 60);
/** Включено ли утреннее напоминание подрядчикам отметить выход. */
export const attendanceRemindOn = async () => (await getSetting("attendance_remind", "1")) === "1";
/** Через сколько месяцев нужен следующий повторный инструктаж. Настраивается в справочниках. */
export async function repeatMonths(): Promise<number> {
  const n = Number(await getSetting("briefing_repeat_months", "6"));
  return n >= 1 && n <= 36 ? n : 6;
}

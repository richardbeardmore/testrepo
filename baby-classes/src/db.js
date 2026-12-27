import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { STARTING_TIMETABLE } from './content.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  baby_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- starts_at is local wall-clock time (YYYY-MM-DDTHH:MM) in the site's time zone,
-- so a weekly 10:00 class stays at 10:00 when the clocks change.
CREATE TABLE IF NOT EXISTS classes (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  age_range TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL,
  price TEXT NOT NULL DEFAULT '',
  starts_at TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  cancelled INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS classes_starts_at ON classes (starts_at);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY,
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (class_id, member_id)
);
CREATE INDEX IF NOT EXISTS bookings_member ON bookings (member_id);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
-- Weekly drop-in sessions: shown on the timetable, never booked. day is 1 (Monday) to 7.
CREATE TABLE IF NOT EXISTS dropins (
  id INTEGER PRIMARY KEY,
  day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 7),
  title TEXT NOT NULL,
  doors TEXT NOT NULL DEFAULT '',
  starts TEXT NOT NULL,
  ends TEXT NOT NULL,
  location TEXT NOT NULL,
  age_range TEXT NOT NULL DEFAULT '',
  price TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  hidden INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  next_attempt_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS outbox_due ON outbox (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS outbox_member ON outbox (member_id, class_id);
`;

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  transaction(db, () => {
    if (db.prepare('PRAGMA user_version').get().user_version > 0) return;
    for (const s of STARTING_TIMETABLE) saveDropin(db, { note: '', hidden: 0, ...s });
    db.exec('PRAGMA user_version = 1');
  });
  return db;
}

const DROPIN_FIELDS = ['day', 'title', 'doors', 'starts', 'ends', 'location', 'age_range', 'price', 'description', 'note', 'hidden'];

export function saveDropin(db, session, id) {
  const values = DROPIN_FIELDS.map((f) => session[f]);
  if (id) db.prepare(`UPDATE dropins SET ${DROPIN_FIELDS.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`).run(...values, id);
  else db.prepare(`INSERT INTO dropins (${DROPIN_FIELDS.join(', ')}) VALUES (${DROPIN_FIELDS.map(() => '?').join(', ')})`).run(...values);
}

export const dropins = (db, { includeHidden = false } = {}) =>
  db.prepare(`SELECT * FROM dropins ${includeHidden ? '' : 'WHERE hidden = 0'} ORDER BY day, starts, id`).all();

/** Run fn holding the write lock, so checks and writes inside it can't be interleaved. */
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

const CLASS_SELECT = `
  SELECT c.*, (SELECT COUNT(*) FROM bookings b WHERE b.class_id = c.id) AS booked
  FROM classes c`;

export const getClass = (db, id) => db.prepare(`${CLASS_SELECT} WHERE c.id = ?`).get(id);

export const upcomingClasses = (db, now, { includeCancelled = false } = {}) =>
  db.prepare(`${CLASS_SELECT} WHERE c.starts_at > ? ${includeCancelled ? '' : 'AND c.cancelled = 0'}
    ORDER BY c.starts_at, c.id`).all(now);

export const pastClasses = (db, now) =>
  db.prepare(`${CLASS_SELECT} WHERE c.starts_at <= ? ORDER BY c.starts_at DESC LIMIT 50`).all(now);

export const memberClasses = (db, memberId, now) =>
  db.prepare(`${CLASS_SELECT} JOIN bookings mine ON mine.class_id = c.id AND mine.member_id = ?
    WHERE c.starts_at > ? ORDER BY c.starts_at, c.id`).all(memberId, now);

export const attendees = (db, classId) =>
  db.prepare(`SELECT m.id, m.name, m.email, m.phone, m.baby_name,
      (SELECT o.status FROM outbox o WHERE o.class_id = b.class_id AND o.member_id = m.id
        AND o.kind = 'class_cancelled' ORDER BY o.id DESC LIMIT 1) AS cancel_email
    FROM bookings b
    JOIN members m ON m.id = b.member_id WHERE b.class_id = ? ORDER BY m.name COLLATE NOCASE`).all(classId);

/** Returns 'booked', 'already', 'full' or 'closed'. onBooked runs in the same transaction. */
export function book(db, classId, memberId, now, onBooked) {
  return transaction(db, () => {
    const cls = getClass(db, classId);
    if (!cls || cls.cancelled || cls.starts_at <= now) return 'closed';
    if (db.prepare('SELECT 1 FROM bookings WHERE class_id = ? AND member_id = ?').get(classId, memberId)) {
      return 'already';
    }
    if (cls.booked >= cls.capacity) return 'full';
    db.prepare('INSERT INTO bookings (class_id, member_id) VALUES (?, ?)').run(classId, memberId);
    onBooked?.(cls);
    return 'booked';
  });
}

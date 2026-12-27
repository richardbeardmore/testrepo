import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const PARAMS = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const DAY = 24 * 60 * 60 * 1000;
export const SESSION_MS = 30 * DAY;
export const RESET_MS = DAY;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 32, PARAMS);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

// Checked when an email is unknown, so response time doesn't reveal who is a member.
const dummyHash = hashPassword(randomBytes(16).toString('hex'));

export async function verifyPassword(password, stored) {
  const [salt, key] = (stored ?? (await dummyHash)).split(':').map((h) => Buffer.from(h, 'hex'));
  const actual = await scryptAsync(password, salt, 32, PARAMS);
  return timingSafeEqual(actual, key) && stored != null;
}

// Only hashes are stored: a leaked database can't be used to log in.
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

function issue(db, table, memberId, lifetime) {
  const token = randomBytes(32).toString('base64url');
  db.prepare(`DELETE FROM ${table} WHERE expires_at < ?`).run(Date.now());
  db.prepare(`INSERT INTO ${table} (token_hash, member_id, expires_at) VALUES (?, ?, ?)`)
    .run(hashToken(token), memberId, Date.now() + lifetime);
  return token;
}

export const createSession = (db, memberId) => issue(db, 'sessions', memberId, SESSION_MS);

export const sessionMember = (db, token) =>
  db.prepare(`SELECT m.* FROM sessions s JOIN members m ON m.id = s.member_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).get(hashToken(token), Date.now());

export const endSession = (db, token) =>
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));

export function createReset(db, memberId) {
  db.prepare('DELETE FROM password_resets WHERE member_id = ?').run(memberId);
  return issue(db, 'password_resets', memberId, RESET_MS);
}

export const resetMemberId = (db, token) =>
  db.prepare('SELECT member_id FROM password_resets WHERE token_hash = ? AND expires_at > ?')
    .get(hashToken(token), Date.now())?.member_id;

/** Change a password, signing out every device and voiding any reset link. */
export function setPasswordHash(db, memberId, passwordHash) {
  db.prepare('UPDATE members SET password_hash = ? WHERE id = ?').run(passwordHash, memberId);
  db.prepare('DELETE FROM sessions WHERE member_id = ?').run(memberId);
  db.prepare('DELETE FROM password_resets WHERE member_id = ?').run(memberId);
}

/** Make sure the organiser account from the environment exists and is an admin. */
export async function ensureAdmin(db, email, password) {
  email = email.trim().toLowerCase();
  const existing = db.prepare('SELECT id, is_admin FROM members WHERE email = ?').get(email);
  if (existing?.is_admin) return;
  if (password.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters');
  const hash = await hashPassword(password);
  if (existing) {
    // Whoever registered this address may not be the organiser, so replace the password too.
    setPasswordHash(db, existing.id, hash);
    db.prepare('UPDATE members SET is_admin = 1 WHERE id = ?').run(existing.id);
  } else {
    db.prepare("INSERT INTO members (name, email, phone, password_hash, is_admin) VALUES ('Organiser', ?, '', ?, 1)")
      .run(email, hash);
  }
}

/** Allows `max` failures per key in each window. */
export function failureLimiter(max = 8, windowMs = 15 * 60 * 1000) {
  const entries = new Map();
  const live = (key) => {
    const e = entries.get(key);
    return e && e.until > Date.now() ? e : undefined;
  };
  return {
    blocked: (key) => (live(key)?.count ?? 0) >= max,
    fail(key) {
      if (entries.size > 5000) for (const k of entries.keys()) if (!live(k)) entries.delete(k);
      const e = live(key) ?? { count: 0, until: Date.now() + windowMs };
      e.count++;
      entries.set(key, e);
    },
    clear: (key) => entries.delete(key),
  };
}

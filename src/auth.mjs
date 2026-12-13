// Single-user login: one-time login link -> long-lived HttpOnly cookie.
// Only a SHA-256 hash of the token is stored; the link is printed once to stdout (docker logs).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const COOKIE = 'kultur_session';
const COOKIE_DAYS = 400;

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function createLoginToken(db) {
  const token = randomBytes(32).toString('base64url');
  db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('login_token_hash', ?)").run(sha256(token));
  return token;
}

// Returns true and consumes the token if it matches the stored hash.
export function consumeLoginToken(db, token) {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'login_token_hash'").get();
  if (!row || !token) return false;
  const a = Buffer.from(sha256(token));
  const b = Buffer.from(row.value);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  db.prepare("DELETE FROM settings WHERE key = 'login_token_hash'").run();
  return true;
}

export function issueSession(db) {
  const sid = randomBytes(32).toString('base64url');
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run(`session:${sha256(sid)}`, new Date().toISOString());
  return sid;
}

export function hasSession(db, req) {
  const sid = parseCookies(req.headers.cookie)[COOKIE];
  if (!sid) return false;
  return !!db.prepare('SELECT 1 FROM settings WHERE key = ?').get(`session:${sha256(sid)}`);
}

export function sessionCookie(sid) {
  return `${COOKIE}=${sid}; Max-Age=${COOKIE_DAYS * 86400}; Path=/; HttpOnly; Secure; SameSite=Strict`;
}

function parseCookies(header = '') {
  return Object.fromEntries(
    header.split(';').map((c) => c.trim().split('=')).filter((p) => p.length === 2),
  );
}

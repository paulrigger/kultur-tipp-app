// Web Push (VAPID) + badge count (Phase 3). One collected push per import run; single push for VVK deadlines.
import webpush from 'web-push';
import { todayVienna } from './tips.mjs';

// VAPID keys are created once and stored in SQLite (not in the repo). Subject = our own public URL.
export function ensureVapid(db, subject) {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'vapid'").get();
  let keys = row ? JSON.parse(row.value) : null;
  if (!keys) {
    const k = webpush.generateVAPIDKeys();
    keys = { publicKey: k.publicKey, privateKey: k.privateKey, subject };
    db.prepare("INSERT INTO settings (key, value) VALUES ('vapid', ?)").run(JSON.stringify(keys));
  }
  webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);
  return keys;
}

export const publicKey = (db) => JSON.parse(db.prepare("SELECT value FROM settings WHERE key = 'vapid'").get()?.value ?? '{}').publicKey ?? null;

export function saveSubscription(db, sub, now = new Date()) {
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) throw new RangeError('Ungültige Push-Anmeldung');
  db.prepare('INSERT OR REPLACE INTO push_sub (endpoint, keys_json, created_at) VALUES (?, ?, ?)')
    .run(sub.endpoint, JSON.stringify(sub.keys), now.toISOString());
}

export function removeSubscription(db, endpoint) {
  db.prepare('DELETE FROM push_sub WHERE endpoint = ?').run(endpoint);
}

// Unread tips that are still upcoming (the badge number).
export function unreadCount(db, now = new Date()) {
  const today = todayVienna(now);
  return db.prepare(`SELECT COUNT(*) n FROM tip WHERE unread = 1 AND archived = 0 AND uninteressant = 0
    AND (termin_start IS NULL OR substr(termin_start, 1, 10) >= ?)`).get(today).n;
}

// Sends one payload to all subscriptions. Removes subscriptions the push service reports as gone (404/410).
export async function sendAll(db, payload, sender = webpush.sendNotification) {
  const subs = db.prepare('SELECT endpoint, keys_json FROM push_sub').all();
  const body = JSON.stringify(payload);
  let sent = 0, removed = 0, failed = 0;
  for (const s of subs) {
    try {
      await sender({ endpoint: s.endpoint, keys: JSON.parse(s.keys_json) }, body, { TTL: 3600 });
      sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) { removeSubscription(db, s.endpoint); removed++; }
      else failed++;
    }
  }
  return { sent, removed, failed };
}

// Batch notification after an import run: one push, highlight title in the body.
export async function notifyImport(db, newTips, { sender } = {}, now = new Date()) {
  if (!newTips.length) return { skipped: true };
  const highlight = newTips[0].titel;
  const payload = {
    title: newTips.length === 1 ? 'Neuer Kulturtipp' : `${newTips.length} neue Kulturtipps`,
    body: newTips.length === 1 ? highlight : `${highlight} und ${newTips.length - 1} weitere`,
    url: '/#entdecken',
    badge: unreadCount(db, now),
    tag: 'import',
  };
  return sendAll(db, payload, sender);
}

// VVK reminder: once per tip, when vvk_bis is at most 3 days away and the tip is not 👎 or 🎟.
export async function vvkReminders(db, { sender, now = new Date() } = {}) {
  const today = todayVienna(now);
  const limit = new Date(`${today}T12:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + 3);
  const until = limit.toLocaleDateString('sv-SE', { timeZone: 'Europe/Vienna' });
  const due = db.prepare(`SELECT id, titel, vvk_bis, bewertung FROM tip
    WHERE vvk_bis IS NOT NULL AND vvk_bis >= ? AND vvk_bis <= ?
    AND (bewertung IS NULL OR bewertung NOT IN ('👎', '🎟'))
    AND NOT EXISTS (SELECT 1 FROM notified n WHERE n.tip_id = tip.id AND n.kind = 'vvk')`).all(today, until);
  let count = 0;
  for (const t of due) {
    await sendAll(db, {
      title: 'Vorverkauf endet bald',
      body: `${t.titel} – bis ${t.vvk_bis}`,
      url: `/#tipp/${encodeURIComponent(t.id)}`,
      badge: unreadCount(db, now),
      tag: `vvk-${t.id}`,
    }, sender);
    db.prepare("INSERT INTO notified (tip_id, kind, sent_at) VALUES (?, 'vvk', ?)").run(t.id, now.toISOString());
    count++;
  }
  return { reminders: count };
}

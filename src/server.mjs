// Kultur API + static PWA. Port 8093 (behind Caddy, TLS terminated there).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.mjs';
import { createLoginToken, consumeLoginToken, issueSession, hasSession, sessionCookie } from './auth.mjs';
import { listTips, getTip, setBewertung, setGemerkt, setUninteressant, BEWERTUNGEN, todayVienna } from './tips.mjs';
import { getKategorien } from './categories.mjs';
import { loadKategorien, listKategorien, replaceKategorien } from './kategorien.mjs';
import { syncOnce } from './sync.mjs';
import { ensureVapid, publicKey, saveSubscription, removeSubscription, unreadCount, sendAll } from './push.mjs';
import { listProfil, replaceProfil, replaceQuellen } from './profil.mjs';
import { tipToIcs } from './ics.mjs';
import { geoKey } from './geo.mjs';
import { attachLogos } from './logos.mjs';
import { pickHighlights } from './highlights.mjs';
import { decorate } from './tips.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT || 8093);
const DB_PATH = process.env.DB_PATH || '/data/kultur.db';
const DATA_DIR = dirname(DB_PATH);
const IMG_DIR = join(DATA_DIR, 'bilder');
const PUBLIC_URL = process.env.PUBLIC_URL || 'https://kultur.paulrigger.ddnsfree.com';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
const IMG_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', ico: 'image/x-icon' };

const db = openDb(DB_PATH);
ensureVapid(db, PUBLIC_URL);
loadKategorien(db);

if (!db.prepare("SELECT 1 FROM settings WHERE key LIKE 'session:%' LIMIT 1").get()) {
  const token = createLoginToken(db);
  console.log(`[kultur] Login-Link (einmalig, gültig bis zur Nutzung): ${PUBLIC_URL}/login?t=${token}`);
}

// ---- Sync -------------------------------------------------------------------

const SYNC_CFG = { sheetId: process.env.SHEET_ID, keyFile: process.env.GOOGLE_SA_KEY_FILE, dbPath: DB_PATH };
const SYNC_EVERY_MS = 15 * 60 * 1000;

async function runSync(reason) {
  if (!SYNC_CFG.sheetId || !SYNC_CFG.keyFile) return { skipped: 'keine Sheet-Konfiguration' };
  try {
    const r = await syncOnce(db, SYNC_CFG);
    console.log(`[kultur] Sync (${reason}): ${JSON.stringify(r)}`);
    return r;
  } catch (e) {
    console.error(`[kultur] Sync (${reason}) fehlgeschlagen: ${e.message}`);
    return { error: e.message };
  }
}
if (SYNC_CFG.sheetId && SYNC_CFG.keyFile) {
  setTimeout(() => runSync('start'), 10_000);
  setInterval(() => runSync('timer'), SYNC_EVERY_MS);
}

// ---- HTTP helpers -----------------------------------------------------------

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > 64 * 1024) throw new Error('Anfrage zu groß');
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new Error('Ungültiges JSON');
  }
}

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

async function serveStatic(res, path) {
  const file = join(PUBLIC, path === '/' ? 'index.html' : path);
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'forbidden');
  try {
    const data = await readFile(file);
    send(res, 200, data, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
  } catch {
    send(res, 404, 'not found');
  }
}

// Runs a handler and turns RangeError (validation) into 400 with a German message.
async function guarded(res, fn) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof RangeError) return send(res, 400, { error: e.message });
    console.error(`[kultur] Fehler: ${e.message}`);
    return send(res, 500, { error: 'Interner Fehler' });
  }
}

// ---- Routes -----------------------------------------------------------------

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const m = req.method;

  if (p === '/api/health') return send(res, 200, { ok: true });

  if (p === '/login') {
    if (!consumeLoginToken(db, url.searchParams.get('t'))) {
      return send(res, 401, 'Link ungültig oder schon benutzt.');
    }
    const sid = issueSession(db);
    res.writeHead(302, { Location: '/', 'Set-Cookie': sessionCookie(sid) });
    return res.end();
  }

  if (p.startsWith('/api/') && !hasSession(db, req)) {
    return send(res, 401, { error: 'Anmeldung fehlt' });
  }

  // Tips
  if (p === '/api/tips' && m === 'GET') {
    return guarded(res, () => send(res, 200, attachLogos(db, listTips(db, {
      view: url.searchParams.get('view') || 'feed',
      kategorie: url.searchParams.get('kategorie') || undefined,
      region: url.searchParams.get('region') || undefined,
      unbewertet: url.searchParams.get('unbewertet') === '1',
    }))));
  }
  if (p === '/api/highlights' && m === 'GET') {
    return guarded(res, () => {
      const today = todayVienna();
      const all = db.prepare('SELECT * FROM tip WHERE archived = 0').all().map((t) => decorate(t, today));
      const rated = db.prepare('SELECT * FROM tip WHERE bewertung IS NOT NULL').all().map((t) => decorate(t, today));
      const picks = pickHighlights(all, { profil: listProfil(db).profil, ratedTips: rated, today, n: 5 });
      return send(res, 200, attachLogos(db, picks));
    });
  }
  if (p === '/api/meta' && m === 'GET') {
    return send(res, 200, {
      kategorien: getKategorien(), regionen: ['Vorarlberg', 'CH', 'DE'], bewertungen: BEWERTUNGEN,
      unread: unreadCount(db), heute: todayVienna(),
    });
  }

  const tipRoute = /^\/api\/tips\/([^/]+)(\/[a-z]+)?$/.exec(p);
  if (tipRoute) {
    const id = decodeURIComponent(tipRoute[1]);
    const action = tipRoute[2] ?? '';
    if (action === '' && m === 'GET') {
      const t = getTip(db, id);
      return t ? send(res, 200, attachLogos(db, [t])[0]) : send(res, 404, { error: 'Tipp nicht gefunden' });
    }
    if (action === '/uninteressant' && m === 'POST') {
      return guarded(res, async () => {
        const body = await readJson(req);
        if (!setUninteressant(db, id, body?.an !== false)) return send(res, 404, { error: 'Tipp nicht gefunden' });
        return send(res, 200, getTip(db, id));
      });
    }
    if (action === '/gelesen' && m === 'POST') {
      db.prepare('UPDATE tip SET unread = 0 WHERE id = ?').run(id);
      return send(res, 200, { ok: true });
    }
    if (action === '/bewertung' && m === 'POST') {
      return guarded(res, async () => {
        const body = await readJson(req);
        if (!setBewertung(db, id, body)) return send(res, 404, { error: 'Tipp nicht gefunden' });
        return send(res, 200, getTip(db, id));
      });
    }
    if (action === '/merken' && m === 'POST') {
      return guarded(res, async () => {
        const body = await readJson(req);
        if (!setGemerkt(db, id, body?.gemerkt === true)) return send(res, 404, { error: 'Tipp nicht gefunden' });
        return send(res, 200, getTip(db, id));
      });
    }
    if (action === '/ics' && m === 'GET') {
      const t = getTip(db, id);
      if (!t) return send(res, 404, { error: 'Tipp nicht gefunden' });
      const ics = tipToIcs(t, { publicUrl: PUBLIC_URL });
      if (!ics) return send(res, 404, { error: 'Kein Termin hinterlegt' });
      return send(res, 200, ics, {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${id.slice(0, 12)}.ics"`,
      });
    }
  }

  // Images (only for signed-in users, served from the data directory)
  const imgRoute = /^\/api\/bild\/([^/]+)$/.exec(p);
  if (imgRoute && m === 'GET') {
    const row = db.prepare('SELECT bild_file FROM tip WHERE id = ?').get(decodeURIComponent(imgRoute[1]));
    if (!row?.bild_file || row.bild_file.includes('/')) return send(res, 404, 'nicht gefunden');
    try {
      const data = await readFile(join(IMG_DIR, row.bild_file));
      const type = IMG_TYPES[extname(row.bild_file).slice(1)] || 'application/octet-stream';
      return send(res, 200, data, { 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' });
    } catch {
      return send(res, 404, 'nicht gefunden');
    }
  }

  // Venue logos (from the venue's own website, stored locally)
  const logoRoute = /^\/api\/logo\/([^/]+)$/.exec(p);
  if (logoRoute && m === 'GET') {
    const row = db.prepare("SELECT file FROM venue_logo WHERE venue = ? AND status = 'ok'").get(decodeURIComponent(logoRoute[1]));
    if (!row?.file || row.file.includes('/')) return send(res, 404, 'nicht gefunden');
    try {
      const data = await readFile(join(DATA_DIR, 'logos', row.file));
      const type = IMG_TYPES[extname(row.file).slice(1)] || 'application/octet-stream';
      // Logos are images only: no scripts even if someone opens an SVG directly.
      return send(res, 200, data, {
        'Content-Type': type, 'Cache-Control': 'private, max-age=86400',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:",
        'X-Content-Type-Options': 'nosniff',
      });
    } catch {
      return send(res, 404, 'nicht gefunden');
    }
  }

  // Map data: venues with coordinates for upcoming tips
  if (p === '/api/karte' && m === 'GET') {
    const today = todayVienna();
    const rows = db.prepare(`SELECT t.id, t.titel, t.venue, t.ort, t.sparte, t.termin_start, g.lat, g.lon
      FROM tip t JOIN geo g ON g.ort = (t.venue || '|' || t.ort)
      WHERE t.archived = 0 AND t.uninteressant = 0 AND g.status = 'ok' AND (t.termin_start IS NULL OR substr(t.termin_start,1,10) >= ?)`).all(today);
    return send(res, 200, rows);
  }

  // Profile and sources
  if (p === '/api/profil') {
    if (m === 'GET') return send(res, 200, listProfil(db));
    if (m === 'PUT') {
      return guarded(res, async () => {
        const body = await readJson(req);
        if (body.profil) replaceProfil(db, body.profil);
        if (body.quellen) replaceQuellen(db, body.quellen);
        return send(res, 200, listProfil(db));
      });
    }
  }

  // Categories (editable; the Sheet tab "Kategorien" is mirrored from here)
  if (p === '/api/kategorien') {
    if (m === 'GET') return send(res, 200, listKategorien(db));
    if (m === 'PUT') {
      return guarded(res, async () => {
        const body = await readJson(req);
        return send(res, 200, replaceKategorien(db, body.kategorien));
      });
    }
  }

  // Push
  if (p === '/api/push/key' && m === 'GET') return send(res, 200, { publicKey: publicKey(db) });
  if (p === '/api/push/subscribe' && m === 'POST') {
    return guarded(res, async () => {
      saveSubscription(db, await readJson(req));
      return send(res, 200, { ok: true });
    });
  }
  if (p === '/api/push/unsubscribe' && m === 'POST') {
    return guarded(res, async () => {
      removeSubscription(db, (await readJson(req)).endpoint);
      return send(res, 200, { ok: true });
    });
  }

  // Admin
  if (p === '/api/admin/sync' && m === 'POST') return send(res, 200, await runSync('manuell'));
  if (p === '/api/admin/test-push' && m === 'POST') {
    const r = await sendAll(db, { title: 'Kultur', body: 'Test-Benachrichtigung', url: '/#entdecken', badge: unreadCount(db), tag: 'test' });
    return send(res, 200, r);
  }
  if (p === '/api/admin/reenrich' && m === 'POST') {
    db.prepare('UPDATE tip SET angereichert_am = NULL').run();
    return send(res, 200, { ok: true, hinweis: 'Beim nächsten Sync neu angereichert' });
  }

  if (p.startsWith('/api/')) return send(res, 404, { error: 'nicht gefunden' });
  return serveStatic(res, p);
});

server.listen(PORT, '0.0.0.0', () => console.log(`[kultur] läuft auf Port ${PORT}, DB ${DB_PATH}`));

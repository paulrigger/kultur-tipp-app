// Kultur API + static PWA shell. Port 8093 (behind Caddy, TLS terminated there).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.mjs';
import { createLoginToken, consumeLoginToken, issueSession, hasSession, sessionCookie } from './auth.mjs';
import { listTips, getTip, setBewertung } from './tips.mjs';
import { syncOnce } from './sync.mjs';

// Reads a small JSON body (max 16 KB). Throws with a German message on error.
async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > 16 * 1024) throw new Error('Anfrage zu groß');
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new Error('Ungültiges JSON');
  }
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT || 8093);
const DB_PATH = process.env.DB_PATH || '/data/kultur.db';
const PUBLIC_URL = process.env.PUBLIC_URL || 'https://kultur.paulrigger.ddnsfree.com';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

const db = openDb(DB_PATH);

// Sheet sync config. Without SHEET_ID or key file the app runs, just without sync.
const SYNC_CFG = {
  sheetId: process.env.SHEET_ID,
  keyFile: process.env.GOOGLE_SA_KEY_FILE,
};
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

// First start without a session: print a single-use login link to the logs.
if (!db.prepare("SELECT 1 FROM settings WHERE key LIKE 'session:%' LIMIT 1").get()) {
  const token = createLoginToken(db);
  console.log(`[kultur] Login-Link (einmalig, gültig bis zur Nutzung): ${PUBLIC_URL}/login?t=${token}`);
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

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/api/health') return send(res, 200, { ok: true });

  if (url.pathname === '/login') {
    if (!consumeLoginToken(db, url.searchParams.get('t'))) {
      return send(res, 401, 'Link ungültig oder schon benutzt.');
    }
    const sid = issueSession(db);
    res.writeHead(302, { Location: '/', 'Set-Cookie': sessionCookie(sid) });
    return res.end();
  }

  // Shell and manifest/SW are public; all data routes need a session.
  if (url.pathname.startsWith('/api/') && !hasSession(db, req)) {
    return send(res, 401, { error: 'Anmeldung fehlt' });
  }

  if (url.pathname === '/api/admin/sync' && req.method === 'POST') {
    return send(res, 200, await runSync('manuell'));
  }

  if (url.pathname === '/api/tips' && req.method === 'GET') {
    return send(res, 200, listTips(db));
  }

  const m = /^\/api\/tips\/([^/]+)\/bewertung$/.exec(url.pathname);
  if (m && req.method === 'POST') {
    let body;
    try {
      body = await readJson(req);
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
    try {
      if (!setBewertung(db, decodeURIComponent(m[1]), body)) return send(res, 404, { error: 'Tipp nicht gefunden' });
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
    return send(res, 200, getTip(db, decodeURIComponent(m[1])));
  }

  if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'nicht gefunden' });

  return serveStatic(res, url.pathname);
});

server.listen(PORT, '0.0.0.0', () => console.log(`[kultur] läuft auf Port ${PORT}, DB ${DB_PATH}`));

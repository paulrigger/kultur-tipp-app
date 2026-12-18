// Sheet <-> SQLite synchronisation. SQLite is the truth; the Sheet is a mailbox.
//  1. Tabs Inbox and Feedback are created if missing (with header row).
//  2. One-time migration of Tipps, Profil, Quellen into SQLite.
//  3. Inbox rows with empty "importiert" are upserted (ratings are never overwritten), then marked.
//  4. Enrichment of tips without image/description (rate-limited, never blocks).
//  5. Geocoding of venues (cached, rate-limited).
//  6. Push: one batch push for new tips, VVK reminders.
//  7. Feedback tab rewritten; Profil and Quellen tabs mirrored from SQLite.
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import * as sheets from './sheets.mjs';
import { mapTippsRow, mapInboxRow, mapProfilRow, mapQuelleRow, INBOX_HEADER, PROFIL_HEADER } from './mapping.mjs';
import { buildFeedbackRows, FEEDBACK_COLUMNS } from './feedback.mjs';
import { enrichOne } from './enrich.mjs';
import { geocodePending } from './geo.mjs';
import { fetchPendingLogos } from './logos.mjs';
import { listKategorien } from './kategorien.mjs';
import { notifyImport, vvkReminders } from './push.mjs';

const QUELLEN_HEADER = ['Quelle', 'Ort / Typ', 'Priorität'];
const KATEGORIEN_HEADER = ['Kategorie', 'Schlüsselwörter (Sparte enthält)'];
const rowNo = (i) => i + 2; // row 1 is the header

export async function ensureTabs(cfg) {
  const titles = await sheets.getSheetTitles(cfg.keyFile, cfg.sheetId);
  for (const [title, header] of [['Inbox', INBOX_HEADER], ['Feedback', FEEDBACK_COLUMNS], ['Kategorien', KATEGORIEN_HEADER]]) {
    if (!titles.includes(title)) {
      await sheets.addSheet(cfg.keyFile, cfg.sheetId, title);
      await sheets.replaceRange(cfg.keyFile, cfg.sheetId, title, [header]);
    }
  }
}

// One-time import from the old Tipps/Profil/Quellen tabs. Idempotent via settings flag.
export async function migrateLegacy(db, cfg, now = new Date()) {
  if (db.prepare("SELECT 1 FROM settings WHERE key = 'migrated_v1'").get()) return { skipped: true };
  const migratedAt = now.toISOString();
  const tipps = await sheets.getRows(cfg.keyFile, cfg.sheetId, 'Tipps!A2:L');
  const profil = await sheets.getRows(cfg.keyFile, cfg.sheetId, 'Profil!A2:C');
  const quellen = await sheets.getRows(cfg.keyFile, cfg.sheetId, 'Quellen!A2:C');

  let t = 0, p = 0, q = 0;
  db.exec('BEGIN');
  try {
    const insTip = db.prepare(`INSERT OR IGNORE INTO tip
      (id, lauf, termin_raw, termin_start, titel, sparte, venue, ort, preis, link, kategorie, warum,
       bewertung, kommentar, bewertet_am, unread)
      VALUES (@id, @lauf, @termin_raw, @termin_start, @titel, @sparte, @venue, @ort, @preis, @link, @kategorie, @warum,
       @bewertung, @kommentar, @bewertet_am, @unread)`);
    for (const row of tipps) {
      const m = mapTippsRow(row, migratedAt);
      if (m) { insTip.run(m); t++; }
    }
    const insProfil = db.prepare('INSERT INTO profil_item (bereich, eintrag, quelle) VALUES (@bereich, @eintrag, @quelle)');
    for (const row of profil) {
      const m = mapProfilRow(row);
      if (m) { insProfil.run(m); p++; }
    }
    const insQuelle = db.prepare('INSERT OR REPLACE INTO quelle_item (name, ort, prioritaet) VALUES (@name, @ort, @prioritaet)');
    for (const row of quellen) {
      const m = mapQuelleRow(row);
      if (m) { insQuelle.run(m); q++; }
    }
    db.prepare("INSERT INTO settings (key, value) VALUES ('migrated_v1', ?)").run(migratedAt);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return { tipps: t, profil: p, quellen: q };
}

// Upserts Inbox rows without "importiert" stamp. Existing ratings are kept. Returns the new tips.
export async function importInbox(db, cfg, now = new Date()) {
  const rows = await sheets.getRows(cfg.keyFile, cfg.sheetId, 'Inbox!A2:S');
  const stamp = now.toISOString();
  const up = db.prepare(`INSERT INTO tip
    (id, lauf, termin_raw, termin_start, titel, sparte, venue, ort, preis, link, kategorie,
     beschreibung, warum, bild_url, vvk_bis, spotify_url, youtube_url, ticket_url, vvk_start, unread)
    VALUES (@id, @lauf, @termin_raw, @termin_start, @titel, @sparte, @venue, @ort, @preis, @link, @kategorie,
     @beschreibung, @warum, @bild_url, @vvk_bis, @spotify_url, @youtube_url, @ticket_url, @vvk_start, 1)
    ON CONFLICT(id) DO UPDATE SET
      lauf = excluded.lauf, termin_raw = excluded.termin_raw, termin_start = excluded.termin_start,
      titel = excluded.titel, sparte = excluded.sparte, venue = excluded.venue, ort = excluded.ort,
      preis = excluded.preis, link = excluded.link, kategorie = excluded.kategorie,
      beschreibung = COALESCE(excluded.beschreibung, tip.beschreibung),
      warum = COALESCE(excluded.warum, tip.warum),
      bild_url = COALESCE(excluded.bild_url, tip.bild_url),
      spotify_url = COALESCE(excluded.spotify_url, tip.spotify_url),
      youtube_url = COALESCE(excluded.youtube_url, tip.youtube_url),
      ticket_url = COALESCE(excluded.ticket_url, tip.ticket_url),
      vvk_start = COALESCE(excluded.vvk_start, tip.vvk_start),
      vvk_bis = excluded.vvk_bis`);
  const exists = db.prepare('SELECT 1 FROM tip WHERE id = ?');

  const fresh = [];
  for (let i = 0; i < rows.length; i++) {
    const m = mapInboxRow(rows[i]);
    if (!m || m.importiert) continue;
    const isNew = !exists.get(m.id);
    const { importiert, ...params } = m; // node:sqlite rejects parameters the statement does not use
    up.run(params);
    await sheets.setCell(cfg.keyFile, cfg.sheetId, 'Inbox', `O${rowNo(i)}`, stamp);
    if (isNew) fresh.push({ id: m.id, titel: m.titel });
  }
  return fresh;
}

// Enrichment: tips with a link and no image/description yet. Max `limit` per run, sequential.
export async function enrichPending(db, cfg, { limit = 10, wait = (ms) => new Promise((r) => setTimeout(r, ms)), enrich = enrichOne } = {}) {
  const imgDir = join(dirname(cfg.dbPath ?? '/data/kultur.db'), 'bilder');
  mkdirSync(imgDir, { recursive: true });
  const todo = db.prepare(`SELECT * FROM tip WHERE link IS NOT NULL AND link <> ''
    AND angereichert_am IS NULL ORDER BY termin_start IS NULL, termin_start LIMIT ?`).all(limit);
  const upd = db.prepare(`UPDATE tip SET
    beschreibung = COALESCE(?, beschreibung), beschreibung_quelle = COALESCE(?, beschreibung_quelle),
    bild_file = COALESCE(?, bild_file), bild_quelle = COALESCE(?, bild_quelle),
    termin_abweichung = COALESCE(?, termin_abweichung), angereichert_am = ?
    WHERE id = ?`);
  let done = 0, errors = 0;
  for (const tip of todo) {
    const patch = await enrich(tip, { imgDir });
    if (patch.error) errors++;
    upd.run(patch.beschreibung ?? null, patch.beschreibung_quelle ?? null, patch.bild_file ?? null,
      patch.bild_quelle ?? null, patch.termin_abweichung ?? null,
      new Date().toISOString(), tip.id);
    done++;
    await wait(1000);
  }
  return { bearbeitet: done, fehler: errors };
}

// Feedback tab: complete rewrite from SQLite (rated tips of the last 12 months).
export async function writeFeedback(db, cfg, now = new Date()) {
  const tips = db.prepare('SELECT * FROM tip WHERE bewertung IS NOT NULL').all();
  const rows = buildFeedbackRows(tips, now);
  await sheets.replaceRange(cfg.keyFile, cfg.sheetId, 'Feedback', [FEEDBACK_COLUMNS, ...rows]);
  return { rows: rows.length };
}

// Profil and Quellen tabs: read-only mirror of SQLite. Only written if SQLite has content.
export async function mirrorProfil(db, cfg) {
  const items = db.prepare('SELECT bereich, eintrag, quelle FROM profil_item ORDER BY id').all();
  const quellen = db.prepare('SELECT name, ort, prioritaet FROM quelle_item ORDER BY name').all();
  const out = {};
  if (items.length) {
    const values = items.map((r) => [r.bereich ?? '', r.eintrag ?? '', r.quelle ?? '']);
    await sheets.replaceRange(cfg.keyFile, cfg.sheetId, 'Profil', [PROFIL_HEADER, ...values]);
    out.profil = values.length;
  }
  // Quellen always mirrored, also when empty, so removed venues disappear from the Sheet too
  {
    const values = quellen.map((r) => [r.name ?? '', r.ort ?? '', r.prioritaet ?? '']);
    await sheets.replaceRange(cfg.keyFile, cfg.sheetId, 'Quellen', [QUELLEN_HEADER, ...values]);
    out.quellen = values.length;
  }
  // Categories: always mirrored (an empty list cannot occur, the app enforces at least one)
  const kats = listKategorien(db);
  if (kats.length) {
    const values = kats.map((k) => [k.name, k.woerter.join(', ')]);
    await sheets.replaceRange(cfg.keyFile, cfg.sheetId, 'Kategorien', [KATEGORIEN_HEADER, ...values]);
    out.kategorien = values.length;
  }
  return out;
}

// Full cycle. Guarded so that two runs never overlap. Each step is independent: one failing step does not stop the rest.
let running = false;
export async function syncOnce(db, cfg, { now = new Date(), deps = {} } = {}) {
  if (running) return { busy: true };
  running = true;
  const result = {};
  const step = async (name, fn) => {
    try { result[name] = await fn(); }
    catch (e) { result[name] = { error: e.message }; }
  };
  try {
    await step('tabs', () => ensureTabs(cfg));
    await step('migration', () => migrateLegacy(db, cfg, now));
    let fresh = [];
    await step('inbox', async () => { fresh = await importInbox(db, cfg, now); return { neu: fresh.length }; });
    await step('enrich', () => enrichPending(db, { ...cfg, dbPath: cfg.dbPath }, deps.enrich ? { enrich: deps.enrich } : {}));
    await step('logos', () => fetchPendingLogos(db, { dataDir: dirname(cfg.dbPath ?? '/data/kultur.db') }));
    await step('geo', () => geocodePending(db, {}));
    await step('push', async () => ({ import: await notifyImport(db, fresh, {}, now), ...(await vvkReminders(db, { now })) }));
    await step('feedback', () => writeFeedback(db, cfg, now));
    await step('mirror', () => mirrorProfil(db, cfg));
    return result;
  } finally {
    running = false;
  }
}

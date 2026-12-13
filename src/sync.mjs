// Sheet <-> SQLite synchronisation (Phase 1 + 2). SQLite is the truth; the Sheet is a mailbox.
//  1. Tabs Inbox and Feedback are created if missing (with header row).
//  2. One-time migration of Tipps, Profil, Quellen into SQLite.
//  3. Inbox rows with empty "importiert" are upserted (ratings are never overwritten), then marked.
//  4. Feedback tab is rewritten completely; Profil tab is mirrored from SQLite.
import * as sheets from './sheets.mjs';
import {
  mapTippsRow, mapInboxRow, mapProfilRow, mapQuelleRow,
  INBOX_HEADER, PROFIL_HEADER,
} from './mapping.mjs';
import { buildFeedbackRows, FEEDBACK_COLUMNS } from './feedback.mjs';

const FEEDBACK_HEADER = FEEDBACK_COLUMNS;

// Turns a 0-based row index into a 1-based A1 row number (row 0 = header, so data starts at row 2).
const rowNo = (i) => i + 2;

export async function ensureTabs(cfg) {
  const titles = await sheets.getSheetTitles(cfg.keyFile, cfg.sheetId);
  for (const [title, header] of [['Inbox', INBOX_HEADER], ['Feedback', FEEDBACK_HEADER]]) {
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

// Upserts Inbox rows that have no "importiert" stamp yet. Existing ratings are kept.
export async function importInbox(db, cfg, now = new Date()) {
  const rows = await sheets.getRows(cfg.keyFile, cfg.sheetId, 'Inbox!A2:O');
  const stamp = now.toISOString();
  const up = db.prepare(`INSERT INTO tip
    (id, lauf, termin_raw, termin_start, titel, sparte, venue, ort, preis, link, kategorie,
     beschreibung, warum, bild_url, vvk_bis, unread)
    VALUES (@id, @lauf, @termin_raw, @termin_start, @titel, @sparte, @venue, @ort, @preis, @link, @kategorie,
     @beschreibung, @warum, @bild_url, @vvk_bis, 1)
    ON CONFLICT(id) DO UPDATE SET
      lauf = excluded.lauf, termin_raw = excluded.termin_raw, termin_start = excluded.termin_start,
      titel = excluded.titel, sparte = excluded.sparte, venue = excluded.venue, ort = excluded.ort,
      preis = excluded.preis, link = excluded.link, kategorie = excluded.kategorie,
      beschreibung = COALESCE(excluded.beschreibung, tip.beschreibung),
      warum = COALESCE(excluded.warum, tip.warum),
      bild_url = COALESCE(excluded.bild_url, tip.bild_url),
      vvk_bis = excluded.vvk_bis`);

  let imported = 0;
  for (let i = 0; i < rows.length; i++) {
    const m = mapInboxRow(rows[i]);
    if (!m || m.importiert) continue;
    up.run(m);
    await sheets.setCell(cfg.keyFile, cfg.sheetId, 'Inbox', `O${rowNo(i)}`, stamp);
    imported++;
  }
  return { imported };
}

// Feedback tab: complete rewrite from SQLite (rated tips of the last 12 months).
export async function writeFeedback(db, cfg, now = new Date()) {
  const tips = db.prepare('SELECT * FROM tip WHERE bewertung IS NOT NULL').all();
  const rows = buildFeedbackRows(tips, now);
  await sheets.replaceRange(cfg.keyFile, cfg.sheetId, 'Feedback', [FEEDBACK_HEADER, ...rows]);
  return { rows: rows.length };
}

// Profil tab: read-only mirror of SQLite (the task must not edit it). Only written if SQLite has content.
export async function mirrorProfil(db, cfg) {
  const items = db.prepare('SELECT bereich, eintrag, quelle FROM profil_item ORDER BY id').all();
  if (!items.length) return { skipped: true };
  const values = items.map((r) => [r.bereich ?? '', r.eintrag ?? '', r.quelle ?? '']);
  await sheets.replaceRange(cfg.keyFile, cfg.sheetId, 'Profil', [PROFIL_HEADER, ...values]);
  return { rows: values.length };
}

// Full cycle. Guarded so that two runs never overlap.
let running = false;
export async function syncOnce(db, cfg, now = new Date()) {
  if (running) return { busy: true };
  running = true;
  try {
    await ensureTabs(cfg);
    const migration = await migrateLegacy(db, cfg, now);
    const inbox = await importInbox(db, cfg, now);
    const feedback = await writeFeedback(db, cfg, now);
    const profil = await mirrorProfil(db, cfg);
    return { migration, inbox, feedback, profil };
  } finally {
    running = false;
  }
}

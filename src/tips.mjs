// Tips, ratings and the saved list (Merkliste). Pure validation + SQLite access.
import { kategorieFor, regionFor } from './categories.mjs';

export const BEWERTUNGEN = ['👍', '👎', '🎟', '✓'];
export const KOMMENTAR_MAX = 2000;

// Returns a clean { bewertung, kommentar } or throws a RangeError with a German message.
export function validateBewertung(input) {
  const bewertung = input?.bewertung ?? null;
  if (bewertung !== null && !BEWERTUNGEN.includes(bewertung)) {
    throw new RangeError('Unbekannte Bewertung');
  }
  const kommentar = (input?.kommentar ?? '').toString().trim();
  if (kommentar.length > KOMMENTAR_MAX) {
    throw new RangeError(`Kommentar zu lang (max. ${KOMMENTAR_MAX} Zeichen)`);
  }
  return { bewertung, kommentar: kommentar || null };
}

// Sets rating + comment. Ohne Bewertung (null) wird die Bewertung gelöscht.
// Returns false if the tip does not exist.
export function setBewertung(db, id, input, now = new Date()) {
  const { bewertung, kommentar } = validateBewertung(input);
  const bewertet_am = bewertung || kommentar ? now.toISOString() : null;
  const res = db
    .prepare('UPDATE tip SET bewertung = ?, kommentar = ?, bewertet_am = ?, unread = 0 WHERE id = ?')
    .run(bewertung, kommentar, bewertet_am, id);
  return res.changes > 0;
}

// Saved list flag (Merk-Status). Returns false if the tip does not exist.
export function setGemerkt(db, id, gemerkt, now = new Date()) {
  const res = db
    .prepare('UPDATE tip SET gemerkt = ?, gemerkt_am = ? WHERE id = ?')
    .run(gemerkt ? 1 : 0, gemerkt ? now.toISOString() : null, id);
  return res.changes > 0;
}

// Marks a tip as "uninteressant" (hidden everywhere, never comes back from the sync). Undo with an=false.
export function setUninteressant(db, id, an, now = new Date()) {
  const res = db
    .prepare('UPDATE tip SET uninteressant = ?, uninteressant_am = ? WHERE id = ?')
    .run(an ? 1 : 0, an ? now.toISOString() : null, id);
  return res.changes > 0;
}

// Local calendar date (Europe/Vienna) as YYYY-MM-DD.
export function todayVienna(now = new Date()) {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Vienna' });
}

// Adds derived fields used by the UI. Pure.
export function decorate(t, today) {
  const past = !!(t.termin_start && t.termin_start.slice(0, 10) < today);
  return {
    ...t,
    kategorie_brief: kategorieFor(t.sparte),
    region: regionFor(t.ort),
    past,
    gemerkt: !!t.gemerkt,
    uninteressant: !!t.uninteressant,
    bild_url_local: t.bild_file ? `/api/bild/${encodeURIComponent(t.id)}` : null,
  };
}

export function getTip(db, id, now = new Date()) {
  const t = db.prepare('SELECT * FROM tip WHERE id = ?').get(id);
  return t ? decorate(t, todayVienna(now)) : null;
}

// Views: "feed" (upcoming + undated), "archiv" (past), "merkliste" (saved).
// Filters: kategorie (Brief category), region, unbewertet (only unrated).
export function listTips(db, opts = {}, now = new Date()) {
  const today = todayVienna(now);
  const rows = db.prepare('SELECT * FROM tip WHERE archived = 0 ORDER BY termin_start IS NULL, termin_start, titel').all();
  return rows
    .map((t) => decorate(t, today))
    .filter((t) => (opts.view === 'ausgeblendet' ? t.uninteressant : !t.uninteressant))
    .filter((t) => {
      if (opts.view === 'ausgeblendet') return true;
      if (opts.view === 'archiv') return t.past;
      if (opts.view === 'merkliste') return t.gemerkt && !t.past;
      return !t.past;
    })
    .filter((t) => !opts.kategorie || t.kategorie_brief === opts.kategorie)
    .filter((t) => !opts.region || t.region === opts.region)
    .filter((t) => !opts.unbewertet || !t.bewertung);
}

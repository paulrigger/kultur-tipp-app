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
// Past = the start time has already passed (Vienna time). A start without time (00:00) counts for the whole day.
export function isPast(terminStart, today, now = new Date()) {
  if (!terminStart) return false;
  const time = terminStart.slice(11, 16);
  if (!time || time === '00:00') return terminStart.slice(0, 10) < today;
  const nowLocal = now.toLocaleString('sv-SE', { timeZone: 'Europe/Vienna' }).slice(0, 16).replace(' ', 'T');
  return terminStart.slice(0, 16) < nowLocal;
}

export function decorate(t, today, now = new Date()) {
  const past = isPast(t.termin_start, today, now);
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
  return t ? decorate(t, todayVienna(now), now) : null;
}

// Views: "feed" (upcoming + undated), "archiv" (past), "merkliste" (saved).
// Filters: kategorie (Brief category), region, unbewertet (only unrated).
export function listTips(db, opts = {}, now = new Date()) {
  const today = todayVienna(now);
  const rows = db.prepare('SELECT * FROM tip WHERE archived = 0 ORDER BY termin_start IS NULL, termin_start, titel').all();
  const out = rows
    .map((t) => decorate(t, today, now))
    .filter((t) => (opts.view === 'ausgeblendet' ? t.uninteressant : !t.uninteressant))
    .filter((t) => {
      if (opts.view === 'ausgeblendet') return true;
      if (opts.view === 'archiv') return t.past;
      if (opts.view === 'merkliste') return t.gemerkt && !t.past;
      // Durchsehen: only what is not saved yet, upcoming, and undated tips for one week only.
      return !t.past && !t.gemerkt && (t.termin_start || isRecent(t.created_at, now));
    })
    .filter((t) => !opts.kategorie || t.kategorie_brief === opts.kategorie)
    .filter((t) => !opts.region || t.region === opts.region)
    .filter((t) => !opts.unbewertet || !t.bewertung);
  return dedupeTips(out);
}

const RECENT_DAYS = 7;
export function isRecent(createdAt, now = new Date()) {
  if (!createdAt) return true;
  const t = Date.parse(String(createdAt).replace(' ', 'T') + 'Z');
  if (Number.isNaN(t)) return true;
  return now.getTime() - t < RECENT_DAYS * 86400000;
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

// The same event sometimes arrives twice with a differently written date. Keep one per title, venue and start;
// the one the user already acted on wins, otherwise the first.
export function dedupeTips(list) {
  const best = new Map();
  for (const t of list) {
    const key = [norm(t.titel), norm(t.venue), (t.termin_start || t.termin_raw || '').slice(0, 16)].join('|');
    const prev = best.get(key);
    if (!prev) { best.set(key, t); continue; }
    if (!prev.bewertung && !prev.gemerkt && (t.bewertung || t.gemerkt)) best.set(key, t);
  }
  const keep = new Set(best.values());
  return list.filter((t) => keep.has(t));
}

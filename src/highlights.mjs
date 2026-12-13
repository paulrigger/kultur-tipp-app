// Highlights: the few upcoming tips most likely to fit the user (Profil keywords + own ratings).
// Pure: no I/O. Every pick carries its reasons, so the user sees why it was chosen.
import { KATEGORIEN } from './categories.mjs';

const STOP = new Set(['und', 'oder', 'mit', 'der', 'die', 'das', 'für', 'von', 'auch', 'bei', 'sowie', 'eine', 'einen', 'ganz', 'sehr', 'mehr', 'alle']);

// Turns Profil rows into keywords ("Italienische Cantautori, Gian Maria Testa" -> [italienische, cantautori, ...]).
export function profilKeywords(profil) {
  const words = new Set();
  for (const r of profil) {
    const text = `${r.bereich ?? ''} ${r.eintrag ?? ''}`.toLowerCase();
    for (const w of text.split(/[^a-zäöüß0-9]+/)) {
      if (w.length >= 4 && !STOP.has(w)) words.add(w);
    }
  }
  return [...words];
}

// Ratings tell us which categories the user likes or dislikes (counts only, not per tip text).
export function ratingProfile(tips) {
  const liked = {}, disliked = {};
  for (const t of tips) {
    if (!t.bewertung || !t.kategorie_brief) continue;
    if (t.bewertung === '👍' || t.bewertung === '✓') liked[t.kategorie_brief] = (liked[t.kategorie_brief] || 0) + 1;
    if (t.bewertung === '👎') disliked[t.kategorie_brief] = (disliked[t.kategorie_brief] || 0) + 1;
  }
  return { liked, disliked };
}

const daysBetween = (todayIso, startIso) => {
  const a = Date.parse(`${todayIso}T00:00:00Z`);
  const b = Date.parse(`${startIso.slice(0, 10)}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
};

// Scores one tip. Returns { score, reasons } or null if it must not be shown.
export function scoreTip(t, { keywords, ratings, today }) {
  // Never suggest things already decided: past, rejected, booked or visited.
  if (t.past || t.archived) return null;
  if (t.bewertung === '👎' || t.bewertung === '🎟' || t.bewertung === '✓') return null;

  let score = 0;
  const reasons = [];
  const haystack = [t.titel, t.sparte, t.warum, t.beschreibung, t.kategorie_brief].filter(Boolean).join(' ').toLowerCase();
  const hits = keywords.filter((k) => haystack.includes(k));
  if (hits.length) {
    score += Math.min(hits.length, 3) * 2;
    reasons.push(`passt zu: ${[...new Set(hits)].slice(0, 3).join(', ')}`);
  }
  const likedCount = ratings.liked[t.kategorie_brief] || 0;
  const dislikedCount = ratings.disliked[t.kategorie_brief] || 0;
  if (likedCount > dislikedCount) {
    score += 3;
    reasons.push(`du magst ${t.kategorie_brief}`);
  } else if (dislikedCount > likedCount) {
    score -= 4;
  }
  if (t.region === 'Vorarlberg') score += 1;
  if (t.termin_start) {
    const d = daysBetween(today, t.termin_start);
    if (d >= 0 && d <= 14) { score += 1; reasons.push(d === 0 ? 'heute' : `in ${d} Tagen`); }
  }
  if (score < 3) return null; // weak matches are not worth a highlight
  return { score, reasons };
}

// Picks up to `n` highlights, best first, one per venue so the list does not repeat one place.
export function pickHighlights(tips, { profil = [], ratedTips = [], today, n = 5 }) {
  const keywords = profilKeywords(profil);
  const ratings = ratingProfile(ratedTips);
  const scored = tips
    .map((t) => ({ t, s: scoreTip(t, { keywords, ratings, today }) }))
    .filter((x) => x.s)
    .sort((a, b) => b.s.score - a.s.score || (a.t.termin_start ?? '9').localeCompare(b.t.termin_start ?? '9'));
  const seen = new Set();
  const out = [];
  for (const { t, s } of scored) {
    const venue = t.venue || t.id;
    if (seen.has(venue)) continue;
    seen.add(venue);
    out.push({ ...t, highlight: { score: s.score, reasons: s.reasons.length ? s.reasons : ['neu in deiner Region'] } });
    if (out.length >= n) break;
  }
  return out;
}

export const HIGHLIGHT_KATEGORIEN = KATEGORIEN;

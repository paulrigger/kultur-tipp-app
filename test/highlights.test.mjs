import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profilKeywords, ratingProfile, scoreTip, pickHighlights } from '../src/highlights.mjs';

const today = '2026-12-13';
const base = { titel: 'X', sparte: '', kategorie_brief: 'Konzerte', region: 'Vorarlberg', termin_start: '2026-12-20T20:00', past: false, archived: 0, bewertung: null, venue: 'V' };

test('profilKeywords: Wörter aus Bereich und Eintrag, ohne Füllwörter', () => {
  const k = profilKeywords([{ bereich: 'Musik', eintrag: 'Italienische Cantautori, Gian Maria Testa und Jazz' }]);
  assert.ok(k.includes('italienische'));
  assert.ok(k.includes('cantautori'));
  assert.ok(k.includes('jazz'));
  assert.ok(!k.includes('und'));
});

test('ratingProfile zählt Mag-Bewertungen je Kategorie', () => {
  const r = ratingProfile([
    { kategorie_brief: 'Konzerte', bewertung: '👍' },
    { kategorie_brief: 'Theater', bewertung: '👎' },
    { kategorie_brief: 'Konzerte', bewertung: '✓' },
  ]);
  assert.equal(r.liked.Konzerte, 2);
  assert.equal(r.disliked.Theater, 1);
});

test('scoreTip: Vergangenes, Abgelehntes und Gebuchtes wird nie vorgeschlagen', () => {
  const ratings = { liked: {}, disliked: {} };
  assert.equal(scoreTip({ ...base, past: true }, { keywords: ['konzert'], ratings, today }), null);
  assert.equal(scoreTip({ ...base, bewertung: '👎' }, { keywords: ['konzert'], ratings, today }), null);
  assert.equal(scoreTip({ ...base, bewertung: '🎟' }, { keywords: ['konzert'], ratings, today }), null);
});

test('scoreTip: schwache Treffer fallen raus, starke bleiben mit Begründung', () => {
  const ratings = { liked: { Konzerte: 2 }, disliked: {} };
  const s = scoreTip({ ...base, titel: 'Jazz im Rössle' }, { keywords: ['jazz'], ratings, today });
  assert.ok(s && s.score >= 3);
  assert.ok(s.reasons.some((r) => r.startsWith('passt zu')));
  assert.equal(scoreTip({ ...base, titel: 'Irgendwas', kategorie_brief: 'Film', region: 'DE', termin_start: '2027-06-01T20:00' }, { keywords: ['jazz'], ratings, today }), null);
});

test('pickHighlights: höchstens 5, je Veranstaltungsort nur einer', () => {
  const profil = [{ bereich: 'Musik', eintrag: 'Jazz' }];
  const tips = [
    { ...base, id: '1', titel: 'Jazz A', venue: 'Rössle' },
    { ...base, id: '2', titel: 'Jazz B', venue: 'Rössle' },
    { ...base, id: '3', titel: 'Jazz C', venue: 'Spielboden' },
    { ...base, id: '4', titel: 'Jazz D', venue: 'Kammgarn' },
    { ...base, id: '5', titel: 'Jazz E', venue: 'Sohm' },
    { ...base, id: '6', titel: 'Jazz F', venue: 'Theater' },
    { ...base, id: '7', titel: 'Jazz G', venue: 'Museum' },
  ];
  const out = pickHighlights(tips, { profil, ratedTips: [], today, n: 5 });
  assert.equal(out.length, 5);
  assert.equal(new Set(out.map((t) => t.venue)).size, 5);
  assert.ok(out.every((t) => t.highlight.reasons.length > 0));
});

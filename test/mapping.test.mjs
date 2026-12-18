import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tipId, parseTermin, mapTippsRow, mapInboxRow, mapProfilRow, mapQuelleRow } from '../src/mapping.mjs';

test('tipId ist normalisiert (Groß/Klein, Leerzeichen) und stabil', () => {
  assert.equal(tipId(' Konzert ', '03.11.2026'), tipId('konzert', '03.11.2026 '));
  assert.notEqual(tipId('Konzert', '03.11.2026'), tipId('Konzert', '04.11.2026'));
  assert.equal(tipId('A', 'B').length, 40);
});

test('parseTermin: deutsches Datum mit Wochentag und Uhrzeit', () => {
  assert.equal(parseTermin('Di 03.11.2026 12:15'), '2026-11-03T12:15');
  assert.equal(parseTermin('3.11.2026'), '2026-11-03T00:00');
});

test('parseTermin: ISO-Datum und Unbekanntes', () => {
  assert.equal(parseTermin('2026-11-04T20:00'), '2026-11-04T20:00');
  assert.equal(parseTermin('bald'), null);
  assert.equal(parseTermin(''), null);
  assert.equal(parseTermin(null), null);
});

test('mapTippsRow: Spalten A bis L, Bewertung nur bei gültigen Werten', () => {
  const row = ['01.11.2026', 'Di 03.11.2026 12:15', 'Konzert', 'Konzert', 'Montforthaus', 'Feldkirch',
    'frei', 'https://x', 'Diese Woche', 'Warum', '👍', 'toll'];
  const m = mapTippsRow(row, '2026-12-13T00:00:00.000Z');
  assert.equal(m.titel, 'Konzert');
  assert.equal(m.termin_start, '2026-11-03T12:15');
  assert.equal(m.bewertung, '👍');
  assert.equal(m.kommentar, 'toll');
  assert.equal(m.bewertet_am, '2026-12-13T00:00:00.000Z');
  assert.equal(m.id, tipId('Konzert', 'Di 03.11.2026 12:15'));
});

test('mapTippsRow: unbekannte Bewertung wird verworfen, leere Zeile ignoriert', () => {
  const m = mapTippsRow(['', '', 'X', '', '', '', '', '', '', '', 'Vielleicht'], 'now');
  assert.equal(m.bewertung, null);
  assert.equal(m.bewertet_am, null);
  assert.equal(mapTippsRow(['01.11.2026', '', ''], 'now'), null);
});

test('mapInboxRow: fehlende id wird berechnet, importiert bleibt erhalten', () => {
  const m = mapInboxRow(['', 'lauf', 'Mi 04.11.2026 20:00', 'Kabarett', 'Kabarett', 'Spielboden', 'Dornbirn',
    '', 'https://x', 'Vorausplanen', '', '', '', '', '2026-12-13T10:00:00Z']);
  assert.equal(m.id, tipId('Kabarett', 'Mi 04.11.2026 20:00'));
  assert.equal(m.importiert, '2026-12-13T10:00:00Z');
  assert.equal(m.termin_start, '2026-11-04T20:00');
});

test('mapInboxRow: Zeile ohne Titel wird übersprungen', () => {
  assert.equal(mapInboxRow(['', '', '', '']), null);
});

test('mapProfilRow und mapQuelleRow: Spalten, leere Zeilen', () => {
  assert.deepEqual(mapProfilRow(['Musik', 'Cantautori', 'Paul']), { bereich: 'Musik', eintrag: 'Cantautori', quelle: 'Paul' });
  assert.equal(mapProfilRow(['', '', 'nur Quelle']), null);
  assert.deepEqual(mapQuelleRow(['Spielboden', 'Dornbirn', 'hoch']), { name: 'Spielboden', ort: 'Dornbirn', prioritaet: 'hoch' });
  assert.equal(mapQuelleRow([]), null);
});

test('mapInboxRow: vvk_start (Spalte S) wird als Datum übernommen', () => {
  const row = ['', 'l', 'Mi 04.11.2027 20:00', 'Konzert', 'Konzert', 'V', 'Dornbirn', '20 €', 'https://x.at/e', 'Vorausplanen', '', '', '', '', '', '', '', '', '15.03.2027'];
  assert.equal(mapInboxRow(row).vvk_start, '2027-03-15');
  assert.equal(mapInboxRow(row.slice(0, 18).concat([''])).vvk_start, null);
});

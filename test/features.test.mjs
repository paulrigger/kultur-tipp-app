import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tipToIcs } from '../src/ics.mjs';
import { parseJsonLdEvent, extractEventInfo, terminNotiz, enrichOne } from '../src/enrich.mjs';
import { distanceKm, geoKey } from '../src/geo.mjs';
import { replaceProfil, replaceQuellen } from '../src/profil.mjs';
import { openDb } from '../src/db.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const tempDb = () => openDb(join(tmpdir(), `kultur-feat-${randomUUID()}.db`));

test('tipToIcs: gültige Kalenderdatei mit Start, Ort und Link', () => {
  const ics = tipToIcs({ id: 'abc', titel: 'Konzert, Heft; Nr.1', termin_start: '2026-11-03T12:15', venue: 'Montforthaus', ort: 'Feldkirch', link: 'https://x.at' }, { now: new Date('2026-12-13T10:00:00Z') });
  assert.match(ics, /BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20261103T1215/);
  assert.match(ics, /SUMMARY:Konzert\\, Heft\\; Nr\.1/);
  assert.match(ics, /LOCATION:Montforthaus\\, Feldkirch/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
});

test('tipToIcs: ohne Termin keine Datei', () => {
  assert.equal(tipToIcs({ id: 'x', titel: 'Y', termin_start: null }), null);
});

test('parseJsonLdEvent findet Event auch im @graph', () => {
  const html = `<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":"Event","name":"X","image":["https://img/a.jpg"],"description":" Schön ","startDate":"2026-11-04T20:00"}]}</script>`;
  const ev = parseJsonLdEvent(html);
  assert.equal(ev.image, 'https://img/a.jpg');
  assert.equal(ev.description, 'Schön');
  assert.equal(ev.startDate, '2026-11-04T20:00');
});

test('parseJsonLdEvent: kaputtes JSON wird übersprungen', () => {
  assert.equal(parseJsonLdEvent('<script type="application/ld+json">{kaputt</script>'), null);
});

test('extractEventInfo: Fallback auf og:-Meta', () => {
  const html = '<meta property="og:image" content="https://img/og.jpg"><meta name="description" content="Text">';
  const info = extractEventInfo(html);
  assert.equal(info.image, 'https://img/og.jpg');
  assert.equal(info.description, 'Text');
});

test('terminNotiz: nur bei echter Abweichung', () => {
  assert.equal(terminNotiz('2026-11-04T20:00', '2026-11-04T20:00:00+01:00'), null);
  assert.match(terminNotiz('2026-11-04T20:00', '2026-11-05T20:00'), /Seite nennt/);
  assert.equal(terminNotiz(null, '2026-11-05T20:00'), null);
});

test('enrichOne: Beschreibung und Bild aus der Seite, Sheet-Bild gewinnt', async () => {
  const html = '<meta property="og:image" content="/bild.jpg"><meta property="og:description" content="Seitentext">';
  const got = [];
  const patch = await enrichOne(
    { id: 't', link: 'https://ex.at/event', beschreibung: null, bild_url: null, bild_file: null, termin_start: null },
    { imgDir: '/tmp/x', fetchPageFn: async () => html, downloadFn: async (url) => { got.push(url); return 't.jpg'; } },
  );
  assert.equal(patch.beschreibung, 'Seitentext');
  assert.equal(patch.bild_file, 't.jpg');
  assert.deepEqual(got, ['https://ex.at/bild.jpg']);

  const withSheetImg = await enrichOne(
    { id: 't', link: 'https://ex.at/event', bild_url: 'https://sheet/bild.png', termin_start: null },
    { imgDir: '/tmp/x', fetchPageFn: async () => html, downloadFn: async (url) => { got.push(url); return 't.png'; } },
  );
  assert.equal(withSheetImg.bild_quelle, 'sheet');
});

test('enrichOne: Fehler wird zurückgegeben, nie geworfen', async () => {
  const patch = await enrichOne({ id: 't', link: 'https://ex.at' }, { fetchPageFn: async () => { throw new Error('Timeout'); } });
  assert.equal(patch.error, 'Timeout');
  assert.deepEqual(await enrichOne({ id: 't', link: null }), { skipped: 'kein Link' });
});

test('distanceKm: Bregenz – Dornbirn ungefähr 10 km', () => {
  const d = distanceKm({ lat: 47.5031, lon: 9.7471 }, { lat: 47.4125, lon: 9.7430 });
  assert.ok(d > 9 && d < 11, `Distanz ${d}`);
  assert.equal(distanceKm({ lat: 1, lon: 1 }, { lat: 1, lon: 1 }), 0);
});

test('geoKey trimmt', () => {
  assert.equal(geoKey(' Spielboden ', 'Dornbirn '), 'Spielboden|Dornbirn');
});

test('replaceProfil und replaceQuellen: validieren, speichern, ersetzen', () => {
  const db = tempDb();
  assert.equal(replaceProfil(db, [{ bereich: 'Musik', eintrag: 'Jazz' }, { bereich: '', eintrag: '' }]), 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM profil_item').get().n, 1);
  replaceQuellen(db, [{ name: 'Spielboden', ort: 'Dornbirn', prioritaet: 'unsinn' }]);
  assert.equal(db.prepare('SELECT prioritaet FROM quelle_item').get().prioritaet, 'mittel');
  assert.throws(() => replaceProfil(db, 'nein'), RangeError);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractLogoUrl, extractLogoCandidates, siteOf, initialsOf } from '../src/logos.mjs';

test('extractLogoCandidates: alle Kandidaten, ohne Dubletten, in Reihenfolge', () => {
  const html = '<meta property="og:logo" content="/l.svg"><link rel="icon" href="/f.ico"><link rel="apple-touch-icon" href="/t.png"><link rel="icon" href="/t.png">';
  assert.deepEqual(extractLogoCandidates(html, 'https://x.at/'), ['https://x.at/l.svg', 'https://x.at/t.png', 'https://x.at/f.ico']);
});

test('extractLogoUrl: apple-touch-icon vor favicon, relative URLs werden aufgelöst', () => {
  const html = '<link rel="icon" href="/fav.ico"><link rel="apple-touch-icon" href="img/touch.png">';
  assert.equal(extractLogoUrl(html, 'https://spielboden.at/'), 'https://spielboden.at/img/touch.png');
});

test('extractLogoUrl: og:logo hat Vorrang', () => {
  const html = '<meta property="og:logo" content="https://x.at/logo.svg"><link rel="icon" href="/f.png">';
  assert.equal(extractLogoUrl(html, 'https://x.at/'), 'https://x.at/logo.svg');
});

test('extractLogoUrl: nichts gefunden -> null', () => {
  assert.equal(extractLogoUrl('<html></html>', 'https://x.at/'), null);
});

test('siteOf: Wurzel der Veranstalter-Seite', () => {
  assert.equal(siteOf('https://www.spielboden.at/programm/abc?x=1'), 'https://www.spielboden.at/');
  assert.equal(siteOf('mailto:x@y'), null);
  assert.equal(siteOf('kein link'), null);
});

test('initialsOf: Initialen oder Kürzel', () => {
  assert.equal(initialsOf('Kammgarn Hard'), 'KH');
  assert.equal(initialsOf('Spielboden'), 'SP');
  assert.equal(initialsOf('Vorarlberger Landesmuseum'), 'VL');
  assert.equal(initialsOf(''), '?');
});

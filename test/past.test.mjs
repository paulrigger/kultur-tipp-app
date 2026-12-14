import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPast } from '../src/tips.mjs';

// Vienna is UTC+1 in December: 19:00 UTC = 20:00 local.
const at = (iso) => new Date(iso);

test('heute, Uhrzeit schon vorbei: vergangen', () => {
  assert.equal(isPast('2026-12-13T19:00', '2026-12-13', at('2026-12-13T19:00:00Z')), true); // 20:00 Wien, Termin 19:00
});

test('heute, Uhrzeit noch nicht vorbei: nicht vergangen', () => {
  assert.equal(isPast('2026-12-13T21:00', '2026-12-13', at('2026-12-13T19:00:00Z')), false);
});

test('gestern: vergangen, morgen: nicht vergangen', () => {
  assert.equal(isPast('2026-12-12T20:00', '2026-12-13', at('2026-12-13T10:00:00Z')), true);
  assert.equal(isPast('2026-12-14T20:00', '2026-12-13', at('2026-12-13T10:00:00Z')), false);
});

test('ohne Uhrzeit (00:00) zählt der ganze Tag', () => {
  assert.equal(isPast('2026-12-13T00:00', '2026-12-13', at('2026-12-13T22:00:00Z')), false);
  assert.equal(isPast('2026-12-12T00:00', '2026-12-13', at('2026-12-13T10:00:00Z')), true);
});

test('ohne Termin nie vergangen', () => {
  assert.equal(isPast(null, '2026-12-13'), false);
});

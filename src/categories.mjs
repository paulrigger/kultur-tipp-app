// Brief categories and region derivation (pure, testable).
// Categories and keyword rules live in SQLite and are editable in the app (Profil -> Kategorien).
// The defaults below are only the seed for the first start.
export const DEFAULT_KATEGORIEN = ['Ausstellungen', 'Theater', 'Konzerte', 'Musik', 'Tanz', 'Film', 'Literatur', 'Performance', 'Kunst', 'Sonstiges'];

// Keyword rules: a Sparte matching a word goes to that category (first match wins by order).
export const DEFAULT_WOERTER = {
  Ausstellungen: ['ausstell', 'museum', 'galerie'],
  Tanz: ['tanz', 'dance'],
  Konzerte: ['konzert', 'concert', 'jazz', 'liederabend'],
  Musik: ['musik', 'music', 'klassik'],
  Theater: ['theater', 'kabarett', 'bühne', 'buehne', 'schauspiel', 'oper'],
  Film: ['film', 'kino'],
  Literatur: ['literatur', 'lesung', 'buch', 'vortrag'],
  Performance: ['performance', 'installation'],
  Kunst: ['kunst'],
};

// Active state, replaced by the server after loading from SQLite (or editing in the app).
let active = { kategorien: [...DEFAULT_KATEGORIEN], regeln: defaultRegeln() };

function defaultRegeln() {
  return Object.entries(DEFAULT_WOERTER).map(([kategorie, woerter]) => ({ kategorie, woerter }));
}

export function setKategorien(kategorien, regeln) {
  active = { kategorien: [...kategorien], regeln: regeln.map((r) => ({ kategorie: r.kategorie, woerter: r.woerter.map((w) => w.toLowerCase()) })) };
}

export function getKategorien() {
  return active.kategorien;
}

export function getRegeln() {
  return active.regeln;
}

export function kategorieFor(sparte) {
  const s = (sparte ?? '').toLowerCase();
  for (const r of active.regeln) {
    if (!active.kategorien.includes(r.kategorie)) continue;
    if (r.woerter.some((w) => w && s.includes(w))) return r.kategorie;
  }
  return active.kategorien.includes('Sonstiges') ? 'Sonstiges' : (active.kategorien[active.kategorien.length - 1] ?? 'Sonstiges');
}

// Region from the venue/place text. Default Vorarlberg (the app's home region).
const CH = /zürich|zuerich|schweiz|st\.? gallen|chur|winterthur|luzern|bern|basel|\bch\b/i;
const DE = /lindau|friedrichshafen|kempten|konstanz|ravensburg|memmingen|\bde\b/i;
export function regionFor(ort) {
  const s = ort ?? '';
  if (CH.test(s)) return 'CH';
  if (DE.test(s)) return 'DE';
  return 'Vorarlberg';
}

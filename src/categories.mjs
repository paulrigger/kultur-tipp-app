// Brief categories and region derivation (pure, testable).
// Sheet "Sparte" (free text) -> one Brief category. Unknown -> "Sonstiges".
// Change the table to re-map; the rule is first match on the lowercased Sparte.
export const KATEGORIEN = ['Ausstellungen', 'Theater', 'Konzerte', 'Musik', 'Tanz', 'Film', 'Literatur', 'Performance', 'Kunst', 'Sonstiges'];

const RULES = [
  [/ausstell|museum|galerie/, 'Ausstellungen'],
  [/tanz|dance/, 'Tanz'],
  [/konzert|concert|jazz|liederabend/, 'Konzerte'],
  [/musik|music|klassik/, 'Musik'],
  [/theater|kabarett|bühne|buehne|schauspiel|oper/, 'Theater'],
  [/film|kino/, 'Film'],
  [/literatur|lesung|buch|vortrag/, 'Literatur'],
  [/performance|installation/, 'Performance'],
  [/kunst/, 'Kunst'],
];

export function kategorieFor(sparte) {
  const s = (sparte ?? '').toLowerCase();
  for (const [re, cat] of RULES) if (re.test(s)) return cat;
  return 'Sonstiges';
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

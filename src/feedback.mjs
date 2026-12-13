// Feedback rows for the Sheet tab "Feedback" (Phase 2).
// Rule: all rated tips of the last 12 months, rewritten completely on each run.
export const FEEDBACK_COLUMNS = [
  'id', 'termin', 'titel', 'sparte', 'venue', 'ort', 'preis',
  'kategorie', 'bewertung', 'kommentar', 'bewertet_am',
];

// Pure: takes tip rows and a reference date, returns arrays matching FEEDBACK_COLUMNS.
export function buildFeedbackRows(tips, now = new Date()) {
  const cutoff = new Date(now);
  cutoff.setFullYear(cutoff.getFullYear() - 1);
  return tips
    .filter((t) => t.bewertung && t.bewertet_am && new Date(t.bewertet_am) >= cutoff)
    .sort((a, b) => (b.bewertet_am ?? '').localeCompare(a.bewertet_am ?? ''))
    .map((t) => [
      t.id, t.termin_raw ?? '', t.titel ?? '', t.sparte ?? '', t.venue ?? '', t.ort ?? '',
      t.preis ?? '', t.kategorie ?? '', t.bewertung, t.kommentar ?? '', t.bewertet_am,
    ]);
}

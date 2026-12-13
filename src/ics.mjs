// Calendar export (.ics) for one tip. Pure: no I/O.
const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (iso) => iso.replace(/[-:]/g, '').slice(0, 15); // 2026-11-03T12:15 -> 20261103T1215

// Returns the iCalendar text, or null if the tip has no start time.
export function tipToIcs(t, { now = new Date(), publicUrl = '' } = {}) {
  if (!t.termin_start) return null;
  const start = stamp(t.termin_start);
  const endSrc = t.termin_ende ?? null;
  const end = endSrc ? stamp(endSrc) : null;
  const dtstamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//kultur-app//DE',
    'BEGIN:VEVENT',
    `UID:${esc(t.id)}@kultur`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART:${start}`,
    end ? `DTEND:${end}` : null,
    `SUMMARY:${esc(t.titel)}`,
    `LOCATION:${esc([t.venue, t.ort].filter(Boolean).join(', '))}`,
    t.link || publicUrl ? `URL:${esc(t.link || publicUrl)}` : null,
    t.beschreibung ? `DESCRIPTION:${esc(t.beschreibung)}` : null,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.filter(Boolean).join('\r\n') + '\r\n';
}

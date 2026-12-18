// Pure mapping from Sheet rows to SQLite rows (no I/O, testable offline).
import { createHash } from 'node:crypto';
import { BEWERTUNGEN } from './tips.mjs';
import { cleanText } from './text.mjs';

const MONTHS = {};

// Normalized id per spec: sha1(lowercase, trimmed "titel|termin").
export function tipId(titel, termin) {
  const norm = `${(titel ?? '').trim().toLowerCase()}|${(termin ?? '').trim().toLowerCase()}`;
  return createHash('sha1').update(norm).digest('hex');
}

// Tolerant German date parser: "Di 03.11.2026 12:15", "03.11.2026", "2026-11-03T19:30".
// Returns ISO string (local time as written, no zone) or null.
export function parseTermin(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  let m = /(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4] ?? '00'}:${m[5] ?? '00'}`;
  m = /(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(s);
  if (m) {
    const [, d, mo, y, h, mi] = m;
    return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}T${(h ?? '00').padStart(2, '0')}:${mi ?? '00'}`;
  }
  return null;
}

// Sheet cells: entities decoded, empty or "null" cells become null.
const clean = (v) => cleanText(v);

// Tipps tab: A Lauf | B Termin | C Was/Wer | D Sparte | E Venue | F Ort | G Preis | H Link | I Kategorie | J Warum | K Bewertung | L Kommentar
export function mapTippsRow(row, migratedAt) {
  const [lauf, termin, titel, sparte, venue, ort, preis, link, kategorie, warum, bewertungRaw, kommentar] = row.map(clean).concat(Array(12).fill(null)).slice(0, 12);
  if (!titel) return null;
  const bewertung = BEWERTUNGEN.includes(bewertungRaw) ? bewertungRaw : null;
  return {
    id: tipId(titel, termin),
    lauf, termin_raw: termin, termin_start: parseTermin(termin),
    titel, sparte, venue, ort, preis, link, kategorie, warum,
    bewertung,
    kommentar,
    // Bewertungsdatum ist im Sheet nicht erfasst. Migrationszeitpunkt als Näherung.
    bewertet_am: bewertung || kommentar ? migratedAt : null,
    unread: 0,
  };
}

// Inbox tab: A id | B lauf | C termin | D titel | E sparte | F venue | G ort | H preis | I link | J kategorie | K beschreibung | L warum | M bild_url | N vvk_bis | O importiert
export function mapInboxRow(row) {
  const c = row.map(clean).concat(Array(19).fill(null)).slice(0, 19);
  const [idRaw, lauf, termin, titel, sparte, venue, ort, preis, link, kategorie, beschreibung, warum, bild_url, vvk_bis] = c;
  if (!titel) return null;
  return {
    id: idRaw ?? tipId(titel, termin),
    lauf, termin_raw: termin, termin_start: parseTermin(termin),
    titel, sparte, venue, ort, preis, link, kategorie,
    beschreibung, warum, bild_url,
    // VVK-Ende als ISO-Datum (YYYY-MM-DD), damit die Erinnerung rechnen kann. Unlesbares wird leer.
    vvk_bis: vvk_bis ? (parseTermin(vvk_bis)?.slice(0, 10) ?? null) : null,
    importiert: c[14],
    // P: direkter Spotify-Link (Interpret/Album), Q: direkter YouTube-Link. Leer = App zeigt eine Suche.
    spotify_url: c[15] && /^https?:\/\//i.test(c[15]) ? c[15] : null,
    youtube_url: c[16] && /^https?:\/\//i.test(c[16]) ? c[16] : null,
    // R: direkter Ticket-Link (Vorverkauf/Kasse). Leer = kein eigener Ticket-Link.
    ticket_url: c[17] && /^https?:\/\//i.test(c[17]) ? c[17] : null,
    // S: Beginn des Vorverkaufs als Datum (yyyy-mm-dd), wenn der Veranstalter ihn schon veröffentlicht hat.
    vvk_start: c[18] ? (parseTermin(c[18])?.slice(0, 10) ?? null) : null,
  };
}

// Profil tab: A Bereich | B Eintrag | C Quelle
export function mapProfilRow(row) {
  const [bereich, eintrag, quelle] = row.map(clean).concat(Array(3).fill(null)).slice(0, 3);
  if (!bereich && !eintrag) return null;
  return { bereich, eintrag, quelle };
}

// Quellen tab: A Quelle | B Ort/Typ | C Priorität
export function mapQuelleRow(row) {
  const [name, ort, prioritaet] = row.map(clean).concat(Array(3).fill(null)).slice(0, 3);
  if (!name) return null;
  return { name, ort, prioritaet };
}

export const INBOX_HEADER = ['id', 'lauf', 'termin', 'titel', 'sparte', 'venue', 'ort', 'preis', 'link', 'kategorie', 'beschreibung', 'warum', 'bild_url', 'vvk_bis', 'importiert', 'spotify_url', 'youtube_url', 'ticket_url', 'vvk_start'];
export const PROFIL_HEADER = ['Bereich', 'Eintrag', 'Quelle'];

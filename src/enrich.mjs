// Enrichment from the event page (Phase 1). Never blocks an import: errors are logged and skipped.
// Order: JSON-LD schema.org/Event -> og:/twitter: meta. Image and description from the Sheet win over the page.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanText } from './text.mjs';

const UA = 'kultur-app/0.1 (private Kulturtipps; contact: owner)';
const MAX_HTML = 2 * 1024 * 1024;
const MAX_IMG = 5 * 1024 * 1024;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
// Logos may also be vector or icon files. Event pictures never are (site logos are SVG and would be wrong there).
export const LOGO_EXT = { ...EXT, 'image/svg+xml': 'svg', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico' };

// Pure: extracts the first schema.org Event from JSON-LD blocks (also inside @graph or arrays).
export function parseJsonLdEvent(html) {
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const isEvent = (o) => {
    const t = o?.['@type'];
    return Array.isArray(t) ? t.includes('Event') : t === 'Event';
  };
  const walk = (node) => {
    if (!node || typeof node !== 'object') return null;
    if (isEvent(node)) return node;
    for (const v of Array.isArray(node) ? node : [node['@graph'], ...Object.values(node)]) {
      const hit = walk(v);
      if (hit) return hit;
    }
    return null;
  };
  for (const raw of blocks) {
    let data;
    try { data = JSON.parse(raw.trim()); } catch { continue; }
    const ev = walk(data);
    if (ev) {
      const image = Array.isArray(ev.image) ? ev.image[0] : ev.image;
      return {
        image: typeof image === 'string' ? image : image?.url ?? null,
        description: typeof ev.description === 'string' ? ev.description.trim() : null,
        startDate: typeof ev.startDate === 'string' ? ev.startDate : null,
        location: typeof ev.location?.name === 'string' ? ev.location.name : null,
      };
    }
  }
  return null;
}

// Pure: reads a meta tag's content by property or name.
export function parseMeta(html, key) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, 'i');
  const tag = html.match(re)?.[0];
  const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
  return content ? content.trim() : null;
}

// Pure: combines JSON-LD and meta into one suggestion. Prefers JSON-LD.
export function extractEventInfo(html) {
  const ld = parseJsonLdEvent(html) ?? {};
  return {
    image: ld.image || parseMeta(html, 'og:image') || parseMeta(html, 'twitter:image'),
    description: ld.description || parseMeta(html, 'og:description') || parseMeta(html, 'description'),
    startDate: ld.startDate ?? null,
    source: ld.image || ld.description ? 'jsonld' : 'og',
  };
}

// Pure: is the page date the same day/time as the Sheet date? Returns a short note or null.
export function terminNotiz(sheetStart, pageStart) {
  if (!sheetStart || !pageStart) return null;
  const a = sheetStart.slice(0, 16);
  const b = pageStart.slice(0, 16);
  if (a === b) return null;
  return `Seite nennt ${pageStart.slice(0, 16).replace('T', ' ')}`;
}

// Fetches the event page with a timeout and a size cap.
export async function fetchPage(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(15_000), redirect: 'follow' });
  if (!res.ok) throw new Error(`Seite ${res.status}`);
  const text = await res.text();
  return text.length > MAX_HTML ? text.slice(0, MAX_HTML) : text;
}

// Downloads an image into dir and returns the file name, or null if not an image or too big.
export async function downloadImage(url, dir, id, { types = EXT } = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15_000), redirect: 'follow' });
  if (!res.ok) throw new Error(`Bild ${res.status}`);
  const type = (res.headers.get('content-type') || '').split(';')[0].trim();
  const ext = types[type];
  if (!ext) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_IMG) return null;
  mkdirSync(dir, { recursive: true });
  const name = `${id}.${ext}`;
  writeFileSync(join(dir, name), buf);
  return name;
}

// Enriches one tip row. Returns a patch object; caller writes it. Never throws (returns { error }).
export async function enrichOne(tip, { imgDir, fetchPageFn = fetchPage, downloadFn = downloadImage } = {}) {
  if (!tip.link || !/^https?:\/\//i.test(tip.link)) return { skipped: 'kein Link' };
  try {
    const html = await fetchPageFn(tip.link);
    const info = extractEventInfo(html);
    const patch = {};
    const desc = cleanText(info.description);
    if (!tip.beschreibung && desc) {
      patch.beschreibung = desc.slice(0, 400);
      patch.beschreibung_quelle = info.source === 'jsonld' ? 'jsonld' : 'og';
    }
    const imgUrl = tip.bild_url || info.image;
    if (imgUrl && !tip.bild_file) {
      try {
        const absolute = new URL(imgUrl, tip.link).toString();
        const file = await downloadFn(absolute, imgDir, tip.id);
        if (file) { patch.bild_file = file; patch.bild_quelle = tip.bild_url ? 'sheet' : 'seite'; }
      } catch (e) {
        patch.bild_fehler = e.message;
      }
    }
    const note = terminNotiz(tip.termin_start, info.startDate);
    if (note) patch.termin_abweichung = note;
    return patch;
  } catch (e) {
    return { error: e.message };
  }
}

// Venue logos: taken from the venue's own website (the origin of the tip's event link), stored locally.
// No logo found -> the UI shows the venue's initials on a neutral square. Never an invented logo.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fetchPage, downloadImage, LOGO_EXT } from './enrich.mjs';

// Pure: picks the best logo-like image URL from a page. Order: apple-touch-icon, og:logo, icon.
export function extractLogoUrl(html, baseUrl) {
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  const pick = (re) => {
    for (const tag of links) {
      if (!re.test(tag)) continue;
      const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
      if (href) return href;
    }
    return null;
  };
  const href = pick(/rel=["'][^"']*apple-touch-icon[^"']*["']/i) || pick(/rel=["'](?:icon|shortcut icon)["']/i);
  const og = html.match(/<meta[^>]+property=["']og:logo["'][^>]*content=["']([^"']+)["']/i)?.[1];
  const raw = og || href;
  if (!raw) return null;
  try { return new URL(raw, baseUrl).toString(); } catch { return null; }
}

// Pure: the website root for a tip link (https://spielboden.at/...) -> https://spielboden.at/
export function siteOf(link) {
  try {
    const u = new URL(link);
    return /^https?:$/.test(u.protocol) ? `${u.origin}/` : null;
  } catch { return null; }
}

// Pure: initials for the neutral fallback square ("Kammgarn Hard" -> "KH", "Spielboden" -> "SP").
export function initialsOf(venue) {
  const words = (venue ?? '').split(/[\s\-–&/]+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

// Pure: all logo-like URLs of a page, best first (og:logo, apple-touch-icon, then icon links).
export function extractLogoCandidates(html, baseUrl) {
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  const hrefs = (re) => links.filter((t) => re.test(t))
    .map((t) => t.match(/href=["']([^"']+)["']/i)?.[1]).filter(Boolean);
  const og = [...html.matchAll(/<meta[^>]+property=["']og:logo["'][^>]*content=["']([^"']+)["']/gi)].map((m) => m[1]);
  const raw = [...og,
    ...hrefs(/rel=["'][^"']*apple-touch-icon/i),
    ...hrefs(/rel=["'](?:icon|shortcut icon)["']/i)];
  const out = [];
  for (const r of raw) {
    try { const u = new URL(r, baseUrl).toString(); if (!out.includes(u)) out.push(u); } catch { /* skip */ }
  }
  return out;
}

const RETRY_DAYS = 7;

// Downloads logos for venues: a new venue, or one whose last try failed more than RETRY_DAYS ago.
// Tries the home page's logo links, then /apple-touch-icon.png and /favicon.ico. Max `limit` per run.
export async function fetchPendingLogos(db, { dataDir, limit = 8, wait = (ms) => new Promise((r) => setTimeout(r, ms)), fetchPageFn = fetchPage, downloadFn = downloadImage, now = new Date() } = {}) {
  const dir = join(dataDir, 'logos');
  mkdirSync(dir, { recursive: true });
  const cutoff = new Date(now.getTime() - RETRY_DAYS * 86400000).toISOString();
  const todo = db.prepare(`SELECT venue, MIN(link) AS link FROM tip
    WHERE venue IS NOT NULL AND venue <> '' AND link IS NOT NULL AND link <> ''
    AND venue NOT IN (
      SELECT venue FROM venue_logo WHERE status = 'ok'
      UNION SELECT venue FROM venue_logo WHERE status <> 'ok' AND geprueft_am > ?
    ) GROUP BY venue LIMIT ?`).all(cutoff, limit);
  const put = db.prepare('INSERT OR REPLACE INTO venue_logo (venue, file, quelle_url, status, geprueft_am) VALUES (?, ?, ?, ?, ?)');
  let ok = 0, none = 0;
  for (const r of todo) {
    const site = siteOf(r.link);
    const stamp = new Date().toISOString();
    let file = null, status = 'keins';
    const name = Buffer.from(r.venue).toString('hex').slice(0, 40);
    const candidates = [];
    try {
      if (site) {
        try { candidates.push(...extractLogoCandidates(await fetchPageFn(site), site)); }
        catch { status = 'fehler'; }
        candidates.push(new URL('/apple-touch-icon.png', site).toString(), new URL('/favicon.ico', site).toString());
      }
    } catch { status = 'fehler'; }
    for (const url of candidates) {
      try {
        const got = await downloadFn(url, dir, name, { types: LOGO_EXT });
        if (got) { file = got; status = 'ok'; break; }
      } catch { /* try the next candidate */ }
      await wait(300);
    }
    put.run(r.venue, file, site, status, stamp);
    if (status === 'ok') ok++; else none++;
    await wait(1000);
  }
  return { geladen: ok, ohne_logo: none };
}

// Adds logo_url / initials to tip rows. Pure apart from the one query.
export function attachLogos(db, tips) {
  const rows = db.prepare("SELECT venue, file FROM venue_logo WHERE status = 'ok'").all();
  const files = new Map(rows.map((r) => [r.venue, r.file]));
  return tips.map((t) => {
    const file = t.venue ? files.get(t.venue) : null;
    return {
      ...t,
      logo_url: file ? `/api/logo/${encodeURIComponent(t.venue)}` : null,
      venue_kuerzel: initialsOf(t.venue),
    };
  });
}

export function logoPath(dataDir, file) {
  const p = join(dataDir, 'logos', file);
  return existsSync(p) ? p : null;
}

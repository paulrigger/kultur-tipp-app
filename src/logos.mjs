// Venue logos: taken from the venue's own website (the origin of the tip's event link), stored locally.
// No logo found -> the UI shows the venue's initials on a neutral square. Never an invented logo.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fetchPage, downloadImage } from './enrich.mjs';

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

// Downloads logos for venues that have no entry yet. Max `limit` per run.
export async function fetchPendingLogos(db, { dataDir, limit = 5, wait = (ms) => new Promise((r) => setTimeout(r, ms)), fetchPageFn = fetchPage, downloadFn = downloadImage } = {}) {
  const dir = join(dataDir, 'logos');
  mkdirSync(dir, { recursive: true });
  const todo = db.prepare(`SELECT venue, MIN(link) AS link FROM tip
    WHERE venue IS NOT NULL AND venue <> '' AND link IS NOT NULL AND link <> ''
    AND venue NOT IN (SELECT venue FROM venue_logo) GROUP BY venue LIMIT ?`).all(limit);
  const put = db.prepare('INSERT OR REPLACE INTO venue_logo (venue, file, quelle_url, status, geprueft_am) VALUES (?, ?, ?, ?, ?)');
  let ok = 0, none = 0;
  for (const r of todo) {
    const site = siteOf(r.link);
    const now = new Date().toISOString();
    let file = null, status = 'keins';
    try {
      if (site) {
        const html = await fetchPageFn(site);
        const logoUrl = extractLogoUrl(html, site);
        if (logoUrl) {
          const name = `${Buffer.from(r.venue).toString('hex').slice(0, 40)}`;
          const got = await downloadFn(logoUrl, dir, name);
          if (got) { file = got; status = 'ok'; }
        }
      }
    } catch {
      status = 'fehler'; // retried later? no: keep the row so we do not hammer the site; reset by hand if needed
    }
    put.run(r.venue, file, site, status, now);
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

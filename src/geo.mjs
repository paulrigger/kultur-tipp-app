// Venue coordinates for "In der Nähe" (Phase: Karte). Geocoding via OpenStreetMap Nominatim.
// Policy: max 1 request per second, identifying User-Agent (no personal data). Results cached in table geo.
// Key = "venue|ort". The user's own position never leaves the device.

const UA = 'kultur-app/0.1 (private Kulturtipps)';

export const geoKey = (venue, ort) => `${(venue ?? '').trim()}|${(ort ?? '').trim()}`;

// Pure: great-circle distance in km.
export function distanceKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Looks up one place. Returns { lat, lon } or null. Throws on network errors.
export async function nominatim(query, fetchFn = fetch) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=at,ch,de&q=${encodeURIComponent(query)}`;
  const res = await fetchFn(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'de' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const [hit] = await res.json();
  return hit ? { lat: Number(hit.lat), lon: Number(hit.lon) } : null;
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Geocodes all venues that have no cache entry yet, at most `limit` per run, 1 request per second.
export async function geocodePending(db, { limit = 20, lookup = nominatim, wait = pause } = {}) {
  const rows = db.prepare(`SELECT DISTINCT venue, ort FROM tip WHERE venue IS NOT NULL AND venue <> ''`).all();
  const have = new Set(db.prepare('SELECT ort FROM geo').all().map((r) => r.ort));
  const todo = rows.filter((r) => !have.has(geoKey(r.venue, r.ort))).slice(0, limit);
  const put = db.prepare('INSERT OR REPLACE INTO geo (ort, lat, lon, status, geprueft_am) VALUES (?, ?, ?, ?, ?)');
  let ok = 0, missing = 0, failed = 0;
  for (const r of todo) {
    const key = geoKey(r.venue, r.ort);
    const now = new Date().toISOString();
    const queries = [`${r.venue}, ${r.ort}`, r.ort].filter(Boolean);
    try {
      let hit = null;
      for (const q of queries) {
        hit = await lookup(q);
        await wait(1100);
        if (hit) break;
      }
      if (hit) { put.run(key, hit.lat, hit.lon, 'ok', now); ok++; }
      else { put.run(key, null, null, 'nicht_gefunden', now); missing++; }
    } catch {
      failed++; // try again on the next run, nothing cached
    }
  }
  return { ok, nicht_gefunden: missing, fehler: failed, offen: rows.length - todo.length - ok - missing - failed };
}

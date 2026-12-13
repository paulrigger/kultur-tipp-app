// Text cleanup for scraped and pasted text (pure). Decodes HTML entities and drops empty or "null" values.
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’' };

export function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => safeChar(parseInt(h, 16), m))
    .replace(/&#(\d+);/g, (m, d) => safeChar(parseInt(d, 10), m))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m);
}

function safeChar(code, fallback) {
  try { return String.fromCodePoint(code); } catch { return fallback; }
}

// Returns the cleaned string, or null when nothing useful is left.
export function cleanText(v) {
  const t = decodeEntities(v ?? '').replace(/\s+/g, ' ').trim();
  if (t === '' || t.toLowerCase() === 'null' || t.toLowerCase() === 'undefined') return null;
  return t;
}

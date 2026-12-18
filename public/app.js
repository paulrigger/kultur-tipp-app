// Kultur PWA: typographic menu, editorial feed, categories, map, saved list + calendar, poster detail, profile.
// Vanilla JS, no build step. Server data is written with textContent only (never innerHTML).
const app = document.getElementById('app');
const menu = document.getElementById('menu');
const menuOpen = document.getElementById('menu-open');
const menuClose = document.getElementById('menu-close');
const progress = document.getElementById('progress');

const AREAS = ['entdecken', 'kategorien', 'naehe', 'merkliste'];
const AREA_TITLES = { entdecken: 'Entdecken', kategorien: 'Kategorien', naehe: 'In der Nähe', merkliste: 'Merkliste', archiv: 'Archiv', einstellungen: 'Einstellungen' };
const BEWERTUNGEN = ['👍', '👎', '🎟', '✓'];
// Stored values stay the same (👍 👎 🎟 ✓); only the display changes: label + own icon, no emoji.
const LABELS = { '👍': 'Gefällt', '👎': 'Kritisch', '🎟': 'War dort', '✓': 'Gesehen' };
const SVGNS = 'http://www.w3.org/2000/svg';

// Icons in the brand colours (black, cobalt, orange). Drawn as SVG, no emoji, no images.
function ratingIcon(key) {
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'rating-ico');
  const shape = (tag, attrs) => {
    const n = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  if (key === '👍') { // Gefällt: blue asterisk with an orange cross
    svg.append(
      shape('path', { d: 'M24 6 V42 M8 15 L40 33 M8 33 L40 15', stroke: '#244BFA', 'stroke-width': '5', 'stroke-linecap': 'butt' }),
      shape('path', { d: 'M12 12 L36 36 M36 12 L12 36', stroke: '#FF542D', 'stroke-width': '4' }),
      shape('circle', { cx: '24', cy: '24', r: '3.5', fill: '#111' }));
  } else if (key === '👎') { // Kritisch: black block and an orange wedge
    svg.append(
      shape('path', { d: 'M8 8 H18 V40 H8 Z', fill: '#111' }),
      shape('path', { d: 'M20 10 L42 10 L38 42 L20 42 Z', fill: '#FF542D' }),
      shape('path', { d: 'M24 18 L40 26 L26 40 Z', fill: '#111' }));
  } else if (key === '🎟') { // War dort: orange ticket with a perforation
    svg.append(
      shape('path', { d: 'M6 16 Q10 12 14 16 L16 12 H32 L34 16 Q38 12 42 16 V32 Q38 36 34 32 L32 36 H16 L14 32 Q10 36 6 32 Z', fill: '#FF542D' }),
      shape('path', { d: 'M24 14 V34', stroke: '#111', 'stroke-width': '2.5', 'stroke-dasharray': '3 3' }));
  } else if (key === '✓') { // Gesehen: black bar, cobalt circle with a slash
    svg.append(
      shape('path', { d: 'M4 30 L30 12 L36 18 L10 36 Z', fill: '#111' }),
      shape('circle', { cx: '32', cy: '30', r: '12', fill: '#244BFA' }),
      shape('path', { d: 'M24 38 L40 22', stroke: '#111', 'stroke-width': '4' }));
  }
  return svg;
}
const TAGCOLOR = { Ausstellungen: 'blue', Theater: 'orange', Konzerte: 'pink', Musik: 'yellow', Tanz: 'orange', Film: '', Literatur: 'blue', Performance: 'pink', Kunst: 'blue', Sonstiges: '' };
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const state = {
  filters: { kategorie: '', region: '', unbewertet: false },
  meta: null,
  monthOffset: 0,
  selectedDay: null,
};

// ---- Helpers --------------------------------------------------------------

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'checked') node.checked = !!v;
    else if (k === 'disabled') node.disabled = !!v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    credentials: 'same-origin',
  });
  if (res.status === 401) throw new Error('Nicht angemeldet – bitte den Login-Link öffnen.');
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Fehler ${res.status}`);
  return body;
}

// Termin as shown on the poster: keeps the original text, adds nothing invented.
// "Fr 22.01.2027 20:30" from the parsed start; without a known time only the date. Raw text as fallback.
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
function terminText(t) {
  if (!t.termin_start) return t.termin_raw || '';
  const [d, tm = '00:00'] = t.termin_start.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const wd = WD[new Date(y, mo - 1, da).getDay()];
  const ddmm = `${String(da).padStart(2, '0')}.${String(mo).padStart(2, '0')}.${y}`;
  return tm === '00:00' ? `${wd} ${ddmm}` : `${wd} ${ddmm} ${tm}`;
}
// A price only if there is one: placeholders such as "s. Link", "unbekannt" or "k.A." are left out.
const PREIS_PLATZHALTER = /^(unbekannt|s\.?\s*link|k\.?\s*a\.?|-+|—|n\.?\s*a\.?|null)$/i;
function preisText(t) {
  const p = (t.preis ?? '').trim();
  return p && !PREIS_PLATZHALTER.test(p) ? p : null;
}
const dayKey = (t) => (t.termin_start ? t.termin_start.slice(0, 10) : null);

// Category tag: tapping it filters the feed by that category (the tag sits inside a list button, so stop the tap there).
function tagFor(t) {
  const name = t.kategorie_brief || 'Sonstiges';
  return el('span', {
    class: `tag ${TAGCOLOR[name] || ''} tag-link`.trim(), role: 'button', tabindex: '0', title: `Nur ${name} anzeigen`,
    onclick: (e) => { e.preventDefault(); e.stopPropagation(); state.filters.kategorie = name; location.hash = '#entdecken'; route(); },
  }, name);
}

// Active filters shown at the top of the feed; each one has an × to remove it.
function activeFilterBar() {
  const f = state.filters;
  const items = [];
  if (f.kategorie) items.push({ label: f.kategorie, off: () => { f.kategorie = ''; location.hash = '#entdecken'; route(); } });
  if (f.region) items.push({ label: f.region, off: () => { f.region = ''; renderMenuFilter(); route(); } });
  if (f.unbewertet) items.push({ label: 'nur unbewertet', off: () => { f.unbewertet = false; renderMenuFilter(); route(); } });
  if (!items.length) return null;
  return el('div', { class: 'active-filters', role: 'group', 'aria-label': 'Aktive Filter' },
    items.map((it) => el('button', { class: 'chip on', onclick: it.off, 'aria-label': `Filter ${it.label} entfernen` },
      it.label, el('span', { class: 'x', 'aria-hidden': 'true' }, '×'))));
}

function setBadge(n) {
  if (!('setAppBadge' in navigator)) return;
  (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

async function refreshMeta() {
  try {
    state.meta = await api('/api/meta');
    setBadge(state.meta.unread);
  } catch { /* offline or logged out: keep last state */ }
}

// ---- Menu -----------------------------------------------------------------

function currentArea() {
  const h = location.hash.replace(/^#/, '').split('/')[0];
  if (AREAS.includes(h) || ['archiv', 'einstellungen'].includes(h)) return h;
  if (h === 'kategorie' || h === 'tipp') return 'kategorien';
  return 'entdecken';
}

function openMenu() {
  renderMenuFilter();
  menu.classList.add('open');
  menu.setAttribute('aria-hidden', 'false');
  menuOpen.setAttribute('aria-expanded', 'true');
  markActive();
  menu.querySelector('.menu-item[aria-current="page"]')?.focus();
}

function closeMenu({ restoreFocus = true } = {}) {
  menu.classList.remove('open');
  menu.setAttribute('aria-hidden', 'true');
  menuOpen.setAttribute('aria-expanded', 'false');
  if (restoreFocus) menuOpen.focus();
}

function markActive() {
  const area = currentArea();
  menu.querySelectorAll('.menu-item').forEach((b) => {
    if (b.dataset.area === area) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  const idx = AREAS.indexOf(area);
  progress.querySelectorAll('span').forEach((s, i) => s.setAttribute('aria-current', String(i === idx)));
  progress.hidden = idx < 0;
}

menuOpen.addEventListener('click', openMenu);
menuClose.addEventListener('click', () => closeMenu());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.classList.contains('open')) closeMenu(); });
menu.querySelectorAll('[data-area]').forEach((b) => {
  b.addEventListener('click', () => {
    location.hash = `#${b.dataset.area}`;
    closeMenu({ restoreFocus: false });
  });
});

// No swipe between areas: a swipe belongs to the entry under the finger (merken / verwerfen). Areas are chosen in the menu.

// ---- Routing --------------------------------------------------------------

window.addEventListener('hashchange', route);
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type === 'navigate' && e.data.url) {
    const hash = e.data.url.includes('#') ? e.data.url.slice(e.data.url.indexOf('#')) : '#entdecken';
    location.hash = hash;
  }
});

function route() {
  markActive();
  window.scrollTo(0, 0);
  const [head, ...rest] = location.hash.replace(/^#/, '').split('/');
  if (head === 'tipp' && rest[0]) return showDetail(decodeURIComponent(rest.join('/')));
  if (head === 'kategorie' && rest[0]) return showFeed({ kategorie: decodeURIComponent(rest.join('/')) });
  switch (head) {
    case 'kategorien': return showKategorien();
    case 'naehe': return showNaehe();
    case 'merkliste': return showMerkliste(rest[0] === 'kalender');
    case 'archiv': return showArchiv();
    case 'einstellungen': return rest[0] ? showEinstellungenBereich(rest[0]) : showEinstellungenUebersicht();
    case 'profil': location.hash = '#einstellungen'; return;
    case 'highlights': showFeed({}); return openHighlights();
    default: return showFeed({});
  }
}

// ---- Entdecken --------------------------------------------------------------

// Filters live in the menu (not on the feed). Changing one re-renders the current view.
function renderMenuFilter() {
  const box = document.getElementById('menu-filter');
  if (!box) return;
  const f = state.filters;
  const regs = state.meta?.regionen ?? [];
  const chip = (label, active, onclick) => el('button', { class: 'chip', 'aria-pressed': String(active), onclick }, label);
  box.replaceChildren(
    el('p', { class: 'kicker' }, 'Filter'),
    el('div', { class: 'chips', role: 'group', 'aria-label': 'Region' },
      chip('Alle', !f.region, () => { f.region = ''; renderMenuFilter(); route(); }),
      ...regs.map((r) => chip(r, f.region === r, () => { f.region = f.region === r ? '' : r; renderMenuFilter(); route(); }))),
    el('div', { class: 'chips', role: 'group', 'aria-label': 'Bewertung' },
      chip(f.unbewertet ? 'Nur unbewertet ✓' : 'Nur unbewertet', f.unbewertet, () => { f.unbewertet = !f.unbewertet; renderMenuFilter(); route(); })),
  );
}

function activeFilterNote() {
  const f = state.filters;
  const parts = [f.region, f.unbewertet ? 'nur unbewertet' : ''].filter(Boolean);
  return parts.length ? el('p', { class: 'note' }, `Filter aktiv: ${parts.join(' · ')} (im Menü änderbar)`) : null;
}

// Tiny venue logo next to the category tag. Only real logos; no logo means nothing shown in the list.
function venueTiny(t) {
  if (!t.logo_url) return null;
  return el('img', { class: 'venue-tiny', src: t.logo_url, alt: t.venue || '', title: t.venue || '', loading: 'lazy' });
}

// Venue logo from the venue's own site, or the venue's initials on a neutral square (never an invented logo).
function venueMark(t, size = 'sm') {
  if (t.logo_url) return el('img', { class: `venue-logo ${size}`, src: t.logo_url, alt: t.venue || '', loading: 'lazy' });
  return el('span', { class: `venue-mark ${size}`, 'aria-hidden': 'true', title: t.venue || '' }, t.venue_kuerzel || '?');
}

// List entry: text left, small picture right with the venue's logo small in its corner.
// Swipe left (more than 90 px) marks the tip as uninteressant and removes it, with undo.
// Deterministic but irregular: about every fourth tip with a picture gets the large layout.
// The same tip always looks the same, but the rhythm of the list does not repeat.
function hashId(s) {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

function feedItem(t, big = false) {
  if (t.bild_url_local && (big || hashId(t.id) % 4 === 0)) return feedItemLarge(t);
  const thumb = el('div', { class: 'thumb' },
    t.bild_url_local ? el('img', { class: 'thumb-img', src: t.bild_url_local, alt: '', loading: 'lazy' }) : phShapes(t));
  const btn = el('button', { class: `feed-item${big ? ' lead-item' : ''}`, onclick: () => { location.hash = `#tipp/${encodeURIComponent(t.id)}`; } },
    el('div', { class: 'row' },
      el('div', { class: 'row-text' },
        el('div', { class: 'titel' }, t.unread ? el('span', { class: 'dot', title: 'ungelesen' }) : null, t.titel || '(ohne Titel)'),
        el('div', { class: 'meta' }, [t.venue, terminText(t), preisText(t)].filter(Boolean).join(' · ')),
      ),
      thumb,
    ),
    el('div', { class: 'tags' }, venueTiny(t), tagFor(t), t.gemerkt ? el('span', { class: 'tag pink' }, 'Gemerkt') : null,
      t.bewertung ? el('span', { class: 'tag' }, LABELS[t.bewertung]) : null),
  );
  const wrap = feedWrap(btn, t, swipeHints());
  swipeToHide(btn, t, wrap);
  return wrap;
}

// Large entry: the picture full width, title and meta underneath. Same swipe and tap behaviour as the small one.
function feedItemLarge(t) {
  const btn = el('button', { class: 'feed-item large', onclick: () => { location.hash = `#tipp/${encodeURIComponent(t.id)}`; } },
    el('div', { class: 'big-img' }, el('img', { src: t.bild_url_local, alt: '', loading: 'lazy' })),
    el('div', { class: 'titel' }, t.unread ? el('span', { class: 'dot', title: 'ungelesen' }) : null, t.titel || '(ohne Titel)'),
    el('div', { class: 'meta' }, [t.venue, terminText(t), preisText(t)].filter(Boolean).join(' · ')),
    el('div', { class: 'tags' }, venueTiny(t), tagFor(t), t.gemerkt ? el('span', { class: 'tag pink' }, 'Gemerkt') : null,
      t.bewertung ? el('span', { class: 'tag' }, LABELS[t.bewertung]) : null),
  );
  const wrap = feedWrap(btn, t, swipeHints());
  swipeToHide(btn, t, wrap);
  return wrap;
}

// Geometric colour field for entries without a picture: colour from the category, shape from the tip.
const CATCOL = { Ausstellungen: '#244BFA', Theater: '#FF542D', Konzerte: '#F47DAA', Musik: '#F4D342', Tanz: '#FF542D', Film: '#111111', Literatur: '#244BFA', Performance: '#F47DAA', Kunst: '#F4D342', Party: '#F47DAA', Kinder: '#F4D342', Sonstiges: '#111111' };
function phShapes(t) {
  return el('div', { class: 'ph', style: `background:${CATCOL[t.kategorie_brief] || '#111111'}`, 'aria-hidden': 'true' },
    el('span', { class: `ph-shape s${hashId(t.id) % 4}` }));
}

// Fixed buttons under each entry (for desktop, where there is no swipe): "Merken" and "Verwerfen".
async function decide(t, wrap, kind) {
  const id = encodeURIComponent(t.id);
  try {
    if (kind === 'merken') {
      await api(`/api/tips/${id}/merken`, { method: 'POST', body: JSON.stringify({ gemerkt: true }) });
      wrap.remove();
      showUndo(t, { text: 'Gemerkt', undo: () => api(`/api/tips/${id}/merken`, { method: 'POST', body: JSON.stringify({ gemerkt: false }) }) });
    } else {
      await api(`/api/tips/${id}/uninteressant`, { method: 'POST', body: JSON.stringify({ an: true }) });
      wrap.remove();
      showUndo(t);
    }
  } catch (e) {
    showUndo({ titel: e.message }, { text: 'Fehler', undo: async () => {} });
  }
}

function feedWrap(btn, t, hints) {
  const wrap = el('div', { class: 'feed-wrap' },
    hints,
    btn,
    el('div', { class: 'item-actions' },
      el('button', { class: 'act merken', onclick: (e) => { e.stopPropagation(); decide(t, wrap, 'merken'); } }, 'Merken'),
      el('button', { class: 'act verwerfen', onclick: (e) => { e.stopPropagation(); decide(t, wrap, 'verwerfen'); } }, 'Verwerfen')));
  return wrap;
}

// The two signs revealed under the card while it is dragged: links "Merken", rechts "Verwerfen".
function swipeHints() {
  return [
    el('div', { class: 'swipe-hint merken', 'aria-hidden': 'true' }, el('span', { class: 'sh-mark' }), el('span', {}, 'Merken')),
    el('div', { class: 'swipe-hint verwerfen', 'aria-hidden': 'true' }, el('span', {}, 'Verwerfen'), el('span', { class: 'sh-x' }, '×')),
  ];
}

function swipeToHide(btn, t, wrap) {
  let x0 = null, dx = 0, moved = false;
  const hMerken = wrap.querySelector('.swipe-hint.merken');
  const hVerwerfen = wrap.querySelector('.swipe-hint.verwerfen');
  const resetHints = () => {
    hMerken.style.opacity = 0; hVerwerfen.style.opacity = 0;
    hMerken.classList.remove('armed'); hVerwerfen.classList.remove('armed');
  };
  btn.addEventListener('pointerdown', (e) => { x0 = e.clientX; dx = 0; moved = false; });
  btn.addEventListener('pointermove', (e) => {
    if (x0 === null) return;
    dx = e.clientX - x0;
    if (Math.abs(dx) > 8) moved = true;
    if (!moved) return;
    btn.style.transform = `translateX(${Math.max(-140, Math.min(140, dx))}px)`;
    btn.style.background = 'var(--c-bg)';
    const k = Math.min(1, Math.abs(dx) / 90);
    hMerken.style.opacity = dx > 0 ? k : 0;
    hVerwerfen.style.opacity = dx < 0 ? k : 0;
    hMerken.classList.toggle('armed', dx > 90);
    hVerwerfen.classList.toggle('armed', dx < -90);
  });
  btn.addEventListener('pointerup', async () => {
    if (x0 === null) return;
    x0 = null;
    resetHints();
    if (dx < -90) {
      try {
        await api(`/api/tips/${encodeURIComponent(t.id)}/uninteressant`, { method: 'POST', body: JSON.stringify({ an: true }) });
        wrap.remove();
        showUndo(t);
      } catch (e) { btn.style.transform = ''; }
    } else if (dx > 90) {
      // Nach rechts: merken. Der Tipp wandert in die Merkliste und ist aus dem Durchsehen raus.
      try {
        await api(`/api/tips/${encodeURIComponent(t.id)}/merken`, { method: 'POST', body: JSON.stringify({ gemerkt: true }) });
        wrap.remove();
        showUndo(t, { text: 'Gemerkt', undo: () => api(`/api/tips/${encodeURIComponent(t.id)}/merken`, { method: 'POST', body: JSON.stringify({ gemerkt: false }) }) });
      } catch (e) { btn.style.transform = ''; }
    } else {
      btn.style.transform = '';
      btn.style.background = '';
    }
  });
  btn.addEventListener('pointercancel', () => { x0 = null; btn.style.transform = ''; });
  // A drag must not count as a tap.
  btn.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
}

let undoTimer = null;
function showUndo(t, { text = 'Ausgeblendet', undo = null } = {}) {
  document.getElementById('undo')?.remove();
  const bar = el('div', { id: 'undo', class: 'undo', role: 'status' },
    el('span', {}, `${text}: ${t.titel || 'Tipp'}`),
    el('button', { class: 'linkish', onclick: async () => {
      try { await (undo ? undo() : api(`/api/tips/${encodeURIComponent(t.id)}/uninteressant`, { method: 'POST', body: JSON.stringify({ an: false }) })); } catch { /* ignore */ }
      bar.remove();
      route();
    } }, 'Rückgängig'));
  document.body.append(bar);
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => bar.remove(), 5000);
}

async function showFeed({ kategorie = '' }) {
  app.replaceChildren(el('p', { class: 'muted' }, 'Lade …'));
  if (!state.meta) await refreshMeta();
  if (kategorie) state.filters.kategorie = kategorie;
  try {
    const q = new URLSearchParams({ view: 'feed' });
    if (state.filters.kategorie) q.set('kategorie', state.filters.kategorie);
    if (state.filters.region) q.set('region', state.filters.region);
    if (state.filters.unbewertet) q.set('unbewertet', '1');
    const tips = await api(`/api/tips?${q}`);
    const head = kategorie
      ? [el('p', { class: 'kicker' }, 'Kategorie'), el('h1', { class: 'display' }, kategorie),
         el('button', { class: 'linkish', onclick: () => { state.filters.kategorie = ''; location.hash = '#kategorien'; } }, '← Alle Kategorien')]
      : [el('div', { class: 'hero' }, el('span', { class: 'hero-circle', 'aria-hidden': 'true' }), el('span', { class: 'hero-band', 'aria-hidden': 'true' }),
          el('h1', { class: 'display' }, 'Was jetzt?'),
          el('p', { class: 'lead' }, 'Ausstellungen, Theater, Konzerte und mehr – in Vorarlberg, Schweiz und Bodensee.')),
         el('p', { class: 'note' }, 'Wischen: nach links weg, nach rechts merken.')];
    if (kategorie) state.filters.kategorie = kategorie;
    const body = tips.length
      ? feedWithMonths(tips)
      : [el('p', { class: 'muted' }, 'Keine Tipps mit diesen Filtern.')];
    app.replaceChildren(...head, ...[activeFilterBar()].filter(Boolean), ...body,
      el('div', { class: 'section-head' }, el('h3', {}, 'Vorbei?'), el('button', { class: 'linkish', onclick: () => { location.hash = '#archiv'; } }, 'Archiv →')));
  } catch (e) {
    app.replaceChildren(el('p', { class: 'warn' }, e.message));
  }
}

// Feed with month markers ("Jänner 2027") between the entries, and a "Vorausplanen" block from August 2027 on.
const AT_MONTHS = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const VORAUS_VON = '2027-08';

function monthSep(key) {
  const label = key === 'ohne' ? 'Ohne Termin' : (() => { const [y, m] = key.split('-').map(Number); return `${AT_MONTHS[m - 1]} ${y}`; })();
  return el('div', { class: 'month-sep' }, label);
}

function feedWithMonths(tips) {
  const out = [];
  let last = null;
  let voraus = false;
  let vorausCount = 0;
  tips.forEach((t, i) => {
    const key = t.termin_start ? t.termin_start.slice(0, 7) : 'ohne';
    if (key !== 'ohne' && key >= VORAUS_VON && !voraus) {
      voraus = true;
      out.push(el('div', { class: 'voraus-head' }, el('p', { class: 'kicker' }, 'Weit im Voraus'), el('h2', { class: 'title' }, 'Vorausplanen')));
      last = null;
    }
    if (key !== last) { out.push(monthSep(key)); last = key; }
    const big = voraus ? vorausCount < 2 : i === 0;
    if (voraus) vorausCount++;
    out.push(feedItem(t, big));
  });
  return out;
}

async function showArchiv() {
  app.replaceChildren(el('p', { class: 'muted' }, 'Lade …'));
  try {
    const tips = await api('/api/tips?view=archiv');
    const hidden = await api('/api/tips?view=ausgeblendet');
    app.replaceChildren(el('p', { class: 'kicker' }, 'Archiv'), el('h1', { class: 'display' }, 'Vorbei'),
      el('p', { class: 'lead muted' }, 'Vergangene Tipps. Deine Bewertungen bleiben erhalten.'),
      ...(tips.length ? tips.map((t) => feedItem(t)) : [el('p', { class: 'muted' }, 'Noch nichts im Archiv.')]),
      hidden.length ? el('div', { class: 'section-head' }, el('h3', {}, 'Ausgeblendet')) : null,
      ...hidden.map((t) => el('div', { class: 'hidden-row' },
        el('span', {}, t.titel || '(ohne Titel)'),
        el('button', { class: 'small-btn', onclick: async () => {
          await api(`/api/tips/${encodeURIComponent(t.id)}/uninteressant`, { method: 'POST', body: JSON.stringify({ an: false }) });
          route();
        } }, 'Wieder einblenden'))));
  } catch (e) {
    app.replaceChildren(el('p', { class: 'warn' }, e.message));
  }
}

// ---- Kategorien -------------------------------------------------------------

async function showKategorien() {
  app.replaceChildren(el('p', { class: 'muted' }, 'Lade …'));
  if (!state.meta) await refreshMeta();
  try {
    const tips = await api('/api/tips?view=feed');
    const counts = Object.fromEntries((state.meta?.kategorien ?? []).map((k) => [k, 0]));
    for (const t of tips) counts[t.kategorie_brief] = (counts[t.kategorie_brief] || 0) + 1;
    app.replaceChildren(
      el('p', { class: 'kicker' }, 'Index'),
      el('h1', { class: 'display' }, 'Kategorien'),
      el('ul', { class: 'index' }, (state.meta?.kategorien ?? []).map((k) =>
        el('li', {}, el('button', { onclick: () => { location.hash = `#kategorie/${encodeURIComponent(k)}`; } },
          el('span', {}, el('span', { class: 'idx-shape', style: `background:${CATCOL[k] || '#111111'}`, 'aria-hidden': 'true' }), k),
          el('span', { class: 'count' }, `${counts[k] ?? 0}`))))),
    );
  } catch (e) {
    app.replaceChildren(el('p', { class: 'warn' }, e.message));
  }
}

// ---- In der Nähe (map) ------------------------------------------------------

let leafletReady = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletReady) return leafletReady;
  leafletReady = new Promise((resolve, reject) => {
    const css = el('link', { rel: 'stylesheet', href: '/vendor/leaflet/leaflet.css' });
    document.head.append(css);
    const s = el('script', { src: '/vendor/leaflet/leaflet.js' });
    s.onload = () => resolve(window.L);
    s.onerror = () => reject(new Error('Karte konnte nicht geladen werden.'));
    document.head.append(s);
  });
  return leafletReady;
}

// Haversine distance in km (client side; the user's position never leaves the device).
function km(a, b) {
  const R = 6371, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function showNaehe() {
  const preview = el('div', { class: 'preview', 'aria-live': 'polite' });
  const list = el('ul', { class: 'venue-list' });
  const mapBox = el('div', { id: 'karte', role: 'region', 'aria-label': 'Karte mit Veranstaltungsorten' });
  const status = el('p', { class: 'note' }, 'Lade Karte …');
  app.replaceChildren(
    el('p', { class: 'kicker' }, 'Umgebung'),
    el('h1', { class: 'display' }, 'In der Nähe'),
    status, mapBox, preview,
    el('div', { class: 'section-head' }, el('h3', {}, 'Orte')),
    list,
  );

  let points = [];
  let me = null;
  try {
    points = await api('/api/karte');
  } catch (e) {
    status.textContent = e.message;
    return;
  }

  let L;
  try {
    L = await loadLeaflet();
  } catch (e) {
    status.textContent = e.message;
    return;
  }

  const map = L.map(mapBox).setView([47.5, 9.75], 10);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18, attribution: '© OpenStreetMap',
  }).addTo(map);

  const showPreview = (p) => {
    const dist = me ? ` · ${km(me, p).toFixed(1).replace('.', ',')} km` : '';
    preview.replaceChildren(
      el('div', { class: 'section-head' }, el('h3', {}, p.titel)),
      el('p', { class: 'meta' }, [p.venue, p.ort].filter(Boolean).join(', ') + dist),
      el('button', { class: 'btn solid', onclick: () => { location.hash = `#tipp/${encodeURIComponent(p.id)}`; } }, 'Zum Tipp'),
    );
  };

  const markers = points.map((p) => {
    const m = L.circleMarker([p.lat, p.lon], { radius: 9, color: '#111', weight: 2, fillColor: '#F4F0E8', fillOpacity: 1 }).addTo(map);
    m.on('click', () => showPreview(p));
    m.bindTooltip(p.titel);
    return { p, m };
  });

  const renderList = () => {
    const sorted = [...points].sort((a, b) => (me ? km(me, a) - km(me, b) : a.titel.localeCompare(b.titel)));
    list.replaceChildren(...sorted.map((p) => el('li', {},
      el('button', { onclick: () => { showPreview(p); map.setView([p.lat, p.lon], 14); } },
        el('div', {}, p.titel),
        el('div', { class: 'meta' }, [p.venue, p.ort].filter(Boolean).join(', ') + (me ? ` · ${km(me, p).toFixed(1).replace('.', ',')} km` : ''))))));
  };

  status.textContent = points.length
    ? `${points.length} Orte auf der Karte. Orte ohne Koordinaten fehlen, bis sie einmal gesucht wurden.`
    : 'Noch keine Orte mit Koordinaten. Sie werden beim nächsten Sync gesucht.';
  renderList();
  if (points.length) map.fitBounds(points.map((p) => [p.lat, p.lon]), { padding: [30, 30], maxZoom: 13 });

  if ('geolocation' in navigator) {
    navigator.geolocation.getCurrentPosition((pos) => {
      me = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      L.circleMarker([me.lat, me.lon], { radius: 7, color: '#244BFA', fillColor: '#244BFA', fillOpacity: 1, weight: 3 }).addTo(map).bindTooltip('Du');
      renderList();
    }, () => { /* no permission: list stays alphabetic */ }, { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 });
  }
  setTimeout(() => map.invalidateSize(), 50);
  markers.length = 0;
}

// ---- Merkliste + Kalender ---------------------------------------------------

async function showMerkliste(kalender) {
  app.replaceChildren(el('p', { class: 'muted' }, 'Lade …'));
  try {
    const tips = await api('/api/tips?view=merkliste');
    const tabs = el('div', { class: 'chips', role: 'tablist' },
      el('button', { class: 'chip', role: 'tab', 'aria-pressed': String(!kalender), onclick: () => { location.hash = '#merkliste'; } }, 'Liste'),
      el('button', { class: 'chip', role: 'tab', 'aria-pressed': String(kalender), onclick: () => { location.hash = '#merkliste/kalender'; } }, 'Kalender'));
    const head = [el('p', { class: 'kicker' }, 'Gesammelt'), el('h1', { class: 'display' }, 'Merkliste'), tabs];
    if (!tips.length) {
      app.replaceChildren(...head, el('p', { class: 'muted' }, 'Noch nichts gemerkt. Tippe auf einem Tipp auf „Merken“.'));
      return;
    }
    if (!kalender) {
      app.replaceChildren(...head, ...tips.map((t) => feedItem(t)));
      return;
    }
    app.replaceChildren(...head, renderKalender(tips));
  } catch (e) {
    app.replaceChildren(el('p', { class: 'warn' }, e.message));
  }
}

function renderKalender(tips) {
  const byDay = {};
  const undated = [];
  for (const t of tips) {
    const k = dayKey(t);
    if (k) (byDay[k] ??= []).push(t);
    else undated.push(t);
  }
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth() + state.monthOffset, 1);
  const year = base.getFullYear(), month = base.getMonth();
  const offset = (base.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const iso = (d) => `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  const cells = [];
  for (let i = 0; i < offset; i++) cells.push(el('td'));
  for (let d = 1; d <= daysInMonth; d++) {
    const key = iso(d);
    const has = !!byDay[key];
    const pressed = state.selectedDay === key;
    cells.push(el('td', {}, el('button', {
      class: has ? 'has' : '', 'aria-pressed': String(pressed), disabled: !has,
      'aria-label': `${d}. ${MONTHS[month]}${has ? ', gemerkte Tipps' : ''}`,
      onclick: () => { state.selectedDay = key; route(); },
    }, String(d))));
  }
  while (cells.length % 7) cells.push(el('td'));
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(el('tr', {}, cells.slice(i, i + 7)));

  const dayTips = state.selectedDay && byDay[state.selectedDay] ? byDay[state.selectedDay] : [];
  return el('div', {},
    el('div', { class: 'month-nav' },
      el('button', { class: 'linkish', 'aria-label': 'Vorheriger Monat', onclick: () => { state.monthOffset--; state.selectedDay = null; route(); } }, '‹'),
      el('h3', {}, `${MONTHS[month]} ${year}`),
      el('button', { class: 'linkish', 'aria-label': 'Nächster Monat', onclick: () => { state.monthOffset++; state.selectedDay = null; route(); } }, '›')),
    el('table', { class: 'cal' },
      el('thead', {}, el('tr', {}, WEEKDAYS.map((w) => el('th', { scope: 'col' }, w)))),
      el('tbody', {}, rows)),
    state.selectedDay ? el('div', { class: 'section-head' }, el('h3', {}, state.selectedDay.split('-').reverse().join('.'))) : null,
    ...dayTips.map((t) => feedItem(t)),
    undated.length ? el('div', { class: 'section-head' }, el('h3', {}, 'Ohne Datum')) : null,
    ...undated.map((t) => feedItem(t)),
  );
}

// ---- Detail (poster) ----------------------------------------------------------

async function showDetail(id) {
  app.replaceChildren(el('p', { class: 'muted' }, 'Lade …'));
  try {
    const t = await api(`/api/tips/${encodeURIComponent(id)}`);
    api(`/api/tips/${encodeURIComponent(id)}/gelesen`, { method: 'POST' }).then(() => refreshMeta()).catch(() => {});

    const status = el('span', { class: 'status', role: 'status' });
    const kommentar = el('textarea', { maxlength: '2000', placeholder: 'Kommentar (optional)', 'aria-label': 'Kommentar' }, t.kommentar || '');
    let bewertung = t.bewertung;
    let gemerkt = !!t.gemerkt;

    const posterImg = t.bild_url_local
      ? el('img', { class: 'poster-img', src: t.bild_url_local, alt: t.titel || '', loading: 'lazy' })
      : el('div', { class: `poster-img placeholder ${TAGCOLOR[t.kategorie_brief] || ''}`.trim(), 'aria-hidden': 'true' }, t.kategorie_brief || 'Kultur');

    const ratingBtns = BEWERTUNGEN.map((b) => {
      const btn = el('button', { class: 'btn rating', 'aria-pressed': String(bewertung === b), 'aria-label': LABELS[b], title: LABELS[b] },
        ratingIcon(b), el('span', { class: 'rating-label' }, LABELS[b]));
      btn.addEventListener('click', async () => {
        bewertung = bewertung === b ? null : b;
        ratingBtns.forEach((x, i) => x.setAttribute('aria-pressed', String(bewertung === BEWERTUNGEN[i])));
        await speichern();
      });
      return btn;
    });

    const merkBtn = el('button', { class: `btn${gemerkt ? ' save-on' : ''}`, 'aria-pressed': String(gemerkt) }, gemerkt ? 'Gemerkt ✓' : 'Merken');
    merkBtn.addEventListener('click', async () => {
      gemerkt = !gemerkt;
      merkBtn.textContent = gemerkt ? 'Gemerkt ✓' : 'Merken';
      merkBtn.classList.toggle('save-on', gemerkt);
      merkBtn.setAttribute('aria-pressed', String(gemerkt));
      try {
        await api(`/api/tips/${encodeURIComponent(id)}/merken`, { method: 'POST', body: JSON.stringify({ gemerkt }) });
      } catch (e) { status.textContent = e.message; }
    });

    async function speichern() {
      status.textContent = 'Speichere …';
      try {
        await api(`/api/tips/${encodeURIComponent(id)}/bewertung`, {
          method: 'POST', body: JSON.stringify({ bewertung, kommentar: kommentar.value }),
        });
        status.textContent = 'Gespeichert';
      } catch (e) { status.textContent = e.message; }
    }

    const facts = el('dl', { class: 'facts' },
      terminText(t) ? [el('dt', {}, 'Termin'), el('dd', {}, terminText(t))] : null,
      t.venue || t.ort ? [el('dt', {}, 'Ort'), el('dd', {}, [t.venue, t.ort].filter(Boolean).join(', '))] : null,
      preisText(t) ? [el('dt', {}, 'Preis'), el('dd', {}, preisText(t))] : null,
      t.vvk_start ? [el('dt', {}, 'Vorverkauf'), el('dd', {}, `ab ${t.vvk_start.slice(8, 10)}.${t.vvk_start.slice(5, 7)}.${t.vvk_start.slice(0, 4)}`)] : null,
      [el('dt', {}, 'Region'), el('dd', {}, t.region)],
    );

    app.replaceChildren(
      el('button', { class: 'back', onclick: () => history.back() }, '← Zurück'),
      posterImg,
      el('div', { class: 'row venue-head' }, venueMark(t, 'md'), el('p', { class: 'kicker' }, [t.kategorie_brief, t.venue].filter(Boolean).join(' · '))),
      el('h2', { class: 'title' }, t.titel || '(ohne Titel)'),
      facts,
      t.termin_abweichung ? el('p', { class: 'warn' }, `Hinweis: ${t.termin_abweichung}. Bitte prüfen.`) : null,
      t.beschreibung ? el('p', { class: 'lead' }, t.beschreibung) : null,
      t.warum ? el('p', { class: 'muted' }, `Warum für dich: ${t.warum}`) : null,
      el('div', { class: 'actions' },
        el('button', { class: 'btn', onclick: async () => {
          try {
            await api(`/api/tips/${encodeURIComponent(id)}/uninteressant`, { method: 'POST', body: JSON.stringify({ an: !t.uninteressant }) });
            history.back();
          } catch (e) { status.textContent = e.message; }
        } }, t.uninteressant ? 'Wieder einblenden' : 'Nicht interessant'),
        t.ticket_url ? el('a', { class: 'btn solid', href: t.ticket_url, target: '_blank', rel: 'noopener' }, 'Tickets →') : null,
        t.link ? el('a', { class: 'btn', href: t.link, target: '_blank', rel: 'noopener' }, 'Zur Event-Seite →') : null,
        el('a', { class: 'btn', href: t.spotify_url || `https://open.spotify.com/search/${encodeURIComponent(t.titel || '')}`, target: '_blank', rel: 'noopener' },
          t.spotify_url ? 'Spotify' : 'Spotify (Suche)'),
        el('a', { class: 'btn', href: t.youtube_url || `https://www.youtube.com/results?search_query=${encodeURIComponent([t.titel, t.venue].filter(Boolean).join(' '))}`, target: '_blank', rel: 'noopener' },
          t.youtube_url ? 'YouTube' : 'YouTube (Suche)'),
        merkBtn,
        t.termin_start ? el('a', { class: 'btn', href: `/api/tips/${encodeURIComponent(id)}/ics`, download: '' }, 'In Kalender') : null,
      ),
      el('p', { class: 'kicker' }, 'Deine Bewertung'),
      el('div', { class: 'ratings' }, ratingBtns),
      el('div', { style: 'margin-top:12px' }, kommentar),
      el('div', {}, el('button', { class: 'save', onclick: speichern }, 'Speichern'), status),
    );
  } catch (e) {
    app.replaceChildren(el('p', { class: 'warn' }, e.message));
  }
}

// ---- Einstellungen: Ebene 1 Übersicht, Ebene 2 je ein Bereich mit Liste -------

const SETTINGS_SECTIONS = {
  profil: { title: 'Profil', intro: 'Was du magst. Daraus entstehen Empfehlungen und Highlights.' },
  orte: { title: 'Orte', intro: 'Die Veranstaltungsorte, die der Job durchsucht. Hohe Priorität zuerst. Änderungen wirken beim nächsten Sync, höchstens 15 Minuten später.' },
  kategorien: { title: 'Kategorien', intro: 'Die Kategorien im Feed. Eine Sparte landet in der ersten Kategorie, deren Schlüsselwort darin vorkommt. Sonst in „Sonstiges“.' },
  benachrichtigungen: { title: 'Benachrichtigungen', intro: 'Hinweise auf neue Tipps und ablaufende Vorverkäufe. Auf dem iPhone nur aus der Home-Bildschirm-App.' },
};

function showEinstellungenUebersicht() {
  app.replaceChildren(
    el('p', { class: 'kicker' }, 'Einstellungen'),
    el('h1', { class: 'display' }, 'Einstellungen'),
    el('ul', { class: 'settings-list' }, Object.entries(SETTINGS_SECTIONS).map(([key, s]) =>
      el('li', {}, el('button', { class: 'settings-row', onclick: () => { location.hash = `#einstellungen/${key}`; } },
        el('span', { class: 'settings-title' }, s.title),
        el('span', { class: 'settings-intro' }, s.intro),
        el('span', { class: 'chev', 'aria-hidden': 'true' }, '→'))))),
  );
}

// Editor for one list. Each row shows its values with "Ändern" and "Entfernen".
// "Ändern" and "+ Neu" open a form with labelled fields; "Übernehmen" keeps the change, "Abbrechen" drops it.
// "Speichern" sends the whole list; the server replaces the list with it.
function listEditor({ fields, rowTitle, rowMeta, load, save }) {
  let items = [];
  let editing = null; // index of the row being changed, 'new', or null
  const status = el('p', { class: 'note', role: 'status' });
  const list = el('ul', { class: 'edit-list' });
  const dirty = () => { status.textContent = 'Nicht gespeichert.'; };

  const formFor = (item, onDone) => {
    const inputs = {};
    const form = el('div', { class: 'edit-form' },
      fields.map((f) => {
        const input = f.type === 'select'
          ? el('select', { 'aria-label': f.label }, f.options.map((o) =>
              el('option', { value: o, selected: (item[f.key] ?? f.default) === o ? true : null }, o)))
          : el('input', { type: 'text', value: [].concat(item[f.key] ?? '').join(', '), placeholder: f.placeholder ?? '', 'aria-label': f.label });
        inputs[f.key] = input;
        return el('label', { class: 'field' }, el('span', { class: 'field-label' }, f.label), input);
      }),
      el('p', { class: 'note', role: 'alert' }),
      el('div', { class: 'actions' },
        el('button', { class: 'save', onclick: (e) => {
          const next = {};
          for (const f of fields) next[f.key] = inputs[f.key].value.trim();
          if (!next[fields[0].key]) { e.currentTarget.parentElement.previousElementSibling.textContent = `${fields[0].label} darf nicht leer sein.`; return; }
          onDone(next);
        } }, 'Übernehmen'),
        el('button', { class: 'btn', onclick: () => onDone(null) }, 'Abbrechen')));
    return form;
  };

  const render = () => {
    const rows = items.map((item, i) => {
      if (editing === i) {
        return el('li', { class: 'edit-item editing' }, formFor(item, (next) => {
          editing = null;
          if (next) { items[i] = next; dirty(); }
          render();
        }));
      }
      const meta = rowMeta(item);
      return el('li', { class: 'edit-item' },
        el('div', { class: 'edit-text' }, el('div', { class: 'edit-main' }, rowTitle(item)), meta ? el('div', { class: 'meta' }, meta) : null),
        el('div', { class: 'edit-buttons' },
          el('button', { class: 'small-btn', onclick: () => { editing = i; render(); } }, 'Ändern'),
          el('button', { class: 'small-btn', onclick: () => { items.splice(i, 1); editing = null; dirty(); render(); } }, 'Entfernen')));
    });
    if (editing === 'new') {
      rows.unshift(el('li', { class: 'edit-item editing' }, formFor({}, (next) => {
        editing = null;
        if (next) { items.unshift(next); dirty(); }
        render();
      })));
    }
    list.replaceChildren(...rows);
  };

  const addBtn = el('button', { class: 'small-btn', onclick: () => { editing = 'new'; render(); } }, '+ Neu hinzufügen');
  const saveBtn = el('button', { class: 'save', onclick: async () => {
    status.textContent = 'Speichere …';
    try {
      await save(items);
      status.textContent = 'Gespeichert.';
    } catch (e) { status.textContent = e.message; }
  } }, 'Speichern');

  const root = el('div', {},
    el('div', { class: 'edit-toolbar' }, addBtn),
    list,
    el('div', { class: 'actions' }, saveBtn, status));

  const init = async () => {
    try { items = await load(); render(); }
    catch (e) { status.textContent = e.message; }
  };
  return { root, init };
}

async function showEinstellungenBereich(key) {
  const s = SETTINGS_SECTIONS[key];
  if (!s) return showEinstellungenUebersicht();
  const head = [
    el('button', { class: 'back', onclick: () => { location.hash = '#einstellungen'; } }, '← Einstellungen'),
    el('p', { class: 'kicker' }, 'Einstellungen'),
    el('h1', { class: 'display' }, s.title),
    el('p', { class: 'lead' }, s.intro),
  ];

  if (key === 'benachrichtigungen') {
    const pushStatus = el('p', { class: 'note', role: 'status' });
    app.replaceChildren(...head,
      el('div', { class: 'actions' },
        el('button', { class: 'btn solid', onclick: () => enablePush(pushStatus) }, 'Benachrichtigungen aktivieren'),
        el('button', { class: 'btn', onclick: async () => {
          try { const r = await api('/api/admin/test-push', { method: 'POST' }); pushStatus.textContent = `Test gesendet an ${r.sent} Gerät(e).`; }
          catch (e) { pushStatus.textContent = e.message; }
        } }, 'Testnachricht')),
      pushStatus);
    return;
  }

  const configs = {
    profil: {
      fields: [
        { key: 'bereich', label: 'Bereich', placeholder: 'z. B. Musik' },
        { key: 'eintrag', label: 'Eintrag', placeholder: 'z. B. Jazz, Cantautori' },
        { key: 'quelle', label: 'Quelle (optional)', placeholder: 'z. B. Paul' },
      ],
      rowTitle: (r) => r.bereich || '(ohne Bereich)',
      rowMeta: (r) => [r.eintrag, r.quelle].filter(Boolean).join(' · ') || null,
      load: async () => (await api('/api/profil')).profil,
      save: (items) => api('/api/profil', { method: 'PUT', body: JSON.stringify({ profil: items }) }),
    },
    orte: {
      fields: [
        { key: 'name', label: 'Name', placeholder: 'z. B. Spielboden' },
        { key: 'ort', label: 'Ort', placeholder: 'z. B. Dornbirn' },
        { key: 'prioritaet', label: 'Priorität', type: 'select', options: ['hoch', 'mittel', 'niedrig'], default: 'mittel' },
      ],
      rowTitle: (r) => r.name || '(ohne Name)',
      rowMeta: (r) => [r.ort, r.prioritaet && `Priorität ${r.prioritaet}`].filter(Boolean).join(' · ') || null,
      load: async () => (await api('/api/profil')).quellen,
      save: (items) => api('/api/profil', { method: 'PUT', body: JSON.stringify({ quellen: items }) }),
    },
    kategorien: {
      fields: [
        { key: 'name', label: 'Kategorie', placeholder: 'z. B. Kabarett' },
        { key: 'woerter', label: 'Schlüsselwörter, durch Komma getrennt', placeholder: 'z. B. kabarett, comedy' },
      ],
      rowTitle: (r) => r.name || '(ohne Name)',
      rowMeta: (r) => ([].concat(r.woerter ?? []).join(', ') || null),
      load: () => api('/api/kategorien'),
      save: async (items) => {
        await api('/api/kategorien', { method: 'PUT', body: JSON.stringify({ kategorien: items }) });
        state.meta = null; // category names changed: the filter lists reload
      },
    },
  };

  const editor = listEditor(configs[key]);
  app.replaceChildren(...head, editor.root);
  editor.init();
}

async function enablePush(status) {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Dieses Gerät unterstützt keine Benachrichtigungen (iPhone: App zum Home-Bildschirm hinzufügen, iOS 16.4+).');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Benachrichtigungen wurden nicht erlaubt.');
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const { publicKey } = await api('/api/push/key');
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlB64ToUint8(publicKey),
    });
    await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify(sub.toJSON()) });
    status.textContent = 'Benachrichtigungen sind aktiv.';
  } catch (e) {
    status.textContent = e.message;
  }
}

function urlB64ToUint8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

// ---- Highlights (full-screen stories) -----------------------------------------

const STORY_MS = 6000;
let storyTimer = null;
let storyClose = () => {};

async function openHighlights({ daily = false } = {}) {
  let items = [];
  try { items = await api('/api/highlights'); } catch { return; }
  if (!items.length) return;
  if (daily) {
    try { localStorage.setItem('kultur.highlightsSeen', new Date().toISOString().slice(0, 10)); } catch { /* private mode: fine */ }
  }
  showStory(items);
}

// Once per day on opening the app. Manual opening via the menu always works.
function openDailyHighlights() {
  let seen = null;
  try { seen = localStorage.getItem('kultur.highlightsSeen'); } catch { /* ignore */ }
  if (seen === new Date().toISOString().slice(0, 10)) return;
  openHighlights({ daily: true });
}

function showStory(items) {
  const box = document.getElementById('story');
  let i = 0;
  const bars = el('div', { class: 'story-bars', 'aria-hidden': 'true' }, items.map(() => el('span', { class: 'bar' }, el('span', { class: 'fill' }))));

  const close = () => {
    clearTimeout(storyTimer);
    box.hidden = true;
    box.replaceChildren();
    document.removeEventListener('keydown', onKey);
  };
  storyClose = close;

  const slideFor = (t) => {
    const bg = t.bild_url_local
      ? el('img', { class: 'story-img', src: t.bild_url_local, alt: '', loading: 'eager' })
      : el('div', { class: `story-img story-placeholder ${TAGCOLOR[t.kategorie_brief] || ''}`.trim(), 'aria-hidden': 'true' },
          el('span', { class: 'story-kuerzel' }, t.venue_kuerzel || ''));
    return el('article', { class: 'story-slide', 'aria-label': t.titel },
      bg,
      el('div', { class: 'story-shade', 'aria-hidden': 'true' }),
      el('div', { class: 'story-text' },
        el('p', { class: 'kicker' }, [t.kategorie_brief, t.venue].filter(Boolean).join(' · ')),
        el('h2', { class: 'story-title' }, t.titel || '(ohne Titel)'),
        el('p', { class: 'story-meta' }, [terminText(t), t.ort].filter(Boolean).join(' · ')),
        t.highlight?.reasons?.length ? el('p', { class: 'story-why' }, `Warum: ${t.highlight.reasons.join(' · ')}`) : null,
        el('button', { class: 'story-open', onclick: (e) => { e.stopPropagation(); close(); location.hash = `#tipp/${encodeURIComponent(t.id)}`; } }, 'Zum Tipp →'),
        el('button', { class: 'story-hide', onclick: (e) => { e.stopPropagation(); hideFromStory(t); } }, 'Nicht interessant'),
      ),
    );
  };

  // Removes the tip from this run and marks it permanently; it never comes back as a highlight.
  const hideFromStory = async (t) => {
    try {
      await api(`/api/tips/${encodeURIComponent(t.id)}/uninteressant`, { method: 'POST', body: JSON.stringify({ an: true }) });
    } catch { return; }
    const at = items.findIndex((x) => x.id === t.id);
    if (at >= 0) { items.splice(at, 1); bars.children[at]?.remove(); }
    if (!items.length) return close();
    show(Math.min(at >= 0 ? at : i, items.length - 1));
  };

  const stage = el('div', { class: 'story-stage' });
  const setFill = (done) => {
    [...bars.children].forEach((b, n) => {
      b.classList.toggle('done', n < done);
      const f = b.firstChild;
      f.classList.toggle('active', n === done);
    });
  };

  const show = (n) => {
    clearTimeout(storyTimer);
    if (n >= items.length) return close();
    i = Math.max(0, n);
    stage.replaceChildren(slideFor(items[i]));
    setFill(i);
    // restart the fill animation for the current bar
    const f = bars.children[i].firstChild;
    f.style.animation = 'none'; void f.offsetWidth; f.style.animation = '';
    storyTimer = setTimeout(() => show(i + 1), STORY_MS);
  };

  // Hold to pause: the timer stops and the bar stops; release resumes with a full new slide time.
  let holding = false;
  const pause = () => { if (holding) return; holding = true; clearTimeout(storyTimer); bars.children[i].firstChild.style.animationPlayState = 'paused'; };
  const resume = () => { if (!holding) return; holding = false; bars.children[i].firstChild.style.animationPlayState = ''; storyTimer = setTimeout(() => show(i + 1), STORY_MS); };

  let startX = null, startY = null;
  stage.addEventListener('pointerdown', (e) => { startX = e.clientX; startY = e.clientY; pause(); });
  stage.addEventListener('pointerup', (e) => {
    resume();
    if (startX === null) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    startX = null;
    if (dy > 90 && Math.abs(dy) > Math.abs(dx)) return close();
    if (Math.abs(dx) > 50) return show(dx < 0 ? i + 1 : i - 1);
    // a plain tap: left third goes back, the rest forward
    if (e.clientX < window.innerWidth * 0.3) show(i - 1); else show(i + 1);
  });
  stage.addEventListener('pointercancel', () => { startX = null; resume(); });

  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') show(i + 1);
    if (e.key === 'ArrowLeft') show(i - 1);
  };
  document.addEventListener('keydown', onKey);

  box.replaceChildren(
    el('div', { class: 'story-top' }, bars,
      el('button', { class: 'story-close', 'aria-label': 'Schließen', onclick: close }, '×')),
    stage,
  );
  box.hidden = false;
  show(0);
}

// ---- What's new (update overlay) ----------------------------------------------
// version.json lists the new points for the current release. Shown once per version; the first
// start only records the version, so a new install does not greet with an update.

const VERSION_KEY = 'kultur.seenVersion';

async function checkVersion() {
  let info;
  try {
    const res = await fetch('/version.json', { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) return;
    info = await res.json();
  } catch { return; }
  if (!info?.version) return;
  let seen = null;
  try { seen = localStorage.getItem(VERSION_KEY); } catch { return; }
  if (seen === info.version) return;
  if (seen === null) { try { localStorage.setItem(VERSION_KEY, info.version); } catch { /* ignore */ } return; }
  showWhatsNew(info);
}

function showWhatsNew(info) {
  if (document.getElementById('whatsnew')) return;
  const close = () => {
    try { localStorage.setItem(VERSION_KEY, info.version); } catch { /* ignore */ }
    box.remove();
  };
  const box = el('div', { id: 'whatsnew', class: 'whatsnew', role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Neu in dieser Version' },
    el('p', { class: 'kicker' }, 'Neu in Kultur'),
    el('ul', { class: 'whatsnew-list' }, (info.neu ?? []).map((p) => el('li', {}, p))),
    el('button', { class: 'save whatsnew-ok', onclick: close }, 'Verstanden'),
  );
  document.body.append(box);
}

// ---- Start ------------------------------------------------------------------

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
refreshMeta().then(openDailyHighlights);
route();
checkVersion();
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
setInterval(checkVersion, 30 * 60 * 1000);

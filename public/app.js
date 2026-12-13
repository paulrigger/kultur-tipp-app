// Kultur PWA: typographic menu, four areas, feed and rating detail. Vanilla JS, no build step.
const app = document.getElementById('app');
const menu = document.getElementById('menu');
const menuOpen = document.getElementById('menu-open');
const menuClose = document.getElementById('menu-close');
const progress = document.getElementById('progress');

const BEWERTUNGEN = ['👍', '👎', '🎟', '✓'];
const LABELS = { '👍': 'Mag', '👎': 'Mag nicht', '🎟': 'Gebucht', '✓': 'War dort' };
const AREAS = ['entdecken', 'kategorien', 'naehe', 'merkliste'];
const AREA_TITLES = { entdecken: 'Entdecken', kategorien: 'Kategorien', naehe: 'In der Nähe', merkliste: 'Merkliste' };

// Create elements with textContent only; never innerHTML with server data.
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) node.setAttribute(k, v);
  }
  for (const c of children) node.append(c instanceof Node ? c : document.createTextNode(c ?? ''));
  return node;
}

async function api(path, options) {
  const res = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    credentials: 'same-origin',
  });
  if (res.status === 401) throw new Error('Nicht angemeldet – bitte den Login-Link öffnen.');
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Fehler ${res.status}`);
  return body;
}

// ---- Menu -----------------------------------------------------------------

function currentArea() {
  const h = location.hash.replace(/^#/, '').split('/')[0];
  return AREAS.includes(h) ? h : 'entdecken';
}

function openMenu() {
  menu.classList.add('open');
  menu.removeAttribute('hidden');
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
}

menuOpen.addEventListener('click', openMenu);
menuClose.addEventListener('click', () => closeMenu());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.classList.contains('open')) closeMenu();
});
menu.querySelectorAll('.menu-item').forEach((b) => {
  b.addEventListener('click', () => {
    location.hash = `#${b.dataset.area}`;
    closeMenu({ restoreFocus: false });
  });
});

// Horizontal swipe switches areas, as a bonus only (tap always works).
let touchX = null;
app.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
app.addEventListener('touchend', (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  touchX = null;
  if (Math.abs(dx) < 60) return;
  const i = AREAS.indexOf(currentArea());
  const next = dx < 0 ? AREAS[i + 1] : AREAS[i - 1];
  if (next) location.hash = `#${next}`;
}, { passive: true });

// ---- Routing --------------------------------------------------------------

window.addEventListener('hashchange', route);

function route() {
  markActive();
  const [head, ...rest] = location.hash.replace(/^#/, '').split('/');
  if (head === 'tipp' && rest[0]) return showDetail(decodeURIComponent(rest.join('/')));
  const area = currentArea();
  if (area === 'entdecken') return showFeed();
  renderPlaceholder(area);
}

function renderPlaceholder(area) {
  const texts = {
    kategorien: 'Kategorien kommen im nächsten Schritt.',
    naehe: 'Die Karte kommt, sobald die Orte Koordinaten haben.',
    merkliste: 'Merken kommt mit dem Merk-Status.',
  };
  app.replaceChildren(
    el('p', { class: 'kicker muted' }, AREA_TITLES[area]),
    el('p', { class: 'placeholder' }, AREA_TITLES[area], el('small', {}, texts[area] ?? '')),
  );
}

// ---- Feed (Entdecken) -----------------------------------------------------

async function showFeed() {
  app.replaceChildren(el('p', { class: 'muted' }, 'Lade …'));
  try {
    const tips = await api('/api/tips');
    if (!tips.length) {
      app.replaceChildren(
        el('h1', { class: 'display' }, 'Was jetzt?'),
        el('p', { class: 'muted' }, 'Noch keine Tipps. Sobald Tipps im Sheet stehen, erscheinen sie hier.'),
      );
      return;
    }
    app.replaceChildren(
      el('h1', { class: 'display' }, 'Was jetzt?'),
      el('p', { class: 'muted' }, 'Ausstellungen, Theater, Konzerte und mehr.'),
      ...tips.map((t) =>
        el('button', { class: 'feed-item', onclick: () => { location.hash = `#tipp/${encodeURIComponent(t.id)}`; } },
          el('div', { class: 'titel' }, t.unread ? el('span', { class: 'marker', title: 'ungelesen' }) : null, t.titel || '(ohne Titel)'),
          el('div', { class: 'meta' }, [t.termin_raw, t.ort, t.preis].filter(Boolean).join(' · ')),
          t.bewertung ? el('div', { class: 'meta' }, `${t.bewertung} ${LABELS[t.bewertung]}`) : null,
        )),
    );
  } catch (e) {
    app.replaceChildren(el('p', { class: 'muted' }, e.message));
  }
}

// ---- Detail + rating --------------------------------------------------------

async function showDetail(id) {
  app.replaceChildren(el('p', { class: 'muted' }, 'Lade …'));
  try {
    const tips = await api('/api/tips');
    const t = tips.find((x) => x.id === id);
    if (!t) throw new Error('Tipp nicht gefunden.');

    const status = el('span', { class: 'status', role: 'status' });
    const kommentar = el('textarea', { maxlength: '2000', placeholder: 'Kommentar (optional)', 'aria-label': 'Kommentar' }, t.kommentar || '');
    let aktuell = t.bewertung;

    const buttons = BEWERTUNGEN.map((b) => {
      const btn = el('button', { class: 'btn', 'aria-pressed': String(aktuell === b), 'aria-label': LABELS[b], title: LABELS[b] }, b);
      btn.addEventListener('click', async () => {
        aktuell = aktuell === b ? null : b;
        buttons.forEach((x, i) => x.setAttribute('aria-pressed', String(aktuell === BEWERTUNGEN[i])));
        await speichern();
      });
      return btn;
    });

    async function speichern() {
      status.textContent = 'Speichere …';
      try {
        await api(`/api/tips/${encodeURIComponent(id)}/bewertung`, {
          method: 'POST',
          body: JSON.stringify({ bewertung: aktuell, kommentar: kommentar.value }),
        });
        status.textContent = 'Gespeichert';
      } catch (e) {
        status.textContent = e.message;
      }
    }

    app.replaceChildren(
      el('button', { class: 'back', onclick: () => { location.hash = '#entdecken'; } }, '← Zurück'),
      el('div', { class: 'detail-head' },
        el('p', { class: 'kicker' }, t.sparte || t.kategorie || 'Tipp'),
        el('h2', { class: 'title' }, t.titel || '(ohne Titel)'),
      ),
      el('p', { class: 'meta' }, [t.termin_raw, t.ort, t.preis].filter(Boolean).join(' · ')),
      t.beschreibung ? el('p', {}, t.beschreibung) : null,
      t.warum ? el('p', { class: 'muted' }, `Warum für dich: ${t.warum}`) : null,
      t.link ? el('p', {}, el('a', { href: t.link, target: '_blank', rel: 'noopener' }, 'Link / Tickets')) : null,
      el('div', { class: 'bewertungen' }, ...buttons),
      kommentar,
      el('div', {}, el('button', { class: 'save', onclick: speichern }, 'Kommentar speichern'), status),
    );
  } catch (e) {
    app.replaceChildren(el('p', { class: 'muted' }, e.message));
  }
}

route();

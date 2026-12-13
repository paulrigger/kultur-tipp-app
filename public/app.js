// Kultur PWA: feed list + detail with ratings (Phase 2). Vanilla JS, no build step.
const app = document.getElementById('app');
const BEWERTUNGEN = ['👍', '👎', '🎟', '✓'];
const LABELS = { '👍': 'Mag', '👎': 'Mag nicht', '🎟': 'Gebucht', '✓': 'War dort' };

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

async function showList() {
  app.replaceChildren(el('p', { class: 'muted' }, 'Lade …'));
  try {
    const tips = await api('/api/tips');
    if (!tips.length) {
      app.replaceChildren(el('p', { class: 'muted' }, 'Noch keine Tipps.'));
      return;
    }
    app.replaceChildren(...tips.map((t) =>
      el('button', { class: 'card', onclick: () => showDetail(t.id) },
        el('div', { class: 'titel' },
          t.unread ? el('span', { class: 'dot', title: 'ungelesen' }) : null, t.titel || '(ohne Titel)'),
        el('div', { class: 'meta' }, [t.termin_raw, t.ort, t.preis].filter(Boolean).join(' · ')),
        t.bewertung ? el('div', { class: 'meta' }, `${t.bewertung} ${LABELS[t.bewertung]}`) : null,
      )));
  } catch (e) {
    app.replaceChildren(el('p', { class: 'muted' }, e.message));
  }
}

async function showDetail(id) {
  app.replaceChildren(el('p', { class: 'muted' }, 'Lade …'));
  try {
    const tips = await api('/api/tips');
    const t = tips.find((x) => x.id === id);
    if (!t) throw new Error('Tipp nicht gefunden.');

    const status = el('span', { class: 'status', role: 'status' });
    const kommentar = el('textarea', { maxlength: '2000', placeholder: 'Kommentar (optional)' }, t.kommentar || '');
    let aktuell = t.bewertung;

    const buttons = BEWERTUNGEN.map((b) => {
      const btn = el('button', { class: 'btn', 'aria-pressed': String(aktuell === b), title: LABELS[b] }, b);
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
      el('button', { class: 'back', onclick: showList }, '← Zurück'),
      el('h2', {}, t.titel || '(ohne Titel)'),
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

showList();

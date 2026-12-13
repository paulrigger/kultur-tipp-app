// Minimal Google Sheets client using the service account (no npm deps).
// The Sheet is only a mailbox: we read Inbox/Tipps/Profil/Quellen and write Feedback/Profil mirror.
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const API = 'https://sheets.googleapis.com/v4/spreadsheets';

let cachedToken = null; // { token, exp }

function loadKey(path) {
  const key = JSON.parse(readFileSync(path, 'utf8'));
  if (key.type !== 'service_account' || !key.private_key || !key.client_email) {
    throw new Error('Service-Account-Datei ungültig');
  }
  return key;
}

async function accessToken(keyPath) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.exp - 60 > now) return cachedToken.token;
  const key = loadKey(keyPath);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: key.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  })}`;
  const sig = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Google-Token fehlgeschlagen (${res.status})`);
  const { access_token, expires_in } = await res.json();
  cachedToken = { token: access_token, exp: now + (expires_in || 3600) };
  return access_token;
}

async function call(keyPath, method, path, body) {
  const token = await accessToken(keyPath);
  const res = await fetch(`${API}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Sheets ${method} ${path.split('/')[0]} (${res.status}): ${data?.error?.message ?? ''}`.trim());
  return data;
}

// Returns rows as arrays of strings (empty trailing cells are dropped by the API).
export async function getRows(keyPath, sheetId, range) {
  const data = await call(keyPath, 'GET', `${sheetId}/values/${encodeURIComponent(range)}?majorDimension=ROWS`);
  return data.values ?? [];
}

export async function getSheetTitles(keyPath, sheetId) {
  const data = await call(keyPath, 'GET', `${sheetId}?fields=sheets.properties.title`);
  return (data.sheets ?? []).map((s) => s.properties.title);
}

export async function addSheet(keyPath, sheetId, title) {
  await call(keyPath, 'POST', `${sheetId}:batchUpdate`, { requests: [{ addSheet: { properties: { title } } }] });
}

// Replaces the whole content of a range (clear, then write). Used for Feedback and the Profil mirror.
export async function replaceRange(keyPath, sheetId, sheetTitle, rows) {
  const enc = encodeURIComponent(sheetTitle);
  await call(keyPath, 'POST', `${sheetId}/values/${enc}:clear`, {});
  if (!rows.length) return;
  await call(keyPath, 'PUT',
    `${sheetId}/values/${enc}!A1?valueInputOption=RAW`,
    { values: rows });
}

// Writes one value into a single cell (used to mark Inbox rows as imported).
export async function setCell(keyPath, sheetId, sheetTitle, a1, value) {
  await call(keyPath, 'PUT',
    `${sheetId}/values/${encodeURIComponent(`${sheetTitle}!${a1}`)}?valueInputOption=RAW`,
    { values: [[value]] });
}

// Sicherheit: Verschlüsselung (PIN) und strenge Prüfung aller Daten.
// Verschlüsselung: AES-GCM 256 Bit, Schlüssel aus der PIN per PBKDF2-SHA-256 (600.000 Runden).
// Alles läuft über die eingebaute Web-Crypto-Schnittstelle des Browsers – keine fremde Bibliothek.
import { SYMPTOMS, DEFAULT_SETTINGS, PHASES, ACTIVITIES, MUCUS } from './config.js';

export const PBKDF2_ITER = 600000;
const te = new TextEncoder(), td = new TextDecoder();

function b64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }

export function randomSalt() { return crypto.getRandomValues(new Uint8Array(16)); }

export async function deriveKey(pin, salt, iter = PBKDF2_ITER) {
  const base = await crypto.subtle.importKey('raw', te.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptObj(session, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, session.key, te.encode(JSON.stringify(obj)));
  return { app: 'endo-tracker', format: 'encrypted', v: 1, iter: session.iter, salt: b64(session.salt), iv: b64(iv), ct: b64(ct) };
}

export function isEncryptedBlob(o) {
  return o && o.format === 'encrypted' && typeof o.ct === 'string' && typeof o.iv === 'string' && typeof o.salt === 'string';
}

// Wirft einen Fehler, wenn die PIN falsch ist (AES-GCM prüft die Echtheit der Daten).
export async function openBlob(pin, blob) {
  const salt = unb64(blob.salt);
  const iter = Math.min(5000000, Math.max(100000, Number(blob.iter) || PBKDF2_ITER));
  const key = await deriveKey(pin, salt, iter);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) }, key, unb64(blob.ct));
  return { data: JSON.parse(td.decode(pt)), session: { key, salt, iter } };
}

// ---------- Strenge Prüfung (z. B. beim Import einer Datei) ----------
// Alles, was nicht exakt ins erwartete Format passt, wird verworfen oder korrigiert.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const int = (v, min, max, def = null) => {
  const n = Number(v);
  if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.round(n)));
};
const num = (v, min, max, def = null) => {
  const n = Number(v);
  if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.round(n * 2) / 2));
};
const str = (v, max = 1000) => (typeof v === 'string' ? v.slice(0, max) : '');
const oneOf = (v, list, def) => (list.includes(v) ? v : def);
const days = (v, def) => (Array.isArray(v) ? [...new Set(v.map(d => int(d, 0, 6)).filter(d => d !== null))] : def);

export function cleanSettings(s = {}) {
  const d = DEFAULT_SETTINGS;
  return {
    mirenaDate: typeof s.mirenaDate === 'string' && DATE_RE.test(s.mirenaDate) ? s.mirenaDate : '',
    officeDays: days(s.officeDays, d.officeDays),
    fixedOfficeDays: days(s.fixedOfficeDays, d.fixedOfficeDays),
    workDays: days(s.workDays, d.workDays),
    workHours: num(s.workHours, 1, 16, d.workHours),
    cycleLengthDefault: int(s.cycleLengthDefault, 20, 45, d.cycleLengthDefault),
    lockAfterMin: int(s.lockAfterMin, 0, 60, d.lockAfterMin),
    aboutMe: str(s.aboutMe, 1000),
  };
}

export function cleanEntry(e = {}) {
  const sym = {};
  SYMPTOMS.forEach(s => { sym[s.key] = int(e.symptoms?.[s.key], 0, 10, 0); });
  const w = e.work || {};
  const workday = !!w.workday;
  return {
    symptoms: sym,
    energy: int(e.energy, 1, 5), mood: int(e.mood, 1, 5), tension: int(e.tension, 1, 5),
    bleeding: int(e.bleeding, 0, 4, 0),
    cycleStart: !!e.cycleStart,
    signs: {
      breast: !!e.signs?.breast,
      mucus: oneOf(e.signs?.mucus, MUCUS.map(m => m.key), ''),
      lhPositive: !!e.signs?.lhPositive,
    },
    phaseOverride: oneOf(e.phaseOverride, Object.keys(PHASES).filter(k => k !== 'unbekannt'), ''),
    work: {
      workday,
      location: workday ? oneOf(w.location, ['office', 'home'], 'home') : null,
      hours: num(w.hours, 0, 16, 0),
      stress: int(w.stress, 1, 5), workload: int(w.workload, 1, 5),
    },
    sleep: { hours: num(e.sleep?.hours, 0, 16), quality: int(e.sleep?.quality, 1, 5) },
    activity: {
      type: oneOf(e.activity?.type, ACTIVITIES.map(a => a.key), 'none'),
      minutes: int(e.activity?.minutes, 0, 600),
      intensity: int(e.activity?.intensity, 0, 2, 0),
    },
    painkiller: !!e.painkiller,
    meds: str(e.meds, 300),
    note: str(e.note, 2000),
  };
}

export function cleanState(raw) {
  const entries = {};
  const src = raw && typeof raw.entries === 'object' && raw.entries ? raw.entries : {};
  let n = 0;
  for (const k of Object.keys(src)) {
    if (!DATE_RE.test(k) || typeof src[k] !== 'object' || !src[k]) continue;
    if (++n > 20000) break;
    entries[k] = cleanEntry(src[k]);
  }
  return { settings: cleanSettings(raw?.settings), entries };
}

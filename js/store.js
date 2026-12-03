// Speichert alles nur lokal auf dem Gerät. Mit PIN-Sperre wird alles verschlüsselt abgelegt.
import { DEFAULT_SETTINGS, SYMPTOMS } from './config.js';
import { cleanState, encryptObj, isEncryptedBlob, openBlob, deriveKey, randomSalt, PBKDF2_ITER } from './secure.js';

const KEY = 'endoTracker.v1';
const ENC_KEY = 'endoTracker.v1.enc';
let session = null; // { key, salt, iter } solange entsperrt
let queue = Promise.resolve();

export function isLocked() { return !!localStorage.getItem(ENC_KEY); }
export function hasPin() { return !!session || isLocked(); }

export function loadPlain() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw) return cleanState(raw);
  } catch (e) { /* kaputte Daten ignorieren */ }
  return { settings: { ...DEFAULT_SETTINGS }, entries: {} };
}

export async function unlock(pin) {
  const blob = JSON.parse(localStorage.getItem(ENC_KEY));
  const { data, session: s } = await openBlob(pin, blob);
  session = s;
  return cleanState(data);
}

export function forgetSession() { session = null; }

export function saveState(state) {
  const snapshot = { settings: state.settings, entries: state.entries };
  queue = queue.then(async () => {
    if (session) {
      localStorage.setItem(ENC_KEY, JSON.stringify(await encryptObj(session, snapshot)));
      localStorage.removeItem(KEY);
    } else {
      localStorage.setItem(KEY, JSON.stringify({ version: 1, ...snapshot }));
    }
  }).catch(err => console.error('Speichern fehlgeschlagen', err));
  return queue;
}

export async function setPin(pin, state) {
  const salt = randomSalt();
  session = { key: await deriveKey(pin, salt, PBKDF2_ITER), salt, iter: PBKDF2_ITER };
  await saveState(state);
}

export async function removePin(state) {
  session = null;
  localStorage.removeItem(ENC_KEY);
  await saveState(state);
}

export function requestPersistence() {
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

// ---------- Datum ----------
export function toKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function fromKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(k, n) {
  const d = fromKey(k);
  d.setDate(d.getDate() + n);
  return toKey(d);
}
export function diffDays(a, b) {
  // Tage von a bis b
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}
export function weekday(k) { return fromKey(k).getDay(); }
export function todayKey() { return toKey(new Date()); }

// ---------- Eintrag ----------
export function newEntry(dateKey, settings) {
  const wd = weekday(dateKey);
  const isWorkday = settings.workDays.includes(wd);
  const symptoms = {};
  SYMPTOMS.forEach(s => { symptoms[s.key] = 0; });
  return {
    symptoms,
    energy: null, mood: null, tension: null,
    bleeding: 0, cycleStart: false,
    signs: { breast: false, mucus: '', lhPositive: false },
    phaseOverride: '',
    work: {
      workday: isWorkday,
      location: isWorkday ? (settings.officeDays.includes(wd) ? 'office' : 'home') : null,
      hours: isWorkday ? settings.workHours : 0,
      stress: null, workload: null,
    },
    sleep: { hours: null, quality: null },
    activity: { type: 'none', minutes: null, intensity: 0 },
    painkiller: false, meds: '', note: '',
  };
}

export function painScore(e) {
  if (!e) return null;
  const s = e.symptoms;
  return Math.max(s.unterleib || 0, s.ruecken || 0, s.kopf || 0);
}

export async function exportBackup(state) {
  const data = { app: 'endo-tracker', version: 1, exportedAt: new Date().toISOString(), settings: state.settings, entries: state.entries };
  return JSON.stringify(session ? await encryptObj(session, data) : data, null, 2);
}

// askPin: Funktion, die (falls nötig) nach der PIN der Sicherung fragt
export async function importBackup(text, askPin) {
  if (text.length > 20_000_000) throw new Error('Datei ist zu groß');
  const d = JSON.parse(text);
  if (isEncryptedBlob(d)) {
    const pin = await askPin();
    if (!pin) throw new Error('Abgebrochen');
    try { return cleanState((await openBlob(pin, d)).data); }
    catch { throw new Error('Falsche PIN für diese Sicherung'); }
  }
  if (!d || typeof d.entries !== 'object') throw new Error('Keine gültige Sicherung');
  return cleanState(d);
}

export function exportCSV(state) {
  const cols = ['Datum', ...SYMPTOMS.map(s => s.label), 'Energie', 'Stimmung', 'Anspannung', 'Blutung',
    'Neuer Zyklus', 'Arbeitstag', 'Ort', 'Stunden', 'Arbeitsstress', 'Arbeitsmenge', 'Schlaf h', 'Schlafqualität',
    'Bewegung', 'Minuten', 'Schmerzmittel', 'Medikamente', 'Notiz'];
  const esc = v => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // Schutz vor Formel-Einschleusung in Excel
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = Object.keys(state.entries).sort().map(k => {
    const e = state.entries[k];
    return [k, ...SYMPTOMS.map(s => e.symptoms[s.key] ?? 0), e.energy, e.mood, e.tension, e.bleeding,
      e.cycleStart ? 'ja' : '', e.work.workday ? 'ja' : 'nein', e.work.location || '', e.work.hours,
      e.work.stress, e.work.workload, e.sleep.hours, e.sleep.quality, e.activity.type, e.activity.minutes,
      e.painkiller ? 'ja' : '', e.meds, e.note].map(esc).join(';');
  });
  return '﻿' + [cols.join(';'), ...rows].join('\n');
}

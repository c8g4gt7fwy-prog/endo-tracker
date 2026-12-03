import { SYMPTOMS, SCALES, BLEEDING, MUCUS, ACTIVITIES, INTENSITY, PHASES, WEEKDAYS, WEEKDAYS_LONG, DEFAULT_SETTINGS } from './config.js';
import {
  loadPlain, saveState, isLocked, hasPin, unlock, forgetSession, setPin, removePin, requestPersistence,
  newEntry, todayKey, addDays, fromKey, weekday, painScore, exportBackup, importBackup, exportCSV,
} from './store.js';
import { estimatePhase } from './cycle.js';
import { recommend, claudePrompt } from './recommend.js';
import { heatmap, lineChart, symptomBars, phaseTable, hideTip, de } from './charts.js';
import { icon } from './icons.js';

// Schutz davor, dass die App unbemerkt in einer fremden Seite eingebettet wird
if (window.top !== window.self) { document.documentElement.innerHTML = ''; throw new Error('framed'); }

const state = { settings: { ...DEFAULT_SETTINGS }, entries: {} };
let current = todayKey();
let range = 7;
let openSecs = new Set();
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

function entry(create = false) {
  let e = state.entries[current];
  if (!e && create) e = state.entries[current] = newEntry(current, state.settings);
  return e || newEntry(current, state.settings);
}

function persist() {
  saveState(state);
  const s = $('#saved');
  s.classList.add('show');
  clearTimeout(persist.t);
  persist.t = setTimeout(() => s.classList.remove('show'), 1100);
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 3200);
}

// ---------- Navigation ----------
function showView(name) {
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== `view-${name}`; });
  document.querySelectorAll('.tabbar button').forEach(b => b.setAttribute('aria-current', b.dataset.view === name ? 'page' : 'false'));
  hideTip();
  if (name === 'today') renderToday();
  if (name === 'dash') renderDash();
  if (name === 'settings') renderSettings();
  window.scrollTo(0, 0);
}

// ---------- Bausteine ----------
function scale(name, value, sc) {
  return `<div class="seg" role="radiogroup" aria-label="${sc.label}">
    ${sc.options.map(o => `<button type="button" role="radio" aria-checked="${String(value) === o}" data-field="${name}" data-value="${o}">${o}</button>`).join('')}
  </div><div class="seg-ends"><span>${sc.low}</span><span>${sc.high}</span></div>`;
}
function chips(name, value, options) {
  return `<div class="chips" role="radiogroup">${options.map(o => `<button type="button" role="radio" aria-checked="${String(value) === String(o.key)}" data-field="${name}" data-value="${o.key}">${o.label}</button>`).join('')}</div>`;
}
function toggle(field, checked, label, hint = '') {
  return `<label class="row-toggle"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" class="switch" data-field="${field}" ${checked ? 'checked' : ''}></label>`;
}
function section(id, ic, title, body) {
  return `<details class="sec" data-sec="${id}" ${openSecs.has(id) ? 'open' : ''}>
    <summary><span class="sec-ic">${icon(ic)}</span><span class="sec-title">${title}</span><span class="sec-sum" id="sum-${id}"></span>${icon('down', 'chev')}</summary>
    <div class="sec-body">${body}</div></details>`;
}

// ---------- Heute ----------
function renderToday() {
  const e = entry();
  const d = fromKey(current);
  const isToday = current === todayKey();
  $('#date-label').textContent = isToday ? 'Heute' : current === addDays(todayKey(), -1) ? 'Gestern' : WEEKDAYS_LONG[d.getDay()];
  $('#date-sub').textContent = `${WEEKDAYS_LONG[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`;
  $('#next-day').disabled = isToday;
  if (!state.entries[current] && openSecs.size === 0) openSecs.add('befinden');

  $('#form').innerHTML = [
    section('befinden', 'mood', 'Befinden', `
      <div class="q"><span class="q-label">${icon('energy')}${SCALES.energy.label}</span>${scale('energy', e.energy, SCALES.energy)}</div>
      <div class="q"><span class="q-label">${icon('mood')}${SCALES.mood.label}</span>${scale('mood', e.mood, SCALES.mood)}</div>
      <div class="q"><span class="q-label">${icon('tension')}${SCALES.tension.label}</span>${scale('tension', e.tension, SCALES.tension)}</div>`),
    section('symptome', 'body', 'Symptome', `
      <p class="hint">0 = keine · 10 = unerträglich</p>
      ${SYMPTOMS.map(s => `
        <div class="sym">
          <label for="sym-${s.key}">${s.label}</label>
          <output id="out-${s.key}" data-v="${e.symptoms[s.key] || 0}">${e.symptoms[s.key] || '–'}</output>
          <input type="range" min="0" max="10" step="1" id="sym-${s.key}" data-symptom="${s.key}" value="${e.symptoms[s.key] || 0}">
        </div>`).join('')}`),
    section('zyklus', 'drop', 'Blutung & Zyklus', `
      <div class="q"><span class="q-label">Blutung</span>${chips('bleeding', e.bleeding, BLEEDING.map((l, i) => ({ key: i, label: l })))}</div>
      ${toggle('cycleStart', e.cycleStart, 'Neuer Zyklus beginnt heute')}
      <p class="hint">Diese Hinweise machen die Schätzung mit Mirena genauer:</p>
      ${toggle('signs.breast', e.signs.breast, 'Brustspannen')}
      ${toggle('signs.lhPositive', e.signs.lhPositive, 'Ovulationstest positiv')}
      <div class="q"><span class="q-label">Zervixschleim</span>${chips('signs.mucus', e.signs.mucus, MUCUS)}</div>
      <div class="q"><label class="q-label" for="phase-override">Phase selbst festlegen</label>
      <select id="phase-override" data-field="phaseOverride">
        <option value="">Automatisch schätzen</option>
        ${Object.entries(PHASES).filter(([k]) => k !== 'unbekannt').map(([k, p]) => `<option value="${k}" ${e.phaseOverride === k ? 'selected' : ''}>${p.label}</option>`).join('')}
      </select></div>`),
    section('arbeit', 'work', 'Arbeit', `
      ${toggle('work.workday', e.work.workday, 'Arbeitstag')}
      ${e.work.workday ? `
        <div class="q">${chips('work.location', e.work.location, [{ key: 'office', label: 'Office' }, { key: 'home', label: 'Homeoffice' }])}</div>
        <div class="q"><label class="q-label" for="work-hours">Stunden</label>
        <input type="number" inputmode="decimal" min="0" max="16" step="0.5" id="work-hours" data-field="work.hours" value="${e.work.hours ?? ''}"></div>
        <div class="q"><span class="q-label">${SCALES.stress.label}</span>${scale('work.stress', e.work.stress, SCALES.stress)}</div>
        <div class="q"><span class="q-label">${SCALES.workload.label}</span>${scale('work.workload', e.work.workload, SCALES.workload)}</div>` : ''}`),
    section('schlaf', 'sleep', 'Schlaf', `
      <div class="q"><label class="q-label" for="sleep-hours">Stunden letzte Nacht</label>
      <input type="number" inputmode="decimal" min="0" max="16" step="0.5" id="sleep-hours" data-field="sleep.hours" value="${e.sleep.hours ?? ''}" placeholder="z. B. 7,5"></div>
      <div class="q"><span class="q-label">${SCALES.sleepQuality.label}</span>${scale('sleep.quality', e.sleep.quality, SCALES.sleepQuality)}</div>`),
    section('mehr', 'move', 'Bewegung & Medikamente', `
      <div class="q"><span class="q-label">Bewegung heute <small>gerne abends nachtragen</small></span>${chips('activity.type', e.activity.type, ACTIVITIES)}</div>
      ${e.activity.type !== 'none' ? `
        <div class="q"><label class="q-label" for="act-min">Minuten</label>
        <input type="number" inputmode="numeric" min="0" max="600" id="act-min" data-field="activity.minutes" value="${e.activity.minutes ?? ''}"></div>
        <div class="q"><span class="q-label">Intensität</span>${chips('activity.intensity', e.activity.intensity, INTENSITY.map((l, i) => ({ key: i, label: l })))}</div>` : ''}
      ${toggle('painkiller', e.painkiller, 'Schmerzmittel genommen')}
      <div class="q"><label class="q-label" for="meds">Medikamente / Dosis</label>
      <input type="text" id="meds" data-field="meds" maxlength="300" autocomplete="off" value="${esc(e.meds)}" placeholder="z. B. Ibuprofen 400 mg"></div>
      <div class="q"><label class="q-label" for="note">Notiz</label>
      <textarea id="note" data-field="note" rows="3" maxlength="2000" placeholder="Was war heute besonders?">${esc(e.note)}</textarea></div>`),
  ].join('');
  updateSummaries();
  renderHeroAndPlan();
}

function updateSummaries() {
  const e = state.entries[current];
  const set = (id, txt, done) => { const el = $(`#sum-${id}`); el.textContent = txt; el.classList.toggle('done', !!done); };
  if (!e) { ['befinden', 'symptome', 'zyklus', 'arbeit', 'schlaf', 'mehr'].forEach(id => set(id, 'offen', false)); return; }
  set('befinden', e.energy && e.mood ? `Energie ${e.energy} · Stimmung ${e.mood}` : 'offen', e.energy && e.mood);
  const syms = SYMPTOMS.filter(s => e.symptoms[s.key] > 0).sort((a, b) => e.symptoms[b.key] - e.symptoms[a.key]);
  set('symptome', syms.length ? `${syms.length} · max. ${e.symptoms[syms[0].key]}` : 'keine', true);
  set('zyklus', BLEEDING[e.bleeding] === 'keine' ? 'keine Blutung' : BLEEDING[e.bleeding], true);
  set('arbeit', e.work.workday ? `${e.work.location === 'office' ? 'Office' : 'Home'} · ${String(e.work.hours).replace('.', ',')} h` : 'frei', true);
  set('schlaf', e.sleep.hours != null ? `${String(e.sleep.hours).replace('.', ',')} h` : 'offen', e.sleep.hours != null);
  const act = ACTIVITIES.find(a => a.key === e.activity.type);
  set('mehr', e.activity.type !== 'none' ? act.label : e.painkiller ? 'Schmerzmittel' : '–', e.activity.type !== 'none' || e.painkiller);
}

function ring(pct, level) {
  const r = 34, c = 2 * Math.PI * r;
  const off = pct == null ? c : c * (1 - pct / 100);
  return `<svg class="ring ${level || ''}" viewBox="0 0 84 84" aria-hidden="true">
    <circle cx="42" cy="42" r="${r}" class="ring-bg"/>
    <circle cx="42" cy="42" r="${r}" class="ring-fg" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 42 42)"/>
  </svg>`;
}

function renderHeroAndPlan() {
  const p = estimatePhase(current, state.entries, state.settings);
  const r = recommend(current, state.entries, state.settings, p);
  const ph = PHASES[p.phase];
  const confN = { niedrig: 1, mittel: 2, hoch: 3, manuell: 3 }[p.confidence] || 1;
  const LEVEL = { schon: 'Schontag', mittel: 'Ausgeglichen', stark: 'Guter Tag' };

  $('#hero').innerHTML = `
    <div class="hero-akku">
      ${ring(r.ready ? r.battery : null, r.level)}
      <div class="ring-num"><span class="rn">${r.ready ? `${r.battery}<small>%</small>` : '–'}</span><span class="rl">Akku</span></div>
    </div>
    <div class="hero-info">
      <span class="eyebrow">Zyklusphase</span>
      <div class="hero-phase">${ph.label}</div>
      <div class="hero-meta">${p.cycleDay ? `Zyklustag ${p.cycleDay} · ` : ''}<span class="conf" aria-label="Sicherheit ${p.confidence}">${[1, 2, 3].map(i => `<i class="${i <= confN ? 'on' : ''}"></i>`).join('')}</span> ${p.confidence === 'manuell' ? 'manuell' : 'Schätzung'}</div>
    </div>
    <details class="hero-more"><summary>Mehr zur Zyklusphase</summary>
      <p>${ph.text}</p><p class="muted">${esc(p.reason)}${state.settings.mirenaDate ? ' Berücksichtigt: Hormonspirale.' : ''}</p></details>`;

  const el = $('#plan');
  if (!r.ready) {
    el.innerHTML = `<div class="plan-empty">${icon('plan')}<p><b>Dein Plan für heute</b><br>Trag Energie und Stimmung ein, dann bekommst du hier deine Empfehlungen.</p></div>`;
    return;
  }
  el.innerHTML = `
    <div class="plan-head"><span class="eyebrow">Dein Plan für heute</span><h2>${r.headline}</h2></div>
    ${r.flags.map(f => `<div class="flag" role="alert">${icon('alert')}<p>${f}</p></div>`).join('')}
    ${r.sections.filter(s => s.items.length).map(s => `
      <article class="plan-card">
        <header><span class="plan-ic">${icon(s.icon)}</span><h3>${s.title}</h3></header>
        <ul>${s.items.map(i => `<li>${i}</li>`).join('')}</ul>
      </article>`).join('')}
    <button type="button" class="btn ghost" id="copy-claude">${icon('chat')}Mit Claude besprechen</button>
    <p class="fine">Kopiert eine Zusammenfassung in die Zwischenablage. Sie verlässt dein Handy nur, wenn du sie selbst in die Claude-App einfügst. Allgemeine Alltagstipps, kein ärztlicher Rat.</p>`;
  $('#copy-claude').addEventListener('click', () => copyForClaude(p));
}

async function copyForClaude(p) {
  const text = claudePrompt(current, state.entries, state.settings, p, SYMPTOMS, PHASES);
  if (!(await writeClipboard(text))) { toast('Kopieren hat nicht geklappt.'); return; }
  clip.at = Date.now();
  clearTimeout(clip.timer);
  clip.timer = setTimeout(() => clearClipboardIfOurs(false), CLIP_TTL);
  showClipBar();
  toast('Kopiert. Öffne die Claude-App und füge den Text ein.');
}

// ---------- Zwischenablage nach dem Kopieren wieder leeren ----------
// iOS erlaubt das Leeren nur nach einem Tippen in der App. Darum: automatisch nach 2 Minuten
// (klappt, wenn die App offen ist), sonst beim ersten Tippen nach der Rückkehr, plus Knopf zum Leeren.
const CLIP_TTL = 2 * 60 * 1000;
const clip = { at: 0, timer: null };
async function writeClipboard(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch { return false; }
  }
}
async function clearClipboardIfOurs(force) {
  if (!clip.at) return;
  if (!force && Date.now() - clip.at < CLIP_TTL) return;
  if (await writeClipboard(' ')) { clip.at = 0; clearTimeout(clip.timer); hideClipBar(); }
}
function showClipBar() {
  const bar = $('#clipbar');
  bar.hidden = false;
}
function hideClipBar() { $('#clipbar').hidden = true; }

function setPath(obj, path, value) {
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
  o[parts[parts.length - 1]] = value;
}
function getPath(obj, path) { return path.split('.').reduce((o, k) => o?.[k], obj); }

const NUMERIC = new Set(['energy', 'mood', 'tension', 'bleeding', 'work.stress', 'work.workload', 'sleep.quality', 'activity.intensity']);
const UNSELECTABLE = new Set(['energy', 'mood', 'tension', 'work.stress', 'work.workload', 'sleep.quality']);
const RERENDER = new Set(['work.workday', 'activity.type']);
const ALLOWED = new Set(['energy', 'mood', 'tension', 'bleeding', 'cycleStart', 'signs.breast', 'signs.lhPositive', 'signs.mucus', 'phaseOverride',
  'work.workday', 'work.location', 'work.hours', 'work.stress', 'work.workload', 'sleep.hours', 'sleep.quality',
  'activity.type', 'activity.minutes', 'activity.intensity', 'painkiller', 'meds', 'note']);

function onFormEvent(ev) {
  const t = ev.target.closest('[data-field],[data-symptom]');
  if (!t) return;
  const e = entry(true);
  if (t.dataset.symptom) {
    const v = Math.max(0, Math.min(10, Number(t.value) || 0));
    e.symptoms[t.dataset.symptom] = v;
    const out = $(`#out-${t.dataset.symptom}`);
    out.textContent = v || '–'; out.dataset.v = v;
  } else {
    const field = t.dataset.field;
    if (!ALLOWED.has(field)) return;
    let v;
    if (t.tagName === 'BUTTON') {
      v = NUMERIC.has(field) ? Number(t.dataset.value) : t.dataset.value;
      if (UNSELECTABLE.has(field) && getPath(e, field) === v) v = null; // nochmal tippen = abwählen
      t.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b === t && v !== null)));
    } else if (t.type === 'checkbox') v = t.checked;
    else if (t.type === 'number') v = t.value === '' ? null : Math.max(0, Number(t.value));
    else v = t.value;
    setPath(e, field, v);
    if (field === 'work.workday' && v && !e.work.location) {
      e.work.location = state.settings.officeDays.includes(weekday(current)) ? 'office' : 'home';
      e.work.hours = e.work.hours || state.settings.workHours;
    }
    if (RERENDER.has(field)) { persist(); renderToday(); return; }
  }
  persist();
  updateSummaries();
  renderHeroAndPlan();
}

// ---------- Übersicht ----------
function renderDash() {
  const days = [];
  for (let i = range - 1; i >= 0; i--) days.push(addDays(todayKey(), -i));
  const phaseCache = {};
  const phaseOf = k => (phaseCache[k] ||= estimatePhase(k, state.entries, state.settings).phase);
  const logged = days.filter(k => state.entries[k]);
  const avg = f => { const v = logged.map(k => f(state.entries[k])).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const fmt = v => (v == null ? '–' : de(v));
  const tile = (num, lbl, sub = '') => `<div class="tile"><div class="tile-lbl">${lbl}</div><div class="tile-num">${num}${sub ? `<small>${sub}</small>` : ''}</div></div>`;

  $('#tiles').innerHTML =
    tile(fmt(avg(painScore)), 'Ø Schmerz', '/10') +
    tile(fmt(avg(e => e.energy)), 'Ø Energie', '/5') +
    tile(fmt(avg(e => e.mood)), 'Ø Stimmung', '/5') +
    tile(logged.filter(k => state.entries[k].painkiller).length, 'Schmerzmittel', ' Tage') +
    tile(logged.filter(k => state.entries[k].bleeding > 0).length, 'Blutung', ' Tage') +
    tile(logged.length, 'Eingetragen', `/${days.length}`);

  heatmap($('#chart-heat'), days, state.entries);
  lineChart($('#chart-lines'), days, state.entries, phaseOf);
  symptomBars($('#chart-bars'), days, state.entries);
  phaseTable($('#chart-phase'), days, state.entries, phaseOf);
  renderInsights(logged);
}

function renderInsights(logged) {
  const E = logged.map(k => ({ k, e: state.entries[k] }));
  const out = [];
  const compare = (label, A, B, nameA, nameB, f, unit) => {
    if (A.length < 3 || B.length < 3) return;
    const a = A.reduce((s, x) => s + f(x.e), 0) / A.length;
    const b = B.reduce((s, x) => s + f(x.e), 0) / B.length;
    if (Math.abs(a - b) < 0.5) return;
    out.push(`<li><span>${label}</span><b>${de(a)}</b> ${nameA} · <b>${de(b)}</b> ${nameB}<small>${unit}</small></li>`);
  };
  const ws = E.filter(x => x.e.work?.workday && x.e.work.stress != null);
  compare('Schmerz und Arbeitsstress', ws.filter(x => x.e.work.stress >= 4), ws.filter(x => x.e.work.stress <= 2), 'viel Stress', 'wenig Stress', painScore, ' Skala 0–10');
  compare('Energie und Arbeitsstress', ws.filter(x => x.e.work.stress >= 4 && x.e.energy), ws.filter(x => x.e.work.stress <= 2 && x.e.energy), 'viel Stress', 'wenig Stress', x => x.energy, ' Skala 1–5');
  const w = E.filter(x => x.e.work?.workday && x.e.energy != null);
  compare('Energie Office vs. Homeoffice', w.filter(x => x.e.work.location === 'office'), w.filter(x => x.e.work.location === 'home'), 'Office', 'Homeoffice', x => x.energy, ' Skala 1–5');
  const sl = E.filter(x => x.e.sleep?.hours != null && x.e.energy != null);
  compare('Energie und Schlaf', sl.filter(x => x.e.sleep.hours < 6.5), sl.filter(x => x.e.sleep.hours >= 7), 'unter 6,5 h', 'ab 7 h', x => x.energy, ' Skala 1–5');
  const hard = k => { const p = state.entries[addDays(k, -1)]; return p && ['gym', 'gravel'].includes(p.activity?.type) && p.activity.intensity === 2; };
  const en = E.filter(x => x.e.energy != null && state.entries[addDays(x.k, -1)]);
  compare('Energie nach hartem Training', en.filter(x => hard(x.k)), en.filter(x => !hard(x.k)), 'am Tag danach', 'sonst', x => x.energy, ' Skala 1–5');

  $('#insights').innerHTML = out.length
    ? `<ul class="insights">${out.join('')}</ul><p class="fine">Muster, keine Beweise. Je mehr Tage du einträgst, desto aussagekräftiger.</p>`
    : '<p class="muted">Sobald genug Tage eingetragen sind (mind. 3 pro Gruppe), erscheinen hier Zusammenhänge, z. B. zwischen Arbeitsstress und Schmerzen.</p>';
}

// ---------- Einstellungen ----------
function renderSettings() {
  const s = state.settings;
  const dayBoxes = (field, arr) => `<div class="chips">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button type="button" role="checkbox" aria-checked="${arr.includes(d)}" data-setting-day="${field}" data-value="${d}">${WEEKDAYS[d]}</button>`).join('')}</div>`;
  const pin = hasPin();
  $('#settings-form').innerHTML = `
    <section class="card">
      <h2>${icon('lock')}Sicherheit</h2>
      <div class="status ${pin ? 'ok' : 'warn'}">${icon('shield')}<p>${pin
        ? '<b>PIN-Sperre aktiv.</b> Deine Daten sind auf diesem Gerät verschlüsselt gespeichert.'
        : '<b>Keine PIN-Sperre.</b> Deine Daten bleiben auf dem Gerät, sind aber nicht zusätzlich verschlüsselt.'}</p></div>
      ${pin ? `
        <div class="q"><label class="q-label" for="lock-after">Automatisch sperren nach</label>
        <select id="lock-after" data-setting="lockAfterMin">
          ${[[0, 'sofort'], [1, '1 Minute'], [5, '5 Minuten'], [15, '15 Minuten']].map(([v, l]) => `<option value="${v}" ${s.lockAfterMin === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select></div>
        <button type="button" class="btn ghost" data-action="lock">${icon('lock')}Jetzt sperren</button>
        <button type="button" class="btn ghost" data-action="change-pin">PIN ändern</button>
        <button type="button" class="btn ghost danger" data-action="remove-pin">PIN-Sperre entfernen</button>`
      : `<button type="button" class="btn" data-action="set-pin">${icon('lock')}PIN-Sperre einrichten</button>`}
      <details class="info"><summary>Wie sind meine Daten geschützt?</summary>
        <ul>
          <li>Alle Einträge bleiben <b>nur auf diesem Gerät</b>. Die App hat keinen Server, kein Konto, keine Werbung und kein Tracking.</li>
          <li>Strenge Sicherheitsregeln im Browser verhindern, dass die App Daten an andere Adressen schickt oder fremden Code lädt.</li>
          <li>Mit PIN: Verschlüsselung mit AES-256. Der Schlüssel entsteht aus deiner PIN und wird nirgends gespeichert.</li>
          <li>Sicherungen sind mit PIN ebenfalls verschlüsselt. Der Tabellen-Export (CSV) ist <b>nicht</b> verschlüsselt.</li>
          <li><b>PIN vergessen = Daten weg.</b> Niemand kann sie wiederherstellen, auch nicht über GitHub. Mach regelmäßig Sicherungen.</li>
        </ul>
      </details>
    </section>
    <section class="card">
      <h2>${icon('drop')}Hormonspirale & Zyklus</h2>
      <div class="q"><label class="q-label" for="mirena">Hormonspirale eingesetzt am <small>falls vorhanden</small></label>
      <input type="date" id="mirena" data-setting="mirenaDate" value="${s.mirenaDate}"></div>
      <div class="q"><label class="q-label" for="cyclen">Angenommene Zykluslänge (Tage)</label>
      <input type="number" id="cyclen" min="20" max="45" data-setting="cycleLengthDefault" value="${s.cycleLengthDefault}">
      <p class="hint">Wird genutzt, bis genug eigene Daten vorhanden sind.</p></div>
    </section>
    <section class="card">
      <h2>${icon('chat')}Über mich</h2>
      <div class="q"><label class="q-label" for="about">Text für „Mit Claude besprechen“</label>
      <textarea id="about" data-setting="aboutMe" rows="4" maxlength="1000" placeholder="z. B. Diagnosen, Verhütung, Sportarten, was dir wichtig ist">${esc(s.aboutMe)}</textarea>
      <p class="hint">Wird nur auf diesem Gerät gespeichert (mit PIN verschlüsselt) und beim Kopieren vorangestellt.</p></div>
    </section>
    <section class="card">
      <h2>${icon('work')}Arbeit</h2>
      <div class="q"><span class="q-label">Arbeitstage</span>${dayBoxes('workDays', s.workDays)}</div>
      <div class="q"><span class="q-label">Office-Tage</span>${dayBoxes('officeDays', s.officeDays)}</div>
      <div class="q"><span class="q-label">Feste Office-Tage</span>${dayBoxes('fixedOfficeDays', s.fixedOfficeDays)}</div>
      <div class="q"><label class="q-label" for="whours">Stunden pro Arbeitstag</label>
      <input type="number" id="whours" min="1" max="14" step="0.5" data-setting="workHours" value="${s.workHours}"></div>
    </section>
    <section class="card">
      <h2>${icon('table')}Deine Daten</h2>
      <p class="hint">${Object.keys(state.entries).length} Einträge auf diesem Gerät. Speichere Sicherungen z. B. in „Dateien“ auf deinem iPhone.</p>
      <button type="button" class="btn" data-action="backup">${icon('download')}Sicherung herunterladen${pin ? ' (verschlüsselt)' : ''}</button>
      <label class="btn ghost">${icon('upload')}Sicherung wiederherstellen<input type="file" accept="application/json,.json" id="file-import" hidden></label>
      <button type="button" class="btn ghost" data-action="csv">${icon('table')}Tabelle (CSV) für Ärztin / Excel</button>
      <button type="button" class="btn ghost danger" data-action="wipe">${icon('trash')}Alle Daten löschen</button>
    </section>`;
}

function download(name, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function onSettingsChange(ev) {
  const t = ev.target;
  if (t.id === 'file-import') return onImport(ev);
  const key = t.dataset.setting;
  if (!key) return;
  if (key === 'mirenaDate') state.settings.mirenaDate = /^\d{4}-\d{2}-\d{2}$/.test(t.value) ? t.value : '';
  else if (key === 'lockAfterMin') state.settings.lockAfterMin = Number(t.value);
  else if (key === 'aboutMe') state.settings.aboutMe = String(t.value).slice(0, 1000);
  else if (key === 'workHours') state.settings.workHours = Math.min(16, Math.max(1, Number(t.value) || 8));
  else if (key === 'cycleLengthDefault') state.settings.cycleLengthDefault = Math.min(45, Math.max(20, Math.round(Number(t.value)) || 28));
  persist();
}

async function onSettingsClick(ev) {
  const dayBtn = ev.target.closest('[data-setting-day]');
  if (dayBtn) {
    const key = dayBtn.dataset.settingDay, d = Number(dayBtn.dataset.value);
    const set = new Set(state.settings[key]);
    set.has(d) ? set.delete(d) : set.add(d);
    state.settings[key] = [...set];
    dayBtn.setAttribute('aria-checked', String(set.has(d)));
    persist();
    return;
  }
  const btn = ev.target.closest('[data-action]');
  if (!btn) return;
  const a = btn.dataset.action;
  if (a === 'backup') download(`endo-tracker-sicherung-${todayKey()}.json`, await exportBackup(state), 'application/json');
  if (a === 'csv') {
    if (confirm('Die Tabelle ist NICHT verschlüsselt. Nur an vertrauenswürdige Stellen weitergeben (z. B. deine Ärztin). Fortfahren?')) {
      download(`endo-tracker-${todayKey()}.csv`, exportCSV(state), 'text/csv;charset=utf-8');
    }
  }
  if (a === 'wipe' && confirm('Wirklich ALLE Einträge löschen? Das kann nicht rückgängig gemacht werden. Tipp: vorher eine Sicherung herunterladen.')) {
    state.entries = {}; persist(); renderSettings(); toast('Alle Einträge gelöscht.');
  }
  if (a === 'set-pin' || a === 'change-pin') {
    const pin = await pinDialog({ title: 'Neue PIN festlegen', text: 'Mindestens 6 Ziffern. Wenn du die PIN vergisst, sind deine Daten nicht wiederherstellbar.' });
    if (!pin) return;
    const again = await pinDialog({ title: 'PIN wiederholen', text: 'Bitte gib die PIN zur Bestätigung noch einmal ein.' });
    if (again !== pin) { toast('Die PINs stimmen nicht überein.'); return; }
    await setPin(pin, state);
    renderSettings(); toast('PIN-Sperre ist aktiv. Deine Daten sind jetzt verschlüsselt.');
  }
  if (a === 'remove-pin' && confirm('PIN-Sperre entfernen? Deine Daten werden dann unverschlüsselt auf dem Gerät gespeichert.')) {
    await removePin(state); renderSettings(); toast('PIN-Sperre entfernt.');
  }
  if (a === 'lock') lockNow();
}

async function onImport(ev) {
  const file = ev.target.files?.[0];
  ev.target.value = '';
  if (!file) return;
  try {
    const data = await importBackup(await file.text(), () => pinDialog({ title: 'PIN der Sicherung', text: 'Diese Sicherung ist verschlüsselt.' }));
    const n = Object.keys(data.entries).length;
    if (confirm(`Sicherung mit ${n} Einträgen wiederherstellen? Die aktuellen Daten werden ersetzt.`)) {
      state.settings = data.settings; state.entries = data.entries;
      persist(); renderSettings(); toast('Sicherung wiederhergestellt.');
    }
  } catch (e) { toast('Die Datei konnte nicht gelesen werden: ' + e.message); }
}

// ---------- PIN-Eingabe & Sperre ----------
function pinDialog({ title, text, unlockMode = false, check }) {
  return new Promise(resolve => {
    const box = $('#lock');
    let pin = '';
    box.innerHTML = `
      <div class="lock-inner">
        <div class="lock-logo">${icon('lock')}</div>
        <h2>${title}</h2>
        <p class="lock-text">${text}</p>
        <div class="pin-dots" aria-live="polite"></div>
        <p class="lock-error" role="alert"></p>
        <div class="pad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-k="${n}">${n}</button>`).join('')}
          ${unlockMode ? '<span></span>' : '<button type="button" data-k="cancel" class="pad-text">Abbrechen</button>'}
          <button type="button" data-k="0">0</button>
          <button type="button" data-k="del" class="pad-text" aria-label="Löschen">⌫</button>
        </div>
        <button type="button" class="btn" data-k="ok">${unlockMode ? 'Entsperren' : 'Weiter'}</button>
      </div>`;
    box.hidden = false;
    document.body.classList.add('locked');
    const dots = box.querySelector('.pin-dots'), err = box.querySelector('.lock-error');
    const draw = () => { dots.innerHTML = Array.from({ length: Math.max(6, pin.length) }, (_, i) => `<i class="${i < pin.length ? 'on' : ''}"></i>`).join(''); };
    draw();
    const close = val => { box.hidden = true; box.innerHTML = ''; document.body.classList.remove('locked'); document.removeEventListener('keydown', onKey); resolve(val); };
    const submit = async () => {
      if (pin.length < 6) { err.textContent = 'Die PIN muss mindestens 6 Ziffern haben.'; return; }
      if (check) {
        err.textContent = 'Prüfe …';
        const res = await check(pin);
        if (res !== true) { err.textContent = res; pin = ''; draw(); return; }
      }
      close(pin);
    };
    const press = k => {
      if (k === 'cancel') return close(null);
      if (k === 'del') pin = pin.slice(0, -1);
      else if (k === 'ok') return submit();
      else if (/^\d$/.test(k) && pin.length < 12) pin += k;
      err.textContent = ''; draw();
    };
    box.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => press(b.dataset.k)));
    const onKey = ev => {
      if (/^\d$/.test(ev.key)) press(ev.key);
      else if (ev.key === 'Backspace') press('del');
      else if (ev.key === 'Enter') press('ok');
      else if (ev.key === 'Escape' && !unlockMode) press('cancel');
    };
    document.addEventListener('keydown', onKey);
  });
}

function failDelay() {
  const n = Number(localStorage.getItem('endoTracker.fails') || 0);
  if (n < 5) return 0;
  const until = Number(localStorage.getItem('endoTracker.failUntil') || 0);
  return Math.max(0, until - Date.now());
}

async function showUnlock() {
  $('#app').hidden = true;
  await pinDialog({
    title: 'Mein Endo-Tracker', text: 'Gib deine PIN ein.', unlockMode: true,
    check: async pin => {
      const wait = failDelay();
      if (wait > 0) return `Zu viele Fehlversuche. Bitte warte ${Math.ceil(wait / 1000)} Sekunden.`;
      try {
        const data = await unlock(pin);
        state.settings = data.settings; state.entries = data.entries;
        localStorage.removeItem('endoTracker.fails'); localStorage.removeItem('endoTracker.failUntil');
        return true;
      } catch {
        const n = Number(localStorage.getItem('endoTracker.fails') || 0) + 1;
        localStorage.setItem('endoTracker.fails', n);
        if (n >= 5) localStorage.setItem('endoTracker.failUntil', Date.now() + 30000 * 2 ** (n - 5));
        return n >= 5 ? 'Falsche PIN. Kurze Wartezeit aktiv.' : 'Falsche PIN.';
      }
    },
  });
  $('#app').hidden = false;
  current = todayKey();
  showView('today');
}

function lockNow() {
  if (!hasPin()) return;
  forgetSession();
  state.entries = {}; state.settings = { ...DEFAULT_SETTINGS };
  hideTip();
  $('#app').hidden = true;
  // Alle Ansichten leeren, damit keine Daten im Speicher der Seite zurückbleiben
  ['#form', '#plan', '#hero', '#tiles', '#chart-heat', '#chart-lines', '#chart-bars', '#chart-phase', '#insights', '#settings-form']
    .forEach(sel => { $(sel).innerHTML = ''; });
  clearClipboardIfOurs(true);
  showUnlock();
}

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    document.body.classList.add('cover'); // verdeckt Inhalte in der App-Übersicht
    hideTip();
  } else {
    document.body.classList.remove('cover');
    if (hasPin() && $('#lock').hidden && Date.now() - hiddenAt >= state.settings.lockAfterMin * 60000) lockNow();
  }
});

// ---------- Start ----------
function bind() {
  document.querySelectorAll('.tabbar button').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));
  $('#prev-day').addEventListener('click', () => { current = addDays(current, -1); openSecs = new Set(); renderToday(); });
  $('#next-day').addEventListener('click', () => { if (current < todayKey()) { current = addDays(current, 1); openSecs = new Set(); renderToday(); } });
  const form = $('#form');
  form.addEventListener('click', ev => { if (ev.target.closest('button[data-field]')) onFormEvent(ev); });
  form.addEventListener('input', ev => { if (ev.target.matches('[data-symptom], input[type=text], input[type=number], textarea')) onFormEvent(ev); });
  form.addEventListener('change', ev => { if (ev.target.matches('input[type=checkbox], select')) onFormEvent(ev); });
  form.addEventListener('toggle', ev => {
    const d = ev.target.closest?.('details.sec'); if (!d) return;
    d.open ? openSecs.add(d.dataset.sec) : openSecs.delete(d.dataset.sec);
  }, true);
  document.querySelectorAll('#range button').forEach(b => b.addEventListener('click', () => {
    range = Number(b.dataset.range);
    document.querySelectorAll('#range button').forEach(x => x.setAttribute('aria-checked', String(x === b)));
    renderDash();
  }));
  $('#settings-form').addEventListener('change', onSettingsChange);
  $('#settings-form').addEventListener('click', onSettingsClick);
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (!$('#view-dash').hidden) renderDash(); }, 200); });
  $('#clip-clear').addEventListener('click', async () => { await clearClipboardIfOurs(true); toast('Zwischenablage geleert.'); });
  // Erstes Tippen nach Ablauf der 2 Minuten leert die Zwischenablage (iOS braucht dafür ein Tippen)
  document.addEventListener('pointerdown', () => clearClipboardIfOurs(false), true);
  $('#prev-day').innerHTML = icon('left');
  $('#next-day').innerHTML = icon('right');
  document.querySelectorAll('.tabbar button').forEach(b => { b.insertAdjacentHTML('afterbegin', icon(b.dataset.icon)); });
}

async function init() {
  bind();
  requestPersistence();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (isLocked()) { await showUnlock(); return; }
  const data = loadPlain();
  state.settings = data.settings; state.entries = data.entries;
  showView('today');
}

init();

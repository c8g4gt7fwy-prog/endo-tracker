// Diagramme für die Übersicht – ohne externe Bibliothek, damit alles offline funktioniert.
import { SYMPTOMS, PHASES, WEEKDAYS } from './config.js';
import { fromKey, weekday, painScore } from './store.js';

// Sequenzielle Farbskala (eine Farbe, hell → dunkel) für die Symptomstärke 1–10
const RAMP = ['#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced', '#338ced', '#257de0', '#1b64be', '#0e3d7e'];
// Farben stehen als Klassen .lv-1 … .lv-10 in style.css (keine Inline-Styles wegen strenger Sicherheitsregeln)
const lv = v => `lv-${Math.min(10, v)}`;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const de = v => v.toFixed(1).replace('.', ',');
const fmtDay = k => { const d = fromKey(k); return `${WEEKDAYS[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`; };

// ---------- Tooltip ----------
let tip;
function tooltip() {
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'tooltip';
    tip.setAttribute('role', 'status');
    document.body.appendChild(tip);
    document.addEventListener('scroll', hideTip, { passive: true, capture: true });
  }
  return tip;
}
function showTip(html, x, y) {
  const t = tooltip();
  t.innerHTML = html;
  t.style.display = 'block';
  const w = t.offsetWidth, h = t.offsetHeight;
  let left = x + 12, top = y - h - 12;
  if (left + w > window.innerWidth - 8) left = x - w - 12;
  if (left < 8) left = 8;
  if (top < 8) top = y + 16;
  t.style.left = left + 'px';
  t.style.top = top + 'px';
}
export function hideTip() { if (tip) tip.style.display = 'none'; }

function dayLabel(k, i, n) {
  const d = fromKey(k);
  if (n <= 7) return WEEKDAYS[d.getDay()];
  if (n <= 31) return (i % 3 === 0 || i === n - 1) ? String(d.getDate()) : '';
  return d.getDate() === 1 || i === 0 ? `${d.getDate()}.${d.getMonth() + 1}.` : '';
}

// ---------- Heatmap: Symptome × Tage ----------
export function heatmap(el, days, entries) {
  const n = days.length;
  const minCell = n <= 7 ? 28 : n <= 31 ? 10 : 6;
  let html = '<div class="heat">';
  for (const s of SYMPTOMS) {
    html += `<div class="heat-label">${esc(s.label)}</div>`;
    days.forEach(k => {
      const e = entries[k];
      const v = e ? (e.symptoms[s.key] || 0) : null;
      const cls = v === null ? 'heat-cell empty' : v === 0 ? 'heat-cell zero' : `heat-cell ${lv(v)}`;
      html += `<div class="${cls}" data-tip="${esc(fmtDay(k))}<br><b>${esc(s.label)}</b>: ${v === null ? 'kein Eintrag' : v + '/10'}"></div>`;
    });
  }
  html += '<div></div>';
  days.forEach((k, i) => { html += `<div class="heat-day">${dayLabel(k, i, n)}</div>`; });
  html += '</div>';
  html += `<div class="heat-legend"><span>Stärke</span><span class="sw zero"></span>0`;
  [1, 4, 7, 10].forEach(v => { html += `<span class="sw ${lv(v)}"></span>${v}`; });
  html += `<span class="sw empty"></span>kein Eintrag</div>`;
  el.innerHTML = html;
  el.querySelector('.heat').style.gridTemplateColumns = `minmax(118px, max-content) repeat(${n}, minmax(${minCell}px, 1fr))`;
  el.querySelectorAll('[data-tip]').forEach(c => {
    c.addEventListener('pointerenter', ev => showTip(c.dataset.tip, ev.clientX, ev.clientY));
    c.addEventListener('pointerdown', ev => showTip(c.dataset.tip, ev.clientX, ev.clientY));
    c.addEventListener('pointerleave', hideTip);
  });
}

// ---------- Linien: Energie, Stimmung, Anspannung (gleiche Skala 1–5) ----------
const SERIES = [
  { key: 'energy', label: 'Energie', cls: 's1' },
  { key: 'mood', label: 'Stimmung', cls: 's2' },
  { key: 'tension', label: 'Anspannung', cls: 's3' },
];

export function lineChart(el, days, entries, phaseOf) {
  const n = days.length;
  const W = Math.max(280, el.clientWidth || 320);
  const H = 220;
  const m = { l: 26, r: 92, t: 22, b: 24 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const x = i => m.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = v => m.t + ih - ((v - 1) / 4) * ih;
  const step = n > 1 ? iw / (n - 1) : iw;

  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Energie, Stimmung und Anspannung im Verlauf">`;

  // Zyklusphasen als Hintergrund
  let runStart = 0;
  for (let i = 1; i <= n; i++) {
    const p = i < n ? phaseOf(days[i]) : null;
    if (i === n || p !== phaseOf(days[runStart])) {
      const ph = phaseOf(days[runStart]);
      const x0 = Math.max(m.l, x(runStart) - step / 2), x1 = Math.min(m.l + iw, x(i - 1) + step / 2);
      if (ph && ph !== 'unbekannt') {
        svg += `<rect x="${x0}" y="${m.t}" width="${Math.max(0, x1 - x0)}" height="${ih}" class="band band-${ph}"/>`;
        if (x1 - x0 >= 14) svg += `<text x="${(x0 + x1) / 2}" y="${m.t - 7}" class="band-label" text-anchor="middle">${PHASES[ph].short}</text>`;
      }
      runStart = i;
    }
  }

  // Raster
  for (let v = 1; v <= 5; v++) {
    svg += `<line x1="${m.l}" x2="${m.l + iw}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`;
    svg += `<text x="${m.l - 8}" y="${y(v) + 4}" class="axis" text-anchor="end">${v}</text>`;
  }
  days.forEach((k, i) => {
    const lbl = dayLabel(k, i, n);
    if (lbl) svg += `<text x="${x(i)}" y="${H - 6}" class="axis" text-anchor="middle">${lbl}</text>`;
  });

  // Linien (Lücken bei fehlenden Tagen)
  const labelYs = [];
  for (const s of SERIES) {
    let d = '', pen = false, lastI = -1;
    days.forEach((k, i) => {
      const v = entries[k]?.[s.key];
      if (v == null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
      pen = true; lastI = i;
    });
    if (d) svg += `<path d="${d}" class="ln ${s.cls}" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (n <= 31) days.forEach((k, i) => {
      const v = entries[k]?.[s.key];
      if (v != null) svg += `<circle cx="${x(i)}" cy="${y(v)}" r="${n <= 7 ? 4 : 3}" class="pt ${s.cls}" stroke-width="2"/>`;
    });
    if (lastI >= 0) labelYs.push({ s, y: y(entries[days[lastI]][s.key]), x: x(lastI) });
  }
  // Direkte Beschriftung am Linienende, ohne Überlappung
  labelYs.sort((a, b) => a.y - b.y);
  for (let i = 1; i < labelYs.length; i++) if (labelYs[i].y - labelYs[i - 1].y < 13) labelYs[i].y = labelYs[i - 1].y + 13;
  labelYs.forEach(l => { svg += `<text x="${m.l + iw + 8}" y="${l.y + 4}" class="direct-label">${l.s.label}</text>`; });

  svg += `<line class="crosshair hidden" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}"/>`;
  svg += `<rect class="hit" x="${m.l - step / 2}" y="0" width="${iw + step}" height="${H}" fill="transparent"/>`;
  svg += '</svg>';

  el.innerHTML = `<div class="legend">${SERIES.map(s => `<span><i class="dot ${s.cls}"></i>${s.label}</span>`).join('')}<span class="legend-note">Hintergrund: M Blutung · F Follikel · E Eisprung · L Luteal · P prämenstruell</span></div>` + svg;

  const svgEl = el.querySelector('svg');
  const cross = el.querySelector('.crosshair');
  const hit = el.querySelector('.hit');
  const move = ev => {
    const r = svgEl.getBoundingClientRect();
    const px = (ev.clientX - r.left) * (W / r.width);
    const i = Math.max(0, Math.min(n - 1, Math.round(n === 1 ? 0 : ((px - m.l) / iw) * (n - 1))));
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.classList.remove('hidden');
    const k = days[i], e = entries[k];
    const ph = phaseOf(k);
    const rows = e ? SERIES.map(s => `<span class="tip-row"><i class="dot ${s.cls}"></i>${s.label}: <b>${e[s.key] ?? '–'}</b></span>`).join('') : '<span>kein Eintrag</span>';
    showTip(`${fmtDay(k)}${ph && ph !== 'unbekannt' ? ' · ' + PHASES[ph].label : ''}<br>${rows}`, ev.clientX, ev.clientY);
  };
  hit.addEventListener('pointermove', move);
  hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { cross.classList.add('hidden'); hideTip(); });
}

// ---------- Balken: durchschnittliche Stärke je Symptom ----------
export function symptomBars(el, days, entries) {
  const logged = days.filter(k => entries[k]);
  if (!logged.length) { el.innerHTML = '<p class="muted">Noch keine Einträge in diesem Zeitraum.</p>'; return; }
  const rows = SYMPTOMS.map(s => {
    const vals = logged.map(k => entries[k].symptoms[s.key] || 0);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const daysWith = vals.filter(v => v > 0).length;
    return { s, avg, daysWith };
  }).sort((a, b) => b.avg - a.avg);
  el.innerHTML = rows.map(r => `
    <div class="bar-row" title="${esc(r.s.label)}: Ø ${de(r.avg)}/10 an ${r.daysWith} von ${logged.length} Tagen">
      <span class="bar-label">${esc(r.s.label)}</span>
      <span class="bar-track"><span class="bar" data-w="${(r.avg / 10) * 100}"></span></span>
      <span class="bar-value">${de(r.avg)} <small>${r.daysWith}/${logged.length} Tage</small></span>
    </div>`).join('');
  el.querySelectorAll('.bar').forEach(b => { b.style.width = b.dataset.w + '%'; });
}

// ---------- Tabelle: Wie geht es dir in welcher Phase? ----------
export function phaseTable(el, days, entries, phaseOf) {
  const groups = {};
  days.forEach(k => {
    const e = entries[k]; if (!e) return;
    const p = phaseOf(k);
    (groups[p] ||= []).push(e);
  });
  const order = ['menstruation', 'follikel', 'eisprung', 'luteal', 'praemenstruell', 'unbekannt'];
  const avg = (arr, f) => { const v = arr.map(f).filter(x => x != null); return v.length ? de(v.reduce((a, b) => a + b, 0) / v.length) : '–'; };
  const present = order.filter(p => groups[p]);
  if (!present.length) { el.innerHTML = '<p class="muted">Noch keine Einträge in diesem Zeitraum.</p>'; return; }
  el.innerHTML = `<table class="phase-table"><thead><tr><th>Phase</th><th>Tage</th><th>Energie</th><th>Stimmung</th><th>Schmerz</th></tr></thead><tbody>
    ${present.map(p => `<tr><td>${PHASES[p].name}</td><td>${groups[p].length}</td><td>${avg(groups[p], e => e.energy)}</td><td>${avg(groups[p], e => e.mood)}</td><td>${avg(groups[p], painScore)}</td></tr>`).join('')}
  </tbody></table><p class="fine">Durchschnittswerte: Energie & Stimmung 1–5, Schmerz 0–10.</p>`;
}

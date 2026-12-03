// Schätzt die Zyklusphase – angepasst an die Hormonspirale (Mirena).
// Mit Mirena bleibt die Blutung oft aus oder ist nur schwach, ein Eisprung findet aber häufig weiterhin statt.
// Deshalb: nur eine Schätzung mit Angabe, wie sicher sie ist, und jederzeit manuell korrigierbar.
import { addDays, diffDays } from './store.js';

const MAX_LOOKBACK = 60;

// Tage, an denen ein neuer Zyklus begonnen hat
export function cycleStarts(entries) {
  const keys = Object.keys(entries).sort();
  const starts = [];
  for (const k of keys) {
    const e = entries[k];
    if (e.cycleStart) { starts.push(k); continue; }
    if (!e.bleeding) continue;
    // Automatisch: Blutung (mind. leicht, oder 2 Tage Schmier) nach mind. 14 Tagen ohne Blutung
    let quietBefore = true;
    for (let i = 1; i <= 14; i++) {
      const p = entries[addDays(k, -i)];
      if (p && (p.bleeding > 0 || p.cycleStart)) { quietBefore = false; break; }
    }
    if (!quietBefore) continue;
    const next = entries[addDays(k, 1)];
    if (e.bleeding >= 2 || (next && next.bleeding >= 1)) starts.push(k);
  }
  // Doppelte (z. B. manuell + automatisch innerhalb weniger Tage) zusammenfassen
  return starts.filter((k, i) => i === 0 || diffDays(starts[i - 1], k) > 10);
}

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

export function estimatePhase(dateKey, entries, settings) {
  const today = entries[dateKey];
  if (today && today.phaseOverride) {
    return { phase: today.phaseOverride, confidence: 'manuell', cycleDay: null, reason: 'Von dir selbst festgelegt.' };
  }

  const starts = cycleStarts(entries).filter(k => k <= dateKey);
  const last = starts[starts.length - 1];
  if (!last || diffDays(last, dateKey) >= MAX_LOOKBACK) {
    return {
      phase: 'unbekannt', confidence: 'niedrig', cycleDay: null,
      reason: 'Keine Blutung in den letzten Wochen – mit Mirena ganz normal. Trage Schmierblutungen, Brustspannen, Zervixschleim oder Ovulationstests ein, oder lege die Phase selbst fest.',
    };
  }

  const intervals = [];
  for (let i = 1; i < starts.length; i++) {
    const d = diffDays(starts[i - 1], starts[i]);
    if (d >= 18 && d <= 50) intervals.push(d);
  }
  const cycleLen = intervals.length ? Math.round(median(intervals)) : (settings.cycleLengthDefault || 28);
  const cycleDay = diffDays(last, dateKey) + 1;

  // Länge der Blutung ab Zyklusbeginn
  let bleedDays = 1;
  while (bleedDays < 8) {
    const e = entries[addDays(last, bleedDays)];
    if (e && e.bleeding > 0) bleedDays++; else break;
  }

  // Hinweise auf Eisprung im aktuellen Zyklus
  let ovDay = null;
  for (let i = 0; i < cycleDay; i++) {
    const e = entries[addDays(last, i)];
    if (!e || !e.signs) continue;
    if (e.signs.lhPositive) ovDay = i + 2; // Eisprung meist ca. 1 Tag nach positivem LH-Test
    else if (e.signs.mucus === 'spinnbar' && ovDay === null) ovDay = i + 1;
  }
  const ovObserved = ovDay !== null;
  if (!ovObserved) ovDay = Math.max(10, cycleLen - 14);

  let phase;
  if (cycleDay <= bleedDays && (entries[dateKey]?.bleeding > 0 || cycleDay <= Math.min(bleedDays, 5))) phase = 'menstruation';
  else if (cycleDay < ovDay - 2) phase = 'follikel';
  else if (cycleDay <= ovDay + 1) phase = 'eisprung';
  else if (cycleDay >= cycleLen - 4) phase = 'praemenstruell';
  else phase = 'luteal';

  let confidence = 'niedrig';
  let reason = `Zyklusbeginn am ${formatShort(last)}`;
  if (ovObserved) { confidence = 'hoch'; reason += ', Eisprung-Hinweis beobachtet'; }
  else if (intervals.length >= 2) { confidence = 'mittel'; reason += `, übliche Zykluslänge ca. ${cycleLen} Tage`; }
  else { reason += `, Zykluslänge angenommen (${cycleLen} Tage)`; }
  if (cycleDay > cycleLen + 7) {
    confidence = 'niedrig';
    reason = `Letzter erkannter Zyklusbeginn vor ${cycleDay - 1} Tagen – mit Mirena oft unregelmäßig.`;
  }

  return { phase, confidence, cycleDay, cycleLen, reason };
}

function formatShort(k) {
  const [y, m, d] = k.split('-');
  return `${d}.${m}.`;
}

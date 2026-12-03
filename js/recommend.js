// Dein Tageshelfer: feste, nachvollziehbare Regeln. Läuft komplett offline auf dem Handy.
// Du kannst jede Regel hier anpassen – sie sind bewusst einfach gehalten.
import { addDays, weekday, painScore } from './store.js';
import { WEEKDAYS_LONG } from './config.js';

function pick(list, seed) { return list[Math.abs(seed) % list.length]; }
function seedOf(k) { return Number(k.replace(/-/g, '')) ; }

function recentDays(dateKey, entries, n) {
  const out = [];
  for (let i = 1; i <= n; i++) out.push(entries[addDays(dateKey, -i)] || null);
  return out;
}

function streak(dateKey, entries, test) {
  // Wie viele Tage in Folge (inkl. heute) trifft test zu?
  let n = 0;
  for (let i = 0; i < 14; i++) {
    const e = entries[addDays(dateKey, -i)];
    if (e && test(e)) n++; else break;
  }
  return n;
}

export function recommend(dateKey, entries, settings, phaseInfo) {
  const e = entries[dateKey];
  if (!e || e.energy == null || e.mood == null) {
    return { ready: false };
  }
  const s = e.symptoms;
  const pain = painScore(e);
  const gi = Math.max(s.blaehbauch, s.uebelkeit, s.durchfall);
  const fatigue = s.muedigkeit;
  const tension = e.tension ?? 3;
  const wd = weekday(dateKey);
  const isWeekend = wd === 0 || wd === 6;
  const work = e.work || {};
  const isWorkday = !!work.workday;
  const isOffice = isWorkday && work.location === 'office';
  const isFixedOffice = isOffice && settings.fixedOfficeDays.includes(wd);
  const tomorrowWd = (wd + 1) % 7;
  const tomorrowOffice = settings.officeDays.includes(tomorrowWd) && settings.workDays.includes(tomorrowWd);
  const phase = phaseInfo?.phase || 'unbekannt';
  const seed = seedOf(dateKey);

  // Belastung der letzten 3 Tage (gegen den Energiecrash)
  const recent = recentDays(dateKey, entries, 3);
  let load = 0;
  for (const r of recent) {
    if (!r) continue;
    if (['gym', 'gravel'].includes(r.activity?.type)) load += 1 + (r.activity.intensity || 0);
    if ((r.work?.stress || 0) >= 4) load += 1;
    if ((r.work?.hours || 0) > 9) load += 1;
    if (r.sleep?.hours != null && r.sleep.hours < 6) load += 1;
  }
  const highLoad = load >= 5;

  // "Akku" 0–100
  let battery = e.energy * 20;
  battery -= Math.max(0, pain - 2) * 2.5;
  battery -= Math.max(0, fatigue - 3) * 1.5;
  battery -= Math.max(0, gi - 2);
  if (e.sleep?.hours != null && e.sleep.hours < 6) battery -= 6;
  if (e.sleep?.quality != null && e.sleep.quality <= 2) battery -= 4;
  if (highLoad) battery -= 6;
  if (isWorkday && (work.stress || 0) >= 4) battery -= 3;
  battery = Math.max(10, Math.min(100, Math.round(battery)));

  let level, headline;
  if (pain >= 7 || gi >= 7 || battery < 35) {
    level = 'schon';
    headline = 'Schontag – heute geht es ums Durchkommen, nicht ums Leisten.';
  } else if (battery < 65) {
    level = 'mittel';
    headline = 'Ausgeglichener Tag – aktiv sein, aber mit Puffer.';
  } else {
    level = 'stark';
    headline = 'Guter Tag – du hast Energie. Nutze sie, ohne alles rauszuhauen.';
  }

  const move = [], mind = [], food = [], plan = [], flags = [];

  // ---------- Bewegung ----------
  if (pain >= 7 || s.durchfall >= 6) {
    move.push('Heute kein Training. Wärmflasche, sanftes Dehnen (Kindhaltung, Knie zur Brust) und nur so viel Bewegung, wie sich gut anfühlt.');
    move.push('Schritte: heute kein Ziel – jede Bewegung zählt.');
  } else if (level === 'schon') {
    move.push(pick([
      'Ruhiger Spaziergang, 15–30 Minuten, gerne an der frischen Luft.',
      'Sanftes Yoga oder Yin-Yoga, 15–20 Minuten (z. B. Kindhaltung, liegender Drehsitz, Beine an der Wand).',
    ], seed));
    move.push('Schritte: ca. 4.000–6.000 reichen völlig.');
  } else if (level === 'mittel') {
    const opts = [
      'Spaziergang 30–45 Minuten in lockerem Tempo.',
      'Kraftsport „light“: Technik-Training, ca. 60–70 % deiner üblichen Gewichte, 1–2 Sätze weniger, keine Maximalversuche.',
    ];
    if (isWeekend) opts.push('Lockere Radrunde, max. 60 Minuten, eher flach – du solltest dich dabei noch unterhalten können.');
    move.push(pick(opts, seed));
    move.push('Schritte: ca. 7.000–9.000.');
  } else {
    if (isWeekend && !highLoad) move.push('Perfekt für eine Radtour – Snacks und Wasser einpacken und auf halber Strecke kurz checken, wie es dir geht.');
    if (['follikel', 'eisprung'].includes(phase)) move.push('Gute Phase für schwerere Sätze im Gym oder Intervalle – dein Körper ist jetzt oft besonders belastbar.');
    else if (phase === 'praemenstruell' || phase === 'luteal') move.push('Kraftsport ja, aber Volumen etwas runter und längere Satzpausen – in der 2. Zyklushälfte ermüdest du oft schneller.');
    else move.push('Kraftsport oder eine Radrunde nach Lust und Laune.');
    move.push('Schritte: 10.000+ sind heute gut drin.');
  }
  if (s.beine >= 4 && pain < 7) move.push('Kribbeln in den Beinen: heute lieber keine schweren Kniebeugen oder Kreuzheben – Fokus auf Oberkörper oder lockeres Radeln.');
  if (s.blaehbauch >= 5 && pain < 7) move.push('Blähbauch: Crunches und starkes Pressen vermeiden. Spazierengehen hilft oft gegen Blähungen.');
  if (highLoad && level !== 'schon') move.push('Die letzten Tage waren anstrengend. Heute lieber 80 % statt 100 % – so vermeidest du den Crash in ein, zwei Tagen.');
  if (isWorkday && (work.hours || 0) >= 9 && level !== 'schon') move.push('Langer Arbeitstag: Training heute kürzen (max. 45 Minuten) oder auf einen Spaziergang wechseln.');

  // ---------- Kopf & Atmung ----------
  if (tension >= 4 && e.energy <= 2) {
    mind.push('Angespannt, aber wenig Energie: verlängerte Ausatmung – 4 Sekunden ein, 6–8 Sekunden aus, 5 Minuten. Am besten 2–3× über den Tag verteilt.');
    mind.push('Abends: Body-Scan oder geführte Entspannung, 10 Minuten, im Liegen.');
  } else if (tension >= 4) {
    mind.push('Angespannt mit Energie: Spannung über Bewegung abbauen (zügiger Spaziergang oder Training), danach Box-Atmung 4-4-4-4 für 3 Minuten.');
  } else if (e.energy <= 2) {
    mind.push('Wenig Energie: plane 2–3 bewusste Pausen von 5 Minuten ein – Augen zu, ruhig atmen, nichts leisten.');
  } else {
    mind.push(pick([
      'Kurze Achtsamkeitspause: 3× am Tag eine Minute bewusst atmen, z. B. vor Meetings.',
      'Abends drei Dinge aufschreiben, die heute gut waren – auch kleine.',
      '5 Minuten ohne Handy draußen sein und bewusst wahrnehmen: Was höre, sehe, rieche ich?',
    ], seed));
  }
  if (pain >= 5) mind.push('Gegen den Schmerz: Hand auf den Bauch, langsam in den Bauch atmen (ca. 6 Atemzüge pro Minute), dazu Wärme.');
  if (e.mood <= 2) mind.push('Sei heute nachsichtig mit dir. Plane eine kleine Sache ein, die dir guttut, und melde dich vielleicht bei einem lieben Menschen.');

  // ---------- Essen & Trinken ----------
  if (e.bleeding >= 2 || phase === 'menstruation') food.push('Eisen auffüllen: Linsen, Haferflocken, Kürbiskerne oder Spinat – mit Vitamin C (Paprika, Orange) wird Eisen besser aufgenommen.');
  if (s.durchfall >= 4) food.push('Durchfall: viel trinken (gerne mit etwas Salz/Elektrolyten), Banane, Reis, Haferbrei. Kaffee, Fettiges und Scharfes heute meiden.');
  if (s.blaehbauch >= 4) food.push('Blähbauch: leicht Verdauliches wie Reis, Kartoffeln, gedünstetes Gemüse; Fenchel-, Ingwer- oder Pfefferminztee. Kohlensäure, rohes Kohlgemüse und Hülsenfrüchte heute eher meiden.');
  if (s.uebelkeit >= 4) food.push('Übelkeit: mehrere kleine Mahlzeiten, Ingwertee, trockene Kleinigkeiten wie Zwieback.');
  if (s.wasserlassen >= 3 || s.brennen >= 3) food.push('Blase: viel trinken (2–2,5 Liter, z. B. Wasser, Kräutertee), Alkohol und viel Kaffee meiden.');
  if (s.kopf >= 5) food.push('Kopfschmerzen: genug trinken und regelmäßig essen; Koffein nur in Maßen.');
  if (e.energy <= 2) food.push('Gegen Energielöcher: regelmäßige Mahlzeiten mit Eiweiß und Vollkorn statt Süßem – das hält den Blutzucker stabiler.');
  if (phase === 'praemenstruell') food.push('Heißhunger-Phase: Magnesium (Nüsse, Bananen, dunkle Schokolade) und komplexe Kohlenhydrate helfen oft.');
  if (level === 'stark' && !move[0]?.startsWith('Heute kein')) food.push('Nach dem Training: Eiweiß nicht vergessen (z. B. Skyr, Eier, Tofu, Hülsenfrüchte).');
  if (food.length < 2) food.push(pick([
    'Entzündungshemmend essen: fetter Fisch, Leinsamen oder Walnüsse (Omega-3), viel buntes Gemüse und Beeren.',
    'Kurkuma und Ingwer passen gut in Suppen, Currys oder Tee und wirken leicht entzündungshemmend.',
    'Weniger stark Verarbeitetes, rotes Fleisch und Alkohol – viele Frauen mit Endometriose merken einen Unterschied.',
  ], seed));

  // ---------- Arbeit & Tag ----------
  if (isWorkday) {
    if (isOffice) {
      plan.push('Office-Tag: Wärmepflaster, Schmerzmittel, Snacks und eine Wasserflasche einpacken.');
      if (level === 'schon' && !isFixedOffice) plan.push('Wenn es geht: heute lieber ins Homeoffice wechseln.');
      if (isFixedOffice) plan.push(`${WEEKDAYS_LONG[wd]} ist fester Office-Tag: Mittagspause kurz draußen verbringen und nachmittags eine echte Pause einplanen.`);
    } else {
      plan.push('Homeoffice: nutze die Pausen für Wärme, Hinlegen oder einen kurzen Spaziergang.');
    }
    if (level === 'schon') plan.push('Die 1–3 wichtigsten Aufgaben am Vormittag erledigen, alles andere darf warten. Wenn möglich, Meetings kürzen.');
    if ((work.workload || 0) >= 4 && level !== 'stark') plan.push('Viel zu tun bei wenig Akku: Prioritäten setzen und Grenzen kommunizieren – nicht alles muss heute fertig werden.');
    if ((work.workload || 0) >= 4 && level === 'stark') plan.push('Viel zu tun: arbeite in Blöcken (z. B. 50 Minuten Fokus, 10 Minuten Pause), damit du abends nicht leer bist.');
    if ((work.stress || 0) >= 4) plan.push('Hoher Arbeitsstress: Pausen fest im Kalender blocken – wie einen Termin mit dir selbst.');
  } else {
    if (level === 'schon') plan.push('Freier Tag: Erholung ist heute produktiv. Sofa, Wärme, Serie – ohne schlechtes Gewissen.');
    else plan.push('Freier Tag: plane nur ein bis zwei Dinge fest ein und lass den Rest offen.');
  }
  if (tomorrowOffice && settings.fixedOfficeDays.includes(tomorrowWd)) plan.push('Morgen ist fester Office-Tag – heute Abend nicht verausgaben und früh ins Bett.');
  else if (tomorrowOffice && isWorkday) plan.push('Morgen ist Office-Tag – Tasche heute Abend schon packen.');
  if (wd === 5) plan.push('Freitag: verplane nicht das ganze Wochenende – gönn dir mindestens einen ruhigen Halbtag.');
  if (e.sleep?.hours != null && e.sleep.hours < 6) plan.push('Wenig Schlaf: heute früh ins Bett und eine Stunde vorher keine Bildschirme.');

  // ---------- Wichtige Hinweise ----------
  const blaseStreak = streak(dateKey, entries, x => (x.symptoms.wasserlassen || 0) >= 3 || (x.symptoms.brennen || 0) >= 3);
  if (blaseStreak >= 3 || s.wasserlassen >= 6 || s.brennen >= 6) {
    flags.push('Schmerzen beim Wasserlassen oder Brennen/Jucken ' + (blaseStreak >= 3 ? `seit ${blaseStreak} Tagen` : 'sind heute stark') + ': Das kann auf eine Blasenentzündung oder Pilzinfektion hindeuten. Bitte ärztlich abklären lassen.');
  }
  if (pain >= 8) flags.push('Sehr starke Schmerzen: Wenn sie ungewöhnlich sind, nicht besser werden oder mit Fieber, Erbrechen oder Kreislaufproblemen auftreten, hol dir bitte sofort ärztliche Hilfe.');
  if (streak(dateKey, entries, x => (x.symptoms.beine || 0) >= 5) >= 3) flags.push('Das Kribbeln in den Beinen hält seit mehreren Tagen an – sprich das bei deiner Gynäkologin oder einer Neurologin an.');
  if (streak(dateKey, entries, x => x.bleeding >= 4) >= 3) flags.push('Mehrere Tage starke Blutung mit Mirena: bitte ärztlich abklären lassen.');
  if (streak(dateKey, entries, x => x.mood != null && x.mood <= 1) >= 5) flags.push('Deine Stimmung ist seit Tagen sehr schlecht. Du musst das nicht allein tragen – sprich mit deiner Ärztin oder einer vertrauten Person. In akuten Krisen: Telefonseelsorge 0800 111 0 111 (kostenlos, rund um die Uhr).');

  return {
    ready: true, level, battery, headline,
    sections: [
      { title: 'Bewegung', icon: 'move', items: move },
      { title: 'Kopf & Atmung', icon: 'breath', items: mind },
      { title: 'Essen & Trinken', icon: 'food', items: food },
      { title: 'Arbeit & Tagesplanung', icon: 'plan', items: plan },
    ],
    flags,
  };
}

// Text zum Kopieren für Claude (Chat-App)
export function claudePrompt(dateKey, entries, settings, phaseInfo, symptomList, phases) {
  const lines = [];
  const fmt = e => {
    if (!e) return 'kein Eintrag';
    const sym = symptomList.filter(s => e.symptoms[s.key] > 0).map(s => `${s.label} ${e.symptoms[s.key]}/10`).join(', ') || 'keine Symptome';
    const parts = [
      `Energie ${e.energy ?? '–'}/5`, `Stimmung ${e.mood ?? '–'}/5`, `Anspannung ${e.tension ?? '–'}/5`,
      sym,
      `Blutung: ${['keine', 'Schmier', 'leicht', 'mittel', 'stark'][e.bleeding]}`,
      e.work?.workday ? `Arbeit ${e.work.hours} h (${e.work.location === 'office' ? 'Office' : 'Homeoffice'}), Stress ${e.work.stress ?? '–'}/5, Arbeitsmenge ${e.work.workload ?? '–'}/5` : 'frei',
      e.sleep?.hours != null ? `Schlaf ${e.sleep.hours} h` : null,
      e.activity?.type && e.activity.type !== 'none' ? `Bewegung: ${e.activity.type}${e.activity.minutes ? ' ' + e.activity.minutes + ' min' : ''}` : null,
      e.painkiller ? 'Schmerzmittel genommen' : null,
      e.note ? `Notiz: ${e.note}` : null,
    ].filter(Boolean);
    return parts.join('; ');
  };
  const wd = weekday(dateKey);
  // Persönliches kommt nur aus den Einstellungen auf dem Gerät, nie aus dem (öffentlichen) Code
  if (settings.aboutMe) lines.push(settings.aboutMe.trim());
  if (settings.mirenaDate) lines.push(`Hormonspirale eingesetzt am ${settings.mirenaDate}.`);
  const dayNames = arr => arr.map(d => WEEKDAYS_LONG[d]).join(', ') || '–';
  lines.push(`Arbeit: ${settings.workDays.length} Tage/Woche, ca. ${settings.workHours} h pro Tag. Office-Tage: ${dayNames(settings.officeDays)} (fest: ${dayNames(settings.fixedOfficeDays)}), sonst Homeoffice.`);
  lines.push('');
  lines.push(`Heute ist ${WEEKDAYS_LONG[wd]}, ${dateKey}.`);
  lines.push(`Geschätzte Zyklusphase: ${phases[phaseInfo.phase].label} (Sicherheit: ${phaseInfo.confidence}${phaseInfo.cycleDay ? ', Zyklustag ' + phaseInfo.cycleDay : ''}).`);
  lines.push(`Heute: ${fmt(entries[dateKey])}`);
  lines.push('');
  lines.push('Die letzten Tage:');
  for (let i = 1; i <= 6; i++) {
    const k = addDays(dateKey, -i);
    if (entries[k]) lines.push(`- ${WEEKDAYS_LONG[weekday(k)].slice(0, 2)} ${k}: ${fmt(entries[k])}`);
  }
  lines.push('');
  lines.push('Was empfiehlst du mir für heute (Bewegung, Atmung/Achtsamkeit, Essen, Tagesplanung), damit ich gut durch den Tag komme und keinen Energiecrash bekomme? Bitte kurz und konkret.');
  return lines.join('\n');
}

// Zentrale Einstellungen der App. Hier kannst du Symptome ergänzen oder umbenennen.

export const SYMPTOMS = [
  { key: 'unterleib', label: 'Unterleibsschmerzen', group: 'schmerz' },
  { key: 'ruecken', label: 'Rückenschmerzen', group: 'schmerz' },
  { key: 'beine', label: 'Kribbeln in den Beinen', group: 'nerv' },
  { key: 'blaehbauch', label: 'Blähbauch', group: 'verdauung' },
  { key: 'uebelkeit', label: 'Übelkeit', group: 'verdauung' },
  { key: 'durchfall', label: 'Durchfall', group: 'verdauung' },
  { key: 'kopf', label: 'Kopfschmerzen', group: 'schmerz' },
  { key: 'muedigkeit', label: 'Müdigkeit', group: 'allgemein' },
  { key: 'wasserlassen', label: 'Schmerzen beim Wasserlassen', group: 'blase' },
  { key: 'brennen', label: 'Brennen / Jucken (Scheide)', group: 'blase' },
];

export const SCALES = {
  energy: { label: 'Energie', low: 'leer', high: 'voll', options: ['1', '2', '3', '4', '5'] },
  mood: { label: 'Stimmung', low: 'sehr schlecht', high: 'sehr gut', options: ['1', '2', '3', '4', '5'] },
  tension: { label: 'Anspannung', low: 'ruhig', high: 'sehr angespannt', options: ['1', '2', '3', '4', '5'] },
  stress: { label: 'Arbeitsstress', low: 'entspannt', high: 'sehr hoch', options: ['1', '2', '3', '4', '5'] },
  workload: { label: 'Arbeitsmenge', low: 'wenig', high: 'sehr viel', options: ['1', '2', '3', '4', '5'] },
  sleepQuality: { label: 'Schlafqualität', low: 'schlecht', high: 'sehr gut', options: ['1', '2', '3', '4', '5'] },
};

export const BLEEDING = ['keine', 'Schmier', 'leicht', 'mittel', 'stark'];

export const MUCUS = [
  { key: '', label: '–' },
  { key: 'trocken', label: 'trocken' },
  { key: 'cremig', label: 'cremig' },
  { key: 'spinnbar', label: 'klar/spinnbar' },
];

export const ACTIVITIES = [
  { key: 'none', label: 'Nichts' },
  { key: 'walk', label: 'Spaziergang' },
  { key: 'yoga', label: 'Yoga/Dehnen' },
  { key: 'gym', label: 'Kraftsport' },
  { key: 'gravel', label: 'Radfahren' },
  { key: 'other', label: 'Sonstiges' },
];

export const INTENSITY = ['locker', 'mittel', 'hart'];

export const PHASES = {
  menstruation: { name: 'Blutung', label: 'Blutungsphase', short: 'M', text: 'Energie oft niedriger, Schmerzen häufiger. Schonend sein.' },
  follikel: { name: 'Follikel', label: 'Follikelphase (1. Zyklushälfte)', short: 'F', text: 'Energie und Belastbarkeit steigen oft an.' },
  eisprung: { name: 'Eisprung', label: 'Rund um den Eisprung', short: 'E', text: 'Oft viel Energie; bei manchen Mittelschmerz.' },
  luteal: { name: 'Luteal', label: 'Lutealphase (2. Zyklushälfte)', short: 'L', text: 'Energie oft stabil, später langsam sinkend.' },
  praemenstruell: { name: 'Prämenstruell', label: 'Späte Lutealphase (prämenstruell)', short: 'P', text: 'Stimmung, Energie und Verdauung schwanken oft stärker.' },
  unbekannt: { name: 'Unklar', label: 'Phase unklar', short: '?', text: 'Mit Mirena bleibt die Blutung oft aus – das macht die Schätzung schwer.' },
};

export const DEFAULT_SETTINGS = {
  mirenaDate: '',
  officeDays: [], // 0 = Sonntag, 1 = Montag … 6 = Samstag – wird in den Einstellungen festgelegt
  fixedOfficeDays: [],
  workDays: [1, 2, 3, 4, 5],
  workHours: 8,
  cycleLengthDefault: 28,
  lockAfterMin: 1,
  aboutMe: '', // eigener Text für „Mit Claude besprechen“ – bleibt nur auf dem Gerät // Minuten im Hintergrund, bis die App wieder gesperrt wird
};

export const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

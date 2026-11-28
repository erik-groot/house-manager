import { isoWeekday, parts, diffDays, type DateStr } from './dates.ts';
import type { Schedule, Unit } from './types.ts';

export const WEEKDAYS_LONG = ['', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
export const WEEKDAYS_SHORT = ['', 'ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
export const MONTHS_LONG = [
  'januari', 'februari', 'maart', 'april', 'mei', 'juni',
  'juli', 'augustus', 'september', 'oktober', 'november', 'december',
];
export const MONTHS_SHORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

const ORDINAL = ['', '1e', '2e', '3e', '4e', 'laatste'];

function unitWord(unit: Unit, n: number): string {
  if (unit === 'day') return n === 1 ? 'dag' : 'dagen';
  if (unit === 'week') return n === 1 ? 'week' : 'weken';
  return n === 1 ? 'maand' : 'maanden';
}

/** "Elke week", "Elke 3 weken", "Om de week", "Elk kwartaal" … */
export function describeInterval(every: number, unit: Unit): string {
  if (every === 1) return unit === 'day' ? 'Elke dag' : unit === 'week' ? 'Elke week' : 'Elke maand';
  if (every === 2 && unit === 'week') return 'Om de week';
  if (every === 2 && unit === 'day') return 'Om de dag';
  if (unit === 'month' && every === 3) return 'Elk kwartaal';
  if (unit === 'month' && every === 6) return 'Elk half jaar';
  if (unit === 'month' && every === 12) return 'Elk jaar';
  return `Elke ${every} ${unitWord(unit, every)}`;
}

export function describeSchedule(s: Schedule): string {
  if (s.kind === 'flexible') return describeInterval(s.every, s.unit);
  if (s.unit === 'day') return describeInterval(s.every, 'day');
  if (s.unit === 'week') {
    const days = (s.weekdays && s.weekdays.length ? s.weekdays : [isoWeekday(s.anchor)]).slice().sort();
    const dayText = days.length === 1 ? WEEKDAYS_LONG[days[0]] : days.map((d) => WEEKDAYS_SHORT[d]).join(', ');
    if (s.every === 1) return `Elke ${dayText}`;
    if (s.every === 2) return `Om de week op ${dayText}`;
    return `Elke ${s.every} weken op ${dayText}`;
  }
  const a = parts(s.anchor);
  const head = s.every === 1 ? 'Elke maand' : describeInterval(s.every, 'month');
  if (s.monthMode === 'weekday') {
    const nth = Math.min(5, Math.ceil(a.d / 7));
    return `${head} op de ${ORDINAL[nth]} ${WEEKDAYS_LONG[isoWeekday(s.anchor)]}`;
  }
  return `${head} op de ${a.d}e`;
}

export function kindLabel(s: Schedule): string {
  return s.kind === 'fixed' ? 'Vaste dag' : 'Vanaf laatst gedaan';
}

/** "di 2 dec" */
export function shortDate(d: DateStr): string {
  const p = parts(d);
  return `${WEEKDAYS_SHORT[isoWeekday(d)]} ${p.d} ${MONTHS_SHORT[p.m]}`;
}

/** "dinsdag 2 december" */
export function longDate(d: DateStr): string {
  const p = parts(d);
  return `${WEEKDAYS_LONG[isoWeekday(d)]} ${p.d} ${MONTHS_LONG[p.m]}`;
}

/** Relatieve dag: "Vandaag", "Morgen", "Over 4 dagen", "Gisteren", "3 dagen geleden". */
export function relativeDay(d: DateStr, today: DateStr): string {
  const n = diffDays(today, d);
  if (n === 0) return 'Vandaag';
  if (n === 1) return 'Morgen';
  if (n === 2) return 'Overmorgen';
  if (n === -1) return 'Gisteren';
  if (n === -2) return 'Eergisteren';
  if (n > 0 && n < 7) return WEEKDAYS_LONG[isoWeekday(d)].replace(/^./, (c) => c.toUpperCase());
  if (n > 0 && n < 14) return `Over ${n} dagen`;
  if (n < 0 && n > -14) return `${-n} dagen geleden`;
  return shortDate(d);
}

/** Label voor de due-chip van een klus. */
export function dueLabel(daysUntil: number, due: DateStr, today: DateStr): string {
  if (daysUntil < 0) return daysUntil === -1 ? '1 dag te laat' : `${-daysUntil} dagen te laat`;
  if (daysUntil === 0) return 'Vandaag';
  if (daysUntil === 1) return 'Morgen';
  if (daysUntil < 7) return relativeDay(due, today);
  if (daysUntil < 14) return `Over ${daysUntil} dagen`;
  if (daysUntil < 60) return `Over ${Math.round(daysUntil / 7)} weken`;
  return shortDate(due);
}

/** "3 dagen geleden" e.d. op basis van een ISO-tijdstip. */
export function agoLabel(doneDate: DateStr, today: DateStr): string {
  const n = diffDays(doneDate, today);
  if (n <= 0) return 'vandaag';
  if (n === 1) return 'gisteren';
  if (n < 14) return `${n} dagen geleden`;
  if (n < 60) return `${Math.round(n / 7)} weken geleden`;
  return `${Math.round(n / 30)} maanden geleden`;
}

export function monthTitle(year: number, month0: number): string {
  return `${MONTHS_LONG[month0]} ${year}`;
}

export function isSameMonth(a: DateStr, b: DateStr): boolean {
  return a.slice(0, 7) === b.slice(0, 7);
}

export function timeOfDay(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('nl-NL', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}


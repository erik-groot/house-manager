// Datum-hulpjes op basis van kale kalenderdatums ("YYYY-MM-DD").
// We rekenen bewust met UTC-middernacht zodat zomer-/wintertijd nooit
// een dag laat verspringen.

export type DateStr = string; // YYYY-MM-DD

const DAY_MS = 86_400_000;

export function parse(d: DateStr): number {
  const [y, m, day] = d.split('-').map(Number);
  return Date.UTC(y, m - 1, day);
}

export function format(ms: number): DateStr {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(d: DateStr, n: number): DateStr {
  return format(parse(d) + n * DAY_MS);
}

/** Aantal dagen van a naar b (b - a). */
export function diffDays(a: DateStr, b: DateStr): number {
  return Math.round((parse(b) - parse(a)) / DAY_MS);
}

export function daysInMonth(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

export function parts(d: DateStr): { y: number; m: number; d: number } {
  const [y, m, day] = d.split('-').map(Number);
  return { y, m: m - 1, d: day };
}

export function fromParts(y: number, m0: number, d: number): DateStr {
  return format(Date.UTC(y, m0, d));
}

/** Maanden optellen; dag wordt afgekapt op het einde van de maand (31 jan + 1 mnd = 28/29 feb). */
export function addMonths(d: DateStr, n: number, preferredDay?: number): DateStr {
  const p = parts(d);
  const total = p.y * 12 + p.m + n;
  const y = Math.floor(total / 12);
  const m = ((total % 12) + 12) % 12;
  const day = Math.min(preferredDay ?? p.d, daysInMonth(y, m));
  return fromParts(y, m, day);
}

/** ISO-weekdag: 1 = maandag … 7 = zondag. */
export function isoWeekday(d: DateStr): number {
  const wd = new Date(parse(d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

export function mondayOf(d: DateStr): DateStr {
  return addDays(d, 1 - isoWeekday(d));
}

export function compare(a: DateStr, b: DateStr): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function maxDate(a: DateStr, b: DateStr): DateStr {
  return a > b ? a : b;
}

/** Kalenderdatum van een moment in een bepaalde tijdzone. */
export function localDate(instant: Date | string | number, timeZone: string): DateStr {
  const dt = instant instanceof Date ? instant : new Date(instant);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

/** "HH:MM" van een moment in een bepaalde tijdzone. */
export function localTime(instant: Date | string | number, timeZone: string): string {
  const dt = instant instanceof Date ? instant : new Date(instant);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(dt);
}

export function eachDay(from: DateStr, to: DateStr): DateStr[] {
  const out: DateStr[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

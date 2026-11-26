import {
  addDays,
  addMonths,
  diffDays,
  isoWeekday,
  mondayOf,
  parts,
  daysInMonth,
  fromParts,
  type DateStr,
} from './dates.ts';
import type { Completion, FixedSchedule, Schedule, Task, Unit } from './types.ts';

// ─────────────────────────────────────────────────────────────
// Vaste schema's: welke datums zijn "aan de beurt"?
// ─────────────────────────────────────────────────────────────

function weekdaysOf(s: FixedSchedule): number[] {
  const w = s.weekdays && s.weekdays.length ? s.weekdays : [isoWeekday(s.anchor)];
  return [...new Set(w)].sort((a, b) => a - b);
}

function nthWeekdayOfMonth(y: number, m0: number, weekday: number, nth: number): DateStr {
  // nth 5 = "laatste"
  if (nth >= 5) {
    const last = fromParts(y, m0, daysInMonth(y, m0));
    const back = (isoWeekday(last) - weekday + 7) % 7;
    return addDays(last, -back);
  }
  const first = fromParts(y, m0, 1);
  const fwd = (weekday - isoWeekday(first) + 7) % 7;
  return addDays(first, fwd + (nth - 1) * 7);
}

function monthOccurrence(s: FixedSchedule, k: number): DateStr {
  const a = parts(s.anchor);
  if (s.monthMode === 'weekday') {
    const total = a.y * 12 + a.m + k * s.every;
    const y = Math.floor(total / 12);
    const m0 = total % 12;
    const nth = Math.ceil(a.d / 7);
    return nthWeekdayOfMonth(y, m0, isoWeekday(s.anchor), nth);
  }
  return addMonths(s.anchor, k * s.every, a.d);
}

/** Alle geplande datums van een vast schema binnen [from, to]. */
export function occurrencesBetween(s: FixedSchedule, from: DateStr, to: DateStr): DateStr[] {
  if (to < from) return [];
  const every = Math.max(1, Math.floor(s.every));
  const start = from < s.anchor ? s.anchor : from;
  if (start > to) return [];
  const out: DateStr[] = [];

  if (s.unit === 'day') {
    const offset = diffDays(s.anchor, start);
    let k = Math.ceil(offset / every);
    for (let d = addDays(s.anchor, k * every); d <= to; k++, d = addDays(s.anchor, k * every)) {
      out.push(d);
    }
    return out;
  }

  if (s.unit === 'week') {
    const days = weekdaysOf(s);
    const anchorMonday = mondayOf(s.anchor);
    let weekIdx = Math.floor(diffDays(anchorMonday, mondayOf(start)) / 7);
    // Spring naar de eerste week in het ritme
    const rem = ((weekIdx % every) + every) % every;
    if (rem !== 0) weekIdx += every - rem;
    for (;;) {
      const monday = addDays(anchorMonday, weekIdx * 7);
      if (monday > to) break;
      for (const wd of days) {
        const d = addDays(monday, wd - 1);
        if (d >= start && d <= to && d >= s.anchor) out.push(d);
      }
      weekIdx += every;
    }
    return out;
  }

  // month
  const a = parts(s.anchor);
  const f = parts(start);
  let k = Math.max(0, Math.floor(((f.y - a.y) * 12 + (f.m - a.m)) / every) - 1);
  for (;;) {
    const d = monthOccurrence(s, k);
    if (d > to) break;
    if (d >= start) out.push(d);
    k++;
  }
  return out;
}

/** Eerste geplande datum op of na `date`. */
export function nextOccurrence(s: FixedSchedule, date: DateStr): DateStr {
  let windowDays = s.unit === 'month' ? 31 * s.every + 31 : s.unit === 'week' ? 7 * s.every + 7 : s.every + 1;
  for (let i = 0; i < 6; i++) {
    const found = occurrencesBetween(s, date, addDays(date, windowDays));
    if (found.length) return found[0];
    windowDays *= 2;
  }
  // Zou niet moeten gebeuren; val terug op het anker.
  return s.anchor > date ? s.anchor : date;
}

/** Laatste geplande datum strikt vóór `date` (of null). */
export function previousOccurrence(s: FixedSchedule, date: DateStr): DateStr | null {
  if (date <= s.anchor) return null;
  let windowDays = s.unit === 'month' ? 31 * s.every + 31 : s.unit === 'week' ? 7 * s.every + 7 : s.every + 1;
  for (let i = 0; i < 6; i++) {
    const found = occurrencesBetween(s, addDays(date, -windowDays), addDays(date, -1));
    if (found.length) return found[found.length - 1];
    windowDays *= 2;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────
// Flexibele schema's
// ─────────────────────────────────────────────────────────────

export function addInterval(d: DateStr, every: number, unit: Unit): DateStr {
  const n = Math.max(1, Math.floor(every));
  if (unit === 'day') return addDays(d, n);
  if (unit === 'week') return addDays(d, n * 7);
  return addMonths(d, n);
}

/** Ruwe lengte van een interval in dagen (voor sorteren/labels). */
export function approxIntervalDays(s: Schedule): number {
  const n = Math.max(1, s.every);
  return s.unit === 'day' ? n : s.unit === 'week' ? n * 7 : Math.round(n * 30.44);
}

// ─────────────────────────────────────────────────────────────
// Toestand van een klus op een bepaalde dag
// ─────────────────────────────────────────────────────────────

export type TaskStatus = 'overdue' | 'today' | 'soon' | 'later';

export interface TaskState {
  /** Volgende datum waarop de klus moet gebeuren. */
  dueDate: DateStr;
  /** Negatief = te laat. */
  daysUntil: number;
  status: TaskStatus;
  /** 1 = net gedaan, 0 = (over)tijd. */
  freshness: number;
  /** Laatste keer gedaan (geen overslaan). */
  lastDone: Completion | null;
  /** Wie is aan de beurt; leeg = iedereen. */
  assigneeIds: string[];
  /** Vaste klus: meest recente geplande datum die niet is gedaan (binnen 14 dagen). */
  missed: DateStr | null;
  /** Nog nooit gedaan en geen startdatum opgegeven. */
  neverDone: boolean;
}

/** Hoeveel dagen vooruit telt als "binnenkort". */
export function soonWindow(s: Schedule): number {
  const len = approxIntervalDays(s);
  if (len <= 2) return 0;
  if (len <= 7) return 1;
  if (len <= 31) return 3;
  return 7;
}

function sortedForTask(task: Task, completions: Completion[]): Completion[] {
  return completions
    .filter((c) => c.taskId === task.id)
    .sort((a, b) => (a.doneAt < b.doneAt ? -1 : a.doneAt > b.doneAt ? 1 : 0));
}

export function resolveAssignees(task: Task, history: Completion[]): string[] {
  const { mode, memberIds } = task.assignment;
  if (mode === 'anyone' || memberIds.length === 0) return [];
  if (mode === 'members') return [...memberIds];
  // Om de beurt: na wie het laatst deed, is de volgende in de lijst aan de beurt.
  const lastDone = [...history].reverse().find((c) => c.kind === 'done' && c.memberId);
  if (!lastDone) return [memberIds[0]];
  const idx = memberIds.indexOf(lastDone.memberId!);
  return [memberIds[(idx + 1) % memberIds.length]];
}

export function computeTaskState(task: Task, allCompletions: Completion[], today: DateStr): TaskState {
  const history = sortedForTask(task, allCompletions);
  const lastAny = history[history.length - 1] ?? null;
  const lastDone = [...history].reverse().find((c) => c.kind === 'done') ?? null;
  const assigneeIds = resolveAssignees(task, history);
  const s = task.schedule;

  if (s.kind === 'fixed') {
    const handled = new Set(history.map((c) => c.dueDate).filter(Boolean) as string[]);
    let due = nextOccurrence(s, today);
    for (let guard = 0; handled.has(due) && guard < 500; guard++) {
      due = nextOccurrence(s, addDays(due, 1));
    }
    const prev = previousOccurrence(s, today);
    const missed = prev && !handled.has(prev) && diffDays(prev, today) <= 14 && prev >= task.createdAt.slice(0, 10) ? prev : null;
    const daysUntil = diffDays(today, due);
    const prevForFresh = previousOccurrence(s, due) ?? addDays(due, -approxIntervalDays(s));
    const span = Math.max(1, diffDays(prevForFresh, due));
    const freshness = clamp01(daysUntil / span);
    return {
      dueDate: due,
      daysUntil,
      status: daysUntil === 0 ? 'today' : daysUntil <= soonWindow(s) ? 'soon' : 'later',
      freshness,
      lastDone,
      assigneeIds,
      missed,
      neverDone: false,
    };
  }

  // Flexibel
  const base = lastAny?.doneDate ?? task.seedLastDone ?? null;
  let due: DateStr;
  let freshness: number;
  if (!base) {
    due = task.createdAt.slice(0, 10);
    if (due > today) due = today;
    freshness = 0;
  } else {
    due = addInterval(base, s.every, s.unit);
    const span = Math.max(1, diffDays(base, due));
    freshness = clamp01(1 - diffDays(base, today) / span);
  }
  if (task.snoozedUntil && task.snoozedUntil > due) due = task.snoozedUntil;
  const daysUntil = diffDays(today, due);
  return {
    dueDate: due,
    daysUntil,
    status: daysUntil < 0 ? 'overdue' : daysUntil === 0 ? 'today' : daysUntil <= soonWindow(s) ? 'soon' : 'later',
    freshness,
    lastDone,
    assigneeIds,
    missed: null,
    neverDone: !base,
  };
}

/** Welke geplande datum wordt afgehandeld als je een vaste klus nu afvinkt. */
export function dueDateForCompletion(task: Task, allCompletions: Completion[], today: DateStr): DateStr | null {
  if (task.schedule.kind !== 'fixed') return null;
  return computeTaskState(task, allCompletions, today).dueDate;
}

/** Geplande datums binnen een periode (voor de agenda), inclusief projectie van flexibele klussen. */
export function plannedBetween(
  task: Task,
  allCompletions: Completion[],
  today: DateStr,
  from: DateStr,
  to: DateStr,
): DateStr[] {
  const s = task.schedule;
  const start = from < today ? today : from;
  if (start > to) return [];
  if (s.kind === 'fixed') {
    const handled = new Set(allCompletions.filter((c) => c.taskId === task.id && c.dueDate).map((c) => c.dueDate!));
    return occurrencesBetween(s, start, to).filter((d) => !handled.has(d));
  }
  const st = computeTaskState(task, allCompletions, today);
  const out: DateStr[] = [];
  let d = st.dueDate < today ? today : st.dueDate;
  for (let guard = 0; d <= to && guard < 400; guard++) {
    if (d >= start) out.push(d);
    d = addInterval(d, s.every, s.unit);
  }
  return out;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

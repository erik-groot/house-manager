import { useEffect, useMemo, useState } from 'react';
import { addDays, diffDays, localDate } from '../../shared/dates.ts';
import { computeTaskState, previousOccurrence, type TaskState } from '../../shared/schedule.ts';
import type { AppState, Area, Completion, Member, Task } from '../../shared/types.ts';

export interface TaskView {
  task: Task;
  st: TaskState;
  area: Area | undefined;
  areaLabel: string;
  color: string;
}

export interface Derived {
  today: string;
  tz: string;
  members: Member[];
  membersById: Map<string, Member>;
  areasById: Map<string, Area>;
  house: Area | undefined;
  floors: Area[];
  childrenOf: (id: string) => Area[];
  views: TaskView[];
  viewsById: Map<string, TaskView>;
  doneToday: Completion[];
}

export function areaLabel(area: Area | undefined): string {
  if (!area) return '';
  if (area.kind === 'house') return 'Hele huis';
  return area.name;
}

export function useToday(tz: string): string {
  const [today, setToday] = useState(() => localDate(new Date(), tz));
  useEffect(() => {
    const check = () => setToday(localDate(new Date(), tz));
    check();
    const id = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, [tz]);
  return today;
}

export function derive(state: AppState, today: string): Derived {
  const tz = state.household?.timezone ?? 'Europe/Amsterdam';
  const membersById = new Map(state.members.map((m) => [m.id, m]));
  const areasById = new Map(state.areas.map((a) => [a.id, a]));
  const house = state.areas.find((a) => a.kind === 'house');
  const floors = state.areas.filter((a) => a.kind === 'floor').sort((a, b) => a.sort - b.sort);
  const byParent = new Map<string, Area[]>();
  for (const a of state.areas) {
    if (!a.parentId) continue;
    const list = byParent.get(a.parentId) ?? [];
    list.push(a);
    byParent.set(a.parentId, list);
  }
  for (const list of byParent.values()) list.sort((a, b) => a.sort - b.sort);

  const views: TaskView[] = state.tasks
    .filter((t) => !t.archived)
    .map((task) => {
      const area = areasById.get(task.areaId);
      return {
        task,
        st: computeTaskState(task, state.completions, today),
        area,
        areaLabel: areaLabel(area),
        color: area?.color ?? '#7A8794',
      };
    });

  return {
    today,
    tz,
    members: state.members,
    membersById,
    areasById,
    house,
    floors,
    childrenOf: (id) => byParent.get(id) ?? [],
    views,
    viewsById: new Map(views.map((v) => [v.task.id, v])),
    doneToday: state.completions.filter((c) => c.doneDate === today && c.kind === 'done'),
  };
}

export function useDerived(state: AppState, today: string): Derived {
  return useMemo(() => derive(state, today), [state, today]);
}

export function isMine(v: TaskView, me: string | null): boolean {
  return !me || v.st.assigneeIds.length === 0 || v.st.assigneeIds.includes(me);
}

/** Alle areas die onder `id` vallen (inclusief zichzelf). */
export function descendants(d: Derived, id: string): Set<string> {
  const out = new Set<string>([id]);
  const walk = (pid: string) => {
    for (const c of d.childrenOf(pid)) {
      out.add(c.id);
      walk(c.id);
    }
  };
  walk(id);
  return out;
}

export function streak(completions: Completion[], today: string, memberId?: string): { current: number; longest: number } {
  const days = new Set(
    completions.filter((c) => c.kind === 'done' && (!memberId || c.memberId === memberId)).map((c) => c.doneDate),
  );
  let current = 0;
  let d = days.has(today) ? today : addDays(today, -1);
  while (days.has(d)) {
    current++;
    d = addDays(d, -1);
  }
  const sorted = [...days].sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const day of sorted) {
    run = prev && diffDays(prev, day) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = day;
  }
  return { current, longest: Math.max(longest, current) };
}

/**
 * Kleur voor versheid 0…1. Rood betekent altijd "te laat" (en staat nooit zonder tekstlabel);
 * daarvoor loopt het van groen (net gedaan) naar oker (bijna/vandaag aan de beurt).
 */
export function freshColor(f: number, overdue = false): string {
  if (overdue) return 'var(--bad)';
  if (f >= 0.5) return `color-mix(in oklch, var(--good) ${Math.round((f - 0.5) * 200)}%, var(--warn))`;
  return 'var(--warn)';
}

export function freshWord(f: number, overdue = false): string {
  if (overdue) return 'Te laat';
  if (f >= 0.75) return 'Fris';
  if (f >= 0.4) return 'Gaat nog';
  if (f > 0.05) return 'Bijna tijd';
  return 'Nu aan de beurt';
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 6) return 'Goedenacht';
  if (h < 12) return 'Goedemorgen';
  if (h < 18) return 'Goedemiddag';
  return 'Goedenavond';
}

/** Waar een klus staat tussen de laatste keer en de volgende keer. */
export interface Cycle {
  from: string;
  to: string;
  /** Dagen sinds de laatste keer. */
  elapsed: number;
  /** Dagen van de laatste keer tot de volgende keer. */
  total: number;
  /** 0 = net gedaan, 1 = nu aan de beurt. */
  frac: number;
}

export function cycleOf(v: TaskView, today: string): Cycle | null {
  const { task, st } = v;
  const to = st.dueDate;
  let from = st.lastDone?.doneDate ?? task.seedLastDone ?? null;
  // Vaste klus die nog nooit is afgevinkt: tel vanaf de vorige geplande datum.
  if (!from && task.schedule.kind === 'fixed') from = previousOccurrence(task.schedule, to);
  if (!from || from >= to) return null;
  const total = diffDays(from, to);
  const elapsed = Math.min(total, Math.max(0, diffDays(from, today)));
  return { from, to, elapsed, total, frac: elapsed / total };
}

export function sortByDue(a: TaskView, b: TaskView): number {
  return a.st.daysUntil - b.st.daysUntil || a.st.freshness - b.st.freshness || a.task.title.localeCompare(b.task.title);
}

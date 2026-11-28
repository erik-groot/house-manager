import { addDays, type DateStr } from './dates.ts';
import { computeTaskState, type TaskStatus } from './schedule.ts';
import type { Area, Completion, Member, Task } from './types.ts';

/** Compacte klusweergave voor externe schermen (bijv. de Frame Family Planner). */
export interface UpcomingTask {
  id: string;
  title: string;
  icon: string;
  area: string | null;
  dueDate: DateStr;
  daysUntil: number;
  status: TaskStatus;
  /** Vaste klus die deze periode niet is gedaan. */
  missed: DateStr | null;
  /** Wie is aan de beurt; leeg = iedereen. */
  assignees: { id: string; name: string; emoji: string; color: string }[];
  effort: number;
}

/**
 * Alle klussen die te laat zijn, gemist zijn of binnen `days` dagen moeten gebeuren,
 * gesorteerd op datum (te laat eerst).
 */
export function upcomingTasks(
  input: { tasks: Task[]; completions: Completion[]; areas: Area[]; members: Member[] },
  today: DateStr,
  days: number,
): UpcomingTask[] {
  const horizon = addDays(today, Math.max(0, days));
  const areas = new Map(input.areas.map((a) => [a.id, a]));
  const members = new Map(input.members.map((m) => [m.id, m]));
  const out: UpcomingTask[] = [];
  for (const task of input.tasks) {
    if (task.archived) continue;
    const st = computeTaskState(task, input.completions, today);
    const relevant = st.daysUntil < 0 || st.missed !== null || st.dueDate <= horizon;
    if (!relevant) continue;
    out.push({
      id: task.id,
      title: task.title,
      icon: task.icon,
      area: areas.get(task.areaId)?.name ?? null,
      dueDate: st.dueDate,
      daysUntil: st.daysUntil,
      status: st.status,
      missed: st.missed,
      assignees: st.assigneeIds
        .map((id) => members.get(id))
        .filter((m): m is Member => !!m)
        .map((m) => ({ id: m.id, name: m.name, emoji: m.emoji, color: m.color })),
      effort: task.effort,
    });
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title, 'nl'));
}

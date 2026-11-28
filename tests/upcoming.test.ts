import { describe, expect, it } from 'vitest';
import { upcomingTasks } from '../shared/upcoming.ts';
import type { Area, Completion, Member, Task } from '../shared/types.ts';

const area: Area = { id: 'a', kind: 'room', name: 'Badkamer', parentId: null, icon: 'bath', color: '#000', sort: 0 };
const member: Member = {
  id: 'm1', name: 'Erik', color: '#f00', emoji: '🦊', role: 'adult',
  digest: 'daily', digestTime: '08:00', digestWeekday: 7, sort: 0, createdAt: '2026-01-01T00:00:00.000Z',
} as Member;

function task(id: string, partial: Partial<Task>): Task {
  return {
    id, title: id, areaId: 'a', icon: 'sparkles', notes: '',
    schedule: { kind: 'flexible', every: 1, unit: 'week' },
    assignment: { mode: 'anyone', memberIds: [] },
    reminder: { mode: 'digest', time: '08:00' },
    effort: 2, createdAt: '2026-01-01T09:00:00.000Z', archived: false, seedLastDone: null, snoozedUntil: null,
    ...partial,
  };
}

function done(taskId: string, date: string): Completion {
  return { id: `${taskId}-${date}`, taskId, memberId: 'm1', doneAt: `${date}T10:00:00.000Z`, doneDate: date, dueDate: null, kind: 'done' } as Completion;
}

describe('upcomingTasks', () => {
  const today = '2026-11-28';
  const input = (tasks: Task[], completions: Completion[] = []) => ({ tasks, completions, areas: [area], members: [member] });

  it('neemt te late, binnenkort en vandaag-klussen mee, maar niet die ver weg', () => {
    const tasks = [
      task('wc', { seedLastDone: '2026-11-10' }), // week → 11-17: te laat
      task('stofzuigen', { seedLastDone: '2026-11-25' }), // → 12-02: binnen 7 dagen
      task('ramen', { schedule: { kind: 'flexible', every: 1, unit: 'month' }, seedLastDone: '2026-11-27' }), // → 12-27: buiten
    ];
    const out = upcomingTasks(input(tasks), today, 7);
    expect(out.map((t) => t.id)).toEqual(['wc', 'stofzuigen']);
    expect(out[0].status).toBe('overdue');
    expect(out[0].area).toBe('Badkamer');
  });

  it('slaat gearchiveerde klussen over en vult wie aan de beurt is', () => {
    const tasks = [
      task('weg', { archived: true, seedLastDone: '2026-11-10' }),
      task('afwas', { assignment: { mode: 'members', memberIds: ['m1'] }, seedLastDone: '2026-11-21' }),
    ];
    const out = upcomingTasks(input(tasks, [done('afwas', '2026-11-21')]), today, 7);
    expect(out.map((t) => t.id)).toEqual(['afwas']);
    expect(out[0].assignees.map((a) => a.name)).toEqual(['Erik']);
  });
});

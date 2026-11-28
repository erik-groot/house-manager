import { describe, expect, it } from 'vitest';
import { computeTaskState, nextOccurrence, occurrencesBetween, plannedBetween, previousOccurrence } from '../shared/schedule.ts';
import { describeSchedule } from '../shared/describe.ts';
import type { Completion, FixedSchedule, Task } from '../shared/types.ts';

function task(partial: Partial<Task>): Task {
  return {
    id: 't1',
    title: 'Test',
    areaId: 'a',
    icon: 'sparkles',
    notes: '',
    schedule: { kind: 'flexible', every: 1, unit: 'week' },
    assignment: { mode: 'anyone', memberIds: [] },
    reminder: { mode: 'digest', time: '08:00' },
    effort: 2,
    createdAt: '2026-01-01T09:00:00.000Z',
    archived: false,
    seedLastDone: null,
    snoozedUntil: null,
    ...partial,
  };
}

let n = 0;
function done(date: string, extra: Partial<Completion> = {}): Completion {
  n++;
  return {
    id: `c${n}`,
    taskId: 't1',
    memberId: 'erik',
    doneAt: `${date}T10:00:00.000Z`,
    doneDate: date,
    dueDate: null,
    kind: 'done',
    ...extra,
  };
}

// Dinsdag 24 november 2026 = anker voor "bak aan de weg, elke 3 weken op dinsdag"
const kliko: FixedSchedule = { kind: 'fixed', every: 3, unit: 'week', anchor: '2026-11-24' };

describe('vaste dag (bak aan de weg)', () => {
  it('genereert elke derde dinsdag', () => {
    expect(occurrencesBetween(kliko, '2026-11-01', '2027-01-31')).toEqual([
      '2026-11-24',
      '2026-12-15',
      '2027-01-05',
      '2027-01-26',
    ]);
  });

  it('volgende/vorige keer', () => {
    expect(nextOccurrence(kliko, '2026-11-25')).toBe('2026-12-15');
    expect(nextOccurrence(kliko, '2026-12-15')).toBe('2026-12-15');
    expect(previousOccurrence(kliko, '2026-12-15')).toBe('2026-11-24');
  });

  it('een dag te laat = gemist; de volgende keer blijft op de kalender', () => {
    const t = task({ schedule: kliko, createdAt: '2026-11-01T00:00:00Z' });
    const s = computeTaskState(t, [], '2026-11-25');
    expect(s.dueDate).toBe('2026-12-15');
    expect(s.status).not.toBe('overdue');
    expect(s.missed).toBe('2026-11-24');
  });

  it('afgevinkt op de dag zelf schuift naar de volgende keer', () => {
    const t = task({ schedule: kliko, createdAt: '2026-11-01T00:00:00Z' });
    const s = computeTaskState(t, [done('2026-11-24', { dueDate: '2026-11-24' })], '2026-11-24');
    expect(s.dueDate).toBe('2026-12-15');
    expect(s.missed).toBeNull();
  });

  it('de avond ervoor buitenzetten telt voor de geplande dinsdag', () => {
    const t = task({ schedule: kliko, createdAt: '2026-11-01T00:00:00Z' });
    const before = computeTaskState(t, [], '2026-12-14');
    expect(before.dueDate).toBe('2026-12-15');
    expect(before.daysUntil).toBe(1);
    const after = computeTaskState(t, [done('2026-12-14', { dueDate: '2026-12-15' })], '2026-12-14');
    expect(after.dueDate).toBe('2027-01-05');
  });

  it('meerdere weekdagen en maandpatronen', () => {
    const s: FixedSchedule = { kind: 'fixed', every: 1, unit: 'week', anchor: '2026-11-23', weekdays: [1, 4] };
    expect(occurrencesBetween(s, '2026-11-23', '2026-12-03')).toEqual(['2026-11-23', '2026-11-26', '2026-11-30', '2026-12-03']);

    const eersteMaandag: FixedSchedule = { kind: 'fixed', every: 1, unit: 'month', anchor: '2026-12-07', monthMode: 'weekday' };
    expect(occurrencesBetween(eersteMaandag, '2026-12-01', '2027-03-31')).toEqual([
      '2026-12-07',
      '2027-01-04',
      '2027-02-01',
      '2027-03-01',
    ]);

    const op31e: FixedSchedule = { kind: 'fixed', every: 1, unit: 'month', anchor: '2027-01-31' };
    expect(occurrencesBetween(op31e, '2027-01-01', '2027-04-30')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });

  it('beschrijft het schema in gewone taal', () => {
    expect(describeSchedule(kliko)).toBe('Elke 3 weken op dinsdag');
    expect(describeSchedule({ kind: 'fixed', every: 1, unit: 'month', anchor: '2026-12-07', monthMode: 'weekday' })).toBe(
      'Elke maand op de 1e maandag',
    );
    expect(describeSchedule({ kind: 'flexible', every: 3, unit: 'week' })).toBe('Elke 3 weken');
  });
});

describe('vanaf laatst gedaan (wc schoonmaken)', () => {
  const wc = task({ schedule: { kind: 'flexible', every: 3, unit: 'week' } });

  it('een dag later is niet erg: hij staat als te laat, niet als gemist', () => {
    const s = computeTaskState(wc, [done('2026-11-01')], '2026-11-23');
    expect(s.dueDate).toBe('2026-11-22');
    expect(s.status).toBe('overdue');
    expect(s.daysUntil).toBe(-1);
  });

  it('de nieuwe termijn start vanaf het moment dat het gedaan is', () => {
    const s = computeTaskState(wc, [done('2026-11-01'), done('2026-11-23')], '2026-11-23');
    expect(s.dueDate).toBe('2026-12-14');
    expect(s.freshness).toBe(1);
  });

  it('versheid loopt af naarmate de deadline nadert', () => {
    const s = computeTaskState(wc, [done('2026-11-01')], '2026-11-11');
    expect(s.freshness).toBeCloseTo(1 - 10 / 21, 5);
  });

  it('gebruikt "laatst gedaan" uit de setup als er nog geen historie is', () => {
    const s = computeTaskState(task({ ...wc, seedLastDone: '2026-11-20' }), [], '2026-11-23');
    expect(s.dueDate).toBe('2026-12-11');
    expect(s.neverDone).toBe(false);
  });

  it('nog nooit gedaan = vandaag aan de beurt', () => {
    const s = computeTaskState(task({ ...wc, createdAt: '2026-11-20T08:00:00Z' }), [], '2026-11-23');
    expect(s.dueDate).toBe('2026-11-20');
    expect(s.neverDone).toBe(true);
  });

  it('uitstellen verschuift de datum', () => {
    const s = computeTaskState(task({ ...wc, snoozedUntil: '2026-11-26' }), [done('2026-11-01')], '2026-11-23');
    expect(s.dueDate).toBe('2026-11-26');
    expect(s.status).toBe('soon');
  });

  it('projecteert de komende keren in de agenda', () => {
    expect(plannedBetween(wc, [done('2026-11-01')], '2026-11-23', '2026-11-01', '2027-01-31')).toEqual([
      '2026-11-23',
      '2026-12-14',
      '2027-01-04',
      '2027-01-25',
    ]);
  });
});

describe('toewijzen', () => {
  it('om de beurt: na wie het laatst deed is de ander aan de beurt', () => {
    const t = task({ assignment: { mode: 'rotate', memberIds: ['erik', 'lisa'] } });
    expect(computeTaskState(t, [], '2026-11-23').assigneeIds).toEqual(['erik']);
    expect(computeTaskState(t, [done('2026-11-01', { memberId: 'erik' })], '2026-11-23').assigneeIds).toEqual(['lisa']);
    expect(
      computeTaskState(t, [done('2026-11-01', { memberId: 'erik' }), done('2026-11-08', { memberId: 'lisa' })], '2026-11-23')
        .assigneeIds,
    ).toEqual(['erik']);
  });

  it('iedereen = lege lijst', () => {
    expect(computeTaskState(task({}), [], '2026-11-23').assigneeIds).toEqual([]);
  });
});

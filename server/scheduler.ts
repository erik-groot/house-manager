import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { db, getHousehold, listAreas, listMembers, listTasks, recentCompletions } from './db.ts';
import { membersWithSubscriptions, sendToMember } from './push.ts';
import { computeTaskState, type TaskState } from '../shared/schedule.ts';
import { addDays, isoWeekday, localDate, localTime } from '../shared/dates.ts';
import { WEEKDAYS_LONG } from '../shared/describe.ts';
import type { Area, Member, Task } from '../shared/types.ts';

/** Maximaal zo lang na het geplande tijdstip versturen we nog (bijv. na een herstart). */
const LATE_MINUTES = 180;

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function dueNow(target: string, now: string): boolean {
  const diff = minutes(now) - minutes(target);
  return diff >= 0 && diff <= LATE_MINUTES;
}

function once(key: string): boolean {
  const res = db.prepare('insert or ignore into notification_log (key, sent_at) values (?, ?)').run(key, new Date().toISOString());
  return res.changes > 0;
}

function isFor(member: Member, st: TaskState): boolean {
  return st.assigneeIds.length === 0 || st.assigneeIds.includes(member.id);
}

function areaName(areas: Area[], id: string): string {
  return areas.find((a) => a.id === id)?.name ?? '';
}

function listLine(items: { task: Task; st: TaskState }[], areas: Area[], max = 4): string {
  const names = items.slice(0, max).map(({ task }) => {
    const room = areaName(areas, task.areaId);
    return room ? `${task.title} (${room.toLowerCase()})` : task.title;
  });
  const rest = items.length - max;
  return names.join(' · ') + (rest > 0 ? ` · +${rest}` : '');
}

export async function runScheduler(now = new Date()): Promise<void> {
  const household = getHousehold();
  if (!household) return;
  const tz = household.timezone;
  const today = localDate(now, tz);
  const hhmm = localTime(now, tz);
  const subscribed = membersWithSubscriptions();
  if (subscribed.size === 0) return;

  const members = listMembers().filter((m) => subscribed.has(m.id));
  const tasks = listTasks();
  const areas = listAreas();
  const completions = recentCompletions(addDays(today, -400));
  const states = tasks.map((task) => ({ task, st: computeTaskState(task, completions, today) }));
  const doneToday = new Set(completions.filter((c) => c.doneDate === today).map((c) => c.taskId));

  for (const m of members) {
    const mine = states.filter(({ st }) => isFor(m, st));
    const inDigest = mine.filter(({ task }) => task.reminder.mode !== 'none');

    // Dagelijks overzicht
    if (m.digest === 'daily' && dueNow(m.digestTime, hhmm)) {
      const items = inDigest.filter(({ st }) => st.daysUntil <= 0).sort((a, b) => a.st.daysUntil - b.st.daysUntil);
      if (items.length && once(`digest:${m.id}:${today}`)) {
        const late = items.filter(({ st }) => st.daysUntil < 0).length;
        await sendToMember(m.id, {
          title: `Vandaag ${items.length} ${items.length === 1 ? 'klusje' : 'klusjes'}${late ? ` · ${late} te laat` : ''}`,
          body: listLine(items, areas),
          url: '/?tab=today',
          tag: `digest-${today}`,
          badge: items.length,
        });
      }
    }

    // Weekoverzicht
    if (m.digest === 'weekly' && isoWeekday(today) === m.digestWeekday && dueNow(m.digestTime, hhmm)) {
      const items = inDigest.filter(({ st }) => st.daysUntil <= 6).sort((a, b) => a.st.daysUntil - b.st.daysUntil);
      if (items.length && once(`weekly:${m.id}:${today}`)) {
        await sendToMember(m.id, {
          title: `Komende week ${items.length} ${items.length === 1 ? 'klusje' : 'klusjes'}`,
          body: listLine(items, areas, 5),
          url: '/?tab=agenda',
          tag: `weekly-${today}`,
        });
      }
    }

    // Herinneringen per klus
    for (const { task, st } of mine) {
      const r = task.reminder;
      if (r.mode === 'sameDay' && st.dueDate === today && !doneToday.has(task.id) && dueNow(r.time, hhmm)) {
        if (once(`task:${task.id}:${st.dueDate}:${m.id}:same`)) {
          const room = areaName(areas, task.areaId);
          await sendToMember(m.id, {
            title: task.title,
            body: `Vandaag${room ? ` · ${room}` : ''}. Tik om af te vinken.`,
            url: `/?task=${task.id}`,
            tag: `task-${task.id}`,
          });
        }
      }
      if (r.mode === 'dayBefore' && st.dueDate === addDays(today, 1) && dueNow(r.time, hhmm)) {
        if (once(`task:${task.id}:${st.dueDate}:${m.id}:before`)) {
          await sendToMember(m.id, {
            title: task.title,
            body: `Morgen (${WEEKDAYS_LONG[isoWeekday(st.dueDate)]}). Alvast regelen?`,
            url: `/?task=${task.id}`,
            tag: `task-${task.id}`,
          });
        }
      }
    }
  }

  // Oude log-regels opruimen
  db.prepare('delete from notification_log where sent_at < ?').run(new Date(now.getTime() - 40 * 86_400_000).toISOString());
}

/** Dagelijkse back-up van de database (laatste 14 dagen bewaard). */
export function dailyBackup(now = new Date()) {
  const dir = resolve(process.env.DATA_DIR ?? 'data', 'backups');
  const day = localDate(now, getHousehold()?.timezone ?? 'Europe/Amsterdam');
  const file = join(dir, `thuis-${day}.db`);
  try {
    mkdirSync(dir, { recursive: true });
    const existing = readdirSync(dir).filter((f) => /^thuis-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
    if (!existing.includes(`thuis-${day}.db`)) {
      db.prepare('vacuum into ?').run(file);
      existing.push(`thuis-${day}.db`);
    }
    for (const old of existing.slice(0, Math.max(0, existing.length - 14))) rmSync(join(dir, old), { force: true });
  } catch (e) {
    console.warn('[backup] mislukt', e);
  }
}

export function startScheduler() {
  const tick = () => {
    dailyBackup();
    return runScheduler().catch((e) => console.error('[scheduler]', e));
  };
  setTimeout(tick, 5_000);
  return setInterval(tick, 30_000);
}

import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Area, Completion, Household, Member, Task } from '../shared/types.ts';

const DB_PATH = resolve(process.env.DATA_DIR ?? 'data', 'thuis.db');
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  create table if not exists kv (key text primary key, value text not null);

  create table if not exists household (
    id text primary key, name text not null, timezone text not null, created_at text not null
  );

  create table if not exists members (
    id text primary key, name text not null, color text not null, emoji text not null,
    role text not null default 'adult', digest text not null default 'daily',
    digest_time text not null default '08:00', digest_weekday integer not null default 7,
    sort integer not null default 0, created_at text not null
  );

  create table if not exists areas (
    id text primary key, kind text not null, name text not null, parent_id text,
    icon text not null, color text not null, sort integer not null default 0
  );

  create table if not exists tasks (
    id text primary key, title text not null, area_id text not null, icon text not null,
    notes text not null default '', schedule text not null, assignment text not null,
    reminder text not null, effort integer not null default 2, created_at text not null,
    archived integer not null default 0, seed_last_done text, snoozed_until text
  );

  create table if not exists completions (
    id text primary key, task_id text not null, member_id text, done_at text not null,
    done_date text not null, due_date text, kind text not null default 'done'
  );
  create index if not exists completions_task on completions(task_id, done_at);
  create index if not exists completions_date on completions(done_date);

  create table if not exists push_subscriptions (
    endpoint text primary key, member_id text not null, keys text not null,
    created_at text not null, user_agent text
  );

  create table if not exists notification_log (key text primary key, sent_at text not null);
`);

export const newId = () => randomUUID().replace(/-/g, '').slice(0, 16);

// ── KV ───────────────────────────────────────────────────────
export function kvGet(key: string): string | null {
  const row = db.prepare('select value from kv where key = ?').get(key) as { value: string } | undefined;
  return row?.value ?? null;
}
export function kvSet(key: string, value: string) {
  db.prepare('insert into kv (key, value) values (?, ?) on conflict(key) do update set value = excluded.value').run(key, value);
}

// ── Mappers ──────────────────────────────────────────────────
type Row = Record<string, any>;

export const toHousehold = (r: Row): Household => ({ id: r.id, name: r.name, timezone: r.timezone, createdAt: r.created_at });

export const toMember = (r: Row): Member => ({
  id: r.id,
  name: r.name,
  color: r.color,
  emoji: r.emoji,
  role: r.role,
  digest: r.digest,
  digestTime: r.digest_time,
  digestWeekday: r.digest_weekday,
  sort: r.sort,
});

export const toArea = (r: Row): Area => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  parentId: r.parent_id,
  icon: r.icon,
  color: r.color,
  sort: r.sort,
});

export const toTask = (r: Row): Task => ({
  id: r.id,
  title: r.title,
  areaId: r.area_id,
  icon: r.icon,
  notes: r.notes,
  schedule: JSON.parse(r.schedule),
  assignment: JSON.parse(r.assignment),
  reminder: JSON.parse(r.reminder),
  effort: r.effort,
  createdAt: r.created_at,
  archived: !!r.archived,
  seedLastDone: r.seed_last_done,
  snoozedUntil: r.snoozed_until,
});

export const toCompletion = (r: Row): Completion => ({
  id: r.id,
  taskId: r.task_id,
  memberId: r.member_id,
  doneAt: r.done_at,
  doneDate: r.done_date,
  dueDate: r.due_date,
  kind: r.kind,
});

// ── Queries ──────────────────────────────────────────────────
export function getHousehold(): Household | null {
  const r = db.prepare('select * from household limit 1').get() as Row | undefined;
  return r ? toHousehold(r) : null;
}

export function listMembers(): Member[] {
  return (db.prepare('select * from members order by sort, created_at').all() as Row[]).map(toMember);
}

export function listAreas(): Area[] {
  return (db.prepare('select * from areas order by sort, name').all() as Row[]).map(toArea);
}

export function listTasks(includeArchived = false): Task[] {
  const sql = includeArchived ? 'select * from tasks order by created_at' : 'select * from tasks where archived = 0 order by created_at';
  return (db.prepare(sql).all() as Row[]).map(toTask);
}

export function getTask(id: string): Task | null {
  const r = db.prepare('select * from tasks where id = ?').get(id) as Row | undefined;
  return r ? toTask(r) : null;
}

/** Recente completions + de laatste per klus (nodig voor flexibele klussen die lang geleden zijn gedaan). */
export function recentCompletions(sinceDate: string): Completion[] {
  const rows = db
    .prepare(
      `select * from completions where done_date >= ? or due_date >= ?
       union
       select c.* from completions c
         join (select task_id, max(done_at) m from completions group by task_id) l
           on l.task_id = c.task_id and l.m = c.done_at
       order by done_at`,
    )
    .all(sinceDate, sinceDate) as Row[];
  return rows.map(toCompletion);
}

export function completionsBetween(from: string, to: string): Completion[] {
  return (
    db.prepare('select * from completions where done_date between ? and ? order by done_at').all(from, to) as Row[]
  ).map(toCompletion);
}

export function allCompletions(): Completion[] {
  return (db.prepare('select * from completions order by done_at').all() as Row[]).map(toCompletion);
}

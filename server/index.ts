import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  allCompletions,
  completionsBetween,
  db,
  getHousehold,
  getTask,
  listAreas,
  listMembers,
  listTasks,
  newId,
  recentCompletions,
  toCompletion,
} from './db.ts';
import { removeSubscription, saveSubscription, sendToMember, subscriptionCount, vapidPublicKey } from './push.ts';
import { startScheduler } from './scheduler.ts';
import { addDays, localDate } from '../shared/dates.ts';
import { dueDateForCompletion } from '../shared/schedule.ts';
import { upcomingTasks } from '../shared/upcoming.ts';
import type { AppState, Area, Completion, Member, Task } from '../shared/types.ts';

process.env.TZ ??= 'Europe/Amsterdam';

const PORT = Number(process.env.PORT ?? 4321);
const HOST = process.env.HOST ?? '127.0.0.1';
const DIST = resolve('dist');

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'warn' } });

// ── Live updates (Server-Sent Events) ────────────────────────
const listeners = new Set<FastifyReply>();
let version = Date.now();

function broadcast(reason: string, by?: string) {
  version = Date.now();
  const msg = `event: change\ndata: ${JSON.stringify({ version, reason, by: by ?? null })}\n\n`;
  for (const reply of listeners) reply.raw.write(msg);
}

app.get('/api/events', (req, reply) => {
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  reply.raw.write(`event: hello\ndata: ${JSON.stringify({ version })}\n\n`);
  listeners.add(reply);
  const ping = setInterval(() => reply.raw.write(`: ping\n\n`), 25_000);
  req.raw.on('close', () => {
    clearInterval(ping);
    listeners.delete(reply);
  });
});

// ── Helpers ──────────────────────────────────────────────────
function tz() {
  return getHousehold()?.timezone ?? 'Europe/Amsterdam';
}
function today() {
  return localDate(new Date(), tz());
}
function bad(reply: FastifyReply, msg: string, code = 400) {
  return reply.code(code).send({ error: msg });
}
type Req<B = any, P = any, Q = any> = FastifyRequest<{ Body: B; Params: P; Querystring: Q }>;

function state(): AppState {
  return {
    household: getHousehold(),
    members: listMembers(),
    areas: listAreas(),
    tasks: listTasks(),
    completions: recentCompletions(addDays(today(), -120)),
    vapidPublicKey,
    serverTime: new Date().toISOString(),
  };
}

const insertMember = db.prepare(
  `insert into members (id, name, color, emoji, role, digest, digest_time, digest_weekday, sort, created_at)
   values (@id, @name, @color, @emoji, @role, @digest, @digestTime, @digestWeekday, @sort, @createdAt)`,
);
const insertArea = db.prepare(
  `insert into areas (id, kind, name, parent_id, icon, color, sort) values (@id, @kind, @name, @parentId, @icon, @color, @sort)`,
);
const insertTask = db.prepare(
  `insert into tasks (id, title, area_id, icon, notes, schedule, assignment, reminder, effort, created_at, archived, seed_last_done, snoozed_until)
   values (@id, @title, @areaId, @icon, @notes, @schedule, @assignment, @reminder, @effort, @createdAt, 0, @seedLastDone, null)`,
);

function memberRow(m: Partial<Member> & { name: string }, sort: number) {
  return {
    id: m.id ?? newId(),
    name: m.name.trim(),
    color: m.color ?? '#2F6FED',
    emoji: m.emoji ?? '🙂',
    role: m.role ?? 'adult',
    digest: m.digest ?? 'daily',
    digestTime: m.digestTime ?? '08:00',
    digestWeekday: m.digestWeekday ?? 7,
    sort: m.sort ?? sort,
    createdAt: new Date().toISOString(),
  };
}

function areaRow(a: Partial<Area> & { name: string; kind: Area['kind'] }, sort: number) {
  return {
    id: a.id ?? newId(),
    kind: a.kind,
    name: a.name.trim(),
    parentId: a.parentId ?? null,
    icon: a.icon ?? 'house',
    color: a.color ?? '#7A8794',
    sort: a.sort ?? sort,
  };
}

function taskRow(t: Partial<Task> & { title: string; areaId: string; schedule: Task['schedule'] }) {
  return {
    id: t.id ?? newId(),
    title: t.title.trim(),
    areaId: t.areaId,
    icon: t.icon ?? 'sparkles',
    notes: t.notes ?? '',
    schedule: JSON.stringify(t.schedule),
    assignment: JSON.stringify(t.assignment ?? { mode: 'anyone', memberIds: [] }),
    reminder: JSON.stringify(t.reminder ?? { mode: 'digest', time: '08:00' }),
    effort: t.effort ?? 2,
    createdAt: t.createdAt ?? new Date().toISOString(),
    seedLastDone: t.seedLastDone ?? null,
  };
}

// ── State ────────────────────────────────────────────────────
app.get('/api/state', async () => state());

app.get('/api/completions', async (req: Req<unknown, unknown, { from?: string; to?: string }>) => {
  const to = req.query.to ?? today();
  const from = req.query.from ?? addDays(to, -400);
  return completionsBetween(from, to);
});

app.get('/api/export', async (_req, reply) => {
  reply.header('Content-Disposition', `attachment; filename="thuis-backup-${today()}.json"`);
  return {
    exportedAt: new Date().toISOString(),
    household: getHousehold(),
    members: listMembers(),
    areas: listAreas(),
    tasks: listTasks(true),
    completions: allCompletions(),
  };
});

// ── Setup (onboarding in één keer) ───────────────────────────
app.post('/api/setup', async (req: Req<{ household: { name: string; timezone?: string }; members: Member[]; areas: Area[]; tasks: Task[] }>, reply) => {
  if (getHousehold()) return bad(reply, 'Er is al een huishouden ingesteld.', 409);
  const { household, members, areas, tasks } = req.body ?? ({} as any);
  if (!household?.name || !Array.isArray(members) || members.length === 0) return bad(reply, 'Naam en minstens één persoon zijn nodig.');
  db.transaction(() => {
    db.prepare('insert into household (id, name, timezone, created_at) values (?, ?, ?, ?)').run(
      newId(),
      household.name.trim(),
      household.timezone ?? 'Europe/Amsterdam',
      new Date().toISOString(),
    );
    members.forEach((m, i) => insertMember.run(memberRow(m, i)));
    (areas ?? []).forEach((a, i) => insertArea.run(areaRow(a, i)));
    (tasks ?? []).forEach((t) => insertTask.run(taskRow(t)));
  })();
  broadcast('setup');
  return state();
});

app.patch('/api/household', async (req: Req<{ name?: string; timezone?: string }>, reply) => {
  const h = getHousehold();
  if (!h) return bad(reply, 'Geen huishouden', 404);
  db.prepare('update household set name = ?, timezone = ? where id = ?').run(req.body.name ?? h.name, req.body.timezone ?? h.timezone, h.id);
  broadcast('household');
  return getHousehold();
});

// ── Members ──────────────────────────────────────────────────
app.post('/api/members', async (req: Req<Member>, reply) => {
  if (!req.body?.name?.trim()) return bad(reply, 'Naam is verplicht');
  const row = memberRow(req.body, listMembers().length);
  insertMember.run(row);
  broadcast('member');
  return listMembers().find((m) => m.id === row.id);
});

app.patch('/api/members/:id', async (req: Req<Partial<Member>, { id: string }>) => {
  const cur = listMembers().find((m) => m.id === req.params.id);
  if (!cur) return { error: 'Niet gevonden' };
  const next = { ...cur, ...req.body };
  db.prepare(
    `update members set name=@name, color=@color, emoji=@emoji, role=@role, digest=@digest, digest_time=@digestTime,
     digest_weekday=@digestWeekday, sort=@sort where id=@id`,
  ).run({ ...next, id: cur.id });
  broadcast('member');
  return listMembers().find((m) => m.id === cur.id);
});

app.delete('/api/members/:id', async (req: Req<unknown, { id: string }>, reply) => {
  if (listMembers().length <= 1) return bad(reply, 'Er moet minstens één persoon overblijven.');
  db.transaction(() => {
    db.prepare('delete from members where id = ?').run(req.params.id);
    db.prepare('delete from push_subscriptions where member_id = ?').run(req.params.id);
    for (const t of listTasks(true)) {
      if (t.assignment.memberIds.includes(req.params.id)) {
        const ids = t.assignment.memberIds.filter((x) => x !== req.params.id);
        const assignment = ids.length ? { ...t.assignment, memberIds: ids } : { mode: 'anyone', memberIds: [] };
        db.prepare('update tasks set assignment = ? where id = ?').run(JSON.stringify(assignment), t.id);
      }
    }
  })();
  broadcast('member');
  return { ok: true };
});

// ── Areas ────────────────────────────────────────────────────
app.post('/api/areas', async (req: Req<Area>, reply) => {
  if (!req.body?.name?.trim() || !req.body.kind) return bad(reply, 'Naam en soort zijn verplicht');
  const row = areaRow(req.body, listAreas().length);
  insertArea.run(row);
  broadcast('area');
  return listAreas().find((a) => a.id === row.id);
});

app.patch('/api/areas/:id', async (req: Req<Partial<Area>, { id: string }>, reply) => {
  const cur = listAreas().find((a) => a.id === req.params.id);
  if (!cur) return bad(reply, 'Niet gevonden', 404);
  const next = { ...cur, ...req.body };
  db.prepare('update areas set name=@name, parent_id=@parentId, icon=@icon, color=@color, sort=@sort where id=@id').run({ ...next, id: cur.id });
  broadcast('area');
  return listAreas().find((a) => a.id === cur.id);
});

app.post('/api/areas/reorder', async (req: Req<{ ids: string[] }>) => {
  const upd = db.prepare('update areas set sort = ? where id = ?');
  db.transaction(() => req.body.ids.forEach((id, i) => upd.run(i, id)))();
  broadcast('area');
  return listAreas();
});

app.delete('/api/areas/:id', async (req: Req<unknown, { id: string }>, reply) => {
  const areas = listAreas();
  const cur = areas.find((a) => a.id === req.params.id);
  if (!cur) return bad(reply, 'Niet gevonden', 404);
  if (cur.kind === 'house') return bad(reply, 'Het huis zelf kan niet weg.');
  const fallback = cur.parentId ?? areas.find((a) => a.kind === 'house')?.id ?? null;
  db.transaction(() => {
    // Klussen en kamers schuiven één niveau omhoog
    db.prepare('update tasks set area_id = ? where area_id = ?').run(fallback, cur.id);
    db.prepare('update areas set parent_id = ? where parent_id = ?').run(fallback, cur.id);
    db.prepare('delete from areas where id = ?').run(cur.id);
  })();
  broadcast('area');
  return { ok: true };
});

// ── Tasks ────────────────────────────────────────────────────
app.post('/api/tasks', async (req: Req<Task>, reply) => {
  const t = req.body;
  if (!t?.title?.trim() || !t.areaId || !t.schedule) return bad(reply, 'Titel, plek en schema zijn verplicht');
  const row = taskRow(t);
  insertTask.run(row);
  broadcast('task');
  return getTask(row.id);
});

app.patch('/api/tasks/:id', async (req: Req<Partial<Task>, { id: string }>, reply) => {
  const cur = getTask(req.params.id);
  if (!cur) return bad(reply, 'Niet gevonden', 404);
  const n = { ...cur, ...req.body };
  db.prepare(
    `update tasks set title=@title, area_id=@areaId, icon=@icon, notes=@notes, schedule=@schedule, assignment=@assignment,
     reminder=@reminder, effort=@effort, archived=@archived, seed_last_done=@seedLastDone, snoozed_until=@snoozedUntil where id=@id`,
  ).run({
    id: cur.id,
    title: n.title,
    areaId: n.areaId,
    icon: n.icon,
    notes: n.notes,
    schedule: JSON.stringify(n.schedule),
    assignment: JSON.stringify(n.assignment),
    reminder: JSON.stringify(n.reminder),
    effort: n.effort,
    archived: n.archived ? 1 : 0,
    seedLastDone: n.seedLastDone,
    snoozedUntil: n.snoozedUntil,
  });
  broadcast('task');
  return getTask(cur.id);
});

app.delete('/api/tasks/:id', async (req: Req<unknown, { id: string }>) => {
  // Archiveren zodat de historie bewaard blijft
  db.prepare('update tasks set archived = 1 where id = ?').run(req.params.id);
  broadcast('task');
  return { ok: true };
});

app.post(
  '/api/tasks/:id/complete',
  async (req: Req<{ memberId: string | null; kind?: 'done' | 'skipped'; doneDate?: string; dueDate?: string }, { id: string }>, reply) => {
    const task = getTask(req.params.id);
    if (!task) return bad(reply, 'Niet gevonden', 404);
    const t = today();
    const doneDate = req.body?.doneDate ?? t;
    const doneAt = doneDate === t ? new Date().toISOString() : new Date(`${doneDate}T12:00:00`).toISOString();
    const recent = recentCompletions(addDays(t, -400));
    const dueDate = req.body?.dueDate ?? dueDateForCompletion(task, recent, t);
    const c: Completion = {
      id: newId(),
      taskId: task.id,
      memberId: req.body?.memberId ?? null,
      doneAt,
      doneDate,
      dueDate,
      kind: req.body?.kind ?? 'done',
    };
    db.transaction(() => {
      db.prepare(
        'insert into completions (id, task_id, member_id, done_at, done_date, due_date, kind) values (@id, @taskId, @memberId, @doneAt, @doneDate, @dueDate, @kind)',
      ).run(c);
      db.prepare('update tasks set snoozed_until = null where id = ?').run(task.id);
    })();
    broadcast('complete', c.memberId ?? undefined);
    return c;
  },
);

app.post('/api/tasks/:id/snooze', async (req: Req<{ until: string | null }, { id: string }>) => {
  db.prepare('update tasks set snoozed_until = ? where id = ?').run(req.body?.until ?? null, req.params.id);
  broadcast('task');
  return getTask(req.params.id);
});

app.patch('/api/completions/:id', async (req: Req<{ memberId?: string | null; doneDate?: string }, { id: string }>, reply) => {
  const row = db.prepare('select * from completions where id = ?').get(req.params.id);
  if (!row) return bad(reply, 'Niet gevonden', 404);
  const cur = toCompletion(row as any);
  const memberId = req.body.memberId !== undefined ? req.body.memberId : cur.memberId;
  const doneDate = req.body.doneDate ?? cur.doneDate;
  const doneAt = doneDate === cur.doneDate ? cur.doneAt : new Date(`${doneDate}T12:00:00`).toISOString();
  db.prepare('update completions set member_id = ?, done_date = ?, done_at = ? where id = ?').run(memberId, doneDate, doneAt, cur.id);
  broadcast('completion');
  return { ...cur, memberId, doneDate, doneAt };
});

app.delete('/api/completions/:id', async (req: Req<unknown, { id: string }>) => {
  db.prepare('delete from completions where id = ?').run(req.params.id);
  broadcast('undo');
  return { ok: true };
});

// ── Push ─────────────────────────────────────────────────────
app.post('/api/push/subscribe', async (req: Req<{ memberId: string; subscription: { endpoint: string; keys: unknown } }>, reply) => {
  const { memberId, subscription } = req.body ?? ({} as any);
  if (!memberId || !subscription?.endpoint) return bad(reply, 'memberId en subscription zijn verplicht');
  saveSubscription(memberId, subscription, req.headers['user-agent']);
  return { ok: true, devices: subscriptionCount(memberId) };
});

app.post('/api/push/unsubscribe', async (req: Req<{ endpoint: string }>) => {
  if (req.body?.endpoint) removeSubscription(req.body.endpoint);
  return { ok: true };
});

app.post('/api/push/test', async (req: Req<{ memberId: string }>) => {
  const sent = await sendToMember(req.body.memberId, {
    title: 'Meldingen staan aan ✨',
    body: 'Zo ziet een herinnering van Thuis eruit.',
    url: '/',
    tag: 'test',
  });
  return { sent };
});

app.get('/api/push/status', async (req: Req<unknown, unknown, { memberId: string }>) => ({
  devices: req.query.memberId ? subscriptionCount(req.query.memberId) : 0,
}));

app.get('/api/health', async () => ({ ok: true, version }));

// Alleen-lezen overzicht voor externe schermen (Frame Family Planner).
app.get('/api/upcoming', async (req: Req<unknown, unknown, { days?: string }>) => {
  const days = Math.min(60, Math.max(0, Number(req.query.days ?? 7) || 0));
  const t = today();
  return {
    today: t,
    household: getHousehold()?.name ?? null,
    tasks: upcomingTasks(
      { tasks: listTasks(), completions: allCompletions(), areas: listAreas(), members: listMembers() },
      t,
      days,
    ),
  };
});

// ── Frontend (productie) ─────────────────────────────────────
if (existsSync(DIST)) {
  await app.register(fastifyStatic, {
    root: DIST,
    setHeaders(res, path) {
      if (path.endsWith('sw.js') || path.endsWith('.html') || path.endsWith('.webmanifest')) {
        res.header('Cache-Control', 'no-cache');
      } else if (path.includes('/assets/')) {
        res.header('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'Niet gevonden' });
    return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
  });
}

await app.listen({ port: PORT, host: HOST });
startScheduler();
console.log(`🏡 Thuis draait op http://${HOST}:${PORT}${existsSync(DIST) ? '' : ' (alleen API — start de frontend met npm run dev)'}`);

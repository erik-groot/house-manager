import { useMemo, useSyncExternalStore } from 'react';
import { api, uid } from './api.ts';
import { load, save } from './storage.ts';
import { localDate } from '../../shared/dates.ts';
import type { AppState, Completion, Task } from '../../shared/types.ts';

interface Store {
  state: AppState | null;
  error: string | null;
  online: boolean;
  me: string | null;
  /** Historie (tot ~400 dagen) — wordt lui geladen voor agenda en inzicht. */
  history: Completion[] | null;
}

let store: Store = {
  state: null,
  error: null,
  online: true,
  me: load<string | null>('thuis.me', null),
  history: null,
};
const listeners = new Set<() => void>();

function set(patch: Partial<Store>) {
  store = { ...store, ...patch };
  listeners.forEach((l) => l());
}

export function useStore(): Store {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => store,
  );
}

export function getStore() {
  return store;
}

export function setMe(id: string | null) {
  save('thuis.me', id);
  set({ me: id });
}

let inflight: Promise<void> | null = null;
export function refresh(): Promise<void> {
  if (inflight) return inflight;
  inflight = api
    .get<AppState>('/api/state')
    .then((state) => {
      // "me" bestaat niet (meer)? Opnieuw laten kiezen.
      const me = store.me && state.members.some((m) => m.id === store.me) ? store.me : null;
      if (me !== store.me) save('thuis.me', me);
      set({ state, error: null, online: true, me });
      if (store.history) loadHistory(true);
    })
    .catch((e: Error) => set({ error: e.message, online: false }))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

let historyInflight: Promise<void> | null = null;
export function loadHistory(force = false): Promise<void> {
  if (historyInflight) return historyInflight;
  if (store.history && !force) return Promise.resolve();
  const tz = store.state?.household?.timezone ?? 'Europe/Amsterdam';
  const to = localDate(new Date(), tz);
  const fromD = new Date();
  fromD.setDate(fromD.getDate() - 400);
  historyInflight = api
    .get<Completion[]>(`/api/completions?from=${localDate(fromD, tz)}&to=${to}`)
    .then((history) => set({ history }))
    .catch(() => {})
    .finally(() => {
      historyInflight = null;
    });
  return historyInflight;
}

// ── Live sync ────────────────────────────────────────────────
let es: EventSource | null = null;
let debounce: ReturnType<typeof setTimeout> | null = null;

export function startLiveSync() {
  if (es) return;
  const connect = () => {
    es = new EventSource('/api/events');
    es.addEventListener('change', () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(refresh, 120);
    });
    es.addEventListener('hello', () => set({ online: true }));
    es.onerror = () => {
      set({ online: false });
      es?.close();
      es = null;
      setTimeout(connect, 4000);
    };
  };
  connect();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
  window.addEventListener('online', () => refresh());
}

// ── Acties (optimistisch) ────────────────────────────────────
function patchState(fn: (s: AppState) => AppState) {
  if (store.state) set({ state: fn(store.state) });
}

export interface CompleteOptions {
  memberId: string | null;
  kind?: 'done' | 'skipped';
  doneDate?: string;
  dueDate?: string | null;
}

export async function completeTask(task: Task, opts: CompleteOptions, today: string): Promise<Completion> {
  const temp: Completion = {
    id: `tmp-${uid()}`,
    taskId: task.id,
    memberId: opts.memberId,
    doneAt: new Date().toISOString(),
    doneDate: opts.doneDate ?? today,
    dueDate: opts.dueDate ?? null,
    kind: opts.kind ?? 'done',
  };
  patchState((s) => ({
    ...s,
    completions: [...s.completions, temp],
    tasks: s.tasks.map((t) => (t.id === task.id ? { ...t, snoozedUntil: null } : t)),
  }));
  try {
    const real = await api.post<Completion>(`/api/tasks/${task.id}/complete`, {
      memberId: opts.memberId,
      kind: opts.kind,
      doneDate: opts.doneDate,
      dueDate: opts.dueDate ?? undefined,
    });
    patchState((s) => ({ ...s, completions: s.completions.map((c) => (c.id === temp.id ? real : c)) }));
    if (store.history) set({ history: [...store.history, real] });
    return real;
  } catch (e) {
    patchState((s) => ({ ...s, completions: s.completions.filter((c) => c.id !== temp.id) }));
    throw e;
  }
}

export async function undoCompletion(id: string) {
  patchState((s) => ({ ...s, completions: s.completions.filter((c) => c.id !== id) }));
  if (store.history) set({ history: store.history.filter((c) => c.id !== id) });
  await api.del(`/api/completions/${id}`);
  refresh();
}

export async function updateCompletion(id: string, patch: { memberId?: string | null; doneDate?: string }) {
  patchState((s) => ({ ...s, completions: s.completions.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  if (store.history) set({ history: store.history.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  await api.patch(`/api/completions/${id}`, patch);
  refresh();
}

export async function snoozeTask(taskId: string, until: string | null) {
  patchState((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, snoozedUntil: until } : t)) }));
  await api.post(`/api/tasks/${taskId}/snooze`, { until });
}

export async function saveTask(task: Task, isNew: boolean) {
  patchState((s) => ({
    ...s,
    tasks: isNew ? [...s.tasks, task] : s.tasks.map((t) => (t.id === task.id ? task : t)),
  }));
  if (isNew) await api.post('/api/tasks', task);
  else await api.patch(`/api/tasks/${task.id}`, task);
  refresh();
}

export async function archiveTask(taskId: string) {
  patchState((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== taskId) }));
  await api.del(`/api/tasks/${taskId}`);
  refresh();
}

/** State-completions + (indien geladen) de lange historie, ontdubbeld. */
export function useMergedCompletions(): Completion[] {
  const { history, state } = useStore();
  return useMemo(() => {
    const byId = new Map<string, Completion>();
    for (const c of history ?? []) byId.set(c.id, c);
    for (const c of state?.completions ?? []) byId.set(c.id, c);
    return [...byId.values()].sort((a, b) => (a.doneAt < b.doneAt ? -1 : 1));
  }, [history, state?.completions]);
}

import { createContext, useContext } from 'react';
import type { Derived, TaskView } from './derive.ts';
import type { AppState, Task } from '../../shared/types.ts';

export type Tab = 'today' | 'house' | 'agenda' | 'insights';

export interface AppCtx {
  state: AppState;
  d: Derived;
  me: string | null;
  tab: Tab;
  setTab: (t: Tab) => void;
  openTask: (id: string) => void;
  editTask: (task: Task | null, areaId?: string) => void;
  openArea: (id: string) => void;
  openSettings: (section?: string) => void;
  complete: (v: TaskView, opts?: { memberId?: string | null; doneDate?: string; dueDate?: string | null; kind?: 'done' | 'skipped' }) => void;
}

export const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('AppCtx ontbreekt');
  return c;
}

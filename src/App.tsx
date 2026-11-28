import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { WifiOff } from 'lucide-react';
import { useStore, refresh, startLiveSync, setMe, completeTask, undoCompletion } from './lib/store.ts';
import { isMine, useDerived, useToday, type TaskView } from './lib/derive.ts';
import { Ctx, type AppCtx, type Tab } from './lib/ctx.ts';
import { TabBar } from './components/TabBar.tsx';
import { ToastHost, toast } from './components/Toast.tsx';
import { Avatar, Confetti } from './components/ui.tsx';
import { TodayScreen } from './screens/TodayScreen.tsx';
import { HouseScreen, AreaSheet } from './screens/HouseScreen.tsx';
import { AgendaScreen } from './screens/AgendaScreen.tsx';
import { InsightsScreen } from './screens/InsightsScreen.tsx';
import { TaskDetailSheet } from './screens/TaskDetailSheet.tsx';
import { TaskEditorSheet } from './screens/TaskEditorSheet.tsx';
import { SettingsSheet } from './screens/SettingsSheet.tsx';
import { Onboarding } from './screens/Onboarding.tsx';
import { haptic } from './lib/haptics.ts';
import { setBadge, syncSubscription } from './lib/push.ts';
import type { AppState, Task } from '../shared/types.ts';

const TABS: Tab[] = ['today', 'house', 'agenda', 'insights'];

function readUrl(): { tab: Tab; task: string | null } {
  const p = new URLSearchParams(location.search);
  const tab = p.get('tab') as Tab | null;
  return { tab: tab && TABS.includes(tab) ? tab : 'today', task: p.get('task') };
}

export function App() {
  const { state, error, me } = useStore();

  useEffect(() => {
    refresh();
    startLiveSync();
  }, []);

  if (!state) {
    return error ? <Offline message={error} /> : <Splash />;
  }
  if (!state.household) return <Onboarding />;
  if (!me) return <WhoAmI state={state} />;
  return <Main state={state} me={me} />;
}

function Splash() {
  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>
      <motion.img src="/icons/icon.svg" alt="" width={84} height={84} style={{ borderRadius: 22 }} animate={{ scale: [1, 1.05, 1] }} transition={{ repeat: Infinity, duration: 1.6 }} />
    </div>
  );
}

function Offline({ message }: { message: string }) {
  return (
    <div className="app">
      <div className="onb" style={{ justifyContent: 'center' }}>
        <div className="empty">
          <div className="e-art" style={{ background: 'var(--bad-soft)', color: 'var(--bad)' }}>
            <WifiOff size={36} />
          </div>
          <h3>Thuis is even niet bereikbaar</h3>
          <p style={{ maxWidth: 320, margin: '0 auto' }}>Staat Tailscale aan op je telefoon, en draait de Mac mini? We proberen het automatisch opnieuw.</p>
          <p className="muted tiny mt-12">{message}</p>
          <button className="btn primary mt-24" onClick={() => refresh()}>
            Opnieuw proberen
          </button>
        </div>
      </div>
    </div>
  );
}

function WhoAmI({ state }: { state: AppState }) {
  return (
    <div className="app">
      <div className="onb">
        <div className="onb-body">
          <h1>Wie ben jij?</h1>
          <p className="lead">Deze telefoon onthoudt wie je bent, voor het afvinken en de meldingen.</p>
          <div className="who-grid">
            {state.members.map((m) => (
              <button
                key={m.id}
                className="who-card"
                onClick={() => {
                  haptic();
                  setMe(m.id);
                  syncSubscription(m.id);
                }}
              >
                <Avatar member={m} size={64} />
                {m.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Main({ state, me }: { state: AppState; me: string }) {
  const tz = state.household?.timezone ?? 'Europe/Amsterdam';
  const today = useToday(tz);
  const d = useDerived(state, today);
  const initial = useMemo(readUrl, []);
  const [tab, setTabState] = useState<Tab>(initial.tab);
  const [taskId, setTaskId] = useState<string | null>(initial.task);
  const [editor, setEditor] = useState<{ task: Task | null; areaId?: string } | null>(null);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [settings, setSettings] = useState<{ open: boolean; section?: string }>({ open: false });
  const [confetti, setConfetti] = useState(0);

  const setTab = useCallback((t: Tab) => {
    setTabState(t);
    window.scrollTo({ top: 0 });
    const url = t === 'today' ? '/' : `/?tab=${t}`;
    history.replaceState(null, '', url);
  }, []);

  // Meldingen openen de juiste klus of tab
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== 'open') return;
      const url = new URL(e.data.url, location.origin);
      const t = url.searchParams.get('tab') as Tab | null;
      const k = url.searchParams.get('task');
      if (t && TABS.includes(t)) setTab(t);
      if (k) setTaskId(k);
    };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    if (initial.task) history.replaceState(null, '', '/');
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
  }, [initial.task, setTab]);

  // App-badge = mijn open klusjes voor vandaag
  const myOpen = d.views.filter((v) => isMine(v, me) && v.st.daysUntil <= 0).length;
  useEffect(() => setBadge(myOpen), [myOpen]);

  const complete: AppCtx['complete'] = useCallback(
    async (v: TaskView, opts) => {
      haptic('success');
      const memberId = opts?.memberId !== undefined ? opts.memberId : me;
      const openBefore = d.views.filter((x) => isMine(x, me) && x.st.daysUntil <= 0 && x.task.id !== v.task.id).length;
      try {
        const c = await completeTask(v.task, { memberId, doneDate: opts?.doneDate, dueDate: opts?.dueDate, kind: opts?.kind }, today);
        const who = memberId && memberId !== me ? ` door ${d.membersById.get(memberId)?.name}` : '';
        toast(opts?.kind === 'skipped' ? `${v.task.title} overgeslagen` : `${v.task.title} gedaan${who}`, {
          label: 'Ongedaan',
          run: () => undoCompletion(c.id),
        });
        if (opts?.kind !== 'skipped' && v.st.daysUntil <= 0 && openBefore === 0 && isMine(v, me)) setConfetti((n) => n + 1);
      } catch (e) {
        toast(`Afvinken mislukt: ${(e as Error).message}`, undefined, 'none');
      }
    },
    [d, me, today],
  );

  const ctx: AppCtx = {
    state,
    d,
    me,
    tab,
    setTab,
    openTask: (id) => {
      setAreaId(null);
      setTaskId(id);
    },
    editTask: (task, area) => {
      setTaskId(null);
      setEditor({ task, areaId: area });
    },
    openArea: setAreaId,
    openSettings: (section) => setSettings({ open: true, section }),
    complete,
  };

  return (
    <Ctx.Provider value={ctx}>
      <div className="app">
        <AnimatePresence mode="wait" initial={false}>
          <motion.main key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
            {tab === 'today' && <TodayScreen />}
            {tab === 'house' && <HouseScreen />}
            {tab === 'agenda' && <AgendaScreen />}
            {tab === 'insights' && <InsightsScreen />}
          </motion.main>
        </AnimatePresence>
        <TabBar tab={tab} onChange={setTab} badge={myOpen} />
      </div>
      <AreaSheet areaId={areaId} onClose={() => setAreaId(null)} />
      <TaskDetailSheet taskId={taskId} onClose={() => setTaskId(null)} />
      <TaskEditorSheet target={editor} onClose={() => setEditor(null)} />
      <SettingsSheet open={settings.open} section={settings.section} onClose={() => setSettings({ open: false })} />
      <ToastHost />
      <Confetti fire={confetti} />
    </Ctx.Provider>
  );
}

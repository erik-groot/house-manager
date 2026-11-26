import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BellRing, ChevronDown, Flame, Plus, Share, PartyPopper, Sun } from 'lucide-react';
import { useApp } from '../lib/ctx.ts';
import { greeting, isMine, sortByDue, streak, type TaskView } from '../lib/derive.ts';
import { LargeHeader, ProgressRing, Segmented, Avatar } from '../components/ui.tsx';
import { TaskRow, MissedRow } from '../components/TaskRow.tsx';
import { longDate } from '../../shared/describe.ts';
import { addDays, diffDays } from '../../shared/dates.ts';
import { load, save } from '../lib/storage.ts';
import { isIOS, isStandalone, permission, pushSupported } from '../lib/push.ts';
import { undoCompletion } from '../lib/store.ts';
import { haptic } from '../lib/haptics.ts';

type Scope = 'me' | 'all';

const listAnim = {
  initial: { opacity: 0, y: 8, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, height: 0, marginTop: 0, scale: 0.96, transition: { duration: 0.28 } },
};

export function TodayScreen() {
  const { d, me, state, openTask, complete, editTask, openSettings, setTab } = useApp();
  const [scope, setScope] = useState<Scope>(() => load<Scope>('thuis.scope', 'me'));
  const [showDone, setShowDone] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>(() => load<string[]>('thuis.dismissedMissed', []));
  const [bannerHidden, setBannerHidden] = useState(() => load<boolean>('thuis.bannerHidden', false));
  const meMember = me ? d.membersById.get(me) : undefined;
  const multi = d.members.length > 1;
  const effScope: Scope = multi ? scope : 'all';

  const setScopeSaved = (s: Scope) => {
    setScope(s);
    save('thuis.scope', s);
    haptic();
  };

  const inScope = (v: TaskView) => effScope === 'all' || isMine(v, me);

  const { overdue, todayList, tomorrow, week, missed } = useMemo(() => {
    const vs = d.views.filter(inScope).sort(sortByDue);
    return {
      overdue: vs.filter((v) => v.st.daysUntil < 0),
      todayList: vs.filter((v) => v.st.daysUntil === 0),
      tomorrow: vs.filter((v) => v.st.daysUntil === 1),
      week: vs.filter((v) => v.st.daysUntil >= 2 && v.st.daysUntil <= 6),
      missed: vs.filter((v) => v.st.missed && diffDays(v.st.missed, d.today) <= 3 && !dismissed.includes(`${v.task.id}:${v.st.missed}`)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, effScope, me, dismissed]);

  const doneToday = d.doneToday.filter((c) => effScope === 'all' || c.memberId === me);
  const openCount = overdue.length + todayList.length;
  const total = openCount + doneToday.length;
  const progress = total === 0 ? 1 : doneToday.length / total;

  const myStreak = streak(state.completions, d.today, effScope === 'me' ? me ?? undefined : undefined);

  // Verdeling afgelopen 7 dagen (gewogen naar moeite)
  const split = useMemo(() => {
    const from = addDays(d.today, -6);
    const pts = new Map<string, number>();
    for (const c of state.completions) {
      if (c.kind !== 'done' || !c.memberId || c.doneDate < from) continue;
      const effort = d.viewsById.get(c.taskId)?.task.effort ?? 2;
      pts.set(c.memberId, (pts.get(c.memberId) ?? 0) + effort);
    }
    const sum = [...pts.values()].reduce((a, b) => a + b, 0);
    return { sum, rows: d.members.map((m) => ({ m, v: pts.get(m.id) ?? 0 })) };
  }, [state.completions, d]);

  const needInstall = isIOS() && !isStandalone();
  const needPush = !needInstall && pushSupported() && permission() === 'default';
  const showBanner = !bannerHidden && (needInstall || needPush);

  const headline =
    total === 0
      ? 'Niks gepland vandaag'
      : openCount === 0
        ? 'Alles gedaan voor vandaag'
        : `Nog ${openCount} ${openCount === 1 ? 'klusje' : 'klusjes'}`;
  const sub =
    total === 0
      ? tomorrow.length
        ? `Morgen staan er ${tomorrow.length} op de planning.`
        : 'Geniet ervan.'
      : openCount === 0
        ? `${doneToday.length} afgevinkt — top!`
        : overdue.length
          ? `${overdue.length} daarvan ${overdue.length === 1 ? 'is' : 'zijn'} over tijd`
          : doneToday.length
            ? `${doneToday.length} al gedaan`
            : 'Je kunt het!';

  const section = (title: string, items: TaskView[], tone?: 'bad') =>
    items.length > 0 && (
      <section className="section">
        <div className="section-head">
          <h2 className={`section-title ${tone ?? ''}`}>
            {title} <span className="count">{items.length}</span>
          </h2>
        </div>
        <div className="stack">
          <AnimatePresence initial={false}>
            {items.map((v) => (
              <motion.div key={v.task.id} layout {...listAnim} transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
                <TaskRow v={v} d={d} me={me} onOpen={() => openTask(v.task.id)} onComplete={() => complete(v)} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </section>
    );

  return (
    <div className="screen">
      <LargeHeader
        eyebrow={longDate(d.today)}
        title={`${greeting()}${meMember ? `, ${meMember.name}` : ''}`}
        actions={
          <>
            <button className="icon-btn" aria-label="Klus toevoegen" onClick={() => editTask(null)}>
              <Plus size={20} strokeWidth={2.4} />
            </button>
            <button aria-label="Instellingen" onClick={() => openSettings()} style={{ borderRadius: 99 }}>
              <Avatar member={meMember} size={38} />
            </button>
          </>
        }
      />

      <div className="card hero">
        <div className="hero-top">
          <ProgressRing value={progress} size={76} stroke={9} color={meMember && effScope === 'me' ? meMember.color : 'var(--accent)'}>
            {total === 0 || openCount === 0 ? (
              <span style={{ color: 'var(--accent)' }}>{total === 0 ? <Sun size={28} /> : <PartyPopper size={28} />}</span>
            ) : (
              <span>
                <b>{doneToday.length}</b>
                <small>van {total}</small>
              </span>
            )}
          </ProgressRing>
          <div className="hero-text">
            <div className="hero-big">{headline}</div>
            <div className="hero-sub">{sub}</div>
            {myStreak.current > 1 && (
              <div className="hero-pills" style={{ marginTop: 8 }}>
                <span className="pill">
                  <Flame size={14} strokeWidth={2.4} color="var(--warn)" /> {myStreak.current} dagen op rij
                </span>
              </div>
            )}
          </div>
        </div>
        {multi && split.sum > 0 && (
          <button className="hero-split" onClick={() => setTab('insights')} aria-label="Verdeling deze week, naar Inzicht">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b style={{ fontSize: 13.5 }}>Verdeling deze week</b>
              <span className="muted tiny">naar moeite ›</span>
            </div>
            <div className="split-bar" role="img" aria-label={split.rows.map((r) => `${r.m.name} ${r.v} punten`).join(', ')}>
              {split.rows
                .filter((r) => r.v > 0)
                .map((r) => (
                  <span key={r.m.id} style={{ flexGrow: r.v, background: r.m.color }} />
                ))}
            </div>
            <div className="split-legend">
              {split.rows.map((r) => (
                <span key={r.m.id}>
                  <i style={{ background: r.m.color }} />
                  {r.m.name} <b>{Math.round((r.v / split.sum) * 100)}%</b>
                </span>
              ))}
            </div>
          </button>
        )}
      </div>

      {showBanner && (
        <div className="banner compact">
          <div className="b-icon">{needInstall ? <Share size={17} /> : <BellRing size={17} />}</div>
          <div className="grow">
            <b>{needInstall ? 'Zet Thuis op je beginscherm' : 'Zet meldingen aan'}</b>
            <span>{needInstall ? 'Deel ↑ › Zet op beginscherm' : 'Een seintje als er iets moet gebeuren'}</span>
          </div>
          {needPush ? (
            <button className="btn small primary" onClick={() => openSettings('notifications')}>
              Aan
            </button>
          ) : (
            <button
              className="icon-btn plain"
              aria-label="Verbergen"
              onClick={() => {
                setBannerHidden(true);
                save('thuis.bannerHidden', true);
              }}
            >
              <svg width="14" height="14" viewBox="0 0 14 14">
                <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
      )}

      {multi && (
        <div className="mt-12">
          <Segmented
            value={scope}
            onChange={setScopeSaved}
            options={[
              { value: 'me', label: 'Voor mij' },
              { value: 'all', label: 'Iedereen' },
            ]}
          />
        </div>
      )}

      {missed.length > 0 && (
        <div className="stack mt-16">
          {missed.map((v) => (
            <MissedRow
              key={v.task.id}
              v={v}
              onDone={() => complete(v, { dueDate: v.st.missed, doneDate: v.st.missed! })}
              onDismiss={() => {
                const next = [...dismissed, `${v.task.id}:${v.st.missed}`].slice(-50);
                setDismissed(next);
                save('thuis.dismissedMissed', next);
              }}
            />
          ))}
        </div>
      )}

      {section('Te laat', overdue, 'bad')}
      {section('Vandaag', todayList)}

      {openCount === 0 && d.views.length > 0 && (
        <motion.div className="empty" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}>
          <div className="e-art">
            <PartyPopper size={38} strokeWidth={1.8} />
          </div>
          <h3>{doneToday.length ? 'Klaar voor vandaag!' : 'Een rustige dag'}</h3>
          <p>{tomorrow.length ? `Morgen: ${tomorrow.map((v) => v.task.title).slice(0, 2).join(', ')}${tomorrow.length > 2 ? '…' : ''}` : 'Niks dringends op de planning.'}</p>
        </motion.div>
      )}

      {d.views.length === 0 && (
        <div className="empty">
          <div className="e-art">
            <Plus size={36} />
          </div>
          <h3>Nog geen klusjes</h3>
          <p>Voeg je eerste terugkerende klus toe.</p>
          <button className="btn primary mt-16" onClick={() => editTask(null)}>
            Klus toevoegen
          </button>
        </div>
      )}

      {section('Morgen', tomorrow)}
      {section('Later deze week', week)}

      {doneToday.length > 0 && (
        <section className="section">
          <button className="more-toggle" onClick={() => setShowDone((s) => !s)} aria-expanded={showDone}>
            Vandaag gedaan ({doneToday.length})
            <motion.span animate={{ rotate: showDone ? 180 : 0 }} style={{ display: 'grid' }}>
              <ChevronDown size={16} />
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {showDone && (
              <motion.div className="stack" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                {[...doneToday].reverse().map((c) => {
                  const v = d.viewsById.get(c.taskId);
                  if (!v) return null;
                  return <TaskRow key={c.id} v={v} d={d} me={me} completion={c} onOpen={() => openTask(v.task.id)} onUndo={() => undoCompletion(c.id)} />;
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}
    </div>
  );
}

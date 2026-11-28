import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BellRing, ChevronDown, Flame, HeartHandshake, Plus, Share, PartyPopper, Sun } from 'lucide-react';
import { useApp } from '../lib/ctx.ts';
import { cycleOf, greeting, isMine, sortByDue, streak, type TaskView } from '../lib/derive.ts';
import { LargeHeader, ProgressRing, Segmented, Avatar } from '../components/ui.tsx';
import { TaskRow, MissedRow } from '../components/TaskRow.tsx';
import { longDate } from '../../shared/describe.ts';
import { addDays, diffDays, mondayOf } from '../../shared/dates.ts';
import { plannedBetween } from '../../shared/schedule.ts';
import { load, save } from '../lib/storage.ts';
import { isIOS, isStandalone, permission, pushSupported } from '../lib/push.ts';
import { undoCompletion } from '../lib/store.ts';
import { haptic } from '../lib/haptics.ts';

type Scope = 'me' | 'all';

/** Zoveel aankomende klusjes staan er direct; de rest achter "Alles tonen". */
const UPCOMING_LIMIT = 6;

const listAnim = {
  initial: { opacity: 0, y: 8, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, height: 0, marginTop: 0, scale: 0.96, transition: { duration: 0.28 } },
};

export function TodayScreen() {
  const { d, me, state, openTask, complete, editTask, openSettings, setTab } = useApp();
  const [scope, setScope] = useState<Scope>(() => load<Scope>('thuis.scope', 'all'));
  const [showDone, setShowDone] = useState(false);
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);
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

  const { overdue, todayList, tomorrow, upcoming, missed } = useMemo(() => {
    const vs = d.views.filter(inScope).sort(sortByDue);
    return {
      overdue: vs.filter((v) => v.st.daysUntil < 0),
      todayList: vs.filter((v) => v.st.daysUntil === 0),
      tomorrow: vs.filter((v) => v.st.daysUntil === 1),
      upcoming: vs.filter((v) => v.st.daysUntil >= 1),
      missed: vs.filter((v) => v.st.missed && diffDays(v.st.missed, d.today) <= 3 && !dismissed.includes(`${v.task.id}:${v.st.missed}`)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, effScope, me, dismissed]);

  const doneToday = d.doneToday.filter((c) => effScope === 'all' || c.memberId === me);
  const openCount = overdue.length + todayList.length;
  const total = openCount + doneToday.length;
  const progress = total === 0 ? 1 : doneToday.length / total;

  // Samen: de reeks en de week zijn van het hele huishouden, niet per persoon.
  const together = streak(state.completions, d.today);

  const week7 = useMemo(() => {
    const monday = mondayOf(d.today);
    const sunday = addDays(monday, 6);
    const done = state.completions.filter((c) => c.kind === 'done' && c.doneDate >= monday && c.doneDate <= d.today).length;
    const left = d.views.reduce((n, v) => n + plannedBetween(v.task, state.completions, d.today, d.today, sunday).length, 0);
    return { done, left, progress: done + left === 0 ? 0 : done / (done + left) };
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

  const section = (title: string, items: TaskView[], tone?: 'bad', withCycle = false, total = items.length) =>
    items.length > 0 && (
      <section className="section">
        <div className="section-head">
          <h2 className={`section-title ${tone ?? ''}`}>
            {title} <span className="count">{total}</span>
          </h2>
        </div>
        <div className="stack">
          <AnimatePresence initial={false}>
            {items.map((v) => (
              <motion.div key={v.task.id} layout {...listAnim} transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
                <TaskRow
                  v={v}
                  d={d}
                  me={me}
                  onOpen={() => openTask(v.task.id)}
                  onComplete={() => complete(v)}
                  cycle={withCycle ? cycleOf(v, d.today) : undefined}
                />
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
          </div>
        </div>
        {week7.done + week7.left > 0 && (
          <button className="hero-split" onClick={() => setTab('insights')} aria-label="Samen deze week, naar Inzicht">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                <HeartHandshake size={15} strokeWidth={2.3} color="var(--accent)" /> Samen deze week
              </b>
              {together.current > 1 && (
                <span className="pill" style={{ padding: '2px 8px 2px 6px', fontSize: 12 }}>
                  <Flame size={13} strokeWidth={2.4} color="var(--warn)" /> {together.current} dagen op rij
                </span>
              )}
            </div>
            <div className="fresh-track" style={{ height: 8, marginTop: 10 }} role="img" aria-label={`${week7.done} gedaan, nog ${week7.left} te gaan deze week`}>
              <span style={{ width: `${Math.max(3, week7.progress * 100)}%`, background: 'var(--accent)', transition: 'width .6s var(--spring)' }} />
            </div>
            <div className="split-legend">
              <span>
                <b>{week7.done}</b> gedaan
              </span>
              <span>{week7.left === 0 ? 'Week rond! 🎉' : <>nog <b>{week7.left}</b> te gaan</>}</span>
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

      {section('Binnenkort', showAllUpcoming ? upcoming : upcoming.slice(0, UPCOMING_LIMIT), undefined, true, upcoming.length)}
      {upcoming.length > UPCOMING_LIMIT && (
        <button className="more-toggle" onClick={() => setShowAllUpcoming((s) => !s)} aria-expanded={showAllUpcoming}>
          {showAllUpcoming ? 'Minder tonen' : `Alles tonen (${upcoming.length})`}
          <motion.span animate={{ rotate: showAllUpcoming ? 180 : 0 }} style={{ display: 'grid' }}>
            <ChevronDown size={16} />
          </motion.span>
        </button>
      )}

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

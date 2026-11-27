import { useState } from 'react';
import { motion, useMotionValue, useTransform, animate } from 'motion/react';
import { CalendarClock, Check, Repeat2, Users } from 'lucide-react';
import { IconTile } from './Icon.tsx';
import { Avatar, AvatarStack, CheckButton, CycleBar, FreshBar } from './ui.tsx';
import type { Cycle, Derived, TaskView } from '../lib/derive.ts';
import { dueLabel, shortDate } from '../../shared/describe.ts';
import type { Completion } from '../../shared/types.ts';
import { approxIntervalDays } from '../../shared/schedule.ts';

export function DueChip({ v, today }: { v: TaskView; today: string }) {
  const { st } = v;
  const cls = st.daysUntil < 0 ? 'overdue' : st.daysUntil === 0 ? 'today' : st.status === 'soon' ? 'soon' : '';
  return (
    <span className={`due-chip ${cls}`}>
      {v.task.schedule.kind === 'fixed' && <CalendarClock size={12} strokeWidth={2.6} />}
      {st.neverDone && st.daysUntil <= 0 ? 'Nu' : dueLabel(st.daysUntil, st.dueDate, today)}
    </span>
  );
}

export function TaskRow({
  v,
  d,
  me,
  onOpen,
  onComplete,
  completion,
  onUndo,
  showFresh = true,
  cycle,
}: {
  v: TaskView;
  d: Derived;
  me: string | null;
  onOpen: () => void;
  onComplete?: () => void;
  completion?: Completion;
  onUndo?: () => void;
  showFresh?: boolean;
  /** Toon een volloopbalk (laatste keer → volgende keer) in plaats van de versheidsbalk. */
  cycle?: Cycle | null;
}) {
  const x = useMotionValue(0);
  const bgOpacity = useTransform(x, [0, 40, 100], [0, 0.6, 1]);
  const iconScale = useTransform(x, [0, 60, 100], [0.6, 0.9, 1.15]);
  const [justDone, setJustDone] = useState(false);
  const done = !!completion || justDone;
  const meMember = me ? d.membersById.get(me) : undefined;
  const checkColor = completion?.memberId ? d.membersById.get(completion.memberId)?.color ?? 'var(--accent)' : meMember?.color ?? 'var(--accent)';

  const assignees = v.st.assigneeIds.map((id) => d.membersById.get(id));
  const isRotate = v.task.assignment.mode === 'rotate';

  const fire = () => {
    if (!onComplete || done) return;
    setJustDone(true);
    setTimeout(onComplete, 380);
  };

  return (
    <div className="task-swipe">
      {onComplete && !done && (
        <motion.div className="task-swipe-bg" style={{ opacity: bgOpacity, background: checkColor }}>
          <motion.span style={{ scale: iconScale, display: 'grid' }}>
            <Check size={22} strokeWidth={3} />
          </motion.span>
          Gedaan
        </motion.div>
      )}
      <motion.div
        className={`task-row ${done ? 'done' : ''}`}
        style={{ x }}
        drag={onComplete && !done ? 'x' : false}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0, right: 0.55 }}
        onDragEnd={(_, info) => {
          if (info.offset.x > 90) {
            animate(x, 420, { duration: 0.25 });
            setJustDone(true);
            setTimeout(onComplete!, 200);
          }
        }}
        onClick={onOpen}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && onOpen()}
      >
        <IconTile name={v.task.icon} color={v.color} size={42} />
        <div className="main">
          <div className="task-title">{v.task.title}</div>
          <div className="task-meta">
            {completion ? (
              <>
                <Avatar member={completion.memberId ? d.membersById.get(completion.memberId) : undefined} size={18} />
                <span className="trunc">
                  {completion.memberId ? d.membersById.get(completion.memberId)?.name : 'Iemand'} · {v.areaLabel}
                </span>
              </>
            ) : (
              <>
                <DueChip v={v} today={d.today} />
                <span className="trunc">{v.areaLabel}</span>
                {assignees.length > 0 && (
                  <>
                    <span className="dot" />
                    {isRotate && <Repeat2 size={13} strokeWidth={2.4} style={{ flex: 'none' }} aria-label="Om de beurt" />}
                    <AvatarStack members={assignees} size={18} />
                  </>
                )}
                {assignees.length === 0 && d.members.length > 1 && (
                  <>
                    <span className="dot" />
                    <Users size={13} strokeWidth={2.4} style={{ flex: 'none' }} aria-label="Iedereen" />
                  </>
                )}
              </>
            )}
          </div>
          {cycle !== undefined ? (
            cycle && !completion && <CycleBar c={cycle} />
          ) : showFresh && !completion && v.task.schedule.kind === 'flexible' && !v.st.neverDone && approxIntervalDays(v.task.schedule) > 2 ? (
            <FreshBar value={v.st.freshness} height={3} overdue={v.st.daysUntil < 0} />
          ) : null}
        </div>
        {onComplete || completion ? (
          <CheckButton
            checked={done}
            color={checkColor}
            onToggle={() => (completion ? onUndo?.() : fire())}
            label={done ? `${v.task.title} ongedaan maken` : `${v.task.title} afvinken`}
          />
        ) : null}
      </motion.div>
    </div>
  );
}

export function MissedRow({ v, onDone, onDismiss }: { v: TaskView; onDone: () => void; onDismiss: () => void }) {
  return (
    <div className="missed-row">
      <IconTile name={v.task.icon} color={v.color} size={34} />
      <div className="grow">
        <b>{v.task.title}</b>
        <div className="sub">Gemist op {shortDate(v.st.missed!)} · volgende keer {shortDate(v.st.dueDate)}</div>
      </div>
      <button className="btn small" style={{ background: 'var(--bg-elev)' }} onClick={onDone}>
        Toch gedaan
      </button>
      <button className="icon-btn plain" aria-label="Verbergen" onClick={onDismiss}>
        <svg width="14" height="14" viewBox="0 0 14 14">
          <path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

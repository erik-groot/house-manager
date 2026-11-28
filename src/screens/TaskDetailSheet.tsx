import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarCheck, Check, Clock, Pencil, Repeat2, RotateCcw, SkipForward, Trash2, Users } from 'lucide-react';
import { useApp } from '../lib/ctx.ts';
import { Sheet } from '../components/Sheet.tsx';
import { IconTile } from '../components/Icon.tsx';
import { Avatar, FreshBar } from '../components/ui.tsx';
import { freshWord } from '../lib/derive.ts';
import { usePersonView } from '../lib/personView.ts';
import { loadHistory, snoozeTask, undoCompletion, updateCompletion, useMergedCompletions } from '../lib/store.ts';
import { toast } from '../components/Toast.tsx';
import { addDays, diffDays } from '../../shared/dates.ts';
import { agoLabel, describeSchedule, dueLabel, kindLabel, longDate, relativeDay, shortDate } from '../../shared/describe.ts';
import { addInterval } from '../../shared/schedule.ts';

export function TaskDetailSheet({ taskId, onClose }: { taskId: string | null; onClose: () => void }) {
  const { d, me, complete, editTask } = useApp();
  const live = taskId ? d.viewsById.get(taskId) : undefined;
  // Laatste weergave vasthouden zodat de sluit-animatie niet leeg is
  const lastRef = useRef(live);
  if (live) lastRef.current = live;
  const v = live ?? lastRef.current;
  const all = useMergedCompletions();
  const [who, setWho] = useState<string | null>(me);
  const [when, setWhen] = useState(0); // dagen geleden
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [personView] = usePersonView();

  useEffect(() => {
    if (taskId) {
      setWho(me);
      setWhen(0);
      setOpenRow(null);
      loadHistory();
    }
  }, [taskId, me]);

  const history = useMemo(() => (v ? all.filter((c) => c.taskId === v.task.id).reverse() : []), [all, v]);
  const doneOnly = history.filter((c) => c.kind === 'done');

  const insight = useMemo(() => {
    if (doneOnly.length < 2) return null;
    const dates = [...doneOnly].reverse().map((c) => c.doneDate);
    let sum = 0;
    for (let i = 1; i < dates.length; i++) sum += diffDays(dates[i - 1], dates[i]);
    const avg = Math.round(sum / (dates.length - 1));
    const counts = new Map<string, number>();
    for (const c of doneOnly) if (c.memberId) counts.set(c.memberId, (counts.get(c.memberId) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return { avg, top: top ? { m: d.membersById.get(top[0]), n: top[1] } : null };
  }, [doneOnly, d.membersById]);

  if (!v) return null;

  const { task, st } = v;
  const isFixed = task.schedule.kind === 'fixed';
  const last = st.lastDone;
  const lastWho = last?.memberId ? d.membersById.get(last.memberId) : undefined;
  const assignees = st.assigneeIds.map((id) => d.membersById.get(id));
  const doneDate = addDays(d.today, -when);

  const doComplete = () => {
    complete(v, { memberId: who, doneDate: when ? doneDate : undefined });
    onClose();
  };

  const snooze = (days: number) => {
    const until = addDays(st.dueDate < d.today ? d.today : st.dueDate, days);
    snoozeTask(task.id, until);
    toast(`Uitgesteld tot ${shortDate(until)}`, { label: 'Herstel', run: () => snoozeTask(task.id, null) });
    onClose();
  };

  const skip = () => {
    complete(v, { memberId: who, kind: 'skipped' });
    onClose();
  };

  return (
    <Sheet
      open={!!live}
      onClose={onClose}
      title=""
      full
      footer={
        <button className="btn primary" onClick={doComplete}>
          <Check size={20} strokeWidth={3} />
          {isFixed && st.daysUntil > 0 ? `Afvinken voor ${shortDate(st.dueDate)}` : 'Afvinken'}
          {d.members.length > 1 && who && who !== me ? ` · ${d.membersById.get(who)?.name}` : ''}
          {when ? ` · ${when === 1 ? 'gisteren' : shortDate(doneDate)}` : ''}
        </button>
      }
      headerExtra={
        <button className="icon-btn" aria-label="Bewerken" onClick={() => editTask(task)} onPointerDown={(e) => e.stopPropagation()}>
          <Pencil size={17} strokeWidth={2.3} />
        </button>
      }
    >
      <div className="row" style={{ gap: 14, alignItems: 'center', paddingTop: 2 }}>
        <IconTile name={task.icon} color={v.color} size={60} />
        <div className="grow">
          <div style={{ fontFamily: 'var(--font-round)', fontWeight: 800, fontSize: 24, letterSpacing: '-0.02em', lineHeight: 1.15 }}>{task.title}</div>
          <div className="muted" style={{ fontSize: 14.5, marginTop: 3 }}>
            {v.areaLabel} · {describeSchedule(task.schedule)}
          </div>
        </div>
      </div>

      <div className="chips mt-12">
        <span className="pill">
          {isFixed ? <CalendarCheck size={13} strokeWidth={2.4} /> : <RotateCcw size={13} strokeWidth={2.4} />}
          {kindLabel(task.schedule)}
        </span>
        <span className="pill">
          {task.assignment.mode === 'rotate' ? <Repeat2 size={13} /> : <Users size={13} />}
          {assignees.length ? (task.assignment.mode === 'rotate' ? `Om de beurt · nu ${assignees[0]?.name}` : assignees.map((a) => a?.name).join(', ')) : 'Iedereen'}
        </span>
        <span className="pill">{['', 'Klein klusje', 'Gemiddeld', 'Flinke klus'][task.effort]}</span>
      </div>

      <div className="card detail-status mt-16" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <div className="muted tiny" style={{ fontWeight: 650, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {isFixed ? 'Volgende keer' : 'Moet weer'}
            </div>
            <div className="big" style={{ color: st.daysUntil < 0 ? 'var(--bad)' : undefined }}>
              {st.neverDone ? 'Nog nooit gedaan' : st.daysUntil < 0 ? dueLabel(st.daysUntil, st.dueDate, d.today) : relativeDay(st.dueDate, d.today)}
            </div>
            <div className="muted tiny">{longDate(st.dueDate)}</div>
          </div>
        </div>
        {!isFixed && !st.neverDone && (
          <>
            <FreshBar value={st.freshness} height={8} overdue={st.daysUntil < 0} />
            <div className="muted tiny">{freshWord(st.freshness, st.daysUntil < 0)}</div>
          </>
        )}
        <div className="muted" style={{ fontSize: 14, display: 'flex', gap: 6, alignItems: 'center' }}>
          <Clock size={14} />
          {last ? (
            <>
              Laatst gedaan {agoLabel(last.doneDate, d.today)}
              {lastWho ? ` door ${lastWho.name}` : ''}
            </>
          ) : (
            'Nog geen historie'
          )}
        </div>
        {task.snoozedUntil && task.snoozedUntil >= d.today && (
          <div className="row" style={{ fontSize: 14 }}>
            <span className="muted grow">Uitgesteld tot {shortDate(task.snoozedUntil)}</span>
            <button className="link-btn" onClick={() => snoozeTask(task.id, null)}>
              Herstel
            </button>
          </div>
        )}
        {!isFixed && (
          <div className="muted tiny">
            Afvinken {when ? shortDate(doneDate) : 'vandaag'} → volgende keer {shortDate(addInterval(doneDate, task.schedule.every, task.schedule.unit))}
          </div>
        )}
      </div>

      {st.missed && (
        <div className="missed-row mt-12">
          <div className="grow">
            <b>Gemist op {shortDate(st.missed)}</b>
            <div className="sub">Toch gedaan? Dan tellen we hem mee.</div>
          </div>
          <button
            className="btn small"
            style={{ background: 'var(--bg-elev)' }}
            onClick={() => {
              complete(v, { memberId: who, dueDate: st.missed, doneDate: st.missed! });
              onClose();
            }}
          >
            Toch gedaan
          </button>
        </div>
      )}

      {d.members.length > 1 && (
        <>
          <div className="field-label">Wie deed het?</div>
          <div className="chips">
            {d.members.map((m) => (
              <button key={m.id} className={`chip ${who === m.id ? 'selected' : ''}`} onClick={() => setWho(m.id)}>
                <Avatar member={m} size={22} /> {m.name}
              </button>
            ))}
          </div>
        </>
      )}

      {!isFixed && (
        <>
          <div className="field-label">Wanneer?</div>
          <div className="chips">
            {[0, 1, 2, 3].map((n) => (
              <button key={n} className={`chip ${when === n ? 'selected' : ''}`} onClick={() => setWhen(n)}>
                {n === 0 ? 'Vandaag' : n === 1 ? 'Gisteren' : n === 2 ? 'Eergisteren' : shortDate(addDays(d.today, -3))}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="btn-row mt-16">
        {!isFixed && (
          <>
            <button className="btn small" style={{ flex: 1 }} onClick={() => snooze(1)}>
              +1 dag
            </button>
            <button className="btn small" style={{ flex: 1 }} onClick={() => snooze(3)}>
              +3 dagen
            </button>
            <button className="btn small" style={{ flex: 1 }} onClick={() => snooze(7)}>
              +1 week
            </button>
          </>
        )}
        <button className="btn small" style={{ flex: 1 }} onClick={skip}>
          <SkipForward size={15} /> Overslaan
        </button>
      </div>

      {insight && (
        <div className="stat-grid mt-24">
          <div className="card stat-tile">
            <div className="v" style={{ fontSize: 24 }}>
              {insight.avg} {insight.avg === 1 ? 'dag' : 'dagen'}
            </div>
            <div className="l">gemiddeld tussen twee keer</div>
          </div>
          {personView && insight.top?.m ? (
            <div className="card stat-tile">
              <div className="v row" style={{ fontSize: 24, gap: 8 }}>
                <Avatar member={insight.top.m} size={28} /> {insight.top.n}×
              </div>
              <div className="l">meestal door {insight.top.m.name}</div>
            </div>
          ) : (
            <div className="card stat-tile">
              <div className="v" style={{ fontSize: 24 }}>{doneOnly.length}×</div>
              <div className="l">gedaan{d.members.length > 1 ? ' samen' : ''}</div>
            </div>
          )}
        </div>
      )}

      {task.notes && (
        <>
          <div className="field-label">Notities</div>
          <div className="card card-pad" style={{ whiteSpace: 'pre-wrap', fontSize: 15 }}>
            {task.notes}
          </div>
        </>
      )}

      <div className="field-label">
        Historie <span className="hint">{history.length ? `${doneOnly.length}× gedaan` : ''}</span>
      </div>
      {history.length === 0 ? (
        <div className="card card-pad muted center" style={{ fontSize: 15 }}>
          Nog niet afgevinkt.
        </div>
      ) : (
        <div className="list-card">
          {history.slice(0, 20).map((c) => {
            const m = c.memberId ? d.membersById.get(c.memberId) : undefined;
            const isOpen = openRow === c.id;
            return (
              <div key={c.id}>
                <button className="history-row" onClick={() => setOpenRow(isOpen ? null : c.id)}>
                  <Avatar member={m} size={30} />
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>
                      {c.kind === 'skipped' ? 'Overgeslagen' : m?.name ?? 'Iemand'}
                    </div>
                    <div className="s">
                      {longDate(c.doneDate)}
                      {c.dueDate && c.dueDate !== c.doneDate ? ` · voor ${shortDate(c.dueDate)}` : ''}
                    </div>
                  </div>
                  <span className="muted tiny">{agoLabel(c.doneDate, d.today)}</span>
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
                      <div style={{ padding: '0 14px 12px' }}>
                        {d.members.length > 1 && c.kind === 'done' && (
                          <div className="chips">
                            {d.members.map((mm) => (
                              <button
                                key={mm.id}
                                className={`chip ${c.memberId === mm.id ? 'selected' : ''}`}
                                onClick={() => {
                                  updateCompletion(c.id, { memberId: mm.id });
                                  toast(`Op naam van ${mm.name} gezet`);
                                }}
                              >
                                <Avatar member={mm} size={20} /> {mm.name}
                              </button>
                            ))}
                          </div>
                        )}
                        <button
                          className="btn small danger mt-8"
                          onClick={() => {
                            undoCompletion(c.id);
                            setOpenRow(null);
                            toast('Verwijderd uit de historie', undefined, 'none');
                          }}
                        >
                          <Trash2 size={15} /> Verwijderen
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}
    </Sheet>
  );
}

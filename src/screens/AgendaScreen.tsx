import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, CircleAlert } from 'lucide-react';
import { useApp } from '../lib/ctx.ts';
import { loadHistory, useStore } from '../lib/store.ts';
import { LargeHeader, Avatar } from '../components/ui.tsx';
import { PersonToggle } from '../components/PersonToggle.tsx';
import { usePersonView } from '../lib/personView.ts';
import { IconTile } from '../components/Icon.tsx';
import { addDays, daysInMonth, fromParts, mondayOf, parts, type DateStr } from '../../shared/dates.ts';
import { longDate, monthTitle, relativeDay, timeOfDay, WEEKDAYS_SHORT } from '../../shared/describe.ts';
import { occurrencesBetween, plannedBetween } from '../../shared/schedule.ts';
import type { Completion } from '../../shared/types.ts';

interface DayInfo {
  done: Completion[];
  planned: string[]; // task ids
  missed: string[]; // task ids
}

export function AgendaScreen() {
  const { d, state, openTask } = useApp();
  const { history } = useStore();
  const [month, setMonth] = useState(() => d.today.slice(0, 7));
  const [selected, setSelected] = useState<DateStr>(d.today);
  const [dir, setDir] = useState(0);
  const [personView] = usePersonView();
  const byPerson = personView && d.members.length > 1;

  useEffect(() => {
    loadHistory();
  }, []);

  const completions = useMemo(() => {
    const byId = new Map<string, Completion>();
    for (const c of history ?? []) byId.set(c.id, c);
    for (const c of state.completions) byId.set(c.id, c);
    return [...byId.values()];
  }, [history, state.completions]);

  const [y, m] = month.split('-').map(Number);
  const first = fromParts(y, m - 1, 1);
  const last = fromParts(y, m - 1, daysInMonth(y, m - 1));
  const gridStart = mondayOf(first);
  const gridEnd = addDays(mondayOf(last), 6);

  const days = useMemo(() => {
    const map = new Map<DateStr, DayInfo>();
    const get = (k: DateStr) => {
      let v = map.get(k);
      if (!v) map.set(k, (v = { done: [], planned: [], missed: [] }));
      return v;
    };
    for (const c of completions) {
      if (c.kind === 'done' && c.doneDate >= gridStart && c.doneDate <= gridEnd) get(c.doneDate).done.push(c);
    }
    const yesterday = addDays(d.today, -1);
    for (const v of d.views) {
      for (const day of plannedBetween(v.task, completions, d.today, gridStart, gridEnd)) get(day).planned.push(v.task.id);
      if (v.task.schedule.kind === 'fixed') {
        const from = [gridStart, v.task.createdAt.slice(0, 10)].sort()[1];
        const to = gridEnd < yesterday ? gridEnd : yesterday;
        const handled = new Set(completions.filter((c) => c.taskId === v.task.id && c.dueDate).map((c) => c.dueDate));
        for (const day of occurrencesBetween(v.task.schedule, from, to)) if (!handled.has(day)) get(day).missed.push(v.task.id);
      }
    }
    for (const info of map.values()) info.done.sort((a, b) => (a.doneAt < b.doneAt ? -1 : 1));
    return map;
  }, [completions, d, gridStart, gridEnd]);

  const cells: DateStr[] = [];
  for (let day = gridStart; day <= gridEnd; day = addDays(day, 1)) cells.push(day);

  const monthDone = completions.filter((c) => c.kind === 'done' && c.doneDate.startsWith(month));
  const perMember = d.members.map((mem) => ({ mem, n: monthDone.filter((c) => c.memberId === mem.id).length }));

  const shift = (delta: number) => {
    const p = parts(first);
    const total = p.y * 12 + p.m + delta;
    const nm = `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
    setDir(delta);
    setMonth(nm);
    setSelected(nm === d.today.slice(0, 7) ? d.today : `${nm}-01`);
  };

  const info = days.get(selected) ?? { done: [], planned: [], missed: [] };
  const isPast = selected < d.today;

  return (
    <div className="screen">
      <LargeHeader eyebrow="Wat wanneer gedaan is" title="Agenda" actions={d.members.length > 1 ? <PersonToggle /> : undefined} />

      <div className="card cal">
        <div className="cal-head">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label="Vorige maand">
            <ChevronLeft size={20} />
          </button>
          <h3>{monthTitle(y, m - 1)}</h3>
          <button className="icon-btn" onClick={() => shift(1)} aria-label="Volgende maand">
            <ChevronRight size={20} />
          </button>
        </div>
        <div className="cal-grid">
          {[1, 2, 3, 4, 5, 6, 7].map((wd) => (
            <div className="cal-dow" key={wd}>
              {WEEKDAYS_SHORT[wd]}
            </div>
          ))}
        </div>
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={month}
            className="cal-grid"
            initial={{ opacity: 0, x: dir * 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -30 }}
            transition={{ duration: 0.22 }}
          >
            {cells.map((day) => {
              const di = days.get(day);
              const other = !day.startsWith(month);
              const past = day < d.today;
              const doneDots = (di?.done ?? []).slice(0, 4);
              const plannedN = Math.min(3, di?.planned.length ?? 0);
              return (
                <button
                  key={day}
                  className={`cal-day ${other ? 'other' : ''} ${day === d.today ? 'today' : ''} ${day === selected ? 'selected' : ''}`}
                  onClick={() => setSelected(day)}
                  aria-label={`${longDate(day)}: ${di?.done.length ?? 0} gedaan${di?.planned.length ? `, ${di.planned.length} gepland` : ''}${di?.missed.length ? `, ${di.missed.length} gemist` : ''}`}
                >
                  <span className="n">{parts(day).d}</span>
                  <span className="cal-dots">
                    {doneDots.map((c) => (
                      <i
                        key={c.id}
                        style={{ background: byPerson ? (c.memberId ? d.membersById.get(c.memberId)?.color : 'var(--text-3)') : 'var(--accent)' }}
                      />
                    ))}
                    {!past && Array.from({ length: Math.max(0, plannedN - doneDots.length) }, (_, i) => <i key={`p${i}`} className="planned" />)}
                    {past && (di?.missed.length ?? 0) > 0 && <i className="missed" />}
                  </span>
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>
        <div className="cal-legend">
          {byPerson ? (
            d.members.map((mem) => (
              <span key={mem.id}>
                <i style={{ background: mem.color }} />
                {mem.name}
              </span>
            ))
          ) : (
            <span>
              <i style={{ background: 'var(--accent)' }} />
              Gedaan
            </span>
          )}
          <span>
            <i style={{ boxShadow: 'inset 0 0 0 1.5px var(--text-3)' }} />
            Gepland
          </span>
          <span>
            <i style={{ background: 'var(--bad)', width: 9, height: 3 }} />
            Gemist
          </span>
        </div>
      </div>

      <div className="split-legend" style={{ margin: '10px 6px 0' }}>
        <span>
          <b>{monthDone.length}</b> gedaan in {monthTitle(y, m - 1).split(' ')[0]}
        </span>
        {byPerson &&
          perMember.map(({ mem, n }) => (
            <span key={mem.id}>
              <i style={{ background: mem.color }} />
              {mem.name} <b>{n}</b>
            </span>
          ))}
      </div>

      <section className="section">
        <div className="section-head">
          <h2 className="section-title" style={{ textTransform: 'none' }}>
            {relativeDay(selected, d.today) === longDate(selected) ? longDate(selected) : `${relativeDay(selected, d.today)}`}
          </h2>
          <span className="muted tiny">{longDate(selected)}</span>
        </div>

        {info.done.length + info.planned.length + info.missed.length === 0 ? (
          <div className="card card-pad muted center" style={{ fontSize: 15 }}>
            {isPast ? 'Niets gelogd op deze dag.' : 'Niets gepland.'}
          </div>
        ) : (
          <div className="list-card">
            {info.done.map((c) => {
              const v = d.viewsById.get(c.taskId);
              const t = v?.task ?? state.tasks.find((x) => x.id === c.taskId);
              const who = c.memberId ? d.membersById.get(c.memberId) : undefined;
              return (
                <button key={c.id} className="day-item" onClick={() => t && openTask(t.id)}>
                  <IconTile name={t?.icon ?? 'sparkles'} color={v?.color ?? '#7A8794'} size={36} />
                  <div className="grow">
                    <div className="t">{t?.title ?? 'Verwijderde klus'}</div>
                    <div className="s">{byPerson ? `${who?.name ?? 'Iemand'} · ${v?.areaLabel ?? ''}` : v?.areaLabel ?? ''}</div>
                  </div>
                  <span className="time">{timeOfDay(c.doneAt, d.tz)}</span>
                  {byPerson && <Avatar member={who} size={26} />}
                </button>
              );
            })}
            {info.missed.map((id) => {
              const v = d.viewsById.get(id);
              if (!v) return null;
              return (
                <button key={`m${id}`} className="day-item" onClick={() => openTask(id)}>
                  <IconTile name={v.task.icon} color={v.color} size={36} />
                  <div className="grow">
                    <div className="t">{v.task.title}</div>
                    <div className="s" style={{ color: 'var(--bad)', display: 'flex', gap: 4, alignItems: 'center' }}>
                      <CircleAlert size={13} /> Gemist
                    </div>
                  </div>
                </button>
              );
            })}
            {!isPast &&
              info.planned.map((id) => {
                const v = d.viewsById.get(id);
                if (!v) return null;
                const who = v.st.assigneeIds.map((a) => d.membersById.get(a));
                return (
                  <button key={`p${id}`} className="day-item" onClick={() => openTask(id)}>
                    <IconTile name={v.task.icon} color={v.color} size={36} />
                    <div className="grow">
                      <div className="t">{v.task.title}</div>
                      <div className="s">
                        Gepland · {v.areaLabel}
                        {who.length ? ` · ${who.map((w) => w?.name).join(', ')}` : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
          </div>
        )}
      </section>
    </div>
  );
}

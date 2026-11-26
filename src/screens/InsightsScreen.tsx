import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDownRight, ArrowUpRight, Flame, HeartHandshake, Trophy } from 'lucide-react';
import { useApp } from '../lib/ctx.ts';
import { loadHistory, useMergedCompletions } from '../lib/store.ts';
import { streak } from '../lib/derive.ts';
import { usePersonView } from '../lib/personView.ts';
import { LargeHeader, Segmented, Avatar } from '../components/ui.tsx';
import { PersonToggle } from '../components/PersonToggle.tsx';
import { ShareBar, StackedColumns, type Bucket } from '../components/charts.tsx';
import { IconTile } from '../components/Icon.tsx';
import { addDays, addMonths, isoWeekday, parts } from '../../shared/dates.ts';
import { MONTHS_SHORT, WEEKDAYS_SHORT, shortDate, MONTHS_LONG } from '../../shared/describe.ts';
import { occurrencesBetween } from '../../shared/schedule.ts';
import type { Completion, Member } from '../../shared/types.ts';
import { load, save } from '../lib/storage.ts';

type Period = 'week' | 'month' | 'year';
type Measure = 'points' | 'count';

/** De hele familie als één reeks, voor de standaard (samen-)weergave. */
const TOGETHER: Member = {
  id: '__samen',
  name: 'Samen',
  color: 'var(--accent)',
  emoji: '',
  role: 'adult',
  digest: 'off',
  digestTime: '08:00',
  digestWeekday: 7,
  sort: 0,
};

export function InsightsScreen() {
  const { d, state, openTask } = useApp();
  const merged = useMergedCompletions();
  const [period, setPeriod] = useState<Period>(() => load<Period>('thuis.period', 'month'));
  const [measure, setMeasure] = useState<Measure>('points');
  const [personView] = usePersonView();
  const byPerson = personView && d.members.length > 1;

  useEffect(() => {
    loadHistory();
  }, []);

  const all = useMemo(() => merged.filter((c) => c.kind === 'done'), [merged]);
  const effortOf = (taskId: string) => state.tasks.find((t) => t.id === taskId)?.effort ?? 2;
  const weight = (c: Completion) => (byPerson && measure === 'points' ? effortOf(c.taskId) : 1);

  const range = useMemo(() => {
    const to = d.today;
    if (period === 'week') return { from: addDays(to, -6), to, prevFrom: addDays(to, -13), prevTo: addDays(to, -7), label: '7 dagen' };
    if (period === 'month') return { from: addDays(to, -29), to, prevFrom: addDays(to, -59), prevTo: addDays(to, -30), label: '30 dagen' };
    const from = addMonths(`${to.slice(0, 7)}-01`, -11);
    return { from, to, prevFrom: addMonths(from, -12), prevTo: addDays(from, -1), label: '12 maanden' };
  }, [period, d.today]);

  const inRange = all.filter((c) => c.doneDate >= range.from && c.doneDate <= range.to);
  const inPrev = all.filter((c) => c.doneDate >= range.prevFrom && c.doneDate <= range.prevTo);
  const delta = inPrev.length ? Math.round(((inRange.length - inPrev.length) / inPrev.length) * 100) : null;
  const daysInRange = Math.max(1, Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86_400_000) + 1);

  const series = byPerson ? d.members : [TOGETHER];
  const keyOf = (c: Completion) => (byPerson ? c.memberId : TOGETHER.id);

  const buckets: Bucket[] = useMemo(() => {
    const out: Bucket[] = [];
    const add = (values: Record<string, number>, c: Completion) => {
      const k = keyOf(c);
      if (k) values[k] = (values[k] ?? 0) + weight(c);
    };
    if (period === 'year') {
      for (let i = 0; i < 12; i++) {
        const start = addMonths(range.from, i);
        const key = start.slice(0, 7);
        const p = parts(start);
        const values: Record<string, number> = {};
        for (const c of inRange) if (c.doneDate.startsWith(key)) add(values, c);
        out.push({ key, label: `${MONTHS_LONG[p.m]} ${p.y}`, tick: MONTHS_SHORT[p.m].slice(0, 1).toUpperCase(), values });
      }
      return out;
    }
    const n = period === 'week' ? 7 : 30;
    for (let i = 0; i < n; i++) {
      const day = addDays(range.from, i);
      const values: Record<string, number> = {};
      for (const c of inRange) if (c.doneDate === day) add(values, c);
      const tick = period === 'week' ? WEEKDAYS_SHORT[isoWeekday(day)] : i % 5 === 4 || i === n - 1 ? String(parts(day).d) : '';
      out.push({ key: day, label: shortDate(day), tick, values });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, range, inRange, measure, byPerson]);

  // Vaste klussen op tijd
  const fixedStats = useMemo(() => {
    let planned = 0;
    let onTime = 0;
    const yesterday = addDays(d.today, -1);
    for (const t of state.tasks) {
      if (t.schedule.kind !== 'fixed' || t.archived) continue;
      const from = [range.from, t.createdAt.slice(0, 10)].sort()[1];
      const handled = new Set(all.filter((c) => c.taskId === t.id && c.dueDate).map((c) => c.dueDate));
      for (const day of occurrencesBetween(t.schedule, from, yesterday < range.to ? yesterday : range.to)) {
        planned++;
        if (handled.has(day)) onTime++;
      }
    }
    return { planned, onTime };
  }, [state.tasks, all, range, d.today]);

  const top = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of inRange) counts.set(c.taskId, (counts.get(c.taskId) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [inRange]);
  const topMax = top[0]?.[1] ?? 1;

  // Per kamer (op basis van waar de klus nu staat)
  const rooms = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of inRange) {
      const areaId = state.tasks.find((t) => t.id === c.taskId)?.areaId;
      if (areaId) counts.set(areaId, (counts.get(areaId) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([id, n]) => ({ area: d.areasById.get(id), n }))
      .filter((r) => r.area)
      .sort((a, b) => b.n - a.n)
      .slice(0, 6);
  }, [inRange, state.tasks, d.areasById]);
  const roomMax = rooms[0]?.n ?? 1;

  const together = streak(all, d.today);

  // ── Alleen in "per persoon" ──
  const share = d.members.map((m) => {
    const mine = inRange.filter((c) => c.memberId === m.id);
    const pts = mine.reduce((a, c) => a + (measure === 'points' ? effortOf(c.taskId) : 1), 0);
    return { member: m, value: pts, sub: measure === 'points' ? `${pts} pt · ${mine.length}×` : `${mine.length}×` };
  });
  const streaks = d.members.map((m) => ({ m, ...streak(all, d.today, m.id) }));
  const specialists = d.members
    .map((m) => {
      const counts = new Map<string, number>();
      for (const c of inRange) if (c.memberId === m.id) counts.set(c.taskId, (counts.get(c.taskId) ?? 0) + 1);
      const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      return best ? { m, taskId: best[0], n: best[1] } : null;
    })
    .filter(Boolean) as { m: Member; taskId: string; n: number }[];

  const reveal = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, height: 0, marginTop: 0 } };

  return (
    <div className="screen">
      <LargeHeader eyebrow={`Laatste ${range.label}`} title="Inzicht" actions={d.members.length > 1 ? <PersonToggle /> : undefined} />

      <Segmented
        value={period}
        onChange={(p) => {
          setPeriod(p);
          save('thuis.period', p);
        }}
        options={[
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Maand' },
          { value: 'year', label: 'Jaar' },
        ]}
      />

      <div className="stat-grid mt-16">
        <div className="card stat-tile">
          <div className="v">{inRange.length}</div>
          <div className="l">klusjes {d.members.length > 1 ? 'samen ' : ''}gedaan</div>
          {delta !== null && (
            <div className="d" style={{ color: delta > 0 ? 'var(--good)' : 'var(--text-2)' }}>
              {delta === 0 ? (
                'Net zoveel als de periode ervoor'
              ) : (
                <>
                  {delta > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                  {Math.abs(delta)}% vs. vorige periode
                </>
              )}
            </div>
          )}
        </div>
        <div className="card stat-tile">
          <div className="v">{(inRange.length / daysInRange).toFixed(1).replace('.', ',')}</div>
          <div className="l">gemiddeld per dag</div>
        </div>
        <div className="card stat-tile">
          <div className="v" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {together.current}
            <Flame size={22} color="var(--warn)" strokeWidth={2.4} />
          </div>
          <div className="l">
            {d.members.length > 1 ? 'dagen op rij samen bezig' : 'dagen op rij bezig'} · record {together.longest}
          </div>
        </div>
        <div className="card stat-tile">
          <div className="v">{fixedStats.planned ? `${Math.round((fixedStats.onTime / fixedStats.planned) * 100)}%` : '—'}</div>
          <div className="l">vaste klussen op tijd{fixedStats.planned ? ` (${fixedStats.onTime}/${fixedStats.planned})` : ' · nog geen data'}</div>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {byPerson && (
          <motion.div key="share" className="card chart-card mt-12" {...reveal}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3>Wie deed wat</h3>
                <div className="c-sub">{measure === 'points' ? 'Gewogen naar moeite (1–3 punten)' : 'Aantal keer afgevinkt'}</div>
              </div>
              <div style={{ width: 150 }}>
                <Segmented
                  value={measure}
                  onChange={setMeasure}
                  options={[
                    { value: 'points', label: 'Punten' },
                    { value: 'count', label: 'Aantal' },
                  ]}
                />
              </div>
            </div>
            <ShareBar rows={share} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="card chart-card mt-12">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {!byPerson && d.members.length > 1 && <HeartHandshake size={17} color="var(--accent)" />}
          Activiteit
        </h3>
        <div className="c-sub">
          {byPerson ? (measure === 'points' ? 'Punten' : 'Klusjes') + ' per persoon' : d.members.length > 1 ? 'Klusjes samen' : 'Klusjes'} per{' '}
          {period === 'year' ? 'maand' : 'dag'} · tik op een staaf
        </div>
        {inRange.length === 0 ? (
          <div className="muted center" style={{ padding: '32px 0 20px', fontSize: 15 }}>
            Nog niets afgevinkt in deze periode.
          </div>
        ) : (
          <StackedColumns buckets={buckets} members={series} unit={byPerson && measure === 'points' ? 'punten' : 'klusjes'} />
        )}
        {byPerson && (
          <div className="split-legend">
            {d.members.map((m) => (
              <span key={m.id}>
                <i style={{ background: m.color }} /> {m.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {top.length > 0 && (
        <div className="card chart-card mt-12">
          <h3>Meest gedaan</h3>
          <div className="c-sub">Aantal keer in de laatste {range.label}</div>
          <div className="mt-8">
            {top.map(([taskId, n]) => {
              const v = d.viewsById.get(taskId);
              const t = v?.task ?? state.tasks.find((x) => x.id === taskId);
              return (
                <button key={taskId} className="hbar-row" style={{ width: '100%', textAlign: 'left' }} onClick={() => t && openTask(t.id)}>
                  <span className="name">
                    <IconTile name={t?.icon ?? 'sparkles'} color={v?.color ?? '#7A8794'} size={24} iconSize={13} />
                    {t?.title ?? 'Verwijderde klus'}
                  </span>
                  <span className="val">{n}×</span>
                  <span className="track">
                    <span style={{ width: `${(n / topMax) * 100}%` }} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {rooms.length > 0 && (
        <div className="card chart-card mt-12">
          <h3>Per kamer</h3>
          <div className="c-sub">Waar het meeste werk zit</div>
          <div className="mt-8">
            {rooms.map(({ area, n }) => (
              <div key={area!.id} className="hbar-row">
                <span className="name">
                  <IconTile name={area!.icon} color={area!.color} size={24} iconSize={13} />
                  {area!.kind === 'house' ? 'Hele huis' : area!.name}
                </span>
                <span className="val">{n}×</span>
                <span className="track">
                  <span style={{ width: `${(n / roomMax) * 100}%` }} />
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <AnimatePresence initial={false}>
        {byPerson && (
          <motion.div key="streaks" className="card chart-card mt-12" {...reveal}>
            <h3>Reeksen per persoon</h3>
            <div className="c-sub">Dagen op rij dat iemand iets heeft afgevinkt</div>
            <div className="stack mt-12" style={{ gap: 4 }}>
              {streaks.map((s) => (
                <div key={s.m.id} className="row" style={{ padding: '6px 0' }}>
                  <Avatar member={s.m} size={32} />
                  <div className="grow">
                    <b style={{ fontSize: 15 }}>{s.m.name}</b>
                    <div className="muted tiny">
                      Record: {s.longest} {s.longest === 1 ? 'dag' : 'dagen'}
                    </div>
                  </div>
                  <span className="pill" style={{ fontSize: 14 }}>
                    <Flame size={15} color={s.current > 0 ? 'var(--warn)' : 'var(--text-3)'} strokeWidth={2.4} /> {s.current}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
        {byPerson && specialists.length > 0 && (
          <motion.div key="spec" className="card chart-card mt-12" {...reveal}>
            <h3 style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <Trophy size={17} color="var(--warn)" /> Specialisten
            </h3>
            <div className="c-sub">Wat ieder het vaakst deed</div>
            <div className="stack mt-12" style={{ gap: 4 }}>
              {specialists.map((s) => {
                const t = state.tasks.find((x) => x.id === s.taskId);
                return (
                  <div key={s.m.id} className="row" style={{ padding: '6px 0' }}>
                    <Avatar member={s.m} size={32} />
                    <div className="grow">
                      <b style={{ fontSize: 15 }}>{s.m.name}</b>
                      <div className="muted tiny">
                        {t?.title ?? 'Onbekend'} · {s.n}×
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {d.members.length > 1 && !byPerson && (
        <p className="muted tiny center mt-16">
          Wie wat deed staat achter <b>Per persoon</b>, rechtsboven.
        </p>
      )}
    </div>
  );
}

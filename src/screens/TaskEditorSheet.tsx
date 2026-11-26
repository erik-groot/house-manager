import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarCheck, CalendarDays, RotateCcw, Trash2 } from 'lucide-react';
import { useApp } from '../lib/ctx.ts';
import { Sheet } from '../components/Sheet.tsx';
import { Icon, IconTile } from '../components/Icon.tsx';
import { Avatar, Segmented, Stepper, Toggle } from '../components/ui.tsx';
import { archiveTask, saveTask } from '../lib/store.ts';
import { toast } from '../components/Toast.tsx';
import { uid } from '../lib/api.ts';
import { addDays, isoWeekday, parts } from '../../shared/dates.ts';
import { describeInterval, describeSchedule, shortDate, WEEKDAYS_SHORT, WEEKDAYS_LONG } from '../../shared/describe.ts';
import { addInterval, occurrencesBetween } from '../../shared/schedule.ts';
import { ICON_CHOICES, ROOM_TEMPLATES, TASK_TEMPLATES } from '../../shared/templates.ts';
import type { Effort, Reminder, Schedule, Task, Unit } from '../../shared/types.ts';

const PRESETS: { every: number; unit: Unit }[] = [
  { every: 1, unit: 'day' },
  { every: 1, unit: 'week' },
  { every: 2, unit: 'week' },
  { every: 3, unit: 'week' },
  { every: 1, unit: 'month' },
  { every: 3, unit: 'month' },
  { every: 6, unit: 'month' },
  { every: 12, unit: 'month' },
];

interface Draft {
  title: string;
  icon: string;
  areaId: string;
  kind: 'flexible' | 'fixed';
  every: number;
  unit: Unit;
  anchor: string;
  weekdays: number[];
  monthMode: 'date' | 'weekday';
  assignMode: 'anyone' | 'members' | 'rotate';
  memberIds: string[];
  reminder: Reminder;
  effort: Effort;
  notes: string;
  lastDone: number | null; // dagen geleden; null = weet ik niet
}

function fromTask(t: Task, today: string): Draft {
  const s = t.schedule;
  return {
    title: t.title,
    icon: t.icon,
    areaId: t.areaId,
    kind: s.kind,
    every: s.every,
    unit: s.unit,
    anchor: s.kind === 'fixed' ? s.anchor : today,
    weekdays: s.kind === 'fixed' && s.weekdays?.length ? s.weekdays : [isoWeekday(s.kind === 'fixed' ? s.anchor : today)],
    monthMode: s.kind === 'fixed' ? s.monthMode ?? 'date' : 'date',
    assignMode: t.assignment.mode,
    memberIds: t.assignment.memberIds,
    reminder: t.reminder,
    effort: t.effort,
    notes: t.notes,
    lastDone: null,
  };
}

function blank(areaId: string, today: string): Draft {
  return {
    title: '',
    icon: 'sparkles',
    areaId,
    kind: 'flexible',
    every: 1,
    unit: 'week',
    anchor: today,
    weekdays: [isoWeekday(today)],
    monthMode: 'date',
    assignMode: 'anyone',
    memberIds: [],
    reminder: { mode: 'digest', time: '08:00' },
    effort: 2,
    notes: '',
    lastDone: null,
  };
}

function scheduleOf(dr: Draft): Schedule {
  if (dr.kind === 'flexible') return { kind: 'flexible', every: dr.every, unit: dr.unit };
  return {
    kind: 'fixed',
    every: dr.every,
    unit: dr.unit,
    anchor: dr.anchor,
    weekdays: dr.unit === 'week' ? dr.weekdays : undefined,
    monthMode: dr.unit === 'month' ? dr.monthMode : undefined,
  };
}

export function TaskEditorSheet({ target, onClose }: { target: { task: Task | null; areaId?: string } | null; onClose: () => void }) {
  const { d, state } = useApp();
  const [dr, setDr] = useState<Draft | null>(null);
  const [iconOpen, setIconOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const lastDr = useRef<Draft | null>(null);
  const isNew = !target?.task;

  useEffect(() => {
    if (!target) return;
    const base = target.task ? fromTask(target.task, d.today) : blank(target.areaId ?? d.house?.id ?? state.areas[0]?.id ?? '', d.today);
    setDr(base);
    setIconOpen(false);
    setCustom(!PRESETS.some((p) => p.every === base.every && p.unit === base.unit));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  if (dr) lastDr.current = dr;
  const draft = dr ?? lastDr.current;

  const area = draft ? d.areasById.get(draft.areaId) : undefined;
  const suggestions = useMemo(() => {
    if (!draft || !isNew || draft.title.trim()) return [];
    const key = area?.kind === 'house' ? 'house' : area?.kind === 'floor' ? 'floor' : ROOM_TEMPLATES.find((r) => r.name === area?.name)?.key;
    const own = new Set(d.views.filter((v) => v.task.areaId === draft.areaId).map((v) => v.task.title));
    return TASK_TEMPLATES.filter((t) => t.where === key && !own.has(t.title)).slice(0, 8);
  }, [draft, area, isNew, d.views]);

  const preview = useMemo(() => {
    if (!draft) return [];
    const s = scheduleOf(draft);
    if (s.kind === 'fixed') return occurrencesBetween(s, d.today, addDays(d.today, 800)).slice(0, 3);
    const existing = target?.task ? d.viewsById.get(target.task.id) : undefined;
    const base = isNew
      ? draft.lastDone === null
        ? null
        : addDays(d.today, -draft.lastDone)
      : existing?.st.lastDone?.doneDate ?? target?.task?.seedLastDone ?? null;
    let first = base ? addInterval(base, s.every, s.unit) : d.today;
    if (first < d.today) first = d.today;
    return [first, addInterval(first, s.every, s.unit), addInterval(addInterval(first, s.every, s.unit), s.every, s.unit)];
  }, [draft, d.today, d.viewsById, isNew, target]);

  if (!draft) return null;
  const set = (patch: Partial<Draft>) => setDr((cur) => (cur ? { ...cur, ...patch } : cur));

  const setKind = (kind: Draft['kind']) => {
    const patch: Partial<Draft> = { kind };
    // Vaste klussen (zoals afval) willen vaak de avond van tevoren een seintje
    if (kind === 'fixed' && draft.reminder.mode === 'digest' && isNew) patch.reminder = { mode: 'dayBefore', time: '20:00' };
    if (kind === 'flexible' && draft.reminder.mode === 'dayBefore' && isNew) patch.reminder = { mode: 'digest', time: '08:00' };
    set(patch);
  };

  const setAnchor = (anchor: string) => {
    if (!anchor) return;
    const patch: Partial<Draft> = { anchor };
    if (draft.weekdays.length <= 1) patch.weekdays = [isoWeekday(anchor)];
    set(patch);
  };

  const toggleWeekday = (wd: number) => {
    const has = draft.weekdays.includes(wd);
    const next = has ? draft.weekdays.filter((x) => x !== wd) : [...draft.weekdays, wd].sort();
    if (next.length === 0) return;
    // Anker naar de eerstvolgende gekozen dag zodat het ritme klopt
    const patch: Partial<Draft> = { weekdays: next };
    if (!next.includes(isoWeekday(draft.anchor))) {
      for (let i = 0; i < 7; i++) {
        const day = addDays(draft.anchor, i);
        if (next.includes(isoWeekday(day))) {
          patch.anchor = day;
          break;
        }
      }
    }
    set(patch);
  };

  const toggleMember = (id: string) => {
    const has = draft.memberIds.includes(id);
    const ids = has ? draft.memberIds.filter((x) => x !== id) : [...draft.memberIds, id];
    set({
      memberIds: ids,
      assignMode: ids.length === 0 ? 'anyone' : draft.assignMode === 'anyone' ? 'members' : ids.length < 2 && draft.assignMode === 'rotate' ? 'members' : draft.assignMode,
    });
  };

  const valid = draft.title.trim().length > 0 && !!draft.areaId && (draft.kind === 'flexible' || !!draft.anchor);

  const onSave = async () => {
    if (!valid) return;
    const t: Task = {
      id: target?.task?.id ?? uid(),
      title: draft.title.trim(),
      areaId: draft.areaId,
      icon: draft.icon,
      notes: draft.notes,
      schedule: scheduleOf(draft),
      assignment: { mode: draft.memberIds.length ? draft.assignMode : 'anyone', memberIds: draft.memberIds },
      reminder: draft.reminder,
      effort: draft.effort,
      createdAt: target?.task?.createdAt ?? new Date().toISOString(),
      archived: false,
      seedLastDone: isNew && draft.kind === 'flexible' && draft.lastDone !== null ? addDays(d.today, -draft.lastDone) : target?.task?.seedLastDone ?? null,
      snoozedUntil: target?.task?.snoozedUntil ?? null,
    };
    onClose();
    try {
      await saveTask(t, isNew);
      toast(isNew ? `${t.title} toegevoegd` : 'Opgeslagen');
    } catch (e) {
      toast(`Opslaan mislukt: ${(e as Error).message}`, undefined, 'none');
    }
  };

  const onDelete = async () => {
    if (!target?.task) return;
    if (!confirm(`"${target.task.title}" verwijderen? De historie blijft bewaard in de statistieken.`)) return;
    onClose();
    await archiveTask(target.task.id);
    toast('Klus verwijderd', undefined, 'none');
  };

  const floors = d.floors;
  const outdoor = d.house ? d.childrenOf(d.house.id).filter((a) => a.kind === 'room') : [];
  const anchorParts = draft.anchor ? parts(draft.anchor) : null;

  return (
    <Sheet
      open={!!target}
      onClose={onClose}
      title={isNew ? 'Nieuwe klus' : 'Klus bewerken'}
      full
      footer={
        <button className="btn primary" disabled={!valid} onClick={onSave}>
          {isNew ? 'Toevoegen' : 'Opslaan'}
        </button>
      }
    >
      <div className="row" style={{ gap: 10 }}>
        <button onClick={() => setIconOpen((o) => !o)} aria-label="Icoon kiezen" aria-expanded={iconOpen}>
          <IconTile name={draft.icon} color={area?.color ?? '#7A8794'} size={58} />
        </button>
        <input
          className="input big"
          placeholder="Wat moet er gebeuren?"
          value={draft.title}
          onChange={(e) => set({ title: e.target.value })}
          autoFocus={isNew}
          enterKeyHint="done"
        />
      </div>

      <AnimatePresence initial={false}>
        {iconOpen && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
            <div className="picker-grid mt-12">
              {ICON_CHOICES.map((ic) => (
                <button
                  key={ic}
                  className={draft.icon === ic ? 'on' : ''}
                  onClick={() => {
                    set({ icon: ic });
                    setIconOpen(false);
                  }}
                  aria-label={ic}
                >
                  <Icon name={ic} size={21} />
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {suggestions.length > 0 && (
        <>
          <div className="field-label">Suggesties</div>
          <div className="chips scroll">
            {suggestions.map((s) => (
              <button
                key={s.title}
                className="chip"
                onClick={() => {
                  const kind = s.schedule.kind;
                  let anchor = d.today;
                  if (kind === 'fixed' && s.schedule.weekday) {
                    for (let i = 0; i < 7; i++) if (isoWeekday(addDays(d.today, i)) === s.schedule.weekday) anchor = addDays(d.today, i);
                  }
                  setCustom(!PRESETS.some((p) => p.every === s.schedule.every && p.unit === s.schedule.unit));
                  set({
                    title: s.title,
                    icon: s.icon,
                    kind,
                    every: s.schedule.every,
                    unit: s.schedule.unit,
                    effort: s.effort,
                    anchor,
                    weekdays: [isoWeekday(anchor)],
                    reminder: kind === 'fixed' ? { mode: 'dayBefore', time: '20:00' } : { mode: 'digest', time: '08:00' },
                  });
                }}
              >
                <Icon name={s.icon} size={15} /> {s.title}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="field-label">Waar</div>
      <div className="stack" style={{ gap: 10 }}>
        {d.house && (
          <div className="chips">
            <button className={`chip accent ${draft.areaId === d.house.id ? 'selected' : ''}`} onClick={() => set({ areaId: d.house!.id })}>
              <Icon name="house" size={15} /> Hele huis
            </button>
            {outdoor.map((r) => (
              <button key={r.id} className={`chip accent ${draft.areaId === r.id ? 'selected' : ''}`} onClick={() => set({ areaId: r.id })}>
                <span className="chip-dot" style={{ background: r.color }} /> {r.name}
              </button>
            ))}
          </div>
        )}
        {floors.map((f) => (
          <div key={f.id}>
            <div className="muted tiny" style={{ margin: '2px 4px 6px', fontWeight: 650 }}>
              {f.name}
            </div>
            <div className="chips">
              <button className={`chip accent ${draft.areaId === f.id ? 'selected' : ''}`} onClick={() => set({ areaId: f.id })}>
                <Icon name="layers" size={15} /> Hele verdieping
              </button>
              {d.childrenOf(f.id).map((r) => (
                <button key={r.id} className={`chip accent ${draft.areaId === r.id ? 'selected' : ''}`} onClick={() => set({ areaId: r.id })}>
                  <span className="chip-dot" style={{ background: r.color }} /> {r.name}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="field-label">Hoe vaak</div>
      <div className="chips">
        {PRESETS.map((p) => (
          <button
            key={`${p.every}${p.unit}`}
            className={`chip accent ${!custom && draft.every === p.every && draft.unit === p.unit ? 'selected' : ''}`}
            onClick={() => {
              setCustom(false);
              set({ every: p.every, unit: p.unit });
            }}
          >
            {describeInterval(p.every, p.unit)}
          </button>
        ))}
        <button className={`chip accent ${custom ? 'selected' : ''}`} onClick={() => setCustom(true)}>
          Anders…
        </button>
      </div>
      {custom && (
        <div className="row mt-12" style={{ gap: 12 }}>
          <span className="muted">Elke</span>
          <Stepper value={draft.every} max={52} onChange={(every) => set({ every })} />
          <div className="grow">
            <Segmented
              value={draft.unit}
              onChange={(unit) => set({ unit })}
              options={[
                { value: 'day', label: draft.every === 1 ? 'dag' : 'dagen' },
                { value: 'week', label: draft.every === 1 ? 'week' : 'weken' },
                { value: 'month', label: draft.every === 1 ? 'maand' : 'mnd' },
              ]}
            />
          </div>
        </div>
      )}

      <div className="field-label">Soort planning</div>
      <div className="kind-cards">
        <button className={`kind-card ${draft.kind === 'flexible' ? 'on' : ''}`} onClick={() => setKind('flexible')} aria-pressed={draft.kind === 'flexible'}>
          <span className="k-icon">
            <RotateCcw size={18} strokeWidth={2.4} />
          </span>
          <span className="k-title">Vanaf laatst gedaan</span>
          <span className="k-sub">Een dag later is niet erg. De teller start opnieuw als je hem afvinkt.</span>
        </button>
        <button className={`kind-card ${draft.kind === 'fixed' ? 'on' : ''}`} onClick={() => setKind('fixed')} aria-pressed={draft.kind === 'fixed'}>
          <span className="k-icon">
            <CalendarCheck size={18} strokeWidth={2.4} />
          </span>
          <span className="k-title">Vaste dag</span>
          <span className="k-sub">Staat vast op de kalender. Gemist? Dan is het de volgende keer.</span>
        </button>
      </div>

      {draft.kind === 'fixed' && (
        <div className="mt-12">
          <div className="form-group">
            <label className="form-row">
              <CalendarDays size={19} />
              <span className="grow">Eerste keer</span>
              <input
                type="date"
                className="input"
                style={{ width: 'auto', height: 38, boxShadow: 'none', background: 'var(--fill)', fontSize: 15.5 }}
                value={draft.anchor}
                onChange={(e) => setAnchor(e.target.value)}
              />
            </label>
          </div>
          {draft.unit === 'week' && (
            <>
              <div className="field-label" style={{ marginTop: 14 }}>
                Op welke dag{draft.weekdays.length > 1 ? 'en' : ''}
              </div>
              <div className="weekday-picker">
                {[1, 2, 3, 4, 5, 6, 7].map((wd) => (
                  <button key={wd} className={draft.weekdays.includes(wd) ? 'on' : ''} onClick={() => toggleWeekday(wd)} aria-pressed={draft.weekdays.includes(wd)} aria-label={WEEKDAYS_LONG[wd]}>
                    {WEEKDAYS_SHORT[wd]}
                  </button>
                ))}
              </div>
            </>
          )}
          {draft.unit === 'month' && anchorParts && (
            <div className="mt-12">
              <Segmented
                value={draft.monthMode}
                onChange={(monthMode) => set({ monthMode })}
                options={[
                  { value: 'date', label: `Op de ${anchorParts.d}e` },
                  {
                    value: 'weekday',
                    label: `${['', '1e', '2e', '3e', '4e', 'laatste'][Math.min(5, Math.ceil(anchorParts.d / 7))]} ${WEEKDAYS_SHORT[isoWeekday(draft.anchor)]}`,
                  },
                ]}
              />
            </div>
          )}
        </div>
      )}

      {draft.kind === 'flexible' && isNew && (
        <>
          <div className="field-label">Laatst gedaan</div>
          <div className="chips">
            {[
              { v: 0, l: 'Vandaag' },
              { v: 1, l: 'Gisteren' },
              { v: 7, l: 'Vorige week' },
              { v: 14, l: '2 weken geleden' },
              { v: 30, l: 'Maand geleden' },
              { v: null, l: 'Weet ik niet' },
            ].map((o) => (
              <button key={String(o.v)} className={`chip accent ${draft.lastDone === o.v ? 'selected' : ''}`} onClick={() => set({ lastDone: o.v })}>
                {o.l}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="preview">
        <CalendarDays size={18} style={{ flex: 'none', marginTop: 1 }} />
        <div>
          <b>{describeSchedule(scheduleOf(draft))}</b>
          {draft.kind === 'flexible' ? ' na afvinken.' : '.'}
          <br />
          {draft.kind === 'flexible' && isNew && draft.lastDone === null ? 'Eerste keer: vandaag' : 'Komende keren'}
          {': '}
          {preview.map((p) => shortDate(p)).join(' · ')}
          {draft.kind === 'flexible' && <span> (schuift mee met wanneer je hem echt doet)</span>}
        </div>
      </div>

      {d.members.length > 1 && (
        <>
          <div className="field-label">
            Wie <span className="hint">{draft.memberIds.length === 0 ? 'iedereen kan hem doen' : ''}</span>
          </div>
          <div className="chips">
            <button className={`chip ${draft.memberIds.length === 0 ? 'selected' : ''}`} onClick={() => set({ memberIds: [], assignMode: 'anyone' })}>
              Iedereen
            </button>
            {d.members.map((m) => (
              <button key={m.id} className={`chip ${draft.memberIds.includes(m.id) ? 'selected' : ''}`} onClick={() => toggleMember(m.id)}>
                <Avatar member={m} size={22} /> {m.name}
              </button>
            ))}
          </div>
          {draft.memberIds.length >= 2 && (
            <div className="form-group mt-12">
              <div className="form-row">
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>Om de beurt</div>
                  <div className="sub">Na wie het laatst deed, is de volgende aan de beurt.</div>
                </div>
                <Toggle on={draft.assignMode === 'rotate'} onChange={(on) => set({ assignMode: on ? 'rotate' : 'members' })} label="Om de beurt" />
              </div>
            </div>
          )}
        </>
      )}

      <div className="field-label">Herinnering</div>
      <div className="form-group">
        {(
          [
            { mode: 'digest', title: 'In mijn overzicht', sub: 'Komt mee in je dagelijkse of wekelijkse melding' },
            { mode: 'sameDay', title: 'Op de dag zelf', sub: 'Losse melding op het gekozen tijdstip' },
            { mode: 'dayBefore', title: 'De dag ervoor', sub: 'Handig voor afval: de avond van tevoren' },
            { mode: 'none', title: 'Geen meldingen', sub: 'Alleen zichtbaar in de app' },
          ] as const
        ).map((o) => (
          <div key={o.mode} className="form-row" role="radio" aria-checked={draft.reminder.mode === o.mode} tabIndex={0} onClick={() => set({ reminder: { ...draft.reminder, mode: o.mode } })}>
            <span className={`radio ${draft.reminder.mode === o.mode ? 'on' : ''}`} />
            <div className="grow">
              <div style={{ fontWeight: 600 }}>{o.title}</div>
              <div className="sub">{o.sub}</div>
            </div>
            {(o.mode === 'sameDay' || o.mode === 'dayBefore') && draft.reminder.mode === o.mode && (
              <input
                type="time"
                className="input"
                style={{ width: 96, height: 36, boxShadow: 'none', background: 'var(--fill)', fontSize: 15.5 }}
                value={draft.reminder.time}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => set({ reminder: { ...draft.reminder, time: e.target.value || '08:00' } })}
              />
            )}
          </div>
        ))}
      </div>

      <div className="field-label">
        Moeite <span className="hint">telt mee in de verdeling</span>
      </div>
      <Segmented
        value={String(draft.effort) as '1' | '2' | '3'}
        onChange={(v) => set({ effort: Number(v) as Effort })}
        options={[
          { value: '1', label: 'Klein · 1' },
          { value: '2', label: 'Gemiddeld · 2' },
          { value: '3', label: 'Flink · 3' },
        ]}
      />

      <div className="field-label">Notities</div>
      <textarea className="input" placeholder="Bijv. welk middel, waar de spullen staan…" value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />

      {!isNew && (
        <button className="btn danger mt-24" onClick={onDelete}>
          <Trash2 size={18} /> Klus verwijderen
        </button>
      )}
    </Sheet>
  );
}

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BellRing, CalendarCheck, ChevronLeft, ChartNoAxesColumn, Plus, RotateCcw, Users, X } from 'lucide-react';
import { api, uid } from '../lib/api.ts';
import { refresh, setMe } from '../lib/store.ts';
import { Icon, IconTile } from '../components/Icon.tsx';
import { Avatar, ToggleVisual } from '../components/ui.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { addDays, isoWeekday, localDate } from '../../shared/dates.ts';
import { describeInterval, WEEKDAYS_SHORT } from '../../shared/describe.ts';
import { approxIntervalDays } from '../../shared/schedule.ts';
import { AREA_COLORS, MEMBER_COLORS, MEMBER_EMOJIS, ROOM_TEMPLATES, TASK_TEMPLATES, type TaskTemplate } from '../../shared/templates.ts';
import type { Area, Member, Task } from '../../shared/types.ts';
import { haptic } from '../lib/haptics.ts';

interface Person {
  id: string;
  name: string;
  emoji: string;
  color: string;
  role: 'adult' | 'child';
}
interface Room {
  id: string;
  key: string;
  name: string;
  icon: string;
  color: string;
}
interface Floor {
  id: string;
  name: string;
  rooms: Room[];
}

const room = (key: string): Room => {
  const t = ROOM_TEMPLATES.find((r) => r.key === key)!;
  return { id: uid(), key, name: t.name, icon: t.icon, color: t.color };
};

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Amsterdam';

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [houseName, setHouseName] = useState('');
  const [people, setPeople] = useState<Person[]>([{ id: uid(), name: '', emoji: MEMBER_EMOJIS[0], color: MEMBER_COLORS[0], role: 'adult' }]);
  const [floors, setFloors] = useState<Floor[]>([
    { id: uid(), name: 'Begane grond', rooms: ['woonkamer', 'keuken', 'toilet', 'hal'].map(room) },
    { id: uid(), name: '1e verdieping', rooms: ['badkamer', 'slaapkamer'].map(room) },
  ]);
  const [outdoor, setOutdoor] = useState<Room[]>([room('tuin')]);
  const [roomPicker, setRoomPicker] = useState<{ floorId: string | 'outdoor' } | null>(null);
  const [customRoom, setCustomRoom] = useState('');
  const [editPerson, setEditPerson] = useState<string | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [on, setOn] = useState<Set<string>>(new Set());
  const [me, setMeLocal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const today = localDate(new Date(), TZ);
  const validPeople = people.filter((p) => p.name.trim());

  // Alle klus-suggesties voor de gekozen indeling
  const groups = useMemo(() => {
    const out: { key: string; label: string; icon: string; color: string; items: { id: string; t: TaskTemplate }[] }[] = [];
    out.push({ key: 'house', label: 'Hele huis', icon: 'house', color: '#7A8794', items: TASK_TEMPLATES.filter((t) => t.where === 'house').map((t) => ({ id: `house:${t.title}`, t })) });
    for (const f of floors) {
      out.push({ key: f.id, label: `${f.name} · hele verdieping`, icon: 'layers', color: '#7A8794', items: TASK_TEMPLATES.filter((t) => t.where === 'floor').map((t) => ({ id: `${f.id}:${t.title}`, t })) });
      for (const r of f.rooms) out.push({ key: r.id, label: r.name, icon: r.icon, color: r.color, items: TASK_TEMPLATES.filter((t) => t.where === r.key).map((t) => ({ id: `${r.id}:${t.title}`, t })) });
    }
    for (const r of outdoor) out.push({ key: r.id, label: r.name, icon: r.icon, color: r.color, items: TASK_TEMPLATES.filter((t) => t.where === r.key).map((t) => ({ id: `${r.id}:${t.title}`, t })) });
    return out.filter((g) => g.items.length);
  }, [floors, outdoor]);

  const isOn = (id: string, t: TaskTemplate) => (t.suggested ? !off.has(id) : on.has(id));
  const toggle = (id: string, t: TaskTemplate) => {
    haptic();
    if (t.suggested) setOff((s) => (s.has(id) ? (s.delete(id), new Set(s)) : new Set(s.add(id))));
    else setOn((s) => (s.has(id) ? (s.delete(id), new Set(s)) : new Set(s.add(id))));
  };
  const chosenCount = groups.reduce((a, g) => a + g.items.filter((i) => isOn(i.id, i.t)).length, 0);

  const go = (n: number) => {
    setDir(n > step ? 1 : -1);
    setStep(n);
    window.scrollTo(0, 0);
  };

  const canNext = step === 1 ? validPeople.length > 0 : step === 4 ? !!me : true;

  const finish = async () => {
    setBusy(true);
    setError(null);
    try {
      const houseId = uid();
      const areas: Area[] = [{ id: houseId, kind: 'house', name: 'Huis', parentId: null, icon: 'house', color: '#7A8794', sort: 0 }];
      floors.forEach((f, fi) => {
        areas.push({ id: f.id, kind: 'floor', name: f.name, parentId: houseId, icon: 'layers', color: '#7A8794', sort: fi });
        f.rooms.forEach((r, ri) => areas.push({ id: r.id, kind: 'room', name: r.name, parentId: f.id, icon: r.icon, color: r.color, sort: ri }));
      });
      outdoor.forEach((r, ri) => areas.push({ id: r.id, kind: 'room', name: r.name, parentId: houseId, icon: r.icon, color: r.color, sort: 100 + ri }));

      const tasks: Task[] = [];
      let n = 0;
      for (const g of groups) {
        for (const { id, t } of g.items) {
          if (!isOn(id, t)) continue;
          const areaId = g.key === 'house' ? houseId : g.key;
          const s = t.schedule;
          let schedule: Task['schedule'];
          let seedLastDone: string | null = null;
          if (s.kind === 'fixed') {
            let anchor = today;
            for (let i = 0; i < 7; i++) if (isoWeekday(addDays(today, i)) === (s.weekday ?? isoWeekday(today))) anchor = addDays(today, i);
            schedule = { kind: 'fixed', every: s.every, unit: s.unit, anchor, weekdays: [isoWeekday(anchor)] };
          } else {
            schedule = { kind: 'flexible', every: s.every, unit: s.unit };
            // Spreid de eerste keer over de komende periode, zodat niet alles op dag één valt
            const len = approxIntervalDays(schedule);
            const offset = len <= 1 ? 0 : Math.floor(((n++ * 0.618034) % 1) * len);
            seedLastDone = addDays(today, offset - len);
          }
          tasks.push({
            id: uid(),
            title: t.title,
            areaId,
            icon: t.icon,
            notes: '',
            schedule,
            assignment: { mode: 'anyone', memberIds: [] },
            reminder: s.kind === 'fixed' ? { mode: 'dayBefore', time: '20:00' } : { mode: 'digest', time: '08:00' },
            effort: t.effort,
            createdAt: new Date().toISOString(),
            archived: false,
            seedLastDone,
            snoozedUntil: null,
          });
        }
      }

      const members: Partial<Member>[] = validPeople.map((p, i) => ({
        id: p.id,
        name: p.name.trim(),
        emoji: p.emoji,
        color: p.color,
        role: p.role,
        digest: p.role === 'child' ? 'off' : 'daily',
        digestTime: '08:00',
        digestWeekday: 7,
        sort: i,
      }));

      await api.post('/api/setup', {
        household: { name: houseName.trim() || 'Ons huis', timezone: TZ },
        members,
        areas,
        tasks,
      });
      setMe(me);
      haptic('success');
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const addPerson = () => {
    const i = people.length;
    setPeople([...people, { id: uid(), name: '', emoji: MEMBER_EMOJIS[i % MEMBER_EMOJIS.length], color: MEMBER_COLORS[i % MEMBER_COLORS.length], role: i >= 2 ? 'child' : 'adult' }]);
  };
  const updatePerson = (id: string, patch: Partial<Person>) => setPeople((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const addRoom = (key: string | null) => {
    if (!roomPicker) return;
    const r: Room = key
      ? room(key)
      : { id: uid(), key: 'custom', name: customRoom.trim(), icon: 'sparkles', color: AREA_COLORS[(floors.flatMap((f) => f.rooms).length + outdoor.length) % AREA_COLORS.length] };
    if (!r.name) return;
    if (roomPicker.floorId === 'outdoor') setOutdoor((o) => [...o, r]);
    else setFloors((fs) => fs.map((f) => (f.id === roomPicker.floorId ? { ...f, rooms: [...f.rooms, r] } : f)));
    setRoomPicker(null);
    setCustomRoom('');
  };

  const steps = 5;
  const person = people.find((p) => p.id === editPerson);

  return (
    <div className="app">
      <div className="onb">
        {step > 0 && (
          <div className="onb-top">
            <button className="icon-btn" onClick={() => go(step - 1)} aria-label="Terug">
              <ChevronLeft size={20} />
            </button>
            <div className="onb-progress">
              <span style={{ width: `${(step / (steps - 1)) * 100}%` }} />
            </div>
            <span className="muted tiny" style={{ width: 38, textAlign: 'right' }}>
              {step}/{steps - 1}
            </span>
          </div>
        )}

        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div
            key={step}
            className="onb-body"
            style={{ display: 'flex', flexDirection: 'column' }}
            initial={{ opacity: 0, x: dir * 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -40 }}
            transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
          >
            {step === 0 && (
              <div className="welcome">
                <img src="/icons/icon.svg" alt="" className="app-icon" />
                <h1>Thuis</h1>
                <p className="lead" style={{ maxWidth: 320 }}>
                  Samen het huis op orde. Zonder lijstjes op de koelkast en zonder discussie over wie wat doet.
                </p>
                <div className="feature-list">
                  <div>
                    <IconTile name="sparkles" color="#3D9A8B" size={40} />
                    <div>
                      <b>Weet wat er vandaag moet</b>
                      <span>Alle terugkerende klusjes per kamer, met een seintje op tijd.</span>
                    </div>
                  </div>
                  <div>
                    <span className="icon-tile" style={{ width: 40, height: 40, borderRadius: 13, background: 'linear-gradient(160deg,#7d9ae0,#5B7FD6)' }}>
                      <Users size={20} />
                    </span>
                    <div>
                      <b>Samen doen</b>
                      <span>Wijs toe of wissel om de beurt. Afvinken ziet de ander meteen.</span>
                    </div>
                  </div>
                  <div>
                    <span className="icon-tile" style={{ width: 40, height: 40, borderRadius: 13, background: 'linear-gradient(160deg,#e9b96a,#D9A441)' }}>
                      <ChartNoAxesColumn size={20} />
                    </span>
                    <div>
                      <b>Historie en inzicht</b>
                      <span>Een agenda van alles wat gedaan is, en statistieken.</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {step === 1 && (
              <>
                <h1>Wie wonen er?</h1>
                <p className="lead">Iedereen die meehelpt krijgt een eigen kleur. Kinderen kun je later ook toevoegen.</p>
                <div className="field-label">Naam van het huis</div>
                <input className="input" placeholder="Bijv. Huize Groot" value={houseName} onChange={(e) => setHouseName(e.target.value)} />
                <div className="field-label">Gezin</div>
                <div className="list-card">
                  {people.map((p, i) => (
                    <div className="person-row" key={p.id}>
                      <button onClick={() => setEditPerson(p.id)} aria-label="Avatar en kleur kiezen">
                        <Avatar member={{ ...p, id: p.id, name: p.name || '?', digest: 'daily', digestTime: '08:00', digestWeekday: 7, sort: i }} size={42} ring />
                      </button>
                      <div className="grow">
                        <input placeholder={i === 0 ? 'Jouw naam' : 'Naam'} value={p.name} onChange={(e) => updatePerson(p.id, { name: e.target.value })} autoFocus={i === 0 && !p.name} />
                      </div>
                      <button className="chip" style={{ padding: '6px 10px', fontSize: 13 }} onClick={() => updatePerson(p.id, { role: p.role === 'adult' ? 'child' : 'adult' })}>
                        {p.role === 'adult' ? 'Volwassene' : 'Kind'}
                      </button>
                      {people.length > 1 && (
                        <button className="icon-btn plain" onClick={() => setPeople(people.filter((x) => x.id !== p.id))} aria-label="Verwijderen">
                          <X size={16} />
                        </button>
                      )}
                    </div>
                  ))}
                  <button className="person-row" style={{ color: 'var(--accent)', fontWeight: 600, width: '100%' }} onClick={addPerson}>
                    <span className="icon-btn" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                      <Plus size={18} />
                    </span>
                    Persoon toevoegen
                  </button>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <h1>Hoe ziet je huis eruit?</h1>
                <p className="lead">Verdiepingen en kamers. Tik op een kamer om hem weg te halen.</p>
                {floors.map((f) => (
                  <div key={f.id}>
                    <div className="field-label">
                      <input
                        value={f.name}
                        onChange={(e) => setFloors((fs) => fs.map((x) => (x.id === f.id ? { ...x, name: e.target.value } : x)))}
                        style={{ border: 0, background: 'transparent', font: 'inherit', color: 'inherit', textTransform: 'uppercase', letterSpacing: 'inherit', outline: 'none', padding: 0, width: '70%' }}
                        aria-label="Naam verdieping"
                      />
                      {floors.length > 1 && (
                        <button className="link-btn" style={{ fontSize: 13, textTransform: 'none' }} onClick={() => setFloors((fs) => fs.filter((x) => x.id !== f.id))}>
                          Verwijder
                        </button>
                      )}
                    </div>
                    <div className="chips">
                      {f.rooms.map((r) => (
                        <button key={r.id} className="chip" onClick={() => setFloors((fs) => fs.map((x) => (x.id === f.id ? { ...x, rooms: x.rooms.filter((y) => y.id !== r.id) } : x)))}>
                          <IconTile name={r.icon} color={r.color} size={22} iconSize={13} radius={7} /> {r.name}
                          <X size={13} style={{ opacity: 0.5 }} />
                        </button>
                      ))}
                      <button className="chip" style={{ color: 'var(--accent)' }} onClick={() => setRoomPicker({ floorId: f.id })}>
                        <Plus size={15} /> Kamer
                      </button>
                    </div>
                  </div>
                ))}
                <div className="field-label">Buiten & overig</div>
                <div className="chips">
                  {outdoor.map((r) => (
                    <button key={r.id} className="chip" onClick={() => setOutdoor((o) => o.filter((y) => y.id !== r.id))}>
                      <IconTile name={r.icon} color={r.color} size={22} iconSize={13} radius={7} /> {r.name}
                      <X size={13} style={{ opacity: 0.5 }} />
                    </button>
                  ))}
                  <button className="chip" style={{ color: 'var(--accent)' }} onClick={() => setRoomPicker({ floorId: 'outdoor' })}>
                    <Plus size={15} /> Toevoegen
                  </button>
                </div>
                <button
                  className="btn mt-24"
                  onClick={() => setFloors((fs) => [...fs, { id: uid(), name: fs.length === 1 ? '1e verdieping' : fs.length === 2 ? 'Zolder' : `${fs.length}e verdieping`, rooms: [] }])}
                >
                  <Plus size={18} /> Verdieping toevoegen
                </button>
              </>
            )}

            {step === 3 && (
              <>
                <h1>Kies je klusjes</h1>
                <p className="lead">
                  We hebben er alvast {chosenCount} aangezet. Frequentie en wie wat doet pas je later makkelijk aan.
                </p>
                <div className="row mt-12" style={{ gap: 14, flexWrap: 'wrap', fontSize: 13.5 }}>
                  <span className="muted row" style={{ gap: 5 }}>
                    <RotateCcw size={14} /> vanaf laatst gedaan
                  </span>
                  <span className="muted row" style={{ gap: 5 }}>
                    <CalendarCheck size={14} /> vaste dag
                  </span>
                </div>
                {groups.map((g) => (
                  <div key={g.key}>
                    <div className="field-label" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 15, color: 'var(--text)', justifyContent: 'flex-start', gap: 8 }}>
                      <IconTile name={g.icon} color={g.color} size={24} iconSize={13} radius={8} /> {g.label}
                    </div>
                    <div className="list-card">
                      {g.items.map(({ id, t }) => {
                        const s = t.schedule;
                        return (
                          <button key={id} className="tmpl-row" role="switch" aria-checked={isOn(id, t)} onClick={() => toggle(id, t)}>
                            <span style={{ color: 'var(--text-2)', display: 'grid' }}>
                              <Icon name={t.icon} size={20} />
                            </span>
                            <div className="grow">
                              <div className="t">{t.title}</div>
                              <div className="s row" style={{ gap: 4 }}>
                                {s.kind === 'fixed' ? <CalendarCheck size={12} /> : <RotateCcw size={12} />}
                                {describeInterval(s.every, s.unit)}
                                {s.kind === 'fixed' && s.weekday ? ` · ${WEEKDAYS_SHORT[s.weekday]}` : ''}
                              </div>
                            </div>
                            <ToggleVisual on={isOn(id, t)} />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <p className="muted tiny mt-16">
                  Tip: de eerste keer van elke klus spreiden we over de komende tijd, zodat je niet alles vandaag hoeft te doen. Afvaldagen zet je
                  daarna even goed volgens je afvalkalender.
                </p>
              </>
            )}

            {step === 4 && (
              <>
                <h1>Wie ben jij?</h1>
                <p className="lead">Dit onthoudt deze telefoon. Zo weten we wie er afvinkt en voor wie de meldingen zijn.</p>
                <div className="who-grid">
                  {validPeople.map((p, i) => (
                    <button key={p.id} className={`who-card ${me === p.id ? 'on' : ''}`} onClick={() => (haptic(), setMeLocal(p.id))}>
                      <Avatar member={{ ...p, digest: 'daily', digestTime: '08:00', digestWeekday: 7, sort: i }} size={64} />
                      {p.name}
                    </button>
                  ))}
                </div>
                <div className="banner mt-24" style={{ background: 'var(--fill)' }}>
                  <div className="b-icon">
                    <BellRing size={18} />
                  </div>
                  <div className="grow">
                    <b>Meldingen</b>
                    <span>Na het instellen kun je meldingen aanzetten. Op iPhone werkt dat als Thuis op je beginscherm staat.</span>
                  </div>
                </div>
                {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
              </>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="onb-foot">
          {step === 0 ? (
            <button className="btn primary" onClick={() => go(1)}>
              Aan de slag
            </button>
          ) : step < 4 ? (
            <button className="btn primary" disabled={!canNext} onClick={() => go(step + 1)}>
              {step === 3 ? `Verder met ${chosenCount} klusjes` : 'Volgende'}
            </button>
          ) : (
            <button className="btn primary" disabled={!canNext || busy} onClick={finish}>
              {busy ? 'Even geduld…' : 'Klaar — naar mijn huis'}
            </button>
          )}
        </div>
      </div>

      <Sheet open={!!roomPicker} onClose={() => setRoomPicker(null)} title="Kamer toevoegen">
        <div className="chips">
          {ROOM_TEMPLATES.map((r) => (
            <button key={r.key} className="chip" onClick={() => addRoom(r.key)}>
              <IconTile name={r.icon} color={r.color} size={22} iconSize={13} radius={7} /> {r.name}
            </button>
          ))}
        </div>
        <div className="field-label">Of een eigen naam</div>
        <div className="row">
          <input className="input" placeholder="Bijv. Wasruimte" value={customRoom} onChange={(e) => setCustomRoom(e.target.value)} />
          <button className="btn small primary" style={{ height: 50 }} disabled={!customRoom.trim()} onClick={() => addRoom(null)}>
            Voeg toe
          </button>
        </div>
      </Sheet>

      <Sheet open={!!person} onClose={() => setEditPerson(null)} title={person?.name || 'Avatar'}>
        {person && (
          <>
            <div className="field-label">Kleur</div>
            <div className="color-row">
              {MEMBER_COLORS.map((c) => (
                <button key={c} className={person.color === c ? 'on' : ''} style={{ background: c, color: c }} onClick={() => updatePerson(person.id, { color: c })} aria-label={`Kleur ${c}`} />
              ))}
            </div>
            <div className="field-label">Avatar</div>
            <div className="picker-grid">
              {MEMBER_EMOJIS.map((e) => (
                <button key={e} className={person.emoji === e ? 'on' : ''} onClick={() => updatePerson(person.id, { emoji: e })}>
                  {e}
                </button>
              ))}
            </div>
            <button className="btn primary mt-24" onClick={() => setEditPerson(null)}>
              Klaar
            </button>
          </>
        )}
      </Sheet>
    </div>
  );
}

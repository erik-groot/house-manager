import { useEffect, useState } from 'react';
import { BellRing, ChevronLeft, ChevronRight, Download, LayoutGrid, Moon, Plus, Share, Smartphone, Trash2, UserRound } from 'lucide-react';
import { useApp } from '../lib/ctx.ts';
import { Sheet } from '../components/Sheet.tsx';
import { Avatar, Segmented } from '../components/ui.tsx';
import { IconTile, Icon } from '../components/Icon.tsx';
import { api, uid } from '../lib/api.ts';
import { refresh, setMe } from '../lib/store.ts';
import { toast } from '../components/Toast.tsx';
import { load, save } from '../lib/storage.ts';
import { disablePush, enablePush, isIOS, isStandalone, permission, pushSupported, syncSubscription } from '../lib/push.ts';
import { AREA_COLORS, ICON_CHOICES, MEMBER_COLORS, MEMBER_EMOJIS, ROOM_TEMPLATES } from '../../shared/templates.ts';
import { WEEKDAYS_LONG } from '../../shared/describe.ts';
import type { Area, DigestMode, Member } from '../../shared/types.ts';

type Page = { name: 'main' } | { name: 'layout' } | { name: 'member'; id: string | null } | { name: 'area'; id: string | null; parentId?: string; kind?: Area['kind'] };

type Theme = 'auto' | 'light' | 'dark';
function applyTheme(t: Theme) {
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  save('thuis.theme', t === 'auto' ? null : t);
}

export function SettingsSheet({ open, section, onClose }: { open: boolean; section?: string; onClose: () => void }) {
  const { d, me, state } = useApp();
  const [page, setPage] = useState<Page>({ name: 'main' });
  const [theme, setTheme] = useState<Theme>(() => load<Theme | null>('thuis.theme', null) ?? 'auto');
  const [devices, setDevices] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const meMember = me ? d.membersById.get(me) : undefined;

  useEffect(() => {
    if (open) setPage(section === 'layout' ? { name: 'layout' } : { name: 'main' });
  }, [open, section]);

  useEffect(() => {
    if (!open || !me) return;
    api.get<{ devices: number }>(`/api/push/status?memberId=${me}`).then((r) => setDevices(r.devices)).catch(() => {});
  }, [open, me, busy]);

  const perm = permission();
  const standalone = isStandalone();
  const pushOn = perm === 'granted' && (devices ?? 0) > 0;

  const turnOnPush = async () => {
    if (!me || !state.vapidPublicKey) return;
    setBusy(true);
    try {
      await enablePush(me, state.vapidPublicKey);
      toast('Meldingen staan aan');
      await api.post('/api/push/test', { memberId: me });
    } catch (e) {
      toast((e as Error).message, undefined, 'none');
    } finally {
      setBusy(false);
    }
  };

  const updateMe = async (patch: Partial<Member>) => {
    if (!me) return;
    await api.patch(`/api/members/${me}`, patch);
    refresh();
  };

  const title =
    page.name === 'main' ? 'Instellingen' : page.name === 'layout' ? 'Indeling' : page.name === 'member' ? (page.id ? 'Persoon' : 'Persoon toevoegen') : page.id ? 'Ruimte' : 'Ruimte toevoegen';

  const back = page.name !== 'main' && (
    <button
      className="icon-btn"
      aria-label="Terug"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => setPage(page.name === 'area' ? { name: 'layout' } : { name: 'main' })}
      style={{ order: -1 }}
    >
      <ChevronLeft size={20} />
    </button>
  );

  return (
    <Sheet open={open} onClose={onClose} title={title} full headerExtra={back}>
      {page.name === 'main' && (
        <>
          <div className="card card-pad row" style={{ gap: 14 }}>
            <Avatar member={meMember} size={56} />
            <div className="grow">
              <div style={{ fontWeight: 750, fontSize: 19, fontFamily: 'var(--font-round)' }}>{meMember?.name ?? 'Onbekend'}</div>
              <div className="muted tiny">Op deze telefoon · {state.household?.name}</div>
            </div>
            {d.members.length > 1 && (
              <button className="btn small" onClick={() => setMe(null)}>
                Wissel
              </button>
            )}
          </div>

          <div className="field-label">Meldingen</div>
          <div className="form-group">
            {isIOS() && !standalone ? (
              <div className="form-row" style={{ alignItems: 'flex-start', paddingTop: 14, paddingBottom: 14 }}>
                <Share size={20} style={{ marginTop: 2, flex: 'none' }} />
                <div className="grow">
                  <div style={{ fontWeight: 650 }}>Eerst op je beginscherm zetten</div>
                  <div className="sub">
                    Open Thuis in Safari, tik op <b>Deel</b> ↑ en kies <b>Zet op beginscherm</b>. Open daarna Thuis vanaf je beginscherm en zet hier de meldingen aan.
                  </div>
                </div>
              </div>
            ) : !pushSupported() ? (
              <div className="form-row">
                <Smartphone size={20} />
                <div className="grow sub">Deze browser ondersteunt geen pushmeldingen.</div>
              </div>
            ) : (
              <div className="form-row">
                <BellRing size={20} color={pushOn ? 'var(--good)' : undefined} />
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{pushOn ? 'Meldingen staan aan' : perm === 'denied' ? 'Meldingen geblokkeerd' : 'Meldingen staan uit'}</div>
                  <div className="sub">
                    {perm === 'denied'
                      ? 'Zet ze aan via Instellingen › Meldingen › Thuis.'
                      : pushOn
                        ? `${devices} ${devices === 1 ? 'apparaat' : 'apparaten'} gekoppeld aan ${meMember?.name}`
                        : 'Krijg een seintje als er iets moet gebeuren.'}
                  </div>
                </div>
                {perm !== 'denied' &&
                  (pushOn ? (
                    <button
                      className="btn small"
                      onClick={async () => {
                        await api.post('/api/push/test', { memberId: me });
                        toast('Testmelding verstuurd');
                      }}
                    >
                      Test
                    </button>
                  ) : (
                    <button className="btn small primary" disabled={busy} onClick={turnOnPush}>
                      Aanzetten
                    </button>
                  ))}
              </div>
            )}
            {meMember && (
              <>
                <div className="form-row">
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>Overzicht</div>
                    <div className="sub">Wat je moet doen, in één melding</div>
                  </div>
                  <div style={{ width: 190 }}>
                    <Segmented
                      value={meMember.digest}
                      onChange={(v: DigestMode) => updateMe({ digest: v })}
                      options={[
                        { value: 'daily', label: 'Dag' },
                        { value: 'weekly', label: 'Week' },
                        { value: 'off', label: 'Uit' },
                      ]}
                    />
                  </div>
                </div>
                {meMember.digest !== 'off' && (
                  <label className="form-row">
                    <span className="grow">Tijdstip</span>
                    <input
                      type="time"
                      className="input"
                      style={{ width: 100, height: 36, boxShadow: 'none', background: 'var(--fill)', fontSize: 15.5 }}
                      value={meMember.digestTime}
                      onChange={(e) => e.target.value && updateMe({ digestTime: e.target.value })}
                    />
                  </label>
                )}
                {meMember.digest === 'weekly' && (
                  <label className="form-row">
                    <span className="grow">Dag</span>
                    <select
                      className="input"
                      style={{ width: 150, height: 36, boxShadow: 'none', background: 'var(--fill)', fontSize: 15.5 }}
                      value={meMember.digestWeekday}
                      onChange={(e) => updateMe({ digestWeekday: Number(e.target.value) })}
                    >
                      {[1, 2, 3, 4, 5, 6, 7].map((wd) => (
                        <option key={wd} value={wd}>
                          {WEEKDAYS_LONG[wd]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
          </div>
          <p className="muted tiny" style={{ margin: '8px 4px 0' }}>
            Per klus kun je daarnaast een eigen herinnering instellen, bijvoorbeeld de avond voor de afvalophaaldag.
          </p>
          {pushOn && (
            <button
              className="link-btn mt-8"
              style={{ marginLeft: 4, color: 'var(--text-2)', fontSize: 14 }}
              onClick={async () => {
                await disablePush();
                setBusy((b) => !b);
                toast('Meldingen uitgezet op deze telefoon', undefined, 'none');
              }}
            >
              Meldingen uitzetten op deze telefoon
            </button>
          )}

          <div className="field-label">Gezin</div>
          <div className="list-card">
            {d.members.map((m) => (
              <button key={m.id} className="form-row" onClick={() => setPage({ name: 'member', id: m.id })}>
                <Avatar member={m} size={34} />
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>
                    {m.name}
                    {m.id === me ? <span className="muted"> (jij)</span> : null}
                  </div>
                  <div className="sub">{m.role === 'child' ? 'Kind' : 'Volwassene'}</div>
                </div>
                <ChevronRight size={18} color="var(--text-3)" />
              </button>
            ))}
            <button className="form-row" style={{ color: 'var(--accent)', fontWeight: 600 }} onClick={() => setPage({ name: 'member', id: null })}>
              <span className="icon-btn" style={{ width: 34, height: 34, background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                <Plus size={17} />
              </span>
              Persoon toevoegen
            </button>
          </div>

          <div className="field-label">Huis</div>
          <div className="list-card">
            <label className="form-row">
              <span className="grow">Naam</span>
              <input
                className="input"
                style={{ width: 190, height: 36, boxShadow: 'none', background: 'var(--fill)', fontSize: 15.5, textAlign: 'right' }}
                defaultValue={state.household?.name}
                onBlur={(e) => e.target.value.trim() && api.patch('/api/household', { name: e.target.value.trim() }).then(refresh)}
              />
            </label>
            <button className="form-row" onClick={() => setPage({ name: 'layout' })}>
              <LayoutGrid size={20} />
              <span className="grow">Verdiepingen en kamers</span>
              <span className="value">{state.areas.filter((a) => a.kind === 'room').length} kamers</span>
              <ChevronRight size={18} color="var(--text-3)" />
            </button>
          </div>

          <div className="field-label">Weergave</div>
          <div className="form-group">
            <div className="form-row">
              <Moon size={20} />
              <span className="grow">Thema</span>
              <div style={{ width: 200 }}>
                <Segmented
                  value={theme}
                  onChange={(t) => {
                    setTheme(t);
                    applyTheme(t);
                  }}
                  options={[
                    { value: 'auto', label: 'Auto' },
                    { value: 'light', label: 'Licht' },
                    { value: 'dark', label: 'Donker' },
                  ]}
                />
              </div>
            </div>
          </div>

          <div className="field-label">Gegevens</div>
          <div className="list-card">
            <a className="form-row" href="/api/export" download style={{ color: 'inherit', textDecoration: 'none' }}>
              <Download size={20} />
              <span className="grow">Back-up downloaden (JSON)</span>
            </a>
          </div>
          <p className="muted tiny center mt-24">Thuis · draait op je eigen Mac mini · v0.1</p>
        </>
      )}

      {page.name === 'member' && <MemberEditor id={page.id} onDone={() => setPage({ name: 'main' })} />}
      {page.name === 'layout' && <LayoutEditor onEdit={(p) => setPage(p)} />}
      {page.name === 'area' && <AreaEditor id={page.id} parentId={page.parentId} kind={page.kind} onDone={() => setPage({ name: 'layout' })} />}
    </Sheet>
  );
}

function MemberEditor({ id, onDone }: { id: string | null; onDone: () => void }) {
  const { d, me } = useApp();
  const cur = id ? d.membersById.get(id) : undefined;
  const [name, setName] = useState(cur?.name ?? '');
  const [emoji, setEmoji] = useState(cur?.emoji ?? MEMBER_EMOJIS[d.members.length % MEMBER_EMOJIS.length]);
  const [color, setColor] = useState(cur?.color ?? MEMBER_COLORS[d.members.length % MEMBER_COLORS.length]);
  const [role, setRole] = useState<Member['role']>(cur?.role ?? 'child');

  const saveIt = async () => {
    if (!name.trim()) return;
    if (cur) await api.patch(`/api/members/${cur.id}`, { name: name.trim(), emoji, color, role });
    else await api.post('/api/members', { id: uid(), name: name.trim(), emoji, color, role, digest: role === 'child' ? 'off' : 'daily' });
    await refresh();
    if (me) syncSubscription(me);
    toast(cur ? 'Opgeslagen' : `${name.trim()} toegevoegd`);
    onDone();
  };

  return (
    <>
      <div className="center" style={{ display: 'grid', placeItems: 'center', padding: '8px 0 4px' }}>
        <Avatar member={{ ...(cur ?? ({} as Member)), name: name || '?', emoji, color }} size={84} ring />
      </div>
      <div className="field-label">Naam</div>
      <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Naam" autoFocus={!cur} />
      <div className="field-label">Rol</div>
      <Segmented
        value={role}
        onChange={setRole}
        options={[
          { value: 'adult', label: 'Volwassene' },
          { value: 'child', label: 'Kind' },
        ]}
      />
      <div className="field-label">Kleur</div>
      <div className="color-row">
        {MEMBER_COLORS.map((c) => (
          <button key={c} className={color === c ? 'on' : ''} style={{ background: c, color: c }} onClick={() => setColor(c)} aria-label={`Kleur ${c}`} />
        ))}
      </div>
      <div className="field-label">Avatar</div>
      <div className="picker-grid">
        {MEMBER_EMOJIS.map((e) => (
          <button key={e} className={emoji === e ? 'on' : ''} onClick={() => setEmoji(e)}>
            {e}
          </button>
        ))}
      </div>
      <button className="btn primary mt-24" disabled={!name.trim()} onClick={saveIt}>
        {cur ? 'Opslaan' : 'Toevoegen'}
      </button>
      {cur && d.members.length > 1 && (
        <button
          className="btn danger mt-8"
          onClick={async () => {
            if (!confirm(`${cur.name} verwijderen? Afgevinkte klusjes blijven in de historie.`)) return;
            await api.del(`/api/members/${cur.id}`);
            if (cur.id === me) setMe(null);
            await refresh();
            onDone();
          }}
        >
          <Trash2 size={17} /> Verwijderen
        </button>
      )}
    </>
  );
}

function LayoutEditor({ onEdit }: { onEdit: (p: Page) => void }) {
  const { d } = useApp();
  const house = d.house;
  const outdoor = house ? d.childrenOf(house.id).filter((a) => a.kind === 'room') : [];
  const count = (id: string) => d.views.filter((v) => v.task.areaId === id).length;

  const row = (a: Area) => (
    <button key={a.id} className="form-row" onClick={() => onEdit({ name: 'area', id: a.id })}>
      <IconTile name={a.icon} color={a.color} size={32} />
      <span className="grow" style={{ fontWeight: 600 }}>
        {a.name}
      </span>
      <span className="value">{count(a.id)}</span>
      <ChevronRight size={18} color="var(--text-3)" />
    </button>
  );

  return (
    <>
      {d.floors.map((f) => (
        <div key={f.id}>
          <div className="field-label">
            <button style={{ textTransform: 'inherit', letterSpacing: 'inherit', fontWeight: 'inherit' }} onClick={() => onEdit({ name: 'area', id: f.id })}>
              {f.name} ›
            </button>
            <span className="hint">{count(f.id)} op verdiepingsniveau</span>
          </div>
          <div className="list-card">
            {d.childrenOf(f.id).map(row)}
            <button className="form-row" style={{ color: 'var(--accent)', fontWeight: 600 }} onClick={() => onEdit({ name: 'area', id: null, parentId: f.id, kind: 'room' })}>
              <Plus size={18} /> Kamer toevoegen
            </button>
          </div>
        </div>
      ))}
      {house && (
        <>
          <div className="field-label">Buiten & overig</div>
          <div className="list-card">
            {outdoor.map(row)}
            <button className="form-row" style={{ color: 'var(--accent)', fontWeight: 600 }} onClick={() => onEdit({ name: 'area', id: null, parentId: house.id, kind: 'room' })}>
              <Plus size={18} /> Toevoegen
            </button>
          </div>
          <button className="btn mt-24" onClick={() => onEdit({ name: 'area', id: null, parentId: house.id, kind: 'floor' })}>
            <Plus size={18} /> Verdieping toevoegen
          </button>
        </>
      )}
    </>
  );
}

function AreaEditor({ id, parentId, kind, onDone }: { id: string | null; parentId?: string; kind?: Area['kind']; onDone: () => void }) {
  const { d } = useApp();
  const cur = id ? d.areasById.get(id) : undefined;
  const k = cur?.kind ?? kind ?? 'room';
  const [name, setName] = useState(cur?.name ?? '');
  const [icon, setIcon] = useState(cur?.icon ?? (k === 'floor' ? 'layers' : 'sparkles'));
  const [color, setColor] = useState(cur?.color ?? AREA_COLORS[d.areasById.size % AREA_COLORS.length]);
  const [parent, setParent] = useState(cur?.parentId ?? parentId ?? d.house?.id ?? null);

  const saveIt = async () => {
    if (!name.trim()) return;
    if (cur) await api.patch(`/api/areas/${cur.id}`, { name: name.trim(), icon, color, parentId: parent });
    else await api.post('/api/areas', { id: uid(), kind: k, name: name.trim(), icon, color, parentId: parent, sort: 50 + d.areasById.size });
    await refresh();
    onDone();
  };

  return (
    <>
      {k === 'room' && !cur && (
        <>
          <div className="field-label">Snel kiezen</div>
          <div className="chips">
            {ROOM_TEMPLATES.map((r) => (
              <button
                key={r.key}
                className={`chip ${name === r.name ? 'selected' : ''}`}
                onClick={() => {
                  setName(r.name);
                  setIcon(r.icon);
                  setColor(r.color);
                }}
              >
                <Icon name={r.icon} size={15} /> {r.name}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="field-label">Naam</div>
      <div className="row">
        {k === 'room' && <IconTile name={icon} color={color} size={50} />}
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={k === 'floor' ? 'Bijv. Zolder' : 'Bijv. Logeerkamer'} />
      </div>
      {k === 'room' && (
        <>
          <div className="field-label">Waar</div>
          <div className="chips">
            {d.floors.map((f) => (
              <button key={f.id} className={`chip accent ${parent === f.id ? 'selected' : ''}`} onClick={() => setParent(f.id)}>
                {f.name}
              </button>
            ))}
            {d.house && (
              <button className={`chip accent ${parent === d.house.id ? 'selected' : ''}`} onClick={() => setParent(d.house!.id)}>
                Buiten & overig
              </button>
            )}
          </div>
          <div className="field-label">Kleur</div>
          <div className="color-row">
            {AREA_COLORS.map((c) => (
              <button key={c} className={color === c ? 'on' : ''} style={{ background: c, color: c }} onClick={() => setColor(c)} aria-label={`Kleur ${c}`} />
            ))}
          </div>
          <div className="field-label">Icoon</div>
          <div className="picker-grid">
            {ICON_CHOICES.map((ic) => (
              <button key={ic} className={icon === ic ? 'on' : ''} onClick={() => setIcon(ic)} aria-label={ic}>
                <Icon name={ic} size={21} />
              </button>
            ))}
          </div>
        </>
      )}
      <button className="btn primary mt-24" disabled={!name.trim()} onClick={saveIt}>
        {cur ? 'Opslaan' : 'Toevoegen'}
      </button>
      {cur && cur.kind !== 'house' && (
        <button
          className="btn danger mt-8"
          onClick={async () => {
            if (!confirm(`${cur.name} verwijderen? Klussen die hier staan schuiven één niveau omhoog.`)) return;
            await api.del(`/api/areas/${cur.id}`);
            await refresh();
            onDone();
          }}
        >
          <Trash2 size={17} /> Verwijderen
        </button>
      )}
      <div style={{ height: 8 }} />
      <UserRoundHint />
    </>
  );
}

function UserRoundHint() {
  return (
    <p className="muted tiny center mt-16" style={{ display: 'flex', gap: 6, justifyContent: 'center', alignItems: 'center' }}>
      <UserRound size={13} /> Wijzigingen zijn direct zichtbaar voor het hele gezin.
    </p>
  );
}

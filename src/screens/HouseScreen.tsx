import { useMemo, useRef } from 'react';
import { LayoutGrid, Plus, Sparkles } from 'lucide-react';
import { useApp } from '../lib/ctx.ts';
import { freshColor, freshWord, sortByDue, type Derived, type TaskView } from '../lib/derive.ts';
import { IconTile } from '../components/Icon.tsx';
import { LargeHeader } from '../components/ui.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { TaskRow } from '../components/TaskRow.tsx';
import type { Area } from '../../shared/types.ts';

export function areaStats(views: TaskView[]) {
  const flex = views.filter((v) => v.task.schedule.kind === 'flexible');
  const fresh = flex.length ? flex.reduce((a, v) => a + v.st.freshness, 0) / flex.length : 1;
  return {
    count: views.length,
    fresh,
    overdue: views.filter((v) => v.st.daysUntil < 0).length,
    today: views.filter((v) => v.st.daysUntil === 0).length,
    hasFlex: flex.length > 0,
  };
}

function viewsIn(d: Derived, areaId: string) {
  return d.views.filter((v) => v.task.areaId === areaId);
}

function RoomCard({ area, views, onOpen, wide, label }: { area: Area; views: TaskView[]; onOpen: () => void; wide?: boolean; label?: string }) {
  const s = areaStats(views);
  const badge = s.overdue ? `${s.overdue} te laat` : s.today ? `${s.today} vandaag` : null;
  return (
    <button className={`room-card ${wide ? 'wide' : ''}`} onClick={onOpen}>
      {wide ? (
        <>
          <IconTile name={area.icon} color={area.color} size={42} />
          <div className="grow">
            <div className="r-name">{label ?? area.name}</div>
            <div className="r-sub">
              {s.count} {s.count === 1 ? 'klus' : 'klussen'}
              {s.hasFlex ? ` · ${freshWord(s.fresh, s.overdue > 0).toLowerCase()}` : ''}
            </div>
            {s.hasFlex && (
              <div className="fresh-bar" style={{ marginTop: 8 }}>
                <span style={{ width: `${Math.max(4, s.fresh * 100)}%`, background: freshColor(s.fresh, s.overdue > 0) }} />
              </div>
            )}
          </div>
          {badge && <span className={`r-badge ${s.overdue ? '' : 'today'}`}>{badge}</span>}
        </>
      ) : (
        <>
          <div className="r-top">
            <IconTile name={area.icon} color={area.color} size={40} />
            {badge && <span className={`r-badge ${s.overdue ? '' : 'today'}`}>{badge}</span>}
          </div>
          <div style={{ marginTop: 'auto' }}>
            <div className="r-name">{label ?? area.name}</div>
            <div className="r-sub">
              {s.count === 0 ? 'Nog geen klussen' : `${s.count} ${s.count === 1 ? 'klus' : 'klussen'}${s.hasFlex ? ` · ${freshWord(s.fresh, s.overdue > 0).toLowerCase()}` : ''}`}
            </div>
            <div className="fresh-bar">
              <span style={{ width: s.count ? `${Math.max(4, s.fresh * 100)}%` : '0%', background: freshColor(s.fresh, s.overdue > 0) }} />
            </div>
          </div>
        </>
      )}
    </button>
  );
}

export function HouseScreen() {
  const { d, state, openArea, openSettings } = useApp();
  const total = useMemo(() => areaStats(d.views), [d]);
  const pct = Math.round(total.fresh * 100);
  const house = d.house;
  const outdoor = house ? d.childrenOf(house.id).filter((a) => a.kind === 'room') : [];

  return (
    <div className="screen">
      <LargeHeader
        eyebrow={state.household?.name}
        title="Huis"
        actions={
          <button className="icon-btn" aria-label="Indeling aanpassen" onClick={() => openSettings('layout')}>
            <LayoutGrid size={19} strokeWidth={2.3} />
          </button>
        }
      />

      <div className="card house-hero">
        <div className="fresh-score">
          <span className="num">{pct}%</span>
          <div className="lbl">
            <b>
              <Sparkles size={15} color={freshColor(total.fresh)} strokeWidth={2.5} /> {freshWord(total.fresh)}
            </b>
            <span>
              {total.overdue ? `${total.overdue} te laat` : 'Niets te laat'}
              {total.today ? ` · ${total.today} vandaag` : ''}
            </span>
          </div>
        </div>
        <div className="fresh-track" role="img" aria-label={`Versheid van het huis: ${pct} procent`}>
          <span style={{ width: `${Math.max(3, pct)}%`, background: freshColor(total.fresh) }} />
        </div>
        <div className="muted tiny mt-8">Hoe fris het huis is, op basis van wanneer alles voor het laatst is gedaan.</div>
      </div>

      {house && (
        <section className="section">
          <div className="room-grid">
            <RoomCard area={house} views={viewsIn(d, house.id)} onOpen={() => openArea(house.id)} wide label="Hele huis" />
          </div>
        </section>
      )}

      {d.floors.map((floor) => {
        const rooms = d.childrenOf(floor.id);
        const floorViews = viewsIn(d, floor.id);
        return (
          <section className="section" key={floor.id}>
            <div className="section-head">
              <h2 className="section-title">{floor.name}</h2>
            </div>
            <div className="room-grid">
              {floorViews.length > 0 && <RoomCard area={floor} views={floorViews} onOpen={() => openArea(floor.id)} wide label="Hele verdieping" />}
              {rooms.map((r) => (
                <RoomCard key={r.id} area={r} views={viewsIn(d, r.id)} onOpen={() => openArea(r.id)} />
              ))}
              {rooms.length === 0 && floorViews.length === 0 && (
                <button className="room-card add" onClick={() => openSettings('layout')}>
                  <Plus size={18} /> Kamer toevoegen
                </button>
              )}
            </div>
          </section>
        );
      })}

      {outdoor.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">Buiten & overig</h2>
          </div>
          <div className="room-grid">
            {outdoor.map((r) => (
              <RoomCard key={r.id} area={r} views={viewsIn(d, r.id)} onOpen={() => openArea(r.id)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function AreaSheet({ areaId, onClose }: { areaId: string | null; onClose: () => void }) {
  const { d, me, openTask, complete, editTask } = useApp();
  const liveArea = areaId ? d.areasById.get(areaId) : undefined;
  const lastRef = useRef(liveArea);
  if (liveArea) lastRef.current = liveArea;
  const area = liveArea ?? lastRef.current;
  const views = area ? viewsIn(d, area.id).sort(sortByDue) : [];
  const s = areaStats(views);
  const title = area ? (area.kind === 'house' ? 'Hele huis' : area.kind === 'floor' ? `${area.name} (hele verdieping)` : area.name) : '';

  return (
    <Sheet open={!!liveArea} onClose={onClose} title={title} full>
      {area && (
        <>
          <div className="card card-pad row" style={{ gap: 14 }}>
            <IconTile name={area.icon} color={area.color} size={52} />
            <div className="grow">
              <b style={{ fontSize: 17 }}>{freshWord(s.fresh, s.overdue > 0)}</b>
              <div className="muted tiny">
                {s.count} {s.count === 1 ? 'klus' : 'klussen'}
                {s.overdue ? ` · ${s.overdue} te laat` : ''}
              </div>
              <div className="fresh-bar" style={{ height: 6 }}>
                <span style={{ width: `${Math.max(4, s.fresh * 100)}%`, background: freshColor(s.fresh, s.overdue > 0) }} />
              </div>
            </div>
          </div>
          <div className="stack mt-16">
            {views.map((v) => (
              <TaskRow key={v.task.id} v={v} d={d} me={me} onOpen={() => openTask(v.task.id)} onComplete={() => complete(v)} />
            ))}
          </div>
          {views.length === 0 && <p className="muted center mt-24">Hier staan nog geen klussen.</p>}
          <button className="btn mt-16" onClick={() => editTask(null, area.id)}>
            <Plus size={18} strokeWidth={2.4} /> Klus toevoegen
          </button>
        </>
      )}
    </Sheet>
  );
}

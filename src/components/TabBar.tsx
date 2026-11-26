import { CalendarDays, ChartNoAxesColumn, House, SunMedium } from 'lucide-react';
import type { Tab } from '../lib/ctx.ts';
import { haptic } from '../lib/haptics.ts';

const TABS: { id: Tab; label: string; Icon: typeof House }[] = [
  { id: 'today', label: 'Vandaag', Icon: SunMedium },
  { id: 'house', label: 'Huis', Icon: House },
  { id: 'agenda', label: 'Agenda', Icon: CalendarDays },
  { id: 'insights', label: 'Inzicht', Icon: ChartNoAxesColumn },
];

export function TabBar({ tab, onChange, badge }: { tab: Tab; onChange: (t: Tab) => void; badge: number }) {
  return (
    <nav className="tabbar" aria-label="Hoofdmenu">
      {TABS.map(({ id, label, Icon }) => (
        <button
          key={id}
          className={`tab ${tab === id ? 'active' : ''}`}
          aria-current={tab === id ? 'page' : undefined}
          onClick={() => {
            if (tab === id) window.scrollTo({ top: 0, behavior: 'smooth' });
            else haptic();
            onChange(id);
          }}
        >
          <span className="tab-icon">
            <Icon size={25} strokeWidth={tab === id ? 2.3 : 1.9} />
            {id === 'today' && badge > 0 && <span className="badge">{badge}</span>}
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
}

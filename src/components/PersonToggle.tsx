import { Users } from 'lucide-react';
import { usePersonView } from '../lib/personView.ts';
import { haptic } from '../lib/haptics.ts';

export function PersonToggle() {
  const [on, set] = usePersonView();
  return (
    <button
      className={`chip ${on ? 'selected' : ''}`}
      style={{ padding: '7px 12px', fontSize: 13.5 }}
      aria-pressed={on}
      onClick={() => {
        haptic();
        set(!on);
      }}
    >
      <Users size={15} strokeWidth={2.3} /> Per persoon
    </button>
  );
}

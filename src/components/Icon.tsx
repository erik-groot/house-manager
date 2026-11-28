import { Sparkles } from 'lucide-react';
import { ICONS } from '../lib/iconMap.ts';

export function Icon({ name, size = 20, strokeWidth = 2 }: { name: string; size?: number; strokeWidth?: number }) {
  const C = ICONS[name] ?? Sparkles;
  return <C size={size} strokeWidth={strokeWidth} aria-hidden />;
}

export function IconTile({
  name,
  color,
  size = 40,
  radius,
  iconSize,
}: {
  name: string;
  color: string;
  size?: number;
  radius?: number;
  iconSize?: number;
}) {
  return (
    <span
      className="icon-tile"
      style={{
        width: size,
        height: size,
        borderRadius: radius ?? Math.round(size * 0.32),
        background: `linear-gradient(160deg, color-mix(in oklch, ${color} 82%, white) 0%, ${color} 100%)`,
      }}
    >
      <Icon name={name} size={iconSize ?? Math.round(size * 0.5)} strokeWidth={2.1} />
    </span>
  );
}

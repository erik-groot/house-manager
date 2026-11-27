import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import type { Member } from '../../shared/types.ts';
import { freshColor, type Cycle } from '../lib/derive.ts';

// ── Avatar ───────────────────────────────────────────────────
export function Avatar({ member, size = 28, ring }: { member: Member | undefined; size?: number; ring?: boolean }) {
  if (!member) {
    return (
      <span className="avatar" style={{ width: size, height: size, background: 'var(--fill-2)', color: 'var(--text-2)', fontSize: size * 0.42 }}>
        ?
      </span>
    );
  }
  return (
    <span
      className="avatar"
      title={member.name}
      style={{
        width: size,
        height: size,
        background: `color-mix(in oklch, ${member.color} 20%, var(--bg-elev))`,
        fontSize: size * 0.56,
        boxShadow: ring ? `0 0 0 2px var(--bg-elev), 0 0 0 4px ${member.color}` : undefined,
      }}
      aria-label={member.name}
    >
      <span style={{ transform: 'translateY(0.5px)' }}>{member.emoji}</span>
    </span>
  );
}

export function AvatarStack({ members, size = 24 }: { members: (Member | undefined)[]; size?: number }) {
  return (
    <span className="avatar-stack">
      {members.slice(0, 3).map((m, i) => (
        <Avatar key={m?.id ?? i} member={m} size={size} />
      ))}
    </span>
  );
}

// ── Afvinkknop met getekend vinkje ───────────────────────────
export function CheckButton({
  checked,
  color,
  onToggle,
  label,
}: {
  checked: boolean;
  color: string;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      className={`check ${checked ? 'on' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-label={label}
      aria-pressed={checked}
    >
      <motion.span
        className="check-ring"
        animate={checked ? { scale: [1, 1.18, 1], backgroundColor: color } : { scale: 1, backgroundColor: 'rgba(0,0,0,0)' }}
        transition={{ duration: 0.35, ease: [0.32, 0.72, 0, 1] }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
          <motion.path
            d="M5 12.5l4.5 4.5L19 7.5"
            stroke="#fff"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
            transition={{ duration: 0.28, delay: checked ? 0.08 : 0 }}
          />
        </svg>
      </motion.span>
    </button>
  );
}

// ── Voortgangsring ───────────────────────────────────────────
export function ProgressRing({
  value,
  size = 84,
  stroke = 9,
  color = 'var(--accent)',
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--fill-2)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - Math.max(0, Math.min(1, value))) }}
          transition={{ type: 'spring', stiffness: 120, damping: 20 }}
        />
      </svg>
      <div className="ring-label">{children}</div>
    </div>
  );
}

// ── Segmented control ────────────────────────────────────────
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} className={value === o.value ? 'active' : ''} onClick={() => onChange(o.value)}>
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="thumb" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ── Versheidsbalk ────────────────────────────────────────────
export function FreshBar({ value, height = 4, overdue }: { value: number; height?: number; overdue?: boolean }) {
  return (
    <div className="fresh-bar" style={{ height }}>
      <span style={{ width: `${Math.max(4, value * 100)}%`, background: freshColor(value, overdue) }} />
    </div>
  );
}

/** Balk die volloopt van de laatste keer (leeg) tot de volgende keer (vol). */
export function CycleBar({ c }: { c: Cycle }) {
  return (
    <div className="cycle" role="img" aria-label={`${c.elapsed} van de ${c.total} dagen sinds de laatste keer verstreken`}>
      <div className="fresh-bar">
        <span style={{ width: `${Math.max(4, c.frac * 100)}%`, background: freshColor(1 - c.frac) }} />
      </div>
      <span className="cycle-num" aria-hidden>
        {c.elapsed}/{c.total} d
      </span>
    </div>
  );
}

// ── Schakelaar ───────────────────────────────────────────────
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className={`toggle ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

/** Alleen de vorm van een schakelaar, voor binnen een knop die zelf de switch is. */
export function ToggleVisual({ on }: { on: boolean }) {
  return <span className={`toggle ${on ? 'on' : ''}`} aria-hidden />;
}

// ── Stepper ──────────────────────────────────────────────────
export function Stepper({ value, min = 1, max = 99, onChange }: { value: number; min?: number; max?: number; onChange: (v: number) => void }) {
  return (
    <span className="stepper">
      <button aria-label="Minder" onClick={() => onChange(Math.max(min, value - 1))}>
        <svg width="14" height="14" viewBox="0 0 14 14">
          <path d="M2 7h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      <span>{value}</span>
      <button aria-label="Meer" onClick={() => onChange(Math.min(max, value + 1))}>
        <svg width="14" height="14" viewBox="0 0 14 14">
          <path d="M2 7h10M7 2v10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </span>
  );
}

// ── Grote titel die bij scrollen een compacte balk toont ─────
export function useScrolledPast(px = 60) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const on = () => setPast(window.scrollY > px);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [px]);
  return past;
}

export function LargeHeader({ eyebrow, title, actions }: { eyebrow?: ReactNode; title: ReactNode; actions?: ReactNode }) {
  const past = useScrolledPast(70);
  return (
    <>
      <div className={`compact-bar ${past ? 'visible' : ''}`} aria-hidden>
        {typeof title === 'string' ? title : ''}
      </div>
      <header className="large-header">
        <div className="lh-top">
          <div className="eyebrow">{eyebrow}</div>
          {actions && <div className="header-actions">{actions}</div>}
        </div>
        <h1 className="large-title">{title}</h1>
      </header>
    </>
  );
}

// ── Lege toestand ────────────────────────────────────────────
export function Empty({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="e-art">{icon}</div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

// ── Confetti (klein feestje als alles af is) ─────────────────
const CONFETTI_COLORS = ['#3FA57E', '#F2B33D', '#E4572E', '#2F6FED', '#E84393', '#8E5CD9'];
export function Confetti({ fire }: { fire: number }) {
  const [pieces, setPieces] = useState<{ id: number; x: number; c: string; r: number; d: number; s: number }[]>([]);
  const last = useRef(fire);
  useEffect(() => {
    if (fire === last.current) return;
    last.current = fire;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const p = Array.from({ length: 44 }, (_, i) => ({
      id: fire * 100 + i,
      x: Math.random() * 100,
      c: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      r: Math.random() * 720 - 360,
      d: 0.9 + Math.random() * 0.9,
      s: 0.6 + Math.random() * 0.7,
    }));
    setPieces(p);
    const t = setTimeout(() => setPieces([]), 2200);
    return () => clearTimeout(t);
  }, [fire]);
  if (!pieces.length) return null;
  return (
    <div className="confetti" aria-hidden>
      {pieces.map((p) => (
        <motion.i
          key={p.id}
          style={{ left: `${p.x}%`, background: p.c, scale: p.s }}
          initial={{ y: -20, rotate: 0, opacity: 1 }}
          animate={{ y: window.innerHeight * (0.65 + Math.random() * 0.35), rotate: p.r, opacity: [1, 1, 0] }}
          transition={{ duration: p.d + 0.6, ease: [0.2, 0.6, 0.4, 1] }}
        />
      ))}
    </div>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Member } from '../../shared/types.ts';

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(320);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const el = ref.current;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const step of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
    const m = step * pow;
    if (m >= v) return m;
  }
  return v;
}

/** Pad voor een staaf met alleen bovenaan afgeronde hoeken (onderkant op de basislijn). */
function topRounded(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export interface Bucket {
  key: string;
  label: string; // tooltip-titel
  tick: string; // as-label ('' = geen)
  values: Record<string, number>; // memberId → waarde
}

export function StackedColumns({ buckets, members, height = 168, unit = 'klusjes' }: { buckets: Bucket[]; members: Member[]; height?: number; unit?: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const axisW = 26;
  const plotW = Math.max(50, width - axisW);
  const topPad = 10;
  const plotH = height - 22 - topPad;
  const n = buckets.length;
  const gap = n > 20 ? 2 : n > 10 ? 4 : 10;
  const barW = Math.max(3, (plotW - gap * (n - 1)) / n);
  const totals = buckets.map((b) => members.reduce((a, m) => a + (b.values[m.id] ?? 0), 0));
  const max = niceMax(Math.max(1, ...totals));
  const y = (v: number) => topPad + plotH - (v / max) * plotH;

  useEffect(() => {
    if (active === null) return;
    const off = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setActive(null);
    };
    window.addEventListener('pointerdown', off);
    return () => window.removeEventListener('pointerdown', off);
  }, [active, ref]);

  const tipBucket = active !== null ? buckets[active] : null;
  const tipX = active !== null ? axisW + active * (barW + gap) + barW / 2 : 0;

  return (
    <div ref={ref} style={{ position: 'relative', marginTop: 14 }} onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}>
      <svg width={width} height={height} role="img" aria-label={`Staafdiagram: ${unit} per periode, gestapeld per persoon`}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={axisW} x2={width} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" strokeWidth={1} strokeDasharray={f === 0 ? undefined : '2 4'} />
            <text x={axisW - 8} y={y(max * f) + 4} textAnchor="end" fontSize="11" fill="var(--text-3)" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {Math.round(max * f)}
            </text>
          </g>
        ))}
        {buckets.map((b, i) => {
          const x = axisW + i * (barW + gap);
          let acc = 0;
          const segs = members
            .map((m) => ({ m, v: b.values[m.id] ?? 0 }))
            .filter((s) => s.v > 0);
          return (
            <g key={b.key}>
              {active === i && <rect x={x - Math.min(gap, 4)} y={topPad - 4} width={barW + Math.min(gap, 4) * 2} height={plotH + 8} rx={6} fill="var(--fill)" />}
              {segs.map((s, si) => {
                const y0 = y(acc);
                acc += s.v;
                const y1 = y(acc);
                const h = Math.max(1, y0 - y1 - (si > 0 ? 2 : 0));
                const isTop = si === segs.length - 1;
                return isTop ? (
                  <path key={s.m.id} d={topRounded(x, y1, barW, h, 4)} style={{ fill: s.m.color }} />
                ) : (
                  <rect key={s.m.id} x={x} y={y1} width={barW} height={h} style={{ fill: s.m.color }} />
                );
              })}
              {b.tick && (
                <text x={i === n - 1 ? x + barW : x + barW / 2} y={height - 4} textAnchor={i === n - 1 ? 'end' : 'middle'} fontSize="11" fill={active === i ? 'var(--text)' : 'var(--text-3)'} fontWeight={active === i ? 700 : 500}>
                  {b.tick}
                </text>
              )}
              <rect
                x={x - gap / 2}
                y={0}
                width={barW + gap}
                height={height}
                fill="transparent"
                onPointerEnter={(e) => e.pointerType === 'mouse' && setActive(i)}
                onPointerDown={() => setActive(active === i ? null : i)}
                style={{ cursor: 'pointer' }}
              />
            </g>
          );
        })}
      </svg>
      {tipBucket && (
        <div
          className="chart-tip"
          style={{
            left: Math.min(Math.max(0, tipX - 70), width - 150),
            top: -8,
            transform: 'translateY(-100%)',
          }}
        >
          <div className="tt">{tipBucket.label}</div>
          {members.map((m) => (
            <div className="row" key={m.id}>
              <i style={{ background: m.color }} /> {m.name} <b>{tipBucket.values[m.id] ?? 0}</b>
            </div>
          ))}
          {members.length > 1 && (
            <div className="row" style={{ borderTop: '0.5px solid var(--line)', marginTop: 4, paddingTop: 4 }}>
              Totaal <b>{totals[active!]}</b>
            </div>
          )}
        </div>
      )}
      <table className="sr-only">
        <thead>
          <tr>
            <th>Periode</th>
            {members.map((m) => (
              <th key={m.id}>{m.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {buckets.map((b) => (
            <tr key={b.key}>
              <td>{b.label}</td>
              {members.map((m) => (
                <td key={m.id}>{b.values[m.id] ?? 0}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Eén horizontale balk met het aandeel per persoon, direct gelabeld. */
export function ShareBar({ rows }: { rows: { member: Member; value: number; sub: string }[] }) {
  const sum = rows.reduce((a, r) => a + r.value, 0);
  return (
    <div className="mt-12">
      <div className="split-bar" style={{ height: 14 }} role="img" aria-label={rows.map((r) => `${r.member.name}: ${r.sub}`).join('; ')}>
        {sum === 0 ? (
          <span style={{ flexGrow: 1, background: 'var(--fill-2)' }} />
        ) : (
          rows.filter((r) => r.value > 0).map((r) => <span key={r.member.id} style={{ flexGrow: r.value, background: r.member.color }} />)
        )}
      </div>
      <div className="stack mt-12" style={{ gap: 8 }}>
        {rows.map((r) => (
          <div key={r.member.id} className="row" style={{ fontSize: 14.5 }}>
            <i style={{ width: 10, height: 10, borderRadius: 3, background: r.member.color, display: 'inline-block' }} />
            <span style={{ fontWeight: 600 }}>{r.member.name}</span>
            <span className="muted" style={{ marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' }}>
              {r.sub}
            </span>
            <b style={{ minWidth: 44, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{sum ? Math.round((r.value / sum) * 100) : 0}%</b>
          </div>
        ))}
      </div>
    </div>
  );
}

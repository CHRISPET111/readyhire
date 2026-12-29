import { isoMonth } from "@/modules/shared/time";

export function Pips({ n, max = 5 }: { n: number | null; max?: number }) {
  return (
    <div className="pips" aria-hidden="true">
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={n !== null && i < n ? "on" : ""} />
      ))}
    </div>
  );
}

export function Meter({ value, label }: { value: number | null; label?: string }) {
  return (
    <div className="meter" role="img" aria-label={label ?? (value === null ? "unknown" : `${Math.round(value)} of 100`)}>
      <i style={{ width: `${value ?? 0}%`, opacity: value === null ? 0.25 : 1 }} />
    </div>
  );
}

/** Fill the last 12 calendar months so empty months show as gaps, not missing bars. */
export function last12(counts: { m: string; n: number }[], now: Date): { m: string; n: number }[] {
  const map = new Map(counts.map((c) => [c.m, c.n]));
  const out: { m: string; n: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const m = isoMonth(d);
    out.push({ m, n: map.get(m) ?? 0 });
  }
  return out;
}

export function MonthBars({ data, color, title }: { data: { m: string; n: number }[]; color: string; title: string }) {
  const max = Math.max(1, ...data.map((d) => d.n));
  const total = data.reduce((a, d) => a + d.n, 0);
  const w = 260, h = 70, bw = w / data.length;
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${w} ${h + 16}`} width="100%" role="img" aria-label={`${title}: ${total} in 12 months`}>
        {data.map((d, i) => {
          const bh = d.n ? Math.max(4, (d.n / max) * h) : 1;
          return (
            <g key={d.m}>
              <rect x={i * bw + 2} y={h - bh} width={bw - 4} height={bh} rx={2} fill={color} opacity={d.n ? 1 : 0.3}>
                <title>{`${d.m}: ${d.n}`}</title>
              </rect>
              {i % 3 === 0 && (
                <text x={i * bw + bw / 2} y={h + 12} fontSize="9" textAnchor="middle" fill="currentColor" opacity="0.6">
                  {d.m.slice(2)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="small muted">
        {title}: {total} in 12 months (counts by role, no names)
      </figcaption>
    </figure>
  );
}

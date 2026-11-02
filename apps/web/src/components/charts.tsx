import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtDate, fmtNumber } from '../lib/format';

/** Fixed series order: your app is always blue; competitors take the next hues in a stable order. */
export const SERIES = ['var(--you)', 'var(--rival-1)', 'var(--rival-2)', 'var(--rival-3)', 'var(--rival-4)'];
export const MAX_SERIES = SERIES.length;

/**
 * Stable color assignment: your app is slot 1, competitors follow in alphabetical order, so a
 * competitor keeps its color on every chart. Past the palette, extra apps fall back to muted ink.
 */
export function seriesColors(apps: { id: string; name: string; isOwn?: boolean }[]): Map<string, string> {
  const own = apps.filter((a) => a.isOwn);
  const others = apps.filter((a) => !a.isOwn).sort((a, b) => a.name.localeCompare(b.name));
  const map = new Map<string, string>();
  own.forEach((a) => map.set(a.id, SERIES[0]));
  others.forEach((a, i) => map.set(a.id, SERIES[i + 1] ?? 'var(--ink-3)'));
  return map;
}

export interface Series {
  id: string;
  name: string;
  color: string;
  isOwn?: boolean;
}

interface Row {
  date: string;
  [seriesId: string]: number | null | string;
}

const axisTick = { fill: 'var(--ink-3)', fontSize: 12 };

function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <div className="chart-legend">
      {series.map((s) => (
        <span key={s.id}>
          <i style={{ background: s.color }} />
          {s.name}
          {s.isOwn ? ' (you)' : ''}
        </span>
      ))}
    </div>
  );
}

function Tip({ active, payload, label, series, format }: any) {
  if (!active || !payload?.length) return null;
  const byKey = new Map(payload.map((p: any) => [p.dataKey, p.value]));
  return (
    <div className="chart-tip">
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{fmtDate(label)}</div>
      {(series as Series[]).map((s) => (
        <div className="row" key={s.id}>
          <span>
            <i style={{ background: s.color }} />
            {s.name}
          </span>
          <span className="num">{format(byKey.get(s.id) as number | null | undefined)}</span>
        </div>
      ))}
    </div>
  );
}

/** Merges per-series points into one row per day (last value of the day wins). */
export function mergeByDay(points: { seriesId: string; at: string; value: number | null }[]): Row[] {
  const rows = new Map<string, Row>();
  for (const p of points) {
    const date = p.at.slice(0, 10);
    const row = rows.get(date) ?? { date };
    row[p.seriesId] = p.value;
    rows.set(date, row);
  }
  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Rank over time. The axis is inverted so #1 sits at the top and climbing reads as going up. */
export function RankChart({ data, series, depth }: { data: Row[]; series: Series[]; depth: number }) {
  const ranks = data.flatMap((r) => series.map((s) => r[s.id])).filter((v): v is number => typeof v === 'number');
  const worst = ranks.length ? Math.max(...ranks) : 10;
  const domainMax = Math.min(depth, Math.max(10, Math.ceil(worst * 1.15)));
  // Always label #1, then round steps, so the top of the chart reads as "first place".
  const step = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => domainMax / s <= 5) ?? 50;
  const ticks = [1, ...Array.from({ length: Math.floor(domainMax / step) }, (_, i) => (i + 1) * step).filter((t) => t > 1)];
  return (
    <div>
      <Legend series={series} />
      <div style={{ height: 260 }}>
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="var(--rule)" vertical={false} />
            <XAxis dataKey="date" tickFormatter={fmtDate} tick={axisTick} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis
              reversed
              domain={[1, domainMax]}
              ticks={ticks}
              allowDecimals={false}
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => `#${v}`}
              width={48}
            />
            <Tooltip
              content={<Tip series={series} format={(v: number | null | undefined) => (v == null ? `Not in top ${depth}` : `#${v}`)} />}
              cursor={{ stroke: 'var(--rule-strong)' }}
            />
            {series.map((s) => (
              <Line
                key={s.id}
                type="linear"
                dataKey={s.id}
                stroke={s.color}
                strokeWidth={2}
                dot={data.length <= 2 ? { r: 4, strokeWidth: 2, stroke: 'var(--surface)', fill: s.color } : false}
                activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--surface)' }}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Generic value-over-time chart (visibility score, rating count). */
export function ValueChart({
  data,
  series,
  format = (v) => fmtNumber(v),
  domain,
  height = 260,
}: {
  data: Row[];
  series: Series[];
  format?: (v: number | null | undefined) => string;
  domain?: [number | 'auto', number | 'auto'];
  height?: number;
}) {
  return (
    <div>
      <Legend series={series} />
      <div style={{ height }}>
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="var(--rule)" vertical={false} />
            <XAxis dataKey="date" tickFormatter={fmtDate} tick={axisTick} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis domain={domain ?? ['auto', 'auto']} tick={axisTick} axisLine={false} tickLine={false} width={56} tickFormatter={(v) => format(v)} />
            <Tooltip content={<Tip series={series} format={format} />} cursor={{ stroke: 'var(--rule-strong)' }} />
            {series.map((s) => (
              <Line
                key={s.id}
                type="linear"
                dataKey={s.id}
                stroke={s.color}
                strokeWidth={2}
                dot={data.length <= 2 ? { r: 4, strokeWidth: 2, stroke: 'var(--surface)', fill: s.color } : false}
                activeDot={{ r: 5, strokeWidth: 2, stroke: 'var(--surface)' }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

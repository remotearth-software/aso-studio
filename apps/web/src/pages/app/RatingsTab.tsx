import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type AppDetail } from '../../api/client';
import { mergeByDay, SERIES, ValueChart } from '../../components/charts';
import { Empty, ErrorBanner, Loading } from '../../components/ui';
import { fmtCompact } from '../../lib/format';

/** Rating count and average rating are different scales, so they get separate charts (never a dual axis). */
export function RatingsTab({ app }: { app: AppDetail }) {
  const [days, setDays] = useState(180);
  const q = useQuery({ queryKey: ['ratings', app.id, days], queryFn: () => api.ratings(app.id, days) });
  const color = app.isOwn ? SERIES[0] : 'var(--ink-2)';

  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorBanner error={q.error} onRetry={() => q.refetch()} />;
  const rows = q.data!;
  if (!rows.length)
    return (
      <div className="panel">
        <Empty title="No rating history yet">Ratings are recorded with each daily listing check.</Empty>
      </div>
    );

  const count = mergeByDay(rows.map((r) => ({ seriesId: 'count', at: r.capturedAt, value: r.ratingCount })));
  const avg = mergeByDay(rows.map((r) => ({ seriesId: 'avg', at: r.capturedAt, value: r.rating })));
  const first = rows.find((r) => r.ratingCount != null)?.ratingCount ?? 0;
  const last = [...rows].reverse().find((r) => r.ratingCount != null)?.ratingCount ?? 0;

  return (
    <div className="stack">
      <div className="actions" style={{ justifyContent: 'space-between' }}>
        <p className="muted small" style={{ margin: 0 }}>
          {last - first > 0 ? `${fmtCompact(last - first)} new ratings in this period.` : 'No new ratings in this period.'}
        </p>
        <div className="segmented" role="group" aria-label="Time range">
          {[30, 90, 180, 365].map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>
              {d === 365 ? '1 year' : `${d} days`}
            </button>
          ))}
        </div>
      </div>
      <section className="panel">
        <div className="panel-head">
          <h2>Number of ratings</h2>
        </div>
        <div className="panel-pad">
          <ValueChart data={count} series={[{ id: 'count', name: 'Ratings', color }]} format={fmtCompact} />
        </div>
      </section>
      <section className="panel">
        <div className="panel-head">
          <h2>Average rating</h2>
        </div>
        <div className="panel-pad">
          <ValueChart
            data={avg}
            series={[{ id: 'avg', name: 'Average rating', color }]}
            domain={[1, 5]}
            height={200}
            format={(v) => (v == null ? '–' : v.toFixed(2))}
          />
        </div>
      </section>
    </div>
  );
}

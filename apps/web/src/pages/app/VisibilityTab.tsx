import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, type AppDetail } from '../../api/client';
import { mergeByDay, seriesColors, ValueChart, type Series } from '../../components/charts';
import { Empty, ErrorBanner, Loading } from '../../components/ui';

export function VisibilityTab({ app }: { app: AppDetail }) {
  const [days, setDays] = useState(90);
  const q = useQuery({ queryKey: ['visibility', app.id, days], queryFn: () => api.visibility(app.id, days) });

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Visibility over time</h2>
        <div className="segmented" role="group" aria-label="Time range">
          {[30, 90, 180, 365].map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>
              {d === 365 ? '1 year' : `${d} days`}
            </button>
          ))}
        </div>
      </div>
      <div className="panel-pad">
        <p className="muted small" style={{ marginTop: 0, maxWidth: '72ch' }}>
          Visibility estimates the share of search traffic you capture across your tracked keywords, from 0 (not ranking) to 100 (#1 for
          every keyword). Popular keywords count more. {app.isOwn && app.competitors.length > 0 && 'Competitors are scored on the same keywords.'}
        </p>
        {q.isLoading ? (
          <Loading />
        ) : q.isError ? (
          <ErrorBanner error={q.error} onRetry={() => q.refetch()} />
        ) : (
          (() => {
            const lines = q.data!;
            const appsMeta = lines.map((l) => ({ id: l.appId, name: l.name, isOwn: l.appId === (app.isOwn ? app.id : app.competitorOfId) }));
            const colors = seriesColors(appsMeta);
            const series: Series[] = appsMeta.map((a) => ({ id: a.id, name: a.name, color: colors.get(a.id)!, isOwn: a.isOwn }));
            const data = mergeByDay(lines.flatMap((l) => l.points.map((p) => ({ seriesId: l.appId, at: p.date, value: p.score }))));
            if (!data.length) return <Empty title="No ranking data yet">Track some keywords and the first score appears after the next check.</Empty>;
            return <ValueChart data={data} series={series} domain={[0, 'auto']} format={(v) => (v == null ? '–' : v.toFixed(1))} />;
          })()
        )}
      </div>
    </section>
  );
}

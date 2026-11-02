import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { useToast } from '../components/toast';
import { Empty, ErrorBanner, Loading, StatusBadge } from '../components/ui';
import { storeName, timeAgo } from '../lib/format';

const opLabel: Record<string, string> = {
  search: 'Search results (rankings)',
  app: 'App listings',
  suggest: 'Autocomplete (popularity)',
};

const queueLabel: Record<string, string> = {
  ranks: 'Rank checks',
  metrics: 'Keyword scoring',
  snapshots: 'Listing snapshots',
};

export function HealthPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const scrapers = useQuery({ queryKey: ['scrapers'], queryFn: api.scrapers, refetchInterval: 30_000 });
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: api.jobs, refetchInterval: 10_000 });

  const runDue = useMutation({
    mutationFn: api.runDue,
    onSuccess: (r) => {
      const n = r.ranks + r.snapshots + r.metrics;
      toast(n ? `Queued ${r.ranks} rank checks, ${r.snapshots} listing snapshots and ${r.metrics} keyword scores.` : 'Everything is already up to date.');
      qc.invalidateQueries({ queryKey: ['jobs'] });
    },
    onError: (e) => toast((e as Error).message, 'error'),
  });
  const retry = useMutation({
    mutationFn: api.retryFailed,
    onSuccess: () => {
      toast('Failed tasks queued again.');
      qc.invalidateQueries({ queryKey: ['jobs'] });
    },
    onError: (e) => toast((e as Error).message, 'error'),
  });

  const anyBroken = scrapers.data?.some((s) => s.status === 'down' || s.status === 'degraded');

  return (
    <>
      <div className="page-head">
        <div>
          <h1>System health</h1>
          <p>Whether store data is coming through correctly, and what’s waiting in the background queue.</p>
        </div>
        <div className="actions">
          <button className="btn quiet" onClick={() => runDue.mutate()} disabled={runDue.isPending}>
            Run daily refresh now
          </button>
        </div>
      </div>

      <div className="stack">
        {anyBroken && (
          <div className="banner error" role="alert">
            <div>
              Some store requests are failing. If it lasts more than a few hours, the store probably changed its pages: update the scraper
              packages with <code>npm update google-play-scraper -w apps/api</code>, or check your internet connection. Rank history is not
              recorded for checks that fail, so your charts stay accurate.
            </div>
          </div>
        )}

        <section className="panel">
          <div className="panel-head">
            <h2>Store connections, last 24 hours</h2>
          </div>
          {scrapers.isLoading ? (
            <Loading />
          ) : scrapers.isError ? (
            <div className="panel-pad">
              <ErrorBanner error={scrapers.error} onRetry={() => scrapers.refetch()} />
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Store</th>
                    <th>Data</th>
                    <th>Status</th>
                    <th className="r">Requests</th>
                    <th className="r">Failed</th>
                    <th className="r">Empty</th>
                    <th className="r">Avg time</th>
                    <th>Last success</th>
                    <th>Last error</th>
                  </tr>
                </thead>
                <tbody>
                  {scrapers.data!.map((s) => (
                    <tr key={`${s.store}-${s.operation}`}>
                      <td>{storeName(s.store)}</td>
                      <td>{opLabel[s.operation] ?? s.operation}</td>
                      <td>
                        <StatusBadge status={s.status} />
                      </td>
                      <td className="r num">{s.total}</td>
                      <td className="r num">{s.failed}</td>
                      <td className="r num" title="Returned no results">
                        {s.suspicious}
                      </td>
                      <td className="r num">{s.avgMs != null ? `${(s.avgMs / 1000).toFixed(1)} s` : '–'}</td>
                      <td className="small muted">{timeAgo(s.lastOkAt)}</td>
                      <td className="small" style={{ maxWidth: 280 }}>
                        {s.lastError ? (
                          <>
                            <span className="muted">{timeAgo(s.lastError.at)}: </span>
                            {s.lastError.message}
                          </>
                        ) : (
                          <span className="muted">None</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Background tasks</h2>
            {jobs.data && jobs.data.failures.length > 0 && (
              <button className="btn quiet small" onClick={() => retry.mutate()} disabled={retry.isPending}>
                Retry failed tasks
              </button>
            )}
          </div>
          {jobs.isLoading ? (
            <Loading />
          ) : jobs.isError ? (
            <div className="panel-pad">
              <ErrorBanner error={jobs.error} onRetry={() => jobs.refetch()} />
            </div>
          ) : (
            <>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th className="r">Waiting</th>
                      <th className="r">Running</th>
                      <th className="r">Retrying</th>
                      <th className="r">Failed</th>
                      <th className="r">Done (7 days)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobs.data!.queues.map((q) => (
                      <tr key={q.name}>
                        <td>{queueLabel[q.name] ?? q.name}</td>
                        <td className="r num">{q.waiting}</td>
                        <td className="r num">{q.active}</td>
                        <td className="r num">{q.delayed}</td>
                        <td className="r num" style={{ color: q.failed ? 'var(--down)' : undefined }}>
                          {q.failed}
                        </td>
                        <td className="r num muted">{q.completed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {jobs.data!.failures.length === 0 ? (
                <Empty title="No failed tasks" />
              ) : (
                <ul className="feed" aria-label="Recent failures">
                  {jobs.data!.failures.map((f) => (
                    <li key={`${f.queue}-${f.id}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                        <span style={{ fontWeight: 500 }}>{queueLabel[f.queue] ?? f.queue}</span>
                        <span className="small muted">
                          {f.attempts} attempt{f.attempts === 1 ? '' : 's'}, {timeAgo(f.finishedAt)}
                        </span>
                      </div>
                      <div className="small" style={{ color: 'var(--down)' }}>
                        {f.reason}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { AddAppDialog } from '../components/AddAppDialog';
import { AppIcon, Delta, Empty, ErrorBanner, Loading, RankFigure, ScoreSparkline, StoreTag } from '../components/ui';
import { fieldLabel, timeAgo } from '../lib/format';

export function OverviewPage() {
  const q = useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard, refetchInterval: 30_000 });
  const [adding, setAdding] = useState(false);

  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorBanner error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data!;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <p>How your apps rank today, what moved this week, and what competitors changed.</p>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => setAdding(true)}>
            Add app
          </button>
        </div>
      </div>

      {d.ownApps.length === 0 ? (
        <div className="panel">
          <Empty title="Start with one of your apps" action={<button className="btn" onClick={() => setAdding(true)}>Add your first app</button>}>
            Add an app you publish, then the keywords you want it to rank for. Rankings are checked once a day, and the first check runs right away.
          </Empty>
        </div>
      ) : (
        <div className="stack">
          <section className="panel" aria-labelledby="your-apps">
            <div className="panel-head">
              <h2 id="your-apps">Your apps</h2>
              <span className="small muted">Visibility: share of possible search traffic across your tracked keywords</span>
            </div>
            {d.ownApps.map((a) => (
              <Link key={a.id} to={`/apps/${a.id}`} className="own-app">
                <div className="app-id">
                  <AppIcon src={a.iconUrl} size={44} />
                  <div style={{ minWidth: 0 }}>
                    <div className="name">{a.name}</div>
                    <div className="sub">
                      <StoreTag store={a.store} country={a.country} />
                    </div>
                  </div>
                </div>
                <div className="tally" aria-label="Keyword positions">
                  <span>
                    <b>{a.top3}</b>top 3
                  </span>
                  <span>
                    <b>{a.top10}</b>top 10
                  </span>
                  <span>
                    <b>
                      {a.ranked}/{a.keywords}
                    </b>
                    ranked
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, justifyContent: 'flex-end' }}>
                  <ScoreSparkline points={a.visibilityTrend.map((p) => p.score)} width={110} />
                  <div style={{ textAlign: 'right' }}>
                    <div className="score">{a.visibility.toFixed(1)}</div>
                    <div className="score-label">visibility</div>
                  </div>
                </div>
              </Link>
            ))}
          </section>

          <div className="grid-2">
            <section className="panel" aria-labelledby="movers">
              <div className="panel-head">
                <h2 id="movers">Biggest moves this week</h2>
              </div>
              {d.movers.length === 0 ? (
                <Empty title="No movement yet">Changes show up once there are rankings from at least two different days.</Empty>
              ) : (
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Keyword</th>
                        <th>App</th>
                        <th className="r">Now</th>
                        <th className="r">Change</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.movers.map((m) => (
                        <tr key={`${m.appId}:${m.keywordId}`}>
                          <td>
                            <Link to={`/apps/${m.appId}?keyword=${m.keywordId}`}>{m.term}</Link>
                          </td>
                          <td className="muted">{m.appName}</td>
                          <td className="r">
                            <RankFigure rank={m.rank} />
                          </td>
                          <td className="r">
                            <Delta movement={m.movement} delta={m.delta} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="panel" aria-labelledby="changes">
              <div className="panel-head">
                <h2 id="changes">Listing changes, last 14 days</h2>
              </div>
              {d.recentChanges.length === 0 ? (
                <Empty title="No listing changes">When you or a competitor edits a title, description, screenshots or version, it appears here.</Empty>
              ) : (
                <ul className="feed">
                  {d.recentChanges.map((c) => (
                    <li key={c.id}>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center', minWidth: 0 }}>
                        <AppIcon src={c.app.iconUrl} size={24} />
                        <Link to={`/apps/${c.app.id}/listing`} style={{ fontWeight: 500, textDecoration: 'none' }} className="clamp">
                          {c.app.name}
                        </Link>
                      </div>
                      <div className="small muted">
                        Changed {fieldLabel[c.field]?.toLowerCase() ?? c.field}, {timeAgo(c.detectedAt)}
                      </div>
                      {c.field !== 'description' && c.field !== 'iconUrl' && (
                        <div className="small clamp">
                          {c.oldValue && <span className="diff-old">{c.oldValue}</span>} <span className="diff-new">{c.newValue ?? 'removed'}</span>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
      <AddAppDialog open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

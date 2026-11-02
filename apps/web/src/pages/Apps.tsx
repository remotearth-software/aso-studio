import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, type AppListItem } from '../api/client';
import { AddAppDialog } from '../components/AddAppDialog';
import { AppIcon, Empty, ErrorBanner, Loading, StoreTag } from '../components/ui';
import { fmtCompact, timeAgo } from '../lib/format';

function AppTable({ apps, all, caption }: { apps: AppListItem[]; all: AppListItem[]; caption: string }) {
  const navigate = useNavigate();
  const byId = new Map(all.map((a) => [a.id, a]));
  return (
    <div className="table-wrap">
      <table className="data">
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th>App</th>
            <th>Store</th>
            <th className="r">Keywords</th>
            <th className="r">Visibility</th>
            <th className="r">Rating</th>
            <th className="r">Ratings</th>
            <th>Last checked</th>
          </tr>
        </thead>
        <tbody>
          {apps.map((a) => (
            <tr key={a.id} className="clickable" onClick={() => navigate(`/apps/${a.id}`)}>
              <td>
                <Link to={`/apps/${a.id}`} className="app-id" onClick={(e) => e.stopPropagation()}>
                  <AppIcon src={a.iconUrl} size={32} />
                  <div style={{ minWidth: 0 }}>
                    <div className="name">{a.name}</div>
                    <div className="sub">
                      {a.competitorOfId ? `Competitor of ${byId.get(a.competitorOfId)?.name ?? 'your app'}` : (a.developer ?? a.storeId)}
                    </div>
                  </div>
                </Link>
              </td>
              <td>
                <StoreTag store={a.store} country={a.country} />
              </td>
              <td className="r num">{a.keywordCount}</td>
              <td className="r num">{a.visibility.toFixed(1)}</td>
              <td className="r num">{a.latest?.rating != null ? a.latest.rating.toFixed(2) : '–'}</td>
              <td className="r num">{fmtCompact(a.latest?.ratingCount)}</td>
              <td className="muted small">{timeAgo(a.latest?.capturedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AppsPage() {
  const q = useQuery({ queryKey: ['apps'], queryFn: api.apps });
  const [adding, setAdding] = useState(false);

  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorBanner error={q.error} onRetry={() => q.refetch()} />;
  const all = q.data!;
  const own = all.filter((a) => a.isOwn);
  const competitors = all.filter((a) => !a.isOwn);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Apps</h1>
          <p>Your apps and the competitors you compare them against. Every listing is checked daily for changes.</p>
        </div>
        <button className="btn" onClick={() => setAdding(true)}>
          Add app
        </button>
      </div>

      {all.length === 0 ? (
        <div className="panel">
          <Empty title="No apps yet" action={<button className="btn" onClick={() => setAdding(true)}>Add app</button>}>
            Search by name or paste a Google Play or App Store link.
          </Empty>
        </div>
      ) : (
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Your apps</h2>
            </div>
            {own.length ? <AppTable apps={own} all={all} caption="Your apps" /> : <Empty title="None of the tracked apps are marked as yours" />}
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2>Competitors</h2>
            </div>
            {competitors.length ? (
              <AppTable apps={competitors} all={all} caption="Competitors" />
            ) : (
              <Empty title="No competitors yet">
                Open one of your apps and add the apps you compete with. They’ll be ranked on the same keywords.
              </Empty>
            )}
          </section>
        </div>
      )}
      <AddAppDialog open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

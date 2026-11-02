import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useToast } from '../components/toast';
import { AppIcon, ErrorBanner, Loading, StoreTag } from '../components/ui';
import { fmtCompact, timeAgo } from '../lib/format';
import { CompetitorsTab } from './app/CompetitorsTab';
import { KeywordsTab } from './app/KeywordsTab';
import { ListingTab } from './app/ListingTab';
import { RatingsTab } from './app/RatingsTab';
import { VisibilityTab } from './app/VisibilityTab';

export function AppDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['app', id], queryFn: () => api.app(id) });

  const refresh = useMutation({
    mutationFn: () => api.refreshApp(id),
    onSuccess: () => {
      toast('Refresh queued. Rankings and listing update over the next few minutes.');
      setTimeout(() => qc.invalidateQueries(), 4000);
    },
    onError: (e) => toast((e as Error).message, 'error'),
  });

  const remove = useMutation({
    mutationFn: () => api.deleteApp(id),
    onSuccess: () => {
      toast(`Removed ${q.data?.name}.`);
      qc.invalidateQueries();
      navigate('/apps');
    },
    onError: (e) => toast((e as Error).message, 'error'),
  });

  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorBanner error={q.error} onRetry={() => q.refetch()} />;
  const app = q.data!;
  const base = `/apps/${id}`;

  return (
    <>
      <div className="page-head">
        <div className="app-id" style={{ gap: 16 }}>
          <AppIcon src={app.iconUrl} size={64} alt="" />
          <div style={{ minWidth: 0 }}>
            <h1 style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              {app.name}
              {app.isOwn && <span className="you-mark">Your app</span>}
            </h1>
            <p style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
              <StoreTag store={app.store} country={app.country} />
              {app.competitorOf && (
                <span className="small">
                  Competitor of <NavLink to={`/apps/${app.competitorOf.id}`}>{app.competitorOf.name}</NavLink>
                </span>
              )}
              {app.latest?.rating != null && (
                <span className="small num">
                  {app.latest.rating.toFixed(2)} stars from {fmtCompact(app.latest.ratingCount)} ratings
                </span>
              )}
              <span className="small muted">Checked {timeAgo(app.latest?.capturedAt)}</span>
            </p>
          </div>
        </div>
        <div className="actions">
          <div style={{ textAlign: 'right', marginRight: 8 }}>
            <div className="score">{app.visibility.toFixed(1)}</div>
            <div className="score-label">visibility</div>
          </div>
          <button className="btn quiet" onClick={() => refresh.mutate()} disabled={refresh.isPending}>
            Refresh now
          </button>
          <button
            className="btn danger"
            onClick={() => {
              if (confirm(`Remove ${app.name}? Its ranking history and listing snapshots are deleted too.`)) remove.mutate();
            }}
          >
            Remove
          </button>
        </div>
      </div>

      <nav className="tabs" aria-label="App sections">
        <NavLink to={base} end className={({ isActive }) => (isActive ? 'active' : '')}>
          Keywords
        </NavLink>
        <NavLink to={`${base}/visibility`} className={({ isActive }) => (isActive ? 'active' : '')}>
          Visibility
        </NavLink>
        {app.isOwn && (
          <NavLink to={`${base}/competitors`} className={({ isActive }) => (isActive ? 'active' : '')}>
            Competitors ({app.competitors.length})
          </NavLink>
        )}
        <NavLink to={`${base}/listing`} className={({ isActive }) => (isActive ? 'active' : '')}>
          Listing and changes
        </NavLink>
        <NavLink to={`${base}/ratings`} className={({ isActive }) => (isActive ? 'active' : '')}>
          Ratings
        </NavLink>
      </nav>

      <Routes>
        <Route index element={<KeywordsTab app={app} />} />
        <Route path="visibility" element={<VisibilityTab app={app} />} />
        <Route path="competitors" element={<CompetitorsTab app={app} />} />
        <Route path="listing" element={<ListingTab app={app} />} />
        <Route path="ratings" element={<RatingsTab app={app} />} />
      </Routes>
    </>
  );
}

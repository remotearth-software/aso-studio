import { useQuery } from '@tanstack/react-query';
import { NavLink, Outlet } from 'react-router-dom';
import { api } from './api/client';

const icons = {
  overview: <path d="M2 13V7m4.5 6V3m4.5 10V9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />,
  apps: (
    <>
      <rect x="2" y="2" width="5" height="5" rx="1.4" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <rect x="9" y="2" width="5" height="5" rx="1.4" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <rect x="2" y="9" width="5" height="5" rx="1.4" stroke="currentColor" strokeWidth="1.5" fill="none" />
      <rect x="9" y="9" width="5" height="5" rx="1.4" stroke="currentColor" strokeWidth="1.5" fill="none" />
    </>
  ),
  research: (
    <>
      <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.6" fill="none" />
      <path d="m10.5 10.5 3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  health: <path d="M1.5 8.5h3l2-5 3 9 2-4h3" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" strokeLinecap="round" />,
};

const links = [
  { to: '/', label: 'Overview', icon: icons.overview, end: true },
  { to: '/apps', label: 'Apps', icon: icons.apps },
  { to: '/research', label: 'Keyword research', icon: icons.research },
  { to: '/health', label: 'System health', icon: icons.health },
];

export function Layout() {
  // Light poll so the queue indicator reflects background work.
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: api.jobs, refetchInterval: 10_000 });
  const busy = jobs.data?.queues.reduce((s, q) => s + q.waiting + q.active, 0) ?? 0;
  const failed = jobs.data?.queues.reduce((s, q) => s + q.failed, 0) ?? 0;

  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <NavLink to="/" className="brand">
          <img src="/favicon.svg" width="26" height="26" alt="" />
          ASO Studio
        </NavLink>
        <ul>
          {links.map((l) => (
            <li key={l.to}>
              <NavLink to={l.to} end={l.end} className={({ isActive }) => `link${isActive ? ' active' : ''}`}>
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                  {l.icon}
                </svg>
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className="foot" aria-live="polite">
          {jobs.isError ? 'Server unreachable' : busy > 0 ? `Updating: ${busy} task${busy === 1 ? '' : 's'} queued` : 'All data up to date'}
          {failed > 0 && (
            <div>
              <NavLink to="/health" style={{ color: '#f08a8a' }}>
                {failed} failed task{failed === 1 ? '' : 's'}
              </NavLink>
            </div>
          )}
        </div>
      </nav>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}

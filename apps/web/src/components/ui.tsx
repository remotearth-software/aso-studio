import { useEffect, useRef, type ReactNode } from 'react';
import type { Movement, Store } from '../api/client';
import { storeName } from '../lib/format';

export function AppIcon({ src, size = 36, alt = '' }: { src?: string | null; size?: number; alt?: string }) {
  return src ? (
    <img className="app-icon" src={src} width={size} height={size} alt={alt} loading="lazy" referrerPolicy="no-referrer" />
  ) : (
    <div className="app-icon" style={{ width: size, height: size }} aria-hidden />
  );
}

export function StoreGlyph({ store }: { store: Store }) {
  return store === 'ANDROID' ? (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden>
      <path d="M3 1.5v13l7-6.5z" fill="currentColor" opacity=".55" />
      <path d="M10 8.5 12.8 6 3 1.5zm0 0L3 14.5 12.8 11z" fill="currentColor" />
    </svg>
  ) : (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden>
      <rect x="1" y="1" width="14" height="14" rx="4" fill="currentColor" opacity=".55" />
      <path d="M5 11.5 8 4.5l3 7M6 9h4" stroke="var(--surface)" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function StoreTag({ store, country }: { store: Store; country?: string }) {
  return (
    <span className="store-tag">
      <StoreGlyph store={store} />
      {storeName(store)}
      {country ? ` (${country.toUpperCase()})` : ''}
    </span>
  );
}

export function RankFigure({ rank, depth }: { rank: number | null; depth?: number | null }) {
  if (rank == null) {
    return <span className="rank none">{depth ? `Not in top ${depth}` : 'Not checked'}</span>;
  }
  return (
    <span className={`rank${rank <= 3 ? ' top3' : ''}`} aria-label={`Rank ${rank}`}>
      <span className="hash">#</span>
      {rank}
    </span>
  );
}

export function Delta({ movement, delta, period = 'vs last week' }: { movement: Movement | null; delta: number | null; period?: string }) {
  if (!movement) return <span className="delta flat">—</span>;
  const label =
    movement === 'up'
      ? `Up ${delta} ${period}`
      : movement === 'down'
        ? `Down ${Math.abs(delta ?? 0)} ${period}`
        : movement === 'new'
          ? `Newly ranked ${period}`
          : movement === 'lost'
            ? `Dropped out ${period}`
            : `No change ${period}`;
  const cls = movement === 'up' || movement === 'new' ? 'up' : movement === 'down' || movement === 'lost' ? 'down' : 'flat';
  const text =
    movement === 'up' ? `▲ ${delta}` : movement === 'down' ? `▼ ${Math.abs(delta ?? 0)}` : movement === 'new' ? '▲ new' : movement === 'lost' ? '▼ out' : '=';
  return (
    <span className={`delta ${cls}`} title={label} aria-label={label}>
      {text}
    </span>
  );
}

export function Meter({ value, label }: { value: number | null; label: string }) {
  if (value == null) return <span className="meter pending">Analyzing…</span>;
  return (
    <span className="meter" title={`${label}: ${value} of 100`}>
      <span className="num">{value}</span>
      <span className="track" aria-hidden>
        <span className="fill" style={{ width: `${value}%` }} />
      </span>
    </span>
  );
}

const statusMeta = {
  ok: { label: 'Working', color: 'var(--ok-dot)', shape: 'check' },
  degraded: { label: 'Degraded', color: 'var(--warn-dot)', shape: 'warn' },
  down: { label: 'Failing', color: 'var(--bad-dot)', shape: 'cross' },
  idle: { label: 'No calls in 24 h', color: 'var(--ink-3)', shape: 'dot' },
} as const;

export function StatusBadge({ status }: { status: keyof typeof statusMeta }) {
  const m = statusMeta[status];
  return (
    <span className="status">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
        <circle cx="8" cy="8" r="7" fill={m.color} />
        {m.shape === 'check' && <path d="m4.5 8.2 2.3 2.3 4.7-4.8" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" />}
        {m.shape === 'warn' && <path d="M8 4.2v4.6M8 11.2v.4" stroke="#1a1a1a" strokeWidth="1.8" strokeLinecap="round" />}
        {m.shape === 'cross' && <path d="m5.3 5.3 5.4 5.4m0-5.4-5.4 5.4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />}
        {m.shape === 'dot' && <circle cx="8" cy="8" r="2.5" fill="var(--surface)" />}
      </svg>
      {m.label}
    </span>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export const Loading = ({ label = 'Loading…' }: { label?: string }) => (
  <div className="loading" role="status">
    {label}
  </div>
);

export function ErrorBanner({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="banner error" role="alert">
      <div style={{ flex: 1 }}>{(error as Error)?.message ?? 'Something went wrong.'}</div>
      {onRetry && (
        <button className="btn quiet small" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

/** Rank sparkline: inverted axis so climbing toward #1 reads as going up. Gaps where unranked. */
export function RankSparkline({ ranks, width = 96, height = 26 }: { ranks: (number | null)[]; width?: number; height?: number }) {
  const vals = ranks.filter((r): r is number => r != null);
  if (vals.length < 2) return <span className="muted small">{vals.length ? 'Building history' : ''}</span>;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(max - min, 4);
  const x = (i: number) => (i / (ranks.length - 1)) * (width - 4) + 2;
  const y = (r: number) => 3 + ((r - min) / span) * (height - 6);
  let d = '';
  let pen = false;
  ranks.forEach((r, i) => {
    if (r == null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(r).toFixed(1)}`;
    pen = true;
  });
  const lastIdx = ranks.length - 1 - [...ranks].reverse().findIndex((r) => r != null);
  return (
    <svg width={width} height={height} role="img" aria-label={`Rank trend from #${vals[0]} to #${vals[vals.length - 1]}`}>
      <path d={d} fill="none" stroke="var(--you)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(lastIdx)} cy={y(ranks[lastIdx]!)} r="2.5" fill="var(--you)" stroke="var(--surface)" strokeWidth="1.5" />
    </svg>
  );
}

export function ScoreSparkline({ points, width = 140, height = 36 }: { points: number[]; width?: number; height?: number }) {
  if (points.length < 2) return <span className="muted small">Trend appears after two daily checks</span>;
  const max = Math.max(...points, 1);
  const x = (i: number) => (i / (points.length - 1)) * (width - 4) + 2;
  const y = (v: number) => height - 3 - (v / max) * (height - 6);
  const d = points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return (
    <svg width={width} height={height} role="img" aria-label={`Visibility trend, now ${points[points.length - 1]}`}>
      <path d={d} fill="none" stroke="var(--you)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="modal" onClose={onClose} onCancel={onClose} aria-labelledby="modal-title">
      {open && (
        <>
          <div className="modal-head">
            <h2 id="modal-title">{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                <path d="m2 2 10 10M12 2 2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <div className="modal-body">{children}</div>
          {footer && <div className="modal-foot">{footer}</div>}
        </>
      )}
    </dialog>
  );
}

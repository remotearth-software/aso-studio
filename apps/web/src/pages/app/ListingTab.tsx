import { useQuery } from '@tanstack/react-query';
import { api, type AppDetail } from '../../api/client';
import { Empty, ErrorBanner, Loading } from '../../components/ui';
import { fieldLabel, fmtDate, fmtDateTime, fmtNumber } from '../../lib/format';

/** Store character limits, so you can see how much room is left for keywords. */
const LIMITS = { ANDROID: { title: 30, subtitle: 80, description: 4000 }, IOS: { title: 30, subtitle: 30, description: 4000 } } as const;

function Count({ used, max }: { used: number; max: number }) {
  return (
    <span className="small num" style={{ color: used > max ? 'var(--down)' : 'var(--ink-3)' }}>
      {' '}
      ({used} of {max} characters)
    </span>
  );
}

export function ListingTab({ app }: { app: AppDetail }) {
  const limits = LIMITS[app.store];
  const changes = useQuery({ queryKey: ['changes', app.id], queryFn: () => api.changes(app.id) });
  const s = app.latest;

  return (
    <div className="grid-2">
      <section className="panel">
        <div className="panel-head">
          <h2>Current listing</h2>
          {s && <span className="small muted">Captured {fmtDateTime(s.capturedAt)}</span>}
        </div>
        {!s ? (
          <Empty title="Listing not captured yet">The first snapshot is taken within a few minutes of adding the app.</Empty>
        ) : (
          <div className="panel-pad" style={{ display: 'grid', gap: 20 }}>
            <dl className="facts">
              <dt>Title</dt>
              <dd>
                {s.title}
                <Count used={s.title.length} max={limits.title} />
              </dd>
              <dt>{app.store === 'ANDROID' ? 'Short description' : 'Subtitle'}</dt>
              <dd>
                {s.subtitle ?? <span className="muted">Not available</span>}
                {s.subtitle && <Count used={s.subtitle.length} max={limits.subtitle} />}
              </dd>
              <dt>Version</dt>
              <dd>{s.version ?? '–'}</dd>
              <dt>Category</dt>
              <dd>{s.genre ?? '–'}</dd>
              {s.installs && (
                <>
                  <dt>Installs</dt>
                  <dd>{s.installs}</dd>
                </>
              )}
              <dt>Price</dt>
              <dd>{s.price ? `$${s.price.toFixed(2)}` : 'Free'}</dd>
              {s.storeUpdatedAt && (
                <>
                  <dt>Last updated</dt>
                  <dd>{fmtDate(s.storeUpdatedAt)}</dd>
                </>
              )}
              <dt>Ratings</dt>
              <dd className="num">
                {s.rating?.toFixed(2) ?? '–'} from {fmtNumber(s.ratingCount)}
              </dd>
            </dl>
            {s.screenshots.length > 0 && (
              <div className="shots" aria-label="Screenshots">
                {s.screenshots.slice(0, 10).map((src, i) => (
                  <img key={src} src={src} alt={`Screenshot ${i + 1}`} loading="lazy" referrerPolicy="no-referrer" />
                ))}
              </div>
            )}
            <div>
              <div className="small muted" style={{ marginBottom: 6 }}>
                Description ({fmtNumber(s.description.length)} of {fmtNumber(limits.description)} characters)
              </div>
              <div className="prose">{s.description}</div>
            </div>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Change history</h2>
        </div>
        {changes.isLoading ? (
          <Loading />
        ) : changes.isError ? (
          <div className="panel-pad">
            <ErrorBanner error={changes.error} />
          </div>
        ) : changes.data!.length === 0 ? (
          <Empty title="No changes recorded">The listing is compared with the previous day’s every time it’s checked.</Empty>
        ) : (
          <ul className="feed">
            {changes.data!.map((c) => (
              <li key={c.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ fontWeight: 500 }}>{fieldLabel[c.field] ?? c.field}</span>
                  <span className="small muted">{fmtDate(c.detectedAt)}</span>
                </div>
                {c.field === 'iconUrl' ? (
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    {c.oldValue && <img src={c.oldValue} width={40} height={40} className="app-icon" alt="Previous icon" referrerPolicy="no-referrer" />}
                    <span aria-hidden className="muted">
                      to
                    </span>
                    {c.newValue && <img src={c.newValue} width={40} height={40} className="app-icon" alt="New icon" referrerPolicy="no-referrer" />}
                  </div>
                ) : c.field === 'description' || c.field === 'releaseNotes' ? (
                  <details className="small">
                    <summary className="muted" style={{ cursor: 'pointer' }}>
                      Show before and after
                    </summary>
                    <div className="prose diff-old" style={{ marginTop: 8 }}>
                      {c.oldValue}
                    </div>
                    <div className="prose diff-new" style={{ marginTop: 8 }}>
                      {c.newValue}
                    </div>
                  </details>
                ) : (
                  <div className="small">
                    {c.oldValue && <span className="diff-old">{c.oldValue}</span>} <span className="diff-new">{c.newValue ?? 'removed'}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

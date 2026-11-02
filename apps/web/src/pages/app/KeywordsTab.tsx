import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, type AppDetail, type KeywordRow } from '../../api/client';
import { mergeByDay, RankChart, seriesColors, type Series } from '../../components/charts';
import { useToast } from '../../components/toast';
import { Delta, Empty, ErrorBanner, Loading, Meter, RankFigure, RankSparkline } from '../../components/ui';
import { fmtCompact, timeAgo } from '../../lib/format';

type SortKey = 'term' | 'rank' | 'change' | 'bestRank' | 'popularity' | 'difficulty' | 'opportunity';

const columns: { key: SortKey; label: string; right?: boolean; title?: string }[] = [
  { key: 'term', label: 'Keyword' },
  { key: 'rank', label: 'Rank', right: true },
  { key: 'change', label: '7-day change', right: true },
  { key: 'bestRank', label: 'Best', right: true },
  { key: 'popularity', label: 'Popularity', title: 'Estimated search popularity, 0-100, from store autocomplete' },
  { key: 'difficulty', label: 'Difficulty', title: 'How strong the current top 10 is, 0-100' },
  { key: 'opportunity', label: 'Opportunity', right: true, title: 'Popularity discounted by difficulty' },
];

function sortValue(r: KeywordRow, key: SortKey): number | string {
  switch (key) {
    case 'term':
      return r.term;
    case 'rank':
      return r.rank ?? 10_000; // unranked sorts last
    case 'change':
      return r.movement === 'new' ? 1000 : r.movement === 'lost' ? -1000 : (r.change ?? 0);
    case 'bestRank':
      return r.bestRank ?? 10_000;
    default:
      return r[key] ?? -1;
  }
}

function parseTerms(text: string): string[] {
  return [...new Set(text.split(/[\n,]+/).map((t) => t.trim().toLowerCase()).filter(Boolean))];
}

export function KeywordsTab({ app }: { app: AppDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const selected = params.get('keyword');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'rank', dir: 1 });
  const [draft, setDraft] = useState('');

  const q = useQuery({
    queryKey: ['keywords', app.id],
    queryFn: () => api.keywords(app.id),
    // Poll while new keywords are still being checked or analyzed.
    refetchInterval: (query) => (query.state.data?.some((k) => !k.checkedAt || k.popularity == null) ? 4000 : false),
  });

  const add = useMutation({
    mutationFn: (terms: string[]) => api.addKeywords(app.id, terms),
    onSuccess: (r) => {
      setDraft('');
      toast(`Tracking ${r.added} keyword${r.added === 1 ? '' : 's'}. First ranks appear in a moment.`);
      qc.invalidateQueries({ queryKey: ['keywords', app.id] });
    },
    onError: (e) => toast((e as Error).message, 'error'),
  });

  const remove = useMutation({
    mutationFn: (keywordId: string) => api.removeKeyword(app.id, keywordId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['keywords', app.id] }),
    onError: (e) => toast((e as Error).message, 'error'),
  });

  const rows = useMemo(() => {
    const list = [...(q.data ?? [])];
    list.sort((a, b) => {
      const va = sortValue(a, sort.key);
      const vb = sortValue(b, sort.key);
      const cmp = typeof va === 'string' ? va.localeCompare(vb as string) : va - (vb as number);
      return cmp * sort.dir;
    });
    return list;
  }, [q.data, sort]);

  const onSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === 'term' || key === 'rank' || key === 'bestRank' ? 1 : -1 }));

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    const terms = parseTerms(draft);
    if (terms.length) add.mutate(terms);
  };

  const select = (keywordId: string | null) => {
    const next = new URLSearchParams(params);
    if (keywordId && keywordId !== selected) next.set('keyword', keywordId);
    else next.delete('keyword');
    setParams(next, { replace: true });
  };

  return (
    <div className="stack">
      <form className="panel panel-pad" onSubmit={onAdd} style={{ display: 'grid', gap: 10 }}>
        <label className="field">
          <span>Track keywords</span>
          <textarea
            className="textarea"
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="habit tracker, daily routine planner, streak app"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onAdd(e);
            }}
          />
        </label>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span className="hint">
            Separate with commas or new lines. Tracked in the {app.country.toUpperCase()} store
            {app.isOwn && app.competitors.length ? ', for this app and its competitors' : ''}.
          </span>
          <button className="btn" type="submit" disabled={add.isPending || !parseTerms(draft).length}>
            {add.isPending ? 'Adding…' : `Track ${parseTerms(draft).length || ''} keyword${parseTerms(draft).length === 1 ? '' : 's'}`}
          </button>
        </div>
      </form>

      <section className="panel" aria-label="Tracked keywords">
        {q.isLoading ? (
          <Loading />
        ) : q.isError ? (
          <div className="panel-pad">
            <ErrorBanner error={q.error} onRetry={() => q.refetch()} />
          </div>
        ) : rows.length === 0 ? (
          <Empty title="No keywords tracked yet">
            Add the searches you want this app to show up for. Not sure where to start? Use Keyword research to find popular terms with
            beatable competition.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th
                      key={c.key}
                      className={c.right ? 'r' : undefined}
                      title={c.title}
                      aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                    >
                      <button className="sort" type="button" onClick={() => onSort(c.key)}>
                        {c.label}
                        {sort.key === c.key && <span aria-hidden>{sort.dir === 1 ? '↑' : '↓'}</span>}
                      </button>
                    </th>
                  ))}
                  <th>Last 30 days</th>
                  <th>
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <KeywordTableRow
                    key={r.keywordId}
                    row={r}
                    selected={selected === r.keywordId}
                    onSelect={() => select(r.keywordId)}
                    onRemove={() => {
                      if (confirm(`Stop tracking “${r.term}” for ${app.name}?`)) remove.mutate(r.keywordId);
                    }}
                    app={app}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function KeywordTableRow({
  row: r,
  selected,
  onSelect,
  onRemove,
  app,
}: {
  row: KeywordRow;
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
  app: AppDetail;
}) {
  return (
    <>
      <tr className={`clickable${selected ? ' selected' : ''}`} onClick={onSelect} aria-expanded={selected}>
        <td>
          <button
            type="button"
            className="sort"
            style={{ all: 'unset', cursor: 'pointer', fontWeight: 500 }}
            onClick={(e) => {
              e.stopPropagation();
              onSelect();
            }}
          >
            {r.term}
          </button>
          <div className="small muted">{r.checkedAt ? `Checked ${timeAgo(r.checkedAt)}` : 'Checking…'}</div>
        </td>
        <td className="r">{r.checkedAt ? <RankFigure rank={r.rank} depth={r.depth} /> : <span className="muted small">…</span>}</td>
        <td className="r">
          <Delta movement={r.movement} delta={r.change} />
        </td>
        <td className="r num muted">{r.bestRank ? `#${r.bestRank}` : '–'}</td>
        <td>
          <Meter value={r.popularity} label="Popularity" />
        </td>
        <td>
          <Meter value={r.difficulty} label="Difficulty" />
        </td>
        <td className="r num">{r.opportunity ?? '–'}</td>
        <td>
          <RankSparkline ranks={r.sparkline} />
        </td>
        <td className="r">
          <button
            className="icon-btn"
            aria-label={`Stop tracking ${r.term}`}
            title="Stop tracking"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
              <path d="m3 3 8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </td>
      </tr>
      {selected && (
        <tr>
          <td colSpan={columns.length + 2} style={{ padding: 0 }}>
            <KeywordDetail appId={app.id} keywordId={r.keywordId} ownStoreId={app.storeId} competitorStoreIds={app.competitors.map((c) => c.storeId)} />
          </td>
        </tr>
      )}
    </>
  );
}

function KeywordDetail({
  appId,
  keywordId,
  ownStoreId,
  competitorStoreIds,
}: {
  appId: string;
  keywordId: string;
  ownStoreId: string;
  competitorStoreIds: string[];
}) {
  const [days, setDays] = useState(90);
  const q = useQuery({ queryKey: ['history', appId, keywordId, days], queryFn: () => api.keywordHistory(appId, keywordId, days) });

  if (q.isLoading) return <Loading label="Loading history…" />;
  if (q.isError)
    return (
      <div className="detail-panel">
        <ErrorBanner error={q.error} />
      </div>
    );
  const h = q.data!;
  const colors = seriesColors(h.apps);
  const series: Series[] = [...h.apps]
    .sort((a, b) => Number(b.isOwn) - Number(a.isOwn) || a.name.localeCompare(b.name))
    .map((a) => ({ id: a.id, name: a.name, color: colors.get(a.id)!, isOwn: a.isOwn }));
  const data = mergeByDay(h.series.map((s) => ({ seriesId: s.appId, at: s.checkedAt, value: s.rank })));
  const depth = Math.max(...h.series.map((s) => s.depth), 10);
  const top10: { storeId: string; title: string; iconUrl: string | null }[] = h.metrics?.details?.top10 ?? [];
  const details = h.metrics?.details;

  return (
    <div className="detail-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0, fontSize: 'var(--t-md)' }}>Rank history for “{h.keyword.term}”</h3>
        <div className="segmented" role="group" aria-label="Time range">
          {[30, 90, 365].map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>
              {d === 365 ? '1 year' : `${d} days`}
            </button>
          ))}
        </div>
      </div>
      <div className="grid-2">
        <div>
          {data.length ? <RankChart data={data} series={series} depth={depth} /> : <p className="muted">No rank checks in this period yet.</p>}
        </div>
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          {details ? (
            <>
              <dl className="facts">
                <dt>Popularity</dt>
                <dd>
                  {h.metrics!.popularity}{' '}
                  <span className="muted small">
                    {details.popularity?.foundAtPrefix
                      ? `suggested after typing ${details.popularity.foundAtPrefix} letter${details.popularity.foundAtPrefix === 1 ? '' : 's'}`
                      : details.popularity?.partOfLonger
                        ? 'only suggested as part of longer searches'
                        : 'not suggested by the store'}
                  </span>
                </dd>
                <dt>Difficulty</dt>
                <dd>
                  {h.metrics!.difficulty}{' '}
                  <span className="muted small">
                    top 10 average {fmtCompact(details.difficulty?.avgRatingCount)} ratings,{' '}
                    {Math.round((details.difficulty?.titleMatchRate ?? 0) * 100)}% have it in their title
                  </span>
                </dd>
                <dt>Results</dt>
                <dd>{h.metrics!.resultCount} apps</dd>
              </dl>
              {top10.length > 0 && (
                <div>
                  <div className="small muted" style={{ marginBottom: 6 }}>
                    Current top 10
                  </div>
                  <ol style={{ margin: 0, paddingLeft: 22, fontSize: 'var(--t-sm)', display: 'grid', gap: 2 }}>
                    {top10.map((t) => (
                      <li key={t.storeId} style={{ fontWeight: t.storeId === ownStoreId ? 600 : 400 }}>
                        {t.title}
                        {t.storeId === ownStoreId && <span className="you-mark" style={{ marginLeft: 6 }}>This app</span>}
                        {competitorStoreIds.includes(t.storeId) && <span className="muted small"> (competitor)</span>}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </>
          ) : (
            <p className="muted small">Popularity and difficulty are being calculated. This takes about a minute per keyword.</p>
          )}
        </div>
      </div>
    </div>
  );
}

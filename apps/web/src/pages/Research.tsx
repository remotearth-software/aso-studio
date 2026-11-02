import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, type KeywordIdea, type Store } from '../api/client';
import { useToast } from '../components/toast';
import { Empty, ErrorBanner, Loading, Meter } from '../components/ui';
import { storeName } from '../lib/format';

type SortKey = 'term' | 'popularity' | 'difficulty' | 'opportunity' | 'appCount';

function useSorted<T extends KeywordIdea>(rows: T[], initial: SortKey) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: initial, dir: -1 });
  const sorted = useMemo(() => {
    const val = (r: T) => (sort.key === 'term' ? r.term : ((r as any)[sort.key] ?? -1));
    return [...rows].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * sort.dir;
    });
  }, [rows, sort]);
  const header = (key: SortKey, label: string, right = false) => (
    <th className={right ? 'r' : undefined} aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
      <button className="sort" type="button" onClick={() => setSort((s) => ({ key, dir: s.key === key ? ((s.dir * -1) as 1 | -1) : key === 'term' ? 1 : -1 }))}>
        {label}
        {sort.key === key && <span aria-hidden>{sort.dir === 1 ? '↑' : '↓'}</span>}
      </button>
    </th>
  );
  return { sorted, header };
}

/** Shared "select keywords, then analyze or track them" toolbar. */
function SelectionBar({
  selected,
  store,
  country,
  onClear,
}: {
  selected: string[];
  store: Store;
  country: string;
  onClear: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const apps = useQuery({ queryKey: ['apps'], queryFn: api.apps });
  const targets = (apps.data ?? []).filter((a) => a.isOwn && a.store === store && a.country === country);
  const [target, setTarget] = useState('');
  useEffect(() => {
    if (!target && targets[0]) setTarget(targets[0].id);
  }, [targets, target]);

  const analyze = useMutation({
    mutationFn: () => api.analyze(store, selected, country),
    onSuccess: (r) => {
      toast(
        r.queued
          ? `Analyzing ${r.queued} keyword${r.queued === 1 ? '' : 's'}. Each takes about a minute; scores fill in as they finish.`
          : 'Those keywords already have fresh scores.',
      );
      qc.invalidateQueries({ queryKey: ['research'] });
    },
    onError: (e) => toast((e as Error).message, 'error'),
  });
  const track = useMutation({
    mutationFn: () => api.addKeywords(target, selected, country),
    onSuccess: (r) => {
      toast(`Tracking ${r.added} keyword${r.added === 1 ? '' : 's'} for ${targets.find((t) => t.id === target)?.name}.`);
      qc.invalidateQueries();
      onClear();
    },
    onError: (e) => toast((e as Error).message, 'error'),
  });

  return (
    <div className="panel-head" style={{ background: 'var(--surface-2)', flexWrap: 'wrap' }}>
      <span className="small">
        {selected.length ? `${selected.length} selected` : 'Select keywords to analyze or track them'}
        {selected.length > 0 && (
          <button className="btn quiet small" style={{ marginLeft: 8 }} onClick={onClear}>
            Clear
          </button>
        )}
      </span>
      <div className="actions">
        <button className="btn quiet small" disabled={!selected.length || analyze.isPending} onClick={() => analyze.mutate()}>
          Score selected
        </button>
        {targets.length > 0 ? (
          <>
            <select className="select" style={{ height: 28 }} value={target} onChange={(e) => setTarget(e.target.value)} aria-label="App to track for">
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <button className="btn small" disabled={!selected.length || !target || track.isPending} onClick={() => track.mutate()}>
              Track for this app
            </button>
          </>
        ) : (
          <span className="hint">
            Add one of your {storeName(store)} apps in {country.toUpperCase()} to track these.
          </span>
        )}
      </div>
    </div>
  );
}

function SuggestionsPanel() {
  const [params, setParams] = useSearchParams();
  const [store, setStore] = useState<Store>((params.get('store') as Store) || 'ANDROID');
  const [country, setCountry] = useState(params.get('country') || 'ca');
  const [seed, setSeed] = useState(params.get('seed') || '');
  const [deep, setDeep] = useState(false);
  const [submitted, setSubmitted] = useState<{ store: Store; country: string; seed: string; deep: boolean } | null>(
    params.get('seed') ? { store, country, seed: params.get('seed')!, deep: false } : null,
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const q = useQuery({
    queryKey: ['research', 'suggestions', submitted],
    queryFn: () => api.suggestions(submitted!.store, submitted!.seed, submitted!.country, submitted!.deep),
    enabled: !!submitted,
    staleTime: 60_000,
    // Keep polling while selected keywords are being scored.
    refetchInterval: (query) => (query.state.data?.some((k) => selected.has(k.term) && k.popularity == null) ? 5000 : false),
  });
  const { sorted, header } = useSorted(q.data ?? [], 'opportunity');

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!seed.trim()) return;
    setSelected(new Set());
    setSubmitted({ store, country, seed: seed.trim(), deep });
    setParams({ tab: 'ideas', store, country, seed: seed.trim() }, { replace: true });
  };

  const toggle = (term: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(term)) n.delete(term);
      else n.add(term);
      return n;
    });

  return (
    <div className="stack">
      <form className="panel panel-pad" onSubmit={onSubmit} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
        <div className="field">
          <span>Store</span>
          <div className="segmented" role="group" aria-label="Store">
            {(['ANDROID', 'IOS'] as Store[]).map((s) => (
              <button key={s} type="button" aria-pressed={store === s} onClick={() => setStore(s)}>
                {storeName(s)}
              </button>
            ))}
          </div>
        </div>
        <label className="field" style={{ width: 80 }}>
          <span>Country</span>
          <input className="input" value={country} maxLength={2} onChange={(e) => setCountry(e.target.value.toLowerCase())} />
        </label>
        <label className="field" style={{ flex: 1, minWidth: 200 }}>
          <span>Seed keyword</span>
          <input className="input" value={seed} onChange={(e) => setSeed(e.target.value)} placeholder="habit" />
        </label>
        <label className="check" title="Also searches “seed a” through “seed z”. Takes about a minute the first time.">
          <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} />
          Deep search
        </label>
        <button className="btn" type="submit" disabled={!seed.trim() || q.isFetching}>
          {q.isFetching && !q.data ? 'Finding ideas…' : 'Find keywords'}
        </button>
      </form>

      {!submitted ? (
        <div className="panel">
          <Empty title="Find what people search for">
            Enter a word that describes your app. Ideas come from the store’s own autocomplete, which reflects real searches. Score the
            promising ones to see popularity and difficulty.
          </Empty>
        </div>
      ) : q.isLoading ? (
        <div className="panel">
          <Loading label={submitted.deep ? 'Searching 27 autocomplete variations. This takes about a minute the first time…' : 'Finding ideas…'} />
        </div>
      ) : q.isError ? (
        <ErrorBanner error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <section className="panel">
          <SelectionBar selected={[...selected]} store={submitted.store} country={submitted.country} onClear={() => setSelected(new Set())} />
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th style={{ width: 36 }}>
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={sorted.length > 0 && selected.size === sorted.length}
                      onChange={(e) => setSelected(e.target.checked ? new Set(sorted.map((r) => r.term)) : new Set())}
                    />
                  </th>
                  {header('term', 'Keyword')}
                  {header('popularity', 'Popularity')}
                  {header('difficulty', 'Difficulty')}
                  {header('opportunity', 'Opportunity', true)}
                  <th className="r">Results</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.term} className={`clickable${selected.has(r.term) ? ' selected' : ''}`} onClick={() => toggle(r.term)}>
                    <td>
                      <input type="checkbox" checked={selected.has(r.term)} onChange={() => toggle(r.term)} onClick={(e) => e.stopPropagation()} aria-label={`Select ${r.term}`} />
                    </td>
                    <td style={{ fontWeight: 500 }}>{r.term}</td>
                    <td>{r.popularity == null && !selected.has(r.term) ? <span className="muted small">Not scored</span> : <Meter value={r.popularity} label="Popularity" />}</td>
                    <td>{r.difficulty == null && !selected.has(r.term) ? <span className="muted small">–</span> : <Meter value={r.difficulty} label="Difficulty" />}</td>
                    <td className="r num">{r.opportunity ?? '–'}</td>
                    <td className="r num muted">{r.resultCount ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function GapsPanel() {
  const apps = useQuery({ queryKey: ['apps'], queryFn: api.apps });
  const own = (apps.data ?? []).filter((a) => a.isOwn);
  const [appId, setAppId] = useState('');
  const [onlyGaps, setOnlyGaps] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!appId && own[0]) setAppId(own[0].id);
  }, [own, appId]);
  const app = own.find((a) => a.id === appId);

  const q = useQuery({
    queryKey: ['research', 'gaps', appId],
    queryFn: () => api.competitorKeywords(appId),
    enabled: !!appId,
    refetchInterval: (query) => (query.state.data?.keywords.some((k) => selected.has(k.term) && k.popularity == null) ? 5000 : false),
  });
  const rows = (q.data?.keywords ?? []).filter((k) => !onlyGaps || (!k.tracked && !k.inOwnListing));
  const { sorted, header } = useSorted(rows, 'appCount');

  if (apps.isLoading) return <Loading />;
  if (!own.length)
    return (
      <div className="panel">
        <Empty title="Add one of your apps first">Keyword gaps compare your listing with your competitors’ listings.</Empty>
      </div>
    );

  const toggle = (term: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(term)) n.delete(term);
      else n.add(term);
      return n;
    });

  return (
    <div className="stack">
      <div className="panel panel-pad" style={{ display: 'flex', gap: 16, alignItems: 'end', flexWrap: 'wrap' }}>
        <label className="field">
          <span>Your app</span>
          <select className="select" value={appId} onChange={(e) => (setAppId(e.target.value), setSelected(new Set()))}>
            {own.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({storeName(a.store)})
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={onlyGaps} onChange={(e) => setOnlyGaps(e.target.checked)} />
          Only phrases missing from my listing and tracking
        </label>
      </div>
      {q.isError ? (
        <ErrorBanner error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data ? (
        <Loading />
      ) : q.data.competitors === 0 ? (
        <div className="panel">
          <Empty title="No competitors to compare">Add competitors to {app?.name} first. Their titles and descriptions are mined for the phrases they target.</Empty>
        </div>
      ) : (
        <section className="panel">
          <SelectionBar selected={[...selected]} store={app!.store} country={app!.country} onClear={() => setSelected(new Set())} />
          {sorted.length === 0 ? (
            <Empty title="No gaps found">Every phrase your competitors share is already in your listing or tracked.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>
                      <span className="visually-hidden">Select</span>
                    </th>
                    {header('term', 'Phrase')}
                    {header('appCount', `Used by (of ${q.data!.competitors})`, true)}
                    <th className="r">In titles</th>
                    {header('popularity', 'Popularity')}
                    {header('difficulty', 'Difficulty')}
                    <th>Your status</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => (
                    <tr key={r.term} className={`clickable${selected.has(r.term) ? ' selected' : ''}`} onClick={() => toggle(r.term)}>
                      <td>
                        <input type="checkbox" checked={selected.has(r.term)} onChange={() => toggle(r.term)} onClick={(e) => e.stopPropagation()} aria-label={`Select ${r.term}`} />
                      </td>
                      <td style={{ fontWeight: 500 }}>{r.term}</td>
                      <td className="r num">{r.appCount}</td>
                      <td className="r num">{r.inTitles || '–'}</td>
                      <td>{r.popularity == null && !selected.has(r.term) ? <span className="muted small">Not scored</span> : <Meter value={r.popularity} label="Popularity" />}</td>
                      <td>{r.difficulty == null && !selected.has(r.term) ? <span className="muted small">–</span> : <Meter value={r.difficulty} label="Difficulty" />}</td>
                      <td className="small">{r.tracked ? 'Tracked' : r.inOwnListing ? 'In your listing' : <span style={{ color: 'var(--warn)' }}>Missing</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export function ResearchPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'gaps' ? 'gaps' : 'ideas';
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Keyword research</h1>
          <p>Find searches worth targeting: popular enough to matter, with a top 10 you can realistically break into.</p>
        </div>
      </div>
      <nav className="tabs" aria-label="Research tools">
        <a href="?tab=ideas" className={tab === 'ideas' ? 'active' : ''} onClick={(e) => (e.preventDefault(), setParams({ tab: 'ideas' }))}>
          Keyword ideas
        </a>
        <a href="?tab=gaps" className={tab === 'gaps' ? 'active' : ''} onClick={(e) => (e.preventDefault(), setParams({ tab: 'gaps' }))}>
          Competitor gaps
        </a>
      </nav>
      {tab === 'ideas' ? <SuggestionsPanel /> : <GapsPanel />}
    </>
  );
}

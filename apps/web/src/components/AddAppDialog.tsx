import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type Store, type StoreSearchResult } from '../api/client';
import { parseStoreInput, storeName } from '../lib/format';
import { useToast } from './toast';
import { AppIcon, ErrorBanner, Modal } from './ui';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Preselect "competitor of this app". */
  competitorOf?: { id: string; store: Store; country: string };
}

export function AddAppDialog({ open, onClose, competitorOf }: Props) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const apps = useQuery({ queryKey: ['apps'], queryFn: api.apps, enabled: open });
  const ownApps = (apps.data ?? []).filter((a) => a.isOwn);

  const [store, setStore] = useState<Store>(competitorOf?.store ?? 'ANDROID');
  const [country, setCountry] = useState(competitorOf?.country ?? 'ca');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<StoreSearchResult[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [role, setRole] = useState<string>(competitorOf ? competitorOf.id : 'own');

  useEffect(() => {
    if (open) {
      setQuery('');
      setResults(null);
      setPicked(null);
      setRole(competitorOf ? competitorOf.id : 'own');
      if (competitorOf) {
        setStore(competitorOf.store);
        setCountry(competitorOf.country);
      }
    }
  }, [open, competitorOf]);

  const search = useMutation({
    mutationFn: () => api.lookup(store, query.trim(), country),
    onSuccess: (r) => {
      setResults(r);
      setPicked(null);
    },
  });

  const create = useMutation({
    mutationFn: (storeId: string) =>
      api.createApp({
        store,
        storeId,
        country,
        isOwn: role === 'own',
        competitorOfId: role === 'own' ? undefined : role,
      }),
    onSuccess: (app) => {
      qc.invalidateQueries();
      toast(`Added ${app.name}. Rankings and listing data arrive within a few minutes.`);
      onClose();
      navigate(`/apps/${app.id}`);
    },
  });

  const parsed = parseStoreInput(query);
  const direct = parsed && (!parsed.store || parsed.store === store) ? parsed.storeId : null;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    if (parsed?.store && parsed.store !== store) setStore(parsed.store);
    if (parsed) {
      setResults(null);
      setPicked(parsed.storeId);
      return;
    }
    search.mutate();
  };

  const pickedId = picked ?? direct;
  const roleOptions = ownApps.filter((a) => a.store === store);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={competitorOf ? 'Add a competitor' : 'Add an app'}
      footer={
        <>
          <button className="btn quiet" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" disabled={!pickedId || create.isPending} onClick={() => pickedId && create.mutate(pickedId)}>
            {create.isPending ? 'Adding…' : role === 'own' ? 'Add app' : 'Add competitor'}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
        <div className="field">
          <span>Store</span>
          <div className="segmented" role="group" aria-label="Store">
            {(['ANDROID', 'IOS'] as Store[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={store === s}
                disabled={!!competitorOf}
                onClick={() => {
                  setStore(s);
                  setResults(null);
                  setPicked(null);
                }}
              >
                {storeName(s)}
              </button>
            ))}
          </div>
        </div>
        <label className="field" style={{ width: 90 }}>
          <span>Country</span>
          <input
            className="input"
            value={country}
            maxLength={2}
            onChange={(e) => setCountry(e.target.value.toLowerCase())}
            disabled={!!competitorOf}
            aria-describedby="country-hint"
          />
        </label>
      </div>
      <span id="country-hint" className="hint" style={{ marginTop: -8 }}>
        Two-letter store country code, like ca, us or gb. Rankings are tracked in this country.
      </span>

      <form onSubmit={onSubmit} className="field">
        <span>Find the app</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            className="input"
            style={{ flex: 1 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="App name, store link, package name or App Store ID"
            autoFocus
          />
          <button className="btn quiet" type="submit" disabled={search.isPending || !query.trim()}>
            {search.isPending ? 'Searching…' : 'Search'}
          </button>
        </div>
        {direct && !results && <span className="hint">Ready to add {direct}.</span>}
      </form>

      {search.isError && <ErrorBanner error={search.error} />}
      {results && results.length === 0 && <p className="muted">No apps match that name. Try the store link instead.</p>}
      {results && results.length > 0 && (
        <ul className="result-list" aria-label="Search results">
          {results.map((r) => (
            <li key={r.storeId}>
              <button type="button" aria-pressed={picked === r.storeId} disabled={!!r.trackedAppId} onClick={() => setPicked(r.storeId)}>
                <AppIcon src={r.iconUrl} size={36} />
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: 'block', fontWeight: 500 }}>{r.title}</span>
                  <span className="small muted">
                    {r.trackedAppId ? 'Already tracked' : (r.developer ?? r.storeId)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <label className="field">
        <span>This app is</span>
        <select className="select" value={role} onChange={(e) => setRole(e.target.value)} disabled={!!competitorOf}>
          <option value="own">One of my apps</option>
          {roleOptions.map((a) => (
            <option key={a.id} value={a.id}>
              A competitor of {a.name}
            </option>
          ))}
        </select>
        {role !== 'own' && <span className="hint">It will start tracking the same keywords as your app, so you can compare positions.</span>}
      </label>

      {create.isError && <ErrorBanner error={create.error} />}
    </Modal>
  );
}

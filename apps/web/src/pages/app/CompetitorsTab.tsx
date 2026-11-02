import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type AppDetail } from '../../api/client';
import { AddAppDialog } from '../../components/AddAppDialog';
import { seriesColors } from '../../components/charts';
import { useToast } from '../../components/toast';
import { AppIcon, Empty } from '../../components/ui';

export function CompetitorsTab({ app }: { app: AppDetail }) {
  const [adding, setAdding] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  const colors = seriesColors(app.competitors.map((c) => ({ id: c.id, name: c.name })));

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteApp(id),
    onSuccess: () => {
      toast('Competitor removed.');
      qc.invalidateQueries();
    },
    onError: (e) => toast((e as Error).message, 'error'),
  });

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Competitors</h2>
        <button className="btn" onClick={() => setAdding(true)}>
          Add competitor
        </button>
      </div>
      {app.competitors.length === 0 ? (
        <Empty title="No competitors yet" action={<button className="btn" onClick={() => setAdding(true)}>Add competitor</button>}>
          Add the apps that show up next to yours in search. They’re ranked on your keywords every day, and their listing changes are recorded.
        </Empty>
      ) : (
        <ul className="feed">
          {[...app.competitors]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => (
              <li key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span aria-hidden style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, background: colors.get(c.id) }} />
                <Link to={`/apps/${c.id}`} className="app-id" style={{ flex: 1 }}>
                  <AppIcon src={c.iconUrl} size={36} />
                  <div style={{ minWidth: 0 }}>
                    <div className="name">{c.name}</div>
                    <div className="sub">{c.developer ?? c.storeId}</div>
                  </div>
                </Link>
                <button
                  className="btn danger small"
                  onClick={() => {
                    if (confirm(`Remove ${c.name}? Its ranking history is deleted too.`)) remove.mutate(c.id);
                  }}
                >
                  Remove
                </button>
              </li>
            ))}
        </ul>
      )}
      {app.competitors.length > 4 && (
        <p className="hint" style={{ padding: '0 20px 16px' }}>
          Charts give the first four competitors (alphabetically) their own color; the rest are shown in gray.
        </p>
      )}
      <AddAppDialog open={adding} onClose={() => setAdding(false)} competitorOf={{ id: app.id, store: app.store, country: app.country }} />
    </section>
  );
}

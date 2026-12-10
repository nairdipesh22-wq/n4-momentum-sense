import { useCallback, useEffect, useMemo } from 'react';
import { markStep } from '../features/demo/journey';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Card, DataState, EmptyState, Grid, PageHeader, StatusBadge } from '../components/ui';
import { FilterBar, type FilterOptions } from '../features/signals/FilterBar';
import { SignalCard } from '../features/signals/SignalCard';
import { SignalDetail } from '../features/signals/SignalDetail';
import { SignalDrawer } from '../features/signals/SignalDrawer';
import { applyFilters, DEFAULT_FILTERS, parseFilters, serializeFilters, type Filters } from '../features/signals/filters';
import { buildSignalViews, type SignalView } from '../features/signals/model';
import { useServiceQuery } from '../hooks';

function filterOptions(views: SignalView[], days: string[]): FilterOptions {
  const brands = new Map<string, { id: string; name: string; count: number }>();
  const cats = new Map<string, { id: string; label: string; count: number }>();
  for (const v of views) {
    const b = brands.get(v.offer.brandId) ?? { id: v.offer.brandId, name: v.offer.brandName, count: 0 };
    b.count += 1; brands.set(b.id, b);
    const c = cats.get(v.category.id) ?? { id: v.category.id, label: v.category.label, count: 0 };
    c.count += 1; cats.set(c.id, c);
  }
  const sorted = [...days].sort();
  return {
    brands: [...brands.values()].sort((a, b) => a.name.localeCompare(b.name)),
    categories: [...cats.values()].sort((a, b) => b.count - a.count),
    minDay: sorted[0] ?? '', maxDay: sorted[sorted.length - 1] ?? '',
  };
}

export function SignalsPage() {
  const state = useServiceQuery(s => Promise.all([s.getOffers(), s.getSignals(), s.getPosters(), s.getCompetitors(), s.getRegionsMetros()]));
  const [params, setParams] = useSearchParams();
  const { offerId } = useParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => markStep('signals'), []);
  useEffect(() => { if (offerId) markStep('details'); }, [offerId]);
  const filters = useMemo(() => parseFilters(params), [params]);
  const setFilters = useCallback((f: Filters) => setParams(serializeFilters(f), { replace: true }), [setParams]);
  const close = useCallback(() => navigate(`/signals${search}`), [navigate, search]);

  return (
    <>
      <PageHeader
        stage="Sense"
        title="Signal Intelligence"
        description="Competitor offers seen on seed accounts. Each signal is one offer ID with every email, SMS and WhatsApp message kept as evidence."
      />
      <DataState state={state}>
        {([offers, signals, posters, competitors, geo]) => {
          const views = buildSignalViews(offers, signals, posters, competitors, geo);
          const options = filterOptions(views, signals.signals.map(s => s.receivedAt.slice(0, 10)));
          const shown = applyFilters(views, filters);
          const open = offerId ? views.find(v => v.offer.id === offerId) : undefined;
          return (
            <>
              <FilterBar filters={filters} options={options} onChange={setFilters} shown={shown.length} total={views.length} />
              {shown.length === 0 ? (
                <EmptyState title="No signals match these filters">
                  Try removing a filter or searching for something broader.{' '}
                  <button type="button" onClick={() => setFilters({ ...DEFAULT_FILTERS })} style={{ border: 0, background: 'none', color: 'var(--color-accent-strong)', cursor: 'pointer', font: 'inherit', textDecoration: 'underline' }}>Clear all filters</button>
                </EmptyState>
              ) : (
                <Grid min={30} gap="lg">
                  {shown.map(v => <SignalCard key={v.offer.id} view={v} selected={v.offer.id === offerId} />)}
                </Grid>
              )}
              <Card title="Sources with no data" subtitle="These sheets exist in the workbook but contain no records, so nothing is shown for them.">
                <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                  {signals.unavailableSources.map(u => <StatusBadge key={u.sheet} tone="neutral">{u.sheet.replace(/_/g, ' ')}: 0 records</StatusBadge>)}
                </div>
              </Card>
              {offerId && (
                <SignalDrawer onClose={close} eyebrow={open ? `${open.offer.brandName} · ${open.offer.id}` : 'Signal'} title={open?.offer.summary ?? 'Signal not found'}>
                  {open ? <SignalDetail view={open} /> : <EmptyState title={`No signal with ID "${offerId}"`}>It may have been removed or the link is wrong. Close this panel to return to the feed.</EmptyState>}
                </SignalDrawer>
              )}
            </>
          );
        }}
      </DataState>
    </>
  );
}

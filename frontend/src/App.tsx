import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { AppShell } from './components/layout';
import { DataServiceProvider } from './services';
import { demoMode } from './services/nxt24';
import { SignalRecordsPage } from './pages/SignalRecordsPage';

// Route-level code splitting keeps Recharts out of the initial bundle.
const OverviewPage = lazy(() => import('./pages/OverviewPage').then(m => ({ default: m.OverviewPage })));
const SignalsPage = lazy(() => import('./pages/SignalsPage').then(m => ({ default: m.SignalsPage })));
const DecisionStudioPage = lazy(() => import('./pages/DecisionStudioPage').then(m => ({ default: m.DecisionStudioPage })));
const HistoryPage = lazy(() => import('./pages/HistoryPage').then(m => ({ default: m.HistoryPage })));

const ConnectedDecision = lazy(() => import('./pages/ConnectedDecision').then(m => ({default: m.ConnectedDecision})));
const ConnectedHistory = lazy(() => import('./pages/ConnectedHistory').then(m => ({default: m.ConnectedHistory})));
const TrendingPage = lazy(() => import('./pages/ConnectedSources').then(m => ({default: m.TrendingPage})));
const LiveWatchPage = lazy(() => import('./pages/ConnectedSources').then(m => ({default: m.LiveWatchPage})));
const ManualSignalsPage = lazy(() => import('./pages/ConnectedSources').then(m => ({default: m.ManualSignalsPage})));
const CulturalPage = lazy(() => import('./pages/ConnectedSources').then(m => ({default: m.CulturalPage})));

function LegacySignalsRedirect() {
  const {offerId} = useParams();
  return <Navigate replace to={offerId ? `/manual-signals?offer=${encodeURIComponent(offerId)}` : '/manual-signals'} />;
}

export default function App() {
  return (
    <DataServiceProvider>
      <BrowserRouter>
        <Suspense fallback={<div role="status" style={{ padding: '2rem' }}>Loading…</div>}>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<Navigate to="/overview" replace />} />
              <Route path="/overview" element={<OverviewPage />} />
              <Route path="/signals/:offerId?" element={demoMode ? <SignalsPage /> : <LegacySignalsRedirect />} />
              <Route path="/decision-studio/:offerId?" element={demoMode ? <DecisionStudioPage /> : <ConnectedDecision />} />
              <Route path="/history" element={demoMode ? <HistoryPage /> : <ConnectedHistory />} />
              {!demoMode && <>
                <Route path="/trending" element={<TrendingPage />} />
                <Route path="/live-watch" element={<LiveWatchPage />} />
                <Route path="/manual-signals" element={<ManualSignalsPage />} />
                <Route path="/cultural-events" element={<CulturalPage />} />
                <Route path="/signal-records" element={<SignalRecordsPage />} />
              </>}
              <Route path="*" element={<Navigate to="/overview" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </DataServiceProvider>
  );
}

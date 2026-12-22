import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Layout } from './components/Layout.tsx';
import { QuickSyncProvider } from './contexts/QuickSyncContext.tsx';
import { HomePage } from './pages/HomePage.tsx';

// Code-split secondary routes to keep initial bundle lean
const PairPage = lazy(() => import('./pages/PairPage.tsx').then((m) => ({ default: m.PairPage })));
const DevicePage = lazy(() => import('./pages/DevicePage.tsx').then((m) => ({ default: m.DevicePage })));
const SendPage = lazy(() => import('./pages/SendPage.tsx').then((m) => ({ default: m.SendPage })));
const ReceivePage = lazy(() => import('./pages/ReceivePage.tsx').then((m) => ({ default: m.ReceivePage })));
const HistoryPage = lazy(() => import('./pages/HistoryPage.tsx').then((m) => ({ default: m.HistoryPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage.tsx').then((m) => ({ default: m.SettingsPage })));
const HelpPage = lazy(() => import('./pages/HelpPage.tsx').then((m) => ({ default: m.HelpPage })));

function PageLoader() {
  return (
    <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
      Loading view…
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <QuickSyncProvider>
          <Layout>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/pair" element={<PairPage />} />
                <Route path="/device" element={<DevicePage />} />
                <Route path="/send" element={<SendPage />} />
                <Route path="/receive" element={<ReceivePage />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/help" element={<HelpPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </Layout>
        </QuickSyncProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

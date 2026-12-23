import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Layout } from './components/Layout.tsx';
import { QuickSyncProvider } from './contexts/QuickSyncContext.tsx';
import { HomePage } from './pages/HomePage.tsx';

const PairPage = lazy(() => import('./pages/PairPage.tsx').then((m) => ({ default: m.PairPage })));
const DevicePage = lazy(() => import('./pages/DevicePage.tsx').then((m) => ({ default: m.DevicePage })));
const SendPage = lazy(() => import('./pages/SendPage.tsx').then((m) => ({ default: m.SendPage })));
const ScratchpadPage = lazy(() => import('./pages/ScratchpadPage.tsx').then((m) => ({ default: m.ScratchpadPage })));
const ReceivePage = lazy(() => import('./pages/ReceivePage.tsx').then((m) => ({ default: m.ReceivePage })));
const HistoryPage = lazy(() => import('./pages/HistoryPage.tsx').then((m) => ({ default: m.HistoryPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage.tsx').then((m) => ({ default: m.SettingsPage })));
const HelpPage = lazy(() => import('./pages/HelpPage.tsx').then((m) => ({ default: m.HelpPage })));

const Loader = () => <div className="py-12 text-center font-mono text-xs text-[#5A5852]">Loading…</div>;

export const App: React.FC = () => (
  <ErrorBoundary>
    <BrowserRouter>
      <QuickSyncProvider>
        <Layout>
          <Suspense fallback={<Loader />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/pair" element={<PairPage />} />
              <Route path="/device" element={<DevicePage />} />
              <Route path="/send" element={<SendPage />} />
              <Route path="/scratchpad" element={<ScratchpadPage />} />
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

export default App;

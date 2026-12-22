import React from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Clock, Home, QrCode, Settings } from 'lucide-react';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';
import { QuickSyncLogoMark } from './Logo.tsx';
import { OfflineIndicator } from './PWAInstallButton.tsx';
import { ToastRegion } from './ToastRegion.tsx';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { connectedPeer, incomingPendingCount } = useQuickSync();
  const location = useLocation();

  const desktopLinks = [
    { to: '/send', label: 'Send' },
    { to: '/receive', label: incomingPendingCount > 0 ? `Receive (${incomingPendingCount})` : 'Receive' },
    { to: '/history', label: 'History' },
    { to: '/settings', label: 'Settings' },
    { to: '/help', label: 'Help' },
  ];

  const mobileTabs = [
    { to: '/', label: 'Home', icon: Home },
    { to: '/pair', label: 'Pair', icon: QrCode },
    { to: '/send', label: 'Send', icon: ArrowUpRight },
    { to: '/receive', label: 'Receive', icon: ArrowDownLeft, count: incomingPendingCount },
    { to: '/history', label: 'History', icon: Clock },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F3EF] text-[#111110] dark:bg-[#0E0E0D] dark:text-[#F2F1EC]">
      {/* Architectural 3-zone Top Bar — sharp bottom hairline rule, zero blur/slop */}
      <header className="sticky top-0 z-30 h-14 md:h-16 border-b border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D]">
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-8 px-5 sm:px-8">
          {/* Zone 1: Brand wordmark */}
          <Link
            to="/"
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#111110] dark:text-[#F2F1EC] whitespace-nowrap shrink-0"
          >
            <QuickSyncLogoMark className="w-6 h-6" />
            <span>Quick Sync</span>
          </Link>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5A5852] dark:text-[#9A988F]">
            {desktopLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#111110] dark:hover:text-[#F2F1EC] ${
                    isActive
                      ? 'text-[#111110] dark:text-[#F2F1EC] border-b-2 border-[#FF4F17]'
                      : 'border-b-2 border-transparent'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: 1 sharp primary contextual action */}
          <div className="flex items-center shrink-0">
            {connectedPeer ? (
              <Link
                to="/device"
                className="inline-flex items-center justify-center bg-[#FF4F17] px-4 py-2 font-mono text-xs font-medium tracking-wide text-white hover:bg-[#E03F0C] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                Connected
              </Link>
            ) : (
              <Link
                to="/pair"
                className="inline-flex items-center justify-center bg-[#111110] dark:bg-[#F2F1EC] px-4 py-2 font-mono text-xs font-medium tracking-wide text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                Pair device
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-[1280px] px-5 sm:px-8 pt-6 sm:pt-10 pb-24 md:pb-16">
        {children}
      </main>

      {/* Minimal Architectural Footer */}
      <footer className="hidden md:block border-t border-[#D6D3CB] dark:border-[#2D2C27] py-6">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-8 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
          <p>Quick Sync — Your devices. One connection. Everything in sync.</p>
          <div className="flex items-center gap-5">
            <Link to="/help" className="hover:text-[#111110] dark:hover:text-[#F2F1EC] transition-colors">
              Privacy &amp; Security
            </Link>
            <span aria-hidden="true">/</span>
            <Link to="/settings" className="hover:text-[#111110] dark:hover:text-[#F2F1EC] transition-colors">
              Settings
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar (56px flat sharp surface) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D] grid grid-cols-5"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.to === '/' ? location.pathname === '/' : location.pathname.startsWith(tab.to);
          return (
            <Link
              key={tab.to}
              to={tab.to}
              className={`relative flex flex-col items-center justify-center min-h-[44px] font-mono text-[10px] font-medium transition-colors ${
                active
                  ? 'text-[#FF4F17] border-t-2 border-[#FF4F17] -mt-[1px]'
                  : 'text-[#5A5852] dark:text-[#9A988F] hover:text-[#111110] dark:hover:text-[#F2F1EC]'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
              <span className="mt-1 leading-none">
                {tab.label}
                {tab.count && tab.count > 0 ? ` (${tab.count})` : ''}
              </span>
            </Link>
          );
        })}
      </nav>

      <Link to="/settings" aria-label="Settings" className="sr-only">
        <Settings className="w-4 h-4" /> Settings
      </Link>

      <OfflineIndicator />
      <ToastRegion />
    </div>
  );
};

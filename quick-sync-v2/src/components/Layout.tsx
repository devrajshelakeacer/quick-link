import React from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';
import { HistoryClockIcon, HomeIcon, PairQrIcon, ReceiveArrowIcon, SendArrowIcon, TextDocIcon } from './Icons.tsx';
import { ToastRegion } from './ToastRegion.tsx';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { connectedPeer, incomingPendingCount } = useQuickSync();
  const location = useLocation();

  const navLinks = [
    { to: '/send', label: 'Send' },
    { to: '/scratchpad', label: 'Scratchpad' },
    { to: '/receive', label: incomingPendingCount > 0 ? `Receive (${incomingPendingCount})` : 'Receive' },
    { to: '/history', label: 'History' },
    { to: '/settings', label: 'Settings' },
    { to: '/help', label: 'Help' },
  ];

  const mobileTabs = [
    { to: '/', label: 'Home', icon: HomeIcon },
    { to: '/pair', label: 'Pair', icon: PairQrIcon },
    { to: '/scratchpad', label: 'Pad', icon: TextDocIcon },
    { to: '/send', label: 'Send', icon: SendArrowIcon },
    { to: '/receive', label: 'Recv', icon: ReceiveArrowIcon, count: incomingPendingCount },
    { to: '/history', label: 'Hist', icon: HistoryClockIcon },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F3EF] text-[#111110] dark:bg-[#0E0E0D] dark:text-[#F2F1EC]">
      <header className="sticky top-0 z-30 h-[60px] md:h-[68px] border-b border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D]">
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-4 md:gap-6 px-5 sm:px-8">
          <Link to="/" className="flex items-center shrink-0" aria-label="Quick Link home">
            <img
              src="/quicklink-wordmark.png"
              alt="Quick Link"
              className="h-10 md:h-11 w-auto block"
              width={151}
              height={44}
              fetchPriority="high"
              decoding="async"
            />
          </Link>
          <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5A5852] dark:text-[#9A988F]">
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `py-1 border-b-2 transition-colors ${isActive ? 'text-[#111110] dark:text-[#F2F1EC] border-[#FF4F17]' : 'border-transparent hover:text-[#111110] dark:hover:text-[#F2F1EC]'}`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/settings"
              className="md:hidden inline-flex items-center justify-center border border-[#D6D3CB] dark:border-[#2D2C27] px-2.5 min-h-[34px] font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F] hover:text-[#111110] dark:hover:text-[#F2F1EC]"
            >
              Settings
            </Link>
            <Link
              to={connectedPeer ? '/device' : '/pair'}
              className={`inline-flex items-center justify-center px-3.5 py-1.5 font-mono text-[11px] font-medium min-h-[34px] md:min-h-[36px] whitespace-nowrap shrink-0 transition-colors ${
                connectedPeer
                  ? 'bg-[#FF4F17] text-white hover:bg-[#E03F0C]'
                  : 'bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white'
              }`}
            >
              {connectedPeer ? 'Connected' : 'Pair device'}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-[1280px] px-5 sm:px-8 pt-6 sm:pt-10 pb-24 md:pb-16">{children}</main>

      <footer className="hidden md:block border-t border-[#D6D3CB] dark:border-[#2D2C27] py-6">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-8 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
          <p>Quick Link — Your devices. One connection. Everything in sync.</p>
          <div className="flex gap-5">
            <Link to="/help">Privacy &amp; Security</Link>
            <Link to="/settings">Settings</Link>
          </div>
        </div>
      </footer>

      <nav aria-label="Mobile navigation" className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D] grid grid-cols-6">
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.to === '/' ? location.pathname === '/' : location.pathname.startsWith(tab.to);
          return (
            <Link
              key={tab.to}
              to={tab.to}
              className={`flex flex-col items-center justify-center min-h-[44px] font-mono text-[10px] ${
                active ? 'text-[#FF4F17] border-t-2 border-[#FF4F17] -mt-[1px]' : 'text-[#5A5852] dark:text-[#9A988F]'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span className="mt-1 leading-none">
                {tab.label}
                {tab.count && tab.count > 0 ? ` (${tab.count})` : ''}
              </span>
            </Link>
          );
        })}
      </nav>
      <ToastRegion />
    </div>
  );
};

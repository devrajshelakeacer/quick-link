import React, { useEffect, useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' }> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIOSGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showIOSGuide]);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'card'
            ? 'inline-flex items-center justify-center gap-2 bg-[#111110] dark:bg-[#F2F1EC] px-4 py-2.5 font-mono text-xs font-medium text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white transition-colors min-h-[44px] whitespace-nowrap shrink-0'
            : 'inline-flex items-center justify-center gap-2 border border-[#111110] dark:border-[#F2F1EC] px-4 py-2 font-mono text-xs font-medium text-[#111110] dark:text-[#F2F1EC] hover:bg-[#111110] hover:text-[#F2F1EC] dark:hover:bg-[#F2F1EC] dark:hover:text-[#111110] transition-colors min-h-[40px] whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        Install app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-2 border border-[#111110] dark:border-[#F2F1EC] px-4 py-2 font-mono text-xs font-medium text-[#111110] dark:text-[#F2F1EC] hover:bg-[#111110] hover:text-[#F2F1EC] dark:hover:bg-[#F2F1EC] dark:hover:text-[#111110] transition-colors min-h-[44px] whitespace-nowrap shrink-0"
        >
          <Share className="w-3.5 h-3.5" aria-hidden="true" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0E0D]/75 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm border border-[#111110] dark:border-[#F2F1EC] bg-[#FFFFFF] dark:bg-[#171715] p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <h2 id="ios-install-title" className="font-display text-lg font-bold text-[#111110] dark:text-[#F2F1EC]">
                  Install on iPhone or iPad
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close installation guide"
                  className="p-1 text-[#5A5852] hover:text-[#111110] dark:text-[#9A988F] dark:hover:text-[#F2F1EC]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-[#5A5852] dark:text-[#9A988F] list-decimal list-inside">
                <li>Tap the <strong className="text-[#111110] dark:text-[#F2F1EC]">Share</strong> button in Safari.</li>
                <li>Scroll down and tap <strong className="text-[#111110] dark:text-[#F2F1EC]">Add to Home Screen</strong>.</li>
                <li>Tap <strong className="text-[#111110] dark:text-[#F2F1EC]">Add</strong> to launch Quick Sync standalone.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full bg-[#111110] dark:bg-[#F2F1EC] py-2.5 font-mono text-xs font-medium text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white transition-colors min-h-[44px]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-6 left-5 z-50 flex items-center gap-2 border border-[#FF4F17] bg-[#FFFFFF] dark:bg-[#171715] px-3.5 py-2 font-mono text-xs text-[#111110] dark:text-[#F2F1EC]"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#FF4F17] shrink-0" aria-hidden="true" />
      <span>Offline — app shell cached; pairing requires connectivity.</span>
    </div>
  );
};

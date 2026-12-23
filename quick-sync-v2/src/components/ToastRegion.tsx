import React from 'react';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';
import { CheckIcon, CloseIcon, InfoIcon, WarningIcon } from './Icons.tsx';

export const ToastRegion: React.FC = () => {
  const { toasts, dismissToast } = useQuickSync();
  if (toasts.length === 0) return null;

  return (
    <div aria-live="polite" className="fixed bottom-20 md:bottom-6 right-5 z-50 flex w-[calc(100vw-2.5rem)] max-w-sm flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === 'error' ? 'alert' : 'status'}
          className={`ql-toast-in flex items-start gap-3 border bg-white dark:bg-[#171715] p-3.5 text-sm ${
            t.tone === 'error' ? 'border-[#DC2626]' : t.tone === 'warning' ? 'border-[#FF4F17]' : 'border-[#111110] dark:border-[#F2F1EC]'
          }`}
        >
          {t.tone === 'success' ? (
            <CheckIcon className="w-4 h-4 mt-0.5 text-[#16A34A] shrink-0" />
          ) : t.tone === 'error' || t.tone === 'warning' ? (
            <WarningIcon className={`w-4 h-4 mt-0.5 shrink-0 ${t.tone === 'error' ? 'text-[#DC2626]' : 'text-[#FF4F17]'}`} />
          ) : (
            <InfoIcon className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-medium leading-snug">{t.message}</p>
            {t.recovery && <p className="mt-1 text-xs text-[#5A5852] dark:text-[#9A988F]">{t.recovery}</p>}
          </div>
          <button type="button" onClick={() => dismissToast(t.id)} aria-label="Dismiss notification" className="p-1 opacity-70 hover:opacity-100">
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};

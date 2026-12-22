import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';

export const ToastRegion: React.FC = () => {
  const { toasts, dismissToast } = useQuickSync();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 right-5 z-50 flex w-[calc(100vw-2.5rem)] max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const borderClass =
          toast.tone === 'success'
            ? 'border-[#111110] dark:border-[#F2F1EC]'
            : toast.tone === 'error'
              ? 'border-[#DC2626]'
              : toast.tone === 'warning'
                ? 'border-[#FF4F17]'
                : 'border-[#D6D3CB] dark:border-[#2D2C27]';

        const iconColor =
          toast.tone === 'success'
            ? 'text-[#16A34A]'
            : toast.tone === 'error'
              ? 'text-[#DC2626]'
              : toast.tone === 'warning'
                ? 'text-[#FF4F17]'
                : 'text-[#111110] dark:text-[#F2F1EC]';

        return (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className={`flex items-start gap-3 border bg-[#FFFFFF] dark:bg-[#171715] p-3.5 text-[#111110] dark:text-[#F2F1EC] ${borderClass}`}
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true" />
            ) : toast.tone === 'error' || toast.tone === 'warning' ? (
              <AlertCircle className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true" />
            ) : (
              <Info className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium leading-snug">{toast.message}</p>
              {toast.recovery && (
                <p className="mt-1 text-xs text-[#5A5852] dark:text-[#9A988F] leading-relaxed">{toast.recovery}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-1 text-[#5A5852] hover:text-[#111110] dark:text-[#9A988F] dark:hover:text-[#F2F1EC]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

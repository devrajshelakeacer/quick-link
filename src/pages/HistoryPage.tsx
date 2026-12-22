import React, { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { formatBytes } from '../../packages/shared/index.ts';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';

export const HistoryPage: React.FC = () => {
  const { history, clearHistory } = useQuickSync();
  const [filter, setFilter] = useState<'all' | 'sent' | 'received'>('all');
  const [query, setQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((item) => {
      if (filter !== 'all' && item.direction !== filter) return false;
      if (q && !item.fileName.toLowerCase().includes(q) && !item.peerName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [history, filter, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111110] dark:text-[#F2F1EC]">
            History
          </h1>
          <p className="mt-1.5 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
            LOCAL INDEXEDDB METADATA ONLY · FILE CONTENTS NEVER STORED
          </p>
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="inline-flex items-center gap-2 border border-[#D6D3CB] dark:border-[#2D2C27] px-4 py-2 font-mono text-xs font-medium text-[#111110] dark:text-[#F2F1EC] hover:border-[#DC2626] hover:text-[#DC2626] transition-colors min-h-[40px]"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Clear log
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-6 border-b border-[#D6D3CB] dark:border-[#2D2C27]">
          {(['all', 'sent', 'received'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilter(mode)}
              className={`pb-2.5 font-mono text-xs uppercase tracking-wider border-b-2 -mb-[1px] transition-colors min-h-[38px] ${
                filter === mode
                  ? 'border-[#FF4F17] text-[#111110] dark:text-[#F2F1EC]'
                  : 'border-transparent text-[#5A5852] dark:text-[#9A988F] hover:text-[#111110] dark:hover:text-[#F2F1EC]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        <input
          type="search"
          placeholder="Filter by file or device…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full sm:w-64 border border-[#111110]/25 dark:border-[#F2F1EC]/25 bg-[#FFFFFF] dark:bg-[#171715] px-3.5 py-2 font-mono text-xs text-[#111110] dark:text-[#F2F1EC] placeholder:text-[#9A988F] focus:border-[#FF4F17] focus:outline-none min-h-[40px]"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="border border-dashed border-[#111110]/25 dark:border-[#F2F1EC]/25 p-14 text-center text-sm text-[#5A5852] dark:text-[#9A988F]">
          {history.length === 0
            ? 'No transfers logged on this browser yet.'
            : 'No entries match your filter.'}
        </div>
      ) : (
        <div className="overflow-x-auto border-t border-[#111110] dark:border-[#F2F1EC]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#D6D3CB] dark:border-[#2D2C27] font-mono text-[11px] uppercase text-[#5A5852] dark:text-[#9A988F]">
                <th className="py-3 pr-4 font-medium">Item</th>
                <th className="px-4 py-3 font-medium">Dir</th>
                <th className="px-4 py-3 font-medium">Method</th>
                <th className="px-4 py-3 text-right font-medium">Size</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="py-3 pl-4 text-right font-medium">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-[#EAE8E2]/60 dark:hover:bg-[#1F1E1B]/70 transition-colors">
                  <td className="py-3.5 pr-4 max-w-[280px]">
                    <p className="font-medium text-[#111110] dark:text-[#F2F1EC] truncate">{item.fileName}</p>
                    <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F] truncate">{item.peerName}</p>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs uppercase text-[#5A5852] dark:text-[#9A988F]">
                    {item.direction === 'sent' ? 'OUT' : 'IN'}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-[#5A5852] dark:text-[#9A988F] whitespace-nowrap">
                    {item.method === 'webrtc-p2p' ? 'P2P' : 'RELAY'}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-[#111110] dark:text-[#F2F1EC] whitespace-nowrap">
                    {formatBytes(item.sizeBytes)}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs whitespace-nowrap capitalize text-[#111110] dark:text-[#F2F1EC]">
                    {item.status === 'completed' && item.integrityVerified ? 'Verified' : item.status}
                  </td>
                  <td className="py-3.5 pl-4 text-right font-mono text-xs tabular-nums text-[#5A5852] dark:text-[#9A988F] whitespace-nowrap">
                    {new Date(item.timestamp).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirmClear && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0E0D]/75 p-4"
        >
          <div className="w-full max-w-sm border border-[#111110] dark:border-[#F2F1EC] bg-[#FFFFFF] dark:bg-[#171715] p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-[#111110] dark:text-[#F2F1EC]">Clear transfer log?</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">
              Deletes local metadata records from IndexedDB. Files already downloaded to your device remain untouched.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="border border-[#D6D3CB] dark:border-[#2D2C27] px-4 py-2 font-mono text-xs font-medium min-h-[42px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void clearHistory();
                  setConfirmClear(false);
                }}
                className="bg-[#DC2626] px-4 py-2 font-mono text-xs font-medium text-white hover:bg-red-700 min-h-[42px]"
              >
                Clear log
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

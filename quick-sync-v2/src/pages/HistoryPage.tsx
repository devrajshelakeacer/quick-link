import React, { useState } from 'react';
import { formatBytes } from '../../packages/shared/index.ts';
import { TrashIcon } from '../components/Icons.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';

export const HistoryPage: React.FC = () => {
  useDocumentMeta('Transfer History — Quick Link', 'Local metadata-only transfer history stored in IndexedDB.');
  const { history, clearHistory } = useQuickSync();
  const [query, setQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = history.filter((r) => r.fileName.toLowerCase().includes(query.toLowerCase()) || r.peerName.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold">History</h1>
          <p className="mt-1 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">Metadata only — file bytes, text, and URLs are never saved.</p>
        </div>
        {history.length > 0 && (
          !confirmClear ? (
            <button type="button" onClick={() => setConfirmClear(true)} className="inline-flex items-center gap-2 border border-[#DC2626] px-4 py-2 font-mono text-xs text-[#DC2626] min-h-[42px]">
              <TrashIcon className="w-3.5 h-3.5" /> Clear history
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setConfirmClear(false)} className="border border-[#D6D3CB] dark:border-[#2D2C27] px-3 py-2 font-mono text-xs min-h-[42px]">Cancel</button>
              <button type="button" onClick={() => { setConfirmClear(false); void clearHistory(); }} className="bg-[#DC2626] px-3 py-2 font-mono text-xs text-white min-h-[42px]">Confirm clear</button>
            </div>
          )
        )}
      </div>

      <input
        type="search"
        aria-label="Filter transfer history by filename or device"
        placeholder="Filter by filename or device…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="w-full max-w-md border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-white dark:bg-[#171715] px-4 py-2.5 text-sm min-h-[44px]"
      />

      {filtered.length === 0 ? (
        <p className="border border-dashed border-[#D6D3CB] dark:border-[#2D2C27] p-12 text-center text-sm text-[#5A5852] dark:text-[#9A988F]">No transfer records yet.</p>
      ) : (
        <div className="overflow-x-auto border border-[#D6D3CB] dark:border-[#2D2C27] bg-white dark:bg-[#171715]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#D6D3CB] dark:border-[#2D2C27] font-mono text-[11px] uppercase text-[#5A5852] dark:text-[#9A988F]">
              <tr>
                <th className="p-3">Item</th>
                <th className="p-3">Direction</th>
                <th className="p-3">Peer</th>
                <th className="p-3">Size</th>
                <th className="p-3">Method</th>
                <th className="p-3">Status</th>
                <th className="p-3">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td className="p-3 font-medium max-w-[240px] truncate">{r.fileName}</td>
                  <td className="p-3 font-mono text-xs uppercase">{r.direction}</td>
                  <td className="p-3">{r.peerName}</td>
                  <td className="p-3 font-mono text-xs">{formatBytes(r.sizeBytes)}</td>
                  <td className="p-3 font-mono text-xs">{r.method === 'webrtc-p2p' ? 'P2P' : 'Relay'}</td>
                  <td className="p-3 font-mono text-xs uppercase">{r.status}</td>
                  <td className="p-3 font-mono text-xs whitespace-nowrap text-[#5A5852] dark:text-[#9A988F]">{new Date(r.timestamp).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

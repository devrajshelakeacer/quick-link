import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatBytes, isSafePreviewMime } from '../../packages/shared/index.ts';
import {
  ArrowRightIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileClipIcon,
  LinkChainIcon,
  ShieldVerifiedIcon,
  TextDocIcon,
  TrashIcon,
} from '../components/Icons.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';

export const ReceivePage: React.FC = () => {
  useDocumentMeta('Receive Transfers — Quick Link', 'Review, accept or decline, verify SHA-256 digests, and download incoming transfers safely.');
  const { connectedPeer, transfers, acceptIncomingTransfer, rejectIncomingTransfer, cancelTransfer, removeTransferItem, pushToast } = useQuickSync();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmUrl, setConfirmUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmUrl) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setConfirmUrl(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmUrl]);

  const incoming = transfers.filter((t) => t.direction === 'received');

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      pushToast({ tone: 'success', message: 'Copied.' });
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      pushToast({ tone: 'warning', message: 'Copy blocked.' });
    }
  };

  return (
    <div className="space-y-8 ql-enter">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold">Receive</h1>
          <p className="mt-1 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">{connectedPeer ? `LISTENING: ${connectedPeer.deviceName}` : 'NO ACTIVE PEER'}</p>
        </div>
        {!connectedPeer && <Link to="/pair" className="inline-flex items-center gap-2 bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] px-4 py-2.5 font-mono text-xs min-h-[42px]">Pair device <ArrowRightIcon className="w-3.5 h-3.5" /></Link>}
      </div>

      {incoming.length === 0 ? (
        <div className="border border-dashed border-[#D6D3CB] dark:border-[#2D2C27] signal-grid-bg p-14 text-center">
          <p className="font-bold text-xl">Waiting for incoming transfers</p>
          <p className="mt-2 text-sm text-[#5A5852] dark:text-[#9A988F]">Every incoming file pauses for your explicit Accept or Decline.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {incoming.map((item) => {
            const isSafeMedia = item.kind === 'file' && Boolean(item.downloadUrl) && isSafePreviewMime(item.mimeType);
            const canPreviewImage = isSafeMedia && item.mimeType.startsWith('image/');
            const canPreviewAudio = isSafeMedia && item.mimeType.startsWith('audio/');
            const canPreviewVideo = isSafeMedia && item.mimeType.startsWith('video/');
            return (
              <article key={item.transferId} className={`border bg-white dark:bg-[#171715] p-6 space-y-4 ${item.status === 'awaiting-approval' ? 'border-2 border-[#FF4F17]' : 'border-[#D6D3CB] dark:border-[#2D2C27]'}`}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    {item.kind === 'text' ? <TextDocIcon className="w-5 h-5 shrink-0" /> : item.kind === 'link' ? <LinkChainIcon className="w-5 h-5 shrink-0" /> : <FileClipIcon className="w-5 h-5 shrink-0" />}
                    <div className="min-w-0">
                      <h2 className="font-bold break-words">{item.fileName}</h2>
                      <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
                        FROM {item.peerName} / {formatBytes(item.sizeBytes)} / {item.method === 'webrtc-p2p' ? 'P2P' : 'RELAY'}
                        {item.integrityVerified && <span className="ml-2 text-[#16A34A] inline-flex items-center gap-1"><ShieldVerifiedIcon className="w-3.5 h-3.5" /> SHA-256 OK</span>}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.status === 'awaiting-approval' && (
                      <>
                        <button type="button" onClick={() => void acceptIncomingTransfer(item.transferId)} className="bg-[#FF4F17] px-4 py-2 font-mono text-xs text-white min-h-[42px]">Accept</button>
                        <button type="button" onClick={() => rejectIncomingTransfer(item.transferId)} className="border border-[#111110] dark:border-[#F2F1EC] px-4 py-2 font-mono text-xs min-h-[42px]">Decline</button>
                      </>
                    )}
                    {(item.status === 'transferring' || item.status === 'verifying') && (
                      <button type="button" onClick={() => cancelTransfer(item.transferId)} className="inline-flex items-center gap-1 font-mono text-xs text-[#DC2626]"><CloseIcon className="w-3.5 h-3.5" /> Cancel</button>
                    )}
                    {item.kind === 'file' && item.status === 'completed' && item.downloadUrl && (
                      <a href={item.downloadUrl} download={item.fileName} className="inline-flex items-center gap-2 bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] px-4 py-2 font-mono text-xs min-h-[42px]">
                        <DownloadIcon className="w-3.5 h-3.5" /> Download
                      </a>
                    )}
                    {['completed', 'rejected', 'failed', 'cancelled'].includes(item.status) && (
                      <button type="button" aria-label={`Dismiss ${item.fileName}`} onClick={() => removeTransferItem(item.transferId)} className="p-2 text-[#5A5852] hover:text-[#DC2626]"><TrashIcon className="w-4 h-4" /></button>
                    )}
                  </div>
                </div>

                {canPreviewImage && <img src={item.downloadUrl} alt={item.fileName} className="max-h-72 border border-[#D6D3CB] dark:border-[#2D2C27] object-contain" />}
                {canPreviewAudio && (
                  <audio controls preload="metadata" src={item.downloadUrl} className="w-full max-w-md">
                    Your browser does not support inline audio playback.
                  </audio>
                )}
                {canPreviewVideo && (
                  <video controls preload="metadata" playsInline src={item.downloadUrl} className="w-full max-w-lg max-h-80 border border-[#D6D3CB] dark:border-[#2D2C27] bg-black">
                    Your browser does not support inline video playback.
                  </video>
                )}

                {item.kind === 'text' && item.textContent !== undefined && (
                  <div className="space-y-2">
                    <pre className="whitespace-pre-wrap break-words border border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D] p-4 text-sm max-h-64 overflow-y-auto">{item.textContent}</pre>
                    <button type="button" onClick={() => void copy(item.transferId, item.textContent!)} className="inline-flex items-center gap-2 border border-[#111110] dark:border-[#F2F1EC] px-3 py-1.5 font-mono text-xs">
                      {copiedId === item.transferId ? <CheckIcon className="w-3.5 h-3.5 text-[#16A34A]" /> : <CopyIcon className="w-3.5 h-3.5" />}
                      {copiedId === item.transferId ? 'Copied' : 'Copy text'}
                    </button>
                  </div>
                )}

                {item.kind === 'link' && item.linkUrl && (
                  <div className="space-y-2 border border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D] p-4">
                    {item.linkTitle && <p className="font-semibold text-sm">{item.linkTitle}</p>}
                    <p className="font-mono text-xs break-all text-[#5A5852] dark:text-[#9A988F]">{item.linkUrl}</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => void copy(item.transferId, item.linkUrl!)} className="inline-flex items-center gap-1 border border-[#111110] dark:border-[#F2F1EC] px-3 py-1.5 font-mono text-xs"><CopyIcon className="w-3.5 h-3.5" /> Copy</button>
                      <button type="button" onClick={() => setConfirmUrl(item.linkUrl!)} className="inline-flex items-center gap-1 bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] px-3 py-1.5 font-mono text-xs"><ExternalLinkIcon className="w-3.5 h-3.5" /> Open link</button>
                    </div>
                  </div>
                )}

                {(item.status === 'transferring' || item.status === 'verifying') && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F] tabular-nums">
                      <span>{item.status === 'verifying' ? 'Verifying SHA-256…' : `${Math.round(item.progress * 100)}%`}</span>
                      <span>
                        {formatBytes(item.bytesTransferred)} / {formatBytes(item.sizeBytes)}
                        {item.speedBps > 0 ? ` · ${formatBytes(item.speedBps)}/s` : ''}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#EAE8E2] dark:bg-[#2D2C27]">
                      <div className="h-full w-full bg-[#FF4F17] ql-progress-bar" style={{ transform: `scaleX(${Math.max(0, Math.min(1, item.progress))})` }} />
                    </div>
                  </div>
                )}

                {item.error && <p className="font-mono text-xs text-[#DC2626]">{item.error}</p>}
              </article>
            );
          })}
        </div>
      )}

      {confirmUrl && (
        <div role="dialog" aria-modal="true" aria-labelledby="confirm-link-title" onClick={() => setConfirmUrl(null)} className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0E0D]/75 p-4">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md border border-[#111110] dark:border-[#F2F1EC] bg-white dark:bg-[#171715] p-6 space-y-4">
            <h2 id="confirm-link-title" className="text-xl font-bold">Open external link?</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">Verify you trust this destination before leaving Quick Link:</p>
            <p className="border border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D] p-3 font-mono text-xs break-all">{confirmUrl}</p>
            <div className="flex justify-end gap-2">
              <button type="button" autoFocus onClick={() => setConfirmUrl(null)} className="border border-[#D6D3CB] px-4 py-2 font-mono text-xs min-h-[42px]">Cancel</button>
              <a href={confirmUrl} target="_blank" rel="noopener noreferrer" onClick={() => setConfirmUrl(null)} className="inline-flex items-center gap-1 bg-[#FF4F17] px-4 py-2 font-mono text-xs text-white min-h-[42px]">Open <ExternalLinkIcon className="w-3.5 h-3.5" /></a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

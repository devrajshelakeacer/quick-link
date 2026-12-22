import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Link2,
  Paperclip,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { formatBytes, isSafePreviewMime } from '../../packages/shared/index.ts';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';

export const ReceivePage: React.FC = () => {
  const {
    connectedPeer,
    transfers,
    acceptIncomingTransfer,
    rejectIncomingTransfer,
    cancelTransfer,
    retryTransfer,
    removeTransferItem,
    pushToast,
  } = useQuickSync();

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmUrl, setConfirmUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmUrl(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmUrl]);

  const incoming = transfers.filter((t) => t.direction === 'received');

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      pushToast({ tone: 'success', message: 'Copied to clipboard.' });
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      pushToast({ tone: 'warning', message: 'Copy blocked. Select text manually.' });
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111110] dark:text-[#F2F1EC]">
            Receive
          </h1>
          <p className="mt-1.5 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
            {connectedPeer
              ? `LISTENING: ${connectedPeer.deviceName}`
              : 'NO ACTIVE PEER — PAIR A DEVICE TO RECEIVE'}
          </p>
        </div>
        {!connectedPeer && (
          <Link
            to="/pair"
            className="inline-flex items-center gap-2 bg-[#111110] dark:bg-[#F2F1EC] px-4 py-2.5 font-mono text-xs font-medium text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white transition-colors min-h-[42px]"
          >
            Pair device
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {incoming.length === 0 ? (
        <div className="border border-dashed border-[#111110]/25 dark:border-[#F2F1EC]/25 signal-grid-bg p-16 text-center space-y-2">
          <p className="font-display text-xl font-bold text-[#111110] dark:text-[#F2F1EC]">Waiting for incoming transfers</p>
          <p className="text-sm text-[#5A5852] dark:text-[#9A988F] max-w-md mx-auto">
            Keep this tab open. Every incoming file pauses for your explicit approval before downloading or decrypting.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {incoming.map((item) => {
            const isFile = item.kind === 'file';
            const isText = item.kind === 'text';
            const isLink = item.kind === 'link';
            const awaiting = item.status === 'awaiting-approval';
            const canPreviewImage = isFile && item.downloadUrl && isSafePreviewMime(item.mimeType) && item.mimeType.startsWith('image/');

            return (
              <article
                key={item.transferId}
                className={`border bg-[#FFFFFF] dark:bg-[#171715] p-6 space-y-4 ${
                  awaiting ? 'border-2 border-[#FF4F17]' : 'border-[#D6D3CB] dark:border-[#2D2C27]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center ${
                      awaiting
                        ? 'bg-[#FF4F17] text-white'
                        : 'border border-[#D6D3CB] dark:border-[#2D2C27] text-[#111110] dark:text-[#F2F1EC]'
                    }`}>
                      {isText ? (
                        <FileText className="w-4 h-4" aria-hidden="true" />
                      ) : isLink ? (
                        <Link2 className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Paperclip className="w-4 h-4" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-lg font-bold text-[#111110] dark:text-[#F2F1EC] break-words">
                        {item.fileName}
                      </h2>
                      <p className="mt-1 font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
                        <span>FROM {item.peerName}</span>
                        <span className="mx-1.5">/</span>
                        <span className="tabular-nums">{formatBytes(item.sizeBytes)}</span>
                        <span className="mx-1.5">/</span>
                        <span>{item.method === 'webrtc-p2p' ? 'P2P' : 'RELAY'}</span>
                        {item.integrityVerified && (
                          <>
                            <span className="mx-1.5">/</span>
                            <span className="inline-flex items-center gap-1 text-[#16A34A]">
                              <ShieldCheck className="w-3.5 h-3.5 inline" aria-hidden="true" /> SHA-256 OK
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {awaiting && (
                      <>
                        <button
                          type="button"
                          onClick={() => void acceptIncomingTransfer(item.transferId)}
                          className="bg-[#FF4F17] px-5 py-2.5 font-mono text-xs font-medium text-white hover:bg-[#E03F0C] transition-colors min-h-[44px]"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => rejectIncomingTransfer(item.transferId)}
                          className="border border-[#111110] dark:border-[#F2F1EC] px-4 py-2.5 font-mono text-xs font-medium text-[#111110] dark:text-[#F2F1EC] hover:bg-[#EAE8E2] dark:hover:bg-[#2D2C27] transition-colors min-h-[44px]"
                        >
                          Decline
                        </button>
                      </>
                    )}

                    {(item.status === 'transferring' || item.status === 'verifying') && (
                      <button
                        type="button"
                        onClick={() => cancelTransfer(item.transferId)}
                        className="inline-flex items-center gap-1 font-mono text-xs text-[#DC2626] hover:underline min-h-[40px]"
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    )}

                    {isFile && item.status === 'completed' && item.downloadUrl && (
                      <a
                        href={item.downloadUrl}
                        download={item.fileName}
                        className="inline-flex items-center gap-2 bg-[#111110] dark:bg-[#F2F1EC] px-4 py-2.5 font-mono text-xs font-medium text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white transition-colors min-h-[44px]"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        Download
                      </a>
                    )}

                    {item.status === 'failed' && item.offer?.method === 'cloud-relay' && (
                      <button
                        type="button"
                        onClick={() => void retryTransfer(item.transferId)}
                        className="inline-flex items-center gap-1.5 border border-[#FF4F17] px-3.5 py-2 font-mono text-xs font-medium text-[#FF4F17] hover:bg-[#FF4F17] hover:text-white transition-colors min-h-[44px]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Retry
                      </button>
                    )}

                    {(item.status === 'completed' || item.status === 'rejected' || item.status === 'failed' || item.status === 'cancelled') && (
                      <button
                        type="button"
                        onClick={() => removeTransferItem(item.transferId)}
                        aria-label={`Dismiss ${item.fileName}`}
                        className="p-2 text-[#5A5852] hover:text-[#DC2626] dark:text-[#9A988F] min-h-[44px] min-w-[44px] flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {(item.status === 'transferring' || item.status === 'verifying') && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full bg-[#EAE8E2] dark:bg-[#2D2C27]">
                      <div
                        className="h-full bg-[#FF4F17] transition-all duration-150"
                        style={{ width: `${Math.round(item.progress * 100)}%` }}
                      />
                    </div>
                    <div className="flex justify-between font-mono text-[11px] tabular-nums text-[#5A5852] dark:text-[#9A988F]">
                      <span>{item.status === 'verifying' ? 'VERIFYING SHA-256…' : `${Math.round(item.progress * 100)}%`}</span>
                      <span>{item.speedBps > 0 ? `${formatBytes(item.speedBps)}/s` : ''}</span>
                    </div>
                  </div>
                )}

                {canPreviewImage && item.downloadUrl && (
                  <img
                    src={item.downloadUrl}
                    alt={item.fileName}
                    className="max-h-72 border border-[#D6D3CB] dark:border-[#2D2C27] object-contain bg-[#F4F3EF] dark:bg-[#0E0E0D]"
                  />
                )}

                {isText && item.textContent !== undefined && (
                  <div className="space-y-3">
                    <pre className="whitespace-pre-wrap break-words border border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D] p-4 text-sm font-sans text-[#111110] dark:text-[#F2F1EC] max-h-64 overflow-y-auto">
                      {item.textContent}
                    </pre>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(item.transferId, item.textContent!)}
                      className="inline-flex items-center gap-2 border border-[#111110] dark:border-[#F2F1EC] px-4 py-2 font-mono text-xs font-medium text-[#111110] dark:text-[#F2F1EC] hover:bg-[#111110] hover:text-[#F2F1EC] dark:hover:bg-[#F2F1EC] dark:hover:text-[#111110] transition-colors min-h-[40px]"
                    >
                      {copiedId === item.transferId ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedId === item.transferId ? 'Copied' : 'Copy text'}
                    </button>
                  </div>
                )}

                {isLink && item.linkUrl && (
                  <div className="space-y-3 border border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D] p-4">
                    {item.linkTitle && <p className="text-sm font-semibold text-[#111110] dark:text-[#F2F1EC]">{item.linkTitle}</p>}
                    <p className="font-mono text-xs break-all text-[#5A5852] dark:text-[#9A988F]">{item.linkUrl}</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyText(item.transferId, item.linkUrl!)}
                        className="inline-flex items-center gap-2 border border-[#111110] dark:border-[#F2F1EC] px-3.5 py-2 font-mono text-xs font-medium text-[#111110] dark:text-[#F2F1EC] min-h-[40px]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedId === item.transferId ? 'Copied' : 'Copy link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmUrl(item.linkUrl!)}
                        className="inline-flex items-center gap-2 bg-[#111110] dark:bg-[#F2F1EC] px-3.5 py-2 font-mono text-xs font-medium text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white transition-colors min-h-[40px]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open link
                      </button>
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
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-link-title"
          onClick={() => setConfirmUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0E0D]/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md border border-[#111110] dark:border-[#F2F1EC] bg-[#FFFFFF] dark:bg-[#171715] p-6 space-y-4"
          >
            <h2 id="confirm-link-title" className="font-display text-xl font-bold text-[#111110] dark:text-[#F2F1EC]">Open external link?</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">
              Verify you trust this destination before leaving Quick Sync:
            </p>
            <p className="border border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D] p-3 font-mono text-xs break-all text-[#111110] dark:text-[#F2F1EC]">
              {confirmUrl}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmUrl(null)}
                className="border border-[#D6D3CB] dark:border-[#2D2C27] px-4 py-2 font-mono text-xs font-medium min-h-[42px]"
              >
                Cancel
              </button>
              <a
                href={confirmUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setConfirmUrl(null)}
                className="inline-flex items-center gap-2 bg-[#FF4F17] px-4 py-2 font-mono text-xs font-medium text-white hover:bg-[#E03F0C] min-h-[42px]"
              >
                Open in new tab
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

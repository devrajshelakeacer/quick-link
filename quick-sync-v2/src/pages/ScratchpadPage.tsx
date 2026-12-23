import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MAX_TEXT_LENGTH,
  formatBytes,
  isSafePreviewMime,
  validateShareUrl,
} from '../../packages/shared/index.ts';
import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileClipIcon,
  LinkChainIcon,
  SendArrowIcon,
  TextDocIcon,
  UploadIcon,
} from '../components/Icons.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const ScratchpadPage: React.FC = () => {
  useDocumentMeta(
    'Live Scratchpad — Quick Link',
    'Shared real-time clipboard, link, image, and file feed between your paired devices.'
  );
  const {
    connectedPeer,
    activeMethod,
    transfers,
    sendText,
    sendLink,
    sendFiles,
    acceptIncomingTransfer,
    rejectIncomingTransfer,
    pushToast,
  } = useQuickSync();

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmUrl, setConfirmUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const feed = useMemo(
    () => [...transfers].sort((a, b) => a.startedAt - b.startedAt),
    [transfers]
  );

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [feed.length]);

  useEffect(() => {
    if (!confirmUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmUrl(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmUrl]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length > 0) {
        e.preventDefault();
        if (!connectedPeer) {
          pushToast({ tone: 'warning', message: 'Pair a device first to share pasted files.' });
          return;
        }
        void sendFiles(files);
        pushToast({ tone: 'info', message: `Sending ${files.length} pasted file(s)…` });
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [connectedPeer, sendFiles, pushToast]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const value = draft.trim();
    if (!value || !connectedPeer || sending) return;
    setSending(true);
    try {
      const maybeUrl = validateShareUrl(value);
      const isSingleLineUrl = !/\s/.test(value) && /^https?:\/\//i.test(value) && maybeUrl.valid;
      const ok = isSingleLineUrl ? await sendLink(value) : await sendText(value);
      if (ok) setDraft('');
    } finally {
      setSending(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (!dropped.length) return;
    if (!connectedPeer) {
      pushToast({ tone: 'warning', message: 'Pair a device first to send dropped files.' });
      return;
    }
    void sendFiles(dropped);
  };

  const copyContent = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      pushToast({ tone: 'success', message: 'Copied to clipboard.' });
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      pushToast({ tone: 'warning', message: 'Clipboard copy was blocked by the browser.' });
    }
  };

  return (
    <div
      className={`space-y-6 ql-enter ${dragging ? 'outline-2 outline-dashed outline-[#FF4F17] outline-offset-4' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Scratchpad</h1>
          <p className="mt-1 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
            {connectedPeer
              ? `LIVE WITH ${connectedPeer.deviceName} / ${activeMethod === 'webrtc-p2p' ? 'DIRECT P2P' : 'ENCRYPTED RELAY'}`
              : 'NO ACTIVE PEER — PAIR TO START SYNCING'}
          </p>
        </div>
        {!connectedPeer && (
          <Link
            to="/pair"
            className="inline-flex items-center gap-2 bg-[#FF4F17] px-4 py-2.5 font-mono text-xs text-white min-h-[42px]"
          >
            Pair device <ArrowRightIcon className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      <section
        aria-label="Live scratchpad feed"
        className="border border-[#D6D3CB] dark:border-[#2D2C27] bg-white dark:bg-[#171715] min-h-[340px] max-h-[58vh] overflow-y-auto p-4 sm:p-6 space-y-4"
      >
        {feed.length === 0 ? (
          <div className="h-[280px] flex flex-col items-center justify-center text-center signal-grid-bg border border-dashed border-[#D6D3CB] dark:border-[#2D2C27] p-6">
            <p className="font-bold text-lg">Your shared scratchpad is ready</p>
            <p className="mt-1.5 max-w-md text-sm text-[#5A5852] dark:text-[#9A988F]">
              Type a note, paste a URL or screenshot (Ctrl/Cmd+V), or drop any file here to send it straight to your paired device.
            </p>
          </div>
        ) : (
          feed.map((item) => {
            const isSent = item.direction === 'sent';
            const isSafeMedia =
              item.kind === 'file' && Boolean(item.downloadUrl) && isSafePreviewMime(item.mimeType);
            const isImage = isSafeMedia && item.mimeType.startsWith('image/');
            const isAudio = isSafeMedia && item.mimeType.startsWith('audio/');
            const isVideo = isSafeMedia && item.mimeType.startsWith('video/');
            const deliveryLabel =
              item.status === 'completed'
                ? isSent
                  ? 'Delivered'
                  : 'Received'
                : item.status === 'transferring' || item.status === 'verifying'
                  ? isSent
                    ? 'Sending…'
                    : 'Receiving…'
                  : item.status;

            return (
              <div
                key={item.transferId}
                className={`flex ${isSent ? 'justify-end' : 'justify-start'}`}
              >
                <article
                  className={`w-full max-w-[85%] sm:max-w-[72%] border p-4 space-y-2.5 ${
                    isSent
                      ? 'border-[#111110] dark:border-[#F2F1EC] bg-[#F4F3EF] dark:bg-[#0E0E0D]'
                      : item.status === 'awaiting-approval'
                        ? 'border-2 border-[#FF4F17] bg-white dark:bg-[#171715]'
                        : 'border-[#D6D3CB] dark:border-[#2D2C27] bg-white dark:bg-[#171715]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 font-mono text-[10px] uppercase text-[#5A5852] dark:text-[#9A988F]">
                    <span className="inline-flex items-center gap-1.5">
                      {item.kind === 'text' ? (
                        <TextDocIcon className="w-3.5 h-3.5" />
                      ) : item.kind === 'link' ? (
                        <LinkChainIcon className="w-3.5 h-3.5" />
                      ) : (
                        <FileClipIcon className="w-3.5 h-3.5" />
                      )}
                      {isSent ? 'You' : item.peerName} · {formatClock(item.startedAt)}
                    </span>
                    <span className={item.status === 'completed' ? 'text-[#16A34A]' : ''}>
                      {deliveryLabel}
                    </span>
                  </div>

                  {item.kind === 'text' && item.textContent !== undefined && (
                    <div className="space-y-2">
                      <pre className="whitespace-pre-wrap break-words text-sm font-sans">
                        {item.textContent}
                      </pre>
                      <button
                        type="button"
                        onClick={() => void copyContent(item.transferId, item.textContent!)}
                        className="inline-flex items-center gap-1.5 border border-[#D6D3CB] dark:border-[#2D2C27] px-2.5 py-1 font-mono text-[11px] hover:border-[#111110] dark:hover:border-[#F2F1EC]"
                      >
                        {copiedId === item.transferId ? (
                          <CheckIcon className="w-3 h-3 text-[#16A34A]" />
                        ) : (
                          <CopyIcon className="w-3 h-3" />
                        )}
                        {copiedId === item.transferId ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}

                  {item.kind === 'link' && item.linkUrl && (
                    <div className="space-y-2">
                      {item.linkTitle && <p className="font-semibold text-sm">{item.linkTitle}</p>}
                      <p className="font-mono text-xs break-all text-[#5A5852] dark:text-[#9A988F]">
                        {item.linkUrl}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void copyContent(item.transferId, item.linkUrl!)}
                          className="inline-flex items-center gap-1.5 border border-[#D6D3CB] dark:border-[#2D2C27] px-2.5 py-1 font-mono text-[11px]"
                        >
                          <CopyIcon className="w-3 h-3" /> Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmUrl(item.linkUrl!)}
                          className="inline-flex items-center gap-1.5 bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] px-2.5 py-1 font-mono text-[11px]"
                        >
                          <ExternalLinkIcon className="w-3 h-3" /> Open
                        </button>
                      </div>
                    </div>
                  )}

                  {item.kind === 'file' && (
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium break-words">{item.fileName}</p>
                          <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
                            {formatBytes(item.sizeBytes)}
                          </p>
                        </div>
                        {item.status === 'completed' && item.downloadUrl && (
                          <a
                            href={item.downloadUrl}
                            download={item.fileName}
                            className="inline-flex items-center gap-1.5 bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] px-3 py-1.5 font-mono text-[11px] shrink-0"
                          >
                            <DownloadIcon className="w-3 h-3" /> Save
                          </a>
                        )}
                      </div>

                      {isImage && (
                        <img
                          src={item.downloadUrl}
                          alt={item.fileName}
                          className="max-h-56 border border-[#D6D3CB] dark:border-[#2D2C27] object-contain"
                        />
                      )}
                      {isAudio && (
                        <audio controls preload="metadata" src={item.downloadUrl} className="w-full" />
                      )}
                      {isVideo && (
                        <video
                          controls
                          preload="metadata"
                          playsInline
                          src={item.downloadUrl}
                          className="w-full max-h-60 border border-[#D6D3CB] dark:border-[#2D2C27] bg-black"
                        />
                      )}

                      {!isSent && item.status === 'awaiting-approval' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void acceptIncomingTransfer(item.transferId)}
                            className="bg-[#FF4F17] px-3.5 py-1.5 font-mono text-xs text-white"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => rejectIncomingTransfer(item.transferId)}
                            className="border border-[#111110] dark:border-[#F2F1EC] px-3.5 py-1.5 font-mono text-xs"
                          >
                            Decline
                          </button>
                        </div>
                      )}

                      {(item.status === 'transferring' || item.status === 'verifying') && (
                        <div className="h-1.5 w-full bg-[#EAE8E2] dark:bg-[#2D2C27]">
                          <div
                            className="h-full w-full bg-[#FF4F17] ql-progress-bar"
                            style={{ transform: `scaleX(${Math.max(0, Math.min(1, item.progress))})` }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {item.error && <p className="font-mono text-xs text-[#DC2626]">{item.error}</p>}
                </article>
              </div>
            );
          })
        )}
        <div ref={feedEndRef} />
      </section>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="border border-[#111110] dark:border-[#F2F1EC] bg-white dark:bg-[#171715] p-3 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            if (picked.length && connectedPeer) void sendFiles(picked);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          disabled={!connectedPeer}
          onClick={() => fileInputRef.current?.click()}
          aria-label="Attach files"
          className="inline-flex items-center justify-center gap-2 border border-[#D6D3CB] dark:border-[#2D2C27] px-3.5 py-2.5 font-mono text-xs min-h-[44px] disabled:opacity-40 hover:border-[#111110] dark:hover:border-[#F2F1EC]"
        >
          <UploadIcon className="w-4 h-4" />
          <span className="sm:hidden">Attach</span>
        </button>
        <textarea
          rows={2}
          maxLength={MAX_TEXT_LENGTH}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder="Type a note, paste a link or image (Ctrl/Cmd+V), press Enter to send…"
          className="flex-1 resize-none border border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D] px-3 py-2 text-sm focus:border-[#FF4F17] focus:outline-none"
        />
        <button
          type="submit"
          disabled={!connectedPeer || !draft.trim() || sending}
          className="inline-flex items-center justify-center gap-2 bg-[#FF4F17] px-5 py-2.5 font-mono text-xs font-medium text-white min-h-[44px] disabled:opacity-35 hover:bg-[#E03F0C] ql-press"
        >
          <SendArrowIcon className="w-3.5 h-3.5" />
          {sending ? 'Sending…' : 'Send'}
        </button>
      </form>

      {confirmUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="scratchpad-confirm-link"
          onClick={() => setConfirmUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0E0D]/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md border border-[#111110] dark:border-[#F2F1EC] bg-white dark:bg-[#171715] p-6 space-y-4"
          >
            <h2 id="scratchpad-confirm-link" className="text-xl font-bold">
              Open external link?
            </h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">
              Verify you trust this destination before leaving Quick Link:
            </p>
            <p className="border border-[#D6D3CB] dark:border-[#2D2C27] bg-[#F4F3EF] dark:bg-[#0E0E0D] p-3 font-mono text-xs break-all">
              {confirmUrl}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmUrl(null)}
                className="border border-[#D6D3CB] px-4 py-2 font-mono text-xs min-h-[42px]"
              >
                Cancel
              </button>
              <a
                href={confirmUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setConfirmUrl(null)}
                className="inline-flex items-center gap-1 bg-[#FF4F17] px-4 py-2 font-mono text-xs text-white min-h-[42px]"
              >
                Open <ExternalLinkIcon className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Paperclip, RotateCcw, Trash2, UploadCloud, X } from 'lucide-react';
import {
  DEFAULT_MAX_RELAY_BYTES,
  MAX_TEXT_LENGTH,
  formatBytes,
  validateShareUrl,
  type TransferMethod,
} from '../../packages/shared/index.ts';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';

type SendTab = 'files' | 'text' | 'link';

export const SendPage: React.FC = () => {
  const {
    connectedPeer,
    activeMethod,
    webrtcPhase,
    rtcConfig,
    transfers,
    sendFiles,
    sendText,
    sendLink,
    cancelTransfer,
    retryTransfer,
    pushToast,
  } = useQuickSync();

  const [tab, setTab] = useState<SendTab>('files');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [methodOverride, setMethodOverride] = useState<'auto' | TransferMethod>('auto');
  const [textValue, setTextValue] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [isSending, setIsSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Paste-to-send support (Cmd/Ctrl + V for clipboard images/files)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length > 0) {
        e.preventDefault();
        setTab('files');
        setSelectedFiles((prev) => [...prev, ...files]);
        pushToast({ tone: 'info', message: `Added ${files.length} pasted ${files.length === 1 ? 'file' : 'files'}.` });
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [pushToast]);

  const previews = useMemo(() => {
    return selectedFiles.map((file) => ({
      file,
      url: file.type.startsWith('image/') && file.type !== 'image/svg+xml' ? URL.createObjectURL(file) : null,
    }));
  }, [selectedFiles]);

  useEffect(() => {
    return () => {
      for (const p of previews) {
        if (p.url) URL.revokeObjectURL(p.url);
      }
    };
  }, [previews]);

  const maxRelayBytes = rtcConfig?.maxRelayFileBytes ?? DEFAULT_MAX_RELAY_BYTES;
  const outgoingTransfers = transfers.filter((t) => t.direction === 'sent').slice(0, 8);
  const linkValidation = linkUrl.trim() ? validateShareUrl(linkUrl) : null;

  const addFiles = (incoming: FileList | File[]) => {
    const files = Array.from(incoming);
    if (files.length === 0) return;
    setSelectedFiles((prev) => [...prev, ...files]);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
  };

  const handleSendFiles = async () => {
    if (selectedFiles.length === 0) return;
    setIsSending(true);
    const toSend = [...selectedFiles];
    setSelectedFiles([]);
    await sendFiles(toSend, methodOverride === 'auto' ? undefined : methodOverride);
    setIsSending(false);
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    const ok = await sendText(textValue);
    setIsSending(false);
    if (ok) setTextValue('');
  };

  const handleSendLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    const ok = await sendLink(linkUrl, linkTitle);
    setIsSending(false);
    if (ok) {
      setLinkUrl('');
      setLinkTitle('');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111110] dark:text-[#F2F1EC]">
            Send
          </h1>
          <p className="mt-1.5 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
            {connectedPeer
              ? `TARGET: ${connectedPeer.deviceName} / ${activeMethod === 'webrtc-p2p' ? 'DIRECT P2P' : 'ENCRYPTED RELAY'}`
              : 'NO ACTIVE PEER — PAIR A DEVICE TO TRANSMIT'}
          </p>
        </div>
        {!connectedPeer && (
          <Link
            to="/pair"
            className="inline-flex items-center gap-2 bg-[#FF4F17] px-4 py-2.5 font-mono text-xs font-medium text-white hover:bg-[#E03F0C] transition-colors min-h-[42px]"
          >
            Pair device
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {/* Underline Mode Tabs */}
      <div className="flex items-center gap-8 border-b border-[#D6D3CB] dark:border-[#2D2C27]" role="tablist">
        {(
          [
            { id: 'files', label: 'Files' },
            { id: 'text', label: 'Text' },
            { id: 'link', label: 'Link' },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`pb-3 font-mono text-xs font-medium uppercase tracking-wider transition-colors border-b-2 -mb-[1px] min-h-[40px] ${
                active
                  ? 'border-[#FF4F17] text-[#111110] dark:text-[#F2F1EC]'
                  : 'border-transparent text-[#5A5852] dark:text-[#9A988F] hover:text-[#111110] dark:hover:text-[#F2F1EC]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Files Drop Stage */}
      {tab === 'files' && (
        <div className="space-y-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`relative cursor-pointer border-2 border-dashed p-12 sm:p-16 text-center transition-colors signal-grid-bg ${
              isDragging
                ? 'border-[#FF4F17] bg-[#FF4F17]/5'
                : 'border-[#111110]/25 dark:border-[#F2F1EC]/25 bg-[#FFFFFF] dark:bg-[#171715] hover:border-[#FF4F17]'
            }`}
          >
            <span className="pointer-events-none absolute top-0 left-0 h-3 w-3 border-t-2 border-l-2 border-[#111110] dark:border-[#F2F1EC]" />
            <span className="pointer-events-none absolute top-0 right-0 h-3 w-3 border-t-2 border-r-2 border-[#111110] dark:border-[#F2F1EC]" />
            <span className="pointer-events-none absolute bottom-0 left-0 h-3 w-3 border-b-2 border-l-2 border-[#111110] dark:border-[#F2F1EC]" />
            <span className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 border-b-2 border-r-2 border-[#111110] dark:border-[#F2F1EC]" />

            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <UploadCloud
              className={`mx-auto w-8 h-8 ${isDragging ? 'text-[#FF4F17]' : 'text-[#5A5852] dark:text-[#9A988F]'}`}
              aria-hidden="true"
            />
            <p className="mt-4 font-display text-xl font-bold text-[#111110] dark:text-[#F2F1EC]">
              {isDragging ? 'Release to queue files' : 'Drop files, click to browse, or paste (Ctrl/Cmd+V)'}
            </p>
            <p className="mt-2 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
              MULTI-FILE · RELAY LIMIT {formatBytes(maxRelayBytes)} · SHA-256 INTEGRITY CHECK
            </p>
          </div>

          {previews.length > 0 && (
            <div className="space-y-4">
              <div className="border-t border-[#111110] dark:border-[#F2F1EC] divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
                {previews.map(({ file, url }, index) => (
                  <div key={`${file.name}-${file.size}-${index}`} className="flex items-center justify-between gap-4 py-3.5">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {url ? (
                        <img
                          src={url}
                          alt={file.name}
                          className="h-11 w-11 shrink-0 object-cover border border-[#D6D3CB] dark:border-[#2D2C27]"
                        />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-[#D6D3CB] dark:border-[#2D2C27] bg-[#FFFFFF] dark:bg-[#171715] text-[#5A5852] dark:text-[#9A988F]">
                          <Paperclip className="w-4 h-4" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#111110] dark:text-[#F2F1EC] truncate">{file.name}</p>
                        <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
                          <span className="tabular-nums">{formatBytes(file.size)}</span>
                          <span className="mx-1.5">/</span>
                          <span>{file.type || 'application/octet-stream'}</span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedFiles((prev) => prev.filter((_, i) => i !== index))}
                      aria-label={`Remove ${file.name}`}
                      className="p-2 text-[#5A5852] hover:text-[#DC2626] dark:text-[#9A988F] min-h-[40px] min-w-[40px] flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                <label className="flex items-center gap-3 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
                  <span>TRANSPORT</span>
                  <select
                    value={methodOverride}
                    onChange={(e) => setMethodOverride(e.target.value as 'auto' | TransferMethod)}
                    className="border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-[#FFFFFF] dark:bg-[#171715] px-3 py-2 font-mono text-xs text-[#111110] dark:text-[#F2F1EC] min-h-[42px]"
                  >
                    <option value="auto">
                      Auto ({webrtcPhase === 'connected' ? 'Direct P2P' : 'Encrypted Relay'})
                    </option>
                    <option value="webrtc-p2p">Direct WebRTC P2P</option>
                    <option value="cloud-relay">Encrypted Cloud Relay</option>
                  </select>
                </label>

                <button
                  type="button"
                  disabled={!connectedPeer || isSending}
                  onClick={() => void handleSendFiles()}
                  className="inline-flex items-center justify-center gap-2 bg-[#FF4F17] px-7 py-3 font-mono text-xs font-medium text-white hover:bg-[#E03F0C] disabled:opacity-35 transition-colors min-h-[48px]"
                >
                  {isSending
                    ? 'Preparing…'
                    : `Transmit ${selectedFiles.length} ${selectedFiles.length === 1 ? 'file' : 'files'}`}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Text Panel */}
      {tab === 'text' && (
        <form onSubmit={(e) => void handleSendText(e)} className="space-y-4 max-w-3xl">
          <div className="flex items-baseline justify-between gap-4">
            <label htmlFor="send-text-area" className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
              PLAIN TEXT PAYLOAD
            </label>
            <span className="font-mono text-xs tabular-nums text-[#5A5852] dark:text-[#9A988F]">
              {textValue.length.toLocaleString()} / {MAX_TEXT_LENGTH.toLocaleString()}
            </span>
          </div>
          <textarea
            id="send-text-area"
            rows={7}
            maxLength={MAX_TEXT_LENGTH}
            placeholder="Paste notes, snippets, or codes…"
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            className="w-full border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-[#FFFFFF] dark:bg-[#171715] p-4 text-sm text-[#111110] dark:text-[#F2F1EC] placeholder:text-[#9A988F] focus:border-[#FF4F17] focus:outline-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!connectedPeer || !textValue.trim() || isSending}
              className="inline-flex items-center gap-2 bg-[#FF4F17] px-6 py-3 font-mono text-xs font-medium text-white hover:bg-[#E03F0C] disabled:opacity-35 transition-colors min-h-[48px]"
            >
              Send text
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      {/* Link Panel */}
      {tab === 'link' && (
        <form onSubmit={(e) => void handleSendLink(e)} className="space-y-5 max-w-2xl">
          <div>
            <label htmlFor="send-link-url" className="block font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
              DESTINATION URL
            </label>
            <input
              id="send-link-url"
              type="text"
              placeholder="https://example.com/article"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              className="mt-2 w-full border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-[#FFFFFF] dark:bg-[#171715] px-4 py-3 font-mono text-sm text-[#111110] dark:text-[#F2F1EC] placeholder:text-[#9A988F] focus:border-[#FF4F17] focus:outline-none min-h-[48px]"
            />
            {linkValidation && !linkValidation.valid && (
              <p className="mt-1.5 font-mono text-xs text-[#DC2626]">{linkValidation.error}</p>
            )}
            {linkValidation?.valid && linkValidation.hostname && (
              <p className="mt-1.5 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
                Verified host: {linkValidation.hostname}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="send-link-title" className="block font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
              LABEL (OPTIONAL)
            </label>
            <input
              id="send-link-title"
              type="text"
              maxLength={120}
              placeholder="Reference link"
              value={linkTitle}
              onChange={(e) => setLinkTitle(e.target.value)}
              className="mt-2 w-full border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-[#FFFFFF] dark:bg-[#171715] px-4 py-3 text-sm text-[#111110] dark:text-[#F2F1EC] placeholder:text-[#9A988F] focus:border-[#FF4F17] focus:outline-none min-h-[48px]"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!connectedPeer || !linkValidation?.valid || isSending}
              className="inline-flex items-center gap-2 bg-[#FF4F17] px-6 py-3 font-mono text-xs font-medium text-white hover:bg-[#E03F0C] disabled:opacity-35 transition-colors min-h-[48px]"
            >
              Send link
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      )}

      {/* Outgoing Queue Ledger */}
      {outgoingTransfers.length > 0 && (
        <section className="space-y-3 pt-4">
          <h2 className="font-display text-xl font-bold text-[#111110] dark:text-[#F2F1EC]">Outgoing queue</h2>
          <div className="border-t border-[#111110] dark:border-[#F2F1EC] divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
            {outgoingTransfers.map((item) => {
              const active =
                item.status === 'pending' ||
                item.status === 'awaiting-approval' ||
                item.status === 'transferring' ||
                item.status === 'verifying';
              return (
                <div key={item.transferId} className="py-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#111110] dark:text-[#F2F1EC] truncate">{item.fileName}</p>
                      <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
                        <span className="tabular-nums">{formatBytes(item.sizeBytes)}</span>
                        <span className="mx-1.5">/</span>
                        <span>{item.method === 'webrtc-p2p' ? 'P2P' : 'RELAY'}</span>
                        <span className="mx-1.5">/</span>
                        <span className="uppercase">
                          {item.status === 'awaiting-approval'
                            ? 'Awaiting consent'
                            : item.status === 'completed' && item.integrityVerified
                              ? 'Verified'
                              : item.status}
                        </span>
                      </p>
                    </div>
                    {active && (
                      <button
                        type="button"
                        onClick={() => cancelTransfer(item.transferId)}
                        className="inline-flex items-center gap-1 font-mono text-xs text-[#DC2626] hover:underline min-h-[36px]"
                      >
                        <X className="w-3.5 h-3.5" /> Cancel
                      </button>
                    )}
                    {item.status === 'failed' && item.kind === 'file' && (
                      <button
                        type="button"
                        onClick={() => void retryTransfer(item.transferId)}
                        className="inline-flex items-center gap-1 border border-[#FF4F17] px-3 py-1.5 font-mono text-xs text-[#FF4F17] hover:bg-[#FF4F17] hover:text-white transition-colors min-h-[36px]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> Retry
                      </button>
                    )}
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
                        <span>{Math.round(item.progress * 100)}%</span>
                        <span>{item.speedBps > 0 ? `${formatBytes(item.speedBps)}/s` : ''}</span>
                      </div>
                    </div>
                  )}
                  {item.error && <p className="font-mono text-xs text-[#DC2626]">{item.error}</p>}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

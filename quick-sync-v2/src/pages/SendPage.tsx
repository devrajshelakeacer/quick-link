import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DEFAULT_MAX_RELAY_BYTES, MAX_TEXT_LENGTH, formatBytes, validateShareUrl, type TransferMethod } from '../../packages/shared/index.ts';
import { ArrowRightIcon, CloseIcon, FileClipIcon, RetryIcon, TrashIcon, UploadIcon } from '../components/Icons.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';

type Tab = 'files' | 'text' | 'link';

export const SendPage: React.FC = () => {
  useDocumentMeta('Send Files, Text & Links — Quick Link', 'Send files, media, text snippets, or validated links directly over WebRTC P2P.');
  const { connectedPeer, activeMethod, webrtcPhase, rtcConfig, stagedFiles, setStagedFiles, transfers, sendFiles, sendText, sendLink, cancelTransfer, retryTransfer, pushToast } = useQuickSync();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('files');
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [overrideMethod, setOverrideMethod] = useState<'auto' | TransferMethod>('auto');
  const [textValue, setTextValue] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (stagedFiles.length > 0) {
      setFiles((prev) => [...prev, ...stagedFiles]);
      setStagedFiles([]);
    }
  }, [stagedFiles, setStagedFiles]);

  useEffect(() => {
    const sharedUrl = searchParams.get('url')?.trim() ?? '';
    const sharedText = searchParams.get('text')?.trim() ?? '';
    const sharedTitle = searchParams.get('title')?.trim() ?? '';
    if (!sharedUrl && !sharedText && !sharedTitle) return;

    const extractedUrl = sharedUrl || (validateShareUrl(sharedText).valid ? sharedText : '');
    if (extractedUrl) {
      setTab('link');
      setLinkUrl(extractedUrl);
      if (sharedTitle) setLinkTitle(sharedTitle);
      pushToast({ tone: 'info', message: 'Loaded shared link from share sheet.' });
    } else {
      setTab('text');
      const combined = [sharedTitle, sharedText].filter(Boolean).join('\n');
      setTextValue(combined);
      pushToast({ tone: 'info', message: 'Loaded shared text from share sheet.' });
    }
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, pushToast]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const pasted = Array.from(e.clipboardData?.files ?? []);
      if (pasted.length > 0) {
        e.preventDefault();
        setTab('files');
        setFiles((prev) => [...prev, ...pasted]);
        pushToast({ tone: 'info', message: `Added ${pasted.length} pasted file(s).` });
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [pushToast]);

  const previews = useMemo(
    () => files.map((f) => ({ file: f, url: f.type.startsWith('image/') && f.type !== 'image/svg+xml' ? URL.createObjectURL(f) : null })),
    [files]
  );
  useEffect(() => () => { for (const p of previews) if (p.url) URL.revokeObjectURL(p.url); }, [previews]);

  const outgoing = transfers.filter((t) => t.direction === 'sent').slice(0, 8);
  const linkCheck = linkUrl.trim() ? validateShareUrl(linkUrl) : null;
  const maxRelayBytes = rtcConfig?.maxRelayFileBytes ?? DEFAULT_MAX_RELAY_BYTES;
  const tabs: Tab[] = ['files', 'text', 'link'];

  const transmitFiles = async () => {
    if (!files.length || !connectedPeer) return;
    setSending(true);
    const batch = [...files];
    setFiles([]);
    await sendFiles(batch, overrideMethod === 'auto' ? undefined : overrideMethod);
    setSending(false);
  };

  return (
    <div className="space-y-8 ql-enter">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold">Send</h1>
          <p className="mt-1 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
            {connectedPeer ? `TARGET: ${connectedPeer.deviceName} / ${activeMethod === 'webrtc-p2p' ? 'DIRECT P2P' : 'ENCRYPTED RELAY'}` : 'NO ACTIVE PEER'}
          </p>
        </div>
        {!connectedPeer && <Link to="/pair" className="inline-flex items-center gap-2 bg-[#FF4F17] px-4 py-2.5 font-mono text-xs text-white min-h-[42px]">Pair device <ArrowRightIcon className="w-3.5 h-3.5" /></Link>}
      </div>

      <div
        className="flex gap-8 border-b border-[#D6D3CB] dark:border-[#2D2C27]"
        role="tablist"
        aria-label="Send mode"
        onKeyDown={(e) => {
          const idx = tabs.indexOf(tab);
          if (e.key === 'ArrowRight') { e.preventDefault(); setTab(tabs[(idx + 1) % tabs.length]); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); setTab(tabs[(idx - 1 + tabs.length) % tabs.length]); }
        }}
      >
        {tabs.map((id) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
            className={`pb-3 font-mono text-xs uppercase border-b-2 -mb-[1px] ${tab === id ? 'border-[#FF4F17] font-semibold' : 'border-transparent text-[#5A5852] dark:text-[#9A988F]'}`}
          >
            {id}
          </button>
        ))}
      </div>

      {tab === 'files' && (
        <div id="panel-files" role="tabpanel" aria-labelledby="tab-files" className="space-y-6">
          <div
            role="button"
            tabIndex={0}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files?.length) setFiles((p) => [...p, ...Array.from(e.dataTransfer.files)]); }}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click(); } }}
            className={`cursor-pointer border-2 border-dashed p-12 text-center signal-grid-bg ${dragging ? 'border-[#FF4F17] bg-[#FF4F17]/5' : 'border-[#111110]/25 dark:border-[#F2F1EC]/25 bg-white dark:bg-[#171715]'}`}
          >
            <input ref={inputRef} type="file" multiple className="hidden" onChange={(e) => { if (e.target.files?.length) setFiles((p) => [...p, ...Array.from(e.target.files!)]); e.target.value = ''; }} />
            <UploadIcon className="mx-auto w-8 h-8 text-[#FF4F17]" />
            <p className="mt-3 font-bold text-lg">{dragging ? 'Release to queue files' : 'Drop files, click to browse, or paste (Ctrl/Cmd+V)'}</p>
            <p className="mt-1 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">RELAY LIMIT {formatBytes(maxRelayBytes)} · SHA-256 VERIFIED</p>
          </div>

          {previews.length > 0 && (
            <div className="space-y-4">
              <div className="border-t border-[#111110] dark:border-[#F2F1EC] divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
                {previews.map(({ file, url }, i) => (
                  <div key={`${file.name}-${i}`} className="flex items-center justify-between gap-4 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {url ? <img src={url} alt={file.name} className="h-10 w-10 object-cover border border-[#D6D3CB]" /> : <FileClipIcon className="w-5 h-5 shrink-0 opacity-60" />}
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{file.name}</p>
                        <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">{formatBytes(file.size)}</p>
                      </div>
                    </div>
                    <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((p) => p.filter((_, idx) => idx !== i))} className="p-2 text-[#5A5852] hover:text-[#DC2626]"><TrashIcon className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <select aria-label="Transfer method" value={overrideMethod} onChange={(e) => setOverrideMethod(e.target.value as 'auto' | TransferMethod)} className="border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-white dark:bg-[#171715] px-3 py-2 font-mono text-xs min-h-[42px]">
                  <option value="auto">Auto ({webrtcPhase === 'connected' ? 'Direct P2P' : 'Encrypted Relay'})</option>
                  <option value="webrtc-p2p">Direct WebRTC P2P</option>
                  <option value="cloud-relay">Encrypted Cloud Relay</option>
                </select>
                <button type="button" disabled={!connectedPeer || sending} onClick={() => void transmitFiles()} className="inline-flex items-center gap-2 bg-[#FF4F17] px-6 py-3 font-mono text-xs font-medium text-white disabled:opacity-35 min-h-[46px]">
                  {sending ? 'Preparing…' : `Transmit ${files.length} file(s)`} <ArrowRightIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'text' && (
        <form id="panel-text" role="tabpanel" aria-labelledby="tab-text" onSubmit={(e) => { e.preventDefault(); setSending(true); void sendText(textValue).then((ok) => { setSending(false); if (ok) setTextValue(''); }); }} className="space-y-4 max-w-3xl">
          <div className="flex justify-between font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
            <label htmlFor="ql-text">PLAIN TEXT</label>
            <span>{textValue.length.toLocaleString()} / {MAX_TEXT_LENGTH.toLocaleString()}</span>
          </div>
          <textarea id="ql-text" rows={7} maxLength={MAX_TEXT_LENGTH} value={textValue} onChange={(e) => setTextValue(e.target.value)} placeholder="Paste notes, snippets, or codes…" className="w-full border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-white dark:bg-[#171715] p-4 text-sm focus:border-[#FF4F17] focus:outline-none" />
          <div className="flex justify-end">
            <button type="submit" disabled={!connectedPeer || !textValue.trim() || sending} className="inline-flex items-center gap-2 bg-[#FF4F17] px-6 py-3 font-mono text-xs text-white disabled:opacity-35 min-h-[46px]">Send text <ArrowRightIcon className="w-4 h-4" /></button>
          </div>
        </form>
      )}

      {tab === 'link' && (
        <form id="panel-link" role="tabpanel" aria-labelledby="tab-link" onSubmit={(e) => { e.preventDefault(); setSending(true); void sendLink(linkUrl, linkTitle).then((ok) => { setSending(false); if (ok) { setLinkUrl(''); setLinkTitle(''); } }); }} className="space-y-4 max-w-2xl">
          <div>
            <label htmlFor="ql-link" className="block font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">URL</label>
            <input id="ql-link" type="text" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://example.com" className="mt-1.5 w-full border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-white dark:bg-[#171715] px-4 py-3 font-mono text-sm min-h-[48px]" />
            {linkCheck && !linkCheck.valid && <p className="mt-1 font-mono text-xs text-[#DC2626]">{linkCheck.error}</p>}
          </div>
          <div>
            <label htmlFor="ql-link-title" className="block font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">LABEL (OPTIONAL)</label>
            <input id="ql-link-title" type="text" maxLength={120} value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} className="mt-1.5 w-full border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-white dark:bg-[#171715] px-4 py-3 text-sm min-h-[48px]" />
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={!connectedPeer || !linkCheck?.valid || sending} className="inline-flex items-center gap-2 bg-[#FF4F17] px-6 py-3 font-mono text-xs text-white disabled:opacity-35 min-h-[46px]">Send link <ArrowRightIcon className="w-4 h-4" /></button>
          </div>
        </form>
      )}

      {outgoing.length > 0 && (
        <section className="space-y-3 pt-4">
          <h2 className="font-semibold text-xl">Outgoing queue</h2>
          <div className="border-t border-[#111110] dark:border-[#F2F1EC] divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
            {outgoing.map((item) => {
              const active = ['pending', 'awaiting-approval', 'transferring', 'verifying'].includes(item.status);
              return (
                <div key={item.transferId} className="py-4 space-y-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{item.fileName}</p>
                      <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
                        {formatBytes(item.sizeBytes)} / {item.method === 'webrtc-p2p' ? 'P2P' : 'RELAY'} / {item.status.toUpperCase()}
                      </p>
                    </div>
                    {active && <button type="button" onClick={() => cancelTransfer(item.transferId)} className="inline-flex items-center gap-1 font-mono text-xs text-[#DC2626]"><CloseIcon className="w-3.5 h-3.5" /> Cancel</button>}
                    {item.status === 'failed' && item.kind === 'file' && <button type="button" onClick={() => void retryTransfer(item.transferId)} className="inline-flex items-center gap-1 border border-[#FF4F17] px-3 py-1 font-mono text-xs text-[#FF4F17]"><RetryIcon className="w-3.5 h-3.5" /> Retry</button>}
                  </div>
                  {(item.status === 'transferring' || item.status === 'verifying') && (
                    <div className="space-y-1">
                      <div className="flex justify-between font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F] tabular-nums">
                        <span>{item.status === 'verifying' ? 'Verifying…' : `${Math.round(item.progress * 100)}%`}</span>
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
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { formatCountdown, normalizePairingCode } from '../../packages/shared/index.ts';
import { CodeInput } from '../components/CodeInput.tsx';
import { DeviceIcon } from '../components/DeviceIcon.tsx';
import { ArrowRightIcon, CheckIcon, CloseIcon, CopyIcon, RefreshIcon, ShieldAlertIcon } from '../components/Icons.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';

export const PairPage: React.FC = () => {
  useDocumentMeta('Pair Device — Quick Link', 'Pair two devices instantly with a temporary 6-character code or QR deep-link.');
  const {
    session, connectedPeer, pendingGuest, settings, signalState,
    startHostingSession, joinSession, approveGuest, rejectGuest, disconnectSession, pushToast,
  } = useQuickSync();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [qrDataUrl, setQrDataUrl] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [isStarting, setIsStarting] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const autoJoinedRef = useRef(false);
  const autoHostedRef = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (autoJoinedRef.current) return;
    const room = searchParams.get('room');
    const secret = searchParams.get('secret');
    const code = searchParams.get('code');
    if (room && secret) {
      autoJoinedRef.current = true;
      setIsJoining(true);
      void joinSession({ roomId: room, pairingSecret: secret }).finally(() => {
        setIsJoining(false);
        setSearchParams({}, { replace: true });
      });
    } else if (code) {
      setJoinCode(normalizePairingCode(code));
      setSearchParams({}, { replace: true });
    }
  }, [joinSession, searchParams, setSearchParams]);

  useEffect(() => {
    if (session || isStarting || isJoining || autoJoinedRef.current || autoHostedRef.current) return;
    autoHostedRef.current = true;
    setIsStarting(true);
    void startHostingSession().finally(() => setIsStarting(false));
  }, [session, isStarting, isJoining, startHostingSession]);

  const pairingUrl = useMemo(() => {
    if (!session || session.role !== 'host' || !session.pairingSecret) return '';
    return `${window.location.origin}/pair?${new URLSearchParams({ room: session.roomId, secret: session.pairingSecret }).toString()}`;
  }, [session]);

  useEffect(() => {
    if (!pairingUrl) { setQrDataUrl(''); return; }
    let cancelled = false;
    QRCode.toDataURL(pairingUrl, { width: 280, margin: 2, color: { dark: '#111110', light: '#FFFFFF' }, errorCorrectionLevel: 'M' })
      .then((url) => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setQrDataUrl(''); });
    return () => { cancelled = true; };
  }, [pairingUrl]);

  const remainingMs = session ? Math.max(0, session.expiresAt - nowMs) : 0;
  const expiryPct = session ? Math.max(0, Math.min(100, Math.round((remainingMs / (10 * 60 * 1000)) * 100))) : 0;

  const copyCode = async () => {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(session.pairingCode);
      setCopied(true);
      pushToast({ tone: 'success', message: 'Pairing code copied.' });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast({ tone: 'warning', message: 'Copy blocked.' });
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizePairingCode(joinCode);
    if (cleaned.length !== 6) return;
    setIsJoining(true);
    const ok = await joinSession({ pairingCode: cleaned });
    setIsJoining(false);
    if (ok) setJoinCode('');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Pair device</h1>
          <p className="mt-1.5 text-sm text-[#5A5852] dark:text-[#9A988F]">Scan the QR code or enter a temporary 6-character pairing code.</p>
        </div>
        <div className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
          {settings.deviceName} / <span className="uppercase">{signalState}</span>
        </div>
      </div>

      {pendingGuest && (
        <div role="alertdialog" aria-labelledby="approval-heading" className="border-2 border-[#FF4F17] bg-white dark:bg-[#171715] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlertIcon className="w-6 h-6 text-[#FF4F17] shrink-0" />
            <div>
              <h2 id="approval-heading" className="font-bold text-lg">Incoming pairing request</h2>
              <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">
                <strong className="text-[#111110] dark:text-[#F2F1EC]">{pendingGuest.deviceName}</strong> ({pendingGuest.deviceType}) wants to join.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => approveGuest(pendingGuest.peerId)} className="bg-[#FF4F17] px-5 py-2.5 font-mono text-xs font-medium text-white min-h-[44px]">Approve</button>
            <button type="button" onClick={() => rejectGuest(pendingGuest.peerId)} className="border border-[#111110] dark:border-[#F2F1EC] px-5 py-2.5 font-mono text-xs font-medium min-h-[44px]">Decline</button>
          </div>
        </div>
      )}

      {connectedPeer && (
        <div className="border border-[#111110] dark:border-[#F2F1EC] bg-white dark:bg-[#171715] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center bg-[#FF4F17] text-white">
              <DeviceIcon type={connectedPeer.deviceType} />
            </span>
            <div>
              <h2 className="font-bold">Connected to {connectedPeer.deviceName}</h2>
              <p className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">Room {session?.pairingCode} · ready</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => navigate('/send')} className="bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] px-5 py-2.5 font-mono text-xs font-medium min-h-[44px]">Send files</button>
            <button type="button" onClick={() => navigate('/device')} className="border border-[#D6D3CB] dark:border-[#2D2C27] px-4 py-2.5 font-mono text-xs font-medium min-h-[44px]">Diagnostics</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <section className="lg:col-span-7 space-y-5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold text-xl">Session ticket</h2>
            {session && <span className="font-mono text-xs tabular-nums text-[#5A5852] dark:text-[#9A988F]">TTL {formatCountdown(remainingMs)}</span>}
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-7 border border-[#D6D3CB] dark:border-[#2D2C27] bg-white dark:bg-[#171715] p-6">
            <div className="flex h-52 w-52 shrink-0 items-center justify-center bg-white p-3 border border-[#111110]">
              {qrDataUrl ? <img src={qrDataUrl} alt="Quick Link pairing QR" className="h-full w-full object-contain" /> : <span className="font-mono text-xs text-[#5A5852] text-center">{isStarting ? 'Generating…' : session?.role === 'guest' ? 'Joined as guest' : 'Click Refresh'}</span>}
            </div>
            <div className="flex-1 space-y-5 w-full">
              <div className="text-center sm:text-left">
                <p className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">6-character code</p>
                <div className="flex items-center justify-center sm:justify-start gap-3 mt-1">
                  <span className="font-mono text-3xl sm:text-5xl font-semibold tracking-[0.14em] tabular-nums">{session?.pairingCode ?? '------'}</span>
                  {session && (
                    <button type="button" onClick={() => void copyCode()} aria-label="Copy pairing code" className="flex h-11 w-11 items-center justify-center border border-[#D6D3CB] dark:border-[#2D2C27]">
                      {copied ? <CheckIcon className="w-4 h-4 text-[#16A34A]" /> : <CopyIcon className="w-4 h-4" />}
                    </button>
                  )}
                </div>
              </div>
              <div className="h-1 w-full bg-[#EAE8E2] dark:bg-[#2D2C27]">
                <div className="h-full bg-[#FF4F17] transition-all duration-500" style={{ width: `${expiryPct}%` }} />
              </div>
              <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
                <button type="button" disabled={isStarting} onClick={() => { setIsStarting(true); void startHostingSession().finally(() => setIsStarting(false)); }} className="inline-flex items-center gap-2 border border-[#111110] dark:border-[#F2F1EC] px-4 py-2 font-mono text-xs min-h-[42px] disabled:opacity-40">
                  <RefreshIcon className="w-3.5 h-3.5" /> Refresh
                </button>
                {session && (
                  <button type="button" onClick={() => void disconnectSession()} className="inline-flex items-center gap-2 px-4 py-2 font-mono text-xs text-[#DC2626] min-h-[42px]">
                    <CloseIcon className="w-3.5 h-3.5" /> Cancel session
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 space-y-5">
          <div>
            <h2 className="font-semibold text-xl">Join another device</h2>
            <p className="mt-1 text-sm text-[#5A5852] dark:text-[#9A988F]">Type or paste the 6-character code shown on the host device.</p>
          </div>
          <form onSubmit={(e) => void handleJoin(e)} className="space-y-4">
            <CodeInput value={joinCode} onChange={setJoinCode} disabled={isJoining} />
            <button type="submit" disabled={isJoining || normalizePairingCode(joinCode).length !== 6} className="w-full flex items-center justify-between bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] px-5 py-3.5 font-mono text-xs font-medium min-h-[48px] disabled:opacity-35 hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white">
              <span>{isJoining ? 'Connecting…' : 'Connect to peer'}</span>
              <ArrowRightIcon className="w-4 h-4" />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};

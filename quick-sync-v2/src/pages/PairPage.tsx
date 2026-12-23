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
    nearbyPeers, nearbyActive, nearbyInvite,
    startNearbyDiscovery, stopNearbyDiscovery, inviteNearbyPeer, acceptNearbyInvite, declineNearbyInvite,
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
  const [sessionTotalMs, setSessionTotalMs] = useState(10 * 60 * 1000);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const autoJoinedRef = useRef(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => () => {
    stopNearbyDiscovery();
  }, [stopNearbyDiscovery]);

  useEffect(() => {
    if (session) {
      const span = session.expiresAt - Date.now();
      if (span > sessionTotalMs) setSessionTotalMs(span);
    }
  }, [session, sessionTotalMs]);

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

  const stopScanner = () => {
    setScanning(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => () => stopScanner(), []);

  const startScanner = async () => {
    const Detector = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      pushToast({ tone: 'warning', message: 'In-app QR scanning is unavailable in this browser. Use your camera app or enter the 6-character code.' });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setScanning(true);
      const detector = new Detector({ formats: ['qr_code'] });
      window.setTimeout(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        const poll = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const raw = codes[0]?.rawValue;
            if (raw) {
              stopScanner();
              try {
                const parsed = new URL(raw);
                const r = parsed.searchParams.get('room');
                const s = parsed.searchParams.get('secret');
                if (r && s) {
                  setIsJoining(true);
                  await joinSession({ roomId: r, pairingSecret: s });
                  setIsJoining(false);
                  return;
                }
              } catch {
                // ignore non-URL QR
              }
              const cleaned = normalizePairingCode(raw);
              if (cleaned.length === 6) {
                setJoinCode(cleaned);
                pushToast({ tone: 'info', message: `Scanned code ${cleaned}` });
              }
              return;
            }
          } catch {
            // keep polling
          }
          if (streamRef.current) window.setTimeout(() => void poll(), 350);
        };
        void poll();
      }, 80);
    } catch {
      stopScanner();
      pushToast({ tone: 'warning', message: 'Camera permission denied. Enter the 6-character code instead.' });
    }
  };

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
  const expiryPct = session ? Math.max(0, Math.min(100, Math.round((remainingMs / Math.max(1, sessionTotalMs)) * 100))) : 0;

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
    <div className="space-y-8 ql-enter">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Pair device</h1>
          <p className="mt-1.5 text-sm text-[#5A5852] dark:text-[#9A988F]">Discover nearby devices on your network, generate a QR code, or enter a 6-character code.</p>
        </div>
        <div className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
          {settings.deviceName} / <span className="uppercase">{signalState}</span>
        </div>
      </div>

      {nearbyInvite && (
        <div role="alertdialog" aria-labelledby="nearby-invite-heading" className="border-2 border-[#FF4F17] bg-white dark:bg-[#171715] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlertIcon className="w-6 h-6 text-[#FF4F17] shrink-0" />
            <div>
              <h2 id="nearby-invite-heading" className="font-bold text-lg">Nearby connection request</h2>
              <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">
                <strong className="text-[#111110] dark:text-[#F2F1EC]">{nearbyInvite.deviceName}</strong> ({nearbyInvite.deviceType}) wants to pair on your local network.
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void acceptNearbyInvite()} className="bg-[#FF4F17] px-5 py-2.5 font-mono text-xs font-medium text-white min-h-[44px] ql-press">Accept</button>
            <button type="button" onClick={declineNearbyInvite} className="border border-[#111110] dark:border-[#F2F1EC] px-5 py-2.5 font-mono text-xs font-medium min-h-[44px] ql-press">Decline</button>
          </div>
        </div>
      )}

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
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => navigate('/scratchpad')} className="bg-[#FF4F17] text-white px-5 py-2.5 font-mono text-xs font-medium min-h-[44px]">Open scratchpad</button>
            <button type="button" onClick={() => navigate('/send')} className="bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] px-5 py-2.5 font-mono text-xs font-medium min-h-[44px]">Send files</button>
            <button type="button" onClick={() => navigate('/device')} className="border border-[#D6D3CB] dark:border-[#2D2C27] px-4 py-2.5 font-mono text-xs font-medium min-h-[44px]">Diagnostics</button>
          </div>
        </div>
      )}

      <section className="border border-[#D6D3CB] dark:border-[#2D2C27] bg-white dark:bg-[#171715] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-xl">Nearby devices</h2>
            <p className="mt-1 text-sm text-[#5A5852] dark:text-[#9A988F]">
              Zero-code discovery on your same network using a salted IP hash. Raw IPs are never stored or exposed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => (nearbyActive ? stopNearbyDiscovery() : startNearbyDiscovery())}
            className={`px-4 py-2.5 font-mono text-xs font-medium min-h-[42px] ql-press ${
              nearbyActive
                ? 'border border-[#111110] dark:border-[#F2F1EC] text-[#111110] dark:text-[#F2F1EC]'
                : 'bg-[#FF4F17] text-white hover:bg-[#E03F0C]'
            }`}
          >
            {nearbyActive ? 'Stop scanning' : 'Scan nearby'}
          </button>
        </div>

        {nearbyActive && (
          nearbyPeers.length === 0 ? (
            <div className="border border-dashed border-[#D6D3CB] dark:border-[#2D2C27] p-6 text-center signal-grid-bg">
              <p className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F] inline-flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#FF4F17] ql-signal-pulse" />
                Listening for devices on your network… open /pair on another device and tap Scan nearby.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#D6D3CB] dark:divide-[#2D2C27] border-t border-[#D6D3CB] dark:border-[#2D2C27]">
              {nearbyPeers.map((peer) => (
                <li key={peer.nearbyId} className="flex items-center justify-between gap-4 py-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-10 w-10 items-center justify-center border border-[#111110] dark:border-[#F2F1EC] shrink-0">
                      <DeviceIcon type={peer.deviceType} />
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium truncate">{peer.deviceName}</p>
                      <p className="font-mono text-[11px] uppercase text-[#5A5852] dark:text-[#9A988F]">{peer.deviceType}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => inviteNearbyPeer(peer.nearbyId)}
                    className="bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] px-4 py-2 font-mono text-xs font-medium min-h-[40px] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white ql-press"
                  >
                    Connect
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <section className="lg:col-span-7 space-y-5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold text-xl">Host a session</h2>
            {session && <span className="font-mono text-xs tabular-nums text-[#5A5852] dark:text-[#9A988F]">TTL {formatCountdown(remainingMs)}</span>}
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-7 border border-[#D6D3CB] dark:border-[#2D2C27] bg-white dark:bg-[#171715] p-6">
            <div className="flex h-52 w-52 shrink-0 items-center justify-center bg-white p-3 border border-[#111110]">
              {qrDataUrl ? <img src={qrDataUrl} alt="Quick Link pairing QR" className="h-full w-full object-contain" /> : <span className="font-mono text-xs text-[#5A5852] text-center">{isStarting ? 'Generating…' : session?.role === 'guest' ? 'Joined as guest' : 'Click Generate code'}</span>}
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
                <div className="h-full w-full bg-[#FF4F17] ql-progress-bar" style={{ transform: `scaleX(${expiryPct / 100})` }} />
              </div>
              <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
                <button type="button" disabled={isStarting} onClick={() => { setIsStarting(true); void startHostingSession().then((s) => { if (s) setSessionTotalMs(Math.max(60_000, s.expiresAt - Date.now())); }).finally(() => setIsStarting(false)); }} className="inline-flex items-center gap-2 bg-[#FF4F17] text-white px-4 py-2 font-mono text-xs min-h-[42px] disabled:opacity-40">
                  <RefreshIcon className="w-3.5 h-3.5" /> {session ? 'Refresh code' : 'Generate code'}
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
            <p className="mt-1 text-sm text-[#5A5852] dark:text-[#9A988F]">Type or paste the 6-character code shown on the host device, or scan its QR code.</p>
          </div>
          <form onSubmit={(e) => void handleJoin(e)} className="space-y-4">
            <CodeInput value={joinCode} onChange={setJoinCode} disabled={isJoining} />
            <button type="submit" disabled={isJoining || normalizePairingCode(joinCode).length !== 6} className="w-full flex items-center justify-between bg-[#111110] dark:bg-[#F2F1EC] text-[#F2F1EC] dark:text-[#111110] px-5 py-3.5 font-mono text-xs font-medium min-h-[48px] disabled:opacity-35 hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white">
              <span>{isJoining ? 'Connecting…' : 'Connect to peer'}</span>
              <ArrowRightIcon className="w-4 h-4" />
            </button>
            {!scanning ? (
              <button type="button" onClick={() => void startScanner()} className="w-full border border-[#D6D3CB] dark:border-[#2D2C27] px-5 py-3 font-mono text-xs min-h-[44px] hover:border-[#111110] dark:hover:border-[#F2F1EC]">
                Scan QR with camera
              </button>
            ) : (
              <div className="space-y-2 border border-[#FF4F17] p-3 bg-white dark:bg-[#171715]">
                <video ref={videoRef} playsInline muted className="w-full aspect-square object-cover bg-black" />
                <button type="button" onClick={stopScanner} className="w-full border border-[#D6D3CB] dark:border-[#2D2C27] py-2 font-mono text-xs">Stop scanner</button>
              </div>
            )}
          </form>
        </section>
      </div>
    </div>
  );
};

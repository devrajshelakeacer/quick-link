import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { ArrowRight, Check, Copy, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { formatCountdown, normalizePairingCode } from '../../packages/shared/index.ts';
import { CodeInput } from '../components/CodeInput.tsx';
import { DeviceIcon } from '../components/DeviceIcon.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';

export const PairPage: React.FC = () => {
  const {
    session,
    connectedPeer,
    pendingGuest,
    settings,
    signalState,
    startHostingSession,
    joinSession,
    approveGuest,
    rejectGuest,
    disconnectSession,
    pushToast,
  } = useQuickSync();

  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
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
    const roomParam = searchParams.get('room');
    const secretParam = searchParams.get('secret');
    const codeParam = searchParams.get('code');

    if (roomParam && secretParam) {
      autoJoinedRef.current = true;
      setIsJoining(true);
      void joinSession({ roomId: roomParam, pairingSecret: secretParam }).finally(() => {
        setIsJoining(false);
        setSearchParams({}, { replace: true });
      });
    } else if (codeParam) {
      setJoinCode(normalizePairingCode(codeParam));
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
    const base = `${window.location.origin}/pair`;
    const params = new URLSearchParams({
      room: session.roomId,
      secret: session.pairingSecret,
    });
    return `${base}?${params.toString()}`;
  }, [session]);

  useEffect(() => {
    if (!pairingUrl) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(pairingUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#111110', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [pairingUrl]);

  const remainingMs = session ? Math.max(0, session.expiresAt - nowMs) : 0;
  const expiryRatio = session ? Math.max(0, Math.min(1, remainingMs / (10 * 60 * 1000))) : 0;

  const handleCopyCode = async () => {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(session.pairingCode);
      setCopied(true);
      pushToast({ tone: 'success', message: 'Pairing code copied.' });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast({ tone: 'warning', message: 'Copy blocked. Select the code manually.' });
    }
  };

  const handleRefresh = async () => {
    setIsStarting(true);
    await startHostingSession();
    setIsStarting(false);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizePairingCode(joinCode);
    if (cleaned.length !== 6) {
      pushToast({ tone: 'error', message: 'Enter all 6 characters of the pairing code.' });
      return;
    }
    setIsJoining(true);
    const ok = await joinSession({ pairingCode: cleaned });
    setIsJoining(false);
    if (ok) setJoinCode('');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#111110] dark:text-[#F2F1EC]">
            Pair device
          </h1>
          <p className="mt-1.5 text-sm text-[#5A5852] dark:text-[#9A988F]">
            Scan with another camera or enter its temporary 6-character code.
          </p>
        </div>
        <div className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
          <span>{settings.deviceName}</span>
          <span className="mx-2">/</span>
          <span className="uppercase">{signalState}</span>
        </div>
      </div>

      {/* Receiver Approval Doorbell */}
      {pendingGuest && (
        <div
          role="alertdialog"
          aria-labelledby="approval-heading"
          className="border-2 border-[#FF4F17] bg-[#FFFFFF] dark:bg-[#171715] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5"
        >
          <div className="flex items-start gap-4">
            <ShieldAlert className="w-6 h-6 text-[#FF4F17] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 id="approval-heading" className="font-display text-lg font-bold text-[#111110] dark:text-[#F2F1EC]">
                Incoming pairing request
              </h2>
              <p className="mt-1 text-sm text-[#5A5852] dark:text-[#9A988F]">
                <strong className="text-[#111110] dark:text-[#F2F1EC]">{pendingGuest.deviceName}</strong> ({pendingGuest.deviceType}) wants to join. Approve only if you initiated this.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => approveGuest(pendingGuest.peerId)}
              className="bg-[#FF4F17] px-5 py-2.5 font-mono text-xs font-medium text-white hover:bg-[#E03F0C] transition-colors min-h-[44px]"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => rejectGuest(pendingGuest.peerId)}
              className="border border-[#111110] dark:border-[#F2F1EC] px-5 py-2.5 font-mono text-xs font-medium text-[#111110] dark:text-[#F2F1EC] hover:bg-[#EAE8E2] dark:hover:bg-[#2D2C27] transition-colors min-h-[44px]"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* Active Connection Strip */}
      {connectedPeer && (
        <div className="border border-[#111110] dark:border-[#F2F1EC] bg-[#FFFFFF] dark:bg-[#171715] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center bg-[#FF4F17] text-white">
              <DeviceIcon type={connectedPeer.deviceType} className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#111110] dark:text-[#F2F1EC]">
                Connected to {connectedPeer.deviceName}
              </h2>
              <p className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">
                Room {session?.pairingCode} · ready to transfer
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/send')}
              className="bg-[#111110] dark:bg-[#F2F1EC] px-5 py-2.5 font-mono text-xs font-medium text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white transition-colors min-h-[44px]"
            >
              Send files
            </button>
            <button
              type="button"
              onClick={() => navigate('/device')}
              className="border border-[#D6D3CB] dark:border-[#2D2C27] px-4 py-2.5 font-mono text-xs font-medium text-[#111110] dark:text-[#F2F1EC] hover:border-[#111110] dark:hover:border-[#F2F1EC] transition-colors min-h-[44px]"
            >
              Diagnostics
            </button>
          </div>
        </div>
      )}

      {/* Main Split Pairing Sheet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-0">
        {/* Host QR & Code */}
        <section className="lg:col-span-7 lg:pr-10 space-y-6">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-display text-xl font-bold text-[#111110] dark:text-[#F2F1EC]">Session ticket</h2>
            {session && (
              <span className="font-mono text-xs tabular-nums text-[#5A5852] dark:text-[#9A988F]">
                TTL {formatCountdown(remainingMs)}
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center sm:items-stretch gap-8 border border-[#D6D3CB] dark:border-[#2D2C27] bg-[#FFFFFF] dark:bg-[#171715] p-6 sm:p-8">
            {/* QR Frame with registration corners */}
            <div className="relative flex h-56 w-56 shrink-0 items-center justify-center bg-white p-3 border border-[#111110]">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Quick Sync pairing QR code" className="h-full w-full object-contain" />
              ) : isStarting ? (
                <span className="font-mono text-xs text-[#5A5852]">Generating…</span>
              ) : (
                <span className="font-mono text-xs text-center text-[#5A5852] px-3">
                  {session?.role === 'guest' ? 'Joined as guest' : 'Refresh to issue QR'}
                </span>
              )}
            </div>

            <div className="flex-1 flex flex-col justify-between gap-6 w-full">
              <div className="space-y-2 text-center sm:text-left">
                <p className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">6-character code</p>
                <div className="flex items-center justify-center sm:justify-start gap-3">
                  <span className="font-mono text-3xl sm:text-5xl font-semibold tracking-[0.14em] tabular-nums text-[#111110] dark:text-[#F2F1EC]">
                    {session?.pairingCode ?? '------'}
                  </span>
                  {session && (
                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      aria-label="Copy pairing code"
                      className="inline-flex h-11 w-11 items-center justify-center border border-[#D6D3CB] dark:border-[#2D2C27] text-[#111110] dark:text-[#F2F1EC] hover:border-[#111110] dark:hover:border-[#F2F1EC] transition-colors"
                    >
                      {copied ? <Check className="w-4 h-4 text-[#16A34A]" /> : <Copy className="w-4 h-4" />}
                    </button>
                  )}
                </div>
                <p className="text-xs text-[#5A5852] dark:text-[#9A988F] pt-1">
                  {session?.role === 'guest' && session.status === 'awaiting-approval'
                    ? 'Waiting for the host device to approve…'
                    : 'QR contains a single-session expiring secret.'}
                </p>
              </div>

              {/* Expiry Progress Bar */}
              <div className="space-y-3">
                <div className="h-1 w-full bg-[#EAE8E2] dark:bg-[#2D2C27]">
                  <div
                    className="h-full bg-[#FF4F17] transition-all duration-500"
                    style={{ width: `${Math.round(expiryRatio * 100)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleRefresh()}
                    disabled={isStarting}
                    className="inline-flex items-center gap-2 border border-[#111110] dark:border-[#F2F1EC] px-4 py-2 font-mono text-xs font-medium text-[#111110] dark:text-[#F2F1EC] hover:bg-[#111110] hover:text-[#F2F1EC] dark:hover:bg-[#F2F1EC] dark:hover:text-[#111110] disabled:opacity-40 transition-colors min-h-[42px]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Refresh
                  </button>
                  {session && (
                    <button
                      type="button"
                      onClick={() => void disconnectSession()}
                      className="inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-medium text-[#DC2626] hover:underline min-h-[42px]"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      Cancel session
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Join Form */}
        <section className="lg:col-span-5 lg:border-l lg:border-[#D6D3CB] dark:lg:border-[#2D2C27] lg:pl-10 space-y-6">
          <div>
            <h2 className="font-display text-xl font-bold text-[#111110] dark:text-[#F2F1EC]">Join another device</h2>
            <p className="mt-1.5 text-sm text-[#5A5852] dark:text-[#9A988F]">
              Type or paste the 6-character code displayed on your other device.
            </p>
          </div>

          <form onSubmit={(e) => void handleJoinSubmit(e)} className="space-y-5">
            <CodeInput value={joinCode} onChange={setJoinCode} disabled={isJoining} idPrefix="pair-code" />

            <button
              type="submit"
              disabled={isJoining || normalizePairingCode(joinCode).length !== 6}
              className="w-full flex items-center justify-between bg-[#111110] dark:bg-[#F2F1EC] px-5 py-3.5 font-mono text-xs font-medium text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white disabled:opacity-35 transition-colors min-h-[48px]"
            >
              <span>{isJoining ? 'Requesting access…' : 'Connect to peer'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          <p className="border-t border-[#D6D3CB] dark:border-[#2D2C27] pt-4 text-xs text-[#5A5852] dark:text-[#9A988F] leading-relaxed">
            Code-only pairing always triggers a manual approval prompt on the host device to prevent unauthorized joins.
          </p>
        </section>
      </div>
    </div>
  );
};

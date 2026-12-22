import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, HelpCircle, QrCode, Settings } from 'lucide-react';
import { formatBytes, normalizePairingCode } from '../../packages/shared/index.ts';
import { CodeInput } from '../components/CodeInput.tsx';
import { DeviceIcon } from '../components/DeviceIcon.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { SignalStage } from '../components/SignalStage.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';

export const HomePage: React.FC = () => {
  const {
    connectedPeer,
    activeMethod,
    webrtcPhase,
    recentDevices,
    history,
    incomingPendingCount,
    settings,
    joinSession,
    sendFiles,
  } = useQuickSync();
  const navigate = useNavigate();

  const [quickCode, setQuickCode] = useState('');
  const [joining, setJoining] = useState(false);

  const handleQuickJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizePairingCode(quickCode);
    if (cleaned.length !== 6) return;
    setJoining(true);
    const ok = await joinSession({ pairingCode: cleaned });
    setJoining(false);
    if (ok) {
      setQuickCode('');
      navigate('/pair');
    }
  };

  const handleQuickDrop = (files: File[]) => {
    void sendFiles(files).then(() => navigate('/send'));
  };

  const latestTransfers = history.slice(0, 4);

  return (
    <div className="space-y-12">
      {/* Main Architectural Split Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-0">
        {/* Left Zone: Display Type + Live Spatial Signal Stage */}
        <div className="lg:col-span-7 lg:pr-10 space-y-7">
          <div className="space-y-4">
            <h1 className="font-display text-4xl sm:text-5xl xl:text-[54px] font-bold tracking-[-0.03em] leading-[1.03] text-[#111110] dark:text-[#F2F1EC]">
              Direct transfer across every screen.
            </h1>
            <p className="text-base text-[#5A5852] dark:text-[#9A988F] max-w-xl leading-relaxed">
              Send files, text, and links between phones, tablets, and computers straight from your browser. No account, no install required.
            </p>
          </div>

          <SignalStage
            localName={settings.deviceName}
            connectedPeer={connectedPeer}
            activeMethod={activeMethod}
            webrtcConnected={webrtcPhase === 'connected'}
            onQuickDropFiles={handleQuickDrop}
          />
        </div>

        {/* Right Zone: Exposed Hairline Action Dock */}
        <div className="lg:col-span-5 lg:border-l lg:border-[#D6D3CB] dark:lg:border-[#2D2C27] lg:pl-10 flex flex-col justify-between gap-8">
          {/* Quick Join by Code */}
          <div className="space-y-3 border-t border-[#111110] dark:border-[#F2F1EC] pt-4">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-display text-lg font-bold text-[#111110] dark:text-[#F2F1EC]">Join with code</h2>
              <Link to="/pair" className="font-mono text-xs text-[#FF4F17] hover:underline whitespace-nowrap">
                Show QR
              </Link>
            </div>
            <form onSubmit={(e) => void handleQuickJoin(e)} className="space-y-3 pt-1">
              <CodeInput value={quickCode} onChange={setQuickCode} disabled={joining} idPrefix="home-code" />
              <button
                type="submit"
                disabled={joining || normalizePairingCode(quickCode).length !== 6}
                className="w-full flex items-center justify-between bg-[#111110] dark:bg-[#F2F1EC] px-4 py-3 font-mono text-xs font-medium text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white disabled:opacity-35 transition-colors min-h-[46px]"
              >
                <span>{joining ? 'Requesting access…' : 'Connect to peer'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </div>

          {/* Primary Action Ledger */}
          <div className="border-t border-[#D6D3CB] dark:border-[#2D2C27] divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
            <Link
              to="/pair"
              className="group flex items-center justify-between py-4 transition-colors hover:text-[#FF4F17]"
            >
              <div className="flex items-center gap-3.5">
                <QrCode className="w-5 h-5 text-[#111110] dark:text-[#F2F1EC] group-hover:text-[#FF4F17]" aria-hidden="true" />
                <div>
                  <p className="font-medium text-sm text-[#111110] dark:text-[#F2F1EC] group-hover:text-[#FF4F17]">
                    {connectedPeer ? 'Manage pairing' : 'Host a QR session'}
                  </p>
                  <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
                    {connectedPeer ? `Paired with ${connectedPeer.deviceName}` : 'Instant scan · expires automatically'}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#5A5852] dark:text-[#9A988F] group-hover:text-[#FF4F17] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>

            <Link
              to="/send"
              className="group flex items-center justify-between py-4 transition-colors hover:text-[#FF4F17]"
            >
              <div className="flex items-center gap-3.5">
                <ArrowUpRight className="w-5 h-5 text-[#111110] dark:text-[#F2F1EC] group-hover:text-[#FF4F17]" aria-hidden="true" />
                <div>
                  <p className="font-medium text-sm text-[#111110] dark:text-[#F2F1EC] group-hover:text-[#FF4F17]">
                    Send files, text, or links
                  </p>
                  <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
                    Drag &amp; drop or paste with Ctrl/Cmd+V
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#5A5852] dark:text-[#9A988F] group-hover:text-[#FF4F17] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>

            <Link
              to="/receive"
              className="group flex items-center justify-between py-4 transition-colors hover:text-[#FF4F17]"
            >
              <div className="flex items-center gap-3.5">
                <ArrowDownLeft className="w-5 h-5 text-[#111110] dark:text-[#F2F1EC] group-hover:text-[#FF4F17]" aria-hidden="true" />
                <div>
                  <p className="font-medium text-sm text-[#111110] dark:text-[#F2F1EC] group-hover:text-[#FF4F17]">
                    Receive queue{incomingPendingCount > 0 ? ` (${incomingPendingCount})` : ''}
                  </p>
                  <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
                    Explicit accept/reject · SHA-256 verified
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#5A5852] dark:text-[#9A988F] group-hover:text-[#FF4F17] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <PWAInstallButton />
            <div className="flex items-center gap-4 font-mono text-xs text-[#5A5852] dark:text-[#9A988F] md:hidden">
              <Link to="/settings" className="inline-flex items-center gap-1 hover:text-[#FF4F17]">
                <Settings className="w-3.5 h-3.5" /> Settings
              </Link>
              <Link to="/help" className="inline-flex items-center gap-1 hover:text-[#FF4F17]">
                <HelpCircle className="w-3.5 h-3.5" /> Help
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Swiss Ledger: Recent Devices & Transfers */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 border-t border-[#111110] dark:border-[#F2F1EC] pt-8">
        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-lg font-bold text-[#111110] dark:text-[#F2F1EC]">Recent devices</h2>
            <Link to="/pair" className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F] hover:text-[#FF4F17]">
              Pair new
            </Link>
          </div>

          {recentDevices.length === 0 ? (
            <p className="border-t border-[#D6D3CB] dark:border-[#2D2C27] pt-4 text-sm text-[#5A5852] dark:text-[#9A988F]">
              Devices you pair with are remembered locally on this browser only.
            </p>
          ) : (
            <div className="border-t border-[#D6D3CB] dark:border-[#2D2C27] divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
              {recentDevices.slice(0, 4).map((dev) => (
                <div key={dev.id} className="flex items-center justify-between gap-4 py-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <DeviceIcon type={dev.deviceType} className="w-4 h-4 text-[#5A5852] dark:text-[#9A988F] shrink-0" />
                    <span className="text-sm font-medium text-[#111110] dark:text-[#F2F1EC] truncate">{dev.deviceName}</span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-[#5A5852] dark:text-[#9A988F] shrink-0">
                    {dev.lastMethod === 'webrtc-p2p' ? 'P2P' : 'RELAY'} · {new Date(dev.lastConnectedAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-lg font-bold text-[#111110] dark:text-[#F2F1EC]">Recent transfers</h2>
            <Link to="/history" className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F] hover:text-[#FF4F17]">
              Full log
            </Link>
          </div>

          {latestTransfers.length === 0 ? (
            <p className="border-t border-[#D6D3CB] dark:border-[#2D2C27] pt-4 text-sm text-[#5A5852] dark:text-[#9A988F]">
              Transfer metadata appears here locally. File contents and shared text are never persisted.
            </p>
          ) : (
            <div className="border-t border-[#D6D3CB] dark:border-[#2D2C27] divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
              {latestTransfers.map((item) => (
                <div key={item.id} className="grid grid-cols-12 items-center gap-3 py-3.5 text-sm">
                  <div className="col-span-6 sm:col-span-7 min-w-0">
                    <p className="font-medium text-[#111110] dark:text-[#F2F1EC] truncate">{item.fileName}</p>
                    <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F] truncate">
                      {item.direction === 'sent' ? 'OUT' : 'IN'} · {item.peerName}
                    </p>
                  </div>
                  <div className="col-span-3 sm:col-span-2 text-right font-mono text-xs tabular-nums text-[#5A5852] dark:text-[#9A988F]">
                    {formatBytes(item.sizeBytes)}
                  </div>
                  <div className="col-span-3 text-right font-mono text-xs tabular-nums text-[#111110] dark:text-[#F2F1EC]">
                    {item.status === 'completed' ? 'Verified' : item.status}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

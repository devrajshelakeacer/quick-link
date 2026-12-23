import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DeviceIcon } from '../components/DeviceIcon.tsx';
import { ArrowRightIcon, DirectBoltIcon, LockNodeIcon, ShieldVerifiedIcon } from '../components/Icons.tsx';
import { SignalStage } from '../components/SignalStage.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';

export const HomePage: React.FC = () => {
  useDocumentMeta(
    'Quick Link — Your devices. One connection. Everything in sync.',
    'Free browser-to-browser WebRTC file, media, plain text, and link transfer with SHA-256 verification and optional AES-256-GCM encrypted relay.'
  );
  const { settings, connectedPeer, activeMethod, webrtcPhase, recentDevices, sendFiles, setStagedFiles, pushToast } = useQuickSync();
  const navigate = useNavigate();

  const capabilities = [
    {
      icon: DirectBoltIcon,
      title: 'Direct WebRTC P2P',
      desc: '64 KB QSYN v1 chunking over DTLS DataChannel with bounded 1 MB backpressure.',
    },
    {
      icon: LockNodeIcon,
      title: 'AES-256-GCM Fallback',
      desc: 'Client-side encrypted relay with ephemeral keys and automatic post-delivery deletion.',
    },
    {
      icon: ShieldVerifiedIcon,
      title: 'SHA-256 Verified',
      desc: 'Every file and text payload is cryptographically verified before completion.',
    },
  ];

  return (
    <div className="space-y-14">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-5 space-y-6 ql-enter">
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.06]">
            Your devices. One connection. Everything in sync.
          </h1>
          <p className="text-base text-[#5A5852] dark:text-[#9A988F] leading-relaxed">
            Transfer files, media, plain text, and safe links directly between browsers over WebRTC DTLS with SHA-256 verification and optional AES-256-GCM encrypted relay fallback.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              to={connectedPeer ? '/send' : '/pair'}
              className="ql-press inline-flex items-center gap-2 bg-[#FF4F17] px-6 py-3 font-mono text-xs font-medium text-white hover:bg-[#E03F0C] min-h-[46px]"
            >
              {connectedPeer ? 'Send files' : 'Pair a device'}
              <ArrowRightIcon className="w-4 h-4" />
            </Link>
            <Link
              to="/receive"
              className="ql-press inline-flex items-center gap-2 border border-[#111110] dark:border-[#F2F1EC] px-6 py-3 font-mono text-xs font-medium hover:bg-[#111110] hover:text-[#F2F1EC] dark:hover:bg-[#F2F1EC] dark:hover:text-[#111110] min-h-[46px]"
            >
              Receive
            </Link>
          </div>
        </div>

        <div className="lg:col-span-7 ql-enter ql-enter-delay">
          <SignalStage
            localName={settings.deviceName}
            connectedPeer={connectedPeer}
            activeMethod={activeMethod}
            webrtcConnected={webrtcPhase === 'connected'}
            onQuickDropFiles={(files) => {
              if (connectedPeer) {
                void sendFiles(files);
              } else {
                setStagedFiles((prev) => [...prev, ...files]);
                pushToast({ tone: 'info', message: `Staged ${files.length} file(s). Pair a device to send.` });
              }
              navigate('/send');
            }}
          />
        </div>
      </section>

      {/* Hairline-ruled architectural capability ledger (Unslop: no uniform card boxes or eyebrow labels) */}
      <section className="border-t border-[#111110] dark:border-[#F2F1EC] divide-y divide-[#D6D3CB] dark:divide-[#2D2C27]">
        {capabilities.map(({ icon: Icon, title, desc }, i) => (
          <div key={title} className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6 items-baseline">
            <div className="sm:col-span-1 font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">0{i + 1}</div>
            <div className="sm:col-span-4 flex items-center gap-3">
              <Icon className="w-5 h-5 text-[#FF4F17] shrink-0" />
              <h2 className="font-semibold text-base">{title}</h2>
            </div>
            <p className="sm:col-span-7 text-sm text-[#5A5852] dark:text-[#9A988F] leading-relaxed">{desc}</p>
          </div>
        ))}
      </section>

      {recentDevices.length > 0 && (
        <section className="space-y-4 border-t border-[#D6D3CB] dark:border-[#2D2C27] pt-8">
          <h2 className="font-semibold text-xl">Recent devices</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {recentDevices.slice(0, 6).map((d) => (
              <div key={d.id} className="flex items-center gap-3 border border-[#D6D3CB] dark:border-[#2D2C27] bg-white dark:bg-[#171715] p-4">
                <DeviceIcon type={d.deviceType} className="w-5 h-5 text-[#FF4F17] shrink-0" />
                <div className="min-w-0">
                  <p className="font-medium text-sm truncate">{d.deviceName}</p>
                  <p className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
                    {d.lastMethod === 'webrtc-p2p' ? 'P2P' : 'Relay'} · {new Date(d.lastConnectedAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

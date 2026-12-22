import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, ShieldCheck, Zap } from 'lucide-react';
import { DeviceIcon } from '../components/DeviceIcon.tsx';
import { SignalStage } from '../components/SignalStage.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';

export const HomePage: React.FC = () => {
  const { settings, connectedPeer, activeMethod, webrtcPhase, recentDevices, sendFiles } = useQuickSync();
  const navigate = useNavigate();

  return (
    <div className="space-y-12">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-5 space-y-5">
          <p className="font-mono text-xs uppercase tracking-widest text-[#FF4F17]">Zero-account cross-device sync</p>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.08]">
            Your devices. One connection. Everything in sync.
          </h1>
          <p className="text-base text-[#5A5852] dark:text-[#9A988F] leading-relaxed">
            Transfer files, media, plain text, and safe links directly between browsers over WebRTC DTLS with SHA-256 verification and optional AES-256-GCM encrypted relay fallback.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              to={connectedPeer ? '/send' : '/pair'}
              className="inline-flex items-center gap-2 bg-[#FF4F17] px-6 py-3 font-mono text-xs font-medium text-white hover:bg-[#E03F0C] min-h-[46px]"
            >
              {connectedPeer ? 'Send files' : 'Pair a device'}
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/receive"
              className="inline-flex items-center gap-2 border border-[#111110] dark:border-[#F2F1EC] px-6 py-3 font-mono text-xs font-medium hover:bg-[#111110] hover:text-[#F2F1EC] dark:hover:bg-[#F2F1EC] dark:hover:text-[#111110] min-h-[46px]"
            >
              Receive
            </Link>
          </div>
        </div>

        <div className="lg:col-span-7">
          <SignalStage
            localName={settings.deviceName}
            connectedPeer={connectedPeer}
            activeMethod={activeMethod}
            webrtcConnected={webrtcPhase === 'connected'}
            onQuickDropFiles={(files) => {
              void sendFiles(files);
              navigate('/send');
            }}
          />
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-6 border-t border-[#D6D3CB] dark:border-[#2D2C27] pt-8">
        {[
          { icon: Zap, title: 'Direct WebRTC P2P', desc: '64 KB QSYN v1 chunking over DTLS DataChannel with bounded 1 MB backpressure.' },
          { icon: Lock, title: 'AES-256-GCM Fallback', desc: 'Client-side encrypted relay with ephemeral keys and automatic post-delivery deletion.' },
          { icon: ShieldCheck, title: 'SHA-256 Verified', desc: 'Every file and text payload is cryptographically checked before completion.' },
        ].map(({ icon: Icon, title, desc }) => (
          <div key={title} className="space-y-2">
            <Icon className="w-5 h-5 text-[#FF4F17]" />
            <h2 className="font-bold text-lg">{title}</h2>
            <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">{desc}</p>
          </div>
        ))}
      </section>

      {recentDevices.length > 0 && (
        <section className="space-y-3 border-t border-[#D6D3CB] dark:border-[#2D2C27] pt-8">
          <h2 className="font-bold text-xl">Recent devices</h2>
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

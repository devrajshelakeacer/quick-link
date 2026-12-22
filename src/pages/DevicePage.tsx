import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Power } from 'lucide-react';
import { formatBytes } from '../../packages/shared/index.ts';
import { DeviceIcon } from '../components/DeviceIcon.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';

export const DevicePage: React.FC = () => {
  const {
    session,
    connectedPeer,
    signalState,
    webrtcPhase,
    connectionStats,
    activeMethod,
    disconnectSession,
    rtcConfig,
  } = useQuickSync();
  const navigate = useNavigate();

  if (!connectedPeer || !session) {
    return (
      <div className="max-w-lg py-12 space-y-5">
        <h1 className="font-display text-3xl font-bold text-[#111110] dark:text-[#F2F1EC]">No peer connected</h1>
        <p className="text-sm text-[#5A5852] dark:text-[#9A988F] leading-relaxed">
          Pair with a phone, tablet, or computer to inspect measured WebRTC diagnostics and transport state.
        </p>
        <Link
          to="/pair"
          className="inline-flex items-center justify-center bg-[#FF4F17] px-6 py-3 font-mono text-xs font-medium text-white hover:bg-[#E03F0C] transition-colors min-h-[46px]"
        >
          Pair device
        </Link>
      </div>
    );
  }

  const handleDisconnect = async () => {
    await disconnectSession();
    navigate('/');
  };

  const rows = [
    { label: 'Transport', value: activeMethod === 'webrtc-p2p' ? 'WebRTC Direct P2P' : 'Encrypted Cloud Relay' },
    { label: 'WebRTC state', value: webrtcPhase },
    { label: 'Signalling socket', value: signalState },
    { label: 'TURN relay configured', value: rtcConfig?.hasTurn ? 'Yes' : 'No (STUN + Relay)' },
    { label: 'Measured RTT', value: connectionStats.rttMs !== null ? `${connectionStats.rttMs} ms` : 'Unavailable' },
    { label: 'ICE candidate path', value: connectionStats.candidateType ?? '—' },
    { label: 'Bytes sent (P2P)', value: connectionStats.bytesSent > 0 ? formatBytes(connectionStats.bytesSent) : '—' },
    { label: 'Bytes received (P2P)', value: connectionStats.bytesReceived > 0 ? formatBytes(connectionStats.bytesReceived) : '—' },
  ];

  return (
    <div className="space-y-8 max-w-3xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center bg-[#FF4F17] text-white">
            <DeviceIcon type={connectedPeer.deviceType} className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#111110] dark:text-[#F2F1EC]">
              {connectedPeer.deviceName}
            </h1>
            <p className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F] uppercase">
              {connectedPeer.deviceType} / {connectedPeer.role} / ROOM {session.pairingCode}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleDisconnect()}
          className="inline-flex items-center justify-center gap-2 border border-[#DC2626] px-4 py-2 font-mono text-xs font-medium text-[#DC2626] hover:bg-[#DC2626] hover:text-white transition-colors min-h-[42px]"
        >
          <Power className="w-3.5 h-3.5" aria-hidden="true" />
          Disconnect
        </button>
      </div>

      {/* Instrument Spec Sheet */}
      <dl className="divide-y divide-[#D6D3CB] dark:divide-[#2D2C27] border-b border-[#D6D3CB] dark:border-[#2D2C27]">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-4 py-3.5 text-sm">
            <dt className="text-[#5A5852] dark:text-[#9A988F]">{r.label}</dt>
            <dd className="font-mono text-xs sm:text-sm tabular-nums font-medium text-[#111110] dark:text-[#F2F1EC] capitalize">
              {r.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap gap-3">
        <Link
          to="/send"
          className="inline-flex items-center gap-2 bg-[#111110] dark:bg-[#F2F1EC] px-5 py-2.5 font-mono text-xs font-medium text-[#F2F1EC] dark:text-[#111110] hover:bg-[#FF4F17] dark:hover:bg-[#FF4F17] dark:hover:text-white transition-colors min-h-[44px]"
        >
          <ArrowUpRight className="w-4 h-4" />
          Send
        </Link>
        <Link
          to="/receive"
          className="inline-flex items-center gap-2 border border-[#111110] dark:border-[#F2F1EC] px-5 py-2.5 font-mono text-xs font-medium text-[#111110] dark:text-[#F2F1EC] hover:bg-[#EAE8E2] dark:hover:bg-[#2D2C27] transition-colors min-h-[44px]"
        >
          <ArrowDownLeft className="w-4 h-4" />
          Receive queue
        </Link>
      </div>
    </div>
  );
};

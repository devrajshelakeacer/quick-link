import React from 'react';
import { Link } from 'react-router-dom';
import { formatBytes } from '../../packages/shared/index.ts';
import { DeviceIcon } from '../components/DeviceIcon.tsx';
import { DisconnectIcon } from '../components/Icons.tsx';
import { useQuickSync } from '../contexts/QuickSyncContext.tsx';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';

export const DevicePage: React.FC = () => {
  useDocumentMeta('Connection Diagnostics — Quick Link', 'Inspect live WebRTC transport, ECDH E2EE status, RTT, and peer diagnostics.');
  const { connectedPeer, session, signalState, webrtcPhase, e2eeReady, activeMethod, connectionStats, disconnectSession } = useQuickSync();

  if (!connectedPeer || !session) {
    return (
      <div className="border border-dashed border-[#D6D3CB] dark:border-[#2D2C27] p-12 text-center space-y-4">
        <h1 className="text-2xl font-bold">No active connection</h1>
        <p className="text-sm text-[#5A5852] dark:text-[#9A988F]">Pair a device to inspect live WebRTC diagnostics.</p>
        <Link to="/pair" className="inline-flex bg-[#FF4F17] px-5 py-2.5 font-mono text-xs text-white min-h-[44px] items-center">Pair device</Link>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#111110] dark:border-[#F2F1EC] pb-5">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center bg-[#FF4F17] text-white"><DeviceIcon type={connectedPeer.deviceType} /></span>
          <div>
            <h1 className="text-3xl font-bold">{connectedPeer.deviceName}</h1>
            <p className="font-mono text-xs text-[#5A5852] dark:text-[#9A988F]">ROOM {session.pairingCode} · {connectedPeer.role.toUpperCase()}</p>
          </div>
        </div>
        <button type="button" onClick={() => void disconnectSession()} className="inline-flex items-center gap-2 border border-[#DC2626] px-4 py-2 font-mono text-xs text-[#DC2626] min-h-[42px]">
          <DisconnectIcon className="w-4 h-4" /> Disconnect
        </button>
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {[
          ['Active transport', activeMethod === 'webrtc-p2p' ? 'Direct WebRTC' : 'Encrypted Relay'],
          ['E2EE signalling', e2eeReady ? 'ECDH P-256 Active' : 'Negotiating'],
          ['Signalling WS', signalState],
          ['WebRTC phase', webrtcPhase],
          ['Round-trip time', connectionStats.rttMs !== null ? `${connectionStats.rttMs} ms` : '—'],
          ['Candidate type', connectionStats.candidateType ?? '—'],
          ['P2P bytes', `${formatBytes(connectionStats.bytesSent)} ↑ / ${formatBytes(connectionStats.bytesReceived)} ↓`],
        ].map(([k, v]) => (
          <div key={k} className="border border-[#D6D3CB] dark:border-[#2D2C27] bg-white dark:bg-[#171715] p-4">
            <dt className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">{k}</dt>
            <dd className="mt-1 font-mono text-sm font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, UploadCloud } from 'lucide-react';
import type { PeerInfo, TransferMethod } from '../../packages/shared/index.ts';
import { DeviceIcon } from './DeviceIcon.tsx';
import { detectDeviceType } from '../services/device.ts';

interface SignalStageProps {
  localName: string;
  connectedPeer: PeerInfo | null;
  activeMethod: TransferMethod;
  webrtcConnected: boolean;
  onQuickDropFiles?: (files: File[]) => void;
}

export const SignalStage: React.FC<SignalStageProps> = ({
  localName,
  connectedPeer,
  activeMethod,
  webrtcConnected,
  onQuickDropFiles,
}) => {
  const navigate = useNavigate();
  const [dragging, setDragging] = useState(false);
  const localType = detectDeviceType();

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      if (connectedPeer && onQuickDropFiles) {
        onQuickDropFiles(Array.from(e.dataTransfer.files));
      } else {
        navigate('/send');
      }
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`relative w-full aspect-[16/10] sm:aspect-[16/9] border transition-colors overflow-hidden signal-grid-bg flex items-center justify-center ${
        dragging
          ? 'border-[#FF4F17] bg-[#FF4F17]/5'
          : 'border-[#D6D3CB] dark:border-[#2D2C27] bg-[#FFFFFF] dark:bg-[#171715]'
      }`}
    >
      {/* Corner technical registration ticks */}
      <span className="pointer-events-none absolute top-0 left-0 h-3 w-3 border-t-2 border-l-2 border-[#111110] dark:border-[#F2F1EC]" />
      <span className="pointer-events-none absolute top-0 right-0 h-3 w-3 border-t-2 border-r-2 border-[#111110] dark:border-[#F2F1EC]" />
      <span className="pointer-events-none absolute bottom-0 left-0 h-3 w-3 border-b-2 border-l-2 border-[#111110] dark:border-[#F2F1EC]" />
      <span className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 border-b-2 border-r-2 border-[#111110] dark:border-[#F2F1EC]" />

      {/* Top-left coordinate caption */}
      <div className="pointer-events-none absolute top-3.5 left-4 font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
        {connectedPeer
          ? `${activeMethod === 'webrtc-p2p' && webrtcConnected ? 'DIRECT WEBRTC' : 'ENCRYPTED RELAY'} · ${connectedPeer.deviceName}`
          : 'SPATIAL LINK STAGE'}
      </div>

      {/* Concentric Instrument Rings (SVG) */}
      <svg
        viewBox="0 0 640 360"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        {/* Crosshair axes */}
        <line x1="0" y1="180" x2="640" y2="180" className="stroke-[#D6D3CB] dark:stroke-[#2D2C27]" strokeWidth="1" />
        <line x1="320" y1="0" x2="320" y2="360" className="stroke-[#D6D3CB] dark:stroke-[#2D2C27]" strokeWidth="1" />
        {/* Orbit circles */}
        <circle cx="320" cy="180" r="78" fill="none" className="stroke-[#D6D3CB] dark:stroke-[#2D2C27]" strokeWidth="1" />
        <circle cx="320" cy="180" r="142" fill="none" className="stroke-[#D6D3CB] dark:stroke-[#2D2C27]" strokeWidth="1" strokeDasharray="4 6" />
        <circle cx="320" cy="180" r="208" fill="none" className="stroke-[#D6D3CB] dark:stroke-[#2D2C27]" strokeWidth="1" />

        {/* Live connection bridge when paired */}
        {connectedPeer && (
          <line
            x1="210"
            y1="180"
            x2="430"
            y2="180"
            stroke="#FF4F17"
            strokeWidth="2"
            strokeDasharray={webrtcConnected ? undefined : '6 5'}
          />
        )}
      </svg>

      {dragging ? (
        <div className="relative z-10 flex flex-col items-center text-center px-6">
          <UploadCloud className="w-8 h-8 text-[#FF4F17]" aria-hidden="true" />
          <p className="mt-2 font-display text-lg font-bold text-[#111110] dark:text-[#F2F1EC]">
            {connectedPeer ? `Drop to send to ${connectedPeer.deviceName}` : 'Drop to open Send'}
          </p>
        </div>
      ) : connectedPeer ? (
        <div className="relative z-10 flex items-center justify-center gap-20 sm:gap-32 px-4">
          {/* Local Node */}
          <div className="flex flex-col items-center gap-2.5 text-center">
            <div className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center border-2 border-[#111110] dark:border-[#F2F1EC] bg-[#FFFFFF] dark:bg-[#0E0E0D] text-[#111110] dark:text-[#F2F1EC]">
              <DeviceIcon type={localType} className="w-6 h-6" />
            </div>
            <div className="max-w-[120px]">
              <p className="font-mono text-[11px] font-medium text-[#111110] dark:text-[#F2F1EC] truncate">{localName}</p>
              <p className="font-mono text-[10px] text-[#5A5852] dark:text-[#9A988F]">This device</p>
            </div>
          </div>

          {/* Connected Peer Node (interactive drop/send target) */}
          <button
            type="button"
            onClick={() => navigate('/send')}
            className="group flex flex-col items-center gap-2.5 text-center focus-visible:outline-[#FF4F17]"
          >
            <div className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center border-2 border-[#FF4F17] bg-[#FF4F17] text-white transition-transform group-hover:scale-105">
              <DeviceIcon type={connectedPeer.deviceType} className="w-6 h-6" />
            </div>
            <div className="max-w-[130px]">
              <p className="font-mono text-[11px] font-medium text-[#111110] dark:text-[#F2F1EC] truncate group-hover:text-[#FF4F17] transition-colors">
                {connectedPeer.deviceName}
              </p>
              <p className="font-mono text-[10px] text-[#FF4F17]">Click to send</p>
            </div>
          </button>
        </div>
      ) : (
        <div className="relative z-10 flex items-center justify-center gap-12 sm:gap-24 px-4">
          {/* Local Node */}
          <div className="flex flex-col items-center gap-2 text-center">
            <div className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center border-2 border-[#111110] dark:border-[#F2F1EC] bg-[#FFFFFF] dark:bg-[#0E0E0D] text-[#111110] dark:text-[#F2F1EC]">
              <DeviceIcon type={localType} className="w-6 h-6" />
            </div>
            <span className="font-mono text-[11px] text-[#111110] dark:text-[#F2F1EC] max-w-[120px] truncate">{localName}</span>
          </div>

          {/* Empty Peer Slot (click to pair) */}
          <button
            type="button"
            onClick={() => navigate('/pair')}
            className="group flex flex-col items-center gap-2 text-center"
          >
            <div className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center border border-dashed border-[#5A5852] dark:border-[#9A988F] bg-[#F4F3EF]/80 dark:bg-[#0E0E0D]/80 text-[#5A5852] dark:text-[#9A988F] group-hover:border-[#FF4F17] group-hover:text-[#FF4F17] transition-colors">
              <Plus className="w-6 h-6" aria-hidden="true" />
            </div>
            <span className="font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F] group-hover:text-[#FF4F17] transition-colors">
              Pair peer
            </span>
          </button>
        </div>
      )}

      {/* Bottom-right hint */}
      <div className="pointer-events-none absolute bottom-3 right-4 font-mono text-[10px] text-[#5A5852] dark:text-[#9A988F]">
        {connectedPeer ? 'Drop files anywhere here to send' : 'DTLS / AES-256-GCM / SHA-256'}
      </div>
    </div>
  );
};

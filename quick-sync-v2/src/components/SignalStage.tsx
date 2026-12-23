import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PeerInfo, TransferMethod } from '../../packages/shared/index.ts';
import { detectDeviceType } from '../services/device.ts';
import { DeviceIcon } from './DeviceIcon.tsx';
import { PlusIcon, UploadIcon } from './Icons.tsx';

interface Props {
  localName: string;
  connectedPeer: PeerInfo | null;
  activeMethod: TransferMethod;
  webrtcConnected: boolean;
  onQuickDropFiles?: (files: File[]) => void;
}

export const SignalStage: React.FC<Props> = ({ localName, connectedPeer, activeMethod, webrtcConnected, onQuickDropFiles }) => {
  const navigate = useNavigate();
  const [dragging, setDragging] = useState(false);

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files?.length) {
          const dropped = Array.from(e.dataTransfer.files);
          if (onQuickDropFiles) onQuickDropFiles(dropped);
          else navigate('/send');
        }
      }}
      className={`relative w-full aspect-[16/9] border signal-grid-bg flex items-center justify-center overflow-hidden ${
        dragging ? 'border-[#FF4F17] bg-[#FF4F17]/5' : 'border-[#D6D3CB] dark:border-[#2D2C27] bg-white dark:bg-[#171715]'
      }`}
    >
      <div className="pointer-events-none absolute top-3.5 left-4 font-mono text-[11px] text-[#5A5852] dark:text-[#9A988F]">
        {connectedPeer ? `${activeMethod === 'webrtc-p2p' && webrtcConnected ? 'DIRECT WEBRTC' : 'ENCRYPTED RELAY'} · ${connectedPeer.deviceName}` : 'QUICK LINK STAGE'}
      </div>

      {dragging ? (
        <div className="text-center px-6">
          <UploadIcon className="mx-auto w-8 h-8 text-[#FF4F17]" />
          <p className="mt-2 font-semibold">{connectedPeer ? `Drop to send to ${connectedPeer.deviceName}` : 'Drop to open Send'}</p>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-12 sm:gap-24 px-4">
          <div className="flex flex-col items-center gap-2">
            <div className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center border-2 border-[#111110] dark:border-[#F2F1EC] bg-white dark:bg-[#0E0E0D]">
              <DeviceIcon type={detectDeviceType()} className="w-6 h-6" />
            </div>
            <span className="font-mono text-[11px] max-w-[120px] truncate">{localName}</span>
          </div>

          <button type="button" onClick={() => navigate(connectedPeer ? '/send' : '/pair')} className="flex flex-col items-center gap-2 group">
            <div
              className={`relative flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center border-2 transition-colors ${
                connectedPeer
                  ? 'border-[#FF4F17] bg-[#FF4F17] text-white'
                  : 'border-dashed border-[#5A5852] dark:border-[#9A988F] text-[#5A5852] dark:text-[#9A988F] group-hover:border-[#FF4F17] group-hover:text-[#FF4F17]'
              }`}
            >
              {connectedPeer && (
                <span aria-hidden="true" className="pointer-events-none absolute inset-0 border-2 border-[#FF4F17] ql-signal-pulse" />
              )}
              {connectedPeer ? <DeviceIcon type={connectedPeer.deviceType} className="w-6 h-6" /> : <PlusIcon className="w-6 h-6" />}
            </div>
            <span className={`font-mono text-[11px] max-w-[120px] truncate ${connectedPeer ? 'text-[#FF4F17]' : 'text-[#5A5852] dark:text-[#9A988F]'}`}>
              {connectedPeer ? connectedPeer.deviceName : 'Pair peer'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

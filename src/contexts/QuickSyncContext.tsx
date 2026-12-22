import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  CHUNK_SIZE_BYTES,
  DEFAULT_MAX_RELAY_BYTES,
  QuickSyncError,
  friendlyErrorMessage,
  isValidPairingCode,
  isValidUuid,
  sanitizeFileName,
  sanitizeMimeType,
  validateFileSize,
  validateShareText,
  validateShareUrl,
  type ErrorCode,
  type FileOfferMessage,
  type HistoryRecord,
  type LinkShareMessage,
  type PeerInfo,
  type RecentDeviceRecord,
  type RtcConfigResponse,
  type SignalServerMessage,
  type TextShareMessage,
  type TransferControlMessage,
  type TransferMethod,
  type TransferStatus,
  type UserSettings,
} from '../../packages/shared/index.ts';
import {
  closePairingRoom,
  createPairingRoom,
  deleteRelayObject,
  downloadEncryptedRelayBlob,
  fetchRtcConfig,
  joinPairingRoom,
  requestRelayDownloadToken,
  requestRelayUploadToken,
  trackAnalyticsEvent,
  uploadEncryptedRelayBlob,
} from '../services/api.ts';
import {
  decryptFromRelay,
  encryptForRelay,
  randomUuid,
  sha256HexBlob,
  sha256HexBuffer,
  sha256HexText,
} from '../services/crypto.ts';
import {
  DEFAULT_SETTINGS,
  addHistoryRecord,
  clearAllLocalData,
  clearHistory as clearHistoryDb,
  listHistory,
  listRecentDevices,
  loadSettings,
  saveSettings,
  upsertRecentDevice,
} from '../services/db.ts';
import { detectDeviceType } from '../services/device.ts';
import { SignallingClient, type SignalSocketState } from '../services/signalling.ts';
import { WebRtcPeerManager, type ConnectionStats, type PeerConnectionPhase } from '../services/webrtcPeer.ts';

export interface ActiveSession {
  roomId: string;
  pairingCode: string;
  pairingSecret?: string;
  sessionToken: string;
  peerId: string;
  role: 'host' | 'guest';
  expiresAt: number;
  status: 'waiting' | 'awaiting-approval' | 'paired';
}

export interface TransferItem {
  transferId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  direction: 'sent' | 'received';
  kind: 'file' | 'text' | 'link';
  status: TransferStatus;
  method: TransferMethod;
  progress: number; // 0..1
  bytesTransferred: number;
  speedBps: number;
  startedAt: number;
  endedAt?: number;
  peerName: string;
  integrityVerified?: boolean;
  error?: string;
  errorCode?: ErrorCode;
  // Receiver data (held strictly in memory until user downloads or dismisses)
  downloadUrl?: string;
  textContent?: string;
  linkUrl?: string;
  linkTitle?: string;
  offer?: FileOfferMessage;
}

export interface ToastNotice {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  message: string;
  recovery?: string;
}

interface PendingOutgoing {
  file: File;
  offer: FileOfferMessage;
  method: TransferMethod;
  abortController: AbortController;
  startedAt: number;
  resolveAcceptance?: (accepted: boolean) => void;
}

interface PendingIncoming {
  offer: FileOfferMessage;
  chunks: Uint8Array[];
  receivedBytes: number;
  startedAt: number;
  abortController: AbortController;
}

interface QuickSyncContextValue {
  settings: UserSettings;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  rtcConfig: RtcConfigResponse | null;
  session: ActiveSession | null;
  peers: PeerInfo[];
  connectedPeer: PeerInfo | null;
  pendingGuest: PeerInfo | null;
  signalState: SignalSocketState;
  webrtcPhase: PeerConnectionPhase;
  connectionStats: ConnectionStats;
  activeMethod: TransferMethod;
  transfers: TransferItem[];
  incomingPendingCount: number;
  history: HistoryRecord[];
  recentDevices: RecentDeviceRecord[];
  toasts: ToastNotice[];
  dismissToast: (id: string) => void;
  pushToast: (notice: Omit<ToastNotice, 'id'>) => void;
  startHostingSession: () => Promise<ActiveSession | null>;
  joinSession: (params: { pairingCode?: string; roomId?: string; pairingSecret?: string }) => Promise<boolean>;
  approveGuest: (guestPeerId: string) => void;
  rejectGuest: (guestPeerId: string) => void;
  disconnectSession: () => Promise<void>;
  sendFiles: (files: File[], overrideMethod?: TransferMethod) => Promise<void>;
  sendText: (text: string) => Promise<boolean>;
  sendLink: (url: string, title?: string) => Promise<boolean>;
  acceptIncomingTransfer: (transferId: string) => Promise<void>;
  rejectIncomingTransfer: (transferId: string) => void;
  cancelTransfer: (transferId: string) => void;
  retryTransfer: (transferId: string) => Promise<void>;
  clearHistory: () => Promise<void>;
  wipeAllLocalData: () => Promise<void>;
  removeTransferItem: (transferId: string) => void;
}

const QuickSyncContext = createContext<QuickSyncContextValue | null>(null);

function applyTheme(theme: UserSettings['theme']) {
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isDark ? '#0E0E0D' : '#F4F3EF');
  }
}

export const QuickSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [rtcConfig, setRtcConfig] = useState<RtcConfigResponse | null>(null);
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [pendingGuest, setPendingGuest] = useState<PeerInfo | null>(null);
  const [signalState, setSignalState] = useState<SignalSocketState>('disconnected');
  const [webrtcPhase, setWebrtcPhase] = useState<PeerConnectionPhase>('idle');
  const [connectionStats, setConnectionStats] = useState<ConnectionStats>({
    rttMs: null,
    candidateType: null,
    bytesSent: 0,
    bytesReceived: 0,
  });
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [recentDevices, setRecentDevices] = useState<RecentDeviceRecord[]>([]);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const sessionRef = useRef<ActiveSession | null>(null);
  const peersRef = useRef<PeerInfo[]>([]);
  const settingsRef = useRef<UserSettings>(DEFAULT_SETTINGS);
  const rtcConfigRef = useRef<RtcConfigResponse | null>(null);
  const signallingRef = useRef<SignallingClient | null>(null);
  const webrtcRef = useRef<WebRtcPeerManager | null>(null);
  const outgoingRef = useRef<Map<string, PendingOutgoing>>(new Map());
  const incomingRef = useRef<Map<string, PendingIncoming>>(new Map());
  const transfersRef = useRef<TransferItem[]>([]);
  const retryFilesRef = useRef<Map<string, File>>(new Map());
  const handleSignalMessageRef = useRef<(msg: SignalServerMessage) => Promise<void>>(async () => {});

  useEffect(() => {
    transfersRef.current = transfers;
  }, [transfers]);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    peersRef.current = peers;
  }, [peers]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    rtcConfigRef.current = rtcConfig;
  }, [rtcConfig]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    const id = randomUuid();
    setToasts((prev) => [...prev.slice(-3), { ...notice, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  const notifyBrowser = useCallback((title: string, body: string) => {
    if (!settingsRef.current.notificationsEnabled) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (document.visibilityState === 'visible') return;
    try {
      new Notification(title, { body, icon: '/pwa-192x192.png' });
    } catch {
      // ignore notification errors
    }
  }, []);

  const recordHistory = useCallback(async (record: HistoryRecord) => {
    await addHistoryRecord(record);
    setHistory((prev) => [record, ...prev.filter((r) => r.id !== record.id)].slice(0, 200));
  }, []);

  const saveRecentPeer = useCallback(async (peer: PeerInfo, method: TransferMethod) => {
    const rec: RecentDeviceRecord = {
      id: `${peer.deviceName}-${peer.deviceType}`.toLowerCase().slice(0, 64),
      deviceName: peer.deviceName,
      deviceType: peer.deviceType,
      lastConnectedAt: Date.now(),
      lastMethod: method,
    };
    await upsertRecentDevice(rec);
    const updated = await listRecentDevices();
    setRecentDevices(updated);
  }, []);

  const updateTransfer = useCallback((transferId: string, patch: Partial<TransferItem>) => {
    setTransfers((prev) => prev.map((t) => (t.transferId === transferId ? { ...t, ...patch } : t)));
  }, []);

  const getRemotePeer = useCallback((): PeerInfo | null => {
    const cur = sessionRef.current;
    if (!cur) return null;
    return peersRef.current.find((p) => p.peerId !== cur.peerId) ?? null;
  }, []);

  const sendControlMessage = useCallback(
    (msg: TransferControlMessage, preferMethod?: TransferMethod): boolean => {
      const remote = getRemotePeer();
      if (!remote) return false;
      const shouldUseP2p = preferMethod !== 'cloud-relay' && webrtcRef.current?.isChannelOpen;
      if (shouldUseP2p && webrtcRef.current?.sendControl(msg)) {
        return true;
      }
      return (
        signallingRef.current?.send({
          type: 'control:relay',
          targetPeerId: remote.peerId,
          payload: msg,
        }) ?? false
      );
    },
    [getRemotePeer]
  );

  // Handle incoming control messages (either from WebRTC DataChannel or Signalling relay)
  const handleControlMessage = useCallback(
    async (msg: TransferControlMessage) => {
      const remoteName = getRemotePeer()?.deviceName ?? 'Paired device';

      if (msg.type === 'transfer:offer') {
        if (
          !isValidUuid(msg.transferId) ||
          !Number.isInteger(msg.fileSize) ||
          msg.fileSize <= 0 ||
          !Number.isInteger(msg.totalChunks) ||
          msg.totalChunks <= 0
        ) {
          return;
        }
        const safeName = sanitizeFileName(msg.fileName);
        const safeMime = sanitizeMimeType(msg.mimeType);
        const sanitizedOffer: FileOfferMessage = { ...msg, fileName: safeName, mimeType: safeMime };

        setTransfers((prev) => {
          if (prev.some((t) => t.transferId === msg.transferId)) return prev;
          return [
            {
              transferId: msg.transferId,
              fileName: safeName,
              mimeType: safeMime,
              sizeBytes: msg.fileSize,
              direction: 'received',
              kind: 'file',
              status: 'awaiting-approval',
              method: msg.method,
              progress: 0,
              bytesTransferred: 0,
              speedBps: 0,
              startedAt: Date.now(),
              peerName: msg.senderName || remoteName,
              offer: sanitizedOffer,
            },
            ...prev,
          ];
        });

        notifyBrowser('Incoming file on Quick Sync', `${msg.senderName || remoteName} wants to send ${safeName}`);
        pushToast({ tone: 'info', message: `Incoming file: ${safeName}` });
        return;
      }

      if (msg.type === 'transfer:accept') {
        const pending = outgoingRef.current.get(msg.transferId);
        if (pending?.resolveAcceptance) {
          pending.resolveAcceptance(true);
          pending.resolveAcceptance = undefined;
        }
        return;
      }

      if (msg.type === 'transfer:reject') {
        const pending = outgoingRef.current.get(msg.transferId);
        if (pending) {
          pending.abortController.abort();
          if (pending.resolveAcceptance) {
            pending.resolveAcceptance(false);
            pending.resolveAcceptance = undefined;
          }
          outgoingRef.current.delete(msg.transferId);
        }
        updateTransfer(msg.transferId, {
          status: 'rejected',
          endedAt: Date.now(),
          error: 'Recipient declined this transfer.',
        });
        pushToast({ tone: 'warning', message: 'Transfer was declined by the recipient.' });
        return;
      }

      if (msg.type === 'transfer:cancel') {
        const inc = incomingRef.current.get(msg.transferId);
        if (inc) {
          inc.abortController.abort();
          incomingRef.current.delete(msg.transferId);
        }
        const out = outgoingRef.current.get(msg.transferId);
        if (out) {
          out.abortController.abort();
          if (out.resolveAcceptance) out.resolveAcceptance(false);
          outgoingRef.current.delete(msg.transferId);
        }
        updateTransfer(msg.transferId, { status: 'cancelled', endedAt: Date.now(), error: 'Cancelled by peer.' });
        return;
      }

      if (msg.type === 'transfer:complete') {
        const inc = incomingRef.current.get(msg.transferId);
        if (!inc) return;
        updateTransfer(msg.transferId, { status: 'verifying' });
        try {
          const totalLen = inc.receivedBytes;
          const merged = new Uint8Array(totalLen);
          let offset = 0;
          for (const chunk of inc.chunks) {
            merged.set(chunk, offset);
            offset += chunk.byteLength;
          }
          const actualHash = await sha256HexBuffer(merged);
          const verified = actualHash === msg.sha256 && totalLen === inc.offer.fileSize;

          if (!verified) {
            incomingRef.current.delete(msg.transferId);
            sendControlMessage({
              type: 'transfer:ack',
              transferId: msg.transferId,
              verified: false,
              receivedBytes: totalLen,
              error: 'Integrity check mismatch',
            });
            updateTransfer(msg.transferId, {
              status: 'failed',
              endedAt: Date.now(),
              integrityVerified: false,
              errorCode: 'INTEGRITY_FAILED',
              error: friendlyErrorMessage('INTEGRITY_FAILED').message,
            });
            return;
          }

          const blob = new Blob([merged], { type: sanitizeMimeType(inc.offer.mimeType) });
          const downloadUrl = URL.createObjectURL(blob);
          const endedAt = Date.now();
          incomingRef.current.delete(msg.transferId);

          updateTransfer(msg.transferId, {
            status: 'completed',
            progress: 1,
            bytesTransferred: totalLen,
            endedAt,
            integrityVerified: true,
            downloadUrl,
          });

          sendControlMessage({
            type: 'transfer:ack',
            transferId: msg.transferId,
            verified: true,
            receivedBytes: totalLen,
          });

          await recordHistory({
            id: msg.transferId,
            fileName: sanitizeFileName(inc.offer.fileName),
            kind: 'file',
            direction: 'received',
            timestamp: endedAt,
            sizeBytes: totalLen,
            mimeType: sanitizeMimeType(inc.offer.mimeType),
            status: 'completed',
            method: inc.offer.method,
            peerName: inc.offer.senderName || remoteName,
            integrityVerified: true,
            durationMs: endedAt - inc.startedAt,
          });
          pushToast({ tone: 'success', message: `Received ${sanitizeFileName(inc.offer.fileName)} (verified)` });
        } catch {
          incomingRef.current.delete(msg.transferId);
          updateTransfer(msg.transferId, {
            status: 'failed',
            endedAt: Date.now(),
            errorCode: 'TRANSFER_FAILED',
            error: friendlyErrorMessage('TRANSFER_FAILED').message,
          });
        }
        return;
      }

      if (msg.type === 'transfer:ack') {
        const pending = outgoingRef.current.get(msg.transferId);
        const endedAt = Date.now();
        if (pending) {
          outgoingRef.current.delete(msg.transferId);
          const durationMs = endedAt - pending.startedAt;
          if (msg.verified) {
            retryFilesRef.current.delete(msg.transferId);
            updateTransfer(msg.transferId, {
              status: 'completed',
              progress: 1,
              bytesTransferred: pending.offer.fileSize,
              endedAt,
              integrityVerified: true,
            });
            trackAnalyticsEvent('transfer_completed', {
              method: pending.method,
              sizeBytes: pending.offer.fileSize,
              durationMs,
            });
            await recordHistory({
              id: msg.transferId,
              fileName: pending.offer.fileName,
              kind: 'file',
              direction: 'sent',
              timestamp: endedAt,
              sizeBytes: pending.offer.fileSize,
              mimeType: pending.offer.mimeType,
              status: 'completed',
              method: pending.method,
              peerName: remoteName,
              integrityVerified: true,
              durationMs,
            });
            pushToast({ tone: 'success', message: `Sent ${pending.offer.fileName} (verified)` });
          } else {
            updateTransfer(msg.transferId, {
              status: 'failed',
              endedAt,
              integrityVerified: false,
              errorCode: 'INTEGRITY_FAILED',
              error: msg.error || friendlyErrorMessage('INTEGRITY_FAILED').message,
            });
            trackAnalyticsEvent('transfer_failed', { errorCode: 'INTEGRITY_FAILED' });
          }
        }
        return;
      }

      if (msg.type === 'text:message') {
        const textMsg = msg as TextShareMessage;
        const hash = await sha256HexText(textMsg.content);
        const verified = hash === textMsg.sha256;
        const now = Date.now();
        setTransfers((prev) => {
          if (prev.some((t) => t.transferId === textMsg.transferId)) return prev;
          return [
            {
              transferId: textMsg.transferId,
              fileName: textMsg.content.slice(0, 48).replace(/\s+/g, ' ') || 'Shared text',
              mimeType: 'text/plain',
              sizeBytes: textMsg.byteSize,
              direction: 'received',
              kind: 'text',
              status: verified ? 'completed' : 'failed',
              method: webrtcRef.current?.isChannelOpen ? 'webrtc-p2p' : 'cloud-relay',
              progress: 1,
              bytesTransferred: textMsg.byteSize,
              speedBps: 0,
              startedAt: textMsg.sentAt,
              endedAt: now,
              peerName: textMsg.senderName || remoteName,
              integrityVerified: verified,
              textContent: textMsg.content,
            },
            ...prev,
          ];
        });
        await recordHistory({
          id: textMsg.transferId,
          fileName: `Text message (${textMsg.content.length} chars)`,
          kind: 'text',
          direction: 'received',
          timestamp: now,
          sizeBytes: textMsg.byteSize,
          mimeType: 'text/plain',
          status: verified ? 'completed' : 'failed',
          method: webrtcRef.current?.isChannelOpen ? 'webrtc-p2p' : 'cloud-relay',
          peerName: textMsg.senderName || remoteName,
          integrityVerified: verified,
        });
        notifyBrowser('Text received on Quick Sync', `${textMsg.senderName || remoteName} sent a text snippet`);
        pushToast({ tone: 'success', message: `Text received from ${textMsg.senderName || remoteName}` });
        return;
      }

      if (msg.type === 'link:message') {
        const linkMsg = msg as LinkShareMessage;
        const check = validateShareUrl(linkMsg.url);
        if (!check.valid || !check.normalized) return;
        const now = Date.now();
        setTransfers((prev) => {
          if (prev.some((t) => t.transferId === linkMsg.transferId)) return prev;
          return [
            {
              transferId: linkMsg.transferId,
              fileName: check.hostname || check.normalized!,
              mimeType: 'text/uri-list',
              sizeBytes: new TextEncoder().encode(check.normalized!).byteLength,
              direction: 'received',
              kind: 'link',
              status: 'completed',
              method: webrtcRef.current?.isChannelOpen ? 'webrtc-p2p' : 'cloud-relay',
              progress: 1,
              bytesTransferred: new TextEncoder().encode(check.normalized!).byteLength,
              speedBps: 0,
              startedAt: linkMsg.sentAt,
              endedAt: now,
              peerName: linkMsg.senderName || remoteName,
              integrityVerified: true,
              linkUrl: check.normalized,
              linkTitle: linkMsg.title,
            },
            ...prev,
          ];
        });
        await recordHistory({
          id: linkMsg.transferId,
          fileName: check.hostname || 'Shared link',
          kind: 'link',
          direction: 'received',
          timestamp: now,
          sizeBytes: new TextEncoder().encode(check.normalized).byteLength,
          mimeType: 'text/uri-list',
          status: 'completed',
          method: webrtcRef.current?.isChannelOpen ? 'webrtc-p2p' : 'cloud-relay',
          peerName: linkMsg.senderName || remoteName,
          integrityVerified: true,
        });
        notifyBrowser('Link received on Quick Sync', check.hostname || check.normalized);
        pushToast({ tone: 'success', message: `Link received from ${linkMsg.senderName || remoteName}` });
      }
    },
    [getRemotePeer, notifyBrowser, pushToast, recordHistory, sendControlMessage, updateTransfer]
  );

  // Handle incoming binary chunk frames over RTCDataChannel
  const handleChunkFrame = useCallback(
    (frame: { transferId: string; chunkIndex: number; payload: Uint8Array }) => {
      const inc = incomingRef.current.get(frame.transferId);
      if (!inc) return;
      if (frame.chunkIndex < 0 || frame.chunkIndex >= inc.offer.totalChunks) return;
      if (inc.chunks[frame.chunkIndex] !== undefined) return; // ignore duplicate chunk
      inc.chunks[frame.chunkIndex] = frame.payload;
      inc.receivedBytes += frame.payload.byteLength;
      const elapsedSec = Math.max(0.1, (Date.now() - inc.startedAt) / 1000);
      const progress = Math.min(0.99, inc.receivedBytes / Math.max(1, inc.offer.fileSize));
      updateTransfer(frame.transferId, {
        status: 'transferring',
        bytesTransferred: inc.receivedBytes,
        progress,
        speedBps: Math.round(inc.receivedBytes / elapsedSec),
      });
    },
    [updateTransfer]
  );

  // Initialize WebRTC peer manager bound to active signalling client
  const initWebRtc = useCallback(() => {
    if (webrtcRef.current) {
      webrtcRef.current.close();
      webrtcRef.current = null;
    }
    const iceServers = rtcConfigRef.current?.iceServers ?? [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ];
    const mgr = new WebRtcPeerManager({
      iceServers,
      onSignalOffer: (sdp) => {
        const remote = getRemotePeer();
        if (remote) signallingRef.current?.send({ type: 'webrtc:offer', targetPeerId: remote.peerId, sdp });
      },
      onSignalAnswer: (sdp) => {
        const remote = getRemotePeer();
        if (remote) signallingRef.current?.send({ type: 'webrtc:answer', targetPeerId: remote.peerId, sdp });
      },
      onSignalIce: (candidate) => {
        const remote = getRemotePeer();
        if (remote) signallingRef.current?.send({ type: 'webrtc:ice', targetPeerId: remote.peerId, candidate });
      },
      onControlMessage: (msg) => {
        void handleControlMessage(msg);
      },
      onChunkFrame: handleChunkFrame,
      onPhaseChange: (phase) => {
        setWebrtcPhase(phase);
        if (phase === 'connected') {
          const remote = getRemotePeer();
          if (remote) void saveRecentPeer(remote, 'webrtc-p2p');
        } else if (phase === 'fallback-ready') {
          pushToast({
            tone: 'warning',
            message: 'Direct peer-to-peer connection unavailable.',
            recovery: 'Transfers will use end-to-end encrypted cloud relay automatically.',
          });
        }
      },
    });
    webrtcRef.current = mgr;
    return mgr;
  }, [getRemotePeer, handleChunkFrame, handleControlMessage, pushToast, saveRecentPeer]);

  // Handle signalling server messages
  const handleSignalMessage = useCallback(
    async (msg: SignalServerMessage) => {
      if (msg.type === 'room:joined') {
        setPeers(msg.peers);
        setSession((prev) =>
          prev
            ? {
                ...prev,
                status: msg.status,
                expiresAt: msg.expiresAt,
              }
            : prev
        );
        // If already paired with a peer and we are the host, initiate WebRTC unless relay-only
        const curSession = sessionRef.current;
        if (
          msg.status === 'paired' &&
          msg.peers.length >= 2 &&
          curSession?.role === 'host' &&
          settingsRef.current.transferPreference !== 'relay-only'
        ) {
          const mgr = initWebRtc();
          await mgr.initiateOffer().catch(() => setWebrtcPhase('fallback-ready'));
        }
        return;
      }

      if (msg.type === 'pairing:request') {
        setPendingGuest(msg.guest);
        setSession((prev) => (prev ? { ...prev, status: 'awaiting-approval' } : prev));
        pushToast({ tone: 'info', message: `${msg.guest.deviceName} wants to pair.` });
        notifyBrowser('Pairing request', `${msg.guest.deviceName} is requesting access.`);
        return;
      }

      if (msg.type === 'pairing:approved') {
        setPendingGuest(null);
        setPeers(msg.peers);
        setSession((prev) => (prev ? { ...prev, status: 'paired' } : prev));
        const cur = sessionRef.current;
        const remote = msg.peers.find((p) => p.peerId !== cur?.peerId);
        if (remote) {
          void saveRecentPeer(remote, settingsRef.current.transferPreference === 'relay-only' ? 'cloud-relay' : 'webrtc-p2p');
        }
        pushToast({ tone: 'success', message: remote ? `Paired with ${remote.deviceName}` : 'Devices paired' });
        if (cur?.role === 'host' && settingsRef.current.transferPreference !== 'relay-only') {
          const mgr = initWebRtc();
          await mgr.initiateOffer().catch(() => setWebrtcPhase('fallback-ready'));
        }
        return;
      }

      if (msg.type === 'pairing:rejected') {
        setPendingGuest(null);
        signallingRef.current?.disconnect();
        webrtcRef.current?.close();
        setSession(null);
        setPeers([]);
        pushToast({
          tone: 'error',
          message: msg.reason || 'Pairing request was declined.',
        });
        return;
      }

      if (msg.type === 'peer:joined') {
        setPeers(msg.peers);
        setSession((prev) => (prev ? { ...prev, status: 'paired' } : prev));
        const cur = sessionRef.current;
        if (msg.peer.peerId !== cur?.peerId) {
          void saveRecentPeer(msg.peer, settingsRef.current.transferPreference === 'relay-only' ? 'cloud-relay' : 'webrtc-p2p');
          pushToast({ tone: 'success', message: `Connected to ${msg.peer.deviceName}` });
          if (cur?.role === 'host' && settingsRef.current.transferPreference !== 'relay-only') {
            const mgr = initWebRtc();
            await mgr.initiateOffer().catch(() => setWebrtcPhase('fallback-ready'));
          }
        }
        return;
      }

      if (msg.type === 'peer:left') {
        setPeers(msg.peers);
        webrtcRef.current?.close();
        setWebrtcPhase('idle');
        setSession((prev) => (prev ? { ...prev, status: msg.peers.length >= 2 ? 'paired' : 'waiting' } : prev));
        pushToast({ tone: 'warning', message: 'The connected device disconnected.' });
        return;
      }

      if (msg.type === 'webrtc:offer') {
        if (settingsRef.current.transferPreference === 'relay-only') return;
        const mgr = initWebRtc();
        await mgr.handleRemoteOffer(msg.sdp).catch(() => setWebrtcPhase('fallback-ready'));
        return;
      }

      if (msg.type === 'webrtc:answer') {
        await webrtcRef.current?.handleRemoteAnswer(msg.sdp).catch(() => setWebrtcPhase('fallback-ready'));
        return;
      }

      if (msg.type === 'webrtc:ice') {
        await webrtcRef.current?.handleRemoteIce(msg.candidate);
        return;
      }

      if (msg.type === 'control:relay') {
        void handleControlMessage(msg.payload);
        return;
      }

      if (msg.type === 'room:expired') {
        signallingRef.current?.disconnect();
        webrtcRef.current?.close();
        setWebrtcPhase('idle');
        setSession(null);
        setPeers([]);
        setPendingGuest(null);
        pushToast({
          tone: 'warning',
          message: friendlyErrorMessage('SESSION_EXPIRED').message,
          recovery: friendlyErrorMessage('SESSION_EXPIRED').recovery,
        });
        return;
      }

      if (msg.type === 'error') {
        pushToast({ tone: 'error', message: msg.message });
      }
    },
    [handleControlMessage, initWebRtc, notifyBrowser, pushToast, saveRecentPeer]
  );

  useEffect(() => {
    handleSignalMessageRef.current = handleSignalMessage;
  }, [handleSignalMessage]);

  // Boot: load local settings, IndexedDB history, recent devices, and RTC config
  useEffect(() => {
    let active = true;
    trackAnalyticsEvent('app_opened');

    Promise.all([loadSettings(), listHistory(), listRecentDevices()]).then(([s, h, d]) => {
      if (!active) return;
      setSettings(s);
      applyTheme(s.theme);
      setHistory(h);
      setRecentDevices(d);
    });

    fetchRtcConfig()
      .then((cfg) => {
        if (active) setRtcConfig(cfg);
      })
      .catch(() => {
        // fallback STUN list remains in initWebRtc
      });

    const sig = new SignallingClient({
      onMessage: (m) => {
        void handleSignalMessageRef.current(m);
      },
      onStateChange: setSignalState,
    });
    signallingRef.current = sig;

    return () => {
      active = false;
      sig.disconnect();
      webrtcRef.current?.close();
      for (const item of transfersRef.current) {
        if (item.downloadUrl) URL.revokeObjectURL(item.downloadUrl);
      }
    };
  }, []);

  // Poll WebRTC connection stats while connected
  useEffect(() => {
    if (webrtcPhase !== 'connected') {
      setConnectionStats({ rttMs: null, candidateType: null, bytesSent: 0, bytesReceived: 0 });
      return;
    }
    const timer = window.setInterval(async () => {
      if (webrtcRef.current) {
        const s = await webrtcRef.current.getStats();
        setConnectionStats(s);
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [webrtcPhase]);

  // Listen to OS theme preference changes when theme === 'system'
  useEffect(() => {
    if (settings.theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings.theme]);

  const updateSettings = useCallback(async (patch: Partial<UserSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    setSettings(next);
    if (patch.theme) applyTheme(patch.theme);
    await saveSettings(next);
  }, []);

  const startHostingSession = useCallback(async (): Promise<ActiveSession | null> => {
    try {
      if (sessionRef.current) {
        signallingRef.current?.disconnect();
        webrtcRef.current?.close();
        void closePairingRoom(sessionRef.current.roomId, sessionRef.current.sessionToken);
      }
      const created = await createPairingRoom(settingsRef.current.deviceName, detectDeviceType());
      const next: ActiveSession = {
        roomId: created.roomId,
        pairingCode: created.pairingCode,
        pairingSecret: created.pairingSecret,
        sessionToken: created.sessionToken,
        peerId: created.peerId,
        role: 'host',
        expiresAt: created.expiresAt,
        status: 'waiting',
      };
      setSession(next);
      setPeers([
        {
          peerId: created.peerId,
          deviceName: settingsRef.current.deviceName,
          deviceType: detectDeviceType(),
          role: 'host',
          joinedAt: Date.now(),
        },
      ]);
      setPendingGuest(null);
      setWebrtcPhase('idle');
      signallingRef.current?.connect({
        roomId: next.roomId,
        token: next.sessionToken,
        deviceName: settingsRef.current.deviceName,
        deviceType: detectDeviceType(),
      });
      return next;
    } catch (err) {
      const e = err instanceof QuickSyncError ? err : new QuickSyncError('CONNECTION_FAILED', 'Could not start pairing session.');
      pushToast({ tone: 'error', message: e.message, recovery: e.recovery });
      return null;
    }
  }, [pushToast]);

  const joinSession = useCallback(
    async (params: { pairingCode?: string; roomId?: string; pairingSecret?: string }): Promise<boolean> => {
      if (params.pairingCode && !isValidPairingCode(params.pairingCode) && !params.roomId) {
        pushToast({ tone: 'error', message: 'Enter a valid 6-character pairing code.' });
        return false;
      }
      try {
        const joined = await joinPairingRoom({
          ...params,
          deviceName: settingsRef.current.deviceName,
          deviceType: detectDeviceType(),
          nonce: randomUuid(),
        });
        const next: ActiveSession = {
          roomId: joined.roomId,
          pairingCode: joined.pairingCode,
          sessionToken: joined.sessionToken,
          peerId: joined.peerId,
          role: 'guest',
          expiresAt: joined.expiresAt,
          status: joined.status,
        };
        setSession(next);
        setPendingGuest(null);
        setWebrtcPhase('idle');
        signallingRef.current?.connect({
          roomId: next.roomId,
          token: next.sessionToken,
          deviceName: settingsRef.current.deviceName,
          deviceType: detectDeviceType(),
        });
        return true;
      } catch (err) {
        const e = err instanceof QuickSyncError ? err : new QuickSyncError('PAIRING_FAILED', 'Could not join pairing session.');
        pushToast({ tone: 'error', message: e.message, recovery: e.recovery });
        return false;
      }
    },
    [pushToast]
  );

  const approveGuest = useCallback((guestPeerId: string) => {
    signallingRef.current?.send({ type: 'pairing:approve', guestPeerId });
    setPendingGuest(null);
  }, []);

  const rejectGuest = useCallback((guestPeerId: string) => {
    signallingRef.current?.send({ type: 'pairing:reject', guestPeerId });
    setPendingGuest(null);
  }, []);

  const disconnectSession = useCallback(async () => {
    const cur = sessionRef.current;
    signallingRef.current?.disconnect();
    webrtcRef.current?.close();
    setWebrtcPhase('idle');
    setSession(null);
    setPeers([]);
    setPendingGuest(null);
    for (const out of outgoingRef.current.values()) {
      out.abortController.abort();
      if (out.resolveAcceptance) out.resolveAcceptance(false);
    }
    outgoingRef.current.clear();
    retryFilesRef.current.clear();
    for (const inc of incomingRef.current.values()) {
      inc.abortController.abort();
    }
    incomingRef.current.clear();
    if (cur) {
      await closePairingRoom(cur.roomId, cur.sessionToken);
    }
    pushToast({ tone: 'info', message: 'Disconnected from session.' });
  }, [pushToast]);

  const sendFiles = useCallback(
    async (files: File[], overrideMethod?: TransferMethod) => {
      const cur = sessionRef.current;
      const remote = getRemotePeer();
      if (!cur || !remote) {
        pushToast({ tone: 'warning', message: 'Pair with a device before sending files.' });
        return;
      }

      const maxRelayBytes = rtcConfigRef.current?.maxRelayFileBytes ?? DEFAULT_MAX_RELAY_BYTES;
      const pref = settingsRef.current.transferPreference;
      const p2pReady = webrtcRef.current?.isChannelOpen ?? false;

      let chosenMethod: TransferMethod = 'webrtc-p2p';
      if (overrideMethod) {
        chosenMethod = overrideMethod;
      } else if (pref === 'relay-only') {
        chosenMethod = 'cloud-relay';
      } else if (pref === 'p2p-only') {
        chosenMethod = 'webrtc-p2p';
      } else {
        chosenMethod = p2pReady ? 'webrtc-p2p' : 'cloud-relay';
      }

      for (const file of files) {
        const sizeCheck = validateFileSize(file.size, chosenMethod === 'cloud-relay' ? maxRelayBytes : 500 * 1024 * 1024);
        if (!sizeCheck.valid) {
          pushToast({ tone: 'error', message: `${file.name}: ${sizeCheck.error}` });
          continue;
        }

        if (chosenMethod === 'webrtc-p2p' && !p2pReady) {
          pushToast({
            tone: 'error',
            message: friendlyErrorMessage('WEBRTC_FAILED').message,
            recovery: 'Enable automatic cloud fallback or switch to Encrypted Cloud Relay.',
          });
          continue;
        }

        const transferId = randomUuid();
        retryFilesRef.current.set(transferId, file);
        const safeName = sanitizeFileName(file.name);
        const safeMime = sanitizeMimeType(file.type);
        const totalChunks = Math.ceil(file.size / CHUNK_SIZE_BYTES);
        const abortController = new AbortController();
        const startedAt = Date.now();

        setTransfers((prev) => [
          {
            transferId,
            fileName: safeName,
            mimeType: safeMime,
            sizeBytes: file.size,
            direction: 'sent',
            kind: 'file',
            status: 'pending',
            method: chosenMethod,
            progress: 0,
            bytesTransferred: 0,
            speedBps: 0,
            startedAt,
            peerName: remote.deviceName,
          },
          ...prev,
        ]);

        trackAnalyticsEvent('transfer_started', { method: chosenMethod, sizeBytes: file.size });

        const draftOffer: FileOfferMessage = {
          type: 'transfer:offer',
          transferId,
          fileName: safeName,
          fileSize: file.size,
          mimeType: safeMime,
          totalChunks,
          sha256: '',
          method: chosenMethod,
          senderName: settingsRef.current.deviceName,
        };
        outgoingRef.current.set(transferId, {
          file,
          offer: draftOffer,
          method: chosenMethod,
          abortController,
          startedAt,
        });

        try {
          const sha256 = await sha256HexBlob(file);
          if (abortController.signal.aborted) throw new Error('Cancelled');

          let relayMeta: FileOfferMessage['relay'] | undefined;
          if (chosenMethod === 'cloud-relay') {
            updateTransfer(transferId, { status: 'transferring' });
            const plainBuf = await file.arrayBuffer();
            const encrypted = await encryptForRelay(plainBuf);
            const uploadAuth = await requestRelayUploadToken(cur.roomId, cur.sessionToken, encrypted.ciphertext.byteLength);
            await uploadEncryptedRelayBlob(
              uploadAuth.uploadUrl,
              uploadAuth.uploadToken,
              encrypted.ciphertext,
              (loaded, total) => {
                const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
                updateTransfer(transferId, {
                  status: 'transferring',
                  bytesTransferred: Math.min(file.size, Math.round((loaded / Math.max(1, total)) * file.size)),
                  progress: Math.min(0.95, loaded / Math.max(1, total)),
                  speedBps: Math.round(loaded / elapsedSec),
                });
              },
              abortController.signal
            );
            relayMeta = {
              objectId: uploadAuth.objectId,
              keyB64: encrypted.keyB64,
              ivB64: encrypted.ivB64,
              encryptedSize: encrypted.ciphertext.byteLength,
            };
          }

          const offer: FileOfferMessage = {
            type: 'transfer:offer',
            transferId,
            fileName: safeName,
            fileSize: file.size,
            mimeType: safeMime,
            totalChunks,
            sha256,
            method: chosenMethod,
            senderName: settingsRef.current.deviceName,
            ...(relayMeta ? { relay: relayMeta } : {}),
          };

          const acceptedPromise = new Promise<boolean>((resolve) => {
            outgoingRef.current.set(transferId, {
              file,
              offer,
              method: chosenMethod,
              abortController,
              startedAt,
              resolveAcceptance: resolve,
            });
          });

          updateTransfer(transferId, { status: 'awaiting-approval', progress: chosenMethod === 'cloud-relay' ? 1 : 0 });
          sendControlMessage(offer, chosenMethod);

          const accepted = await acceptedPromise;
          if (!accepted || abortController.signal.aborted) {
            if (relayMeta) {
              void deleteRelayObject(relayMeta.objectId, cur.roomId, cur.sessionToken);
            }
            continue;
          }

          if (chosenMethod === 'webrtc-p2p') {
            updateTransfer(transferId, { status: 'transferring' });
            let sentBytes = 0;
            for (let idx = 0; idx < totalChunks; idx++) {
              if (abortController.signal.aborted) throw new Error('Cancelled');
              const start = idx * CHUNK_SIZE_BYTES;
              const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
              const slice = await file.slice(start, end).arrayBuffer();
              await webrtcRef.current!.sendChunkWithBackpressure(transferId, idx, slice, abortController.signal);
              sentBytes += slice.byteLength;
              const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
              updateTransfer(transferId, {
                bytesTransferred: sentBytes,
                progress: Math.min(0.99, sentBytes / Math.max(1, file.size)),
                speedBps: Math.round(sentBytes / elapsedSec),
              });
            }
            updateTransfer(transferId, { status: 'verifying' });
            sendControlMessage(
              { type: 'transfer:complete', transferId, sha256, totalBytes: file.size },
              'webrtc-p2p'
            );
          } else {
            // Relay object is already uploaded; wait for receiver download + verify ACK
            updateTransfer(transferId, { status: 'verifying', progress: 0.99 });
          }
        } catch (err) {
          outgoingRef.current.delete(transferId);
          if (abortController.signal.aborted) {
            updateTransfer(transferId, { status: 'cancelled', endedAt: Date.now() });
            trackAnalyticsEvent('transfer_cancelled');
          } else {
            const code: ErrorCode = err instanceof QuickSyncError ? err.code : 'TRANSFER_FAILED';
            updateTransfer(transferId, {
              status: 'failed',
              endedAt: Date.now(),
              errorCode: code,
              error: err instanceof Error ? err.message : friendlyErrorMessage(code).message,
            });
            trackAnalyticsEvent('transfer_failed', { errorCode: code });
            pushToast({ tone: 'error', message: `Failed to send ${safeName}` });
          }
        }
      }
    },
    [getRemotePeer, pushToast, sendControlMessage, updateTransfer]
  );

  const acceptIncomingTransfer = useCallback(
    async (transferId: string) => {
      const item = transfersRef.current.find((t) => t.transferId === transferId);
      const cur = sessionRef.current;
      if (!item?.offer || !cur) return;

      const offer = item.offer;
      const startedAt = Date.now();
      const abortController = new AbortController();

      if (offer.method === 'webrtc-p2p') {
        incomingRef.current.set(transferId, {
          offer,
          chunks: new Array(offer.totalChunks),
          receivedBytes: 0,
          startedAt,
          abortController,
        });
        updateTransfer(transferId, { status: 'transferring', startedAt, error: undefined, errorCode: undefined });
        sendControlMessage({ type: 'transfer:accept', transferId }, 'webrtc-p2p');
        return;
      }

      // Encrypted cloud relay download + client-side AES-256-GCM decryption + SHA-256 check
      if (!offer.relay) {
        updateTransfer(transferId, { status: 'failed', errorCode: 'DOWNLOAD_FAILED', error: 'Missing relay metadata.' });
        return;
      }

      // Register incoming abort controller so cancelTransfer can abort in-flight cloud downloads
      incomingRef.current.set(transferId, {
        offer,
        chunks: [],
        receivedBytes: 0,
        startedAt,
        abortController,
      });

      updateTransfer(transferId, { status: 'transferring', startedAt, error: undefined, errorCode: undefined });
      sendControlMessage({ type: 'transfer:accept', transferId }, 'cloud-relay');

      try {
        const dlAuth = await requestRelayDownloadToken(cur.roomId, cur.sessionToken, offer.relay.objectId);
        const ciphertext = await downloadEncryptedRelayBlob(
          dlAuth.downloadUrl,
          dlAuth.downloadToken,
          (loaded, total) => {
            const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
            updateTransfer(transferId, {
              bytesTransferred: Math.min(offer.fileSize, Math.round((loaded / Math.max(1, total)) * offer.fileSize)),
              progress: Math.min(0.95, loaded / Math.max(1, total)),
              speedBps: Math.round(loaded / elapsedSec),
            });
          },
          abortController.signal
        );

        updateTransfer(transferId, { status: 'verifying' });
        const plain = await decryptFromRelay(ciphertext, offer.relay.keyB64, offer.relay.ivB64);
        const actualHash = await sha256HexBuffer(plain);
        const verified = actualHash === offer.sha256 && plain.byteLength === offer.fileSize;

        // Immediately delete encrypted blob from temporary relay storage
        void deleteRelayObject(offer.relay.objectId, cur.roomId, cur.sessionToken);
        incomingRef.current.delete(transferId);

        if (!verified) {
          sendControlMessage({
            type: 'transfer:ack',
            transferId,
            verified: false,
            receivedBytes: plain.byteLength,
            error: 'Integrity verification failed.',
          });
          updateTransfer(transferId, {
            status: 'failed',
            endedAt: Date.now(),
            integrityVerified: false,
            errorCode: 'INTEGRITY_FAILED',
            error: friendlyErrorMessage('INTEGRITY_FAILED').message,
          });
          return;
        }

        const blob = new Blob([plain], { type: sanitizeMimeType(offer.mimeType) });
        const downloadUrl = URL.createObjectURL(blob);
        const endedAt = Date.now();

        updateTransfer(transferId, {
          status: 'completed',
          progress: 1,
          bytesTransferred: plain.byteLength,
          endedAt,
          integrityVerified: true,
          downloadUrl,
        });

        sendControlMessage({
          type: 'transfer:ack',
          transferId,
          verified: true,
          receivedBytes: plain.byteLength,
        });

        await recordHistory({
          id: transferId,
          fileName: offer.fileName,
          kind: 'file',
          direction: 'received',
          timestamp: endedAt,
          sizeBytes: plain.byteLength,
          mimeType: offer.mimeType,
          status: 'completed',
          method: 'cloud-relay',
          peerName: offer.senderName,
          integrityVerified: true,
          durationMs: endedAt - startedAt,
        });
        pushToast({ tone: 'success', message: `Received ${offer.fileName} (decrypted & verified)` });
      } catch (err) {
        incomingRef.current.delete(transferId);
        if (abortController.signal.aborted) {
          updateTransfer(transferId, { status: 'cancelled', endedAt: Date.now() });
          return;
        }
        const code: ErrorCode = err instanceof QuickSyncError ? err.code : 'DOWNLOAD_FAILED';
        const message = err instanceof Error ? err.message : friendlyErrorMessage(code).message;
        sendControlMessage({
          type: 'transfer:ack',
          transferId,
          verified: false,
          receivedBytes: 0,
          error: message,
        });
        updateTransfer(transferId, {
          status: 'failed',
          endedAt: Date.now(),
          errorCode: code,
          error: message,
        });
      }
    },
    [pushToast, recordHistory, sendControlMessage, updateTransfer]
  );

  const rejectIncomingTransfer = useCallback(
    (transferId: string) => {
      sendControlMessage({ type: 'transfer:reject', transferId });
      updateTransfer(transferId, { status: 'rejected', endedAt: Date.now() });
    },
    [sendControlMessage, updateTransfer]
  );

  const cancelTransfer = useCallback(
    (transferId: string) => {
      const out = outgoingRef.current.get(transferId);
      if (out) {
        out.abortController.abort();
        if (out.resolveAcceptance) out.resolveAcceptance(false);
        outgoingRef.current.delete(transferId);
      }
      const inc = incomingRef.current.get(transferId);
      if (inc) {
        inc.abortController.abort();
        incomingRef.current.delete(transferId);
      }
      sendControlMessage({ type: 'transfer:cancel', transferId });
      updateTransfer(transferId, { status: 'cancelled', endedAt: Date.now() });
      trackAnalyticsEvent('transfer_cancelled');
    },
    [sendControlMessage, updateTransfer]
  );

  const retryTransfer = useCallback(
    async (transferId: string) => {
      const item = transfersRef.current.find((t) => t.transferId === transferId);
      if (!item) return;

      if (item.direction === 'received') {
        if (item.offer?.method === 'cloud-relay') {
          await acceptIncomingTransfer(transferId);
        } else {
          pushToast({
            tone: 'warning',
            message: 'Ask the sender to retransmit the file for a fresh peer-to-peer stream.',
          });
        }
        return;
      }

      const file = retryFilesRef.current.get(transferId);
      if (!file) {
        pushToast({
          tone: 'warning',
          message: 'Original file reference is no longer in memory. Select the file again to send.',
        });
        return;
      }

      setTransfers((prev) => prev.filter((t) => t.transferId !== transferId));
      retryFilesRef.current.delete(transferId);
      const fallbackMethod: TransferMethod | undefined =
        item.method === 'webrtc-p2p' && !(webrtcRef.current?.isChannelOpen ?? false)
          ? 'cloud-relay'
          : undefined;
      await sendFiles([file], fallbackMethod);
    },
    [acceptIncomingTransfer, pushToast, sendFiles]
  );

  const sendText = useCallback(
    async (text: string): Promise<boolean> => {
      const remote = getRemotePeer();
      if (!remote) {
        pushToast({ tone: 'warning', message: 'Pair with a device before sending text.' });
        return false;
      }
      const check = validateShareText(text);
      if (!check.valid) {
        pushToast({ tone: 'error', message: check.error || 'Invalid text.' });
        return false;
      }
      const transferId = randomUuid();
      const sha256 = await sha256HexText(text);
      const sentAt = Date.now();
      const method: TransferMethod = webrtcRef.current?.isChannelOpen ? 'webrtc-p2p' : 'cloud-relay';
      const sent = sendControlMessage({
        type: 'text:message',
        transferId,
        content: text,
        byteSize: check.byteSize,
        sha256,
        senderName: settingsRef.current.deviceName,
        sentAt,
      });
      if (!sent) {
        pushToast({ tone: 'error', message: 'Could not send text. Connection unavailable.' });
        return false;
      }
      setTransfers((prev) => [
        {
          transferId,
          fileName: text.slice(0, 48).replace(/\s+/g, ' '),
          mimeType: 'text/plain',
          sizeBytes: check.byteSize,
          direction: 'sent',
          kind: 'text',
          status: 'completed',
          method,
          progress: 1,
          bytesTransferred: check.byteSize,
          speedBps: 0,
          startedAt: sentAt,
          endedAt: sentAt,
          peerName: remote.deviceName,
          integrityVerified: true,
          textContent: text,
        },
        ...prev,
      ]);
      await recordHistory({
        id: transferId,
        fileName: `Text message (${text.length} chars)`,
        kind: 'text',
        direction: 'sent',
        timestamp: sentAt,
        sizeBytes: check.byteSize,
        mimeType: 'text/plain',
        status: 'completed',
        method,
        peerName: remote.deviceName,
        integrityVerified: true,
      });
      trackAnalyticsEvent('transfer_completed', { method, sizeBytes: check.byteSize, durationMs: 0 });
      pushToast({ tone: 'success', message: `Sent text to ${remote.deviceName}` });
      return true;
    },
    [getRemotePeer, pushToast, recordHistory, sendControlMessage]
  );

  const sendLink = useCallback(
    async (rawUrl: string, title?: string): Promise<boolean> => {
      const remote = getRemotePeer();
      if (!remote) {
        pushToast({ tone: 'warning', message: 'Pair with a device before sending links.' });
        return false;
      }
      const check = validateShareUrl(rawUrl);
      if (!check.valid || !check.normalized) {
        pushToast({ tone: 'error', message: check.error || 'Enter a valid URL.' });
        return false;
      }
      const transferId = randomUuid();
      const sentAt = Date.now();
      const byteSize = new TextEncoder().encode(check.normalized).byteLength;
      const method: TransferMethod = webrtcRef.current?.isChannelOpen ? 'webrtc-p2p' : 'cloud-relay';
      const sent = sendControlMessage({
        type: 'link:message',
        transferId,
        url: check.normalized,
        title: title?.trim().slice(0, 120) || undefined,
        senderName: settingsRef.current.deviceName,
        sentAt,
      });
      if (!sent) {
        pushToast({ tone: 'error', message: 'Could not send link. Connection unavailable.' });
        return false;
      }
      setTransfers((prev) => [
        {
          transferId,
          fileName: check.hostname || check.normalized!,
          mimeType: 'text/uri-list',
          sizeBytes: byteSize,
          direction: 'sent',
          kind: 'link',
          status: 'completed',
          method,
          progress: 1,
          bytesTransferred: byteSize,
          speedBps: 0,
          startedAt: sentAt,
          endedAt: sentAt,
          peerName: remote.deviceName,
          integrityVerified: true,
          linkUrl: check.normalized,
          linkTitle: title?.trim().slice(0, 120) || undefined,
        },
        ...prev,
      ]);
      await recordHistory({
        id: transferId,
        fileName: check.hostname || 'Shared link',
        kind: 'link',
        direction: 'sent',
        timestamp: sentAt,
        sizeBytes: byteSize,
        mimeType: 'text/uri-list',
        status: 'completed',
        method,
        peerName: remote.deviceName,
        integrityVerified: true,
      });
      pushToast({ tone: 'success', message: `Sent link to ${remote.deviceName}` });
      return true;
    },
    [getRemotePeer, pushToast, recordHistory, sendControlMessage]
  );

  const clearHistory = useCallback(async () => {
    await clearHistoryDb();
    setHistory([]);
    pushToast({ tone: 'info', message: 'Local transfer history cleared.' });
  }, [pushToast]);

  const wipeAllLocalData = useCallback(async () => {
    await clearAllLocalData();
    for (const item of transfersRef.current) {
      if (item.downloadUrl) URL.revokeObjectURL(item.downloadUrl);
    }
    setTransfers([]);
    retryFilesRef.current.clear();
    setHistory([]);
    setRecentDevices([]);
    setSettings(DEFAULT_SETTINGS);
    applyTheme(DEFAULT_SETTINGS.theme);
    pushToast({ tone: 'info', message: 'All local Quick Sync data removed.' });
  }, [pushToast]);

  const removeTransferItem = useCallback((transferId: string) => {
    retryFilesRef.current.delete(transferId);
    setTransfers((prev) => {
      const target = prev.find((t) => t.transferId === transferId);
      if (target?.downloadUrl) URL.revokeObjectURL(target.downloadUrl);
      return prev.filter((t) => t.transferId !== transferId);
    });
  }, []);

  const connectedPeer = useMemo(() => {
    if (!session) return null;
    return peers.find((p) => p.peerId !== session.peerId) ?? null;
  }, [peers, session]);

  const activeMethod: TransferMethod = useMemo(() => {
    if (settings.transferPreference === 'relay-only') return 'cloud-relay';
    if (webrtcPhase === 'connected') return 'webrtc-p2p';
    return 'cloud-relay';
  }, [settings.transferPreference, webrtcPhase]);

  const incomingPendingCount = useMemo(
    () => transfers.filter((t) => t.direction === 'received' && t.status === 'awaiting-approval').length,
    [transfers]
  );

  const value: QuickSyncContextValue = {
    settings,
    updateSettings,
    rtcConfig,
    session,
    peers,
    connectedPeer,
    pendingGuest,
    signalState,
    webrtcPhase,
    connectionStats,
    activeMethod,
    transfers,
    incomingPendingCount,
    history,
    recentDevices,
    toasts,
    dismissToast,
    pushToast,
    startHostingSession,
    joinSession,
    approveGuest,
    rejectGuest,
    disconnectSession,
    sendFiles,
    sendText,
    sendLink,
    acceptIncomingTransfer,
    rejectIncomingTransfer,
    cancelTransfer,
    retryTransfer,
    clearHistory,
    wipeAllLocalData,
    removeTransferItem,
  };

  return <QuickSyncContext.Provider value={value}>{children}</QuickSyncContext.Provider>;
};

export function useQuickSync(): QuickSyncContextValue {
  const ctx = useContext(QuickSyncContext);
  if (!ctx) throw new Error('useQuickSync must be used inside QuickSyncProvider');
  return ctx;
}

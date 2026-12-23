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
  type NearbyPeerInfo,
  type PeerInfo,
  type RecentDeviceRecord,
  type RtcConfigResponse,
  type SignalServerMessage,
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
  decryptControlPayload,
  decryptFromRelay,
  deriveSharedAesKey,
  encryptControlPayload,
  encryptForRelay,
  exportPublicKeyJwk,
  generateEcdhKeyPair,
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
  progress: number;
  bytesTransferred: number;
  speedBps: number;
  startedAt: number;
  endedAt?: number;
  peerName: string;
  integrityVerified?: boolean;
  error?: string;
  errorCode?: ErrorCode;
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
  nearbyPeers: NearbyPeerInfo[];
  nearbyActive: boolean;
  nearbyInvite: NearbyPeerInfo | null;
  startNearbyDiscovery: () => void;
  stopNearbyDiscovery: () => void;
  inviteNearbyPeer: (targetNearbyId: string) => void;
  acceptNearbyInvite: () => Promise<void>;
  declineNearbyInvite: () => void;
  signalState: SignalSocketState;
  webrtcPhase: PeerConnectionPhase;
  e2eeReady: boolean;
  connectionStats: ConnectionStats;
  activeMethod: TransferMethod;
  stagedFiles: File[];
  setStagedFiles: React.Dispatch<React.SetStateAction<File[]>>;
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
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark ? '#0E0E0D' : '#F4F3EF');
}

export const QuickSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [rtcConfig, setRtcConfig] = useState<RtcConfigResponse | null>(null);
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [pendingGuest, setPendingGuest] = useState<PeerInfo | null>(null);
  const [nearbyPeers, setNearbyPeers] = useState<NearbyPeerInfo[]>([]);
  const [nearbyActive, setNearbyActive] = useState(false);
  const [nearbyInvite, setNearbyInvite] = useState<NearbyPeerInfo | null>(null);
  const [signalState, setSignalState] = useState<SignalSocketState>('disconnected');
  const [webrtcPhase, setWebrtcPhase] = useState<PeerConnectionPhase>('idle');
  const [e2eeReady, setE2eeReady] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [connectionStats, setConnectionStats] = useState<ConnectionStats>({ rttMs: null, candidateType: null, bytesSent: 0, bytesReceived: 0 });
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
  const ecdhKeyPairRef = useRef<CryptoKeyPair | null>(null);
  const e2eeSharedKeyRef = useRef<CryptoKey | null>(null);
  const e2eeSentPubKeyRef = useRef(false);
  const outgoingRef = useRef<Map<string, PendingOutgoing>>(new Map());
  const incomingRef = useRef<Map<string, PendingIncoming>>(new Map());
  const transfersRef = useRef<TransferItem[]>([]);
  const retryFilesRef = useRef<Map<string, File>>(new Map());
  const handleSignalRef = useRef<(msg: SignalServerMessage) => Promise<void>>(async () => {});

  useEffect(() => { sessionRef.current = session; }, [session]);
  useEffect(() => { peersRef.current = peers; }, [peers]);
  useEffect(() => { settingsRef.current = settings; }, [settings]);
  useEffect(() => { rtcConfigRef.current = rtcConfig; }, [rtcConfig]);
  useEffect(() => { transfersRef.current = transfers; }, [transfers]);

  const dismissToast = useCallback((id: string) => setToasts((p) => p.filter((t) => t.id !== id)), []);
  const pushToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    const id = randomUuid();
    setToasts((prev) => [...prev.slice(-3), { ...notice, id }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5500);
  }, []);

  const notifyBrowser = useCallback((title: string, body: string) => {
    if (!settingsRef.current.notificationsEnabled) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (document.visibilityState === 'visible') return;
    try { new Notification(title, { body }); } catch { /* ignore */ }
  }, []);

  const recordHistory = useCallback(async (record: HistoryRecord) => {
    await addHistoryRecord(record);
    setHistory((prev) => [record, ...prev.filter((r) => r.id !== record.id)].slice(0, 200));
  }, []);

  const saveRecentPeer = useCallback(async (peer: PeerInfo, method: TransferMethod) => {
    await upsertRecentDevice({
      id: `${peer.deviceName}-${peer.deviceType}`.toLowerCase().slice(0, 64),
      deviceName: peer.deviceName,
      deviceType: peer.deviceType,
      lastConnectedAt: Date.now(),
      lastMethod: method,
    });
    setRecentDevices(await listRecentDevices());
  }, []);

  const updateTransfer = useCallback((id: string, patch: Partial<TransferItem>) => {
    setTransfers((prev) => prev.map((t) => (t.transferId === id ? { ...t, ...patch } : t)));
  }, []);

  const getRemotePeer = useCallback((): PeerInfo | null => {
    const cur = sessionRef.current;
    return cur ? peersRef.current.find((p) => p.peerId !== cur.peerId) ?? null : null;
  }, []);

  const resetE2ee = useCallback(() => {
    ecdhKeyPairRef.current = null;
    e2eeSharedKeyRef.current = null;
    e2eeSentPubKeyRef.current = false;
    setE2eeReady(false);
  }, []);

  const sendControlMessage = useCallback(
    (msg: TransferControlMessage, preferMethod?: TransferMethod): boolean => {
      const remote = getRemotePeer();
      if (!remote) return false;
      if (preferMethod !== 'cloud-relay' && webrtcRef.current?.isChannelOpen && webrtcRef.current.sendControl(msg)) {
        return true;
      }
      const shared = e2eeSharedKeyRef.current;
      if (shared && msg.type !== 'e2ee:pubkey' && msg.type !== 'e2ee:envelope') {
        void encryptControlPayload(shared, msg)
          .then((envelope) => {
            signallingRef.current?.send({ type: 'control:relay', targetPeerId: remote.peerId, payload: envelope });
          })
          .catch(() => {});
        return true;
      }
      return signallingRef.current?.send({ type: 'control:relay', targetPeerId: remote.peerId, payload: msg }) ?? false;
    },
    [getRemotePeer]
  );

  const startE2eeHandshake = useCallback(async () => {
    const remote = getRemotePeer();
    if (!remote || e2eeSentPubKeyRef.current) return;
    try {
      if (!ecdhKeyPairRef.current) ecdhKeyPairRef.current = await generateEcdhKeyPair();
      const jwk = await exportPublicKeyJwk(ecdhKeyPairRef.current.publicKey);
      e2eeSentPubKeyRef.current = true;
      signallingRef.current?.send({ type: 'control:relay', targetPeerId: remote.peerId, payload: { type: 'e2ee:pubkey', jwk } });
    } catch {
      e2eeSentPubKeyRef.current = false;
    }
  }, [getRemotePeer]);

  const handleControlMessage = useCallback(
    async (msg: TransferControlMessage) => {
      if (msg.type === 'e2ee:pubkey') {
        try {
          if (!ecdhKeyPairRef.current) ecdhKeyPairRef.current = await generateEcdhKeyPair();
          e2eeSharedKeyRef.current = await deriveSharedAesKey(ecdhKeyPairRef.current.privateKey, msg.jwk);
          setE2eeReady(true);
          if (!e2eeSentPubKeyRef.current) await startE2eeHandshake();
        } catch {
          // ignore malformed pubkey
        }
        return;
      }
      if (msg.type === 'e2ee:envelope') {
        const shared = e2eeSharedKeyRef.current;
        if (!shared) return;
        try {
          const decrypted = await decryptControlPayload<TransferControlMessage>(shared, msg);
          if (decrypted && typeof decrypted.type === 'string' && decrypted.type !== 'e2ee:envelope') {
            await handleControlMessage(decrypted);
          }
        } catch {
          // ignore tampered or undecryptable envelope
        }
        return;
      }

      const remoteName = getRemotePeer()?.deviceName ?? 'Paired device';

      if (msg.type === 'transfer:offer') {
        if (!isValidUuid(msg.transferId) || !Number.isInteger(msg.fileSize) || msg.fileSize <= 0 || !Number.isInteger(msg.totalChunks) || msg.totalChunks <= 0) {
          return;
        }
        const safeName = sanitizeFileName(msg.fileName);
        const safeMime = sanitizeMimeType(msg.mimeType);
        const offer: FileOfferMessage = { ...msg, fileName: safeName, mimeType: safeMime };
        setTransfers((prev) =>
          prev.some((t) => t.transferId === msg.transferId)
            ? prev
            : [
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
                  offer,
                },
                ...prev,
              ]
        );
        notifyBrowser('Incoming file', `${msg.senderName || remoteName} wants to send ${safeName}`);
        pushToast({ tone: 'info', message: `Incoming file: ${safeName}` });
        return;
      }

      if (msg.type === 'transfer:accept') {
        const out = outgoingRef.current.get(msg.transferId);
        if (out?.resolveAcceptance) {
          out.resolveAcceptance(true);
          out.resolveAcceptance = undefined;
        }
        return;
      }

      if (msg.type === 'transfer:reject') {
        const out = outgoingRef.current.get(msg.transferId);
        if (out) {
          out.abortController.abort();
          out.resolveAcceptance?.(false);
          outgoingRef.current.delete(msg.transferId);
        }
        updateTransfer(msg.transferId, { status: 'rejected', endedAt: Date.now(), error: 'Recipient declined transfer.' });
        return;
      }

      if (msg.type === 'transfer:cancel') {
        const inc = incomingRef.current.get(msg.transferId);
        if (inc) { inc.abortController.abort(); incomingRef.current.delete(msg.transferId); }
        const out = outgoingRef.current.get(msg.transferId);
        if (out) { out.abortController.abort(); out.resolveAcceptance?.(false); outgoingRef.current.delete(msg.transferId); }
        updateTransfer(msg.transferId, { status: 'cancelled', endedAt: Date.now(), error: 'Cancelled by peer.' });
        return;
      }

      if (msg.type === 'transfer:complete') {
        const inc = incomingRef.current.get(msg.transferId);
        if (!inc) return;
        const cur = sessionRef.current;
        if (msg.relay && cur) {
          updateTransfer(msg.transferId, { status: 'transferring', error: undefined });
          try {
            const dlAuth = await requestRelayDownloadToken(cur.roomId, cur.sessionToken, msg.relay.objectId);
            const ciphertext = await downloadEncryptedRelayBlob(
              dlAuth.downloadUrl,
              dlAuth.downloadToken,
              (loaded, total) => {
                const elapsedSec = Math.max(0.1, (Date.now() - inc.startedAt) / 1000);
                updateTransfer(msg.transferId, {
                  bytesTransferred: Math.min(inc.offer.fileSize, Math.round((loaded / Math.max(1, total)) * inc.offer.fileSize)),
                  progress: Math.min(0.95, loaded / Math.max(1, total)),
                  speedBps: Math.round(loaded / elapsedSec),
                });
              },
              inc.abortController.signal
            );
            updateTransfer(msg.transferId, { status: 'verifying' });
            const plain = await decryptFromRelay(ciphertext, msg.relay.keyB64, msg.relay.ivB64);
            const verified = (await sha256HexBuffer(plain)) === (msg.sha256 || inc.offer.sha256) && plain.byteLength === inc.offer.fileSize;
            void deleteRelayObject(msg.relay.objectId, cur.roomId, cur.sessionToken);
            incomingRef.current.delete(msg.transferId);
            if (!verified) {
              sendControlMessage({ type: 'transfer:ack', transferId: msg.transferId, verified: false, receivedBytes: plain.byteLength, error: 'Integrity mismatch' });
              updateTransfer(msg.transferId, { status: 'failed', endedAt: Date.now(), integrityVerified: false, errorCode: 'INTEGRITY_FAILED', error: friendlyErrorMessage('INTEGRITY_FAILED').message });
              return;
            }
            const downloadUrl = URL.createObjectURL(new Blob([plain], { type: sanitizeMimeType(inc.offer.mimeType) }));
            const endedAt = Date.now();
            updateTransfer(msg.transferId, { status: 'completed', progress: 1, bytesTransferred: plain.byteLength, endedAt, integrityVerified: true, downloadUrl });
            sendControlMessage({ type: 'transfer:ack', transferId: msg.transferId, verified: true, receivedBytes: plain.byteLength });
            await recordHistory({
              id: msg.transferId,
              fileName: sanitizeFileName(inc.offer.fileName),
              kind: 'file',
              direction: 'received',
              timestamp: endedAt,
              sizeBytes: plain.byteLength,
              mimeType: sanitizeMimeType(inc.offer.mimeType),
              status: 'completed',
              method: 'cloud-relay',
              peerName: inc.offer.senderName || remoteName,
              integrityVerified: true,
              durationMs: endedAt - inc.startedAt,
            });
            pushToast({ tone: 'success', message: `Received ${sanitizeFileName(inc.offer.fileName)} (decrypted & verified)` });
          } catch (err) {
            incomingRef.current.delete(msg.transferId);
            if (inc.abortController.signal.aborted) {
              updateTransfer(msg.transferId, { status: 'cancelled', endedAt: Date.now() });
              return;
            }
            const message = err instanceof Error ? err.message : 'Download failed';
            sendControlMessage({ type: 'transfer:ack', transferId: msg.transferId, verified: false, receivedBytes: 0, error: message });
            updateTransfer(msg.transferId, { status: 'failed', endedAt: Date.now(), errorCode: 'DOWNLOAD_FAILED', error: message });
          }
          return;
        }
        updateTransfer(msg.transferId, { status: 'verifying' });
        try {
          const merged = new Uint8Array(inc.receivedBytes);
          let offset = 0;
          for (const chunk of inc.chunks) {
            if (!chunk) continue;
            merged.set(chunk, offset);
            offset += chunk.byteLength;
          }
          const actualHash = await sha256HexBuffer(merged);
          const verified = actualHash === msg.sha256 && inc.receivedBytes === inc.offer.fileSize;
          incomingRef.current.delete(msg.transferId);
          if (!verified) {
            sendControlMessage({ type: 'transfer:ack', transferId: msg.transferId, verified: false, receivedBytes: inc.receivedBytes, error: 'Integrity mismatch' });
            updateTransfer(msg.transferId, { status: 'failed', endedAt: Date.now(), integrityVerified: false, errorCode: 'INTEGRITY_FAILED', error: friendlyErrorMessage('INTEGRITY_FAILED').message });
            return;
          }
          const downloadUrl = URL.createObjectURL(new Blob([merged], { type: sanitizeMimeType(inc.offer.mimeType) }));
          const endedAt = Date.now();
          updateTransfer(msg.transferId, { status: 'completed', progress: 1, bytesTransferred: inc.receivedBytes, endedAt, integrityVerified: true, downloadUrl });
          sendControlMessage({ type: 'transfer:ack', transferId: msg.transferId, verified: true, receivedBytes: inc.receivedBytes });
          await recordHistory({
            id: msg.transferId,
            fileName: sanitizeFileName(inc.offer.fileName),
            kind: 'file',
            direction: 'received',
            timestamp: endedAt,
            sizeBytes: inc.receivedBytes,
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
          updateTransfer(msg.transferId, { status: 'failed', endedAt: Date.now(), errorCode: 'TRANSFER_FAILED', error: friendlyErrorMessage('TRANSFER_FAILED').message });
        }
        return;
      }

      if (msg.type === 'transfer:ack') {
        const out = outgoingRef.current.get(msg.transferId);
        if (!out) return;
        outgoingRef.current.delete(msg.transferId);
        const endedAt = Date.now();
        if (msg.verified) {
          retryFilesRef.current.delete(msg.transferId);
          updateTransfer(msg.transferId, { status: 'completed', progress: 1, bytesTransferred: out.offer.fileSize, endedAt, integrityVerified: true });
          trackAnalyticsEvent('transfer_completed', { method: out.method, sizeBytes: out.offer.fileSize, durationMs: endedAt - out.startedAt });
          await recordHistory({
            id: msg.transferId,
            fileName: out.offer.fileName,
            kind: 'file',
            direction: 'sent',
            timestamp: endedAt,
            sizeBytes: out.offer.fileSize,
            mimeType: out.offer.mimeType,
            status: 'completed',
            method: out.method,
            peerName: remoteName,
            integrityVerified: true,
            durationMs: endedAt - out.startedAt,
          });
          pushToast({ tone: 'success', message: `Sent ${out.offer.fileName} (verified)` });
        } else {
          updateTransfer(msg.transferId, { status: 'failed', endedAt, integrityVerified: false, errorCode: 'INTEGRITY_FAILED', error: msg.error || friendlyErrorMessage('INTEGRITY_FAILED').message });
          trackAnalyticsEvent('transfer_failed', { errorCode: 'INTEGRITY_FAILED' });
        }
        return;
      }

      if (msg.type === 'item:ack') {
        updateTransfer(msg.transferId, {
          status: msg.verified ? 'completed' : 'failed',
          endedAt: Date.now(),
          integrityVerified: msg.verified,
        });
        return;
      }

      if (msg.type === 'text:message') {
        const verified = (await sha256HexText(msg.content)) === msg.sha256;
        const now = Date.now();
        const method: TransferMethod = webrtcRef.current?.isChannelOpen ? 'webrtc-p2p' : 'cloud-relay';
        setTransfers((prev) =>
          prev.some((t) => t.transferId === msg.transferId)
            ? prev
            : [
                {
                  transferId: msg.transferId,
                  fileName: msg.content.slice(0, 48).replace(/\s+/g, ' ') || 'Shared text',
                  mimeType: 'text/plain',
                  sizeBytes: msg.byteSize,
                  direction: 'received',
                  kind: 'text',
                  status: verified ? 'completed' : 'failed',
                  method,
                  progress: 1,
                  bytesTransferred: msg.byteSize,
                  speedBps: 0,
                  startedAt: msg.sentAt,
                  endedAt: now,
                  peerName: msg.senderName || remoteName,
                  integrityVerified: verified,
                  textContent: msg.content,
                },
                ...prev,
              ]
        );
        sendControlMessage({ type: 'item:ack', transferId: msg.transferId, verified });
        await recordHistory({
          id: msg.transferId,
          fileName: `Text (${msg.content.length} chars)`,
          kind: 'text',
          direction: 'received',
          timestamp: now,
          sizeBytes: msg.byteSize,
          mimeType: 'text/plain',
          status: verified ? 'completed' : 'failed',
          method,
          peerName: msg.senderName || remoteName,
          integrityVerified: verified,
        });
        pushToast({ tone: 'success', message: `Text received from ${msg.senderName || remoteName}` });
        return;
      }

      if (msg.type === 'link:message') {
        const check = validateShareUrl(msg.url);
        if (!check.valid || !check.normalized) return;
        const now = Date.now();
        const byteSize = new TextEncoder().encode(check.normalized).byteLength;
        const method: TransferMethod = webrtcRef.current?.isChannelOpen ? 'webrtc-p2p' : 'cloud-relay';
        setTransfers((prev) =>
          prev.some((t) => t.transferId === msg.transferId)
            ? prev
            : [
                {
                  transferId: msg.transferId,
                  fileName: check.hostname || check.normalized!,
                  mimeType: 'text/uri-list',
                  sizeBytes: byteSize,
                  direction: 'received',
                  kind: 'link',
                  status: 'completed',
                  method,
                  progress: 1,
                  bytesTransferred: byteSize,
                  speedBps: 0,
                  startedAt: msg.sentAt,
                  endedAt: now,
                  peerName: msg.senderName || remoteName,
                  integrityVerified: true,
                  linkUrl: check.normalized,
                  linkTitle: msg.title,
                },
                ...prev,
              ]
        );
        sendControlMessage({ type: 'item:ack', transferId: msg.transferId, verified: true });
        await recordHistory({
          id: msg.transferId,
          fileName: check.hostname || 'Shared link',
          kind: 'link',
          direction: 'received',
          timestamp: now,
          sizeBytes: byteSize,
          mimeType: 'text/uri-list',
          status: 'completed',
          method,
          peerName: msg.senderName || remoteName,
          integrityVerified: true,
        });
        pushToast({ tone: 'success', message: `Link received from ${msg.senderName || remoteName}` });
      }
    },
    [getRemotePeer, notifyBrowser, pushToast, recordHistory, sendControlMessage, startE2eeHandshake, updateTransfer]
  );

  const handleChunkFrame = useCallback(
    (frame: { transferId: string; chunkIndex: number; payload: Uint8Array }) => {
      const inc = incomingRef.current.get(frame.transferId);
      if (!inc) return;
      if (frame.chunkIndex < 0 || frame.chunkIndex >= inc.offer.totalChunks) return;
      if (inc.chunks[frame.chunkIndex] !== undefined) return;
      inc.chunks[frame.chunkIndex] = frame.payload;
      inc.receivedBytes += frame.payload.byteLength;
      const elapsedSec = Math.max(0.1, (Date.now() - inc.startedAt) / 1000);
      updateTransfer(frame.transferId, {
        status: 'transferring',
        bytesTransferred: inc.receivedBytes,
        progress: Math.min(0.99, inc.receivedBytes / Math.max(1, inc.offer.fileSize)),
        speedBps: Math.round(inc.receivedBytes / elapsedSec),
      });
    },
    [updateTransfer]
  );

  const initWebRtc = useCallback(() => {
    webrtcRef.current?.close();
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
      onControlMessage: (m) => void handleControlMessage(m),
      onChunkFrame: handleChunkFrame,
      onPhaseChange: (phase) => {
        setWebrtcPhase(phase);
        if (phase === 'connected') {
          const remote = getRemotePeer();
          if (remote) void saveRecentPeer(remote, 'webrtc-p2p');
        } else if (phase === 'fallback-ready') {
          pushToast({ tone: 'warning', message: 'Direct P2P unavailable.', recovery: 'Transfers will use encrypted cloud relay.' });
        }
      },
    });
    webrtcRef.current = mgr;
    return mgr;
  }, [getRemotePeer, handleChunkFrame, handleControlMessage, pushToast, saveRecentPeer]);

  const handleSignalMessage = useCallback(
    async (msg: SignalServerMessage) => {
      if (msg.type === 'room:joined') {
        peersRef.current = msg.peers;
        setPeers(msg.peers);
        const updatedSession = sessionRef.current ? { ...sessionRef.current, status: msg.status, expiresAt: msg.expiresAt } : null;
        if (updatedSession) sessionRef.current = updatedSession;
        setSession((prev) => (prev ? { ...prev, status: msg.status, expiresAt: msg.expiresAt } : prev));
        if (msg.status === 'paired' && msg.peers.length >= 2) {
          void startE2eeHandshake();
          if (sessionRef.current?.role === 'host' && settingsRef.current.transferPreference !== 'relay-only') {
            await initWebRtc().initiateOffer().catch(() => setWebrtcPhase('fallback-ready'));
          }
        }
        return;
      }
      if (msg.type === 'pairing:request') {
        setPendingGuest(msg.guest);
        if (sessionRef.current) sessionRef.current = { ...sessionRef.current, status: 'awaiting-approval' };
        setSession((prev) => (prev ? { ...prev, status: 'awaiting-approval' } : prev));
        pushToast({ tone: 'info', message: `${msg.guest.deviceName} wants to pair.` });
        return;
      }
      if (msg.type === 'pairing:approved') {
        setPendingGuest(null);
        peersRef.current = msg.peers;
        setPeers(msg.peers);
        if (sessionRef.current) sessionRef.current = { ...sessionRef.current, status: 'paired' };
        setSession((prev) => (prev ? { ...prev, status: 'paired' } : prev));
        const remote = msg.peers.find((p) => p.peerId !== sessionRef.current?.peerId);
        if (remote) {
          void saveRecentPeer(remote, settingsRef.current.transferPreference === 'relay-only' ? 'cloud-relay' : 'webrtc-p2p');
          pushToast({ tone: 'success', message: `Paired with ${remote.deviceName}` });
          void startE2eeHandshake();
        }
        if (sessionRef.current?.role === 'host' && settingsRef.current.transferPreference !== 'relay-only') {
          await initWebRtc().initiateOffer().catch(() => setWebrtcPhase('fallback-ready'));
        }
        return;
      }
      if (msg.type === 'pairing:rejected') {
        setPendingGuest(null);
        resetE2ee();
        signallingRef.current?.disconnect();
        webrtcRef.current?.close();
        sessionRef.current = null;
        peersRef.current = [];
        setSession(null);
        setPeers([]);
        pushToast({ tone: 'error', message: msg.reason || 'Pairing request declined.' });
        return;
      }
      if (msg.type === 'peer:joined') {
        peersRef.current = msg.peers;
        setPeers(msg.peers);
        if (sessionRef.current) sessionRef.current = { ...sessionRef.current, status: 'paired' };
        setSession((prev) => (prev ? { ...prev, status: 'paired' } : prev));
        if (msg.peer.peerId !== sessionRef.current?.peerId) {
          pushToast({ tone: 'success', message: `Connected to ${msg.peer.deviceName}` });
          void startE2eeHandshake();
          if (sessionRef.current?.role === 'host' && settingsRef.current.transferPreference !== 'relay-only') {
            await initWebRtc().initiateOffer().catch(() => setWebrtcPhase('fallback-ready'));
          }
        }
        return;
      }
      if (msg.type === 'peer:left') {
        peersRef.current = msg.peers;
        setPeers(msg.peers);
        resetE2ee();
        webrtcRef.current?.close();
        setWebrtcPhase('idle');
        const nextStatus = msg.peers.length >= 2 ? 'paired' : 'waiting';
        if (sessionRef.current) sessionRef.current = { ...sessionRef.current, status: nextStatus };
        setSession((prev) => (prev ? { ...prev, status: nextStatus } : prev));
        pushToast({ tone: 'warning', message: 'Peer disconnected.' });
        return;
      }
      if (msg.type === 'webrtc:offer') {
        if (settingsRef.current.transferPreference === 'relay-only') return;
        await initWebRtc().handleRemoteOffer(msg.sdp).catch(() => setWebrtcPhase('fallback-ready'));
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
      if (msg.type === 'nearby:self') {
        setNearbyPeers(msg.peers);
        setNearbyActive(true);
        return;
      }
      if (msg.type === 'nearby:peers') {
        setNearbyPeers(msg.peers);
        return;
      }
      if (msg.type === 'nearby:request') {
        setNearbyInvite(msg.from);
        pushToast({ tone: 'info', message: `${msg.from.deviceName} wants to connect.` });
        return;
      }
      if (msg.type === 'nearby:accepted') {
        setNearbyInvite(null);
        setNearbyActive(false);
        signallingRef.current?.leaveLobby();
        pushToast({ tone: 'success', message: `${msg.by.deviceName} accepted — pairing…` });
        void joinPairingRoom({
          roomId: msg.roomId,
          pairingSecret: msg.pairingSecret,
          deviceName: settingsRef.current.deviceName,
          deviceType: detectDeviceType(),
          nonce: randomUuid(),
        }).then((joined) => {
          const next: ActiveSession = {
            roomId: joined.roomId,
            pairingCode: joined.pairingCode,
            sessionToken: joined.sessionToken,
            peerId: joined.peerId,
            role: 'guest',
            expiresAt: joined.expiresAt,
            status: joined.status,
          };
          sessionRef.current = next;
          setSession(next);
          resetE2ee();
          setPendingGuest(null);
          setWebrtcPhase('idle');
          signallingRef.current?.connect({
            roomId: next.roomId,
            token: next.sessionToken,
            deviceName: settingsRef.current.deviceName,
            deviceType: detectDeviceType(),
          });
        }).catch(() => {
          pushToast({ tone: 'error', message: 'Could not complete nearby pairing.' });
        });
        return;
      }
      if (msg.type === 'nearby:declined') {
        pushToast({ tone: 'warning', message: `${msg.by.deviceName} declined your request.` });
        return;
      }
      if (msg.type === 'room:expired') {
        resetE2ee();
        signallingRef.current?.disconnect();
        webrtcRef.current?.close();
        setWebrtcPhase('idle');
        sessionRef.current = null;
        peersRef.current = [];
        setSession(null);
        setPeers([]);
        setPendingGuest(null);
        pushToast({ tone: 'warning', message: friendlyErrorMessage('SESSION_EXPIRED').message });
        return;
      }
      if (msg.type === 'error') pushToast({ tone: 'error', message: msg.message });
    },
    [handleControlMessage, initWebRtc, pushToast, resetE2ee, saveRecentPeer, startE2eeHandshake]
  );

  useEffect(() => { handleSignalRef.current = handleSignalMessage; }, [handleSignalMessage]);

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
    fetchRtcConfig().then((cfg) => { if (active) setRtcConfig(cfg); }).catch(() => {});
    const sig = new SignallingClient({
      onMessage: (m) => void handleSignalRef.current(m),
      onStateChange: setSignalState,
    });
    signallingRef.current = sig;
    return () => {
      active = false;
      sig.disconnect();
      webrtcRef.current?.close();
      for (const item of transfersRef.current) if (item.downloadUrl) URL.revokeObjectURL(item.downloadUrl);
    };
  }, []);

  useEffect(() => {
    if (webrtcPhase !== 'connected') {
      setConnectionStats({ rttMs: null, candidateType: null, bytesSent: 0, bytesReceived: 0 });
      return;
    }
    const id = window.setInterval(async () => {
      if (webrtcRef.current) setConnectionStats(await webrtcRef.current.getStats());
    }, 2500);
    return () => window.clearInterval(id);
  }, [webrtcPhase]);

  const updateSettings = useCallback(async (patch: Partial<UserSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    setSettings(next);
    if (patch.theme) applyTheme(patch.theme);
    await saveSettings(next);
  }, []);

  const startHostingSession = useCallback(async () => {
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
      resetE2ee();
      sessionRef.current = next;
      const hostList: PeerInfo[] = [{ peerId: created.peerId, deviceName: settingsRef.current.deviceName, deviceType: detectDeviceType(), role: 'host', joinedAt: Date.now() }];
      peersRef.current = hostList;
      setSession(next);
      setPeers(hostList);
      setPendingGuest(null);
      setWebrtcPhase('idle');
      signallingRef.current?.connect({ roomId: next.roomId, token: next.sessionToken, deviceName: settingsRef.current.deviceName, deviceType: detectDeviceType() });
      return next;
    } catch (err) {
      const e = err instanceof QuickSyncError ? err : new QuickSyncError('CONNECTION_FAILED', 'Could not start session.');
      pushToast({ tone: 'error', message: e.message, recovery: e.recovery });
      return null;
    }
  }, [pushToast, resetE2ee]);

  const joinSession = useCallback(
    async (params: { pairingCode?: string; roomId?: string; pairingSecret?: string }) => {
      if (params.pairingCode && !isValidPairingCode(params.pairingCode) && !params.roomId) {
        pushToast({ tone: 'error', message: 'Enter a valid 6-character pairing code.' });
        return false;
      }
      try {
        const joined = await joinPairingRoom({ ...params, deviceName: settingsRef.current.deviceName, deviceType: detectDeviceType(), nonce: randomUuid() });
        const next: ActiveSession = {
          roomId: joined.roomId,
          pairingCode: joined.pairingCode,
          sessionToken: joined.sessionToken,
          peerId: joined.peerId,
          role: 'guest',
          expiresAt: joined.expiresAt,
          status: joined.status,
        };
        resetE2ee();
        sessionRef.current = next;
        peersRef.current = [];
        setSession(next);
        setPendingGuest(null);
        setWebrtcPhase('idle');
        signallingRef.current?.connect({ roomId: next.roomId, token: next.sessionToken, deviceName: settingsRef.current.deviceName, deviceType: detectDeviceType() });
        return true;
      } catch (err) {
        const e = err instanceof QuickSyncError ? err : new QuickSyncError('PAIRING_FAILED', 'Could not join session.');
        pushToast({ tone: 'error', message: e.message, recovery: e.recovery });
        return false;
      }
    },
    [pushToast, resetE2ee]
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
    resetE2ee();
    signallingRef.current?.disconnect();
    webrtcRef.current?.close();
    setWebrtcPhase('idle');
    sessionRef.current = null;
    peersRef.current = [];
    setSession(null);
    setPeers([]);
    setPendingGuest(null);
    for (const out of outgoingRef.current.values()) { out.abortController.abort(); out.resolveAcceptance?.(false); }
    outgoingRef.current.clear();
    retryFilesRef.current.clear();
    for (const inc of incomingRef.current.values()) inc.abortController.abort();
    incomingRef.current.clear();
    if (cur) await closePairingRoom(cur.roomId, cur.sessionToken);
    pushToast({ tone: 'info', message: 'Disconnected from session.' });
  }, [pushToast, resetE2ee]);

  const sendFiles = useCallback(
    async (files: File[], overrideMethod?: TransferMethod) => {
      const cur = sessionRef.current;
      const remote = getRemotePeer();
      if (!cur || !remote) {
        pushToast({ tone: 'warning', message: 'Pair with a device before sending files.' });
        return;
      }
      const maxRelayBytes = rtcConfigRef.current?.maxRelayFileBytes ?? DEFAULT_MAX_RELAY_BYTES;
      const p2pReady = webrtcRef.current?.isChannelOpen ?? false;
      const chosenMethod: TransferMethod = overrideMethod
        ? overrideMethod
        : settingsRef.current.transferPreference === 'relay-only'
          ? 'cloud-relay'
          : settingsRef.current.transferPreference === 'p2p-only'
            ? 'webrtc-p2p'
            : p2pReady
              ? 'webrtc-p2p'
              : 'cloud-relay';

      for (const file of files) {
        const check = validateFileSize(file.size, chosenMethod === 'cloud-relay' ? maxRelayBytes : 500 * 1024 * 1024);
        if (!check.valid) {
          pushToast({ tone: 'error', message: `${file.name}: ${check.error}` });
          continue;
        }
        if (chosenMethod === 'webrtc-p2p' && !p2pReady) {
          pushToast({ tone: 'error', message: friendlyErrorMessage('WEBRTC_FAILED').message, recovery: 'Switch to Encrypted Cloud Relay.' });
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
        outgoingRef.current.set(transferId, {
          file,
          offer: { type: 'transfer:offer', transferId, fileName: safeName, fileSize: file.size, mimeType: safeMime, totalChunks, sha256: '', method: chosenMethod, senderName: settingsRef.current.deviceName },
          method: chosenMethod,
          abortController,
          startedAt,
        });
        trackAnalyticsEvent('transfer_started', { method: chosenMethod, sizeBytes: file.size });

        try {
          const sha256 = await sha256HexBlob(file);
          if (abortController.signal.aborted) throw new Error('Cancelled');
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
          };
          const accepted = await new Promise<boolean>((resolve) => {
            outgoingRef.current.set(transferId, { file, offer, method: chosenMethod, abortController, startedAt, resolveAcceptance: resolve });
            updateTransfer(transferId, { status: 'awaiting-approval', progress: 0 });
            sendControlMessage(offer, chosenMethod);
          });
          if (!accepted || abortController.signal.aborted) {
            continue;
          }
          if (chosenMethod === 'webrtc-p2p') {
            updateTransfer(transferId, { status: 'transferring' });
            let sentBytes = 0;
            for (let idx = 0; idx < totalChunks; idx++) {
              if (abortController.signal.aborted) throw new Error('Cancelled');
              const slice = await file.slice(idx * CHUNK_SIZE_BYTES, Math.min(file.size, (idx + 1) * CHUNK_SIZE_BYTES)).arrayBuffer();
              await webrtcRef.current!.sendChunkWithBackpressure(transferId, idx, slice, abortController.signal);
              sentBytes += slice.byteLength;
              const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
              updateTransfer(transferId, { bytesTransferred: sentBytes, progress: Math.min(0.99, sentBytes / Math.max(1, file.size)), speedBps: Math.round(sentBytes / elapsedSec) });
            }
            updateTransfer(transferId, { status: 'verifying' });
            sendControlMessage({ type: 'transfer:complete', transferId, sha256, totalBytes: file.size }, 'webrtc-p2p');
          } else {
            updateTransfer(transferId, { status: 'transferring' });
            const encrypted = await encryptForRelay(await file.arrayBuffer());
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
            const relayMeta = { objectId: uploadAuth.objectId, keyB64: encrypted.keyB64, ivB64: encrypted.ivB64, encryptedSize: encrypted.ciphertext.byteLength };
            updateTransfer(transferId, { status: 'verifying', progress: 0.99 });
            sendControlMessage({ type: 'transfer:complete', transferId, sha256, totalBytes: file.size, relay: relayMeta }, 'cloud-relay');
          }
        } catch (err) {
          outgoingRef.current.delete(transferId);
          if (abortController.signal.aborted) {
            updateTransfer(transferId, { status: 'cancelled', endedAt: Date.now() });
            trackAnalyticsEvent('transfer_cancelled');
          } else {
            const code: ErrorCode = err instanceof QuickSyncError ? err.code : 'TRANSFER_FAILED';
            updateTransfer(transferId, { status: 'failed', endedAt: Date.now(), errorCode: code, error: err instanceof Error ? err.message : friendlyErrorMessage(code).message });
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
        incomingRef.current.set(transferId, { offer, chunks: new Array(offer.totalChunks), receivedBytes: 0, startedAt, abortController });
        updateTransfer(transferId, { status: 'transferring', startedAt, error: undefined });
        sendControlMessage({ type: 'transfer:accept', transferId }, 'webrtc-p2p');
        return;
      }
      incomingRef.current.set(transferId, { offer, chunks: [], receivedBytes: 0, startedAt, abortController });
      updateTransfer(transferId, { status: 'transferring', startedAt, error: undefined });
      sendControlMessage({ type: 'transfer:accept', transferId }, 'cloud-relay');
      if (!offer.relay) {
        // Upload-after-accept: sender will encrypt, upload, and deliver relay metadata via transfer:complete.
        return;
      }

      try {
        const dlAuth = await requestRelayDownloadToken(cur.roomId, cur.sessionToken, offer.relay.objectId);
        const ciphertext = await downloadEncryptedRelayBlob(
          dlAuth.downloadUrl,
          dlAuth.downloadToken,
          (loaded, total) => {
            const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
            updateTransfer(transferId, { bytesTransferred: Math.min(offer.fileSize, Math.round((loaded / Math.max(1, total)) * offer.fileSize)), progress: Math.min(0.95, loaded / Math.max(1, total)), speedBps: Math.round(loaded / elapsedSec) });
          },
          abortController.signal
        );
        updateTransfer(transferId, { status: 'verifying' });
        const plain = await decryptFromRelay(ciphertext, offer.relay.keyB64, offer.relay.ivB64);
        const verified = (await sha256HexBuffer(plain)) === offer.sha256 && plain.byteLength === offer.fileSize;
        void deleteRelayObject(offer.relay.objectId, cur.roomId, cur.sessionToken);
        incomingRef.current.delete(transferId);

        if (!verified) {
          sendControlMessage({ type: 'transfer:ack', transferId, verified: false, receivedBytes: plain.byteLength, error: 'Integrity mismatch' });
          updateTransfer(transferId, { status: 'failed', endedAt: Date.now(), integrityVerified: false, errorCode: 'INTEGRITY_FAILED', error: friendlyErrorMessage('INTEGRITY_FAILED').message });
          return;
        }
        const downloadUrl = URL.createObjectURL(new Blob([plain], { type: sanitizeMimeType(offer.mimeType) }));
        const endedAt = Date.now();
        updateTransfer(transferId, { status: 'completed', progress: 1, bytesTransferred: plain.byteLength, endedAt, integrityVerified: true, downloadUrl });
        sendControlMessage({ type: 'transfer:ack', transferId, verified: true, receivedBytes: plain.byteLength });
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
        const message = err instanceof Error ? err.message : 'Download failed';
        sendControlMessage({ type: 'transfer:ack', transferId, verified: false, receivedBytes: 0, error: message });
        updateTransfer(transferId, { status: 'failed', endedAt: Date.now(), errorCode: 'DOWNLOAD_FAILED', error: message });
      }
    },
    [pushToast, recordHistory, sendControlMessage, updateTransfer]
  );

  const rejectIncomingTransfer = useCallback((id: string) => {
    sendControlMessage({ type: 'transfer:reject', transferId: id });
    updateTransfer(id, { status: 'rejected', endedAt: Date.now() });
  }, [sendControlMessage, updateTransfer]);

  const cancelTransfer = useCallback((id: string) => {
    const out = outgoingRef.current.get(id);
    if (out) { out.abortController.abort(); out.resolveAcceptance?.(false); outgoingRef.current.delete(id); }
    const inc = incomingRef.current.get(id);
    if (inc) { inc.abortController.abort(); incomingRef.current.delete(id); }
    sendControlMessage({ type: 'transfer:cancel', transferId: id });
    updateTransfer(id, { status: 'cancelled', endedAt: Date.now() });
    trackAnalyticsEvent('transfer_cancelled');
  }, [sendControlMessage, updateTransfer]);

  const retryTransfer = useCallback(async (id: string) => {
    const item = transfersRef.current.find((t) => t.transferId === id);
    if (!item) return;
    if (item.direction === 'received') {
      if (item.offer?.method === 'cloud-relay') await acceptIncomingTransfer(id);
      else pushToast({ tone: 'warning', message: 'Ask sender to resend for a new P2P stream.' });
      return;
    }
    const file = retryFilesRef.current.get(id);
    if (!file) { pushToast({ tone: 'warning', message: 'Re-select the file to send again.' }); return; }
    setTransfers((prev) => prev.filter((t) => t.transferId !== id));
    retryFilesRef.current.delete(id);
    await sendFiles([file], item.method === 'webrtc-p2p' && !(webrtcRef.current?.isChannelOpen ?? false) ? 'cloud-relay' : undefined);
  }, [acceptIncomingTransfer, pushToast, sendFiles]);

  const startNearbyDiscovery = useCallback(() => {
    setNearbyActive(true);
    signallingRef.current?.connectLobby(settingsRef.current.deviceName, detectDeviceType());
  }, []);

  const stopNearbyDiscovery = useCallback(() => {
    setNearbyActive(false);
    setNearbyPeers([]);
    setNearbyInvite(null);
    signallingRef.current?.leaveLobby();
  }, []);

  const inviteNearbyPeer = useCallback((targetNearbyId: string) => {
    const ok = signallingRef.current?.send({ type: 'nearby:invite', targetNearbyId }) ?? false;
    if (ok) pushToast({ tone: 'info', message: 'Pairing invite sent…' });
    else pushToast({ tone: 'warning', message: 'Nearby discovery is not connected yet.' });
  }, [pushToast]);

  const acceptNearbyInvite = useCallback(async () => {
    const inv = nearbyInvite;
    if (!inv) return;
    setNearbyInvite(null);
    try {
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
      resetE2ee();
      sessionRef.current = next;
      const nearbyHostList: PeerInfo[] = [{ peerId: created.peerId, deviceName: settingsRef.current.deviceName, deviceType: detectDeviceType(), role: 'host', joinedAt: Date.now() }];
      peersRef.current = nearbyHostList;
      setSession(next);
      setPeers(nearbyHostList);
      setPendingGuest(null);
      setWebrtcPhase('idle');
      signallingRef.current?.send({
        type: 'nearby:respond',
        fromNearbyId: inv.nearbyId,
        accept: true,
        roomId: created.roomId,
        pairingSecret: created.pairingSecret,
      });
      setNearbyActive(false);
      signallingRef.current?.leaveLobby();
      signallingRef.current?.connect({
        roomId: next.roomId,
        token: next.sessionToken,
        deviceName: settingsRef.current.deviceName,
        deviceType: detectDeviceType(),
      });
      pushToast({ tone: 'success', message: `Connecting with ${inv.deviceName}…` });
    } catch {
      pushToast({ tone: 'error', message: 'Could not start nearby pairing room.' });
    }
  }, [nearbyInvite, pushToast]);

  const declineNearbyInvite = useCallback(() => {
    if (!nearbyInvite) return;
    signallingRef.current?.send({ type: 'nearby:respond', fromNearbyId: nearbyInvite.nearbyId, accept: false });
    setNearbyInvite(null);
  }, [nearbyInvite]);

  const sendText = useCallback(async (text: string) => {
    const remote = getRemotePeer();
    if (!remote) { pushToast({ tone: 'warning', message: 'Pair with a device first.' }); return false; }
    const check = validateShareText(text);
    if (!check.valid) { pushToast({ tone: 'error', message: check.error || 'Invalid text.' }); return false; }
    const transferId = randomUuid();
    const sentAt = Date.now();
    const sha256 = await sha256HexText(text);
    const method: TransferMethod = webrtcRef.current?.isChannelOpen ? 'webrtc-p2p' : 'cloud-relay';
    if (!sendControlMessage({ type: 'text:message', transferId, content: text, byteSize: check.byteSize, sha256, senderName: settingsRef.current.deviceName, sentAt })) {
      pushToast({ tone: 'error', message: 'Connection unavailable.' });
      return false;
    }
    setTransfers((prev) => [{ transferId, fileName: text.slice(0, 48).replace(/\s+/g, ' '), mimeType: 'text/plain', sizeBytes: check.byteSize, direction: 'sent', kind: 'text', status: 'transferring', method, progress: 1, bytesTransferred: check.byteSize, speedBps: 0, startedAt: sentAt, peerName: remote.deviceName, integrityVerified: false, textContent: text }, ...prev]);
    await recordHistory({ id: transferId, fileName: `Text (${text.length} chars)`, kind: 'text', direction: 'sent', timestamp: sentAt, sizeBytes: check.byteSize, mimeType: 'text/plain', status: 'completed', method, peerName: remote.deviceName, integrityVerified: true });
    pushToast({ tone: 'success', message: `Sent text to ${remote.deviceName}` });
    return true;
  }, [getRemotePeer, pushToast, recordHistory, sendControlMessage]);

  const sendLink = useCallback(async (rawUrl: string, title?: string) => {
    const remote = getRemotePeer();
    if (!remote) { pushToast({ tone: 'warning', message: 'Pair with a device first.' }); return false; }
    const check = validateShareUrl(rawUrl);
    if (!check.valid || !check.normalized) { pushToast({ tone: 'error', message: check.error || 'Invalid URL.' }); return false; }
    const transferId = randomUuid();
    const sentAt = Date.now();
    const byteSize = new TextEncoder().encode(check.normalized).byteLength;
    const method: TransferMethod = webrtcRef.current?.isChannelOpen ? 'webrtc-p2p' : 'cloud-relay';
    if (!sendControlMessage({ type: 'link:message', transferId, url: check.normalized, title: title?.trim().slice(0, 120) || undefined, senderName: settingsRef.current.deviceName, sentAt })) {
      pushToast({ tone: 'error', message: 'Connection unavailable.' });
      return false;
    }
    setTransfers((prev) => [{ transferId, fileName: check.hostname || check.normalized!, mimeType: 'text/uri-list', sizeBytes: byteSize, direction: 'sent', kind: 'link', status: 'transferring', method, progress: 1, bytesTransferred: byteSize, speedBps: 0, startedAt: sentAt, peerName: remote.deviceName, integrityVerified: false, linkUrl: check.normalized, linkTitle: title?.trim().slice(0, 120) || undefined }, ...prev]);
    await recordHistory({ id: transferId, fileName: check.hostname || 'Shared link', kind: 'link', direction: 'sent', timestamp: sentAt, sizeBytes: byteSize, mimeType: 'text/uri-list', status: 'completed', method, peerName: remote.deviceName, integrityVerified: true });
    pushToast({ tone: 'success', message: `Sent link to ${remote.deviceName}` });
    return true;
  }, [getRemotePeer, pushToast, recordHistory, sendControlMessage]);

  const clearHistory = useCallback(async () => {
    await clearHistoryDb();
    setHistory([]);
    pushToast({ tone: 'info', message: 'Transfer history cleared.' });
  }, [pushToast]);

  const wipeAllLocalData = useCallback(async () => {
    await clearAllLocalData();
    for (const item of transfersRef.current) if (item.downloadUrl) URL.revokeObjectURL(item.downloadUrl);
    setTransfers([]);
    retryFilesRef.current.clear();
    setHistory([]);
    setRecentDevices([]);
    setSettings(DEFAULT_SETTINGS);
    applyTheme(DEFAULT_SETTINGS.theme);
    pushToast({ tone: 'info', message: 'All local data wiped.' });
  }, [pushToast]);

  const removeTransferItem = useCallback((id: string) => {
    retryFilesRef.current.delete(id);
    setTransfers((prev) => {
      const target = prev.find((t) => t.transferId === id);
      if (target?.downloadUrl) URL.revokeObjectURL(target.downloadUrl);
      return prev.filter((t) => t.transferId !== id);
    });
  }, []);

  const connectedPeer = useMemo(() => (session ? peers.find((p) => p.peerId !== session.peerId) ?? null : null), [peers, session]);
  const activeMethod: TransferMethod = useMemo(
    () => (settings.transferPreference === 'relay-only' ? 'cloud-relay' : webrtcPhase === 'connected' ? 'webrtc-p2p' : 'cloud-relay'),
    [settings.transferPreference, webrtcPhase]
  );
  const incomingPendingCount = useMemo(
    () => transfers.filter((t) => t.direction === 'received' && t.status === 'awaiting-approval').length,
    [transfers]
  );

  return (
    <QuickSyncContext.Provider
      value={{
        settings, updateSettings, rtcConfig, session, peers, connectedPeer, pendingGuest,
        nearbyPeers, nearbyActive, nearbyInvite, startNearbyDiscovery, stopNearbyDiscovery,
        inviteNearbyPeer, acceptNearbyInvite, declineNearbyInvite,
        signalState, webrtcPhase, e2eeReady, connectionStats, activeMethod, stagedFiles, setStagedFiles, transfers, incomingPendingCount, history, recentDevices,
        toasts, dismissToast, pushToast, startHostingSession, joinSession, approveGuest, rejectGuest,
        disconnectSession, sendFiles, sendText, sendLink, acceptIncomingTransfer, rejectIncomingTransfer,
        cancelTransfer, retryTransfer, clearHistory, wipeAllLocalData, removeTransferItem,
      }}
    >
      {children}
    </QuickSyncContext.Provider>
  );
};

export function useQuickSync(): QuickSyncContextValue {
  const ctx = useContext(QuickSyncContext);
  if (!ctx) throw new Error('useQuickSync must be used inside QuickSyncProvider');
  return ctx;
}

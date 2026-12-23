export type DeviceType = 'desktop' | 'mobile' | 'tablet' | 'unknown';
export type TransferMethod = 'webrtc-p2p' | 'cloud-relay';
export type TransferKind = 'file' | 'text' | 'link';
export type TransferDirection = 'sent' | 'received';
export type TransferPreference = 'auto' | 'p2p-only' | 'relay-only';
export type ThemeMode = 'light' | 'dark' | 'system';

export type TransferStatus =
  | 'pending'
  | 'awaiting-approval'
  | 'transferring'
  | 'verifying'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'failed';

export type AnalyticsEventName =
  | 'app_opened'
  | 'pairing_started'
  | 'pairing_completed'
  | 'transfer_started'
  | 'transfer_completed'
  | 'transfer_failed'
  | 'transfer_cancelled'
  | 'cloud_fallback_used'
  | 'session_expired';

// QSYN v1 binary chunk frame constants (46-byte header)
// [0..3]  ASCII "QSYN"
// [4]     version (uint8 = 1)
// [5]     frameType (uint8 = 1)
// [6..41] 36-byte ASCII UUID transferId
// [42..45] uint32BE chunkIndex
export const CHUNK_MAGIC = 'QSYN';
export const PROTOCOL_VERSION = 1;
export const CHUNK_FRAME_TYPE_DATA = 1;
export const CHUNK_HEADER_SIZE = 46;
export const CHUNK_SIZE_BYTES = 64 * 1024;
export const MAX_BUFFERED_AMOUNT = 1024 * 1024;
export const BUFFERED_LOW_THRESHOLD = 256 * 1024;
export const MAX_TEXT_LENGTH = 50_000;
export const MAX_FILENAME_LENGTH = 240;
export const DEFAULT_MAX_FILE_BYTES = 500 * 1024 * 1024;
export const DEFAULT_MAX_RELAY_BYTES = 100 * 1024 * 1024;

export interface PeerInfo {
  peerId: string;
  deviceName: string;
  deviceType: DeviceType;
  role: 'host' | 'guest';
  joinedAt: number;
}

export interface RoomCreateResponse {
  roomId: string;
  pairingCode: string;
  pairingSecret: string;
  sessionToken: string;
  peerId: string;
  expiresAt: number;
}

export interface RoomJoinResponse {
  roomId: string;
  pairingCode: string;
  sessionToken: string;
  peerId: string;
  expiresAt: number;
  status: 'awaiting-approval' | 'paired';
  host?: { deviceName: string; deviceType: DeviceType };
}

export interface RtcConfigResponse {
  iceServers: RTCIceServer[];
  hasTurn: boolean;
  maxRelayFileBytes: number;
  relayTtlSeconds: number;
  sessionTtlSeconds: number;
}

export interface RelayUploadTokenResponse {
  objectId: string;
  uploadUrl: string;
  uploadToken: string;
  expiresAt: number;
  maxBytes: number;
}

export interface RelayDownloadTokenResponse {
  objectId: string;
  downloadUrl: string;
  downloadToken: string;
  expiresAt: number;
}

export interface FileOfferMessage {
  type: 'transfer:offer';
  transferId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  totalChunks: number;
  sha256: string;
  method: TransferMethod;
  senderName: string;
  relay?: {
    objectId: string;
    keyB64: string;
    ivB64: string;
    encryptedSize: number;
  };
}

export interface TransferDecisionMessage {
  type: 'transfer:accept' | 'transfer:reject' | 'transfer:cancel';
  transferId: string;
  reason?: string;
}

export interface TransferCompleteMessage {
  type: 'transfer:complete';
  transferId: string;
  sha256: string;
  totalBytes: number;
  relay?: {
    objectId: string;
    keyB64: string;
    ivB64: string;
    encryptedSize: number;
  };
}

export interface TransferAckMessage {
  type: 'transfer:ack';
  transferId: string;
  verified: boolean;
  receivedBytes: number;
  error?: string;
}

export interface TextShareMessage {
  type: 'text:message';
  transferId: string;
  content: string;
  byteSize: number;
  sha256: string;
  senderName: string;
  sentAt: number;
}

export interface LinkShareMessage {
  type: 'link:message';
  transferId: string;
  url: string;
  title?: string;
  senderName: string;
  sentAt: number;
}

export interface NearbyPeerInfo {
  nearbyId: string;
  deviceName: string;
  deviceType: DeviceType;
  joinedAt: number;
}

export interface ItemAckMessage {
  type: 'item:ack';
  transferId: string;
  verified: boolean;
}

export interface E2eePubKeyMessage {
  type: 'e2ee:pubkey';
  jwk: JsonWebKey;
}

export interface E2eeEnvelopeMessage {
  type: 'e2ee:envelope';
  iv: string;
  ct: string;
}

export type TransferControlMessage =
  | FileOfferMessage
  | TransferDecisionMessage
  | TransferCompleteMessage
  | TransferAckMessage
  | TextShareMessage
  | LinkShareMessage
  | ItemAckMessage
  | E2eePubKeyMessage
  | E2eeEnvelopeMessage;

export type SignalClientMessage =
  | { type: 'room:join'; roomId: string; token: string; deviceName: string; deviceType: DeviceType }
  | { type: 'pairing:approve'; guestPeerId: string }
  | { type: 'pairing:reject'; guestPeerId: string; reason?: string }
  | { type: 'webrtc:offer'; targetPeerId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'webrtc:answer'; targetPeerId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'webrtc:ice'; targetPeerId: string; candidate: RTCIceCandidateInit }
  | { type: 'control:relay'; targetPeerId: string; payload: TransferControlMessage }
  | { type: 'nearby:announce'; deviceName: string; deviceType: DeviceType }
  | { type: 'nearby:leave' }
  | { type: 'nearby:invite'; targetNearbyId: string }
  | { type: 'nearby:respond'; fromNearbyId: string; accept: boolean; roomId?: string; pairingSecret?: string }
  | { type: 'room:leave' }
  | { type: 'ping' };

export type SignalServerMessage =
  | {
      type: 'room:joined';
      roomId: string;
      pairingCode: string;
      peerId: string;
      role: 'host' | 'guest';
      status: 'waiting' | 'awaiting-approval' | 'paired';
      expiresAt: number;
      peers: PeerInfo[];
    }
  | { type: 'pairing:request'; guest: PeerInfo }
  | { type: 'pairing:approved'; peers: PeerInfo[] }
  | { type: 'pairing:rejected'; reason?: string }
  | { type: 'peer:joined'; peer: PeerInfo; peers: PeerInfo[] }
  | { type: 'peer:left'; peerId: string; peers: PeerInfo[] }
  | { type: 'webrtc:offer'; fromPeerId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'webrtc:answer'; fromPeerId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'webrtc:ice'; fromPeerId: string; candidate: RTCIceCandidateInit }
  | { type: 'control:relay'; fromPeerId: string; payload: TransferControlMessage }
  | { type: 'nearby:self'; nearbyId: string; peers: NearbyPeerInfo[] }
  | { type: 'nearby:peers'; peers: NearbyPeerInfo[] }
  | { type: 'nearby:request'; from: NearbyPeerInfo }
  | { type: 'nearby:accepted'; by: NearbyPeerInfo; roomId: string; pairingSecret: string }
  | { type: 'nearby:declined'; by: NearbyPeerInfo }
  | { type: 'room:expired' }
  | { type: 'error'; code: string; message: string }
  | { type: 'pong'; ts: number };

export interface HistoryRecord {
  id: string;
  fileName: string;
  kind: TransferKind;
  direction: TransferDirection;
  timestamp: number;
  sizeBytes: number;
  mimeType: string;
  status: TransferStatus;
  method: TransferMethod;
  peerName: string;
  integrityVerified?: boolean;
  durationMs?: number;
}

export interface RecentDeviceRecord {
  id: string;
  deviceName: string;
  deviceType: DeviceType;
  lastConnectedAt: number;
  lastMethod: TransferMethod;
}

export interface UserSettings {
  theme: ThemeMode;
  deviceName: string;
  transferPreference: TransferPreference;
  autoDeleteMinutes: number;
  notificationsEnabled: boolean;
  autoAcceptSmallText: boolean;
}

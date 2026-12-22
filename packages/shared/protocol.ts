export type DeviceType = 'desktop' | 'mobile' | 'tablet' | 'unknown';
export type TransferMethod = 'webrtc-p2p' | 'cloud-relay';
export type TransferKind = 'file' | 'text' | 'link';
export type TransferDirection = 'sent' | 'received';
export type TransferStatus =
  | 'pending'
  | 'awaiting-approval'
  | 'transferring'
  | 'verifying'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'failed';

export type TransferPreference = 'auto' | 'p2p-only' | 'relay-only';
export type ThemeMode = 'light' | 'dark' | 'system';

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
  host?: {
    deviceName: string;
    deviceType: DeviceType;
  };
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

// Binary framing protocol for RTCDataChannel chunks (46-byte header):
// [4 bytes ASCII magic "QSYN"][1 byte version=1][1 byte type=1][36 bytes ASCII UUID transferId][4 bytes chunkIndex uint32BE][payload...]
export const CHUNK_MAGIC = 'QSYN';
export const PROTOCOL_VERSION = 1;
export const CHUNK_FRAME_TYPE_DATA = 1;
export const CHUNK_HEADER_SIZE = 46;
export const CHUNK_SIZE_BYTES = 64 * 1024; // 64 KB
export const MAX_BUFFERED_AMOUNT = 1024 * 1024; // 1 MB bounded buffer
export const BUFFERED_LOW_THRESHOLD = 256 * 1024; // 256 KB
export const MAX_TEXT_LENGTH = 50_000;
export const MAX_FILENAME_LENGTH = 240;
export const DEFAULT_MAX_FILE_BYTES = 500 * 1024 * 1024; // 500 MB soft cap for direct P2P warning
export const DEFAULT_MAX_RELAY_BYTES = 100 * 1024 * 1024; // 100 MB relay cap

export interface FileOfferMessage {
  type: 'transfer:offer';
  transferId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  totalChunks: number;
  sha256: string;
  method: TransferMethod;
  /** Optional relay object metadata when sent via encrypted cloud relay */
  relay?: {
    objectId: string;
    /** Base64 JWK raw AES-256-GCM key shared over authenticated peer channel */
    keyB64: string;
    /** Base64 12-byte IV used to encrypt the relay payload */
    ivB64: string;
    encryptedSize: number;
  };
  senderName: string;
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

export interface RelaySwitchMessage {
  type: 'transfer:relay-switch';
  transferId: string;
  reason: string;
}

export type TransferControlMessage =
  | FileOfferMessage
  | TransferDecisionMessage
  | TransferCompleteMessage
  | TransferAckMessage
  | TextShareMessage
  | LinkShareMessage
  | RelaySwitchMessage;

// WebSocket signalling protocol messages
export type SignalClientMessage =
  | {
      type: 'room:join';
      roomId: string;
      token: string;
      deviceName: string;
      deviceType: DeviceType;
    }
  | {
      type: 'pairing:approve';
      guestPeerId: string;
    }
  | {
      type: 'pairing:reject';
      guestPeerId: string;
      reason?: string;
    }
  | {
      type: 'webrtc:offer';
      targetPeerId: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: 'webrtc:answer';
      targetPeerId: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: 'webrtc:ice';
      targetPeerId: string;
      candidate: RTCIceCandidateInit;
    }
  | {
      type: 'control:relay';
      targetPeerId: string;
      payload: TransferControlMessage;
    }
  | {
      type: 'room:leave';
    }
  | {
      type: 'ping';
    };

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
  | {
      type: 'pairing:request';
      guest: PeerInfo;
    }
  | {
      type: 'pairing:approved';
      peers: PeerInfo[];
    }
  | {
      type: 'pairing:rejected';
      reason?: string;
    }
  | {
      type: 'peer:joined';
      peer: PeerInfo;
      peers: PeerInfo[];
    }
  | {
      type: 'peer:left';
      peerId: string;
      peers: PeerInfo[];
    }
  | {
      type: 'webrtc:offer';
      fromPeerId: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: 'webrtc:answer';
      fromPeerId: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: 'webrtc:ice';
      fromPeerId: string;
      candidate: RTCIceCandidateInit;
    }
  | {
      type: 'control:relay';
      fromPeerId: string;
      payload: TransferControlMessage;
    }
  | {
      type: 'room:expired';
    }
  | {
      type: 'error';
      code: string;
      message: string;
    }
  | {
      type: 'pong';
      ts: number;
    };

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

export type ErrorCode =
  | 'PAIRING_FAILED'
  | 'SESSION_EXPIRED'
  | 'CONNECTION_FAILED'
  | 'WEBRTC_FAILED'
  | 'TRANSFER_FAILED'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FILE'
  | 'UPLOAD_FAILED'
  | 'DOWNLOAD_FAILED'
  | 'INTEGRITY_FAILED'
  | 'NETWORK_INTERRUPTED'
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED';

export interface AppErrorPayload {
  code: ErrorCode;
  message: string;
  recovery?: string;
}

export class QuickSyncError extends Error {
  public readonly code: ErrorCode;
  public readonly recovery?: string;
  public readonly statusCode: number;

  constructor(code: ErrorCode, message: string, options?: { recovery?: string; statusCode?: number }) {
    super(message);
    this.name = 'QuickSyncError';
    this.code = code;
    this.recovery = options?.recovery;
    this.statusCode = options?.statusCode ?? defaultStatusForError(code);
  }

  toJSON(): AppErrorPayload {
    return {
      code: this.code,
      message: this.message,
      ...(this.recovery ? { recovery: this.recovery } : {}),
    };
  }
}

export function defaultStatusForError(code: ErrorCode): number {
  switch (code) {
    case 'UNAUTHORIZED':
      return 401;
    case 'SESSION_EXPIRED':
      return 410;
    case 'RATE_LIMITED':
      return 429;
    case 'FILE_TOO_LARGE':
      return 413;
    case 'UNSUPPORTED_FILE':
      return 415;
    case 'PAIRING_FAILED':
    case 'INTEGRITY_FAILED':
      return 400;
    default:
      return 500;
  }
}

export function friendlyErrorMessage(code: ErrorCode): { message: string; recovery: string } {
  const map: Record<ErrorCode, { message: string; recovery: string }> = {
    PAIRING_FAILED: {
      message: 'Could not pair with that device.',
      recovery: 'Check the 6-character code or scan a fresh QR code from the host.',
    },
    SESSION_EXPIRED: {
      message: 'This pairing session has expired.',
      recovery: 'Start a new session to generate a fresh code and QR.',
    },
    CONNECTION_FAILED: {
      message: 'Unable to reach the signalling server.',
      recovery: 'Check your network connection and retry.',
    },
    WEBRTC_FAILED: {
      message: 'Direct peer-to-peer connection unavailable.',
      recovery: 'Switch to encrypted cloud relay or verify both devices allow local traffic.',
    },
    TRANSFER_FAILED: {
      message: 'The transfer did not finish.',
      recovery: 'Keep both tabs open and retry sending.',
    },
    FILE_TOO_LARGE: {
      message: 'File exceeds the configured size limit.',
      recovery: 'Use direct P2P on the same network or choose a smaller file.',
    },
    UNSUPPORTED_FILE: {
      message: 'This file or input format is not permitted.',
      recovery: 'Select a valid non-empty file or allowed input.',
    },
    UPLOAD_FAILED: {
      message: 'Encrypted relay upload failed.',
      recovery: 'Verify connectivity and retry the upload.',
    },
    DOWNLOAD_FAILED: {
      message: 'Could not download the encrypted relay object.',
      recovery: 'The blob may have expired or already been retrieved.',
    },
    INTEGRITY_FAILED: {
      message: 'SHA-256 integrity verification failed.',
      recovery: 'The received payload did not match its fingerprint. Ask the sender to retry.',
    },
    NETWORK_INTERRUPTED: {
      message: 'Network connection interrupted.',
      recovery: 'Wait for connectivity to return and retry.',
    },
    UNAUTHORIZED: {
      message: 'Session or relay authorization is invalid.',
      recovery: 'Re-pair the devices for a fresh session token.',
    },
    RATE_LIMITED: {
      message: 'Too many requests in a short window.',
      recovery: 'Wait a few seconds and try again.',
    },
  };
  return map[code];
}

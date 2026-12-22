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
    case 'UPLOAD_FAILED':
    case 'DOWNLOAD_FAILED':
    case 'CONNECTION_FAILED':
    case 'WEBRTC_FAILED':
    case 'TRANSFER_FAILED':
    case 'NETWORK_INTERRUPTED':
    default:
      return 500;
  }
}

export function friendlyErrorMessage(code: ErrorCode): { message: string; recovery: string } {
  switch (code) {
    case 'PAIRING_FAILED':
      return {
        message: 'Could not pair with that device.',
        recovery: 'Verify the 6-character code or scan a fresh QR code from the other device.',
      };
    case 'SESSION_EXPIRED':
      return {
        message: 'This pairing session has expired.',
        recovery: 'Refresh the pairing screen to generate a new secure code and QR.',
      };
    case 'CONNECTION_FAILED':
      return {
        message: 'Unable to reach the signalling server.',
        recovery: 'Check your internet connection and retry.',
      };
    case 'WEBRTC_FAILED':
      return {
        message: 'Direct peer-to-peer connection could not be established.',
        recovery: 'Switch to encrypted cloud relay or verify both devices allow local network traffic.',
      };
    case 'TRANSFER_FAILED':
      return {
        message: 'The transfer did not finish.',
        recovery: 'Keep both tabs open and try sending the item again.',
      };
    case 'FILE_TOO_LARGE':
      return {
        message: 'This file exceeds the configured relay size limit.',
        recovery: 'Use a direct peer-to-peer connection on the same network or choose a smaller file.',
      };
    case 'UNSUPPORTED_FILE':
      return {
        message: 'This file or input format is not permitted.',
        recovery: 'Check the file type and try another item.',
      };
    case 'UPLOAD_FAILED':
      return {
        message: 'Encrypted upload to the temporary relay failed.',
        recovery: 'Check your connection and retry the upload.',
      };
    case 'DOWNLOAD_FAILED':
      return {
        message: 'Could not download the encrypted relay object.',
        recovery: 'The object may have expired or already been retrieved. Ask the sender to resend.',
      };
    case 'INTEGRITY_FAILED':
      return {
        message: 'File integrity verification failed.',
        recovery: 'The received data did not match its SHA-256 fingerprint. Please retry the transfer.',
      };
    case 'NETWORK_INTERRUPTED':
      return {
        message: 'The network connection was interrupted.',
        recovery: 'Wait for your connection to return, then retry.',
      };
    case 'UNAUTHORIZED':
      return {
        message: 'Authorization for this session or file is invalid.',
        recovery: 'Re-pair the devices to issue a fresh short-lived session credential.',
      };
    case 'RATE_LIMITED':
      return {
        message: 'Too many requests in a short period.',
        recovery: 'Wait a few seconds before trying again.',
      };
  }
}

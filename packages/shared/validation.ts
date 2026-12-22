import {
  DEFAULT_MAX_RELAY_BYTES,
  MAX_FILENAME_LENGTH,
  MAX_TEXT_LENGTH,
  type AnalyticsEventName,
  type DeviceType,
} from './protocol.ts';

const PAIRING_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PAIRING_CODE_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const WINDOWS_RESERVED_NAME_REGEX = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export function normalizePairingCode(input: string): string {
  if (typeof input !== 'string') return '';
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function isValidPairingCode(input: string): boolean {
  return PAIRING_CODE_REGEX.test(normalizePairingCode(input));
}

export function generateRandomPairingCode(randomBytes: (len: number) => Uint8Array): string {
  const bytes = randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += PAIRING_CODE_ALPHABET[bytes[i] % PAIRING_CODE_ALPHABET.length];
  }
  return out;
}

export function sanitizeFileName(rawName: string): string {
  if (typeof rawName !== 'string') {
    return 'unnamed-file';
  }
  const base = rawName
    // Strip path components both POSIX and Windows
    .replace(/^.*[\\/]/, '')
    // Remove control characters and reserved filesystem chars
    .replace(/[\u0000-\u001f\u007f<>:"|?*\\]/g, '_')
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '')
    .trim();

  if (!base) {
    return 'unnamed-file';
  }

  const safeBase = WINDOWS_RESERVED_NAME_REGEX.test(base) ? `_${base}` : base;

  if (safeBase.length <= MAX_FILENAME_LENGTH) {
    return safeBase;
  }

  const lastDot = safeBase.lastIndexOf('.');
  if (lastDot > 0 && safeBase.length - lastDot <= 12) {
    const ext = safeBase.slice(lastDot);
    return safeBase.slice(0, MAX_FILENAME_LENGTH - ext.length) + ext;
  }
  return safeBase.slice(0, MAX_FILENAME_LENGTH);
}

export function sanitizeMimeType(rawMime: string | undefined): string {
  if (!rawMime || typeof rawMime !== 'string') {
    return 'application/octet-stream';
  }
  const clean = rawMime.split(';')[0].trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(clean)) {
    return 'application/octet-stream';
  }
  // Never mark untrusted executable HTML/SVG as safe inline display MIME
  return clean;
}

export function isSafePreviewMime(mimeType: string): boolean {
  return (
    mimeType === 'image/png' ||
    mimeType === 'image/jpeg' ||
    mimeType === 'image/webp' ||
    mimeType === 'image/gif' ||
    mimeType === 'text/plain'
  );
}

export function sanitizeDeviceName(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 40);
  return cleaned || 'Unnamed Device';
}

export function validateDeviceType(raw: unknown): DeviceType {
  if (raw === 'desktop' || raw === 'mobile' || raw === 'tablet') {
    return raw;
  }
  return 'unknown';
}

export function validateShareUrl(rawUrl: string): { valid: boolean; normalized?: string; hostname?: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a URL to share.' };
  }
  if (trimmed.length > 2048) {
    return { valid: false, error: 'URL exceeds the 2,048 character limit.' };
  }
  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, error: 'Only http:// and https:// links are allowed.' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, error: 'Links with embedded credentials are not allowed.' };
    }
    const host = parsed.hostname;
    const isLocal = host === 'localhost' || host === '[::1]';
    const hasValidDomain = host.includes('.') && !host.startsWith('.') && !host.endsWith('.') && !host.includes('..');
    if (!host || (!hasValidDomain && !isLocal)) {
      return { valid: false, error: 'Enter a valid domain name.' };
    }
    return { valid: true, normalized: parsed.toString(), hostname: parsed.hostname };
  } catch {
    return { valid: false, error: 'Enter a valid URL.' };
  }
}

export function validateShareText(rawText: string): { valid: boolean; byteSize: number; error?: string } {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { valid: false, byteSize: 0, error: 'Enter some text to send.' };
  }
  if (rawText.length > MAX_TEXT_LENGTH) {
    return {
      valid: false,
      byteSize: new TextEncoder().encode(rawText).byteLength,
      error: `Text exceeds ${MAX_TEXT_LENGTH.toLocaleString()} characters.`,
    };
  }
  return { valid: true, byteSize: new TextEncoder().encode(rawText).byteLength };
}

export function validateFileSize(sizeBytes: number, maxBytes = DEFAULT_MAX_RELAY_BYTES): { valid: boolean; error?: string } {
  if (!Number.isInteger(sizeBytes) || sizeBytes < 0) {
    return { valid: false, error: 'Invalid file size.' };
  }
  if (sizeBytes === 0) {
    return { valid: false, error: 'Empty files cannot be transferred.' };
  }
  if (sizeBytes > maxBytes) {
    return {
      valid: false,
      error: `File exceeds the ${formatBytes(maxBytes)} limit.`,
    };
  }
  return { valid: true };
}

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function isValidAnalyticsEvent(value: unknown): value is AnalyticsEventName {
  const allowed: AnalyticsEventName[] = [
    'app_opened',
    'pairing_started',
    'pairing_completed',
    'transfer_started',
    'transfer_completed',
    'transfer_failed',
    'transfer_cancelled',
    'cloud_fallback_used',
    'session_expired',
  ];
  return typeof value === 'string' && allowed.includes(value as AnalyticsEventName);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, i);
  return `${value >= 100 || i === 0 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${units[i]}`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0s';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

export function formatCountdown(remainingMs: number): string {
  const clamped = Math.max(0, Math.ceil(remainingMs / 1000));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

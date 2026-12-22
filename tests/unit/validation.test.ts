import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatCountdown,
  isValidAnalyticsEvent,
  isValidPairingCode,
  normalizePairingCode,
  sanitizeDeviceName,
  sanitizeFileName,
  sanitizeMimeType,
  validateFileSize,
  validateShareText,
  validateShareUrl,
} from '../../packages/shared/validation.ts';

describe('Pairing code validation', () => {
  it('normalizes lowercase and punctuation', () => {
    expect(normalizePairingCode('ab-c 234')).toBe('ABC234');
  });

  it('rejects ambiguous characters (0, O, 1, I) and wrong length', () => {
    expect(isValidPairingCode('ABC234')).toBe(true);
    expect(isValidPairingCode('AB01OI')).toBe(false);
    expect(isValidPairingCode('ABC')).toBe(false);
  });
});

describe('Filename & MIME sanitization', () => {
  it('strips path traversal sequences and reserved characters', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\Windows\\System32\\evil?.exe')).toBe('evil_.exe');
    expect(sanitizeFileName('.hidden')).toBe('hidden');
    expect(sanitizeFileName('CON.txt')).toBe('_CON.txt');
    expect(sanitizeFileName('report.pdf. ')).toBe('report.pdf');
    expect(sanitizeFileName('')).toBe('unnamed-file');
  });

  it('sanitizes malformed MIME types safely', () => {
    expect(sanitizeMimeType('image/png; charset=utf-8')).toBe('image/png');
    expect(sanitizeMimeType('invalid<>mime')).toBe('application/octet-stream');
    expect(sanitizeMimeType(undefined)).toBe('application/octet-stream');
  });

  it('sanitizes device names', () => {
    expect(sanitizeDeviceName('<script>alert(1)</script>')).toBe('scriptalert(1)/script');
    expect(sanitizeDeviceName('   ')).toBe('Unnamed Device');
  });
});

describe('URL & Text validation', () => {
  it('accepts valid https and http URLs and blocks dangerous schemes', () => {
    expect(validateShareUrl('https://example.com/doc').valid).toBe(true);
    expect(validateShareUrl('example.com').normalized).toBe('https://example.com/');
    expect(validateShareUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateShareUrl('data:text/html,<script>alert(1)</script>').valid).toBe(false);
    expect(validateShareUrl('ftp://example.com').valid).toBe(false);
    expect(validateShareUrl('https://user:pass@example.com').valid).toBe(false);
    expect(validateShareUrl('https://.example.com').valid).toBe(false);
    expect(validateShareUrl('https://example.').valid).toBe(false);
    expect(validateShareUrl('http://[::1]:3000/').valid).toBe(true);
  });

  it('enforces text limits', () => {
    expect(validateShareText('').valid).toBe(false);
    expect(validateShareText('hello world').valid).toBe(true);
    expect(validateShareText('x'.repeat(50_001)).valid).toBe(false);
  });
});

describe('File size, analytics & formatting helpers', () => {
  it('rejects empty and oversized files', () => {
    expect(validateFileSize(0).valid).toBe(false);
    expect(validateFileSize(10.5).valid).toBe(false);
    expect(validateFileSize(1024, 2048).valid).toBe(true);
    expect(validateFileSize(4096, 2048).valid).toBe(false);
  });

  it('allows only known aggregate analytics events', () => {
    expect(isValidAnalyticsEvent('pairing_completed')).toBe(true);
    expect(isValidAnalyticsEvent('arbitrary_user_content')).toBe(false);
  });

  it('formats bytes and countdowns accurately', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.00 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.00 MB');
    expect(formatCountdown(65_000)).toBe('1:05');
    expect(formatCountdown(0)).toBe('0:00');
  });
});

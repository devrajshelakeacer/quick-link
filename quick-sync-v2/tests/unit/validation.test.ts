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

describe('Shared validation (SRS FR-8.1, FR-8.5, FR-8.6)', () => {
  it('normalizes and validates pairing codes', () => {
    expect(normalizePairingCode('ab-c 234')).toBe('ABC234');
    expect(isValidPairingCode('ABC234')).toBe(true);
    expect(isValidPairingCode('AB01OI')).toBe(false);
    expect(isValidPairingCode('AB')).toBe(false);
  });

  it('sanitizes filenames, MIME types, and device names', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\Temp\\CON.txt')).toBe('_CON.txt');
    expect(sanitizeFileName('report.pdf. ')).toBe('report.pdf');
    expect(sanitizeFileName('')).toBe('unnamed-file');
    expect(sanitizeMimeType('image/png; charset=utf-8')).toBe('image/png');
    expect(sanitizeMimeType('bad<>mime')).toBe('application/octet-stream');
    expect(sanitizeDeviceName('<script>x</script>')).toBe('scriptx/script');
  });

  it('validates safe URLs and rejects dangerous schemes or credentials', () => {
    expect(validateShareUrl('https://example.com').valid).toBe(true);
    expect(validateShareUrl('example.com').normalized).toBe('https://example.com/');
    expect(validateShareUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateShareUrl('data:text/html,hi').valid).toBe(false);
    expect(validateShareUrl('https://user:pass@example.com').valid).toBe(false);
    expect(validateShareUrl('https://.bad.com').valid).toBe(false);
    expect(validateShareUrl('http://[::1]:3000/').valid).toBe(true);
  });

  it('enforces text, file size, analytics event, and formatting rules', () => {
    expect(validateShareText('').valid).toBe(false);
    expect(validateShareText('hello').valid).toBe(true);
    expect(validateShareText('x'.repeat(50_001)).valid).toBe(false);
    expect(validateFileSize(0).valid).toBe(false);
    expect(validateFileSize(12.5).valid).toBe(false);
    expect(validateFileSize(1024, 2048).valid).toBe(true);
    expect(validateFileSize(4096, 2048).valid).toBe(false);
    expect(isValidAnalyticsEvent('pairing_completed')).toBe(true);
    expect(isValidAnalyticsEvent('unknown_event')).toBe(false);
    expect(formatBytes(1024)).toBe('1.00 KB');
    expect(formatCountdown(65_000)).toBe('1:05');
  });
});

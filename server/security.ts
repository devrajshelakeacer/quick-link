import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

export function getRelaySigningSecret(): string {
  const configured = process.env.RELAY_SIGNING_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function randomToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function randomBytesUint8(len: number): Uint8Array {
  return new Uint8Array(crypto.randomBytes(len));
}

export function signRelayToken(payload: {
  objectId: string;
  roomId: string;
  action: 'upload' | 'download';
  exp: number;
  maxBytes?: number;
}): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getRelaySigningSecret())
    .update(body, 'utf8')
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifyRelayToken(
  token: string
): { objectId: string; roomId: string; action: 'upload' | 'download'; exp: number; maxBytes?: number } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getRelaySigningSecret())
    .update(body, 'utf8')
    .digest('base64url');
  if (!constantTimeEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (
      typeof parsed?.objectId !== 'string' ||
      typeof parsed?.roomId !== 'string' ||
      (parsed?.action !== 'upload' && parsed?.action !== 'download') ||
      typeof parsed?.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly maxBuckets = 10_000
  ) {}

  allow(key: string): boolean {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const list = this.buckets.get(key) ?? [];
    const recent = list.filter((ts) => ts > cutoff);
    if (recent.length >= this.maxRequests) {
      this.buckets.set(key, recent);
      return false;
    }
    if (!this.buckets.has(key) && this.buckets.size >= this.maxBuckets) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey !== undefined) this.buckets.delete(oldestKey);
    }
    recent.push(now);
    this.buckets.set(key, recent);
    return true;
  }

  cleanup(): void {
    const cutoff = Date.now() - this.windowMs;
    for (const [key, list] of this.buckets.entries()) {
      const recent = list.filter((ts) => ts > cutoff);
      if (recent.length === 0) {
        this.buckets.delete(key);
      } else {
        this.buckets.set(key, recent);
      }
    }
  }
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

export function parseAllowedOrigins(): string[] {
  const raw = process.env.ALLOWED_ORIGINS?.trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

export function isAllowedOrigin(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin) return true; // Same-origin non-CORS or native requests
  try {
    const parsedOrigin = new URL(origin);
    if (hostHeader && parsedOrigin.host.toLowerCase() === hostHeader.toLowerCase()) {
      return true;
    }
    const allowed = parseAllowedOrigins();
    if (allowed.includes(origin)) return true;
    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      try {
        if (new URL(appUrl).origin === parsedOrigin.origin) return true;
      } catch {
        // ignore invalid APP_URL
      }
    }
    // Allow localhost in development
    if (
      process.env.NODE_ENV !== 'production' &&
      (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  // Production CSP stays compatible with Vite dev/inline theme boot script and WebSockets
  if (process.env.NODE_ENV === 'production') {
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob:",
        "connect-src 'self' ws: wss: https:",
        "frame-ancestors 'self' https://aistudio.google.com https://*.google.com",
        "base-uri 'self'",
        "form-action 'self'",
      ].join('; ')
    );
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

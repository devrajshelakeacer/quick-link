import type { AnalyticsEventName, ErrorCode } from '../packages/shared/index.ts';

interface AggregateMetrics {
  startedAt: number;
  events: Record<AnalyticsEventName, number>;
  failuresByCode: Partial<Record<ErrorCode, number>>;
  totalCompletedBytes: number;
  totalCompletedDurationMs: number;
  p2pCompleted: number;
  relayCompleted: number;
}

const initialEvents = (): Record<AnalyticsEventName, number> => ({
  app_opened: 0,
  pairing_started: 0,
  pairing_completed: 0,
  transfer_started: 0,
  transfer_completed: 0,
  transfer_failed: 0,
  transfer_cancelled: 0,
  cloud_fallback_used: 0,
  session_expired: 0,
});

export class AggregateAnalyticsStore {
  private metrics: AggregateMetrics = {
    startedAt: Date.now(),
    events: initialEvents(),
    failuresByCode: {},
    totalCompletedBytes: 0,
    totalCompletedDurationMs: 0,
    p2pCompleted: 0,
    relayCompleted: 0,
  };

  record(
    event: AnalyticsEventName,
    meta?: {
      method?: 'webrtc-p2p' | 'cloud-relay';
      sizeBytes?: number;
      durationMs?: number;
      errorCode?: ErrorCode;
    }
  ): void {
    this.metrics.events[event] = (this.metrics.events[event] ?? 0) + 1;

    if (event === 'transfer_completed') {
      if (meta?.method === 'webrtc-p2p') this.metrics.p2pCompleted += 1;
      if (meta?.method === 'cloud-relay') this.metrics.relayCompleted += 1;
      if (typeof meta?.sizeBytes === 'number' && meta.sizeBytes > 0 && Number.isFinite(meta.sizeBytes)) {
        this.metrics.totalCompletedBytes += Math.min(meta.sizeBytes, 5 * 1024 * 1024 * 1024);
      }
      if (typeof meta?.durationMs === 'number' && meta.durationMs >= 0 && Number.isFinite(meta.durationMs)) {
        this.metrics.totalCompletedDurationMs += Math.min(meta.durationMs, 3600 * 1000);
      }
    }

    if (event === 'transfer_failed' && meta?.errorCode) {
      this.metrics.failuresByCode[meta.errorCode] = (this.metrics.failuresByCode[meta.errorCode] ?? 0) + 1;
    }
  }

  getSummary() {
    const e = this.metrics.events;
    const pairingSuccessRate = e.pairing_started > 0 ? e.pairing_completed / e.pairing_started : 0;
    const transferSuccessRate = e.transfer_started > 0 ? e.transfer_completed / e.transfer_started : 0;
    const avgFileSizeBytes =
      e.transfer_completed > 0 ? Math.round(this.metrics.totalCompletedBytes / e.transfer_completed) : 0;
    const avgDurationMs =
      e.transfer_completed > 0 ? Math.round(this.metrics.totalCompletedDurationMs / e.transfer_completed) : 0;

    return {
      uptimeSeconds: Math.floor((Date.now() - this.metrics.startedAt) / 1000),
      events: { ...e },
      rates: {
        pairingSuccessRate: Number(pairingSuccessRate.toFixed(4)),
        transferSuccessRate: Number(transferSuccessRate.toFixed(4)),
      },
      averages: {
        fileSizeBytes: avgFileSizeBytes,
        durationMs: avgDurationMs,
      },
      transportSplit: {
        webrtcP2P: this.metrics.p2pCompleted,
        cloudRelay: this.metrics.relayCompleted,
      },
      failuresByCode: { ...this.metrics.failuresByCode },
    };
  }
}

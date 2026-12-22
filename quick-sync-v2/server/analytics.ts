import type { AnalyticsEventName, ErrorCode } from '../packages/shared/index.ts';

export class AggregateAnalyticsStore {
  private readonly startedAt = Date.now();
  private events: Record<AnalyticsEventName, number> = {
    app_opened: 0,
    pairing_started: 0,
    pairing_completed: 0,
    transfer_started: 0,
    transfer_completed: 0,
    transfer_failed: 0,
    transfer_cancelled: 0,
    cloud_fallback_used: 0,
    session_expired: 0,
  };
  private failuresByCode: Partial<Record<ErrorCode, number>> = {};
  private totalCompletedBytes = 0;
  private totalCompletedDurationMs = 0;
  private p2pCompleted = 0;
  private relayCompleted = 0;

  record(
    event: AnalyticsEventName,
    meta?: { method?: 'webrtc-p2p' | 'cloud-relay'; sizeBytes?: number; durationMs?: number; errorCode?: ErrorCode }
  ): void {
    this.events[event] = (this.events[event] ?? 0) + 1;
    if (event === 'transfer_completed') {
      if (meta?.method === 'webrtc-p2p') this.p2pCompleted += 1;
      if (meta?.method === 'cloud-relay') this.relayCompleted += 1;
      if (typeof meta?.sizeBytes === 'number' && Number.isFinite(meta.sizeBytes) && meta.sizeBytes > 0) {
        this.totalCompletedBytes += Math.min(meta.sizeBytes, 5 * 1024 * 1024 * 1024);
      }
      if (typeof meta?.durationMs === 'number' && Number.isFinite(meta.durationMs) && meta.durationMs >= 0) {
        this.totalCompletedDurationMs += Math.min(meta.durationMs, 3600 * 1000);
      }
    }
    if (event === 'transfer_failed' && meta?.errorCode) {
      this.failuresByCode[meta.errorCode] = (this.failuresByCode[meta.errorCode] ?? 0) + 1;
    }
  }

  getSummary() {
    const e = this.events;
    return {
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      events: { ...e },
      rates: {
        pairingSuccessRate: e.pairing_started > 0 ? Number((e.pairing_completed / e.pairing_started).toFixed(4)) : 0,
        transferSuccessRate: e.transfer_started > 0 ? Number((e.transfer_completed / e.transfer_started).toFixed(4)) : 0,
      },
      averages: {
        fileSizeBytes: e.transfer_completed > 0 ? Math.round(this.totalCompletedBytes / e.transfer_completed) : 0,
        durationMs: e.transfer_completed > 0 ? Math.round(this.totalCompletedDurationMs / e.transfer_completed) : 0,
      },
      transportSplit: { webrtcP2P: this.p2pCompleted, cloudRelay: this.relayCompleted },
      failuresByCode: { ...this.failuresByCode },
    };
  }
}

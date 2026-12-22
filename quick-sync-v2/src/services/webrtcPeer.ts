import {
  BUFFERED_LOW_THRESHOLD,
  MAX_BUFFERED_AMOUNT,
  type TransferControlMessage,
} from '../../packages/shared/index.ts';
import { decodeChunkFrame, encodeChunkFrame, type DecodedChunkFrame } from './framing.ts';

export type PeerConnectionPhase = 'idle' | 'connecting' | 'connected' | 'fallback-ready' | 'failed' | 'closed';

export interface ConnectionStats {
  rttMs: number | null;
  candidateType: string | null;
  bytesSent: number;
  bytesReceived: number;
}

interface WebRtcPeerOptions {
  iceServers: RTCIceServer[];
  onSignalOffer: (sdp: RTCSessionDescriptionInit) => void;
  onSignalAnswer: (sdp: RTCSessionDescriptionInit) => void;
  onSignalIce: (candidate: RTCIceCandidateInit) => void;
  onControlMessage: (msg: TransferControlMessage) => void;
  onChunkFrame: (frame: DecodedChunkFrame) => void;
  onPhaseChange: (phase: PeerConnectionPhase) => void;
}

export class WebRtcPeerManager {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private connectTimeout: number | null = null;
  private phase: PeerConnectionPhase = 'idle';

  constructor(private readonly options: WebRtcPeerOptions) {}

  get isChannelOpen(): boolean {
    return this.dc?.readyState === 'open';
  }

  private setPhase(next: PeerConnectionPhase) {
    if (this.phase === next) return;
    this.phase = next;
    this.options.onPhaseChange(next);
  }

  private clearTimeout() {
    if (this.connectTimeout !== null) {
      window.clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
  }

  private createPeerConnection(): RTCPeerConnection {
    this.close();
    const pc = new RTCPeerConnection({ iceServers: this.options.iceServers, iceCandidatePoolSize: 4 });
    this.pc = pc;
    this.setPhase('connecting');

    this.connectTimeout = window.setTimeout(() => {
      if (!this.isChannelOpen && this.phase === 'connecting') this.setPhase('fallback-ready');
    }, 12_000);

    pc.onicecandidate = (e) => {
      if (e.candidate) this.options.onSignalIce(e.candidate.toJSON());
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        this.clearTimeout();
        if (this.dc?.readyState === 'open') this.setPhase('connected');
      } else if (pc.connectionState === 'failed') {
        this.clearTimeout();
        this.setPhase('fallback-ready');
      } else if (pc.connectionState === 'closed') {
        this.clearTimeout();
        this.setPhase('closed');
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        this.clearTimeout();
        this.setPhase('fallback-ready');
      }
    };
    pc.ondatachannel = (e) => this.attachDataChannel(e.channel);
    return pc;
  }

  private attachDataChannel(channel: RTCDataChannel) {
    this.dc = channel;
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = BUFFERED_LOW_THRESHOLD;

    channel.onopen = () => {
      this.clearTimeout();
      this.setPhase('connected');
    };
    channel.onclose = () => {
      if (this.phase === 'connected') this.setPhase('closed');
    };
    channel.onerror = () => {
      if (this.phase !== 'closed') this.setPhase('fallback-ready');
    };
    channel.onmessage = (event) => {
      if (typeof event.data === 'string') {
        try {
          const parsed = JSON.parse(event.data) as TransferControlMessage;
          if (parsed && typeof parsed.type === 'string') this.options.onControlMessage(parsed);
        } catch {
          // ignore
        }
      } else if (event.data instanceof ArrayBuffer) {
        const frame = decodeChunkFrame(event.data);
        if (frame) this.options.onChunkFrame(frame);
      }
    };
  }

  async initiateOffer(): Promise<void> {
    const pc = this.createPeerConnection();
    this.attachDataChannel(pc.createDataChannel('quicksync-v1', { ordered: true }));
    await pc.setLocalDescription(await pc.createOffer());
    if (pc.localDescription) this.options.onSignalOffer(pc.localDescription.toJSON());
  }

  async handleRemoteOffer(sdp: RTCSessionDescriptionInit): Promise<void> {
    const pc = this.createPeerConnection();
    await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    await this.flushCandidates();
    await pc.setLocalDescription(await pc.createAnswer());
    if (pc.localDescription) this.options.onSignalAnswer(pc.localDescription.toJSON());
  }

  async handleRemoteAnswer(sdp: RTCSessionDescriptionInit): Promise<void> {
    if (!this.pc) return;
    await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    await this.flushCandidates();
  }

  async handleRemoteIce(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.pc || !this.pc.remoteDescription) {
      this.pendingCandidates.push(candidate);
      return;
    }
    await this.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
  }

  private async flushCandidates() {
    if (!this.pc) return;
    const queued = this.pendingCandidates;
    this.pendingCandidates = [];
    for (const c of queued) {
      await this.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
    }
  }

  sendControl(msg: TransferControlMessage): boolean {
    if (!this.dc || this.dc.readyState !== 'open') return false;
    try {
      this.dc.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  async sendChunkWithBackpressure(transferId: string, chunkIndex: number, payload: ArrayBuffer, signal?: AbortSignal): Promise<void> {
    const dc = this.dc;
    if (!dc || dc.readyState !== 'open') throw new Error('Data channel closed');
    if (signal?.aborted) throw new Error('Transfer cancelled');

    if (dc.bufferedAmount > MAX_BUFFERED_AMOUNT) {
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => {
          dc.removeEventListener('bufferedamountlow', onLow);
          dc.removeEventListener('close', onClose);
          signal?.removeEventListener('abort', onAbort);
        };
        const onLow = () => { cleanup(); resolve(); };
        const onClose = () => { cleanup(); reject(new Error('Data channel closed')); };
        const onAbort = () => { cleanup(); reject(new Error('Transfer cancelled')); };
        dc.addEventListener('bufferedamountlow', onLow, { once: true });
        dc.addEventListener('close', onClose, { once: true });
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    }

    if (signal?.aborted) throw new Error('Transfer cancelled');
    if (!this.dc || this.dc !== dc || dc.readyState !== 'open') throw new Error('Data channel closed');
    dc.send(encodeChunkFrame(transferId, chunkIndex, payload));
  }

  async getStats(): Promise<ConnectionStats> {
    if (!this.pc) return { rttMs: null, candidateType: null, bytesSent: 0, bytesReceived: 0 };
    try {
      const report = await this.pc.getStats();
      let rttMs: number | null = null;
      let candidateType: string | null = null;
      let bytesSent = 0;
      let bytesReceived = 0;
      const localCandidates = new Map<string, string>();
      report.forEach((s) => {
        if (s.type === 'local-candidate' && s.id && s.candidateType) localCandidates.set(s.id, s.candidateType);
      });
      report.forEach((s) => {
        if (s.type === 'candidate-pair' && s.state === 'succeeded' && s.nominated) {
          if (typeof s.currentRoundTripTime === 'number') rttMs = Math.round(s.currentRoundTripTime * 1000);
          if (s.localCandidateId) candidateType = localCandidates.get(s.localCandidateId) ?? null;
          if (typeof s.bytesSent === 'number') bytesSent = s.bytesSent;
          if (typeof s.bytesReceived === 'number') bytesReceived = s.bytesReceived;
        }
      });
      return { rttMs, candidateType, bytesSent, bytesReceived };
    } catch {
      return { rttMs: null, candidateType: null, bytesSent: 0, bytesReceived: 0 };
    }
  }

  close() {
    this.clearTimeout();
    this.pendingCandidates = [];
    if (this.dc) {
      this.dc.onopen = this.dc.onclose = this.dc.onerror = this.dc.onmessage = null;
      try { this.dc.close(); } catch { /* ignore */ }
      this.dc = null;
    }
    if (this.pc) {
      this.pc.onicecandidate = this.pc.onconnectionstatechange = this.pc.oniceconnectionstatechange = this.pc.ondatachannel = null;
      try { this.pc.close(); } catch { /* ignore */ }
      this.pc = null;
    }
    this.phase = 'idle';
  }
}

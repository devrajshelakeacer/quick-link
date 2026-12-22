import type { DeviceType, SignalClientMessage, SignalServerMessage } from '../../packages/shared/index.ts';

export type SignalSocketState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

interface SignallingClientOptions {
  onMessage: (msg: SignalServerMessage) => void;
  onStateChange: (state: SignalSocketState) => void;
}

export class SignallingClient {
  private ws: WebSocket | null = null;
  private state: SignalSocketState = 'disconnected';
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private joinPayload: {
    roomId: string;
    token: string;
    deviceName: string;
    deviceType: DeviceType;
  } | null = null;
  private intentionalClose = false;
  private attempts = 0;

  constructor(private readonly options: SignallingClientOptions) {}

  private setState(next: SignalSocketState) {
    this.state = next;
    this.options.onStateChange(next);
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const roomQuery = this.joinPayload?.roomId
      ? `?roomId=${encodeURIComponent(this.joinPayload.roomId)}`
      : '';
    return `${proto}//${window.location.host}/ws/signal${roomQuery}`;
  }

  connect(payload: { roomId: string; token: string; deviceName: string; deviceType: DeviceType }) {
    this.joinPayload = payload;
    this.intentionalClose = false;
    this.attempts = 0;
    this.openSocket();
  }

  private openSocket() {
    this.cleanupTimers();
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    this.setState(this.attempts > 0 ? 'reconnecting' : 'connecting');
    const ws = new WebSocket(this.getWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      this.attempts = 0;
      this.setState('connected');
      if (this.joinPayload) {
        this.send({
          type: 'room:join',
          roomId: this.joinPayload.roomId,
          token: this.joinPayload.token,
          deviceName: this.joinPayload.deviceName,
          deviceType: this.joinPayload.deviceType,
        });
      }
      this.pingTimer = window.setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.send({ type: 'ping' });
        }
      }, 20_000);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as SignalServerMessage;
        this.options.onMessage(msg);
      } catch {
        // ignore malformed server frame
      }
    };

    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.cleanupTimers();
      // Do not auto-reconnect on explicit auth/expired/rejected closures
      if (this.intentionalClose || ev.code === 4000 || ev.code === 4001 || ev.code === 4003) {
        this.setState('disconnected');
        return;
      }
      if (this.joinPayload && this.attempts < 6) {
        this.attempts += 1;
        const baseDelay = Math.min(1000 * Math.pow(1.6, this.attempts), 10_000);
        const jitter = Math.random() * 400;
        this.setState('reconnecting');
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), baseDelay + jitter);
      } else {
        this.setState('disconnected');
      }
    };

    ws.onerror = () => {
      // onclose handles retry
    };
  }

  send(msg: SignalClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  disconnect() {
    this.intentionalClose = true;
    this.joinPayload = null;
    this.cleanupTimers();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.send({ type: 'room:leave' });
        }
        this.ws.close(1000, 'Client disconnected');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.setState('disconnected');
  }

  private cleanupTimers() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  get currentState(): SignalSocketState {
    return this.state;
  }
}

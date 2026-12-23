import type { DeviceType, SignalClientMessage, SignalServerMessage } from '../../packages/shared/index.ts';

export type SignalSocketState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

interface SignallingOptions {
  onMessage: (msg: SignalServerMessage) => void;
  onStateChange: (state: SignalSocketState) => void;
}

export class SignallingClient {
  private ws: WebSocket | null = null;
  private state: SignalSocketState = 'disconnected';
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private joinPayload: { roomId: string; token: string; deviceName: string; deviceType: DeviceType } | null = null;
  private lobbyPayload: { deviceName: string; deviceType: DeviceType } | null = null;
  private intentionalClose = false;
  private attempts = 0;

  constructor(private readonly options: SignallingOptions) {}

  get currentState(): SignalSocketState {
    return this.state;
  }

  private setState(next: SignalSocketState) {
    this.state = next;
    this.options.onStateChange(next);
  }

  private getWsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const q = this.joinPayload?.roomId ? `?roomId=${encodeURIComponent(this.joinPayload.roomId)}` : '';
    return `${proto}//${window.location.host}/ws/signal${q}`;
  }

  connect(payload: { roomId: string; token: string; deviceName: string; deviceType: DeviceType }) {
    this.joinPayload = payload;
    this.intentionalClose = false;
    this.attempts = 0;
    this.openSocket();
  }

  connectLobby(deviceName: string, deviceType: DeviceType) {
    this.lobbyPayload = { deviceName, deviceType };
    this.intentionalClose = false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'nearby:announce', deviceName, deviceType });
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) return;
    this.attempts = 0;
    this.openSocket();
  }

  leaveLobby() {
    this.lobbyPayload = null;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'nearby:leave' });
    }
    if (!this.joinPayload) {
      this.disconnect();
    }
  }

  private openSocket() {
    this.cleanupTimers();
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onopen = old.onmessage = old.onerror = old.onclose = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }

    this.setState(this.attempts > 0 ? 'reconnecting' : 'connecting');
    const ws = new WebSocket(this.getWsUrl());
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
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
      if (this.lobbyPayload) {
        this.send({
          type: 'nearby:announce',
          deviceName: this.lobbyPayload.deviceName,
          deviceType: this.lobbyPayload.deviceType,
        });
      }
      this.pingTimer = window.setInterval(() => {
        if (this.ws?.readyState === WebSocket.OPEN) this.send({ type: 'ping' });
      }, 20_000);
    };

    ws.onmessage = (event) => {
      try {
        this.options.onMessage(JSON.parse(String(event.data)) as SignalServerMessage);
      } catch {
        // ignore malformed frame
      }
    };

    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.cleanupTimers();
      if (this.intentionalClose || ev.code === 4000 || ev.code === 4001 || ev.code === 4003) {
        this.setState('disconnected');
        return;
      }
      if ((this.joinPayload || this.lobbyPayload) && this.attempts < 6) {
        this.attempts += 1;
        const delay = Math.min(1000 * Math.pow(1.6, this.attempts), 10_000) + Math.random() * 400;
        this.setState('reconnecting');
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), delay);
      } else {
        this.setState('disconnected');
      }
    };

    ws.onerror = () => {
      // handled by onclose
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
      const sock = this.ws;
      this.ws = null;
      try {
        if (sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: 'room:leave' }));
        sock.close(1000, 'Client disconnected');
      } catch {
        // ignore
      }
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
}

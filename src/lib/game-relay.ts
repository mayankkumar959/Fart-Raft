import type { Room } from "livekit-client";

const TOPIC = "raft-game-v1";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Data-only LiveKit SFU route. No microphone or track APIs are used. */
export class GameRelay {
  private room: Room | null = null;
  private connecting = false;
  private stopped = false;
  private retryAt = 0;
  private failures = 0;
  private fetchAbort: AbortController | null = null;

  private readonly code: string; private readonly playerId: string;
  private readonly onData: (from: string, raw: string) => void; private readonly onChange: () => void;
  constructor(code: string, playerId: string, onData: (from: string, raw: string) => void, onChange: () => void) {
    this.code = code; this.playerId = playerId; this.onData = onData; this.onChange = onChange;
  }

  get isReady(): boolean { return this.room?.state === "connected"; }

  hasPeer(id: string): boolean {
    return this.isReady && Boolean(this.room?.remoteParticipants.has(id));
  }

  /** Tick from the existing network timer: bounded retries, no extra polling. */
  public async ensureConnected(): Promise<void> {
    if (this.stopped || this.connecting || this.isReady || Date.now() < this.retryAt) return;
    if (this.room?.state === "reconnecting") return;
    this.connecting = true;
    let active: Room | null = null;
    try {
      this.fetchAbort = new AbortController();
      const controller = this.fetchAbort;
      const timeout = setTimeout(() => controller.abort(), 7000);
      let response: Response;
      try {
        response = await fetch(`/api/rooms/${encodeURIComponent(this.code)}/game-token`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId: this.playerId }), signal: controller.signal
        });
      } finally { clearTimeout(timeout); }
      if (!response.ok || this.stopped) throw new Error("Game relay token unavailable");
      const { url, token } = await response.json() as { url: string; token: string };
      const { Room, RoomEvent } = await import("livekit-client");
      if (this.stopped) return;
      const prior = this.room;
      if (prior) { this.room = null; void prior.disconnect().catch(() => {}); }
      active = new Room({ adaptiveStream: false, dynacast: false, disconnectOnPageLeave: true });
      this.room = active;
      active.on(RoomEvent.DataReceived, (bytes, sender, _kind, topic) => {
        if (this.stopped || this.room !== active || !sender || topic !== TOPIC || bytes.byteLength > 14000) return;
        try { this.onData(sender.identity, decoder.decode(bytes)); } catch {}
      });
      const changed = () => { if (!this.stopped && this.room === active) this.onChange(); };
      active.on(RoomEvent.ParticipantConnected, changed).on(RoomEvent.ParticipantDisconnected, changed)
        .on(RoomEvent.Connected, changed).on(RoomEvent.Reconnected, changed)
        .on(RoomEvent.Reconnecting, changed).on(RoomEvent.Disconnected, changed);
      await active.connect(url, token, { autoSubscribe: false, maxRetries: 0, websocketTimeout: 6000, peerConnectionTimeout: 8000 });
      if (this.stopped || this.room !== active) { await active.disconnect(); return; }
      this.failures = 0;
      this.onChange();
    } catch {
      if (active && this.room === active) {
        this.room = null;
        void active.disconnect().catch(() => {});
      }
      this.failures++;
      this.retryAt = Date.now() + Math.min(15000, 1000 * 2 ** Math.min(4, this.failures));
      if (!this.stopped) this.onChange();
    } finally { this.connecting = false; this.fetchAbort = null; }
  }

  send(ids: string[], raw: string, reliable = false): boolean {
    const room = this.room;
    if (!room || !this.isReady || this.stopped) return false;
    const destinations = ids.filter(id => room.remoteParticipants.has(id));
    if (!destinations.length) return false;
    const bytes = encoder.encode(raw);
    // Keep below the LiveKit datagram size budget for lossy gameplay packets.
    if (bytes.byteLength > 14000) return false;
    if (bytes.byteLength > 1100) reliable = true;
    void room.localParticipant.publishData(bytes, { reliable, destinationIdentities: destinations, topic: TOPIC }).catch(() => {});
    return true;
  }

  dispose(): void {
    this.stopped = true;
    this.fetchAbort?.abort();
    const room = this.room; this.room = null;
    if (room) void room.disconnect().catch(() => {});
  }
}

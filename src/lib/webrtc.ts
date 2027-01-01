import type { CalloutId } from "@/game/features/catalog";
import type { RunAward, RunMedal } from "@/game/features/awards";
import type { RoomPlayer, SignalMessage } from "./types";

export interface PlayerInputPacket {
  type: "input";
  playerId: string;
  seatIndex: number;
  farting: boolean;
  boost?: boolean;
  braking: boolean;
  lean: number; // -1, 0, 1
}

export interface WorldSnapshotPacket {
  type: "snapshot";
  x: number;
  z: number;
  vx: number;
  vz: number;
  angle: number;
  angularVel: number;
  elapsedMs: number;
  runActive: boolean;
  checkpointIndex: number;
  trackSampleIndex?: number;
  popsCount: number;
  popTimer: number;
  spicyTimer?: number;
  syncComboCount?: number;
  chilisGrabbed?: number;
  pickupCooldowns?: number[];
  medal?: RunMedal;
  awards?: RunAward[];
  rivalX?: number;
  rivalZ?: number;
  rivalAngle?: number;
  worldTime: number;
  seatFarting: boolean[];
  seatBraking: boolean[];
  seatPressure: number[];
  seatBoost?: Array<{ charge: number; cooldown: number; locked: boolean; active: boolean }>;
  finished: boolean;
}

export interface GameEventPacket {
  type: "event";
  event: "fart" | "pop" | "checkpoint" | "finish" | "reset" | "callout" | "chili" | "sync";
  seatIndex?: number;
  variant?: number;
  fartStrength?: import("@/game/fartSamples").FartStrength;
  calloutId?: CalloutId;
  chiliId?: number;
  comboCount?: number;
  x?: number;
  z?: number;
  checkpointIndex?: number;
  timeMs?: number;
  medal?: RunMedal;
  awards?: RunAward[];
}

export type NetPacket = PlayerInputPacket | WorldSnapshotPacket | GameEventPacket;

export interface GamePeerState {
  connected: boolean;
  pingMs: number | null;
}

interface PeerEntry {
  playerId: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  pingSentAt: number | null;
  pingMs: number | null;
  makingOffer: boolean;
  pendingIce: RTCIceCandidateInit[];
}

export class WebRTCManager {
  private roomCode: string;
  private localPlayerId: string;
  private peers: Map<string, PeerEntry> = new Map();
  private lastSignalId = 0;
  private polling = false;
  private activePeerIds = new Set<string>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;

  public onPacket?: (fromPlayerId: string, packet: NetPacket) => void;
  public onPeerStateChange?: (peers: Record<string, GamePeerState>) => void;

  constructor(roomCode: string, localPlayerId: string) {
    this.roomCode = roomCode.toUpperCase();
    this.localPlayerId = localPlayerId;
  }

  private getIceServers(): RTCIceServer[] {
    const servers: RTCIceServer[] = [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" }
    ];
    const turnUrl = process.env.NEXT_PUBLIC_TURN_URL;
    if (turnUrl) {
      servers.push({
        urls: turnUrl,
        username: process.env.NEXT_PUBLIC_TURN_USERNAME || undefined,
        credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL || undefined
      });
    }
    return servers;
  }

  public start(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      void this.pollSignals();
    }, 850);
    this.pingTimer = setInterval(() => {
      this.pingPeers();
    }, 1000);
    void this.pollSignals();
  }

  public syncRoomPlayers(players: RoomPlayer[]): void {
    if (this.disposed) return;
    const activeIds = new Set(players.map((p) => p.playerId).filter((id) => id !== this.localPlayerId));

    this.activePeerIds = activeIds;

    for (const [peerId, entry] of Array.from(this.peers.entries())) {
      if (!activeIds.has(peerId)) {
        this.closePeer(entry);
        this.peers.delete(peerId);
      }
    }

    for (const peerId of Array.from(activeIds)) {
      if (!this.peers.has(peerId)) {
        const entry = this.createPeer(peerId);
        if (this.localPlayerId < peerId) {
          const dc = entry.pc.createDataChannel("game-sync", { ordered: false, maxRetransmits: 0 });
          this.setupDataChannel(entry, dc);
          void this.createAndSendOffer(entry);
        }
      }
    }
  }

  private createPeer(remotePlayerId: string): PeerEntry {
    const pc = new RTCPeerConnection({ iceServers: this.getIceServers() });
    const entry: PeerEntry = {
      playerId: remotePlayerId,
      pc,
      dc: null,
      pingSentAt: null,
      pingMs: null,
      makingOffer: false,
      pendingIce: []
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        void this.sendSignal(remotePlayerId, "ice", e.candidate.toJSON());
      }
    };

    pc.ondatachannel = (e) => {
      this.setupDataChannel(entry, e.channel);
    };

    this.peers.set(remotePlayerId, entry);
    return entry;
  }

  private setupDataChannel(entry: PeerEntry, dc: RTCDataChannel): void {
    entry.dc = dc;
    dc.onopen = () => this.emitPeerState();
    dc.onclose = () => this.emitPeerState();
    dc.onmessage = (e) => {
      try {
        if (typeof e.data !== "string") return;
        if (e.data.startsWith("ping:")) {
          dc.send(`pong:${e.data.slice(5)}`);
          return;
        }
        if (e.data.startsWith("pong:")) {
          if (entry.pingSentAt !== null && e.data === `pong:${entry.pingSentAt}`) {
            entry.pingMs = Math.round(performance.now() - entry.pingSentAt);
            entry.pingSentAt = null;
            this.emitPeerState();
          }
          return;
        }
        const packet = JSON.parse(e.data) as NetPacket;
        this.onPacket?.(entry.playerId, packet);
      } catch {
        // Ignore malformed packet
      }
    };
  }

  private async createAndSendOffer(entry: PeerEntry): Promise<void> {
    if (entry.makingOffer) return;
    try {
      entry.makingOffer = true;
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      await this.sendSignal(entry.playerId, "offer", entry.pc.localDescription?.toJSON());
    } catch (err) {
      console.warn("WebRTC offer error:", err);
    } finally {
      entry.makingOffer = false;
    }
  }

  private async sendSignal(toPlayerId: string, signalType: "offer" | "answer" | "ice", payload: unknown): Promise<void> {
    try {
      await fetch("/api/signaling", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomCode: this.roomCode,
          fromPlayerId: this.localPlayerId,
          toPlayerId,
          signalType,
          payload
        })
      });
    } catch {
      // Ignore transient network errors
    }
  }

  private async pollSignals(): Promise<void> {
    if (this.disposed || this.polling) return;
    this.polling = true;
    try {
      const res = await fetch(
        `/api/signaling?roomCode=${encodeURIComponent(this.roomCode)}&playerId=${encodeURIComponent(this.localPlayerId)}&afterId=${this.lastSignalId}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as { signals?: SignalMessage[] };
      const signals = data.signals ?? [];
      for (const sig of signals) {
        if (this.disposed) break;
        if (!this.activePeerIds.has(sig.fromPlayerId) && Date.now() - Date.parse(sig.createdAt) < 5000) break;
        this.lastSignalId = sig.id;
        await this.handleSignal(sig);
      }
    } catch {
      // Ignore transient polling failures
    } finally {
      this.polling = false;
    }
  }

  private async handleSignal(sig: SignalMessage): Promise<void> {
    const entry = this.peers.get(sig.fromPlayerId);
    if (!this.activePeerIds.has(sig.fromPlayerId) || !entry) return;
    try {
      if (sig.signalType === "offer") {
        const desc = sig.payload as RTCSessionDescriptionInit;
        await entry.pc.setRemoteDescription(new RTCSessionDescription(desc));
        for (const cand of entry.pendingIce) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
        }
        entry.pendingIce = [];
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        await this.sendSignal(sig.fromPlayerId, "answer", entry.pc.localDescription?.toJSON());
      } else if (sig.signalType === "answer") {
        const desc = sig.payload as RTCSessionDescriptionInit;
        if (entry.pc.signalingState === "have-local-offer") {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(desc));
          for (const cand of entry.pendingIce) {
            await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
          }
          entry.pendingIce = [];
        }
      } else if (sig.signalType === "ice") {
        const cand = sig.payload as RTCIceCandidateInit;
        if (entry.pc.remoteDescription) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
        } else {
          entry.pendingIce.push(cand);
        }
      }
    } catch (err) {
      console.warn("WebRTC handleSignal error:", err);
    }
  }

  public broadcast(packet: NetPacket): void {
    const raw = JSON.stringify(packet);
    for (const entry of Array.from(this.peers.values())) {
      if (entry.dc && entry.dc.readyState === "open") {
        try {
          entry.dc.send(raw);
        } catch {
          // Ignore backpressure drops
        }
      }
    }
  }

  public sendTo(targetPlayerId: string, packet: NetPacket): void {
    const entry = this.peers.get(targetPlayerId);
    if (entry?.dc && entry.dc.readyState === "open") {
      try {
        entry.dc.send(JSON.stringify(packet));
      } catch {
        // Ignore
      }
    }
  }

  private pingPeers(): void {
    const now = performance.now();
    for (const entry of this.peers.values()) {
      if (entry.dc?.readyState !== "open") continue;
      if (entry.pingSentAt !== null && now - entry.pingSentAt < 3000) continue;
      if (entry.pingSentAt !== null) entry.pingMs = null;
      try {
        entry.dc.send(`ping:${now}`);
        entry.pingSentAt = now;
      } catch {
        entry.pingMs = null;
      }
    }
    this.emitPeerState();
  }

  private emitPeerState(): void {
    if (this.disposed) return;
    this.onPeerStateChange?.(Object.fromEntries(Array.from(this.peers, ([id, entry]) => {
      const connected = entry.dc?.readyState === "open";
      return [id, { connected, pingMs: connected ? entry.pingMs : null }];
    })));
  }

  private closePeer(entry: PeerEntry): void {
    try {
      entry.dc?.close();
    } catch {}
    try {
      entry.pc.close();
    } catch {}
  }

  public dispose(): void {
    this.disposed = true;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    for (const entry of Array.from(this.peers.values())) {
      this.closePeer(entry);
    }
    this.peers.clear();
  }
}

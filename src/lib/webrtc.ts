import { GameRelay } from "./game-relay";
import type { CalloutId } from "@/game/features/catalog";
import type { RunAward, RunMedal } from "@/game/features/awards";
import type { RoomPlayer, SignalMessage } from "./types";

export interface PlayerInputPacket {
  type: "input";
  netSeq?: number;
  playerId: string;
  seatIndex: number;
  farting: boolean;
  boost?: boolean;
  braking: boolean;
  lean: number; // -1, 0, 1
}

export interface WorldSnapshotPacket {
  type: "snapshot";
  netSeq?: number;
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
  transport?: "direct" | "relay" | null;
}

interface PeerEntry {
  playerId: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  pingSentAt: number | null;
  pingMs: number | null;
  makingOffer: boolean;
  startedAt: number;
  openAt: number;
  lastPongAt: number;
  relayPingSentAt: number | null;
  relayPingMs: number | null;
  relayPongAt: number;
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
  private deferredSignals: SignalMessage[] = [];
  private relay: GameRelay;
  private sendSeq = 0;
  private receivedSeq = new Map<string, number>();

  public onPacket?: (fromPlayerId: string, packet: NetPacket) => void;
  public onPeerStateChange?: (peers: Record<string, GamePeerState>) => void;

  constructor(roomCode: string, localPlayerId: string) {
    this.roomCode = roomCode.toUpperCase();
    this.localPlayerId = localPlayerId;
    this.relay = new GameRelay(this.roomCode, this.localPlayerId, (id, raw) => this.receive(id, raw, "relay"), () => this.emitPeerState());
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
      this.retryDirectPeers();
      if (this.activePeerIds.size) void this.relay.ensureConnected();
    }, 1000);
    void this.pollSignals();
  }

  public syncRoomPlayers(players: RoomPlayer[]): void {
    if (this.disposed) return;
    const activeIds = new Set(players.map((p) => p.playerId).filter((id) => id !== this.localPlayerId));

    this.activePeerIds = activeIds;
    if (activeIds.size) void this.relay.ensureConnected();

    for (const [peerId, entry] of Array.from(this.peers.entries())) {
      if (!activeIds.has(peerId)) {
        this.closePeer(entry);
        this.peers.delete(peerId);
        this.receivedSeq.delete(peerId + ":input");
        this.receivedSeq.delete(peerId + ":snapshot");
      }
    }

    for (const peerId of Array.from(activeIds)) {
      if (!this.peers.has(peerId)) {
        const entry = this.createPeer(peerId);
        if (this.localPlayerId < peerId) this.openDirect(entry);
      }
    }
    this.emitPeerState();
  }

  private openDirect(entry: PeerEntry): void {
    try {
      const dc = entry.pc.createDataChannel("game-sync", { ordered: false, maxRetransmits: 0 });
      this.setupDataChannel(entry, dc);
      void this.createAndSendOffer(entry);
    } catch {}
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
      startedAt: performance.now(), openAt: 0, lastPongAt: 0,
      relayPingSentAt: null, relayPingMs: null, relayPongAt: 0,
      pendingIce: []
    };

    pc.onicecandidate = (e) => {
      if (e.candidate && this.peers.get(remotePlayerId) === entry) {
        void this.sendSignal(remotePlayerId, "ice", e.candidate.toJSON());
      }
    };

    pc.ondatachannel = (e) => {
      if (this.peers.get(remotePlayerId) === entry) this.setupDataChannel(entry, e.channel);
    };

    pc.onconnectionstatechange = () => { if (this.peers.get(remotePlayerId) === entry) this.emitPeerState(); };
    this.peers.set(remotePlayerId, entry);
    return entry;
  }

  private setupDataChannel(entry: PeerEntry, dc: RTCDataChannel): void {
    entry.dc = dc;
    dc.onopen = () => { entry.openAt = performance.now(); this.emitPeerState(); this.pingPeers(); };
    dc.onclose = () => this.emitPeerState();
    dc.onmessage = (e) => {
      if (typeof e.data === "string" && this.peers.get(entry.playerId) === entry) this.receive(entry.playerId, e.data, "direct");
    };
  }

  private receive(id: string, raw: string, transport: "direct" | "relay"): void {
    const entry = this.peers.get(id);
    if (!entry || !this.activePeerIds.has(id) || this.disposed) return;
    try {
      if (raw.startsWith("ping:")) {
        const reply = "pong:" + raw.slice(5);
        if (transport === "relay") this.relay.send([id], reply, true);
        else if (entry.dc?.readyState === "open") entry.dc.send(reply);
        return;
      }
      if (raw.startsWith("pong:")) {
        const now = performance.now();
        if (transport === "direct" && entry.pingSentAt !== null && raw === `pong:${entry.pingSentAt}`) {
          entry.pingMs = Math.round(now - entry.pingSentAt); entry.pingSentAt = null; entry.lastPongAt = now;
        } else if (transport === "relay" && entry.relayPingSentAt !== null && raw === `pong:${entry.relayPingSentAt}`) {
          entry.relayPingMs = Math.round(now - entry.relayPingSentAt); entry.relayPingSentAt = null; entry.relayPongAt = now;
        }
        this.emitPeerState();
        return;
      }
      const packet = JSON.parse(raw) as NetPacket;
      if (!packet || !["input","snapshot","event"].includes(packet.type)) return;
      if (packet.type !== "event" && Number.isSafeInteger(packet.netSeq)) {
        const key = id + ":" + packet.type;
        if (packet.netSeq! <= (this.receivedSeq.get(key) ?? 0)) return;
        this.receivedSeq.set(key, packet.netSeq!);
      }
      this.onPacket?.(id, packet);
    } catch {}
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
    for (let attempt = 0; attempt < 3 && !this.disposed; attempt++) {
      try {
        const res = await fetch("/api/signaling", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ roomCode: this.roomCode, fromPlayerId: this.localPlayerId, toPlayerId, signalType, payload }),
          signal: AbortSignal.timeout(5000)
        });
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) return;
      } catch {}
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1)));
    }
  }

  private async pollSignals(): Promise<void> {
    if (this.disposed || this.polling) return;
    this.polling = true;
    try {
      // One unknown sender must not stall offers and ICE from four other players.
      const pending = this.deferredSignals; this.deferredSignals = [];
      for (const sig of pending) {
        if (this.activePeerIds.has(sig.fromPlayerId)) await this.handleSignal(sig);
        else if (Date.now() - Date.parse(sig.createdAt) < 12000) this.deferredSignals.push(sig);
      }
      const res = await fetch(
        `/api/signaling?roomCode=${encodeURIComponent(this.roomCode)}&playerId=${encodeURIComponent(this.localPlayerId)}&afterId=${this.lastSignalId}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as { signals?: SignalMessage[] };
      const signals = data.signals ?? [];
      for (const sig of signals) {
        if (this.disposed) break;
        this.lastSignalId = Math.max(this.lastSignalId, sig.id);
        if (!this.activePeerIds.has(sig.fromPlayerId)) {
          if (Date.now() - Date.parse(sig.createdAt) < 12000) this.deferredSignals.push(sig);
          continue;
        }
        await this.handleSignal(sig);
      }
    } catch {
      // Ignore transient polling failures
    } finally {
      this.polling = false;
    }
  }

  private async handleSignal(sig: SignalMessage): Promise<void> {
    let entry = this.peers.get(sig.fromPlayerId);
    if (!this.activePeerIds.has(sig.fromPlayerId) || !entry) return;
    try {
      if (sig.signalType === "offer") {
        const desc = sig.payload as RTCSessionDescriptionInit;
        if (entry.pc.remoteDescription?.sdp === desc.sdp && entry.pc.localDescription?.type === "answer") {
          void this.sendSignal(sig.fromPlayerId, "answer", entry.pc.localDescription.toJSON());
          return;
        }
        if (entry.pc.remoteDescription || entry.pc.connectionState === "failed" || entry.pc.connectionState === "closed") {
          const old = entry; this.closePeer(old); entry = this.createPeer(sig.fromPlayerId);
          entry.relayPingMs = old.relayPingMs; entry.relayPongAt = old.relayPongAt;
        }
        await entry.pc.setRemoteDescription(new RTCSessionDescription(desc));
        for (const cand of entry.pendingIce) {
          try { await entry.pc.addIceCandidate(new RTCIceCandidate(cand)); } catch {}
        }
        entry.pendingIce = [];
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        void this.sendSignal(sig.fromPlayerId, "answer", entry.pc.localDescription?.toJSON());
      } else if (sig.signalType === "answer") {
        const desc = sig.payload as RTCSessionDescriptionInit;
        if (entry.pc.signalingState === "have-local-offer") {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(desc));
          for (const cand of entry.pendingIce) {
            try { await entry.pc.addIceCandidate(new RTCIceCandidate(cand)); } catch {}
          }
          entry.pendingIce = [];
        }
      } else if (sig.signalType === "ice") {
        const cand = sig.payload as RTCIceCandidateInit;
        if (entry.pc.remoteDescription) {
          try { await entry.pc.addIceCandidate(new RTCIceCandidate(cand)); } catch {}
        } else {
          entry.pendingIce.push(cand);
        }
      }
    } catch (err) {
      console.warn("WebRTC handleSignal error:", err);
    }
  }

  private directUsable(entry: PeerEntry, now = performance.now()): boolean {
    return entry.dc?.readyState === "open" &&
      (entry.lastPongAt > 0 ? now - entry.lastPongAt < 4500 : now - entry.openAt < 4500);
  }

  private sendDirect(entry: PeerEntry, raw: string): boolean {
    if (!this.directUsable(entry) || !entry.dc || entry.dc.bufferedAmount > 64 * 1024) return false;
    try { entry.dc.send(raw); return true; } catch { return false; }
  }

  private encodePacket(packet: NetPacket): string {
    if (packet.type === "event") return JSON.stringify(packet);
    this.sendSeq = Math.max(this.sendSeq + 1, Date.now() * 1000);
    return JSON.stringify({ ...packet, netSeq: this.sendSeq });
  }

  public broadcast(packet: NetPacket): void {
    const raw = this.encodePacket(packet);
    const fallback: string[] = [];
    for (const entry of this.peers.values()) if (!this.sendDirect(entry, raw)) fallback.push(entry.playerId);
    // One SFU datagram for all missing direct links, not one HTTP request per player.
    if (fallback.length) this.relay.send(fallback, raw, packet.type === "event" || raw.length > 1000);
  }

  public sendTo(targetPlayerId: string, packet: NetPacket): void {
    const entry = this.peers.get(targetPlayerId);
    if (!entry) return;
    const raw = this.encodePacket(packet);
    if (!this.sendDirect(entry, raw)) this.relay.send([targetPlayerId], raw, packet.type === "event" || raw.length > 1000);
  }

  private pingPeers(): void {
    const now = performance.now();
    for (const entry of this.peers.values()) {
      if (entry.dc?.readyState === "open" && (entry.pingSentAt === null || now - entry.pingSentAt >= 3000)) {
        try { entry.dc.send(`ping:${now}`); entry.pingSentAt = now; } catch { entry.pingMs = null; }
      }
      if (this.relay.hasPeer(entry.playerId) && (entry.relayPingSentAt === null || now - entry.relayPingSentAt >= 3000)) {
        if (this.relay.send([entry.playerId], `ping:${now}`, true)) entry.relayPingSentAt = now;
      }
    }
    this.emitPeerState();
  }

  private retryDirectPeers(): void {
    const now = performance.now();
    for (const [id, entry] of this.peers) {
      if (this.localPlayerId >= id || this.directUsable(entry) || entry.makingOffer || now - entry.startedAt < 12500) continue;
      // A healthy SFU link already carries gameplay. Don't churn ICE on restricted networks.
      if (this.relay.hasPeer(id) && entry.relayPongAt > 0 && now - entry.relayPongAt < 5000) continue;
      this.closePeer(entry);
      const next = this.createPeer(id);
      next.relayPingMs = entry.relayPingMs; next.relayPongAt = entry.relayPongAt;
      this.openDirect(next);
    }
  }

  private emitPeerState(): void {
    if (this.disposed) return;
    const now = performance.now();
    this.onPeerStateChange?.(Object.fromEntries(Array.from(this.peers, ([id, entry]) => {
      const direct = this.directUsable(entry, now);
      const relay = this.relay.hasPeer(id) && entry.relayPongAt > 0 && now - entry.relayPongAt < 5500;
      return [id, { connected: direct || relay, pingMs: direct ? entry.pingMs : relay ? entry.relayPingMs : null,
        transport: direct ? "direct" : relay ? "relay" : null }];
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
    this.relay.dispose();
    this.deferredSignals = [];
    this.receivedSeq.clear();
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    for (const entry of Array.from(this.peers.values())) {
      this.closePeer(entry);
    }
    this.peers.clear();
  }
}

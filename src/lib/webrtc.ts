import type { RoomPlayer, SignalMessage } from "./types";

export interface PlayerInputPacket {
  type: "input";
  playerId: string;
  seatIndex: number;
  farting: boolean;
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
  popsCount: number;
  popTimer: number;
  worldTime: number;
  seatFarting: [boolean, boolean, boolean, boolean];
  seatBraking: [boolean, boolean, boolean, boolean];
  seatPressure: [number, number, number, number];
  finished: boolean;
}

export interface GameEventPacket {
  type: "event";
  event: "fart" | "pop" | "checkpoint" | "finish" | "reset";
  seatIndex?: number;
  variant?: number;
  x?: number;
  z?: number;
  checkpointIndex?: number;
  timeMs?: number;
}

export type NetPacket = PlayerInputPacket | WorldSnapshotPacket | GameEventPacket;

export interface VoicePeerState {
  playerId: string;
  connected: boolean;
  dataChannelOpen: boolean;
  speaking: boolean;
  volume: number;
}

interface PeerEntry {
  playerId: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  audioEl: HTMLAudioElement | null;
  analyser: AnalyserNode | null;
  analyserData: Uint8Array<ArrayBuffer> | null;
  makingOffer: boolean;
  pendingIce: RTCIceCandidateInit[];
}

export class WebRTCManager {
  private roomCode: string;
  private localPlayerId: string;
  private peers: Map<string, PeerEntry> = new Map();
  private localStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localAnalyserData: Uint8Array<ArrayBuffer> | null = null;
  private muted = false;
  private micEnabled = false;
  private lastSignalId = 0;
  private polling = false;
  private activePeerIds = new Set<string>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private voiceMeterTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;

  public onPacket?: (fromPlayerId: string, packet: NetPacket) => void;
  public onVoiceStateChange?: (state: {
    micEnabled: boolean;
    muted: boolean;
    localSpeaking: boolean;
    localVolume: number;
    peers: Record<string, VoicePeerState>;
  }) => void;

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
    this.voiceMeterTimer = setInterval(() => {
      this.sampleVoiceLevels();
    }, 90);
    void this.pollSignals();
  }

  public async enableMicrophone(): Promise<boolean> {
    if (this.localStream) {
      this.setMuted(false);
      return true;
    }
    this.resumeRemoteAudio();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        video: false
      });
      if (this.disposed || this.localStream) {
        stream.getTracks().forEach((track) => track.stop());
        return !this.disposed;
      }
      this.localStream = stream;
      this.micEnabled = true;
      this.muted = false;

      if (!this.audioCtx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === "suspended") {
        await this.audioCtx.resume();
      }
      const source = this.audioCtx.createMediaStreamSource(stream);
      this.localAnalyser = this.audioCtx.createAnalyser();
      this.localAnalyser.fftSize = 256;
      this.localAnalyserData = new Uint8Array(this.localAnalyser.fftSize);
      source.connect(this.localAnalyser);

      await Promise.all(Array.from(this.peers.values(), (peer) => this.attachLocalAudio(peer)));
      this.resumeRemoteAudio();

      this.sampleVoiceLevels();
      return true;
    } catch (err) {
      console.warn("Microphone permission denied or unavailable:", err);
      this.localStream?.getTracks().forEach((track) => track.stop());
      this.localStream = null;
      this.micEnabled = false;
      this.sampleVoiceLevels();
      return false;
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !mute;
      }
    }
    this.sampleVoiceLevels();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public syncRoomPlayers(players: RoomPlayer[]): void {
    if (this.disposed) return;
    const activeIds = new Set(players.map((p) => p.playerId).filter((id) => id !== this.localPlayerId));

    this.activePeerIds = activeIds;

    // Disconnect removed peers
    for (const [peerId, entry] of Array.from(this.peers.entries())) {
      if (!activeIds.has(peerId)) {
        this.closePeer(entry);
        this.peers.delete(peerId);
      }
    }

    // Connect new peers
    for (const peerId of Array.from(activeIds)) {
      if (!this.peers.has(peerId)) {
        const entry = this.createPeer(peerId);
        if (this.localPlayerId < peerId) {
          entry.pc.addTransceiver("audio", { direction: "sendrecv" });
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
      audioEl: null,
      analyser: null,
      analyserData: null,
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

    pc.ontrack = (e) => {
      const remoteStream = e.streams[0] ?? new MediaStream([e.track]);
      if (!entry.audioEl) {
        const audio = document.createElement("audio");
        audio.autoplay = true;
        audio.setAttribute("playsinline", "true");
        audio.srcObject = remoteStream;
        audio.play().catch(() => {
          // Will resume after user click
        });
        entry.audioEl = audio;
      } else {
        entry.audioEl.srcObject = remoteStream;
      }

      try {
        if (!this.audioCtx) {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          this.audioCtx = new AudioCtx();
        }
        const src = this.audioCtx.createMediaStreamSource(remoteStream);
        const analyser = this.audioCtx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        entry.analyser = analyser;
        entry.analyserData = new Uint8Array(analyser.fftSize);
      } catch {
        // Ignore analyser setup failures on restricted devices
      }
    };

    pc.onconnectionstatechange = () => {
      this.sampleVoiceLevels();
    };

    this.peers.set(remotePlayerId, entry);
    return entry;
  }

  private setupDataChannel(entry: PeerEntry, dc: RTCDataChannel): void {
    entry.dc = dc;
    dc.onopen = () => this.sampleVoiceLevels();
    dc.onclose = () => this.sampleVoiceLevels();
    dc.onmessage = (e) => {
      try {
        const packet = JSON.parse(String(e.data)) as NetPacket;
        this.onPacket?.(entry.playerId, packet);
      } catch {
        // Ignore malformed packet
      }
    };
  }

  private async attachLocalAudio(entry: PeerEntry): Promise<void> {
    const transceiver = entry.pc.getTransceivers().find((item) => item.receiver.track.kind === "audio");
    if (!transceiver || entry.pc.signalingState === "closed") return;
    transceiver.direction = "sendrecv";
    const track = this.localStream?.getAudioTracks()[0];
    if (track && transceiver.sender.track !== track) {
      await transceiver.sender.replaceTrack(track);
    }
  }

  private async createAndSendOffer(entry: PeerEntry): Promise<void> {
    if (entry.makingOffer) return;
    try {
      entry.makingOffer = true;
      await this.attachLocalAudio(entry);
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
        await this.attachLocalAudio(entry);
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

  public resumeRemoteAudio(): void {
    if (this.audioCtx && this.audioCtx.state === "suspended") {
      void this.audioCtx.resume();
    }
    for (const entry of Array.from(this.peers.values())) {
      if (entry.audioEl && entry.audioEl.paused) {
        entry.audioEl.play().catch(() => {});
      }
    }
  }

  private computeRms(analyser: AnalyserNode | null, buf: Uint8Array<ArrayBuffer> | null): number {
    if (!analyser || !buf) return 0;
    analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / buf.length) * 4.2);
  }

  private sampleVoiceLevels(): void {
    const localVolume = this.micEnabled && !this.muted ? this.computeRms(this.localAnalyser, this.localAnalyserData) : 0;
    const peerStates: Record<string, VoicePeerState> = {};

    for (const [peerId, entry] of Array.from(this.peers.entries())) {
      const vol = this.computeRms(entry.analyser, entry.analyserData);
      peerStates[peerId] = {
        playerId: peerId,
        connected: entry.pc.connectionState === "connected" || entry.pc.iceConnectionState === "connected",
        dataChannelOpen: entry.dc?.readyState === "open",
        speaking: vol > 0.08,
        volume: vol
      };
    }

    this.onVoiceStateChange?.({
      micEnabled: this.micEnabled,
      muted: this.muted,
      localSpeaking: localVolume > 0.08,
      localVolume,
      peers: peerStates
    });
  }

  private closePeer(entry: PeerEntry): void {
    try {
      entry.dc?.close();
    } catch {}
    try {
      entry.pc.close();
    } catch {}
    if (entry.audioEl) {
      entry.audioEl.srcObject = null;
      entry.audioEl.remove();
    }
  }

  public dispose(): void {
    this.disposed = true;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.voiceMeterTimer) clearInterval(this.voiceMeterTimer);
    for (const entry of Array.from(this.peers.values())) {
      this.closePeer(entry);
    }
    this.peers.clear();
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) track.stop();
      this.localStream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}

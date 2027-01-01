import * as THREE from "three";
import { BEAR_SLOTS, MAX_COOP_PLAYERS, SOLO_SEATS, isRaftSeat, type RoomPlayer } from "@/lib/types";
import type { GameEventPacket, NetPacket, PlayerInputPacket, WebRTCManager, WorldSnapshotPacket } from "@/lib/webrtc";
import { ParticleSystem } from "./ParticleSystem";
import { buildRaftRig, type RaftRig } from "./RaftBuilder";
import { SoundEngine } from "./SoundEngine";
import { fartStrengthForSpeed, isFartStrength, type FartStrength } from "./fartSamples";
import { freshBoost, stepBoost, type BoostState } from "./boost";
import { buildTrackScene, type TrackSceneRig } from "./TrackBuilder";
import {
  buildCourseLayout,
  findNearestTrackSample,
  getCrusherState,
  getGateOpenFactor,
  getMinePosition,
  RAFT_RADIUS,
  SPIKE_BORDER_INSET,
  type CourseLayout
} from "./TrackData";
import { applyLevelVisualTheme, createLevelUpgradeRuntime, getCourseLevelById, prepareLayoutForUpgrades, type LevelUpgradeRuntime } from "./levels";
import { isCourseId, type CourseId } from "@/lib/courseIds";
import { NEUTRAL_TOUCH_INPUT, type GameHudState, type GameMode, type RunFinishSummary, type SeatDisplayState, type SoloControlScheme, type TouchDriveInput } from "./types";

interface RemoteSeatInput {
  farting: boolean;
  boost: boolean;
  braking: boolean;
  lean: number;
  updatedAt: number;
}

export interface GameEngineConfig {
  container: HTMLElement;
  levelId?: string;
  layout?: CourseLayout;
  mode: GameMode;
  localPlayerId: string;
  localNickname: string;
  localSeatIndex: number;
  isHost: boolean;
  roomPlayers: RoomPlayer[];
  soloScheme: SoloControlScheme;
  webrtc?: WebRTCManager | null;
  onHudUpdate: (hud: GameHudState) => void;
  onRunReset: () => void;
  onRunFinished: (summary: RunFinishSummary) => void;
}

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private resizeObserver: ResizeObserver;

  private layout: CourseLayout;
  private readonly levelId: CourseId;
  private upgradeRuntime?: LevelUpgradeRuntime;
  private trackRig: TrackSceneRig;
  private raftRig: RaftRig;
  private particles: ParticleSystem;
  public sound: SoundEngine;

  private mode: GameMode;
  private soloScheme: SoloControlScheme;
  private localPlayerId: string;
  private localNickname: string;
  private localSeatIndex: number;
  private isHost: boolean;
  private roomPlayers: RoomPlayer[];
  private webrtc: WebRTCManager | null;

  private onHudUpdate: (hud: GameHudState) => void;
  private onRunReset: () => void;
  private onRunFinished: (summary: RunFinishSummary) => void;

  // Physics State (Host-Authoritative)
  private rx = 0;
  private rz = 6;
  private vx = 0;
  private vz = 0;
  private raftAngle = 0;
  private angularVel = 0;
  private nearestSampleIdx = 4;

  // Progression & Timers
  private worldTime = 0;
  private elapsedMs = 0;
  private runActive = false;
  private finished = false;
  private checkpointIndex = 0;
  private popsCount = 0;
  private popTimer = 0; // > 0 while exploded waiting to respawn
  private cameraShake = 0;
  private bannerText: string | null = "CROSS START TO BEGIN!";
  private bannerTone: GameHudState["bannerTone"] = "info";
  private bannerTimer = 3.0;

  // Seat Input & Gas Pressure State
  private readonly seatCount: number;
  private seatFarting: boolean[];
  private seatBraking: boolean[];
  private seatPressure: number[];
  private seatBoost: BoostState[];
  private seatSpeaking: boolean[];
  private seatFartCooldown: number[];
  private remoteInputs: Map<number, RemoteSeatInput> = new Map();

  // Keyboard & Pointer Input State
  private keys: Set<string> = new Set();
  private mouseFartPointer: number | null = null;
  private touchAction = NEUTRAL_TOUCH_INPUT;
  private readonly touchScreen = window.matchMedia("(pointer: coarse)").matches;

  // Smooth Camera Rig
  private camPos = new THREE.Vector3(0, 14, 22);
  private camLook = new THREE.Vector3(0, 0.8, 0);
  private camForward = new THREE.Vector2(0, -1);

  // Loops & Sync Throttles
  private rafId = 0;
  private lastFrameMs = 0;
  private hudEmitAccum = 0;
  private netSyncAccum = 0;
  private rippleAccum = 0;
  private disposed = false;

  // Bound listeners
  private handleKeyDown: (e: KeyboardEvent) => void;
  private handleKeyUp: (e: KeyboardEvent) => void;
  private handlePointerDown: (e: PointerEvent) => void;
  private handlePointerUp: (event: PointerEvent) => void;

  constructor(cfg: GameEngineConfig) {
    this.container = cfg.container;
    this.mode = cfg.mode;
    this.seatCount = this.mode === "solo" ? SOLO_SEATS : MAX_COOP_PLAYERS;
    this.seatFarting = Array<boolean>(this.seatCount).fill(false);
    this.seatBraking = Array<boolean>(this.seatCount).fill(false);
    this.seatSpeaking = Array<boolean>(this.seatCount).fill(false);
    this.seatPressure = Array<number>(this.seatCount).fill(1);
    this.seatBoost = Array.from({ length: this.seatCount }, freshBoost);
    this.seatFartCooldown = Array<number>(this.seatCount).fill(0);
    this.soloScheme = cfg.soloScheme;
    this.localPlayerId = cfg.localPlayerId;
    this.localNickname = cfg.localNickname;
    this.localSeatIndex = cfg.localSeatIndex;
    this.isHost = cfg.isHost;
    this.roomPlayers = cfg.roomPlayers;
    this.webrtc = cfg.webrtc ?? null;
    this.onHudUpdate = cfg.onHudUpdate;
    this.onRunReset = cfg.onRunReset;
    this.onRunFinished = cfg.onRunFinished;

    this.sound = new SoundEngine();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: !this.touchScreen, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    // Scene & Vibrant Cartoon Sky
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#6bd0ff");
    this.scene.fog = new THREE.Fog("#87dcff", 78, 195);

    // Camera
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.5, 320);
    this.resizeRenderer();

    // Warm Cartoon Lighting
    const hemi = new THREE.HemisphereLight("#e0f7ff", "#f3a252", 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight("#fff8e6", 1.35);
    sun.position.set(45, 75, 35);
    sun.castShadow = true;
    const shadowResolution = this.touchScreen ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowResolution, shadowResolution);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 260;
    const d = 85;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    // Build World, Raft, and Particles
    this.levelId = isCourseId(cfg.levelId) ? cfg.levelId : "original";
    const level = getCourseLevelById(this.levelId);
    this.layout = prepareLayoutForUpgrades(cfg.layout ?? level?.buildLayout() ?? buildCourseLayout(), level?.optionalUpgrades);
    if (level) applyLevelVisualTheme(this.scene, level.visualTheme);
    this.trackRig = buildTrackScene(this.scene, this.layout, level?.visualTheme);
    if (level?.optionalUpgrades) this.upgradeRuntime = createLevelUpgradeRuntime(this.scene, this.layout, level.optionalUpgrades, level.visualTheme);
    this.raftRig = buildRaftRig(this.seatCount);
    this.scene.add(this.raftRig.root);
    this.refreshOccupiedSeats();
    this.particles = new ParticleSystem(this.scene);

    // Spawn at Start Lagoon
    this.respawnAtCheckpoint(0, false);

    // Input Listeners
    this.handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select")
          || (e.code === "Space" && target.closest("button, a, summary")))) return;
      this.sound.unlock();
      const code = e.code;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) {
        e.preventDefault();
      }
      this.keys.add(code);
      if (code === "KeyR" && !e.repeat && (this.mode === "solo" || this.isHost)) {
        this.resetFullRun();
      }
    };
    this.handleKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };
    this.handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      this.sound.unlock();
      if (this.mode === "coop" && e.pointerType !== "touch") {
        this.mouseFartPointer = e.pointerId;
        this.renderer.domElement.setPointerCapture(e.pointerId);
      }
    };
    this.handlePointerUp = (event) => {
      if (event.pointerId === this.mouseFartPointer) this.mouseFartPointer = null;
    };

    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerup", this.handlePointerUp);
    canvas.addEventListener("pointercancel", this.handlePointerUp);
    canvas.addEventListener("lostpointercapture", this.handlePointerUp);
    window.addEventListener("blur", this.clearInputs);
    window.addEventListener("pagehide", this.clearInputs);
    document.addEventListener("visibilitychange", this.handleVisibility);

    this.resizeObserver = new ResizeObserver(this.resizeRenderer);
    this.resizeObserver.observe(this.container);

    // Start Loop
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private resizeRenderer = (): void => {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.fov = this.touchScreen && height > width ? 62 : 52;
    this.camera.updateProjectionMatrix();
    const maxPixelRatio = this.touchScreen ? Math.min(1.4, Math.sqrt(1_250_000 / (width * height))) : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    this.renderer.setSize(width, height);
  };

  private clearInputs = (): void => {
    this.keys.clear();
    this.mouseFartPointer = null;
    this.touchAction = NEUTRAL_TOUCH_INPUT;
    if (this.mode === "coop" && !this.isHost) this.sendGuestInput(false, false, 0);
  };

  private handleVisibility = (): void => {
    if (document.hidden) this.clearInputs();
  };

  public setSoloScheme(scheme: SoloControlScheme): void {
    if (this.mode !== "solo" || scheme === this.soloScheme) return;
    this.soloScheme = scheme;
    this.showBanner(
      scheme === "smart" ? "SMART STEERING: move in any direction" : "4-BEAR CHAOS: each direction fires one bear",
      "info",
      2.6
    );
  }

  private refreshOccupiedSeats(): void {
    for (const bear of this.raftRig.bears) {
      bear.group.visible = this.mode === "solo" || this.roomPlayers.some((player) => player.seatIndex === bear.seatIndex);
    }
  }

  public updateRoomPlayers(players: RoomPlayer[], isHost: boolean, localSeatIndex: number): void {
    for (const [seat] of this.remoteInputs) {
      const previous = this.roomPlayers.find((player) => player.seatIndex === seat);
      if (!players.some((player) => player.seatIndex === seat && player.playerId === previous?.playerId)) {
        this.remoteInputs.delete(seat);
      }
    }
    this.roomPlayers = players;
    this.refreshOccupiedSeats();
    this.isHost = isHost;
    this.localSeatIndex = localSeatIndex;
  }

  public updateSpeakingMap(speakingByPlayerId: Record<string, boolean>, localSpeaking: boolean): void {
    const next = Array<boolean>(this.seatCount).fill(false);
    if (this.mode === "solo") {
      next[0] = localSpeaking;
    } else {
      for (const p of this.roomPlayers) {
        if (isRaftSeat(p.seatIndex)) {
          next[p.seatIndex] = p.playerId === this.localPlayerId ? localSpeaking : Boolean(speakingByPlayerId[p.playerId]);
        }
      }
    }
    this.seatSpeaking = next;
  }

  public setTouchControls(input: TouchDriveInput): void {
    this.touchAction = input;
    if (input.thrust || input.boost || input.brake || input.horizontal || input.vertical || input.turn) this.sound.unlock();
    if (this.mode === "coop" && !this.isHost) {
      const { thrust, brake, turn, boost } = this.readCoopInput();
      this.sendGuestInput(thrust, brake, turn, boost);
    }
  }

  public handleIncomingPacket(fromPlayerId: string, packet: NetPacket): void {
    const sender = this.roomPlayers.find((player) => player.playerId === fromPlayerId);
    if (!sender || !packet) return;
    if (packet.type === "input") {
      if (this.isHost && isRaftSeat(packet.seatIndex) && sender.seatIndex === packet.seatIndex &&
          typeof packet.farting === "boolean" && typeof packet.braking === "boolean" &&
          (packet.boost === undefined || typeof packet.boost === "boolean") &&
          (packet.lean === -1 || packet.lean === 0 || packet.lean === 1)) {
        this.remoteInputs.set(packet.seatIndex, {
          farting: packet.farting,
          boost: packet.boost === true,
          braking: packet.braking,
          lean: packet.lean,
          updatedAt: performance.now()
        });
      }
    } else if (packet.type === "snapshot") {
      if (!this.isHost && sender.isHost && packet.seatFarting?.length === this.seatCount &&
          packet.seatBraking?.length === this.seatCount && packet.seatPressure?.length === this.seatCount) {
        this.applyRemoteSnapshot(packet);
      }
    } else if (packet.type === "event" && !this.isHost && sender.isHost) {
      this.applyRemoteEvent(packet);
    }
  }

  private applyRemoteSnapshot(s: WorldSnapshotPacket): void {
    // Smooth interpolation toward host authoritative raft state
    this.rx = THREE.MathUtils.lerp(this.rx, s.x, 0.45);
    this.rz = THREE.MathUtils.lerp(this.rz, s.z, 0.45);
    this.vx = s.vx;
    this.vz = s.vz;
    this.raftAngle = s.angle;
    this.angularVel = s.angularVel;
    this.elapsedMs = s.elapsedMs;
    this.runActive = s.runActive;
    this.checkpointIndex = s.checkpointIndex;
    const sampleIndex = s.trackSampleIndex;
    this.nearestSampleIdx = sampleIndex !== undefined && Number.isInteger(sampleIndex) &&
      sampleIndex >= 0 && sampleIndex < this.layout.samples.length
      ? sampleIndex
      : findNearestTrackSample(this.layout.samples, s.x, s.z, this.nearestSampleIdx).sample.index;
    this.popsCount = s.popsCount;
    this.popTimer = s.popTimer;
    this.worldTime = s.worldTime;
    this.seatFarting = [...s.seatFarting];
    this.seatBraking = [...s.seatBraking];
    this.seatPressure = [...s.seatPressure];
    if (s.seatBoost?.length === this.seatCount && s.seatBoost.every(b => b &&
      Number.isFinite(b.charge) && b.charge >= 0 && b.charge <= 1 &&
      Number.isFinite(b.cooldown) && b.cooldown >= 0 && b.cooldown <= 2 &&
      typeof b.active === "boolean" && typeof b.locked === "boolean")) {
      this.seatBoost = s.seatBoost.map(b => ({ ...b }));
    }
    const restarted = this.finished && !s.finished && s.elapsedMs < 500 && s.checkpointIndex === 0;
    if (restarted) this.onRunReset();
    this.finished = s.finished || (this.finished && !restarted);
    this.raftRig.root.visible = this.popTimer <= 0;
    this.trackRig.setCheckpointActivated(this.checkpointIndex);
  }

  private applyRemoteEvent(ev: GameEventPacket): void {
    if (ev.event === "fart" && isRaftSeat(ev.seatIndex)) {
      this.triggerBearFartVisuals(ev.seatIndex, ev.variant, isFartStrength(ev.fartStrength) ? ev.fartStrength : undefined);
    } else if (ev.event === "pop") {
      this.sound.playRaftPop();
      this.particles.spawnPopExplosion(ev.x ?? this.rx, ev.z ?? this.rz);
      this.cameraShake = 0.85;
      this.showBanner("POPPED! Respawning...", "danger", 1.3);
    } else if (ev.event === "checkpoint") {
      this.sound.playCheckpoint();
      const idx = ev.checkpointIndex ?? this.checkpointIndex;
      this.trackRig.setCheckpointActivated(idx);
      const cp = this.layout.checkpoints[idx];
      this.showBanner(`CHECKPOINT ${idx}/${this.layout.checkpoints.length - 1}: ${cp?.label ?? ""}`, "success", 2.2);
    } else if (ev.event === "finish") {
      this.finished = true;
      this.sound.playVictoryFanfare();
      this.particles.spawnVictoryConfetti(this.rx, this.rz);
      this.showBanner("FINISH! AMAZING RUN!", "success", 4.0);
      this.onRunFinished({
        timeMs: ev.timeMs ?? this.elapsedMs,
        popsCount: this.popsCount,
        mode: this.mode,
        levelId: this.levelId,
        teamNames: this.getActiveTeamNames(),
        playerCount: Math.max(1, this.roomPlayers.length)
      });
    } else if (ev.event === "reset") {
      this.finished = false;
      this.onRunReset();
      this.showBanner("RUN RESTARTED!", "info", 1.8);
    }
  }

  public resetFullRun(): void {
    if (this.mode === "coop" && !this.isHost) return;
    this.onRunReset();
    this.elapsedMs = 0;
    this.runActive = false;
    this.finished = false;
    this.checkpointIndex = 0;
    this.popsCount = 0;
    this.popTimer = 0;
    this.seatPressure.fill(1);
    this.seatBoost = Array.from({ length: this.seatCount }, freshBoost);
    this.respawnAtCheckpoint(0, false);
    this.showBanner("CROSS START TO BEGIN!", "info", 2.5);
    if (this.mode === "coop" && this.isHost) {
      this.webrtc?.broadcast({ type: "event", event: "reset" });
    }
  }

  private showBanner(text: string, tone: GameHudState["bannerTone"], duration: number): void {
    this.bannerText = text;
    this.bannerTone = tone;
    this.bannerTimer = duration;
  }

  private respawnAtCheckpoint(cpIdx: number, playSplash: boolean): void {
    const cp = this.layout.checkpoints[Math.max(0, Math.min(this.layout.checkpoints.length - 1, cpIdx))];
    this.rx = cp.x;
    this.rz = cp.z;
    this.vx = 0;
    this.vz = 0;
    // Align raft so Seat 0 (South) faces opposite track tangent (ready to blast forward!)
    this.raftAngle = Math.atan2(-cp.tx, -cp.tz);
    this.angularVel = 0;
    this.nearestSampleIdx = cp.sampleIndex;
    this.raftRig.root.visible = true;
    this.raftRig.root.position.set(this.rx, 0, this.rz);
    this.raftRig.root.rotation.y = this.raftAngle;
    this.camForward.set(cp.tx, cp.tz);
    if (playSplash) {
      this.sound.playWaterSplash(0.8);
      this.particles.spawnRipple(this.rx, this.rz, 1.0, 4.2, 0.9);
    }
  }

  private triggerPop(reason: string): void {
    if (this.popTimer > 0 || this.finished) return;
    this.popsCount += 1;
    this.popTimer = 1.28;
    this.seatBoost = this.seatBoost.map(b => ({ ...b, active: false }));
    this.vx = 0;
    this.vz = 0;
    this.angularVel = 0;
    this.raftRig.root.visible = false;
    this.cameraShake = 0.95;

    this.sound.playRaftPop();
    this.particles.spawnPopExplosion(this.rx, this.rz);
    this.showBanner(`POPPED BY ${reason}!`, "danger", 1.3);

    if (this.mode === "coop" && this.isHost) {
      this.webrtc?.broadcast({ type: "event", event: "pop", x: this.rx, z: this.rz });
    }
  }

  private triggerBearFartVisuals(seatIndex: number, forcedVariant?: number, forcedStrength?: FartStrength): number {
    const { x: ox, y: oz } = this.raftRig.bears[seatIndex].outwardLocal;
    const cosA = Math.cos(this.raftAngle);
    const sinA = Math.sin(this.raftAngle);
    const outX = ox * cosA + oz * sinA;
    const outZ = -ox * sinA + oz * cosA;

    const nozzle = new THREE.Vector3();
    this.raftRig.getBearNozzleWorldPos(seatIndex, nozzle);
    this.particles.spawnFartCloud(nozzle.x, Math.max(0.42, nozzle.y), nozzle.z, outX, outZ, 4);
    this.particles.spawnRipple(nozzle.x + outX * 0.4, nozzle.z + outZ * 0.4, 0.45, 2.2, 0.65);

    const boosting = this.seatBoost[this.mode === "solo" ? 0 : seatIndex]?.active ?? false;
    this.cameraShake = Math.max(this.cameraShake, boosting ? 0.20 : 0.14);
    const strength = forcedStrength ?? fartStrengthForSpeed(Math.hypot(this.vx, this.vz), boosting);
    return this.sound.playFart(seatIndex, strength, forcedVariant);
  }

  private getSeatName(seatIndex: number): string {
    if (this.mode === "solo") {
      if (seatIndex === 0) return this.localNickname || "You";
      return BEAR_SLOTS[seatIndex].defaultName;
    }
    const found = this.roomPlayers.find((p) => p.seatIndex === seatIndex);
    return found?.nickname ?? "Empty seat";
  }

  private getActiveTeamNames(): string[] {
    if (this.mode === "solo") return [this.localNickname || "Solo Bear"];
    return this.roomPlayers.map((p) => p.nickname);
  }

  private readCoopInput() {
    return {
      thrust: this.keys.has("Space") || this.keys.has("KeyW") || this.keys.has("ArrowUp") ||
        this.mouseFartPointer !== null || this.touchAction.thrust,
      boost: this.keys.has("KeyB") || this.touchAction.boost,
      brake: this.keys.has("KeyS") || this.keys.has("ArrowDown") ||
        this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.touchAction.brake,
      turn: Math.sign(Number(this.keys.has("KeyA") || this.keys.has("ArrowLeft")) -
        Number(this.keys.has("KeyD") || this.keys.has("ArrowRight")) + this.touchAction.turn)
    };
  }

  private sendGuestInput(farting: boolean, braking: boolean, lean: number, boost = false): void {
    const host = this.roomPlayers.find((player) => player.isHost);
    if (!host) return;
    const packet: PlayerInputPacket = {
      type: "input", playerId: this.localPlayerId, seatIndex: this.localSeatIndex, farting, braking, lean, boost
    };
    this.webrtc?.sendTo(host.playerId, packet);
  }

  private computeLocalAndSeatInputs(dt: number): {
    farting: boolean[];
    braking: boolean[];
    leans: number[];
    boosts: boolean[];
  } {
    const farting = Array<boolean>(this.seatCount).fill(false);
    const braking = Array<boolean>(this.seatCount).fill(false);
    const leans = Array<number>(this.seatCount).fill(0);
    const boosts = Array<boolean>(this.seatCount).fill(false);

    if (this.mode === "solo") {
      const up = this.keys.has("KeyW") || this.keys.has("ArrowUp") || this.touchAction.vertical > 0;
      const down = this.keys.has("KeyS") || this.keys.has("ArrowDown") || this.touchAction.vertical < 0;
      const left = this.keys.has("KeyA") || this.keys.has("ArrowLeft") || this.touchAction.horizontal < 0;
      const right = this.keys.has("KeyD") || this.keys.has("ArrowRight") || this.touchAction.horizontal > 0;
      const brakeKey = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.touchAction.brake;
      const spin = Math.sign(Number(this.keys.has("KeyQ")) - Number(this.keys.has("KeyE")) + this.touchAction.turn);
      const boostRequested = this.keys.has("KeyB") || this.touchAction.boost;
      this.seatBoost[0] = stepBoost(this.seatBoost[0], boostRequested, !brakeKey && !this.finished, dt);
      const boost = this.seatBoost[0].active;
      const megaBoost = this.keys.has("Space") || this.touchAction.thrust || (boost && !up && !down && !left && !right);

      if (this.soloScheme === "smart") {
        // Desired thrust direction relative to camera forward & right!
        const camFx = this.camForward.x;
        const camFz = this.camForward.y;
        const camRx = -camFz;
        const camRz = camFx;

        let desX = 0;
        let desZ = 0;
        if (up || megaBoost) {
          desX += camFx;
          desZ += camFz;
        }
        if (down) {
          desX -= camFx;
          desZ -= camFz;
        }
        if (right) {
          desX += camRx;
          desZ += camRz;
        }
        if (left) {
          desX -= camRx;
          desZ -= camRz;
        }

        const mag = Math.hypot(desX, desZ);
        if (mag > 0.1) {
          desX /= mag;
          desZ /= mag;
          const cosA = Math.cos(this.raftAngle);
          const sinA = Math.sin(this.raftAngle);
          // Fire any bear whose thrust vector aligns positively with desired direction!
          for (let s = 0; s < this.seatCount; s++) {
            const { x: ox, y: oz } = this.raftRig.bears[s].outwardLocal;
            const thrustX = -(ox * cosA + oz * sinA);
            const thrustZ = -(-ox * sinA + oz * cosA);
            const dot = thrustX * desX + thrustZ * desZ;
            if (dot > 0.32) {
              farting[s] = true;
            }
          }
        }

      } else {
        // 4-Bear Direct Chaos Mode: each key fires a specific bear seat directly!
        farting[0] = up || this.keys.has("Digit1") || megaBoost;
        farting[1] = right || this.keys.has("Digit2");
        farting[2] = down || this.keys.has("Digit3");
        farting[3] = left || this.keys.has("Digit4");
      }
      if (brakeKey) braking.fill(true);
      leans[0] = spin;
      for (let i = 0; i < this.seatCount; i++) boosts[i] = boost && farting[i];
      return { farting, braking, leans, boosts };
    }

    // CO-OP MULTIPLAYER MODE
    const { thrust: localFart, brake: localBrake, turn: localLean, boost: localBoost } = this.readCoopInput();
    if (!this.isHost) {
      this.netSyncAccum += dt;
      if (this.netSyncAccum >= 0.033) {
        this.netSyncAccum = 0;
        this.sendGuestInput(localFart, localBrake, localLean, localBoost);
      }
      return { farting: this.seatFarting, braking: this.seatBraking, leans, boosts };
    }

    // Host combines own seat + remote seats
    const now = performance.now();
    for (let s = 0; s < this.seatCount; s++) {
      let boostRequested = false;
      if (s === this.localSeatIndex) {
        farting[s] = localFart;
        braking[s] = localBrake;
        leans[s] = localLean;
        boostRequested = localBoost;
      } else {
        const rem = this.roomPlayers.some((player) => player.seatIndex === s) ? this.remoteInputs.get(s) : undefined;
        if (rem && now - rem.updatedAt < 1200) {
          farting[s] = rem.farting;
          braking[s] = rem.braking;
          leans[s] = rem.lean;
          boostRequested = rem.boost;
        }
      }
      this.seatBoost[s] = stepBoost(this.seatBoost[s], boostRequested, !braking[s] && !this.finished, dt);
      boosts[s] = this.seatBoost[s].active;
      if (boosts[s]) farting[s] = true;
    }
    return { farting, braking, leans, boosts };
  }

  private stepHostSimulation(dt: number): void {
    this.worldTime += dt;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerText = null;
    }

    // Handle Pop Respawn Delay
    if (this.popTimer > 0) {
      this.popTimer -= dt;
      if (this.popTimer <= 0) {
        this.popTimer = 0;
        this.respawnAtCheckpoint(this.checkpointIndex, true);
      }
      return;
    }

    if (this.runActive && !this.finished) {
      this.elapsedMs += dt * 1000;
    }

    const { farting, braking, leans, boosts } = this.computeLocalAndSeatInputs(dt);
    const cosA = Math.cos(this.raftAngle);
    const sinA = Math.sin(this.raftAngle);

    let activeBrakeCount = 0;
    let totalLean = 0;

    for (let s = 0; s < this.seatCount; s++) {
      this.seatFartCooldown[s] = Math.max(0, this.seatFartCooldown[s] - dt);
      const wantsFart = farting[s] && (boosts[s] || this.seatPressure[s] > 0.06);

      this.seatFarting[s] = wantsFart;
      this.seatBraking[s] = braking[s];
      if (braking[s]) activeBrakeCount++;
      totalLean += leans[s];

      if (wantsFart) {
        // Consume gas pressure gently while holding, recharges fast on release!
        this.seatPressure[s] = Math.max(0, this.seatPressure[s] - dt * 0.34);

        const { x: ox, y: oz } = this.raftRig.bears[s].outwardLocal;
        const outX = ox * cosA + oz * sinA;
        const outZ = -ox * sinA + oz * cosA;

        // Newton's 3rd Law: Farting outward pushes the raft in OPPOSITE direction!
        const thrustAcc = (this.mode === "solo" ? 13.8 : 16.5) * (boosts[s] ? 1.75 : 1);
        this.vx -= outX * thrustAcc * dt;
        this.vz -= outZ * thrustAcc * dt;

        // Subtle organic spin wobble for comedic co-op feel
        this.angularVel += (Math.sin(this.worldTime * 4.5 + s * 1.7) * 0.42) * dt;

        if (this.seatFartCooldown[s] <= 0) {
          this.seatFartCooldown[s] = 0.24;
          const fartStrength = fartStrengthForSpeed(Math.hypot(this.vx, this.vz), boosts[s]);
          const variant = this.triggerBearFartVisuals(s, undefined, fartStrength);
          if (this.mode === "coop" && this.isHost) {
            this.webrtc?.broadcast({ type: "event", event: "fart", seatIndex: s, variant, fartStrength });
          }
        }
      } else {
        this.seatPressure[s] = Math.min(1, this.seatPressure[s] + dt * 0.58);
      }
    }

    // Lean / Spin Torque
    if (Math.abs(totalLean) > 0.05) {
      this.angularVel += totalLean * 2.6 * dt;
    }

    // Optional course mechanics run on the authoritative host; guests animate
    // the same props using the synchronized world clock.
    if (this.upgradeRuntime && !this.finished) {
      const state = { rx: this.rx, rz: this.rz, vx: this.vx, vz: this.vz, angularVel: this.angularVel };
      const result = this.upgradeRuntime.stepPhysics(state, this.worldTime, dt);
      this.rx = state.rx; this.rz = state.rz;
      this.vx = state.vx; this.vz = state.vz; this.angularVel = state.angularVel;
      if (result.bounced) {
        this.sound.playWaterSplash(0.5);
        this.particles.spawnRipple(this.rx, this.rz, 1.2, 3.8, 0.65);
      }
      if (result.poppedReason) { this.triggerPop(result.poppedReason); return; }
    }

    // Water Drag & Braking
    const linearDrag = activeBrakeCount > 0 ? 4.4 : 1.55;
    const damp = Math.exp(-linearDrag * dt);
    this.vx *= damp;
    this.vz *= damp;
    this.angularVel *= Math.exp(-3.4 * dt);

    // Cap top speed so obstacles stay fair & readable
    const speed = Math.hypot(this.vx, this.vz);
    const maxSpeed = boosts.some(Boolean) ? 23 : 16.5;
    if (speed > maxSpeed) {
      this.vx = (this.vx / speed) * maxSpeed;
      this.vz = (this.vz / speed) * maxSpeed;
    }

    // Integrate Position & Rotation
    this.rx += this.vx * dt;
    this.rz += this.vz * dt;
    this.raftAngle += this.angularVel * dt;

    // Gentle water trail ripples
    this.rippleAccum += dt * (1 + speed * 0.35);
    if (this.rippleAccum > 0.32) {
      this.rippleAccum = 0;
      this.particles.spawnRipple(this.rx, this.rz, 1.45, 3.1, 0.85);
    }

    // Track Localization & Collision Checks
    const loc = findNearestTrackSample(this.layout.samples, this.rx, this.rz, this.nearestSampleIdx);
    this.nearestSampleIdx = loc.sample.index;

    // Start Timer when crossing START archway
    if (!this.runActive && !this.finished && loc.sample.index >= this.layout.startLineIndex) {
      this.runActive = true;
      this.sound.playCountdown(true);
      this.showBanner("GO! TOOT TO THE FINISH!", "countdown", 1.8);
    }

    // Checkpoints progression
    for (let i = this.checkpointIndex + 1; i < this.layout.checkpoints.length; i++) {
      const cp = this.layout.checkpoints[i];
      if (loc.sample.index >= cp.sampleIndex) {
        this.checkpointIndex = i;
        this.trackRig.setCheckpointActivated(i);
        this.sound.playCheckpoint();
        this.showBanner(`CHECKPOINT ${i}/${this.layout.checkpoints.length - 1}: ${cp.label}`, "success", 2.3);
        if (this.mode === "coop" && this.isHost) {
          this.webrtc?.broadcast({ type: "event", event: "checkpoint", checkpointIndex: i });
        }
      }
    }

    // Finish Line check
    if (!this.finished && loc.sample.index >= this.layout.finishLineIndex) {
      this.finished = true;
      this.runActive = false;
      this.sound.playVictoryFanfare();
      this.particles.spawnVictoryConfetti(this.rx, this.rz);
      this.showBanner("FINISH! SQUAD VICTORY!", "success", 5.0);
      if (this.mode === "coop" && this.isHost) {
        this.webrtc?.broadcast({ type: "event", event: "finish", timeMs: this.elapsedMs });
      }
      this.onRunFinished({
        timeMs: Math.round(this.elapsedMs),
        popsCount: this.popsCount,
        mode: this.mode,
        levelId: this.levelId,
        teamNames: this.getActiveTeamNames(),
        playerCount: this.mode === "solo" ? 1 : Math.max(1, this.roomPlayers.length)
      });
    }

    // 1. Canal Wall / Spiked Border Collision
    const safeWallLimit = loc.sample.halfWidth - (loc.sample.hasSpikes ? SPIKE_BORDER_INSET + 0.12 : 0.2);
    if (Math.abs(loc.lateral) + RAFT_RADIUS > safeWallLimit) {
      if (loc.sample.hasSpikes && !this.finished) {
        this.triggerPop("SPIKED WALL");
        return;
      } else {
        // Soft bounce inside Start & Finish lagoons
        const sign = Math.sign(loc.lateral) || 1;
        const clampedLat = sign * (safeWallLimit - RAFT_RADIUS);
        const corr = clampedLat - loc.lateral;
        this.rx += loc.sample.nx * corr;
        this.rz += loc.sample.nz * corr;
        const vn = this.vx * loc.sample.nx + this.vz * loc.sample.nz;
        if (vn * sign > 0) {
          this.vx -= 1.45 * vn * loc.sample.nx;
          this.vz -= 1.45 * vn * loc.sample.nz;
        }
      }
    }

    // Keep raft inside Start/Finish end-caps
    if (loc.sample.index === 0 && loc.along < -2.0) {
      this.rz = Math.min(this.rz, this.layout.samples[0].z + 1.5);
      this.vz = Math.min(0, this.vz);
    }

    if (this.finished) return;

    // 2. Corner Boulders Collision
    for (const b of this.layout.boulders) {
      const dist = Math.hypot(this.rx - b.x, this.rz - b.z);
      if (dist < RAFT_RADIUS + b.radius - 0.32) {
        // Bounce off smooth boulders with splash!
        const nx = (this.rx - b.x) / (dist || 1);
        const nz = (this.rz - b.z) / (dist || 1);
        const overlap = RAFT_RADIUS + b.radius - 0.32 - dist;
        this.rx += nx * overlap;
        this.rz += nz * overlap;
        const vn = this.vx * nx + this.vz * nz;
        if (vn < 0) {
          this.vx -= 1.7 * vn * nx;
          this.vz -= 1.7 * vn * nz;
          this.sound.playWaterSplash(0.5);
        }
      }
    }

    // 3. Double Spiked Gates Collision
    for (const g of this.layout.doubleGates) {
      const dx = this.rx - g.x;
      const dz = this.rz - g.z;
      const along = dx * g.tx + dz * g.tz;
      if (Math.abs(along) < RAFT_RADIUS + 0.55) {
        const lat = dx * g.nx + dz * g.nz;
        const open = getGateOpenFactor(g, this.worldTime);
        // When open=1, doors swing ~80 degrees leaving wide central opening
        const clearGapHalf = open * (g.halfWidth * 0.88);
        if (Math.abs(lat) + RAFT_RADIUS - 0.32 > clearGapHalf) {
          this.triggerPop("SPIKED GATE");
          return;
        }
      }
    }

    // 4. Overhead Spiked Crushers Collision
    for (const c of this.layout.crushers) {
      const st = getCrusherState(c, this.worldTime);
      if (!st.isLethal) continue;
      const dx = this.rx - c.x;
      const dz = this.rz - c.z;
      const along = dx * c.tx + dz * c.tz;
      const lat = dx * c.nx + dz * c.nz;
      if (Math.abs(along) < RAFT_RADIUS + 0.82 && Math.abs(lat) < c.halfWidth) {
        this.triggerPop("OVERHEAD CRUSHER");
        return;
      }
    }

    // 5. Floating Spiked Mines Collision
    for (const m of this.layout.mines) {
      const pos = getMinePosition(m, this.worldTime);
      const dist = Math.hypot(this.rx - pos.x, this.rz - pos.z);
      if (dist < RAFT_RADIUS + m.radius - 0.25) {
        this.triggerPop("SPIKED MINE");
        return;
      }
    }
  }

  private updateCamera(dt: number): void {
    const sample = this.layout.samples[this.nearestSampleIdx] ?? this.layout.samples[0];
    // Look smoothly ahead along the canal tangent so turns & gates are always clearly visible
    const aheadIdx = Math.min(this.layout.samples.length - 1, this.nearestSampleIdx + 4);
    const ahead = this.layout.samples[aheadIdx];
    const desiredFwd = new THREE.Vector2(ahead.tx, ahead.tz).normalize();
    this.camForward.lerp(desiredFwd, Math.min(1, dt * 2.6)).normalize();

    const followDist = 15.8;
    const followHeight = this.touchScreen && this.camera.aspect < 1 ? 15 : 13.6;

    const targetPos = new THREE.Vector3(
      this.rx - this.camForward.x * followDist,
      followHeight,
      this.rz - this.camForward.y * followDist
    );

    const targetLook = new THREE.Vector3(
      this.rx + this.camForward.x * 5.2,
      0.8,
      this.rz + this.camForward.y * 5.2
    );

    this.camPos.lerp(targetPos, Math.min(1, dt * 5.5));
    this.camLook.lerp(targetLook, Math.min(1, dt * 6.5));

    // Apply juicy camera shake on big farts, crusher slams & raft pops
    if (this.cameraShake > 0.005) {
      const sx = (Math.random() - 0.5) * this.cameraShake * 1.1;
      const sy = (Math.random() - 0.5) * this.cameraShake * 0.9;
      this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.6);
    } else {
      this.camera.position.copy(this.camPos);
    }

    this.camera.lookAt(this.camLook);
    void sample;
  }

  private emitHudSnapshot(): void {
    const progress = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          ((this.nearestSampleIdx - this.layout.startLineIndex) /
            Math.max(1, this.layout.finishLineIndex - this.layout.startLineIndex)) *
            100
        )
      )
    );

    const seats = Array.from({ length: this.seatCount }, (_, i): SeatDisplayState => {
      const isHuman =
        this.mode === "solo" ? i === 0 : this.roomPlayers.some((p) => p.seatIndex === i);
      const isLocal = this.mode === "solo" ? i === 0 : i === this.localSeatIndex;
      return {
        seatIndex: i,
        name: this.getSeatName(i),
        isLocal,
        isHuman,
        farting: this.seatFarting[i],
        braking: this.seatBraking[i],
        speaking: this.seatSpeaking[i],
        pressure: this.seatPressure[i]
      };
    });

    this.onHudUpdate({
      elapsedMs: this.elapsedMs,
      runActive: this.runActive,
      finished: this.finished,
      checkpointIndex: this.checkpointIndex,
      totalCheckpoints: this.layout.checkpoints.length - 1,
      popsCount: this.popsCount,
      speed: Math.hypot(this.vx, this.vz),
      boostCharge: this.seatBoost[this.mode === "solo" ? 0 : this.localSeatIndex]?.charge ?? 1,
      boosting: this.seatBoost[this.mode === "solo" ? 0 : this.localSeatIndex]?.active ?? false,
      boostLocked: this.seatBoost[this.mode === "solo" ? 0 : this.localSeatIndex]?.locked ?? false,
      progressPercent: progress,
      bannerText: this.bannerText,
      bannerTone: this.bannerTone,
      seats
    });
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    if (this.mode === "solo" || this.isHost) {
      this.stepHostSimulation(dt);
      if (this.mode === "coop" && this.isHost) {
        this.netSyncAccum += dt;
        if (this.netSyncAccum >= 0.033) {
          this.netSyncAccum = 0;
          const snap: WorldSnapshotPacket = {
            type: "snapshot",
            x: this.rx,
            z: this.rz,
            vx: this.vx,
            vz: this.vz,
            angle: this.raftAngle,
            angularVel: this.angularVel,
            elapsedMs: this.elapsedMs,
            runActive: this.runActive,
            checkpointIndex: this.checkpointIndex,
            trackSampleIndex: this.nearestSampleIdx,
            popsCount: this.popsCount,
            popTimer: this.popTimer,
            worldTime: this.worldTime,
            seatFarting: [...this.seatFarting],
            seatBraking: [...this.seatBraking],
            seatPressure: [...this.seatPressure],
            seatBoost: this.seatBoost.map(b => ({ ...b })),
            finished: this.finished
          };
          this.webrtc?.broadcast(snap);
        }
      }
    } else {
      // Client mode: stream local inputs & smoothly advance local clock
      this.worldTime += dt;
      this.computeLocalAndSeatInputs(dt);
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) this.bannerText = null;
      }
    }

    // Update 3D Raft Transform & Bear Animations + Nametags
    this.raftRig.root.position.set(this.rx, 0, this.rz);
    this.raftRig.root.rotation.y = this.raftAngle;
    this.raftRig.updateAnimations(this.worldTime, this.seatFarting, this.seatBraking, Math.hypot(this.vx, this.vz));

    for (let i = 0; i < this.seatCount; i++) {
      if (!this.raftRig.bears[i].group.visible) continue;
      const isLocal = this.mode === "solo" ? i === 0 : i === this.localSeatIndex;
      this.raftRig.updateNametag(i, this.getSeatName(i), this.seatSpeaking[i], isLocal);
    }

    // Update Obstacles & Particles
    this.trackRig.updateObstacles(
      this.worldTime,
      this.rx,
      this.rz,
      (distFactor, cx, cz) => {
        this.sound.playCrusherSlam(distFactor);
        this.particles.spawnRipple(cx, cz, 1.5, 6.2, 0.9);
        if (distFactor > 0.35) this.cameraShake = Math.max(this.cameraShake, distFactor * 0.35);
      },
      (distFactor) => {
        this.sound.playGateClank(distFactor);
      }
    );

    this.upgradeRuntime?.updateVisuals(this.worldTime, this.rx, this.rz);
    this.particles.update(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);

    // Emit HUD updates at ~15Hz so React UI stays silky smooth
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.066) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.handlePointerDown);
    canvas.removeEventListener("pointerup", this.handlePointerUp);
    canvas.removeEventListener("pointercancel", this.handlePointerUp);
    canvas.removeEventListener("lostpointercapture", this.handlePointerUp);
    window.removeEventListener("blur", this.clearInputs);
    window.removeEventListener("pagehide", this.clearInputs);
    document.removeEventListener("visibilitychange", this.handleVisibility);
    this.clearInputs();
    this.resizeObserver.disconnect();
    this.sound.dispose();
    // Dispose GPU resources once per mesh/material/texture when changing courses.
    const resources = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
        resources.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          resources.add(material);
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) resources.add(value);
        }
      }
    });
    for (const resource of resources) resource.dispose();
    this.upgradeRuntime?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

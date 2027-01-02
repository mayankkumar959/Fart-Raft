import * as THREE from "three";
import { balancedCrewDirections, screenThrustDirection, type ThrustDirection } from "./fixedCoop";
import { BEAR_SLOTS, MAX_COOP_PLAYERS, SOLO_SEATS, isRaftSeat, type RoomPlayer } from "@/lib/types";
import type { GameEventPacket, NetPacket, PlayerInputPacket, WebRTCManager, WorldSnapshotPacket } from "@/lib/webrtc";
import { computeComedyAwards, computeRunMedal, type SeatTelemetry } from "./features/awards";
import {
  CALLOUT_OPTIONS,
  DEFAULT_COSMETICS,
  DEFAULT_MUTATORS,
  ORIGINAL_COURSE_ID,
  getCourseCatalogEntry,
  reverseCourseLayout,
  sanitizeMutators,
  type CalloutId,
  type CosmeticsConfig,
  type MutatorConfig
} from "./features/catalog";
import { getFartTrailColors } from "./features/cosmetics";
import {
  createGhostRaftController,
  createRivalRaftController,
  type GhostRaftController,
  type GhostSample,
  type RivalRaftController
} from "./features/ghostAndRival";
import { createChiliPickupManager, type ChiliPickupManager } from "./features/pickups";
import {
  applyLevelVisualTheme,
  createLevelUpgradeRuntime,
  prepareLayoutForUpgrades,
  type LevelUpgradeRuntime
} from "./levels/upgrades/optionalUpgrades";
import { ParticleSystem } from "./ParticleSystem";
import { AdaptiveGraphics, FixedStepClock, GRAPHICS, renderPixelRatio, SnapshotMotion } from "./smoothPlay";
import { mergeRemotePress, remotePressActive, hostSyncPaused, validRunId, type RemotePress } from "./matchContinuity";
import { buildRaftRig, type RaftRig } from "./RaftBuilder";
import { SoundEngine } from "./SoundEngine";
import { fartStrengthForSpeed, isFartStrength, type FartStrength } from "./fartSamples";
import { freshBoost, stepBoost, type BoostState } from "./boost";
import { buildTrackScene, type TrackSceneRig } from "./TrackBuilder";
import {
  findNearestTrackSample,
  getCrusherState,
  getGateOpenFactor,
  getMinePosition,
  RAFT_RADIUS,
  SPIKE_BORDER_INSET,
  type CourseLayout
} from "./TrackData";
import { isCourseId, type CourseId } from "@/lib/courseIds";
import { NEUTRAL_TOUCH_INPUT, type GameHudState, type GameMode, type RunFinishSummary, type SeatDisplayState, type SoloControlScheme, type TouchDriveInput } from "./types";

const SPICY_FLAME_COLORS = [0xff4500, 0xff7b00, 0xffd000, 0xe11d48] as const;

export interface GameEngineConfig {
  container: HTMLElement;
  levelId?: string;
  layout?: CourseLayout;
  mode: GameMode;
  matchEpoch?: number;
  mutators?: Partial<MutatorConfig>;
  cosmetics?: CosmeticsConfig;
  topGhostPath?: GhostSample[] | null;
  localPlayerId: string;
  localNickname: string;
  localSeatIndex: number;
  isHost: boolean;
  roomPlayers: RoomPlayer[];
  soloScheme: SoloControlScheme;
  webrtc?: WebRTCManager | null;
  onHudUpdate: (hud: GameHudState) => void;
  onRunReset: () => void;
  onRunStarted?: () => void;
  onRunFinished: (summary: RunFinishSummary) => void;
}

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private resizeObserver: ResizeObserver;

  private readonly courseName: string;
  private readonly mutators: MutatorConfig;
  private readonly cosmetics: CosmeticsConfig;
  private readonly fartTrailColors: readonly number[];

  private layout: CourseLayout;
  private readonly levelId: CourseId;
  private upgradeRuntime?: LevelUpgradeRuntime;
  private trackRig: TrackSceneRig;
  private chiliManager: ChiliPickupManager;
  private ghostRaft: GhostRaftController;
  private rivalRaft: RivalRaftController;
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
  private onRunStarted?: () => void;
  private onRunFinished: (summary: RunFinishSummary) => void;

  // Physics State (Host-Authoritative)
  private rx = 0;
  private rz = 6;
  private vx = 0;
  private vz = 0;
  private raftAngle = 0;
  private coopHeading = 0;
  private coopDirections: ThrustDirection[] = [];
  private angularVel = 0;
  private nearestSampleIdx = 4;

  // Progression, Pickups, Sync Combos & Timers
  private worldTime = 0;
  private elapsedMs = 0;
  private runActive = false;
  private finished = false;
  private checkpointIndex = 0;
  private popsCount = 0;
  private popTimer = 0;
  private spicyTimer = 0;
  private syncComboCount = 0;
  private syncCooldown = 0;
  private chilisGrabbed = 0;
  private cameraShake = 0;
  private bannerText: string | null = "CROSS START TO BEGIN!";
  private bannerTone: GameHudState["bannerTone"] = "info";
  private bannerTimer = 3.0;

  // Seat Input, Gas Pressure & Comedy Award Telemetry
  private readonly seatCount: number;
  private seatFarting: boolean[];
  private prevSeatFarting: boolean[];
  private seatBraking: boolean[];
  private seatPressure: number[];
  private seatBoost: BoostState[];
  private seatSpeaking: boolean[];
  private seatFartCooldown: number[];
  private seatFartStartAt: number[];
  private seatLastFartAt: number[];
  private seatFartSeconds: number[];
  private seatBrakeSeconds: number[];
  private seatBlameScore: number[];
  private seatSyncTriggers: number[];
  private remoteInputs: Map<number, RemotePress> = new Map();

  // Ghost Recording
  private recordedGhost: GhostSample[] = [];
  private finishDetails: Pick<GameEventPacket, "medal" | "awards"> | null = null;
  private calloutTimes = new Map<number, number>();
  private ghostSampleAccum = 0;
  private ghostSampleInterval = 0.5;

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
  private lastNetworkMs = -Infinity;
  private readonly fixedClock = new FixedStepClock();
  private readonly remoteMotion = new SnapshotMotion();
  private readonly graphics = new AdaptiveGraphics(this.touchScreen);
  private readonly matchEpoch: number;
  private runId = 0;
  private inputSession = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  private pressCount = 0;
  private lastHostSnapshotAt = -Infinity;
  private hostSuspended = false;
  private hostPauseSignaled = false;
  private guestPaused = true;
  private lastGuestInputMs = -Infinity;
  private lastGuestFart: boolean | null = null;
  private lastSnapshotPopCount = -1;
  private lastSnapshotPopping = false;
  private lastSnapshotElapsed = 0;
  private cameraCenter = new THREE.Vector3();
  private guestHasPose = false;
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
    this.matchEpoch = cfg.matchEpoch ?? 0;
    this.runId = cfg.mode === "solo" || cfg.isHost ? 1 : 0;
    this.seatCount = this.mode === "solo" ? SOLO_SEATS : MAX_COOP_PLAYERS;
    this.seatFarting = Array<boolean>(this.seatCount).fill(false);
    this.prevSeatFarting = Array<boolean>(this.seatCount).fill(false);
    this.seatBraking = Array<boolean>(this.seatCount).fill(false);
    this.seatSpeaking = Array<boolean>(this.seatCount).fill(false);
    this.seatPressure = Array<number>(this.seatCount).fill(1);
    this.seatBoost = Array.from({ length: this.seatCount }, freshBoost);
    this.seatFartCooldown = Array<number>(this.seatCount).fill(0);
    this.seatFartStartAt = Array<number>(this.seatCount).fill(-10);
    this.seatLastFartAt = Array<number>(this.seatCount).fill(-10);
    this.seatFartSeconds = Array<number>(this.seatCount).fill(0);
    this.seatBrakeSeconds = Array<number>(this.seatCount).fill(0);
    this.seatBlameScore = Array<number>(this.seatCount).fill(0);
    this.seatSyncTriggers = Array<number>(this.seatCount).fill(0);

    const courseEntry = getCourseCatalogEntry(cfg.levelId ?? ORIGINAL_COURSE_ID);
    this.levelId = isCourseId(courseEntry.levelId) ? courseEntry.levelId : "original";
    this.courseName = courseEntry.name;
    this.mutators = sanitizeMutators(cfg.mutators ?? DEFAULT_MUTATORS);
    this.cosmetics = cfg.cosmetics ?? DEFAULT_COSMETICS;
    this.fartTrailColors = getFartTrailColors(this.cosmetics.fartTrail);

    this.soloScheme = cfg.soloScheme;
    this.localPlayerId = cfg.localPlayerId;
    this.localNickname = cfg.localNickname;
    this.localSeatIndex = cfg.localSeatIndex;
    this.isHost = cfg.isHost;
    this.roomPlayers = cfg.roomPlayers;
    this.webrtc = cfg.webrtc ?? null;
    this.onHudUpdate = cfg.onHudUpdate;
    this.onRunReset = cfg.onRunReset;
    this.onRunStarted = cfg.onRunStarted;
    this.onRunFinished = cfg.onRunFinished;

    this.sound = new SoundEngine();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = GRAPHICS[this.graphics.quality].shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    // Scene & Sky/Theme
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.mutators.slipperyIce ? "#9ae6ff" : "#6bd0ff");
    this.scene.fog = new THREE.Fog(this.mutators.slipperyIce ? "#c7f2ff" : "#87dcff", 78, 195);
    if (courseEntry.visualTheme && !this.mutators.slipperyIce) {
      applyLevelVisualTheme(this.scene, courseEntry.visualTheme);
    }

    // Camera
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.5, 320);
    this.resizeRenderer();

    // Warm Cartoon Lighting
    const hemi = new THREE.HemisphereLight("#e0f7ff", "#f3a252", 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight("#fff8e6", 1.35);
    sun.position.set(45, 75, 35);
    sun.castShadow = true;
    const shadowResolution = 1024;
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

    // Build Course Layout (Base -> Optional Upgrades -> Optional Reverse Mutator)
    let builtLayout: CourseLayout = cfg.layout ?? courseEntry.buildBaseLayout();
    const useCourseUpgrades = this.mutators.courseUpgrades && Boolean(courseEntry.optionalUpgrades);
    if (useCourseUpgrades) {
      builtLayout = prepareLayoutForUpgrades(builtLayout, courseEntry.optionalUpgrades);
    }
    // Keep unreversed reference so optional upgrade props (bumpers/logs/buoys) stay on their exact designed banks in Reverse Mode!
    const upgradeRefLayout = builtLayout;
    if (this.mutators.reverseCourse) {
      builtLayout = reverseCourseLayout(builtLayout);
    }
    this.layout = builtLayout;

    // Build 3D World, Optional Upgrade Props, Pickups, Ghost, Rival & Raft
    this.trackRig = buildTrackScene(this.scene, this.layout, courseEntry.visualTheme);
    if (useCourseUpgrades) {
      this.upgradeRuntime = createLevelUpgradeRuntime(
        this.scene,
        upgradeRefLayout,
        courseEntry.optionalUpgrades,
        courseEntry.visualTheme
      );
    }
    this.chiliManager = createChiliPickupManager(this.scene, this.layout, this.mutators.spicyPickups, upgradeRefLayout, useCourseUpgrades ? courseEntry.optionalUpgrades : undefined);
    this.ghostRaft = createGhostRaftController(this.scene, cfg.topGhostPath);
    this.rivalRaft = createRivalRaftController(this.scene, this.layout, this.mutators.rivalRaft);

    if(this.mode==="coop"){
      this.coopDirections=balancedCrewDirections(this.roomPlayers.map(p=>p.seatIndex));
      const cp=this.layout.checkpoints[0];
      this.coopHeading=Math.atan2(-cp.tx,-cp.tz);
    }
    this.raftRig = buildRaftRig(this.seatCount, this.cosmetics, this.mode==="coop"?this.coopDirections.map(p=>p.seatIndex):undefined);
    this.scene.add(this.raftRig.root);
    this.refreshOccupiedSeats();
    this.particles = new ParticleSystem(this.scene);
    this.applyGraphicsQuality();

    // Spawn at Start Lagoon
    this.respawnAtCheckpoint(0, false);
    if (this.mutators.reverseCourse) {
      this.showBanner("REVERSE MODE! RACE BACK TO START!", "countdown", 3.2);
    } else if (this.mutators.ironman) {
      this.showBanner("IRONMAN MODE: ONE POP = FULL RESET!", "danger", 3.0);
    } else {
      this.showBanner(`${this.courseName.toUpperCase()} — CROSS START!`, "info", 2.8);
    }

    // Input Listeners
    this.handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest("input, textarea, select") ||
          (e.code === "Space" && target.closest("button, a, summary")))
      ) {
        return;
      }
      this.sound.unlock();
      const code = e.code;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) {
        e.preventDefault();
      }
      this.keys.add(code);
      if (code === "Space" && this.mode === "coop" && !this.isHost) this.flushGuestInput();

      if (code === "KeyR" && !e.repeat && (this.mode === "solo" || this.isHost)) {
        this.resetFullRun();
      }

      // Quick Callout hotkeys 1-4 in Co-op mode (Smart Solo also uses 1-4 for fun!)
      if (!e.repeat && (this.mode === "coop" || this.soloScheme === "smart")) {
        if (code === "Digit1") this.triggerLocalCallout("brake");
        else if (code === "Digit2") this.triggerLocalCallout("left");
        else if (code === "Digit3") this.triggerLocalCallout("right");
        else if (code === "Digit4") this.triggerLocalCallout("sorry");
      }
    };
    this.handleKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
      if (e.code === "Space" && this.mode === "coop" && !this.isHost) this.flushGuestInput();
    };
    this.handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      this.sound.unlock();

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

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private broadcastMatch(packet: WorldSnapshotPacket | GameEventPacket): void {
    this.webrtc?.broadcast({ ...packet, matchEpoch: this.matchEpoch, runId: this.runId });
  }

  public setNetworkManager(manager: WebRTCManager | null): void {
    if (this.webrtc === manager) return;
    this.webrtc = manager;
    this.lastNetworkMs = -Infinity;
    this.lastGuestInputMs = -Infinity;
    if (manager && !this.isHost) this.flushGuestInput(true);
  }

  private setGuestPaused(paused: boolean): void {
    if (this.guestPaused === paused) return;
    this.guestPaused = paused;
    this.clearInputs();
  }

  private setHostSuspended(paused: boolean): void {
    if (this.mode !== "coop" || !this.isHost || this.hostSuspended === paused) return;
    this.hostSuspended = paused;
    // Retain acknowledged press counters, but do not replay held thrust on resume.
    for (const [seat, press] of this.remoteInputs) {
      this.remoteInputs.set(seat, {...press, farting:false, pulseUntil:0, updatedAt:0});
    }
    this.seatFarting.fill(false);
    this.clearInputs();
    this.broadcastMatch({type:"event",event:"host_pause",paused});
    this.lastNetworkMs = -Infinity;
  }

  public setTopGhostPath(path: GhostSample[] | null): void {
    this.ghostRaft.setPath(path);
  }

  public triggerLocalCallout(calloutId: CalloutId): void {
    const opt = CALLOUT_OPTIONS.find((c) => c.id === calloutId);
    if (!opt) return;
    const seat = this.mode === "solo" ? 0 : this.localSeatIndex;
    if (!this.canCallout(seat)) return;
    this.raftRig.showCallout(seat, opt.bubbleText, opt.bgHex, 2.2);
    this.sound.playCallout(calloutId);
    if (this.mode === "coop") {
      this.broadcastMatch({
        type: "event",
        event: "callout",
        seatIndex: seat,
        calloutId
      });
    }
  }

  private canCallout(seat: number): boolean {
    const now = performance.now();
    if (now - (this.calloutTimes.get(seat) ?? -1000) < 650) return false;
    this.calloutTimes.set(seat, now);
    return true;
  }

  private resizeRenderer = (): void => {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.fov = this.touchScreen && height > width ? 62 : 52;
    this.camera.updateProjectionMatrix();
    const ratio = renderPixelRatio(width, height, window.devicePixelRatio || 1, this.graphics.quality);
    if (Math.abs(this.renderer.getPixelRatio() - ratio) > .001) this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height);
  };

  private applyGraphicsQuality(): void {
    const profile = GRAPHICS[this.graphics.quality];
    const changedShadows = this.renderer.shadowMap.enabled !== profile.shadows;
    this.renderer.shadowMap.enabled = profile.shadows;
    if (changedShadows) {
      this.scene.traverse(object => {
        if (object instanceof THREE.Mesh) {
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.needsUpdate = true;
        }
      });
    }
    this.particles.setBudget(profile.puffs, profile.ripples);
    this.resizeRenderer();
  }

  private clearInputs = (): void => {
    this.keys.clear();
    this.mouseFartPointer = null;
    this.touchAction = NEUTRAL_TOUCH_INPUT;
    if (this.mode === "coop" && !this.isHost) this.flushGuestInput(true);
  };

  private handleVisibility = (): void => {
    if (document.hidden) this.clearInputs();
    this.setHostSuspended(document.hidden);
    this.lastFrameMs = performance.now();
    this.fixedClock.reset();
    this.graphics.resetWindow();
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
    if (isHost !== this.isHost) {
      this.fixedClock.reset();
      this.remoteMotion.clear();
      this.guestHasPose = false;
    }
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
    if (this.mode === "coop" && !this.isHost && this.guestPaused) {
      this.touchAction = NEUTRAL_TOUCH_INPUT;
      return;
    }
    this.touchAction = input;
    if (input.thrust || input.boost || input.brake || input.horizontal || input.vertical || input.turn) this.sound.unlock();
    if (this.mode === "coop" && !this.isHost) {
      this.flushGuestInput();
    }
  }

  public handleIncomingPacket(fromPlayerId: string, packet: NetPacket): void {
    const sender = this.roomPlayers.find((player) => player.playerId === fromPlayerId);
    if (!sender || !packet || packet.matchEpoch !== this.matchEpoch || !validRunId(packet.runId)) return;
    if (packet.type === "input") {
      if (this.isHost && packet.runId === this.runId && isRaftSeat(packet.seatIndex) && sender.seatIndex === packet.seatIndex &&
          typeof packet.farting === "boolean" && typeof packet.braking === "boolean" &&
          (packet.boost === undefined || typeof packet.boost === "boolean") &&
          (packet.lean === -1 || packet.lean === 0 || packet.lean === 1)) {
        const received = mergeRemotePress(this.remoteInputs.get(packet.seatIndex), packet, performance.now(), this.hostSuspended);
        if (received) this.remoteInputs.set(packet.seatIndex, received);
      }
    } else if (packet.type === "snapshot") {
      if (
        !this.isHost &&
        sender.isHost &&
        packet.seatFarting?.length === this.seatCount &&
        packet.seatBraking?.length === this.seatCount &&
        packet.seatPressure?.length === this.seatCount
      ) {
        this.applyRemoteSnapshot(packet);
      }
    } else if (packet.type === "event") {
      // Only the authoritative host can advance a guest's run generation.
      if (!this.isHost && sender.isHost && packet.event === "reset" && packet.runId > this.runId) {
        this.beginRemoteRun(packet.runId);
        return;
      }
      if (packet.runId !== this.runId) return;
      // Allow any room member to display a quick callout bubble above their own bear
      if (packet.event === "callout" && packet.calloutId && sender.seatIndex === packet.seatIndex) {
        const opt = CALLOUT_OPTIONS.find((c) => c.id === packet.calloutId);
        if (opt && this.canCallout(sender.seatIndex)) {
          this.raftRig.showCallout(sender.seatIndex, opt.bubbleText, opt.bgHex, 2.2);
          this.sound.playCallout(opt.id);
        }
        return;
      }
      if (!this.isHost && sender.isHost) {
        if (packet.event === "host_pause" && typeof packet.paused === "boolean") {
          this.hostPauseSignaled = packet.paused;
          if (packet.paused) this.setGuestPaused(true);
          return;
        }
        // Finish details arrive in every authoritative finished snapshot; do
        // not let a delayed finish/reset event overwrite a new run.
        if (packet.event !== "finish" && packet.event !== "reset") this.applyRemoteEvent(packet);
      }
    }
  }

  private beginRemoteRun(runId: number): void {
    this.runId = runId;
    this.finished = false;
    this.runActive = false;
    this.remoteMotion.clear();
    this.guestHasPose = false;
    this.hostPauseSignaled = false;
    this.lastHostSnapshotAt = -Infinity;
    this.guestPaused = true;
    this.pressCount = 0;
    this.lastGuestFart = null;
    this.lastGuestInputMs = -Infinity;
    this.clearInputs();
    this.syncComboCount = 0; this.chilisGrabbed = 0; this.spicyTimer = 0;
    this.trackRig.setCheckpointActivated(0);
    this.chiliManager.resetAll();
    this.rivalRaft.reset();
    this.onRunReset();
    this.showBanner("RUN RESTARTED!", "info", 1.8);
  }

  private applyRemoteSnapshot(s: WorldSnapshotPacket): void {
    if (s.matchEpoch !== this.matchEpoch || !validRunId(s.runId) || s.runId < this.runId ||
        ![s.worldTime, s.x, s.z, s.vx, s.vz, s.elapsedMs, s.popTimer, s.popsCount].every(Number.isFinite)) return;
    if (s.runId > this.runId) this.beginRemoteRun(s.runId);
    this.lastHostSnapshotAt = performance.now();
    this.hostPauseSignaled = s.hostPaused === true;
    const popping = s.popTimer > 0;
    const discontinuity = !this.guestHasPose || s.popsCount !== this.lastSnapshotPopCount ||
      popping !== this.lastSnapshotPopping || s.elapsedMs + 500 < this.lastSnapshotElapsed;
    const snapped = this.remoteMotion.push({
      t: s.worldTime, x: s.x, z: s.z, vx: s.vx, vz: s.vz,
      rivalX: s.rivalX, rivalZ: s.rivalZ, rivalAngle: s.rivalAngle
    }, performance.now(), discontinuity);
    this.guestHasPose = true;
    this.setGuestPaused(this.hostPauseSignaled);
    this.lastSnapshotPopCount = s.popsCount;
    this.lastSnapshotPopping = popping;
    this.lastSnapshotElapsed = s.elapsedMs;
    if (snapped) {
      this.rx = s.x; this.rz = s.z; this.vx = s.vx; this.vz = s.vz;
      this.worldTime = s.worldTime;
    }
    this.raftAngle = this.mode==="coop"?this.coopHeading:s.angle;
    this.angularVel = this.mode==="coop"?0:s.angularVel;
    this.elapsedMs = s.elapsedMs;
    this.runActive = s.runActive;
    this.checkpointIndex = s.checkpointIndex;
    const sampleIndex = s.trackSampleIndex;
    this.nearestSampleIdx =
      sampleIndex !== undefined &&
      Number.isInteger(sampleIndex) &&
      sampleIndex >= 0 &&
      sampleIndex < this.layout.samples.length
        ? sampleIndex
        : findNearestTrackSample(this.layout.samples, s.x, s.z, this.nearestSampleIdx).sample.index;
    if (snapped) this.snapCoopCamera();
    this.popsCount = s.popsCount;
    this.popTimer = s.popTimer;
    this.spicyTimer = s.spicyTimer ?? 0;
    this.syncComboCount = s.syncComboCount ?? this.syncComboCount;
    this.chilisGrabbed = s.chilisGrabbed ?? this.chilisGrabbed;
    if (s.pickupCooldowns) this.chiliManager.applyCooldowns(s.pickupCooldowns);
    this.seatFarting = [...s.seatFarting];
    this.seatBraking = [...s.seatBraking];
    this.seatPressure = [...s.seatPressure];
    if (s.seatBoost?.length === this.seatCount && s.seatBoost.every(b => b &&
      Number.isFinite(b.charge) && b.charge >= 0 && b.charge <= 1 &&
      Number.isFinite(b.cooldown) && b.cooldown >= 0 && b.cooldown <= 2 &&
      typeof b.active === "boolean" && typeof b.locked === "boolean")) {
      this.seatBoost = s.seatBoost.map(b => ({ ...b }));
    }
    if (s.finished && !this.finished) this.applyRemoteEvent({type:"event",event:"finish",timeMs:s.elapsedMs,medal:s.medal,awards:s.awards});
    this.finished = s.finished;
    this.raftRig.root.visible = this.popTimer <= 0;
    this.trackRig.setCheckpointActivated(this.checkpointIndex);
  }

  private applyRemoteEvent(ev: GameEventPacket): void {
    if (ev.event === "fart" && isRaftSeat(ev.seatIndex)) {
      this.triggerBearFartVisuals(ev.seatIndex, ev.variant, isFartStrength(ev.fartStrength) ? ev.fartStrength : undefined);
    } else if (ev.event === "chili") {
      if (!this.mutators.spicyPickups) return;
      if (typeof ev.chiliId === "number") this.chiliManager.collectById(ev.chiliId);
      this.spicyTimer = 3.6;
      this.sound.playChiliPickup();
      this.particles.spawnChiliBurst(ev.x ?? this.rx, ev.z ?? this.rz);
      this.showBanner("SPICY TURBO FART! 3.6s!", "countdown", 1.8);
    } else if (ev.event === "sync") {
      this.syncComboCount = Math.max(this.syncComboCount, ev.comboCount ?? 0);
      this.sound.playSyncBoost();
      this.particles.spawnSyncShockwave(ev.x ?? this.rx, ev.z ?? this.rz);
      this.showBanner(`SYNC BOOST x${this.syncComboCount}!`, "countdown", 1.4);
    } else if (ev.event === "pop") {
      this.sound.playRaftPop();
      this.particles.spawnPopExplosion(ev.x ?? this.rx, ev.z ?? this.rz);
      this.cameraShake = 0.85;
      this.showBanner(
        this.mutators.ironman ? "IRONMAN POP! BACK TO START!" : "POPPED! Respawning...",
        "danger",
        1.4
      );
    } else if (ev.event === "checkpoint") {
      this.sound.playCheckpoint();
      const idx = ev.checkpointIndex ?? this.checkpointIndex;
      this.trackRig.setCheckpointActivated(idx);
      const cp = this.layout.checkpoints[idx];
      this.showBanner(`CHECKPOINT ${idx}/${this.layout.checkpoints.length - 1}: ${cp?.label ?? ""}`, "success", 2.2);
    } else if (ev.event === "finish") {
      if (this.finished) return;
      this.finished = true;
      this.sound.playVictoryFanfare();
      this.particles.spawnVictoryConfetti(this.rx, this.rz);
      this.showBanner("FINISH! SQUAD VICTORY!", "success", 4.0);
      const finalMs = Math.round(ev.timeMs ?? this.elapsedMs);
      this.onRunFinished({
        levelId: this.levelId,
        courseName: this.courseName,
        timeMs: finalMs,
        popsCount: this.popsCount,
        mode: this.mode,
        mutators: this.mutators,
        teamNames: this.getActiveTeamNames(),
        playerCount: Math.max(1, this.roomPlayers.length),
        medal: ev.medal ?? computeRunMedal(this.levelId, finalMs, this.popsCount),
        awards: ev.awards ?? [],
        syncCombos: this.syncComboCount,
        chilisGrabbed: this.chilisGrabbed
      });
    }
  }

  public resetFullRun(): void {
    if (this.mode === "coop" && !this.isHost) return;
    if (this.mode === "coop") {
      this.runId++;
      this.remoteInputs.clear();
      this.clearInputs();
    }
    this.onRunReset();
    this.elapsedMs = 0;
    this.runActive = false;
    this.finished = false;
    this.checkpointIndex = 0;
    this.popsCount = 0;
    this.popTimer = 0;
    this.spicyTimer = 0;
    this.syncComboCount = 0;
    this.syncCooldown = 0;
    this.chilisGrabbed = 0;
    this.finishDetails = null;
    this.recordedGhost = [];
    this.ghostSampleAccum = 0;
    this.ghostSampleInterval = 0.5;
    this.prevSeatFarting.fill(false);
    this.trackRig.setCheckpointActivated(0);
    this.seatPressure.fill(1);
    this.seatBoost = Array.from({ length: this.seatCount }, freshBoost);
    this.seatFartSeconds.fill(0);
    this.seatBrakeSeconds.fill(0);
    this.seatBlameScore.fill(0);
    this.seatSyncTriggers.fill(0);
    this.seatFartStartAt.fill(-10);
    this.seatLastFartAt.fill(-10);
    this.chiliManager.resetAll();
    this.rivalRaft.reset();
    this.seatFartCooldown.fill(0);
    this.seatFarting.fill(false);
    this.seatBraking.fill(false);
    this.respawnAtCheckpoint(0, false);
    this.showBanner("CROSS START TO BEGIN!", "info", 2.5);
    if (this.mode === "coop" && this.isHost) {
      this.broadcastMatch({ type: "event", event: "reset" });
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
    this.raftAngle = this.mode==="coop"?this.coopHeading:Math.atan2(-cp.tx,-cp.tz);
    this.angularVel = 0;
    this.nearestSampleIdx = cp.sampleIndex;
    this.raftRig.root.visible = true;
    this.raftRig.root.position.set(this.rx, 0, this.rz);
    this.raftRig.root.rotation.y = this.raftAngle;
    if (this.mode === "coop") this.snapCoopCamera();
    else this.camForward.set(cp.tx,cp.tz);
    if (playSplash) {
      this.sound.playWaterSplash(0.8);
      this.particles.spawnRipple(this.rx, this.rz, 1.0, 4.2, 0.9);
    }
  }

  private triggerPop(reason: string): void {
    if (this.popTimer > 0 || this.finished) return;
    this.popsCount += 1;
    this.popTimer = 1.28;
    this.seatFarting.fill(false);
    this.seatBraking.fill(false);
    this.prevSeatFarting.fill(false);
    this.seatBoost = this.seatBoost.map(b => ({ ...b, active: false }));
    this.spicyTimer = 0;
    this.vx = 0;
    this.vz = 0;
    this.angularVel = 0;
    this.raftRig.root.visible = false;
    this.cameraShake = 0.95;

    // Blame Tracker: credit anyone who fired thrust within 0.65s of the pop!
    for (let s = 0; s < this.seatCount; s++) {
      if (this.worldTime - this.seatLastFartAt[s] <= 0.65) {
        this.seatBlameScore[s] += 1;
      }
    }

    // Ironman Chaos Mutator: reset checkpoint back to Start Lagoon!
    if (this.mutators.ironman) {
      this.checkpointIndex = 0;
      this.trackRig.setCheckpointActivated(0);
    }

    this.sound.playRaftPop();
    this.particles.spawnPopExplosion(this.rx, this.rz);
    this.showBanner(
      this.mutators.ironman ? `IRONMAN POP (${reason})! BACK TO START!` : `POPPED BY ${reason}!`,
      "danger",
      1.4
    );

    if (this.mode === "coop" && this.isHost) {
      this.broadcastMatch({ type: "event", event: "pop", x: this.rx, z: this.rz });
    }
  }

  private triggerBearFartVisuals(seatIndex: number, forcedVariant?: number, forcedStrength?: FartStrength): number {
    const { x: ox, y: oz } = this.raftRig.bears[seatIndex].outwardLocal;
    const cosA = Math.cos(this.raftAngle);
    const sinA = Math.sin(this.raftAngle);
    const outX = ox * cosA + oz * sinA;
    const outZ = -ox * sinA + oz * cosA;

    const isSpicy = this.spicyTimer > 0;
    const palette = isSpicy ? SPICY_FLAME_COLORS : this.fartTrailColors;
    const nozzle = new THREE.Vector3();
    this.raftRig.getBearNozzleWorldPos(seatIndex, nozzle);
    this.particles.spawnFartCloud(
      nozzle.x,
      Math.max(0.42, nozzle.y),
      nozzle.z,
      outX,
      outZ,
      isSpicy ? 6 : 4,
      palette,
      isSpicy ? 1.28 : 1.0
    );
    this.particles.spawnRipple(
      nozzle.x + outX * 0.4,
      nozzle.z + outZ * 0.4,
      0.45,
      isSpicy ? 2.8 : 2.2,
      0.65,
      isSpicy ? 0xff7b00 : 0xffffff
    );

    const boosting = this.seatBoost[this.mode === "solo" ? 0 : seatIndex]?.active ?? false;
    this.cameraShake = Math.max(this.cameraShake, isSpicy ? 0.22 : boosting ? 0.20 : 0.14);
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

  private buildTelemetry(): SeatTelemetry[] {
    return Array.from({ length: this.seatCount }, (_, i) => ({
      seatIndex: i,
      name: this.getSeatName(i),
      isHuman: this.mode === "solo" ? i === 0 : this.roomPlayers.some((p) => p.seatIndex === i),
      fartSeconds: this.seatFartSeconds[i],
      brakeSeconds: this.seatBrakeSeconds[i],
      blameScore: this.seatBlameScore[i],
      syncTriggers: this.seatSyncTriggers[i],
      chilisGrabbed: this.chilisGrabbed
    }));
  }

  private readCoopInput() {
    return { thrust: this.keys.has("Space") || this.touchAction.thrust, boost:false, brake:false, turn:0 };
  }

  private flushGuestInput(force = false): void {
    if (this.mode !== "coop" || this.isHost || !this.guestHasPose || !validRunId(this.runId)) return;
    const host = this.roomPlayers.find((player) => player.isHost);
    if (!host) return;
    const farting = !this.guestPaused && !this.finished && this.popTimer <= 0 && this.readCoopInput().thrust;
    const now = performance.now();
    if (farting && this.lastGuestFart !== true) this.pressCount++;
    if (!force && farting === this.lastGuestFart && now - this.lastGuestInputMs < 50) return;
    this.lastGuestFart = farting;
    this.lastGuestInputMs = now;
    const packet: PlayerInputPacket = {
      type: "input", playerId: this.localPlayerId, seatIndex: this.localSeatIndex,
      farting, braking: false, lean: 0, boost: false,
      matchEpoch:this.matchEpoch, runId:this.runId, inputSession:this.inputSession, pressCount:this.pressCount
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
      const brakeKey =
        !this.mutators.noBrake &&
        (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.touchAction.brake);
      const spin = Math.sign(Number(this.keys.has("KeyQ")) - Number(this.keys.has("KeyE")) + this.touchAction.turn);
      const boostRequested = this.keys.has("KeyB") || this.touchAction.boost;
      this.seatBoost[0] = stepBoost(this.seatBoost[0], boostRequested, !brakeKey && !this.finished, dt);
      const boost = this.seatBoost[0].active;
      const megaBoost = this.keys.has("Space") || this.touchAction.thrust || (boost && !up && !down && !left && !right);

      if (this.soloScheme === "smart") {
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

    // Fixed-seat co-op: only the local bear's thrust is accepted.
    const { thrust: localFart } = this.readCoopInput();
    if (!this.isHost) {
      this.flushGuestInput();
      return { farting: this.seatFarting, braking, leans, boosts };
    }
    const now = performance.now();
    for (let s = 0; s < this.seatCount; s++) {
      if (!this.roomPlayers.some(p=>p.seatIndex===s)) continue;
      if (s === this.localSeatIndex) farting[s] = localFart;
      else {
        farting[s] = remotePressActive(this.remoteInputs.get(s), now);
      }
    }
    return { farting, braking, leans, boosts };
  }

  private stepHostSimulation(dt: number): void {
    this.worldTime += dt;
    if (this.spicyTimer > 0) this.spicyTimer = Math.max(0, this.spicyTimer - dt);
    if (this.syncCooldown > 0) this.syncCooldown = Math.max(0, this.syncCooldown - dt);

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerText = null;
    }

    // Continue the animation clock, but freeze the finished race's position,
    // timer and input state until a rematch.
    if (this.finished) return;

    // Count respawn time as part of the real race. Sample the ghost during
    // the pause too so recorded times remain aligned with the visible race.
    if (this.runActive && !this.finished) {
      this.elapsedMs += dt * 1000;
      this.ghostSampleAccum += dt;
      if (this.ghostSampleAccum >= this.ghostSampleInterval) {
        this.ghostSampleAccum = 0;
        if (this.recordedGhost.length >= 149) {
          this.recordedGhost = this.recordedGhost.filter((_, i) => i % 2 === 0);
          this.ghostSampleInterval *= 2;
        }
        this.recordedGhost.push({
          t: Math.round((this.elapsedMs / 1000) * 100) / 100,
          x: Math.round(this.rx * 100) / 100,
          z: Math.round(this.rz * 100) / 100,
          a: Math.round(this.raftAngle * 100) / 100
        });
      }
    }

    if (this.popTimer > 0) {
      this.seatFarting.fill(false);
      this.seatBraking.fill(false);
      this.popTimer -= dt;
      if (this.popTimer <= 0) {
        this.popTimer = 0;
        this.respawnAtCheckpoint(this.checkpointIndex, true);
      }
      return;
    }

    const { farting, braking, leans, boosts } = this.computeLocalAndSeatInputs(dt);
    const cosA = Math.cos(this.raftAngle);
    const sinA = Math.sin(this.raftAngle);

    let activeBrakeCount = 0;
    let totalLean = 0;
    let thrustSumX = 0;
    let thrustSumZ = 0;
    const isSpicy = this.spicyTimer > 0;
    const recentIgnitionSeats: number[] = [];

    for (let s = 0; s < this.seatCount; s++) {
      this.seatFartCooldown[s] = Math.max(0, this.seatFartCooldown[s] - dt);
      const wantsFart = farting[s] && (boosts[s] || this.seatPressure[s] > 0.06);

      // Detect rising edge of fart for Sync-Fart Combo!
      if (wantsFart && !this.prevSeatFarting[s]) {
        this.seatFartStartAt[s] = this.worldTime;
      }
      this.prevSeatFarting[s] = wantsFart;

      this.seatFarting[s] = wantsFart;
      this.seatBraking[s] = braking[s];
      if (braking[s]) {
        activeBrakeCount++;
        if (this.runActive && !this.finished) this.seatBrakeSeconds[s] += dt;
      }
      totalLean += leans[s];

      if (wantsFart) {
        if (this.runActive && !this.finished) {
          this.seatFartSeconds[s] += dt;
          this.seatLastFartAt[s] = this.worldTime;
        }
        if (this.worldTime - this.seatFartStartAt[s] <= 0.28) {
          recentIgnitionSeats.push(s);
        }

        const drainRate = isSpicy ? 0.16 : 0.34;
        this.seatPressure[s] = Math.max(0, this.seatPressure[s] - dt * drainRate);

        const { x: ox, y: oz } = this.raftRig.bears[s].outwardLocal;
        const outX = ox * cosA + oz * sinA;
        const outZ = -ox * sinA + oz * cosA;

        const thrustAcc = (this.mode === "solo" ? 13.8 : 16.5) * (boosts[s] ? 1.75 : isSpicy ? 1.26 : 1);
        this.vx -= outX * thrustAcc * dt;
        this.vz -= outZ * thrustAcc * dt;
        thrustSumX -= outX;
        thrustSumZ -= outZ;

        if(this.mode==="solo")this.angularVel += Math.sin(this.worldTime * 4.5 + s * 1.7) * 0.42 * dt;

        if (this.seatFartCooldown[s] <= 0) {
          this.seatFartCooldown[s] = isSpicy ? 0.18 : 0.24;
          const fartStrength = fartStrengthForSpeed(Math.hypot(this.vx, this.vz), boosts[s]);
          const variant = this.triggerBearFartVisuals(s, undefined, fartStrength);
          if (this.mode === "coop" && this.isHost) {
            this.broadcastMatch({ type: "event", event: "fart", seatIndex: s, variant, fartStrength });
          }
        }
      } else {
        this.seatPressure[s] = Math.min(1, this.seatPressure[s] + dt * 0.58);
      }
    }

    // Sync-Fart Combo! (2+ players press thrust within 0.28s of each other)
    if (this.mode === "coop" && this.mutators.syncCombo && this.runActive && recentIgnitionSeats.length >= 2 && this.syncCooldown <= 0 && !this.finished) {
      const mag = Math.hypot(thrustSumX, thrustSumZ);
      if (mag > 0.2) {
        this.syncCooldown = 1.6;
        this.syncComboCount += 1;
        for (const s of recentIgnitionSeats) {
          this.seatSyncTriggers[s] += 1;
          this.seatFartStartAt[s] = -10;
        }
        this.vx += (thrustSumX / mag) * 3.6;
        this.vz += (thrustSumZ / mag) * 3.6;
        this.sound.playSyncBoost();
        this.particles.spawnSyncShockwave(this.rx, this.rz);
        this.cameraShake = Math.max(this.cameraShake, 0.26);
        this.showBanner(`SYNC BOOST x${this.syncComboCount}!`, "countdown", 1.4);
        if (this.isHost) {
          this.broadcastMatch({
            type: "event",
            event: "sync",
            comboCount: this.syncComboCount,
            x: this.rx,
            z: this.rz
          });
        }
      }
    }

    if (this.mode==="solo" && Math.abs(totalLean) > 0.05) {
      this.angularVel += totalLean * 2.6 * dt;
    }

    // Optional course mechanics run on the authoritative host; guests animate
    // the same props using the synchronized world clock.
    if (this.upgradeRuntime && !this.finished) {
      const state = { rx: this.rx, rz: this.rz, vx: this.vx, vz: this.vz, angularVel: this.angularVel };
      const result = this.upgradeRuntime.stepPhysics(state, this.worldTime, dt);
      this.rx = state.rx; this.rz = state.rz;
      this.vx = state.vx; this.vz = state.vz; this.angularVel = this.mode==="coop"?0:state.angularVel;
      if (result.bounced) {
        this.sound.playWaterSplash(0.5);
        this.particles.spawnRipple(this.rx, this.rz, 1.2, 3.8, 0.65);
      }
      if (result.poppedReason) { this.triggerPop(result.poppedReason); return; }
    }

    // Rival Bot Raft Mutator (non-lethal physical bumping!)
    if (this.mutators.rivalRaft && !this.finished) {
      const pState = { rx: this.rx, rz: this.rz, vx: this.vx, vz: this.vz };
      const bumpedRival = this.rivalRaft.stepHost(dt, this.worldTime, this.runActive, pState);
      this.rx = pState.rx;
      this.rz = pState.rz;
      this.vx = pState.vx;
      this.vz = pState.vz;
      if (bumpedRival) {
        this.sound.playBumperBoing();
        this.cameraShake = Math.max(this.cameraShake, 0.25);
      }
    }

    // Water Drag & Braking (modified by Slippery Ice Mutator!)
    const baseLinearDrag = this.mutators.slipperyIce ? 0.78 : 1.55;
    const brakeLinearDrag = this.mutators.slipperyIce ? 2.4 : 4.4;
    const linearDrag = activeBrakeCount > 0 ? brakeLinearDrag : baseLinearDrag;
    const damp = Math.exp(-linearDrag * dt);
    this.vx *= damp;
    this.vz *= damp;
    this.angularVel *= Math.exp(-(this.mutators.slipperyIce ? 1.9 : 3.4) * dt);

    const speed = Math.hypot(this.vx, this.vz);
    const maxSpeed = boosts.some(Boolean) ? 23 : isSpicy ? 19.5 : 16.5;
    if (speed > maxSpeed) {
      this.vx = (this.vx / speed) * maxSpeed;
      this.vz = (this.vz / speed) * maxSpeed;
    }

    this.rx += this.vx * dt;
    this.rz += this.vz * dt;
    if(this.mode==="solo")this.raftAngle += this.angularVel * dt;
    else {this.angularVel=0;this.raftAngle=this.coopHeading;}

    // Spicy Chili Pickups Check
    const grabbedChili = this.chiliManager.update(this.worldTime, dt, this.rx, this.rz, this.runActive && !this.finished);
    if (grabbedChili !== null) {
      this.spicyTimer = 3.6;
      this.chilisGrabbed += 1;
      this.seatPressure.fill(1);
      this.sound.playChiliPickup();
      this.particles.spawnChiliBurst(this.rx, this.rz);
      this.cameraShake = Math.max(this.cameraShake, 0.24);
      this.showBanner("SPICY TURBO FART! 3.6s!", "countdown", 1.8);
      if (this.mode === "coop" && this.isHost) {
        this.broadcastMatch({
          type: "event",
          event: "chili",
          chiliId: grabbedChili,
          x: this.rx,
          z: this.rz
        });
      }
    }

    // Gentle water trail ripples
    this.rippleAccum += dt * (1 + speed * 0.35);
    if (this.rippleAccum > 0.32) {
      this.rippleAccum = 0;
      this.particles.spawnRipple(this.rx, this.rz, 1.45, 3.1, 0.85, isSpicy ? 0xff7b00 : 0xffffff);
    }

    // Track Localization & Collision Checks
    const loc = findNearestTrackSample(this.layout.samples, this.rx, this.rz, this.nearestSampleIdx);
    this.nearestSampleIdx = loc.sample.index;

    // 1. Canal Wall / Spiked Border Collision
    const safeWallLimit = loc.sample.halfWidth - (loc.sample.hasSpikes ? SPIKE_BORDER_INSET + 0.12 : 0.2);
    if (Math.abs(loc.lateral) + RAFT_RADIUS > safeWallLimit) {
      if (loc.sample.hasSpikes && !this.finished) {
        this.triggerPop("SPIKED WALL");
        return;
      } else {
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

    // Vector-agnostic Start end-cap (works in both Normal and Reverse Mode!)
    if (loc.sample.index === 0 && loc.along < -2.0) {
      const push = -2.0 - loc.along;
      this.rx += loc.sample.tx * push;
      this.rz += loc.sample.tz * push;
      const vt = this.vx * loc.sample.tx + this.vz * loc.sample.tz;
      if (vt < 0) {
        this.vx -= vt * loc.sample.tx;
        this.vz -= vt * loc.sample.tz;
      }
    }

    if (this.finished) return;

    // 2. Corner Boulders Collision
    for (const b of this.layout.boulders) {
      const dist = Math.hypot(this.rx - b.x, this.rz - b.z);
      if (dist < RAFT_RADIUS + b.radius - 0.32) {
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
    // First resolve all hazards and wall/boulder corrections. A lethal hit on
    // a checkpoint cannot advance the spawn or record a finish.
    const progressLoc = findNearestTrackSample(this.layout.samples, this.rx, this.rz, this.nearestSampleIdx);
    this.nearestSampleIdx = progressLoc.sample.index;
    // A non-lethal boulder correction can itself push the raft onto a spiked
    // wall. Resolve that final pose before granting a checkpoint.
    if (progressLoc.sample.hasSpikes && Math.abs(progressLoc.lateral) + RAFT_RADIUS >
      progressLoc.sample.halfWidth - SPIKE_BORDER_INSET - .12) {
      this.triggerPop("SPIKED WALL");
      return;
    }
    // Start Timer when crossing START archway
    if (!this.runActive && !this.finished && progressLoc.sample.index >= this.layout.startLineIndex) {
      this.runActive = true;
      this.onRunStarted?.();
      this.recordedGhost = [{ t: 0, x: Math.round(this.rx * 100) / 100, z: Math.round(this.rz * 100) / 100, a: Math.round(this.raftAngle * 100) / 100 }];
      this.sound.playCountdown(true);
      this.showBanner("GO! TOOT TO THE FINISH!", "countdown", 1.8);
    }

    // Checkpoints progression
    for (let i = this.checkpointIndex + 1; i < this.layout.checkpoints.length; i++) {
      const cp = this.layout.checkpoints[i];
      if (progressLoc.sample.index >= cp.sampleIndex) {
        this.checkpointIndex = i;
        this.trackRig.setCheckpointActivated(i);
        this.sound.playCheckpoint();
        this.showBanner(`CHECKPOINT ${i}/${this.layout.checkpoints.length - 1}: ${cp.label}`, "success", 2.3);
        if (this.mode === "coop" && this.isHost) {
          this.broadcastMatch({ type: "event", event: "checkpoint", checkpointIndex: i });
        }
      }
    }

    // Finish Line check
    if (!this.finished && this.runActive && this.checkpointIndex === this.layout.checkpoints.length - 1 && progressLoc.sample.index >= this.layout.finishLineIndex) {
      this.finished = true;
      this.runActive = false;
      this.vx = this.vz = this.angularVel = 0;
      this.seatFarting.fill(false);
      this.seatBraking.fill(false);
      this.seatBoost = this.seatBoost?.map(b => ({ ...b, active: false })) ?? [];
      this.sound.playVictoryFanfare();
      this.particles.spawnVictoryConfetti(this.rx, this.rz);
      this.showBanner("FINISH! SQUAD VICTORY!", "success", 5.0);

      const finalTimeMs = Math.round(this.elapsedMs);
      const medal = computeRunMedal(this.levelId, finalTimeMs, this.popsCount);
      const awards = computeComedyAwards(this.buildTelemetry(), this.popsCount, this.syncComboCount, this.chilisGrabbed);
      this.finishDetails = {medal, awards};
      const finalT = Math.round(finalTimeMs/10)/100;
      if (this.recordedGhost.at(-1)?.t === finalT) this.recordedGhost.pop();
      this.recordedGhost.push({
        t: Math.round((finalTimeMs / 1000) * 100) / 100,
        x: Math.round(this.rx * 100) / 100,
        z: Math.round(this.rz * 100) / 100,
        a: Math.round(this.raftAngle * 100) / 100
      });

      if (this.mode === "coop" && this.isHost) {
        this.broadcastMatch({
          type: "event",
          event: "finish",
          timeMs: finalTimeMs,
          medal,
          awards
        });
      }
      this.onRunFinished({
        levelId: this.levelId,
        courseName: this.courseName,
        timeMs: finalTimeMs,
        popsCount: this.popsCount,
        mode: this.mode,
        mutators: this.mutators,
        teamNames: this.getActiveTeamNames(),
        playerCount: this.mode === "solo" ? 1 : Math.max(1, this.roomPlayers.length),
        medal,
        awards,
        syncCombos: this.syncComboCount,
        chilisGrabbed: this.chilisGrabbed,
        ghostPath: this.recordedGhost
      });
    }
  }

  // The camera follows the COURSE, not the raft yaw or a player's input.
  // For guests, use the interpolated render position rather than jumping ahead
  // to the latest received host index.
  private coopCameraHeading(): number {
    const samples = this.layout.samples;
    const { sample, along } = findNearestTrackSample(samples, this.rx, this.rz, this.nearestSampleIdx);
    // Same four-sample look-ahead as solo, interpolated between samples to
    // prevent the camera from twitching at sample boundaries.
    const idx = Math.min(samples.length - 1, sample.index + 4);
    const ahead = samples[idx];
    const before = samples[Math.max(0, idx - 1)];
    const after = samples[Math.min(samples.length - 1, idx + 1)];
    const step = Math.max(.01, (after.dist - before.dist) / Math.max(1, after.index - before.index));
    const neighbor = along < 0 ? before : after;
    const fraction = Math.min(1, Math.abs(along) / step);
    const x = ahead.tx + (neighbor.tx - ahead.tx) * fraction;
    const z = ahead.tz + (neighbor.tz - ahead.tz) * fraction;
    return Math.atan2(x, -z);
  }

  private snapCoopCamera(): void {
    this.cameraCenter.set(this.rx, .8, this.rz);
    const heading = this.coopCameraHeading();
    this.camForward.set(Math.sin(heading), -Math.cos(heading));
  }

  private updateCamera(dt: number): void {
    if (this.mode === "coop") {
      // Smooth the orbit by the shortest angle, including U-turns. Both
      // camera and look target share one center: lateral drift cannot yaw
      // the view, and the actual raft remains locked to coopHeading.
      const blend = 1 - Math.exp(-10 * dt);
      this.cameraCenter.x += (this.rx - this.cameraCenter.x) * blend;
      this.cameraCenter.z += (this.rz - this.cameraCenter.z) * blend;
      const current = Math.atan2(this.camForward.x, -this.camForward.y);
      const desired = this.coopCameraHeading();
      const delta = Math.atan2(Math.sin(desired - current), Math.cos(desired - current));
      const heading = current + delta * (1 - Math.exp(-4.5 * dt));
      this.camForward.set(Math.sin(heading), -Math.cos(heading));
      const portrait = this.touchScreen && this.camera.aspect < 1;
      const height = portrait ? 24 : 18;
      const followDist = 15.8;
      const lookAhead = 5.2;
      this.camera.position.set(this.cameraCenter.x - this.camForward.x * followDist, height,
        this.cameraCenter.z - this.camForward.y * followDist);
      this.camLook.set(this.cameraCenter.x + this.camForward.x * lookAhead, .8,
        this.cameraCenter.z + this.camForward.y * lookAhead);
      this.camera.lookAt(this.camLook);
      this.cameraShake = 0;
      return;
    }
    const aheadIdx = Math.min(this.layout.samples.length - 1, this.nearestSampleIdx + 4);
    const ahead = this.layout.samples[aheadIdx] ?? this.layout.samples[0];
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

    if (this.cameraShake > 0.005) {
      const sx = (Math.random() - 0.5) * this.cameraShake * 1.1;
      const sy = (Math.random() - 0.5) * this.cameraShake * 0.9;
      this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.6);
    } else {
      this.camera.position.copy(this.camPos);
    }

    this.camera.lookAt(this.camLook);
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
      const assigned = this.mode === "coop" ? this.coopDirections.find(p => p.seatIndex === i) : undefined;
      const displayDirection = assigned ? screenThrustDirection(assigned, this.coopHeading, this.camForward.x, this.camForward.y) : undefined;
      return {
        seatIndex: i,
        name: this.getSeatName(i),
        isLocal,
        isHuman,
        farting: this.seatFarting[i],
        braking: this.seatBraking[i],
        speaking: this.seatSpeaking[i],
        pressure: this.seatPressure[i],
        directionArrow: displayDirection?.arrow,
        directionLabel: displayDirection?.label
      };
    });

    this.onHudUpdate({
      levelId: this.levelId,
      courseName: this.courseName,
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
      spicyTimer: this.spicyTimer,
      syncComboCount: this.syncComboCount,
      mutators: this.mutators,
      bannerText: this.bannerText,
      bannerTone: this.bannerTone,
      seats,
      fps: this.graphics.fps,
      graphicsQuality: this.graphics.quality,
      hostPaused: this.mode === "coop" && !this.isHost && this.guestPaused
    });
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const frameMs = Math.max(0, nowMs - this.lastFrameMs);
    const dt = Math.min(.25, frameMs / 1000);
    this.lastFrameMs = nowMs;
    if (document.hidden) return;
    if (this.graphics.record(frameMs)) this.applyGraphicsQuality();

    if (this.mode === "solo" || this.isHost) {
      const steps = this.fixedClock.advance(dt, step => this.stepHostSimulation(step));
      if (this.mode === "coop" && this.isHost) {
        // Send only a fresh simulated pose, roughly 30 Hz even on 120 Hz screens.
        if (steps && nowMs - this.lastNetworkMs >= 31) {
          this.lastNetworkMs = nowMs;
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
            spicyTimer: this.spicyTimer,
            syncComboCount: this.syncComboCount,
            chilisGrabbed: this.chilisGrabbed,
            pickupCooldowns: this.chiliManager.cooldowns(),
            ...(this.finishDetails ?? {}),
            rivalX: this.mutators.rivalRaft ? this.rivalRaft.x : undefined,
            rivalZ: this.mutators.rivalRaft ? this.rivalRaft.z : undefined,
            rivalAngle: this.mutators.rivalRaft ? this.rivalRaft.angle : undefined,
            worldTime: this.worldTime,
            seatFarting: [...this.seatFarting],
            seatBraking: [...this.seatBraking],
            seatPressure: [...this.seatPressure],
            seatBoost: this.seatBoost.map(b => ({ ...b })),
            finished: this.finished, hostPaused: this.hostSuspended
          };
          this.broadcastMatch(snap);
        }
      }
    } else {
      this.setGuestPaused(hostSyncPaused(this.lastHostSnapshotAt, nowMs, this.hostPauseSignaled));
      const motion = this.guestPaused ? null : this.remoteMotion.advance(dt, nowMs);
      if (motion) {
        this.rx = motion.x; this.rz = motion.z; this.vx = motion.vx; this.vz = motion.vz;
        this.worldTime = motion.t;
        if (motion.rivalX !== undefined && motion.rivalZ !== undefined && motion.rivalAngle !== undefined) {
          this.rivalRaft.applyRemote(motion.rivalX, motion.rivalZ, motion.rivalAngle);
        }
      }
      if (!this.guestPaused && this.spicyTimer > 0) this.spicyTimer = Math.max(0, this.spicyTimer - dt);
      this.computeLocalAndSeatInputs(dt);
      this.chiliManager.update(this.worldTime, this.guestPaused ? 0 : dt, this.rx, this.rz, false);
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) this.bannerText = null;
      }
    }

    // Update Ghost Raft (#1 recorded run playback!)
    this.ghostRaft.update(this.elapsedMs / 1000, this.runActive && !this.finished);

    // Update 3D Raft Transform, Hats, Callout Bubbles & Nametags
    this.raftRig.root.position.set(this.rx, 0, this.rz);
    if (this.mode === "coop") {
      this.raftAngle = this.coopHeading;
      this.angularVel = 0;
      this.raftRig.root.rotation.set(0, this.coopHeading, 0);
    } else this.raftRig.root.rotation.y = this.raftAngle;
    this.raftRig.updateAnimations(
      this.worldTime,
      dt,
      this.seatFarting,
      this.seatBraking,
      Math.hypot(this.vx, this.vz),
      this.mode === "coop"
    );

    for (let i = 0; i < this.seatCount; i++) {
      if (!this.raftRig.bears[i].group.visible) continue;
      const isLocal = this.mode === "solo" ? i === 0 : i === this.localSeatIndex;
      this.raftRig.updateNametag(i, this.getSeatName(i), this.seatSpeaking[i], isLocal);
    }

    // Update Obstacles, Optional Upgrade Visuals & Particles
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

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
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
      if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points || object instanceof THREE.Sprite) {
        if (object instanceof THREE.InstancedMesh) object.dispose();
        if (!(object instanceof THREE.Sprite)) resources.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          resources.add(material);
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) resources.add(value);
        }
      }
    });
    for (const resource of resources) resource.dispose();
    this.upgradeRuntime?.dispose();
    this.chiliManager.dispose();
    this.ghostRaft.dispose();
    this.rivalRaft.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

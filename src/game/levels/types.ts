import type { CourseLayout } from "../TrackData";

export type CourseDifficulty =
  | "Beginner"
  | "Beginner to Intermediate"
  | "Intermediate"
  | "Intermediate to Hard"
  | "Hard"
  | "Finale";

export interface CourseControlPoint {
  x: number;
  z: number;
  halfWidth: number;
}

export interface CheckpointSpec {
  x: number;
  z: number;
  label: string;
}

export interface DoubleGateSpec {
  x: number;
  z: number;
  period: number;
  phase: number;
}

export interface OverheadCrusherSpec {
  x: number;
  z: number;
  period: number;
  phase: number;
}

export interface FloatingMineSpec {
  x: number;
  z: number;
  /** Lateral offset from track centerline along track right normal (nx, nz), in world units. */
  lateralOffset: number;
  patrolAmp: number;
  patrolSpeed: number;
  phase: number;
  radius: number;
}

export interface BoulderSpec {
  nearX: number;
  nearZ: number;
  /**
   * "ratio": lateralValue * (halfWidth - 0.6), matching original TrackData.ts corner boulders.
   * "absolute": exact offset in world units along track right normal (nx, nz).
   */
  lateralMode: "ratio" | "absolute";
  lateralValue: number;
  radius: number;
}

export interface SafeWaitingAreaSpec {
  id: string;
  label: string;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  minHalfWidth: number;
  notes: string;
}

export interface CourseVisualTheme {
  skyHex: string;
  fogHex: string;
  fogNear: number;
  fogFar: number;
  waterHex: string;
  grassHex: string;
  cliffHex: string;
  spikeBumperHex: string;
  accentNotes: string;
}

// ---------------------------------------------------------------------
// OPTIONAL ENGINE UPGRADE SPECS (All courses are playable WITHOUT these)
// ---------------------------------------------------------------------

/** Batch 1 — Tidal Locks: Directional water current acceleration zones. */
export interface CurrentZoneSpec {
  id: string;
  label: string;
  centerX: number;
  centerZ: number;
  halfLengthAlong: number;
  halfWidthAcross: number;
  /** Unit vector in XZ plane describing push direction. */
  dirX: number;
  dirZ: number;
  /** Acceleration in world units/s^2 (kept well below single-seat thrust 13.8/16.5). */
  strength: number;
  visualTintHex: string;
}

/** Batch 1 — Bumper Bay: High-bounce non-lethal colorful floating bumpers. */
export interface FloatingBumperUpgradeSpec {
  id: string;
  nearX: number;
  nearZ: number;
  lateralMode: "ratio" | "absolute";
  lateralValue: number;
  radius: number;
  /** Restitution multiplier (> 1.0 gives a playful elastic bounce without popping the raft). */
  restitution: number;
  minImpulseSpeed: number;
  ringColorHex: string;
  capColorHex: string;
}

/** Batch 2 — Twin Forks: Documentation spec for true split/rejoin multi-branch support. */
export interface SplitBranchUpgradeSpec {
  id: string;
  label: string;
  forkStartSampleHint: { x: number; z: number };
  rejoinSampleHint: { x: number; z: number };
  fastLaneSide: "left" | "right";
  safeLaneSide: "left" | "right";
  fastLaneWidth: number;
  safeLaneWidth: number;
  signpostPrompt: string;
}

/** Batch 2 — Whirlpool Bend: Inward pull + tangential swirl basin with safe escape margin. */
export interface WhirlpoolZoneSpec {
  id: string;
  label: string;
  centerX: number;
  centerZ: number;
  /** Visible outer swirl warning radius (world units). */
  outerWarningRadius: number;
  /** Inner eye radius where inward pull caps smoothly (never traps raft). */
  coreRadius: number;
  /** Max inward pull acceleration (u/s^2, strictly < single-seat thrust 13.8). */
  maxPullAccel: number;
  /** Max tangential swirl acceleration (u/s^2). */
  maxSwirlAccel: number;
  /** +1 = clockwise swirl, -1 = counter-clockwise swirl. */
  swirlDirection: 1 | -1;
  /** Gentle angular spin torque applied to raft heading (rad/s^2). */
  angularTorque: number;
  swirlColorHex: string;
}

/** Batch 3 — Driftwood Run: Predictable moving floating logs (explicitly deflect vs pop). */
export interface FloatingLogSpec {
  id: string;
  anchorX: number;
  anchorZ: number;
  /** Lateral patrol amplitude along track normal (world units). */
  patrolAmp: number;
  patrolSpeed: number;
  phase: number;
  /** Half-length across the river channel and capsule radius. */
  halfLength: number;
  radius: number;
  /**
   * "deflect": Smooth bark log with yellow float straps — bounces raft non-lethally.
   * "pop": Snagged spiked timber with red warning bands + white thorns — pops raft!
   */
  behavior: "deflect" | "pop";
  barkHex: string;
  markerHex: string;
}

/** Batch 3 — Foglight Creek: Short evening fog bands + illuminated shape-coded buoys. */
export interface FogZoneSpec {
  id: string;
  label: string;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  /** Kept >= 32u near / >= 72u far so hazards remain readable on small phone screens. */
  fogNear: number;
  fogFar: number;
  fogHex: string;
}

export interface IlluminatedBuoySpec {
  id: string;
  x: number;
  z: number;
  /**
   * Shape + color encoding for phone/colorblind readability:
   * - "turn-beacon": Tall conical lighthouse spire (cyan/amber) marking turn apex.
   * - "recovery-lantern": Wide floating ring + warm lantern glow marking safe checkpoint/recovery.
   * - "hazard-diamond": Pulsing octahedral diamond beacon (coral/red) ahead of gates/crushers/mines.
   */
  shape: "turn-beacon" | "recovery-lantern" | "hazard-diamond";
  colorHex: string;
  label: string;
}

export interface LevelOptionalUpgrades {
  currentZones?: CurrentZoneSpec[];
  floatingBumpers?: FloatingBumperUpgradeSpec[];
  splitBranches?: SplitBranchUpgradeSpec[];
  whirlpools?: WhirlpoolZoneSpec[];
  floatingLogs?: FloatingLogSpec[];
  fogZones?: FogZoneSpec[];
  illuminatedBuoys?: IlluminatedBuoySpec[];
}

export interface CourseBlueprint {
  totalSamples: number;
  controlPoints: CourseControlPoint[];
  startArchTarget: { x: number; z: number };
  finishArchTarget: { x: number; z: number };
  checkpoints: CheckpointSpec[];
  doubleGates: DoubleGateSpec[];
  crushers: OverheadCrusherSpec[];
  mines: FloatingMineSpec[];
  boulders: BoulderSpec[];
}

export interface CourseLevelDefinition {
  levelId: string;
  batch: 1 | 2 | 3;
  order: number;
  name: string;
  difficulty: CourseDifficulty;
  lobbyDescription: string;
  themeSummary: string;
  mainMechanic: string;
  reusedMechanics: string[];
  safeWaitingAreas: SafeWaitingAreaSpec[];
  visualTheme: CourseVisualTheme;
  blueprint: CourseBlueprint;
  /** Builds a complete CourseLayout directly compatible with TrackBuilder.ts and GameEngine.ts. */
  buildLayout: () => CourseLayout;
  /** Optional engine extensions (not required for base playability). */
  optionalUpgrades?: LevelOptionalUpgrades;
}

import type { CourseLayout } from "../TrackData";
import { compileCourseLayout } from "./courseBuilder";
import type {
  CourseBlueprint,
  CourseLevelDefinition,
  FogZoneSpec,
  IlluminatedBuoySpec
} from "./types";

/**
 * Optional engine upgrade for Foglight Creek: short atmospheric fog bands separated by
 * brightly lit recovery pools. fogFar never drops below 72u so hazards and turn buoys
 * remain clearly visible on small phone screens well before braking distance (~2.7u-6u).
 */
export const FOGLIGHT_CREEK_FOG_ZONES: FogZoneSpec[] = [
  {
    id: "mid-creek-mist-1",
    label: "S-Curve Mist Band",
    startX: 26,
    startZ: -102,
    endX: -22,
    endZ: -178,
    fogNear: 34,
    fogFar: 78,
    fogHex: "#46688a"
  },
  {
    id: "finale-evening-mist",
    label: "Evening Turn Mist Band",
    startX: -14,
    startZ: -252,
    endX: 26,
    endZ: -306,
    fogNear: 32,
    fogFar: 74,
    fogHex: "#3e5c7a"
  }
];

/**
 * Shape + placement + high-contrast color buoys so players on small mobile screens
 * (including colorblind players) read every turn and hazard unambiguously:
 * - "turn-beacon": Tall conical spire at turn apex
 * - "recovery-lantern": Wide warm floating ring at lit checkpoints & recovery pools
 * - "hazard-diamond": Pulsing floating octahedral diamond ahead of gates/crushers/mines
 */
export const FOGLIGHT_CREEK_BUOYS: IlluminatedBuoySpec[] = [
  { id: "teach-turn-1", x: 10, z: -46, shape: "turn-beacon", colorHex: "#38bdf8", label: "East Turn Apex" },
  { id: "teach-hazard-1", x: 14, z: -52, shape: "hazard-diamond", colorHex: "#fb7185", label: "Teaching Buoy" },
  { id: "lit-cp1", x: 30, z: -88, shape: "recovery-lantern", colorHex: "#fde047", label: "Lantern Landing" },
  { id: "mid-turn-a", x: 26, z: -112, shape: "turn-beacon", colorHex: "#38bdf8", label: "West Cut Beacon" },
  { id: "mid-hazard-a", x: 2, z: -139, shape: "hazard-diamond", colorHex: "#fb7185", label: "Mist Crossing" },
  { id: "mid-turn-b", x: -12, z: -150, shape: "turn-beacon", colorHex: "#38bdf8", label: "South Turn Beacon" },
  { id: "lit-cp2", x: -22, z: -192, shape: "recovery-lantern", colorHex: "#fde047", label: "Beacon Cove" },
  { id: "gate-diamond", x: -22, z: -206, shape: "hazard-diamond", colorHex: "#fb7185", label: "Lock Gate Ahead" },
  { id: "lit-recovery-3", x: -22, z: -238, shape: "recovery-lantern", colorHex: "#4ade80", label: "Lit Recovery Pool" },
  { id: "fin-turn-a", x: -12, z: -262, shape: "turn-beacon", colorHex: "#38bdf8", label: "Finale East Turn" },
  { id: "fin-turn-b", x: 24, z: -298, shape: "turn-beacon", colorHex: "#38bdf8", label: "Lighthouse Turn" },
  { id: "crusher-diamond", x: 28, z: -312, shape: "hazard-diamond", colorHex: "#fb7185", label: "Crusher Ahead" },
  { id: "lit-finish", x: 28, z: -356, shape: "recovery-lantern", colorHex: "#fde047", label: "Well-Lit Finish Approach" }
];

export const FOGLIGHT_CREEK_BLUEPRINT: CourseBlueprint = {
  totalSamples: 270,
  controlPoints: [
    // Start Lagoon
    { x: 0, z: 16, halfWidth: 11.5 },
    { x: 0, z: 6, halfWidth: 10.6 },
    { x: 0, z: -4, halfWidth: 8.6 },      // START Archway
    // Opening: Gentle teaching bend introducing turn markers & hazard spacing
    { x: 0, z: -24, halfWidth: 8.8 },
    { x: 10, z: -46, halfWidth: 9.2 },
    { x: 24, z: -66, halfWidth: 9.2 },
    { x: 30, z: -88, halfWidth: 9.4 },    // Checkpoint 1: Lantern Landing (brightly lit recovery)
    // Middle Section 1: Short marked S-curve mist stretch -> Lit Recovery Cove
    { x: 26, z: -112, halfWidth: 8.6 },
    { x: 10, z: -132, halfWidth: 8.8 },
    { x: -10, z: -148, halfWidth: 8.8 },
    { x: -22, z: -168, halfWidth: 9.0 },
    { x: -22, z: -192, halfWidth: 9.6 },  // Checkpoint 2: Beacon Cove (brightly lit staging)
    // Middle Section 2: Illuminated Lock Gate -> Lit Recovery Basin
    { x: -22, z: -214, halfWidth: 8.2 },  // Illuminated Lock Gate 0
    { x: -22, z: -238, halfWidth: 9.2 },  // Lit Recovery Pool 3
    // Finale: Sequence of marked evening turns -> Overhead Lighthouse Crusher -> Well-lit Finish!
    { x: -12, z: -262, halfWidth: 8.8 },
    { x: 8, z: -280, halfWidth: 8.8 },
    { x: 24, z: -298, halfWidth: 8.8 },
    { x: 28, z: -322, halfWidth: 8.6 },   // Lighthouse Overhead Crusher
    { x: 28, z: -348, halfWidth: 9.0 },   // Well-lit finish sprint
    { x: 28, z: -372, halfWidth: 8.6 },   // FINISH Archway
    { x: 28, z: -392, halfWidth: 11.5 }   // Victory Lagoon
  ],
  startArchTarget: { x: 0, z: -4 },
  finishArchTarget: { x: 28, z: -372 },
  checkpoints: [
    { x: 0, z: 6, label: "Start Lagoon" },
    { x: 30, z: -88, label: "Lantern Landing" },
    { x: -22, z: -192, label: "Beacon Cove" }
  ],
  doubleGates: [
    { x: -22, z: -214, period: 5.0, phase: 0.2 }
  ],
  crushers: [
    { x: 28, z: -322, period: 4.6, phase: 0.8 }
  ],
  mines: [
    // Opening teaching hazard buoy (slow, wide canal)
    {
      x: 14,
      z: -52,
      lateralOffset: 1.6,
      patrolAmp: 1.8,
      patrolSpeed: 0.85,
      phase: 0.0,
      radius: 1.2
    },
    // Middle S-curve patrol buoy
    {
      x: 2,
      z: -139,
      lateralOffset: 0.0,
      patrolAmp: 3.0,
      patrolSpeed: 1.05,
      phase: 1.0,
      radius: 1.25
    },
    // Finale marked turn buoy (well ahead of Lighthouse Crusher)
    {
      x: 6,
      z: -278,
      lateralOffset: 0.0,
      patrolAmp: 3.0,
      patrolSpeed: 1.15,
      phase: 2.2,
      radius: 1.25
    }
  ],
  boulders: [
    // Apex guide rocks hugging banks to mark turn interiors cleanly (zero trap gaps)
    { nearX: 10, nearZ: -46, lateralMode: "ratio", lateralValue: -0.82, radius: 1.75 },
    { nearX: 26, nearZ: -112, lateralMode: "ratio", lateralValue: 0.82, radius: 1.8 },
    { nearX: -12, nearZ: -150, lateralMode: "ratio", lateralValue: -0.82, radius: 1.8 },
    { nearX: -12, nearZ: -262, lateralMode: "ratio", lateralValue: 0.82, radius: 1.8 },
    { nearX: 24, nearZ: -298, lateralMode: "ratio", lateralValue: -0.82, radius: 1.8 }
  ]
};

export function buildFoglightCreekLayout(): CourseLayout {
  return compileCourseLayout(FOGLIGHT_CREEK_BLUEPRINT);
}

export const FOGLIGHT_CREEK_LEVEL: CourseLevelDefinition = {
  levelId: "foglight-creek",
  batch: 3,
  order: 7,
  name: "Foglight Creek",
  difficulty: "Hard",
  lobbyDescription:
    "Follow glowing creek beacons through evening turns, pause in lit coves, and dodge hazards by lantern light.",
  themeSummary:
    "A twilight river with warm illuminated recovery coves, shape-coded navigation beacons, and clean sightlines.",
  mainMechanic:
    "Reading upcoming turns and mixed hazards via visual apex/beacon cues across short misty stretches separated by well-lit recovery coves.",
  reusedMechanics: [
    "Apex turn-marker rocks (CornerBoulderDef x5) teaching curve direction",
    "Patrolling Floating Spiked Mines (FloatingMineDef x3)",
    "Double Spiked Gate (DoubleGateDef x1) in a straight lit stretch",
    "Overhead Spiked Crusher (OverheadCrusherDef x1) with bright red danger shadow",
    "Spiked canal borders & Checkpoints in brightly lit recovery pools (CheckpointDef x3)"
  ],
  safeWaitingAreas: [
    {
      id: "lantern-landing-cp1",
      label: "Lantern Landing (CP 1)",
      startX: 26,
      startZ: -74,
      endX: 30,
      endZ: -98,
      minHalfWidth: 9.2,
      notes: "Brightly lit wide holding cove separating the teaching bend from the S-curve mist band."
    },
    {
      id: "beacon-cove-cp2",
      label: "Beacon Cove (CP 2)",
      startX: -22,
      startZ: -180,
      endX: -22,
      endZ: -206,
      minHalfWidth: 9.2,
      notes: "Wide lit staging cove directly before the straight Illuminated Lock Gate."
    },
    {
      id: "lit-recovery-3",
      label: "Mid-Creek Lit Recovery Pool",
      startX: -22,
      startZ: -224,
      endX: -20,
      endZ: -248,
      minHalfWidth: 9.0,
      notes: "Calm illuminated recovery stretch after the lock gate before entering the final turn sequence."
    }
  ],
  visualTheme: {
    skyHex: "#35557a",
    fogHex: "#4d7299",
    fogNear: 56,
    fogFar: 138,
    waterHex: "#1579b8",
    grassHex: "#398f46",
    cliffHex: "#8c6954",
    spikeBumperHex: "#a855f7",
    accentNotes:
      "Warm dusk twilight palette that keeps white spikes, red shadows, and neon fart clouds high-contrast on phones."
  },
  blueprint: FOGLIGHT_CREEK_BLUEPRINT,
  buildLayout: buildFoglightCreekLayout,
  optionalUpgrades: {
    fogZones: FOGLIGHT_CREEK_FOG_ZONES,
    illuminatedBuoys: FOGLIGHT_CREEK_BUOYS
  }
};

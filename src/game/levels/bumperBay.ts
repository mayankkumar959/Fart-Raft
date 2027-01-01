import type { CourseLayout } from "../TrackData";
import { compileCourseLayout } from "./courseBuilder";
import type { CourseBlueprint, CourseLevelDefinition, FloatingBumperUpgradeSpec } from "./types";

/**
 * Optional engine upgrade for Bumper Bay: dedicated non-lethal colorful floating bumpers.
 * In the existing engine, these exact coordinates are populated as bouncy CornerBoulderDef
 * obstacles (restitution 0.7 + water splash, never popping the raft). Adding a dedicated
 * bumper collider lets these deflect with livelier spring feedback and bright buoy visuals,
 * clearly separate from spiked mines and spiked canal borders that pop the raft.
 */
export const BUMPER_BAY_FLOATING_BUMPERS: FloatingBumperUpgradeSpec[] = [
  {
    id: "practice-center-bumper",
    nearX: 0,
    nearZ: -34,
    lateralMode: "absolute",
    lateralValue: 0.0,
    radius: 2.05,
    restitution: 1.15,
    minImpulseSpeed: 5.5,
    ringColorHex: "#facc15",
    capColorHex: "#f97316"
  },
  {
    id: "bay-divider-1",
    nearX: -20,
    nearZ: -118,
    lateralMode: "absolute",
    lateralValue: -2.1,
    radius: 1.95,
    restitution: 1.1,
    minImpulseSpeed: 5.0,
    ringColorHex: "#fb7185",
    capColorHex: "#fde047"
  },
  {
    id: "bay-divider-2",
    nearX: -38,
    nearZ: -133,
    lateralMode: "absolute",
    lateralValue: -2.3,
    radius: 2.05,
    restitution: 1.1,
    minImpulseSpeed: 5.0,
    ringColorHex: "#38bdf8",
    capColorHex: "#fde047"
  },
  {
    id: "bay-divider-3",
    nearX: -56,
    nearZ: -148,
    lateralMode: "absolute",
    lateralValue: -2.3,
    radius: 2.05,
    restitution: 1.1,
    minImpulseSpeed: 5.0,
    ringColorHex: "#fb7185",
    capColorHex: "#fde047"
  },
  {
    id: "bay-divider-4",
    nearX: -67,
    nearZ: -168,
    lateralMode: "absolute",
    lateralValue: -2.1,
    radius: 1.95,
    restitution: 1.1,
    minImpulseSpeed: 5.0,
    ringColorHex: "#38bdf8",
    capColorHex: "#fde047"
  },
  {
    id: "finish-split-bumper",
    nearX: -22,
    nearZ: -348,
    lateralMode: "absolute",
    lateralValue: 0.0,
    radius: 1.75,
    restitution: 1.15,
    minImpulseSpeed: 5.2,
    ringColorHex: "#4ade80",
    capColorHex: "#facc15"
  }
];

export const BUMPER_BAY_BLUEPRINT: CourseBlueprint = {
  totalSamples: 260,
  controlPoints: [
    // Start Lagoon (calm wide pool aligned -Z for engine start cap & lily pads)
    { x: 0, z: 16, halfWidth: 11.5 },
    { x: 0, z: 6, halfWidth: 10.6 },
    { x: 0, z: -4, halfWidth: 9.2 },     // START Archway
    // Opening: Broad sunny practice plaza with centerpiece obstacle & gentle offset warmup
    { x: 0, z: -24, halfWidth: 9.8 },
    { x: 0, z: -46, halfWidth: 9.8 },
    { x: 0, z: -68, halfWidth: 9.6 },
    { x: -4, z: -90, halfWidth: 10.0 },  // Checkpoint 1: Bumper Bay Overlook
    // Middle: Broad 24.8u crescent bay split by non-lethal boulders into Inside Shortcut vs Outside Wide Lane
    { x: -14, z: -110, halfWidth: 11.8 },
    { x: -32, z: -128, halfWidth: 12.4 },
    { x: -54, z: -144, halfWidth: 12.4 },
    { x: -68, z: -166, halfWidth: 12.2 },
    { x: -68, z: -190, halfWidth: 11.4 },
    { x: -60, z: -212, halfWidth: 10.0 },
    { x: -52, z: -230, halfWidth: 9.4 }, // Checkpoint 2: Slalom Reef (before tightest finale!)
    // Finale: Staggered slalom channel rewarding controlled turns over blind full thrust
    { x: -44, z: -252, halfWidth: 9.0 },
    { x: -32, z: -272, halfWidth: 8.8 },
    { x: -22, z: -294, halfWidth: 8.8 },
    { x: -22, z: -318, halfWidth: 8.8 },
    { x: -22, z: -342, halfWidth: 8.8 },
    { x: -22, z: -366, halfWidth: 8.4 }, // FINISH Archway
    { x: -22, z: -386, halfWidth: 11.5 } // Victory Lagoon
  ],
  startArchTarget: { x: 0, z: -4 },
  finishArchTarget: { x: -22, z: -366 },
  checkpoints: [
    { x: 0, z: 6, label: "Start Lagoon" },
    { x: -4, z: -90, label: "Bumper Bay Overlook" },
    { x: -52, z: -230, label: "Slalom Reef" }
  ],
  doubleGates: [],
  crushers: [],
  mines: [
    // Outside bay gentle patrolling buoy (still leaves > 10u clear in the broad basin)
    {
      x: -66,
      z: -186,
      lateralOffset: 2.8,
      patrolAmp: 1.8,
      patrolSpeed: 0.85,
      phase: 0.0,
      radius: 1.15
    },
    // Finale staggered mines guarding blind straight-line thrust while leaving >= 8u slalom lanes
    {
      x: -36,
      z: -264,
      lateralOffset: 2.4,
      patrolAmp: 1.2,
      patrolSpeed: 0.9,
      phase: 0.4,
      radius: 1.15
    },
    {
      x: -22,
      z: -304,
      lateralOffset: -2.5,
      patrolAmp: 1.2,
      patrolSpeed: 0.95,
      phase: 1.8,
      radius: 1.15
    },
    {
      x: -22,
      z: -334,
      lateralOffset: 2.5,
      patrolAmp: 1.2,
      patrolSpeed: 1.0,
      phase: 0.9,
      radius: 1.15
    }
  ],
  boulders: [
    // Opening: 1 clearly marked centerpiece bumper with 6.9u clear water on BOTH sides
    { nearX: 0, nearZ: -34, lateralMode: "absolute", lateralValue: 0.0, radius: 2.05 },
    // Opening: 2 wall-hugging offset bumpers framing a gentle warmup weave (zero trap gap)
    { nearX: 0, nearZ: -56, lateralMode: "ratio", lateralValue: -0.82, radius: 2.05 },
    { nearX: 0, nearZ: -72, lateralMode: "ratio", lateralValue: 0.82, radius: 2.05 },
    // Middle: 4 non-lethal divider bumpers creating the tighter Inside Line (~7.1u-7.3u wide)
    // vs the wide forgiving Outside Lane (~11.3u-11.8u wide). Missing the inside cut bounces
    // the crew harmlessly into the outside lane instead of popping the raft.
    { nearX: -20, nearZ: -118, lateralMode: "absolute", lateralValue: -2.1, radius: 1.95 },
    { nearX: -38, nearZ: -133, lateralMode: "absolute", lateralValue: -2.3, radius: 2.05 },
    { nearX: -56, nearZ: -148, lateralMode: "absolute", lateralValue: -2.3, radius: 2.05 },
    { nearX: -67, nearZ: -168, lateralMode: "absolute", lateralValue: -2.1, radius: 1.95 },
    // Outer crescent cushion stone hugging the outside bank
    { nearX: -46, nearZ: -140, lateralMode: "ratio", lateralValue: 0.86, radius: 1.9 },
    // Finale: Staggered bouncy slalom rocks alternating left/right + final center split buoy
    { nearX: -44, nearZ: -250, lateralMode: "ratio", lateralValue: -0.78, radius: 2.1 },
    { nearX: -26, nearZ: -284, lateralMode: "ratio", lateralValue: 0.78, radius: 2.1 },
    { nearX: -22, nearZ: -318, lateralMode: "ratio", lateralValue: -0.78, radius: 2.1 },
    { nearX: -22, nearZ: -348, lateralMode: "absolute", lateralValue: 0.0, radius: 1.75 }
  ]
};

export function buildBumperBayLayout(): CourseLayout {
  return compileCourseLayout(BUMPER_BAY_BLUEPRINT);
}

export const BUMPER_BAY_LEVEL: CourseLevelDefinition = {
  levelId: "bumper-bay",
  batch: 1,
  order: 2,
  name: "Bumper Bay",
  difficulty: "Beginner to Intermediate",
  lobbyDescription:
    "Bounce off playful bay islands—sweep safely around the wide outer lane or thread the tighter inside shortcut.",
  themeSummary:
    "A colorful shallow-water floating playground with bright markers, wide crescent basins, and bouncy bumper islands.",
  mainMechanic:
    "Choosing between a forgiving outer channel and a tighter, faster inside line within a broad basin, followed by a controlled staggered slalom.",
  reusedMechanics: [
    "Non-lethal bouncy boulders (CornerBoulderDef: bounce impulse 1.7*vn + splash without popping)",
    "Wide single-centerline canal geometry (halfWidth up to 12.4u for dual-lane bay play)",
    "Slow-patrolling Floating Spiked Mines (FloatingMineDef) guarding over-committed straight lines",
    "Spiked canal borders & auto-aligned Checkpoints (CheckpointDef)"
  ],
  safeWaitingAreas: [
    {
      id: "practice-plaza-entry",
      label: "Practice Plaza Entry",
      startX: 0,
      startZ: -10,
      endX: 0,
      endZ: -26,
      minHalfWidth: 9.2,
      notes: "Wide straight sightline to read the opening centerpiece bumper before choosing left or right."
    },
    {
      id: "bay-overlook-staging",
      label: "Bumper Bay Overlook (CP 1)",
      startX: -2,
      startZ: -84,
      endX: -10,
      endZ: -104,
      minHalfWidth: 10.0,
      notes: "Broad staging pool before the split-lane bay so crews can call 'Inside' or 'Outside' on voice chat."
    },
    {
      id: "slalom-reef-staging",
      label: "Slalom Reef Staging Pool (CP 2)",
      startX: -58,
      startZ: -214,
      endX: -48,
      endZ: -238,
      minHalfWidth: 9.4,
      notes: "Safe regrouping basin before the tightest staggered finale slalom."
    }
  ],
  visualTheme: {
    skyHex: "#72d7ff",
    fogHex: "#9be6ff",
    fogNear: 85,
    fogFar: 210,
    waterHex: "#24c5e8",
    grassHex: "#5fd34a",
    cliffHex: "#f4b05c",
    spikeBumperHex: "#9c3fc4",
    accentNotes:
      "Bright shallow-turquoise bay water and sunny playground tones matching the original cartoon visual style."
  },
  blueprint: BUMPER_BAY_BLUEPRINT,
  buildLayout: buildBumperBayLayout,
  optionalUpgrades: {
    floatingBumpers: BUMPER_BAY_FLOATING_BUMPERS
  }
};

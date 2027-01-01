import type { CourseLayout } from "../TrackData";
import { compileCourseLayout } from "./courseBuilder";
import type { CourseBlueprint, CourseLevelDefinition, FloatingLogSpec } from "./types";

/**
 * Optional engine upgrade for Driftwood Run: predictable moving floating logs.
 * Behavior is explicitly separated and visually unmistakable even on small phone screens:
 * - "deflect": smooth warm-brown bark cylinder with bright yellow float straps (bounces raft non-lethally)
 * - "pop": dark charred timber wrapped in bright red warning bands + white thorns (pops raft!)
 * In the base engine, moving FloatingMineDef hazards occupy these crossing lanes so the
 * course plays cleanly right out of the box.
 */
export const DRIFTWOOD_RUN_LOGS: FloatingLogSpec[] = [
  {
    id: "opening-drift-log",
    anchorX: 0,
    anchorZ: -48,
    patrolAmp: 3.6,
    patrolSpeed: 0.78,
    phase: 0.0,
    halfLength: 1.75,
    radius: 0.85,
    behavior: "deflect",
    barkHex: "#8d5524",
    markerHex: "#facc15"
  },
  {
    id: "mid-snagged-timber-1",
    anchorX: -26,
    anchorZ: -128,
    patrolAmp: 3.5,
    patrolSpeed: 1.05,
    phase: 0.4,
    halfLength: 1.65,
    radius: 0.88,
    behavior: "pop",
    barkHex: "#3f2e26",
    markerHex: "#ef4444"
  },
  {
    id: "mid-smooth-log-2",
    anchorX: -36,
    anchorZ: -180,
    patrolAmp: 3.5,
    patrolSpeed: 1.12,
    phase: 2.4,
    halfLength: 1.75,
    radius: 0.85,
    behavior: "deflect",
    barkHex: "#8d5524",
    markerHex: "#facc15"
  },
  {
    id: "finale-snagged-timber-a",
    anchorX: 12,
    anchorZ: -278,
    patrolAmp: 3.4,
    patrolSpeed: 1.2,
    phase: 0.0,
    halfLength: 1.65,
    radius: 0.88,
    behavior: "pop",
    barkHex: "#3f2e26",
    markerHex: "#ef4444"
  },
  {
    id: "finale-snagged-timber-b",
    anchorX: 20,
    anchorZ: -326,
    patrolAmp: 3.2,
    patrolSpeed: 1.3,
    phase: 3.14,
    halfLength: 1.65,
    radius: 0.88,
    behavior: "pop",
    barkHex: "#3f2e26",
    markerHex: "#ef4444"
  }
];

export const DRIFTWOOD_RUN_BLUEPRINT: CourseBlueprint = {
  totalSamples: 270,
  controlPoints: [
    // Start Lagoon
    { x: 0, z: 16, halfWidth: 11.5 },
    { x: 0, z: 6, halfWidth: 10.6 },
    { x: 0, z: -4, halfWidth: 8.6 },      // START Archway
    // Opening: Long straight forest sightline into 1 slow crossing hazard
    { x: 0, z: -28, halfWidth: 9.0 },
    { x: 0, z: -56, halfWidth: 8.8 },     // Opening slow crossing at (0, -48)
    { x: 0, z: -82, halfWidth: 9.0 },     // Checkpoint 1: Timber Eddy
    // Middle: Winding forest chute with 2 staggered crossing hazards + generous recovery pool between
    { x: -10, z: -106, halfWidth: 9.2 },
    { x: -26, z: -128, halfWidth: 9.0 },  // Staggered Crossing 1 at (-26, -128)
    { x: -36, z: -154, halfWidth: 9.4 },  // Recovery pool between staggered crossings
    { x: -36, z: -180, halfWidth: 8.8 },  // Staggered Crossing 2 at (-36, -180)
    { x: -30, z: -208, halfWidth: 9.2 },  // Checkpoint 2: Logjam Lookout (before final bend!)
    // Finale: Straight preview approach so crew reads changing gap timing -> bend -> FINISH
    { x: -16, z: -232, halfWidth: 9.0 },  // Straight preview stretch
    { x: 0, z: -256, halfWidth: 8.8 },    // Bend entry
    { x: 14, z: -282, halfWidth: 8.8 },   // Changing Gap A at (12, -278)
    { x: 20, z: -306, halfWidth: 9.2 },   // Mid-bend recovery pocket
    { x: 20, z: -330, halfWidth: 8.6 },   // Changing Gap B at (20, -326)
    { x: 20, z: -356, halfWidth: 8.6 },   // Final crossing & sprint
    { x: 20, z: -378, halfWidth: 8.4 },   // FINISH Archway
    { x: 20, z: -398, halfWidth: 11.5 }   // Victory Lagoon
  ],
  startArchTarget: { x: 0, z: -4 },
  finishArchTarget: { x: 20, z: -378 },
  checkpoints: [
    { x: 0, z: 6, label: "Start Lagoon" },
    { x: 0, z: -82, label: "Timber Eddy" },
    { x: -30, z: -208, label: "Logjam Lookout" }
  ],
  doubleGates: [],
  crushers: [],
  mines: [
    // Opening: 1 slow readable crossing hazard visible from 40u away
    {
      x: 0,
      z: -48,
      lateralOffset: 0.0,
      patrolAmp: 4.2,
      patrolSpeed: 0.78,
      phase: 0.0,
      radius: 1.3
    },
    // Middle: 2 staggered crossing hazards with 54u recovery stretch between
    {
      x: -26,
      z: -128,
      lateralOffset: -0.6,
      patrolAmp: 4.0,
      patrolSpeed: 1.05,
      phase: 0.4,
      radius: 1.3
    },
    {
      x: -36,
      z: -180,
      lateralOffset: 0.6,
      patrolAmp: 4.0,
      patrolSpeed: 1.15,
      phase: 2.4,
      radius: 1.3
    },
    // Finale: Opposite-phase changing gaps preceded by straight preview stretch
    {
      x: 12,
      z: -278,
      lateralOffset: 0.0,
      patrolAmp: 4.0,
      patrolSpeed: 1.25,
      phase: 0.0,
      radius: 1.3
    },
    {
      x: 20,
      z: -326,
      lateralOffset: 0.0,
      patrolAmp: 3.8,
      patrolSpeed: 1.35,
      phase: 3.14,
      radius: 1.3
    },
    {
      x: 20,
      z: -350,
      lateralOffset: 0.0,
      patrolAmp: 3.4,
      patrolSpeed: 1.2,
      phase: 1.5,
      radius: 1.25
    }
  ],
  boulders: [
    // Forest river bankside boulders (non-lethal cushions framing bends, zero trap gaps)
    { nearX: -10, nearZ: -106, lateralMode: "ratio", lateralValue: 0.84, radius: 1.85 },
    { nearX: -36, nearZ: -154, lateralMode: "ratio", lateralValue: -0.84, radius: 1.85 },
    { nearX: -16, nearZ: -232, lateralMode: "ratio", lateralValue: -0.82, radius: 1.8 },
    { nearX: 0, nearZ: -256, lateralMode: "ratio", lateralValue: 0.82, radius: 1.85 },
    { nearX: 20, nearZ: -304, lateralMode: "ratio", lateralValue: -0.84, radius: 1.75 }
  ]
};

export function buildDriftwoodRunLayout(): CourseLayout {
  return compileCourseLayout(DRIFTWOOD_RUN_BLUEPRINT);
}

export const DRIFTWOOD_RUN_LEVEL: CourseLevelDefinition = {
  levelId: "driftwood-run",
  batch: 3,
  order: 6,
  name: "Driftwood Run",
  difficulty: "Hard",
  lobbyDescription:
    "Read fast-crossing river debris, brake early before shifting gaps, and punch through the forest rapids.",
  themeSummary:
    "A shaded timber-country river with sweeping cross-channel hazards, eddy recovery pools, and mossy boulders.",
  mainMechanic:
    "Reading lateral crossing gaps from afar, braking early if a gap closes, and accelerating cleanly through staggered moving hazards.",
  reusedMechanics: [
    "Wide-patrol Floating Spiked Mines (FloatingMineDef x6, patrolAmp 3.4-4.2u) modeling crossing debris gaps",
    "Non-lethal forest river rocks (CornerBoulderDef x5) cushioning outer bends",
    "Spiked canal borders & auto-aligned Checkpoints (CheckpointDef x3)"
  ],
  safeWaitingAreas: [
    {
      id: "opening-forest-sightline",
      label: "Opening Sightline Straight",
      startX: 0,
      startZ: -12,
      endX: 0,
      endZ: -38,
      minHalfWidth: 8.8,
      notes: "26u dead-straight approach to read the first slow crossing hazard."
    },
    {
      id: "mid-timber-recovery-pool",
      label: "Mid-River Recovery Pool",
      startX: -34,
      startZ: -142,
      endX: -36,
      endZ: -168,
      minHalfWidth: 9.2,
      notes: "26u wide calm eddy between the two staggered middle crossers so a missed gap never snowballs."
    },
    {
      id: "logjam-lookout-preview",
      label: "Logjam Lookout Preview Straight (CP 2)",
      startX: -30,
      startZ: -206,
      endX: -4,
      endZ: -252,
      minHalfWidth: 8.8,
      notes: "Long straight sightline after CP 2 giving crews full visibility into the finale bend's changing gap rhythm."
    }
  ],
  visualTheme: {
    skyHex: "#7acbf0",
    fogHex: "#a7ddf2",
    fogNear: 78,
    fogFar: 195,
    waterHex: "#1c94c9",
    grassHex: "#3fa336",
    cliffHex: "#b87a46",
    spikeBumperHex: "#9c3fc4",
    accentNotes:
      "Deep pine-forest greens and crisp cool river blues using the original low-poly cartoon lighting."
  },
  blueprint: DRIFTWOOD_RUN_BLUEPRINT,
  buildLayout: buildDriftwoodRunLayout,
  optionalUpgrades: {
    floatingLogs: DRIFTWOOD_RUN_LOGS
  }
};

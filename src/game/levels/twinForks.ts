import type { CourseLayout } from "../TrackData";
import { compileCourseLayout } from "./courseBuilder";
import type { CourseBlueprint, CourseLevelDefinition, SplitBranchUpgradeSpec } from "./types";

/**
 * Optional engine upgrade documentation for Twin Forks: true dual-centerline split & rejoin.
 * In the existing single-centerline engine, both forks are already playable as distinct lanes
 * separated by a non-lethal shoal island chain inside a 26.4u-wide delta basin.
 */
export const TWIN_FORKS_SPLIT_BRANCHES: SplitBranchUpgradeSpec[] = [
  {
    id: "delta-major-fork",
    label: "East Delta Split (Fast Inside vs Safe Outside)",
    forkStartSampleHint: { x: 8, z: -118 },
    rejoinSampleHint: { x: 74, z: -214 },
    fastLaneSide: "right",
    safeLaneSide: "left",
    fastLaneWidth: 7.5,
    safeLaneWidth: 12.2,
    signpostPrompt: "LEFT: Wide Safe Channel | RIGHT: Fast Inside Shortcut"
  }
];

export const TWIN_FORKS_BLUEPRINT: CourseBlueprint = {
  totalSamples: 270,
  controlPoints: [
    // Start Lagoon
    { x: 0, z: 16, halfWidth: 11.5 },
    { x: 0, z: 6, halfWidth: 10.6 },
    { x: 0, z: -4, halfWidth: 9.0 },      // START Archway
    // Opening: Generous first delta choice where both lines are wide and easy to read
    { x: 0, z: -24, halfWidth: 10.8 },
    { x: 0, z: -48, halfWidth: 12.2 },    // Opening Delta Island split
    { x: 0, z: -74, halfWidth: 11.4 },
    { x: 0, z: -96, halfWidth: 9.4 },     // Checkpoint 1: Delta Crossroads (away from both entrances!)
    // Middle: Major East-bending Delta Fork (26.4u broad delta basin)
    // Right (+nx, inside apex) = faster, shorter line (~6.9u clear)
    // Left (-nx, outside arc) = wider, longer forgiving path (~12.6u clear)
    { x: 8, z: -118, halfWidth: 11.8 },
    { x: 24, z: -136, halfWidth: 13.0 },
    { x: 46, z: -148, halfWidth: 13.2 },
    { x: 66, z: -164, halfWidth: 13.0 },
    { x: 74, z: -188, halfWidth: 12.2 },
    { x: 74, z: -214, halfWidth: 10.4 },
    // Merge into wide recovery stretch & Checkpoint 2
    { x: 66, z: -238, halfWidth: 9.6 },   // Checkpoint 2: Confluence Basin
    { x: 50, z: -258, halfWidth: 9.4 },
    // Finale: Merged recovery stretch -> timed confluence gate -> wide finish sprint
    { x: 36, z: -280, halfWidth: 9.0 },
    { x: 32, z: -304, halfWidth: 9.2 },   // Pre-gate braking pocket
    { x: 32, z: -324, halfWidth: 8.4 },   // Confluence Lock Gate
    { x: 32, z: -352, halfWidth: 9.6 },   // Wide final recovery sprint
    { x: 32, z: -378, halfWidth: 8.6 },   // FINISH Archway
    { x: 32, z: -398, halfWidth: 11.5 }   // Victory Lagoon
  ],
  startArchTarget: { x: 0, z: -4 },
  finishArchTarget: { x: 32, z: -378 },
  checkpoints: [
    { x: 0, z: 6, label: "Start Lagoon" },
    { x: 0, z: -96, label: "Delta Crossroads" },
    { x: 66, z: -238, label: "Confluence Basin" }
  ],
  doubleGates: [
    { x: 32, z: -324, period: 5.2, phase: 0.6 }
  ],
  crushers: [],
  mines: [
    // Opening: Gentle mine on left opening branch so crews practice spotting the cleaner line
    {
      x: 0,
      z: -52,
      lateralOffset: -6.2,
      patrolAmp: 1.1,
      patrolSpeed: 0.85,
      phase: 0.0,
      radius: 1.15
    },
    // Major Fork Outside Lane (Left, wide ~13u): 1 slow patrol buoy leaving > 8u clear
    {
      x: 46,
      z: -148,
      lateralOffset: -6.0,
      patrolAmp: 1.6,
      patrolSpeed: 0.9,
      phase: 1.2,
      radius: 1.15
    },
    // Post-rejoin delta buoy in wide stretch (clean sightline after exiting either fork)
    {
      x: 36,
      z: -280,
      lateralOffset: -2.0,
      patrolAmp: 1.5,
      patrolSpeed: 0.9,
      phase: 0.4,
      radius: 1.15
    }
  ],
  boulders: [
    // Opening: Symmetrical teaching island (both left & right openings > 8.5u clear)
    { nearX: 0, nearZ: -44, lateralMode: "absolute", lateralValue: 0.0, radius: 2.1 },
    { nearX: 0, nearZ: -56, lateralMode: "absolute", lateralValue: 0.0, radius: 2.1 },
    // Major Fork: Delta shoal divider chain separating Right Inside Shortcut (~7.5u-7.8u) vs Left Wide Lane (~12.2u-12.5u)
    { nearX: 14, nearZ: -125, lateralMode: "absolute", lateralValue: 2.1, radius: 1.95 },
    { nearX: 30, nearZ: -140, lateralMode: "absolute", lateralValue: 2.4, radius: 2.05 },
    { nearX: 50, nearZ: -151, lateralMode: "absolute", lateralValue: 2.4, radius: 2.05 },
    { nearX: 67, nearZ: -167, lateralMode: "absolute", lateralValue: 2.2, radius: 1.95 },
    { nearX: 74, nearZ: -186, lateralMode: "absolute", lateralValue: 1.9, radius: 1.9 },
    // Outside bank cushion rock
    { nearX: 36, nearZ: -143, lateralMode: "ratio", lateralValue: -0.86, radius: 1.9 },
    // Celebratory split marker in wide recovery sprint before FINISH
    { nearX: 32, nearZ: -356, lateralMode: "absolute", lateralValue: 0.0, radius: 1.7 }
  ]
};

export function buildTwinForksLayout(): CourseLayout {
  return compileCourseLayout(TWIN_FORKS_BLUEPRINT);
}

export const TWIN_FORKS_LEVEL: CourseLevelDefinition = {
  levelId: "twin-forks",
  batch: 2,
  order: 3,
  name: "Twin Forks",
  difficulty: "Intermediate",
  lobbyDescription:
    "Call your delta route early—thread the tight inside shortcut or cruise the wide outer river fork.",
  themeSummary:
    "A broad sunny river delta split by low-poly rocky shoals into clearly readable fast and safe channels.",
  mainMechanic:
    "Pre-turn crew communication and lane commitment across a wide split river delta before merging into a recovery finish.",
  reusedMechanics: [
    "Wide single-centerline delta geometry (halfWidth up to 13.2u for dual-route choice)",
    "Non-lethal shoal divider boulders (CornerBoulderDef x9) separating inside and outside lanes",
    "Slow-patrolling Floating Spiked Mines (FloatingMineDef x3) differentiating route risk",
    "Confluence Double Spiked Gate (DoubleGateDef x1) with safe braking basin",
    "Spiked canal borders & auto-aligned Checkpoints (CheckpointDef x3)"
  ],
  safeWaitingAreas: [
    {
      id: "opening-delta-approach",
      label: "Opening Split Approach",
      startX: 0,
      startZ: -12,
      endX: 0,
      endZ: -32,
      minHalfWidth: 9.6,
      notes: "Long straight sightline into the symmetrical opening teaching island."
    },
    {
      id: "delta-crossroads-cp1",
      label: "Delta Crossroads (CP 1)",
      startX: 0,
      startZ: -86,
      endX: 4,
      endZ: -108,
      minHalfWidth: 9.4,
      notes: "Positioned clearly before the major fork so crews can call 'Fast Right' or 'Safe Left' without drifting into either entrance."
    },
    {
      id: "confluence-recovery-basin",
      label: "Confluence Recovery Stretch (CP 2)",
      startX: 66,
      startZ: -232,
      endX: 32,
      endZ: -312,
      minHalfWidth: 9.0,
      notes: "Generous post-merge recovery stretch and braking basin ahead of the finale lock gate."
    }
  ],
  visualTheme: {
    skyHex: "#6ed3ff",
    fogHex: "#92e1ff",
    fogNear: 82,
    fogFar: 205,
    waterHex: "#19a9e6",
    grassHex: "#4ec23d",
    cliffHex: "#e69c4c",
    spikeBumperHex: "#9c3fc4",
    accentNotes:
      "Lush river-delta greens and bright teal water matching the original low-poly cartoon palette."
  },
  blueprint: TWIN_FORKS_BLUEPRINT,
  buildLayout: buildTwinForksLayout,
  optionalUpgrades: {
    splitBranches: TWIN_FORKS_SPLIT_BRANCHES
  }
};

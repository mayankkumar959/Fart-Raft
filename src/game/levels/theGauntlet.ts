import type { CourseLayout } from "../TrackData";
import { compileCourseLayout } from "./courseBuilder";
import type { CourseBlueprint, CourseLevelDefinition } from "./types";

export const THE_GAUNTLET_BLUEPRINT: CourseBlueprint = {
  totalSamples: 300,
  controlPoints: [
    // Start Lagoon
    { x: 0, z: 16, halfWidth: 11.5 },
    { x: 0, z: 6, halfWidth: 10.6 },
    { x: 0, z: -4, halfWidth: 8.4 },      // START Archway
    // Section 1 (Opening): Recognizable Lock Gate -> Safe Pocket -> Crusher rhythm to settle the crew
    { x: 0, z: -24, halfWidth: 9.2 },     // Waiting Pocket 1
    { x: 0, z: -42, halfWidth: 7.8 },     // Gate 0
    { x: 0, z: -64, halfWidth: 9.0 },     // Safe Pocket between Gate 0 & Crusher 0 (40u spacing!)
    { x: 0, z: -82, halfWidth: 7.8 },     // Crusher 0
    { x: 0, z: -108, halfWidth: 9.2 },    // Checkpoint 1: Tournament Plaza
    // Section 2 (Middle A): Wide Split-Lane Basin (Bumper Bay + Twin Forks combo)
    { x: -12, z: -130, halfWidth: 11.2 },
    { x: -34, z: -148, halfWidth: 12.2 }, // Split Basin: fast left inside (~7.1u) vs safe right outside (~11.4u)
    { x: -56, z: -168, halfWidth: 12.2 },
    { x: -64, z: -194, halfWidth: 11.2 },
    { x: -56, z: -220, halfWidth: 9.4 },  // Checkpoint 2: Rapids Overlook
    // Section 3 (Middle B): Crossing Debris Gauntlet -> Meaningful Recovery Stretch
    { x: -38, z: -242, halfWidth: 8.8 },
    { x: -18, z: -260, halfWidth: 8.6 },  // Crossing Mine 1
    { x: -2, z: -282, halfWidth: 8.8 },   // Crossing Mine 2
    { x: 4, z: -308, halfWidth: 9.2 },    // Meaningful Recovery Stretch + Checkpoint 3: Championship Gatehouse!
    // Section 4 (Finale): Timed Offset Gate -> Safe Mid-Pocket -> Crusher -> Visible Straight Finish Sprint!
    { x: 4, z: -332, halfWidth: 9.2 },    // Pre-Finale Waiting Basin
    { x: 4, z: -350, halfWidth: 7.8 },    // Finale Gate 1
    { x: 4, z: -372, halfWidth: 9.4 },    // Finale Mid-Pocket (40u between Gate 1 & Crusher 1!)
    { x: 4, z: -390, halfWidth: 7.8 },    // Finale Crusher 1
    { x: 4, z: -422, halfWidth: 8.8 },    // Straight Finish Sprint (FINISH clearly visible ahead!)
    { x: 4, z: -446, halfWidth: 8.6 },    // FINISH Archway
    { x: 4, z: -468, halfWidth: 11.5 }    // Championship Victory Lagoon
  ],
  startArchTarget: { x: 0, z: -4 },
  finishArchTarget: { x: 4, z: -446 },
  checkpoints: [
    { x: 0, z: 6, label: "Start Lagoon" },
    { x: 0, z: -108, label: "Tournament Plaza" },
    { x: -56, z: -220, label: "Rapids Overlook" },
    { x: 4, z: -308, label: "Championship Gatehouse" }
  ],
  doubleGates: [
    { x: 0, z: -42, period: 5.0, phase: 0.0 },
    { x: 4, z: -350, period: 4.6, phase: 0.4 }
  ],
  crushers: [
    { x: 0, z: -82, period: 4.8, phase: 1.6 },
    { x: 4, z: -390, period: 4.4, phase: 2.1 }
  ],
  mines: [
    // Section 2 Outside Lane gentle buoy
    {
      x: -62,
      z: -186,
      lateralOffset: 2.6,
      patrolAmp: 1.7,
      patrolSpeed: 1.0,
      phase: 0.0,
      radius: 1.2
    },
    // Section 3 Staggered Driftwood Crossings (spaced 26u apart)
    {
      x: -20,
      z: -258,
      lateralOffset: 0.0,
      patrolAmp: 3.4,
      patrolSpeed: 1.18,
      phase: 0.2,
      radius: 1.25
    },
    {
      x: -4,
      z: -280,
      lateralOffset: 0.0,
      patrolAmp: 3.4,
      patrolSpeed: 1.22,
      phase: 3.1,
      radius: 1.25
    },
    // Finale straight sprint last weave buoy with FINISH archway gleaming right behind it
    {
      x: 4,
      z: -416,
      lateralOffset: 0.0,
      patrolAmp: 2.8,
      patrolSpeed: 1.15,
      phase: 0.8,
      radius: 1.2
    }
  ],
  boulders: [
    // Section 2 Split Basin Divider Chain (Left Fast Shortcut ~7.1u vs Right Safe Wide ~11.4u)
    { nearX: -24, nearZ: -140, lateralMode: "absolute", lateralValue: -2.1, radius: 1.95 },
    { nearX: -44, nearZ: -156, lateralMode: "absolute", lateralValue: -2.2, radius: 2.0 },
    { nearX: -60, nearZ: -175, lateralMode: "absolute", lateralValue: -2.1, radius: 1.95 },
    // Outer curve cushions
    { nearX: -42, nearZ: -155, lateralMode: "ratio", lateralValue: 0.85, radius: 1.85 },
    { nearX: -36, nearZ: -242, lateralMode: "ratio", lateralValue: -0.82, radius: 1.8 },
    // Finale safe mid-pocket marker stones
    { nearX: 4, nearZ: -372, lateralMode: "ratio", lateralValue: -0.84, radius: 1.55 },
    { nearX: 4, nearZ: -372, lateralMode: "ratio", lateralValue: 0.84, radius: 1.55 }
  ]
};

export function buildTheGauntletLayout(): CourseLayout {
  return compileCourseLayout(THE_GAUNTLET_BLUEPRINT);
}

export const THE_GAUNTLET_LEVEL: CourseLevelDefinition = {
  levelId: "the-gauntlet",
  batch: 3,
  order: 8,
  name: "The Gauntlet",
  difficulty: "Finale",
  lobbyDescription:
    "The tournament finale—master lock gates, crushers, split rapids, and moving gaps in one epic run.",
  themeSummary:
    "A championship tournament canal uniting every proven campaign obstacle with crisp per-section checkpoints.",
  mainMechanic:
    "Combining every previously taught skill—braking for gates, crusher pocket timing, split-lane decisions, and crossing debris—under tournament pressure.",
  reusedMechanics: [
    "Double Spiked Gates (DoubleGateDef x2)",
    "Overhead Spiked Crushers (OverheadCrusherDef x2)",
    "Split-lane non-lethal divider boulders & bank cushions (CornerBoulderDef x7)",
    "Patrolling Floating Spiked Mines (FloatingMineDef x4)",
    "Spiked canal borders & 4 section-isolated Checkpoints (CheckpointDef x4)"
  ],
  safeWaitingAreas: [
    {
      id: "opening-gate-crusher-pocket",
      label: "Opening Gate-to-Crusher Pocket",
      startX: 0,
      startZ: -50,
      endX: 0,
      endZ: -74,
      minHalfWidth: 8.8,
      notes: "24u clear pocket between Opening Gate 0 and Crusher 0."
    },
    {
      id: "tournament-plaza-cp1",
      label: "Tournament Plaza (CP 1)",
      startX: 0,
      startZ: -96,
      endX: -6,
      endZ: -120,
      minHalfWidth: 9.2,
      notes: "Clean reset staging before the split-lane basin."
    },
    {
      id: "championship-gatehouse-cp3",
      label: "Championship Gatehouse (CP 3)",
      startX: 4,
      startZ: -302,
      endX: 4,
      endZ: -342,
      minHalfWidth: 9.2,
      notes: "40u meaningful recovery & braking stretch before the final timed crossing."
    },
    {
      id: "finale-gate-crusher-pocket",
      label: "Finale Gatehouse Mid-Pocket",
      startX: 4,
      startZ: -358,
      endX: 4,
      endZ: -382,
      minHalfWidth: 9.2,
      notes: "24u safe pocket between Finale Gate 1 and Finale Crusher 1 before the visible straight finish sprint."
    }
  ],
  visualTheme: {
    skyHex: "#5dc4ff",
    fogHex: "#87dcff",
    fogNear: 85,
    fogFar: 215,
    waterHex: "#1aa8f0",
    grassHex: "#4ec938",
    cliffHex: "#eb933b",
    spikeBumperHex: "#9333ea",
    accentNotes:
      "Vibrant tournament-day sunlight matching the original course with clear gold/purple contrast."
  },
  blueprint: THE_GAUNTLET_BLUEPRINT,
  buildLayout: buildTheGauntletLayout
};

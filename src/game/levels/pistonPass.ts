import type { CourseLayout } from "../TrackData";
import { compileCourseLayout } from "./courseBuilder";
import type { CourseBlueprint, CourseLevelDefinition } from "./types";

export const PISTON_PASS_BLUEPRINT: CourseBlueprint = {
  totalSamples: 270,
  controlPoints: [
    // Start Lagoon
    { x: 0, z: 16, halfWidth: 11.5 },
    { x: 0, z: 6, halfWidth: 10.6 },
    { x: 0, z: -4, halfWidth: 8.4 },      // START Archway
    // Opening: Unobstructed straight sightline into Teaching Crusher 0 (long safe window)
    { x: 0, z: -24, halfWidth: 9.2 },     // Safe Waiting Pocket 1
    { x: 0, z: -46, halfWidth: 8.0 },     // Crusher 0 (Teaching Piston: 5.6s cycle)
    { x: 0, z: -72, halfWidth: 8.8 },     // Checkpoint 1: Piston Deck 1 (after first crusher!)
    // Middle: Smooth mechanical jog into Twin Piston Corridor with marked central safe pocket
    { x: 10, z: -94, halfWidth: 8.8 },
    { x: 28, z: -110, halfWidth: 9.0 },
    { x: 38, z: -130, halfWidth: 9.2 },   // Pre-Twin Safe Pocket
    { x: 38, z: -152, halfWidth: 8.0 },   // Crusher 1 (Twin A)
    { x: 38, z: -172, halfWidth: 9.4 },   // Marked Mid-Piston Safe Pocket (37.9u center-to-center!)
    { x: 38, z: -190, halfWidth: 8.0 },   // Crusher 2 (Twin B)
    { x: 38, z: -214, halfWidth: 9.0 },   // Checkpoint 2: Press Foundry (before finale!)
    // Finale: Offset 3-Piston Gauntlet (rewards 1 clean burst OR calm pocket-by-pocket crossing)
    { x: 28, z: -236, halfWidth: 9.0 },
    { x: 16, z: -256, halfWidth: 9.4 },   // Finale Staging Pocket
    { x: 16, z: -274, halfWidth: 7.8 },   // Crusher 3 (Finale Piston 1)
    { x: 16, z: -292, halfWidth: 9.2 },   // Finale Safe Pocket A (32.9u center-to-center!)
    { x: 16, z: -308, halfWidth: 7.8 },   // Crusher 4 (Finale Piston 2, offset)
    { x: 16, z: -326, halfWidth: 9.2 },   // Finale Safe Pocket B (34.6u center-to-center!)
    { x: 16, z: -342, halfWidth: 7.8 },   // Crusher 5 (Finale Piston 3, offset)
    { x: 16, z: -368, halfWidth: 8.6 },   // Calm exit straight
    { x: 16, z: -388, halfWidth: 8.4 },   // FINISH Archway
    { x: 16, z: -408, halfWidth: 11.5 }   // Victory Lagoon
  ],
  startArchTarget: { x: 0, z: -4 },
  finishArchTarget: { x: 16, z: -388 },
  checkpoints: [
    { x: 0, z: 6, label: "Start Lagoon" },
    { x: 0, z: -72, label: "Piston Deck 1" },
    { x: 38, z: -214, label: "Press Foundry" }
  ],
  doubleGates: [],
  crushers: [
    // Opening Teaching Crusher: 5.6s cycle -> 2.46s high + 0.90s shaking warning = 3.36s safe!
    { x: 0, z: -46, period: 5.6, phase: 0.0 },
    // Middle Twin Crushers: 37.9u apart (32.1u clear holding pocket outside both lethal bands)
    { x: 38, z: -152, period: 4.8, phase: 0.0 },
    { x: 38, z: -190, period: 4.8, phase: 2.0 },
    // Finale Offset Triple Crushers: 33-34.6u apart (27-28.8u clear pockets);
    // staggered phases 0.0 / 1.1 / 2.2 reward one clean high-speed burst OR calm 3-stage waiting!
    { x: 16, z: -274, period: 4.4, phase: 0.0 },
    { x: 16, z: -308, period: 4.4, phase: 1.1 },
    { x: 16, z: -342, period: 4.4, phase: 2.2 }
  ],
  mines: [],
  boulders: [
    // Bankside marker boulders visually framing every safe waiting pocket (zero trap gaps)
    { nearX: 0, nearZ: -24, lateralMode: "ratio", lateralValue: -0.82, radius: 1.65 },
    { nearX: 0, nearZ: -24, lateralMode: "ratio", lateralValue: 0.82, radius: 1.65 },
    { nearX: 22, nearZ: -105, lateralMode: "ratio", lateralValue: -0.82, radius: 1.75 },
    { nearX: 38, nearZ: -172, lateralMode: "ratio", lateralValue: -0.85, radius: 1.6 },
    { nearX: 38, nearZ: -172, lateralMode: "ratio", lateralValue: 0.85, radius: 1.6 },
    { nearX: 16, nearZ: -292, lateralMode: "ratio", lateralValue: -0.85, radius: 1.55 },
    { nearX: 16, nearZ: -326, lateralMode: "ratio", lateralValue: 0.85, radius: 1.55 }
  ]
};

export function buildPistonPassLayout(): CourseLayout {
  return compileCourseLayout(PISTON_PASS_BLUEPRINT);
}

export const PISTON_PASS_LEVEL: CourseLevelDefinition = {
  levelId: "piston-pass",
  batch: 2,
  order: 5,
  name: "Piston Pass",
  difficulty: "Intermediate to Hard",
  lobbyDescription:
    "Read the overhead crusher rhythms, hold tight in widened safe pockets, and time a clean burst through the finale press.",
  themeSummary:
    "A bright mechanical canal lined with twin-pillar overhead crushers, pulsing red water shadows, and widened holding bays.",
  mainMechanic:
    "Learning overhead crusher shake/shadow warnings and chaining safe holding pockets—either in cautious stages or one fast rhythm burst.",
  reusedMechanics: [
    "Overhead Spiked Crushers (OverheadCrusherDef x6 with native shaking warning & red water danger shadows)",
    "Widened safe waiting pockets (halfWidth 9.2u-9.4u, >= 27u clear between adjacent crushers)",
    "Bankside pocket marker stones (CornerBoulderDef x7)",
    "Spiked canal borders & auto-aligned Checkpoints (CheckpointDef x3)"
  ],
  safeWaitingAreas: [
    {
      id: "teaching-piston-bay",
      label: "Piston 1 Sightline Bay",
      startX: 0,
      startZ: -16,
      endX: 0,
      endZ: -38,
      minHalfWidth: 8.8,
      notes: "22u straight unobstructed staging area before Teaching Crusher 0."
    },
    {
      id: "twin-piston-mid-pocket",
      label: "Twin Piston Center Pocket",
      startX: 38,
      startZ: -158,
      endX: 38,
      endZ: -184,
      minHalfWidth: 9.2,
      notes: "32.1u clear space between Crusher 1 and Crusher 2 lethal zones; plenty of room for a 6-player raft to brake, drift, and spin safely."
    },
    {
      id: "finale-piston-pocket-a",
      label: "Finale Press Pocket A",
      startX: 16,
      startZ: -280,
      endX: 16,
      endZ: -302,
      minHalfWidth: 9.0,
      notes: "27.2u clear safe pocket between Finale Crushers 3 and 4."
    },
    {
      id: "finale-piston-pocket-b",
      label: "Finale Press Pocket B",
      startX: 16,
      startZ: -314,
      endX: 16,
      endZ: -336,
      minHalfWidth: 9.0,
      notes: "28.8u clear safe pocket between Finale Crushers 4 and 5."
    }
  ],
  visualTheme: {
    skyHex: "#76c9f5",
    fogHex: "#9cd9fa",
    fogNear: 82,
    fogFar: 205,
    waterHex: "#1ea6e8",
    grassHex: "#55b848",
    cliffHex: "#d68d49",
    spikeBumperHex: "#8e3cb8",
    accentNotes:
      "Crisp orange-pillar / purple-beam crusher contrast against sunny canal water using native TrackBuilder materials."
  },
  blueprint: PISTON_PASS_BLUEPRINT,
  buildLayout: buildPistonPassLayout
};

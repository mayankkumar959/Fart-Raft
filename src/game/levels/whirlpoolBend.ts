import type { CourseLayout } from "../TrackData";
import { compileCourseLayout } from "./courseBuilder";
import type { CourseBlueprint, CourseLevelDefinition, WhirlpoolZoneSpec } from "./types";

/**
 * Optional engine upgrade for Whirlpool Bend: smooth inward pull + tangential swirl basin.
 * maxPullAccel (4.2 u/s^2) is capped well below single-seat thrust (13.8 solo / 16.5 co-op),
 * and falloff tapers to 0 at outerWarningRadius (16.5u), so any crew reacting early can
 * comfortably hold the wide outer bank or blast out of the swirl eye.
 */
export const WHIRLPOOL_BEND_ZONES: WhirlpoolZoneSpec[] = [
  {
    id: "rocky-basin-vortex",
    label: "Rocky Basin Whirlpool",
    centerX: -76,
    centerZ: -128,
    outerWarningRadius: 16.5,
    coreRadius: 3.4,
    maxPullAccel: 4.2,
    maxSwirlAccel: 3.4,
    swirlDirection: 1,
    angularTorque: 0.75,
    swirlColorHex: "#e0f2fe"
  }
];

export const WHIRLPOOL_BEND_BLUEPRINT: CourseBlueprint = {
  totalSamples: 270,
  controlPoints: [
    // Start Lagoon
    { x: 0, z: 16, halfWidth: 11.5 },
    { x: 0, z: 6, halfWidth: 10.6 },
    { x: 0, z: -4, halfWidth: 8.8 },      // START Archway
    // Opening: Broad West turn with obvious wide safe outside bank
    { x: 0, z: -26, halfWidth: 9.4 },
    { x: -10, z: -48, halfWidth: 10.2 },
    { x: -30, z: -64, halfWidth: 10.4 },
    { x: -52, z: -74, halfWidth: 9.6 },   // Checkpoint 1: Basin Rim (before the whirlpool basin!)
    // Middle: Sweeping Rocky Whirlpool Basin (broad outer bank + tighter fast inner apex)
    { x: -72, z: -88, halfWidth: 11.4 },
    { x: -84, z: -112, halfWidth: 12.6 },
    { x: -82, z: -140, halfWidth: 12.6 },
    { x: -66, z: -164, halfWidth: 11.8 },
    { x: -40, z: -178, halfWidth: 11.0 },
    { x: -14, z: -192, halfWidth: 10.2 },
    { x: 0, z: -214, halfWidth: 9.2 },    // Checkpoint 2: Eddy Exit (short recovery stretch!)
    // Finale: Clear exit with braking pocket -> Exit Lock Gate -> guided rocky chute -> FINISH
    { x: 4, z: -238, halfWidth: 9.2 },    // Braking area before Exit Gate
    { x: 4, z: -258, halfWidth: 8.2 },    // Exit Lock Gate
    { x: 4, z: -284, halfWidth: 9.2 },
    { x: 4, z: -314, halfWidth: 8.8 },
    { x: 4, z: -340, halfWidth: 8.6 },    // FINISH Archway
    { x: 4, z: -360, halfWidth: 11.5 }    // Victory Lagoon
  ],
  startArchTarget: { x: 0, z: -4 },
  finishArchTarget: { x: 4, z: -340 },
  checkpoints: [
    { x: 0, z: 6, label: "Start Lagoon" },
    { x: -52, z: -74, label: "Basin Rim" },
    { x: 0, z: -214, label: "Eddy Exit" }
  ],
  doubleGates: [
    { x: 4, z: -258, period: 5.0, phase: 0.4 }
  ],
  crushers: [],
  mines: [
    // Opening broad turn inner mine encouraging outer-bank awareness
    {
      x: -16,
      z: -53,
      lateralOffset: -2.4,
      patrolAmp: 1.1,
      patrolSpeed: 0.85,
      phase: 0.0,
      radius: 1.15
    },
    // Whirlpool basin swirling mines across inner-mid basin (wide outer bank remains open)
    {
      x: -84,
      z: -116,
      lateralOffset: 1.6,
      patrolAmp: 2.2,
      patrolSpeed: 1.05,
      phase: 0.0,
      radius: 1.2
    },
    {
      x: -78,
      z: -146,
      lateralOffset: 1.6,
      patrolAmp: 2.2,
      patrolSpeed: 1.1,
      phase: 2.6,
      radius: 1.2
    },
    // Finale exit buoy after recovery gate
    {
      x: 4,
      z: -298,
      lateralOffset: 0.0,
      patrolAmp: 2.2,
      patrolSpeed: 1.0,
      phase: 1.0,
      radius: 1.15
    }
  ],
  boulders: [
    // Opening outer bend cushion rock
    { nearX: -26, nearZ: -61, lateralMode: "ratio", lateralValue: 0.84, radius: 1.9 },
    // Rocky basin perimeter & vortex center island marking the fast inner cut vs wide outer sweep
    { nearX: -82, nearZ: -100, lateralMode: "ratio", lateralValue: -0.84, radius: 1.95 },
    { nearX: -84, nearZ: -128, lateralMode: "absolute", lateralValue: 2.2, radius: 2.1 },
    { nearX: -66, nearZ: -164, lateralMode: "ratio", lateralValue: -0.84, radius: 1.95 },
    { nearX: -34, nearZ: -181, lateralMode: "ratio", lateralValue: 0.82, radius: 1.9 },
    // Exit funnel guide stones
    { nearX: 4, nearZ: -280, lateralMode: "ratio", lateralValue: -0.8, radius: 1.75 },
    { nearX: 4, nearZ: -318, lateralMode: "ratio", lateralValue: 0.8, radius: 1.75 }
  ]
};

export function buildWhirlpoolBendLayout(): CourseLayout {
  return compileCourseLayout(WHIRLPOOL_BEND_BLUEPRINT);
}

export const WHIRLPOOL_BEND_LEVEL: CourseLevelDefinition = {
  levelId: "whirlpool-bend",
  batch: 2,
  order: 4,
  name: "Whirlpool Bend",
  difficulty: "Intermediate",
  lobbyDescription:
    "Carve around a sweeping rocky basin, fight sideways drift, and line up for a clean exit sprint.",
  themeSummary:
    "A sculpted rocky river basin with a broad outer sweep, swirling eddy center rock, and clear exit gate.",
  mainMechanic:
    "Managing lateral momentum and drift correction through sweeping high-curvature basins before braking cleanly for the exit.",
  reusedMechanics: [
    "High-sweep curved canal geometry (halfWidth up to 12.6u in the rocky basin)",
    "Rocky basin boulders (CornerBoulderDef x7) framing the swirl eye and outer bank cushions",
    "Patrolling Floating Spiked Mines (FloatingMineDef x4) simulating swirling basin debris",
    "Exit Double Spiked Gate (DoubleGateDef x1) preceded by a dedicated braking recovery stretch",
    "Spiked canal borders & Checkpoints (CheckpointDef x3)"
  ],
  safeWaitingAreas: [
    {
      id: "basin-rim-cp1",
      label: "Basin Rim Approach (CP 1)",
      startX: -40,
      startZ: -68,
      endX: -62,
      endZ: -80,
      minHalfWidth: 9.6,
      notes: "Calm entry stretch before committing to the outer sweep or fast inside line of the rocky basin."
    },
    {
      id: "eddy-exit-braking-zone",
      label: "Eddy Exit Recovery & Brake Zone (CP 2)",
      startX: -4,
      startZ: -206,
      endX: 4,
      endZ: -248,
      minHalfWidth: 9.2,
      notes: "42u straightening and braking zone after exiting the basin, giving ample time to prepare for the Exit Lock Gate."
    }
  ],
  visualTheme: {
    skyHex: "#62c7f7",
    fogHex: "#89d7fa",
    fogNear: 80,
    fogFar: 200,
    waterHex: "#1498de",
    grassHex: "#4ab846",
    cliffHex: "#c98b5b",
    spikeBumperHex: "#9c3fc4",
    accentNotes:
      "Deep cyan basin water and warm canyon-rock banks keeping full visual continuity with Course 1."
  },
  blueprint: WHIRLPOOL_BEND_BLUEPRINT,
  buildLayout: buildWhirlpoolBendLayout,
  optionalUpgrades: {
    whirlpools: WHIRLPOOL_BEND_ZONES
  }
};

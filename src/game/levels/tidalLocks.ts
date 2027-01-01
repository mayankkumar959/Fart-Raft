import type { CourseLayout } from "../TrackData";
import { compileCourseLayout } from "./courseBuilder";
import type { CourseBlueprint, CourseLevelDefinition, CurrentZoneSpec } from "./types";

/**
 * Optional engine upgrade for Tidal Locks: directional water current zones.
 * Force magnitudes (3.2 - 4.4 units/s^2) are intentionally well below a single seat's
 * thrust (13.8 solo / 16.5 co-op) and easily halted by braking (linearDrag = 4.4),
 * so 2-player crews and mobile touch players always remain in full control.
 */
export const TIDAL_LOCKS_CURRENT_ZONES: CurrentZoneSpec[] = [
  {
    id: "lock-1-tailwater",
    label: "Lock 1 Outflow Surge",
    centerX: 0,
    centerZ: -64,
    halfLengthAlong: 7.5,
    halfWidthAcross: 7.2,
    dirX: 0,
    dirZ: -1,
    strength: 3.6,
    visualTintHex: "#7dd3fc"
  },
  {
    id: "bend-drift-current",
    label: "East Canal Cross-Current",
    centerX: 30,
    centerZ: -122,
    halfLengthAlong: 13.0,
    halfWidthAcross: 7.4,
    dirX: 0.78,
    dirZ: -0.62,
    strength: 3.2,
    visualTintHex: "#38bdf8"
  },
  {
    id: "finale-lock-flush",
    label: "Twin Lock Outflow Flush",
    centerX: 36,
    centerZ: -326,
    halfLengthAlong: 9.0,
    halfWidthAcross: 7.2,
    dirX: 0,
    dirZ: -1,
    strength: 4.4,
    visualTintHex: "#bae6fd"
  }
];

export const TIDAL_LOCKS_BLUEPRINT: CourseBlueprint = {
  totalSamples: 260,
  controlPoints: [
    // Start Lagoon (calm wide pool aligned -Z for engine start cap & lily pads)
    { x: 0, z: 16, halfWidth: 11.5 },
    { x: 0, z: 6, halfWidth: 10.6 },
    { x: 0, z: -4, halfWidth: 8.4 },     // START Archway
    // Opening: Wide sunny entry canal into Lock 1 Waiting Basin
    { x: 0, z: -22, halfWidth: 8.4 },
    { x: 0, z: -40, halfWidth: 9.6 },    // Safe Waiting Basin 1
    { x: 0, z: -56, halfWidth: 8.2 },    // Lock Gate 1 (Teaching Gate)
    { x: 0, z: -76, halfWidth: 8.6 },    // Checkpoint 1: Lock 1 Basin
    // Middle: Gentle sweeping East bend with generous straightening stretch before Lock 2
    { x: 4, z: -96, halfWidth: 8.6 },
    { x: 16, z: -112, halfWidth: 8.8 },
    { x: 34, z: -124, halfWidth: 8.8 },
    { x: 48, z: -138, halfWidth: 8.8 },
    { x: 54, z: -156, halfWidth: 8.8 },  // Straightened heading -Z (40u clear sightline to Gate 2)
    { x: 54, z: -178, halfWidth: 9.6 },  // Safe Waiting Basin 2
    { x: 54, z: -196, halfWidth: 8.0 },  // Lock Gate 2
    { x: 54, z: -220, halfWidth: 8.6 },  // Checkpoint 2: Twin Lock Approach
    // Finale: Gentle alignment into Twin Offset Lock Gates with wide mid-lock safe pocket
    { x: 48, z: -238, halfWidth: 8.6 },
    { x: 38, z: -256, halfWidth: 9.4 },  // Safe Waiting Basin 3 (Pre-Twin Locks)
    { x: 36, z: -274, halfWidth: 7.8 },  // Lock Gate 3 (Outer Twin Lock)
    { x: 36, z: -294, halfWidth: 9.6 },  // Safe Mid-Lock Waiting Pocket (39u between Gate 3 & Gate 4)
    { x: 36, z: -314, halfWidth: 7.8 },  // Lock Gate 4 (Inner Twin Lock, offset phase)
    { x: 36, z: -338, halfWidth: 8.6 },  // Calm recovery sprint
    { x: 36, z: -358, halfWidth: 8.2 },  // FINISH Archway
    { x: 36, z: -378, halfWidth: 11.5 }  // Victory Lagoon
  ],
  startArchTarget: { x: 0, z: -4 },
  finishArchTarget: { x: 36, z: -358 },
  checkpoints: [
    { x: 0, z: 6, label: "Start Lagoon" },
    { x: 0, z: -76, label: "Lock 1 Basin" },
    { x: 54, z: -220, label: "Twin Lock Approach" }
  ],
  doubleGates: [
    // Gate 0 (Teaching Lock): 6.2s cycle -> 2.23s full-open dwell (~3.0s passable window)
    { x: 0, z: -56, period: 6.2, phase: 0.0 },
    // Gate 1 (Canal Bend Lock): 5.6s cycle -> 2.02s full-open dwell
    { x: 54, z: -196, period: 5.6, phase: 1.4 },
    // Gate 2 & 3 (Finale Twin Offset Locks): 5.4s cycle, 2.2s phase offset, 39u safe pocket between
    { x: 36, z: -274, period: 5.4, phase: 0.0 },
    { x: 36, z: -314, period: 5.4, phase: 2.2 }
  ],
  crushers: [],
  mines: [],
  boulders: [
    // Non-lethal stone entry pilings hugging the walls (visual entry markers, zero trap gap)
    { nearX: 0, nearZ: -22, lateralMode: "ratio", lateralValue: -0.82, radius: 1.65 },
    { nearX: 0, nearZ: -22, lateralMode: "ratio", lateralValue: 0.82, radius: 1.65 },
    // Forgiving curve cushion stones protecting crews from grazing spikes on the East bend
    { nearX: 20, nearZ: -115, lateralMode: "ratio", lateralValue: 0.82, radius: 1.75 },
    { nearX: 46, nearZ: -138, lateralMode: "ratio", lateralValue: -0.82, radius: 1.75 },
    // Finale recovery marker stones framing the finish sprint
    { nearX: 36, nearZ: -338, lateralMode: "ratio", lateralValue: -0.82, radius: 1.6 },
    { nearX: 36, nearZ: -338, lateralMode: "ratio", lateralValue: 0.82, radius: 1.6 }
  ]
};

export function buildTidalLocksLayout(): CourseLayout {
  return compileCourseLayout(TIDAL_LOCKS_BLUEPRINT);
}

export const TIDAL_LOCKS_LEVEL: CourseLevelDefinition = {
  levelId: "tidal-locks",
  batch: 1,
  order: 1,
  name: "Tidal Locks",
  difficulty: "Beginner",
  lobbyDescription:
    "Brake in sunny canal basins, read the swinging lock gates, and burst through twin finale locks together.",
  themeSummary:
    "A bright canal with stone-accented entry markers, wide lock holding basins, and clean sightlines.",
  mainMechanic:
    "Coordinated braking before timed double lock gates, holding position in wide basins, and bursting through together.",
  reusedMechanics: [
    "Spiked canal borders (continuous lethal banks between START and FINISH)",
    "Swinging Double Spiked Gates (DoubleGateDef with generous 5.4s-6.2s periods)",
    "Non-lethal bankside boulders (CornerBoulderDef as entry markers and bend cushions)",
    "Checkpoints & auto-aligned respawns (CheckpointDef)"
  ],
  safeWaitingAreas: [
    {
      id: "lock-1-holding-basin",
      label: "Lock 1 Holding Basin",
      startX: 0,
      startZ: -30,
      endX: 0,
      endZ: -48,
      minHalfWidth: 8.8,
      notes: "18u straight widened pocket before Gate 1; full 6-player raft can brake and spin freely."
    },
    {
      id: "lock-2-straight-approach",
      label: "Lock 2 Straightening Pocket",
      startX: 54,
      startZ: -162,
      endX: 54,
      endZ: -188,
      minHalfWidth: 8.8,
      notes: "26u dead-straight stretch after the East bend to cancel drift before Gate 2."
    },
    {
      id: "pre-twin-lock-pocket",
      label: "Pre-Twin Lock Pocket",
      startX: 38,
      startZ: -248,
      endX: 36,
      endZ: -266,
      minHalfWidth: 9.0,
      notes: "Calm holding basin ahead of the finale pair."
    },
    {
      id: "mid-twin-lock-pocket",
      label: "Mid-Lock Safe Pocket",
      startX: 36,
      startZ: -282,
      endX: 36,
      endZ: -306,
      minHalfWidth: 9.2,
      notes: "24u clear safe pocket (39u center-to-center between Gates 3 and 4) for cautious 2-stage crossing."
    }
  ],
  visualTheme: {
    skyHex: "#6bd0ff",
    fogHex: "#87dcff",
    fogNear: 82,
    fogFar: 205,
    waterHex: "#1fb1f2",
    grassHex: "#5ac843",
    cliffHex: "#d8a86e",
    spikeBumperHex: "#9c3fc4",
    accentNotes:
      "Warm sandy-stone canal terraces and crisp sunny water matching the original low-poly cartoon palette."
  },
  blueprint: TIDAL_LOCKS_BLUEPRINT,
  buildLayout: buildTidalLocksLayout,
  optionalUpgrades: {
    currentZones: TIDAL_LOCKS_CURRENT_ZONES
  }
};

import * as THREE from "three";

export interface TrackSample {
  index: number;
  x: number;
  z: number;
  tx: number; // unit forward tangent x
  tz: number; // unit forward tangent z
  nx: number; // unit right normal x (perpendicular to tangent)
  nz: number; // unit right normal z
  halfWidth: number;
  dist: number; // cumulative arc distance from start
  hasSpikes: boolean;
}

export interface CheckpointDef {
  id: number;
  label: string;
  sampleIndex: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  halfWidth: number;
}

export interface DoubleGateDef {
  id: number;
  sampleIndex: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  halfWidth: number;
  period: number;
  phase: number;
}

export interface OverheadCrusherDef {
  id: number;
  sampleIndex: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  halfWidth: number;
  period: number;
  phase: number;
}

export interface FloatingMineDef {
  id: number;
  sampleIndex: number;
  baseX: number;
  baseZ: number;
  nx: number;
  nz: number;
  patrolAmp: number;
  patrolSpeed: number;
  phase: number;
  radius: number;
}

export interface CornerBoulderDef {
  id: number;
  x: number;
  z: number;
  radius: number;
}

export interface CourseLayout {
  samples: TrackSample[];
  totalLength: number;
  startLineIndex: number;
  finishLineIndex: number;
  checkpoints: CheckpointDef[];
  doubleGates: DoubleGateDef[];
  crushers: OverheadCrusherDef[];
  mines: FloatingMineDef[];
  boulders: CornerBoulderDef[];
}

export const RAFT_RADIUS = 2.05;
export const SPIKE_BORDER_INSET = 0.72;

interface ControlPoint {
  x: number;
  z: number;
  halfWidth: number;
}

// Carefully tuned 5-zone river course mirroring the gameplay video:
// Lagoon -> START -> Spiked Straight -> Hairpin S-Curves -> Twin Double Gates -> Crusher & Minefield -> Final Gate & FINISH
const CONTROL_POINTS: ControlPoint[] = [
  // Start Lagoon (calm wide pool for warming up)
  { x: 0, z: 16, halfWidth: 11.5 },
  { x: 0, z: 6, halfWidth: 10.5 },
  { x: 0, z: -4, halfWidth: 7.4 }, // START Archway sits right here
  // Zone 1: Spiked Straightaway
  { x: 0, z: -24, halfWidth: 6.9 },
  { x: 0, z: -48, halfWidth: 6.9 },
  // Zone 2: Hairpin Left-then-Right S-Curve (with Corner Boulders)
  { x: -5, z: -61, halfWidth: 7.3 },
  { x: -18, z: -67, halfWidth: 7.5 },
  { x: -36, z: -68, halfWidth: 7.4 },
  { x: -49, z: -76, halfWidth: 7.5 },
  { x: -52, z: -92, halfWidth: 7.1 },
  { x: -49, z: -108, halfWidth: 7.5 },
  { x: -36, z: -116, halfWidth: 7.4 },
  { x: -14, z: -117, halfWidth: 7.4 },
  { x: -2, z: -125, halfWidth: 7.4 },
  { x: 2, z: -140, halfWidth: 7.0 },
  // Zone 3: Twin Smashing Spiked Double Gates Straightaway
  { x: 2, z: -162, halfWidth: 6.9 },
  { x: 2, z: -188, halfWidth: 6.9 },
  { x: 2, z: -214, halfWidth: 7.0 },
  { x: 2, z: -230, halfWidth: 7.2 },
  // Zone 4: Curve into Overhead Spiked Crusher & Minefield Gauntlet
  { x: 10, z: -242, halfWidth: 7.5 },
  { x: 26, z: -246, halfWidth: 7.4 },
  { x: 42, z: -250, halfWidth: 7.5 },
  { x: 50, z: -264, halfWidth: 7.1 },
  { x: 50, z: -290, halfWidth: 7.0 },
  { x: 50, z: -320, halfWidth: 7.0 },
  { x: 50, z: -348, halfWidth: 7.0 },
  // Zone 5: Final Chicane, Gate #3 & FINISH Archway
  { x: 44, z: -362, halfWidth: 7.4 },
  { x: 28, z: -370, halfWidth: 7.4 },
  { x: 18, z: -382, halfWidth: 7.1 },
  { x: 18, z: -406, halfWidth: 7.0 },
  { x: 18, z: -428, halfWidth: 7.4 }, // FINISH Archway
  { x: 18, z: -446, halfWidth: 11.5 } // Victory Lagoon
];

export function buildCourseLayout(): CourseLayout {
  const curvePts = CONTROL_POINTS.map((p) => new THREE.Vector3(p.x, 0, p.z));
  const curve = new THREE.CatmullRomCurve3(curvePts, false, "catmullrom", 0.45);
  const totalSamples = 280;
  const spacedPoints = curve.getSpacedPoints(totalSamples - 1);

  // Helper to smoothly interpolate halfWidth along parameter u in [0, 1]
  const interpHalfWidth = (u: number): number => {
    const scaled = u * (CONTROL_POINTS.length - 1);
    const i0 = Math.floor(scaled);
    const i1 = Math.min(CONTROL_POINTS.length - 1, i0 + 1);
    const frac = scaled - i0;
    const smooth = frac * frac * (3 - 2 * frac);
    return CONTROL_POINTS[i0].halfWidth * (1 - smooth) + CONTROL_POINTS[i1].halfWidth * smooth;
  };

  const samples: TrackSample[] = [];
  let cumDist = 0;

  for (let i = 0; i < totalSamples; i++) {
    const p = spacedPoints[i];
    if (i > 0) {
      const prev = spacedPoints[i - 1];
      cumDist += Math.hypot(p.x - prev.x, p.z - prev.z);
    }

    const pPrev = spacedPoints[Math.max(0, i - 1)];
    const pNext = spacedPoints[Math.min(totalSamples - 1, i + 1)];
    let tx = pNext.x - pPrev.x;
    let tz = pNext.z - pPrev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    tx /= tLen;
    tz /= tLen;

    // Right-hand normal when looking along tangent (tx, tz) in XZ plane
    const nx = -tz;
    const nz = tx;

    const u = i / (totalSamples - 1);
    const halfWidth = interpHalfWidth(u);

    samples.push({
      index: i,
      x: p.x,
      z: p.z,
      tx,
      tz,
      nx,
      nz,
      halfWidth,
      dist: cumDist,
      hasSpikes: i >= 12 && i <= totalSamples - 14
    });
  }

  const totalLength = cumDist;
  const startLineIndex = 11;
  const finishLineIndex = totalSamples - 13;

  const sampleAtFraction = (frac: number): TrackSample => {
    const idx = Math.max(0, Math.min(samples.length - 1, Math.round(frac * (samples.length - 1))));
    return samples[idx];
  };

  // Find nearest sample to a rough world (x, z)
  const sampleNear = (x: number, z: number): TrackSample => {
    let best = samples[0];
    let bestD = Infinity;
    for (const s of samples) {
      const d = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  };

  // Checkpoints (Start Spawn = 0, then 4 course checkpoints)
  const cpTargets: Array<{ x: number; z: number; label: string }> = [
    { x: 0, z: 6, label: "Start Lagoon" },
    { x: 0, z: -46, label: "Hairpin S-Curves" },
    { x: 2, z: -148, label: "Smashing Double Gates" },
    { x: 46, z: -258, label: "Crusher & Minefield" },
    { x: 36, z: -366, label: "Final Gauntlet" }
  ];

  const checkpoints: CheckpointDef[] = cpTargets.map((t, idx) => {
    const s = sampleNear(t.x, t.z);
    return {
      id: idx,
      label: t.label,
      sampleIndex: s.index,
      x: s.x,
      z: s.z,
      tx: s.tx,
      tz: s.tz,
      nx: s.nx,
      nz: s.nz,
      halfWidth: s.halfWidth
    };
  });

  // Double Spiked Gates (Iconic obstacle from video!)
  const gateSpecs = [
    { x: 2, z: -172, period: 4.6, phase: 0.0 },
    { x: 2, z: -198, period: 4.6, phase: 1.7 },
    { x: 18, z: -396, period: 3.9, phase: 0.8 }
  ];
  const doubleGates: DoubleGateDef[] = gateSpecs.map((g, id) => {
    const s = sampleNear(g.x, g.z);
    return {
      id,
      sampleIndex: s.index,
      x: s.x,
      z: s.z,
      tx: s.tx,
      tz: s.tz,
      nx: s.nx,
      nz: s.nz,
      halfWidth: s.halfWidth,
      period: g.period,
      phase: g.phase
    };
  });

  // Overhead Spiked Crushers (Orange twin pillars + purple spiked beam)
  const crusherSpecs = [
    { x: 50, z: -278, period: 4.1, phase: 0.0 },
    { x: 50, z: -334, period: 3.6, phase: 1.4 }
  ];
  const crushers: OverheadCrusherDef[] = crusherSpecs.map((c, id) => {
    const s = sampleNear(c.x, c.z);
    return {
      id,
      sampleIndex: s.index,
      x: s.x,
      z: s.z,
      tx: s.tx,
      tz: s.tz,
      nx: s.nx,
      nz: s.nz,
      halfWidth: s.halfWidth,
      period: c.period,
      phase: c.phase
    };
  });

  // Floating Spiked Mines (Green & Red Bowser-shell style mines)
  const mineSpecs = [
    { x: 50, z: -294, patrolAmp: 2.9, patrolSpeed: 1.15, phase: 0.0, radius: 1.35 },
    { x: 50, z: -308, patrolAmp: 3.1, patrolSpeed: 1.25, phase: Math.PI, radius: 1.35 },
    { x: 50, z: -321, patrolAmp: 2.6, patrolSpeed: 1.4, phase: 1.4, radius: 1.3 },
    { x: 18, z: -412, patrolAmp: 2.8, patrolSpeed: 1.45, phase: 0.5, radius: 1.35 },
    { x: -30, z: -116, patrolAmp: 2.2, patrolSpeed: 1.0, phase: 2.1, radius: 1.25 }
  ];
  const mines: FloatingMineDef[] = mineSpecs.map((m, id) => {
    const s = sampleNear(m.x, m.z);
    return {
      id,
      sampleIndex: s.index,
      baseX: s.x,
      baseZ: s.z,
      nx: s.nx,
      nz: s.nz,
      patrolAmp: m.patrolAmp,
      patrolSpeed: m.patrolSpeed,
      phase: m.phase,
      radius: m.radius
    };
  });

  // Corner Boulders hugging curves (seen right after gates & bends in the video)
  const boulderSpecs = [
    { nearX: -12, nearZ: -64, lateralRatio: -0.76, radius: 1.85 },
    { nearX: -48, nearZ: -102, lateralRatio: 0.78, radius: 1.9 },
    { nearX: 2, nearZ: -218, lateralRatio: -0.72, radius: 1.95 },
    { nearX: 34, nearZ: -248, lateralRatio: 0.75, radius: 1.8 }
  ];
  const boulders: CornerBoulderDef[] = boulderSpecs.map((b, id) => {
    const s = sampleNear(b.nearX, b.nearZ);
    const offset = b.lateralRatio * (s.halfWidth - 0.6);
    return {
      id,
      x: s.x + s.nx * offset,
      z: s.z + s.nz * offset,
      radius: b.radius
    };
  });

  // Avoid unused helper warning
  void sampleAtFraction;

  return {
    samples,
    totalLength,
    startLineIndex,
    finishLineIndex,
    checkpoints,
    doubleGates,
    crushers,
    mines,
    boulders
  };
}

/**
 * Returns gate opening factor in [0, 1] where 0 = fully closed (lethal barrier) and 1 = wide open.
 * Uses crisp dwell intervals so teams can time their farts together!
 */
export function getGateOpenFactor(gate: DoubleGateDef, worldTime: number): number {
  const t = ((worldTime + gate.phase) % gate.period + gate.period) % gate.period;
  const u = t / gate.period;
  // 0.00 - 0.36: Wide open (dwell)
  // 0.36 - 0.48: Slamming shut
  // 0.48 - 0.80: Fully shut (dwell)
  // 0.80 - 1.00: Opening back up
  if (u < 0.36) return 1;
  if (u < 0.48) {
    const p = (u - 0.36) / 0.12;
    return 1 - p * p;
  }
  if (u < 0.80) return 0;
  const p = (u - 0.80) / 0.20;
  return p * p * (3 - 2 * p);
}

/**
 * Returns overhead crusher beam Y height and warning state.
 * Safe height = 7.4, lethal water slam = 0.35.
 */
export function getCrusherState(crusher: OverheadCrusherDef, worldTime: number): {
  y: number;
  isLethal: boolean;
  warningIntensity: number;
  justSlammed: boolean;
} {
  const t = ((worldTime + crusher.phase) % crusher.period + crusher.period) % crusher.period;
  const u = t / crusher.period;

  // 0.00 - 0.44: Raised high (safe)
  // 0.44 - 0.60: Shaking warning before drop
  // 0.60 - 0.68: Fast slam down!
  // 0.68 - 0.82: Resting in water (lethal)
  // 0.82 - 1.00: Rising back up
  const highY = 7.4;
  const lowY = 0.35;

  if (u < 0.44) {
    return { y: highY, isLethal: false, warningIntensity: 0, justSlammed: false };
  }
  if (u < 0.60) {
    const warn = (u - 0.44) / 0.16;
    const jitter = Math.sin(worldTime * 52) * 0.16 * warn;
    return { y: highY - 0.45 * warn + jitter, isLethal: false, warningIntensity: warn, justSlammed: false };
  }
  if (u < 0.68) {
    const p = (u - 0.60) / 0.08;
    const y = highY - (highY - lowY) * (p * p);
    return { y, isLethal: y < 2.2, warningIntensity: 1, justSlammed: p > 0.85 };
  }
  if (u < 0.82) {
    return { y: lowY, isLethal: true, warningIntensity: 1, justSlammed: false };
  }
  const p = (u - 0.82) / 0.18;
  const smooth = p * p * (3 - 2 * p);
  const y = lowY + (highY - lowY) * smooth;
  return { y, isLethal: y < 2.2, warningIntensity: 1 - smooth, justSlammed: false };
}

export function getMinePosition(mine: FloatingMineDef, worldTime: number): { x: number; z: number; bobY: number } {
  const offset = Math.sin(worldTime * mine.patrolSpeed + mine.phase) * mine.patrolAmp;
  const bobY = Math.sin(worldTime * 3.4 + mine.phase) * 0.18;
  return {
    x: mine.baseX + mine.nx * offset,
    z: mine.baseZ + mine.nz * offset,
    bobY
  };
}

export function findNearestTrackSample(
  samples: TrackSample[],
  x: number,
  z: number,
  hintIndex: number
): { sample: TrackSample; lateral: number; along: number } {
  const n = samples.length;
  const windowSize = 18;
  const start = Math.max(0, hintIndex - windowSize);
  const end = Math.min(n - 1, hintIndex + windowSize);

  let bestIdx = hintIndex;
  let bestDistSq = Infinity;

  for (let i = start; i <= end; i++) {
    const s = samples[i];
    const dSq = (x - s.x) ** 2 + (z - s.z) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }

  // Fallback full scan if raft jumped far (e.g. respawn)
  if (bestDistSq > 400) {
    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const dSq = (x - s.x) ** 2 + (z - s.z) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const sample = samples[bestIdx];
  const dx = x - sample.x;
  const dz = z - sample.z;
  const lateral = dx * sample.nx + dz * sample.nz;
  const along = dx * sample.tx + dz * sample.tz;
  return { sample, lateral, along };
}

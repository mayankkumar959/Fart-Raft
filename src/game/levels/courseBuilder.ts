import * as THREE from "three";
import type {
  CheckpointDef,
  CornerBoulderDef,
  CourseLayout,
  DoubleGateDef,
  FloatingMineDef,
  OverheadCrusherDef,
  TrackSample
} from "../TrackData";
import type { CourseBlueprint } from "./types";

/**
 * Compiles a declarative CourseBlueprint into the exact CourseLayout structure
 * consumed by TrackBuilder.ts and GameEngine.ts.
 *
 * Uses the same CatmullRomCurve3 ("catmullrom", tension 0.45) spine as src/game/TrackData.ts,
 * with arc-length-matched halfWidth interpolation so widened waiting basins, split-lane
 * bays, and safe crusher pockets align accurately with their world coordinates.
 */
export function compileCourseLayout(blueprint: CourseBlueprint): CourseLayout {
  const { controlPoints, totalSamples } = blueprint;
  const curvePts = controlPoints.map((p) => new THREE.Vector3(p.x, 0, p.z));
  const curve = new THREE.CatmullRomCurve3(curvePts, false, "catmullrom", 0.45);
  const spacedPoints = curve.getSpacedPoints(totalSamples - 1);

  // Measure arc-length position of each control point along the curve for accurate width interpolation
  const cpCount = controlPoints.length;
  const densePerSeg = 20;
  const cpArcDists: number[] = [0];
  let runningDist = 0;
  let prevPt = curve.getPoint(0);

  for (let seg = 0; seg < cpCount - 1; seg++) {
    for (let step = 1; step <= densePerSeg; step++) {
      const uSeg = (seg + step / densePerSeg) / (cpCount - 1);
      const pt = curve.getPoint(uSeg);
      runningDist += Math.hypot(pt.x - prevPt.x, pt.z - prevPt.z);
      prevPt = pt;
    }
    cpArcDists.push(runningDist);
  }
  const curveTotalDist = Math.max(1e-5, runningDist);

  const interpHalfWidthByDist = (dist: number): number => {
    if (dist <= 0) return controlPoints[0].halfWidth;
    if (dist >= curveTotalDist) return controlPoints[cpCount - 1].halfWidth;
    for (let k = 0; k < cpCount - 1; k++) {
      const d0 = cpArcDists[k];
      const d1 = cpArcDists[k + 1];
      if (dist <= d1 || k === cpCount - 2) {
        const frac = Math.max(0, Math.min(1, (dist - d0) / Math.max(1e-5, d1 - d0)));
        const smooth = frac * frac * (3 - 2 * frac);
        return controlPoints[k].halfWidth * (1 - smooth) + controlPoints[k + 1].halfWidth * smooth;
      }
    }
    return controlPoints[cpCount - 1].halfWidth;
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

    // Right-hand normal when looking along forward tangent (tx, tz) in XZ plane
    const nx = -tz;
    const nz = tx;

    samples.push({
      index: i,
      x: p.x,
      z: p.z,
      tx,
      tz,
      nx,
      nz,
      halfWidth: interpHalfWidthByDist(cumDist),
      dist: cumDist,
      hasSpikes: false
    });
  }

  const totalLength = cumDist;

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

  const startLineIndex = sampleNear(blueprint.startArchTarget.x, blueprint.startArchTarget.z).index;
  const finishLineIndex = sampleNear(blueprint.finishArchTarget.x, blueprint.finishArchTarget.z).index;

  // Keep hasSpikes strictly contiguous between START and FINISH so TrackBuilder.ts's
  // single buildRibbonMesh() renders clean uninterrupted canal bumpers.
  for (let i = 0; i < samples.length; i++) {
    samples[i].hasSpikes = i > startLineIndex && i < finishLineIndex;
  }

  const checkpoints: CheckpointDef[] = blueprint.checkpoints.map((t, idx) => {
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

  const doubleGates: DoubleGateDef[] = blueprint.doubleGates.map((g, id) => {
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

  const crushers: OverheadCrusherDef[] = blueprint.crushers.map((c, id) => {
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

  const mines: FloatingMineDef[] = blueprint.mines.map((m, id) => {
    const s = sampleNear(m.x, m.z);
    return {
      id,
      sampleIndex: s.index,
      baseX: s.x + s.nx * m.lateralOffset,
      baseZ: s.z + s.nz * m.lateralOffset,
      nx: s.nx,
      nz: s.nz,
      patrolAmp: m.patrolAmp,
      patrolSpeed: m.patrolSpeed,
      phase: m.phase,
      radius: m.radius
    };
  });

  const boulders: CornerBoulderDef[] = blueprint.boulders.map((b, id) => {
    const s = sampleNear(b.nearX, b.nearZ);
    const offset =
      b.lateralMode === "ratio"
        ? b.lateralValue * (s.halfWidth - 0.6)
        : b.lateralValue;
    return {
      id,
      x: s.x + s.nx * offset,
      z: s.z + s.nz * offset,
      radius: b.radius
    };
  });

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

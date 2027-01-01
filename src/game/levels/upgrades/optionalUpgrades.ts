import * as THREE from "three";
import { RAFT_RADIUS, type CourseLayout, type TrackSample } from "../../TrackData";
import type {
  CourseVisualTheme,
  CurrentZoneSpec,
  FloatingBumperUpgradeSpec,
  FloatingLogSpec,
  FogZoneSpec,
  IlluminatedBuoySpec,
  LevelOptionalUpgrades,
  WhirlpoolZoneSpec
} from "../types";

export interface UpgradePhysicsState {
  rx: number;
  rz: number;
  vx: number;
  vz: number;
  angularVel: number;
}

export interface UpgradeStepResult {
  bounced: boolean;
  poppedReason: string | null;
}

interface ResolvedBumper {
  spec: FloatingBumperUpgradeSpec;
  x: number;
  z: number;
}

interface ResolvedLog {
  spec: FloatingLogSpec;
  baseX: number;
  baseZ: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  mesh: THREE.Group;
}

export interface LevelUpgradeRuntime {
  group: THREE.Group;
  updateVisuals: (worldTime: number, raftX: number, raftZ: number) => void;
  stepPhysics: (state: UpgradePhysicsState, worldTime: number, dt: number) => UpgradeStepResult;
  dispose: () => void;
}

function findNearestSample(samples: TrackSample[], x: number, z: number): TrackSample {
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
}

/**
 * Optional helper: applies a course's CourseVisualTheme to the Three.js scene background & fog.
 * Leaves original lighting & cartoon look intact.
 */

/**
 * Optional helper: call BEFORE buildTrackScene(scene, layout) when enabling optional upgrades
 * so upgrade objects cleanly replace their base-engine proxy hazards instead of double-stacking:
 * - If floatingLogs are enabled (Driftwood Run), strips base proxy mines so logs own the crossing lanes.
 * - If floatingBumpers are enabled (Bumper Bay), strips overlapping base boulders at those exact spots.
 */
export function prepareLayoutForUpgrades(
  layout: CourseLayout,
  upgrades?: LevelOptionalUpgrades
): CourseLayout {
  if (!upgrades) return layout;

  let mines = layout.mines;
  let boulders = layout.boulders;

  if (upgrades.floatingLogs && upgrades.floatingLogs.length > 0) {
    mines = [];
  }

  if (upgrades.floatingBumpers && upgrades.floatingBumpers.length > 0) {
    const bumperCoords = upgrades.floatingBumpers.map((b) => {
      const s = findNearestSample(layout.samples, b.nearX, b.nearZ);
      const off = b.lateralMode === "ratio" ? b.lateralValue * (s.halfWidth - 0.6) : b.lateralValue;
      return { x: s.x + s.nx * off, z: s.z + s.nz * off };
    });
    boulders = layout.boulders.filter(
      (rock) => !bumperCoords.some((bc) => Math.hypot(rock.x - bc.x, rock.z - bc.z) < 2.2)
    );
  }

  return { ...layout, mines, boulders };
}

export function applyLevelVisualTheme(scene: THREE.Scene, theme: CourseVisualTheme): void {
  scene.background = new THREE.Color(theme.skyHex);
  scene.fog = new THREE.Fog(theme.fogHex, theme.fogNear, theme.fogFar);
}

/**
 * Builds optional Three.js props & physics runtime for a course's optionalUpgrades.
 * All geometries use the exact same low-poly cartoon style and MeshStandardMaterial
 * conventions as TrackBuilder.ts (mobile-friendly, zero external assets).
 */
export function createLevelUpgradeRuntime(
  scene: THREE.Scene,
  layout: CourseLayout,
  upgrades?: LevelOptionalUpgrades,
  baseTheme?: CourseVisualTheme
): LevelUpgradeRuntime {
  const group = new THREE.Group();
  scene.add(group);

  const currentZones: CurrentZoneSpec[] = upgrades?.currentZones ?? [];
  const whirlpools: WhirlpoolZoneSpec[] = upgrades?.whirlpools ?? [];
  const fogZones: FogZoneSpec[] = upgrades?.fogZones ?? [];
  const buoys: IlluminatedBuoySpec[] = upgrades?.illuminatedBuoys ?? [];

  const resolvedBumpers: ResolvedBumper[] = [];
  const resolvedLogs: ResolvedLog[] = [];
  const animatedCurrentMeshes: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; dirX: number; dirZ: number; phase: number }> = [];
  const whirlpoolMeshes: Array<{ mesh: THREE.Group; dir: 1 | -1 }> = [];
  const pulsingBuoys: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];

  // 1. Directional Water Current Zones (Tidal Locks)
  for (const cz of currentZones) {
    const yaw = Math.atan2(cz.dirX, cz.dirZ);
    const padMat = new THREE.MeshBasicMaterial({
      color: cz.visualTintHex,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide
    });
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(cz.halfWidthAcross * 2, cz.halfLengthAlong * 2),
      padMat
    );
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = -yaw;
    pad.position.set(cz.centerX, 0.05, cz.centerZ);
    group.add(pad);

    // Low-poly white chevron flow arrows gliding along current direction
    const arrowGeo = new THREE.ConeGeometry(0.65, 1.5, 3);
    arrowGeo.rotateX(Math.PI / 2);
    const arrowMat = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 0.65
    });
    for (let k = -1; k <= 1; k++) {
      const m = new THREE.Mesh(arrowGeo, arrowMat);
      const bx = cz.centerX + cz.dirX * (k * cz.halfLengthAlong * 0.55);
      const bz = cz.centerZ + cz.dirZ * (k * cz.halfLengthAlong * 0.55);
      m.position.set(bx, 0.08, bz);
      m.rotation.y = yaw;
      group.add(m);
      animatedCurrentMeshes.push({ mesh: m, baseX: cz.centerX, baseZ: cz.centerZ, dirX: cz.dirX, dirZ: cz.dirZ, phase: (k + 1) / 3 });
    }
  }

  // 2. Colorful Non-Lethal Floating Bumpers (Bumper Bay)
  for (const bSpec of upgrades?.floatingBumpers ?? []) {
    const s = findNearestSample(layout.samples, bSpec.nearX, bSpec.nearZ);
    const offset =
      bSpec.lateralMode === "ratio"
        ? bSpec.lateralValue * (s.halfWidth - 0.6)
        : bSpec.lateralValue;
    const x = s.x + s.nx * offset;
    const z = s.z + s.nz * offset;
    resolvedBumpers.push({ spec: bSpec, x, z });

    const bumperGroup = new THREE.Group();
    const ringMat = new THREE.MeshStandardMaterial({ color: bSpec.ringColorHex, roughness: 0.35 });
    const capMat = new THREE.MeshStandardMaterial({ color: bSpec.capColorHex, roughness: 0.35 });

    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(bSpec.radius * 0.78, bSpec.radius * 0.28, 12, 24),
      ringMat
    );
    torus.rotation.x = Math.PI / 2;
    torus.position.y = 0.38;
    torus.castShadow = true;
    bumperGroup.add(torus);

    const dome = new THREE.Mesh(
      new THREE.CylinderGeometry(bSpec.radius * 0.62, bSpec.radius * 0.72, 0.55, 16),
      capMat
    );
    dome.position.y = 0.42;
    dome.castShadow = true;
    bumperGroup.add(dome);

    bumperGroup.position.set(x, 0, z);
    group.add(bumperGroup);
  }

  // 3. Whirlpool Swirl Visual Rings (Whirlpool Bend)
  for (const wp of whirlpools) {
    const wpGroup = new THREE.Group();
    wpGroup.position.set(wp.centerX, 0.06, wp.centerZ);

    const ringRadii = [wp.coreRadius, (wp.coreRadius + wp.outerWarningRadius) * 0.5, wp.outerWarningRadius];
    ringRadii.forEach((rad, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        color: wp.swirlColorHex,
        transparent: true,
        opacity: idx === 2 ? 0.42 : 0.3,
        side: THREE.DoubleSide
      });
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(rad - 0.35, rad, 32, 1, idx * 0.8, Math.PI * 1.65),
        mat
      );
      ring.rotation.x = -Math.PI / 2;
      wpGroup.add(ring);
    });

    group.add(wpGroup);
    whirlpoolMeshes.push({ mesh: wpGroup, dir: wp.swirlDirection });
  }

  // 4. Moving Floating Logs — Visually Distinct Deflect vs Pop (Driftwood Run)
  for (const logSpec of upgrades?.floatingLogs ?? []) {
    const s = findNearestSample(layout.samples, logSpec.anchorX, logSpec.anchorZ);
    const logGroup = new THREE.Group();

    const barkMat = new THREE.MeshStandardMaterial({ color: logSpec.barkHex, roughness: 0.82 });
    const markerMat = new THREE.MeshStandardMaterial({ color: logSpec.markerHex, roughness: 0.4 });
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(logSpec.radius, logSpec.radius, logSpec.halfLength * 2, 12),
      barkMat
    );
    cyl.rotation.z = Math.PI / 2;
    cyl.position.y = logSpec.radius * 0.45;
    cyl.castShadow = true;
    logGroup.add(cyl);

    // Clear color-coded bands on both ends
    for (const endSign of [-1, 1]) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(logSpec.radius + 0.06, logSpec.radius + 0.06, 0.42, 12),
        markerMat
      );
      band.rotation.z = Math.PI / 2;
      band.position.set(endSign * (logSpec.halfLength - 0.45), logSpec.radius * 0.45, 0);
      logGroup.add(band);
    }

    // If lethal ("pop"), add unmistakable gleaming white spikes along top & sides!
    if (logSpec.behavior === "pop") {
      const spikeGeo = new THREE.ConeGeometry(0.24, 0.72, 6);
      const spikeMat = new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.25 });
      for (let k = -1; k <= 1; k++) {
        const sp = new THREE.Mesh(spikeGeo, spikeMat);
        sp.position.set(k * (logSpec.halfLength * 0.55), logSpec.radius + 0.42, 0);
        logGroup.add(sp);
      }
    }

    logGroup.position.set(s.x, 0, s.z);
    logGroup.rotation.y = Math.atan2(s.tx, s.tz);
    group.add(logGroup);

    resolvedLogs.push({
      spec: logSpec,
      baseX: s.x,
      baseZ: s.z,
      tx: s.tx,
      tz: s.tz,
      nx: s.nx,
      nz: s.nz,
      mesh: logGroup
    });
  }

  // 5. Shape-Coded Illuminated Navigation Buoys (Foglight Creek)
  buoys.forEach((b, idx) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, 0, b.z);
    const glowMat = new THREE.MeshStandardMaterial({
      color: b.colorHex,
      emissive: b.colorHex,
      emissiveIntensity: 0.65,
      roughness: 0.3
    });

    if (b.shape === "turn-beacon") {
      // Tall conical lighthouse spire
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.75, 4.4, 8), glowMat);
      spire.position.y = 2.2;
      bGroup.add(spire);
    } else if (b.shape === "recovery-lantern") {
      // Wide warm floating ring + lantern sphere
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.16, 8, 24), glowMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.12;
      bGroup.add(ring);

      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 10), glowMat);
      orb.position.y = 3.2;
      bGroup.add(orb);
      pulsingBuoys.push({ mesh: orb, baseY: 3.2, phase: idx * 0.7 });
    } else {
      // Pulsing octahedral hazard diamond
      const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), glowMat);
      diamond.position.y = 2.6;
      bGroup.add(diamond);
      pulsingBuoys.push({ mesh: diamond, baseY: 2.6, phase: idx * 0.9 });
    }

    group.add(bGroup);
  });

  const updateVisuals = (worldTime: number, raftX: number, raftZ: number) => {
    // Animate flow arrows in current zones
    for (let i = 0; i < animatedCurrentMeshes.length; i++) {
      const a = animatedCurrentMeshes[i];
      const cz = currentZones[Math.floor(i / 3)];
      if (!cz) continue;
      const frac = ((worldTime * 0.45 + a.phase) % 1) * 2 - 1; // -1..1
      a.mesh.position.set(
        a.baseX + a.dirX * frac * (cz.halfLengthAlong * 0.85),
        0.08,
        a.baseZ + a.dirZ * frac * (cz.halfLengthAlong * 0.85)
      );
    }

    // Rotate whirlpool swirl rings
    for (const wm of whirlpoolMeshes) {
      wm.mesh.rotation.y = -wm.dir * worldTime * 1.15;
    }

    // Move floating logs along track normal
    for (const log of resolvedLogs) {
      const off = Math.sin(worldTime * log.spec.patrolSpeed + log.spec.phase) * log.spec.patrolAmp;
      const bob = Math.sin(worldTime * 2.8 + log.spec.phase) * 0.1;
      log.mesh.position.set(log.baseX + log.nx * off, bob, log.baseZ + log.nz * off);
    }

    // Pulse illuminated buoys
    for (const pb of pulsingBuoys) {
      pb.mesh.position.y = pb.baseY + Math.sin(worldTime * 3.2 + pb.phase) * 0.25;
      pb.mesh.rotation.y = worldTime * 1.4 + pb.phase;
    }

    // Smoothly blend atmospheric fog if raft enters a FogZoneSpec (Foglight Creek)
    if (fogZones.length > 0 && scene.fog instanceof THREE.Fog) {
      let targetColor = baseTheme?.fogHex ?? "#87dcff";
      let targetNear = baseTheme?.fogNear ?? 78;
      let targetFar = baseTheme?.fogFar ?? 195;
      for (const fz of fogZones) {
        const minX = Math.min(fz.startX, fz.endX) - 18;
        const maxX = Math.max(fz.startX, fz.endX) + 18;
        const minZ = Math.min(fz.startZ, fz.endZ) - 12;
        const maxZ = Math.max(fz.startZ, fz.endZ) + 12;
        if (raftX >= minX && raftX <= maxX && raftZ >= minZ && raftZ <= maxZ) {
          targetColor = fz.fogHex;
          targetNear = fz.fogNear;
          targetFar = fz.fogFar;
          break;
        }
      }
      scene.fog.color.lerp(new THREE.Color(targetColor), 0.06);
      scene.fog.near = THREE.MathUtils.lerp(scene.fog.near, targetNear, 0.06);
      scene.fog.far = THREE.MathUtils.lerp(scene.fog.far, targetFar, 0.06);
    }
  };

  const stepPhysics = (state: UpgradePhysicsState, worldTime: number, dt: number): UpgradeStepResult => {
    let bounced = false;

    // 1. Apply Directional Water Current Zones
    for (const cz of currentZones) {
      const dx = state.rx - cz.centerX;
      const dz = state.rz - cz.centerZ;
      const along = dx * cz.dirX + dz * cz.dirZ;
      const across = dx * -cz.dirZ + dz * cz.dirX;
      if (Math.abs(along) <= cz.halfLengthAlong && Math.abs(across) <= cz.halfWidthAcross) {
        state.vx += cz.dirX * cz.strength * dt;
        state.vz += cz.dirZ * cz.strength * dt;
      }
    }

    // 2. Apply Whirlpool Pull + Swirl (smoothly tapered & escapable by any crew)
    for (const wp of whirlpools) {
      const dx = wp.centerX - state.rx;
      const dz = wp.centerZ - state.rz;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.01 && dist < wp.outerWarningRadius) {
        // Smooth bell falloff: 0 at outerWarningRadius, peaks gently near mid-core
        const t = 1 - Math.max(0, (dist - wp.coreRadius) / Math.max(1e-4, wp.outerWarningRadius - wp.coreRadius));
        const falloff = t * t * (3 - 2 * t);
        const inX = dx / dist;
        const inZ = dz / dist;
        const tanX = -inZ * wp.swirlDirection;
        const tanZ = inX * wp.swirlDirection;

        state.vx += (inX * wp.maxPullAccel + tanX * wp.maxSwirlAccel) * falloff * dt;
        state.vz += (inZ * wp.maxPullAccel + tanZ * wp.maxSwirlAccel) * falloff * dt;
        state.angularVel += wp.angularTorque * wp.swirlDirection * falloff * dt;
      }
    }

    // 3. Non-Lethal Elastic Floating Bumpers (never pops the raft!)
    for (const b of resolvedBumpers) {
      const dist = Math.hypot(state.rx - b.x, state.rz - b.z);
      const minDist = RAFT_RADIUS + b.spec.radius - 0.2;
      if (dist < minDist) {
        const nx = (state.rx - b.x) / (dist || 1);
        const nz = (state.rz - b.z) / (dist || 1);
        const overlap = minDist - dist;
        state.rx += nx * overlap;
        state.rz += nz * overlap;
        const vn = state.vx * nx + state.vz * nz;
        if (vn < b.spec.minImpulseSpeed) {
          const outSpeed = Math.max(b.spec.minImpulseSpeed, -vn * b.spec.restitution);
          state.vx += (outSpeed - vn) * nx;
          state.vz += (outSpeed - vn) * nz;
          bounced = true;
        }
      }
    }

    // 4. Moving Floating Logs (Capsule-vs-Circle collision; deflect vs pop)
    for (const log of resolvedLogs) {
      const off = Math.sin(worldTime * log.spec.patrolSpeed + log.spec.phase) * log.spec.patrolAmp;
      const cx = log.baseX + log.nx * off;
      const cz = log.baseZ + log.nz * off;
      // Project raft onto log segment aligned along track normal (nx, nz)
      const dx = state.rx - cx;
      const dz = state.rz - cz;
      const proj = Math.max(-log.spec.halfLength, Math.min(log.spec.halfLength, dx * log.nx + dz * log.nz));
      const closestX = cx + log.nx * proj;
      const closestZ = cz + log.nz * proj;
      const dist = Math.hypot(state.rx - closestX, state.rz - closestZ);
      const hitRadius = RAFT_RADIUS + log.spec.radius - 0.22;

      if (dist < hitRadius) {
        if (log.spec.behavior === "pop") {
          return { bounced, poppedReason: "SPIKED TIMBER" };
        }
        // Smooth log: non-lethal deflection!
        const nx = (state.rx - closestX) / (dist || 1);
        const nz = (state.rz - closestZ) / (dist || 1);
        const overlap = hitRadius - dist;
        state.rx += nx * overlap;
        state.rz += nz * overlap;
        const vn = state.vx * nx + state.vz * nz;
        if (vn < 0) {
          state.vx -= 1.65 * vn * nx;
          state.vz -= 1.65 * vn * nz;
          bounced = true;
        }
      }
    }

    return { bounced, poppedReason: null };
  };

  const dispose = () => {
    scene.remove(group);
  };

  return {
    group,
    updateVisuals,
    stepPhysics,
    dispose
  };
}

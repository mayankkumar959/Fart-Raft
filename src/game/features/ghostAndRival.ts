import * as THREE from "three";
import { RAFT_RADIUS, type CourseLayout } from "../TrackData";

export interface GhostSample {
  /** Elapsed time in seconds */
  t: number;
  x: number;
  z: number;
  a: number;
}

export interface GhostRaftController {
  update: (elapsedSec: number, active: boolean) => void;
  setPath: (path: GhostSample[] | null) => void;
  dispose: () => void;
}

/**
 * Renders a sleek, glowing semi-transparent cyan Ghost Raft racing the #1 recorded path!
 */
export function createGhostRaftController(scene: THREE.Scene, initialPath?: GhostSample[] | null): GhostRaftController {
  const root = new THREE.Group();
  root.visible = false;

  const tubeMat = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#0284c7",
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.42,
    roughness: 0.2
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: "#bae6fd",
    transparent: true,
    opacity: 0.3,
    roughness: 0.4
  });

  const tube = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.5, 12, 28), tubeMat);
  tube.rotation.x = Math.PI / 2;
  tube.position.y = 0.36;
  root.add(tube);

  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.25, 20), deckMat);
  deck.position.y = 0.24;
  root.add(deck);

  // Subtle floating "GHOST #1" indicator orb
  const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), tubeMat);
  crown.position.y = 1.65;
  root.add(crown);

  scene.add(root);

  let path: GhostSample[] = initialPath ?? [];

  const setPath = (next: GhostSample[] | null) => {
    path = Array.isArray(next) ? next : [];
    if (path.length < 2) root.visible = false;
  };

  const update = (elapsedSec: number, active: boolean) => {
    if (!active || path.length < 2) {
      root.visible = false;
      return;
    }
    const last = path[path.length - 1];
    if (elapsedSec > last.t + 1.5) {
      root.visible = false;
      return;
    }
    root.visible = true;

    let idx = 0;
    while (idx < path.length - 2 && path[idx + 1].t < elapsedSec) {
      idx++;
    }
    const p0 = path[idx];
    const p1 = path[idx + 1];
    const span = Math.max(0.001, p1.t - p0.t);
    const f = Math.max(0, Math.min(1, (elapsedSec - p0.t) / span));

    root.position.set(
      p0.x + (p1.x - p0.x) * f,
      Math.sin(elapsedSec * 4.0) * 0.08,
      p0.z + (p1.z - p0.z) * f
    );
    root.rotation.y = p0.a + (p1.a - p0.a) * f;
    crown.rotation.y = elapsedSec * 2.5;
  };

  const dispose = () => {
    scene.remove(root);
  };

  return { update, setPath, dispose };
}

export interface RivalRaftController {
  x: number;
  z: number;
  angle: number;
  reset: () => void;
  stepHost: (
    dt: number,
    worldTime: number,
    runActive: boolean,
    playerState: { rx: number; rz: number; vx: number; vz: number }
  ) => boolean;
  applyRemote: (x: number, z: number, angle: number) => void;
  dispose: () => void;
}

/**
 * Competitive cartoon Rival Raft (Chaos Mutator) that races down the canal alongside the crew
 * and physically bumps your raft non-lethally on contact!
 */
export function createRivalRaftController(
  scene: THREE.Scene,
  layout: CourseLayout,
  enabled: boolean
): RivalRaftController {
  const root = new THREE.Group();
  root.visible = enabled;

  const tubeMat = new THREE.MeshStandardMaterial({ color: "#ef4444", roughness: 0.4 });
  const deckMat = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.65 });
  const strapMat = new THREE.MeshStandardMaterial({ color: "#facc15", roughness: 0.4 });
  const bearMat = new THREE.MeshStandardMaterial({ color: "#f97316", roughness: 0.65 });

  const tube = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.5, 14, 28), tubeMat);
  tube.rotation.x = Math.PI / 2;
  tube.position.y = 0.34;
  tube.castShadow = true;
  root.add(tube);

  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.28, 0.28, 20), deckMat);
  deck.position.y = 0.22;
  root.add(deck);

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.11, 8, 14), strapMat);
    strap.position.set(Math.cos(a + Math.PI / 4) * 1.48, 0.34, Math.sin(a + Math.PI / 4) * 1.48);
    strap.rotation.y = -(a + Math.PI / 4) + Math.PI / 2;
    root.add(strap);

    const bearBody = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), bearMat);
    bearBody.position.set(Math.cos(a) * 1.45, 0.92, Math.sin(a) * 1.45);
    bearBody.castShadow = true;
    root.add(bearBody);

    const bearHead = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), bearMat);
    bearHead.position.set(Math.cos(a) * 1.45, 1.56, Math.sin(a) * 1.45);
    root.add(bearHead);
  }

  scene.add(root);

  let progressDist = 0;
  let x = 0;
  let z = 6;
  let angle = 0;

  const placeAtDist = (dist: number, worldTime: number) => {
    const samples = layout.samples;
    const clamped = Math.max(0, Math.min(layout.totalLength, dist));
    let idx = 0;
    while (idx < samples.length - 2 && samples[idx + 1].dist < clamped) {
      idx++;
    }
    const s0 = samples[idx];
    const s1 = samples[idx + 1] ?? s0;
    const seg = Math.max(0.001, s1.dist - s0.dist);
    const f = Math.max(0, Math.min(1, (clamped - s0.dist) / seg));

    const cx = s0.x + (s1.x - s0.x) * f;
    const cz = s0.z + (s1.z - s0.z) * f;
    const nx = s0.nx;
    const nz = s0.nz;
    // Gentle weave avoiding center obstacles
    const sway = Math.sin(worldTime * 1.15) * Math.min(2.4, Math.max(0.8, s0.halfWidth * 0.28));
    x = cx + nx * sway;
    z = cz + nz * sway;
    angle = Math.atan2(-s0.tx, -s0.tz) + Math.sin(worldTime * 2.1) * 0.35;
    root.position.set(x, Math.sin(worldTime * 3.4) * 0.08, z);
    root.rotation.y = angle;
  };

  const reset = () => {
    const startSample = layout.samples[Math.max(0, layout.startLineIndex - 3)];
    progressDist = startSample?.dist ?? 0;
    placeAtDist(progressDist, 0);
  };

  reset();

  const stepHost = (
    dt: number,
    worldTime: number,
    runActive: boolean,
    playerState: { rx: number; rz: number; vx: number; vz: number }
  ): boolean => {
    if (!enabled) return false;
    root.visible = true;

    if (runActive) {
      const finishDist = layout.samples[layout.finishLineIndex]?.dist ?? layout.totalLength;
      if (progressDist < finishDist + 6) {
        // Competitive pace (~8.4 u/s with gentle rubber-banding rhythm)
        progressDist += 8.4 * dt;
      }
    }
    placeAtDist(progressDist, worldTime);

    // Non-lethal physical bump between Rival Raft and Player Raft!
    const dist = Math.hypot(playerState.rx - x, playerState.rz - z);
    const minDist = RAFT_RADIUS * 1.92;
    if (dist < minDist && dist > 0.001) {
      const nx = (playerState.rx - x) / dist;
      const nz = (playerState.rz - z) / dist;
      const overlap = minDist - dist;
      playerState.rx += nx * overlap;
      playerState.rz += nz * overlap;
      const vn = playerState.vx * nx + playerState.vz * nz;
      if (vn < 6.0) {
        const pushOut = Math.max(6.2, -vn * 1.15);
        playerState.vx += (pushOut - vn) * nx;
        playerState.vz += (pushOut - vn) * nz;
        return true;
      }
    }
    return false;
  };

  const applyRemote = (rx: number, rz: number, ra: number) => {
    if (!enabled) return;
    root.visible = true;
    x = THREE.MathUtils.lerp(x, rx, 0.45);
    z = THREE.MathUtils.lerp(z, rz, 0.45);
    angle = ra;
    root.position.set(x, 0.04, z);
    root.rotation.y = angle;
  };

  const dispose = () => {
    scene.remove(root);
  };

  return {
    get x() {
      return x;
    },
    get z() {
      return z;
    },
    get angle() {
      return angle;
    },
    reset,
    stepHost,
    applyRemote,
    dispose
  };
}

export function sanitizeGhostPath(raw: unknown, timeMs?: number): GhostSample[] | null {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 160) return null;
  let prev = -1;
  const samples: GhostSample[] = [];
  for (const v of raw) {
    if (!v || typeof v !== "object") return null;
    const { t,x,z,a } = v as GhostSample;
    if (![t,x,z,a].every(n => typeof n === "number" && Number.isFinite(n)) || t < 0 || t <= prev ||
        t > 3600 || Math.abs(x) > 10000 || Math.abs(z) > 10000 || Math.abs(a) > 100000) return null;
    samples.push({t,x,z,a}); prev = t;
  }
  if (samples[0].t > 0.6 || (timeMs !== undefined && Math.abs(prev - timeMs/1000) > 0.1)) return null;
  return samples;
}

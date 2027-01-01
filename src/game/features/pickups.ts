import * as THREE from "three";
import type { LevelOptionalUpgrades } from "../levels/types";
import { RAFT_RADIUS, type CourseLayout } from "../TrackData";

interface ChiliItem {
  id: number;
  x: number;
  z: number;
  cooldown: number;
  group: THREE.Group;
  ring: THREE.Mesh;
}

export interface ChiliPickupManager {
  update: (worldTime: number, dt: number, raftX: number, raftZ: number, checkCollision: boolean) => number | null;
  collectById: (id: number) => void;
  resetAll: () => void;
  cooldowns: () => number[];
  applyCooldowns: (values: number[]) => void;
  dispose: () => void;
}

function buildChiliMesh(): { group: THREE.Group; ring: THREE.Mesh } {
  const group = new THREE.Group();

  const pepperMat = new THREE.MeshStandardMaterial({
    color: "#ef4444",
    emissive: "#991b1b",
    emissiveIntensity: 0.35,
    roughness: 0.3
  });
  const stemMat = new THREE.MeshStandardMaterial({ color: "#22c55e", roughness: 0.5 });

  // Stylized cartoon chili pepper made from tapered body + stem
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.35, 10), pepperMat);
  body.rotation.x = Math.PI;
  body.rotation.z = 0.25;
  body.position.y = 1.15;
  body.castShadow = true;
  group.add(body);

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), pepperMat);
  cap.position.set(-0.14, 1.72, 0);
  group.add(cap);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.38, 6), stemMat);
  stem.position.set(-0.22, 2.02, 0);
  stem.rotation.z = 0.35;
  group.add(stem);

  const ringMat = new THREE.MeshBasicMaterial({
    color: "#f97316",
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.08, 20), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  group.add(ring);

  return { group, ring };
}

/**
 * Automatically places 4 Spicy Chili Turbo Pickups along safe, reachable canal stretches
 * of any CourseLayout, verifying zero overlap with gates, crushers, mines, or boulders!
 */
export function createChiliPickupManager(scene: THREE.Scene, layout: CourseLayout, enabled: boolean, upgradeRefLayout: CourseLayout = layout, upgrades?: LevelOptionalUpgrades): ChiliPickupManager {
  const root = new THREE.Group();
  scene.add(root);

  const items: ChiliItem[] = [];

  const nearest = (x:number,z:number) => upgradeRefLayout.samples.reduce((best,s) =>
    Math.hypot(s.x-x,s.z-z) < Math.hypot(best.x-x,best.z-z) ? s : best);
  const nearUpgrade = (x:number,z:number) => {
    for (const b of upgrades?.floatingBumpers ?? []) {
      const s = nearest(b.nearX,b.nearZ);
      const offset = b.lateralMode === "ratio" ? b.lateralValue*(s.halfWidth-0.6) : b.lateralValue;
      if (Math.hypot(x-s.x-s.nx*offset,z-s.z-s.nz*offset) < b.radius+RAFT_RADIUS+1.5) return true;
    }
    for (const log of upgrades?.floatingLogs ?? []) {
      const s = nearest(log.anchorX,log.anchorZ);
      const dx=x-s.x,dz=z-s.z;
      const lat=dx*s.nx+dz*s.nz, along=dx*s.tx+dz*s.tz;
      const outside=Math.max(0,Math.abs(lat)-log.patrolAmp-log.halfLength);
      if (Math.hypot(outside,along) < log.radius+RAFT_RADIUS+1.5) return true;
    }
    return false;
  };
  if (enabled) {
    const startI = layout.startLineIndex + 10;
    const endI = layout.finishLineIndex - 10;
    const span = Math.max(1, endI - startI);
    const fractions = [0.2, 0.44, 0.68, 0.88];

    fractions.forEach((frac, idx) => {
      const targetIdx = Math.max(startI, Math.min(endI, Math.round(startI + span * frac)));
      // Try nearby samples & slight lateral offset until totally clear of hazards
      let chosenX: number | null = null;
      let chosenZ: number | null = null;

      for (let delta = 0; delta <= 40 && chosenX === null; delta++) {
        const candIdx = Math.max(startI, Math.min(endI, targetIdx + (delta % 2 === 0 ? delta / 2 : -(delta + 1) / 2)));
        const s = layout.samples[Math.round(candIdx)];
        if (!s) continue;
        const latChoice = (idx % 2 === 0 ? 1 : -1) * Math.min(2.2, Math.max(0.8, s.halfWidth * 0.25));
        const cx = s.x + s.nx * latChoice;
        const cz = s.z + s.nz * latChoice;

        const nearGate = layout.doubleGates.some((g) => Math.hypot(cx - g.x, cz - g.z) < 7.0);
        const nearCrusher = layout.crushers.some((c) => Math.hypot(cx - c.x, cz - c.z) < 7.0);
        const nearBoulder = layout.boulders.some((b) => Math.hypot(cx - b.x, cz - b.z) < b.radius + 3.2);
        const nearMine = layout.mines.some((m) => Math.hypot(cx - m.baseX, cz - m.baseZ) < m.patrolAmp + m.radius + 3.0);

        if (!nearGate && !nearCrusher && !nearBoulder && !nearMine && !nearUpgrade(cx,cz) && s.halfWidth-Math.abs(latChoice)>RAFT_RADIUS+1 && !items.some(it=>Math.hypot(it.x-cx,it.z-cz)<5)) {
          chosenX = cx;
          chosenZ = cz;
        }
      }

      if (chosenX !== null && chosenZ !== null) {
        const { group, ring } = buildChiliMesh();
        group.position.set(chosenX, 0, chosenZ);
        root.add(group);
        items.push({ id: idx, x: chosenX, z: chosenZ, cooldown: 0, group, ring });
      }
    });
  }

  const update = (
    worldTime: number,
    dt: number,
    raftX: number,
    raftZ: number,
    checkCollision: boolean
  ): number | null => {
    let collectedId: number | null = null;
    for (const it of items) {
      if (it.cooldown > 0) {
        it.cooldown = Math.max(0, it.cooldown - dt);
        it.group.visible = it.cooldown === 0;
        continue;
      }
      it.group.visible = true;
      it.group.position.y = Math.sin(worldTime * 3.8 + it.id * 1.4) * 0.22;
      it.group.rotation.y = worldTime * 2.2 + it.id;
      const pulse = 1 + Math.sin(worldTime * 5.2 + it.id) * 0.14;
      it.ring.scale.setScalar(pulse);

      if (checkCollision && collectedId === null) {
        const dist = Math.hypot(raftX - it.x, raftZ - it.z);
        if (dist < RAFT_RADIUS + 1.15) {
          it.cooldown = 14.0;
          it.group.visible = false;
          collectedId = it.id;
        }
      }
    }
    return collectedId;
  };

  const collectById = (id: number) => {
    const it = items.find((item) => item.id === id);
    if (it) {
      it.cooldown = 14.0;
      it.group.visible = false;
    }
  };

  const resetAll = () => {
    for (const it of items) {
      it.cooldown = 0;
      it.group.visible = true;
    }
  };

  const dispose = () => {
    scene.remove(root);
  };

  const cooldowns = () => Array.from({ length: 4 }, (_,i) => items.find(it=>it.id===i)?.cooldown ?? 0);
  const applyCooldowns = (values: number[]) => {
    if (!Array.isArray(values) || values.length !== 4 || !values.every(v=>Number.isFinite(v)&&v>=0&&v<=14)) return;
    for (const it of items) {it.cooldown=values[it.id]; it.group.visible=it.cooldown===0;}
  };
  return { update, collectById, resetAll, cooldowns, applyCooldowns, dispose };
}

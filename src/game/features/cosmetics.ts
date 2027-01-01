import * as THREE from "three";
import type { BearHatId, FartTrailId, RaftSkinId } from "./catalog";

export interface HatOption {
  id: BearHatId;
  label: string;
  badge: string;
}

export interface RaftSkinOption {
  id: RaftSkinId;
  label: string;
  tubeHex: string;
  deckHex: string;
  trimHex: string;
  strapHex: string;
}

export interface FartTrailOption {
  id: FartTrailId;
  label: string;
  colors: readonly number[];
  previewHex: string;
}

export const BEAR_HATS: readonly HatOption[] = [
  { id: "none", label: "Classic Bear", badge: "Default" },
  { id: "crown", label: "Gold Crown", badge: "VIP" },
  { id: "propeller", label: "Propeller Cap", badge: "Spins!" },
  { id: "shades", label: "Cool Shades", badge: "Swag" },
  { id: "party", label: "Party Cone", badge: "Festive" },
  { id: "halo", label: "Angel Halo", badge: "0-Pop" }
];

export const RAFT_SKINS: readonly RaftSkinOption[] = [
  {
    id: "classic",
    label: "Classic Raft",
    tubeHex: "#ead3a0",
    deckHex: "#76a85c",
    trimHex: "#527841",
    strapHex: "#d94e45"
  },
  {
    id: "flamingo",
    label: "Pink Flamingo",
    tubeHex: "#ff72b6",
    deckHex: "#ff9ed0",
    trimHex: "#db2777",
    strapHex: "#fef08a"
  },
  {
    id: "duck",
    label: "Rubber Duck",
    tubeHex: "#facc15",
    deckHex: "#fde047",
    trimHex: "#ca8a04",
    strapHex: "#f97316"
  },
  {
    id: "gold",
    label: "Champion Gold",
    tubeHex: "#f59e0b",
    deckHex: "#fef08a",
    trimHex: "#b45309",
    strapHex: "#7c3aed"
  }
];

export const FART_TRAILS: readonly FartTrailOption[] = [
  {
    id: "classic",
    label: "Toxic Green",
    colors: [0x8cff1a, 0x76eb15, 0xb8ff3b, 0x5cd61a],
    previewHex: "#8cff1a"
  },
  {
    id: "spicy",
    label: "Spicy Flame",
    colors: [0xff4500, 0xff7b00, 0xffd000, 0xe11d48],
    previewHex: "#ff5500"
  },
  {
    id: "rainbow",
    label: "Rainbow Pop",
    colors: [0xf43f5e, 0xfacc15, 0x4ade80, 0x38bdf8, 0xa855f7],
    previewHex: "#38bdf8"
  },
  {
    id: "bubblegum",
    label: "Bubblegum",
    colors: [0xff72b6, 0xf9a8d4, 0xf472b6, 0xfef08a],
    previewHex: "#ff72b6"
  },
  {
    id: "cosmic",
    label: "Cosmic Mist",
    colors: [0xa855f7, 0x6366f1, 0x38bdf8, 0xc084fc],
    previewHex: "#a855f7"
  }
];

export function getRaftSkin(id?: RaftSkinId): RaftSkinOption {
  return RAFT_SKINS.find((s) => s.id === id) ?? RAFT_SKINS[0];
}

export function getFartTrailColors(id?: FartTrailId): readonly number[] {
  return (FART_TRAILS.find((t) => t.id === id) ?? FART_TRAILS[0]).colors;
}

export interface BuiltHat {
  group: THREE.Group;
  spinner?: THREE.Object3D;
}

/**
 * Builds a lightweight procedural low-poly 3D hat matching the cartoon bear scale.
 */
export function buildProceduralBearHat(hatId: BearHatId): BuiltHat | null {
  if (hatId === "none") return null;
  const group = new THREE.Group();

  if (hatId === "crown") {
    const goldMat = new THREE.MeshStandardMaterial({ color: "#fbbf24", roughness: 0.25, metalness: 0.45 });
    const gemMat = new THREE.MeshStandardMaterial({ color: "#ef4444", roughness: 0.2 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.16, 8), goldMat);
    band.position.y = 1.62;
    group.add(band);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 4), goldMat);
      spike.position.set(Math.cos(a) * 0.22, 1.77, Math.sin(a) * 0.22);
      group.add(spike);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), gemMat);
    gem.position.set(0, 1.63, 0.26);
    group.add(gem);
    return { group };
  }

  if (hatId === "propeller") {
    const capMat = new THREE.MeshStandardMaterial({ color: "#0ea5e9", roughness: 0.5 });
    const brimMat = new THREE.MeshStandardMaterial({ color: "#facc15", roughness: 0.45 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: "#f43f5e", roughness: 0.35 });

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
    dome.position.set(0, 1.46, 0.06);
    group.add(dome);

    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.24), brimMat);
    brim.position.set(0, 1.48, 0.38);
    group.add(brim);

    const spinner = new THREE.Group();
    spinner.position.set(0, 1.85, 0.06);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 8), brimMat);
    spinner.add(hub);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 0.09), bladeMat);
    blade.position.y = 0.04;
    spinner.add(blade);
    group.add(spinner);
    return { group, spinner };
  }

  if (hatId === "shades") {
    const frameMat = new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.15, metalness: 0.4 });
    const lensMat = new THREE.MeshStandardMaterial({ color: "#06b6d4", roughness: 0.1, metalness: 0.7 });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.06), frameMat);
    bridge.position.set(0, 1.25, 0.52);
    group.add(bridge);
    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.07), lensMat);
      lens.position.set(side * 0.16, 1.24, 0.53);
      group.add(lens);
    }
    return { group };
  }

  if (hatId === "party") {
    const coneMat = new THREE.MeshStandardMaterial({ color: "#ec4899", roughness: 0.45 });
    const pomMat = new THREE.MeshStandardMaterial({ color: "#fde047", roughness: 0.6 });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.58, 10), coneMat);
    cone.position.set(0, 1.82, 0.05);
    cone.rotation.z = -0.12;
    group.add(cone);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), pomMat);
    pom.position.set(0.03, 2.12, 0.05);
    group.add(pom);
    return { group };
  }

  // halo
  const haloMat = new THREE.MeshStandardMaterial({
    color: "#fef08a",
    emissive: "#facc15",
    emissiveIntensity: 0.6,
    roughness: 0.2
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 8, 20), haloMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, 1.86, 0.05);
  group.add(ring);
  return { group };
}

/**
 * Adds a cute low-poly Flamingo or Duck figurehead to the raft rim when those skins are equipped!
 */
export function buildRaftSkinFigurehead(skinId: RaftSkinId): THREE.Group | null {
  if (skinId !== "flamingo" && skinId !== "duck") return null;
  const g = new THREE.Group();
  // Placed at front of raft (-Z) slightly off-center so it doesn't clip any bear seat
  g.position.set(0.95, 0.55, -1.62);
  g.rotation.y = Math.PI;

  const mainHex = skinId === "flamingo" ? "#ff72b6" : "#facc15";
  const beakHex = skinId === "flamingo" ? "#1e293b" : "#f97316";
  const mainMat = new THREE.MeshStandardMaterial({ color: mainHex, roughness: 0.35 });
  const beakMat = new THREE.MeshStandardMaterial({ color: beakHex, roughness: 0.4 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: "#111111", roughness: 0.2 });

  const neckH = skinId === "flamingo" ? 1.05 : 0.55;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, neckH, 10), mainMat);
  neck.position.y = neckH * 0.5;
  neck.castShadow = true;
  g.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), mainMat);
  head.position.set(0, neckH + 0.14, 0.08);
  head.castShadow = true;
  g.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 8), beakMat);
  beak.rotation.x = Math.PI * 0.55;
  beak.position.set(0, neckH + 0.1, 0.38);
  g.add(beak);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(side * 0.16, neckH + 0.2, 0.26);
    g.add(eye);
  }

  return g;
}

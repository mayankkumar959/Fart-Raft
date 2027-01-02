import * as THREE from "three";
import {
  type CourseLayout,
  getCrusherState,
  getGateOpenFactor,
  getMinePosition,
  SPIKE_BORDER_INSET
} from "./TrackData";

export interface AnimatedGateRig {
  leftDoor: THREE.Group;
  rightDoor: THREE.Group;
  halfWidth: number;
  lastClosed: boolean;
}

export interface AnimatedCrusherRig {
  beamGroup: THREE.Group;
  shadowMat: THREE.MeshBasicMaterial;
  shadowMesh: THREE.Mesh;
  lastSlammed: boolean;
}

export interface AnimatedMineRig {
  group: THREE.Group;
}

export interface CheckpointVisual {
  flagMat: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
  activated: boolean;
}

export interface TrackSceneRig {
  waterTexture: THREE.CanvasTexture;
  gateRigs: AnimatedGateRig[];
  crusherRigs: AnimatedCrusherRig[];
  mineRigs: AnimatedMineRig[];
  checkpointVisuals: CheckpointVisual[];
  updateObstacles: (
    worldTime: number,
    raftX: number,
    raftZ: number,
    onCrusherSlam?: (distFactor: number, x: number, z: number) => void,
    onGateClank?: (distFactor: number) => void
  ) => void;
  setCheckpointActivated: (cpIndex: number) => void;
}

function createWaterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#19a7ef";
  ctx.fillRect(0, 0, 256, 256);

  // Subtle cartoon shimmer lines
  ctx.strokeStyle = "rgba(180, 240, 255, 0.28)";
  ctx.lineWidth = 4;
  for (let y = 16; y < 256; y += 32) {
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const yy = y + Math.sin((x / 256) * Math.PI * 2 + y) * 5;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  return tex;
}

function createBannerTexture(text: string, bg: string, border: string, textColor: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = border;
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 146);

  ctx.font = "900 94px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 12;
  ctx.strokeStyle = "#3b220d";
  ctx.strokeText(text, 256, 84);
  ctx.fillStyle = textColor;
  ctx.fillText(text, 256, 84);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRibbonMesh(
  pointsInner: THREE.Vector3[],
  pointsOuter: THREE.Vector3[],
  yTop: number,
  yBottom: number,
  material: THREE.Material
): THREE.Mesh {
  const count = pointsInner.length;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < count; i++) {
    const pi = pointsInner[i];
    const po = pointsOuter[i];
    // 4 vertices per cross-section: innerTop(0), outerTop(1), innerBot(2), outerBot(3)
    positions.push(pi.x, yTop, pi.z);
    positions.push(po.x, yTop, po.z);
    positions.push(pi.x, yBottom, pi.z);
    positions.push(po.x, yBottom, po.z);
  }

  for (let i = 0; i < count - 1; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    // Top face
    indices.push(a + 0, b + 0, a + 1);
    indices.push(a + 1, b + 0, b + 1);
    // Inner vertical wall
    indices.push(a + 2, b + 2, a + 0);
    indices.push(a + 0, b + 2, b + 0);
    // Outer vertical wall
    indices.push(a + 1, b + 1, a + 3);
    indices.push(a + 3, b + 1, b + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

function buildArchway(
  x: number,
  z: number,
  tx: number,
  tz: number,
  halfWidth: number,
  title: string,
  isFinish: boolean
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = Math.atan2(tx, tz);

  const postMat = new THREE.MeshStandardMaterial({ color: isFinish ? "#f59e0b" : "#b86b2d", roughness: 0.72 });
  const span = halfWidth + 1.2;

  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 8.6, 10), postMat);
    post.position.set(side * span, 4.1, 0);
    post.castShadow = true;
    group.add(post);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.56, 10, 8), postMat);
    cap.position.set(side * span, 8.5, 0);
    group.add(cap);
  }

  const beam = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 1.2, 0.75, 0.75), postMat);
  beam.position.set(0, 8.0, 0);
  beam.castShadow = true;
  group.add(beam);

  // Sign board
  const signTex = createBannerTexture(
    title,
    isFinish ? "#111827" : "#d98b3c",
    isFinish ? "#facc15" : "#8c4d19",
    isFinish ? "#fde047" : "#fef08a"
  );
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.2, 0.45), signMat);
  sign.position.set(0, 6.7, 0);
  sign.castShadow = true;
  group.add(sign);

  // Hanging colorful triangular bunting flags (matches the video's START arch!)
  const flagColors = ["#facc15", "#38bdf8", "#fb7185", "#4ade80"];
  const flagGeo = new THREE.ConeGeometry(0.36, 0.85, 3);
  const count = 11;
  for (let i = 0; i < count; i++) {
    const frac = i / (count - 1);
    const fx = -span + 1.2 + frac * (span * 2 - 2.4);
    if (Math.abs(fx) < 3.6) continue;
    const mat = new THREE.MeshStandardMaterial({ color: flagColors[i % flagColors.length], roughness: 0.5 });
    const flag = new THREE.Mesh(flagGeo, mat);
    flag.position.set(fx, 7.25, 0);
    flag.rotation.x = Math.PI;
    group.add(flag);
  }

  return group;
}

// Repeated decoration shares draw calls and geometry, in small spatial chunks
// so Three can still cull the distant river. Collision data is independent.
function addInstances(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material,
  transforms: THREE.Matrix4[], castShadow = false): void {
  if (!transforms.length) return;
  const mesh = new THREE.InstancedMesh(geo, mat, transforms.length);
  mesh.castShadow = castShadow;
  transforms.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
}

function addTreeBatches(scene: THREE.Scene, trees: THREE.Matrix4[]): void {
  const components = [
    { geo: new THREE.CylinderGeometry(.36, .54, 3.2, 8), mat: new THREE.MeshStandardMaterial({color: "#8c5228", roughness: .85}), pos: [0, 1.6, 0], scale: [1, 1, 1] },
    { geo: new THREE.DodecahedronGeometry(2.1, 1), mat: new THREE.MeshStandardMaterial({color: "#3eb535", roughness: .72}), pos: [0, 3.8, 0], scale: [1.1, .9, 1.1] },
    { geo: new THREE.DodecahedronGeometry(1.45, 1), mat: new THREE.MeshStandardMaterial({color: "#57cf44", roughness: .72}), pos: [.85, 4.7, .55], scale: [1, 1, 1] }
  ];
  for (const c of components) {
    const local = new THREE.Object3D();
    local.position.fromArray(c.pos); local.scale.fromArray(c.scale); local.updateMatrix();
    for (let i = 0; i < trees.length; i += 8) {
      addInstances(scene, c.geo, c.mat, trees.slice(i, i + 8).map(t => t.clone().multiply(local.matrix)), true);
    }
  }
}

function buildSpikedDoorPanel(width: number, height: number, thickness: number): THREE.Group {
  const panel = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({
    color: "#3d4652",
    roughness: 0.45,
    metalness: 0.35
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: "#262d36",
    roughness: 0.5,
    metalness: 0.4
  });
  const spikeMat = new THREE.MeshStandardMaterial({
    color: "#f8fafc",
    roughness: 0.25,
    metalness: 0.12
  });

  const slab = new THREE.Mesh(new THREE.BoxGeometry(width, height, thickness), metalMat);
  slab.position.set(width / 2, height / 2, 0);
  slab.castShadow = true;
  slab.receiveShadow = true;
  panel.add(slab);

  const topRail = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.32, thickness + 0.16), trimMat);
  topRail.position.set(width / 2, height - 0.16, 0);
  panel.add(topRail);

  // Studded white spikes on BOTH front and back faces (just like the video's iconic double gates!)
  const spikeGeo = new THREE.ConeGeometry(0.24, 0.72, 7);
  const cols = Math.max(3, Math.floor(width / 1.15));
  const rows = 3;
  const matrices: THREE.Matrix4[] = [];
  const spike = new THREE.Object3D();
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const sx = 0.65 + (c / Math.max(1, cols - 1)) * (width - 1.3);
      const sy = 0.9 + (r / (rows - 1)) * (height - 1.8);
      for (const face of [-1, 1]) {
        spike.position.set(sx, sy, face * (thickness / 2 + 0.28));
        spike.rotation.x = face * (Math.PI / 2);
        spike.updateMatrix();
        matrices.push(spike.matrix.clone());
      }
    }
  }

  addInstances(panel, spikeGeo, spikeMat, matrices);
  return panel;
}

export function buildTrackScene(scene: THREE.Scene, layout: CourseLayout, theme?: import("./levels/types").CourseVisualTheme): TrackSceneRig {
  // 1. Vibrant Sunny Cartoon Water Plane covering the entire course
  const waterTexture = createWaterTexture();
  const waterMat = new THREE.MeshStandardMaterial({
    map: waterTexture,
    color: theme?.waterHex ?? "#22b3f5",
    roughness: 0.24,
    metalness: 0.08
  });
  const bounds = theme ? layout.samples.reduce((b, sample) => ({
    minX: Math.min(b.minX, sample.x), maxX: Math.max(b.maxX, sample.x),
    minZ: Math.min(b.minZ, sample.z), maxZ: Math.max(b.maxZ, sample.z)
  }), { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }) : null;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(
    bounds ? Math.max(520, bounds.maxX - bounds.minX + 240) : 520,
    bounds ? Math.max(660, bounds.maxZ - bounds.minZ + 240) : 660
  ), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(bounds ? (bounds.minX + bounds.maxX) / 2 : 0, 0, bounds ? (bounds.minZ + bounds.maxZ) / 2 : -220);
  water.receiveShadow = true;
  scene.add(water);

  // 2. Fluffy low-poly clouds in the sunny sky
  const cloudMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9 });
  const cloudGeo = new THREE.DodecahedronGeometry(1, 1);
  for (let base = 0; base < 24; base += 4) {
    const matrices: THREE.Matrix4[] = [];
    const puff = new THREE.Object3D();
    for (let i = base; i < base + 4; i++) {
      for (let p = 0; p < 3 + (i % 3); p++) {
        const radius = 3.5 + (p % 2) * 1.8;
        puff.position.set(-140 + ((i * 53) % 280) + (p - 1) * 3.8, 42 + (i % 4) * 6 + (p % 2) * 1.1, 40 - i * 24 + (p % 3) * 1.2);
        puff.scale.set(radius * 1.2, radius * .7, radius);
        puff.updateMatrix(); matrices.push(puff.matrix.clone());
      }
    }
    addInstances(scene, cloudGeo, cloudMat, matrices);
  }

  // 3. Continuous River Canal Banks (Green grass lip + Orange sandy canyon terraces + Purple spike bumper)
  const samples = layout.samples;
  const leftInner: THREE.Vector3[] = [];
  const leftGrassOuter: THREE.Vector3[] = [];
  const leftCliffOuter: THREE.Vector3[] = [];
  const rightInner: THREE.Vector3[] = [];
  const rightGrassOuter: THREE.Vector3[] = [];
  const rightCliffOuter: THREE.Vector3[] = [];

  const leftSpikeIn: THREE.Vector3[] = [];
  const leftSpikeOut: THREE.Vector3[] = [];
  const rightSpikeIn: THREE.Vector3[] = [];
  const rightSpikeOut: THREE.Vector3[] = [];

  for (const s of samples) {
    const lIn = new THREE.Vector3(s.x - s.nx * s.halfWidth, 0, s.z - s.nz * s.halfWidth);
    const lGrass = new THREE.Vector3(s.x - s.nx * (s.halfWidth + 2.4), 0, s.z - s.nz * (s.halfWidth + 2.4));
    const lCliff = new THREE.Vector3(s.x - s.nx * (s.halfWidth + 22), 0, s.z - s.nz * (s.halfWidth + 22));

    const rIn = new THREE.Vector3(s.x + s.nx * s.halfWidth, 0, s.z + s.nz * s.halfWidth);
    const rGrass = new THREE.Vector3(s.x + s.nx * (s.halfWidth + 2.4), 0, s.z + s.nz * (s.halfWidth + 2.4));
    const rCliff = new THREE.Vector3(s.x + s.nx * (s.halfWidth + 22), 0, s.z + s.nz * (s.halfWidth + 22));

    leftInner.push(lIn);
    leftGrassOuter.push(lGrass);
    leftCliffOuter.push(lCliff);
    rightInner.push(rIn);
    rightGrassOuter.push(rGrass);
    rightCliffOuter.push(rCliff);

    if (s.hasSpikes) {
      leftSpikeIn.push(new THREE.Vector3(s.x - s.nx * (s.halfWidth - SPIKE_BORDER_INSET), 0, s.z - s.nz * (s.halfWidth - SPIKE_BORDER_INSET)));
      leftSpikeOut.push(lIn.clone());
      rightSpikeIn.push(new THREE.Vector3(s.x + s.nx * (s.halfWidth - SPIKE_BORDER_INSET), 0, s.z + s.nz * (s.halfWidth - SPIKE_BORDER_INSET)));
      rightSpikeOut.push(rIn.clone());
    }
  }

  const grassMat = new THREE.MeshStandardMaterial({ color: theme?.grassHex ?? "#52c437", roughness: 0.78 });
  const sandyCliffMat = new THREE.MeshStandardMaterial({ color: theme?.cliffHex ?? "#f09846", roughness: 0.85 });
  const purpleBumperMat = new THREE.MeshStandardMaterial({ color: theme?.spikeBumperHex ?? "#9c3fc4", roughness: 0.42, metalness: 0.08 });

  scene.add(buildRibbonMesh(leftInner, leftGrassOuter, 1.55, -0.5, grassMat));
  scene.add(buildRibbonMesh(rightGrassOuter, rightInner, 1.55, -0.5, grassMat));

  scene.add(buildRibbonMesh(leftGrassOuter, leftCliffOuter, 2.75, -0.5, sandyCliffMat));
  scene.add(buildRibbonMesh(rightCliffOuter, rightGrassOuter, 2.75, -0.5, sandyCliffMat));

  // Purple spiked edge bumpers along both sides of the lethal canal!
  scene.add(buildRibbonMesh(leftSpikeIn, leftSpikeOut, 0.92, -0.2, purpleBumperMat));
  scene.add(buildRibbonMesh(rightSpikeOut, rightSpikeIn, 0.92, -0.2, purpleBumperMat));

  // 4. Instanced gleaming white conical spikes pointing inward along BOTH canal walls!
  const spikePositions: Array<{ pos: THREE.Vector3; dirX: number; dirZ: number }> = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (!s.hasSpikes) continue;
    // Left wall spikes point right (+nx, +nz)
    spikePositions.push({
      pos: new THREE.Vector3(
        s.x - s.nx * (s.halfWidth - SPIKE_BORDER_INSET - 0.12),
        0.55,
        s.z - s.nz * (s.halfWidth - SPIKE_BORDER_INSET - 0.12)
      ),
      dirX: s.nx,
      dirZ: s.nz
    });
    // Right wall spikes point left (-nx, -nz)
    spikePositions.push({
      pos: new THREE.Vector3(
        s.x + s.nx * (s.halfWidth - SPIKE_BORDER_INSET - 0.12),
        0.55,
        s.z + s.nz * (s.halfWidth - SPIKE_BORDER_INSET - 0.12)
      ),
      dirX: -s.nx,
      dirZ: -s.nz
    });
  }

  const wallSpikeGeo = new THREE.ConeGeometry(0.32, 0.88, 6);
  // Rotate cone so tip points along +Z initially
  wallSpikeGeo.rotateX(Math.PI / 2);
  const wallSpikeMat = new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.25, metalness: 0.1 });
  const dummy = new THREE.Object3D();
  for (let i = 0; i < spikePositions.length; i += 64) {
    const matrices = spikePositions.slice(i, i + 64).map(sp => {
      dummy.position.copy(sp.pos);
      dummy.rotation.set(0, Math.atan2(sp.dirX, sp.dirZ), 0);
      dummy.updateMatrix();
      return dummy.matrix.clone();
    });
    addInstances(scene, wallSpikeGeo, wallSpikeMat, matrices, true);
  }

  // 5. Decorative Cartoon Trees & Start Lagoon Lily Pads
  const trees: THREE.Matrix4[] = [];
  for (let i = 4; i < samples.length - 4; i += 11) {
    const s = samples[i];
    for (const side of [-1, 1]) {
      const distOut = s.halfWidth + 5.5 + ((i * 7 + (side > 0 ? 3 : 0)) % 9);
      dummy.position.set(s.x + side * s.nx * distOut, 2.55, s.z + side * s.nz * distOut);
      dummy.rotation.set(0, (i * 1.3) % (Math.PI * 2), 0);
      dummy.scale.setScalar(.85 + ((i * 13) % 5) * .14);
      dummy.updateMatrix(); trees.push(dummy.matrix.clone());
    }
  }
  addTreeBatches(scene, trees);

  // Lily pads in Start Lagoon
  const lilyMat = new THREE.MeshStandardMaterial({ color: "#44bd32", roughness: 0.65 });
  const flowerMat = new THREE.MeshStandardMaterial({ color: "#ff7eb6", roughness: 0.4 });
  const lilyCoords = [
    [-7.2, 8.5],
    [-8.4, 6.2],
    [7.8, 9.2],
    [8.2, 4.4],
    [-6.6, 12.2]
  ];
  for (const [lx, lz] of lilyCoords) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.1, 14, 1, false, 0.3, Math.PI * 1.85), lilyMat);
    pad.position.set(lx, 0.06, lz);
    pad.rotation.y = lx * 0.7;
    scene.add(pad);
    if (lx < 0) {
      const fl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), flowerMat);
      fl.position.set(lx + 0.15, 0.25, lz);
      scene.add(fl);
    }
  }

  // 6. START & FINISH Archways
  const startSample = samples[layout.startLineIndex];
  scene.add(buildArchway(startSample.x, startSample.z, startSample.tx, startSample.tz, startSample.halfWidth, "START", false));

  const finishSample = samples[layout.finishLineIndex];
  scene.add(buildArchway(finishSample.x, finishSample.z, finishSample.tx, finishSample.tz, finishSample.halfWidth, "FINISH", true));

  // 7. Checkpoint Flags on Banks
  const checkpointVisuals: CheckpointVisual[] = [];
  for (let i = 0; i < layout.checkpoints.length; i++) {
    const cp = layout.checkpoints[i];
    const flagMat = new THREE.MeshStandardMaterial({
      color: i === 0 ? "#22c55e" : "#facc15",
      emissive: i === 0 ? "#14532d" : "#000000",
      roughness: 0.4
    });

    if (i > 0) {
      const poleMat = new THREE.MeshStandardMaterial({ color: "#e2e8f0", metalness: 0.4, roughness: 0.3 });
      for (const side of [-1, 1]) {
        const px = cp.x + side * cp.nx * (cp.halfWidth + 1.1);
        const pz = cp.z + side * cp.nz * (cp.halfWidth + 1.1);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 5.2, 8), poleMat);
        pole.position.set(px, 3.6, pz);
        scene.add(pole);

        const flag = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 0.14), flagMat);
        flag.position.set(px - side * cp.nx * 0.75, 5.7, pz - side * cp.nz * 0.75);
        flag.rotation.y = Math.atan2(cp.tx, cp.tz);
        scene.add(flag);
      }
    }

    // Subtle floating water marker ring
    const ringGeo = new THREE.RingGeometry(cp.halfWidth - 1.2, cp.halfWidth - 0.85, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: i === 0 ? "#4ade80" : "#fde047",
      transparent: true,
      opacity: i === 0 ? 0.0 : 0.38,
      side: THREE.DoubleSide
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(cp.x, 0.05, cp.z);
    scene.add(ringMesh);

    checkpointVisuals.push({ flagMat, ringMesh, activated: i === 0 });
  }

  // 8. Corner Boulders
  const rockMat = new THREE.MeshStandardMaterial({ color: "#4b5563", roughness: 0.9, flatShading: true });
  for (const b of layout.boulders) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(b.radius, 1), rockMat);
    rock.position.set(b.x, b.radius * 0.52, b.z);
    rock.scale.set(1.05, 0.86, 1.0);
    rock.rotation.set(b.id * 0.8, b.id * 1.4, 0.2);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
  }

  // 9. Double Spiked Gates (Iconic twin smashing doors!)
  const gateRigs: AnimatedGateRig[] = [];
  for (const g of layout.doubleGates) {
    const group = new THREE.Group();
    group.position.set(g.x, 0, g.z);
    group.rotation.y = Math.atan2(g.tx, g.tz);

    const doorWidth = g.halfWidth - 0.35;
    const doorHeight = 3.5;
    const doorThick = 0.85;

    // Hinge pillars on banks
    const hingeMat = new THREE.MeshStandardMaterial({ color: "#1f2937", metalness: 0.5, roughness: 0.4 });
    for (const side of [-1, 1]) {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 4.4, 10), hingeMat);
      hinge.position.set(side * (g.halfWidth + 0.2), 2.1, 0);
      group.add(hinge);
    }

    const leftDoor = new THREE.Group();
    leftDoor.position.set(-g.halfWidth, 0.1, 0);
    leftDoor.add(buildSpikedDoorPanel(doorWidth, doorHeight, doorThick));
    group.add(leftDoor);

    const rightDoor = new THREE.Group();
    rightDoor.position.set(g.halfWidth, 0.1, 0);
    const rightPanel = buildSpikedDoorPanel(doorWidth, doorHeight, doorThick);
    rightPanel.scale.x = -1;
    rightDoor.add(rightPanel);
    group.add(rightDoor);

    scene.add(group);
    gateRigs.push({ leftDoor, rightDoor, halfWidth: g.halfWidth, lastClosed: false });
  }

  // 10. Overhead Spiked Crushers (Orange twin pillars + purple spiked dropping beam!)
  const crusherRigs: AnimatedCrusherRig[] = [];
  const pillarMat = new THREE.MeshStandardMaterial({ color: "#e67e22", roughness: 0.45, metalness: 0.1 });
  const crusherBeamMat = new THREE.MeshStandardMaterial({ color: "#8e44ad", roughness: 0.35, metalness: 0.15 });
  const crusherSpikeMat = new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.25 });

  for (const c of layout.crushers) {
    const group = new THREE.Group();
    group.position.set(c.x, 0, c.z);
    group.rotation.y = Math.atan2(c.tx, c.tz);

    const span = c.halfWidth + 0.6;
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 11.5, 12), pillarMat);
      pillar.position.set(side * span, 5.5, 0);
      pillar.castShadow = true;
      group.add(pillar);

      const topKnob = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 10), pillarMat);
      topKnob.position.set(side * span, 11.3, 0);
      group.add(topKnob);
    }

    const beamGroup = new THREE.Group();
    const beamWidth = span * 2;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(beamWidth, 1.35, 1.65), crusherBeamMat);
    beam.position.y = 0.65;
    beam.castShadow = true;
    beamGroup.add(beam);

    // Downward white conical spikes underneath the beam
    const spGeo = new THREE.ConeGeometry(0.32, 0.95, 7);
    const spikeCount = 11;
    const matrices: THREE.Matrix4[] = [];
    const spike = new THREE.Object3D();
    for (let k = 0; k < spikeCount; k++) {
      const fx = -c.halfWidth + 0.8 + (k / (spikeCount - 1)) * (c.halfWidth * 2 - 1.6);
      spike.position.set(fx, -0.35, 0);
      spike.rotation.x = Math.PI;
      spike.updateMatrix(); matrices.push(spike.matrix.clone());
    }
    addInstances(beamGroup, spGeo, crusherSpikeMat, matrices);
    beamGroup.position.y = 7.4;
    group.add(beamGroup);

    // Water danger shadow strip right below crusher
    const shadowMat = new THREE.MeshBasicMaterial({
      color: "#1e1b4b",
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide
    });
    const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(c.halfWidth * 2 - 0.6, 2.0), shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.set(0, 0.04, 0);
    group.add(shadowMesh);

    scene.add(group);
    crusherRigs.push({ beamGroup, shadowMat, shadowMesh, lastSlammed: false });
  }

  // 11. Floating Spiked Mines (Bowser-shell style green & red spiked buoys!)
  const mineRigs: AnimatedMineRig[] = [];
  const mineShellMat = new THREE.MeshStandardMaterial({ color: "#22a83c", roughness: 0.38 });
  const mineRimMat = new THREE.MeshStandardMaterial({ color: "#dc2626", roughness: 0.42 });
  const mineSpikeMat = new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.25 });

  for (const m of layout.mines) {
    const group = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(m.radius * 0.88, 0.28, 10, 20), mineRimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.22;
    rim.castShadow = true;
    group.add(rim);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(m.radius * 0.86, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), mineShellMat);
    dome.position.y = 0.16;
    dome.castShadow = true;
    group.add(dome);

    // Ring of spikes + top spike
    const spGeo = new THREE.ConeGeometry(0.24, 0.72, 6);
    const spike = new THREE.Object3D();
    spike.position.set(0, m.radius * 0.86 + 0.32, 0);
    spike.updateMatrix();
    const matrices = [spike.matrix.clone()];

    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      spike.position.set(Math.cos(a) * m.radius * 0.76, 0.62, Math.sin(a) * m.radius * 0.76);
      spike.rotation.z = -Math.cos(a) * 0.95;
      spike.rotation.x = Math.sin(a) * 0.95;
      spike.updateMatrix(); matrices.push(spike.matrix.clone());
    }
    addInstances(group, spGeo, mineSpikeMat, matrices);

    group.position.set(m.baseX, 0, m.baseZ);
    scene.add(group);
    mineRigs.push({ group });
  }

  const updateObstacles = (
    worldTime: number,
    raftX: number,
    raftZ: number,
    onCrusherSlam?: (distFactor: number, x: number, z: number) => void,
    onGateClank?: (distFactor: number) => void
  ) => {
    // Scroll water texture gently
    waterTexture.offset.y = -(worldTime * 0.14) % 1;
    waterTexture.offset.x = Math.sin(worldTime * 0.25) * 0.04;

    // Update Double Spiked Gates
    for (let i = 0; i < layout.doubleGates.length; i++) {
      const g = layout.doubleGates[i];
      const rig = gateRigs[i];
      const open = getGateOpenFactor(g, worldTime);
      // Swing doors open inward/outward cleanly like the video!
      const swingAngle = open * (Math.PI * 0.44);
      rig.leftDoor.rotation.y = swingAngle;
      rig.rightDoor.rotation.y = -swingAngle;

      const closedNow = open < 0.05;
      if (closedNow && !rig.lastClosed) {
        const d = Math.hypot(raftX - g.x, raftZ - g.z);
        const factor = Math.max(0, 1 - d / 55);
        if (factor > 0.08) onGateClank?.(factor);
      }
      rig.lastClosed = closedNow;
    }

    // Update Overhead Crushers
    for (let i = 0; i < layout.crushers.length; i++) {
      const c = layout.crushers[i];
      const rig = crusherRigs[i];
      const st = getCrusherState(c, worldTime);
      rig.beamGroup.position.y = st.y;

      // Danger shadow turns vivid red & pulses right before slamming!
      rig.shadowMat.color.set(st.warningIntensity > 0.35 ? "#ef4444" : "#1e1b4b");
      rig.shadowMat.opacity = 0.22 + st.warningIntensity * 0.52;

      if (st.justSlammed && !rig.lastSlammed) {
        const d = Math.hypot(raftX - c.x, raftZ - c.z);
        const factor = Math.max(0, 1 - d / 65);
        onCrusherSlam?.(factor, c.x, c.z);
      }
      rig.lastSlammed = st.justSlammed;
    }

    // Update Floating Spiked Mines
    for (let i = 0; i < layout.mines.length; i++) {
      const m = layout.mines[i];
      const pos = getMinePosition(m, worldTime);
      mineRigs[i].group.position.set(pos.x, pos.bobY, pos.z);
      mineRigs[i].group.rotation.y = worldTime * 0.9 + m.phase;
    }
  };

  const setCheckpointActivated = (cpIndex: number) => {
    for (let i = 1; i < checkpointVisuals.length; i++) {
      const vis = checkpointVisuals[i];
      const active = i <= cpIndex;
      if (vis.activated !== active) {
        vis.activated = active;
        vis.flagMat.color.set(active ? "#22c55e" : "#facc15");
        vis.flagMat.emissive.set(active ? "#166534" : "#000000");
        (vis.ringMesh.material as THREE.MeshBasicMaterial).color.set(active ? "#4ade80" : "#fde047");
        (vis.ringMesh.material as THREE.MeshBasicMaterial).opacity = active ? 0.16 : 0.38;
      }
    }
  };

  return {
    waterTexture,
    gateRigs,
    crusherRigs,
    mineRigs,
    checkpointVisuals,
    updateObstacles,
    setCheckpointActivated
  };
}

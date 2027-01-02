import * as THREE from "three";
import { BEAR_SLOTS } from "@/lib/types";
import { balancedCrewDirections } from "./fixedCoop";
import { DEFAULT_COSMETICS, type CosmeticsConfig } from "./features/catalog";
import { buildProceduralBearHat, buildRaftSkinFigurehead, getRaftSkin } from "./features/cosmetics";

export interface BearRig {
  seatIndex: number;
  group: THREE.Group;
  torsoGroup: THREE.Group;
  leftFoot: THREE.Mesh;
  rightFoot: THREE.Mesh;
  hatSpinner?: THREE.Object3D;
  nametagSprite: THREE.Sprite;
  nametagCanvas: HTMLCanvasElement;
  nametagCtx: CanvasRenderingContext2D;
  nametagTexture: THREE.CanvasTexture;
  calloutSprite: THREE.Sprite;
  calloutCanvas: HTMLCanvasElement;
  calloutCtx: CanvasRenderingContext2D;
  calloutTexture: THREE.CanvasTexture;
  calloutTimer: number;
  lastTagKey: string;
  outwardLocal: THREE.Vector2; // (ox, oz) in raft local XZ
}

export interface RaftRig {
  root: THREE.Group;
  ringMesh: THREE.Group;
  bears: BearRig[];
  updateNametag: (seatIndex: number, name: string, speaking: boolean, isLocal: boolean) => void;
  showCallout: (seatIndex: number, text: string, bgHex: string, durationSec?: number) => void;
  updateAnimations: (
    time: number,
    dt: number,
    farting: readonly boolean[],
    braking: readonly boolean[],
    speed: number,
    fixedLevel?: boolean
  ) => void;
  getBearNozzleWorldPos: (seatIndex: number, target: THREE.Vector3) => THREE.Vector3;
}

function drawNametagCanvas(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  name: string,
  speaking: boolean,
  isLocal: boolean
): void {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const label = (speaking ? "🔊 " : "") + (name || "Bear");
  ctx.font = "900 42px system-ui, -apple-system, sans-serif";
  const textWidth = ctx.measureText(label).width;
  const padX = 28;
  const pillW = Math.min(canvas.width - 16, Math.max(150, textWidth + padX * 2));
  const pillH = 68;
  const x = (canvas.width - pillW) / 2;
  const y = (canvas.height - pillH) / 2;

  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, 34);
  ctx.fillStyle = speaking
    ? "rgba(22, 163, 74, 0.92)"
    : isLocal
      ? "rgba(15, 23, 42, 0.85)"
      : "rgba(15, 23, 42, 0.62)";
  ctx.fill();

  ctx.lineWidth = speaking ? 6 : 3;
  ctx.strokeStyle = speaking ? "#86efac" : isLocal ? "#fde047" : "rgba(255,255,255,0.45)";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(0,0,0,0.65)";
  ctx.strokeText(label, canvas.width / 2, canvas.height / 2 + 2);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 2);
}

function drawCalloutBubbleCanvas(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  text: string,
  bgHex: string
): void {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = "900 48px system-ui, -apple-system, sans-serif";
  const tw = ctx.measureText(text).width;
  const pillW = Math.min(canvas.width - 20, Math.max(190, tw + 56));
  const pillH = 74;
  const x = (canvas.width - pillW) / 2;
  const y = 10;

  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, 30);
  ctx.fillStyle = bgHex;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  // Speech pointer triangle
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2 - 14, y + pillH - 2);
  ctx.lineTo(canvas.width / 2 + 14, y + pillH - 2);
  ctx.lineTo(canvas.width / 2, y + pillH + 20);
  ctx.closePath();
  ctx.fillStyle = bgHex;
  ctx.fill();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, canvas.width / 2, y + pillH / 2 + 2);
}

function buildCartoonBear(seatIndex: number, seatCount: number, cosmetics: CosmeticsConfig): BearRig {
  const meta = BEAR_SLOTS[seatIndex];
  const angle = (seatIndex * 2 * Math.PI) / seatCount;
  const ox = -Math.sin(angle);
  const oz = Math.cos(angle);
  const rimRadius = 1.62;

  const group = new THREE.Group();
  group.position.set(ox * rimRadius, 0.55, oz * rimRadius);
  if (seatCount > 4) group.scale.setScalar(0.85);

  const faceAngle = Math.atan2(-ox, -oz);
  group.rotation.y = faceAngle;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: meta.bodyHex,
    roughness: 0.68,
    metalness: 0.04
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: meta.bellyHex,
    roughness: 0.72,
    metalness: 0.02
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: "#111111",
    roughness: 0.15,
    metalness: 0.1
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.3
  });

  const torsoGroup = new THREE.Group();
  group.add(torsoGroup);

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 14), bodyMat);
  torso.scale.set(0.96, 1.12, 0.88);
  torso.position.set(0, 0.45, -0.05);
  torso.castShadow = true;
  torsoGroup.add(torso);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 12), bellyMat);
  belly.scale.set(0.88, 1.0, 0.5);
  belly.position.set(0, 0.42, 0.36);
  torsoGroup.add(belly);

  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), bodyMat);
  tail.position.set(0, 0.2, -0.58);
  torsoGroup.add(tail);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 14), bodyMat);
  head.position.set(0, 1.18, 0.08);
  head.scale.set(1.06, 0.94, 0.98);
  head.castShadow = true;
  torsoGroup.add(head);

  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), bellyMat);
  snout.scale.set(1.2, 0.85, 0.9);
  snout.position.set(0, 1.08, 0.46);
  torsoGroup.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), eyeMat);
  nose.position.set(0, 1.14, 0.62);
  torsoGroup.add(nose);

  if (meta.key === "green") {
    for (const side of [-1, 1]) {
      const bump = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), bodyMat);
      bump.position.set(side * 0.25, 1.56, 0.14);
      torsoGroup.add(bump);

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), whiteMat);
      sclera.position.set(side * 0.25, 1.58, 0.24);
      torsoGroup.add(sclera);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), eyeMat);
      pupil.position.set(side * 0.25, 1.58, 0.32);
      torsoGroup.add(pupil);
    }
  } else {
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), bodyMat);
      ear.position.set(side * 0.36, 1.52, 0.02);
      torsoGroup.add(ear);

      const innerEar = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), bellyMat);
      innerEar.position.set(side * 0.36, 1.52, 0.1);
      torsoGroup.add(innerEar);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), eyeMat);
      eye.position.set(side * 0.18, 1.24, 0.48);
      torsoGroup.add(eye);
    }
  }

  // Procedural Bear Hat!
  let hatSpinner: THREE.Object3D | undefined;
  const builtHat = buildProceduralBearHat(cosmetics.hat);
  if (builtHat) {
    torsoGroup.add(builtHat.group);
    hatSpinner = builtHat.spinner;
  }

  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.45, 6, 10), bodyMat);
    arm.position.set(side * 0.52, 0.56, 0.34);
    arm.rotation.x = Math.PI * 0.36;
    arm.rotation.z = -side * 0.22;
    arm.castShadow = true;
    torsoGroup.add(arm);
  }

  const leftFoot = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.42, 6, 10), bodyMat);
  leftFoot.position.set(-0.27, -0.18, -0.12);
  leftFoot.rotation.x = -0.18;
  leftFoot.castShadow = true;
  group.add(leftFoot);

  const rightFoot = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.42, 6, 10), bodyMat);
  rightFoot.position.set(0.27, -0.18, -0.12);
  rightFoot.rotation.x = -0.18;
  rightFoot.castShadow = true;
  group.add(rightFoot);

  // Floating Canvas Sprite Nametag
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext("2d")!;
  drawNametagCanvas(ctx, canvas, meta.defaultName, false, false);
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;

  const spriteMat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.position.set(0, 2.48, 0);
  sprite.scale.set(2.5, 0.56, 1);
  sprite.renderOrder = 20;
  group.add(sprite);

  // Floating 3D Callout Comic Bubble Sprite (above nametag)
  const calloutCanvas = document.createElement("canvas");
  calloutCanvas.width = 512;
  calloutCanvas.height = 128;
  const calloutCtx = calloutCanvas.getContext("2d")!;
  const calloutTexture = new THREE.CanvasTexture(calloutCanvas);
  calloutTexture.minFilter = THREE.LinearFilter;
  const calloutMat = new THREE.SpriteMaterial({
    map: calloutTexture,
    transparent: true,
    depthTest: false
  });
  const calloutSprite = new THREE.Sprite(calloutMat);
  calloutSprite.position.set(0, 3.35, 0);
  calloutSprite.scale.set(2.7, 0.68, 1);
  calloutSprite.renderOrder = 25;
  calloutSprite.visible = false;
  group.add(calloutSprite);

  return {
    seatIndex,
    group,
    torsoGroup,
    leftFoot,
    rightFoot,
    hatSpinner,
    nametagSprite: sprite,
    nametagCanvas: canvas,
    nametagCtx: ctx,
    nametagTexture: texture,
    calloutSprite,
    calloutCanvas,
    calloutCtx,
    calloutTexture,
    calloutTimer: 0,
    lastTagKey: `${meta.defaultName}|0|0`,
    outwardLocal: new THREE.Vector2(ox, oz)
  };
}

export function buildRaftRig(seatCount: number, cosmetics: CosmeticsConfig = DEFAULT_COSMETICS, occupiedSeats?: readonly number[]): RaftRig {
  const arrangement = occupiedSeats ? balancedCrewDirections(occupiedSeats) : null;
  const physicalCount = arrangement?.length || seatCount;
  const root = new THREE.Group();
  const ringMesh = new THREE.Group();
  root.add(ringMesh);

  const skin = getRaftSkin(cosmetics.raftSkin);

  const tubeMat = new THREE.MeshStandardMaterial({
    color: skin.tubeHex,
    roughness: cosmetics.raftSkin === "gold" ? 0.25 : 0.42,
    metalness: cosmetics.raftSkin === "gold" ? 0.4 : 0.05
  });
  const tube = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.52, 18, 36), tubeMat);
  tube.rotation.x = Math.PI / 2;
  tube.position.y = 0.34;
  tube.castShadow = true;
  tube.receiveShadow = true;
  ringMesh.add(tube);

  const deckMat = new THREE.MeshStandardMaterial({
    color: skin.deckHex,
    roughness: 0.65,
    metalness: 0.02
  });
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.34, 1.34, 0.3, 28), deckMat);
  deck.position.y = 0.22;
  deck.receiveShadow = true;
  ringMesh.add(deck);

  const trimMat = new THREE.MeshStandardMaterial({
    color: skin.trimHex,
    roughness: 0.7
  });
  const trim = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.08, 10, 28), trimMat);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.38;
  ringMesh.add(trim);

  const strapMat = new THREE.MeshStandardMaterial({
    color: skin.strapHex,
    roughness: 0.45,
    metalness: 0.06
  });
  for (let i = 0; i < physicalCount; i++) {
    const a = Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / physicalCount;
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.13, 10, 18), strapMat);
    strap.position.set(Math.cos(a) * 1.52, 0.35, Math.sin(a) * 1.52);
    strap.rotation.y = -a + Math.PI / 2;
    strap.castShadow = true;
    ringMesh.add(strap);
  }

  // Optional Flamingo / Duck figurehead
  const figurehead = buildRaftSkinFigurehead(cosmetics.raftSkin);
  if (figurehead) {
    ringMesh.add(figurehead);
  }

  const bears = Array.from({ length: seatCount }, (_, seat) => buildCartoonBear(seat, seatCount, cosmetics));
  for (const b of bears) {
    if(arrangement){
      const slot=arrangement.find(x=>x.seatIndex===b.seatIndex);
      b.group.visible=Boolean(slot);
      if(slot){
        b.outwardLocal.set(slot.outwardX,slot.outwardZ);
        b.group.position.set(slot.outwardX*1.62,.55,slot.outwardZ*1.62);
        b.group.rotation.y=Math.atan2(-slot.outwardX,-slot.outwardZ);
        b.group.scale.setScalar(physicalCount>4?.85:1);
      }
    }
    ringMesh.add(b.group);
  }

  const updateNametag = (seatIndex: number, name: string, speaking: boolean, isLocal: boolean) => {
    const bear = bears[seatIndex];
    if (!bear) return;
    const key = `${name}|${speaking ? 1 : 0}|${isLocal ? 1 : 0}`;
    if (key === bear.lastTagKey) return;
    bear.lastTagKey = key;
    drawNametagCanvas(bear.nametagCtx, bear.nametagCanvas, name, speaking, isLocal);
    bear.nametagTexture.needsUpdate = true;
  };

  const showCallout = (seatIndex: number, text: string, bgHex: string, durationSec = 2.0) => {
    const bear = bears[seatIndex];
    if (!bear) return;
    drawCalloutBubbleCanvas(bear.calloutCtx, bear.calloutCanvas, text, bgHex);
    bear.calloutTexture.needsUpdate = true;
    bear.calloutTimer = durationSec;
    bear.calloutSprite.visible = true;
  };

  const restScale = new THREE.Vector3(1, 1, 1);
  const updateAnimations = (
    time: number,
    dt: number,
    farting: readonly boolean[],
    braking: readonly boolean[],
    speed: number,
    fixedLevel = false
  ) => {
    ringMesh.position.y = Math.sin(time * 3.1) * 0.075;
    ringMesh.rotation.z = fixedLevel ? 0 : Math.sin(time * 2.4) * 0.035;
    ringMesh.rotation.x = fixedLevel ? 0 : Math.cos(time * 2.0) * 0.03;

    for (let i = 0; i < bears.length; i++) {
      const b = bears[i];
      if (!b.group.visible) continue;
      const isFarting = farting[i];
      const isBraking = braking[i];

      if (isFarting) {
        const pulse = 1 + Math.sin(time * 38 + i) * 0.09;
        b.torsoGroup.scale.set(1.12 * pulse, 0.92, 1.12 * pulse);
        b.torsoGroup.rotation.x = 0.24 + Math.sin(time * 28) * 0.06;
      } else {
        b.torsoGroup.scale.lerp(restScale, 1 - Math.exp(-13.4 * dt));
        b.torsoGroup.rotation.x = THREE.MathUtils.lerp(b.torsoGroup.rotation.x, Math.sin(time * 3 + i) * 0.04, 1 - Math.exp(-9.75 * dt));
      }

      if (b.hatSpinner) {
        b.hatSpinner.rotation.y += dt * (isFarting ? 26 : 3.5);
      }

      if (b.calloutTimer > 0) {
        b.calloutTimer = Math.max(0, b.calloutTimer - dt);
        b.calloutSprite.visible = b.calloutTimer > 0;
        b.calloutSprite.position.y = 3.35 + Math.sin(time * 10 + i) * 0.09;
      }

      if (isBraking) {
        b.leftFoot.rotation.x = -0.55 + Math.sin(time * 22) * 0.35;
        b.rightFoot.rotation.x = -0.55 - Math.sin(time * 22) * 0.35;
      } else {
        const kick = Math.min(0.22, speed * 0.015);
        b.leftFoot.rotation.x = -0.18 + Math.sin(time * 5 + i) * kick;
        b.rightFoot.rotation.x = -0.18 - Math.sin(time * 5 + i) * kick;
      }
    }
  };

  const getBearNozzleWorldPos = (seatIndex: number, target: THREE.Vector3): THREE.Vector3 => {
    const bear = bears[seatIndex];
    target.set(0, 0.25, -0.78);
    bear.group.localToWorld(target);
    return target;
  };

  return {
    root,
    ringMesh,
    bears,
    updateNametag,
    showCallout,
    updateAnimations,
    getBearNozzleWorldPos
  };
}

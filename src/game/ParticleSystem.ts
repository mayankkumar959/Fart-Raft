import * as THREE from "three";

interface PuffParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  gravity: number;
  active: boolean;
}

interface RippleRing {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  active: boolean;
}

export class ParticleSystem {
  private puffs: PuffParticle[] = [];
  private ripples: RippleRing[] = [];
  private puffGeo: THREE.DodecahedronGeometry;
  private rippleGeo: THREE.RingGeometry;

  constructor(scene: THREE.Scene) {
    this.puffGeo = new THREE.DodecahedronGeometry(0.42, 1);
    this.rippleGeo = new THREE.RingGeometry(0.75, 1.0, 24);
    this.rippleGeo.rotateX(-Math.PI / 2);

    // Pre-allocate pools for zero GC stutter at 60 FPS
    for (let i = 0; i < 160; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: "#8cff1a",
        roughness: 0.78,
        transparent: true,
        opacity: 0.92
      });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.puffs.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        startScale: 0.4,
        endScale: 2,
        gravity: 0,
        active: false
      });
    }

    for (let i = 0; i < 42; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: "#ffffff",
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(this.rippleGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.ripples.push({
        mesh,
        age: 0,
        life: 1,
        startScale: 0.5,
        endScale: 3,
        active: false
      });
    }
  }

  private getFreePuff(): PuffParticle | null {
    for (const p of this.puffs) {
      if (!p.active) return p;
    }
    return null;
  }

  private getFreeRipple(): RippleRing | null {
    for (const r of this.ripples) {
      if (!r.active) return r;
    }
    return null;
  }

  /** Spawns iconic toxic neon-green cartoon fart cloud puffs! */
  public spawnFartCloud(x: number, y: number, z: number, dirX: number, dirZ: number, burstCount = 3): void {
    const greens = [0x8cff1a, 0x76eb15, 0xb8ff3b, 0x5cd61a];
    for (let i = 0; i < burstCount; i++) {
      const p = this.getFreePuff();
      if (!p) break;
      const spread = (Math.random() - 0.5) * 0.75;
      const speed = 4.2 + Math.random() * 4.5;
      const dx = dirX * Math.cos(spread) - dirZ * Math.sin(spread);
      const dz = dirX * Math.sin(spread) + dirZ * Math.cos(spread);

      p.active = true;
      p.age = 0;
      p.life = 0.55 + Math.random() * 0.42;
      p.vx = dx * speed;
      p.vy = 0.5 + Math.random() * 1.3;
      p.vz = dz * speed;
      p.startScale = 0.45 + Math.random() * 0.25;
      p.endScale = 2.0 + Math.random() * 1.1;
      p.gravity = 0.6;

      const mat = p.mesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(greens[Math.floor(Math.random() * greens.length)]);
      mat.opacity = 0.94;
      p.mesh.position.set(x + (Math.random() - 0.5) * 0.25, y, z + (Math.random() - 0.5) * 0.25);
      p.mesh.scale.setScalar(p.startScale);
      p.mesh.visible = true;
    }
  }

  /** Spawns white cartoon water ripple ring */
  public spawnRipple(x: number, z: number, startScale = 0.9, endScale = 3.2, life = 0.95): void {
    const r = this.getFreeRipple();
    if (!r) return;
    r.active = true;
    r.age = 0;
    r.life = life;
    r.startScale = startScale;
    r.endScale = endScale;
    r.mesh.position.set(x, 0.04, z);
    r.mesh.scale.setScalar(startScale);
    (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.75;
    r.mesh.visible = true;
  }

  /** Spawns massive white smoke cloud + rubber scraps when the raft POPS on spikes! */
  public spawnPopExplosion(x: number, z: number): void {
    // 3 big concentric water shock rings (seen at 01:10 in the video!)
    this.spawnRipple(x, z, 1.2, 5.8, 1.3);
    this.spawnRipple(x + 0.9, z - 0.6, 0.8, 4.4, 1.15);
    this.spawnRipple(x - 0.8, z + 0.7, 0.8, 4.1, 1.1);

    const colors = [0xffffff, 0xf1f5f9, 0xe2e8f0, 0xead3a0, 0xd94e45];
    for (let i = 0; i < 28; i++) {
      const p = this.getFreePuff();
      if (!p) break;
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 8.5;
      p.active = true;
      p.age = 0;
      p.life = 0.75 + Math.random() * 0.65;
      p.vx = Math.cos(a) * spd;
      p.vy = 2.8 + Math.random() * 5.8;
      p.vz = Math.sin(a) * spd;
      p.startScale = 0.7 + Math.random() * 0.6;
      p.endScale = 2.8 + Math.random() * 1.4;
      p.gravity = -4.2;

      const mat = p.mesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(colors[i < 20 ? i % 3 : 3 + (i % 2)]);
      mat.opacity = 0.95;
      p.mesh.position.set(x + (Math.random() - 0.5) * 1.2, 0.6, z + (Math.random() - 0.5) * 1.2);
      p.mesh.scale.setScalar(p.startScale);
      p.mesh.visible = true;
    }
  }

  /** Victory confetti shower */
  public spawnVictoryConfetti(x: number, z: number): void {
    const palette = [0xfacc15, 0x38bdf8, 0xf472b6, 0x4ade80, 0xa855f7, 0xfb923c];
    for (let i = 0; i < 36; i++) {
      const p = this.getFreePuff();
      if (!p) break;
      const a = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 7;
      p.active = true;
      p.age = 0;
      p.life = 1.6 + Math.random() * 0.8;
      p.vx = Math.cos(a) * spd;
      p.vy = 6 + Math.random() * 7;
      p.vz = Math.sin(a) * spd;
      p.startScale = 0.45;
      p.endScale = 0.55;
      p.gravity = -7.5;

      const mat = p.mesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(palette[i % palette.length]);
      mat.opacity = 1;
      p.mesh.position.set(x, 1.5, z);
      p.mesh.scale.setScalar(p.startScale);
      p.mesh.visible = true;
    }
  }

  public update(dt: number): void {
    for (const p of this.puffs) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const u = p.age / p.life;
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(0.28, dt);
      p.vz *= Math.pow(0.28, dt);

      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.15, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 1.6;
      p.mesh.rotation.y += dt * 2.1;

      const sc = THREE.MathUtils.lerp(p.startScale, p.endScale, u);
      p.mesh.scale.setScalar(sc);
      (p.mesh.material as THREE.MeshStandardMaterial).opacity = Math.max(0, (1 - u) * 0.92);
    }

    for (const r of this.ripples) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const u = r.age / r.life;
      const sc = THREE.MathUtils.lerp(r.startScale, r.endScale, u);
      r.mesh.scale.setScalar(sc);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - u) * 0.72);
    }
  }
}

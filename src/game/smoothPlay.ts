// Rendering policy is local to each device. Neither quality nor interpolation
// changes the host-authoritative course rules or other players' inputs.
export type GraphicsQuality = "high" | "balanced" | "low";
export const GRAPHICS = {
  high: { maxRatio: 1.5, maxPixels: 2_400_000, shadows: true, puffs: 180, ripples: 48 },
  balanced: { maxRatio: 1.2, maxPixels: 1_400_000, shadows: false, puffs: 100, ripples: 30 },
  low: { maxRatio: 0.85, maxPixels: 850_000, shadows: false, puffs: 54, ripples: 18 }
} as const;

export function renderPixelRatio(width: number, height: number, dpr: number, quality: GraphicsQuality): number {
  const profile = GRAPHICS[quality];
  return Math.min(dpr || 1, profile.maxRatio, Math.sqrt(profile.maxPixels / Math.max(1, width * height)));
}

export class AdaptiveGraphics {
  quality: GraphicsQuality;
  fps = 0;
  private samples: number[] = [];
  private elapsed = 0;
  private warmup = 2000;
  constructor(touch: boolean) { this.quality = touch ? "balanced" : "high"; }
  resetWindow() { this.samples = []; this.elapsed = 0; this.warmup = 1600; }
  record(frameMs: number): boolean {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return false;
    if (this.warmup > 0) { this.warmup -= frameMs; return false; }
    this.samples.push(frameMs);
    this.elapsed += frameMs;
    if (this.elapsed < 1800) return false;
    this.fps = Math.round(1000 * this.samples.length / this.elapsed);
    const sorted = [...this.samples].sort((a, b) => a - b);
    const slow = sorted[Math.floor((sorted.length - 1) * .75)] > 22 || this.fps < 44;
    this.samples = []; this.elapsed = 0;
    if (!slow || this.quality === "low") return false;
    this.quality = this.quality === "high" ? "balanced" : "low";
    // Avoid flapping and shader recompiles during a race.
    this.warmup = 1600;
    return true;
  }
}

export class FixedStepClock {
  static readonly STEP = 1 / 60;
  private remaining = 0;
  reset() { this.remaining = 0; }
  advance(seconds: number, step: (dt: number) => void) {
    // Catch up ordinary slow frames instead of slowing the entire host world.
    // Bound very long stalls/backgrounding to avoid a spiral of death.
    this.remaining += Math.max(0, Math.min(.25, seconds));
    let count = 0;
    while (this.remaining + 1e-9 >= FixedStepClock.STEP && count < 15) {
      this.remaining -= FixedStepClock.STEP;
      step(FixedStepClock.STEP);
      count++;
    }
    this.remaining = Math.max(0, this.remaining);
    return count;
  }
}

export interface MotionSample {
  t: number; x: number; z: number; vx: number; vz: number;
  rivalX?: number; rivalZ?: number; rivalAngle?: number;
}
function mix(a: number, b: number, u: number) { return a + (b - a) * u; }
function angleMix(a: number, b: number, u: number) {
  return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;
}

// Host timestamps, not client arrival time, define the scene timeline. Buffer
// enough for packet jitter (including the slower HTTPS fallback), then render
// between snapshots every animation frame. Extrapolation is deliberately short.
export class SnapshotMotion {
  private frames: MotionSample[] = [];
  private clock = 0;
  private arrival = 0;
  private delay = .085;
  private gap = .045;
  clear() { this.frames = []; this.clock = 0; this.arrival = 0; this.delay = .085; this.gap = .045; }
  push(s: MotionSample, receivedMs: number, discontinuity = false): boolean {
    if (![s.t, s.x, s.z, s.vx, s.vz].every(Number.isFinite)) return false;
    const last = this.frames.at(-1);
    if (!last || discontinuity || s.t < last.t || receivedMs - this.arrival > 1400) {
      this.clear();
      this.frames.push(s);
      this.clock = s.t - this.delay;
      this.arrival = receivedMs;
      return true;
    }
    if (s.t === last.t) { this.frames[this.frames.length - 1] = s; return false; }
    const gap = Math.min(.35, Math.max(s.t - last.t, (receivedMs - this.arrival) / 1000));
    this.gap = .8 * this.gap + .2 * gap;
    const desired = Math.min(.30, Math.max(.075, this.gap * 1.65, gap * 1.05));
    this.delay += (desired - this.delay) * (desired > this.delay ? .55 : .08);
    this.arrival = receivedMs;
    this.frames.push(s);
    if (this.frames.length > 32) this.frames.shift();
    return false;
  }
  advance(dt: number, nowMs: number): MotionSample | null {
    if (!this.frames.length) return null;
    const last = this.frames[this.frames.length - 1];
    const target = last.t + Math.min(.12, Math.max(0, (nowMs - this.arrival) / 1000)) - this.delay;
    // Never rewind the scene clock when a late packet arrives.
    const rate = Math.max(.65, Math.min(1.35, 1 + (target - this.clock) * 5));
    this.clock = Math.max(this.clock, Math.min(last.t + .075, this.clock + Math.max(0, dt) * rate));
    while (this.frames.length > 2 && this.frames[1].t <= this.clock) this.frames.shift();
    const a = this.frames[0];
    const b = this.frames[1];
    if (this.clock <= a.t) return { ...a };
    if (!b || this.clock >= last.t) {
      const extra = Math.max(0, Math.min(.075, this.clock - last.t));
      return { ...last, t: last.t + extra, x: last.x + last.vx * extra, z: last.z + last.vz * extra };
    }
    const u = Math.max(0, Math.min(1, (this.clock - a.t) / (b.t - a.t)));
    const rival = a.rivalX !== undefined && b.rivalX !== undefined &&
      a.rivalZ !== undefined && b.rivalZ !== undefined && a.rivalAngle !== undefined && b.rivalAngle !== undefined
      ? { rivalX: mix(a.rivalX, b.rivalX, u), rivalZ: mix(a.rivalZ, b.rivalZ, u), rivalAngle: angleMix(a.rivalAngle, b.rivalAngle, u) }
      : {};
    return { t: mix(a.t, b.t, u), x: mix(a.x, b.x, u), z: mix(a.z, b.z, u),
      vx: mix(a.vx, b.vx, u), vz: mix(a.vz, b.vz, u), ...rival };
  }
}

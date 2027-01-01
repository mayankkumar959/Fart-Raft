import { generateFartPCM } from "./fartSfx";

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private ambientStarted = false;
  private ambientGain: GainNode | null = null;
  private fartBus: DynamicsCompressorNode | null = null;
  private fartBufferCache = new Map<string, AudioBuffer>();
  private readonly seatPitches = [0.82, 0.96, 1.08, 1.26, 0.9, 1.17];
  private lastFartAt = this.seatPitches.map(() => -Infinity);

  public unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);
      // Limit simultaneous six-seat SFX without touching LiveKit voice audio.
      this.fartBus = this.ctx.createDynamicsCompressor();
      this.fartBus.threshold.value = -21;
      this.fartBus.knee.value = 14;
      this.fartBus.ratio.value = 4;
      this.fartBus.attack.value = 0.004;
      this.fartBus.release.value = 0.12;
      this.fartBus.connect(this.masterGain);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.ambientStarted) {
      this.startWaterAmbience();
    }
  }

  public dispose(): void {
    if (this.ctx && this.ctx.state !== "closed") void this.ctx.close().catch(() => {});
    this.ctx = null;
    this.masterGain = null;
    this.ambientGain = null;
    this.fartBus = null;
    this.fartBufferCache.clear();
    this.lastFartAt.fill(-Infinity);
    this.ambientStarted = false;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.72, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(durationSec: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.18) * 1.4;
    }
    return buffer;
  }

  private startWaterAmbience(): void {
    if (!this.ctx || !this.masterGain) return;
    this.ambientStarted = true;
    const src = this.ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(3.0);
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 420;
    filter.Q.value = 0.9;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.045;
    this.ambientGain = gain;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
  }

  /**
   * A tap gives a short airy puff. Existing repeated host fart-events create a
   * longer fluttering sequence while held, with a fading tail on release.
   */
  public playFart(seatIndex: number, intensity = 1.0, forcedVariant?: number): number {
    const variant = Number.isInteger(forcedVariant) && forcedVariant! >= 0 && forcedVariant! < 6
      ? forcedVariant! : Math.floor(Math.random() * 6);
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.fartBus || this.muted) return variant;
    const now = this.ctx.currentTime;
    const idx = Math.max(0, Math.min(this.seatPitches.length - 1, seatIndex));
    const elapsed = now - this.lastFartAt[idx];
    if (elapsed < 0.14) return variant;
    const continued = elapsed <= 0.40;
    this.lastFartAt[idx] = now;
    const key = `${idx}:${variant}:${Number(continued)}`;
    let buffer = this.fartBufferCache.get(key);
    if (!buffer) {
      const pcm = generateFartPCM(this.ctx.sampleRate, this.seatPitches[idx], variant, continued, (idx + 1) * 997 + variant * 71 + Number(continued));
      buffer = this.ctx.createBuffer(1, pcm.length, this.ctx.sampleRate);
      buffer.getChannelData(0).set(pcm);
      this.fartBufferCache.set(key, buffer);
    }
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buffer;
    gain.gain.value = Math.max(0, Math.min(0.36, 0.28 * intensity));
    src.connect(gain);
    gain.connect(this.fartBus);
    src.onended = () => { src.disconnect(); gain.disconnect(); };
    src.start(now);
    return variant;
  }

  public playWaterSplash(intensity = 0.7): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(0.35);

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.3);
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24 * intensity, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.34);
  }

  public playRaftPop(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // 1. Sharp balloon POP burst
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(0.22);
    const hp = this.ctx.createBiquadFilter();
    hp.type = "bandpass";
    hp.frequency.setValueAtTime(1100, now);
    hp.frequency.exponentialRampToValueAtTime(180, now + 0.18);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.95, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    noise.connect(hp);
    hp.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.22);

    // 2. Sub bass boom
    const boom = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    boom.type = "sine";
    boom.frequency.setValueAtTime(190, now);
    boom.frequency.exponentialRampToValueAtTime(34, now + 0.28);
    bGain.gain.setValueAtTime(0.7, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    boom.connect(bGain);
    bGain.connect(this.masterGain);
    boom.start(now);
    boom.stop(now + 0.32);

    // 3. Comic cartoon slide-whistle deflation fail
    const whistle = this.ctx.createOscillator();
    const wGain = this.ctx.createGain();
    whistle.type = "triangle";
    whistle.frequency.setValueAtTime(760, now + 0.08);
    whistle.frequency.exponentialRampToValueAtTime(190, now + 0.58);
    wGain.gain.setValueAtTime(0.001, now + 0.08);
    wGain.gain.linearRampToValueAtTime(0.22, now + 0.13);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    whistle.connect(wGain);
    wGain.connect(this.masterGain);
    whistle.start(now + 0.08);
    whistle.stop(now + 0.62);
  }

  public playCrusherSlam(distanceFactor = 1.0): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted || distanceFactor <= 0.05) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.25);
    gain.gain.setValueAtTime(0.45 * distanceFactor, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
    this.playWaterSplash(0.65 * distanceFactor);
  }

  public playGateClank(distanceFactor = 1.0): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted || distanceFactor <= 0.05) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.12);
    gain.gain.setValueAtTime(0.18 * distanceFactor, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playCheckpoint(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + i * 0.075);
      gain.gain.setValueAtTime(0.001, now + i * 0.075);
      gain.gain.linearRampToValueAtTime(0.24, now + i * 0.075 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.075 + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.3);
    });
  }

  public playCountdown(isGo: boolean): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isGo ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.35 : 0.18));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.38 : 0.2));
  }

  public playVictoryFanfare(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const melody = [
      { f: 523.25, t: 0, d: 0.15 },
      { f: 659.25, t: 0.14, d: 0.15 },
      { f: 783.99, t: 0.28, d: 0.15 },
      { f: 1046.5, t: 0.44, d: 0.45 },
      { f: 783.99, t: 0.62, d: 0.15 },
      { f: 1046.5, t: 0.78, d: 0.65 }
    ];
    for (const n of melody) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(n.f, now + n.t);
      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.linearRampToValueAtTime(0.28, now + n.t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    }
  }
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private ambientStarted = false;
  private ambientGain: GainNode | null = null;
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
   * Plays one of 6 hilarious synthesized comedic fart sounds,
   * pitch-tailored per bear seat so players can hear who ripped one!
   */
  public playFart(seatIndex: number, intensity = 1.0, forcedVariant?: number): number {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return 0;

    const now = this.ctx.currentTime;
    const idx = Math.max(0, Math.min(this.seatPitches.length - 1, seatIndex));
    if (now - this.lastFartAt[idx] < 0.14) return 0;
    this.lastFartAt[idx] = now;

    // Distinct vocal/toot character per bear (Black=deep, Blue=mid, Orange=raspy, Green=squeaky)
    const seatPitchMul = this.seatPitches[idx];
    const variant = forcedVariant ?? Math.floor(Math.random() * 6);

    const out = this.ctx.createGain();
    const vol = Math.min(0.62, 0.34 + intensity * 0.24);
    out.gain.setValueAtTime(0.001, now);
    out.connect(this.masterGain);

    // Core buzzing oscillator
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();

    let dur = 0.28;

    if (variant === 0) {
      // Classic Wet Brrraap
      dur = 0.34 + Math.random() * 0.16;
      osc.type = "sawtooth";
      sub.type = "triangle";
      osc.frequency.setValueAtTime(118 * seatPitchMul, now);
      osc.frequency.exponentialRampToValueAtTime(52 * seatPitchMul, now + dur);
      sub.frequency.setValueAtTime(60 * seatPitchMul, now);
      sub.frequency.exponentialRampToValueAtTime(34 * seatPitchMul, now + dur);

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(360 * seatPitchMul, now);
      filter.frequency.exponentialRampToValueAtTime(140 * seatPitchMul, now + dur);
      filter.Q.value = 3.2;

      lfo.frequency.setValueAtTime(28, now);
      lfo.frequency.linearRampToValueAtTime(15, now + dur);
      lfoGain.gain.value = 48;
    } else if (variant === 1) {
      // High Squeaky Toot!
      dur = 0.22 + Math.random() * 0.1;
      osc.type = "sawtooth";
      sub.type = "sine";
      osc.frequency.setValueAtTime(290 * seatPitchMul, now);
      osc.frequency.exponentialRampToValueAtTime(175 * seatPitchMul, now + dur * 0.6);
      osc.frequency.exponentialRampToValueAtTime(235 * seatPitchMul, now + dur);
      sub.frequency.setValueAtTime(140 * seatPitchMul, now);

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(680 * seatPitchMul, now);
      filter.Q.value = 5.5;

      lfo.frequency.setValueAtTime(42, now);
      lfoGain.gain.value = 26;
    } else if (variant === 2) {
      // Machine-Gun Pffft-Pffft-Pffft
      dur = 0.38;
      osc.type = "sawtooth";
      sub.type = "square";
      osc.frequency.setValueAtTime(95 * seatPitchMul, now);
      osc.frequency.linearRampToValueAtTime(68 * seatPitchMul, now + dur);
      sub.frequency.setValueAtTime(48 * seatPitchMul, now);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(520 * seatPitchMul, now);
      filter.Q.value = 4.5;

      lfo.frequency.setValueAtTime(35, now);
      lfoGain.gain.value = 65;
    } else if (variant === 3) {
      // Deep Bass Ripper
      dur = 0.44;
      osc.type = "sawtooth";
      sub.type = "sawtooth";
      osc.frequency.setValueAtTime(78 * seatPitchMul, now);
      osc.frequency.exponentialRampToValueAtTime(40 * seatPitchMul, now + dur);
      sub.frequency.setValueAtTime(54 * seatPitchMul, now);
      sub.frequency.exponentialRampToValueAtTime(28 * seatPitchMul, now + dur);

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(240 * seatPitchMul, now);
      filter.Q.value = 2.8;

      lfo.frequency.setValueAtTime(21, now);
      lfoGain.gain.value = 34;
    } else if (variant === 4) {
      // Bubbly Underwater Bloop-Fart
      dur = 0.35;
      osc.type = "triangle";
      sub.type = "sawtooth";
      osc.frequency.setValueAtTime(160 * seatPitchMul, now);
      osc.frequency.linearRampToValueAtTime(90 * seatPitchMul, now + dur);
      sub.frequency.setValueAtTime(82 * seatPitchMul, now);

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(480 * seatPitchMul, now);
      filter.frequency.linearRampToValueAtTime(210 * seatPitchMul, now + dur);
      filter.Q.value = 6.2;

      lfo.frequency.setValueAtTime(19, now);
      lfoGain.gain.value = 80;
    } else {
      // Short Cheeky Trumpet Poot
      dur = 0.19;
      osc.type = "sawtooth";
      sub.type = "triangle";
      osc.frequency.setValueAtTime(210 * seatPitchMul, now);
      osc.frequency.exponentialRampToValueAtTime(105 * seatPitchMul, now + dur);
      sub.frequency.setValueAtTime(105 * seatPitchMul, now);

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(520 * seatPitchMul, now);
      filter.Q.value = 4.0;

      lfo.frequency.setValueAtTime(32, now);
      lfoGain.gain.value = 35;
    }

    // Wet squelch noise layer
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(dur + 0.05);
    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.setValueAtTime(420 * seatPitchMul, now);
    noiseFilter.Q.value = 2.4;
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.value = 0.32;

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    lfoGain.connect(filter.frequency);

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.45;

    osc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(out);
    filter.connect(out);

    out.gain.linearRampToValueAtTime(vol, now + 0.025);
    out.gain.setValueAtTime(vol * 0.9, now + dur * 0.65);
    out.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.start(now);
    sub.start(now);
    lfo.start(now);
    noise.start(now);

    osc.stop(now + dur + 0.03);
    sub.stop(now + dur + 0.03);
    lfo.stop(now + dur + 0.03);
    noise.stop(now + dur + 0.03);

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

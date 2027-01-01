/** Original non-musical pneumatic sound effect; no audio downloads or external services. */
const profiles = [
  [122, 0.20, 0.72], [184, 0.17, 0.56], [96, 0.23, 0.90],
  [74, 0.24, 0.76], [143, 0.21, 0.84], [215, 0.15, 0.52]
] as const;

/** A series of irregular, noisy air-pressure pulses with a resonant rasp, not a pitched synth buzz. */
export function generateFartPCM(sampleRate: number, seatPitch: number, variant: number, continued: boolean, seed: number): Float32Array {
  const profile = profiles[Math.max(0, Math.min(5, Math.floor(Number.isFinite(variant) ? variant : 0)))];
  const duration = continued ? 0.27 : profile[1];
  const samples = new Float32Array(Math.ceil(sampleRate * duration));
  let randomState = (seed | 0) || 1;
  const noise = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) | 0;
    return ((randomState >>> 0) / 4294967296) * 2 - 1;
  };
  let phase = 0, wobble = 0, turbulence = 0, smoothed = 0, body = 0, counter = 0, irregular = 0;
  const smooth = (hz: number) => 1 - Math.exp(-2 * Math.PI * hz / sampleRate);
  const bodyA = smooth(410), airA = smooth(2600), slowA = smooth(95);
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate;
    const progress = t / duration;
    if (counter-- <= 0) {
      irregular = noise();
      counter = Math.max(1, Math.floor(sampleRate * (0.006 + 0.009 * Math.abs(noise()))));
    }
    wobble += (irregular - wobble) * slowA;
    const freq = profile[0] * seatPitch * (1.05 - 0.43 * progress) * (1 + 0.19 * wobble);
    phase += freq / sampleRate;
    phase -= Math.floor(phase);
    // Short turbulent puffs at each opening of a floppy membrane.
    const pulse = Math.pow(Math.max(0, Math.sin(phase * Math.PI)), 7);
    const flutter = 0.57 + 0.43 * Math.pow(Math.sin(2 * Math.PI * (28 + variant * 2.8) * t + wobble), 2);
    const white = noise();
    turbulence += airA * (white - turbulence);
    body += bodyA * ((pulse - 0.30) * (0.55 + 0.25 * wobble) - body);
    smoothed += slowA * (turbulence - smoothed);
    const hiss = turbulence - smoothed;
    const attack = Math.min(1, t / (continued ? 0.016 : 0.008));
    const tail = Math.min(1, (duration - t) / (continued ? 0.07 : 0.095));
    const release = Math.pow(Math.max(0, tail), 1.25);
    const raw = flutter * (body * 1.8 + hiss * (0.38 + pulse * profile[2]) + pulse * white * 0.29);
    samples[i] = Math.tanh(raw * 2.2) * attack * release * (continued ? 0.80 : 1);
  }
  // Short patches crossfade by envelope; prevent discontinuity on loop/release.
  if (samples.length) { samples[0] = 0; samples[samples.length - 1] = 0; }
  return samples;
}

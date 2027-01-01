export type FartStrength = "soft" | "fast" | "boost";
export const FART_CLIPS = {
  soft: ["soft-toot", "soft-bubble"],
  fast: ["fast-rasp", "fast-real"],
  boost: ["boost-real", "boost-rumble"]
} as const;
export const isFartStrength = (value: unknown): value is FartStrength =>
  value === "soft" || value === "fast" || value === "boost";
export function fartStrengthForSpeed(speed: number, boosting: boolean): FartStrength {
  return boosting ? "boost" : speed >= 7 ? "fast" : "soft";
}
export function fartPlaybackProfile(strength: FartStrength, variant: number, seatPitch: number) {
  const clip = FART_CLIPS[strength][Math.abs(variant) % 2];
  const rate = (strength === "boost" ? 0.95 : strength === "fast" ? 1.06 : 1.02)
    * (1 + (seatPitch - 1) * 0.30) * (0.96 + (variant % 6) * 0.016);
  const gain = strength === "soft" ? 0.43 : strength === "fast" ? 0.70 : 0.95;
  return { clip, rate, gain };
}

/** Project gravity onto the screen's horizontal axis, not the phone's natural portrait axis. */
export function screenTilt(beta: number | null, gamma: number | null, screenAngle = 0): number | null {
  if (beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma) || !Number.isFinite(screenAngle)) return null;
  const d = Math.PI / 180;
  const x = Math.sin(gamma * d) * Math.cos(beta * d);
  const y = -Math.sin(beta * d);
  const axis = x * Math.cos(screenAngle * d) + y * Math.sin(screenAngle * d);
  return Math.asin(Math.max(-1, Math.min(1, axis))) / d;
}

/** Digital steering keeps the existing multiplayer input protocol. Hysteresis prevents chatter. */
export function tiltDirection(current: number, center: number, previous: -1 | 0 | 1): -1 | 0 | 1 {
  if (!Number.isFinite(current) || !Number.isFinite(center)) return 0;
  const delta = current - center;
  if (delta >= 8 || (previous === 1 && delta > 4)) return 1;
  if (delta <= -8 || (previous === -1 && delta < -4)) return -1;
  return 0;
}

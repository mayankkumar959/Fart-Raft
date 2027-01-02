// A monotonic press counter survives packets that arrive after key release.
// It is sent on every state heartbeat; losing an edge packet cannot erase a tap.
export interface RemotePress {
  session: string;
  count: number;
  farting: boolean;
  updatedAt: number;
  pulseUntil: number;
}
export const TAP_PULSE_MS = 100;
export const INPUT_TIMEOUT_MS = 1200;
export const HOST_STALE_MS = 2000;

export function mergeRemotePress(previous: RemotePress | undefined, input: {
  inputSession?: string; pressCount?: number; farting: boolean
}, now: number, paused = false): RemotePress | null {
  if (typeof input.inputSession !== "string" || !input.inputSession || input.inputSession.length > 80 ||
      !Number.isSafeInteger(input.pressCount) || input.pressCount! < 0 || input.pressCount! > 1_000_000_000) return null;
  const same = previous?.session === input.inputSession;
  const count = input.pressCount!;
  if (same && count < previous!.count) return null;
  // A fresh session can legitimately contain a tap before its first heartbeat.
  const newPresses = Math.min(3, Math.max(0, count - (same ? previous!.count : 0)));
  let pulseUntil = same ? previous!.pulseUntil : 0;
  if (newPresses && !paused) pulseUntil = Math.min(now + TAP_PULSE_MS * 3, Math.max(now, pulseUntil) + TAP_PULSE_MS * newPresses);
  return {session:input.inputSession,count,farting:!paused && input.farting,updatedAt:now,pulseUntil:paused?0:pulseUntil};
}
export function remotePressActive(state: RemotePress | undefined, now: number): boolean {
  return Boolean(state && now-state.updatedAt<INPUT_TIMEOUT_MS && (state.farting || state.pulseUntil>now));
}
export function validRunId(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) > 0;
}
export function shouldAcceptRoomUpdate(current: {code:string;matchEpoch:number}|null, next: {code:string;matchEpoch:number}): boolean {
  return !current || (current.code === next.code && next.matchEpoch >= current.matchEpoch);
}
export function hostSyncPaused(lastSnapshotAt: number, now: number, signaled: boolean): boolean {
  return signaled || now-lastSnapshotAt > HOST_STALE_MS;
}

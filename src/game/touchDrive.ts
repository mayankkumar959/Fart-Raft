import type { GameMode, TouchDriveInput } from "./types";
export type DriveAction = "forward" | "backward" | "left" | "right" | "turnLeft" | "turnRight" | "thrust" | "boost" | "brake";
/** Preserve the discrete host protocol and combine independent touch/gyro controls. */
export function composeTouchInput(mode: GameMode, pressed: ReadonlySet<DriveAction>, gyro: -1 | 0 | 1 | null): TouchDriveInput {
  return {
    thrust: pressed.has("thrust") || (mode === "coop" && pressed.has("forward")),
    boost: pressed.has("boost"),
    brake: pressed.has("brake") || (mode === "coop" && pressed.has("backward")) ||
      (mode === "solo" && pressed.has("forward") && pressed.has("backward")),
    horizontal: mode === "solo" ? (gyro ?? (Number(pressed.has("right")) - Number(pressed.has("left")))) : 0,
    vertical: Number(pressed.has("forward")) - Number(pressed.has("backward")),
    turn: Math.sign(Number(pressed.has("turnLeft")) - Number(pressed.has("turnRight")) + (mode === "coop" ? -(gyro ?? 0) : 0))
  };
}

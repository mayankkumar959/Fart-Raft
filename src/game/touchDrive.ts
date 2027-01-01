import type { GameMode, TouchDriveInput } from "./types";
export type DriveAction = "forward" | "backward" | "left" | "right" | "turnLeft" | "turnRight" | "thrust" | "boost" | "brake";
/** Preserve the discrete host protocol and combine independent touch/gyro controls. */
export function composeTouchInput(mode: GameMode, pressed: ReadonlySet<DriveAction>, gyro: -1 | 0 | 1 | null): TouchDriveInput {
  if(mode==="coop")return {thrust:pressed.has("thrust"),boost:false,brake:false,horizontal:0,vertical:0,turn:0};
  return {
    thrust: pressed.has("thrust"),
    boost: pressed.has("boost"),
    brake: pressed.has("brake") || (pressed.has("forward") && pressed.has("backward")),
    horizontal: gyro ?? (Number(pressed.has("right")) - Number(pressed.has("left"))),
    vertical: Number(pressed.has("forward")) - Number(pressed.has("backward")),
    turn: Math.sign(Number(pressed.has("turnLeft")) - Number(pressed.has("turnRight")))
  };
}

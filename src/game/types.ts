export type GameMode = "solo" | "coop";
export type SoloControlScheme = "smart" | "chaos";

export interface TouchDriveInput {
  thrust: boolean;
  boost: boolean;
  brake: boolean;
  horizontal: number;
  vertical: number;
  turn: number;
}

export const NEUTRAL_TOUCH_INPUT: TouchDriveInput = {
  thrust: false, boost: false, brake: false, horizontal: 0, vertical: 0, turn: 0
};

export interface SeatDisplayState {
  seatIndex: number;
  name: string;
  isLocal: boolean;
  isHuman: boolean;
  farting: boolean;
  braking: boolean;
  speaking: boolean;
  pressure: number; // 0..1 gas meter
}

export interface GameHudState {
  elapsedMs: number;
  runActive: boolean;
  finished: boolean;
  checkpointIndex: number;
  totalCheckpoints: number;
  popsCount: number;
  speed: number;
  boostCharge: number;
  boosting: boolean;
  boostLocked: boolean;
  progressPercent: number;
  bannerText: string | null;
  bannerTone: "info" | "danger" | "success" | "countdown";
  seats: SeatDisplayState[];
}

export interface RunFinishSummary {
  levelId?: import("@/lib/courseIds").CourseId;
  timeMs: number;
  popsCount: number;
  mode: GameMode;
  teamNames: string[];
  playerCount: number;
}

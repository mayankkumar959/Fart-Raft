import type { RunAward, RunMedal } from "./features/awards";
import type { MutatorConfig } from "./features/catalog";
import type { GhostSample } from "./features/ghostAndRival";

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
  directionArrow?: string;
  directionLabel?: string;
}

export interface GameHudState {
  levelId: string;
  courseName: string;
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
  spicyTimer: number;
  syncComboCount: number;
  mutators: MutatorConfig;
  bannerText: string | null;
  bannerTone: "info" | "danger" | "success" | "countdown";
  seats: SeatDisplayState[];
  hostPaused?: boolean;
  fps?: number;
  graphicsQuality?: import("./smoothPlay").GraphicsQuality;
}

export interface RunFinishSummary {
  levelId: import("@/lib/courseIds").CourseId;
  courseName: string;
  mutators: MutatorConfig;
  timeMs: number;
  popsCount: number;
  mode: GameMode;
  teamNames: string[];
  playerCount: number;
  medal: RunMedal;
  awards: RunAward[];
  syncCombos: number;
  chilisGrabbed: number;
  ghostPath?: GhostSample[] | null;
}

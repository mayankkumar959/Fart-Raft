export type GameMode = "solo" | "coop";
export type SoloControlScheme = "smart" | "chaos";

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
  progressPercent: number;
  bannerText: string | null;
  bannerTone: "info" | "danger" | "success" | "countdown";
  seats: [SeatDisplayState, SeatDisplayState, SeatDisplayState, SeatDisplayState];
}

export interface RunFinishSummary {
  timeMs: number;
  popsCount: number;
  mode: GameMode;
  teamNames: string[];
  playerCount: number;
}

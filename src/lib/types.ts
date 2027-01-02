import type { CosmeticsConfig, MutatorConfig } from "@/game/features/catalog";
import type { GhostSample } from "@/game/features/ghostAndRival";
export const MIN_COOP_PLAYERS = 3;
export const SOLO_SEATS = 4;

export type BearColorKey = "black" | "blue" | "orange" | "green" | "purple" | "pink";

export interface BearSlotMeta {
  seatIndex: number;
  key: BearColorKey;
  label: string;
  bodyHex: string;
  accentHex: string;
  bellyHex: string;
  defaultName: string;
}

export const BEAR_SLOTS: BearSlotMeta[] = [
  {
    seatIndex: 0,
    key: "black",
    label: "Shadow Bear",
    bodyHex: "#2d2a29",
    accentHex: "#4a4543",
    bellyHex: "#5b524d",
    defaultName: "Chonky"
  },
  {
    seatIndex: 1,
    key: "blue",
    label: "Splash Bear",
    bodyHex: "#2c6e8f",
    accentHex: "#4793b8",
    bellyHex: "#7dbad6",
    defaultName: "Bubble"
  },
  {
    seatIndex: 2,
    key: "orange",
    label: "Klurge Bear",
    bodyHex: "#d98245",
    accentHex: "#f0a267",
    bellyHex: "#f7cfa6",
    defaultName: "Klurge"
  },
  {
    seatIndex: 3,
    key: "green",
    label: "Potato Frog",
    bodyHex: "#5aa832",
    accentHex: "#79c94b",
    bellyHex: "#b7e88b",
    defaultName: "Potato"
  },
  {
    seatIndex: 4,
    key: "purple",
    label: "Plum Bear",
    bodyHex: "#7957c8",
    accentHex: "#c0a8f4",
    bellyHex: "#e5d9ff",
    defaultName: "Plum"
  },
  {
    seatIndex: 5,
    key: "pink",
    label: "Peach Bear",
    bodyHex: "#d65487",
    accentHex: "#ff9fbc",
    bellyHex: "#ffd9e9",
    defaultName: "Peach"
  }
];

export const MAX_COOP_PLAYERS = BEAR_SLOTS.length;

export function isRaftSeat(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < MAX_COOP_PLAYERS;
}

export interface RoomPlayer {
  playerId: string;
  nickname: string;
  seatIndex: number;
  isReady: boolean;
  isHost: boolean;
  lastSeen?: string;
}

export interface RoomState {
  code: string;
  hostPlayerId: string;
  status: "lobby" | "playing" | "finished";
  matchEpoch: number;
  players: RoomPlayer[];
  dbConnected: boolean;
  mutators: MutatorConfig;
  cosmetics: CosmeticsConfig;
}

export interface SignalMessage {
  id: number;
  roomCode: string;
  fromPlayerId: string;
  toPlayerId: string;
  signalType: "offer" | "answer" | "ice";
  payload: unknown;
  createdAt: string;
}

export interface LeaderboardEntry {
  id: number;
  roomCode: string | null;
  mode: "solo" | "coop";
  teamNames: string[];
  timeMs: number;
  popsCount: number;
  playerCount: number;
  createdAt: string;
  rulesKey?: string;
  ghostPath?: GhostSample[] | null;
}

export function formatRunTime(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(clamped / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const centis = Math.floor((clamped % 1000) / 10);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(centis).padStart(2, "0")}`;
}

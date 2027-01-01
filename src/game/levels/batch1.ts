import { BUMPER_BAY_LEVEL } from "./bumperBay";
import { TIDAL_LOCKS_LEVEL } from "./tidalLocks";
import type { CourseLevelDefinition } from "./types";

export { buildTidalLocksLayout, TIDAL_LOCKS_BLUEPRINT, TIDAL_LOCKS_CURRENT_ZONES, TIDAL_LOCKS_LEVEL } from "./tidalLocks";
export { buildBumperBayLayout, BUMPER_BAY_BLUEPRINT, BUMPER_BAY_FLOATING_BUMPERS, BUMPER_BAY_LEVEL } from "./bumperBay";
export { compileCourseLayout } from "./courseBuilder";
export type * from "./types";

export const BATCH_1_LEVELS: readonly CourseLevelDefinition[] = [
  TIDAL_LOCKS_LEVEL,
  BUMPER_BAY_LEVEL
];

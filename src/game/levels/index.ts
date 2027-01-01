import { BATCH_1_LEVELS } from "./batch1";
import { BATCH_2_LEVELS } from "./batch2";
import { BATCH_3_LEVELS } from "./batch3";
import type { CourseLevelDefinition } from "./types";

export * from "./types";
export { compileCourseLayout } from "./courseBuilder";
export * from "./batch1";
export * from "./batch2";
export * from "./batch3";
export {
  applyLevelVisualTheme,
  createLevelUpgradeRuntime,
  prepareLayoutForUpgrades,
  type LevelUpgradeRuntime,
  type UpgradePhysicsState,
  type UpgradeStepResult
} from "./upgrades/optionalUpgrades";

/** All 8 new campaign courses in progression order (original Course 0 remains untouched in TrackData.ts). */
export const ALL_NEW_LEVELS: readonly CourseLevelDefinition[] = [
  ...BATCH_1_LEVELS,
  ...BATCH_2_LEVELS,
  ...BATCH_3_LEVELS
];

export const LEVELS_BY_ID: Readonly<Record<string, CourseLevelDefinition>> = Object.fromEntries(
  ALL_NEW_LEVELS.map((level) => [level.levelId, level])
);

export function getCourseLevelById(levelId: string): CourseLevelDefinition | undefined {
  return LEVELS_BY_ID[levelId];
}

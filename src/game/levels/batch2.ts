import { PISTON_PASS_LEVEL } from "./pistonPass";
import { TWIN_FORKS_LEVEL } from "./twinForks";
import { WHIRLPOOL_BEND_LEVEL } from "./whirlpoolBend";
import type { CourseLevelDefinition } from "./types";

export { buildTwinForksLayout, TWIN_FORKS_BLUEPRINT, TWIN_FORKS_LEVEL, TWIN_FORKS_SPLIT_BRANCHES } from "./twinForks";
export { buildWhirlpoolBendLayout, WHIRLPOOL_BEND_BLUEPRINT, WHIRLPOOL_BEND_LEVEL, WHIRLPOOL_BEND_ZONES } from "./whirlpoolBend";
export { buildPistonPassLayout, PISTON_PASS_BLUEPRINT, PISTON_PASS_LEVEL } from "./pistonPass";

export const BATCH_2_LEVELS: readonly CourseLevelDefinition[] = [
  TWIN_FORKS_LEVEL,
  WHIRLPOOL_BEND_LEVEL,
  PISTON_PASS_LEVEL
];

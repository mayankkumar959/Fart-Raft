import { DRIFTWOOD_RUN_LEVEL } from "./driftwoodRun";
import { FOGLIGHT_CREEK_LEVEL } from "./foglightCreek";
import { THE_GAUNTLET_LEVEL } from "./theGauntlet";
import type { CourseLevelDefinition } from "./types";

export { buildDriftwoodRunLayout, DRIFTWOOD_RUN_BLUEPRINT, DRIFTWOOD_RUN_LEVEL, DRIFTWOOD_RUN_LOGS } from "./driftwoodRun";
export {
  buildFoglightCreekLayout,
  FOGLIGHT_CREEK_BLUEPRINT,
  FOGLIGHT_CREEK_BUOYS,
  FOGLIGHT_CREEK_FOG_ZONES,
  FOGLIGHT_CREEK_LEVEL
} from "./foglightCreek";
export { buildTheGauntletLayout, THE_GAUNTLET_BLUEPRINT, THE_GAUNTLET_LEVEL } from "./theGauntlet";

export const BATCH_3_LEVELS: readonly CourseLevelDefinition[] = [
  DRIFTWOOD_RUN_LEVEL,
  FOGLIGHT_CREEK_LEVEL,
  THE_GAUNTLET_LEVEL
];

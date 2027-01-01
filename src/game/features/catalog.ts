import { buildCourseLayout, type CourseLayout, type TrackSample } from "../TrackData";
import { ALL_NEW_LEVELS, getCourseLevelById } from "../levels/index";
import type { CourseLevelDefinition, CourseVisualTheme, LevelOptionalUpgrades } from "../levels/types";

export const ORIGINAL_COURSE_ID = "original";

export type BearHatId = "none" | "crown" | "propeller" | "shades" | "party" | "halo";
export type RaftSkinId = "classic" | "flamingo" | "duck" | "gold";
export type FartTrailId = "classic" | "spicy" | "rainbow" | "bubblegum" | "cosmic";
export type CalloutId = "brake" | "left" | "right" | "sorry";

export interface CosmeticsConfig {
  hat: BearHatId;
  raftSkin: RaftSkinId;
  fartTrail: FartTrailId;
}

export const DEFAULT_COSMETICS: CosmeticsConfig = {
  hat: "none",
  raftSkin: "classic",
  fartTrail: "classic"
};

export interface MutatorConfig {
  slipperyIce: boolean;
  ironman: boolean;
  noBrake: boolean;
  reverseCourse: boolean;
  rivalRaft: boolean;
  spicyPickups: boolean;
  syncCombo: boolean;
  courseUpgrades: boolean;
}

export const DEFAULT_MUTATORS: MutatorConfig = {
  slipperyIce: false,
  ironman: false,
  noBrake: false,
  reverseCourse: false,
  rivalRaft: false,
  spicyPickups: true,
  syncCombo: true,
  courseUpgrades: true
};

export function sanitizeMutators(raw: unknown): MutatorConfig {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_MUTATORS };
  const r = raw as Record<string, unknown>;
  return {
    slipperyIce: r.slipperyIce === true,
    ironman: r.ironman === true,
    noBrake: r.noBrake === true,
    reverseCourse: r.reverseCourse === true,
    rivalRaft: r.rivalRaft === true,
    spicyPickups: r.spicyPickups === undefined ? true : r.spicyPickups === true,
    syncCombo: r.syncCombo === undefined ? true : r.syncCombo === true,
    courseUpgrades: r.courseUpgrades === undefined ? true : r.courseUpgrades === true
  };
}

export interface CalloutOption {
  id: CalloutId;
  label: string;
  bubbleText: string;
  bgHex: string;
  keyHint: string;
}

export const CALLOUT_OPTIONS: readonly CalloutOption[] = [
  { id: "brake", label: "STOP!", bubbleText: "STOP PUSHING!", bgHex: "#e11d48", keyHint: "1" },
  { id: "left", label: "LEFT!", bubbleText: "<- LEFT!", bgHex: "#0284c7", keyHint: "2" },
  { id: "right", label: "RIGHT!", bubbleText: "RIGHT! ->", bgHex: "#7c3aed", keyHint: "3" },
  { id: "sorry", label: "SORRY!", bubbleText: "MY BAD!", bgHex: "#d97706", keyHint: "4" }
];

export interface CourseCatalogEntry {
  levelId: string;
  order: number;
  name: string;
  difficulty: string;
  lobbyDescription: string;
  goldParMs: number;
  silverParMs: number;
  bronzeParMs: number;
  hasOptionalUpgrades: boolean;
  visualTheme?: CourseVisualTheme;
  optionalUpgrades?: LevelOptionalUpgrades;
  buildBaseLayout: () => CourseLayout;
}

const PAR_TIMES_MS: Record<string, { gold: number; silver: number; bronze: number }> = {
  original: { gold: 55000, silver: 80000, bronze: 120000 },
  "tidal-locks": { gold: 48000, silver: 72000, bronze: 110000 },
  "bumper-bay": { gold: 48000, silver: 70000, bronze: 108000 },
  "twin-forks": { gold: 52000, silver: 76000, bronze: 115000 },
  "whirlpool-bend": { gold: 54000, silver: 78000, bronze: 118000 },
  "piston-pass": { gold: 54000, silver: 80000, bronze: 120000 },
  "driftwood-run": { gold: 56000, silver: 82000, bronze: 125000 },
  "foglight-creek": { gold: 56000, silver: 84000, bronze: 126000 },
  "the-gauntlet": { gold: 68000, silver: 96000, bronze: 145000 }
};

function toCatalogEntry(def: CourseLevelDefinition): CourseCatalogEntry {
  const pars = PAR_TIMES_MS[def.levelId] ?? { gold: 55000, silver: 80000, bronze: 120000 };
  const hasUps = Boolean(
    def.optionalUpgrades &&
      (def.optionalUpgrades.currentZones?.length ||
        def.optionalUpgrades.floatingBumpers?.length ||
        def.optionalUpgrades.whirlpools?.length ||
        def.optionalUpgrades.floatingLogs?.length ||
        def.optionalUpgrades.fogZones?.length ||
        def.optionalUpgrades.illuminatedBuoys?.length)
  );
  return {
    levelId: def.levelId,
    order: def.order,
    name: def.name,
    difficulty: def.difficulty,
    lobbyDescription: def.lobbyDescription,
    goldParMs: pars.gold,
    silverParMs: pars.silver,
    bronzeParMs: pars.bronze,
    hasOptionalUpgrades: hasUps,
    visualTheme: def.visualTheme,
    optionalUpgrades: def.optionalUpgrades,
    buildBaseLayout: def.buildLayout
  };
}

export const COURSE_CATALOG: readonly CourseCatalogEntry[] = [
  {
    levelId: ORIGINAL_COURSE_ID,
    order: 0,
    name: "Classic Rapids",
    difficulty: "Classic Mix",
    lobbyDescription:
      "The original 5-zone chaos river with spiked canals, hairpin bends, twin gates, overhead crushers, and floating mines.",
    goldParMs: PAR_TIMES_MS.original.gold,
    silverParMs: PAR_TIMES_MS.original.silver,
    bronzeParMs: PAR_TIMES_MS.original.bronze,
    hasOptionalUpgrades: false,
    buildBaseLayout: buildCourseLayout
  },
  ...ALL_NEW_LEVELS.map(toCatalogEntry)
];

export function isValidCourseId(levelId: unknown): levelId is string {
  return typeof levelId === "string" && COURSE_CATALOG.some((c) => c.levelId === levelId);
}

export function getCourseCatalogEntry(levelId?: string | null): CourseCatalogEntry {
  if (levelId) {
    const found = COURSE_CATALOG.find((c) => c.levelId === levelId);
    if (found) return found;
  }
  return COURSE_CATALOG[0];
}

export function getNewLevelDefinition(levelId?: string | null): CourseLevelDefinition | undefined {
  if (!levelId || levelId === ORIGINAL_COURSE_ID) return undefined;
  return getCourseLevelById(levelId);
}

/**
 * Reverses any CourseLayout cleanly for the "Reverse Mode" Chaos Mutator!
 * Flips sample order, negates forward tangents & right normals, swaps START and FINISH
 * archways, and rebuilds monotonic checkpoints starting from the Victory Lagoon.
 */
export function reverseCourseLayout(layout: CourseLayout): CourseLayout {
  const n = layout.samples.length;
  const totalLength = layout.totalLength;

  const samples: TrackSample[] = [];
  for (let i = 0; i < n; i++) {
    const orig = layout.samples[n - 1 - i];
    const tx = -orig.tx;
    const tz = -orig.tz;
    const nx = -tz;
    const nz = tx;
    samples.push({
      index: i,
      x: orig.x,
      z: orig.z,
      tx,
      tz,
      nx,
      nz,
      halfWidth: orig.halfWidth,
      dist: Math.max(0, totalLength - orig.dist),
      hasSpikes: orig.hasSpikes
    });
  }

  const startLineIndex = n - 1 - layout.finishLineIndex;
  const finishLineIndex = n - 1 - layout.startLineIndex;

  // Map existing middle checkpoints in reverse order, with Start Spawn placed calmly in the new Start Lagoon
  const spawnIdx = Math.max(2, Math.min(startLineIndex - 5, Math.floor(startLineIndex * 0.5)));
  const spawnSample = samples[spawnIdx];
  const reversedMidCps = layout.checkpoints
    .slice(1)
    .map((cp) => {
      const idx = n - 1 - cp.sampleIndex;
      const s = samples[idx];
      return {
        label: cp.label,
        sampleIndex: idx,
        x: s.x,
        z: s.z,
        tx: s.tx,
        tz: s.tz,
        nx: s.nx,
        nz: s.nz,
        halfWidth: s.halfWidth
      };
    })
    .filter((cp) => cp.sampleIndex > startLineIndex + 6 && cp.sampleIndex < finishLineIndex - 6)
    .sort((a, b) => a.sampleIndex - b.sampleIndex);

  const checkpoints = [
    {
      id: 0,
      label: "Reverse Start",
      sampleIndex: spawnSample.index,
      x: spawnSample.x,
      z: spawnSample.z,
      tx: spawnSample.tx,
      tz: spawnSample.tz,
      nx: spawnSample.nx,
      nz: spawnSample.nz,
      halfWidth: spawnSample.halfWidth
    },
    ...reversedMidCps.map((cp, i) => ({ ...cp, id: i + 1 }))
  ];

  const doubleGates = layout.doubleGates.map((g, id) => {
    const idx = n - 1 - g.sampleIndex;
    const s = samples[idx];
    return {
      ...g,
      id,
      sampleIndex: idx,
      tx: s.tx,
      tz: s.tz,
      nx: s.nx,
      nz: s.nz
    };
  });

  const crushers = layout.crushers.map((c, id) => {
    const idx = n - 1 - c.sampleIndex;
    const s = samples[idx];
    return {
      ...c,
      id,
      sampleIndex: idx,
      tx: s.tx,
      tz: s.tz,
      nx: s.nx,
      nz: s.nz
    };
  });

  const mines = layout.mines.map((m, id) => {
    const idx = n - 1 - m.sampleIndex;
    const s = samples[idx];
    return {
      ...m,
      id,
      sampleIndex: idx,
      nx: s.nx,
      nz: s.nz
    };
  });

  return {
    samples,
    totalLength,
    startLineIndex,
    finishLineIndex,
    checkpoints,
    doubleGates,
    crushers,
    mines,
    boulders: layout.boulders
  };
}

// Keep all legacy course scores in the classic bucket; rule combinations never mix.
export const CLASSIC_MUTATORS: MutatorConfig = { ...DEFAULT_MUTATORS, spicyPickups: false, syncCombo: false };
export function rulesKey(raw: unknown): string {
  const m = sanitizeMutators(raw ?? CLASSIC_MUTATORS);
  const bits = [m.slipperyIce, m.ironman, m.noBrake, m.reverseCourse, m.rivalRaft, m.spicyPickups, !m.courseUpgrades, m.syncCombo];
  const mask = bits.reduce((n, v, i) => n + (v ? 2 ** i : 0), 0);
  return mask === 0 ? "classic" : "v1-" + mask.toString(16);
}
// Fixed-seat co-op times are not comparable with old rotating-raft scores, or
// a different crew size. Keep every existing leaderboard row intact.
export function fixedCoopRulesKey(raw:unknown,count:number):string{
  const n=Number.isFinite(count)?Math.max(3,Math.min(6,Math.trunc(count))):3;
  return "c2-"+n+"-"+rulesKey({...sanitizeMutators(raw??CLASSIC_MUTATORS),noBrake:false});
}
export function validRulesKey(key: string): boolean {
  return /^(?:c2-[3-6]-)?(?:classic|v1-[1-9a-f][0-9a-f]?)$/.test(key);
}
export function sanitizeCosmetics(raw: unknown): CosmeticsConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    hat: (["none","crown","propeller","shades","party","halo"] as const).find(x => x === r.hat) ?? "none",
    raftSkin: (["classic","flamingo","duck","gold"] as const).find(x => x === r.raftSkin) ?? "classic",
    fartTrail: (["classic","spicy","rainbow","bubblegum","cosmic"] as const).find(x => x === r.fartTrail) ?? "classic"
  };
}

export function mutatorsForRulesKey(key: string): MutatorConfig {
  if (!validRulesKey(key)) return {...CLASSIC_MUTATORS};
  const raw=key.replace(/^c2-[3-6]-/,"");
  if(raw==="classic")return {...CLASSIC_MUTATORS};
  const mask = Number.parseInt(raw.slice(3), 16);
  return {slipperyIce: !!(mask&1), ironman: !!(mask&2), noBrake: !!(mask&4), reverseCourse: !!(mask&8),
    rivalRaft: !!(mask&16), spicyPickups: !!(mask&32), courseUpgrades: !(mask&64), syncCombo: !!(mask&128)};
}

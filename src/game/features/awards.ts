import { getCourseCatalogEntry } from "./catalog";

export type MedalTier = "gold" | "silver" | "bronze" | "finished";

export interface RunMedal {
  stars: 1 | 2 | 3;
  tier: MedalTier;
  label: string;
  zeroPopBonus: boolean;
}

export interface RunAward {
  id: string;
  title: string;
  winnerName: string;
  statText: string;
  tone: "amber" | "sky" | "rose" | "lime" | "orange";
}

export interface SeatTelemetry {
  seatIndex: number;
  name: string;
  isHuman: boolean;
  fartSeconds: number;
  brakeSeconds: number;
  blameScore: number;
  syncTriggers: number;
  chilisGrabbed: number;
}

export function computeRunMedal(levelId: string, timeMs: number, popsCount: number): RunMedal {
  const course = getCourseCatalogEntry(levelId);
  const zeroPopBonus = popsCount === 0;
  // Zero pops gives a generous 10% grace cushion toward Gold/Silver!
  const effectiveTime = zeroPopBonus ? timeMs * 0.9 : timeMs;

  if (effectiveTime <= course.goldParMs && popsCount <= 1) {
    return { stars: 3, tier: "gold", label: "GOLD TOOTERS", zeroPopBonus };
  }
  if (effectiveTime <= course.silverParMs) {
    return { stars: 2, tier: "silver", label: "SILVER CREW", zeroPopBonus };
  }
  if (effectiveTime <= course.bronzeParMs) {
    return { stars: 1, tier: "bronze", label: "BRONZE FLOATERS", zeroPopBonus };
  }
  return { stars: 1, tier: "finished", label: "SURVIVORS", zeroPopBonus };
}

/**
 * Generates hilarious Post-Run Comedy Awards ("Blame Tracker") from live run telemetry!
 */
export function computeComedyAwards(
  seats: SeatTelemetry[],
  popsCount: number,
  totalSyncCombos: number,
  totalChilis: number
): RunAward[] {
  const active = seats.filter((s) => s.isHuman);
  if (active.length === 0) return [];

  const awards: RunAward[] = [];

  // 1. Gas Tank — most time spent blasting thrust
  const gasKing = [...active].sort((a, b) => b.fartSeconds - a.fartSeconds)[0];
  if (gasKing && gasKing.fartSeconds > 0.5) {
    awards.push({
      id: "gas-tank",
      title: "Gas Tank",
      winnerName: gasKing.name,
      statText: `${gasKing.fartSeconds.toFixed(1)}s of pure thrust`,
      tone: "lime"
    });
  }

  // 2. Suspect #1 (Blame Tracker!) — fired thrust right before pops!
  if (popsCount > 0) {
    const suspect = [...active].sort((a, b) => b.blameScore - a.blameScore)[0];
    if (suspect && suspect.blameScore > 0) {
      awards.push({
        id: "suspect-1",
        title: "Suspect #1",
        winnerName: suspect.name,
        statText: `Fired right before ${suspect.blameScore} pop${suspect.blameScore > 1 ? "s" : ""}`,
        tone: "rose"
      });
    }
  } else {
    // Clean zero-pop run badge!
    awards.push({
      id: "untouchable",
      title: "Zero-Pop Legends",
      winnerName: active.length > 1 ? "Whole Squad" : active[0].name,
      statText: "Not a single spike grazed!",
      tone: "amber"
    });
  }

  // 3. Brake Hero — saved the raft most often
  const brakeHero = [...active].sort((a, b) => b.brakeSeconds - a.brakeSeconds)[0];
  if (brakeHero && brakeHero.brakeSeconds > 0.4) {
    awards.push({
      id: "brake-hero",
      title: "Brake Hero",
      winnerName: brakeHero.name,
      statText: `${brakeHero.brakeSeconds.toFixed(1)}s clutching brakes`,
      tone: "sky"
    });
  }

  // 4. Sync Master / Spice Lord
  if (totalSyncCombos > 0) {
    const syncStar = [...active].sort((a, b) => b.syncTriggers - a.syncTriggers)[0];
    awards.push({
      id: "sync-master",
      title: "Sync Master",
      winnerName: syncStar?.name ?? active[0].name,
      statText: `${totalSyncCombos} squad sync boost${totalSyncCombos > 1 ? "s" : ""}`,
      tone: "amber"
    });
  } else if (totalChilis > 0) {
    awards.push({
      id: "spice-lord",
      title: "Spice Lord",
      winnerName: active.length > 1 ? "Squad" : active[0].name,
      statText: `${totalChilis} spicy chili turbo${totalChilis > 1 ? "s" : ""}`,
      tone: "orange"
    });
  }

  return awards.slice(0, 3);
}

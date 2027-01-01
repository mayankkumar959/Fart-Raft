"use client";

import { useEffect, useState, useRef } from "react";
import { Trophy, Database, RefreshCw, Flame, Users, User } from "lucide-react";
import type { CourseId } from "@/lib/courseIds";
import { fixedCoopRulesKey, mutatorsForRulesKey } from "@/game/features/catalog";
import { courseDetails } from "@/game/levels/catalog";
import { formatRunTime, type LeaderboardEntry } from "@/lib/types";

interface LeaderboardPanelProps {
  refreshTrigger?: number;
  courseId?: CourseId;
  ruleKey?: string;
  chooseCrew?: boolean;
}

export function LeaderboardPanel({ refreshTrigger = 0, courseId = "original", ruleKey = "classic", chooseCrew=false }: LeaderboardPanelProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [dbConnected, setDbConnected] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  const [sort, setSort] = useState<"time" | "pops">("time");
  const [crewCount,setCrewCount]=useState(0);
  const effectiveRule=chooseCrew&&crewCount>=3?fixedCoopRulesKey(mutatorsForRulesKey(ruleKey),crewCount):ruleKey;
  const requestId = useRef(0);
  const load = async () => {
    const current = ++requestId.current;
    setLoading(true);
    try {
      const res = await fetch(`/api/leaderboard?level=${courseId}&sort=${sort}&rules=${effectiveRule}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (current !== requestId.current) return;
        setEntries(data.entries ?? []);
        setDbConnected(Boolean(data.dbConnected));
      }
    } catch {
      // Ignore transient errors
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    setEntries([]);
    void load();
    return () => { requestId.current++; };
  }, [refreshTrigger, courseId, sort, effectiveRule]);

  return (
    <div className="bg-slate-900/90 backdrop-blur-md border-2 border-slate-700/80 rounded-3xl p-4 text-white cartoon-card flex flex-col max-h-[520px]">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-amber-400/20 text-amber-300">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-lg leading-tight">Speedrun Leaderboard</h3>
            <p className="text-xs text-slate-400 flex items-center gap-1">
              <Database className="w-3 h-3" />
              {dbConnected ? "Neon Postgres Live" : "Local Demo Mode"}
            </p>
          </div>
        </div>
        <button
          onClick={() => void load()}
          className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
          title="Refresh leaderboard"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="mb-3">
        <p className="mb-2 text-sm font-semibold text-sky-200">{courseDetails(courseId).name} · {effectiveRule.startsWith("c2-") ? effectiveRule.split("-")[1]+"-player fixed crew" : ruleKey === "classic" ? "Classic rules" : "Selected chaos rules"}</p>
        {chooseCrew && <label className="block text-xs text-slate-200 mb-2">Leaderboard <select value={crewCount} onChange={e=>setCrewCount(Number(e.target.value))} className="ml-2 rounded-lg bg-slate-800 px-2 py-1">{[0,3,4,5,6].map(n=><option key={n} value={n}>{n===0?"Solo / legacy":n+"-player fixed crew"}</option>)}</select></label>}
        <div className="flex gap-2">
          {(["time", "pops"] as const).map(value => <button key={value} type="button" aria-pressed={sort === value}
            onClick={() => setSort(value)} className={`rounded-xl px-3 py-2 text-xs font-bold ${sort === value ? "bg-lime-300 text-slate-950" : "bg-slate-800 text-white"}`}>
            {value === "time" ? "Fastest time" : "Fewest pops"}
          </button>)}
        </div>
      </div>
      <div className="overflow-y-auto space-y-2 pr-1 flex-1">
        {loading && entries.length === 0 ? (
          <div className="text-center text-slate-400 py-8 text-sm">Loading fastest tooters...</div>
        ) : entries.length === 0 ? (
          <div className="text-center text-slate-400 py-8 text-sm">No runs yet. Be the first squad to finish!</div>
        ) : (
          entries.map((entry, idx) => {
            const rankBadge =
              idx === 0
                ? "bg-amber-400 text-slate-950"
                : idx === 1
                  ? "bg-slate-300 text-slate-950"
                  : idx === 2
                    ? "bg-orange-400 text-slate-950"
                    : "bg-slate-800 text-slate-300";
            return (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-2 bg-slate-800/75 border border-slate-700/60 rounded-2xl px-3 py-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-7 h-7 rounded-xl font-bold text-xs flex items-center justify-center shrink-0 ${rankBadge}`}>
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate text-white">
                      {entry.teamNames.join(", ")}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1 uppercase font-semibold text-sky-300">
                        {entry.mode === "coop" ? <Users className="w-3 h-3" /> : <User className="w-3 h-3" />}
                        {entry.mode}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-rose-300">
                        <Flame className="w-3 h-3" /> {entry.popsCount} pops
                      </span>
                    </div>
                  </div>
                </div>
                <div className="font-mono font-bold text-sm text-lime-300 shrink-0 bg-slate-950/60 px-2.5 py-1 rounded-xl">
                  {formatRunTime(entry.timeMs)}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

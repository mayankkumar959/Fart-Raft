"use client";

import { Trophy, RotateCcw, Home, Flame, CheckCircle2 } from "lucide-react";
import { formatRunTime } from "@/lib/types";
import type { RunFinishSummary } from "@/game/types";

interface VictoryModalProps {
  summary: RunFinishSummary;
  savedToLeaderboard: boolean;
  onPlayAgain?: () => void;
  onBackToLobby: () => void;
}

export function VictoryModal({
  summary,
  savedToLeaderboard,
  onPlayAgain,
  onBackToLobby
}: VictoryModalProps) {
  return (
    <div className="game-safe-area fixed inset-0 z-40 flex justify-center overflow-y-auto bg-slate-950/70">
      <div className="my-auto w-full max-w-md bg-white border-4 border-slate-900 rounded-[2rem] p-4 sm:p-6 text-center cartoon-card">
        <div className="w-16 h-16 mx-auto rounded-3xl bg-amber-400 border-[3px] border-slate-900 flex items-center justify-center mb-3 motion-safe:animate-bounce">
          <Trophy className="w-9 h-9 text-slate-950" />
        </div>

        <h2 className="text-3xl font-extrabold text-slate-900">COURSE CLEARED!</h2>
        <p className="text-sm text-slate-600 font-semibold mt-1">
          {summary.teamNames.join(" • ")}
        </p>

        <div className="grid grid-cols-2 gap-3 my-5">
          <div className="bg-slate-900 text-white rounded-2xl p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Final Time</div>
            <div className="font-mono text-2xl font-extrabold text-lime-300 mt-0.5">
              {formatRunTime(summary.timeMs)}
            </div>
          </div>
          <div className="bg-rose-50 border-2 border-rose-200 rounded-2xl p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-rose-500 font-bold">Raft Pops</div>
            <div className="text-2xl font-extrabold text-rose-600 mt-0.5 flex items-center justify-center gap-1">
              <Flame className="w-5 h-5" /> {summary.popsCount}
            </div>
          </div>
        </div>

        {savedToLeaderboard && (
          <div className="mb-5 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
            <CheckCircle2 className="w-4 h-4" /> Run saved to Leaderboard!
          </div>
        )}

        {!onPlayAgain && <p className="mb-3 text-sm text-slate-600">Waiting for the host to start another run.</p>}
        <div className={`grid gap-3 ${onPlayAgain ? "grid-cols-2" : "grid-cols-1"}`}>
          {onPlayAgain && (
            <button
              onClick={onPlayAgain}
              className="cartoon-btn py-3.5 rounded-2xl bg-lime-400 hover:bg-lime-300 border-2 border-slate-900 font-extrabold text-slate-950 flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" /> PLAY AGAIN
            </button>
          )}
          <button
            onClick={onBackToLobby}
            className="cartoon-btn py-3.5 rounded-2xl bg-sky-400 hover:bg-sky-300 border-2 border-slate-900 font-extrabold text-slate-950 flex items-center justify-center gap-1.5"
          >
            <Home className="w-4 h-4" /> LOBBY
          </button>
        </div>
      </div>
    </div>
  );
}

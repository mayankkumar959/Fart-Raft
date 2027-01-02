"use client";

import { rulesKey, fixedCoopRulesKey } from "@/game/features/catalog";
import { useState } from "react";
import { Trophy, RotateCcw, Home, Flame, CheckCircle2, Star, Share2, Check, Award } from "lucide-react";
import { formatRunTime } from "@/lib/types";
import type { RunFinishSummary } from "@/game/types";

interface VictoryModalProps {
  summary: RunFinishSummary;
  savedToLeaderboard: boolean;
  saveError?: string | null;
  onPlayAgain?: () => void;
  onBackToLobby: () => void;
}

function downloadChallengeCard(summary: RunFinishSummary): void {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 640;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Sunny gradient card background
  const grad = ctx.createLinearGradient(0, 0, 1080, 640);
  grad.addColorStop(0, "#0ea5e9");
  grad.addColorStop(1, "#0f172a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 640);

  // Inner white poster card
  ctx.beginPath();
  ctx.roundRect(42, 42, 996, 556, 36);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#0f172a";
  ctx.stroke();

  // Header
  ctx.fillStyle = "#0f172a";
  ctx.font = "900 54px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("FART RAFT — CHALLENGE CARD", 540, 122);

  ctx.fillStyle = "#0284c7";
  ctx.font = "800 34px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${summary.courseName.toUpperCase()}  •  ${summary.medal.label}`, 540, 174);

  // Stars
  const starsText = "★".repeat(summary.medal.stars) + "☆".repeat(3 - summary.medal.stars);
  ctx.fillStyle = "#f59e0b";
  ctx.font = "900 52px system-ui, sans-serif";
  ctx.fillText(starsText, 540, 236);

  // Time & Pops boxes
  ctx.beginPath();
  ctx.roundRect(110, 266, 410, 130, 24);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.fillStyle = "#94a3b8";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillText("FINAL TIME", 315, 306);
  ctx.fillStyle = "#bef264";
  ctx.font = "900 56px ui-monospace, monospace";
  ctx.fillText(formatRunTime(summary.timeMs), 315, 368);

  ctx.beginPath();
  ctx.roundRect(560, 266, 410, 130, 24);
  ctx.fillStyle = "#fff1f2";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#fecdd3";
  ctx.stroke();
  ctx.fillStyle = "#e11d48";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillText("RAFT POPS", 765, 306);
  ctx.font = "900 56px system-ui, sans-serif";
  ctx.fillText(String(summary.popsCount), 765, 368);

  // Crew & Comedy Awards
  ctx.fillStyle = "#334155";
  ctx.font = "800 28px system-ui, sans-serif";
  ctx.fillText(`Crew: ${summary.teamNames.join(" • ")}`, 540, 446);

  if (summary.awards.length > 0) {
    const line = summary.awards.map((a) => `${a.title}: ${a.winnerName}`).join("   |   ");
    ctx.fillStyle = "#475569";
    ctx.font = "700 22px system-ui, sans-serif";
    ctx.fillText(line.slice(0, 78), 540, 492);
  }

  ctx.fillStyle = "#0284c7";
  ctx.font = "800 24px system-ui, sans-serif";
  ctx.fillText("Can your squad beat our time?", 540, 554);

  const link = document.createElement("a");
  link.download = `fart-raft-${summary.levelId}-${formatRunTime(summary.timeMs).replace(":", "-")}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export function VictoryModal({
  summary,
  savedToLeaderboard,
  saveError,
  onPlayAgain,
  onBackToLobby
}: VictoryModalProps) {
  const [shared, setShared] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const handleShareChallenge = async () => {
    downloadChallengeCard(summary);
    setDownloaded(true);
    const shareText = `We cleared ${summary.courseName} in ${formatRunTime(summary.timeMs)} (${summary.popsCount} pops, ${summary.medal.stars}/3 stars) on Fart Raft! Beat our score: ${window.location.origin}/?level=${summary.levelId}&rules=${summary.mode==="coop"?fixedCoopRulesKey(summary.mutators,summary.playerCount):rulesKey(summary.mutators)}`;
    try {
      await navigator.clipboard.writeText(shareText);
      setShared(true);
      setTimeout(() => setShared(false), 2500);
    } catch { setShared(false); }
  };

  const awardToneClass = (tone: string) => {
    if (tone === "rose") return "bg-rose-50 border-rose-300 text-rose-800";
    if (tone === "lime") return "bg-lime-50 border-lime-400 text-lime-900";
    if (tone === "sky") return "bg-sky-50 border-sky-300 text-sky-900";
    if (tone === "orange") return "bg-orange-50 border-orange-300 text-orange-900";
    return "bg-amber-50 border-amber-300 text-amber-900";
  };

  return (
    <div className="game-safe-area fixed inset-0 z-40 flex justify-center overflow-y-auto bg-slate-950/75 backdrop-blur-sm">
      <div className="my-auto w-full max-w-lg bg-white border-4 border-slate-900 rounded-[2rem] p-4 sm:p-6 text-center cartoon-card">
        {/* 3-Star Medal Header */}
        <div className="flex items-center justify-center gap-2 mb-2">
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              className={`w-9 h-9 transition ${
                n <= summary.medal.stars
                  ? "text-amber-400 fill-amber-400 drop-shadow"
                  : "text-slate-300 fill-slate-200"
              }`}
            />
          ))}
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 border border-amber-400 text-amber-900 text-xs font-extrabold uppercase tracking-wider mb-1">
          <Trophy className="w-3.5 h-3.5" /> {summary.medal.label}
          {summary.medal.zeroPopBonus && " • ZERO-POP BONUS"}
        </div>

        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
          {summary.courseName.toUpperCase()} CLEARED!
        </h2>
        <p className="text-sm text-slate-600 font-semibold mt-0.5">
          {summary.teamNames.join(" • ")}
        </p>

        <div className="grid grid-cols-2 gap-3 my-4">
          <div className="bg-slate-900 text-white rounded-2xl p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Final Time</div>
            <div className="font-mono text-2xl font-extrabold text-lime-300 mt-0.5">
              {formatRunTime(summary.timeMs)}
            </div>
          </div>
          <div className="bg-rose-50 border-2 border-rose-200 rounded-2xl p-3">
            <div className="text-[11px] uppercase tracking-wider text-rose-500 font-bold">Raft Pops</div>
            <div className="text-2xl font-extrabold text-rose-600 mt-0.5 flex items-center justify-center gap-1">
              <Flame className="w-5 h-5" /> {summary.popsCount}
            </div>
          </div>
        </div>

        {/* Post-Run Comedy Awards ("Blame Tracker") */}
        {summary.awards.length > 0 && (
          <div className="mb-4 text-left">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5 flex items-center gap-1 justify-center">
              <Award className="w-3.5 h-3.5" /> Squad Comedy Awards
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {summary.awards.map((aw) => (
                <div
                  key={aw.id}
                  className={`rounded-2xl border-2 px-2.5 py-2 text-center ${awardToneClass(aw.tone)}`}
                >
                  <div className="text-[10px] font-extrabold uppercase tracking-wide opacity-80">{aw.title}</div>
                  <div className="font-extrabold text-sm truncate mt-0.5">{aw.winnerName}</div>
                  <div className="text-[10px] font-semibold opacity-80 leading-tight mt-0.5">{aw.statText}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {savedToLeaderboard && (
          <div className="mb-3 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
            <CheckCircle2 className="w-4 h-4" /> Saved to this course and rules leaderboard!
          </div>
        )}

        {saveError && <p role="status" className="mb-3 text-sm text-amber-800">{saveError}</p>}
        <button
          type="button"
          onClick={() => void handleShareChallenge()}
          className="w-full mb-3 py-2.5 px-4 rounded-2xl bg-amber-300 hover:bg-amber-200 border-2 border-slate-900 font-extrabold text-xs sm:text-sm text-slate-950 flex items-center justify-center gap-1.5 transition"
        >
          {shared ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
          {shared ? "Challenge Card Downloaded & Link Copied!" : downloaded ? "Card downloaded — copy link again" : "Download Challenge Card & Copy Link"}
        </button>

        {!onPlayAgain && <p className="mb-2 text-sm text-slate-600">Waiting for the host to start another run.</p>}
        <div className={`grid gap-3 ${onPlayAgain ? "grid-cols-2" : "grid-cols-1"}`}>
          {onPlayAgain && (
            <button
              onClick={onPlayAgain}
              className="cartoon-btn py-3 rounded-2xl bg-lime-400 hover:bg-lime-300 border-2 border-slate-900 font-extrabold text-slate-950 flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" /> PLAY AGAIN
            </button>
          )}
          <button
            onClick={onBackToLobby}
            className="cartoon-btn py-3 rounded-2xl bg-sky-400 hover:bg-sky-300 border-2 border-slate-900 font-extrabold text-slate-950 flex items-center justify-center gap-1.5"
          >
            <Home className="w-4 h-4" /> LOBBY
          </button>
        </div>
      </div>
    </div>
  );
}

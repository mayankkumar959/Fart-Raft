"use client";

import { useState } from "react";
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  RotateCcw,
  Home,
  Copy,
  Check,
  Flame,
  Flag,
  HelpCircle,
  Wind
} from "lucide-react";
import { BEAR_SLOTS, formatRunTime } from "@/lib/types";
import type { GameHudState, GameMode, SoloControlScheme } from "@/game/types";

interface InGameHUDProps {
  hud: GameHudState;
  mode: GameMode;
  roomCode: string | null;
  soloScheme: SoloControlScheme;
  isHost: boolean;
  sfxMuted: boolean;
  micEnabled: boolean;
  micMuted: boolean;
  connectedPeersCount: number;
  pingMs: number | null;
  voiceBusy: boolean;
  voiceError: string | null;
  voiceAudioBlocked: boolean;
  onResumeVoiceAudio: () => void;
  onToggleSoloScheme: () => void;
  onToggleSfx: () => void;
  onEnableOrToggleMic: () => void;
  onRestart: () => void;
  onExitToLobby: () => void;
  onTouchControls: (patch: Partial<{ fart: boolean; brake: boolean; lean: number }>) => void;
}

export function InGameHUD(props: InGameHUDProps) {
  const [showHelp, setShowHelp] = useState(false);
  const [copied, setCopied] = useState(false);
  const { hud } = props;

  const copyCode = async () => {
    if (!props.roomCode) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/?room=${props.roomCode}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const bannerStyles =
    hud.bannerTone === "danger"
      ? "bg-rose-500 border-rose-200 text-white"
      : hud.bannerTone === "success"
        ? "bg-emerald-500 border-lime-200 text-white"
        : hud.bannerTone === "countdown"
          ? "bg-amber-400 border-white text-slate-950"
          : "bg-slate-900/90 border-sky-300 text-white";

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* TOP BAR */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left: Room / Mode Controls */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            onClick={props.onExitToLobby}
            className="px-3 py-2 rounded-2xl bg-slate-900/80 hover:bg-slate-900 text-white border border-white/20 backdrop-blur-md text-xs font-bold flex items-center gap-1.5 transition"
            title="Back to Lobby"
          >
            <Home className="w-4 h-4" />
            <span className="hidden sm:inline">Lobby</span>
          </button>

          {(props.mode === "solo" || props.isHost) && (
            <button
              onClick={props.onRestart}
              className="px-3 py-2 rounded-2xl bg-slate-900/80 hover:bg-slate-900 text-white border border-white/20 backdrop-blur-md text-xs font-bold flex items-center gap-1.5 transition"
              title="Restart Run (R)"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="hidden sm:inline">Reset (R)</span>
            </button>
          )}

          {props.mode === "solo" ? (
            <button
              onClick={props.onToggleSoloScheme}
              className="px-3 py-2 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 border-2 border-slate-900 text-xs font-extrabold transition"
              title="Switch Solo Steering Mode"
            >
              {props.soloScheme === "smart" ? "Mode: Smart WASD" : "Mode: 4-Bear Chaos"}
            </button>
          ) : (
            props.roomCode && (
              <button
                onClick={() => void copyCode()}
                className="px-3 py-2 rounded-2xl bg-slate-900/85 hover:bg-slate-900 text-lime-300 border border-lime-400/40 backdrop-blur-md text-xs font-mono font-bold flex items-center gap-1.5"
              >
                ROOM: {props.roomCode}
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            )
          )}

          {props.mode === "coop" && (
            <span
              className="rounded-2xl border border-white/20 bg-slate-900/85 px-2.5 py-2 text-xs font-mono font-bold text-white"
              title={props.isHost ? "Slowest connected player's round-trip game latency" : "Round-trip game latency to host"}
            >
              Ping {props.pingMs === null ? "—" : `${props.pingMs} ms`}
            </span>
          )}

          <button
            onClick={() => setShowHelp((s) => !s)}
            className="p-2 rounded-2xl bg-slate-900/80 hover:bg-slate-900 text-sky-300 border border-white/20 backdrop-blur-md transition"
            title="Controls"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        {/* Top-Center: Iconic Speedrun Timer Pill (Exact match to video!) */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="bg-slate-950/85 border-2 border-white/25 backdrop-blur-md rounded-full px-5 py-1.5 flex items-center gap-4 shadow-xl">
            <span className="font-mono font-extrabold text-xl sm:text-2xl text-white tracking-wider">
              {formatRunTime(hud.elapsedMs)}
            </span>
            <span className="h-5 w-px bg-white/20" />
            <span className="flex items-center gap-1 text-xs font-bold text-amber-300">
              <Flag className="w-3.5 h-3.5" />
              CP {hud.checkpointIndex}/{hud.totalCheckpoints}
            </span>
            <span className="flex items-center gap-1 text-xs font-bold text-rose-400">
              <Flame className="w-3.5 h-3.5" />
              {hud.popsCount}
            </span>
          </div>

          {/* Slim Course Progress Bar */}
          <div className="w-44 sm:w-56 h-2 bg-slate-950/60 rounded-full overflow-hidden border border-white/20">
            <div
              className="h-full bg-gradient-to-r from-lime-400 via-yellow-300 to-emerald-400 transition-all duration-150"
              style={{ width: `${hud.progressPercent}%` }}
            />
          </div>
        </div>

        {/* Top-Right: Voice Chat & Audio Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          {props.mode === "coop" && (
            <button
              onClick={props.onEnableOrToggleMic}
              disabled={props.voiceBusy}
              className={`px-3 py-2 rounded-2xl border-2 font-extrabold text-xs flex items-center gap-1.5 backdrop-blur-md transition ${
                !props.micEnabled
                  ? "bg-sky-400 border-slate-900 text-slate-950"
                  : props.micMuted
                    ? "bg-rose-500 border-rose-200 text-white"
                    : "bg-emerald-500 border-lime-200 text-white"
              }`}
              title="Toggle Voice Chat Mic (V)"
            >
              {!props.micEnabled || props.micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span className="hidden sm:inline">
                {props.voiceBusy ? "Connecting…" : !props.micEnabled ? "Join Voice" : props.micMuted ? "Muted (V)" : `Live (${props.connectedPeersCount})`}
              </span>
            </button>
          )}

          {props.voiceAudioBlocked && (
            <button onClick={props.onResumeVoiceAudio} className="rounded-2xl bg-slate-900 px-3 py-2 text-xs font-bold text-white">
              Play voice audio
            </button>
          )}

          <button
            onClick={props.onToggleSfx}
            className="p-2.5 rounded-2xl bg-slate-900/80 hover:bg-slate-900 text-white border border-white/20 backdrop-blur-md transition"
            title="Toggle Game SFX"
          >
            {props.sfxMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-lime-300" />}
          </button>
        </div>
      </div>
      {props.voiceError && (
        <p role="status" className="absolute right-4 top-20 max-w-64 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">
          {props.voiceError}
        </p>
      )}

      {/* Collapsible Controls Helper */}
      {showHelp && (
        <div className="pointer-events-auto self-start mt-2 bg-slate-950/90 text-white border border-white/20 rounded-2xl p-3.5 text-xs max-w-xs backdrop-blur-md shadow-xl">
          <div className="font-extrabold text-lime-300 mb-1.5 uppercase tracking-wider">Controls</div>
          {props.mode === "solo" ? (
            <ul className="space-y-1 text-slate-200">
              <li><b>WASD / Arrows:</b> {props.soloScheme === "smart" ? "Fart-steer in direction" : "Fire individual bears"}</li>
              <li><b>Space:</b> Forward boost</li>
              <li><b>Shift:</b> Water brake (dangles paws)</li>
              <li><b>Q / E:</b> Spin raft left / right</li>
              <li><b>R:</b> Restart course</li>
            </ul>
          ) : (
            <ul className="space-y-1 text-slate-200">
              <li><b>Space / W / Click:</b> FART THRUST (pushes opposite your bear!)</li>
              <li><b>S / Shift:</b> Water Brake</li>
              <li><b>A / D:</b> Lean / nudge raft spin</li>
              <li><b>V:</b> Mute / Unmute Voice Chat</li>
            </ul>
          )}
        </div>
      )}

      {/* CENTER DYNAMIC BANNER */}
      <div className="flex justify-center items-center my-auto">
        {hud.bannerText && (
          <div
            className={`px-6 py-2.5 rounded-full border-2 font-extrabold text-base sm:text-xl tracking-wide shadow-2xl animate-bounce ${bannerStyles}`}
          >
            {hud.bannerText}
          </div>
        )}
      </div>

      {/* BOTTOM BAR: Mobile Touch Buttons + Squad Status Strip */}
      <div className="flex flex-col items-center gap-3">
        {/* Touch Controls (visible on touch/small screens) */}
        <div className="w-full flex justify-between items-end sm:hidden pointer-events-auto px-1">
          <div className="flex gap-2">
            <button
              onPointerDown={() => props.onTouchControls({ lean: 1 })}
              onPointerUp={() => props.onTouchControls({ lean: 0 })}
              onPointerLeave={() => props.onTouchControls({ lean: 0 })}
              className="w-12 h-12 rounded-2xl bg-slate-900/75 border-2 border-white/30 text-white font-extrabold"
            >
              ↺
            </button>
            <button
              onPointerDown={() => props.onTouchControls({ brake: true })}
              onPointerUp={() => props.onTouchControls({ brake: false })}
              onPointerLeave={() => props.onTouchControls({ brake: false })}
              className="px-4 h-12 rounded-2xl bg-rose-500/90 border-2 border-white text-white font-extrabold text-xs"
            >
              BRAKE
            </button>
          </div>
          <button
            onPointerDown={() => props.onTouchControls({ fart: true })}
            onPointerUp={() => props.onTouchControls({ fart: false })}
            onPointerLeave={() => props.onTouchControls({ fart: false })}
            className="px-6 h-14 rounded-2xl bg-lime-400 border-[3px] border-slate-900 text-slate-950 font-extrabold text-sm flex items-center gap-1.5 shadow-lg"
          >
            <Wind className="w-5 h-5" /> FART!
          </button>
        </div>

        {/* Squad Gas & Voice Strip */}
        <div className={`grid gap-2 w-full max-w-3xl ${props.mode === "coop" ? "grid-cols-3 sm:grid-cols-6" : "grid-cols-4"}`}>
          {hud.seats.map((seat) => {
            const meta = BEAR_SLOTS[seat.seatIndex];
            const seated = props.mode === "solo" || seat.isHuman;
            return (
              <div
                key={seat.seatIndex}
                className={`rounded-2xl px-2.5 py-2 backdrop-blur-md border-2 transition ${
                  seat.farting
                    ? "bg-lime-500/90 border-white scale-105 text-slate-950"
                    : seat.speaking
                      ? "bg-emerald-950/85 border-lime-400 text-white"
                      : seat.isLocal
                        ? "bg-slate-900/85 border-amber-300 text-white"
                        : "bg-slate-900/70 border-white/20 text-white"
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <span
                    className="w-4 h-4 rounded-full border border-white/80 shrink-0"
                    style={{ backgroundColor: meta.bodyHex }}
                  />
                  <span className="text-[11px] sm:text-xs font-extrabold truncate flex-1">
                    {seat.name}
                  </span>
                  {seat.speaking && <Volume2 className="w-3.5 h-3.5 text-lime-300 shrink-0 animate-pulse" />}
                </div>
                {/* Gas Pressure Bar */}
                <div className="w-full h-1.5 rounded-full bg-black/35 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 ${
                      seat.farting ? "bg-slate-950" : "bg-lime-400"
                    }`}
                    style={{ width: `${seated ? Math.round(seat.pressure * 100) : 0}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

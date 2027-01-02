"use client";

import { useState } from "react";
import {
  Mic,
  MicOff,
  Volume2, VolumeX,
  RotateCcw,
  Home,
  Copy,
  Check,
  Flame,
  Flag,
  HelpCircle,
  Gamepad2, Settings, Zap
} from "lucide-react";
import { CALLOUT_OPTIONS, type CalloutId } from "@/game/features/catalog";
import { BEAR_SLOTS, formatRunTime } from "@/lib/types";
import { TouchDriveControls } from "./TouchDriveControls";
import styles from "./InGameHUD.module.css";
import type { GameHudState, GameMode, SoloControlScheme, TouchDriveInput } from "@/game/types";

interface InGameHUDProps {
  hud: GameHudState;
  mode: GameMode;
  roomCode: string | null;
  soloScheme: SoloControlScheme;
  isHost: boolean;
  sfxMuted: boolean;
  micEnabled: boolean;
  micMuted: boolean;
  speakerEnabled: boolean;
  onToggleSpeaker: () => void;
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
  onCallout: (id: CalloutId) => void;
  onTouchControls: (input: TouchDriveInput) => void;
}

export function InGameHUD(props: InGameHUDProps) {
  const [showHelp, setShowHelp] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const { hud } = props;
  const crew = hud.seats.filter((seat) => props.mode === "solo" || seat.isHuman);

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
    <div className={styles.overlay} data-graphics-quality={hud.graphicsQuality}>
      {/* TOP BAR */}
      <div className={styles.toolbar} onClick={(event) => {
        if (event.detail > 0 && event.target instanceof Element) event.target.closest("button")?.blur();
      }}>
        {/* Top-Left: Room / Mode Controls */}
        <div className={styles.leftTools}>
          <button
            onClick={props.onExitToLobby}
            className="px-3 py-2 rounded-2xl bg-slate-900/80 hover:bg-slate-900 text-white border border-white/20 backdrop-blur-md text-xs font-bold flex items-center gap-1.5 transition"
            title="Back to Lobby"
          >
            <Home className="w-4 h-4" />
            <span className={styles.toolText}>Lobby</span>
          </button>

          {(props.mode === "solo" || props.isHost) && (
            <button
              onClick={props.onRestart}
              className="px-3 py-2 rounded-2xl bg-slate-900/80 hover:bg-slate-900 text-white border border-white/20 backdrop-blur-md text-xs font-bold flex items-center gap-1.5 transition"
              title="Restart Run (R)"
            >
              <RotateCcw className="w-4 h-4" />
              <span className={styles.toolText}>Reset (R)</span>
            </button>
          )}

          {props.mode === "solo" ? (
            <button
              onClick={props.onToggleSoloScheme}
              className="px-3 py-2 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 border-2 border-slate-900 text-xs font-extrabold transition"
              title="Switch Solo Steering Mode"
            >
              <Gamepad2 size={17} aria-hidden />
              <span className={styles.toolText}>{props.soloScheme === "smart" ? "Mode: Smart WASD" : "Mode: 4-Bear Chaos"}</span>
            </button>
          ) : (
            props.roomCode && (
              <button
                onClick={() => void copyCode()}
                title={copied ? "Invite copied" : `Copy invite for room ${props.roomCode}`}
                className="px-3 py-2 rounded-2xl bg-slate-900/85 hover:bg-slate-900 text-lime-300 border border-lime-400/40 backdrop-blur-md text-xs font-mono font-bold flex items-center gap-1.5"
              >
                <span className={styles.toolText}>ROOM: {props.roomCode}</span>
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            )
          )}

          <button
            onClick={() => { setShowSettings(false); setShowHelp((s) => !s); }}
            className="p-2 rounded-2xl bg-slate-900/80 hover:bg-slate-900 text-sky-300 border border-white/20 backdrop-blur-md transition"
            title="Controls"
            aria-expanded={showHelp}
            aria-controls="raft-controls-help"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        {/* Timer, progress, and latency */}
        <div className={styles.timer}>
          <div className={`${styles.timePill} bg-slate-950/85 border-2 border-white/25 rounded-full shadow-xl`}>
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
          <div className={styles.progressRow}>
            <div className="w-36 sm:w-44 h-2 bg-slate-950/60 rounded-full overflow-hidden border border-white/20">
              <div
                className="h-full bg-gradient-to-r from-lime-400 via-yellow-300 to-emerald-400 transition-all duration-150"
                style={{ width: `${hud.progressPercent}%` }}
              />
            </div>
            {Boolean(hud.fps) && <span className="rounded-full bg-slate-900/85 px-2 py-0.5 text-[10px] font-mono font-bold text-white" title={`Local frame rate · Auto graphics: ${hud.graphicsQuality}`}>{hud.fps} FPS</span>}
            {props.mode === "coop" && (
              <span
                className="rounded-full bg-slate-900/85 px-2 py-0.5 text-[10px] font-mono font-bold text-white"
                title={props.isHost ? "Slowest connected player's round-trip game latency" : "Round-trip game latency to host"}
              >
                Ping {props.pingMs === null ? "—" : `${props.pingMs} ms`}
              </span>
            )}

          </div>
          {(hud.spicyTimer > 0 || hud.syncComboCount > 0) && <div className="flex gap-1 justify-center text-[10px] font-bold">
            {hud.spicyTimer > 0 && <span className="rounded-full bg-orange-500 text-white px-2 py-1">SPICY {hud.spicyTimer.toFixed(1)}s</span>}
            {hud.syncComboCount > 0 && <span className="rounded-full bg-amber-300 text-slate-950 px-2 py-1">SYNC ×{hud.syncComboCount}</span>}
          </div>}
          {props.mode==="solo" && <div className={styles.boostMeter} data-boosting={hud.boosting}
            role="meter" aria-label="Boost charge" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100 * hud.boostCharge)}>
            <Zap size={13} aria-hidden /> <span>BOOST</span>
            <div className={styles.boostTrack}><div style={{ width: `${Math.round(100 * hud.boostCharge)}%` }} /></div>
            <span>{Math.round(100 * hud.boostCharge)}%</span>
            <span className={styles.boostKey}>B</span>
          </div>}
        </div>

        {/* Top-Right: Voice Chat & Audio Controls */}
        <div className={styles.rightTools}>
          {props.mode === "coop" && (
            <>
              <button onClick={props.onToggleSpeaker} disabled={props.voiceBusy}
                className={`${styles.voiceControl} px-2.5 py-2 rounded-2xl border-2 font-extrabold text-xs flex gap-1 items-center ${props.speakerEnabled?"bg-emerald-500 border-lime-200 text-white":"bg-slate-900/85 border-white/35 text-white"}`}
                title={props.speakerEnabled?"Turn speaker off":"Turn speaker on"}
                aria-label={props.speakerEnabled?"Turn speaker off":"Turn speaker on"} aria-pressed={props.speakerEnabled}>
                {props.speakerEnabled?<Volume2 size={17}/>:<VolumeX size={17}/>} <span>Speaker</span>
              </button>
              <button onClick={props.onEnableOrToggleMic} disabled={props.voiceBusy}
                className={`${styles.voiceControl} px-2.5 py-2 rounded-2xl border-2 font-extrabold text-xs flex gap-1 items-center ${props.micEnabled&&!props.micMuted?"bg-emerald-500 border-lime-200 text-white":"bg-slate-900/85 border-white/35 text-white"}`}
                title={props.micEnabled&&!props.micMuted?"Turn mic off (V)":"Turn mic on (V)"}
                aria-label={props.micEnabled&&!props.micMuted?"Turn mic off":"Turn mic on"} aria-pressed={props.micEnabled&&!props.micMuted}>
                {props.micEnabled&&!props.micMuted?<Mic size={17}/>:<MicOff size={17}/>} <span>Mic</span>
              </button>
            </>
          )}

          <button
            onClick={() => { setShowHelp(false); setShowSettings(s => !s); }}
            aria-expanded={showSettings}
            aria-controls="raft-game-settings"
            className="p-2.5 rounded-2xl bg-slate-900/80 hover:bg-slate-900 text-white border border-white/20 backdrop-blur-md transition"
            title="Game settings"
            aria-label="Game settings"
          >
            <Settings className="w-4 h-4 text-lime-300" />
          </button>
        </div>
      </div>
      {(props.voiceError || props.voiceAudioBlocked) && (
        <div className={styles.voiceNotice}>
          {props.voiceError && <p role="status">{props.voiceError}</p>}
          {props.voiceAudioBlocked && (
            <button onClick={props.onResumeVoiceAudio} className="rounded-2xl bg-slate-900 px-3 py-2 text-xs font-bold text-white">
              Play voice audio
            </button>
          )}
        </div>
      )}

      {/* Collapsible Controls Helper */}
      {showHelp && (
        <div id="raft-controls-help" className={`${styles.help} bg-slate-950/95 text-white border border-white/20 rounded-2xl p-3.5 text-xs max-w-xs shadow-xl`}>
          <div className="font-extrabold text-lime-300 mb-1.5 uppercase tracking-wider">Controls</div>
          <p className={styles.touchHelp}>
            {props.mode === "solo"
              ? "Left: steer or spin. Right: ↑ forward, ↓ backward. Hold both arrows to brake. Boost is above the crew. Choose Gyro to tilt-steer."
              : "Hold FART to push in your assigned direction. Release to stop pushing. Combine directions with your crew."}
          </p>
          {props.mode === "solo" ? (
            <ul className={`${styles.keyboardHelp} space-y-1 text-slate-200`}>
              <li><b>WASD / Arrows:</b> {props.soloScheme === "smart" ? "Fart-steer in direction" : "Fire individual bears"}</li>
              <li><b>Space:</b> Forward boost</li>
              <li><b>Shift:</b> Water brake (dangles paws)</li>
              <li><b>B:</b> Rechargeable boost</li>
              <li><b>Q / E:</b> Spin raft left / right</li>
              <li><b>R:</b> Restart course</li>
            </ul>
          ) : (
            <ul className={`${styles.keyboardHelp} space-y-1 text-slate-200`}>
              <li><b>Space or FART button:</b> push opposite your fixed bear position.</li>
              <li>Coordinate with your crew: pressing together combines thrust; everyone pressing cancels out.</li>
              <li><b>V:</b> Mute / Unmute Voice Chat</li>
            </ul>
          )}
          {props.mode === "coop" && <p className="mt-2 text-sky-200">1–4: quick callouts to your crew.</p>}
          {props.mode==="solo" && hud.mutators.noBrake && <p className="mt-1 text-amber-300">No-brake mode is active.</p>}
        </div>
      )}

      {/* CENTER DYNAMIC BANNER */}
      <div className={styles.banner}>
        {(hud.hostPaused || hud.bannerText) && (
          <div
            className={`px-6 py-2.5 rounded-full border-2 font-extrabold text-base sm:text-xl tracking-wide shadow-2xl ${bannerStyles}`}
          >
            {hud.hostPaused ? "HOST PAUSED / WAITING FOR SYNC…" : hud.bannerText}
          </div>
        )}
      </div>

      {/* BOTTOM BAR: Mobile Touch Buttons + Squad Status Strip */}
      {props.mode === "coop" && <div className={styles.callouts} aria-label="Quick team callouts">
        {CALLOUT_OPTIONS.map(opt => <button type="button" key={opt.id} title={opt.keyHint + ": " + opt.label}
          onClick={e => {props.onCallout(opt.id); e.currentTarget.blur();}} style={{backgroundColor:opt.bgHex}}
          className="text-white rounded-full border border-white/60 font-bold text-[10px] px-2 py-1 shadow">{opt.label}</button>)}
      </div>}
      <div className={styles.footer} data-coop={props.mode==="coop"}>
        <div className={styles.crew} style={{ "--crew-count": Math.max(crew.length, 1) } as React.CSSProperties}>
          {crew.map((seat) => {
            const meta = BEAR_SLOTS[seat.seatIndex];
            return (
              <div
                key={seat.seatIndex}
                data-seat-index={seat.seatIndex}
                data-firing={seat.farting}
                data-braking={seat.braking}
                className={`${styles.crewCard} rounded-2xl px-2.5 py-2 border-2 transition ${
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
                    className={`${styles.seatDot} w-4 h-4 rounded-full border border-white/80 shrink-0`}
                    style={{ backgroundColor: meta.bodyHex }}
                  />
                  <span className="text-[11px] sm:text-xs font-extrabold truncate flex-1">
                    {seat.name}{seat.directionArrow && <span title={seat.directionLabel} aria-label={seat.directionLabel}> {seat.directionArrow}</span>}
                  </span>
                  {seat.speaking && <Volume2 className="w-3.5 h-3.5 text-lime-300 shrink-0 animate-pulse" />}
                </div>
                {/* Gas Pressure Bar */}
                <div className="w-full h-1.5 rounded-full bg-black/35 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 ${
                      seat.farting ? "bg-slate-950" : "bg-lime-400"
                    }`}
                    style={{ width: `${Math.round(seat.pressure * 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <TouchDriveControls mode={props.mode} onInput={props.onTouchControls}
          settingsOpen={showSettings} onCloseSettings={() => setShowSettings(false)}
          sfxMuted={props.sfxMuted} onToggleSfx={props.onToggleSfx}
          boostCharge={hud.boostCharge} boosting={hud.boosting} boostLocked={hud.boostLocked}
          directionArrow={crew.find(s=>s.isLocal)?.directionArrow} directionLabel={crew.find(s=>s.isLocal)?.directionLabel} />
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import {
  Play,
  Mic,
  MicOff,
  Copy,
  Check,
  Crown,
  LogOut,
  Sparkles,
  Volume2, VolumeX
} from "lucide-react";
import { BEAR_SLOTS, MAX_COOP_PLAYERS, MIN_COOP_PLAYERS, type RoomState } from "@/lib/types";
import type { GamePeerState } from "@/lib/webrtc";
import { courseIdForRoom, type CourseId } from "@/lib/courseIds";
import { balancedCrewDirections } from "@/game/fixedCoop";
import { fixedCoopRulesKey, type CosmeticsConfig, type MutatorConfig } from "@/game/features/catalog";
import { CourseAndStylePicker } from "./CourseAndStylePicker";
import { courseDetails } from "@/game/levels/catalog";
import { LeaderboardPanel } from "./LeaderboardPanel";
import { RaftLanding } from "./RaftLanding";

interface LobbyOverlayProps {
  nickname: string;
  inviteRoomCode?: string;
  onNicknameChange: (name: string) => void;
  preferredSeat: number;
  selectedCourseId: CourseId;
  mutators: MutatorConfig;
  onMutatorsChange: (value: MutatorConfig) => void;
  cosmetics: CosmeticsConfig;
  onCosmeticsChange: (value: CosmeticsConfig) => void;
  onCourseChange: (id: CourseId) => void;
  onPreferredSeatChange: (seat: number) => void;
  room: RoomState | null;
  localPlayerId: string;
  loading: boolean;
  error: string | null;
  micEnabled: boolean;
  muted: boolean;
  speakerEnabled: boolean;
  onToggleSpeaker: () => void;
  localSpeaking: boolean;
  gamePeers: Record<string, GamePeerState>;
  speakingByPlayer: Record<string, boolean>;
  voiceBusy: boolean;
  voiceAudioBlocked: boolean;
  onResumeVoiceAudio: () => void;
  leaderboardRefresh: number;
  onPlaySolo: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onToggleReady: () => void;
  onChangeSeat: (seatIndex: number) => void;
  onStartCoopGame: () => void;
  onLeaveRoom: () => void;
  onEnableMic: () => void;
  onToggleMute: () => void;
}

export function LobbyOverlay(props: LobbyOverlayProps) {
  const [copied, setCopied] = useState(false);
  const [showInvite, setShowInvite] = useState(false);

  if (!props.room) return <RaftLanding {...props} />;

  const room = props.room;
  const course = courseDetails(courseIdForRoom(room.code));
  const isHost = room.hostPlayerId === props.localPlayerId;
  const me = room.players.find((p) => p.playerId === props.localPlayerId);

  const inviteUrl = `${window.location.origin}/?room=${room.code}`;
  const directions=balancedCrewDirections(room.players.map(p=>p.seatIndex));
  const allCrewConnected = room.players.every(p => p.playerId === props.localPlayerId || props.gamePeers[p.playerId]?.connected);
  const canLaunch = room.players.length >= MIN_COOP_PLAYERS && allCrewConnected;

  const copyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setShowInvite(true);
    }
  };

  return (
    <div className="game-safe-area fixed inset-0 z-30 flex justify-center bg-gradient-to-b from-sky-500/85 via-cyan-500/75 to-emerald-500/80 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-5xl my-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Game / Room Card */}
        <div className="lg:col-span-7 bg-white/95 border-4 border-slate-900 rounded-[2rem] p-4 sm:p-6 cartoon-card">
          {/* Header Logo */}
          <div className="flex items-center justify-between gap-3 mb-5">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-lime-400 border-2 border-slate-900 text-xs font-extrabold uppercase tracking-wider mb-2">
                <Sparkles className="w-3.5 h-3.5" /> 3–6 Player Co-op
              </div>
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-none">
                Fart <span className="text-sky-500">Raft</span>
              </h1>
              <p className="text-sm text-slate-600 mt-1 font-medium">
                Course: <strong>{course.name}</strong> · {course.difficulty}
              </p>
            </div>
          </div>

          {props.error && (
            <div className="mb-4 px-4 py-2.5 rounded-2xl bg-rose-100 border-2 border-rose-400 text-rose-800 text-sm font-semibold">
              {props.error}
            </div>
          )}

            <div className="space-y-4">
              <CourseAndStylePicker levelId={course.levelId} mutators={room.mutators} cosmetics={room.cosmetics}
                 onCosmeticsChange={() => {}} readOnlyCourse compact />
              <p className="text-xs text-slate-600">Crew seats are balanced when the race starts and stay fixed. Each bear has one FART button; nobody can rotate the raft.</p>
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 text-white rounded-2xl p-4">
                <div>
                  <div className="text-[11px] uppercase tracking-widest text-slate-400 font-bold">Room Code</div>
                  <div className="font-mono text-3xl font-extrabold tracking-widest text-lime-300">
                    {room.code}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyInvite()}
                    className="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm flex items-center gap-1.5 transition"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? "Link Copied!" : "Copy Invite"}
                  </button>
                  <button
                    type="button"
                    onClick={props.onLeaveRoom}
                    className="p-2.5 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-200 transition"
                    title="Leave Room"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {showInvite && (
                <label className="block text-xs font-bold text-slate-600">
                  Room invite link
                  <input readOnly value={inviteUrl} onFocus={(event) => event.target.select()}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900" />
                </label>
              )}

              {/* Crew roster */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Raft Crew ({room.players.length}/{MAX_COOP_PLAYERS} Players) — Click an empty seat to swap
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {BEAR_SLOTS.map((slot) => {
                    const occupant = room.players.find((p) => p.seatIndex === slot.seatIndex);
                    const isMe = occupant?.playerId === props.localPlayerId;
                    const speaking = occupant
                      ? isMe
                        ? props.localSpeaking
                        : Boolean(props.speakingByPlayer[occupant.playerId])
                      : false;
                    const p2pConnected = occupant
                      ? isMe || Boolean(props.gamePeers[occupant.playerId]?.connected)
                      : false;

                    return (
                      <button
                        key={slot.key}
                        type="button"
                        disabled={Boolean(occupant)}
                        onClick={() => !occupant && props.onChangeSeat(slot.seatIndex)}
                        className={`text-left p-3 rounded-2xl border-2 transition flex items-center gap-3 ${
                          occupant
                            ? speaking
                              ? "border-lime-500 bg-lime-50 ring-2 ring-lime-300"
                              : isMe
                                ? "border-slate-900 bg-amber-50"
                                : "border-slate-300 bg-slate-50"
                            : "border-dashed border-slate-300 bg-slate-50/50 hover:border-sky-400 hover:bg-sky-50 cursor-pointer"
                        }`}
                      >
                        <div
                          className={`w-11 h-11 rounded-2xl border-2 border-slate-900 shrink-0 flex items-center justify-center relative ${
                            speaking ? "animate-pulse" : ""
                          }`}
                          style={{ backgroundColor: slot.bodyHex }}
                        >
                          {occupant?.isHost && (
                            <Crown className="w-4 h-4 text-amber-300 absolute -top-2 -right-2 drop-shadow" />
                          )}
                          {speaking && <Volume2 className="w-5 h-5 text-lime-300" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-extrabold text-sm text-slate-900 truncate">
                            {occupant ? occupant.nickname : "Empty Seat"}
                          </div>
                          <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                            <span>{slot.label}{occupant&&room.players.length>=MIN_COOP_PLAYERS && <strong title={directions.find(d=>d.seatIndex===slot.seatIndex)?.label}> {directions.find(d=>d.seatIndex===slot.seatIndex)?.arrow}</strong>}</span>
                            {occupant && (
                              <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                                  occupant.isReady ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"
                                }`}
                              >
                                {occupant.isReady ? "READY" : "WAITING"}
                              </span>
                            )}
                          </div>
                          {occupant && !isMe && (
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {p2pConnected ? props.gamePeers[occupant.playerId]?.transport === "http" ? "● Game connected (backup)" : props.gamePeers[occupant.playerId]?.transport === "relay" ? "● Game connected (relay)" : "● Game connected" : "○ Connecting game…"}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Voice Chat Bar in Lobby */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-sky-50 border-2 border-sky-200 rounded-2xl p-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`p-2.5 rounded-xl ${
                      props.micEnabled && !props.muted
                        ? "bg-emerald-500 text-white"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {props.micEnabled && !props.muted ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-900">Live Voice Chat</div>
                    <div className="text-xs text-slate-600">
                      {!props.micEnabled
                        ? "Turn on speaker to listen, or mic to talk"
                        : props.muted
                          ? "Microphone off (Press V anytime)"
                          : props.localSpeaking
                            ? "Loud & clear! Crew can hear you!"
                            : "Mic active — say hi to your squad"}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={props.onToggleSpeaker} disabled={props.voiceBusy}
                    aria-pressed={props.speakerEnabled} aria-label={props.speakerEnabled ? "Turn speaker off" : "Turn speaker on"}
                    className={`cartoon-btn flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 border-slate-900 font-extrabold text-sm ${props.speakerEnabled ? "bg-emerald-400 text-slate-950" : "bg-slate-200 text-slate-700"}`}>
                    {props.speakerEnabled ? <Volume2 size={17}/> : <VolumeX size={17}/>} Speaker {props.speakerEnabled ? "On" : "Off"}
                  </button>
                  <button type="button" onClick={props.onToggleMute} disabled={props.voiceBusy}
                    aria-pressed={props.micEnabled&&!props.muted} aria-label={props.micEnabled&&!props.muted ? "Turn mic off" : "Turn mic on"}
                    className={`cartoon-btn flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 border-slate-900 font-extrabold text-sm ${props.micEnabled&&!props.muted ? "bg-emerald-400 text-slate-950" : "bg-slate-200 text-slate-700"}`}>
                    {props.micEnabled&&!props.muted ? <Mic size={17}/> : <MicOff size={17}/>} {props.voiceBusy ? "Connecting…" : `Mic ${props.micEnabled&&!props.muted ? "On" : "Off"}`}
                  </button>
                </div>
              </div>

              {props.voiceAudioBlocked && (
                <button type="button" onClick={props.onResumeVoiceAudio} className="text-sm font-bold underline">
                  Play voice audio
                </button>
              )}

              {/* Start / Ready Action */}
              <div className="flex gap-3">
                {isHost ? (
                  <button
                    type="button"
                    onClick={props.onStartCoopGame}
                    disabled={!canLaunch}
                    className="cartoon-btn flex-1 py-4 rounded-2xl bg-lime-400 hover:bg-lime-300 disabled:opacity-50 border-[3px] border-slate-900 text-slate-950 font-extrabold text-lg flex items-center justify-center gap-2"
                  >
                    <Play className="w-5 h-5 fill-slate-950" />
                    {canLaunch ? `LAUNCH RAFT (${room.players.length} PLAYERS)` : room.players.length < MIN_COOP_PLAYERS ? "NEED AT LEAST 3 PLAYERS" : "WAITING FOR ALL PLAYERS TO CONNECT"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={props.onToggleReady}
                    className={`cartoon-btn flex-1 py-4 rounded-2xl border-[3px] border-slate-900 font-extrabold text-lg ${
                      me?.isReady
                        ? "bg-amber-300 text-slate-950"
                        : "bg-lime-400 hover:bg-lime-300 text-slate-950"
                    }`}
                  >
                    {me?.isReady ? "WAITING FOR HOST TO START..." : "MARK READY!"}
                  </button>
                )}
              </div>
            </div>
        </div>

        {/* Right Side: Global Leaderboard */}
        <div className="lg:col-span-5">
          <LeaderboardPanel refreshTrigger={props.leaderboardRefresh} courseId={course.levelId} ruleKey={fixedCoopRulesKey(room.mutators,room.players.length)} />
        </div>
      </div>
    </div>
  );
}

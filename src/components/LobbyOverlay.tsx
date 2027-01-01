"use client";

import { useState } from "react";
import {
  Play,
  Users,
  Mic,
  MicOff,
  Copy,
  Check,
  Crown,
  LogOut,
  Sparkles,
  Volume2,
  ArrowRight
} from "lucide-react";
import { BEAR_SLOTS, MAX_COOP_PLAYERS, MIN_COOP_PLAYERS, type RoomState } from "@/lib/types";
import type { GamePeerState } from "@/lib/webrtc";
import { LeaderboardPanel } from "./LeaderboardPanel";

interface LobbyOverlayProps {
  nickname: string;
  onNicknameChange: (name: string) => void;
  preferredSeat: number;
  onPreferredSeatChange: (seat: number) => void;
  room: RoomState | null;
  localPlayerId: string;
  loading: boolean;
  error: string | null;
  micEnabled: boolean;
  muted: boolean;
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
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [showInvite, setShowInvite] = useState(false);

  const isHost = props.room?.hostPlayerId === props.localPlayerId;
  const me = props.room?.players.find((p) => p.playerId === props.localPlayerId);

  const inviteUrl = props.room ? `${window.location.origin}/?room=${props.room.code}` : "";
  const canLaunch = (props.room?.players.length ?? 0) >= MIN_COOP_PLAYERS;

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
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-gradient-to-b from-sky-500/85 via-cyan-500/75 to-emerald-500/80 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-5xl my-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Game / Room Card */}
        <div className="lg:col-span-7 bg-white/95 border-4 border-slate-900 rounded-[2rem] p-6 cartoon-card">
          {/* Header Logo */}
          <div className="flex items-center justify-between gap-3 mb-5">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-lime-400 border-2 border-slate-900 text-xs font-extrabold uppercase tracking-wider mb-2">
                <Sparkles className="w-3.5 h-3.5" /> 2–6 Player Co-op
              </div>
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-none">
                Fart <span className="text-sky-500">Raft</span>
              </h1>
              <p className="text-sm text-slate-600 mt-1 font-medium">
                Fart together, dodge spiked gates &amp; crushers, scream on voice chat!
              </p>
            </div>
          </div>

          {props.error && (
            <div className="mb-4 px-4 py-2.5 rounded-2xl bg-rose-100 border-2 border-rose-400 text-rose-800 text-sm font-semibold">
              {props.error}
            </div>
          )}

          {!props.room ? (
            /* HOME SCREEN */
            <div className="space-y-5">
              {/* Nickname + Bear Picker */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Your Bear Name
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={props.nickname}
                    onChange={(e) => props.onNicknameChange(e.target.value)}
                    placeholder="e.g. Klurge"
                    className="w-full px-4 py-3 rounded-2xl border-2 border-slate-900 bg-slate-50 font-bold text-slate-900 focus:outline-none focus:ring-4 focus:ring-sky-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Pick Your Bear Seat
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {BEAR_SLOTS.map((slot) => {
                      const selected = props.preferredSeat === slot.seatIndex;
                      return (
                        <button
                          key={slot.key}
                          type="button"
                          onClick={() => props.onPreferredSeatChange(slot.seatIndex)}
                          className={`p-2 rounded-2xl border-2 flex flex-col items-center justify-center transition ${
                            selected
                              ? "border-slate-900 bg-amber-100 scale-105 shadow-sm"
                              : "border-slate-300 bg-slate-50 hover:border-slate-500"
                          }`}
                          title={slot.label}
                        >
                          <span
                            className="w-7 h-7 rounded-full border-2 border-slate-900 block"
                            style={{ backgroundColor: slot.bodyHex }}
                          />
                          <span className="text-[10px] font-bold mt-1 text-slate-700 capitalize">{slot.key}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Primary Play Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={props.onPlaySolo}
                  disabled={props.loading}
                  className="cartoon-btn w-full py-4 px-5 rounded-2xl bg-lime-400 hover:bg-lime-300 border-[3px] border-slate-900 text-slate-950 font-extrabold text-lg flex items-center justify-center gap-2"
                >
                  <Play className="w-5 h-5 fill-slate-950" />
                  PLAY SOLO NOW
                </button>

                <button
                  type="button"
                  onClick={props.onCreateRoom}
                  disabled={props.loading}
                  className="cartoon-btn w-full py-4 px-5 rounded-2xl bg-sky-400 hover:bg-sky-300 border-[3px] border-slate-900 text-slate-950 font-extrabold text-lg flex items-center justify-center gap-2"
                >
                  <Users className="w-5 h-5" />
                  CREATE CO-OP ROOM
                </button>
              </div>

              {/* Join Room by Code */}
              <div className="pt-2 border-t-2 border-dashed border-slate-200">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Have a Friend&apos;s Room Code?
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="ENTER CODE (E.G. FART42)"
                    className="flex-1 px-4 py-3 rounded-2xl border-2 border-slate-900 bg-slate-50 font-mono font-bold uppercase tracking-widest text-slate-900 focus:outline-none focus:ring-4 focus:ring-amber-300"
                  />
                  <button
                    type="button"
                    disabled={props.loading || joinCode.trim().length < 4}
                    onClick={() => props.onJoinRoom(joinCode.trim())}
                    className="cartoon-btn px-6 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 border-2 border-slate-900 font-extrabold text-slate-950 flex items-center gap-1.5"
                  >
                    JOIN <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Quick How-to-Play Strip */}
              <div className="grid grid-cols-3 gap-2.5 bg-slate-100 rounded-2xl p-3 border border-slate-200 text-xs">
                <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                  <div className="font-extrabold text-lime-600 mb-0.5">1. FART TO MOVE</div>
                  <p className="text-slate-600">Hold Space/W (or WASD in Solo) to blast neon gas &amp; propel the raft!</p>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                  <div className="font-extrabold text-purple-600 mb-0.5">2. DODGE SPIKES</div>
                  <p className="text-slate-600">One touch on walls, gates, crushers, or mines POPS the raft!</p>
                </div>
                <div className="bg-white rounded-xl p-2.5 border border-slate-200">
                  <div className="font-extrabold text-sky-600 mb-0.5">3. VOICE CHAT</div>
                  <p className="text-slate-600">Turn on your mic in Co-op rooms to coordinate &amp; yell &ldquo;BRAKE!&rdquo;</p>
                </div>
              </div>
            </div>
          ) : (
            /* CO-OP WAITING ROOM LOBBY */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 text-white rounded-2xl p-4">
                <div>
                  <div className="text-[11px] uppercase tracking-widest text-slate-400 font-bold">Room Code</div>
                  <div className="font-mono text-3xl font-extrabold tracking-widest text-lime-300">
                    {props.room.code}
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
                    Raft Crew ({props.room.players.length}/{MAX_COOP_PLAYERS} Players) — Click an empty seat to swap
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {BEAR_SLOTS.map((slot) => {
                    const occupant = props.room!.players.find((p) => p.seatIndex === slot.seatIndex);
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
                            <span>{slot.label}</span>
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
                              {p2pConnected ? "● Game connected" : "○ Connecting WebRTC..."}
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
                    <div className="font-bold text-sm text-slate-900">Live WebRTC Voice Chat</div>
                    <div className="text-xs text-slate-600">
                      {!props.micEnabled
                        ? "Click Enable Mic to talk with your raft crew"
                        : props.muted
                          ? "Microphone muted (Press V anytime)"
                          : props.localSpeaking
                            ? "Loud & clear! Crew can hear you!"
                            : "Mic active — say hi to your squad"}
                    </div>
                  </div>
                </div>
                {!props.micEnabled ? (
                  <button
                    type="button"
                    onClick={props.onEnableMic}
                    disabled={props.voiceBusy}
                    className="cartoon-btn px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 border-2 border-slate-900 font-extrabold text-sm text-slate-950"
                  >
                    {props.voiceBusy ? "Connecting…" : "Enable Mic"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={props.onToggleMute}
                    disabled={props.voiceBusy}
                    className={`cartoon-btn px-4 py-2 rounded-xl border-2 border-slate-900 font-extrabold text-sm ${
                      props.muted ? "bg-rose-400 text-white" : "bg-emerald-400 text-slate-950"
                    }`}
                  >
                    {props.muted ? "Unmute" : "Mute Mic"}
                  </button>
                )}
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
                    {canLaunch ? `LAUNCH RAFT (${props.room.players.length} PLAYERS)` : "INVITE AT LEAST ONE FRIEND"}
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
          )}
        </div>

        {/* Right Side: Global Leaderboard */}
        <div className="lg:col-span-5">
          <LeaderboardPanel refreshTrigger={props.leaderboardRefresh} />
        </div>
      </div>
    </div>
  );
}

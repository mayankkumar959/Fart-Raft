"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_MUTATORS, DEFAULT_COSMETICS, rulesKey, fixedCoopRulesKey, sanitizeCosmetics, validRulesKey, mutatorsForRulesKey, type MutatorConfig, type CosmeticsConfig } from "@/game/features/catalog";
import type { GhostSample } from "@/game/features/ghostAndRival";
import { BEAR_SLOTS, type RoomState } from "@/lib/types";
import { WebRTCManager, type GamePeerState } from "@/lib/webrtc";
import { useLiveKitVoice } from "@/lib/use-livekit-voice";
import type { GameEngine } from "@/game/GameEngine";
import { shouldAcceptRoomUpdate } from "@/game/matchContinuity";
import type { TouchDriveInput, GameHudState, GameMode, RunFinishSummary, SoloControlScheme } from "@/game/types";
import { courseIdForRoom, isCourseId, type CourseId } from "@/lib/courseIds";
import { GameCanvas } from "@/components/GameCanvas";
import { InGameHUD } from "@/components/InGameHUD";
import { LobbyOverlay } from "@/components/LobbyOverlay";
import { VictoryModal } from "@/components/VictoryModal";

function getOrCreatePlayerId(): string {
  if (typeof window === "undefined") return "bear-ssr";
  const key = "toot_float_player_id";
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = `p_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    sessionStorage.setItem(key, id);
  }
  return id;
}

const INITIAL_HUD: GameHudState = {
  levelId: "original", courseName: "Classic Rapids", spicyTimer: 0, syncComboCount: 0, mutators: DEFAULT_MUTATORS,
  elapsedMs: 0,
  runActive: false,
  finished: false,
  checkpointIndex: 0,
  totalCheckpoints: 4,
  popsCount: 0,
  speed: 0,
  boostCharge: 1,
  boosting: false,
  boostLocked: false,
  progressPercent: 0,
  bannerText: null,
  bannerTone: "info",
  seats: [0, 1, 2, 3].map((i) => ({
    seatIndex: i,
    name: BEAR_SLOTS[i].defaultName,
    isLocal: i === 0,
    isHuman: i === 0,
    farting: false,
    braking: false,
    speaking: false,
    pressure: 1
  })) as GameHudState["seats"]
};

export default function HomePage() {
  const [playerId, setPlayerId] = useState<string>("bear-init");
  const [nickname, setNickname] = useState<string>("");
  const [inviteRoomCode, setInviteRoomCode] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState<CourseId>("original");
  const [mutators, setMutators] = useState<MutatorConfig>(DEFAULT_MUTATORS);
  const [cosmetics, setCosmetics] = useState<CosmeticsConfig>(DEFAULT_COSMETICS);
  const [topGhostPath, setTopGhostPath] = useState<GhostSample[] | null>(null);
  const [preferredSeat, setPreferredSeat] = useState<number>(0);

  const [inGame, setInGame] = useState<boolean>(false);
  const [gameMode, setGameMode] = useState<GameMode>("solo");
  const [soloScheme, setSoloScheme] = useState<SoloControlScheme>("smart");
  const [room, setRoom] = useState<RoomState | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [hud, setHud] = useState<GameHudState>(INITIAL_HUD);
  const [sfxMuted, setSfxMuted] = useState<boolean>(false);
  const [finishSummary, setFinishSummary] = useState<RunFinishSummary | null>(null);
  const [savedRun, setSavedRun] = useState<boolean>(false);
  const [saveRunError, setSaveRunError] = useState<string | null>(null);
  const [leaderboardRefresh, setLeaderboardRefresh] = useState<number>(0);

  const roomCode = room?.code ?? null;
  const activeCourseId = roomCode ? courseIdForRoom(roomCode) : selectedCourseId;
  const activeMutators = room?.mutators ?? mutators;
  const activeCosmetics = room?.cosmetics ?? cosmetics;
  const activeRules = room ? fixedCoopRulesKey(activeMutators,room.players.length) : rulesKey(activeMutators);
  useEffect(() => {
    try { setCosmetics(sanitizeCosmetics(JSON.parse(localStorage.getItem("raft_deluxe_style") ?? "null"))); } catch {}
  }, []);
  const handleCosmeticsChange = (value: CosmeticsConfig) => {
    setCosmetics(value);
    try { localStorage.setItem("raft_deluxe_style", JSON.stringify(value)); } catch {}
  };
  useEffect(() => {
    if (!inGame) return;
    let cancelled = false;
    setTopGhostPath(null);
    void fetch(`/api/leaderboard?level=${activeCourseId}&rules=${activeRules}&includeGhost=1`, {cache:"no-store"})
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (!cancelled) setTopGhostPath(data?.topGhost ?? null); }).catch(() => {});
    return () => { cancelled = true; };
  }, [inGame, activeCourseId, activeRules]);
  const voice = useLiveKitVoice(roomCode, playerId);
  const [gamePeers, setGamePeers] = useState<Record<string, GamePeerState>>({});
  const localSpeaking = Boolean(voice.speaking[playerId]);

  const engineRef = useRef<GameEngine | null>(null);
  const webrtcRef = useRef<WebRTCManager | null>(null);
  const [gameManager, setGameManager] = useState<{code:string;manager:WebRTCManager}|null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const raceTicketRef = useRef<Promise<string | null> | null>(null);
  const saveGeneration = useRef(0);
  function invalidateRunSave() {
    saveGeneration.current++;
    raceTicketRef.current = null;
    setFinishSummary(null);setSavedRun(false);setSaveRunError(null);
    runSubmittedRef.current=false;
  }
  function expireRoom(code:string) {
    if (roomRef.current?.code!==code) return;
    roomRef.current=null;
    setRoom(null);setInGame(false);setInviteRoomCode(code);
    invalidateRunSave();
    setError("Connection expired. Rejoin your room when the crew is in the lobby.");
    window.history.replaceState({}, "", `/?room=${code}`);
  }
  function acceptRoom(next: RoomState, newRoom = false): boolean {
    const previous = roomRef.current;
    if (!newRoom && !shouldAcceptRoomUpdate(previous, next)) return false;
    roomRef.current = next;
    setRoom(next);
    setGameMode("coop");
    setInGame(next.status === "playing");
    if (next.status !== "playing" || !previous || previous.matchEpoch !== next.matchEpoch) {
      invalidateRunSave();
    }
    return true;
  }
  const runSubmittedRef = useRef<boolean>(false);

  // Initialize Player ID & check invite URL (?room=CODE)
  useEffect(() => {
    const pid = getOrCreatePlayerId();
    setPlayerId(pid);
    const savedName = sessionStorage.getItem("raft_explicit_player_name");

    const params = new URLSearchParams(window.location.search);
    const levelParam = params.get("level");
    const ruleParam = params.get("rules");
    if (isCourseId(levelParam)) setSelectedCourseId(levelParam);
    if (ruleParam && validRulesKey(ruleParam)) setMutators(mutatorsForRulesKey(ruleParam));
    const inviteCode = params.get("room");
    if (inviteCode && /^[A-Z0-9]{6}$/i.test(inviteCode)) {
      setInviteRoomCode(inviteCode.toUpperCase());
      if (savedName?.trim()) { setNickname(savedName); void joinRoomByCode(inviteCode.toUpperCase(), pid, savedName, 0); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNicknameChange = (name: string) => {
    setNickname(name);
    if (typeof window !== "undefined") {
      sessionStorage.setItem("raft_explicit_player_name", name);
    }
  };

  // Keyboard shortcut V to mute/unmute Voice Chat
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || ["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === "KeyV" && roomCode) {
        void voice.toggleMic();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [roomCode, voice.toggleMic]);

  // Connect the gameplay data channels when a player joins a room.
  useEffect(() => {
    if (!roomCode || !playerId || playerId === "bear-init") return;

    const mgr = new WebRTCManager(roomCode, playerId);
    mgr.onPacket = (from, packet) => {
      engineRef.current?.handleIncomingPacket(from, packet);
    };
    mgr.onPeerStateChange = setGamePeers;
    mgr.start();
    webrtcRef.current = mgr;
    setGameManager({code:roomCode, manager:mgr});

    return () => {
      mgr.dispose();
      if (webrtcRef.current === mgr) webrtcRef.current = null;
      setGameManager(previous => previous?.manager === mgr ? null : previous);
      setGamePeers({});
    };
  }, [roomCode, playerId]);

  useEffect(() => {
    engineRef.current?.updateSpeakingMap(voice.speaking, localSpeaking);
  }, [voice.speaking, localSpeaking, inGame]);

  // Sync peers whenever room players list updates
  useEffect(() => {
    if (room && webrtcRef.current) {
      webrtcRef.current.syncRoomPlayers(room.players);
    }
  }, [room]);

  // Poll room state & send heartbeat while in a Co-op Room
  useEffect(() => {
    if (!roomCode || !playerId || playerId === "bear-init") return;
    let disposed = false;
    let pending = false;
    const interval = setInterval(async () => {
      if (pending) return;
      pending = true;
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId, action: "heartbeat" }),
          signal: AbortSignal.timeout(6500)
        });
        if (disposed || roomRef.current?.code!==roomCode) return;
        if ([401,403,404,410].includes(res.status)) { expireRoom(roomCode); return; }
        if (!res.ok) return;
        const { room: nextRoom } = await res.json() as { room: RoomState };
        if (disposed || roomRef.current?.code !== roomCode || !nextRoom) return;
        if (!nextRoom.players.some(p=>p.playerId===playerId)) { expireRoom(roomCode); return; }
        acceptRoom(nextRoom);
      } catch {
        // Retry on the next heartbeat.
      } finally {
        pending = false;
      }
    }, 1500);
    return () => {
      disposed = true;
      clearInterval(interval);
    };
  }, [roomCode, playerId]);

  const handlePlaySolo = () => {
    if (!nickname.trim()) { setError("Enter your name first."); return; }
    setError(null);
    roomRef.current = null;
    setRoom(null);
    setGameMode("solo");
    invalidateRunSave();
    setInGame(true);
  };

  const handleCreateRoom = async () => {
    if (!nickname.trim()) { setError("Enter your name first."); return; }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId,
          nickname: nickname.trim(),
          preferredSeat,
          levelId: selectedCourseId, mutators, cosmetics
        })
      });
      const data = await res.json();
      if (!res.ok || !data.room) {
        setError(data.error || "Could not create room");
      } else {
        acceptRoom(data.room, true);
        window.history.replaceState({}, "", `/?room=${data.room.code}`);
      }
    } catch {
      setError("Network error while creating room");
    } finally {
      setLoading(false);
    }
  };

  const joinRoomByCode = async (code: string, pid: string, name: string, seat: number) => {
    if (!name.trim()) { setError("Enter your name first."); return; }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: pid,
          nickname: name.trim(),
          preferredSeat: seat
        })
      });
      const data = await res.json();
      if (!res.ok || !data.room) {
        setError(data.error || "Room not found");
      } else {
        let next: RoomState = data.room;
        // A refreshed host has lost its authoritative simulation. Never launch
        // a fresh raft into an existing race; return the intact crew to lobby.
        if (next.status === "playing" && next.hostPlayerId === pid) {
          const restart = await fetch(`/api/rooms/${encodeURIComponent(next.code)}`, {
            method:"PATCH", headers:{"Content-Type":"application/json"},
            body:JSON.stringify({playerId:pid,action:"return_lobby"})
          });
          if (!restart.ok) throw new Error("Host recovery failed");
          const recovered = await restart.json();
          if (!recovered.room || recovered.room.status === "playing") throw new Error("Host recovery failed");
          next = recovered.room;
          setError("Host reconnected. Your crew is still here; launch a fresh race.");
        }
        acceptRoom(next, true);
        window.history.replaceState({}, "", `/?room=${next.code}`);
      }
    } catch {
      setError("Network error while joining room");
    } finally {
      setLoading(false);
    }
  };

  const sendRoomAction = async (
    action: "toggle_ready" | "change_seat" | "start_game" | "return_lobby" | "leave",
    seatIndex?: number
  ) => {
    if (!room) return;
    const actionCode = room.code;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(room.code)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, action, seatIndex })
      });
      if (roomRef.current?.code !== actionCode) return;
      if ([401,404,410].includes(res.status) && action !== "leave") { expireRoom(actionCode); return; }
      if (action === "leave") {
        roomRef.current = null;
        setRoom(null);
        setInviteRoomCode("");
        setInGame(false);
        invalidateRunSave();
        window.history.replaceState({}, "", "/");
        return;
      }
      if (!res.ok && action === "start_game") {
        const result = await res.json();
        setError(result.error || "Could not launch the raft.");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data.room) {
          acceptRoom(data.room);
          if (action === "start_game") setError(null);
        }
      }
    } catch {
      // Ignore
    }
  };

  const handleBackToLobby = () => {
    if (room) {
      void sendRoomAction(room.hostPlayerId === playerId ? "return_lobby" : "leave");
    } else {
      setInGame(false);
    }
    setFinishSummary(null);
  };

  const handleRunStarted = useCallback(() => {
    const currentRoom = roomRef.current;
    if (gameMode === "coop" && currentRoom?.hostPlayerId!==playerId) return;
    const body={action:"start",mode:gameMode,roomCode:currentRoom?.code??null,playerId,nickname,
      levelId:activeCourseId,mutators:activeMutators,matchEpoch:currentRoom?.matchEpoch??0};
    raceTicketRef.current=(async()=>{
      // A token request never stalls local gameplay.
      for(let attempt=0;attempt<2;attempt++){
        try{
          const res=await fetch("/api/leaderboard",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(3500)});
          if(res.ok){const data=await res.json();return typeof data.ticket==="string"?data.ticket:null;}
          if(res.status<500)return null;
        }catch{}
      }
      return null;
    })();
  },[gameMode,playerId,nickname,activeCourseId,activeMutators]);

  const handleRunFinished = useCallback(
    async (summary: RunFinishSummary) => {
      setFinishSummary(summary);
      if (runSubmittedRef.current) return;
      const isHostLocal = gameMode === "solo" || roomRef.current?.hostPlayerId === playerId;
      if (!isHostLocal) return;
      runSubmittedRef.current = true;
      const generation=saveGeneration.current;
      const saveError=()=>{if(saveGeneration.current===generation)setSaveRunError("Race completed, but the leaderboard could not verify or save this run.");};
      try {
        const ticket=await raceTicketRef.current;
        if(!ticket){saveError();return;}
        const body=JSON.stringify({ticket,timeMs:summary.timeMs,popsCount:summary.popsCount,ghostPath:summary.ghostPath});
        for(let attempt=0;attempt<3;attempt++){
          try{
            const res=await fetch("/api/leaderboard",{method:"POST",headers:{"Content-Type":"application/json"},body,signal:AbortSignal.timeout(5000)});
            if (res.ok) {
              if(saveGeneration.current===generation)setSavedRun(true);
              setLeaderboardRefresh(c=>c+1);
              return;
            }
            if(res.status<500)break;
          }catch{}
          await new Promise(resolve=>setTimeout(resolve,350*(attempt+1)));
        }
        saveError();
      }catch{saveError();}
    },[gameMode,playerId]
  );

  const meInRoom = room?.players.find((p) => p.playerId === playerId);
  const localSeatIndex = gameMode === "solo" ? 0 : meInRoom?.seatIndex ?? 0;
  const isHost = gameMode === "solo" || room?.hostPlayerId === playerId;
  const guestPings = Object.values(gamePeers).flatMap((peer) => peer.pingMs === null ? [] : [peer.pingMs]);
  const pingMs = isHost
    ? guestPings.length ? Math.max(...guestPings) : null
    : gamePeers[room?.hostPlayerId ?? ""]?.pingMs ?? null;

  const clearRunResult = useCallback(() => { invalidateRunSave(); }, []);

  const handleTouchInput = useCallback((input: TouchDriveInput) => {
    engineRef.current?.setTouchControls(input);
  }, []);

  return (
    <main className="fixed inset-0 overflow-hidden bg-sky-400">
      {/* Live 3D Game Engine Canvas */}
      {inGame && (
        <GameCanvas
          mode={gameMode}
          levelId={activeCourseId}
          mutators={activeMutators} cosmetics={activeCosmetics} topGhostPath={topGhostPath}
          localPlayerId={playerId}
          localNickname={nickname}
          localSeatIndex={localSeatIndex}
          isHost={isHost}
          roomPlayers={room?.players ?? []}
          soloScheme={soloScheme}
          matchEpoch={room?.matchEpoch ?? 0}
          webrtc={gameManager?.code === roomCode ? gameManager.manager : null}
          engineRef={engineRef}
          sfxMuted={sfxMuted}
          onExitToLobby={handleBackToLobby}
          onHudUpdate={setHud}
          onRunReset={clearRunResult}
          onRunStarted={handleRunStarted}
          onRunFinished={(s) => void handleRunFinished(s)}
        />
      )}

      {/* In-Game HUD */}
      {inGame && (
        <InGameHUD
          hud={hud}
          mode={gameMode}
          roomCode={room?.code ?? null}
          soloScheme={soloScheme}
          isHost={isHost}
          sfxMuted={sfxMuted}
          micEnabled={voice.joined}
          micMuted={voice.muted}
          speakerEnabled={voice.speakerEnabled}
          onToggleSpeaker={() => void voice.toggleSpeaker()}
          connectedPeersCount={voice.peerCount}
          pingMs={pingMs}
          voiceBusy={voice.busy}
          voiceError={voice.error}
          voiceAudioBlocked={voice.audioBlocked}
          onResumeVoiceAudio={voice.resumeAudio}
          onToggleSoloScheme={() => setSoloScheme((s) => (s === "smart" ? "chaos" : "smart"))}
          onToggleSfx={() => setSfxMuted((muted) => !muted)}
          onEnableOrToggleMic={() => void voice.toggleMic()}
          onRestart={() => engineRef.current?.resetFullRun()}
          onExitToLobby={handleBackToLobby}
          onTouchControls={handleTouchInput}
          onCallout={id => engineRef.current?.triggerLocalCallout(id)}
        />
      )}

      {/* Lobby / Title Screen */}
      {!inGame && (
        <LobbyOverlay
          nickname={nickname}
          inviteRoomCode={inviteRoomCode}
          onNicknameChange={handleNicknameChange}
          preferredSeat={preferredSeat}
          selectedCourseId={selectedCourseId}
          mutators={mutators} onMutatorsChange={setMutators}
          cosmetics={cosmetics} onCosmeticsChange={handleCosmeticsChange}
          onCourseChange={setSelectedCourseId}
          onPreferredSeatChange={setPreferredSeat}
          room={room}
          localPlayerId={playerId}
          loading={loading}
          error={error ?? voice.error}
          micEnabled={voice.joined}
          muted={voice.muted}
          speakerEnabled={voice.speakerEnabled}
          onToggleSpeaker={() => void voice.toggleSpeaker()}
          localSpeaking={localSpeaking}
          gamePeers={gamePeers}
          speakingByPlayer={voice.speaking}
          voiceBusy={voice.busy}
          voiceAudioBlocked={voice.audioBlocked}
          onResumeVoiceAudio={voice.resumeAudio}
          leaderboardRefresh={leaderboardRefresh}
          onPlaySolo={handlePlaySolo}
          onCreateRoom={() => void handleCreateRoom()}
          onJoinRoom={(code) => void joinRoomByCode(code, playerId, nickname, preferredSeat)}
          onToggleReady={() => void sendRoomAction("toggle_ready")}
          onChangeSeat={(seat) => void sendRoomAction("change_seat", seat)}
          onStartCoopGame={() => void sendRoomAction("start_game")}
          onLeaveRoom={() => void sendRoomAction("leave")}
          onEnableMic={() => void voice.toggleMic()}
          onToggleMute={() => void voice.toggleMic()}
        />
      )}

      {/* Victory Modal */}
      {inGame && finishSummary && (
        <VictoryModal
          summary={finishSummary}
          savedToLeaderboard={savedRun}
          saveError={saveRunError}
          onPlayAgain={isHost ? () => engineRef.current?.resetFullRun() : undefined}
          onBackToLobby={handleBackToLobby}
        />
      )}
    </main>
  );
}

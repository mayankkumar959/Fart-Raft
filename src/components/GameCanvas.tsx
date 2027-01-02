"use client";

import { useEffect, useRef, useState } from "react";
import type { CosmeticsConfig, MutatorConfig } from "@/game/features/catalog";
import type { GhostSample } from "@/game/features/ghostAndRival";
import type { RoomPlayer } from "@/lib/types";
import type { WebRTCManager } from "@/lib/webrtc";
import { GameEngine } from "@/game/GameEngine";
import type { GameHudState, GameMode, RunFinishSummary, SoloControlScheme } from "@/game/types";

interface GameCanvasProps {
  mode: GameMode;
  matchEpoch: number;
  levelId: import("@/lib/courseIds").CourseId;
  mutators: MutatorConfig; cosmetics: CosmeticsConfig; topGhostPath: GhostSample[] | null;
  localPlayerId: string;
  localNickname: string;
  localSeatIndex: number;
  isHost: boolean;
  roomPlayers: RoomPlayer[];
  soloScheme: SoloControlScheme;
  webrtc: WebRTCManager | null;
  engineRef: React.MutableRefObject<GameEngine | null>;
  sfxMuted: boolean;
  onExitToLobby: () => void;
  onHudUpdate: (hud: GameHudState) => void;
  onRunReset: () => void;
  onRunStarted: () => void;
  onRunFinished: (summary: RunFinishSummary) => void;
}

export function GameCanvas({
  mode, matchEpoch,
  levelId, mutators, cosmetics, topGhostPath,
  localPlayerId,
  localNickname,
  localSeatIndex,
  isHost,
  roomPlayers,
  soloScheme,
  webrtc,
  engineRef,
  sfxMuted,
  onExitToLobby,
  onHudUpdate,
  onRunReset,
  onRunStarted,
  onRunFinished
}: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [graphicsError, setGraphicsError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [mustReturnLobby, setMustReturnLobby] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let engine: GameEngine;
    try {
      engine = new GameEngine({
        container: el,
        mode, matchEpoch,
        levelId, mutators, cosmetics, topGhostPath,
        localPlayerId,
        localNickname,
        localSeatIndex,
        isHost,
        roomPlayers,
        soloScheme,
        webrtc,
        onHudUpdate,
        onRunReset,
        onRunStarted,
        onRunFinished
      });
    } catch {
      setGraphicsError("Your browser couldn’t start 3D graphics.");
      return;
    }
    engine.sound.setMuted(sfxMuted);
    engineRef.current = engine;

    const canvas = el.querySelector("canvas");
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      canvas?.removeEventListener("webglcontextlost", onContextLost);
      engine.dispose();
      engineRef.current = null;
    };
    function onContextLost(event: Event) {
      event.preventDefault();
      stop();
      if (mode === "coop" && isHost) {
        // Losing the host engine loses authoritative state. Return the crew to
        // lobby instead of letting Retry start a different world in this run.
        setMustReturnLobby(true);
        onExitToLobby();
      }
      setGraphicsError("The browser paused 3D graphics.");
    }
    canvas?.addEventListener("webglcontextlost", onContextLost);

    return stop;
    // Intentionally mount engine once per active match session or explicit graphics retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, levelId, localPlayerId, matchEpoch, attempt]);

  useEffect(() => { engineRef.current?.setTopGhostPath(topGhostPath); }, [topGhostPath, attempt, engineRef]);
  useEffect(() => { engineRef.current?.setNetworkManager(webrtc); }, [webrtc, attempt, engineRef]);

  useEffect(() => {
    engineRef.current?.sound.setMuted(sfxMuted);
  }, [sfxMuted, engineRef]);

  useEffect(() => {
    engineRef.current?.updateRoomPlayers(roomPlayers, isHost, localSeatIndex);
  }, [roomPlayers, isHost, localSeatIndex, engineRef]);

  useEffect(() => {
    engineRef.current?.setSoloScheme(soloScheme);
  }, [soloScheme, engineRef]);

  return (
    <>
      <div ref={containerRef} className="fixed inset-0 z-10 touch-none cursor-pointer" />
      {graphicsError && (
        <div className="game-safe-area fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-slate-950/80">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 p-5 text-white" role="alert">
            <p className="text-lg font-bold">{graphicsError}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {!mustReturnLobby && <button type="button" className="min-h-11 rounded-xl bg-lime-300 px-4 font-bold text-slate-950"
                onClick={() => { setGraphicsError(null); setAttempt((previous) => previous + 1); }}>
                Retry graphics
              </button>}
              <button type="button" className="min-h-11 rounded-xl border border-white/40 px-4 font-bold" onClick={onExitToLobby}>
                Back to lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

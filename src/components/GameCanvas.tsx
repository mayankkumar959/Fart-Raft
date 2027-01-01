"use client";

import { useEffect, useRef } from "react";
import type { RoomPlayer } from "@/lib/types";
import type { WebRTCManager } from "@/lib/webrtc";
import { GameEngine } from "@/game/GameEngine";
import type { GameHudState, GameMode, RunFinishSummary, SoloControlScheme } from "@/game/types";

interface GameCanvasProps {
  mode: GameMode;
  localPlayerId: string;
  localNickname: string;
  localSeatIndex: number;
  isHost: boolean;
  roomPlayers: RoomPlayer[];
  soloScheme: SoloControlScheme;
  webrtc: WebRTCManager | null;
  engineRef: React.MutableRefObject<GameEngine | null>;
  onHudUpdate: (hud: GameHudState) => void;
  onRunFinished: (summary: RunFinishSummary) => void;
}

export function GameCanvas({
  mode,
  localPlayerId,
  localNickname,
  localSeatIndex,
  isHost,
  roomPlayers,
  soloScheme,
  webrtc,
  engineRef,
  onHudUpdate,
  onRunFinished
}: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const engine = new GameEngine({
      container: el,
      mode,
      localPlayerId,
      localNickname,
      localSeatIndex,
      isHost,
      roomPlayers,
      soloScheme,
      webrtc,
      onHudUpdate,
      onRunFinished
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Intentionally mount engine once per active match session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, localPlayerId]);

  useEffect(() => {
    engineRef.current?.updateRoomPlayers(roomPlayers, isHost, localSeatIndex);
  }, [roomPlayers, isHost, localSeatIndex, engineRef]);

  useEffect(() => {
    engineRef.current?.setSoloScheme(soloScheme);
  }, [soloScheme, engineRef]);

  return <div ref={containerRef} className="fixed inset-0 w-full h-full z-10 cursor-pointer" />;
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Room, RemoteTrack } from "livekit-client";

interface VoiceState {
  joined: boolean;
  muted: boolean;
  busy: boolean;
  audioBlocked: boolean;
  speaking: Record<string, boolean>;
  peerCount: number;
  error: string | null;
}

const INITIAL_STATE: VoiceState = {
  joined: false,
  muted: true,
  busy: false,
  audioBlocked: false,
  speaking: {},
  peerCount: 0,
  error: null
};

export function useLiveKitVoice(code: string | null, playerId: string) {
  const [state, setState] = useState(INITIAL_STATE);
  const roomRef = useRef<Room | null>(null);
  const generation = useRef(0);
  const pending = useRef(false);

  useEffect(() => {
    setState(INITIAL_STATE);
    return () => {
      generation.current++;
      pending.current = false;
      const room = roomRef.current;
      roomRef.current = null;
      if (room) void room.disconnect().catch(() => {});
    };
  }, [code, playerId]);

  const toggleMic = useCallback(async () => {
    if (!code || pending.current) return;
    const attempt = generation.current;
    pending.current = true;
    setState((previous) => ({ ...previous, busy: true, error: null }));
    let room = roomRef.current;
    try {
      if (!room) {
        const response = await fetch(`/api/rooms/${encodeURIComponent(code)}/voice`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId })
        });
        const credentials = await response.json();
        if (!response.ok) throw new Error(credentials.error);
        const { Room, RoomEvent, Track } = await import("livekit-client");
        if (attempt !== generation.current) return;

        const active = new Room({ disconnectOnPageLeave: true });
        roomRef.current = room = active;
        const audioTracks = new Set<RemoteTrack>();
        const sync = () => {
          if (roomRef.current !== active) return;
          const peers = Array.from(active.remoteParticipants.values());
          const talking = [active.localParticipant, ...peers].map((peer) => [peer.identity, peer.isSpeaking]);
          setState((previous) => ({
            ...previous,
            joined: active.state === "connected" || active.state === "reconnecting",
            muted: !active.localParticipant.isMicrophoneEnabled,
            audioBlocked: !active.canPlaybackAudio,
            speaking: Object.fromEntries(talking),
            peerCount: peers.length
          }));
        };
        active.on(RoomEvent.TrackSubscribed, (track) => {
          if (track.kind !== Track.Kind.Audio || roomRef.current !== active) return;
          const element = track.attach();
          element.hidden = true;
          document.body.append(element);
          audioTracks.add(track);
          sync();
        });
        active.on(RoomEvent.TrackUnsubscribed, (track) => {
          track.detach().forEach((element) => element.remove());
          audioTracks.delete(track);
          sync();
        });
        active.on(RoomEvent.Disconnected, () => {
          for (const track of audioTracks) track.detach().forEach((element) => element.remove());
          audioTracks.clear();
          if (roomRef.current === active) {
            roomRef.current = null;
            setState(INITIAL_STATE);
          }
        });
        active.on(RoomEvent.ConnectionStateChanged, sync)
          .on(RoomEvent.ActiveSpeakersChanged, sync)
          .on(RoomEvent.AudioPlaybackStatusChanged, sync)
          .on(RoomEvent.ParticipantConnected, sync)
          .on(RoomEvent.ParticipantDisconnected, sync)
          .on(RoomEvent.TrackMuted, sync)
          .on(RoomEvent.TrackUnmuted, sync);
        await active.connect(credentials.url, credentials.token);
        if (attempt !== generation.current) {
          await active.disconnect();
          return;
        }
        sync();
      }

      void room.startAudio().catch(() => {});
      await room.localParticipant.setMicrophoneEnabled(!room.localParticipant.isMicrophoneEnabled);
      if (attempt === generation.current) {
        const muted = !room.localParticipant.isMicrophoneEnabled;
        setState((previous) => ({ ...previous, muted }));
      }
    } catch (cause) {
      if (attempt !== generation.current) return;
      if (room && room.state === "disconnected") {
        roomRef.current = null;
        void room.disconnect().catch(() => {});
      }
      const permissionDenied = cause instanceof Error && cause.name === "NotAllowedError";
      const error = permissionDenied ? "Allow microphone access in your browser to talk."
        : cause instanceof Error ? cause.message : "Voice chat could not start.";
      setState((previous) => ({ ...previous, error }));
    } finally {
      if (attempt === generation.current) {
        pending.current = false;
        setState((previous) => ({ ...previous, busy: false }));
      }
    }
  }, [code, playerId]);

  function resumeAudio() {
    void roomRef.current?.startAudio().catch(() => {});
  }

  return { ...state, toggleMic, resumeAudio };
}

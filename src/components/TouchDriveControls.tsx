"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, RotateCw, Square, Wind
} from "lucide-react";
import { NEUTRAL_TOUCH_INPUT, type GameMode, type TouchDriveInput } from "@/game/types";
import styles from "./InGameHUD.module.css";

type DriveAction = "forward" | "backward" | "left" | "right" | "turnLeft" | "turnRight" | "thrust" | "brake";

interface TouchDriveControlsProps {
  mode: GameMode;
  onInput: (input: TouchDriveInput) => void;
}

export function TouchDriveControls({ mode, onInput }: TouchDriveControlsProps) {
  const held = useRef(new Map<string, DriveAction>());
  const [active, setActive] = useState<ReadonlySet<DriveAction>>(new Set());

  useEffect(() => {
    const clear = () => {
      if (!held.current.size) return;
      held.current.clear();
      setActive(new Set());
      onInput(NEUTRAL_TOUCH_INPUT);
    };
    const suspend = () => {
      if (document.hidden) clear();
    };
    const touchScreen = window.matchMedia("(pointer: coarse), (any-pointer: coarse) and (hover: none)");
    window.addEventListener("blur", clear);
    window.addEventListener("pagehide", clear);
    touchScreen.addEventListener("change", clear);
    document.addEventListener("visibilitychange", suspend);
    return () => {
      window.removeEventListener("blur", clear);
      window.removeEventListener("pagehide", clear);
      touchScreen.removeEventListener("change", clear);
      document.removeEventListener("visibilitychange", suspend);
      if (held.current.size) {
        held.current.clear();
        onInput(NEUTRAL_TOUCH_INPUT);
      }
    };
  }, [mode, onInput]);

  function update(source: string, action?: DriveAction) {
    if (action) held.current.set(source, action);
    else if (!held.current.delete(source)) return;
    const pressed = new Set(held.current.values());
    setActive(pressed);
    onInput({
      thrust: pressed.has("thrust"),
      brake: pressed.has("brake"),
      horizontal: Number(pressed.has("right")) - Number(pressed.has("left")),
      vertical: Number(pressed.has("forward")) - Number(pressed.has("backward")),
      turn: Number(pressed.has("turnLeft")) - Number(pressed.has("turnRight"))
    });
  }

  function control(action: DriveAction, label: string, icon: ReactNode, text?: string) {
    return (
      <button
        type="button"
        data-action={action}
        data-held={active.has(action)}
        aria-label={label}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          update(`pointer:${event.pointerId}`, action);
        }}
        onPointerUp={(event) => update(`pointer:${event.pointerId}`)}
        onPointerCancel={(event) => update(`pointer:${event.pointerId}`)}
        onLostPointerCapture={(event) => update(`pointer:${event.pointerId}`)}
        onKeyDown={(event) => {
          if (event.code !== "Space" && event.code !== "Enter") return;
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) update(`key:${action}:${event.code}`, action);
        }}
        onKeyUp={(event) => {
          if (event.code !== "Space" && event.code !== "Enter") return;
          event.preventDefault();
          event.stopPropagation();
          update(`key:${action}:${event.code}`);
        }}
        onBlur={() => {
          update(`key:${action}:Space`);
          update(`key:${action}:Enter`);
        }}
      >
        {icon}{text && <span>{text}</span>}
      </button>
    );
  }

  return (
    <div className={styles.touch} aria-label="Touch controls" onContextMenu={(event) => event.preventDefault()}>
      <div className={styles.leftControls}>
        {mode === "solo" ? (
          <div className={styles.directionPad} role="group" aria-label="Move raft">
            {control("forward", "Move forward", <ArrowUp aria-hidden />)}
            {control("left", "Move left", <ArrowLeft aria-hidden />)}
            {control("right", "Move right", <ArrowRight aria-hidden />)}
            {control("backward", "Move backward", <ArrowDown aria-hidden />)}
          </div>
        ) : (
          <div className={styles.turnPad} role="group" aria-label="Turn raft">
            {control("turnLeft", "Turn left", <RotateCcw aria-hidden />)}
            {control("turnRight", "Turn right", <RotateCw aria-hidden />)}
          </div>
        )}
      </div>
      <div className={styles.actionPad} role="group" aria-label="Raft actions">
        {mode === "solo" && (
          <div className={styles.turnPad} role="group" aria-label="Turn raft">
            {control("turnLeft", "Turn left", <RotateCcw aria-hidden />)}
            {control("turnRight", "Turn right", <RotateCw aria-hidden />)}
          </div>
        )}
        <div className={styles.mainActions}>
          {control("brake", "Brake", <Square aria-hidden />, "Brake")}
          {control("thrust", "Thrust", <Wind aria-hidden />, "Thrust")}
        </div>
      </div>
    </div>
  );
}

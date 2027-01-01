"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, RotateCw, Zap, Flame, Volume2, VolumeX, X } from "lucide-react";
import { NEUTRAL_TOUCH_INPUT, type GameMode, type TouchDriveInput } from "@/game/types";
import { screenTilt, tiltDirection } from "@/game/tiltSteering";
import { composeTouchInput, type DriveAction } from "@/game/touchDrive";
import styles from "./InGameHUD.module.css";

type Steering = "manual" | "gyro";
type PermissionConstructor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<"granted" | "denied"> };

interface TouchDriveControlsProps {
  mode: GameMode;
  onInput: (input: TouchDriveInput) => void;
  settingsOpen: boolean;
  onCloseSettings: () => void;
  sfxMuted: boolean;
  onToggleSfx: () => void;
  boostCharge: number;
  boosting: boolean;
  boostLocked: boolean;
  directionArrow?: string;
  directionLabel?: string;
}

export function TouchDriveControls({ mode, onInput, settingsOpen, onCloseSettings, sfxMuted, onToggleSfx, boostCharge, boosting, boostLocked, directionArrow, directionLabel }: TouchDriveControlsProps) {
  const held = useRef(new Map<string, DriveAction>());
  const [active, setActive] = useState<ReadonlySet<DriveAction>>(new Set());
  const [steering, setSteering] = useState<Steering>("manual");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [tilt, setTilt] = useState<-1 | 0 | 1>(0);
  const steeringRef = useRef<Steering>("manual");
  const direction = useRef<-1 | 0 | 1>(0);
  const center = useRef<number | null>(null);
  const lastSensor = useRef<number>(0);
  const permissionAttempt = useRef(0);
  const mounted = useRef(true);
  const suspended = useRef(false);
  const lastInput = useRef<TouchDriveInput>(NEUTRAL_TOUCH_INPUT);
  const settingsRef = useRef(settingsOpen);

  function emit() {
    const pressed = new Set(held.current.values());
    const gyro = steeringRef.current === "gyro" ? direction.current : null;
    const next = composeTouchInput(mode, pressed, gyro);
    const before = lastInput.current;
    if (Object.keys(next).some(key => next[key as keyof TouchDriveInput] !== before[key as keyof TouchDriveInput])) {
      lastInput.current = next;
      onInput(next);
    }
  }

  function clear() {
    held.current.clear();
    direction.current = 0;
    center.current = null;
    setActive(new Set());
    setTilt(0);
    lastInput.current = NEUTRAL_TOUCH_INPUT;
    onInput(NEUTRAL_TOUCH_INPUT);
  }

  function setManual(message = "") {
    ++permissionAttempt.current;
    setPending(false);
    steeringRef.current = "manual";
    setSteering("manual");
    setNotice(message);
    clear();
  }

  async function enableGyro() {
    if (steeringRef.current === "gyro" || pending) return;
    const Orientation = window.DeviceOrientationEvent as PermissionConstructor | undefined;
    if (!window.isSecureContext || !Orientation) {
      setManual("Tilt not available. Use Manual.");
      return;
    }
    const attempt = ++permissionAttempt.current;
    setPending(true);
    clear();
    try {
      // iOS requires this call directly inside the button gesture.
      if (typeof Orientation.requestPermission === "function" && await Orientation.requestPermission() !== "granted") {
        if (mounted.current && attempt === permissionAttempt.current) setManual("Motion permission denied. Use Manual.");
        return;
      }
      if (!mounted.current || attempt !== permissionAttempt.current) return;
      lastSensor.current = performance.now();
      suspended.current = document.hidden;
      steeringRef.current = "gyro";
      setSteering("gyro");
      setPending(false);
      setNotice("Hold phone comfortably to center.");
    } catch {
      if (mounted.current && attempt === permissionAttempt.current) setManual("Motion unavailable. Use Manual.");
    }
  }

  useEffect(() => {
    mounted.current = true;
    lastInput.current = NEUTRAL_TOUCH_INPUT;
    const suspend = () => {
      suspended.current = true;
      clear();
    };
    const resume = () => {
      suspended.current = document.hidden;
      center.current = null;
      lastSensor.current = performance.now();
    };
    const onVisibility = () => document.hidden ? suspend() : resume();
    const touchScreen = window.matchMedia("(pointer: coarse), (any-pointer: coarse) and (hover: none)");
    function onOrientation(event: DeviceOrientationEvent) {
      if (steeringRef.current !== "gyro" || suspended.current || document.hidden || settingsRef.current) return;
      const legacy = (window as Window & { orientation?: number }).orientation;
      const angle = window.screen.orientation?.angle ?? (typeof legacy === "number" ? legacy : 0);
      const value = screenTilt(event.beta, event.gamma, angle);
      if (value === null) return;
      lastSensor.current = performance.now();
      if (center.current === null) {
        center.current = value;
        setNotice("");
        return;
      }
      const next = tiltDirection(value, center.current, direction.current);
      if (next !== direction.current) {
        direction.current = next;
        setTilt(next);
        emit();
      }
    }
    const recenter = () => clear();
    const watchdog = window.setInterval(() => {
      if (steeringRef.current !== "gyro" || document.hidden || suspended.current || settingsRef.current) return;
      const age = performance.now() - lastSensor.current;
      if (age > 2200) setManual("No motion data. Manual controls restored.");
      else if (age > 550 && direction.current !== 0) {
        direction.current = 0; center.current = null; setTilt(0); emit();
      }
    }, 180);
    window.addEventListener("deviceorientation", onOrientation);
    window.addEventListener("orientationchange", recenter);
    window.screen.orientation?.addEventListener?.("change", recenter);
    window.addEventListener("blur", suspend);
    window.addEventListener("focus", resume);
    window.addEventListener("pagehide", suspend);
    window.addEventListener("pageshow", resume);
    touchScreen.addEventListener("change", recenter);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mounted.current = false;
      ++permissionAttempt.current;
      window.clearInterval(watchdog);
      window.removeEventListener("deviceorientation", onOrientation);
      window.removeEventListener("orientationchange", recenter);
      window.screen.orientation?.removeEventListener?.("change", recenter);
      window.removeEventListener("blur", suspend);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("pageshow", resume);
      touchScreen.removeEventListener("change", recenter);
      document.removeEventListener("visibilitychange", onVisibility);
      held.current.clear();
      direction.current = 0;
      center.current = null;
      onInput(NEUTRAL_TOUCH_INPUT);
    };
    // Handlers access refs; mode and input callback are the only game dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, onInput]);

  useEffect(() => {
    settingsRef.current = settingsOpen;
    clear();
    lastSensor.current = performance.now();
    // Release held controls on opening and closing the menu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsOpen]);

  function update(source: string, action?: DriveAction) {
    if (action && settingsRef.current) return;
    if (action) held.current.set(source, action);
    else if (!held.current.delete(source)) return;
    setActive(new Set(held.current.values()));
    emit();
  }

  function control(action: DriveAction, label: string, icon: ReactNode, text?: string) {
    return (
      <button type="button" data-action={action} data-held={active.has(action)} aria-label={label} disabled={settingsOpen} data-charge={action === "boost" && (boostLocked || boostCharge < 0.25) && !boosting ? "charging" : undefined}
        onPointerDown={event => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          update(`pointer:${event.pointerId}`, action);
        }}
        onPointerUp={event => update(`pointer:${event.pointerId}`)}
        onPointerCancel={event => update(`pointer:${event.pointerId}`)}
        onLostPointerCapture={event => update(`pointer:${event.pointerId}`)}
        onKeyDown={event => {
          if (event.code !== "Space" && event.code !== "Enter") return;
          event.preventDefault(); event.stopPropagation();
          if (!event.repeat) update(`key:${action}:${event.code}`, action);
        }}
        onKeyUp={event => {
          if (event.code !== "Space" && event.code !== "Enter") return;
          event.preventDefault(); event.stopPropagation();
          update(`key:${action}:${event.code}`);
        }}
        onBlur={() => { update(`key:${action}:Space`); update(`key:${action}:Enter`); }}
      >{icon}{text && <span>{text}</span>}</button>
    );
  }

  return (
    <>
    {settingsOpen && (
      <section id="raft-game-settings" className={styles.gameSettings} aria-label="Game settings" role="dialog">
        <div className={styles.settingsHeader}>
          <strong>Game settings</strong>
          <button type="button" aria-label="Close settings" onClick={onCloseSettings}><X size={18} aria-hidden /></button>
        </div>
        <button className={styles.soundSetting} type="button" onClick={onToggleSfx} aria-pressed={!sfxMuted}>
          {sfxMuted ? <VolumeX size={20} aria-hidden /> : <Volume2 size={20} aria-hidden />}
          <span>Game sound</span><b>{sfxMuted ? "Off" : "On"}</b>
        </button>
        {mode==="solo" && <div className={styles.mobileSettings}>
          <strong>Mobile steering</strong>
          <div role="group" aria-label="Steering mode" className={styles.modePicker}>
            <button type="button" aria-pressed={steering === "manual"} onClick={() => setManual()}>Manual</button>
            <button type="button" aria-pressed={steering === "gyro"} disabled={pending} onClick={() => void enableGyro()}>{pending ? "Enabling…" : "Gyro"}</button>
            {steering === "gyro" && <button type="button" onClick={() => { center.current = null; direction.current = 0; setTilt(0); emit(); setNotice("Close settings holding phone comfortably."); }}>Recenter</button>}
          </div>
          <small>{steering === "gyro" ? "Tilt left or right. Up/down arrows and Boost stay on the right." : "Tap arrows on the left to steer."}</small>
          {notice && <p className={styles.tiltNotice} role="status">{notice}</p>}
        </div>}
      </section>
    )}
    {mode==="coop" ? <div className={styles.coopFartDock} aria-label="Co-op movement" onContextMenu={event=>event.preventDefault()}>
      <span className={styles.coopDirection}>YOUR THRUST {directionArrow ?? "↑"} · {directionLabel ?? "Fixed direction"}</span>
      {control("thrust","Hold to fart",<Flame aria-hidden />,"FART")}
      <small>Hold / Space · release to stop</small>
    </div> : <div className={styles.touch} aria-label="Touch controls" onContextMenu={event => event.preventDefault()}>
      {notice && !settingsOpen && <p className={styles.touchNotice} role="status">{notice}</p>}
      <div className={styles.leftControls}>
        {(
          <div className={styles.spinPad} role="group" aria-label="Spin raft">
            {control("turnLeft", "Spin left", <RotateCcw aria-hidden />)}
            {control("turnRight", "Spin right", <RotateCw aria-hidden />)}
          </div>
        )}
        {steering === "manual" ? (
          <div className={styles.turnPad} role="group" aria-label="Left and right steering">
            {control("left", "Move left", <ArrowLeft aria-hidden />)}
            {control("right", "Move right", <ArrowRight aria-hidden />)}
          </div>
        ) : (
          <div className={styles.tiltMeter} role="status" aria-label="Tilt steering direction" data-tilt={tilt}>
            <span data-lit={tilt < 0}>‹</span><span> TILT </span><span data-lit={tilt > 0}>›</span>
          </div>
        )}
      </div>
      <div className={styles.actionPad} role="group" aria-label="Forward and backward controls">
        <div className={styles.mainActions}>
          {control("forward", "Move forward", <ArrowUp aria-hidden />)}
          {control("backward", "Move backward", <ArrowDown aria-hidden />)}
        </div>
      </div>
      <div className={styles.boostDock} aria-label="Rechargeable boost">
        {control("boost", "Boost", <Zap aria-hidden />, "Boost")}
      </div>
    </div>}
    </>
  );
}

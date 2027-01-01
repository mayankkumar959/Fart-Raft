"use client";

import { useState } from "react";
import { Compass, Flame, Sparkles, Sliders } from "lucide-react";
import {
  COURSE_CATALOG,
  getCourseCatalogEntry,
  type CosmeticsConfig,
  type MutatorConfig
} from "@/game/features/catalog";
import { BEAR_HATS, FART_TRAILS, RAFT_SKINS } from "@/game/features/cosmetics";

interface CourseAndStylePickerProps {
  levelId: string;
  onLevelChange?: (levelId: string) => void;
  mutators: MutatorConfig;
  onMutatorsChange?: (next: MutatorConfig) => void;
  cosmetics: CosmeticsConfig;
  onCosmeticsChange: (next: CosmeticsConfig) => void;
  readOnlyCourse?: boolean;
  compact?: boolean;
}

const MUTATOR_TOGGLES: Array<{ key: keyof MutatorConfig; label: string; desc: string }> = [
  { key: "courseUpgrades", label: "Course FX+", desc: "Currents, whirlpools, logs, buoys" },
  { key: "syncCombo", label: "Sync Boost", desc: "Team timing earns a golden boost" },
  { key: "spicyPickups", label: "Spicy Chilis", desc: "Turbo flame pickups on track" },
  { key: "slipperyIce", label: "Slippery Ice", desc: "Low drag drift chaos" },
  { key: "rivalRaft", label: "Rival Raft", desc: "Bump a racing bot raft" },
  { key: "reverseCourse", label: "Reverse", desc: "Finish back to Start!" },
  { key: "ironman", label: "Ironman", desc: "One pop sends raft back to start" },
  { key: "noBrake", label: "No Brakes (Solo)", desc: "Solo only; co-op already has just FART" }
];

export function CourseAndStylePicker({
  levelId,
  onLevelChange,
  mutators,
  onMutatorsChange,
  cosmetics,
  onCosmeticsChange,
  readOnlyCourse = false,
  compact = false
}: CourseAndStylePickerProps) {
  const [tab, setTab] = useState<"course" | "style" | "mutators">("course");
  const currentCourse = getCourseCatalogEntry(levelId);

  const activeChaosCount = [
    mutators.slipperyIce,
    mutators.ironman,
    mutators.noBrake,
    mutators.reverseCourse,
    mutators.rivalRaft
  ].filter(Boolean).length;

  return (
    <div className={`rounded-2xl border-2 border-slate-900/15 bg-white/90 ${compact ? "p-3" : "p-3.5"} space-y-2.5`}>
      {/* Compact Tabs */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => setTab("course")}
          className={`py-1.5 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1 transition ${
            tab === "course" ? "bg-slate-900 text-lime-300" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          <Compass className="w-3.5 h-3.5" /> 9 Courses
        </button>
        <button
          type="button"
          onClick={() => setTab("style")}
          className={`py-1.5 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1 transition ${
            tab === "style" ? "bg-slate-900 text-sky-300" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" /> Style
        </button>
        <button
          type="button"
          onClick={() => setTab("mutators")}
          className={`py-1.5 px-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1 transition ${
            tab === "mutators" ? "bg-slate-900 text-amber-300" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          <Sliders className="w-3.5 h-3.5" /> Chaos{activeChaosCount > 0 ? ` (${activeChaosCount})` : ""}
        </button>
      </div>

      {/* Tab 1: Course Selector */}
      {tab === "course" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              {readOnlyCourse ? "Host Selected Course" : "Select River Course (9 Available)"}
            </label>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
              {currentCourse.difficulty}
            </span>
          </div>
          <select
            aria-label="Select course"
            disabled={readOnlyCourse || !onLevelChange}
            value={levelId}
            onChange={(e) => onLevelChange?.(e.target.value)}
            className="w-full rounded-xl border-2 border-slate-900/20 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-900 disabled:opacity-70"
          >
            {COURSE_CATALOG.map((c) => (
              <option key={c.levelId} value={c.levelId}>
                {c.order === 0 ? "★" : `#${c.order}`} {c.name} — {c.difficulty}
              </option>
            ))}
          </select>
          <p className="text-xs text-slate-600 leading-snug">{currentCourse.lobbyDescription}</p>
        </div>
      )}

      {/* Tab 2: Procedural Cosmetics */}
      {tab === "style" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <label className="block font-bold text-slate-600">
            Bear Hat
            <select
              disabled={readOnlyCourse} value={cosmetics.hat}
              onChange={(e) => onCosmeticsChange({ ...cosmetics, hat: e.target.value as CosmeticsConfig["hat"] })}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-900"
            >
              {BEAR_HATS.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.label} ({h.badge})
                </option>
              ))}
            </select>
          </label>
          <label className="block font-bold text-slate-600">
            Raft Skin
            <select
              disabled={readOnlyCourse} value={cosmetics.raftSkin}
              onChange={(e) =>
                onCosmeticsChange({ ...cosmetics, raftSkin: e.target.value as CosmeticsConfig["raftSkin"] })
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-900"
            >
              {RAFT_SKINS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-bold text-slate-600">
            Fart Trail
            <select
              disabled={readOnlyCourse} value={cosmetics.fartTrail}
              onChange={(e) =>
                onCosmeticsChange({ ...cosmetics, fartTrail: e.target.value as CosmeticsConfig["fartTrail"] })
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-900"
            >
              {FART_TRAILS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {/* Tab 3: Chaos Mutators */}
      {tab === "mutators" && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-orange-500" /> Chaos Mutators
            </span>
            {readOnlyCourse && <span className="text-[10px] font-semibold text-slate-400">Host controls</span>}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {MUTATOR_TOGGLES.map((m) => {
              const on = Boolean(mutators[m.key]);
              return (
                <button
                  key={m.key}
                  type="button"
                  aria-pressed={on} disabled={readOnlyCourse || !onMutatorsChange}
                  onClick={() => onMutatorsChange?.({ ...mutators, [m.key]: !on })}
                  className={`text-left px-2.5 py-1.5 rounded-xl border text-[11px] transition disabled:opacity-70 ${
                    on
                      ? "bg-amber-100 border-slate-900 text-slate-950 font-extrabold"
                      : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-400 font-semibold"
                  }`}
                  title={m.desc}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate">{m.label}</span>
                    <span className={`text-[9px] px-1 rounded ${on ? "bg-slate-900 text-lime-300" : "bg-slate-200"}`}>
                      {on ? "ON" : "OFF"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

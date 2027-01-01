"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { ArrowRight, ChevronDown, Flag, Mic, Play, Trophy, Users, Waves } from "lucide-react";
import { BEAR_SLOTS, MAX_COOP_PLAYERS, MIN_COOP_PLAYERS } from "@/lib/types";
import { COURSE_OPTIONS, courseDetails } from "@/game/levels/catalog";
import { rulesKey, type CosmeticsConfig, type MutatorConfig } from "@/game/features/catalog";
import { CourseAndStylePicker } from "./CourseAndStylePicker";
import type { CourseId } from "@/lib/courseIds";
import { LeaderboardPanel } from "./LeaderboardPanel";
import { PwaInstallButton } from "./PwaInstall";
import styles from "./RaftLanding.module.css";

interface RaftLandingProps {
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
  loading: boolean;
  error: string | null;
  leaderboardRefresh: number;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onPlaySolo: () => void;
}

export function RaftLanding(props: RaftLandingProps) {
  const [joinCode, setJoinCode] = useState(props.inviteRoomCode ?? "");
  useEffect(() => { if (props.inviteRoomCode) setJoinCode(props.inviteRoomCode); }, [props.inviteRoomCode]);
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  return (
    <div className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <span className={styles.mark}><Waves size={21} aria-hidden="true" /></span>
            Fart Raft
          </div>
          <div className={styles.headerActions}>
          <PwaInstallButton className={styles.scoreLink} />
          <button
            type="button"
            className={styles.scoreLink}
            aria-expanded={showLeaderboard}
            aria-controls="raft-landing-scores"
            onClick={() => setShowLeaderboard((open) => !open)}
          >
            <Trophy size={16} aria-hidden="true" /> Leaderboard
          </button>
          </div>
        </header>

        {showLeaderboard && (
          <section id="raft-landing-scores" className={styles.scores} aria-label="Speedrun leaderboard">
            <LeaderboardPanel refreshTrigger={props.leaderboardRefresh} courseId={props.selectedCourseId} ruleKey={rulesKey(props.mutators)} chooseCrew />
          </section>
        )}

        <section className={styles.hero} aria-labelledby="raft-title">
          <div className={styles.intro}>
            <div className={styles.eyebrow}><Flag size={14} aria-hidden="true" /> 9 rivers · 1 ridiculous raft</div>
            <h1 id="raft-title" className={styles.title}>Fart <span>Raft</span></h1>
            <p className={styles.tagline}>Big toots.<br />Bigger teamwork.</p>
            <p className={styles.description}>Race through wild rivers with friends, grab spicy pickups, style your raft, and try wild chaos modes.</p>
            <ul className={styles.features} aria-label="Game features">
              <li><Users size={16} aria-hidden="true" /> {MIN_COOP_PLAYERS}–{MAX_COOP_PLAYERS} players</li>
              <li><Mic size={16} aria-hidden="true" /> Voice chat</li>
              <li><Flag size={16} aria-hidden="true" /> 9 courses</li>
            </ul>

          </div>
            <div className={styles.controls}>
              <div className={styles.cardHead}><strong>Ready to raft?</strong><span>Solo or with friends</span></div>
              <form onSubmit={(event) => { event.preventDefault(); if (!props.loading) props.onCreateRoom(); }}>
                <div className={styles.identity}>
                  <label>
                    Your name
                    <input
                      name="nickname"
                      autoComplete="off"
                      required
                      maxLength={16}
                      value={props.nickname}
                      onChange={(event) => props.onNicknameChange(event.target.value)}
                      placeholder="Enter your name"
                    />
                  </label>
                  <label>
                    Pick a bear
                    <select
                      value={props.preferredSeat}
                      onChange={(event) => props.onPreferredSeatChange(Number(event.target.value))}
                    >
                      {BEAR_SLOTS.map((slot) => (
                        <option key={slot.key} value={slot.seatIndex}>{slot.label}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <CourseAndStylePicker levelId={props.selectedCourseId} onLevelChange={id => props.onCourseChange(id as CourseId)}
                  mutators={props.mutators} onMutatorsChange={props.onMutatorsChange}
                  cosmetics={props.cosmetics} onCosmeticsChange={props.onCosmeticsChange} compact />
                <p className="text-[11px] text-slate-600 mt-1.5">Course, style and chaos rules apply to everyone in a new co-op room.</p>
                <div className={styles.launchActions}>
                  <button type="submit" className={styles.create} disabled={props.loading || !props.nickname.trim()}>
                    <Users size={18} aria-hidden="true" /> Create Co-op <ArrowRight size={17} aria-hidden="true" />
                  </button>
                  <button type="button" className={styles.solo} disabled={props.loading || !props.nickname.trim()} onClick={props.onPlaySolo}>
                    <Play size={17} aria-hidden="true" /> Play Solo
                  </button>
                </div>
              </form>

              <div className={styles.joinDivider}><span>Have an invite code?</span></div>
              <form className={styles.join} onSubmit={(event) => {
                event.preventDefault();
                if (!props.loading && joinCode.length === 6) props.onJoinRoom(joinCode);
              }}>
                <input
                  aria-label="Room code"
                  name="room-code"
                  maxLength={6}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  value={joinCode}
                  onChange={(event) => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                  placeholder="Room code"
                />
                <button type="submit" disabled={props.loading || !props.nickname.trim() || joinCode.length !== 6}>Join Room</button>
              </form>
              {props.error && <p className={styles.error} role="alert">{props.error}</p>}

              <div className={styles.quickActions}>
                <details>
                  <summary>How to play <ChevronDown size={15} aria-hidden="true" /></summary>
                  <p>Co-op: hold the FART button or Space to push opposite your fixed bear. Combine pushes with 3–6 friends; nobody can steer the entire raft alone. Solo practice keeps arrows, gyro and rechargeable boost.</p>
                </details>
              </div>
            </div>

          <div className={styles.art}>
            <div className={styles.riverBadge}><Waves size={21} aria-hidden="true" /><span>TOOT<br />TO THE TOP!</span></div>
            <Image
              src="/raft-crew.webp"
              alt="Six colorful bears in a round inflatable raft on blue water"
              width={900}
              height={820}
              sizes="(max-width: 760px) 85vw, 48vw"
              preload
            />
            <div className={styles.artCaption}><span className={styles.onlineDot} /> THE CREW IS READY <span>·</span> MAKE A SPLASH</div>
          </div>
        </section>

        <footer className={styles.footer}>
          <span className={styles.swatches} aria-hidden="true">
            {BEAR_SLOTS.map((slot) => <i key={slot.key} style={{ backgroundColor: slot.accentHex }} />)}
          </span>
          Play in your browser or install on your home screen. Invite friends with a room link.
        </footer>
      </div>
    </div>
  );
}

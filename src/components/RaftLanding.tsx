"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowRight, ChevronDown, Mic, Play, Trophy, Users, Waves } from "lucide-react";
import { BEAR_SLOTS, MAX_COOP_PLAYERS, MIN_COOP_PLAYERS } from "@/lib/types";
import { COURSE_OPTIONS, courseDetails } from "@/game/levels/catalog";
import type { CourseId } from "@/lib/courseIds";
import { LeaderboardPanel } from "./LeaderboardPanel";
import { PwaInstallButton } from "./PwaInstall";
import styles from "./RaftLanding.module.css";

interface RaftLandingProps {
  nickname: string;
  onNicknameChange: (name: string) => void;
  preferredSeat: number;
  selectedCourseId: CourseId;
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
  const [joinCode, setJoinCode] = useState("");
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
            <LeaderboardPanel refreshTrigger={props.leaderboardRefresh} courseId={props.selectedCourseId} />
          </section>
        )}

        <section className={styles.hero} aria-labelledby="raft-title">
          <div className={styles.intro}>
            <h1 id="raft-title" className={styles.title}>Fart <span>Raft</span></h1>
            <p className={styles.tagline}>Steer together.<br />Try to stay afloat.</p>
            <p className={styles.description}>Get your crew through a river full of spikes, swinging gates and crushers. Your only engine? Team-powered toots.</p>
            <ul className={styles.features} aria-label="Game features">
              <li><Users size={16} aria-hidden="true" /> {MIN_COOP_PLAYERS}–{MAX_COOP_PLAYERS} players</li>
              <li><Mic size={16} aria-hidden="true" /> Voice chat</li>
            </ul>

            <div className={styles.controls}>
              <form onSubmit={(event) => { event.preventDefault(); if (!props.loading) props.onCreateRoom(); }}>
                <div className={styles.identity}>
                  <label>
                    Your name
                    <input
                      name="nickname"
                      autoComplete="nickname"
                      maxLength={16}
                      value={props.nickname}
                      onChange={(event) => props.onNicknameChange(event.target.value)}
                      placeholder="e.g. Bubble"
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
                <label className={styles.courseChoice}>
                  <span>Choose a course <small>{courseDetails(props.selectedCourseId).difficulty}</small></span>
                  <select value={props.selectedCourseId} disabled={props.loading} onChange={event => props.onCourseChange(event.target.value as CourseId)}>
                    {COURSE_OPTIONS.map((course, index) => (
                      <option key={course.levelId} value={course.levelId}>{index + 1}. {course.name}</option>
                    ))}
                  </select>
                  <p>{courseDetails(props.selectedCourseId).lobbyDescription}</p>
                </label>
                <button type="submit" className={styles.create} disabled={props.loading}>
                  Create Co-op Room <ArrowRight size={20} aria-hidden="true" />
                </button>
              </form>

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
                <button type="submit" disabled={props.loading || joinCode.length !== 6}>Join Room</button>
              </form>
              {props.error && <p className={styles.error} role="alert">{props.error}</p>}

              <div className={styles.quickActions}>
                <button type="button" disabled={props.loading} onClick={props.onPlaySolo}>
                  <Play size={15} aria-hidden="true" /> Play Solo
                </button>
                <details>
                  <summary>How to play <ChevronDown size={15} aria-hidden="true" /></summary>
                  <p>On a phone, steer with left/right arrows or Gyro, use up/down on the right and Boost above the crew. On a keyboard, press Space to thrust, A/D to turn, S to brake and B for boost. Use voice chat in co-op.</p>
                </details>
              </div>
            </div>
          </div>

          <div className={styles.art}>
            <Image
              src="/raft-crew.webp"
              alt="Six colorful bears in a round inflatable raft on blue water"
              width={900}
              height={820}
              sizes="(max-width: 760px) 85vw, 48vw"
              preload
            />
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

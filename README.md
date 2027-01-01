# Fart Raft — 4-Player Co-op

A 3D cartoon 4-player co-op inflatable-raft obstacle course built with **Next.js (App Router)**, **Three.js**, **TypeScript**, **Tailwind CSS**, **WebRTC Voice Chat & P2P Multiplayer**, and **Neon PostgreSQL**, with **Vercel** configuration.

## Features
- **Co-op Raft Physics**: 4 chubby 3D bears seated at 90° around an inflatable raft — farting blasts toxic neon-green gas clouds outward and propels the raft in the opposite direction!
- **5-Zone River Obstacle Course**:
  1. Calm Start Lagoon with Lily Pads & Wooden **START** Archway
  2. Spiked Canal Straightaway & Hairpin S-Curves with Corner Boulders
  3. **Twin Smashing Spiked Double Gates** on offset timers
  4. **Overhead Dropping Spiked Crushers** & Patrolling **Floating Spiked Mines**
  5. Final Gauntlet, **FINISH** Archway & Confetti Celebration
- **100% Procedural Web Audio SFX (Zero Missing Files)**: 6 distinct comedic fart synthesizers (pitch-tuned per bear!), water ambience, splashes, gate clanks, crusher slams, balloon-POP explosion + slide whistle, checkpoint chimes, and victory fanfare.
- **Live Peer-to-Peer WebRTC Voice Chat**: Enable your mic in the lobby or mid-game (`V` to mute/unmute) with live speaking indicators on 3D bear nametags and HUD.
- **Neon PostgreSQL Integration**: Auto-initializes `rooms`, `room_players`, `webrtc_signals`, and `leaderboard_runs` tables automatically on first request (plus local in-memory fallback if `DATABASE_URL` is not yet configured).
- **Instant Solo Mode**: Play immediately with **Smart WASD** steering or **4-Bear Chaos** mode!

## Quick Start (Local)
```bash
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

## Database Setup (Neon PostgreSQL)
1. Create a free database at [https://console.neon.tech](https://console.neon.tech).
2. Copy the PostgreSQL connection string (`postgresql://...sslmode=require`).
3. Add it as `DATABASE_URL` in `.env.local` (or Vercel Environment Variables).
4. Tables are created **automatically** on the first API call, or you can manually run `db/schema.sql` in the Neon SQL Editor.

## Deploy to Vercel
1. Push this folder to a GitHub repository (or run `npx vercel`).
2. Import the repository in [Vercel](https://vercel.com/new).
3. Add Environment Variable: `DATABASE_URL` = your Neon Postgres connection string.
4. Deploy and check `/api/health` reports `neon-postgres`. Co-op rooms and signaling need the shared database on Vercel. Local testing can use the single-process memory store.

## Voice chat setup

1. Open the app on `localhost` for local testing or on an HTTPS deployment for remote players.
2. Create a co-op room and share its invite URL. Each player clicks **Enable Mic** and grants the browser microphone permission. Press **V** to toggle mute.
3. The application exchanges WebRTC signaling through its room database. Audio and game packets travel between browsers. The built-in Google STUN servers support direct connections where possible.
4. For friends on restrictive networks, configure a TURN relay. The existing `NEXT_PUBLIC_TURN_*` options are visible in browser code. Use them only with disposable test credentials. A production TURN integration should issue short-lived credentials from a server endpoint.

The leaderboard currently trusts run times submitted by the game client. Use it as a casual score board.

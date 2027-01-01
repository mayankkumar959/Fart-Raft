# Fart Raft — 2–6 Player Co-op

A 3D cartoon 2–6 player co-op inflatable-raft obstacle course built with **Next.js (App Router)**, **Three.js**, **TypeScript**, **Tailwind CSS**, **LiveKit Voice Chat & P2P Multiplayer**, and **Neon PostgreSQL**, with **Vercel** configuration.

## Features
- **Co-op Raft Physics**: 4 chubby 3D bears seated at 90° around an inflatable raft — farting blasts toxic neon-green gas clouds outward and propels the raft in the opposite direction!
- **5-Zone River Obstacle Course**:
  1. Calm Start Lagoon with Lily Pads & Wooden **START** Archway
  2. Spiked Canal Straightaway & Hairpin S-Curves with Corner Boulders
  3. **Twin Smashing Spiked Double Gates** on offset timers
  4. **Overhead Dropping Spiked Crushers** & Patrolling **Floating Spiked Mines**
  5. Final Gauntlet, **FINISH** Archway & Confetti Celebration
- **100% Procedural Web Audio SFX (Zero Missing Files)**: 6 distinct comedic fart synthesizers (pitch-tuned per bear!), water ambience, splashes, gate clanks, crusher slams, balloon-POP explosion + slide whistle, checkpoint chimes, and victory fanfare.
- **LiveKit Voice Chat**: Enable your mic in the lobby or mid-game (`V` to mute/unmute) with live speaking indicators on 3D bear nametags and HUD.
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

## Sharing a room

On the homepage, choose **Create Co-op Room** and then **Copy Invite**. Friends can open that link to join the same room. The host can launch with 2–6 players. Solo practice keeps its four-seat controls.

## Voice chat setup

1. Add `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` from your LiveKit project to the ignored `.env.local` for local testing. Add the same variable names to the Fart Raft Vercel environment for hosted play.
2. Set `ROOM_SESSION_SECRET` to a random server-only value. The app uses it to verify the room membership cookie before issuing a microphone-only LiveKit token.
3. Open the app on `localhost` or use an HTTPS deployment. Create or join a co-op room, click **Enable Mic**, and grant microphone permission. Press **V** to toggle mute. If the browser blocks playback, use **Play voice audio**.
4. Gameplay state still uses WebRTC data channels. **Ping** shows round-trip time to the host for guests, and the highest measured guest latency for the host. The optional `NEXT_PUBLIC_TURN_*` settings apply to the game data channels. Use disposable test credentials for those browser-visible settings.

The leaderboard currently trusts run times submitted by the game client. Use it as a casual score board.

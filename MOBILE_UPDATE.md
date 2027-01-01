# Fart Raft mobile / boost / sound update
Base: a3def5e2dfbf34e9f72cd0f334a9f9f0bdf81695 (existing six-player game).
This checkpoint intentionally excludes Gemini level packs. No production commit or deployment.

## Gameplay
- Manual arrows on left; solo forward/back and thrust/brake on right; co-op thrust/brake on right, preserving seat-specific network physics.
- In-game settings: SFX on/off for desktop and mobile; mobile Manual/Gyro choice, permission flow, recenter, dead zone and automatic safe fallback when readings are unavailable.
- Boost works from its right-side touch button or B on a keyboard. Each co-op seat owns a separate host-authoritative charge; solo uses one shared charge. Full charge lasts roughly 2.5s, with 1.25s recharge delay and about 5s to refill. Depletion requires release and recharge to at least 25%; holding repeatedly cannot bypass the meter. Brake overrides boost. HUD shows the charge.
- Original non-musical fart sound effects are synthesized with irregular air pulses, flutter, filtered noise and a tapered tail. Dedicated compressor limits overlapping six-player sounds without altering LiveKit.
- Existing original course, character models, LiveKit voice, rooms and leaderboard retained.

## Verification
- `node --test tests/mobile-drive.test.mjs`: 7 tests passed (tilt projection/orientations, dead zone, combined controls, boost lock/recharge, 144 audio configurations).
- `npm run typecheck` and `npm run build`: passed.
- Isolated production server API smoke: health with memory fallback, homepage 200, six members accepted, seventh rejected, host launch accepted.
- Actual physical phone gyro, WebGL gameplay and six-device network sessions not verified; remote cloud browser could not connect to local preview. GitHub integration blocked a write with 403, so no live modifications. To integrate with levels, use this checkpoint or apply these changes to the same baseline.

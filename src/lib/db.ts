import { CLASSIC_MUTATORS, sanitizeMutators, sanitizeCosmetics, rulesKey, type MutatorConfig, type CosmeticsConfig } from "@/game/features/catalog";
import { sanitizeGhostPath, type GhostSample } from "@/game/features/ghostAndRival";
import { courseIdForRoom, coursePrefix, generateCourseRoomCode, type CourseId } from "./courseIds";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { MAX_COOP_PLAYERS, MIN_COOP_PLAYERS, isRaftSeat, type LeaderboardEntry, type RoomPlayer, type RoomState, type SignalMessage } from "./types";

let sqlClient: NeonQueryFunction<false, false> | null = null;
let schemaInitialized = false;
let schemaInitPromise: Promise<void> | null = null;

// In-memory fallback so local development works immediately even before DATABASE_URL is added
interface MemoryStore {
  rooms: Map<string, { code: string; hostPlayerId: string; status: "lobby" | "playing" | "finished"; matchEpoch: number; updatedAt: number; mutators: MutatorConfig; cosmetics: CosmeticsConfig }>;
  players: Map<string, RoomPlayer[]>;
  signals: SignalMessage[];
  nextSignalId: number;
  leaderboard: Array<LeaderboardEntry & {attemptId?:string}>;
  nextRunId: number;
}

const globalForMem = globalThis as unknown as { __tootFloatMem?: MemoryStore };
const mem: MemoryStore = globalForMem.__tootFloatMem ?? {
  rooms: new Map(),
  players: new Map(),
  signals: [],
  nextSignalId: 1,
  leaderboard: [],
  nextRunId: 1
};
globalForMem.__tootFloatMem = mem;

export function hasNeonDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 10);
}

export function getSql(): NeonQueryFunction<false, false> | null {
  if (!hasNeonDatabase()) return null;
  if (!sqlClient) {
    sqlClient = neon(process.env.DATABASE_URL!);
  }
  return sqlClient;
}

export async function ensureSchema(): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  if (schemaInitialized) return true;
  if (!schemaInitPromise) {
    schemaInitPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS rooms (
          code VARCHAR(8) PRIMARY KEY,
          host_player_id VARCHAR(64) NOT NULL,
          status VARCHAR(20) NOT NULL DEFAULT 'lobby',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS room_players (
          room_code VARCHAR(8) NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
          player_id VARCHAR(64) NOT NULL,
          nickname VARCHAR(24) NOT NULL,
          seat_index SMALLINT NOT NULL CONSTRAINT room_players_six_seats CHECK (seat_index BETWEEN 0 AND 5),
          is_ready BOOLEAN NOT NULL DEFAULT FALSE,
          is_host BOOLEAN NOT NULL DEFAULT FALSE,
          last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (room_code, player_id)
        )
      `;
      // Existing deployments used PostgreSQL's default name for the four-seat check.
      await sql`
        DO $$
        BEGIN
          PERFORM pg_advisory_xact_lock(hashtextextended('fart-raft-six-seat-migration', 0));
          IF EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'room_players'::regclass AND conname = 'room_players_seat_index_check'
          ) THEN
            ALTER TABLE room_players
              DROP CONSTRAINT room_players_seat_index_check,
              ADD CONSTRAINT room_players_six_seats CHECK (seat_index BETWEEN 0 AND 5);
          END IF;
        END
        $$
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS webrtc_signals (
          id BIGSERIAL PRIMARY KEY,
          room_code VARCHAR(8) NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
          from_player_id VARCHAR(64) NOT NULL,
          to_player_id VARCHAR(64) NOT NULL,
          signal_type VARCHAR(20) NOT NULL,
          payload JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_webrtc_signals_lookup
        ON webrtc_signals (room_code, to_player_id, id)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS leaderboard_runs (
          id BIGSERIAL PRIMARY KEY,
          room_code VARCHAR(8),
          mode VARCHAR(16) NOT NULL DEFAULT 'solo',
          team_names JSONB NOT NULL,
          time_ms INTEGER NOT NULL CHECK (time_ms > 0),
          pops_count INTEGER NOT NULL DEFAULT 0,
          player_count SMALLINT NOT NULL DEFAULT 1,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_leaderboard_best_time
        ON leaderboard_runs (time_ms ASC, created_at DESC)
      `;
      await sql`
        DO $$ BEGIN
          PERFORM pg_advisory_xact_lock(hashtextextended('fart-raft-deluxe-additive-v1', 0));
          ALTER TABLE rooms ADD COLUMN IF NOT EXISTS match_epoch INTEGER NOT NULL DEFAULT 0;
          ALTER TABLE rooms ADD COLUMN IF NOT EXISTS mutators JSONB;
          ALTER TABLE rooms ADD COLUMN IF NOT EXISTS cosmetics JSONB;
          ALTER TABLE leaderboard_runs ADD COLUMN IF NOT EXISTS rules_key VARCHAR(16) NOT NULL DEFAULT 'classic';
          ALTER TABLE leaderboard_runs ADD COLUMN IF NOT EXISTS ghost_path JSONB;
          ALTER TABLE leaderboard_runs ADD COLUMN IF NOT EXISTS attempt_id VARCHAR(36);
          CREATE UNIQUE INDEX IF NOT EXISTS idx_leaderboard_attempt ON leaderboard_runs(attempt_id);
          CREATE TABLE IF NOT EXISTS game_relay_states (room_code VARCHAR(8) NOT NULL, player_id VARCHAR(64) NOT NULL, payload JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(room_code,player_id), FOREIGN KEY(room_code,player_id) REFERENCES room_players(room_code,player_id) ON DELETE CASCADE);
        END $$`;
      schemaInitialized = true;
    })().catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }
  await schemaInitPromise;
  return true;
}

export function generateRoomCode(levelId: CourseId = "original"): string {
  return generateCourseRoomCode(levelId);
}

export async function createRoom(playerId: string, nickname: string, preferredSeat?: number, levelId: CourseId = "original", rawMutators?: unknown, rawCosmetics?: unknown): Promise<RoomState> {
  const safeName = nickname.trim().slice(0, 20) || "Bear1";
  const mutators = sanitizeMutators(rawMutators ?? CLASSIC_MUTATORS);
  const cosmetics = sanitizeCosmetics(rawCosmetics);
  const seat = isRaftSeat(preferredSeat) ? preferredSeat : 0;
  let code = generateRoomCode(levelId);
  const isNeon = await ensureSchema();
  const sql = getSql();

  if (isNeon && sql) {
    await sql`DELETE FROM rooms WHERE updated_at < NOW() - INTERVAL '6 hours'`;
    for (let attempt = 0; attempt < 12; attempt++) {
      const inserted = await sql`
        INSERT INTO rooms (code, host_player_id, status, mutators, cosmetics)
        VALUES (${code}, ${playerId}, 'lobby', ${JSON.stringify(mutators)}::jsonb, ${JSON.stringify(cosmetics)}::jsonb)
        ON CONFLICT (code) DO NOTHING RETURNING code
      `;
      if (inserted.length) {
        await sql`
          INSERT INTO room_players (room_code, player_id, nickname, seat_index, is_ready, is_host)
          VALUES (${code}, ${playerId}, ${safeName}, ${seat}, true, true)
        `;
        return (await getRoom(code))!;
      }
      code = generateRoomCode(levelId);
    }
    throw new Error("Could not allocate a room code");
  }

  for (let attempt = 0; mem.rooms.has(code); attempt++) {
    if (attempt >= 12) throw new Error("Could not allocate a room code");
    code = generateRoomCode(levelId);
  }
  mem.rooms.set(code, { code, hostPlayerId: playerId, status: "lobby", matchEpoch: 0, updatedAt: Date.now(), mutators, cosmetics });
  mem.players.set(code, [
    {
      playerId,
      nickname: safeName,
      seatIndex: seat,
      isReady: true,
      isHost: true,
      lastSeen: new Date().toISOString()
    }
  ]);
  return {
    code,
    hostPlayerId: playerId,
    status: "lobby",
    matchEpoch: 0,
    players: mem.players.get(code)!,
    dbConnected: false, mutators, cosmetics
  };
}

export async function getRoom(code: string): Promise<RoomState | null> {
  const cleanCode = code.trim().toUpperCase();
  const isNeon = await ensureSchema();
  const sql = getSql();

  if (isNeon && sql) {
    const rooms = await sql`
      SELECT code, host_player_id, status, match_epoch, mutators, cosmetics FROM rooms WHERE code = ${cleanCode} LIMIT 1
    `;
    if (rooms.length === 0) return null;

    // Prune players inactive for > 45 seconds
    const removed = await sql`
      DELETE FROM room_players
      WHERE room_code = ${cleanCode} AND last_seen < NOW() - INTERVAL '45 seconds'
      RETURNING player_id
    `;

    const playersRows = await sql`
      SELECT player_id, nickname, seat_index, is_ready, is_host, last_seen
      FROM room_players
      WHERE room_code = ${cleanCode}
      ORDER BY seat_index ASC
    `;

    const players: RoomPlayer[] = playersRows.map((r) => ({
      playerId: String(r.player_id),
      nickname: String(r.nickname),
      seatIndex: Number(r.seat_index),
      isReady: Boolean(r.is_ready),
      isHost: Boolean(r.is_host),
      lastSeen: String(r.last_seen)
    }));

    let status=(rooms[0].status as RoomState["status"])??"lobby";
    let matchEpoch = Number(rooms[0].match_epoch ?? 0);
    let hostPlayerId = String(rooms[0].host_player_id);
    if(status==="playing"&&(removed.length>0||players.length<MIN_COOP_PLAYERS||!players.some(p=>p.playerId===hostPlayerId))){
      const changed = await sql`UPDATE rooms SET status='lobby', match_epoch=match_epoch+1, updated_at=NOW() WHERE code=${cleanCode} AND status='playing' AND match_epoch=${matchEpoch} RETURNING match_epoch`;
      if (changed.length) { matchEpoch = Number(changed[0].match_epoch); status="lobby"; }
      else { return getRoom(cleanCode); }
    }
    if (players.length > 0 && !players.some((p) => p.playerId === hostPlayerId)) {
      hostPlayerId = players[0].playerId;
      await sql`UPDATE rooms SET host_player_id = ${hostPlayerId}, updated_at = NOW() WHERE code = ${cleanCode}`;
      await sql`UPDATE room_players SET is_host = (player_id = ${hostPlayerId}) WHERE room_code = ${cleanCode}`;
      players[0].isHost = true;
    }

    return {
      code: cleanCode,
      hostPlayerId,
      status,
      matchEpoch,
      players,
      dbConnected: true, mutators: sanitizeMutators(rooms[0].mutators ?? CLASSIC_MUTATORS), cosmetics: sanitizeCosmetics(rooms[0].cosmetics)
    };
  }

  const room = mem.rooms.get(cleanCode);
  if (!room) return null;
  const now = Date.now();
  const before=mem.players.get(cleanCode)??[];
  const list=before.filter(p=>!p.lastSeen||now-new Date(p.lastSeen).getTime()<45000);
  if(room.status==="playing"&&(list.length!==before.length||list.length<MIN_COOP_PLAYERS||!list.some(p=>p.playerId===room.hostPlayerId))){room.status="lobby";room.matchEpoch=(room.matchEpoch??0)+1;}
  if(list.length&&!list.some(p=>p.playerId===room.hostPlayerId)){room.hostPlayerId=list[0].playerId;for(const p of list)p.isHost=p.playerId===room.hostPlayerId;room.status="lobby";}
  mem.players.set(cleanCode, list);
  return {
    code: cleanCode,
    hostPlayerId: room.hostPlayerId,
    status: room.status,
    matchEpoch: room.matchEpoch ?? 0,
    players: list,
    dbConnected: false, mutators: room.mutators ?? CLASSIC_MUTATORS, cosmetics: sanitizeCosmetics(room.cosmetics)
  };
}

export async function joinRoom(
  code: string,
  playerId: string,
  nickname: string,
  preferredSeat?: number
): Promise<{ room: RoomState | null; error?: string }> {
  const cleanCode = code.trim().toUpperCase();
  const safeName = nickname.trim().slice(0, 20) || "Bear";
  const existing = await getRoom(cleanCode);
  if (!existing) return { room: null, error: "Room not found" };

  const current=existing.players.find(p=>p.playerId===playerId);
  if(existing.status==="playing"&&!current)return {room:null,error:"This raft is racing. Join when the crew returns to the lobby."};
  const requestedSeat = existing.status==="playing" ? current?.seatIndex??null : isRaftSeat(preferredSeat) ? preferredSeat : null;
  const full = { room: null, error: `Room is full (${MAX_COOP_PLAYERS}/${MAX_COOP_PLAYERS} players)` };
  const sql = getSql();
  if (sql) {
    // Serialize seat claims and swaps in each room. Each statement sees committed changes
    // from the previous lock holder, including simultaneous joins from a shared invite.
    const [, rows] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${cleanCode}::text, 0))`,
      sql`
        INSERT INTO room_players (room_code, player_id, nickname, seat_index, is_ready, is_host)
        SELECT room.code, ${playerId}, ${safeName}, chosen.seat, TRUE, room.host_player_id = ${playerId}
        FROM rooms AS room
        LEFT JOIN room_players AS current_player
          ON current_player.room_code = room.code AND current_player.player_id = ${playerId}
        CROSS JOIN LATERAL (
          SELECT seat
          FROM generate_series(0, ${MAX_COOP_PLAYERS - 1}::integer) AS available(seat)
          WHERE NOT EXISTS (
            SELECT 1 FROM room_players AS occupant
            WHERE occupant.room_code = room.code AND occupant.seat_index = seat
              AND occupant.player_id <> ${playerId}
          )
          ORDER BY CASE
            WHEN room.status='playing' AND seat=current_player.seat_index THEN -1
            WHEN seat = ${requestedSeat}::integer THEN 0
            WHEN seat = current_player.seat_index THEN 1
            ELSE 2
          END, seat
          LIMIT 1
        ) AS chosen
        WHERE room.code = ${cleanCode}
          AND (room.status<>'playing' OR current_player.player_id IS NOT NULL)
          AND (current_player.player_id IS NOT NULL OR (
            SELECT count(*) FROM room_players WHERE room_code = room.code
          ) < ${MAX_COOP_PLAYERS})
        ON CONFLICT (room_code, player_id)
          DO UPDATE SET nickname = EXCLUDED.nickname, seat_index = EXCLUDED.seat_index, last_seen = NOW()
        RETURNING player_id
      `
    ]);
    if (rows.length === 0) {const latest=await getRoom(cleanCode);return latest?.status==="playing"?{room:null,error:"This raft is racing. Join when the crew returns to the lobby."}:full;}
    return { room: await getRoom(cleanCode) };
  }

  const list = mem.players.get(cleanCode) ?? [];
  const alreadyIn = list.find((player) => player.playerId === playerId);
  if (!alreadyIn && list.length >= MAX_COOP_PLAYERS) return full;
  const taken = new Set(list.filter((player) => player.playerId !== playerId).map((player) => player.seatIndex));
  const available = Array.from({ length: MAX_COOP_PLAYERS }, (_, seat) => seat).filter((seat) => !taken.has(seat));
  const assignedSeat = requestedSeat !== null && available.includes(requestedSeat)
    ? requestedSeat
    : alreadyIn?.seatIndex ?? available[0];
  if (assignedSeat === undefined) return full;
  const idx = list.findIndex((p) => p.playerId === playerId);
  const entry: RoomPlayer = {
    playerId,
    nickname: safeName,
    seatIndex: assignedSeat,
    isReady: idx >= 0 ? list[idx].isReady : true,
    isHost: existing.hostPlayerId === playerId,
    lastSeen: new Date().toISOString()
  };
  if (idx >= 0) list[idx] = entry;
  else list.push(entry);
  list.sort((a, b) => a.seatIndex - b.seatIndex);
  mem.players.set(cleanCode, list);
  return { room: await getRoom(cleanCode) };
}

export async function hasActiveRoomMembers(code: string, ids: string[]): Promise<boolean> {
  const unique = [...new Set(ids)];
  const clean = code.trim().toUpperCase();
  const sql = getSql();
  if (sql) {
    await ensureSchema();
    const rows = await sql`SELECT count(*)::int AS n FROM room_players WHERE room_code=${clean} AND player_id=ANY(${unique}::text[]) AND last_seen>NOW()-INTERVAL '45 seconds'`;
    return Number(rows[0]?.n) === unique.length;
  }
  const room=await getRoom(clean);
  return Boolean(room && unique.every(id=>room.players.some(p=>p.playerId===id)));
}

export async function updateRoomAction(
  code: string,
  playerId: string,
  action: "heartbeat" | "toggle_ready" | "change_seat" | "start_game" | "return_lobby" | "leave",
  seatIndex?: number
): Promise<RoomState | null> {
  const cleanCode = code.trim().toUpperCase();
  const sql = getSql();
  const isNeon = await ensureSchema();
  if (action === "heartbeat" && isNeon && sql) {
    const rows=await sql`UPDATE room_players SET last_seen=NOW() WHERE room_code=${cleanCode} AND player_id=${playerId} AND last_seen>NOW()-INTERVAL '45 seconds' RETURNING player_id`;
    if (!rows.length) return null;
    return getRoom(cleanCode);
  }
  const room = await getRoom(cleanCode);
  if (!room || !room.players.some(p=>p.playerId===playerId)) return null;

  if (isNeon && sql) {
    if (action === "toggle_ready") {
      await sql`
        UPDATE room_players
        SET is_ready = NOT is_ready, last_seen = NOW()
        WHERE room_code = ${cleanCode} AND player_id = ${playerId}
      `;
    } else if (action === "change_seat" && room.status==="lobby" && isRaftSeat(seatIndex)) {
      await sql.transaction([
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${cleanCode}::text, 0))`,
        sql`
          UPDATE room_players
          SET seat_index = ${seatIndex}, last_seen = NOW()
          WHERE room_code = ${cleanCode} AND player_id = ${playerId}
            AND EXISTS (SELECT 1 FROM rooms WHERE code=${cleanCode} AND status='lobby')
            AND NOT EXISTS (
              SELECT 1 FROM room_players AS occupant
              WHERE occupant.room_code = ${cleanCode} AND occupant.seat_index = ${seatIndex}
                AND occupant.player_id <> ${playerId}
            )
        `
      ]);
    } else if (action === "start_game" && room.hostPlayerId === playerId) {
      await sql.transaction([sql`SELECT pg_advisory_xact_lock(hashtextextended(${cleanCode}::text,0))`,sql`
        UPDATE rooms SET status = 'playing', match_epoch=match_epoch+1, updated_at = NOW()
        WHERE code = ${cleanCode} AND host_player_id = ${playerId} AND status='lobby'
          AND (SELECT count(*) FROM room_players WHERE room_code = ${cleanCode}) >= ${MIN_COOP_PLAYERS}
      `]);
    } else if (action === "return_lobby" && room.hostPlayerId === playerId) {
      await sql`UPDATE rooms SET status = 'lobby', match_epoch=match_epoch+1, updated_at = NOW() WHERE code = ${cleanCode} AND host_player_id=${playerId} AND status='playing'`;
    } else if (action === "leave") {
      await sql.transaction([sql`SELECT pg_advisory_xact_lock(hashtextextended(${cleanCode}::text,0))`,
        sql`UPDATE rooms SET status='lobby',match_epoch=match_epoch+1,updated_at=NOW() WHERE code=${cleanCode} AND status='playing' AND EXISTS(SELECT 1 FROM room_players WHERE room_code=${cleanCode} AND player_id=${playerId})`,
        sql`DELETE FROM webrtc_signals WHERE room_code = ${cleanCode} AND from_player_id = ${playerId} AND signal_type = 'voice'`,
        sql`DELETE FROM room_players WHERE room_code = ${cleanCode} AND player_id = ${playerId}`]);
    }
    return await getRoom(cleanCode);
  }

  const list = mem.players.get(cleanCode) ?? [];
  const me = list.find((p) => p.playerId === playerId);
  if (me) me.lastSeen = new Date().toISOString();
  if (action === "toggle_ready" && me) me.isReady = !me.isReady;
  if (action === "change_seat" && me && room.status==="lobby" && isRaftSeat(seatIndex)) {
    if (!list.some((p) => p.seatIndex === seatIndex && p.playerId !== playerId)) {
      me.seatIndex = seatIndex;
      list.sort((a, b) => a.seatIndex - b.seatIndex);
    }
  }
  if (action === "start_game" && room.hostPlayerId === playerId && list.length >= MIN_COOP_PLAYERS) {
    const r = mem.rooms.get(cleanCode);
    if (r?.status === "lobby") { r.status = "playing"; r.matchEpoch=(r.matchEpoch??0)+1; }
  }
  if (action === "return_lobby" && room.hostPlayerId === playerId) {
    const r = mem.rooms.get(cleanCode);
    if (r?.status === "playing") { r.status = "lobby"; r.matchEpoch=(r.matchEpoch??0)+1; }
  }
  if (action === "leave") {
    const r=mem.rooms.get(cleanCode);if(me&&r?.status==="playing"){r.status="lobby";r.matchEpoch=(r.matchEpoch??0)+1;}
    mem.players.set(cleanCode, list.filter((p) => p.playerId !== playerId));
  }
  return await getRoom(cleanCode);
}

export async function pushSignal(
  roomCode: string,
  fromPlayerId: string,
  toPlayerId: string,
  signalType: "offer" | "answer" | "ice",
  payload: unknown
): Promise<void> {
  const cleanCode = roomCode.trim().toUpperCase();
  const isNeon = await ensureSchema();
  const sql = getSql();

  if (isNeon && sql) {
    await sql`DELETE FROM webrtc_signals WHERE created_at < NOW() - INTERVAL '10 minutes'`;
    await sql`
      INSERT INTO webrtc_signals (room_code, from_player_id, to_player_id, signal_type, payload)
      VALUES (${cleanCode}, ${fromPlayerId}, ${toPlayerId}, ${signalType}, ${JSON.stringify(payload)}::jsonb)
    `;
    return;
  }

  mem.signals.push({
    id: mem.nextSignalId++,
    roomCode: cleanCode,
    fromPlayerId,
    toPlayerId,
    signalType,
    payload,
    createdAt: new Date().toISOString()
  });
  if (mem.signals.length > 500) {
    mem.signals = mem.signals.slice(-250);
  }
}

export async function pullSignals(
  roomCode: string,
  toPlayerId: string,
  afterId: number
): Promise<SignalMessage[]> {
  const cleanCode = roomCode.trim().toUpperCase();
  const isNeon = await ensureSchema();
  const sql = getSql();

  if (isNeon && sql) {
    const rows = await sql`
      SELECT id, room_code, from_player_id, to_player_id, signal_type, payload, created_at
      FROM webrtc_signals
      WHERE room_code = ${cleanCode}
        AND to_player_id = ${toPlayerId}
        AND signal_type IN ('offer', 'answer', 'ice')
        AND id > ${afterId}
      ORDER BY id ASC
      LIMIT 60
    `;
    return rows.map((r) => ({
      id: Number(r.id),
      roomCode: String(r.room_code),
      fromPlayerId: String(r.from_player_id),
      toPlayerId: String(r.to_player_id),
      signalType: r.signal_type as SignalMessage["signalType"],
      payload: r.payload,
      createdAt: String(r.created_at)
    }));
  }

  return mem.signals.filter(
    (s) => s.roomCode === cleanCode && s.toPlayerId === toPlayerId && s.id > afterId
  );
}

export async function getLeaderboard(limit = 15, levelId: CourseId = "original", sort: "time" | "pops" = "time", rule = "classic", includeGhost = false): Promise<{ entries: LeaderboardEntry[]; dbConnected: boolean; topGhost?: GhostSample[] | null }> {
  const isNeon = await ensureSchema();
  const sql = getSql();

  if (isNeon && sql) {
    const prefix = coursePrefix(levelId);
    const rows = await sql`
      SELECT id, room_code, mode, team_names, time_ms, pops_count, player_count, created_at, ghost_path
      FROM leaderboard_runs
      WHERE rules_key = ${rule} AND ((${prefix}::text = '' AND (room_code IS NULL OR room_code NOT LIKE '0%'))
         OR (${prefix}::text <> '' AND room_code LIKE ${prefix + "%"}))
      ORDER BY CASE WHEN ${sort}::text = 'pops' THEN pops_count ELSE time_ms END ASC,
               CASE WHEN ${sort}::text = 'pops' THEN time_ms ELSE pops_count END ASC, created_at DESC
      LIMIT ${limit}
    `;
    return {
      dbConnected: true,
      topGhost: includeGhost ? sanitizeGhostPath(rows[0]?.ghost_path, Number(rows[0]?.time_ms)) : undefined,
      entries: rows.map((r) => ({
        id: Number(r.id),
        roomCode: r.mode === "coop" && r.room_code ? String(r.room_code) : null,
        mode: (r.mode === "coop" ? "coop" : "solo") as "solo" | "coop",
        teamNames: Array.isArray(r.team_names) ? r.team_names.map(String) : [],
        timeMs: Number(r.time_ms),
        popsCount: Number(r.pops_count),
        playerCount: Number(r.player_count),
        createdAt: String(r.created_at)
      }))
    };
  }

  const sorted = mem.leaderboard.filter(entry => courseIdForRoom(entry.roomCode) === levelId && (entry.rulesKey ?? "classic") === rule)
    .sort((a, b) => (sort === "pops" ? a.popsCount - b.popsCount || a.timeMs - b.timeMs : a.timeMs - b.timeMs || a.popsCount - b.popsCount)
      || b.id - a.id).slice(0, limit).map(entry => ({ ...entry, roomCode: entry.mode === "coop" ? entry.roomCode : null }));
  return { entries: sorted.map(({ ghostPath, ...entry }) => entry), dbConnected: false, topGhost: includeGhost ? sorted[0]?.ghostPath ?? null : undefined };
}

export async function recordLeaderboardRun(input: {
  roomCode?: string | null;
  mode: "solo" | "coop";
  teamNames: string[];
  timeMs: number;
  popsCount: number;
  playerCount: number;
  rulesKey?: string;
  ghostPath?: unknown;
  attemptId?: string;
}): Promise<LeaderboardEntry> {
  const cleanNames = input.teamNames.slice(0, MAX_COOP_PLAYERS).map((n) => n.trim().slice(0, 20) || "Bear");
  const safeTime = Math.max(5000, Math.min(3600000, Math.floor(input.timeMs)));
  const safePops = Math.max(0, Math.min(999, Math.floor(input.popsCount)));
  const safeCount = Math.max(1, Math.min(MAX_COOP_PLAYERS, Math.floor(input.playerCount)));
  const rule = input.rulesKey ?? "classic";
  const ghost = sanitizeGhostPath(input.ghostPath, safeTime);
  const isNeon = await ensureSchema();
  const sql = getSql();

  if (isNeon && sql) {
    const rows = await sql`
      INSERT INTO leaderboard_runs (room_code, mode, team_names, time_ms, pops_count, player_count, rules_key, ghost_path, attempt_id)
      VALUES (${input.roomCode ?? null}, ${input.mode}, ${JSON.stringify(cleanNames)}::jsonb, ${safeTime}, ${safePops}, ${safeCount}, ${rule}, ${ghost ? JSON.stringify(ghost) : null}::jsonb, ${input.attemptId ?? null})
      ON CONFLICT (attempt_id) DO NOTHING
      RETURNING id, room_code, mode, team_names, time_ms, pops_count, player_count, created_at
    `;
    const r = rows[0] ?? (await sql`SELECT id, room_code, mode, team_names, time_ms, pops_count, player_count, created_at FROM leaderboard_runs WHERE attempt_id=${input.attemptId ?? null}`)[0];
    if (!r) throw new Error("Run record missing");
    return {
      id: Number(r.id),
      roomCode: r.mode === "coop" && r.room_code ? String(r.room_code) : null,
      mode: r.mode === "coop" ? "coop" : "solo",
      teamNames: Array.isArray(r.team_names) ? r.team_names.map(String) : cleanNames,
      timeMs: Number(r.time_ms),
      popsCount: Number(r.pops_count),
      playerCount: Number(r.player_count),
      createdAt: String(r.created_at)
    };
  }

  const previous = input.attemptId && mem.leaderboard.find(e=>e.attemptId===input.attemptId);
  if (previous) return {...previous, roomCode: previous.mode==="coop"?previous.roomCode:null};
  const entry: LeaderboardEntry & {attemptId?:string} = {
    attemptId: input.attemptId,
    id: mem.nextRunId++,
    roomCode: input.roomCode ?? null,
    mode: input.mode,
    teamNames: cleanNames,
    timeMs: safeTime,
    popsCount: safePops,
    playerCount: safeCount,
    createdAt: new Date().toISOString(), rulesKey: rule, ghostPath: ghost
  };
  mem.leaderboard.push(entry);
  return { ...entry, roomCode: entry.mode === "coop" ? entry.roomCode : null };
}

import { ensureSchema, getRoom, getSql } from "./db";

export interface GameRelayMessage { id: number; to: string[]; raw: string }
interface GameMailbox { messages: GameRelayMessage[]; fast: boolean }
export interface GameMailboxRow { playerId: string; payload: GameMailbox }
const globalStore = globalThis as typeof globalThis & { __raftGameMailbox?: Map<string, Map<string, {payload:GameMailbox; at:number}>> };
const mem = globalStore.__raftGameMailbox ??= new Map();

export function validateGameMailbox(input: unknown): GameMailbox | null {
  if (!input || typeof input !== "object") return null;
  const body = input as Partial<GameMailbox>;
  if (typeof body.fast !== "boolean" || !Array.isArray(body.messages) || body.messages.length > 72) return null;
  const ids = new Set<number>();
  let totalBytes=0;
  for (const m of body.messages) {
    if (!m || !Number.isSafeInteger(m.id) || m.id <= 0 || ids.has(m.id) ||
        !Array.isArray(m.to) || m.to.length < 1 || m.to.length > 5 || m.to.some(x => typeof x !== "string" || x.length > 64) ||
        typeof m.raw !== "string" || m.raw.length > 14000) return null;
    totalBytes += Buffer.byteLength(m.raw,"utf8");
    if (totalBytes > 48000) return null;
    ids.add(m.id);
    if (!m.raw.startsWith("ping:") && !m.raw.startsWith("pong:")) {
      try { const p=JSON.parse(m.raw); if (!p || !["input","snapshot","event"].includes(p.type)) return null; } catch { return null; }
    }
  }
  return {fast:body.fast,messages:body.messages};
}

/** Latest per-player state, bounded to six rows per room. No history or audio. */
export async function exchangeGameMailbox(code:string,playerId:string,payload:GameMailbox):Promise<GameMailboxRow[]|null> {
  const sql = getSql();
  if (sql) {
    await ensureSchema();
    const result=await sql`
      WITH member AS (
        SELECT player_id FROM room_players WHERE room_code=${code} AND player_id=${playerId} AND last_seen>NOW()-INTERVAL '45 seconds'
      ), pushed AS (
        INSERT INTO game_relay_states (room_code,player_id,payload,updated_at)
        SELECT ${code},${playerId},${JSON.stringify(payload)}::jsonb,NOW() FROM member
        ON CONFLICT (room_code,player_id) DO UPDATE SET payload=EXCLUDED.payload,updated_at=NOW()
        RETURNING player_id
      )
      SELECT EXISTS(SELECT 1 FROM member) AS authorized,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('playerId',g.player_id,'payload',g.payload))
          FROM game_relay_states g JOIN room_players p ON p.room_code=g.room_code AND p.player_id=g.player_id
          WHERE g.room_code=${code} AND g.player_id<>${playerId} AND g.updated_at>NOW()-INTERVAL '5 seconds'
          AND p.last_seen>NOW()-INTERVAL '45 seconds'),'[]'::jsonb) AS rows
    `;
    return result[0]?.authorized ? result[0].rows as GameMailboxRow[] : null;
  }
  const room=await getRoom(code);
  if (!room?.players.some(p=>p.playerId===playerId)) return null;
  const now=Date.now();
  for(const [roomCode,rows] of mem) {
    for(const [id,row]of rows)if(now-row.at>5000)rows.delete(id);
    if(!rows.size)mem.delete(roomCode);
  }
  let rows=mem.get(code);if(!rows){rows=new Map();mem.set(code,rows);}
  rows.set(playerId,{payload,at:now});
  return [...rows].filter(([id])=>id!==playerId&&room.players.some(p=>p.playerId===id))
    .map(([id,row])=>({playerId:id,payload:row.payload}));
}

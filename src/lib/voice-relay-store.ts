import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { ensureSchema, getRoom, getSql } from "./db";

const MAILBOX = "__raft_room_voice__";
const MAX_AGE = 5000;
type Payload = { rtcReady: boolean; muted: boolean; speaking: boolean; sealed?: string };
type StoredRow = { id: number; playerId: string; payload: Payload; at: number };
export type RelayPeer = { playerId: string; rtcReady: boolean; muted: boolean; speaking: boolean };
export type RelayFrame = { id: number; playerId: string; frames: string[] };
export type RelayResponse = { peers: RelayPeer[]; frames: RelayFrame[]; cursor: number };
type RelayInput = { code: string; playerId: string; cursor: number; rtcReady: boolean; muted: boolean; speaking: boolean; frames: string[] };
const globalRelay = globalThis as typeof globalThis & { __raftVoiceRelay?: { rows: Map<string,StoredRow[]>; counter: number } };
const memory: { rows: Map<string, StoredRow[]>; counter: number } = globalRelay.__raftVoiceRelay ??= {rows:new Map<string, StoredRow[]>(),counter:0};

function key(code: string): Buffer {
  const secret = process.env.ROOM_SESSION_SECRET?.trim();
  if (!secret) throw new Error("Voice session secret not configured");
  return createHmac("sha256",secret).update("raft-voice-v1:"+code).digest();
}
function seal(code:string,frames:string[]):string {
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(code),iv);
  const encrypted=Buffer.concat([cipher.update(JSON.stringify(frames),"utf8"),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString("base64");
}
function open(code:string,sealed:string):string[] {
  try {
    const bytes=Buffer.from(sealed,"base64");
    const decipher=createDecipheriv("aes-256-gcm",key(code),bytes.subarray(0,12));
    decipher.setAuthTag(bytes.subarray(12,28));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString("utf8")) as string[];
  } catch { return []; }
}
function format(input: RelayInput,rows:StoredRow[]):RelayResponse {
  const latest=new Map<string,RelayPeer>(), frames:RelayFrame[]=[];
  let cursor=input.cursor;
  for(const row of rows.sort((a,b)=>a.id-b.id)){
    if(row.playerId===input.playerId) continue;
    const {rtcReady,muted,speaking,sealed}=row.payload;
    latest.set(row.playerId,{playerId:row.playerId,rtcReady,muted,speaking:!muted&&speaking});
    if(row.id>input.cursor&&Date.now()-row.at<2500&&sealed){
      const decoded=open(input.code,sealed);
      if(decoded.length) frames.push({id:row.id,playerId:row.playerId,frames:decoded});
    }
    cursor=Math.max(cursor,row.id);
  }
  return {peers:[...latest.values()],frames,cursor};
}
export async function exchangeVoice(input:RelayInput):Promise<RelayResponse|null>{
  const {code,playerId}=input;
  const payload:Payload={rtcReady:input.rtcReady,muted:input.muted,speaking:!input.muted&&input.speaking,
    ...(input.frames.length&&!input.muted?{sealed:seal(code,input.frames)}:{})};
  const sql=getSql();
  if(sql){
    await ensureSchema();
    // One database round-trip. Uses existing signaling mailbox without schema changes.
    // Media is encrypted before storage; only recent packets are read, never recordings.
    const result=await sql`
      WITH member AS (SELECT player_id FROM room_players WHERE room_code=${code} AND player_id=${playerId} AND last_seen>NOW()-INTERVAL '45 seconds'),
      purge AS (DELETE FROM webrtc_signals WHERE room_code=${code} AND to_player_id=${MAILBOX} AND signal_type='voice' AND created_at<NOW()-INTERVAL '5 seconds'),
      pushed AS (
        INSERT INTO webrtc_signals(room_code,from_player_id,to_player_id,signal_type,payload)
        SELECT ${code},${playerId},${MAILBOX},'voice',${JSON.stringify(payload)}::jsonb FROM member
        WHERE NOT EXISTS (SELECT 1 FROM webrtc_signals WHERE room_code=${code} AND from_player_id=${playerId}
          AND to_player_id=${MAILBOX} AND signal_type='voice' AND created_at>NOW()-INTERVAL '170 milliseconds')
        RETURNING id
      )
      SELECT EXISTS(SELECT 1 FROM member) AS authorized,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id',v.id,'playerId',v.from_player_id,'payload',
          CASE WHEN v.id>${input.cursor} THEN v.payload ELSE v.payload-'sealed' END,
          'at',extract(epoch from v.created_at)*1000) ORDER BY v.id)
          FROM (SELECT v.* FROM webrtc_signals v JOIN room_players p ON p.room_code=v.room_code AND p.player_id=v.from_player_id
            WHERE v.room_code=${code} AND v.to_player_id=${MAILBOX} AND v.signal_type='voice'
              AND v.created_at>NOW()-INTERVAL '5 seconds' AND v.from_player_id<>${playerId}
              AND p.last_seen>NOW()-INTERVAL '45 seconds' ORDER BY v.id DESC LIMIT 100) v),'[]'::jsonb) AS rows
      WHERE EXISTS (SELECT 1 FROM member)
    `;
    if(!result[0]?.authorized) return null;
    return format(input, result[0].rows as StoredRow[]);
  }
  const room=await getRoom(code);
  if(!room?.players.some(p=>p.playerId===playerId)) return null;
  const now=Date.now(), rows=(memory.rows.get(code)??[]).filter(r=>now-r.at<MAX_AGE&&room.players.some(p=>p.playerId===r.playerId));
  if(!rows.some(r=>r.playerId===playerId&&now-r.at<170)) rows.push({id:++memory.counter,playerId,payload,at:now});
  memory.rows.set(code,rows.slice(-100));
  return format(input, rows);
}
export async function clearVoiceMailbox(code:string,playerId:string):Promise<void>{
  const sql=getSql();
  if(sql){await ensureSchema();await sql`DELETE FROM webrtc_signals WHERE room_code=${code} AND from_player_id=${playerId} AND to_player_id=${MAILBOX} AND signal_type='voice'`;}
  else memory.rows.set(code,(memory.rows.get(code)??[]).filter(r=>r.playerId!==playerId));
}

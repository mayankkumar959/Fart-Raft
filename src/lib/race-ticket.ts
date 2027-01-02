import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { getCourseCatalogEntry, reverseCourseLayout, mutatorsForRulesKey, validRulesKey } from "@/game/features/catalog";
import { sanitizeGhostPath, type GhostSample } from "@/game/features/ghostAndRival";
import { isCourseId, type CourseId } from "./courseIds";
import { roomSessionSecret } from "./voice-session";

export interface RaceClaims {
  id: string;
  issuedAt: number;
  mode: "solo" | "coop";
  level: CourseId;
  rule: string;
  roomCode: string | null;
  matchEpoch: number;
  playerId: string;
  teamNames: string[];
}

const MAX_AGE = 2 * 60 * 60 * 1000;
function mac(payload: string): Buffer | null {
  const secret = roomSessionSecret();
  return secret ? createHmac("sha256",secret).update("raft-score-v2:").update(payload).digest() : null;
}
export function issueRaceTicket(input: Omit<RaceClaims, "id" | "issuedAt">, now=Date.now()): string | null {
  const payload=Buffer.from(JSON.stringify({...input,id:randomUUID(),issuedAt:now})).toString("base64url");
  const signed=mac(payload);
  return signed ? payload+"."+signed.toString("base64url") : null;
}
export function readRaceTicket(ticket: unknown, now=Date.now()): RaceClaims | null {
  if(typeof ticket!=="string"||ticket.length>4000) return null;
  const [payload,sig,extra]=ticket.split(".");
  if(!payload||!sig||extra!==undefined)return null;
  const expected=mac(payload),given=Buffer.from(sig,"base64url");
  if(!expected||given.length!==expected.length||!timingSafeEqual(expected,given))return null;
  try {
    const c=JSON.parse(Buffer.from(payload,"base64url").toString()) as RaceClaims;
    if(typeof c.id!=="string"||!/^[-0-9a-f]{36}$/.test(c.id)||
      !Number.isSafeInteger(c.issuedAt)||now-c.issuedAt>MAX_AGE||c.issuedAt>now+1000||
      !isCourseId(c.level)||!validRulesKey(c.rule)||!["solo","coop"].includes(c.mode)||
      typeof c.playerId!=="string"||c.playerId.length>64||!Array.isArray(c.teamNames)||
      c.teamNames.length<(c.mode==="coop"?3:1)||c.teamNames.length>(c.mode==="coop"?6:1)||
      !c.teamNames.every(n=>typeof n==="string"&&n.length>0&&n.length<=20))return null;
    return c;
  }catch{return null;}
}
export function verifyRaceResult(claims: RaceClaims, time: unknown, pops: unknown, rawGhost: unknown, now=Date.now()): {timeMs:number;popsCount:number;ghostPath:GhostSample[]} | null {
  if(typeof time!=="number"||!Number.isSafeInteger(time)||time<5000||time>3600000||
    typeof pops!=="number"||!Number.isSafeInteger(pops)||pops<0||pops>999||time>now-claims.issuedAt+5000) return null;
  const path=sanitizeGhostPath(rawGhost,time);
  if(!path||path.length<Math.min(8,Math.max(2,Math.floor(time/1000))))return null;
  let discontinuities=0;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i];
    if(Math.hypot(b.x-a.x,b.z-a.z)>40*(b.t-a.t)+4)discontinuities++;
  }
  // Respawn may legitimately jump back to a checkpoint. No-pop runs may
  // not teleport; a recorded pop permits a single discontinuity.
  if(discontinuities>pops)return null;
  const config=mutatorsForRulesKey(claims.rule);
  let layout=getCourseCatalogEntry(claims.level).buildBaseLayout();
  if(config.reverseCourse)layout=reverseCourseLayout(layout);
  const start=layout.samples[layout.startLineIndex], finish=layout.samples[layout.finishLineIndex];
  // Be deliberately conservative about legal paths (bounces, Ice, boosts,
  // variable-width turns and backwards travel). Reject physically implausible
  // instantaneous scores and paths which never reach the course finish.
  if(time<Math.max(5000,(finish.dist-start.dist-12)/40*1000))return null;
  const near=(p:GhostSample,s:typeof start)=>Math.hypot(p.x-s.x,p.z-s.z)<=s.halfWidth+6;
  if(!near(path[0],start)||!near(path[path.length-1],finish))return null;
  // This is a sanity check, not proof of a trusted simulation: the browser
  // currently owns the physics. Fully adversarial replay verification would
  // need server-authoritative game simulation.
  return {timeMs:time,popsCount:pops,ghostPath:path};
}

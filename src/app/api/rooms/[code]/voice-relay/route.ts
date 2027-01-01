import { NextRequest, NextResponse } from "next/server";
import { hasVoiceSession } from "@/lib/voice-session";
import { VOICE_BYTES } from "@/lib/voice-codec";
import { clearVoiceMailbox, exchangeVoice } from "@/lib/voice-relay-store";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const noStore={"Cache-Control":"no-store"};
const respond=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:noStore});
function validFrame(frame:unknown):frame is string {
  if(typeof frame!=="string"||frame.length!==Math.ceil(VOICE_BYTES/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(frame)) return false;
  const bytes=Buffer.from(frame,"base64");
  return bytes.length===VOICE_BYTES&&bytes[2]<=88&&bytes[3]===0;
}
export async function POST(req:NextRequest,{params}:{params:Promise<{code:string}>}){
  const code=(await params).code.toUpperCase();
  if(!/^[A-Z0-9]{6}$/.test(code)) return respond({error:"Invalid room."},400);
  try{
    const text=await req.text();
    if(text.length>35000) return respond({error:"Voice packet too large."},413);
    const body=JSON.parse(text);
    const id=body?.playerId;
    if(typeof id!=="string"||id.length>64||!hasVoiceSession(req,code,id)) return respond({error:"Rejoin the room to use voice."},401);
    if(body.leave===true){await clearVoiceMailbox(code,id);return respond({ok:true});}
    const cursor=body.cursor??0,frames=body.frames??[];
    if(!Number.isSafeInteger(cursor)||cursor<0||!Array.isArray(frames)||frames.length>15||!frames.every(validFrame)) return respond({error:"Invalid voice packet."},400);
    const data=await exchangeVoice({code,playerId:id,cursor,rtcReady:body.rtcReady===true,muted:body.muted!==false,speaking:body.speaking===true,frames});
    return data?respond(data):respond({error:"Room membership expired."},403);
  }catch{return respond({error:"Voice relay unavailable. Retrying…"},503);}
}

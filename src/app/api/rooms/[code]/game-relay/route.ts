import { NextRequest, NextResponse } from "next/server";
import { hasVoiceSession } from "@/lib/voice-session";
import { exchangeGameMailbox, validateGameMailbox } from "@/lib/game-http-store";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(req:NextRequest,{params}:{params:Promise<{code:string}>}){
 try{
  const {code:raw}=await params;const code=raw.trim().toUpperCase();
  const body=await req.json();const playerId=body.playerId;
  if(typeof playerId!=="string"||!hasVoiceSession(req,code,playerId))return NextResponse.json({error:"Join room first."},{status:401});
  const payload=validateGameMailbox(body);
  if(!payload)return NextResponse.json({error:"Invalid gameplay packet."},{status:400});
  const rows=await exchangeGameMailbox(code,playerId,payload);
  if(!rows)return NextResponse.json({error:"Room membership expired."},{status:403});
  // Send only messages addressed to this authenticated participant.
  const peers=rows.map(({playerId:from,payload:p})=>{const messages=p.messages.filter(m=>m.to.includes(playerId));return {playerId:from,fast:p.fast&&messages.length>0,messages};});
  return NextResponse.json({peers},{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"Game backup unavailable."},{status:500});}
}

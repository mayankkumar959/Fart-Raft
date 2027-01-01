import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith("@/"))return next(pathToFileURL(resolve("src",spec.slice(2)+".ts")).href,ctx);
 if(spec.startsWith(".")&&ctx.parentURL?.endsWith(".ts")&&!/\.[a-z]+$/i.test(spec))return next(spec+".ts",ctx);
 return next(spec,ctx);
}});
const {encodeVoiceFrame,decodeVoiceFrame,VOICE_BYTES,VOICE_SAMPLES,VOICE_RATE}=await import("../src/lib/voice-codec.ts");
test("ADPCM voice frames are independent, compact, faithful and reject malformed data",()=>{
 const original=new Int16Array(VOICE_SAMPLES);
 for(let i=0;i<original.length;i++)original[i]=Math.round(9000*Math.sin(2*Math.PI*370*i/VOICE_RATE)+2200*Math.sin(2*Math.PI*1140*i/VOICE_RATE));
 const encoded=encodeVoiceFrame(original),decoded=decodeVoiceFrame(encoded);
 assert.equal(encoded.length,VOICE_BYTES);
 let error=0,power=0;for(let i=0;i<original.length;i++){error+=(original[i]-decoded[i])**2;power+=original[i]**2;}
 assert(error/power<.035,"codec distortion too large");
 assert.deepEqual(decodeVoiceFrame(encoded),decoded);
 assert.throws(()=>decodeVoiceFrame(new Uint8Array(2)));
 assert.throws(()=>encodeVoiceFrame(new Int16Array(1)));
 encoded[2]=127;assert.throws(()=>decodeVoiceFrame(encoded));
});
test("two authenticated members exchange audio; other rooms, non-members and stale cursors do not receive it",async()=>{
 const old=process.env.DATABASE_URL;delete process.env.DATABASE_URL;
 process.env.ROOM_SESSION_SECRET="unit-test-voice-secret-only-not-production";
 const {createRoom,joinRoom}=await import("../src/lib/db.ts");
 const {exchangeVoice,clearVoiceMailbox}=await import("../src/lib/voice-relay-store.ts");
 const host=await createRoom("qaA","A",0);await joinRoom(host.code,"qaB","B",1);
 const other=await createRoom("qaC","C",0);
 const frame=Buffer.from(encodeVoiceFrame(new Int16Array(VOICE_SAMPLES).fill(1200))).toString("base64");
 const send=(code,playerId,cursor,frames=[],rtcReady=false,muted=false)=>exchangeVoice({code,playerId,cursor,frames,rtcReady,muted,speaking:frames.length>0});
 const a=await send(host.code,"qaA",0,[frame]);
 assert.deepEqual(a.frames,[]);
 const b=await send(host.code,"qaB",0,[frame]);
 assert.equal(b.peers[0].playerId,"qaA");assert.deepEqual(b.frames[0].frames,[frame]);
 assert.equal(b.peers[0].rtcReady,false);
 await new Promise(r=>setTimeout(r,180));
 const a2=await send(host.code,"qaA",a.cursor,[],true);
 assert.deepEqual(a2.frames[0].frames,[frame]);assert.equal(a2.frames[0].playerId,"qaB");
 const duplicate=await send(host.code,"qaA",a2.cursor);
 assert.deepEqual(duplicate.frames,[]);
 assert.equal(await send(host.code,"qaC",0),null);
 assert.deepEqual((await send(other.code,"qaC",0)).frames,[]);
 await clearVoiceMailbox(host.code,"qaB");
 assert.deepEqual((await send(host.code,"qaA",0)).frames,[]);
 if(old)process.env.DATABASE_URL=old;
});

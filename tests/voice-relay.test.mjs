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

test("speaker-only never requests a mic; mic-on enables speaker; separate off toggles work",async()=>{
 const {ReliableVoice}=await import("../src/lib/voice-relay-client.ts");
 let requested=0,stopped=0;const track={enabled:true,readyState:"live",stop(){stopped++;this.readyState="ended";}};
 const stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
 const node=()=>({connect(){},disconnect(){},gain:{value:1}});
 class Context{
   state="running";destination={};currentTime=0;sampleRate=48000;
   audioWorklet={addModule:async()=>{}};
   resume=async()=>{};close=async()=>{};createMediaStreamSource=node;createGain=node;
   createScriptProcessor=node;
 }
 const oldWindow=globalThis.window,oldFetch=globalThis.fetch,oldWorklet=globalThis.AudioWorkletNode;
 const nav=Object.getOwnPropertyDescriptor(globalThis,"navigator");
 Object.defineProperty(globalThis,"navigator",{configurable:true,value:{mediaDevices:{getUserMedia:async()=>{requested++;return stream;}}}});
 globalThis.window={AudioContext:Context};globalThis.AudioWorkletNode=class{port={};connect(){}disconnect(){}};
 globalThis.fetch=async(url)=>({ok:url.endsWith("voice-relay"),json:async()=>({peers:[],frames:[],cursor:0})});
 let state;let voice;
 try{
   voice=new ReliableVoice("ABCDEF","test-speaker",next=>{state=next;});
   await voice.start(false);
   await new Promise(r=>setTimeout(r,0));
   assert.equal(requested,0);
   assert.equal(state.speakerEnabled,true);assert.equal(state.muted,true);
   voice.setSpeaker(false);assert.equal(state.speakerEnabled,false);assert.equal(state.muted,true);
   await voice.toggleMute();assert.equal(requested,1);assert.equal(state.speakerEnabled,true);assert.equal(state.muted,false);
   voice.setSpeaker(false);assert.equal(state.speakerEnabled,false);assert.equal(state.muted,false);
   await voice.toggleMute();assert.equal(state.muted,true);assert.equal(state.speakerEnabled,false);
   voice.dispose();assert(stopped>=1);
 }finally{
   voice?.dispose();
   globalThis.window=oldWindow;globalThis.fetch=oldFetch;globalThis.AudioWorkletNode=oldWorklet;
   if(nav)Object.defineProperty(globalThis,"navigator",nav);
   else delete globalThis.navigator;
 }
});

test("voice relay fans out distinct audio to every other member in 2–6 player rooms",async()=>{
 delete process.env.DATABASE_URL;
 process.env.ROOM_SESSION_SECRET="unit-test-voice-secret-only-not-production";
 const {createRoom,joinRoom}=await import("../src/lib/db.ts");
 const {exchangeVoice}=await import("../src/lib/voice-relay-store.ts");
 for(let n=2;n<=6;n++){
  const ids=Array.from({length:n},(_,i)=>`voice-${n}-${i}`);
  const room=await createRoom(ids[0],ids[0],0);
  for(let i=1;i<n;i++)await joinRoom(room.code,ids[i],ids[i],i);
  const frames=ids.map((_,i)=>Buffer.from(encodeVoiceFrame(new Int16Array(VOICE_SAMPLES).fill((i+1)*300))).toString("base64"));
  for(let i=0;i<n;i++)await exchangeVoice({code:room.code,playerId:ids[i],cursor:0,frames:[frames[i]],rtcReady:false,muted:false,speaking:true});
  for(let i=0;i<n;i++){
   const data=await exchangeVoice({code:room.code,playerId:ids[i],cursor:0,frames:[],rtcReady:false,muted:false,speaking:false});
   assert.equal(data.peers.length,n-1);
   assert.deepEqual(data.frames.map(p=>p.playerId).sort(),ids.filter(id=>id!==ids[i]).sort());
   for(const packet of data.frames)assert.deepEqual(packet.frames,[frames[ids.indexOf(packet.playerId)]]);
  }
 }
});

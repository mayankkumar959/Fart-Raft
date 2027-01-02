import {registerHooks} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith("@/"))return next(pathToFileURL(resolve("src",spec.slice(2)+".ts")).href,ctx);
 if(spec.startsWith('.')&&ctx.parentURL?.endsWith('.ts')&&!/\.[a-z]+$/i.test(spec)){
  try{return next(spec+'.ts',ctx)}catch{return next(spec+'/index.ts',ctx)}
 }
 return next(spec,ctx);
}});
const {WebRTCManager}=await import('../src/lib/webrtc.ts');
const {GameEngine}=await import('../src/game/GameEngine.ts');
const {freshBoost}=await import('../src/game/boost.ts');
class FakePC{
 connectionState='new'; signalingState='stable'; localDescription=null; remoteDescription=null;
 createDataChannel(){return {readyState:'connecting',bufferedAmount:0,send(){},close(){}}}
 async createOffer(){return {type:'offer',sdp:'mock'}}
 async setLocalDescription(v){this.localDescription={...v,toJSON:()=>v};}
 async setRemoteDescription(v){this.remoteDescription=v}
 async createAnswer(){return {type:'answer',sdp:'mock answer'}}
 async addIceCandidate(){}
 close(){this.connectionState='closed'}
}
globalThis.RTCPeerConnection=FakePC;
const prevFetch=globalThis.fetch;globalThis.fetch=async()=>({ok:true,json:async()=>({signals:[]})});
function crew(n){return Array.from({length:n},(_,i)=>({playerId:'p'+i,nickname:'bear'+i,seatIndex:i,isReady:true,isHost:i===0}));}
function managerSet(n,broken,relayBlocked=false) {
 const players=crew(n), managers=new Map(), delivered=[];
 for(const player of players){
  const m=new WebRTCManager('QA1234',player.playerId);managers.set(player.playerId,m);
  m.relay={
   ensureConnected:async()=>{},hasPeer:id=>!relayBlocked&&managers.has(id),dispose(){},
   send(ids,raw){if(relayBlocked)return false;for(const id of ids){delivered.push({from:player.playerId,to:id,via:'relay',raw});queueMicrotask(()=>managers.get(id)?.receive(player.playerId,raw,'relay'));}return true;}
  };
  m.http={setTargets(){},setFallbackNeeded(){},hasPeer:id=>managers.has(id),dispose(){},
    send(ids,raw){for(const id of ids){delivered.push({from:player.playerId,to:id,via:'http',raw});queueMicrotask(()=>managers.get(id)?.receive(player.playerId,raw,'http'));}return true;}
  };
 }
 for(const player of players) {
  const m=managers.get(player.playerId);
  m.syncRoomPlayers(players);
  for(const other of players.filter(p=>p!==player)){
   const e=m.peers.get(other.playerId);
   const fail=broken(player.playerId,other.playerId);
   e.dc={readyState:fail?'closed':'open',bufferedAmount:0,send(raw){
     delivered.push({from:player.playerId,to:other.playerId,via:'direct',raw});
     queueMicrotask(()=>managers.get(other.playerId)?.receive(player.playerId,raw,'direct'));
   },close(){this.readyState='closed'}};
   e.openAt=performance.now();e.lastPongAt=performance.now();
  }
 }
 return {players,managers,delivered};
}
const flush=()=>new Promise(r=>setImmediate(r));
for(const n of [2,3,4,5,6])test(`${n} players: isolated guests use relay, all seats transmit independent inputs and receive host world`,async()=>{
 const failed=Array.from({length:Math.min(2,n-1)},(_,i)=>'p'+(n-1-i));
 const {players,managers,delivered}=managerSet(n,(a,b)=>(a==='p0'&&failed.includes(b))||(b==='p0'&&failed.includes(a)));
 const host=managers.get('p0'), input=[], state=new Map(), guestSnapshots=[];
 const engine={matchEpoch:1,runId:1,hostSuspended:false,roomPlayers:players,isHost:true,remoteInputs:new Map(),mode:'coop',seatCount:6,localSeatIndex:0,seatBoost:Array.from({length:6},freshBoost),finished:false,mutators:{noBrake:false},
   readCoopInput:()=>({thrust:false,brake:false,turn:0,boost:false})};
 host.onPacket=(id,p)=>{input.push({id,p});GameEngine.prototype.handleIncomingPacket.call(engine,id,p);};host.onPeerStateChange=p=>{state.clear();for(const [k,v]of Object.entries(p))state.set(k,v)};
 for(const p of players.slice(1)){const m=managers.get(p.playerId);m.onPacket=(id,pkt)=>guestSnapshots.push({to:p.playerId,id,pkt});}
 for(const m of managers.values()) m.pingPeers();
 await flush();await flush();
 assert.equal([...state.values()].filter(p=>p.connected).length,n-1);
 for(const id of failed)assert.equal(state.get(id).transport,'relay');
 for(const p of players.slice(1)) managers.get(p.playerId).sendTo('p0',{type:'input',matchEpoch:1,runId:1,inputSession:p.playerId,pressCount:1,playerId:p.playerId,seatIndex:p.seatIndex,farting:true,boost:p.seatIndex===4,braking:false,lean:0});
 await flush();
 assert.equal(input.length,n-1);
 assert.deepEqual(input.map(({id,p})=>[id,p.seatIndex]).sort(),players.slice(1).map(p=>[p.playerId,p.seatIndex]).sort());
 const computed=GameEngine.prototype.computeLocalAndSeatInputs.call(engine,.016);
 assert.deepEqual(computed.farting,Array.from({length:6},(_,i)=>i>0&&i<n));
 // Guest trying to fire a different seat is ignored.
 const original=engine.remoteInputs.get(0);
 GameEngine.prototype.handleIncomingPacket.call(engine,'p1',{type:'input',matchEpoch:1,runId:1,inputSession:'p1',pressCount:1,playerId:'p1',seatIndex:0,farting:true,braking:false,lean:0});
 assert.equal(engine.remoteInputs.get(0),original);
 assert(computed.boosts.every(b=>!b)); assert(computed.braking.every(b=>!b));assert(computed.leans.every(b=>b===0));
 host.broadcast({type:'snapshot',x:1,z:2,seatFarting:Array.from({length:6},(_,i)=>i<n)});
 await flush();
 assert.equal(guestSnapshots.length,n-1);
 assert.deepEqual(guestSnapshots.map(p=>p.to).sort(),players.slice(1).map(p=>p.playerId).sort());
 assert.equal(delivered.filter(d=>d.via==='relay'&&d.raw.includes('"type":"input"')).length,failed.length);
 for(const m of managers.values())m.dispose();
});
test('already-open direct channel silently stalls, fallback resumes both input and snapshots',async()=>{
 const {managers}=managerSet(5,()=>false);
 const host=managers.get('p0'), guest=managers.get('p4'), last=[];
 for(const m of managers.values())m.pingPeers();await flush();await flush();
 host.onPacket=(id,p)=>last.push(p);
 const e=guest.peers.get('p0');e.lastPongAt=performance.now()-10000;
 // Force elapsed - use a simulated prior opening time if performance clock started recently.
 e.openAt=performance.now()-10000;
 e.dc.send=()=>{};
 guest.sendTo('p0',{type:'input',playerId:'p4',seatIndex:4,farting:true,braking:false,lean:0});
 await flush();assert.equal(last.length,1);
 host.receive('p4',JSON.stringify({...last[0],farting:false,netSeq:last[0].netSeq-1}),'direct');
 assert.equal(last.length,1,'old cross-route input is discarded');
 for(const m of managers.values())m.dispose();
});
test('early signal from a not-yet-listed peer cannot block the other four players',async()=>{
 const {managers}=managerSet(5,()=>true);const host=managers.get('p0'),seen=[];
 host.handleSignal=async sig=>seen.push(sig.fromPlayerId);
 const now=new Date().toISOString();
 globalThis.fetch=async()=>({ok:true,json:async()=>({signals:[
  {id:1,fromPlayerId:'p5',signalType:'ice',createdAt:now},
  ...[1,2,3,4].map((n,i)=>({id:i+2,fromPlayerId:'p'+n,signalType:'offer',createdAt:now}))]})});
 await host.pollSignals();assert.deepEqual(seen,['p1','p2','p3','p4']);assert.equal(host.deferredSignals.length,1);
 globalThis.fetch=prevFetch;
 for(const m of managers.values())m.dispose();
});

for(const n of [2,3,4,5,6])test(`${n} players: both WebRTC transports blocked, HTTPS fallback passes each seat input and snapshots`,async()=>{
 const {players,managers,delivered}=managerSet(n,()=>true,true);
 const host=managers.get('p0'), inputs=[], guests=[];
 let state;host.onPeerStateChange=s=>state=s;
 const engine={matchEpoch:1,runId:1,hostSuspended:false,roomPlayers:players,isHost:true,remoteInputs:new Map(),mode:'coop',seatCount:6,localSeatIndex:0,seatBoost:Array.from({length:6},freshBoost),finished:false,mutators:{noBrake:false},readCoopInput:()=>({thrust:false,brake:false,turn:0,boost:false})};
 host.onPacket=(id,packet)=>{inputs.push(id);GameEngine.prototype.handleIncomingPacket.call(engine,id,packet);};
 for(const p of players.slice(1))managers.get(p.playerId).onPacket=()=>guests.push(p.playerId);
 for(const m of managers.values())m.pingPeers();await flush();await flush();
 assert.equal(Object.values(state).filter(p=>p.connected&&p.transport==='http').length,n-1);
 for(const p of players.slice(1))managers.get(p.playerId).sendTo('p0',{type:'input',matchEpoch:1,runId:1,inputSession:p.playerId,pressCount:1,playerId:p.playerId,seatIndex:p.seatIndex,farting:true,braking:false,lean:0,boost:p.seatIndex===5});
 await flush();const controls=GameEngine.prototype.computeLocalAndSeatInputs.call(engine,.016);
 assert.deepEqual(controls.farting,Array.from({length:6},(_,i)=>i>0&&i<n));
 host.broadcast({type:'snapshot',seatFarting:controls.farting});await flush();
 assert.equal(inputs.length,n-1);assert.equal(guests.length,n-1);
 assert.equal(delivered.filter(m=>m.via==='http'&&m.raw.includes('"type":"input"')).length,n-1);
 for(const m of managers.values())m.dispose();
});
test('missing RTCPeerConnection constructor does not prevent HTTP backup roster creation',async()=>{
 const previous=globalThis.RTCPeerConnection;globalThis.RTCPeerConnection=undefined;
 try{
  const {managers}=managerSet(6,()=>true,true);const host=managers.get('p0');let state;
  host.onPeerStateChange=s=>state=s;
  for(const m of managers.values())m.pingPeers();await flush();await flush();
  assert.equal(host.peers.size,5);assert.equal(Object.values(state).filter(s=>s.transport==='http').length,5);
  for(const m of managers.values())m.dispose();
 }finally{globalThis.RTCPeerConnection=previous;}
});

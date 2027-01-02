import {registerHooks} from "node:module";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith("@/"))return next(pathToFileURL(resolve("src",spec.slice(2)+".ts")).href,ctx);
 if(spec.startsWith(".")&&ctx.parentURL?.endsWith(".ts")&&!/\.[a-z]+$/i.test(spec)){
   try{return next(spec+".ts",ctx)}catch{return next(spec+"/index.ts",ctx)}
 }
 return next(spec,ctx);
}});
const THREE=await import("three");
const {GameEngine}=await import("../src/game/GameEngine.ts");
const {GameHttpRelay}=await import("../src/lib/game-http-relay.ts");
const {SnapshotMotion}=await import("../src/game/smoothPlay.ts");
const {mergeRemotePress,remotePressActive,shouldAcceptRoomUpdate,hostSyncPaused}=await import("../src/game/matchContinuity.ts");
const {buildCourseLayout}=await import("../src/game/TrackData.ts");
const {CLASSIC_MUTATORS}=await import("../src/game/features/catalog.ts");
delete process.env.DATABASE_URL;
const {createRoom,joinRoom,updateRoomAction}=await import("../src/lib/db.ts");
const noop=()=>{};
const players=[{playerId:"host",isHost:true,seatIndex:0,nickname:"Host"},{playerId:"guest",isHost:false,seatIndex:2,nickname:"Guest"},{playerId:"third",isHost:false,seatIndex:4,nickname:"Third"}];
const array=Array(6).fill(false);
const snapshot=(runId,elapsedMs=850,finished=false,epoch=1)=>({type:"snapshot",matchEpoch:epoch,runId,worldTime:52+elapsedMs/1000,x:0,z:0,vx:0,vz:0,angle:0,angularVel:0,elapsedMs,runActive:!finished,checkpointIndex:0,trackSampleIndex:10,popsCount:0,popTimer:0,finished,seatFarting:array,seatBraking:array,seatPressure:Array(6).fill(1)});

test("two quick press/release packets coalesced by actual HTTPS fallback still deliver a thrust pulse",()=>{
 const relay=new GameHttpRelay("TEST","guest",noop,noop);
 // Simulate in-flight exchange while the player taps twice before next poll.
 relay.targets=new Set(["host"]); relay.inFlight=true;relay.lastGameplayAt=performance.now();
 for(const [farting,pressCount] of [[true,1],[false,1],[true,2],[false,2]])relay.send(["host"],JSON.stringify({type:"input",matchEpoch:1,runId:1,inputSession:"new",seatIndex:2,pressCount,farting}));
 const remaining=[...relay.queue.values()].map(v=>JSON.parse(v.msg.raw));
 assert.equal(remaining.length,1);assert.equal(remaining[0].farting,false);
 const p=mergeRemotePress(undefined,remaining[0],1000);
 assert(remotePressActive(p,1000));assert(remotePressActive(p,1199));assert(!remotePressActive(p,1201));
 const duplicate=mergeRemotePress(p,remaining[0],1050);
 assert.equal(duplicate.pulseUntil,p.pulseUntil);
 relay.dispose();
});
test("held inputs, repeated heartbeat, releases, stale counts and disconnect timeout are safe",()=>{
 let p=mergeRemotePress(undefined,{inputSession:"a",pressCount:1,farting:true},100);
 p=mergeRemotePress(p,{inputSession:"a",pressCount:1,farting:true},500);
 assert(remotePressActive(p,1000));assert(!remotePressActive(p,1701));
 p=mergeRemotePress(p,{inputSession:"a",pressCount:1,farting:false},550);
 assert(!remotePressActive(p,551));
 assert.equal(mergeRemotePress(p,{inputSession:"a",pressCount:0,farting:true},650),null);
 const paused=mergeRemotePress(p,{inputSession:"a",pressCount:2,farting:true},700,true);
 assert(!remotePressActive(paused,701));
 const resumed=mergeRemotePress(paused,{inputSession:"a",pressCount:2,farting:false},950);
 assert(!remotePressActive(resumed,951));
 const newTap=mergeRemotePress(resumed,{inputSession:"a",pressCount:3,farting:false},1000);
 assert(remotePressActive(newTap,1010));
});
test("existing player rejoin preserves epoch and seat; lobby recovery and next launch reject older room responses",async()=>{
 for(let n=3;n<=6;n++){
  const lobby=await createRoom("host"+n,"Host",0);
  for(let i=1;i<n;i++)await joinRoom(lobby.code,"guest"+n+i,"Guest",i);
  const running=await updateRoomAction(lobby.code,"host"+n,"start_game");
  assert.equal(running.matchEpoch,lobby.matchEpoch+1);
  assert.equal((await updateRoomAction(lobby.code,"host"+n,"start_game")).matchEpoch,running.matchEpoch);
  const joined=(await joinRoom(lobby.code,"guest"+n+"1","Guest",5)).room;
  assert.equal(joined.matchEpoch,running.matchEpoch);assert.equal(joined.players.find(p=>p.playerId==="guest"+n+"1").seatIndex,1);
  const recovered=await updateRoomAction(lobby.code,"host"+n,"return_lobby");
  assert.equal(recovered.matchEpoch,running.matchEpoch+1);assert.equal(recovered.status,"lobby");
  assert(!shouldAcceptRoomUpdate(recovered,running));
  const next=await updateRoomAction(lobby.code,"host"+n,"start_game");
  assert.equal(next.matchEpoch,recovered.matchEpoch+1);assert(!shouldAcceptRoomUpdate(next,recovered));
  assert(shouldAcceptRoomUpdate(recovered,next));
  const left=await updateRoomAction(lobby.code,"guest"+n+"1","leave");
  assert.equal(left.matchEpoch,next.matchEpoch+1);assert.equal(left.status,"lobby");
 }
});
function guest(){
 const g=Object.create(GameEngine.prototype), resets=[], finishes=[], sent=[];
 const layout=buildCourseLayout();
 Object.assign(g,{matchEpoch:1,runId:1,mode:"coop",seatCount:6,coopHeading:0,finished:true,elapsedMs:50000,worldTime:50,checkpointIndex:4,
 roomPlayers:players,isHost:false,localSeatIndex:2,localPlayerId:"guest",inputSession:"test",pressCount:0,lastGuestFart:null,lastGuestInputMs:-Infinity,
 webrtc:null,guestPaused:false,lastHostSnapshotAt:performance.now(),hostPauseSignaled:false,
 remoteMotion:new SnapshotMotion(),guestHasPose:true,popTimer:0,lastSnapshotElapsed:50000,lastSnapshotPopping:false,lastSnapshotPopCount:0,
 rx:0,rz:0,vx:0,vz:0,nearestSampleIdx:0,layout,levelId:"original",courseName:"Classic Rapids",mutators:CLASSIC_MUTATORS,
 cameraCenter:new THREE.Vector3(),camForward:new THREE.Vector2(0,-1),trackRig:{setCheckpointActivated:noop},raftRig:{root:{visible:true}},chiliManager:{resetAll:noop,applyCooldowns:noop},rivalRaft:{reset:noop},
 sound:{playVictoryFanfare:noop},particles:{spawnVictoryConfetti:noop},readCoopInput:()=>({thrust:false}),
 showBanner:noop,clearInputs:()=>{},onRunReset:()=>resets.push(g.runId),onRunFinished:(s)=>finishes.push(s)});
 return {g,resets,finishes,sent};
}
test("missed reset event recovered from later new-run snapshot; old round/epoch packets cannot stick Victory modal",()=>{
 const {g,resets,finishes}=guest();
 g.handleIncomingPacket("host",snapshot(2,850));
 assert.equal(g.finished,false);assert.equal(g.elapsedMs,850);assert.deepEqual(resets,[2]);
 g.handleIncomingPacket("host",{type:"event",event:"finish",matchEpoch:1,runId:1,timeMs:30000});
 g.handleIncomingPacket("host",snapshot(1,100000,true));
 g.handleIncomingPacket("host",snapshot(3,100000,true,0));
 assert.equal(g.runId,2);assert.equal(g.finished,false);assert.equal(finishes.length,0);
 g.handleIncomingPacket("host",{type:"event",event:"reset",matchEpoch:1,runId:2});
 assert.deepEqual(resets,[2],"duplicate reset cannot clear active state");
 g.handleIncomingPacket("host",snapshot(2,40000,true));
 assert.equal(g.finished,true);assert.equal(finishes.length,1);
 g.handleIncomingPacket("host",snapshot(2,40000,true));assert.equal(finishes.length,1);
 g.handleIncomingPacket("host",{type:"event",event:"reset",matchEpoch:1,runId:3});
 assert.equal(g.finished,false);assert.deepEqual(resets,[2,3]);
});
test("manager attaching after game canvas initialization restores guest thrust without rebuilding game",()=>{
 const {g,sent}=guest();
 g.finished=false;g.readCoopInput=()=>({thrust:true});
 g.setNetworkManager({sendTo:(id,packet)=>sent.push({id,packet})});
 assert.equal(sent.length,1);assert.equal(sent[0].id,"host");
 assert(sent[0].packet.farting);assert.equal(sent[0].packet.pressCount,1);
 assert.equal(sent[0].packet.matchEpoch,1);assert.equal(sent[0].packet.runId,1);
 g.readCoopInput=()=>({thrust:false});g.flushGuestInput();
 assert.equal(sent.at(-1).packet.pressCount,1);assert.equal(sent.at(-1).packet.farting,false);
});
test("host pause visible immediately, silence detected, valid snapshot resumes without resetting run",()=>{
 const {g,resets}=guest();
 g.finished=false;
 g.handleIncomingPacket("host",{type:"event",event:"host_pause",matchEpoch:1,runId:1,paused:true});
 assert(g.guestPaused);assert(hostSyncPaused(0,100,true));assert(hostSyncPaused(100,2101,false));
 g.handleIncomingPacket("host",snapshot(1,1000));
 assert(!g.guestPaused);assert.equal(g.elapsedMs,1000);assert.deepEqual(resets,[]);
 assert(!hostSyncPaused(2000,2101,false));
 const h=Object.create(GameEngine.prototype), packets=[];
 Object.assign(h,{mode:"coop",isHost:true,matchEpoch:1,runId:1,hostSuspended:false,remoteInputs:new Map([[2,{session:"g",count:2,updatedAt:1,pulseUntil:1000,farting:true}]]),seatFarting:Array(6).fill(true),clearInputs:noop,webrtc:{broadcast:p=>packets.push(p)}});
 h.setHostSuspended(true);assert.equal(h.remoteInputs.get(2).count,2);assert(!h.remoteInputs.get(2).farting);assert(h.seatFarting.every(x=>!x));assert.equal(packets[0].paused,true);
 h.setHostSuspended(false);assert.equal(packets[1].paused,false);
});

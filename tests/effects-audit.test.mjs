import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith('@/'))return next(pathToFileURL(resolve('src',spec.slice(2)+'.ts')).href,ctx);
 if(spec.startsWith('.')&&ctx.parentURL?.endsWith('.ts')&&!/\.[a-z]+$/i.test(spec)){
  try{return next(spec+'.ts',ctx)}catch{return next(spec+'/index.ts',ctx)}
 }
 return next(spec,ctx);
}});
const THREE=await import('three');
const {ALL_NEW_LEVELS,prepareLayoutForUpgrades,applyLevelVisualTheme,createLevelUpgradeRuntime}=await import('../src/game/levels/index.ts');
const {RAFT_RADIUS,buildCourseLayout,getGateOpenFactor,getCrusherState,getMinePosition,SPIKE_BORDER_INSET}=await import('../src/game/TrackData.ts');
const {buildTrackScene}=await import('../src/game/TrackBuilder.ts');
const {CLASSIC_MUTATORS,reverseCourseLayout,getCourseCatalogEntry}=await import("../src/game/features/catalog.ts");
const {createChiliPickupManager}=await import("../src/game/features/pickups.ts");
const {GameEngine}=await import('../src/game/GameEngine.ts');
const data=(id)=>ALL_NEW_LEVELS.find(l=>l.levelId===id);
const runtime=(id)=>{
 const level=data(id),scene=new THREE.Scene();
 applyLevelVisualTheme(scene,level.visualTheme);
 const base=level.buildLayout(),layout=prepareLayoutForUpgrades(base,level.optionalUpgrades);
 return {level,base,layout,scene,up:createLevelUpgradeRuntime(scene,layout,level.optionalUpgrades,level.visualTheme)};
};
const state=(rx,rz,vx=0,vz=0)=>({rx,rz,vx,vz,angularVel:0});
const nearest=(samples,x,z)=>samples.reduce((a,b)=>Math.hypot(b.x-x,b.z-z)<Math.hypot(a.x-x,a.z-z)?b:a);
const near=(x,y,e=1e-6)=>Math.abs(x-y)<e;
test('all 3 Tidal Locks current regions actually push in the defined direction and animate arrows',()=>{
 const {level,up}=runtime('tidal-locks');
 for(const cz of level.optionalUpgrades.currentZones){
  const s=state(cz.centerX,cz.centerZ),r=up.stepPhysics(s,0,0.1);
  assert(near(s.vx,cz.dirX*cz.strength*.1));assert(near(s.vz,cz.dirZ*cz.strength*.1));assert.equal(r.poppedReason,null);
 }
 const s=state(0,10);up.stepPhysics(s,0,.1);assert.equal(s.vx,0);assert.equal(s.vz,0);
 up.updateVisuals(0,0,0);const pos=up.group.children[1].position.clone();up.updateVisuals(.75,0,0);assert(pos.distanceTo(up.group.children[1].position)>0.1);
});
test('all 6 Bumper Bay floating bumpers reflect an incoming raft, produce outward speed and never pop',()=>{
 const {level,layout,base,up}=runtime('bumper-bay');
 assert(layout.boulders.length<base.boulders.length);
 for(const b of level.optionalUpgrades.floatingBumpers){
  const p=nearest(layout.samples,b.nearX,b.nearZ),off=b.lateralMode==='ratio'?b.lateralValue*(p.halfWidth-.6):b.lateralValue;
  const x=p.x+p.nx*off,z=p.z+p.nz*off,d=RAFT_RADIUS+b.radius-.35;
  const s=state(x+p.tx*d,z+p.tz*d,-p.tx*4,-p.tz*4);
  const r=up.stepPhysics(s,.2,.016);
  assert(r.bounced,b.id);assert.equal(r.poppedReason,null);
  assert(s.vx*p.tx+s.vz*p.tz>=b.minImpulseSpeed-1e-5,b.id);
  assert(Math.hypot(s.rx-x,s.rz-z)>=RAFT_RADIUS+b.radius-.201,b.id);
 }
 assert(up.group.children.length===6);
});
test('Whirlpool has inward force, lateral swirl and torque, fades to zero outside the basin; rings rotate',()=>{
 const {level,up}=runtime('whirlpool-bend');const w=level.optionalUpgrades.whirlpools[0],s=state(w.centerX+w.coreRadius+2,w.centerZ);
 up.stepPhysics(s,0,.1);assert(s.vx<0);assert(s.vz*w.swirlDirection<0);assert(s.angularVel*w.swirlDirection>0);
 const out=state(w.centerX+w.outerWarningRadius+2,w.centerZ);up.stepPhysics(out,0,.2);assert.equal(out.vx,0);assert.equal(out.angularVel,0);
 up.updateVisuals(.75,s.rx,s.rz);assert(Math.abs(up.group.children[0].rotation.y)>.5);
});
test('all 5 Driftwood logs visibly move and their correct collision behavior is executed',()=>{
 const {level,base,layout,up}=runtime('driftwood-run');
 assert(base.mines.length>0);assert.equal(layout.mines.length,0);
 let smooth=0,lethal=0;
 for(const [i,log] of level.optionalUpgrades.floatingLogs.entries()){
  const p=nearest(layout.samples,log.anchorX,log.anchorZ),t=.73;
  const off=Math.sin(t*log.patrolSpeed+log.phase)*log.patrolAmp,x=p.x+p.nx*off,z=p.z+p.nz*off;
  const radius=RAFT_RADIUS+log.radius-.22;
  const s=state(x+p.tx*(radius-.2),z+p.tz*(radius-.2),-p.tx*4,-p.tz*4);
  const r=up.stepPhysics(s,t,.016);
  if(log.behavior==='pop'){assert.equal(r.poppedReason,'SPIKED TIMBER',log.id);lethal++;}
  else{assert.equal(r.poppedReason,null);assert(r.bounced,log.id);assert(s.vx*p.tx+s.vz*p.tz>0);smooth++;}
  up.updateVisuals(t,0,0);
  assert(near(up.group.children[i].position.x,x));assert(near(up.group.children[i].position.z,z));
  const before=up.group.children[i].position.clone();up.updateVisuals(t+.7,0,0);assert(before.distanceTo(up.group.children[i].position)>.01);
 }
 assert.equal(smooth,2);assert.equal(lethal,3);
});
test('both fog bands dynamically narrow and restore sight distance; all 13 buoys are luminous and color/shape coded',()=>{
 const {level,scene,up}=runtime('foglight-creek');
 assert.equal(up.group.children.length,13);
 for(const f of level.optionalUpgrades.fogZones){
  for(let i=0;i<160;i++)up.updateVisuals(i*.016,(f.startX+f.endX)/2,(f.startZ+f.endZ)/2);
  assert(Math.abs(scene.fog.near-f.fogNear)<.01);assert(Math.abs(scene.fog.far-f.fogFar)<.01);
  assert(scene.fog.far>=72);
  for(let i=0;i<160;i++)up.updateVisuals(i*.016,0,16);
  assert(Math.abs(scene.fog.far-level.visualTheme.fogFar)<.01);
 }
 const shapes=new Set();
 for(const [i,b] of level.optionalUpgrades.illuminatedBuoys.entries()){
  const group=up.group.children[i];shapes.add(b.shape);
  assert(group.children.every(m=>m.material.emissive.getHexString()===new THREE.Color(b.colorHex).getHexString()));
 }
 assert.equal(shapes.size,3);
});
test('all 8 visual theme palettes actually color water, cliff, grass, spikes and sky',()=>{
 const ctx=new Proxy({}, {get:(o,k)=>o[k]??(()=>{}),set:(o,k,v)=>{o[k]=v;return true}});
 const old=globalThis.document;globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>ctx})};
 try{for(const l of ALL_NEW_LEVELS){
  const scene=new THREE.Scene();applyLevelVisualTheme(scene,l.visualTheme);
  assert(scene.background.equals(new THREE.Color(l.visualTheme.skyHex)),l.name);
  buildTrackScene(scene,l.buildLayout(),l.visualTheme);
  const colors=new Set();scene.traverse(o=>{const mats=Array.isArray(o.material)?o.material:[o.material];for(const m of mats)if(m?.color)colors.add(m.color.getHexString());});
  for(const k of ['waterHex','grassHex','cliffHex','spikeBumperHex'])assert(colors.has(new THREE.Color(l.visualTheme[k]).getHexString()),l.name+' '+k);
 }}finally{globalThis.document=old;}
});
// Actual engine step with non-rendering dependencies stubbed. This tests the production
// host collision paths, checkpoint, finish and pop effects; no simulated claim about keyboard play.
const makeHost=(levelId='original', mutators=CLASSIC_MUTATORS)=>{
 const l=data(levelId),base=l?prepareLayoutForUpgrades(l.buildLayout(),l.optionalUpgrades):buildCourseLayout();
 const layout=mutators.reverseCourse?reverseCourseLayout(base):base;
 const scene=new THREE.Scene(),up=l?.optionalUpgrades?createLevelUpgradeRuntime(scene,layout,l.optionalUpgrades,l.visualTheme):undefined;
 const pops=[],events=[],results=[];
 const noop=()=>{}, sound=new Proxy({}, {get:()=>noop});
 const h={
 layout,mutators,courseName:getCourseCatalogEntry(levelId).name,upgradeRuntime:up,worldTime:0,
 spicyTimer:0,syncCooldown:0,syncComboCount:0,chilisGrabbed:0,recordedGhost:[],ghostSampleAccum:0,ghostSampleInterval:.5,
 prevSeatFarting:[false,false,false,false],seatFartStartAt:[-10,-10,-10,-10],seatLastFartAt:[-10,-10,-10,-10],seatFartSeconds:[0,0,0,0],seatBrakeSeconds:[0,0,0,0],seatSyncTriggers:[0,0,0,0],
 chiliManager:createChiliPickupManager(scene,layout,mutators.spicyPickups,base,l?.optionalUpgrades),buildTelemetry:()=>[],bannerTimer:0,popTimer:0,runActive:true,finished:false,elapsedMs:500,seatCount:4,
 raftAngle:0,angularVel:0,rx:layout.samples[0].x,rz:layout.samples[0].z,vx:0,vz:0,
 seatFartCooldown:[0,0,0,0],seatPressure:[1,1,1,1],seatFarting:[false,false,false,false],seatBraking:[false,false,false,false],
 mode:'solo',isHost:true,levelId,roomPlayers:[],checkpointIndex:0,nearestSampleIdx:0,popsCount:0,rippleAccum:0,
 sound,particles:{spawnRipple:noop,spawnVictoryConfetti:noop},trackRig:{setCheckpointActivated:i=>events.push(i)},
 computeLocalAndSeatInputs:()=>({farting:[false,false,false,false],braking:[false,false,false,false],leans:[0,0,0,0],boosts:[false,false,false,false]}),
 showBanner:noop,triggerBearFartVisuals:noop,broadcastMatch:noop,triggerPop:r=>pops.push(r),
 getActiveTeamNames:()=>['QA'],onRunFinished:r=>results.push(r)
 };
 return {h,pops,events,results,layout,step:()=>GameEngine.prototype.stepHostSimulation.call(h,.001)};
};
test('real host simulation triggers blocked gate, lethal crusher and mine collision',()=>{
 {
  const {h,pops,layout,step}=makeHost('tidal-locks');const gate=layout.doubleGates[0];
  const time=Array.from({length:800},(_,i)=>i*.01).find(t=>getGateOpenFactor(gate,t)<.02);
  h.rx=gate.x;h.rz=gate.z;h.nearestSampleIdx=gate.sampleIndex;h.worldTime=time;
  step();assert(pops.includes('SPIKED GATE'));
 }
 {
  const {h,pops,layout,step}=makeHost('piston-pass');const c=layout.crushers[0];
  const time=Array.from({length:800},(_,i)=>i*.01).find(t=>getCrusherState(c,t).isLethal);
  h.rx=c.x;h.rz=c.z;h.nearestSampleIdx=c.sampleIndex;h.worldTime=time;step();assert(pops.includes('OVERHEAD CRUSHER'));
 }
 {
  const {h,pops,layout,step}=makeHost('bumper-bay');const m=layout.mines[0],p=getMinePosition(m,.001);
  h.rx=p.x;h.rz=p.z;h.nearestSampleIdx=m.sampleIndex;step();assert(pops.includes('SPIKED MINE'));
 }
});
for(const id of ['original',...ALL_NEW_LEVELS.map(l=>l.levelId)])test(id+' host progresses all checkpoints and finish event with correct course ID',()=>{
 const {h,pops,events,layout,results,step}=makeHost(id);
 for(const cp of layout.checkpoints.slice(1)){
  h.rx=cp.x;h.rz=cp.z;h.nearestSampleIdx=cp.sampleIndex;step();
  assert.equal(h.checkpointIndex,cp.id);
 }
 const finish=layout.samples[layout.finishLineIndex];h.rx=finish.x;h.rz=finish.z;h.nearestSampleIdx=finish.index;step();
 assert.equal(h.finished,true);assert.equal(results.length,1);assert.equal(results[0].levelId,id);step();assert.equal(results.length,1);
});

test('reverse mode completes all nine rivers with ordered checkpoints and correct direction',()=>{
 for (const id of ['original',...ALL_NEW_LEVELS.map(l=>l.levelId)]) {
   const {h,layout,results,step}=makeHost(id,{...CLASSIC_MUTATORS,reverseCourse:true});
   for(const cp of layout.checkpoints.slice(1)){
     h.rx=cp.x;h.rz=cp.z;h.nearestSampleIdx=cp.sampleIndex;step();
     assert.equal(h.checkpointIndex,cp.id,id);
   }
   const finish=layout.samples[layout.finishLineIndex];h.rx=finish.x;h.rz=finish.z;h.nearestSampleIdx=finish.index;step();
   assert.equal(results.length,1,id);assert.equal(results[0].mutators.reverseCourse,true,id);
 }
});
test('all nine courses have reachable chili placements outside swept log and bumper collision envelopes',()=>{
 for(const id of ['original',...ALL_NEW_LEVELS.map(l=>l.levelId)]) {
   const l=data(id),base=l?prepareLayoutForUpgrades(l.buildLayout(),l.optionalUpgrades):buildCourseLayout();
   for (const reverse of [false,true]) {
     const layout=reverse?reverseCourseLayout(base):base, scene=new THREE.Scene();
     const mgr=createChiliPickupManager(scene,layout,true,base,l?.optionalUpgrades);
     const pick=scene.children[0].children;
     assert.equal(pick.length,4,id+' reverse='+reverse);
     for(const p of pick) {
       for(const log of l?.optionalUpgrades?.floatingLogs??[]) {
         const n=nearest(base.samples,log.anchorX,log.anchorZ),dx=p.position.x-n.x,dz=p.position.z-n.z;
         const along=dx*n.tx+dz*n.tz,lat=dx*n.nx+dz*n.nz;
         assert(Math.hypot(along,Math.max(0,Math.abs(lat)-log.patrolAmp-log.halfLength))>=log.radius+RAFT_RADIUS+1.5-1e-8,id+' '+log.id);
       }
       for(const b of l?.optionalUpgrades?.floatingBumpers??[]) {
         const n=nearest(base.samples,b.nearX,b.nearZ),off=b.lateralMode==='ratio'?b.lateralValue*(n.halfWidth-.6):b.lateralValue;
         assert(Math.hypot(p.position.x-n.x-n.nx*off,p.position.z-n.z-n.nz*off)>=b.radius+RAFT_RADIUS+1.5-1e-8,id+' '+b.id);
       }
     }
     const p=pick[0];const uid=mgr.update(0,.01,p.position.x,p.position.z,true);
     assert.notEqual(uid,null);assert.equal(mgr.cooldowns()[uid],14);
     assert.equal(mgr.update(0,.01,p.position.x,p.position.z,true),null);
     mgr.resetAll();assert.deepEqual(mgr.cooldowns(),[0,0,0,0]);
   }
 }
});
test('ghost recording retains start and finish of a race much longer than 75 seconds',()=>{
 const {h,layout,results}=makeHost('original');
 h.recordedGhost=[{t:0,x:h.rx,z:h.rz,a:0}];h.elapsedMs=0;
 h.nearestSampleIdx=layout.startLineIndex; const p=layout.samples[layout.startLineIndex];h.rx=p.x;h.rz=p.z;
 for(let i=0;i<4000;i++) GameEngine.prototype.stepHostSimulation.call(h,.05);
 for(const cp of layout.checkpoints.slice(1)){h.rx=cp.x;h.rz=cp.z;h.nearestSampleIdx=cp.sampleIndex;GameEngine.prototype.stepHostSimulation.call(h,.01);}
 const finish=layout.samples[layout.finishLineIndex];h.rx=finish.x;h.rz=finish.z;h.nearestSampleIdx=finish.index;GameEngine.prototype.stepHostSimulation.call(h,.01);
 assert.equal(results.length,1);const {ghostPath,timeMs}=results[0];
 assert(ghostPath.length<=150);assert.equal(ghostPath[0].t,0);assert(ghostPath.at(-1).t>190);
 assert(Math.abs(ghostPath.at(-1).t-timeMs/1000)<.011);
 assert(ghostPath.every((p,i)=>i===0||p.t>ghostPath[i-1].t));
});
test('sync combo uses two separate occupied players, applies once, and manual boost remains independent',()=>{
 const {h,layout}=makeHost('original',{...CLASSIC_MUTATORS,syncCombo:true});
 h.mode='coop';h.coopHeading=0;h.roomPlayers=[{playerId:'a',seatIndex:0,isHost:true},{playerId:'b',seatIndex:1,isHost:false}];
 h.raftRig={bears:[{outwardLocal:{x:-1,y:0}},{outwardLocal:{x:0,y:1}},{outwardLocal:{x:1,y:0}},{outwardLocal:{x:0,y:-1}}]};
 h.particles.spawnSyncShockwave=()=>{};h.computeLocalAndSeatInputs=()=>({farting:[true,true,false,false],braking:[false,false,false,false],leans:[0,0,0,0],boosts:[false,false,false,false]});
 const p=layout.samples[layout.startLineIndex];h.rx=p.x;h.rz=p.z;h.nearestSampleIdx=p.index;
 GameEngine.prototype.stepHostSimulation.call(h,.02);
 assert.equal(h.syncComboCount,1);assert(h.syncCooldown>1);assert(h.vx>0);assert(h.vz<0);
 GameEngine.prototype.stepHostSimulation.call(h,.02);assert.equal(h.syncComboCount,1);
});
test('spicy pickup changes thrust pressure, turbo does not replace manual boost',()=>{
 const {h,layout}=makeHost('original',{...CLASSIC_MUTATORS,spicyPickups:true});
 h.raftRig={bears:[{outwardLocal:{x:0,y:1}},{outwardLocal:{x:1,y:0}},{outwardLocal:{x:0,y:-1}},{outwardLocal:{x:-1,y:0}}]};
 h.spicyTimer=3.6;h.particles.spawnChiliBurst=()=>{};
 h.computeLocalAndSeatInputs=()=>({farting:[true,false,false,false],braking:[false,false,false,false],leans:[0,0,0,0],boosts:[false,false,false,false]});
 const p=layout.samples[layout.startLineIndex];h.rx=p.x;h.rz=p.z;h.nearestSampleIdx=p.index;
 GameEngine.prototype.stepHostSimulation.call(h,.05);assert(Math.abs(h.seatPressure[0]-(1-.05*.16))<1e-6);
 assert(h.vz<0);assert(h.spicyTimer<3.6);
});

test('fixed crew 3–6: each occupied seat has equal thrust, all vectors cancel, no one can rotate raft',async()=>{
 const {balancedCrewDirections}=await import('../src/game/fixedCoop.ts');
 for(const n of [3,4,5,6]){
  const seatIds=[0,2,4,1,3,5].slice(0,n),dirs=balancedCrewDirections(seatIds);
  const radius=1;let sumX=0,sumZ=0;
  for(const d of dirs){assert(Math.abs(Math.hypot(d.outwardX,d.outwardZ)-radius)<1e-10);sumX+=d.outwardX;sumZ+=d.outwardZ;}
  assert(Math.hypot(sumX,sumZ)<1e-10);
  const gaps=dirs.map((d,i)=>((dirs[(i+1)%n].angle-d.angle+Math.PI*2)%(Math.PI*2)));
  assert(gaps.every(g=>Math.abs(g-2*Math.PI/n)<1e-10&&g<Math.PI));
  function simulation(firing){
   const {h,layout}=makeHost('original',CLASSIC_MUTATORS);
   const six=val=>Array.from({length:6},()=>val);
   h.mode='coop';h.coopHeading=.37;h.raftAngle=.37;h.angularVel=8;h.seatCount=6;h.roomPlayers=dirs.map(d=>({seatIndex:d.seatIndex,playerId:"p"+d.seatIndex}));
   h.raftRig={bears:Array.from({length:6},(_,i)=>{const d=dirs.find(x=>x.seatIndex===i);return {outwardLocal:{x:d?.outwardX??0,y:d?.outwardZ??0}};})};
   h.prevSeatFarting=six(false);h.seatFarting=six(false);h.seatBraking=six(false);h.seatPressure=six(1);h.seatFartCooldown=six(0);h.seatFartStartAt=six(-10);h.seatLastFartAt=six(-10);h.seatFartSeconds=six(0);h.seatBrakeSeconds=six(0);h.seatSyncTriggers=six(0);
   h.computeLocalAndSeatInputs=()=>({farting:Array.from({length:6},(_,i)=>firing.includes(i)),braking:six(false),leans:six(1),boosts:six(false)});
   h.upgradeRuntime={stepPhysics:state=>{state.angularVel=12;return {bounced:false,poppedReason:null}}};
   const p=layout.samples[layout.startLineIndex];h.rx=p.x;h.rz=p.z;h.nearestSampleIdx=p.index;
   GameEngine.prototype.stepHostSimulation.call(h,.02);
   assert.equal(h.raftAngle,.37);assert.equal(h.angularVel,0);
   return h;
  }
  const lengths=dirs.map(d=>{const state=simulation([d.seatIndex]);const c=Math.cos(.37),ss=Math.sin(.37);const fx=-(d.outwardX*c+d.outwardZ*ss),fz=-(-d.outwardX*ss+d.outwardZ*c);assert(state.vx*fx+state.vz*fz>0);assert(Math.abs(state.vx*fz-state.vz*fx)<1e-8);return Math.hypot(state.vx,state.vz);});
  assert(Math.max(...lengths)-Math.min(...lengths)<1e-8);
  const all=simulation(seatIds);assert(Math.hypot(all.vx,all.vz)<1e-8);
 }
});
test('actual Three raft positions are evenly spaced for sparse selected bear IDs',async()=>{
 const {buildRaftRig}=await import('../src/game/RaftBuilder.ts');
 const {balancedCrewDirections}=await import('../src/game/fixedCoop.ts');
 const ctx=new Proxy({}, {get:(o,k)=>k==='measureText'?()=>({width:40}):o[k]??(()=>{}),set:(o,k,v)=>{o[k]=v;return true}});
 const old=globalThis.document;globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>ctx})};
 try{
  for(const ids of [[0,2,4],[1,2,4,5],[0,1,2,4,5],[0,1,2,3,4,5]]){
   const raft=buildRaftRig(6,undefined,ids),expected=balancedCrewDirections(ids);
   assert.equal(raft.bears.filter(b=>b.group.visible).length,ids.length);
   for(const d of expected){const b=raft.bears[d.seatIndex];assert(Math.abs(b.group.position.x-d.outwardX*1.62)<1e-8);assert(Math.abs(b.group.position.z-d.outwardZ*1.62)<1e-8);}
  }
 }finally{globalThis.document=old;}
});

test('spiked wall hits at checkpoints cannot award progress, in all normal and reverse courses',()=>{
 let tested=0;
 for(const id of ['original',...ALL_NEW_LEVELS.map(l=>l.levelId)])for(const reverseCourse of [false,true]){
  const {h,layout,pops,step}=makeHost(id,{...CLASSIC_MUTATORS,reverseCourse});
  for(const cp of layout.checkpoints.slice(1)){
   const sample=layout.samples[cp.sampleIndex];
   if(!sample.hasSpikes)continue;
   const {h:state,pops:collisions,step:tick}=makeHost(id,{...CLASSIC_MUTATORS,reverseCourse});
   let hit=null;
   for(const side of [-1,1])for(let offset=.05;offset<1.8&&hit===null;offset+=.1){
    const d=side*(sample.halfWidth-SPIKE_BORDER_INSET-.12-RAFT_RADIUS+offset);
    const x=sample.x+d*sample.nx,z=sample.z+d*sample.nz;
    const loc=nearest(layout.samples,x,z);
    if(loc.index>=cp.sampleIndex&&loc.index<=cp.sampleIndex+5&&loc.hasSpikes){
      const lateral=(x-loc.x)*loc.nx+(z-loc.z)*loc.nz;
      if(Math.abs(lateral)+RAFT_RADIUS>loc.halfWidth-SPIKE_BORDER_INSET-.12)hit={x,z};
    }
   }
   if(!hit)continue;
   state.checkpointIndex=cp.id-1;state.nearestSampleIdx=cp.sampleIndex-1;state.rx=hit.x;state.rz=hit.z;
   tick();
   if(collisions.includes("SPIKED WALL")){
    tested++;
    assert.equal(state.checkpointIndex,cp.id-1,`${id}: death cannot grant CP ${cp.id}`);
   }
  }
 }
 assert(tested>=25,`tested checkpoints: ${tested}`);
});

test('respawn delay is included in race timer and popped input indicators are cleared',()=>{
 const {h,step}=makeHost();
 h.elapsedMs=10000;h.popTimer=1.28;h.seatFarting.fill(true);h.seatBraking.fill(true);
 for(let i=0;i<1000;i++)step();
 assert(Math.abs(h.elapsedMs-11000)<1e-6);
 assert(h.popTimer>0);
 assert(h.seatFarting.every(v=>!v)&&h.seatBraking.every(v=>!v));
});
test('after victory raft stays frozen and simulation no longer processes thrust or collisions',()=>{
 const {h,layout,step,results}=makeHost();
 for(const cp of layout.checkpoints.slice(1)){h.rx=cp.x;h.rz=cp.z;h.nearestSampleIdx=cp.sampleIndex;step();}
 const f=layout.samples[layout.finishLineIndex];h.rx=f.x;h.rz=f.z;h.nearestSampleIdx=f.index;
 step();assert(h.finished);assert.equal(results.length,1);
 const before=[h.rx,h.rz,h.elapsedMs,h.popsCount];
 h.computeLocalAndSeatInputs=()=>{throw Error('finished race processed input')};
 for(let i=0;i<100;i++)step();
 assert.deepEqual([h.rx,h.rz,h.elapsedMs,h.popsCount],before);assert.equal(results.length,1);
});

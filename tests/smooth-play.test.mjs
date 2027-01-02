import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
registerHooks({resolve(spec,ctx,next){
  if(spec.startsWith("@/")) return next(pathToFileURL(resolve("src",spec.slice(2)+".ts")).href,ctx);
  if(spec.startsWith(".")&&ctx.parentURL?.endsWith(".ts")&&!/\.[a-z]+$/i.test(spec)){
    try{return next(spec+".ts",ctx)}catch{return next(spec+"/index.ts",ctx)}
  }
  return next(spec,ctx);
}});
const THREE = await import("three");
const { AdaptiveGraphics, FixedStepClock, GRAPHICS, SnapshotMotion, renderPixelRatio } = await import("../src/game/smoothPlay.ts");
const { GameEngine } = await import("../src/game/GameEngine.ts");
const { buildRaftRig } = await import("../src/game/RaftBuilder.ts");
const { buildTrackScene } = await import("../src/game/TrackBuilder.ts");
const { buildCourseLayout } = await import("../src/game/TrackData.ts");

test("fixed simulation clock advances equivalent world time at 15, 30, 60 and 120 FPS",()=>{
  for(const fps of [15, 30, 60, 120]){
    const clock=new FixedStepClock();
    let seconds=0, steps=0;
    for(let i=0;i<fps*4;i++)clock.advance(1/fps,dt=>{seconds+=dt;steps++});
    assert.equal(steps,240);assert(Math.abs(seconds-4)<1e-9);
  }
});
test("host catch-up bounded on suspended tab and resumes without time debt",()=>{
  const clock=new FixedStepClock();
  assert.equal(clock.advance(18,()=>{}),15);
  clock.reset();
  assert.equal(clock.advance(1/60,()=>{}),1);
});
test("graphics profile budgets pixels on 4K desktop and high-DPR mobile, drops for sustained poor frame rates",()=>{
  for(const quality of ["high","balanced","low"]){
    for(const [w,h,dpr] of [[3840,2160,2],[390,844,3],[1920,1080,1]]){
      const ratio=renderPixelRatio(w,h,dpr,quality);
      assert(ratio<=dpr&&ratio<=GRAPHICS[quality].maxRatio);
      assert(w*h*ratio*ratio<=GRAPHICS[quality].maxPixels+1);
    }
  }
  const fast=new AdaptiveGraphics(false);
  for(let i=0;i<600;i++)fast.record(1000/60);
  assert.equal(fast.quality,"high");assert.equal(fast.fps,60);
  const slow=new AdaptiveGraphics(false);
  for(let i=0;i<240;i++)slow.record(1000/24);
  assert.equal(slow.quality,"low");assert.equal(slow.fps,24);
  for(let i=0;i<900;i++)slow.record(1000/60);
  assert.equal(slow.quality,"low");
  const mobile=new AdaptiveGraphics(true);
  assert.equal(mobile.quality,"balanced");
});
test("remote motion advances every 60Hz frame between irregular 30Hz packets",()=>{
  const motion=new SnapshotMotion();
  const delivery=[];
  for(let i=0;i<121;i++){
    const t=i/30, drift=[0,12,4,24,8][i%5];
    delivery.push({ms:t*1000+drift,pose:{t,x:10*t,z:3*t,vx:10,vz:3}});
  }
  let last=null, moving=0, total=0;
  for(let i=0;i<240;i++){
    const ms=i*1000/60;
    while(delivery[0]?.ms<=ms){const p=delivery.shift();motion.push(p.pose,ms);}
    const pose=motion.advance(1/60,ms);
    if(i>30){
      total++;
      assert(pose.x>=last.x-1e-8,"no backwards jumps");
      assert(pose.x-last.x<.5,"no large packet-edge movement");
      if(pose.x-last.x>.001)moving++;
      assert(Math.abs(pose.z-.3*pose.x)<1e-7);
    }
    last=pose;
  }
  assert(moving/total>.95,`moving ${moving}/${total}`);
});
test("coarse HTTPS snapshots interpolate at render rate and packet loss extrapolates only 75ms",()=>{
  const motion=new SnapshotMotion();
  let last=null,moving=0,frames=0;
  for(let i=0;i<360;i++){
    const ms=i*1000/60;
    if(i%9===0)motion.push({t:ms/1000,x:ms*.006,z:0,vx:6,vz:0},ms);
    const pose=motion.advance(1/60,ms);
    if(i>60){frames++;if(pose.x-last.x>0.001)moving++;assert(pose.x-last.x<.4);}
    last=pose;
  }
  assert(moving/frames>.9);
  const t=5.85;
  for(let i=0;i<90;i++)last=motion.advance(1/60,6000+i*1000/60);
  assert(last.x<=t*6+.075*6+1e-8);
  assert(motion.push({t:8,x:2,z:4,vx:0,vz:0},8000,true));
  const respawn=motion.advance(1/60,8000);
  assert.equal(respawn.x,2);assert.equal(respawn.z,4);
});
test("co-op camera direction stays identical during acceleration, turning inputs and shake events",()=>{
  const h=Object.create(GameEngine.prototype);
  Object.assign(h,{mode:"coop",cameraCenter:new THREE.Vector3(0,.8,0),camForward:new THREE.Vector2(0,-1),
    camera:new THREE.PerspectiveCamera(52,1,0.5,320),touchScreen:false,rx:0,rz:0,cameraShake:0});
  h.updateCamera(1/60);
  const orientation=h.camera.quaternion.clone();
  for(let i=0;i<120;i++){
    h.rx+=Math.sin(i)*5;h.rz+=Math.cos(i)*4;h.cameraShake=2;
    h.updateCamera(i%2?1/30:1/120);
    assert(h.camera.quaternion.angleTo(orientation)<1e-6);
    assert.equal(h.cameraShake,0);
  }
});
function withCanvas(fn){
  const ctx=new Proxy({}, {get:(o,k)=>k==="measureText"?()=>({width:40}):o[k]??(()=>{}),set:(o,k,v)=>{o[k]=v;return true}});
  const old=globalThis.document;
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>ctx})};
  try{return fn()}finally{globalThis.document=old}
}
test("3–6 fixed-seat rafts remain completely level; solo bob/tilt remains",()=>withCanvas(()=>{
  for(let n=3;n<=6;n++){
    const raft=buildRaftRig(6,undefined,Array.from({length:n},(_,i)=>i));
    for(let t=0;t<2;t+=1/60){
      raft.updateAnimations(t,1/60,[true,false,true,false,true,false],[],8,true);
      assert.equal(raft.ringMesh.rotation.x,0);assert.equal(raft.ringMesh.rotation.y,0);assert.equal(raft.ringMesh.rotation.z,0);
    }
  }
  const solo=buildRaftRig(4);
  solo.updateAnimations(1,1/60,[],[],0);
  assert.notEqual(solo.ringMesh.rotation.x,0);
}));
test("course decoration and hazard spikes are spatially instanced with finite bounds",()=>withCanvas(()=>{
  const scene=new THREE.Scene(), layout=buildCourseLayout();
  const rig=buildTrackScene(scene,layout);
  let instanced=0, instances=0, individualMeshes=0;
  scene.traverse(object=>{
    if(object instanceof THREE.InstancedMesh){
      instanced++;instances+=object.count;
      assert(Number.isFinite(object.boundingSphere.radius));
      if(object.castShadow)assert(object.count<=64);
    }else if(object instanceof THREE.Mesh)individualMeshes++;
  });
  assert(instanced>10);assert(instances>3*instanced);
  assert.equal(rig.gateRigs.length,layout.doubleGates.length);
  assert.equal(rig.crusherRigs.length,layout.crushers.length);
  assert.equal(rig.mineRigs.length,layout.mines.length);
  rig.updateObstacles(5,0,0);
  for(const m of rig.mineRigs)assert(Number.isFinite(m.group.position.x));
  console.log({instanced,instances,individualMeshes});
}));

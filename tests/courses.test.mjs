import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import test from "node:test";
registerHooks({ resolve(spec, ctx, next) {
  if (spec.startsWith("@/")) return next(pathToFileURL(resolve("src", spec.slice(2) + ".ts")).href, ctx);
  if (spec.startsWith(".") && ctx.parentURL?.endsWith(".ts") && !/\.[a-z]+$/i.test(spec)) {
    // Directory imports from the TypeScript source.
    try { return next(spec + ".ts", ctx); } catch { return next(spec + "/index.ts", ctx); }
  }
  return next(spec, ctx);
}});
const THREE = await import("three");
const { COURSE_IDS, courseIdForRoom, generateCourseRoomCode, leaderboardScope } = await import("../src/lib/courseIds.ts");
const { ALL_NEW_LEVELS, prepareLayoutForUpgrades, applyLevelVisualTheme, createLevelUpgradeRuntime } = await import("../src/game/levels/index.ts");
const { buildCourseLayout, RAFT_RADIUS, SPIKE_BORDER_INSET, getGateOpenFactor, getCrusherState, getMinePosition } = await import("../src/game/TrackData.ts");
const { buildTrackScene } = await import("../src/game/TrackBuilder.ts");
const ctx = new Proxy({}, { get: (o,k) => o[k] ?? (() => {}), set: (o,k,v) => { o[k]=v; return true; } });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };

test("all nine IDs, legacy rooms, new rooms, and solo score scopes round-trip", () => {
  assert.deepEqual(ALL_NEW_LEVELS.map(l=>l.levelId), COURSE_IDS.slice(1));
  assert.equal(courseIdForRoom("ABCDEF"), "original");
  for (const id of COURSE_IDS) {
    const code = generateCourseRoomCode(id);
    assert.equal(code.length, 6);
    assert.equal(courseIdForRoom(code), id);
    assert.equal(courseIdForRoom(leaderboardScope(id, null, "solo")), id);
    assert.equal(leaderboardScope(id, code, "coop"), code);
  }
});

const shape = Object.keys(buildCourseLayout()).sort();
for (const course of ALL_NEW_LEVELS) test(course.name + ": compile, checkpoints, meshes, mechanics and clock", () => {
  const base = course.buildLayout(), layout = prepareLayoutForUpgrades(base, course.optionalUpgrades);
  assert.deepEqual(Object.keys(layout).sort(), shape);
  const {samples,checkpoints} = layout;
  assert(samples.every((p,i)=>p.index===i && Object.values(p).every(v=>typeof v==='boolean'||Number.isFinite(v)) && Math.abs(Math.hypot(p.tx,p.tz)-1)<1e-8));
  assert(layout.startLineIndex < layout.finishLineIndex);
  assert(checkpoints.every((p,i)=>p.id===i && (!i||p.sampleIndex>checkpoints[i-1].sampleIndex)));
  const scene = new THREE.Scene();
  applyLevelVisualTheme(scene, course.visualTheme);
  const rig = buildTrackScene(scene, layout, course.visualTheme);
  const upgrades = createLevelUpgradeRuntime(scene, layout, course.optionalUpgrades, course.visualTheme);
  assert.equal(rig.gateRigs.length, layout.doubleGates.length);
  assert.equal(rig.mineRigs.length, layout.mines.length);
  if (course.optionalUpgrades?.floatingLogs?.length) assert.equal(layout.mines.length, 0);
  for (let t=0;t<20;t+=0.2) {
    rig.updateObstacles(t,0,0);
    for (const cp of checkpoints) {
      const sample=samples[cp.sampleIndex];
      assert(sample.halfWidth - (sample.hasSpikes ? SPIKE_BORDER_INSET+0.12 : 0.2) > RAFT_RADIUS);
      for(const m of layout.mines){const pos=getMinePosition(m,t);assert(Math.hypot(cp.x-pos.x,cp.z-pos.z)>=RAFT_RADIUS+m.radius-.25, cp.label+" mine clearance");}
      for(const g of layout.doubleGates) {
        const dx=cp.x-g.x,dz=cp.z-g.z;
        if(Math.abs(dx*g.tx+dz*g.tz)<RAFT_RADIUS+.55) assert(getGateOpenFactor(g,t)*g.halfWidth*.88>=Math.abs(dx*g.nx+dz*g.nz)+RAFT_RADIUS-.32, cp.label+" gate clearance");
      }
      for(const c of layout.crushers) {
        if(!getCrusherState(c,t).isLethal) continue;
        const dx=cp.x-c.x,dz=cp.z-c.z;
        assert(Math.abs(dx*c.tx+dz*c.tz)>=RAFT_RADIUS+.82 || Math.abs(dx*c.nx+dz*c.nz)>=c.halfWidth, cp.label+" crusher clearance");
      }
      upgrades.updateVisuals(t,cp.x,cp.z);
      const state={rx:cp.x,rz:cp.z,vx:0,vz:0,angularVel:0};
      const result=upgrades.stepPhysics(state,t,.016);
      assert(!result.poppedReason, cp.label+" optional hazard clearance");
      assert(Object.values(state).every(Number.isFinite));
    }
  }
  upgrades.dispose();
  assert(!scene.children.includes(upgrades.group));
});

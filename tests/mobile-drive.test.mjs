import assert from 'node:assert/strict';
import { test } from 'node:test';
import { screenTilt, tiltDirection } from '../src/game/tiltSteering.ts';
import { composeTouchInput } from '../src/game/touchDrive.ts';
import { freshBoost, stepBoost } from '../src/game/boost.ts';
import { generateFartPCM } from '../src/game/fartSfx.ts';

test('portrait and both landscape orientations project tilt on screen X', () => {
  assert(Math.abs(screenTilt(0, 20, 0) - 20) < 1e-10);
  assert(Math.abs(screenTilt(-20, 0, 90) - 20) < 1e-10);
  assert(Math.abs(screenTilt(20, 0, 270) - 20) < 1e-10);
  assert.equal(screenTilt(null, 0), null);
  assert.equal(screenTilt(0, NaN), null);
});
test('dead zone, calibrated center, hysteresis, reversal, and stale invalid data', () => {
  assert.equal(tiltDirection(24, 20, 0), 0);
  assert.equal(tiltDirection(29, 20, 0), 1);
  assert.equal(tiltDirection(25, 20, 1), 1);
  assert.equal(tiltDirection(23, 20, 1), 0);
  assert.equal(tiltDirection(11, 20, 1), -1);
  assert.equal(tiltDirection(NaN, 20, 1), 0);
});
test('solo left plus forward and brake, gyro overrides horizontal', () => {
  assert.deepEqual(composeTouchInput('solo', new Set(['left','forward','brake']), null), {horizontal:-1,vertical:1,turn:0,thrust:false,boost:false,brake:true});
  assert.equal(composeTouchInput('solo', new Set(['left']), 0).horizontal, 0);
  assert.equal(composeTouchInput('solo', new Set(['forward']), 1).horizontal, 1);
});
test('co-op turn and thrust/brake remain independent and discrete', () => {
  assert.deepEqual(composeTouchInput('coop', new Set(['turnLeft','thrust']), null), {horizontal:0,vertical:0,turn:1,thrust:true,boost:false,brake:false});
  assert.deepEqual(composeTouchInput('coop', new Set(['brake']), 1), {horizontal:0,vertical:0,turn:-1,thrust:false,boost:false,brake:true});
  assert.equal(composeTouchInput('coop', new Set(['turnLeft','turnRight']), null).turn,0);
});
test('all six audio variants, six seat pitches, start/held at common sample rates have safe PCM and a tapered tail', () => {
  for(const rate of [44100,48000]) for(const pitch of [0.82,0.96,1.08,1.26,0.9,1.17]) for(let v=0;v<6;v++) for(const continued of [false,true]) {
    const pcm=generateFartPCM(rate,pitch,v,continued,31+v);
    assert(pcm.length > rate*0.14 && pcm.length <= rate*0.271);
    let sum=0, peak=0;
    for (const x of pcm) {assert(Number.isFinite(x)); peak=Math.max(peak,Math.abs(x));sum+=x*x;}
    assert(peak<=1 && peak>0.12);
    assert(Math.sqrt(sum/pcm.length)>0.02);
    assert.equal(pcm[0],0); assert.equal(pcm.at(-1),0);
  }
});

test('boost charge drains, cannot reactivate on an endless hold, recharges and can be used again', () => {
  let state = freshBoost();
  const tick = (n, requested, allowed = true) => {
    for (let i=0;i<n;i++) state=stepBoost(state,requested,allowed,0.05);
  };
  tick(20,true);
  assert(state.active);
  assert(Math.abs(state.charge-0.6)<1e-8);
  tick(31,true);
  assert.equal(state.charge,0);
  assert(state.locked && !state.active);
  tick(180,true);
  assert(state.locked && !state.active);
  assert.equal(state.charge,1);
  tick(1,false);
  assert(!state.locked);
  tick(1,true);
  assert(state.active && state.charge<1);
});
test('brake prevents boost activation and charge remains bounded', () => {
  let state=freshBoost();
  for(let i=0;i<300;i++) state=stepBoost(state,true,false,0.05);
  assert.equal(state.charge,1);
  assert(!state.active);
  const touch=composeTouchInput('coop',new Set(['turnRight','boost']),null);
  assert(touch.boost && touch.turn===-1 && !touch.thrust);
});

test('only up/down arrows are needed: solo reverse and chord brake, co-op thrust and brake', () => {
  const forward = composeTouchInput("solo", new Set(["forward"]), null);
  assert.equal(forward.vertical,1); assert(!forward.thrust && !forward.brake);
  const reverse = composeTouchInput("solo", new Set(["backward"]), null);
  assert.equal(reverse.vertical,-1); assert(!reverse.brake);
  const both = composeTouchInput("solo", new Set(["forward","backward"]), null);
  assert.equal(both.vertical,0); assert(both.brake);
  assert(composeTouchInput("coop",new Set(["forward"]),null).thrust);
  assert(composeTouchInput("coop",new Set(["backward"]),null).brake);
  const drive = composeTouchInput("coop",new Set(["forward","boost","turnLeft"]),null);
  assert(drive.thrust && drive.boost && drive.turn===1);
});

test('real sample selection varies by boat speed and boost with stepped loudness', async () => {
  const { fartStrengthForSpeed, fartPlaybackProfile, FART_CLIPS } = await import('../src/game/fartSamples.ts');
  assert.equal(fartStrengthForSpeed(1,false),'soft');
  assert.equal(fartStrengthForSpeed(9,false),'fast');
  assert.equal(fartStrengthForSpeed(0,true),'boost');
  const profiles=['soft','fast','boost'].map(strength=>fartPlaybackProfile(strength, 0, 1));
  assert(profiles[0].gain < profiles[1].gain && profiles[1].gain < profiles[2].gain);
  assert.equal(new Set(profiles.map(p=>p.clip)).size,3);
  const { statSync } = await import('node:fs');
  for (const clip of Object.values(FART_CLIPS).flat()) {
    assert(statSync(new URL('../public/audio/'+clip+'.mp3', import.meta.url)).size > 2000);
  }
});

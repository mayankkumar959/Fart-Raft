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
delete process.env.DATABASE_URL;
const { CLASSIC_MUTATORS, DEFAULT_MUTATORS, rulesKey, mutatorsForRulesKey, sanitizeCosmetics } = await import('../src/game/features/catalog.ts');
const { sanitizeGhostPath }=await import('../src/game/features/ghostAndRival.ts');
const { createRoom, joinRoom, getRoom, recordLeaderboardRun, getLeaderboard } = await import('../src/lib/db.ts');
test('every distinct ruleset has its own reversible key; legacy is classic',()=>{
 const seen=new Set();
 for(let i=0;i<256;i++){
   const key=i===0?'classic':'v1-'+i.toString(16),m=mutatorsForRulesKey(key);
   assert.equal(rulesKey(m),key);seen.add(rulesKey(m));
 }
 assert.equal(seen.size,256);assert.equal(rulesKey(CLASSIC_MUTATORS),'classic');assert.notEqual(rulesKey(DEFAULT_MUTATORS),'classic');
});
test('room config is replicated to joins, without changing existing course-code protocol',async()=>{
 const m={...DEFAULT_MUTATORS,reverseCourse:true,noBrake:true};const c={hat:'crown',raftSkin:'duck',fartTrail:'rainbow'};
 const host=await createRoom('host','Host',0,'driftwood-run',m,c);
 assert.match(host.code,/^06/);
 const guest=await joinRoom(host.code,'guest','Guest',1);
 assert.deepEqual(guest.room.mutators,m);
 assert.deepEqual(guest.room.cosmetics,c);
 assert.deepEqual((await getRoom(host.code)).mutators,m);
 assert.equal((await createRoom('old','Old',0)).mutators.spicyPickups,false);
 assert.equal(sanitizeCosmetics({hat:'invalid'}).hat,'none');
});
test('classic and chaos rules and courses do not mix; full ghost length is retained and invalid ghosts rejected',async()=>{
 const ghost=[{t:0,x:0,z:0,a:0},{t:160,x:10,z:30,a:1}];const rule=rulesKey(DEFAULT_MUTATORS);
 const run={mode:'solo',teamNames:['QA'],timeMs:160000,popsCount:1,playerCount:1};
 await recordLeaderboardRun({...run,roomCode:null});
 await recordLeaderboardRun({...run,roomCode:'06SOLO',rulesKey:rule,ghostPath:ghost});
 await recordLeaderboardRun({...run,roomCode:'06SOLO',timeMs:190000,rulesKey:'classic'});
 assert.equal((await getLeaderboard(15,'original')).entries.length,1);
 const d=await getLeaderboard(15,'driftwood-run','time',rule,true);
 assert.equal(d.entries.length,1);assert.deepEqual(d.topGhost,ghost);
 assert.equal((await getLeaderboard(15,'driftwood-run','time','classic',true)).entries[0].timeMs,190000);
 assert.equal(sanitizeGhostPath([{t:0,x:0,z:0,a:0},{t:0,x:0,z:0,a:0}]),null);
 assert.equal(sanitizeGhostPath(ghost,100000),null);
});

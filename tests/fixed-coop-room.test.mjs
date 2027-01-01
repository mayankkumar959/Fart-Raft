import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith('@/'))return next(pathToFileURL(resolve('src',spec.slice(2)+'.ts')).href,ctx);
 if(spec.startsWith('.')&&ctx.parentURL?.endsWith('.ts')&&!/\.[a-z]+$/i.test(spec)){try{return next(spec+'.ts',ctx)}catch{return next(spec+'/index.ts',ctx)}}
 return next(spec,ctx);
}});
delete process.env.DATABASE_URL;
const {createRoom,joinRoom,updateRoomAction,getRoom}=await import('../src/lib/db.ts');
const {MIN_COOP_PLAYERS}=await import('../src/lib/types.ts');
const {fixedCoopRulesKey,rulesKey,validRulesKey,mutatorsForRulesKey,DEFAULT_MUTATORS}=await import('../src/game/features/catalog.ts');
test('minimum three; selected seat IDs cannot swap during play; joins wait until lobby',async()=>{
 assert.equal(MIN_COOP_PLAYERS,3);
 const room=await createRoom('fixed-h','Host',0);await joinRoom(room.code,'fixed-b','Guest B',2);
 assert.equal((await updateRoomAction(room.code,'fixed-h','start_game')).status,'lobby');
 await joinRoom(room.code,'fixed-c','Guest C',4);
 assert.equal((await updateRoomAction(room.code,'fixed-h','start_game')).status,'playing');
 assert.equal((await updateRoomAction(room.code,'fixed-b','change_seat',1)).players.find(p=>p.playerId==='fixed-b').seatIndex,2);
 assert.equal((await joinRoom(room.code,'fixed-d','Guest D',5)).room,null);
 assert.equal((await joinRoom(room.code,'fixed-b','Guest B',1)).room.players.find(p=>p.playerId==='fixed-b').seatIndex,2);
 const returned=await updateRoomAction(room.code,'fixed-c','leave');
 assert.equal(returned.status,'lobby');assert.equal(returned.players.length,2);
 await joinRoom(room.code,'fixed-d','Guest D',5);assert.equal((await updateRoomAction(room.code,'fixed-h','start_game')).status,'playing');
});
test('all four crew sizes can launch; old leaderboard rule key remains separate',async()=>{
 for(let n=3;n<=6;n++){
  const r=await createRoom('fixedh'+n,'Host',0);
  for(let i=1;i<n;i++)await joinRoom(r.code,'fixed'+n+'-'+i,'Guest',i);
  assert.equal((await updateRoomAction(r.code,'fixedh'+n,'start_game')).status,'playing');
  const key=fixedCoopRulesKey(DEFAULT_MUTATORS,n);
  assert(validRulesKey(key)&&key.startsWith('c2-'+n+'-'));assert.notEqual(key,rulesKey(DEFAULT_MUTATORS));
  assert.equal(mutatorsForRulesKey(key).syncCombo,DEFAULT_MUTATORS.syncCombo);
 }
});

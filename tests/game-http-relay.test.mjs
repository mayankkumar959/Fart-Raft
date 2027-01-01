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
const {createRoom,joinRoom,updateRoomAction}=await import('../src/lib/db.ts');
const {validateGameMailbox,exchangeGameMailbox}=await import('../src/lib/game-http-store.ts');
test('HTTPS store preserves independent six-player latest input, host snapshots, excludes unrelated participants',async()=>{
 for(let n=2;n<=6;n++){
  const ids=Array.from({length:n},(_,i)=>`http-${n}-${i}`);const room=await createRoom(ids[0],ids[0],0);
  for(let i=1;i<n;i++)await joinRoom(room.code,ids[i],ids[i],i);
  const pack=(id,to,packet)=>({fast:true,messages:[{id,to,raw:JSON.stringify(packet)}]});
  const snapshot=pack(1,ids.slice(1),{type:'snapshot',x:1,seatFarting:Array(6).fill(false)});
  assert(validateGameMailbox(snapshot));await exchangeGameMailbox(room.code,ids[0],snapshot);
  for(let i=1;i<n;i++){
   const input=pack(i+1,[ids[0]],{type:'input',playerId:ids[i],seatIndex:i,farting:true,braking:false,lean:0});
   const rows=await exchangeGameMailbox(room.code,ids[i],input);assert(rows.some(p=>p.playerId===ids[0]&&p.payload.messages[0].raw===snapshot.messages[0].raw));
  }
  const rows=await exchangeGameMailbox(room.code,ids[0],snapshot);
  assert.equal(rows.length,n-1);
  assert.deepEqual(rows.map(p=>JSON.parse(p.payload.messages[0].raw).seatIndex).sort(),Array.from({length:n-1},(_,i)=>i+1));
  assert.equal(await exchangeGameMailbox(room.code,'outsider',snapshot),null);
  await updateRoomAction(room.code,ids[n-1],'leave');
  assert.equal((await exchangeGameMailbox(room.code,ids[0],snapshot)).length,n-2);
 }
});
test('mailbox rejects duplicate IDs, malformed packet type and oversized payload',()=>{
 const m={id:1,to:['p1'],raw:'{"type":"input"}'};
 assert(validateGameMailbox({fast:true,messages:[m]}));
 assert.equal(validateGameMailbox({fast:true,messages:[m,m]}),null);
 assert.equal(validateGameMailbox({fast:true,messages:[{...m,raw:'{"type":"bad"}'}]}),null);
 assert.equal(validateGameMailbox({fast:true,messages:[{...m,raw:'x'.repeat(14001)}]}),null);
});

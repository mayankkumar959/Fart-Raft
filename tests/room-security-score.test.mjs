import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
registerHooks({resolve(spec,ctx,next){
 if(spec==='next/server')return next('next/server.js',ctx);
 if(spec.startsWith('@/'))return next(pathToFileURL(resolve('src',spec.slice(2)+'.ts')).href,ctx);
 if(spec.startsWith('.')&&ctx.parentURL?.endsWith('.ts')&&!/\.[a-z]+$/i.test(spec)){try{return next(spec+'.ts',ctx)}catch{return next(spec+'/index.ts',ctx)}}
 return next(spec,ctx);
}});
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
process.env.ROOM_SESSION_SECRET='local-regression-test-only';
const {NextRequest}=await import('next/server.js');
const rooms=await import('../src/app/api/rooms/route.ts');
const room=await import('../src/app/api/rooms/[code]/route.ts');
const signaling=await import('../src/app/api/signaling/route.ts');
const leaderboard=await import('../src/app/api/leaderboard/route.ts');
const {getRoom,updateRoomAction}=await import('../src/lib/db.ts');
const {getCourseCatalogEntry,reverseCourseLayout,rulesKey,CLASSIC_MUTATORS}=await import('../src/game/features/catalog.ts');
const {COURSE_IDS}=await import('../src/lib/courseIds.ts');
const {issueRaceTicket,readRaceTicket,verifyRaceResult}=await import('../src/lib/race-ticket.ts');
const req=(url,method,body,cookie)=>new NextRequest('http://localhost'+url,{method,headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
const cookie=r=>r.headers.get('set-cookie')?.split(';')[0];
const setup=async(n=4,levelId='original')=>{
 const h=await rooms.POST(req('/api/rooms','POST',{playerId:'h'+Math.random(),nickname:'Host',levelId}));
 assert.equal(h.status,200);
 const data=(await h.json()).room, code=data.code, host=data.hostPlayerId, params={params:Promise.resolve({code})}, url='/api/rooms/'+code;
 const peers=[{id:host,session:cookie(h)}];
 for(let i=1;i<n;i++){
  const id='g'+Math.random();
  const r=await room.POST(req(url,'POST',{playerId:id,nickname:'Guest '+i,preferredSeat:i}),params);
  assert.equal(r.status,200);peers.push({id,session:cookie(r)});
 }
 const action=(who,action,session=who.session)=>room.PATCH(req(url,'PATCH',{playerId:who.id,action},session),params);
 return {code,host,params,url,peers,action};
};
function trace(level,reverse=false){
 let layout=getCourseCatalogEntry(level).buildBaseLayout();if(reverse)layout=reverseCourseLayout(layout);
 const samples=layout.samples.slice(layout.startLineIndex,layout.finishLineIndex+1);
 const start=samples[0].dist;const timeMs=Math.round((samples.at(-1).dist-start)/9*1000);
 const ghostPath=samples.filter((_,i)=>i===0||i===samples.length-1||i%Math.max(1,Math.ceil(samples.length/130))===0).map(s=>({t:Math.round((s.dist-start)/9*100)/100,x:s.x,z:s.z,a:0}));
 return {timeMs,popsCount:0,ghostPath};
}
test('all 3–6 player rooms require real session cookies, restrict host actions and prune expired members',async()=>{
 for(let n=3;n<=6;n++){
  const {peers,action,code}=await setup(n);
  const host=peers[0],guest=peers[1];
  assert.equal((await action(host,'start_game','junk=x')).status,401);
  assert.equal((await action(host,'leave',guest.session)).status,401);
  assert.equal((await action(guest,'start_game')).status,403);
  const launched=(await (await action(host,'start_game')).json()).room;
  assert.equal(launched.status,'playing');assert.equal(launched.players.length,n);
  assert.equal((await action(guest,'heartbeat')).status,200);
  launched.players.find(p=>p.playerId===guest.id);const live=await getRoom(code);
  live.players.find(p=>p.playerId===guest.id).lastSeen=new Date(Date.now()-46000).toISOString();
  assert.equal((await action(guest,'heartbeat')).status,410);
  assert.equal((await getRoom(code)).status,'lobby');
  assert.equal(await updateRoomAction(code,guest.id,'heartbeat'),null);
 }
});
test('signaling only works for authenticated current room members',async()=>{
 const {code,peers}=await setup(3);const [h,g]=peers;
 const body={roomCode:code,fromPlayerId:h.id,toPlayerId:g.id,signalType:'offer',payload:{type:'offer',sdp:'test'}};
 assert.equal((await signaling.POST(req('/api/signaling','POST',body,g.session))).status,401);
 assert.equal((await signaling.POST(req('/api/signaling','POST',{...body,toPlayerId:'unrelated'},h.session))).status,400);
 assert.equal((await signaling.POST(req('/api/signaling','POST',body,h.session))).status,200);
 const url='/api/signaling?roomCode='+code+'&playerId='+g.id;
 assert.equal((await signaling.GET(req(url,'GET',undefined,h.session))).status,401);
 const r=await signaling.GET(req(url,'GET',undefined,g.session));assert.equal(r.status,200);assert.equal((await r.json()).signals.length,1);
});
test('race tickets reject unsigned, altered, implausible and too-early scores; all nine normal and reverse courses validate reasonable traces',()=>{
 const now=Date.now();
 for(const level of COURSE_IDS)for(const reverse of [false,true]){
  const data=trace(level,reverse);
  const ticket=issueRaceTicket({mode:'solo',level,rule:rulesKey({...CLASSIC_MUTATORS,reverseCourse:reverse}),roomCode:null,matchEpoch:0,playerId:'qa',teamNames:['Local QA']},now);
  assert.equal(readRaceTicket(ticket.slice(0,-4)+'abcd',now),null);
  const claims=readRaceTicket(ticket,now);
  assert(claims);assert.equal(verifyRaceResult(claims,data.timeMs,0,data.ghostPath,now),null);
  assert(verifyRaceResult(claims,data.timeMs,0,data.ghostPath,now+data.timeMs),level+' '+reverse);
  const fake=[{...data.ghostPath[0]},...data.ghostPath.slice(1).map(x=>({...x,x:0,z:0}))];
  assert.equal(verifyRaceResult(claims,data.timeMs,0,fake,now+data.timeMs),null);
 }
});
test('host-only leaderboard ticket, signed roster preserved after guest leave, idempotent score retry',async()=>{
 const {code,peers,action}=await setup(3);const [h,g]=peers;
 const match=(await (await action(h,'start_game')).json()).room;
 const endpoint='/api/leaderboard', start={action:'start',mode:'coop',roomCode:code,playerId:h.id,levelId:'original',matchEpoch:match.matchEpoch};
 assert.equal((await leaderboard.POST(req(endpoint,'POST',{mode:'coop',timeMs:5000},h.session))).status,401);
 assert.equal((await leaderboard.POST(req(endpoint,'POST',start,g.session))).status,401);
 assert.equal((await leaderboard.POST(req(endpoint,'POST',{...start,playerId:g.id},g.session))).status,409);
 const ticket=(await (await leaderboard.POST(req(endpoint,'POST',start,h.session))).json()).ticket;
 assert(ticket);
 const result={ticket,...trace('original'),teamNames:['Forged'],playerCount:1};
 assert.equal((await leaderboard.POST(req(endpoint,'POST',result,g.session))).status,403);
 assert.equal((await leaderboard.POST(req(endpoint,'POST',result,h.session))).status,422);
 await action(g,'leave');
 const originalNow=Date.now, finish=originalNow()+result.timeMs+500;
 Date.now=()=>finish;
 try{
  const saved=await leaderboard.POST(req(endpoint,'POST',result,h.session));
  assert.equal(saved.status,200);const e=(await saved.json()).entry;
  assert.deepEqual(e.teamNames,['Host','Guest 1','Guest 2']);assert.equal(e.playerCount,3);
  const dup=await leaderboard.POST(req(endpoint,'POST',result,h.session));assert.equal((await dup.json()).entry.id,e.id);
 }finally{Date.now=originalNow;}
});

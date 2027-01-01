import type { GameRelayMessage } from "./game-http-store";
type Queued={msg:GameRelayMessage;at:number;key:string};
type Inbound={playerId:string;fast:boolean;messages:GameRelayMessage[]};

/** Last-resort HTTPS relay. Real-time transports remain preferred.
 * Coalesce state to avoid 30 requests/s or unbounded queue; no media here.
 */
export class GameHttpRelay {
 private code:string;private playerId:string;private onData:(id:string,raw:string)=>void;private onChange:()=>void;
 private targets=new Set<string>();private lastPeers=new Set<string>();private lastResponseAt=0;
 private queue=new Map<string,Queued>();private seen=new Map<string,Map<number,number>>();
 private seq=0;private lastGameplayAt=0;private remoteFast=false;private fallbackNeeded=false;
 private stopped=false;private timer:ReturnType<typeof setTimeout>|null=null;private inFlight=false;private controller:AbortController|null=null;private failures=0;
 constructor(code:string,playerId:string,onData:(id:string,raw:string)=>void,onChange:()=>void){this.code=code;this.playerId=playerId;this.onData=onData;this.onChange=onChange;}
 setTargets(ids:Set<string>){this.targets=new Set(ids);for(const id of this.seen.keys())if(!ids.has(id))this.seen.delete(id);if(ids.size&&!this.inFlight&&!this.timer&&!this.stopped)void this.exchange();}
 setFallbackNeeded(needed:boolean){this.fallbackNeeded=needed;if(needed&&!this.inFlight&&this.timer){clearTimeout(this.timer);this.timer=null;void this.exchange();}}
 hasPeer(id:string){return this.targets.has(id)&&this.lastPeers.has(id)&&performance.now()-this.lastResponseAt<5000;}
 send(ids:string[],raw:string):boolean{
  if(this.stopped)return false;
  const to=ids.filter(id=>this.targets.has(id));if(!to.length)return false;
  let key:string,gameplay=false;
  if(raw.startsWith("ping:"))key="ping:"+to.join(",");
  else if(raw.startsWith("pong:"))key="pong:"+to.join(",");
  else{
   try{const p=JSON.parse(raw);gameplay=true;
    if(p.type==="input"||p.type==="snapshot")key=p.type+":"+to.join(",");
    else if(p.event==="fart")key="fart:"+p.seatIndex+":"+to.join(",");
    else key="event:"+Date.now()+":"+(++this.seq);
   }catch{return false;}
  }
  const wasFast=this.lastGameplayAt>0&&performance.now()-this.lastGameplayAt<1700;
  if(gameplay)this.lastGameplayAt=performance.now();
  this.seq=Math.max(this.seq+1,Date.now()*1000);
  this.queue.set(key,{key,at:performance.now(),msg:{id:this.seq,to,raw}});
  if(this.queue.size>64){const oldest=[...this.queue.entries()].sort((a,b)=>a[1].at-b[1].at)[0];if(oldest)this.queue.delete(oldest[0]);}
  if(!this.inFlight&&this.timer&&gameplay&&!wasFast){clearTimeout(this.timer);this.timer=null;void this.exchange();}
  return true;
 }
 private async exchange(){
  if(this.stopped||!this.targets.size||this.inFlight)return;
  this.inFlight=true;const start=performance.now();const timerStart=Date.now();
  this.controller=new AbortController();const controller=this.controller;const timeout=setTimeout(()=>controller.abort(),3000);
  try{
   for(const [key,entry]of this.queue)if(start-entry.at>(key.startsWith("event:")?5500:key.startsWith("ping:")||key.startsWith("pong:")?3500:1400))this.queue.delete(key);
   const fast=start-this.lastGameplayAt<1700&&this.lastGameplayAt>0;
   const messages=[...this.queue.values()].sort((a,b)=>a.msg.id-b.msg.id).slice(-64).map(e=>e.msg);
   const r=await fetch(`/api/rooms/${encodeURIComponent(this.code)}/game-relay`,{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,
     body:JSON.stringify({playerId:this.playerId,fast,messages})});
   if(!r.ok)throw new Error("Game relay unavailable");
   const result=await r.json() as {peers:Inbound[]};
   if(this.stopped)return;
   this.failures=0;this.lastResponseAt=performance.now();this.lastPeers=new Set(result.peers.filter(p=>this.targets.has(p.playerId)).map(p=>p.playerId));this.remoteFast=false;
   for(const p of result.peers){
    if(!this.targets.has(p.playerId))continue;
    this.remoteFast ||= p.fast;
    let seen=this.seen.get(p.playerId);if(!seen){seen=new Map();this.seen.set(p.playerId,seen);}
    for(const [id,at] of seen)if(timerStart-at>8000)seen.delete(id);
    for(const m of p.messages){if(seen.has(m.id))continue;seen.set(m.id,timerStart);this.onData(p.playerId,m.raw);}
   }
   this.onChange();
  }catch{this.failures++;if(!this.stopped)this.onChange();}
  finally{
   clearTimeout(timeout);this.inFlight=false;
   if(!this.stopped&&this.targets.size){
    const fast=performance.now()-this.lastGameplayAt<1700&&this.lastGameplayAt>0;
    // Healthy rooms only heartbeat slowly. Active fallback uses at most ~8 polls/s per participant.
    const period=this.failures?Math.min(3000,250*this.failures):fast||this.remoteFast?125:this.fallbackNeeded?500:2000;
    this.timer=setTimeout(()=>{this.timer=null;void this.exchange();},Math.max(40,period-(performance.now()-start)));
   }
  }
 }
 dispose(){this.stopped=true;if(this.timer)clearTimeout(this.timer);this.controller?.abort();this.queue.clear();this.seen.clear();this.lastPeers.clear();}
}

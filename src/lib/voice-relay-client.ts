import { decodeVoiceFrame, encodeVoiceFrame, VOICE_RATE, VOICE_SAMPLES } from "./voice-codec";
import type { RelayResponse, RelayPeer } from "./voice-relay-store";
import type { Room, RemoteTrack, LocalAudioTrack } from "livekit-client";

export interface ReliableVoiceState {
  joined: boolean; muted: boolean; busy: boolean; audioBlocked: boolean;
  speaking: Record<string,boolean>; peerCount: number; error: string|null;
  transport: "relay"|"livekit"|null;
}
export const INITIAL_VOICE:ReliableVoiceState={joined:false,muted:true,busy:false,audioBlocked:false,speaking:{},peerCount:0,error:null,transport:null};
function base64(bytes:Uint8Array):string{return btoa(String.fromCharCode(...bytes));}
function unpack(text:string):Uint8Array{return Uint8Array.from(atob(text),c=>c.charCodeAt(0));}

export class ReliableVoice {
  private ctx:AudioContext;
  private stream:MediaStream|null=null;
  private capture:AudioNode|null=null;
  private source:MediaStreamAudioSourceNode|null=null;
  private silent:GainNode|null=null;
  private room:Room|null=null;
  private rtcTrack:LocalAudioTrack|null=null;
  private remoteTracks=new Map<RemoteTrack,HTMLMediaElement>();
  private rtcAudiblePeers=new Set<string>();
  private rtcReady=false;
  private useRtc=false;
  private readyCycles=0;
  private muted=false;
  private stopped=false;
  private joined=false;
  private cursor=0;
  private queue:string[]=[];
  private speaking=false;
  private timer:ReturnType<typeof setTimeout>|null=null;
  private controller:AbortController|null=null;
  private playback=new Set<AudioBufferSourceNode>();
  private playoutAt=new Map<string,number>();
  private peers:RelayPeer[]=[];
  private lastError:string|null=null;
  private micNotice:string|null=null;
  private acquiring=false;
  private rtcConnecting=false;
  private fails=0;
  private state:ReliableVoiceState={...INITIAL_VOICE,busy:true,muted:false};
  private readonly endpoint:string;

  constructor(private code:string,private playerId:string,private onState:(s:ReliableVoiceState)=>void){
    const Ctor=window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext;
    if(!Ctor)throw new Error("This browser does not support voice audio.");
    this.ctx=new Ctor();
    this.endpoint="/api/rooms/"+encodeURIComponent(code)+"/voice-relay";
    // Called synchronously from the mic button; required by iOS audio policy.
    void this.ctx.resume().catch(()=>{});
    this.ctx.onstatechange=()=>this.emit();
  }
  private emit(){
    if(this.stopped)return;
    const speaking:Record<string,boolean>={[this.playerId]:!this.muted&&this.speaking};
    for(const p of this.peers)speaking[p.playerId]=p.speaking;
    if(this.useRtc&&this.room){
      speaking[this.playerId]=!this.muted&&this.room.localParticipant.isSpeaking;
      for(const p of this.room.remoteParticipants.values())speaking[p.identity]=p.isSpeaking;
    }
    this.state={joined:this.joined,muted:this.muted,busy:!this.joined&&!this.lastError,
      audioBlocked:this.ctx.state!=="running"||(this.useRtc&&this.room?.canPlaybackAudio===false),
      speaking,peerCount:this.peers.length,error:this.lastError??this.micNotice,
      transport:this.joined?(this.useRtc?"livekit":"relay"):null};
    this.onState(this.state);
  }
  public async start(){
    // Listen-only is useful even when permissions are declined, a mic is
    // disconnected, or a browser has no audio input. Start the room channel now.
    this.muted=true;
    void this.exchange();
    await this.acquireMic();
  }
  private async acquireMic(){
    if(this.acquiring||this.stopped)return;
    this.acquiring=true;
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw new Error("Microphone access requires HTTPS and a supported browser.");
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(this.stopped){stream.getTracks().forEach(t=>t.stop());return;}
      this.stream?.getTracks().forEach(t=>t.stop());
      if(this.room){const old=this.room;this.room=null;void old.disconnect().catch(()=>{});}
      this.rtcTrack?.stop();this.rtcTrack=null;this.rtcReady=false;
      this.capture?.disconnect();this.source?.disconnect();this.silent?.disconnect();
      this.stream=stream;
      this.source=this.ctx.createMediaStreamSource(stream);
      this.silent=this.ctx.createGain();this.silent.gain.value=0;this.silent.connect(this.ctx.destination);
      try{
        await this.ctx.audioWorklet.addModule("/voice-capture.js");
        if(this.stopped)return;
        const worklet=new AudioWorkletNode(this.ctx,"raft-voice-capture",{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
        worklet.port.onmessage=e=>this.captureFrame(e.data as Int16Array);
        this.capture=worklet;
      }catch{
        if(this.stopped)return;
        const processor=this.ctx.createScriptProcessor(4096,1,1);
        let phase=0,sum=0,n=0,pos=0,frame=new Int16Array(VOICE_SAMPLES);
        processor.onaudioprocess=e=>{
          for(const value of e.inputBuffer.getChannelData(0)){
            sum+=value;n++;phase+=VOICE_RATE;
            if(phase>=this.ctx.sampleRate){phase-=this.ctx.sampleRate;frame[pos++]=Math.max(-32768,Math.min(32767,Math.round(sum/n*32767)));sum=0;n=0;
              if(pos===VOICE_SAMPLES){this.captureFrame(frame);frame=new Int16Array(VOICE_SAMPLES);pos=0;}
            }
          }
        };
        this.capture=processor;
      }
      this.source.connect(this.capture);this.capture.connect(this.silent);
      for(const track of stream.getAudioTracks())track.onended=()=>{
        if(!this.stopped&&this.stream===stream){this.muted=true;this.micNotice="Microphone disconnected. Listening only; press Unmute to retry.";this.rtcReady=false;this.setTransport(false);this.emit();}
      };
      this.muted=false;this.micNotice=null;
      void this.resumeAudio();this.emit();
      void this.connectRtc();
    }catch(e){
      if(this.stopped)return;
      this.muted=true;
      this.micNotice=e instanceof DOMException&&e.name==="NotAllowedError"?"Listening only. Allow microphone access and press Unmute to talk.":"Listening only. No available microphone; connect one and press Unmute.";
      this.emit();
    }finally{this.acquiring=false;}
  }
  private captureFrame(frame:Int16Array){
    if(this.stopped||this.muted||frame.length!==VOICE_SAMPLES)return;
    let sum=0;for(let i=0;i<frame.length;i++){const x=frame[i]/32768;sum+=x*x;}
    this.speaking=Math.sqrt(sum/frame.length)>0.003;
    if(!this.useRtc&&this.speaking){this.queue.push(base64(encodeVoiceFrame(frame)));if(this.queue.length>15)this.queue.shift();}
  }
  private async exchange(){
    if(this.stopped)return;
    const start=performance.now();
    this.controller=new AbortController();
    const controller=this.controller;
    const timeout=setTimeout(()=>controller.abort(),5500);
    try{
      const frames=this.muted||this.useRtc?[]:this.queue.splice(0,15);
      const response=await fetch(this.endpoint,{method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,
        body:JSON.stringify({playerId:this.playerId,cursor:this.cursor,rtcReady:this.rtcReady,muted:this.muted,speaking:this.speaking,frames})});
      const data=await response.json();
      if(this.stopped)return;
      if(!response.ok)throw new Error(data.error||"Voice server unavailable");
      const rel=data as RelayResponse;
      const wasJoined=this.joined;
      this.fails=0;this.lastError=null;this.joined=true;
      this.peers=rel.peers;this.cursor=Math.max(this.cursor,rel.cursor);
      // Only use SFU once every live voice peer has connected to it. New or
      // network-restricted peers automatically move the entire crew to HTTPS.
      const rtcPeers=this.room?.remoteParticipants;
      const everyoneRtc=this.rtcReady&&rel.peers.length>0&&rel.peers.every(p=>p.rtcReady&&rtcPeers?.has(p.playerId)&&(p.muted||this.rtcAudiblePeers.has(p.playerId)));
      // Hold back the upgrade for two exchanges; fall back immediately.
      this.readyCycles=everyoneRtc?this.readyCycles+1:0;
      this.setTransport(everyoneRtc&&this.readyCycles>=2);
      if(wasJoined&&!this.useRtc)for(const packet of rel.frames)for(const frame of packet.frames)this.playFrame(packet.playerId,frame);
    }catch(e){
      if(this.stopped)return;
      this.fails++;
      if(this.fails>=2){this.lastError="Voice reconnecting…";if(!this.rtcReady)this.joined=false;}
    }finally{
      clearTimeout(timeout);
      if(!this.stopped){
        this.emit();
        this.timer=setTimeout(()=>void this.exchange(),Math.max(35,(this.fails?Math.min(2000,400*this.fails):this.useRtc?800:(!this.peers.length?800:320))-(performance.now()-start)));
      }
    }
  }
  private playFrame(playerId:string,text:string){
    if(this.ctx.state!=="running"||this.stopped)return;
    let samples:Int16Array;try{samples=decodeVoiceFrame(unpack(text));}catch{return;}
    const now=this.ctx.currentTime;
    let at=Math.max(now+.04,this.playoutAt.get(playerId)??0);
    // Never accumulate late audio indefinitely during network spikes.
    if(at>now+3.2)return;
    const buffer=this.ctx.createBuffer(1,samples.length,VOICE_RATE);
    const data=buffer.getChannelData(0);for(let i=0;i<samples.length;i++)data[i]=samples[i]/32768;
    const source=this.ctx.createBufferSource();source.buffer=buffer;
    const gain=this.ctx.createGain();gain.gain.value=.8;source.connect(gain);gain.connect(this.ctx.destination);
    this.playback.add(source);source.onended=()=>{this.playback.delete(source);source.disconnect();gain.disconnect();};
    source.start(at);this.playoutAt.set(playerId,at+buffer.duration);
  }
  private stopPlayback(){
    for(const s of this.playback){try{s.stop();}catch{}}
    this.playback.clear();this.playoutAt.clear();
  }
  private setTransport(rtc:boolean){
    if(this.useRtc===rtc)return;
    this.useRtc=rtc;this.queue=[];this.stopPlayback();
    for(const element of this.remoteTracks.values()){element.muted=!rtc;if(rtc)void element.play().catch(()=>{});}
  }
  private async connectRtc(){
    if(this.rtcConnecting||this.rtcReady||this.stopped)return;
    this.rtcConnecting=true;
    let active:Room|null=null;
    try{
      const response=await fetch("/api/rooms/"+encodeURIComponent(this.code)+"/voice",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({playerId:this.playerId}),signal:AbortSignal.timeout(8000)});
      if(!response.ok||this.stopped)return;
      const {url,token}=await response.json();
      const {Room,RoomEvent,Track,LocalAudioTrack}=await import("livekit-client");
      if(this.stopped)return;
      // Compatibility path: legacy dual peer transport works across more browsers.
      active=new Room({disconnectOnPageLeave:true,singlePeerConnection:false,stopLocalTrackOnUnpublish:true});
      this.room=active;
      active.on(RoomEvent.TrackSubscribed,(track,_publication,participant)=>{
        if(track.kind!==Track.Kind.Audio||this.stopped)return;
        const element=track.attach();element.hidden=true;element.muted=!this.useRtc;element.autoplay=true;
        document.body.append(element);this.remoteTracks.set(track,element);this.rtcAudiblePeers.add(participant.identity);
      });
      active.on(RoomEvent.TrackUnsubscribed,(track,_publication,participant)=>{track.detach().forEach(e=>e.remove());this.remoteTracks.delete(track);this.rtcAudiblePeers.delete(participant.identity);});
      const disconnected=()=>{this.rtcReady=false;this.readyCycles=0;this.setTransport(false);this.emit();};
      active.on(RoomEvent.Disconnected,disconnected).on(RoomEvent.Reconnecting,disconnected);
      active.on(RoomEvent.Reconnected,()=>{this.rtcReady=Boolean(this.rtcTrack);this.emit();});
      active.on(RoomEvent.ActiveSpeakersChanged,()=>this.emit()).on(RoomEvent.AudioPlaybackStatusChanged,()=>this.emit());
      const connect=active.connect(url,token,{autoSubscribe:true,maxRetries:0,websocketTimeout:6000,peerConnectionTimeout:7000});
      let deadline:ReturnType<typeof setTimeout>|undefined;
      try{await Promise.race([connect,new Promise<never>((_,reject)=>{deadline=setTimeout(()=>reject(new Error("Voice RTC timeout")),12500);})]);}
      finally{if(deadline)clearTimeout(deadline);}
      if(this.stopped){await active.disconnect();return;}
      const mic=this.stream?.getAudioTracks()[0];if(!mic)throw new Error("Mic unavailable");
      const clone=mic.clone();clone.enabled=!this.muted;
      const track=new LocalAudioTrack(clone,undefined,true);
      this.rtcTrack=track;
      await active.localParticipant.publishTrack(track,{source:Track.Source.Microphone});
      if(this.stopped){await active.disconnect();return;}
      this.rtcReady=true;
      if(this.muted)await track.mute();
      void active.startAudio().catch(()=>{});
      this.emit();
    }catch{
      this.rtcReady=false;this.setTransport(false);
      if(active){void active.disconnect().catch(()=>{});}
      if(!this.stopped)this.emit();
    }finally{this.rtcConnecting=false;}
  }
  public async toggleMute(){
    if(this.stopped)return;
    if(this.muted&&!this.stream?.getAudioTracks().some(track=>track.readyState==="live")){
      void this.ctx.resume().catch(()=>{});await this.acquireMic();return;
    }
    this.muted=!this.muted;this.queue=[];this.speaking=false;
    for(const track of this.stream?.getAudioTracks()??[])track.enabled=!this.muted;
    if(this.rtcTrack)void (this.muted?this.rtcTrack.mute():this.rtcTrack.unmute()).catch(()=>{});
    if(!this.muted)void this.resumeAudio();
    this.emit();
  }
  public async resumeAudio(){
    if(this.stopped)return;
    await this.ctx.resume().catch(()=>{});if(this.room)void this.room.startAudio().catch(()=>{});
    for(const element of this.remoteTracks.values())if(this.useRtc)void element.play().catch(()=>{});
    this.emit();
  }
  public dispose(){
    if(this.stopped)return;this.stopped=true;
    if(this.timer)clearTimeout(this.timer);this.controller?.abort();this.queue=[];
    void fetch(this.endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({playerId:this.playerId,leave:true}),keepalive:true}).catch(()=>{});
    this.stream?.getTracks().forEach(track=>track.stop());this.capture?.disconnect();this.source?.disconnect();this.silent?.disconnect();this.stopPlayback();
    const room=this.room;this.room=null;if(room)void room.disconnect().catch(()=>{});
    this.rtcTrack?.stop();
    for(const [track,element] of this.remoteTracks){track.detach().forEach(e=>e.remove());element.remove();}
    this.remoteTracks.clear();this.rtcAudiblePeers.clear();
    void this.ctx.close().catch(()=>{});
  }
}

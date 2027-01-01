"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { INITIAL_VOICE, ReliableVoice } from "./voice-relay-client";

export function useLiveKitVoice(code:string|null,playerId:string){
  const [state,setState]=useState(INITIAL_VOICE);
  const session=useRef<ReliableVoice|null>(null);
  const generation=useRef(0);
  const starting=useRef(false);
  useEffect(()=>{
    setState(INITIAL_VOICE);
    return ()=>{generation.current++;starting.current=false;session.current?.dispose();session.current=null;};
  },[code,playerId]);
  const stopIfOff=useCallback(()=>{
    const voice=session.current;
    if(voice&&!voice.controls.micEnabled&&!voice.controls.speakerEnabled){
      generation.current++;voice.dispose();session.current=null;starting.current=false;setState(INITIAL_VOICE);
    }
  },[]);
  const start=useCallback(async(enableMic:boolean)=>{
    if(!code||starting.current)return;
    const attempt=generation.current;
    starting.current=true;
    setState({...INITIAL_VOICE,busy:true,speakerEnabled:true});
    try{
      const voice=new ReliableVoice(code,playerId,next=>{if(generation.current===attempt)setState(next);});
      session.current=voice;await voice.start(enableMic);
    }catch(error){
      if(generation.current===attempt){
        session.current?.dispose();session.current=null;
        setState({...INITIAL_VOICE,error:error instanceof Error?error.message:"Voice could not start."});
      }
    }finally{if(generation.current===attempt)starting.current=false;}
  },[code,playerId]);
  const toggleMic=useCallback(async()=>{
    if(!code||starting.current)return;
    const voice=session.current;
    if(!voice){await start(true);return;}
    await voice.toggleMute();stopIfOff();
  },[code,start,stopIfOff]);
  const toggleSpeaker=useCallback(async()=>{
    if(!code||starting.current)return;
    const voice=session.current;
    if(!voice){await start(false);return;}
    voice.setSpeaker(!voice.controls.speakerEnabled);stopIfOff();
  },[code,start,stopIfOff]);
  const resumeAudio=useCallback(()=>{void session.current?.resumeAudio();},[]);
  return {...state,toggleMic,toggleSpeaker,resumeAudio};
}

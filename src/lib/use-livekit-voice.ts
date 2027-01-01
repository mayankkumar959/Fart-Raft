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
  const toggleMic=useCallback(async()=>{
    if(!code||starting.current)return;
    if(session.current){
      if(!state.joined&&state.error&&!state.error.startsWith("Listening only")){session.current.dispose();session.current=null;}
      else {await session.current.toggleMute();return;}
    }
    const attempt=generation.current;
    starting.current=true;
    setState({...INITIAL_VOICE,busy:true});
    try{
      const voice=new ReliableVoice(code,playerId,next=>{if(generation.current===attempt)setState(next);});
      session.current=voice;
      await voice.start();
    }catch(error){
      if(generation.current===attempt){
        session.current?.dispose();session.current=null;
        setState({...INITIAL_VOICE,error:error instanceof DOMException&&error.name==="NotAllowedError"?"Allow microphone access to talk with your crew.":error instanceof Error?error.message:"Voice could not start."});
      }
    }finally{if(generation.current===attempt)starting.current=false;}
  },[code,playerId,state.joined,state.error]);
  const resumeAudio=useCallback(()=>{void session.current?.resumeAudio();},[]);
  return {...state,toggleMic,resumeAudio};
}

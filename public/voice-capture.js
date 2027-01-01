/* Audio capture in an isolated render thread; average down to 16 kHz. */
class RaftVoiceCapture extends AudioWorkletProcessor {
  constructor(){ super();this.phase=0;this.sum=0;this.n=0;this.pos=0;this.frame=new Int16Array(3200);}
  process(inputs){
    const input=inputs[0]?.[0];if(!input)return true;
    for(const value of input){
      this.sum+=value;this.n++;this.phase+=16000;
      if(this.phase>=sampleRate){
        this.phase-=sampleRate;
        this.frame[this.pos++]=Math.max(-32768,Math.min(32767,Math.round(this.sum/this.n*32767)));
        this.sum=0;this.n=0;
        if(this.pos===3200){this.port.postMessage(this.frame,[this.frame.buffer]);this.frame=new Int16Array(3200);this.pos=0;}
      }
    }
    return true;
  }
}
registerProcessor('raft-voice-capture',RaftVoiceCapture);

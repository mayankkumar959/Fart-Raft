// Independent IMA ADPCM frames: 16kHz mono, 200ms, ~1.6 KB each.
// Each frame resets the predictor, so a late/dropped packet never corrupts later audio.
export const VOICE_RATE = 16000;
export const VOICE_SAMPLES = 3200;
export const VOICE_BYTES = 4 + Math.ceil((VOICE_SAMPLES - 1) / 2);
const STEPS = [7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767];
const ADJUST = [-1,-1,-1,-1,2,4,6,8];
const clamp = (n: number, min: number, max: number) => Math.max(min,Math.min(max,n));

export function encodeVoiceFrame(samples: Int16Array): Uint8Array {
  if (samples.length !== VOICE_SAMPLES) throw new Error("Invalid voice frame length");
  const bytes = new Uint8Array(VOICE_BYTES);
  const dv = new DataView(bytes.buffer);
  let predicted = samples[0], index = 30;
  dv.setInt16(0,predicted,true); bytes[2]=index;
  for(let i=1;i<samples.length;i++){
    const step=STEPS[index]; let delta=samples[i]-predicted, nibble=0;
    if(delta<0){nibble=8;delta=-delta;}
    let d=step>>3;
    if(delta>=step){nibble|=4;delta-=step;d+=step;}
    if(delta>=step>>1){nibble|=2;delta-=step>>1;d+=step>>1;}
    if(delta>=step>>2){nibble|=1;d+=step>>2;}
    predicted=clamp(predicted+((nibble&8)?-d:d),-32768,32767);
    index=clamp(index+ADJUST[nibble&7],0,88);
    bytes[4+((i-1)>>1)]|=nibble<<(((i-1)&1)*4);
  }
  return bytes;
}
export function decodeVoiceFrame(bytes: Uint8Array): Int16Array {
  if(bytes.length!==VOICE_BYTES||bytes[2]>88||bytes[3]!==0) throw new Error("Malformed voice frame");
  const samples=new Int16Array(VOICE_SAMPLES); let predicted=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getInt16(0,true), index=bytes[2];
  samples[0]=predicted;
  for(let i=1;i<samples.length;i++){
    const n=(bytes[4+((i-1)>>1)]>>(((i-1)&1)*4))&15, step=STEPS[index];
    let d=(step>>3)+((n&4)?step:0)+((n&2)?step>>1:0)+((n&1)?step>>2:0);
    predicted=clamp(predicted+((n&8)?-d:d),-32768,32767);
    index=clamp(index+ADJUST[n&7],0,88); samples[i]=predicted;
  }
  return samples;
}

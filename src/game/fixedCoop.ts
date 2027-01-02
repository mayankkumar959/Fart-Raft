/** Seat IDs remain stable for identity/networking. Occupied seats are laid out
 * at equal angular intervals so every 3–6-player crew can exert force in 2D.
 * Rank 0 pushes forward, and the rest contribute symmetric unit vectors.
 */
export type ThrustDirection={seatIndex:number;angle:number;outwardX:number;outwardZ:number;arrow:string;label:string};
const ARROWS=["↑","↗","→","↘","↓","↙","←","↖"] as const;
const LABELS=["Forward","Forward right","Right","Back right","Back","Back left","Left","Forward left"] as const;
export function balancedCrewDirections(seats:readonly number[]):ThrustDirection[]{
 const ordered=[...new Set(seats.filter(s=>Number.isInteger(s)&&s>=0&&s<6))].sort((a,b)=>a-b);
 return ordered.map((seatIndex,rank)=>{
  const angle=rank*2*Math.PI/ordered.length;
  const compass=Math.round(rank*8/ordered.length)%8;
  return {seatIndex,angle,outwardX:-Math.sin(angle),outwardZ:Math.cos(angle),arrow:ARROWS[compass],label:LABELS[compass]};
 });
}

/** Reflect fixed world-space thrust on the rotating camera's screen. This is
 * display-only: neither the assigned seat nor its actual force ever changes. */
export function screenThrustDirection(direction:ThrustDirection,boatHeading:number,forwardX:number,forwardZ:number):{arrow:string;label:string}{
 const cameraHeading=Math.atan2(-forwardX,-forwardZ);
 const angle=direction.angle+cameraHeading-boatHeading;
 const compass=((Math.round(angle*8/(2*Math.PI))%8)+8)%8;
 return {arrow:ARROWS[compass],label:LABELS[compass]};
}

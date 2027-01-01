export const BOOST_DRAIN = 0.4; // 2.5 seconds at full charge
export const BOOST_RECHARGE = 0.2; // five seconds to fill once cooldown ends
export const BOOST_DELAY = 1.25;
export const BOOST_MIN_CHARGE = 0.25;
export interface BoostState { charge: number; cooldown: number; locked: boolean; active: boolean }
export const freshBoost = (): BoostState => ({ charge: 1, cooldown: 0, locked: false, active: false });

/** A depleted tank must be released and regain 25% before a new burst. */
export function stepBoost(state: BoostState, requested: boolean, allowed: boolean, dt: number): BoostState {
  const step = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
  let { charge, cooldown, locked } = state;
  if (!requested && charge >= BOOST_MIN_CHARGE) locked = false;
  if (requested && allowed && !locked && (state.active || charge >= BOOST_MIN_CHARGE) && charge > 0) {
    charge = Math.max(0, charge - BOOST_DRAIN * step);
    if (charge < 1e-8) { charge = 0; locked = true; }
    return { charge, cooldown: BOOST_DELAY, locked, active: charge > 0 };
  }
  if (requested && charge < BOOST_MIN_CHARGE) locked = true;
  cooldown = Math.max(0, cooldown - step);
  if (cooldown <= 0) charge = Math.min(1, charge + BOOST_RECHARGE * step);
  if (!requested && charge >= BOOST_MIN_CHARGE) locked = false;
  return { charge, cooldown, locked, active: false };
}

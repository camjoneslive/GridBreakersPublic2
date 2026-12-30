/**
 * Pure analog steering math for precision left-thumb drag steering.
 * Decoupled from DOM & Three.js so it can be unit tested deterministically.
 */

export const STEERING_DEFAULTS = {
  deadZone: 0.03,
  exponent: 1.75,
  turnInLambda: 18.0,
  returnLambda: 22.0,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Maps raw normalized slider deflection [-1..+1] through a small center dead zone
 * and a progressive power curve so tiny movements near center stay surgical while
 * full edge deflection always reaches exactly -1.0 or +1.0.
 */
export function applySteeringCurve(
  raw: number,
  deadZone = STEERING_DEFAULTS.deadZone,
  exponent = STEERING_DEFAULTS.exponent,
): number {
  const clamped = clamp(raw, -1, 1);
  const abs = Math.abs(clamped);
  const dz = clamp(deadZone, 0, 0.25);
  if (abs <= dz) return 0;
  const remapped = (abs - dz) / (1 - dz);
  // Subtle linear blend (20%) keeps 5% input noticeably responsive while retaining progressive feel
  const curved = remapped * 0.2 + Math.pow(remapped, exponent) * 0.8;
  return Math.sign(clamped) * clamp(curved, 0, 1);
}

/**
 * Frame-rate-independent exponential smoothing for steering transitions.
 * Returning toward center is slightly crisper than turning in for predictable recovery.
 */
export function smoothSteeringInput(
  current: number,
  target: number,
  dt: number,
  turnInLambda = STEERING_DEFAULTS.turnInLambda,
  returnLambda = STEERING_DEFAULTS.returnLambda,
): number {
  const safeDt = clamp(dt, 0.001, 0.1);
  const returning =
    Math.abs(target) < Math.abs(current) || (target !== 0 && Math.sign(target) !== Math.sign(current));
  const lambda = returning ? returnLambda : turnInLambda;
  const k = 1 - Math.exp(-lambda * safeDt);
  const next = current + (target - current) * k;
  if (Math.abs(target) < 0.001 && Math.abs(next) < 0.002) return 0;
  return clamp(next, -1, 1);
}

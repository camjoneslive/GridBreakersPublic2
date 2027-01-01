/**
 * Pure, unit-testable analog steering & throttle/brake curve helpers.
 */

export const STEERING_DEFAULTS = {
  deadZone: 0.03, // Small 3% center dead zone avoids drift without numbing micro-corrections
  curveExponent: 1.75, // Gentle near center (5%-15%), strong mid-travel (50%), full lock at 100%
  linearBlend: 0.20, // Keeps 5% input noticeably alive while retaining smooth progressive feel
  throttleDeadZone: 0.04, // Small center coast zone on vertical analog pedal axis
  throttleExponent: 1.35, // Smooth launch control low, strong linear pull mid-to-full
};

/**
 * Maps a raw normalized analog steering input [-1..+1] through a small center
 * dead zone and progressive response curve back into [-1..+1].
 */
export function applySteeringCurve(
  raw: number,
  deadZone: number = STEERING_DEFAULTS.deadZone,
  exponent: number = STEERING_DEFAULTS.curveExponent,
  linearBlend: number = STEERING_DEFAULTS.linearBlend,
): number {
  const clamped = Math.max(-1, Math.min(1, raw));
  const abs = Math.abs(clamped);
  const dz = Math.max(0, Math.min(0.15, deadZone));
  if (abs <= dz) return 0;

  // Remap [dz..1] smoothly into [0..1] so there is zero step jump exiting the dead zone
  const normalized = (abs - dz) / (1 - dz);
  const curved = linearBlend * normalized + (1 - linearBlend) * Math.pow(normalized, exponent);
  return Math.sign(clamped) * Math.max(0, Math.min(1, curved));
}

/**
 * Maps a single vertical right-thumb analog axis [-1..+1] into mutually exclusive
 * throttle [0..1] (up / positive) and brake [0..1] (down / negative).
 * Center = coasting (0 throttle, 0 brake).
 */
export function applyPedalAxisCurve(
  rawAxis: number,
  deadZone: number = STEERING_DEFAULTS.throttleDeadZone,
  exponent: number = STEERING_DEFAULTS.throttleExponent,
): { throttle: number; brake: number } {
  const clamped = Math.max(-1, Math.min(1, rawAxis));
  const abs = Math.abs(clamped);
  const dz = Math.max(0, Math.min(0.16, deadZone));
  if (abs <= dz) {
    return { throttle: 0, brake: 0 };
  }
  const normalized = (abs - dz) / (1 - dz);
  const curved = Math.max(0, Math.min(1, Math.pow(normalized, exponent)));
  if (clamped > 0) {
    return { throttle: curved, brake: 0 };
  }
  return { throttle: 0, brake: curved };
}

/**
 * Delta-time-independent exponential smoothing for steering input with slightly
 * crisper return-to-center when the player releases the slider or lifts keys.
 */
export function smoothSteeringInput(
  current: number,
  target: number,
  dt: number,
  turnInLambda = 22.0,
  returnLambda = 28.0,
): number {
  const safeDt = Math.max(0.001, Math.min(0.05, dt));
  const returning = Math.abs(target) < Math.abs(current) || Math.sign(target) !== Math.sign(current);
  const lambda = returning ? returnLambda : turnInLambda;
  const k = 1 - Math.exp(-lambda * safeDt);
  const next = current + (target - current) * k;
  return Math.abs(target) < 0.001 && Math.abs(next) < 0.002 ? 0 : next;
}

/**
 * Maps a vertical pointer coordinate across a slider track's full usable travel
 * into [-1 (bottom / full brake) .. 0 (center / coast) .. +1 (top / full gas)].
 * Avoids anchor-at-touch dead ends so dragging edge-to-edge always hits 0..100%.
 */
export function normalizeVerticalTrackAxis(
  clientY: number,
  trackTop: number,
  trackHeight: number,
  puckSizePx: number,
  paddingPx = 10,
): number {
  const usableHalf = Math.max(24, (trackHeight - puckSizePx) * 0.5 - paddingPx);
  const centerY = trackTop + trackHeight * 0.5;
  return Math.max(-1, Math.min(1, (centerY - clientY) / usableHalf));
}

/**
 * Maps a horizontal pointer coordinate across a slider track's full usable travel
 * into [-1 (left) .. 0 (center) .. +1 (right)].
 */
export function normalizeHorizontalTrackAxis(
  clientX: number,
  trackLeft: number,
  trackWidth: number,
  puckSizePx: number,
  paddingPx = 10,
): number {
  const usableHalf = Math.max(24, (trackWidth - puckSizePx) * 0.5 - paddingPx);
  const centerX = trackLeft + trackWidth * 0.5;
  return Math.max(-1, Math.min(1, (clientX - centerX) / usableHalf));
}

/**
 * Maps a 2D virtual stick pointer relative to pad center with independent
 * clamped X (steer/lean) and Y (rider weight: +1 tuck forward / -1 lean back).
 */
export function normalizeVirtualStick2D(
  clientX: number,
  clientY: number,
  centerX: number,
  centerY: number,
  maxRadiusPx: number,
): { x: number; y: number } {
  const r = Math.max(24, maxRadiusPx);
  let dx = (clientX - centerX) / r;
  let dy = (centerY - clientY) / r; // up = positive (+1 tuck forward)
  const len = Math.hypot(dx, dy);
  if (len > 1) {
    dx /= len;
    dy /= len;
  }
  return {
    x: Math.max(-1, Math.min(1, dx)),
    y: Math.max(-1, Math.min(1, dy)),
  };
}

/**
 * Computes pixel offset inside a track container so the puck travels the full
 * track span rather than a tiny percentage of its own dimensions.
 */
export function computeTrackPuckOffsetPx(
  norm: number,
  trackSizePx: number,
  puckSizePx: number,
  paddingPx = 10,
): number {
  const clamped = Math.max(-1, Math.min(1, norm));
  const usableHalf = Math.max(0, (trackSizePx - puckSizePx) * 0.5 - paddingPx);
  return clamped * usableHalf;
}


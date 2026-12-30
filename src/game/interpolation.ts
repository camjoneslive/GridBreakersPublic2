import { VehicleState } from './types';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Copies numeric vehicle fields from src into preallocated dst with zero heap allocation.
 * Used for fixed-timestep physics snapshot interpolation in Stage 1 (Operation Butterflow).
 */
export function copyVehicleState(src: VehicleState, dst: VehicleState): void {
  dst.x = src.x;
  dst.z = src.z;
  dst.y = src.y;
  dst.vx = src.vx;
  dst.vz = src.vz;
  dst.vy = src.vy;
  dst.heading = src.heading;
  dst.visualPitch = src.visualPitch;
  dst.visualRoll = src.visualRoll;
  dst.angularVel = src.angularVel;
  dst.speed = src.speed;
  dst.speedAbs = src.speedAbs;
  dst.lateralSpeed = src.lateralSpeed;
  dst.steerAngle = src.steerAngle;
  dst.wheelSpin = src.wheelSpin;
  dst.gear = src.gear;
  dst.rpm = src.rpm;
  dst.boostBar = src.boostBar;
  dst.throttleApplied = src.throttleApplied;
  dst.brakeApplied = src.brakeApplied;
  dst.isBraking = src.isBraking;
  dst.isReversing = src.isReversing;
  dst.isDrifting = src.isDrifting;
  dst.isAirborne = src.isAirborne;
  dst.slipRatio = src.slipRatio;
  dst.surface = src.surface;
  dst.pitch = src.pitch;
  dst.roll = src.roll;
  dst.heave = src.heave;
  dst.pitchVel = src.pitchVel;
  dst.rollVel = src.rollVel;
  dst.heaveVel = src.heaveVel;
  dst.wheelCompression[0] = src.wheelCompression[0];
  dst.wheelCompression[1] = src.wheelCompression[1];
  dst.wheelCompression[2] = src.wheelCompression[2];
  dst.wheelCompression[3] = src.wheelCompression[3];
  dst.impactIntensity = src.impactIntensity;
  dst.shiftDir = src.shiftDir;
  dst.shiftTimer = src.shiftTimer;
  dst.prevX = src.prevX;
  dst.prevZ = src.prevZ;
  dst.zone = src.zone;
  dst.rideHeightOffset = src.rideHeightOffset;
  dst.terrainVisualBlend = src.terrainVisualBlend;
}

/**
 * Interpolates between previous and current fixed-timestep physics snapshots into `out`.
 * Eliminates variable-frame-rate jitter and keeps car visuals + chase camera synchronized.
 */
export function interpolateVehicleState(
  prev: VehicleState,
  curr: VehicleState,
  alpha: number,
  out: VehicleState,
): void {
  const t = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
  // Copy discrete flags/metadata from latest state first
  copyVehicleState(curr, out);

  // If car teleported (restart / recovery respawn), snap cleanly instead of streaking across world
  const jumpDistSq = (curr.x - prev.x) * (curr.x - prev.x) + (curr.z - prev.z) * (curr.z - prev.z);
  if (jumpDistSq > 16 * 16) {
    return;
  }

  out.x = lerp(prev.x, curr.x, t);
  out.y = lerp(prev.y, curr.y, t);
  out.z = lerp(prev.z, curr.z, t);
  out.heading = lerpAngle(prev.heading, curr.heading, t);
  out.visualPitch = lerpAngle(prev.visualPitch, curr.visualPitch, t);
  out.visualRoll = lerpAngle(prev.visualRoll, curr.visualRoll, t);
  out.steerAngle = lerp(prev.steerAngle, curr.steerAngle, t);
  out.wheelSpin = lerp(prev.wheelSpin, curr.wheelSpin, t);
  out.pitch = lerp(prev.pitch, curr.pitch, t);
  out.roll = lerp(prev.roll, curr.roll, t);
  out.heave = lerp(prev.heave, curr.heave, t);
  out.rpm = lerp(prev.rpm, curr.rpm, t);
  out.boostBar = lerp(prev.boostBar, curr.boostBar, t);
  out.rideHeightOffset = lerp(prev.rideHeightOffset, curr.rideHeightOffset, t);
  out.wheelCompression[0] = lerp(prev.wheelCompression[0], curr.wheelCompression[0], t);
  out.wheelCompression[1] = lerp(prev.wheelCompression[1], curr.wheelCompression[1], t);
  out.wheelCompression[2] = lerp(prev.wheelCompression[2], curr.wheelCompression[2], t);
  out.wheelCompression[3] = lerp(prev.wheelCompression[3], curr.wheelCompression[3], t);
}

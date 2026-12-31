import { CharacterState, triggerRagdoll } from './characterCore';
import { VehicleState } from '../types';

export interface VehicleDamageState {
  frontBumper: number; // 0 = pristine, 1 = destroyed/detached
  rearBumper: number;
  hood: number;
  leftDoor: number;
  rightDoor: number;
  suspension: number; // causes steering pull & reduced stability
  glass: number; // cracks -> shatters
  engine: number; // reduces torque & emits smoke
  chassis: number;
  frontBumperDetached: boolean;
  rearBumperDetached: boolean;
  glassShattered: boolean;
  steeringPullBias: number; // -0.18 .. +0.18 rad
  powerMultiplier: number; // 0.35 .. 1.0
  gripMultiplier: number; // 0.55 .. 1.0
  totalDamagePct: number; // 0..100
}

export function createVehicleDamageState(): VehicleDamageState {
  return {
    frontBumper: 0,
    rearBumper: 0,
    hood: 0,
    leftDoor: 0,
    rightDoor: 0,
    suspension: 0,
    glass: 0,
    engine: 0,
    chassis: 0,
    frontBumperDetached: false,
    rearBumperDetached: false,
    glassShattered: false,
    steeringPullBias: 0,
    powerMultiplier: 1.0,
    gripMultiplier: 1.0,
    totalDamagePct: 0,
  };
}

export function resetVehicleDamageState(dmg: VehicleDamageState): void {
  Object.assign(dmg, createVehicleDamageState());
}

/**
 * Applies physical impact damage mapped to vehicle structural zones based on
 * local contact angle and impact speed.
 */
export function applyVehicleZoneDamage(
  dmg: VehicleDamageState,
  vehicleHeading: number,
  worldNormalX: number,
  worldNormalZ: number,
  impactSpeedMs: number,
): number {
  if (impactSpeedMs < 2.2) return 0;
  const sev = Math.min(0.65, (impactSpeedMs - 1.5) / 26);

  const cosH = Math.cos(vehicleHeading);
  const sinH = Math.sin(vehicleHeading);
  const localLong = worldNormalX * cosH + worldNormalZ * sinH; // +front, -rear
  const localLat = -worldNormalX * sinH + worldNormalZ * cosH; // +right, -left

  if (localLong > 0.45) {
    dmg.frontBumper = Math.min(1, dmg.frontBumper + sev * 1.4);
    dmg.hood = Math.min(1, dmg.hood + sev * 0.9);
    dmg.engine = Math.min(1, dmg.engine + sev * 0.55);
    dmg.glass = Math.min(1, dmg.glass + sev * 0.65);
    if (dmg.frontBumper >= 0.85) dmg.frontBumperDetached = true;
  } else if (localLong < -0.45) {
    dmg.rearBumper = Math.min(1, dmg.rearBumper + sev * 1.4);
    if (dmg.rearBumper >= 0.85) dmg.rearBumperDetached = true;
  }

  if (localLat > 0.4) {
    dmg.rightDoor = Math.min(1, dmg.rightDoor + sev * 1.15);
    dmg.suspension = Math.min(1, dmg.suspension + sev * 0.5);
    dmg.steeringPullBias = Math.min(0.16, dmg.steeringPullBias + sev * 0.06);
  } else if (localLat < -0.4) {
    dmg.leftDoor = Math.min(1, dmg.leftDoor + sev * 1.15);
    dmg.suspension = Math.min(1, dmg.suspension + sev * 0.5);
    dmg.steeringPullBias = Math.max(-0.16, dmg.steeringPullBias - sev * 0.06);
  }

  dmg.chassis = Math.min(1, dmg.chassis + sev * 0.4);
  if (dmg.glass >= 0.72) dmg.glassShattered = true;

  dmg.powerMultiplier = Math.max(0.38, 1 - dmg.engine * 0.58);
  dmg.gripMultiplier = Math.max(0.58, 1 - dmg.suspension * 0.36);
  dmg.totalDamagePct = Math.round(
    ((dmg.frontBumper +
      dmg.rearBumper +
      dmg.hood +
      dmg.leftDoor +
      dmg.rightDoor +
      dmg.suspension +
      dmg.glass +
      dmg.engine +
      dmg.chassis) /
      9) *
      100,
  );
  return sev;
}

export interface VehicleCharImpact {
  charId: string;
  impactSpeed: number;
  triggeredRagdoll: boolean;
}

/**
 * Physical vehicle-to-character collision resolver.
 * Never lets vehicles pass through characters; uses vehicle velocity, mass ratio,
 * and shared character ragdoll physics without exaggerated arcade knockback.
 */
export function resolveVehicleCharacterCollisions(
  vehicle: VehicleState,
  vehicleMass: number,
  roster: CharacterState[],
  damage: VehicleDamageState,
): VehicleCharImpact[] {
  const impacts: VehicleCharImpact[] = [];
  const halfLen = 2.38;
  const halfWid = 1.05;
  const cosH = Math.cos(vehicle.heading);
  const sinH = Math.sin(vehicle.heading);

  for (let i = 0; i < roster.length; i++) {
    const ch = roster[i];
    if (ch.inVehicle) continue;

    // Transform character into vehicle local frame
    const relX = ch.x - vehicle.x;
    const relZ = ch.z - vehicle.z;
    const localX = relX * cosH + relZ * sinH;
    const localZ = -relX * sinH + relZ * cosH;

    const clampedX = Math.max(-halfLen, Math.min(halfLen, localX));
    const clampedZ = Math.max(-halfWid, Math.min(halfWid, localZ));
    const dxL = localX - clampedX;
    const dzL = localZ - clampedZ;
    const dist = Math.hypot(dxL, dzL);
    const hitRadius = ch.radius + 0.08;

    if (dist >= hitRadius) continue;

    // Outward push normal in world frame
    let nxL = dist > 0.0001 ? dxL / dist : localX >= 0 ? 1 : -1;
    let nzL = dist > 0.0001 ? dzL / dist : 0;
    const nx = nxL * cosH - nzL * sinH;
    const nz = nxL * sinH + nzL * cosH;

    const push = hitRadius - dist + 0.06;
    ch.x += nx * push;
    ch.z += nz * push;

    // Relative closing velocity along contact normal
    const rvX = vehicle.vx - ch.vx;
    const rvZ = vehicle.vz - ch.vz;
    const closing = Math.max(0, rvX * nx + rvZ * nz);

    // Slight realistic momentum bleed on vehicle (mass-ratio scaled)
    const massRatio = ch.mass / (vehicleMass + ch.mass);
    vehicle.vx -= nx * closing * massRatio * 1.1;
    vehicle.vz -= nz * closing * massRatio * 1.1;

    if (closing > 1.8 && vehicle.speedAbs > 1.2) {
      const knockSpeed = Math.min(13.5, closing * (0.78 + vehicleMass / 5000));
      const ivx = nx * knockSpeed + vehicle.vx * 0.25;
      const ivz = nz * knockSpeed + vehicle.vz * 0.25;
      const ivy = Math.min(4.8, 0.9 + closing * 0.22);
      if (!ch.isRagdoll || closing > 3.2) {
        triggerRagdoll(ch, ivx, ivy, ivz, ch.crouchLevel > 0.4 ? 0.5 : 0.9);
      }
      applyVehicleZoneDamage(damage, vehicle.heading, nx, nz, closing * 0.5);
      impacts.push({ charId: ch.id, impactSpeed: closing, triggeredRagdoll: true });
    } else if (!ch.isRagdoll) {
      ch.vx += nx * Math.min(1.5, closing + 0.5);
      ch.vz += nz * Math.min(1.5, closing + 0.5);
    }
  }
  return impacts;
}

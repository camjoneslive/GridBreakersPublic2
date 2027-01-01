import { CharacterState } from './characterCore';
import { clampToConnectedWorldBounds, sampleConnectedWorldTerrain } from './connectedWorldCore';
import { createVehicleDamageState, resetVehicleDamageState, VehicleDamageState } from './vehicleDamageCore';

export type BodyguardAiState =
  | 'FollowInVehicle'
  | 'VehicleStopped'
  | 'ExitVehicle'
  | 'FollowOnFoot'
  | 'ThreatDetected'
  | 'TakeCover'
  | 'ProtectPlayer'
  | 'Regroup'
  | 'ReturnToVehicle'
  | 'Recover';

export interface CompanionSuvState {
  id: 'car-kane';
  owner: 'kane';
  label: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  speed: number;
  speedAbs: number;
  steerAngle: number;
  wheelSpin: number;
  pitch: number;
  roll: number;
  braking: boolean;
  parked: boolean;
  controller: 'none' | 'player' | 'ai';
  wheelRadius: number;
  damage: VehicleDamageState;
}

export interface BodyguardRuntime {
  aiState: BodyguardAiState;
  stateTimer: number;
  stuckTimer: number;
  followOffsetX: number;
  followOffsetZ: number;
  threatX: number;
  threatZ: number;
  hasThreat: boolean;
  fireCooldown: number;
  inSuv: boolean;
}

export const KANE_SPAWN = { x: -12.6, z: -2.0, heading: -Math.PI * 0.5 };

export function createCompanionSuv(): CompanionSuvState {
  const terr = sampleConnectedWorldTerrain(KANE_SPAWN.x, KANE_SPAWN.z);
  return {
    id: 'car-kane',
    owner: 'kane',
    label: "Kane's Interceptor SUV",
    x: KANE_SPAWN.x,
    y: terr.y,
    z: KANE_SPAWN.z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: KANE_SPAWN.heading,
    speed: 0,
    speedAbs: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
    braking: false,
    parked: true,
    controller: 'none',
    wheelRadius: 0.43,
    damage: createVehicleDamageState(),
  };
}

export function resetCompanionSuv(suv: CompanionSuvState): void {
  const terr = sampleConnectedWorldTerrain(KANE_SPAWN.x, KANE_SPAWN.z);
  suv.x = KANE_SPAWN.x;
  suv.y = terr.y;
  suv.z = KANE_SPAWN.z;
  suv.vx = 0;
  suv.vy = 0;
  suv.vz = 0;
  suv.heading = KANE_SPAWN.heading;
  suv.speed = 0;
  suv.speedAbs = 0;
  suv.steerAngle = 0;
  suv.wheelSpin = 0;
  suv.pitch = 0;
  suv.roll = 0;
  suv.braking = false;
  suv.parked = true;
  suv.controller = 'none';
  resetVehicleDamageState(suv.damage);
}

export function createBodyguardRuntime(): BodyguardRuntime {
  return {
    aiState: 'FollowOnFoot',
    stateTimer: 0,
    stuckTimer: 0,
    followOffsetX: -2.4,
    followOffsetZ: -2.8,
    threatX: 0,
    threatZ: 0,
    hasThreat: false,
    fireCooldown: 0,
    inSuv: false,
  };
}

export function getSuvDoorStandWorld(suv: CompanionSuvState): { x: number; z: number } {
  const cosH = Math.cos(suv.heading);
  const sinH = Math.sin(suv.heading);
  return {
    x: suv.x + sinH * 1.95,
    z: suv.z - cosH * 1.95,
  };
}

export function getSuvSeatWorld(
  suv: CompanionSuvState,
  seat: 'driver' | 'passenger',
): { x: number; y: number; z: number; yaw: number; roll: number; pitch: number } {
  const localX = -0.16;
  const localZ = seat === 'driver' ? -0.48 : 0.48;
  const cosH = Math.cos(suv.heading);
  const sinH = Math.sin(suv.heading);
  return {
    x: suv.x + cosH * localX - sinH * localZ,
    y: suv.y + 0.72,
    z: suv.z + sinH * localX + cosH * localZ,
    yaw: suv.heading,
    roll: suv.roll,
    pitch: suv.pitch,
  };
}

export interface BodyguardStepInput {
  playerInVehicle: boolean;
  playerControllingKaneSuv: boolean;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  playerSpeedAbs: number;
  threatPos?: { x: number; z: number } | null;
}

export interface BodyguardStepOutput {
  moveTargetX: number;
  moveTargetZ: number;
  wantsSprint: boolean;
  wantsFire: boolean;
  exitedVehicle: boolean;
  enteredVehicle: boolean;
}

/**
 * Pure decoupled state machine for persistent AI bodyguard Kane and his Interceptor SUV:
 * - Drives behind player at safe spacing whenever player is in a vehicle
 * - Parks & exits smoothly when player exits on foot
 * - Guards player in protective non-intrusive formation; enters ThreatDetected -> ProtectPlayer on real threats
 * - Returns to SUV when player re-enters any other vehicle
 */
export function stepBodyguardAi(
  rt: BodyguardRuntime,
  kane: CharacterState,
  suv: CompanionSuvState,
  input: BodyguardStepInput,
  dt: number,
): BodyguardStepOutput {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  rt.stateTimer += safeDt;
  rt.fireCooldown = Math.max(0, rt.fireCooldown - safeDt);

  let exitedVehicle = false;
  let enteredVehicle = false;
  let wantsFire = false;
  let wantsSprint = false;
  let moveTargetX = input.playerX;
  let moveTargetZ = input.playerZ;

  const hasThreat = Boolean(input.threatPos);
  rt.hasThreat = hasThreat;
  if (input.threatPos) {
    rt.threatX = input.threatPos.x;
    rt.threatZ = input.threatPos.z;
  }

  // If the player borrows Kane's SUV directly, Kane steps aside/follows safely on foot or passenger
  if (input.playerControllingKaneSuv) {
    rt.inSuv = false;
    rt.aiState = 'FollowOnFoot';
    kane.inVehicle = false;
    return {
      moveTargetX: input.playerX - Math.cos(input.playerHeading) * 3.5,
      moveTargetZ: input.playerZ - Math.sin(input.playerHeading) * 3.5,
      wantsSprint: false,
      wantsFire: false,
      exitedVehicle: false,
      enteredVehicle: false,
    };
  }

  const distToSuv = Math.hypot(kane.x - suv.x, kane.z - suv.z);
  const suvToPlayer = Math.hypot(input.playerX - suv.x, input.playerZ - suv.z);
  const kaneToPlayer = Math.hypot(kane.x - input.playerX, kane.z - input.playerZ);

  // Smooth state transitions
  if (hasThreat && !rt.inSuv) {
    if (rt.aiState !== 'ThreatDetected' && rt.aiState !== 'ProtectPlayer' && rt.aiState !== 'TakeCover') {
      rt.aiState = 'ThreatDetected';
      rt.stateTimer = 0;
    } else if (rt.aiState === 'ThreatDetected' && rt.stateTimer > 0.35) {
      rt.aiState = 'ProtectPlayer';
      rt.stateTimer = 0;
    }
  } else if (input.playerInVehicle) {
    if (!rt.inSuv) {
      if (rt.aiState !== 'ReturnToVehicle') {
        rt.aiState = 'ReturnToVehicle';
        rt.stateTimer = 0;
      }
      if (distToSuv < 2.9 || rt.stateTimer > 6.5) {
        rt.inSuv = true;
        enteredVehicle = true;
        rt.aiState = 'FollowInVehicle';
        rt.stateTimer = 0;
      }
    } else if (suvToPlayer > 140) {
      rt.aiState = 'Recover';
      rt.stateTimer = 0;
    } else {
      rt.aiState = input.playerSpeedAbs < 1.2 && suvToPlayer < 14 ? 'VehicleStopped' : 'FollowInVehicle';
    }
  } else {
    // Player is on foot!
    if (rt.inSuv) {
      if (suv.speedAbs < 2.6) {
        rt.aiState = 'ExitVehicle';
        rt.inSuv = false;
        exitedVehicle = true;
        const door = getSuvDoorStandWorld(suv);
        kane.x = door.x;
        kane.z = door.z;
        kane.y = sampleConnectedWorldTerrain(door.x, door.z).y;
        rt.stateTimer = 0;
      } else {
        rt.aiState = 'VehicleStopped';
      }
    } else if (rt.aiState === 'ExitVehicle' && rt.stateTimer > 0.45) {
      rt.aiState = 'FollowOnFoot';
      rt.stateTimer = 0;
    } else if (rt.aiState === 'ThreatDetected' || rt.aiState === 'ProtectPlayer' || rt.aiState === 'TakeCover') {
      rt.aiState = 'Regroup';
      rt.stateTimer = 0;
    } else if (rt.aiState === 'Regroup' && kaneToPlayer < 6.0) {
      rt.aiState = 'FollowOnFoot';
      rt.stateTimer = 0;
    } else if (rt.aiState !== 'ExitVehicle') {
      rt.aiState = 'FollowOnFoot';
    }
  }

  // Execute behavior per state
  if (rt.inSuv) {
    // Safe trailing target behind & slightly right of player vehicle so Kane never rams the player!
    const followDist = 9.5 + Math.min(7, input.playerSpeedAbs * 0.25);
    const cosP = Math.cos(input.playerHeading);
    const sinP = Math.sin(input.playerHeading);
    const targetX = input.playerX - cosP * followDist - sinP * 3.8;
    const targetZ = input.playerZ - sinP * followDist + cosP * 3.8;

    const dx = targetX - suv.x;
    const dz = targetZ - suv.z;
    const dist = Math.hypot(dx, dz);

    if (rt.aiState === 'Recover' && dist > 60) {
      // Unobtrusive distant catch-up placement far behind player sightline
      const catchX = input.playerX - cosP * 28 - sinP * 6;
      const catchZ = input.playerZ - sinP * 28 + cosP * 6;
      const clamped = clampToConnectedWorldBounds(catchX, catchZ, 4);
      suv.x = clamped.x;
      suv.z = clamped.z;
      suv.y = sampleConnectedWorldTerrain(suv.x, suv.z).y;
      suv.heading = input.playerHeading;
      suv.speed = Math.min(18, input.playerSpeedAbs);
      rt.aiState = 'FollowInVehicle';
    }

    const wantDrive = input.playerInVehicle && dist > 3.6 && rt.aiState !== 'VehicleStopped';
    const desiredHeading = Math.atan2(dz, dx);
    let angDiff = desiredHeading - suv.heading;
    while (angDiff > Math.PI) angDiff -= Math.PI * 2;
    while (angDiff < -Math.PI) angDiff += Math.PI * 2;

    const desiredSpeed = wantDrive
      ? Math.min(34, Math.max(4, input.playerSpeedAbs + Math.min(14, dist * 0.65)))
      : 0;

    suv.steerAngle += (Math.max(-0.52, Math.min(0.52, angDiff * 0.9)) - suv.steerAngle) * Math.min(1, safeDt * 7);
    if (wantDrive) {
      suv.heading += suv.steerAngle * Math.min(1, Math.abs(suv.speed) / 4 + 0.25) * 1.9 * safeDt;
      suv.speed += Math.max(-14 * safeDt, Math.min(12.5 * safeDt, (desiredSpeed - suv.speed) * Math.min(1, safeDt * 4)));
      suv.braking = desiredSpeed < suv.speed - 2.0;
    } else {
      suv.speed *= Math.max(0, 1 - safeDt * 6.5);
      if (Math.abs(suv.speed) < 0.25) suv.speed = 0;
      suv.braking = suv.speed > 0.4;
    }

    const terr = sampleConnectedWorldTerrain(suv.x, suv.z);
    const cosH = Math.cos(suv.heading);
    const sinH = Math.sin(suv.heading);
    suv.vx = cosH * suv.speed;
    suv.vz = sinH * suv.speed;
    suv.speedAbs = Math.abs(suv.speed);
    suv.x += suv.vx * safeDt;
    suv.z += suv.vz * safeDt;

    const clamped = clampToConnectedWorldBounds(suv.x, suv.z, 3);
    suv.x = clamped.x;
    suv.z = clamped.z;
    const postTerr = sampleConnectedWorldTerrain(suv.x, suv.z);
    suv.y += (postTerr.y - suv.y) * Math.min(1, safeDt * 12);
    suv.pitch = Math.atan2(-postTerr.slopeX * cosH - postTerr.slopeZ * sinH, 1) * 0.65;
    suv.roll = Math.atan2(-postTerr.slopeX * (-sinH) - postTerr.slopeZ * cosH, 1) * 0.65 + suv.steerAngle * Math.min(0.14, suv.speedAbs * 0.004);
    suv.wheelSpin += (suv.speed / 0.43) * safeDt;
    if (terr.inWater) suv.speed *= Math.max(0.85, 1 - safeDt * 1.4);

    // Sync Kane into SUV driver seat with authoritative AI ownership
    suv.controller = 'ai';
    suv.parked = !wantDrive && suv.speedAbs < 0.05;
    const seat = getSuvSeatWorld(suv, 'driver');
    kane.x = seat.x;
    kane.y = seat.y;
    kane.z = seat.z;
    kane.yaw = seat.yaw;
    kane.inVehicle = true;
    kane.occupiedVehicleId = suv.id;
    kane.vehicleSeat = 'driver';
    kane.statusText = rt.aiState === 'VehicleStopped' ? 'Holding SUV' : 'Escorting in SUV';
    moveTargetX = suv.x;
    moveTargetZ = suv.z;
  } else {
    // Decelerate parked SUV smoothly with zero wheel spin once stopped
    suv.speed *= Math.max(0, 1 - safeDt * 8.5);
    if (Math.abs(suv.speed) < 0.12) suv.speed = 0;
    suv.speedAbs = Math.abs(suv.speed);
    suv.braking = suv.speedAbs > 0.25;
    suv.vx = Math.cos(suv.heading) * suv.speed;
    suv.vz = Math.sin(suv.heading) * suv.speed;
    suv.controller = 'none';
    suv.parked = true;
    if (suv.speedAbs > 0.02) {
      suv.wheelSpin += (suv.speed / suv.wheelRadius) * safeDt;
    }

    kane.inVehicle = false;
    kane.occupiedVehicleId = null;
    kane.vehicleSeat = 'none';

    if (rt.aiState === 'ReturnToVehicle') {
      const door = getSuvDoorStandWorld(suv);
      moveTargetX = door.x;
      moveTargetZ = door.z;
      wantsSprint = distToSuv > 8;
      kane.statusText = 'Returning to SUV';
    } else if (rt.aiState === 'ProtectPlayer' || rt.aiState === 'ThreatDetected') {
      // Position defensively offset between player and threat, avoiding line-of-fire on player
      const tx = rt.threatX - input.playerX;
      const tz = rt.threatZ - input.playerZ;
      const td = Math.hypot(tx, tz) || 1;
      moveTargetX = input.playerX + (tx / td) * 2.8 - (tz / td) * 1.4;
      moveTargetZ = input.playerZ + (tz / td) * 2.8 + (tx / td) * 1.4;
      wantsSprint = true;
      if (rt.aiState === 'ProtectPlayer' && rt.fireCooldown <= 0) {
        wantsFire = true;
        rt.fireCooldown = 0.55;
      }
      kane.statusText = rt.aiState === 'ThreatDetected' ? 'Alert · Threat!' : 'Protecting Cam';
    } else {
      // Protective side-rear offset so Kane never stands in front of camera
      const cosP = Math.cos(input.playerHeading);
      const sinP = Math.sin(input.playerHeading);
      moveTargetX = input.playerX - cosP * 2.6 - sinP * 2.4;
      moveTargetZ = input.playerZ - sinP * 2.6 + cosP * 2.4;
      wantsSprint = kaneToPlayer > 8.5;
      kane.statusText = rt.aiState === 'Regroup' ? 'Regrouping' : 'Bodyguard · Guarding';
    }
  }

  return {
    moveTargetX,
    moveTargetZ,
    wantsSprint,
    wantsFire,
    exitedVehicle,
    enteredVehicle,
  };
}

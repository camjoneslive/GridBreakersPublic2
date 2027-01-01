import { EngineInduction, INDUCTION_SPECS, stepInductionBoost } from '../vehicleConfig';
import {
  clampToConnectedWorldBounds as clampToFacilityBounds,
  sampleConnectedWorldTerrain as sampleFacilityTerrain,
} from './connectedWorldCore';
import { LabSurfaceId } from './environmentCore';

export type VehicleCameraMode = 'chase' | 'hood' | 'cockpit' | 'gunner';
export type LabLightingPreset = 'daylight' | 'overcast' | 'sunset' | 'night' | 'rain';

export interface LabVehicleTuning {
  suspensionStiffness: number; // 0.55..1.75
  suspensionDamping: number;   // 0.55..1.75
  rideHeight: number;          // -0.10..0.24 m
  tireGrip: number;            // 0.65..1.45
  induction: EngineInduction;  // 'na' | 'turbo' | 'supercharged'
  brakeBias: number;           // 0.55..1.45
}

export const DEFAULT_LAB_TUNING: LabVehicleTuning = {
  suspensionStiffness: 1.0,
  suspensionDamping: 1.0,
  rideHeight: 0.0,
  tireGrip: 1.0,
  induction: 'turbo',
  brakeBias: 1.0,
};

export function getAllowedCameraModes(
  kind: 'car' | 'dirtbike' | 'warhawk' | 'suv',
  inGunnerSeat = false,
): VehicleCameraMode[] {
  if (kind === 'warhawk') {
    return inGunnerSeat ? ['gunner', 'chase', 'hood', 'cockpit'] : ['chase', 'hood', 'cockpit', 'gunner'];
  }
  return ['chase', 'hood', 'cockpit'];
}

export function cycleVehicleCameraMode(
  current: VehicleCameraMode,
  kind: 'car' | 'dirtbike' | 'warhawk' | 'suv',
  inGunnerSeat = false,
): VehicleCameraMode {
  const modes = getAllowedCameraModes(kind, inGunnerSeat);
  const idx = modes.indexOf(current);
  if (idx < 0) return modes[0];
  return modes[(idx + 1) % modes.length];
}

export function getCameraModeLabel(mode: VehicleCameraMode): string {
  switch (mode) {
    case 'hood':
      return 'HOOD';
    case 'cockpit':
      return 'COCKPIT';
    case 'gunner':
      return 'GUNNER';
    default:
      return 'CHASE';
  }
}

export interface WarhawkInput {
  throttle: number; // 0..1
  brake: number;    // 0..1
  steer: number;    // -1 (left) .. +1 (right)
  handbrake?: boolean;
  aimYawDelta?: number;
  aimPitchDelta?: number;
  fireTurret?: boolean;
  reloadTurret?: boolean;
}

export type WarhawkSeatId = 'driver' | 'passenger' | 'gunner';

export interface WarhawkWheelCorner {
  id: 'FL' | 'FR' | 'RL' | 'RR';
  localX: number; // +forward
  localZ: number; // +right (passenger side)
}

export const WARHAWK_WHEEL_CORNERS: readonly WarhawkWheelCorner[] = [
  { id: 'FL', localX: 1.62, localZ: -1.04 },
  { id: 'FR', localX: 1.62, localZ: 1.04 },
  { id: 'RL', localX: -1.62, localZ: -1.08 },
  { id: 'RR', localX: -1.62, localZ: 1.08 },
] as const;

export const WARHAWK_REST_HEIGHT = 0.62;
export const WARHAWK_MAX_TRAVEL = 0.44;
export const WARHAWK_TURRET_CAPACITY = 120;
export const WARHAWK_RELOAD_TIME = 1.85;
export const WARHAWK_FIRE_INTERVAL = 0.085;

export interface WarhawkState {
  id: 'warhawk';
  label: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number; // rad; 0 = +X, +PI/2 = +Z
  speed: number;   // signed forward m/s
  speedAbs: number;
  lateralSpeed: number;
  steerAngle: number;
  wheelSpin: number;
  rpm: number;
  gear: number;
  boostBar: number;
  throttleApplied: number;
  braking: boolean;
  reversing: boolean;
  slipRatio: number;
  shiftTimer: number;
  shiftDir: -1 | 0 | 1;

  // Chassis attitude & long-travel 4-wheel suspension
  pitch: number; // +nose up
  pitchVel: number;
  roll: number;  // +roll right (passenger side down)
  rollVel: number;
  heave: number;
  wheelCompression: [number, number, number, number]; // 0 = full droop, 1 = bottomed
  wheelGroundY: [number, number, number, number];
  wheelSurface: [LabSurfaceId, LabSurfaceId, LabSurfaceId, LabSurfaceId];
  wheelContact: [boolean, boolean, boolean, boolean];
  grounded: boolean;
  airborneTime: number;

  // Terrain / status
  surface: LabSurfaceId;
  surfaceLabel: string;
  inWater: boolean;
  waterDepth: number;
  lastImpactG: number;
  peakImpactG: number;
  damagePct: number;

  // Hinged passenger door (local +Z right side)
  passengerDoorAngle: number; // 0 closed .. 1.08 open
  passengerDoorTarget: number;

  // Roof/rear rotary turret
  turretYaw: number;          // relative to chassis heading (-PI..PI)
  turretPitch: number;        // -0.22 (down) .. +0.58 (up)
  turretRecoil: number;       // 0..1 kickback
  turretBarrelSpin: number;   // rad
  turretSpinUp: number;       // 0..1 rotary motor spin-up speed
  turretBarrelHeat: number;   // 0..1 glowing barrel heat
  turretAmmo: number;
  turretReloadTimer: number;
  turretFireCooldown: number;
  muzzleFlashTimer: number;
  turretMuzzleWorld: { x: number; y: number; z: number; dirX: number; dirY: number; dirZ: number };

  // Synchronized 3-person crew occupancy
  seats: Record<WarhawkSeatId, string | null>;
}

const WARHAWK_GEAR_SPEEDS = [0, 9.5, 16.5, 24.5, 32.5, 41.0, 50.0];

export function createWarhawkState(
  spawnX = -7.2,
  spawnZ = -1.6,
  spawnHeading = -Math.PI * 0.5,
): WarhawkState {
  const terr = sampleFacilityTerrain(spawnX, spawnZ);
  const state: WarhawkState = {
    id: 'warhawk',
    label: 'Warhawk Buggy',
    x: spawnX,
    y: terr.y,
    z: spawnZ,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: spawnHeading,
    speed: 0,
    speedAbs: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    rpm: 920,
    gear: 1,
    boostBar: 0,
    throttleApplied: 0,
    braking: false,
    reversing: false,
    slipRatio: 0,
    shiftTimer: 0,
    shiftDir: 0,
    pitch: 0,
    pitchVel: 0,
    roll: 0,
    rollVel: 0,
    heave: 0,
    wheelCompression: [0.36, 0.36, 0.36, 0.36],
    wheelGroundY: [terr.y, terr.y, terr.y, terr.y],
    wheelSurface: [terr.surface, terr.surface, terr.surface, terr.surface],
    wheelContact: [true, true, true, true],
    grounded: true,
    airborneTime: 0,
    surface: terr.surface,
    surfaceLabel: terr.spec.label,
    inWater: terr.inWater,
    waterDepth: terr.waterDepth,
    lastImpactG: 0,
    peakImpactG: 0,
    damagePct: 0,
    passengerDoorAngle: 0,
    passengerDoorTarget: 0,
    turretYaw: 0,
    turretPitch: 0.04,
    turretRecoil: 0,
    turretBarrelSpin: 0,
    turretSpinUp: 0,
    turretBarrelHeat: 0,
    turretAmmo: WARHAWK_TURRET_CAPACITY,
    turretReloadTimer: 0,
    turretFireCooldown: 0,
    muzzleFlashTimer: 0,
    turretMuzzleWorld: { x: spawnX, y: terr.y + 2.0, z: spawnZ, dirX: Math.cos(spawnHeading), dirY: 0, dirZ: Math.sin(spawnHeading) },
    seats: {
      driver: null,
      passenger: null,
      gunner: null,
    },
  };
  updateWarhawkMuzzleWorld(state);
  return state;
}

export function resetWarhawkState(
  state: WarhawkState,
  spawnX = -7.2,
  spawnZ = -1.6,
  spawnHeading = -Math.PI * 0.5,
): void {
  const terr = sampleFacilityTerrain(spawnX, spawnZ);
  state.x = spawnX;
  state.y = terr.y;
  state.z = spawnZ;
  state.vx = 0;
  state.vy = 0;
  state.vz = 0;
  state.heading = spawnHeading;
  state.speed = 0;
  state.speedAbs = 0;
  state.lateralSpeed = 0;
  state.steerAngle = 0;
  state.rpm = 920;
  state.gear = 1;
  state.boostBar = 0;
  state.throttleApplied = 0;
  state.braking = false;
  state.reversing = false;
  state.slipRatio = 0;
  state.shiftTimer = 0;
  state.shiftDir = 0;
  state.pitch = 0;
  state.pitchVel = 0;
  state.roll = 0;
  state.rollVel = 0;
  state.heave = 0;
  state.wheelCompression = [0.36, 0.36, 0.36, 0.36];
  state.wheelGroundY = [terr.y, terr.y, terr.y, terr.y];
  state.wheelSurface = [terr.surface, terr.surface, terr.surface, terr.surface];
  state.wheelContact = [true, true, true, true];
  state.grounded = true;
  state.airborneTime = 0;
  state.surface = terr.surface;
  state.surfaceLabel = terr.spec.label;
  state.inWater = terr.inWater;
  state.waterDepth = terr.waterDepth;
  state.lastImpactG = 0;
  state.peakImpactG = 0;
  state.damagePct = 0;
  state.passengerDoorAngle = 0;
  state.passengerDoorTarget = 0;
  state.turretYaw = 0;
  state.turretPitch = 0.04;
  state.turretRecoil = 0;
  state.turretSpinUp = 0;
  state.turretBarrelHeat = 0;
  state.turretAmmo = WARHAWK_TURRET_CAPACITY;
  state.turretReloadTimer = 0;
  state.turretFireCooldown = 0;
  state.muzzleFlashTimer = 0;
  updateWarhawkMuzzleWorld(state);
}

/**
 * Transforms a vehicle-local point (+X forward, +Y up, +Z right) into world coordinates
 * respecting heading, pitch (+nose up), roll (+right down), and vertical heave.
 */
export function warhawkLocalToWorld(
  state: WarhawkState,
  lx: number,
  ly: number,
  lz: number,
): { x: number; y: number; z: number } {
  const cp = Math.cos(state.pitch);
  const sp = Math.sin(state.pitch);
  const cr = Math.cos(state.roll);
  const sr = Math.sin(state.roll);

  // Roll around local +X (+roll dips +Z right side downward)
  const y1 = ly * cr - lz * sr;
  const z1 = ly * sr + lz * cr;
  // Pitch around local +Z (+pitch raises +X nose upward)
  const x2 = lx * cp - y1 * sp;
  const y2 = lx * sp + y1 * cp;

  const ch = Math.cos(state.heading);
  const sh = Math.sin(state.heading);
  return {
    x: state.x + x2 * ch - z1 * sh,
    y: state.y + state.heave + y2,
    z: state.z + x2 * sh + z1 * ch,
  };
}

export function getWarhawkSeatWorld(
  state: WarhawkState,
  seat: WarhawkSeatId,
): { x: number; y: number; z: number; yaw: number; roll: number; pitch: number } {
  if (seat === 'driver') {
    const p = warhawkLocalToWorld(state, 0.05, 0.62, -0.44);
    return { ...p, yaw: state.heading, roll: state.roll, pitch: state.pitch };
  }
  if (seat === 'passenger') {
    const p = warhawkLocalToWorld(state, 0.05, 0.62, 0.44);
    return { ...p, yaw: state.heading, roll: state.roll, pitch: state.pitch };
  }
  // Elevated rear gunner deck behind roof light bar facing turret yaw
  const p = warhawkLocalToWorld(state, -0.96, 1.06, 0.0);
  return { ...p, yaw: state.heading + state.turretYaw, roll: state.roll * 0.65, pitch: state.pitch * 0.55 };
}

/** Exact standing point outside the hinged passenger door where Elena aligns before opening it. */
export function getWarhawkDoorStandWorld(state: WarhawkState): { x: number; y: number; z: number; yaw: number } {
  const p = warhawkLocalToWorld(state, 0.14, 0, 1.78);
  const terr = sampleFacilityTerrain(p.x, p.z);
  return { x: p.x, y: terr.y, z: p.z, yaw: state.heading - Math.PI * 0.5 };
}

export function updateWarhawkMuzzleWorld(state: WarhawkState): void {
  const pivot = warhawkLocalToWorld(state, -0.34, 1.92, 0);
  const yawW = state.heading + state.turretYaw;
  const cp = Math.cos(state.turretPitch);
  const sp = Math.sin(state.turretPitch);
  const dirX = Math.cos(yawW) * cp;
  const dirY = sp;
  const dirZ = Math.sin(yawW) * cp;
  const barrelLen = 1.65 - state.turretRecoil * 0.16;
  state.turretMuzzleWorld.x = pivot.x + dirX * barrelLen;
  state.turretMuzzleWorld.y = pivot.y + dirY * barrelLen + 0.08;
  state.turretMuzzleWorld.z = pivot.z + dirZ * barrelLen;
  state.turretMuzzleWorld.dirX = dirX;
  state.turretMuzzleWorld.dirY = dirY;
  state.turretMuzzleWorld.dirZ = dirZ;
}

export function getWarhawkCameraTransform(
  state: WarhawkState,
  mode: VehicleCameraMode,
): { posX: number; posY: number; posZ: number; lookX: number; lookY: number; lookZ: number; fov: number } {
  const ch = Math.cos(state.heading);
  const sh = Math.sin(state.heading);

  if (mode === 'hood') {
    const pos = warhawkLocalToWorld(state, 1.05, 1.48, -0.18);
    const look = warhawkLocalToWorld(state, 16.0, 1.15, -0.12);
    return { posX: pos.x, posY: pos.y, posZ: pos.z, lookX: look.x, lookY: look.y, lookZ: look.z, fov: 68 };
  }

  if (mode === 'cockpit') {
    // Open buggy interior behind steering wheel facing windshield & armored hood
    const pos = warhawkLocalToWorld(state, -0.02, 1.38, -0.44);
    const look = warhawkLocalToWorld(state, 12.0, 1.12, -0.32 + state.steerAngle * 2.2);
    return { posX: pos.x, posY: pos.y, posZ: pos.z, lookX: look.x, lookY: look.y, lookZ: look.z, fov: 72 };
  }

  if (mode === 'gunner') {
    const yawW = state.heading + state.turretYaw;
    const cp = Math.cos(state.turretPitch);
    const sp = Math.sin(state.turretPitch);
    const dirX = Math.cos(yawW) * cp;
    const dirY = sp;
    const dirZ = Math.sin(yawW) * cp;
    const rightX = -Math.sin(yawW);
    const rightZ = Math.cos(yawW);
    const pivot = warhawkLocalToWorld(state, -0.34, 1.98, 0);
    // Over-the-gunner-shoulder sightline slightly offset right/up so minigun barrels frame bottom-left
    const posX = pivot.x - dirX * 1.15 + rightX * 0.28;
    const posY = pivot.y - dirY * 0.45 + 0.34;
    const posZ = pivot.z - dirZ * 1.15 + rightZ * 0.28;
    return {
      posX,
      posY,
      posZ,
      lookX: pivot.x + dirX * 26.0,
      lookY: pivot.y + dirY * 26.0,
      lookZ: pivot.z + dirZ * 26.0,
      fov: 58,
    };
  }

  // Third-person chase camera — wide commanding angle showcasing spiked bumper/roll cage/suspension/turret
  const backDist = 7.4 + Math.min(1.6, state.speedAbs * 0.045);
  const posX = state.x - ch * backDist;
  const posZ = state.z - sh * backDist;
  const ground = sampleFacilityTerrain(posX, posZ).y;
  const posY = Math.max(ground + 1.2, state.y + 3.15 + state.heave * 0.5);
  return {
    posX,
    posY,
    posZ,
    lookX: state.x + ch * 2.4,
    lookY: state.y + 1.22,
    lookZ: state.z + sh * 2.4,
    fov: 62 + Math.min(10, state.speedAbs * 0.22),
  };
}

export function stepWarhawkTurret(
  state: WarhawkState,
  aimYawDelta: number,
  aimPitchDelta: number,
  firing: boolean,
  reloadRequested: boolean,
  dt: number,
): boolean {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  // Smooth yaw wrap within +-160 deg or full 360 rotating ring
  state.turretYaw += aimYawDelta;
  while (state.turretYaw > Math.PI) state.turretYaw -= Math.PI * 2;
  while (state.turretYaw < -Math.PI) state.turretYaw += Math.PI * 2;
  state.turretPitch = Math.max(-0.22, Math.min(0.58, state.turretPitch + aimPitchDelta));

  state.turretRecoil = Math.max(0, state.turretRecoil - safeDt * 7.5);
  state.muzzleFlashTimer = Math.max(0, state.muzzleFlashTimer - safeDt);
  state.turretFireCooldown = Math.max(0, state.turretFireCooldown - safeDt);

  if (state.turretReloadTimer > 0) {
    state.turretReloadTimer = Math.max(0, state.turretReloadTimer - safeDt);
    if (state.turretReloadTimer === 0) {
      state.turretAmmo = WARHAWK_TURRET_CAPACITY;
    }
    updateWarhawkMuzzleWorld(state);
    return false;
  }

  if (reloadRequested && state.turretAmmo < WARHAWK_TURRET_CAPACITY) {
    state.turretReloadTimer = WARHAWK_RELOAD_TIME;
    updateWarhawkMuzzleWorld(state);
    return false;
  }

  let fired = false;
  if (firing) {
    state.turretSpinUp = Math.min(1, state.turretSpinUp + safeDt * 4.8);
    state.turretBarrelSpin += safeDt * (8 + state.turretSpinUp * 34);
    if (state.turretAmmo <= 0) {
      state.turretReloadTimer = WARHAWK_RELOAD_TIME;
    } else if (state.turretSpinUp > 0.24 && state.turretFireCooldown <= 0) {
      state.turretAmmo -= 1;
      state.turretFireCooldown = WARHAWK_FIRE_INTERVAL;
      state.turretRecoil = 1.0;
      state.turretBarrelHeat = Math.min(1, state.turretBarrelHeat + 0.055);
      state.muzzleFlashTimer = 0.05;
      // Subtle mechanical recoil impulse pushed into the turret mount & chassis roll/pitch
      const cosT = Math.cos(state.turretYaw);
      const sinT = Math.sin(state.turretYaw);
      state.pitchVel -= cosT * 0.14;
      state.rollVel += sinT * 0.16;
      fired = true;
    }
  } else {
    state.turretSpinUp = Math.max(0, state.turretSpinUp - safeDt * 2.1);
    state.turretBarrelSpin += safeDt * state.turretSpinUp * 24;
  }
  state.turretBarrelHeat = Math.max(0, state.turretBarrelHeat - safeDt * (firing ? 0.02 : 0.18));

  updateWarhawkMuzzleWorld(state);
  return fired;
}

/**
 * Heavy, rugged long-travel 4-wheel dune buggy physics step.
 * Samples terrain independently under FL / FR / RL / RR tires so whoops, rocks,
 * off-camber banks, mud ruts, jumps, and suspension tuning produce genuine chassis response.
 */
export function stepWarhawkPhysics(
  state: WarhawkState,
  input: WarhawkInput,
  tuning: LabVehicleTuning,
  dt: number,
): { landedHard: boolean; impactG: number; turretFired: boolean } {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

  const throttle = clamp(input.throttle, 0, 1);
  const brake = clamp(input.brake, 0, 1);
  const steerIn = clamp(input.steer, -1, 1);
  const handbrake = Boolean(input.handbrake);

  state.throttleApplied = throttle;
  state.lastImpactG = Math.max(0, state.lastImpactG - safeDt * 6);
  state.shiftTimer = Math.max(0, state.shiftTimer - safeDt);
  if (state.shiftTimer === 0) state.shiftDir = 0;

  // Smooth passenger door swing
  const doorDiff = state.passengerDoorTarget - state.passengerDoorAngle;
  state.passengerDoorAngle += doorDiff * Math.min(1, safeDt * 6.5);
  if (Math.abs(doorDiff) < 0.008) state.passengerDoorAngle = state.passengerDoorTarget;

  // Sample all 4 wheel corners against the connected proving ground field
  const cosH = Math.cos(state.heading);
  const sinH = Math.sin(state.heading);
  let sumGroundY = 0;
  let sumGrip = 0;
  let sumDrag = 0;
  let sumRumble = 0;
  let contactCount = 0;
  let waterHits = 0;
  let maxWaterDepth = 0;

  for (let i = 0; i < 4; i++) {
    const corner = WARHAWK_WHEEL_CORNERS[i];
    const wx = state.x + corner.localX * cosH - corner.localZ * sinH;
    const wz = state.z + corner.localX * sinH + corner.localZ * cosH;
    const sample = sampleFacilityTerrain(wx, wz);
    state.wheelGroundY[i] = sample.y;
    state.wheelSurface[i] = sample.surface;
    sumGroundY += sample.y;
    // Off-road knobby tires keep stronger bite on dirt/sand/mud/gravel/rock than street tires!
    const offroadBonus =
      sample.surface === 'mud' || sample.surface === 'sand' || sample.surface === 'gravel' || sample.surface === 'rock' || sample.surface === 'grass'
        ? 1.24
        : sample.surface === 'ice'
          ? 1.05
          : 0.94;
    sumGrip += sample.spec.grip * offroadBonus;
    sumDrag += sample.spec.drag;
    sumRumble += sample.spec.rumble;
    if (sample.inWater) {
      waterHits++;
      if (sample.waterDepth > maxWaterDepth) maxWaterDepth = sample.waterDepth;
    }
    const cornerRideY = state.y + state.heave + tuning.rideHeight - corner.localX * Math.sin(state.pitch) + corner.localZ * Math.sin(state.roll);
    const wheelReach = WARHAWK_MAX_TRAVEL + 0.14;
    const contact = sample.y >= cornerRideY - wheelReach;
    state.wheelContact[i] = contact;
    if (contact) contactCount++;
  }

  const avgGroundY = sumGroundY * 0.25;
  const avgGrip = clamp((sumGrip * 0.25) * tuning.tireGrip, 0.32, 1.55);
  const avgDrag = sumDrag * 0.25;
  const avgRumble = sumRumble * 0.25;
  const centerTerr = sampleFacilityTerrain(state.x, state.z);
  state.surface = centerTerr.surface;
  state.surfaceLabel = centerTerr.spec.label;
  state.inWater = waterHits >= 2 || centerTerr.inWater;
  state.waterDepth = Math.max(centerTerr.waterDepth, maxWaterDepth);

  // Decompose velocity into local forward/lateral axes
  let fwdSpeed = state.vx * cosH + state.vz * sinH;
  let latSpeed = -state.vx * sinH + state.vz * cosH;

  const inductionSpec = INDUCTION_SPECS[tuning.induction];
  const maxSpeed = 38.0 + inductionSpec.maxSpeedBonus * 0.72; // ~137-155 km/h desert raid gearing
  const maxReverse = -11.5;

  // Steering rack with speed sensitivity
  const speedRatio = Math.min(1, Math.abs(fwdSpeed) / 28);
  const targetSteer = steerIn * (0.62 - speedRatio * 0.28);
  state.steerAngle += (targetSteer - state.steerAngle) * Math.min(1, safeDt * 12);

  let longAccel = 0;
  state.braking = false;
  state.reversing = false;

  if (state.grounded || contactCount >= 2) {
    const waterDrag = state.inWater ? 1.85 + state.waterDepth * 1.4 : 1.0;
    const rollingDrag = (0.34 + avgDrag * 0.22) * waterDrag;

    // Induction boost + torque model
    const rpmNorm = Math.max(0, Math.min(1, (state.rpm - 900) / 6800));
    state.boostBar = stepInductionBoost(state.boostBar, rpmNorm, throttle, tuning.induction, safeDt);
    const boostNorm = inductionSpec.maxBoostBar > 0 ? state.boostBar / inductionSpec.maxBoostBar : 0;
    const boostMult = 1 + boostNorm * inductionSpec.powerGainAtFullBoost - inductionSpec.parasiticLoss * (1 - boostNorm);

    if (throttle > 0.01) {
      const torqueCurve = 1.0 - Math.min(0.62, Math.max(0, fwdSpeed) / maxSpeed * 0.62);
      longAccel += throttle * 18.2 * boostMult * Math.min(1.18, avgGrip) * torqueCurve;
    }

    if (brake > 0.01) {
      if (fwdSpeed > 0.65) {
        longAccel -= brake * 22.0 * tuning.brakeBias * Math.min(1.15, avgGrip);
        state.braking = true;
      } else {
        longAccel -= brake * 10.5 * Math.min(1.1, avgGrip);
        state.reversing = true;
      }
    }

    if (handbrake && Math.abs(fwdSpeed) > 0.8) {
      longAccel -= Math.sign(fwdSpeed) * 14.0 * tuning.brakeBias;
      state.braking = true;
    }

    fwdSpeed += longAccel * safeDt;
    fwdSpeed -= fwdSpeed * rollingDrag * safeDt;
    if (handbrake && throttle < 0.05 && brake < 0.05 && Math.abs(fwdSpeed) < 0.65) {
      fwdSpeed = 0;
      latSpeed = 0;
    }
    fwdSpeed = clamp(fwdSpeed, maxReverse, maxSpeed);

    // Off-road desert buggy tail-happy lateral grip (lower with handbrake!)
    const latAuthority = handbrake ? 2.8 : 7.8 + avgGrip * 6.4;
    latSpeed *= Math.max(0, 1 - Math.min(1, latAuthority * safeDt));

    const steerTurn =
      state.steerAngle *
      Math.min(1, Math.abs(fwdSpeed) / 2.6) *
      (fwdSpeed >= 0 ? 1 : -1) *
      (handbrake ? 3.2 : 2.35) *
      (0.68 + Math.min(0.45, avgGrip * 0.35));
    state.heading += steerTurn * safeDt;

    // Real slip ratio combining lateral slide, braking lockup, and hard throttle spin
    const latSlip = Math.abs(latSpeed) > 0.35 ? Math.abs(latSpeed) / Math.max(3.5, Math.hypot(fwdSpeed, latSpeed)) : 0;
    const throttleSlip = throttle > 0.78 && avgGrip < 0.85 ? (0.85 - avgGrip) * 0.85 : 0;
    const brakeSlip = Math.abs(fwdSpeed) > 1.2 && (handbrake || (state.braking && avgGrip < 0.8)) ? 0.55 : 0;
    state.slipRatio = clamp(Math.max(latSlip, throttleSlip, brakeSlip), 0, 1);

    // Automatic 6-speed heavy gearbox
    const absSpd = Math.abs(fwdSpeed);
    let nextGear = 1;
    for (let g = 1; g < WARHAWK_GEAR_SPEEDS.length - 1; g++) {
      if (absSpd >= WARHAWK_GEAR_SPEEDS[g]) nextGear = g + 1;
    }
    if (nextGear !== state.gear) {
      state.shiftDir = nextGear > state.gear ? 1 : -1;
      state.shiftTimer = 0.16;
      state.gear = nextGear;
    }
    const gMin = WARHAWK_GEAR_SPEEDS[Math.max(0, state.gear - 1)];
    const gMax = WARHAWK_GEAR_SPEEDS[Math.min(WARHAWK_GEAR_SPEEDS.length - 1, state.gear)];
    const gRatio = clamp((absSpd - gMin) / Math.max(4, gMax - gMin), 0, 1);
    const targetRpm = state.reversing
      ? 1400 + Math.abs(fwdSpeed) * 260
      : 920 + gRatio * 5600 + throttle * 650 + (state.slipRatio * 800);
    state.rpm += (clamp(targetRpm, 900, 7600) - state.rpm) * Math.min(1, safeDt * 11);
  } else {
    state.airborneTime += safeDt;
    state.slipRatio = 0;
    state.boostBar = stepInductionBoost(state.boostBar, 0.3, throttle * 0.3, tuning.induction, safeDt);
  }

  // Recombine velocity
  const nCos = Math.cos(state.heading);
  const nSin = Math.sin(state.heading);
  state.vx = nCos * fwdSpeed - nSin * latSpeed;
  state.vz = nSin * fwdSpeed + nCos * latSpeed;
  state.speed = fwdSpeed;
  state.lateralSpeed = latSpeed;
  state.speedAbs = Math.hypot(state.vx, state.vz);

  const prevY = state.y;
  state.x += state.vx * safeDt;
  state.z += state.vz * safeDt;

  // Perimeter wall impact & measurable damage/G-force
  let impactG = 0;
  let landedHard = false;
  const clamped = clampToFacilityBounds(state.x, state.z, 2.15);
  if (clamped.hitWall) {
    impactG = Math.max(impactG, state.speedAbs * 0.45);
    state.x = clamped.x;
    state.z = clamped.z;
    state.vx *= -0.32;
    state.vz *= -0.32;
    state.speed *= -0.32;
    if (impactG > 2.2) {
      state.damagePct = clamp(state.damagePct + impactG * 1.4, 0, 100);
      state.lastImpactG = Math.max(state.lastImpactG, impactG);
      state.peakImpactG = Math.max(state.peakImpactG, impactG);
    }
  }

  // Vertical terrain & jump physics
  const postGroundY = (
    sampleFacilityTerrain(state.x + WARHAWK_WHEEL_CORNERS[0].localX * nCos - WARHAWK_WHEEL_CORNERS[0].localZ * nSin, state.z + WARHAWK_WHEEL_CORNERS[0].localX * nSin + WARHAWK_WHEEL_CORNERS[0].localZ * nCos).y +
    sampleFacilityTerrain(state.x + WARHAWK_WHEEL_CORNERS[1].localX * nCos - WARHAWK_WHEEL_CORNERS[1].localZ * nSin, state.z + WARHAWK_WHEEL_CORNERS[1].localX * nSin + WARHAWK_WHEEL_CORNERS[1].localZ * nCos).y +
    sampleFacilityTerrain(state.x + WARHAWK_WHEEL_CORNERS[2].localX * nCos - WARHAWK_WHEEL_CORNERS[2].localZ * nSin, state.z + WARHAWK_WHEEL_CORNERS[2].localX * nSin + WARHAWK_WHEEL_CORNERS[2].localZ * nCos).y +
    sampleFacilityTerrain(state.x + WARHAWK_WHEEL_CORNERS[3].localX * nCos - WARHAWK_WHEEL_CORNERS[3].localZ * nSin, state.z + WARHAWK_WHEEL_CORNERS[3].localX * nSin + WARHAWK_WHEEL_CORNERS[3].localZ * nCos).y
  ) * 0.25;

  if (state.grounded) {
    const slopeVy = (postGroundY - prevY) / safeDt;
    if (postGroundY < state.y - 0.34 && state.speedAbs > 8.5) {
      state.grounded = false;
      state.vy = Math.max(1.0, slopeVy * 0.42 + 2.2);
    } else {
      state.y += (postGroundY - state.y) * Math.min(1, safeDt * 18);
      state.vy = slopeVy * 0.3;
    }
  } else {
    state.vy -= 18.0 * safeDt;
    state.y += state.vy * safeDt;
    if (state.y <= postGroundY) {
      const impactVy = -state.vy;
      state.y = postGroundY;
      state.vy = 0;
      state.grounded = true;
      if (impactVy > 2.8) {
        landedHard = true;
        impactG = Math.max(impactG, impactVy * 0.95);
        state.lastImpactG = Math.max(state.lastImpactG, impactG);
        state.peakImpactG = Math.max(state.peakImpactG, impactG);
        state.heave -= Math.min(0.24, impactVy * 0.032 / tuning.suspensionStiffness);
        if (impactVy > 7.5) {
          state.damagePct = clamp(state.damagePct + (impactVy - 7.0) * 2.2, 0, 100);
        }
      }
      state.airborneTime = 0;
    }
  }

  // Terrain-driven pitch & roll + longitudinal/lateral weight transfer using spring-damper tuning
  const frontGround = (state.wheelGroundY[0] + state.wheelGroundY[1]) * 0.5;
  const rearGround = (state.wheelGroundY[2] + state.wheelGroundY[3]) * 0.5;
  const leftGround = (state.wheelGroundY[0] + state.wheelGroundY[2]) * 0.5;
  const rightGround = (state.wheelGroundY[1] + state.wheelGroundY[3]) * 0.5;

  const terrPitch = Math.atan2(frontGround - rearGround, 3.24);
  const terrRoll = Math.atan2(leftGround - rightGround, 2.12);
  const accelPitch = clamp(longAccel * 0.0085 / tuning.suspensionStiffness, -0.14, 0.14);
  const latAccel = state.speedAbs * state.steerAngle * 0.8;
  const cornerRoll = clamp(latAccel * 0.011 / tuning.suspensionStiffness, -0.18, 0.18);

  const springK = 36 * tuning.suspensionStiffness;
  const dampC = 9.2 * tuning.suspensionDamping;
  const targetPitch = state.grounded ? terrPitch + accelPitch : state.pitch * 0.96;
  const targetRoll = state.grounded ? terrRoll + cornerRoll : state.roll * 0.96;

  state.pitchVel += ((targetPitch - state.pitch) * springK - state.pitchVel * dampC) * safeDt;
  state.rollVel += ((targetRoll - state.roll) * springK - state.rollVel * dampC) * safeDt;
  state.pitch = clamp(state.pitch + state.pitchVel * safeDt, -0.45, 0.45);
  state.roll = clamp(state.roll + state.rollVel * safeDt, -0.45, 0.45);

  const targetHeave = tuning.rideHeight - (avgRumble * Math.min(1, state.speedAbs / 16) * 0.045 * Math.sin(state.wheelSpin * 1.4));
  state.heave += (targetHeave - state.heave) * Math.min(1, safeDt * 12 * tuning.suspensionDamping);

  // Per-corner visible coilover compression driven by actual terrain elevation + weight transfer
  for (let i = 0; i < 4; i++) {
    const corner = WARHAWK_WHEEL_CORNERS[i];
    const isFront = i < 2;
    const isRight = i === 1 || i === 3;
    const relGround = state.wheelGroundY[i] - avgGroundY;
    const pitchComp = (isFront ? -1 : 1) * (state.pitch - terrPitch) * 2.2;
    const rollComp = (isRight ? -1 : 1) * (state.roll - terrRoll) * 1.8;
    const roadRipple = state.grounded ? avgRumble * Math.min(1, state.speedAbs / 14) * 0.16 * Math.sin(state.wheelSpin * (isFront ? 1.5 : 1.7) + i * 1.6) : 0;
    const staticSag = 0.38 / Math.sqrt(Math.max(0.5, tuning.suspensionStiffness));
    const baseComp = state.grounded ? staticSag - tuning.rideHeight * 1.4 : 0.08;
    const targetComp = clamp(baseComp + relGround * 0.95 + pitchComp + rollComp + roadRipple + (isFront ? -longAccel * 0.01 : longAccel * 0.01), 0.04, 0.98);
    // Corner spring stiffness affects how quickly the coilover tracks bumps
    state.wheelCompression[i] += (targetComp - state.wheelCompression[i]) * Math.min(1, safeDt * (11 + 8 * tuning.suspensionStiffness));
  }

  state.wheelSpin += (state.speed / 0.50) * safeDt;

  const turretFired = stepWarhawkTurret(
    state,
    input.aimYawDelta ?? 0,
    input.aimPitchDelta ?? 0,
    Boolean(input.fireTurret),
    Boolean(input.reloadTurret),
    safeDt,
  );

  return { landedHard, impactG, turretFired };
}

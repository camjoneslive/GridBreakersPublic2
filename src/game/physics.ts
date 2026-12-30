import {
  crossesCheckpointForward,
  getSurfaceAt,
  TRACK,
  TrackData,
  WORLD_PLAY_RADIUS,
} from './track';
import {
  GameMode,
  InputState,
  LapState,
  SurfaceType,
  VehicleState,
} from './types';
import {
  EngineInduction,
  INDUCTION_SPECS,
  stepInductionBoost,
} from './vehicleConfig';

export const VEHICLE_SPECS = {
  mass: 1420, // kg
  length: 4.56,
  width: 1.98,
  wheelBase: 2.68,
  wheelRadius: 0.34,
  collisionRadius: 1.28,
  maxEngineForce: 12600, // N (gives punchy GT acceleration ~3.5s 0-100 km/h)
  maxBrakeForce: 17200, // N
  maxReverseForce: 6200, // N
  maxSpeed: 69.5, // ~250 km/h top speed
  maxReverseSpeed: 16.5, // ~60 km/h
  dragCoeff: 0.42, // aero drag N/(m/s)^2
  rollingResist: 15.0,
  maxSteerAngle: 0.58, // rad (~33 deg) at low speed for agile cornering
  highSpeedSteerFactor: 0.30, // calm, planted high-speed steering authority
  cornerStiffnessFront: 6.9,
  cornerStiffnessRear: 7.3,
  handbrakeRearGrip: 0.23,
  gearRatios: [3.2, 2.15, 1.55, 1.22, 0.99, 0.82],
  gearSpeedThresholds: [0, 12, 21, 31, 43, 56], // m/s upshift points
};

export interface SurfacePhysics {
  grip: number;
  drag: number;
  rumble: number;
}

export const SURFACE_PROPS: Record<SurfaceType, SurfacePhysics> = {
  [SurfaceType.Asphalt]: { grip: 1.0, drag: 1.0, rumble: 0 },
  [SurfaceType.Skidpad]: { grip: 0.92, drag: 1.0, rumble: 0 },
  [SurfaceType.Curb]: { grip: 0.86, drag: 1.15, rumble: 0.65 },
  [SurfaceType.Gravel]: { grip: 0.68, drag: 2.1, rumble: 0.72 },
  [SurfaceType.Grass]: { grip: 0.56, drag: 3.1, rumble: 0.45 },
  [SurfaceType.Sand]: { grip: 0.62, drag: 2.35, rumble: 0.42 },
  [SurfaceType.Mud]: { grip: 0.50, drag: 2.85, rumble: 0.58 },
  [SurfaceType.Snow]: { grip: 0.58, drag: 1.95, rumble: 0.25 },
  [SurfaceType.Ice]: { grip: 0.36, drag: 0.92, rumble: 0.12 },
  [SurfaceType.Plastic]: { grip: 1.06, drag: 0.92, rumble: 0.08 },
};

export function createVehicleState(track: TrackData = TRACK): VehicleState {
  return {
    x: track.spawn.x,
    z: track.spawn.z,
    y: 0,
    vx: 0,
    vz: 0,
    vy: 0,
    heading: track.spawn.heading,
    visualPitch: 0,
    visualRoll: 0,
    angularVel: 0,
    speed: 0,
    speedAbs: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    gear: 1,
    rpm: 1100,
    boostBar: 0,
    throttleApplied: 0,
    brakeApplied: 0,
    isBraking: false,
    isReversing: false,
    isDrifting: false,
    isAirborne: false,
    slipRatio: 0,
    surface: SurfaceType.Asphalt,
    pitch: 0,
    roll: 0,
    heave: 0,
    pitchVel: 0,
    rollVel: 0,
    heaveVel: 0,
    wheelCompression: [0, 0, 0, 0],
    impactIntensity: 0,
    shiftDir: 0,
    shiftTimer: 0,
    prevX: track.spawn.x,
    prevZ: track.spawn.z,
    zone: 'circuit',
    rideHeightOffset: 0,
    terrainVisualBlend: 0,
  };
}

export function createLapState(
  mode: GameMode,
  bestLap: number | null,
  totalLaps = 3,
): LapState {
  return {
    currentLap: 1,
    totalLaps,
    nextCheckpoint: 1,
    checkpointsPassed: 0,
    countdown: mode === GameMode.TimeTrial ? 3.0 : 0,
    raceStarted: mode !== GameMode.TimeTrial,
    lapTimer: 0,
    totalTime: 0,
    lapTimes: [],
    bestLap,
    isNewBest: false,
    finished: false,
    wrongWay: false,
    lastCheckpointFlash: 0,
    lastLapFlash: 0,
    lastLapTime: null,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Computes engine torque multiplier across normalized RPM [0..1]
 * giving realistic low-end pull, strong midrange, and tapering top-end.
 */
export function engineTorqueCurve(rpmRatio: number): number {
  const r = clamp(rpmRatio, 0, 1);
  const bell = 1.0 - Math.pow((r - 0.66) * 1.45, 2) * 0.42;
  return clamp(bell, 0.56, 1.08);
}

/**
 * Updates automatic 6-speed gearbox & engine RPM.
 */
export function computeTransmission(
  forwardSpeed: number,
  isReversing: boolean,
  throttle: number,
  prevGear: number,
  maxSpeed: number = VEHICLE_SPECS.maxSpeed,
): { gear: number; rpm: number } {
  const absSpd = Math.abs(forwardSpeed);
  if (isReversing || forwardSpeed < -1.0) {
    const revRatio = clamp(absSpd / VEHICLE_SPECS.maxReverseSpeed, 0, 1);
    return {
      gear: -1,
      rpm: clamp(1200 + revRatio * 5600 + throttle * 600, 1000, 7800),
    };
  }
  if (absSpd < 0.8 && throttle < 0.05) {
    return { gear: 1, rpm: 1050 };
  }

  let gear = 1;
  const thresholds = VEHICLE_SPECS.gearSpeedThresholds;
  for (let g = 1; g <= 6; g++) {
    const upThreshold = thresholds[g - 1];
    const hysteresis = g <= prevGear ? -2.2 : 0.6;
    if (absSpd >= upThreshold + hysteresis) {
      gear = g;
    }
  }
  const gearMin = thresholds[gear - 1];
  const gearMax = gear < 6 ? thresholds[gear] + 3.5 : maxSpeed;
  const ratio = clamp((absSpd - gearMin) / Math.max(gearMax - gearMin, 8), 0, 1);
  const rpm = clamp(
    2400 + ratio * 5250 + (gear === 1 ? throttle * 850 : throttle * 350),
    1050,
    8100,
  );
  return { gear, rpm };
}

export interface PhysicsOverrides {
  induction?: EngineInduction;
  surfaceOverride?: SurfacePhysics;
  surfaceTypeOverride?: SurfaceType;
  skipCircuitCollisions?: boolean;
  externalForceBoost?: number; // extra forward thrust multiplier (e.g. Stunt boost pads)
  maxSpeedOverride?: number;
}

export function stepVehiclePhysics(
  state: VehicleState,
  input: InputState,
  dt: number,
  holdLaunch: boolean,
  track: TrackData = TRACK,
  overrides?: PhysicsOverrides,
): void {
  const safeDt = clamp(dt, 0.001, 0.05);
  const induction: EngineInduction = overrides?.induction ?? 'na';
  const indSpec = INDUCTION_SPECS[induction];
  const maxSpeedNow = (overrides?.maxSpeedOverride ?? VEHICLE_SPECS.maxSpeed) + indSpec.maxSpeedBonus;

  state.prevX = state.x;
  state.prevZ = state.z;
  state.impactIntensity = 0;

  if (state.shiftTimer > 0) {
    state.shiftTimer = Math.max(0, state.shiftTimer - safeDt);
    if (state.shiftTimer === 0) state.shiftDir = 0;
  }

  // Smooth progressive pedal response so analog throttle/brake feel weighty and connected
  const throttleTarget = clamp(input.throttle, 0, 1);
  const brakeTarget = clamp(input.brake, 0, 1);
  const throttleRate = throttleTarget > state.throttleApplied ? 11.0 : 12.5;
  state.throttleApplied = lerp(state.throttleApplied, throttleTarget, 1 - Math.exp(-throttleRate * safeDt));
  state.brakeApplied = lerp(state.brakeApplied, brakeTarget, 1 - Math.exp(-13.5 * safeDt));

  // Query surface beneath vehicle (or blended SHIFT / STUNT override)
  let surf: SurfacePhysics;
  if (overrides?.surfaceOverride) {
    surf = overrides.surfaceOverride;
    state.surface = overrides.surfaceTypeOverride ?? SurfaceType.Asphalt;
    state.zone = 'circuit';
  } else {
    const surfaceInfo = getSurfaceAt(state.x, state.z, track);
    state.surface = surfaceInfo.surface;
    state.zone = surfaceInfo.zone;
    surf = SURFACE_PROPS[state.surface];
  }

  // Real induction boost step (NA=0, Turbo=exhaust spool lag, Supercharger=RPM coupled)
  const rpmRatioNow = clamp((state.rpm - 1050) / 7050, 0, 1);
  state.boostBar = stepInductionBoost(
    state.boostBar,
    rpmRatioNow,
    state.throttleApplied,
    induction,
    safeDt,
  );
  const boostNorm = indSpec.maxBoostBar > 0 ? clamp(state.boostBar / indSpec.maxBoostBar, 0, 1) : 0;
  const inductionForceMult = 1 - indSpec.parasiticLoss + boostNorm * indSpec.powerGainAtFullBoost;

  const fwdX = Math.cos(state.heading);
  const fwdZ = Math.sin(state.heading);
  const rightX = -fwdZ;
  const rightZ = fwdX;

  let vLong = state.vx * fwdX + state.vz * fwdZ;
  let vLat = state.vx * rightX + state.vz * rightZ;

  // Smooth speed-sensitive steering angle
  const speedNorm = clamp(Math.abs(vLong) / 56, 0, 1);
  const speedEase = speedNorm * speedNorm * (3 - 2 * speedNorm);
  const maxSteerNow =
    VEHICLE_SPECS.maxSteerAngle *
    (1 - speedEase * (1 - VEHICLE_SPECS.highSpeedSteerFactor));
  const steerTarget = clamp(input.steer, -1, 1) * maxSteerNow;
  const reversingSteerDir =
    Math.sign(steerTarget) !== 0 &&
    Math.sign(state.steerAngle) !== 0 &&
    Math.sign(steerTarget) !== Math.sign(state.steerAngle);
  const steerResponse =
    reversingSteerDir
      ? 14.5
      : Math.abs(steerTarget) > Math.abs(state.steerAngle)
        ? 10.5
        : 13.8;
  state.steerAngle = lerp(state.steerAngle, steerTarget, 1 - Math.exp(-steerResponse * safeDt));

  if (holdLaunch) {
    state.vx = 0;
    state.vz = 0;
    state.angularVel = 0;
    state.speed = 0;
    state.speedAbs = 0;
    state.lateralSpeed = 0;
    state.isDrifting = false;
    state.isBraking = false;
    state.isReversing = false;
    state.slipRatio = 0;
    state.gear = 1;
    state.rpm = lerp(state.rpm, 1100 + state.throttleApplied * 5400, 1 - Math.exp(-8 * safeDt));
    const targetPitch = -state.throttleApplied * 0.015;
    state.pitch = lerp(state.pitch, targetPitch, 1 - Math.exp(-8 * safeDt));
    return;
  }

  let driveForce = 0;
  let brakeActive = false;
  let reversing = false;

  if (state.brakeApplied > 0.06) {
    if (vLong > 1.2) {
      driveForce = -VEHICLE_SPECS.maxBrakeForce * state.brakeApplied * Math.max(0.72, surf.grip);
      brakeActive = true;
    } else if (state.throttleApplied < 0.1) {
      driveForce = -VEHICLE_SPECS.maxReverseForce * state.brakeApplied;
      reversing = true;
      brakeActive = vLong > 0.15;
    } else {
      brakeActive = true;
    }
  }

  if (state.throttleApplied > 0.02 && !reversing) {
    if (vLong < -1.0) {
      driveForce += VEHICLE_SPECS.maxBrakeForce * state.throttleApplied * 0.9;
      brakeActive = true;
    } else {
      const torqueMult = engineTorqueCurve(rpmRatioNow);
      const gearBoost =
        state.gear === 1 ? 1.15 : state.gear === 2 ? 1.0 : state.gear === 3 ? 0.86 : 0.7;
      const capStart = maxSpeedNow * 0.76;
      const speedCapFactor = clamp(1 - Math.max(0, vLong - capStart) / Math.max(12, maxSpeedNow * 0.30), 0.08, 1);
      driveForce +=
        VEHICLE_SPECS.maxEngineForce *
        inductionForceMult *
        state.throttleApplied *
        torqueMult *
        gearBoost *
        speedCapFactor *
        (0.55 + 0.45 * surf.grip);
    }
  }

  if (overrides?.externalForceBoost && overrides.externalForceBoost > 0) {
    driveForce += VEHICLE_SPECS.maxEngineForce * overrides.externalForceBoost;
  }

  if (input.handbrake) {
    brakeActive = true;
    if (Math.abs(vLong) > 0.8) {
      driveForce -= Math.sign(vLong) * VEHICLE_SPECS.maxBrakeForce * 0.36;
    }
  }

  const aeroDrag = -vLong * Math.abs(vLong) * VEHICLE_SPECS.dragCoeff;
  const rolling = -vLong * VEHICLE_SPECS.rollingResist * surf.drag;
  const netLongForce = driveForce + aeroDrag + rolling;
  const longAccel = netLongForce / VEHICLE_SPECS.mass;

  vLong += longAccel * safeDt;
  vLong = clamp(vLong, -VEHICLE_SPECS.maxReverseSpeed, maxSpeedNow);

  if (
    Math.abs(vLong) < 0.22 &&
    state.throttleApplied < 0.05 &&
    state.brakeApplied < 0.05 &&
    !(overrides?.externalForceBoost && overrides.externalForceBoost > 0)
  ) {
    vLong = 0;
  }

  const weightShiftLong = clamp(longAccel / 14, -0.35, 0.35);
  const frontGripMult = surf.grip * clamp(1 - weightShiftLong * 0.28, 0.65, 1.3);
  const rearGripMult =
    surf.grip *
    clamp(1 + weightShiftLong * 0.22, 0.62, 1.28) *
    (input.handbrake ? VEHICLE_SPECS.handbrakeRearGrip : 1.0);

  const speedForTurn = Math.min(Math.abs(vLong), 40);
  const dirSign = vLong >= -0.05 ? 1 : -1;
  const lowSpeedBlend = clamp(Math.abs(vLong) / 4.2, 0, 1);

  const idealYawRate =
    (Math.tan(state.steerAngle) / VEHICLE_SPECS.wheelBase) * speedForTurn * dirSign;

  const driftKick = input.handbrake && Math.abs(vLong) > 6.5 ? state.steerAngle * 2.2 : 0;
  const oversteerAssist =
    Math.abs(vLong) > 14 && Math.abs(vLat) > 1.8
      ? clamp(-vLat * (input.handbrake ? 0.015 : 0.028), -0.42, 0.42)
      : 0;

  const targetYawRate = (idealYawRate * (0.74 + 0.26 * frontGripMult) + driftKick + oversteerAssist) * lowSpeedBlend;
  const yawResponsiveness = input.handbrake ? 5.6 : lerp(7.4, 9.8, clamp(frontGripMult, 0.4, 1.1));
  state.angularVel = lerp(
    state.angularVel,
    targetYawRate,
    1 - Math.exp(-yawResponsiveness * safeDt),
  );

  state.heading += state.angularVel * safeDt;

  const newFwdX = Math.cos(state.heading);
  const newFwdZ = Math.sin(state.heading);
  const newRightX = -newFwdZ;
  const newRightZ = newFwdX;

  const prevWorldVx = vLong * fwdX + vLat * rightX;
  const prevWorldVz = vLong * fwdZ + vLat * rightZ;
  let newVLong = prevWorldVx * newFwdX + prevWorldVz * newFwdZ;
  let newVLat = prevWorldVx * newRightX + prevWorldVz * newRightZ;

  const effectiveLatGrip = (VEHICLE_SPECS.cornerStiffnessRear * rearGripMult + VEHICLE_SPECS.cornerStiffnessFront * frontGripMult) * 0.5;
  const latDecayRate = input.handbrake ? 1.55 * surf.grip : effectiveLatGrip;
  newVLat *= Math.exp(-latDecayRate * safeDt);

  if (Math.abs(newVLat) > 2.5) {
    newVLong *= clamp(1 - Math.abs(newVLat) * 0.0085 * safeDt, 0.96, 1.0);
  }

  if (Math.abs(newVLong) < 0.8 && Math.abs(newVLat) < 0.4) {
    newVLat = 0;
  }

  state.vx = newVLong * newFwdX + newVLat * newRightX;
  state.vz = newVLong * newFwdZ + newVLat * newRightZ;
  state.x += state.vx * safeDt;
  state.z += state.vz * safeDt;

  if (!overrides?.skipCircuitCollisions) {
    const impact = resolveCollisions(state, track);
    if (impact > 0) {
      state.impactIntensity = Math.min(1, impact);
      newVLong = state.vx * newFwdX + state.vz * newFwdZ;
      newVLat = state.vx * newRightX + state.vz * newRightZ;
    }
  }

  state.speed = newVLong;
  state.lateralSpeed = newVLat;
  state.speedAbs = Math.hypot(state.vx, state.vz);
  state.isBraking = brakeActive;
  state.isReversing = reversing;

  const absLat = Math.abs(newVLat);
  const absSpd = state.speedAbs;
  const driftMetric = absSpd > 5.5 ? clamp((absLat - 1.6) / 6.2, 0, 1) : 0;
  const hbSmoke = input.handbrake && absSpd > 4.5 ? 0.82 : 0;
  const offroadDust =
    (state.surface === SurfaceType.Gravel ||
      state.surface === SurfaceType.Grass ||
      state.surface === SurfaceType.Sand ||
      state.surface === SurfaceType.Mud ||
      state.surface === SurfaceType.Snow) &&
    absSpd > 5.0
      ? clamp(absSpd / 28, 0.2, 0.78)
      : 0;
  state.slipRatio = clamp(Math.max(driftMetric, hbSmoke, offroadDust), 0, 1);
  state.isDrifting = absSpd > 6.5 && (absLat > 2.3 || (input.handbrake && Math.abs(state.angularVel) > 0.35));

  state.wheelSpin += (newVLong / VEHICLE_SPECS.wheelRadius) * safeDt;

  const prevGear = state.gear;
  const trans = computeTransmission(newVLong, reversing, state.throttleApplied, state.gear, maxSpeedNow);
  if (trans.gear !== prevGear && prevGear > 0 && trans.gear > 0 && absSpd > 3.5) {
    state.shiftDir = trans.gear > prevGear ? 1 : -1;
    state.shiftTimer = trans.gear > prevGear ? 0.14 : 0.18;
  }
  state.gear = trans.gear;
  const rpmLambda = state.shiftTimer > 0 && state.shiftDir === 1 ? 16 : 11.5;
  state.rpm = lerp(state.rpm, trans.rpm, 1 - Math.exp(-rpmLambda * safeDt));

  const latAccel = clamp(newVLong * state.angularVel, -24, 24);
  const pitchTarget = clamp(-longAccel * 0.0044, -0.055, 0.052);
  const rollTarget = clamp(latAccel * 0.0036, -0.068, 0.068);
  const rumbleAmp = surf.rumble > 0 && absSpd > 2 ? Math.sin(state.wheelSpin * 2.7) * 0.028 * surf.rumble * clamp(absSpd / 18, 0, 1) : 0;
  const heaveTarget = rumbleAmp - (state.impactIntensity > 0.2 ? 0.05 : 0);

  const springK = 92;
  const springD = 12.5;
  state.pitchVel += ((pitchTarget - state.pitch) * springK - state.pitchVel * springD) * safeDt;
  state.pitch += state.pitchVel * safeDt;
  state.rollVel += ((rollTarget - state.roll) * springK - state.rollVel * springD) * safeDt;
  state.roll += state.rollVel * safeDt;
  state.heaveVel += ((heaveTarget - state.heave) * 120 - state.heaveVel * 14) * safeDt;
  state.heave += state.heaveVel * safeDt;

  const pOff = state.pitch * 0.65;
  const rOff = state.roll * 0.55;
  state.wheelCompression[0] = clamp(state.heave - pOff - rOff, -0.09, 0.09);
  state.wheelCompression[1] = clamp(state.heave - pOff + rOff, -0.09, 0.09);
  state.wheelCompression[2] = clamp(state.heave + pOff - rOff, -0.09, 0.09);
  state.wheelCompression[3] = clamp(state.heave + pOff + rOff, -0.09, 0.09);
}

export function resolveCollisions(state: VehicleState, track: TrackData = TRACK): number {
  const r = VEHICLE_SPECS.collisionRadius;
  let maxImpact = 0;

  for (let i = 0; i < track.barriers.length; i++) {
    const seg = track.barriers[i];
    const abx = seg.bx - seg.ax;
    const abz = seg.bz - seg.az;
    const abLenSq = abx * abx + abz * abz;
    if (abLenSq < 1e-4) continue;

    const apx = state.x - seg.ax;
    const apz = state.z - seg.az;
    const t = clamp((apx * abx + apz * abz) / abLenSq, 0, 1);
    const closestX = seg.ax + abx * t;
    const closestZ = seg.az + abz * t;

    const dx = state.x - closestX;
    const dz = state.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < r * r) {
      const dist = Math.sqrt(distSq);
      let pushX: number;
      let pushZ: number;
      if (dist > 1e-4) {
        pushX = dx / dist;
        pushZ = dz / dist;
        if (pushX * seg.nx + pushZ * seg.nz < 0) {
          pushX = seg.nx;
          pushZ = seg.nz;
        }
      } else {
        pushX = seg.nx;
        pushZ = seg.nz;
      }

      const overlap = r - dist;
      state.x += pushX * (overlap + 0.02);
      state.z += pushZ * (overlap + 0.02);

      const vn = state.vx * pushX + state.vz * pushZ;
      if (vn < 0) {
        const restitution = seg.kind === 'tirewall' ? 0.36 : 0.22;
        const impulse = -(1 + restitution) * vn;
        state.vx += pushX * impulse;
        state.vz += pushZ * impulse;
        state.vx *= 0.91;
        state.vz *= 0.91;
        state.angularVel *= 0.65;
        maxImpact = Math.max(maxImpact, clamp(Math.abs(vn) / 22, 0.12, 1.0));
      }
    }
  }

  const cx = 0;
  const cz = -35;
  const wdx = state.x - cx;
  const wdz = state.z - cz;
  const wDist = Math.hypot(wdx, wdz);
  if (wDist > WORLD_PLAY_RADIUS) {
    const nx = -wdx / wDist;
    const nz = -wdz / wDist;
    state.x = cx - nx * WORLD_PLAY_RADIUS;
    state.z = cz - nz * WORLD_PLAY_RADIUS;
    const vn = state.vx * nx + state.vz * nz;
    if (vn < 0) {
      state.vx += nx * (-1.25 * vn);
      state.vz += nz * (-1.25 * vn);
      maxImpact = Math.max(maxImpact, clamp(Math.abs(vn) / 20, 0.1, 0.9));
    }
  }

  return maxImpact;
}

export interface LapEvents {
  countdownTick: number | null;
  checkpointPassed: boolean;
  lapCompleted: boolean;
  raceFinished: boolean;
}

export function stepLapLogic(
  lap: LapState,
  vehicle: VehicleState,
  mode: GameMode,
  dt: number,
  track: TrackData = TRACK,
): LapEvents {
  const events: LapEvents = {
    countdownTick: null,
    checkpointPassed: false,
    lapCompleted: false,
    raceFinished: false,
  };

  lap.lastCheckpointFlash = Math.max(0, lap.lastCheckpointFlash - dt);
  lap.lastLapFlash = Math.max(0, lap.lastLapFlash - dt);

  if (mode !== GameMode.TimeTrial || lap.finished) {
    lap.wrongWay = false;
    return events;
  }

  if (lap.countdown > 0) {
    const prevCeil = Math.ceil(lap.countdown);
    lap.countdown = Math.max(0, lap.countdown - dt);
    const nextCeil = Math.ceil(lap.countdown);
    if (nextCeil < prevCeil) {
      events.countdownTick = nextCeil;
    }
    if (lap.countdown === 0) {
      lap.raceStarted = true;
      events.countdownTick = 0;
    }
    return events;
  }

  lap.lapTimer += dt;
  lap.totalTime += dt;

  if (vehicle.zone === 'circuit' && vehicle.speedAbs > 4.5) {
    const surf = getSurfaceAt(vehicle.x, vehicle.z, track);
    const dot =
      Math.cos(vehicle.heading) * surf.closest.point.tx +
      Math.sin(vehicle.heading) * surf.closest.point.tz;
    lap.wrongWay = dot < -0.45;
  } else {
    lap.wrongWay = false;
  }

  const targetCp = track.checkpoints[lap.nextCheckpoint];
  if (
    targetCp &&
    crossesCheckpointForward(vehicle.prevX, vehicle.prevZ, vehicle.x, vehicle.z, targetCp)
  ) {
    if (lap.nextCheckpoint === 0) {
      const finishedLapTime = lap.lapTimer;
      lap.lapTimes.push(finishedLapTime);
      lap.lastLapTime = finishedLapTime;
      lap.lastLapFlash = 2.4;
      lap.lapTimer = 0;
      lap.checkpointsPassed = 0;
      lap.nextCheckpoint = 1;
      events.lapCompleted = true;

      if (lap.bestLap === null || finishedLapTime < lap.bestLap) {
        lap.bestLap = finishedLapTime;
        lap.isNewBest = true;
      }

      if (lap.currentLap >= lap.totalLaps) {
        lap.finished = true;
        events.raceFinished = true;
      } else {
        lap.currentLap += 1;
      }
    } else {
      lap.checkpointsPassed += 1;
      lap.nextCheckpoint = (lap.nextCheckpoint + 1) % track.checkpoints.length;
      lap.lastCheckpointFlash = 1.4;
      events.checkpointPassed = true;
    }
  }

  return events;
}

import { clampToConnectedWorldBounds, sampleConnectedWorldTerrain } from './connectedWorldCore';

export interface DirtBikeInput {
  throttle: number; // 0..1 progressive
  brake: number; // 0..1 progressive
  steer: number; // -1 (left) .. +1 (right)
  lean: number; // -1 (lean left) .. +1 (lean right)
  riderWeight?: number; // -1 (shift back / wheelie) .. +1 (tuck forward)
  manualShift?: -1 | 0 | 1;
  parked?: boolean;
}

export interface DirtBikeState {
  id: string;
  owner: 'cam' | 'marcus';
  label: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number; // radians; 0 = +X, +PI/2 = +Z
  speed: number; // signed forward speed m/s
  speedAbs: number;
  steerAngle: number; // front fork angle (rad)
  leanAngle: number; // chassis roll (rad, +right lean)
  leanVel: number;
  pitch: number; // chassis dive/squat/wheelie (rad, +nose up)
  pitchVel: number;
  riderWeight: number; // smoothed -1 back .. +1 forward
  wheelieAngle: number; // extra front-wheel lift when pulling back under power
  frontSuspension: number; // compression 0..1
  rearSuspension: number; // compression 0..1
  wheelSpin: number; // cumulative rad
  grounded: boolean;
  airborneTime: number;
  fallen: boolean;
  recoveryTimer: number;
  surfaceLabel: string;
  inWater: boolean;
  // High-performance 6-speed motocross drivetrain state
  gear: number; // 1..6
  rpm: number; // 1150..11800 RPM
  maxRpm: number;
  throttleApplied: number;
  engineBraking: boolean;
  shiftTimer: number;
  shiftDir: -1 | 0 | 1;
  manualMode: boolean;
  slipRatio: number;
  braking: boolean;
  parked: boolean;
  controller: 'none' | 'player' | 'ai';
}

// 6-speed close-ratio 450/650cc rally-motocross gearing (top speed ~46 m/s = ~166 km/h!)
export const BIKE_GEAR_TOP_MS: readonly number[] = [0, 11.5, 19.0, 26.8, 34.2, 40.5, 46.5];
export const BIKE_IDLE_RPM = 1250;
export const BIKE_MAX_RPM = 11500;
export const BIKE_SHIFT_UP_RPM = 10200;
export const BIKE_SHIFT_DOWN_RPM = 4300;

export function createDirtBike(
  id: string,
  owner: 'cam' | 'marcus',
  x: number,
  z: number,
  heading = -Math.PI * 0.5,
): DirtBikeState {
  const terr = sampleConnectedWorldTerrain(x, z);
  return {
    id,
    owner,
    label: owner === 'cam' ? 'Dirt Bike 450R' : "Marcus's 450R",
    x,
    y: terr.y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading,
    speed: 0,
    speedAbs: 0,
    steerAngle: 0,
    leanAngle: 0,
    leanVel: 0,
    pitch: 0,
    pitchVel: 0,
    riderWeight: 0,
    wheelieAngle: 0,
    frontSuspension: 0.22,
    rearSuspension: 0.22,
    wheelSpin: 0,
    grounded: true,
    airborneTime: 0,
    fallen: false,
    recoveryTimer: 0,
    surfaceLabel: terr.spec.label,
    inWater: terr.inWater,
    gear: 1,
    rpm: BIKE_IDLE_RPM,
    maxRpm: BIKE_MAX_RPM,
    throttleApplied: 0,
    engineBraking: false,
    shiftTimer: 0,
    shiftDir: 0,
    manualMode: false,
    slipRatio: 0,
    braking: false,
    parked: true,
    controller: 'none',
  };
}

export function resetDirtBike(
  bike: DirtBikeState,
  x: number,
  z: number,
  heading = -Math.PI * 0.5,
): void {
  const terr = sampleConnectedWorldTerrain(x, z);
  bike.x = x;
  bike.y = terr.y;
  bike.z = z;
  bike.vx = 0;
  bike.vy = 0;
  bike.vz = 0;
  bike.heading = heading;
  bike.speed = 0;
  bike.speedAbs = 0;
  bike.steerAngle = 0;
  bike.leanAngle = 0;
  bike.leanVel = 0;
  bike.pitch = 0;
  bike.pitchVel = 0;
  bike.riderWeight = 0;
  bike.wheelieAngle = 0;
  bike.frontSuspension = 0.22;
  bike.rearSuspension = 0.22;
  bike.wheelSpin = 0;
  bike.grounded = true;
  bike.airborneTime = 0;
  bike.fallen = false;
  bike.recoveryTimer = 0;
  bike.surfaceLabel = terr.spec.label;
  bike.inWater = terr.inWater;
  bike.gear = 1;
  bike.rpm = BIKE_IDLE_RPM;
  bike.throttleApplied = 0;
  bike.engineBraking = false;
  bike.shiftTimer = 0;
  bike.shiftDir = 0;
  bike.slipRatio = 0;
  bike.braking = false;
  bike.parked = true;
  bike.controller = 'none';
}

/**
 * High-performance 6-speed two-wheel motocross physics step:
 * - Realistic 6-speed close-ratio transmission with auto or manual shifts, RPM drop/rise & clutch cut
 * - Strong horsepower/torque curve, engine braking on throttle release, controlled wheelie lift
 * - Independent telescoping front fork & rear swingarm suspension synced with connected world terrain
 * - Unified lean + steering + rider forward/back body weight transfer
 */
export function stepDirtBikePhysics(
  bike: DirtBikeState,
  input: DirtBikeInput,
  dt: number,
): { landedHard: boolean; tippedOver: boolean; shifted: -1 | 0 | 1 } {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  let landedHard = false;
  let tippedOver = false;
  let shifted: -1 | 0 | 1 = 0;

  const clampIn = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const throttle = clampIn(input.throttle, 0, 1);
  const brake = clampIn(input.brake, 0, 1);
  const steerIn = clampIn(input.steer, -1, 1);
  const leanIn = clampIn(input.lean, -1, 1);
  const weightTarget = clampIn(input.riderWeight ?? 0, -1, 1);

  bike.throttleApplied = throttle;
  bike.shiftTimer = Math.max(0, bike.shiftTimer - safeDt);
  if (bike.shiftTimer === 0) bike.shiftDir = 0;
  bike.riderWeight += (weightTarget - bike.riderWeight) * Math.min(1, safeDt * 11);

  const terr = sampleConnectedWorldTerrain(bike.x, bike.z);
  bike.surfaceLabel = terr.spec.label;
  bike.inWater = terr.inWater;

  // Explicit parked hold state: unoccupied motorcycles NEVER accelerate, reverse, lean, or spin wheels!
  const isParkedHold = Boolean(input.parked) || (bike.parked && throttle <= 0.001 && brake <= 0.001 && Math.abs(steerIn) <= 0.001);
  if (isParkedHold) {
    bike.throttleApplied = 0;
    bike.engineBraking = false;
    bike.braking = false;
    bike.steerAngle *= Math.pow(0.08, safeDt);
    bike.leanAngle *= Math.pow(0.08, safeDt);
    bike.leanVel = 0;
    bike.pitch *= Math.pow(0.12, safeDt);
    bike.pitchVel = 0;
    bike.wheelieAngle *= Math.pow(0.1, safeDt);
    bike.slipRatio = 0;
    bike.rpm += (BIKE_IDLE_RPM - bike.rpm) * Math.min(1, safeDt * 10);
    if (bike.grounded) {
      bike.vx *= Math.pow(0.04, safeDt);
      bike.vz *= Math.pow(0.04, safeDt);
      if (Math.hypot(bike.vx, bike.vz) < 0.04) {
        bike.vx = 0;
        bike.vz = 0;
        bike.speed = 0;
        bike.speedAbs = 0;
      } else {
        const cH = Math.cos(bike.heading);
        const sH = Math.sin(bike.heading);
        bike.speed = bike.vx * cH + bike.vz * sH;
        bike.speedAbs = Math.hypot(bike.vx, bike.vz);
        bike.x += bike.vx * safeDt;
        bike.z += bike.vz * safeDt;
        bike.wheelSpin += (bike.speed / 0.33) * safeDt;
      }
      bike.y = sampleConnectedWorldTerrain(bike.x, bike.z).y;
      bike.vy = 0;
    } else {
      bike.vy -= 17.8 * safeDt;
      bike.y += bike.vy * safeDt;
      if (bike.y <= terr.y) {
        bike.y = terr.y;
        bike.vy = 0;
        bike.grounded = true;
      }
    }
    return { landedHard, tippedOver, shifted };
  }

  // Tipped-over settling & smooth upright recovery
  if (bike.fallen) {
    bike.vx *= Math.pow(0.18, safeDt);
    bike.vz *= Math.pow(0.18, safeDt);
    bike.speed *= Math.pow(0.18, safeDt);
    bike.speedAbs = Math.hypot(bike.vx, bike.vz);
    bike.rpm += (BIKE_IDLE_RPM - bike.rpm) * Math.min(1, safeDt * 8);
    bike.slipRatio = 0;
    bike.braking = false;
    bike.engineBraking = false;
    bike.wheelieAngle *= Math.pow(0.1, safeDt);
    bike.recoveryTimer -= safeDt;
    const sign = bike.leanAngle >= 0 ? 1 : -1;
    bike.leanAngle += (sign * 1.18 - bike.leanAngle) * Math.min(1, safeDt * 7);
    if (bike.recoveryTimer <= 0) {
      bike.fallen = false;
      bike.leanAngle *= 0.25;
      bike.leanVel = 0;
    }
    return { landedHard, tippedOver, shifted };
  }

  const cosH = Math.cos(bike.heading);
  const sinH = Math.sin(bike.heading);

  let fwdSpeed = bike.vx * cosH + bike.vz * sinH;
  let latSpeed = -bike.vx * sinH + bike.vz * cosH;
  const maxSpeed = BIKE_GEAR_TOP_MS[6];
  const maxReverse = -4.2;

  // Handle manual shifts immediately
  if (input.manualShift && bike.shiftTimer <= 0) {
    if (input.manualShift === 1 && bike.gear < 6) {
      bike.gear += 1;
      bike.shiftTimer = 0.14;
      bike.shiftDir = 1;
      shifted = 1;
    } else if (input.manualShift === -1 && bike.gear > 1) {
      bike.gear -= 1;
      bike.shiftTimer = 0.12;
      bike.shiftDir = -1;
      shifted = -1;
    }
  }

  // Compute wheel-linked RPM in current gear (with clutch slip in 1st gear off the line!)
  const gearMinMs = BIKE_GEAR_TOP_MS[bike.gear - 1] * 0.42;
  const gearMaxMs = BIKE_GEAR_TOP_MS[bike.gear];
  const absSpd = Math.abs(fwdSpeed);
  const gearSpan = Math.max(4.5, gearMaxMs - gearMinMs);
  const wheelRpmNorm = clampIn((absSpd - gearMinMs * 0.6) / gearSpan, 0, 1.08);
  const launchClutchRpm = bike.gear === 1 && absSpd < 4.5 ? throttle * 5200 : 0;
  const targetRpm = clampIn(
    Math.max(BIKE_IDLE_RPM + launchClutchRpm, BIKE_IDLE_RPM + wheelRpmNorm * (BIKE_MAX_RPM - BIKE_IDLE_RPM) + throttle * 420),
    BIKE_IDLE_RPM,
    BIKE_MAX_RPM,
  );
  // Crisp RPM drop on upshift, blip on downshift!
  const rpmLerp = bike.shiftTimer > 0 ? 18 : 13;
  bike.rpm += (targetRpm - bike.rpm) * Math.min(1, safeDt * rpmLerp);

  // Automatic shifting when not in manual mode
  if (!bike.manualMode && bike.shiftTimer <= 0 && bike.grounded && fwdSpeed >= -0.2) {
    if (bike.gear < 6 && (bike.rpm >= BIKE_SHIFT_UP_RPM || absSpd > gearMaxMs * 0.96) && throttle > 0.25) {
      bike.gear += 1;
      bike.shiftTimer = 0.14;
      bike.shiftDir = 1;
      shifted = 1;
    } else if (bike.gear > 1 && (bike.rpm <= BIKE_SHIFT_DOWN_RPM || absSpd < BIKE_GEAR_TOP_MS[bike.gear - 1] * 0.58)) {
      bike.gear -= 1;
      bike.shiftTimer = 0.12;
      bike.shiftDir = -1;
      shifted = -1;
    }
  }

  // Speed-sensitive steering geometry & counter-steer lean
  const speedRatio = Math.min(1, absSpd / 28);
  const targetSteerAngle = steerIn * (0.66 - speedRatio * 0.30);
  bike.steerAngle += (targetSteerAngle - bike.steerAngle) * Math.min(1, safeDt * 18);

  const coupledLean = steerIn * (0.34 + speedRatio * 0.38);
  const manualLean = leanIn * 0.68;
  const targetLean = clampIn(coupledLean + manualLean, -0.84, 0.84);
  bike.leanVel += ((targetLean - bike.leanAngle) * 42 - bike.leanVel * 9.5) * safeDt;
  bike.leanAngle = clampIn(bike.leanAngle + bike.leanVel * safeDt, -1.25, 1.25);

  bike.braking = false;
  bike.engineBraking = false;

  if (bike.grounded) {
    const waterDrag = terr.inWater ? 2.15 : 1.0;
    const offroadGripBonus = terr.surface === 'mud' || terr.surface === 'sand' || terr.surface === 'gravel' || terr.surface === 'rock' ? 1.25 : 1.0;
    const grip = Math.max(0.32, terr.spec.grip * offroadGripBonus * (terr.inWater ? 0.72 : 1.0));
    const rollingDrag = (0.11 + terr.spec.drag * 0.14) * waterDrag;

    // Powerful 6-speed torque multiplier (1st pulls hard, 6th cruises effortlessly at ~166 km/h!)
    const gearTorqueMult = [0, 1.52, 1.28, 1.12, 1.00, 0.90, 0.82][bike.gear];
    const rpmNorm = (bike.rpm - BIKE_IDLE_RPM) / (BIKE_MAX_RPM - BIKE_IDLE_RPM);
    // Authentic peak midrange-to-top powerband curve
    const powerBand = 0.62 + 0.56 * Math.sin(clampIn(rpmNorm, 0, 1) * Math.PI * 0.85);
    const shiftCut = bike.shiftTimer > 0 && bike.shiftDir === 1 ? 0.35 : 1.0;

    let longAccel = 0;
    if (throttle > 0.01) {
      longAccel += throttle * 20.5 * gearTorqueMult * powerBand * shiftCut * Math.min(1.18, grip);
    } else if (fwdSpeed > 2.2) {
      // Realistic 4-stroke engine braking proportional to RPM
      longAccel -= (3.2 + rpmNorm * 4.5);
      bike.engineBraking = true;
    }

    if (brake > 0.01) {
      if (fwdSpeed > 0.35) {
        longAccel -= brake * 24.5 * Math.min(1.15, grip);
        bike.braking = true;
      } else if (!bike.parked) {
        longAccel -= brake * 6.5 * grip;
      } else {
        fwdSpeed = 0;
        bike.braking = true;
      }
    }

    fwdSpeed += longAccel * safeDt;
    fwdSpeed -= fwdSpeed * rollingDrag * safeDt;
    fwdSpeed = clampIn(fwdSpeed, maxReverse, maxSpeed);

    const latKill = Math.min(1, (8.8 + grip * 7.6) * safeDt);
    latSpeed *= 1 - latKill;

    const steerTurn = bike.steerAngle * Math.min(1, Math.abs(fwdSpeed) / 1.35) * (fwdSpeed >= 0 ? 1 : -1) * 3.65;
    const leanTurn = bike.leanAngle * (0.52 + speedRatio * 1.65) * (fwdSpeed >= 0 ? 1 : -0.45);
    bike.heading += (steerTurn + leanTurn) * Math.min(1.18, grip) * safeDt;

    // Wheelie lift when rider shifts weight back (-1) under strong acceleration in gears 1..3!
    const wheelieDrive = throttle > 0.55 && bike.gear <= 3 && bike.riderWeight < -0.15 && fwdSpeed > 3 && fwdSpeed < 29;
    const targetWheelie = wheelieDrive ? Math.min(0.46, (-bike.riderWeight) * throttle * 0.48 * gearTorqueMult * 0.68) : 0;
    bike.wheelieAngle += (targetWheelie - bike.wheelieAngle) * Math.min(1, safeDt * 7.5);

    // Slip ratio driven by throttle wheelspin on loose dirt/gravel + hard braking + lean slide
    const latSlip = Math.abs(latSpeed) > 0.35 ? Math.abs(latSpeed) / Math.max(3, Math.hypot(fwdSpeed, latSpeed)) : 0;
    const powerSlip = throttle > 0.72 && terr.spec.grip < 0.85 ? (0.85 - terr.spec.grip) * 0.9 : 0;
    const brakeSlip = bike.braking && absSpd > 2 ? 0.32 * brake : 0;
    bike.slipRatio = clampIn(Math.max(latSlip, powerSlip, brakeSlip), 0, 1);

    // Suspension pitch, dive on brake, squat on throttle, + rider weight transfer
    const targetPitch = clampIn(longAccel * 0.011 + bike.wheelieAngle - bike.riderWeight * 0.06, -0.24, 0.52);
    bike.pitchVel += ((targetPitch - bike.pitch) * 42 - bike.pitchVel * 9.5) * safeDt;
    bike.pitch = clampIn(bike.pitch + bike.pitchVel * safeDt, -0.34, 0.56);

    const bump = terr.spec.rumble * Math.min(1, absSpd / 12) * 0.16 * Math.sin(bike.wheelSpin * 1.85);
    const targetFront = clampIn(0.24 - longAccel * 0.022 + bike.riderWeight * 0.12 + bump - bike.wheelieAngle * 0.4, 0.02, 1);
    const targetRear = clampIn(0.26 + longAccel * 0.024 - bike.riderWeight * 0.10 - bump + bike.wheelieAngle * 0.25, 0.02, 1);
    bike.frontSuspension += (targetFront - bike.frontSuspension) * Math.min(1, safeDt * 15);
    bike.rearSuspension += (targetRear - bike.rearSuspension) * Math.min(1, safeDt * 15);

    if (Math.abs(fwdSpeed) < 2.0 && Math.abs(bike.leanAngle) > 0.62 && Math.abs(leanIn) > 0.78) {
      bike.fallen = true;
      bike.recoveryTimer = 1.6;
      tippedOver = true;
    }
  } else {
    bike.airborneTime += safeDt;
    bike.slipRatio = 0;
    bike.wheelieAngle *= Math.pow(0.25, safeDt);
    // Rider body weight & brake/throttle control motocross mid-air whip pitch!
    const airPitchControl = (brake - throttle * 0.8 + bike.riderWeight * 0.9) * 0.85;
    bike.pitch = clampIn(bike.pitch + airPitchControl * safeDt, -0.52, 0.52);
    bike.frontSuspension += (0.04 - bike.frontSuspension) * Math.min(1, safeDt * 6);
    bike.rearSuspension += (0.04 - bike.rearSuspension) * Math.min(1, safeDt * 6);
  }

  const nCos = Math.cos(bike.heading);
  const nSin = Math.sin(bike.heading);
  bike.vx = nCos * fwdSpeed - nSin * latSpeed;
  bike.vz = nSin * fwdSpeed + nCos * latSpeed;
  bike.speed = fwdSpeed;
  bike.speedAbs = Math.hypot(bike.vx, bike.vz);

  const prevY = bike.y;
  bike.x += bike.vx * safeDt;
  bike.z += bike.vz * safeDt;

  const clamped = clampToConnectedWorldBounds(bike.x, bike.z, 2.0);
  if (clamped.hitWall) {
    bike.x = clamped.x;
    bike.z = clamped.z;
    bike.vx *= -0.3;
    bike.vz *= -0.3;
    bike.speed *= -0.3;
  }

  const nextTerr = sampleConnectedWorldTerrain(bike.x, bike.z);
  if (bike.grounded) {
    const slopeVy = (nextTerr.y - prevY) / safeDt;
    if (nextTerr.y < bike.y - 0.16 && bike.speedAbs > 6.5) {
      bike.grounded = false;
      bike.vy = Math.max(0.8, slopeVy * 0.48 + 2.1);
    } else {
      bike.y = nextTerr.y;
      bike.vy = Math.max(0, slopeVy * 0.35);
    }
  } else {
    bike.vy -= 17.8 * safeDt;
    bike.y += bike.vy * safeDt;
    if (bike.y <= nextTerr.y) {
      const impactVy = -bike.vy;
      bike.y = nextTerr.y;
      bike.vy = 0;
      bike.grounded = true;
      if (impactVy > 2.4) {
        bike.frontSuspension = Math.min(1, bike.frontSuspension + impactVy * 0.12);
        bike.rearSuspension = Math.min(1, bike.rearSuspension + impactVy * 0.14);
        landedHard = true;
      }
      if (impactVy > 6.2 && Math.abs(bike.leanAngle) > 0.66) {
        bike.fallen = true;
        bike.recoveryTimer = 1.45;
        tippedOver = true;
      }
      bike.airborneTime = 0;
    }
  }

  bike.wheelSpin += (bike.speed / 0.33) * safeDt;
  return { landedHard, tippedOver, shifted };
}

export interface VehicleSeatAnchor {
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
  pitch: number;
}

export function getDirtBikeSeatWorld(
  bike: DirtBikeState,
  seat: 'driver' | 'passenger',
): VehicleSeatAnchor {
  const localX = (seat === 'driver' ? -0.14 : -0.66) + (seat === 'driver' ? bike.riderWeight * 0.18 : 0);
  const suspDrop = (bike.frontSuspension + bike.rearSuspension) * 0.08;
  const localY = (seat === 'driver' ? 0.86 : 0.92) - suspDrop + (seat === 'driver' ? Math.max(0, bike.wheelieAngle) * 0.25 : 0);
  const cosH = Math.cos(bike.heading);
  const sinH = Math.sin(bike.heading);
  const latShift = Math.sin(bike.leanAngle) * localY * 0.65;
  const vertY = Math.cos(bike.leanAngle) * localY;
  return {
    x: bike.x + cosH * localX - sinH * latShift,
    y: bike.y + vertY,
    z: bike.z + sinH * localX + cosH * latShift,
    yaw: bike.heading,
    roll: bike.leanAngle * (seat === 'driver' ? 0.92 : 0.86),
    pitch: bike.pitch + (seat === 'driver' ? bike.riderWeight * 0.18 : 0),
  };
}

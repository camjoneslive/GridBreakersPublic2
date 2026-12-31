import { clampToFacilityBounds, sampleFacilityTerrain } from './environmentCore';

export interface DirtBikeInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  lean: number; // -1 (lean left) .. +1 (lean right)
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
  pitch: number; // chassis dive/squat (rad, +nose up)
  pitchVel: number;
  frontSuspension: number; // compression 0..1
  rearSuspension: number; // compression 0..1
  wheelSpin: number; // cumulative rad
  grounded: boolean;
  airborneTime: number;
  fallen: boolean;
  recoveryTimer: number;
  surfaceLabel: string;
  inWater: boolean;
}

export function createDirtBike(
  id: string,
  owner: 'cam' | 'marcus',
  x: number,
  z: number,
  heading = -Math.PI * 0.5,
): DirtBikeState {
  const terr = sampleFacilityTerrain(x, z);
  return {
    id,
    owner,
    label: owner === 'cam' ? 'Dirt Bike' : "Marcus's Bike",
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
    frontSuspension: 0.2,
    rearSuspension: 0.2,
    wheelSpin: 0,
    grounded: true,
    airborneTime: 0,
    fallen: false,
    recoveryTimer: 0,
    surfaceLabel: terr.spec.label,
    inWater: terr.inWater,
  };
}

export function resetDirtBike(
  bike: DirtBikeState,
  x: number,
  z: number,
  heading = -Math.PI * 0.5,
): void {
  const terr = sampleFacilityTerrain(x, z);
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
  bike.frontSuspension = 0.2;
  bike.rearSuspension = 0.2;
  bike.wheelSpin = 0;
  bike.grounded = true;
  bike.airborneTime = 0;
  bike.fallen = false;
  bike.recoveryTimer = 0;
  bike.surfaceLabel = terr.spec.label;
  bike.inWater = terr.inWater;
}

/**
 * Genuine two-wheel dirt bike physics step:
 * - Independent front/rear suspension dive & squat under brake/throttle
 * - Explicit lean input blended with speed-coupled counter-steer turn authority
 * - Terrain-aware grip, drag, water resistance, and ramp jump launch
 * - Low-speed tip-over and smooth automatic upright recovery
 */
export function stepDirtBikePhysics(
  bike: DirtBikeState,
  input: DirtBikeInput,
  dt: number,
): { landedHard: boolean; tippedOver: boolean } {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  let landedHard = false;
  let tippedOver = false;

  const clampIn = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const throttle = clampIn(input.throttle, 0, 1);
  const brake = clampIn(input.brake, 0, 1);
  const steerIn = clampIn(input.steer, -1, 1);
  const leanIn = clampIn(input.lean, -1, 1);

  const terr = sampleFacilityTerrain(bike.x, bike.z);
  bike.surfaceLabel = terr.spec.label;
  bike.inWater = terr.inWater;

  // Tipped-over settling & smooth upright recovery
  if (bike.fallen) {
    bike.vx *= Math.pow(0.18, safeDt);
    bike.vz *= Math.pow(0.18, safeDt);
    bike.speed *= Math.pow(0.18, safeDt);
    bike.speedAbs = Math.hypot(bike.vx, bike.vz);
    bike.recoveryTimer -= safeDt;
    const sign = bike.leanAngle >= 0 ? 1 : -1;
    bike.leanAngle += (sign * 1.18 - bike.leanAngle) * Math.min(1, safeDt * 7);
    if (bike.recoveryTimer <= 0) {
      bike.fallen = false;
      bike.leanAngle *= 0.25;
      bike.leanVel = 0;
    }
    return { landedHard, tippedOver };
  }

  const cosH = Math.cos(bike.heading);
  const sinH = Math.sin(bike.heading);

  // Decompose current velocity into bike-local forward & lateral axes
  let fwdSpeed = bike.vx * cosH + bike.vz * sinH;
  let latSpeed = -bike.vx * sinH + bike.vz * cosH;

  const maxSpeed = 31.0; // ~112 km/h motocross gearing
  const maxReverse = -4.5;

  // Steering geometry: tighter fork lock at low speed, calmer at high speed
  const speedRatio = Math.min(1, Math.abs(fwdSpeed) / 18);
  const targetSteerAngle = steerIn * (0.58 - speedRatio * 0.28);
  bike.steerAngle += (targetSteerAngle - bike.steerAngle) * Math.min(1, safeDt * 14);

  // Explicit lean target combines direct lean control with gentle turn coupling
  const coupledLean = steerIn * (0.28 + speedRatio * 0.34);
  const manualLean = leanIn * 0.74;
  const targetLean = clampIn(coupledLean + manualLean, -0.78, 0.78);
  const leanSpring = 32;
  const leanDamp = 8.5;
  bike.leanVel += ((targetLean - bike.leanAngle) * leanSpring - bike.leanVel * leanDamp) * safeDt;
  bike.leanAngle = clampIn(bike.leanAngle + bike.leanVel * safeDt, -1.25, 1.25);

  if (bike.grounded) {
    const waterDrag = terr.inWater ? 2.4 : 1.0;
    const grip = Math.max(0.28, terr.spec.grip * (terr.inWater ? 0.7 : 1.0));
    const rollingDrag = (0.42 + terr.spec.drag * 0.32) * waterDrag;

    // Engine drive & rear/front braking
    let longAccel = 0;
    if (throttle > 0.01) {
      const torqueCurve = 1.0 - Math.min(0.68, Math.max(0, fwdSpeed) / maxSpeed * 0.68);
      longAccel += throttle * 16.5 * grip * torqueCurve;
    }
    if (brake > 0.01) {
      if (fwdSpeed > 0.6) {
        longAccel -= brake * 19.5 * grip;
      } else {
        longAccel -= brake * 7.2 * grip; // slow push/reverse
      }
    }

    fwdSpeed += longAccel * safeDt;
    fwdSpeed -= fwdSpeed * rollingDrag * safeDt;
    fwdSpeed = clampIn(fwdSpeed, maxReverse, maxSpeed);

    // Lateral tire grip (reduced when leaning aggressively on slick surfaces)
    const latKill = Math.min(1, (8.5 + grip * 7.0) * safeDt);
    latSpeed *= 1 - latKill;

    // Turn rate derives from both fork steering AND lean camber thrust!
    const steerTurn = bike.steerAngle * Math.min(1, Math.abs(fwdSpeed) / 2.2) * (fwdSpeed >= 0 ? 1 : -1) * 3.1;
    const leanTurn = bike.leanAngle * (0.4 + speedRatio * 1.45) * (fwdSpeed >= 0 ? 1 : -0.4);
    bike.heading += (steerTurn + leanTurn) * grip * safeDt;

    // Weight transfer & front/rear suspension pitch (dive on brake, squat on throttle)
    const targetPitch = clampIn(longAccel * 0.011, -0.22, 0.24);
    bike.pitchVel += ((targetPitch - bike.pitch) * 40 - bike.pitchVel * 9) * safeDt;
    bike.pitch = clampIn(bike.pitch + bike.pitchVel * safeDt, -0.32, 0.34);

    const bump = terr.spec.rumble * Math.min(1, Math.abs(fwdSpeed) / 10) * 0.14 * Math.sin(bike.wheelSpin * 1.7);
    const targetFront = clampIn(0.22 - longAccel * 0.022 + bump, 0, 1);
    const targetRear = clampIn(0.24 + longAccel * 0.024 - bump, 0, 1);
    bike.frontSuspension += (targetFront - bike.frontSuspension) * Math.min(1, safeDt * 14);
    bike.rearSuspension += (targetRear - bike.rearSuspension) * Math.min(1, safeDt * 14);

    // Low-speed excessive lean tip-over (real motorcycle balance consequence)
    if (Math.abs(fwdSpeed) < 2.1 && Math.abs(bike.leanAngle) > 0.58 && Math.abs(leanIn) > 0.72) {
      bike.fallen = true;
      bike.recoveryTimer = 1.65;
      tippedOver = true;
    }
  } else {
    bike.airborneTime += safeDt;
    // Slight mid-air pitch control via lean/brake/throttle for motocross whip feel
    bike.pitch = clampIn(bike.pitch + (brake - throttle) * 0.75 * safeDt, -0.45, 0.45);
    bike.frontSuspension += (0.05 - bike.frontSuspension) * Math.min(1, safeDt * 6);
    bike.rearSuspension += (0.05 - bike.rearSuspension) * Math.min(1, safeDt * 6);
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

  // Keep inside facility perimeter walls
  const clamped = clampToFacilityBounds(bike.x, bike.z, 1.35);
  if (clamped.hitWall) {
    bike.x = clamped.x;
    bike.z = clamped.z;
    bike.vx *= -0.3;
    bike.vz *= -0.3;
    bike.speed *= -0.3;
  }

  const nextTerr = sampleFacilityTerrain(bike.x, bike.z);
  if (bike.grounded) {
    // Launch off ramps when riding upward fast enough
    const slopeVy = (nextTerr.y - prevY) / safeDt;
    if (nextTerr.y < bike.y - 0.14 && bike.speedAbs > 5.5) {
      bike.grounded = false;
      bike.vy = Math.max(0.5, slopeVy * 0.45 + 1.8);
    } else {
      bike.y = nextTerr.y;
      bike.vy = Math.max(0, slopeVy * 0.35);
    }
  } else {
    bike.vy -= 17.5 * safeDt;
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
      if (impactVy > 5.5 && Math.abs(bike.leanAngle) > 0.62) {
        bike.fallen = true;
        bike.recoveryTimer = 1.5;
        tippedOver = true;
      }
      bike.airborneTime = 0;
    }
  }

  bike.wheelSpin += (bike.speed / 0.33) * safeDt;
  return { landedHard, tippedOver };
}

export interface VehicleSeatAnchor {
  x: number;
  y: number;
  z: number;
  yaw: number;
  roll: number;
  pitch: number;
}

/**
 * Returns the exact world seat anchor for driver saddle or rear pillion passenger on a dirt bike,
 * rotating cleanly with heading, chassis lean, suspension compression, and pitch.
 */
export function getDirtBikeSeatWorld(
  bike: DirtBikeState,
  seat: 'driver' | 'passenger',
): VehicleSeatAnchor {
  const localX = seat === 'driver' ? -0.14 : -0.66;
  const suspDrop = (bike.frontSuspension + bike.rearSuspension) * 0.08;
  const localY = (seat === 'driver' ? 0.86 : 0.92) - suspDrop;
  const cosH = Math.cos(bike.heading);
  const sinH = Math.sin(bike.heading);
  // Lateral lean shifts rider hip center outward/downward consistently with bike body roll
  const latShift = Math.sin(bike.leanAngle) * localY * 0.65;
  const vertY = Math.cos(bike.leanAngle) * localY;
  return {
    x: bike.x + cosH * localX - sinH * latShift,
    y: bike.y + vertY,
    z: bike.z + sinH * localX + cosH * latShift,
    yaw: bike.heading,
    roll: bike.leanAngle * (seat === 'driver' ? 0.92 : 0.86),
    pitch: bike.pitch,
  };
}


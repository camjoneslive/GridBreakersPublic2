import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLapState,
  createVehicleState,
  stepLapLogic,
  stepVehiclePhysics,
} from './physics';
import {
  crossesCheckpointForward,
  getSurfaceAt,
  groundHeightAt,
  TRACK,
} from './track';
import { GameMode, SurfaceType } from './types';

test('track forms a valid closed loop with 4 ordered checkpoints and flat spawn', () => {
  assert.ok(TRACK.totalLength > 600, 'Circuit should be long enough for racing');
  assert.equal(TRACK.checkpoints.length, 4);
  assert.ok(TRACK.barriers.length > 20, 'Track should include barriers');
  assert.equal(groundHeightAt(TRACK.spawn.x, TRACK.spawn.z), 0);
  const surf = getSurfaceAt(TRACK.spawn.x, TRACK.spawn.z);
  assert.equal(surf.surface, SurfaceType.Asphalt);
  assert.equal(surf.zone, 'circuit');
});

test('open testing plaza / skidpad surface detection works cleanly', () => {
  const plaza = getSurfaceAt(TRACK.skidpadCenter.x, TRACK.skidpadCenter.z);
  assert.equal(plaza.surface, SurfaceType.Skidpad);
  assert.equal(plaza.zone, 'plaza');
  assert.equal(groundHeightAt(TRACK.skidpadCenter.x, TRACK.skidpadCenter.z), 0);
  // Connector apron between main straight and plaza is open drivable pavement
  const apron = getSurfaceAt(12, 24);
  assert.equal(apron.surface, SurfaceType.Skidpad);
});

test('vehicle accelerates smoothly forward and shifts gears up', () => {
  const car = createVehicleState();
  for (let i = 0; i < 240; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false },
      1 / 60,
      false,
    );
  }
  assert.ok(car.speed > 28, `Expected speed > 28 m/s, got ${car.speed.toFixed(2)}`);
  assert.ok(car.gear >= 3, `Expected upshift >= gear 3, got ${car.gear}`);
  assert.ok(car.x > 40, `Expected forward displacement along +X, got ${car.x.toFixed(2)}`);
});

test('vehicle brakes to stop and then reverses cleanly', () => {
  const car = createVehicleState();
  for (let i = 0; i < 90; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false },
      1 / 60,
      false,
    );
  }
  const peakSpeed = car.speed;
  assert.ok(peakSpeed > 12);
  for (let i = 0; i < 180; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 0, brake: 1, steer: 0, handbrake: false },
      1 / 60,
      false,
    );
  }
  assert.ok(car.speed < -2, `Expected reversing speed < -2, got ${car.speed.toFixed(2)}`);
  assert.equal(car.gear, -1);
});

test('steering + handbrake initiates controlled drift with tire slip', () => {
  const car = createVehicleState();
  for (let i = 0; i < 100; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false },
      1 / 60,
      false,
    );
  }
  let maxSlip = 0;
  for (let i = 0; i < 45; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 0.6, brake: 0, steer: 1, handbrake: true },
      1 / 60,
      false,
    );
    maxSlip = Math.max(maxSlip, car.slipRatio);
  }
  assert.ok(maxSlip > 0.5, `Expected noticeable drift slip, got ${maxSlip.toFixed(2)}`);
  assert.ok(Math.abs(car.heading) > 0.25, 'Car should rotate cleanly when handbrake drifting');
});

test('barrier collision prevents escaping and records impact', () => {
  const car = createVehicleState();
  // Aim directly north into the pit lane guardrail on the main straight
  car.x = 0;
  car.z = -10;
  car.heading = -Math.PI / 2;
  car.vx = 0;
  car.vz = -20;

  let sawImpact = false;
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false },
      1 / 60,
      false,
    );
    if (car.impactIntensity > 0) sawImpact = true;
  }
  assert.equal(sawImpact, true, 'Car should register collision impact against barrier');
  assert.ok(car.z > -16, `Car should stay on playable side of barrier, got z=${car.z.toFixed(2)}`);
});

test('time trial countdown, checkpoint progression, and lap completion', () => {
  const car = createVehicleState();
  const lap = createLapState(GameMode.TimeTrial, null, 2);
  assert.equal(lap.raceStarted, false);
  assert.equal(lap.countdown, 3);

  // Advance countdown past GO
  let sawGo = false;
  for (let i = 0; i < 200; i++) {
    const ev = stepLapLogic(lap, car, GameMode.TimeTrial, 1 / 60);
    if (ev.countdownTick === 0) sawGo = true;
  }
  assert.equal(sawGo, true);
  assert.equal(lap.raceStarted, true);

  // Forward crossing helper checks
  const cp1 = TRACK.checkpoints[1];
  assert.equal(
    crossesCheckpointForward(
      cp1.x - cp1.tx * 3,
      cp1.z - cp1.tz * 3,
      cp1.x + cp1.tx * 3,
      cp1.z + cp1.tz * 3,
      cp1,
    ),
    true,
  );
  // Reverse crossing must NOT trigger
  assert.equal(
    crossesCheckpointForward(
      cp1.x + cp1.tx * 3,
      cp1.z + cp1.tz * 3,
      cp1.x - cp1.tx * 3,
      cp1.z - cp1.tz * 3,
      cp1,
    ),
    false,
  );

  // Simulate passing CP1 -> CP2 -> CP3 -> Finish for Lap 1
  for (const idx of [1, 2, 3, 0]) {
    const cp = TRACK.checkpoints[idx];
    car.prevX = cp.x - cp.tx * 4;
    car.prevZ = cp.z - cp.tz * 4;
    car.x = cp.x + cp.tx * 4;
    car.z = cp.z + cp.tz * 4;
    stepLapLogic(lap, car, GameMode.TimeTrial, 1.0);
  }
  assert.equal(lap.currentLap, 2);
  assert.equal(lap.lapTimes.length, 1);
  assert.ok(lap.bestLap !== null);
  assert.equal(lap.finished, false);

  // Lap 2 completes race
  for (const idx of [1, 2, 3, 0]) {
    const cp = TRACK.checkpoints[idx];
    car.prevX = cp.x - cp.tx * 4;
    car.prevZ = cp.z - cp.tz * 4;
    car.x = cp.x + cp.tx * 4;
    car.z = cp.z + cp.tz * 4;
    stepLapLogic(lap, car, GameMode.TimeTrial, 1.0);
  }
  assert.equal(lap.finished, true);
  assert.equal(lap.lapTimes.length, 2);
});

test('steering returns smoothly to neutral when released and resists twitching', () => {
  const car = createVehicleState();
  // Build moderate speed and turn left
  for (let i = 0; i < 60; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 1, brake: 0, steer: -1, handbrake: false },
      1 / 60,
      false,
    );
  }
  assert.ok(car.steerAngle < -0.15, 'Car should actively steer left');
  // Release steering
  for (let i = 0; i < 45; i++) {
    stepVehiclePhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false },
      1 / 60,
      false,
    );
  }
  assert.ok(
    Math.abs(car.steerAngle) < 0.05,
    `Steering should return smoothly near neutral, got ${car.steerAngle.toFixed(3)}`,
  );
});

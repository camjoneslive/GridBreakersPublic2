import assert from 'node:assert/strict';
import test from 'node:test';
import { CinematicController } from './cinematicSystem';
import { interpolateVehicleState } from './interpolation';
import { PerfGovernor } from './perfGovernor';
import { createVehicleState } from './physics';
import { sampleShiftRegion, SHIFT_TOTAL_LENGTH } from './shiftWorld';
import { applyPedalAxisCurve } from './steering';
import { createStuntTracker, STUNT_LOOP_CONFIG, stepStuntSimulation } from './stuntWorld';
import { stepInductionBoost } from './vehicleConfig';

test('interpolateVehicleState interpolates mid-step and wraps heading across +-PI', () => {
  const prev = createVehicleState();
  const curr = createVehicleState();
  const out = createVehicleState();

  prev.x = 10;
  curr.x = 14;
  prev.y = 0;
  curr.y = 2;
  prev.heading = Math.PI - 0.1;
  curr.heading = -Math.PI + 0.1;

  interpolateVehicleState(prev, curr, 0.5, out);
  assert.ok(Math.abs(out.x - 12) < 1e-6);
  assert.ok(Math.abs(out.y - 1) < 1e-6);
  // Heading should cross PI cleanly, not lerp backward through 0
  assert.ok(Math.abs(Math.abs(out.heading) - Math.PI) < 1e-4);
});

test('interpolateVehicleState snaps cleanly on teleport (>16m jump)', () => {
  const prev = createVehicleState();
  const curr = createVehicleState();
  const out = createVehicleState();
  prev.x = 0;
  curr.x = 100;
  interpolateVehicleState(prev, curr, 0.25, out);
  assert.equal(out.x, 100);
});

test('applyPedalAxisCurve enforces center coast deadzone and mutual exclusion', () => {
  const coast = applyPedalAxisCurve(0.02);
  assert.equal(coast.throttle, 0);
  assert.equal(coast.brake, 0);

  const halfGas = applyPedalAxisCurve(0.55);
  assert.ok(halfGas.throttle > 0.2 && halfGas.throttle < 0.8);
  assert.equal(halfGas.brake, 0);

  const fullBrake = applyPedalAxisCurve(-1.0);
  assert.equal(fullBrake.throttle, 0);
  assert.equal(fullBrake.brake, 1);
});

test('stepInductionBoost differentiates NA, Twin-Turbo lag, and Supercharger instant torque', () => {
  const na = stepInductionBoost(0.5, 0.9, 1.0, 'na', 1 / 60);
  assert.equal(na, 0);

  // At low RPM full throttle, supercharger builds boost faster than exhaust-driven twin-turbo
  const turboLow = stepInductionBoost(0, 0.25, 1.0, 'turbo', 0.05);
  const scLow = stepInductionBoost(0, 0.25, 1.0, 'supercharged', 0.05);
  assert.ok(scLow > turboLow, `expected sc (${scLow}) > turbo (${turboLow}) at low RPM`);

  // At high RPM sustained full throttle, twin-turbo reaches higher peak bar than supercharger
  let turboHigh = 0;
  let scHigh = 0;
  for (let i = 0; i < 120; i++) {
    turboHigh = stepInductionBoost(turboHigh, 0.95, 1.0, 'turbo', 1 / 60);
    scHigh = stepInductionBoost(scHigh, 0.95, 1.0, 'supercharged', 1 / 60);
  }
  assert.ok(turboHigh > scHigh, `expected peak turbo (${turboHigh}) > peak sc (${scHigh})`);
});

test('CinematicController smoothly blends, skips cleanly, and restores state', () => {
  const cc = new CinematicController();
  let skipped = false;
  cc.start('transform', 12, 'SHIFT TEST', {
    skippable: true,
    callbacks: { onSkip: () => { skipped = true; } },
  });
  const s1 = cc.step(0.05);
  assert.equal(s1.active, true);
  assert.ok(s1.blend > 0 && s1.blend < 1);
  assert.equal(cc.skip(), true);
  assert.equal(skipped, true);
  assert.equal(cc.isActive(), false);
  assert.equal(cc.getState().blend, 0);
});

test('PerfGovernor stays stable without flickering on single spike', () => {
  const gov = new PerfGovernor();
  gov.reset();
  gov.setEnabled(true);
  // Single frame spike must never lower render scale
  assert.equal(gov.recordFrame(60, 0.05, false), false);
  assert.equal(gov.getRenderScale(), 1.0);
});

test('SHIFT sampleShiftRegion spans all 5 regions and blends smoothly across boundaries', () => {
  const coast = sampleShiftRegion(50);
  const desert = sampleShiftRegion(500);
  const mud = sampleShiftRegion(950);
  const snow = sampleShiftRegion(1350);
  const industrial = sampleShiftRegion(1750);

  assert.equal(coast.region.id, 'coast');
  assert.equal(desert.region.id, 'desert');
  assert.equal(mud.region.id, 'mud');
  assert.equal(snow.region.id, 'snow');
  assert.equal(industrial.region.id, 'industrial');

  // Wrapping past SHIFT_TOTAL_LENGTH lands cleanly back at coast
  const wrapped = sampleShiftRegion(SHIFT_TOTAL_LENGTH + 20);
  assert.equal(wrapped.region.id, 'coast');

  // Blend boundary produces grip strictly between Coast (1.0) and Desert (0.62)
  const edge = sampleShiftRegion(390);
  assert.ok(edge.warningActive);
  assert.ok(edge.surfacePhysics.grip < 1.0 && edge.surfacePhysics.grip > 0.62);
});

test('STUNT WORLDS completes 360 vertical loop and awards PERFECT LOOP score', () => {
  const car = createVehicleState();
  const tracker = createStuntTracker(0);
  car.x = STUNT_LOOP_CONFIG.centerX;
  car.z = STUNT_LOOP_CONFIG.centerZ;
  car.vx = 36;
  car.speedAbs = 36;
  car.isAirborne = false;

  let entered = false;
  let completed = false;
  for (let i = 0; i < 400; i++) {
    const ev = stepStuntSimulation(car, tracker, 1 / 60, 1.0);
    if (ev.enteredLoop) entered = true;
    if (ev.completedLoop) {
      completed = true;
      break;
    }
  }
  assert.equal(entered, true);
  assert.equal(completed, true);
  assert.equal(tracker.loopsCompleted, 1);
  assert.ok(tracker.score >= 1200);
  assert.equal(car.visualPitch, 0);
  assert.equal(car.y, 0);
});

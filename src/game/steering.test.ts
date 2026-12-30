import test from 'node:test';
import assert from 'node:assert/strict';
import { applySteeringCurve, smoothSteeringInput } from './steering';

test('analog steering curve respects small dead zone and enables fine 5% adjustments', () => {
  assert.equal(applySteeringCurve(0, 0.03), 0);
  assert.equal(applySteeringCurve(0.025, 0.03), 0);
  assert.equal(applySteeringCurve(-0.025, 0.03), 0);

  const s5 = applySteeringCurve(0.05, 0.03);
  const s15 = applySteeringCurve(0.15, 0.03);
  const s30 = applySteeringCurve(0.30, 0.03);
  const s50 = applySteeringCurve(0.50, 0.03);
  const s75 = applySteeringCurve(0.75, 0.03);
  const s100 = applySteeringCurve(1.0, 0.03);

  assert.ok(s5 > 0 && s5 < 0.05, `5% input should produce very gentle correction, got ${s5}`);
  assert.ok(s15 > s5 && s15 < 0.12, `15% input should produce light steering, got ${s15}`);
  assert.ok(s30 > s15 && s30 < 0.25, `30% input should produce moderate turn, got ${s30}`);
  assert.ok(s50 > s30 && s50 < 0.45, `50% input should produce strong turn, got ${s50}`);
  assert.ok(s75 > s50 && s75 < 0.78, `75% input should produce aggressive turn, got ${s75}`);
  assert.equal(s100, 1.0, '100% input must hit full steering lock');
  assert.equal(applySteeringCurve(-1.0, 0.03), -1.0, 'Full left input must hit -1.0');
  assert.equal(applySteeringCurve(1.5, 0.03), 1.0, 'Out-of-range inputs clamp to +1.0');
  assert.equal(applySteeringCurve(-0.5, 0.03), -s50, 'Steering curve must be symmetric');
});

test('analog steering smoothing transitions smoothly and returns cleanly to zero', () => {
  let steer = 0;
  for (let i = 0; i < 6; i++) {
    steer = smoothSteeringInput(steer, 0.8, 1 / 60);
  }
  assert.ok(steer > 0.5 && steer < 0.8, `Expected smooth ramp toward 0.8, got ${steer}`);

  for (let i = 0; i < 30; i++) {
    steer = smoothSteeringInput(steer, 0, 1 / 60);
  }
  assert.equal(steer, 0, 'Steering must settle cleanly to exactly 0 when released');
});

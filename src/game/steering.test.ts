import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPedalAxisCurve,
  applySteeringCurve,
  computeTrackPuckOffsetPx,
  normalizeHorizontalTrackAxis,
  normalizeVerticalTrackAxis,
  normalizeVirtualStick2D,
  smoothSteeringInput,
} from './steering';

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

test('vertical throttle/brake slider maps full 0/25/50/75/100% progressive range and full pixel travel', () => {
  const trackTop = 500;
  const trackHeight = 168;
  const puckH = 36;
  const pad = 22;
  const centerY = trackTop + trackHeight * 0.5;
  const usableHalf = (trackHeight - puckH) * 0.5 - pad;

  assert.equal(normalizeVerticalTrackAxis(centerY, trackTop, trackHeight, puckH, pad), 0);
  assert.ok(Math.abs(normalizeVerticalTrackAxis(centerY - usableHalf * 0.25, trackTop, trackHeight, puckH, pad) - 0.25) < 0.001);
  assert.ok(Math.abs(normalizeVerticalTrackAxis(centerY - usableHalf * 0.5, trackTop, trackHeight, puckH, pad) - 0.5) < 0.001);
  assert.ok(Math.abs(normalizeVerticalTrackAxis(centerY - usableHalf * 0.75, trackTop, trackHeight, puckH, pad) - 0.75) < 0.001);
  assert.equal(normalizeVerticalTrackAxis(centerY - usableHalf, trackTop, trackHeight, puckH, pad), 1);
  assert.equal(normalizeVerticalTrackAxis(centerY + usableHalf, trackTop, trackHeight, puckH, pad), -1);
  assert.equal(applyPedalAxisCurve(1.0).throttle, 1.0);
  assert.equal(applyPedalAxisCurve(-1.0).brake, 1.0);
  assert.deepEqual(applyPedalAxisCurve(0.0), { throttle: 0, brake: 0 });
  assert.ok(applyPedalAxisCurve(0.5).throttle > 0.35 && applyPedalAxisCurve(0.5).throttle < 0.65);

  const fullTravelPx = computeTrackPuckOffsetPx(1, trackHeight, puckH, pad);
  assert.ok(fullTravelPx >= 40, `Full slider puck travel must span container height, got ${fullTravelPx}px`);
  assert.equal(computeTrackPuckOffsetPx(0, trackHeight, puckH, pad), 0);
  assert.equal(computeTrackPuckOffsetPx(-1, trackHeight, puckH, pad), -fullTravelPx);
});

test('horizontal steer slider and 2D dirt bike stick preserve full independent axes', () => {
  assert.equal(normalizeHorizontalTrackAxis(100, 0, 200, 44, 12), 0);
  assert.equal(normalizeHorizontalTrackAxis(200, 0, 200, 44, 12), 1);
  assert.equal(normalizeHorizontalTrackAxis(0, 0, 200, 44, 12), -1);

  const leftOnly = normalizeVirtualStick2D(50, 100, 100, 100, 40);
  assert.equal(leftOnly.x, -1);
  assert.equal(leftOnly.y, 0);

  const rightOnly = normalizeVirtualStick2D(150, 100, 100, 100, 40);
  assert.equal(rightOnly.x, 1);
  assert.equal(rightOnly.y, 0);

  const upTuck = normalizeVirtualStick2D(100, 50, 100, 100, 40);
  assert.equal(upTuck.x, 0);
  assert.equal(upTuck.y, 1);

  const downWheelie = normalizeVirtualStick2D(100, 150, 100, 100, 40);
  assert.equal(downWheelie.x, 0);
  assert.equal(downWheelie.y, -1);
});

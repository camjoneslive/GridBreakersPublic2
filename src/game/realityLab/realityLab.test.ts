import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  classifyTrackSegment,
  computeInspectionOrbitCamera,
  createTestTrackLapState,
  getVehicleCatalog,
  projectToRouteMap,
  stepTestTrackLap,
  ULTIMATE_TRACK_WAYPOINTS,
} from './testTrackCore';
import {
  applyCharacterLook,
  createInitialRoster,
  resolveCharacterCollisions,
  stepCharacterPhysics,
  toggleCharacterWeapon,
  triggerCharacterReload,
  triggerRagdoll,
  triggerStumble,
} from './characterCore';
import {
  createDirtBike,
  getDirtBikeSeatWorld,
  resetDirtBike,
  stepDirtBikePhysics,
} from './dirtBikeCore';
import {
  clampToFacilityBounds,
  FACILITY_BOUNDS,
  HIGH_SPEED_STRAIGHT,
  isPointInWater,
  LAB_SURFACES,
  sampleFacilityTerrain,
  SKIDPAD,
  WATER_BASIN,
} from './environmentCore';
import {
  createExperimentRecorder,
  getReplayFrameAt,
  recordExperimentFrame,
  resetExperimentRecorder,
} from './experimentCore';
import {
  createFacilityInteractions,
  findNearestInteraction,
  resetFacilityInteractions,
  stepFacilityInteractions,
} from './interactionCore';
import {
  applyMaterialImpact,
  createDebrisPool,
  createDefaultFacilityPanels,
  MATTER_SPECS,
  resetStructuralPanels,
  stepDebrisPool,
  stepStructuralPanels,
} from './matterCore';
import {
  applyVehicleZoneDamage,
  createVehicleDamageState,
  resolveVehicleCharacterCollisions,
} from './vehicleDamageCore';
import {
  createLabVehicleFleet,
  FLEET_SPAWNS,
  getCarSeatWorld,
  resetLabVehicleFleet,
} from './vehicleFleet';
import {
  createWarhawkState,
  cycleVehicleCameraMode,
  DEFAULT_LAB_TUNING,
  getAllowedCameraModes,
  getCameraModeLabel,
  getWarhawkDoorStandWorld,
  getWarhawkSeatWorld,
  resetWarhawkState,
  stepWarhawkPhysics,
  stepWarhawkTurret,
  WARHAWK_TURRET_CAPACITY,
} from './warhawkCore';
import {
  clampToConnectedWorldBounds,
  getRegionAt,
  getRegionStreamTier,
  isOnConnectingHighway,
  sampleConnectedWorldTerrain,
  WORLD_REGION_LIST,
} from './connectedWorldCore';
import {
  createBodyguardRuntime,
  createCompanionSuv,
  stepBodyguardAi,
} from './bodyguardCore';
import {
  computeUniversalVehicleCamera,
  cycleCameraForClass,
  getAllowedCamerasForClass,
  SHARED_VEHICLE_SPECS,
  stepSpringDamper,
} from './vehicleDynamics';
import {
  advanceFixedStepClock,
  classifyPerformanceTier,
  createFixedStepClock,
  EngineeringHistoryLog,
  SimulationEventBus,
  triggerSlowMoPulse,
  VehicleControllerRegistry,
} from './simulationCore';
import { SurfaceType, VehicleState } from '../types';

function makeVehicleState(overrides: Partial<VehicleState> = {}): VehicleState {
  return {
    x: 0,
    z: 0,
    y: 0,
    vx: 0,
    vz: 0,
    vy: 0,
    heading: 0,
    visualPitch: 0,
    visualRoll: 0,
    angularVel: 0,
    speed: 0,
    speedAbs: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    gear: 1,
    rpm: 1200,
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
    prevX: 0,
    prevZ: 0,
    zone: 'circuit',
    rideHeightOffset: 0,
    terrainVisualBlend: 0,
    ...overrides,
  };
}

describe('Matter Core', () => {
  it('defines all 12 distinct physical materials', () => {
    const ids = Object.keys(MATTER_SPECS);
    assert.equal(ids.length, 12);
    assert.ok(MATTER_SPECS.steel.strength > MATTER_SPECS.concrete.strength);
    assert.ok(MATTER_SPECS.concrete.strength > MATTER_SPECS.wood.strength);
    assert.ok(MATTER_SPECS.wood.strength > MATTER_SPECS.glass.strength);
    assert.ok(MATTER_SPECS.wood.buoyancyFactor > 1);
    assert.ok(MATTER_SPECS.steel.buoyancyFactor < 1);
  });

  it('deforms glass easily, pools debris, and propagates load-bearing collapse', () => {
    const panels = createDefaultFacilityPanels();
    const pool = createDebrisPool(64);
    const glass = panels.find((p) => p.id === 'mat-glass')!;
    const glassHit = applyMaterialImpact(panels, glass, 30, 1, 0, 'test', pool);
    assert.equal(glassHit.broke, true);
    assert.ok(glassHit.spawnedDebris > 0);

    const activeAfterStep = stepDebrisPool(pool, 0.016, () => 0);
    assert.ok(activeAfterStep > 0);

    const colL = panels.find((p) => p.id === 'rig-col-l')!;
    const colR = panels.find((p) => p.id === 'rig-col-r')!;
    const beam = panels.find((p) => p.id === 'rig-beam-top')!;
    const firstCol = applyMaterialImpact(panels, colL, 180, 1, 0, 'vehicle', pool);
    assert.equal(firstCol.broke, true);
    assert.equal(beam.collapsed, false, 'beam stays standing on remaining column');

    const secondCol = applyMaterialImpact(panels, colR, 180, 1, 0, 'vehicle', pool);
    assert.equal(secondCol.collapsedNeighbors, 1);
    assert.equal(beam.collapsed, true);

    const startY = beam.y;
    stepStructuralPanels(panels, 0.05);
    assert.ok(beam.y < startY, 'unsupported beam falls under gravity');

    resetStructuralPanels(panels);
    assert.equal(beam.collapsed, false);
    assert.equal(colL.broken, false);
    assert.equal(colL.health, 1);
  });
});

describe('Environment Core', () => {
  it('defines all 9 terrain surfaces with differentiated grip and balance', () => {
    assert.equal(Object.keys(LAB_SURFACES).length, 9);
    assert.ok(LAB_SURFACES.asphalt.grip > LAB_SURFACES.mud.grip);
    assert.ok(LAB_SURFACES.mud.grip > LAB_SURFACES.ice.grip);
    assert.ok(LAB_SURFACES.ice.balanceMult < LAB_SURFACES.concrete.balanceMult);
  });

  it('samples asphalt arena, off-road strips, ramp slope, and water basin', () => {
    assert.equal(sampleFacilityTerrain(0, 0).surface, 'asphalt');
    assert.equal(sampleFacilityTerrain(5, 22).surface, 'mud');
    assert.equal(sampleFacilityTerrain(5, 26).surface, 'sand');
    assert.equal(sampleFacilityTerrain(5, 30).surface, 'rock');
    assert.equal(sampleFacilityTerrain(5, 34).surface, 'snow');
    assert.equal(sampleFacilityTerrain(5, 38).surface, 'ice');
    assert.equal(sampleFacilityTerrain(-102, 0).surface, 'grass');

    const centerWaterX = (WATER_BASIN.minX + WATER_BASIN.maxX) * 0.5;
    const centerWaterZ = (WATER_BASIN.minZ + WATER_BASIN.maxZ) * 0.5;
    assert.equal(isPointInWater(centerWaterX, centerWaterZ), true);
    const wSample = sampleFacilityTerrain(centerWaterX, centerWaterZ);
    assert.equal(wSample.inWater, true);
    assert.ok(wSample.waterDepth > 0.5);

    const cl = clampToFacilityBounds(140, -140);
    assert.equal(cl.hitWall, true);
    assert.ok(cl.x < FACILITY_BOUNDS.maxX && cl.z > FACILITY_BOUNDS.minZ);
  });
});

describe('Character Core', () => {
  it('creates Cam and 4 permanent autonomous NPCs with shared rig state', () => {
    const roster = createInitialRoster();
    assert.equal(roster.length, 5);
    assert.equal(roster[0].id, 'cam');
    assert.deepEqual(
      roster.slice(1).map((c) => c.name),
      ['Marcus', 'Maya', 'Elena', 'Devon'],
    );
  });

  it('applies full-angle camera look while clamping vertical aim', () => {
    const [cam] = createInitialRoster();
    const initialYaw = cam.yaw;
    applyCharacterLook(cam, 0.5, 0.25);
    assert.ok(Math.abs(cam.yaw - (initialYaw + 0.5)) < 1e-8);
    assert.equal(cam.pitch, 0.25);

    applyCharacterLook(cam, 0, 10);
    assert.equal(cam.pitch, 0.65);
  });

  it('steps locomotion, ragdoll impulse/constraints, and smooth recovery', () => {
    const [cam] = createInitialRoster();
    cam.yaw = 0;
    const startX = cam.x;
    for (let i = 0; i < 20; i++) {
      stepCharacterPhysics(
        cam,
        { moveForward: 1, moveRight: 0, sprint: true, jump: false },
        0.05,
      );
    }
    assert.ok(cam.x > startX + 2);
    assert.equal(cam.posture, 'sprint');

    triggerRagdoll(cam, 5.5, 2.2, 0.5, 0.8);
    assert.equal(cam.isRagdoll, true);
    for (let i = 0; i < 80; i++) {
      stepCharacterPhysics(cam, { moveForward: 0, moveRight: 0, sprint: false, jump: false }, 0.04);
    }
    assert.equal(cam.isRagdoll, false, 'character recovers from ragdoll after settling');
    assert.ok(Number.isFinite(cam.x) && Number.isFinite(cam.y) && Number.isFinite(cam.z));
  });

  it('resolves character shoulder collisions and tripping over fallen bodies', () => {
    const [cam, marcus] = createInitialRoster();
    cam.x = 0;
    cam.z = 0;
    cam.vx = 5.5;
    cam.vz = 0;
    marcus.x = 0.55;
    marcus.z = 0;
    marcus.vx = 0;
    marcus.vz = 0;
    triggerRagdoll(marcus, 0, 0, 0);
    const events = resolveCharacterCollisions([cam, marcus]);
    assert.equal(events.length, 1);
    assert.equal(events[0].triggeredRagdoll, true);
    assert.equal(cam.isRagdoll, true, 'running into fallen body trips character');
  });
});

describe('Vehicle Damage & Collision Core', () => {
  it('applies directional 9-zone damage with steering pull and power loss', () => {
    const dmg = createVehicleDamageState();
    applyVehicleZoneDamage(dmg, 0, 1, 0, 18);
    assert.ok(dmg.frontBumper > 0);
    assert.ok(dmg.hood > 0);
    assert.ok(dmg.engine > 0);
    assert.ok(dmg.powerMultiplier < 1);

    applyVehicleZoneDamage(dmg, 0, 0, 1, 14);
    assert.ok(dmg.rightDoor > 0);
    assert.ok(dmg.steeringPullBias > 0);
    assert.ok(dmg.gripMultiplier < 1);
    assert.ok(dmg.totalDamagePct > 0);
  });

  it('triggers physical ragdoll on vehicle-to-character impact without clipping', () => {
    const roster = createInitialRoster();
    const target = roster[1];
    target.x = 2.6;
    target.z = 0;
    target.vx = 0;
    target.vz = 0;
    const veh = makeVehicleState({ x: 0, z: 0, vx: 10, vz: 0, heading: 0, speedAbs: 10 });
    const dmg = createVehicleDamageState();

    const hits = resolveVehicleCharacterCollisions(veh, 1520, [target], dmg);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].triggeredRagdoll, true);
    assert.equal(target.isRagdoll, true);
    assert.ok(veh.vx < 10, 'vehicle loses momentum proportional to mass ratio');
  });
});

describe('Interaction Core', () => {
  it('floats wood/plastic props and sinks steel props in the water basin', () => {
    const state = createFacilityInteractions();
    const wood = state.props.find((p) => p.id === 'prop-wood-2')!;
    const steel = state.props.find((p) => p.id === 'prop-steel-1')!;
    const startWoodX = wood.x;

    for (let i = 0; i < 120; i++) {
      stepFacilityInteractions(state, 0.04, true);
    }
    assert.ok(wood.y > steel.y + 0.3, `expected wood (${wood.y}) to float higher than steel (${steel.y})`);
    assert.ok(wood.x > startWoodX, 'water current drifts floating wood crate');

    const nearDoor = findNearestInteraction(-34, -21, null, 0, 0, false, state);
    assert.equal(nearDoor?.kind, 'door');

    resetFacilityInteractions(state);
    assert.equal(wood.x, wood.baseX);
  });
});

describe('Experiment Core', () => {
  it('records snapshot frames, seeks replay keyframes, and resets cleanly', () => {
    const rec = createExperimentRecorder();
    const roster = createInitialRoster();
    const veh = makeVehicleState({ x: 3, z: 1, speedAbs: 8 });
    const dmg = createVehicleDamageState();
    const panels = createDefaultFacilityPanels();

    recordExperimentFrame(rec, 0.12, roster, veh, dmg, panels);
    veh.x = 7;
    recordExperimentFrame(rec, 0.12, roster, veh, dmg, panels);
    assert.equal(rec.frames.length, 2);

    const frame0 = getReplayFrameAt(rec, 0);
    const frame1 = getReplayFrameAt(rec, 0.1);
    assert.equal(frame0?.vehicle.x, 3);
    assert.equal(frame1?.vehicle.x, 7);

    resetExperimentRecorder(rec);
    assert.equal(rec.frames.length, 0);
    assert.equal(rec.replaying, false);
  });
});

describe('Weapon Controls Core', () => {
  it('toggles weapon equip state, clears aiming on holster, and triggers reload cleanly', () => {
    const [cam] = createInitialRoster();
    assert.equal(cam.weaponEquipped, false);
    assert.equal(cam.ammo, 12);

    assert.equal(toggleCharacterWeapon(cam), true);
    assert.equal(cam.weaponEquipped, true);
    cam.aiming = true;

    cam.ammo = 4;
    assert.equal(triggerCharacterReload(cam), true);
    assert.ok(cam.reloadTimer > 0);
    assert.equal(triggerCharacterReload(cam), false, 'does not double-trigger while reloading');

    assert.equal(toggleCharacterWeapon(cam), false);
    assert.equal(cam.weaponEquipped, false);
    assert.equal(cam.aiming, false);
  });
});

describe('Dirt Bike Core', () => {
  it('accelerates, steers with lean camber, tips over at low speed with extreme lean, and recovers', () => {
    const bike = createDirtBike('bike-player', 'cam', 0, 0, 0);
    assert.equal(bike.grounded, true);

    for (let i = 0; i < 40; i++) {
      stepDirtBikePhysics(bike, { throttle: 1, brake: 0, steer: 0, lean: 0 }, 0.05);
    }
    assert.ok(bike.speed > 10, `expected bike to accelerate above 10 m/s, got ${bike.speed}`);
    assert.ok(bike.x > 5);

    const startHeading = bike.heading;
    for (let i = 0; i < 20; i++) {
      stepDirtBikePhysics(bike, { throttle: 0.7, brake: 0, steer: 0.6, lean: 0.8 }, 0.05);
    }
    assert.ok(bike.heading > startHeading + 0.3, 'steering + lean turns the bike');
    assert.ok(bike.leanAngle > 0.25, 'positive lean banks chassis right');

    // Reset and test low-speed tip-over + automatic recovery (with active rider unparked)
    resetDirtBike(bike, 0, 0, 0);
    assert.equal(bike.speed, 0);
    assert.equal(bike.parked, true);
    bike.parked = false;
    bike.controller = 'player';
    let tipped = false;
    for (let i = 0; i < 30; i++) {
      const ev = stepDirtBikePhysics(bike, { throttle: 0, brake: 0, steer: 0, lean: 1 }, 0.05);
      if (ev.tippedOver) tipped = true;
    }
    assert.equal(tipped, true, 'excessive lean at near-zero speed tips bike over');
    assert.equal(bike.fallen, true);

    for (let i = 0; i < 45; i++) {
      stepDirtBikePhysics(bike, { throttle: 0, brake: 0, steer: 0, lean: 0 }, 0.05);
    }
    assert.equal(bike.fallen, false, 'bike smoothly recovers upright');
  });

  it('produces contextual prompts for both VX-01 and Dirt Bike', () => {
    const state = createFacilityInteractions();
    const nearCar = findNearestInteraction(6, 0.5, null, 6, 0, false, state, { x: 20, z: 20 });
    assert.equal(nearCar?.kind, 'vehicle');
    assert.equal(nearCar?.id, 'vx01');
    assert.match(nearCar?.label ?? '', /Drive VX-01/i);

    const nearBike = findNearestInteraction(1.5, -0.5, null, 20, 20, false, state, { x: 1.4, z: -0.6 });
    assert.equal(nearBike?.kind, 'vehicle');
    assert.equal(nearBike?.id, 'bike-player');
    assert.match(nearBike?.label ?? '', /Ride Bike/i);

    const exitBike = findNearestInteraction(1.5, -0.5, null, 20, 20, true, state, { x: 1.4, z: -0.6 }, 'bike-player');
    assert.equal(exitBike?.id, 'bike-player');
    assert.match(exitBike?.label ?? '', /Exit Bike/i);
  });
});

describe('6-Vehicle Fleet & Seat Anchors', () => {
  it('spawns 6 independent vehicles incl. Warhawk and Kane SUV with unique IDs and owners', () => {
    const camCar = makeVehicleState({ x: 99, z: -40 });
    const fleet = createLabVehicleFleet();
    assert.equal(Object.keys(FLEET_SPAWNS).length, 6);
    assert.ok(FLEET_SPAWNS.warhawk, 'warhawk spawn is registered in FLEET_SPAWNS');
    assert.ok(FLEET_SPAWNS['car-kane'], "Kane's Interceptor SUV spawn is registered in FLEET_SPAWNS");
    assert.equal(FLEET_SPAWNS['car-kane'].owner, 'kane');
    assert.equal(FLEET_SPAWNS['car-kane'].kind, 'suv');
    assert.notEqual(fleet.camBike.id, fleet.marcusBike.id);
    assert.equal(fleet.camBike.owner, 'cam');
    assert.equal(fleet.marcusBike.owner, 'marcus');
    assert.equal(fleet.marcusCar.owner, 'marcus');

    // Damage & move Marcus's GT independently without affecting Cam's bike
    fleet.marcusCar.x = 55;
    applyVehicleZoneDamage(fleet.marcusCar.damage, 0, 1, 0, 16);
    assert.ok(fleet.marcusCar.damage.totalDamagePct > 0);
    assert.equal(fleet.camBike.x, FLEET_SPAWNS['bike-cam'].spawnX);

    resetLabVehicleFleet(fleet, camCar);
    assert.equal(camCar.x, FLEET_SPAWNS['car-cam'].spawnX);
    assert.equal(fleet.marcusCar.x, FLEET_SPAWNS['car-marcus'].spawnX);
    assert.equal(fleet.marcusCar.damage.totalDamagePct, 0);
  });

  it('computes distinct rotating driver and passenger anchors for both cars and dirt bikes', () => {
    const car = makeVehicleState({ x: 10, z: 20, heading: Math.PI * 0.5 });
    const drv = getCarSeatWorld(car, 'driver');
    const pax = getCarSeatWorld(car, 'passenger');
    assert.ok(Math.hypot(drv.x - pax.x, drv.z - pax.z) > 0.7, 'car driver and passenger seats are separated');

    const bike = createDirtBike('bike-cam', 'cam', 4, 8, 0);
    bike.leanAngle = 0.45;
    const rider = getDirtBikeSeatWorld(bike, 'driver');
    const pillion = getDirtBikeSeatWorld(bike, 'passenger');
    assert.ok(rider.x > pillion.x + 0.4, 'driver saddle sits ahead of rear pillion seat');
    assert.ok(pillion.y > bike.y + 0.5, 'pillion sits elevated on rear pad');
    assert.ok(rider.roll > 0.3 && pillion.roll > 0.3, 'both riders lean with the bike');
  });
});

describe('Hybrid Ragdoll & Expanded Proving Ground', () => {
  it('prevents upward ragdoll floating, supports partial stumble, and checks soft landing mat', () => {
    const [cam] = createInitialRoster();
    triggerStumble(cam, 1, 0, 0.4);
    assert.equal(cam.posture, 'stumble');
    assert.equal(cam.isRagdoll, false);

    triggerRagdoll(cam, 6, 12, 0, 0.8);
    let maxPelvisY = 0;
    for (let i = 0; i < 60; i++) {
      stepCharacterPhysics(cam, { moveForward: 0, moveRight: 0, sprint: false, jump: false }, 0.04);
      maxPelvisY = Math.max(maxPelvisY, cam.limbs[0].y);
    }
    assert.ok(maxPelvisY < 3.2, `ragdoll must not float upward, peaked at ${maxPelvisY}`);
  });

  it('samples expanded proving ground zones and crash lane barriers', () => {
    assert.equal(sampleFacilityTerrain(0, (HIGH_SPEED_STRAIGHT.minZ + HIGH_SPEED_STRAIGHT.maxZ) * 0.5).surface, 'asphalt');
    assert.equal(sampleFacilityTerrain(SKIDPAD.cx, SKIDPAD.cz).surface, 'asphalt');
    assert.ok(sampleFacilityTerrain(0, 50).y > 1.5, 'south dirt mound has positive elevation');
    assert.ok(sampleFacilityTerrain(85, 36).y > 2.5, 'big air jump ramp rises smoothly');
    assert.equal(sampleFacilityTerrain(64, -10.5).y, 3.4, 'fall tower upper deck height');
    assert.equal(sampleFacilityTerrain(64, -5).isSoftLanding, true, 'fall tower base has soft landing mat');
    assert.ok(sampleFacilityTerrain(70, 18).y > 1.5, 'locomotion staircase climbs upward');

    const panels = createDefaultFacilityPanels();
    assert.ok(panels.some((p) => p.id.startsWith('crash-')), 'high-speed crash barriers exist');
    assert.ok(panels.filter((p) => p.id.startsWith('range-')).length >= 5, 'expanded shooting range targets exist');
  });
});

describe('Warhawk Dune Buggy, Crew, Turret & Shared Camera Modes', () => {
  it('computes 3 distinct crew seat anchors and a right-side passenger door stand position', () => {
    const wh = createWarhawkState(10, 5, 0);
    const drv = getWarhawkSeatWorld(wh, 'driver');
    const pax = getWarhawkSeatWorld(wh, 'passenger');
    const gun = getWarhawkSeatWorld(wh, 'gunner');
    const door = getWarhawkDoorStandWorld(wh);

    assert.ok(Math.hypot(drv.x - pax.x, drv.z - pax.z) > 0.7, 'driver and passenger seats are distinct');
    assert.ok(gun.y > drv.y + 0.4, 'gunner sits elevated above cabin seats');
    assert.ok(door.z > pax.z + 0.6, 'door stand spot is outside passenger door');
  });

  it('responds to terrain whoops with 4-wheel suspension travel and tuning changes', () => {
    const whLow = createWarhawkState(-72, -21, 0);
    const whHigh = createWarhawkState(-72, -21, 0);
    for (let i = 0; i < 40; i++) {
      stepWarhawkPhysics(whLow, { throttle: 0.7, brake: 0, steer: 0 }, { ...DEFAULT_LAB_TUNING, rideHeight: -0.08 }, 0.04);
      stepWarhawkPhysics(whHigh, { throttle: 0.7, brake: 0, steer: 0 }, { ...DEFAULT_LAB_TUNING, rideHeight: 0.22 }, 0.04);
    }
    assert.ok(whHigh.y + whHigh.heave > whLow.y + whLow.heave + 0.12, 'positive rideHeight tuning visibly raises chassis');
    assert.ok(whLow.speed > 5, 'Warhawk accelerates cleanly over Terrain Dynamics whoops');
    assert.ok(whLow.wheelCompression.some((c) => c > 0.01), '4-wheel suspension compresses over uneven ground');

    const whSoft = createWarhawkState(0, 0, 0);
    const whStiff = createWarhawkState(0, 0, 0);
    for (let i = 0; i < 30; i++) {
      stepWarhawkPhysics(whSoft, { throttle: 0, brake: 0, steer: 0 }, { ...DEFAULT_LAB_TUNING, suspensionStiffness: 0.6 }, 0.04);
      stepWarhawkPhysics(whStiff, { throttle: 0, brake: 0, steer: 0 }, { ...DEFAULT_LAB_TUNING, suspensionStiffness: 1.7 }, 0.04);
    }
    assert.ok(whSoft.wheelCompression[0] > whStiff.wheelCompression[0], 'softer springs sag more than stiff springs');

    resetWarhawkState(whLow, -7.2, -1.6, -Math.PI * 0.5);
    assert.equal(whLow.speed, 0);
    assert.equal(whLow.turretAmmo, WARHAWK_TURRET_CAPACITY);

    for (let i = 0; i < 20; i++) {
      stepWarhawkPhysics(whLow, { throttle: 0, brake: 0, steer: 0, handbrake: true }, DEFAULT_LAB_TUNING, 0.04);
    }
    assert.equal(whLow.speedAbs, 0, 'parked Warhawk does not creep under handbrake');
    assert.equal(whLow.slipRatio, 0, 'parked Warhawk reports zero tire slip');
  });

  it('operates rotary minigun turret yaw/pitch clamps, spin-up gate, barrel heat, recoil, and reload', () => {
    const wh = createWarhawkState(0, 0, 0);
    stepWarhawkTurret(wh, 0.5, 5.0, false, false, 0.04);
    assert.equal(wh.turretPitch, 0.58, 'turret pitch clamps to upper limit');
    stepWarhawkTurret(wh, 0, -5.0, false, false, 0.04);
    assert.equal(wh.turretPitch, -0.22, 'turret pitch clamps to lower limit');

    // First frame begins spin-up before clearing firing gate
    const firstTick = stepWarhawkTurret(wh, 0, 0, true, false, 0.04);
    assert.equal(firstTick, false);
    assert.ok(wh.turretSpinUp > 0);

    // Hold trigger to clear spin-up gate and fire rotary volley
    let firedAny = false;
    for (let i = 0; i < 12; i++) {
      if (stepWarhawkTurret(wh, 0, 0, true, false, 0.05)) firedAny = true;
    }
    assert.equal(firedAny, true, 'rotary minigun fires once spun up');
    assert.ok(wh.turretAmmo < WARHAWK_TURRET_CAPACITY);
    assert.ok(wh.turretBarrelHeat > 0.05, 'sustained fire raises barrel heat glow');
    assert.ok(wh.turretBarrelSpin > 0);

    const hotHeat = wh.turretBarrelHeat;
    stepWarhawkTurret(wh, 0, 0, false, true, 0.05);
    assert.ok(wh.turretReloadTimer > 0);
    for (let i = 0; i < 45; i++) {
      stepWarhawkTurret(wh, 0, 0, false, false, 0.05);
    }
    assert.equal(wh.turretReloadTimer, 0);
    assert.equal(wh.turretAmmo, WARHAWK_TURRET_CAPACITY);
    assert.ok(wh.turretBarrelHeat < hotHeat, 'barrel cools down after releasing trigger');
  });

  it('cycles shared universal vehicle camera modes across car, dirtbike, suv, and warhawk', () => {
    assert.deepEqual(getAllowedCameraModes('car'), ['chase', 'hood', 'cockpit']);
    assert.deepEqual(getAllowedCameraModes('dirtbike'), ['chase', 'hood', 'cockpit']);
    assert.deepEqual(getAllowedCameraModes('suv'), ['chase', 'hood', 'cockpit']);
    assert.deepEqual(getAllowedCameraModes('warhawk'), ['chase', 'hood', 'cockpit', 'gunner']);

    assert.equal(cycleVehicleCameraMode('chase', 'car'), 'hood');
    assert.equal(cycleVehicleCameraMode('cockpit', 'car'), 'chase');
    assert.equal(cycleVehicleCameraMode('chase', 'dirtbike'), 'hood');
    assert.equal(cycleVehicleCameraMode('hood', 'dirtbike'), 'cockpit');
    assert.equal(cycleVehicleCameraMode('cockpit', 'dirtbike'), 'chase');
    assert.equal(cycleVehicleCameraMode('chase', 'suv'), 'hood');
    assert.equal(cycleVehicleCameraMode('cockpit', 'suv'), 'chase');
    assert.equal(cycleVehicleCameraMode('cockpit', 'warhawk'), 'gunner');
    assert.equal(cycleVehicleCameraMode('gunner', 'warhawk'), 'chase');
    assert.equal(getCameraModeLabel('gunner'), 'GUNNER');
  });

  it('samples Terrain Dynamics Circuit surfaces (whoops, rock garden, sand curve, rough asphalt)', () => {
    assert.equal(sampleFacilityTerrain(-70, -21).surface, 'gravel');
    assert.equal(sampleFacilityTerrain(68, 52).surface, 'rock');
    assert.equal(sampleFacilityTerrain(-70, 38).surface, 'sand');
    assert.equal(sampleFacilityTerrain(-32, -35).surface, 'asphalt');
  });
});

describe('Connected 5-Region Open World', () => {
  it('defines 5 regions, classifies coordinates accurately, and streams LOD tiers by distance', () => {
    assert.equal(WORLD_REGION_LIST.length, 5);
    assert.equal(getRegionAt(0, 0).id, 'lab');
    assert.equal(getRegionAt(0, -155).id, 'hq');
    assert.equal(getRegionAt(210, -20).id, 'city');
    assert.equal(getRegionAt(175, -230).id, 'stunt');
    assert.equal(getRegionAt(-220, 40).id, 'outlands');

    assert.equal(getRegionStreamTier(0, 0, 'lab'), 'full');
    assert.equal(getRegionStreamTier(-120, 40, 'city'), 'lod');
    assert.equal(getRegionStreamTier(-320, 300, 'stunt'), 'culled');
  });

  it('preserves exact Reality Lab terrain delegation while connecting highways, stunt ramps, and Outlands oasis', () => {
    for (const [x, z] of [[0, 0], [-70, -21], [68, 52], [-70, 38], [-32, -35]]) {
      const a = sampleFacilityTerrain(x, z);
      const b = sampleConnectedWorldTerrain(x, z);
      assert.equal(b.surface, a.surface);
      assert.equal(b.y, a.y);
      assert.equal(b.inWater, a.inWater);
    }
    assert.equal(isOnConnectingHighway(0, -140), true);
    assert.equal(sampleConnectedWorldTerrain(0, -140).surface, 'asphalt');
    assert.equal(sampleConnectedWorldTerrain(0, -140).y, 0);
    assert.ok(sampleConnectedWorldTerrain(110, -210).y > 2.5, 'Stunt Zone ramp elevates terrain');
    assert.equal(sampleConnectedWorldTerrain(-195, 62).inWater, true, 'Outlands oasis basin contains water');
    assert.equal(clampToConnectedWorldBounds(999, -999, 2).hitWall, true);
  });
});

describe('6-Speed Dirt Bike Physics & Transmission', () => {
  it('progresses through gears under throttle, supports manual shifts, engine braking, and wheelies', () => {
    const bike = createDirtBike('bike-cam', 'cam', 0, -55, 0);
    bike.parked = false;
    bike.controller = 'player';
    for (let i = 0; i < 220; i++) {
      stepDirtBikePhysics(bike, { throttle: 1, brake: 0, steer: 0, lean: 0, riderWeight: 0 }, 0.04);
    }
    assert.ok(bike.speedAbs > 36, 'high-performance bike reaches highway speeds');
    assert.ok(bike.gear >= 4, 'auto transmission upshifts across gears');
    assert.ok(bike.rpm > 1250 && bike.rpm <= 12000);

    // Engine braking engages on throttle release
    stepDirtBikePhysics(bike, { throttle: 0, brake: 0, steer: 0, lean: 0 }, 0.04);
    assert.equal(bike.engineBraking, true);

    // Manual shift down works
    bike.manualMode = true;
    const prevGear = bike.gear;
    stepDirtBikePhysics(bike, { throttle: 0.2, brake: 0, steer: 0, lean: 0, manualShift: -1 }, 0.04);
    assert.equal(bike.gear, prevGear - 1);

    // Wheelie lift when shifting rider weight back under acceleration in low gear
    const stuntBike = createDirtBike('bike-cam', 'cam', 0, -55, 0);
    for (let i = 0; i < 25; i++) {
      stepDirtBikePhysics(stuntBike, { throttle: 1, brake: 0, steer: 0, lean: 0, riderWeight: -1 }, 0.04);
    }
    assert.ok(stuntBike.wheelieAngle > 0.05, 'shifting weight back raises front wheel under torque');
  });
});

describe('Persistent Bodyguard Kane & Interceptor SUV', () => {
  it('transitions cleanly across escort, stop, exit, protect, and return-to-vehicle states', () => {
    const kane = createInitialRoster()[3];
    kane.id = 'npc-bodyguard';
    kane.name = 'Kane';
    const suv = createCompanionSuv();
    const rt = createBodyguardRuntime();

    // Player enters vehicle -> Kane returns to SUV and then escorts
    stepBodyguardAi(rt, kane, suv, {
      playerInVehicle: true,
      playerControllingKaneSuv: false,
      playerX: 40,
      playerZ: -55,
      playerHeading: 0,
      playerSpeedAbs: 18,
    }, 0.04);
    assert.equal(rt.aiState, 'ReturnToVehicle');

    // Place Kane by SUV door -> enters SUV and follows player vehicle
    kane.x = suv.x;
    kane.z = suv.z;
    stepBodyguardAi(rt, kane, suv, {
      playerInVehicle: true,
      playerControllingKaneSuv: false,
      playerX: 40,
      playerZ: -55,
      playerHeading: 0,
      playerSpeedAbs: 18,
    }, 0.04);
    assert.equal(rt.inSuv, true);
    assert.equal(rt.aiState, 'FollowInVehicle');

    // Player exits vehicle on foot while SUV is stopped -> Kane exits to guard on foot
    suv.speedAbs = 0;
    const exitOut = stepBodyguardAi(rt, kane, suv, {
      playerInVehicle: false,
      playerControllingKaneSuv: false,
      playerX: suv.x + 3,
      playerZ: suv.z,
      playerHeading: 0,
      playerSpeedAbs: 0,
    }, 0.04);
    assert.equal(exitOut.exitedVehicle, true);
    assert.equal(rt.inSuv, false);
    assert.equal(rt.aiState, 'ExitVehicle');

    // Threat detected -> transitions into ProtectPlayer
    stepBodyguardAi(rt, kane, suv, {
      playerInVehicle: false,
      playerControllingKaneSuv: false,
      playerX: suv.x + 3,
      playerZ: suv.z,
      playerHeading: 0,
      playerSpeedAbs: 0,
      threatPos: { x: suv.x + 15, z: suv.z },
    }, 0.04);
    assert.equal(rt.aiState, 'ThreatDetected');
    for (let i = 0; i < 12; i++) {
      stepBodyguardAi(rt, kane, suv, {
        playerInVehicle: false,
        playerControllingKaneSuv: false,
        playerX: suv.x + 3,
        playerZ: suv.z,
        playerHeading: 0,
        playerSpeedAbs: 0,
        threatPos: { x: suv.x + 15, z: suv.z },
      }, 0.04);
    }
    assert.equal(rt.aiState, 'ProtectPlayer');
  });
});

describe('Shared Vehicle Dynamics & Universal Cameras', () => {
  it('provides consistent camera offsets and critically damped springs across all 4 vehicle classes', () => {
    for (const cls of ['car', 'dirtbike', 'warhawk', 'suv'] as const) {
      assert.ok(SHARED_VEHICLE_SPECS[cls].maxSpeedMs >= 40);
      assert.ok(getAllowedCamerasForClass(cls).includes('hood'));
      assert.ok(getAllowedCamerasForClass(cls).includes('cockpit'));
      const cam = computeUniversalVehicleCamera(cls, 'chase', { x: 0, y: 0, z: 0, heading: 0, speedAbs: 20 });
      assert.ok(cam.x < 0 && cam.lookX > 0 && cam.fov >= 60);
    }
    assert.equal(cycleCameraForClass('chase', 'dirtbike'), 'hood');
    const spring = stepSpringDamper(0, 0, 1, 120, 16, 0.016);
    assert.ok(spring.value > 0 && spring.velocity > 0);
  });
});

describe('Shared Simulation Backbone & Parked-Vehicle Regressions', () => {
  it('keeps fixed-step clock bounded, slow-mo coherent, events deduplicated, and ownership exclusive', () => {
    const clock = createFixedStepClock(1 / 60, 4);
    const stepsDrop = advanceFixedStepClock(clock, 0.5); // extreme lag spike clamped
    assert.ok(stepsDrop >= 1 && stepsDrop <= 4);

    triggerSlowMoPulse(clock, 0.25, 1.0);
    assert.equal(clock.timeScale, 0.25);
    for (let i = 0; i < 22; i++) {
      advanceFixedStepClock(clock, 0.05);
    }
    assert.equal(clock.timeScale, 1.0, 'slow-mo pulse cleanly restores normal time');

    const bus = new SimulationEventBus();
    const first = bus.publish({
      type: 'impact',
      participantA: 'car-cam',
      participantB: 'THE WALL',
      contactX: 94, contactY: 1, contactZ: -73,
      normalX: -1, normalY: 0, normalZ: 0,
      relativeSpeed: 28,
      impulseEstimate: 42560,
      energyJoules: 595840,
      materialA: 'steel',
      materialB: 'steel',
      time: 1.0,
    });
    const dup = bus.publish({
      type: 'impact',
      participantA: 'car-cam',
      participantB: 'THE WALL',
      contactX: 94, contactY: 1, contactZ: -73,
      normalX: -1, normalY: 0, normalZ: 0,
      relativeSpeed: 28,
      impulseEstimate: 42560,
      energyJoules: 595840,
      materialA: 'steel',
      materialB: 'steel',
      time: 1.02,
    });
    assert.equal(first, true);
    assert.equal(dup, false, 'duplicate event inside dedupe window suppressed');

    const reg = new VehicleControllerRegistry();
    reg.register('warhawk');
    reg.register('bike-cam');
    reg.assign('warhawk', 'player', 'cam');
    reg.assign('bike-cam', 'player', 'cam');
    assert.equal(reg.get('warhawk').owner, 'none', 'driver cannot simultaneously control two vehicles');
    assert.equal(reg.get('warhawk').parked, true);
    assert.equal(reg.get('bike-cam').owner, 'player');

    const history = new EngineeringHistoryLog();
    for (let i = 0; i < 30; i++) {
      history.record({ facility: 'THE WALL', vehicleId: 'car-cam', vehicleLabel: 'VX-01', speedKmh: 90 + i, massKg: 1520, impactEnergyKj: 475, damagePct: 40, timeSec: i });
    }
    assert.equal(history.list(100).length, 24, 'history log stays strictly bounded');
    assert.equal(classifyPerformanceTier(50), 'near');
    assert.equal(classifyPerformanceTier(160), 'region');
    assert.equal(classifyPerformanceTier(310), 'distant');
  });

  it('keeps unoccupied dirt bikes completely stationary with zero reverse drift or wheel spin', () => {
    const bike = createDirtBike('bike-cam', 'cam', 1.4, -0.6, -Math.PI * 0.5);
    const startX = bike.x;
    const startZ = bike.z;
    for (let i = 0; i < 100; i++) {
      stepDirtBikePhysics(bike, { throttle: 0, brake: 0.35, steer: 0, lean: 0, parked: true }, 0.05);
    }
    assert.equal(bike.x, startX, 'parked bike X never drifts or reverses');
    assert.equal(bike.z, startZ, 'parked bike Z never drifts or reverses');
    assert.equal(bike.speed, 0);
    assert.equal(bike.wheelSpin, 0, 'parked bike wheelSpin remains frozen at 0');
  });

  it('uses exact 0.43m wheel radius on Kane SUV and keeps parked SUV wheels frozen', () => {
    const kane = createInitialRoster()[3];
    kane.id = 'npc-bodyguard';
    const suv = createCompanionSuv();
    assert.equal(suv.wheelRadius, 0.43);
    assert.equal(suv.parked, true);
    const rt = createBodyguardRuntime();
    for (let i = 0; i < 60; i++) {
      stepBodyguardAi(rt, kane, suv, {
        playerInVehicle: false,
        playerControllingKaneSuv: false,
        playerX: 0,
        playerZ: 0,
        playerHeading: 0,
        playerSpeedAbs: 0,
      }, 0.05);
    }
    assert.equal(suv.speedAbs, 0);
    assert.equal(suv.wheelSpin, 0, 'parked SUV wheels stay completely still');
  });
});

describe('Ultimate Test Track, Dirt Bike Steering & HQ Inspection', () => {
  it('steers dirt bikes cleanly left and right with matching lean, fork angle, and yaw while keeping rider weight independent', () => {
    const bikeLeft = createDirtBike('bike-cam', 'cam', 0, 0, 0);
    const bikeRight = createDirtBike('bike-cam', 'cam', 0, 0, 0);
    const bikeStraight = createDirtBike('bike-cam', 'cam', 0, 0, 0);
    bikeLeft.parked = false;
    bikeRight.parked = false;
    bikeStraight.parked = false;

    for (let i = 0; i < 40; i++) {
      stepDirtBikePhysics(bikeLeft, { throttle: 0.7, brake: 0, steer: -1, lean: -0.85, riderWeight: 0 }, 1 / 60);
      stepDirtBikePhysics(bikeRight, { throttle: 0.7, brake: 0, steer: 1, lean: 0.85, riderWeight: 0 }, 1 / 60);
      stepDirtBikePhysics(bikeStraight, { throttle: 0.7, brake: 0, steer: 0, lean: 0, riderWeight: -1 }, 1 / 60);
    }

    assert.ok(bikeLeft.steerAngle < -0.2, `left steer must turn fork negative, got ${bikeLeft.steerAngle}`);
    assert.ok(bikeLeft.leanAngle < -0.2, `left steer must lean bike left, got ${bikeLeft.leanAngle}`);
    assert.ok(bikeLeft.heading < -0.15, `left steer must decrease heading (turn left), got ${bikeLeft.heading}`);

    assert.ok(bikeRight.steerAngle > 0.2, `right steer must turn fork positive, got ${bikeRight.steerAngle}`);
    assert.ok(bikeRight.leanAngle > 0.2, `right steer must lean bike right, got ${bikeRight.leanAngle}`);
    assert.ok(bikeRight.heading > 0.15, `right steer must increase heading (turn right), got ${bikeRight.heading}`);

    assert.equal(Math.abs(bikeStraight.heading) < 0.001, true, 'rider weight back must not introduce steering yaw');
    assert.ok(bikeStraight.riderWeight < -0.8, 'rider weight shifts back smoothly');
  });

  it('classifies circuit segments, completes HQ lap timing loop, and keeps catalog grounded in all 6 fleet vehicles', () => {
    assert.equal(classifyTrackSegment(0, -146).id, 'hq_start');
    assert.equal(classifyTrackSegment(0, -96).id, 'transform_bay');
    assert.equal(classifyTrackSegment(50, -60).id, 'the_wall');
    assert.equal(classifyTrackSegment(-26, 22).id, 'waterfall');
    assert.equal(classifyTrackSegment(160, -210).id, 'stunt_loop');
    assert.equal(classifyTrackSegment(215, -55).id, 'velocity_straight');

    const lap = createTestTrackLapState(0, -146);
    stepTestTrackLap(lap, 0, -138, 0.1);
    assert.equal(lap.lapStarted, true);
    for (let i = 1; i <= 4; i++) {
      const wp = ULTIMATE_TRACK_WAYPOINTS[i];
      for (let t = 0; t < 30; t++) {
        stepTestTrackLap(lap, wp.x, wp.z, 0.1);
      }
    }
    const finish = stepTestTrackLap(lap, 0, -146, 0.1);
    assert.equal(finish.completedLap, true);
    assert.equal(lap.currentLap, 2);
    assert.ok(lap.bestLapSec !== null && lap.bestLapSec >= 10);

    const catalog = getVehicleCatalog();
    assert.equal(catalog.length, 6);
    assert.ok(catalog.every((c) => c.topSpeedKmh > 100));

    const p = projectToRouteMap(0, -146);
    assert.ok(p.mx > 0 && p.mx < 1 && p.my > 0 && p.my < 1);

    const orb = computeInspectionOrbitCamera(10, 0, 20, 0, 0.3, 6);
    assert.ok(orb.camX > 10 && orb.camY > 1.5);
  });
});





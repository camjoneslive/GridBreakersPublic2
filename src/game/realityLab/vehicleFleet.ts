import { createDirtBike, DirtBikeState, resetDirtBike } from './dirtBikeCore';
import { sampleFacilityTerrain } from './environmentCore';
import {
  createVehicleDamageState,
  resetVehicleDamageState,
  VehicleDamageState,
} from './vehicleDamageCore';
import { VehicleState } from '../types';

export type FleetVehicleId = 'car-cam' | 'bike-cam' | 'car-marcus' | 'bike-marcus' | 'warhawk' | 'car-kane';
export type FleetVehicleKind = 'car' | 'dirtbike' | 'warhawk' | 'suv';

export interface SimpleCarState {
  id: 'car-marcus';
  owner: 'marcus';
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

export interface FleetVehicleDescriptor {
  id: FleetVehicleId;
  kind: FleetVehicleKind;
  owner: 'cam' | 'marcus' | 'kane';
  label: string;
  spawnX: number;
  spawnZ: number;
  spawnHeading: number;
  primaryColor: number;
}

export const FLEET_SPAWNS: Record<FleetVehicleId, FleetVehicleDescriptor> = {
  'car-cam': {
    id: 'car-cam',
    kind: 'car',
    owner: 'cam',
    label: "Cam's VX-01",
    spawnX: 6,
    spawnZ: 0,
    spawnHeading: -Math.PI * 0.5,
    primaryColor: 0x1d4ed8,
  },
  'bike-cam': {
    id: 'bike-cam',
    kind: 'dirtbike',
    owner: 'cam',
    label: "Cam's Dirt Bike",
    spawnX: 1.4,
    spawnZ: -0.6,
    spawnHeading: -Math.PI * 0.5,
    primaryColor: 0xf97316,
  },
  'car-marcus': {
    id: 'car-marcus',
    kind: 'car',
    owner: 'marcus',
    label: "Marcus's GT",
    spawnX: 15.5,
    spawnZ: 0.2,
    spawnHeading: -Math.PI * 0.5,
    primaryColor: 0xbe123c,
  },
  'bike-marcus': {
    id: 'bike-marcus',
    kind: 'dirtbike',
    owner: 'marcus',
    label: "Marcus's Dirt Bike",
    spawnX: 11.2,
    spawnZ: -0.8,
    spawnHeading: -Math.PI * 0.5,
    primaryColor: 0x0d9488,
  },
  warhawk: {
    id: 'warhawk',
    kind: 'warhawk',
    owner: 'cam',
    label: 'Warhawk Buggy',
    spawnX: -7.2,
    spawnZ: -1.6,
    spawnHeading: -Math.PI * 0.5,
    primaryColor: 0x991b1b,
  },
  'car-kane': {
    id: 'car-kane',
    kind: 'suv',
    owner: 'kane',
    label: "Kane's Interceptor SUV",
    spawnX: -12.6,
    spawnZ: -2.0,
    spawnHeading: -Math.PI * 0.5,
    primaryColor: 0x1e293b,
  },
};

export interface LabVehicleFleet {
  camBike: DirtBikeState;
  marcusBike: DirtBikeState;
  marcusCar: SimpleCarState;
}

export function createMarcusCar(): SimpleCarState {
  const sp = FLEET_SPAWNS['car-marcus'];
  const terr = sampleFacilityTerrain(sp.spawnX, sp.spawnZ);
  return {
    id: 'car-marcus',
    owner: 'marcus',
    label: sp.label,
    x: sp.spawnX,
    y: terr.y,
    z: sp.spawnZ,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: sp.spawnHeading,
    speed: 0,
    speedAbs: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
    braking: false,
    parked: true,
    controller: 'none',
    wheelRadius: 0.34,
    damage: createVehicleDamageState(),
  };
}

export function createLabVehicleFleet(): LabVehicleFleet {
  const cb = FLEET_SPAWNS['bike-cam'];
  const mb = FLEET_SPAWNS['bike-marcus'];
  return {
    camBike: createDirtBike('bike-cam', 'cam', cb.spawnX, cb.spawnZ, cb.spawnHeading),
    marcusBike: createDirtBike('bike-marcus', 'marcus', mb.spawnX, mb.spawnZ, mb.spawnHeading),
    marcusCar: createMarcusCar(),
  };
}

export function resetLabVehicleFleet(fleet: LabVehicleFleet, camCar: VehicleState): void {
  const cc = FLEET_SPAWNS['car-cam'];
  const cb = FLEET_SPAWNS['bike-cam'];
  const mc = FLEET_SPAWNS['car-marcus'];
  const mb = FLEET_SPAWNS['bike-marcus'];

  camCar.x = cc.spawnX;
  camCar.z = cc.spawnZ;
  camCar.y = sampleFacilityTerrain(cc.spawnX, cc.spawnZ).y;
  camCar.vx = 0;
  camCar.vz = 0;
  camCar.vy = 0;
  camCar.heading = cc.spawnHeading;
  camCar.speed = 0;
  camCar.speedAbs = 0;
  camCar.steerAngle = 0;

  resetDirtBike(fleet.camBike, cb.spawnX, cb.spawnZ, cb.spawnHeading);
  resetDirtBike(fleet.marcusBike, mb.spawnX, mb.spawnZ, mb.spawnHeading);

  fleet.marcusCar.x = mc.spawnX;
  fleet.marcusCar.z = mc.spawnZ;
  fleet.marcusCar.y = sampleFacilityTerrain(mc.spawnX, mc.spawnZ).y;
  fleet.marcusCar.vx = 0;
  fleet.marcusCar.vy = 0;
  fleet.marcusCar.vz = 0;
  fleet.marcusCar.heading = mc.spawnHeading;
  fleet.marcusCar.speed = 0;
  fleet.marcusCar.speedAbs = 0;
  fleet.marcusCar.steerAngle = 0;
  fleet.marcusCar.pitch = 0;
  fleet.marcusCar.roll = 0;
  fleet.marcusCar.braking = false;
  fleet.marcusCar.parked = true;
  fleet.marcusCar.controller = 'none';
  fleet.marcusCar.wheelSpin = 0;
  resetVehicleDamageState(fleet.marcusCar.damage);
}

/**
 * Exact world seat anchor for driver or passenger inside either car (VX-01 or Marcus's GT).
 */
export function getCarSeatWorld(
  car: { x: number; y: number; z: number; heading: number; roll?: number; pitch?: number },
  seat: 'driver' | 'passenger',
): { x: number; y: number; z: number; yaw: number; roll: number; pitch: number } {
  const localX = -0.18;
  const localZ = seat === 'driver' ? -0.44 : 0.44;
  const cosH = Math.cos(car.heading);
  const sinH = Math.sin(car.heading);
  return {
    x: car.x + cosH * localX - sinH * localZ,
    y: car.y + 0.36,
    z: car.z + sinH * localX + cosH * localZ,
    yaw: car.heading,
    roll: car.roll ?? 0,
    pitch: car.pitch ?? 0,
  };
}

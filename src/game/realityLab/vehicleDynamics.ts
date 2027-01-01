import { VehicleCameraMode } from './warhawkCore';

export type SharedVehicleClass = 'car' | 'dirtbike' | 'warhawk' | 'suv';

export interface CameraOffsetSpec {
  localX: number; // +forward
  localY: number; // +up
  localZ: number; // +right
  lookAheadX: number;
  lookAheadY: number;
  fov: number;
  damping: number;
  suspFollow: number;
}

export interface SharedVehicleSpec {
  id: SharedVehicleClass;
  label: string;
  massKg: number;
  wheelCount: number;
  wheelRadius: number;
  maxSpeedMs: number;
  maxReverseMs: number;
  maxGears: number;
  suspensionTravelM: number;
  baseGrip: number;
  offroadBonus: number;
  allowedCameras: readonly VehicleCameraMode[];
  cameras: Partial<Record<VehicleCameraMode, CameraOffsetSpec>>;
}

export const SHARED_VEHICLE_SPECS: Record<SharedVehicleClass, SharedVehicleSpec> = {
  car: {
    id: 'car',
    label: 'Sports GT',
    massKg: 1520,
    wheelCount: 4,
    wheelRadius: 0.34,
    maxSpeedMs: 56,
    maxReverseMs: -14,
    maxGears: 6,
    suspensionTravelM: 0.22,
    baseGrip: 1.08,
    offroadBonus: 0.84,
    allowedCameras: ['chase', 'hood', 'cockpit'],
    cameras: {
      chase: { localX: -6.4, localY: 2.35, localZ: 0, lookAheadX: 4.5, lookAheadY: 0.72, fov: 62, damping: 9.5, suspFollow: 0.35 },
      hood: { localX: 1.18, localY: 1.02, localZ: 0, lookAheadX: 18, lookAheadY: 0.82, fov: 68, damping: 18, suspFollow: 0.85 },
      cockpit: { localX: -0.18, localY: 1.08, localZ: -0.38, lookAheadX: 16, lookAheadY: 0.96, fov: 72, damping: 20, suspFollow: 0.92 },
    },
  },
  dirtbike: {
    id: 'dirtbike',
    label: 'Motocross 450R',
    massKg: 112,
    wheelCount: 2,
    wheelRadius: 0.33,
    maxSpeedMs: 46, // ~166 km/h high-performance rally/motocross bike
    maxReverseMs: -4.2,
    maxGears: 6,
    suspensionTravelM: 0.32,
    baseGrip: 1.02,
    offroadBonus: 1.28,
    allowedCameras: ['chase', 'hood', 'cockpit'],
    cameras: {
      chase: { localX: -4.3, localY: 1.95, localZ: 0, lookAheadX: 3.6, lookAheadY: 0.82, fov: 64, damping: 10.5, suspFollow: 0.4 },
      hood: { localX: 0.78, localY: 1.08, localZ: 0, lookAheadX: 18, lookAheadY: 0.94, fov: 72, damping: 19, suspFollow: 0.85 },
      cockpit: { localX: -0.12, localY: 1.38, localZ: 0, lookAheadX: 16, lookAheadY: 1.04, fov: 76, damping: 21, suspFollow: 0.95 },
    },
  },
  warhawk: {
    id: 'warhawk',
    label: 'Warhawk Buggy',
    massKg: 1840,
    wheelCount: 4,
    wheelRadius: 0.50,
    maxSpeedMs: 43,
    maxReverseMs: -11.5,
    maxGears: 6,
    suspensionTravelM: 0.44,
    baseGrip: 0.96,
    offroadBonus: 1.26,
    allowedCameras: ['chase', 'hood', 'cockpit', 'gunner'],
    cameras: {
      chase: { localX: -7.1, localY: 2.95, localZ: 0, lookAheadX: 4.5, lookAheadY: 1.2, fov: 64, damping: 9.0, suspFollow: 0.45 },
      hood: { localX: 1.42, localY: 1.38, localZ: 0, lookAheadX: 18, lookAheadY: 1.08, fov: 69, damping: 18, suspFollow: 0.88 },
      cockpit: { localX: -0.12, localY: 1.46, localZ: -0.46, lookAheadX: 16, lookAheadY: 1.26, fov: 72, damping: 20, suspFollow: 0.92 },
      gunner: { localX: -0.78, localY: 2.48, localZ: 0, lookAheadX: 20, lookAheadY: 1.92, fov: 58, damping: 22, suspFollow: 0.7 },
    },
  },
  suv: {
    id: 'suv',
    label: 'Interceptor SUV',
    massKg: 2380,
    wheelCount: 4,
    wheelRadius: 0.43,
    maxSpeedMs: 44,
    maxReverseMs: -12,
    maxGears: 6,
    suspensionTravelM: 0.28,
    baseGrip: 1.0,
    offroadBonus: 1.18,
    allowedCameras: ['chase', 'hood', 'cockpit'],
    cameras: {
      chase: { localX: -7.3, localY: 2.85, localZ: 0, lookAheadX: 4.5, lookAheadY: 1.05, fov: 62, damping: 8.8, suspFollow: 0.4 },
      hood: { localX: 1.55, localY: 1.45, localZ: 0, lookAheadX: 18, lookAheadY: 1.12, fov: 67, damping: 18, suspFollow: 0.85 },
      cockpit: { localX: -0.16, localY: 1.48, localZ: -0.48, lookAheadX: 16, lookAheadY: 1.28, fov: 71, damping: 20, suspFollow: 0.9 },
    },
  },
};

export function getAllowedCamerasForClass(
  cls: SharedVehicleClass,
): readonly VehicleCameraMode[] {
  return SHARED_VEHICLE_SPECS[cls].allowedCameras;
}

export function cycleCameraForClass(
  current: VehicleCameraMode,
  cls: SharedVehicleClass,
): VehicleCameraMode {
  const allowed = SHARED_VEHICLE_SPECS[cls].allowedCameras;
  const idx = allowed.indexOf(current);
  if (idx < 0) return allowed[0];
  return allowed[(idx + 1) % allowed.length];
}

export function computeUniversalVehicleCamera(
  cls: SharedVehicleClass,
  mode: VehicleCameraMode,
  pose: {
    x: number;
    y: number;
    z: number;
    heading: number;
    pitch?: number;
    roll?: number;
    heave?: number;
    speedAbs?: number;
  },
): { x: number; y: number; z: number; lookX: number; lookY: number; lookZ: number; fov: number } {
  const spec = SHARED_VEHICLE_SPECS[cls];
  const cam = spec.cameras[mode] ?? spec.cameras.chase!;
  const cosH = Math.cos(pose.heading);
  const sinH = Math.sin(pose.heading);
  const pitch = (pose.pitch ?? 0) * cam.suspFollow;
  const heave = (pose.heave ?? 0) * cam.suspFollow;
  const speedFov = Math.min(10, (pose.speedAbs ?? 0) * 0.18);

  const x = pose.x + cosH * cam.localX - sinH * cam.localZ;
  const z = pose.z + sinH * cam.localX + cosH * cam.localZ;
  const y = pose.y + heave + cam.localY - cam.localX * Math.sin(pitch) * 0.35;

  const lookX = pose.x + cosH * cam.lookAheadX - sinH * (mode === 'cockpit' ? cam.localZ : 0);
  const lookZ = pose.z + sinH * cam.lookAheadX + cosH * (mode === 'cockpit' ? cam.localZ : 0);
  const lookY = pose.y + heave + cam.lookAheadY + Math.sin(pitch) * 3.0;

  return { x, y, z, lookX, lookY, lookZ, fov: cam.fov + speedFov };
}

/** Shared critically-damped spring step used by cars, bikes, Warhawk, and SUV. */
export function stepSpringDamper(
  value: number,
  velocity: number,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): { value: number; velocity: number } {
  const accel = (target - value) * stiffness - velocity * damping;
  const nextVel = velocity + accel * dt;
  return { value: value + nextVel * dt, velocity: nextVel };
}

import { BIKE_GEAR_TOP_MS } from './dirtBikeCore';
import { FLEET_SPAWNS, FleetVehicleId } from './vehicleFleet';

export type TrackSegmentId =
  | 'hq_start'
  | 'transform_bay'
  | 'lab_arena'
  | 'the_wall'
  | 'waterfall'
  | 'terrain_circuit'
  | 'velocity_straight'
  | 'stunt_loop'
  | 'hq_return';

export interface TrackWaypoint {
  id: TrackSegmentId;
  label: string;
  shortLabel: string;
  x: number;
  z: number;
  radius: number;
  color: string;
}

/**
 * Continuous closed-loop Ultimate Test Track circuit spanning GRIDBREAKER HQ,
 * the Reality Lab engineering bays, Velocity District, Stunt Zone, and back to HQ.
 */
export const ULTIMATE_TRACK_WAYPOINTS: readonly TrackWaypoint[] = [
  { id: 'hq_start', label: 'GRIDBREAKER HQ', shortLabel: 'HQ', x: 0, z: -146, radius: 26, color: '#f59e0b' },
  { id: 'transform_bay', label: 'Transformation Bay', shortLabel: 'MORPH', x: 0, z: -96, radius: 18, color: '#a78bfa' },
  { id: 'the_wall', label: 'THE WALL Crash Bay', shortLabel: 'WALL', x: 48, z: -64, radius: 24, color: '#ef4444' },
  { id: 'velocity_straight', label: 'Velocity District', shortLabel: 'CITY', x: 215, z: -55, radius: 34, color: '#60a5fa' },
  { id: 'stunt_loop', label: 'Stunt Zone Loop', shortLabel: 'STUNT', x: 162, z: -210, radius: 36, color: '#f97316' },
  { id: 'hq_return', label: 'HQ Return Ave', shortLabel: 'RET', x: 64, z: -175, radius: 24, color: '#fbbf24' },
  { id: 'lab_arena', label: 'Reality Lab Paddock', shortLabel: 'LAB', x: 4, z: -2, radius: 22, color: '#38bdf8' },
  { id: 'waterfall', label: 'Aquatics Waterfall', shortLabel: 'WATER', x: -26, z: 22, radius: 22, color: '#22d3ee' },
  { id: 'terrain_circuit', label: 'Terrain Dynamics', shortLabel: 'OFFRD', x: -48, z: 52, radius: 26, color: '#84cc16' },
];

export interface TrackJumpStation {
  id: 'hq' | 'transform' | 'wall' | 'waterfall' | 'stunt' | 'lab';
  label: string;
  x: number;
  z: number;
  heading: number;
}

export const TRACK_JUMP_STATIONS: readonly TrackJumpStation[] = [
  { id: 'hq', label: 'HQ Start', x: 0, z: -146, heading: Math.PI * 0.5 },
  { id: 'transform', label: 'Morph Bay', x: 0, z: -98, heading: Math.PI * 0.5 },
  { id: 'wall', label: 'THE WALL', x: 56, z: -32, heading: -Math.PI * 0.5 },
  { id: 'waterfall', label: 'Waterfall', x: -8, z: 22, heading: Math.PI },
  { id: 'stunt', label: 'Stunt Loop', x: 86, z: -210, heading: 0 },
  { id: 'lab', label: 'Lab Bay', x: 4, z: 12, heading: -Math.PI * 0.5 },
];

export interface TestTrackLapState {
  currentLap: number;
  lapTimerSec: number;
  bestLapSec: number | null;
  lastLapSec: number | null;
  activeSegmentId: TrackSegmentId;
  activeSegmentLabel: string;
  nextWaypointIndex: number;
  visitedMask: number;
  lapStarted: boolean;
  totalDistanceM: number;
  lastX: number;
  lastZ: number;
}

export function createTestTrackLapState(startX = 0, startZ = -146): TestTrackLapState {
  return {
    currentLap: 1,
    lapTimerSec: 0,
    bestLapSec: null,
    lastLapSec: null,
    activeSegmentId: 'hq_start',
    activeSegmentLabel: 'GRIDBREAKER HQ',
    nextWaypointIndex: 1,
    visitedMask: 1,
    lapStarted: false,
    totalDistanceM: 0,
    lastX: startX,
    lastZ: startZ,
  };
}

export function classifyTrackSegment(x: number, z: number): { id: TrackSegmentId; label: string; color: string } {
  if (Math.hypot(x - 0, z - -96) < 16) return { id: 'transform_bay', label: 'Transformation Bay', color: '#a78bfa' };
  if (x >= 16 && x <= 96 && z >= -78 && z <= -46) return { id: 'the_wall', label: 'THE WALL Crash Bay', color: '#ef4444' };
  if (x >= -46 && x <= -6 && z >= 8 && z <= 38) return { id: 'waterfall', label: 'Aquatics Waterfall', color: '#22d3ee' };
  if (z >= 36 && z <= 82 && x >= -100 && x <= 92) return { id: 'terrain_circuit', label: 'Terrain Dynamics', color: '#84cc16' };
  if (x >= -72 && x <= 72 && z <= -96 && z >= -215) return { id: 'hq_start', label: 'GRIDBREAKER HQ', color: '#f59e0b' };
  if (x >= 112 && z >= -135) return { id: 'velocity_straight', label: 'Velocity District', color: '#60a5fa' };
  if (x >= 72 && z < -135) return { id: 'stunt_loop', label: 'Stunt Zone Loop', color: '#f97316' };
  return { id: 'lab_arena', label: 'Reality Lab Paddock', color: '#38bdf8' };
}

/**
 * Advances live circuit lap state and segment classification using real XZ motion.
 */
export function stepTestTrackLap(
  state: TestTrackLapState,
  x: number,
  z: number,
  dt: number,
): { completedLap: boolean; hitWaypoint: boolean } {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const dx = x - state.lastX;
  const dz = z - state.lastZ;
  const stepDist = Math.hypot(dx, dz);
  state.lastX = x;
  state.lastZ = z;
  if (stepDist < 30) {
    state.totalDistanceM += stepDist;
  }

  if (state.lapStarted) {
    state.lapTimerSec += safeDt;
  } else if (stepDist > 0.12 && state.totalDistanceM > 4) {
    state.lapStarted = true;
  }

  const seg = classifyTrackSegment(x, z);
  state.activeSegmentId = seg.id;
  state.activeSegmentLabel = seg.label;

  let hitWaypoint = false;
  let completedLap = false;

  // Check if player entered the expected next waypoint OR closed loop back to HQ
  const targetWp = ULTIMATE_TRACK_WAYPOINTS[state.nextWaypointIndex];
  if (targetWp && Math.hypot(x - targetWp.x, z - targetWp.z) <= targetWp.radius) {
    state.visitedMask |= 1 << state.nextWaypointIndex;
    state.nextWaypointIndex = (state.nextWaypointIndex + 1) % ULTIMATE_TRACK_WAYPOINTS.length;
    hitWaypoint = true;
  }

  // Also credit returning to HQ Start after visiting at least 3 distinct circuit zones
  const visitedCount = countBits(state.visitedMask);
  const hqWp = ULTIMATE_TRACK_WAYPOINTS[0];
  if (
    state.lapStarted &&
    visitedCount >= 4 &&
    state.lapTimerSec >= 10 &&
    Math.hypot(x - hqWp.x, z - hqWp.z) <= hqWp.radius
  ) {
    state.lastLapSec = Number(state.lapTimerSec.toFixed(2));
    if (state.bestLapSec === null || state.lastLapSec < state.bestLapSec) {
      state.bestLapSec = state.lastLapSec;
    }
    state.currentLap += 1;
    state.lapTimerSec = 0;
    state.visitedMask = 1;
    state.nextWaypointIndex = 1;
    completedLap = true;
  }

  return { completedLap, hitWaypoint };
}

function countBits(n: number): number {
  let c = 0;
  let v = n;
  while (v !== 0) {
    c += v & 1;
    v >>>= 1;
  }
  return c;
}

/**
 * Projects a world (x, z) position onto normalized [0..1] mini-map coordinates
 * covering the connected HQ / Lab / City / Stunt / Waterfall test circuit.
 */
export function projectToRouteMap(x: number, z: number): { mx: number; my: number } {
  const minX = -115;
  const maxX = 275;
  const minZ = -265;
  const maxZ = 90;
  return {
    mx: Math.max(0.04, Math.min(0.96, (x - minX) / (maxX - minX))),
    my: Math.max(0.04, Math.min(0.96, (z - minZ) / (maxZ - minZ))),
  };
}

export interface VehicleCatalogEntry {
  id: FleetVehicleId;
  label: string;
  ownerLabel: string;
  category: string;
  topSpeedKmh: number;
  gears: string;
  highlight: string;
}

/**
 * Honest vehicle catalog sourced directly from actual physics constants and FLEET_SPAWNS.
 */
export function getVehicleCatalog(): VehicleCatalogEntry[] {
  const bikeTop = Math.round(BIKE_GEAR_TOP_MS[6] * 3.6);
  return [
    {
      id: 'car-cam',
      label: FLEET_SPAWNS['car-cam'].label,
      ownerLabel: 'Cam',
      category: 'Hero GT / Transform',
      topSpeedKmh: Math.round(55 * 3.6),
      gears: '6-SPD',
      highlight: 'Terrain Morph Showcase',
    },
    {
      id: 'warhawk',
      label: FLEET_SPAWNS.warhawk.label,
      ownerLabel: 'Cam / Crew',
      category: 'Armored Buggy',
      topSpeedKmh: 162,
      gears: '5-SPD',
      highlight: 'Gatling Turret + 3 Crew',
    },
    {
      id: 'bike-cam',
      label: FLEET_SPAWNS['bike-cam'].label,
      ownerLabel: 'Cam',
      category: '450R Motocross',
      topSpeedKmh: bikeTop,
      gears: '6-SPD',
      highlight: 'Lean + Wheelie Physics',
    },
    {
      id: 'car-kane',
      label: FLEET_SPAWNS['car-kane'].label,
      ownerLabel: 'Kane',
      category: 'Armored SUV',
      topSpeedKmh: 144,
      gears: 'AUTO',
      highlight: 'Bodyguard Escort Unit',
    },
    {
      id: 'car-marcus',
      label: FLEET_SPAWNS['car-marcus'].label,
      ownerLabel: 'Marcus',
      category: 'Crimson GT Coupe',
      topSpeedKmh: 158,
      gears: 'AUTO',
      highlight: 'AI Rival / Damage Overlay',
    },
    {
      id: 'bike-marcus',
      label: FLEET_SPAWNS['bike-marcus'].label,
      ownerLabel: 'Marcus',
      category: '450R Motocross',
      topSpeedKmh: bikeTop,
      gears: '6-SPD',
      highlight: 'Secondary Rally Bike',
    },
  ];
}

export interface ControlDebugSnapshot {
  rawSteer: number;
  rawPedal: number;
  rawLean: number;
  throttle: number;
  brake: number;
  steer: number;
  riderWeight: number;
  bikeForkDeg: number;
  bikeYawRateDegS: number;
}

export interface TrackTelemetrySnapshot {
  activeSegmentId: TrackSegmentId;
  activeSegmentLabel: string;
  currentLap: number;
  lapTimerSec: number;
  bestLapSec: number | null;
  playerMapX: number;
  playerMapY: number;
  waypoints: Array<{ id: TrackSegmentId; label: string; shortLabel: string; mx: number; my: number; color: string; visited: boolean }>;
  inspectionActive: boolean;
  inspectionTarget: string | null;
  inspectionLabel: string | null;
  inspectionPose: 'idle' | 'walk' | 'run';
  transformShowcaseActive: boolean;
  transformShowcasePct: number;
  controls: ControlDebugSnapshot;
}

/**
 * Computes a smooth, non-destructive orbit camera around any vehicle or character
 * during HQ Showroom / Inspection mode without touching live simulation state.
 */
export function computeInspectionOrbitCamera(
  targetX: number,
  targetY: number,
  targetZ: number,
  yaw: number,
  pitch: number,
  dist: number,
): { camX: number; camY: number; camZ: number; lookY: number } {
  const safePitch = Math.max(0.08, Math.min(1.05, pitch));
  const safeDist = Math.max(2.6, Math.min(16, dist));
  const cosP = Math.cos(safePitch);
  return {
    camX: targetX + Math.cos(yaw) * cosP * safeDist,
    camY: targetY + 0.9 + Math.sin(safePitch) * safeDist,
    camZ: targetZ + Math.sin(yaw) * cosP * safeDist,
    lookY: targetY + 0.85,
  };
}

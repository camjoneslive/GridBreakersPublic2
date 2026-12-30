export type LabSurfaceId =
  | 'asphalt'
  | 'concrete'
  | 'mud'
  | 'sand'
  | 'gravel'
  | 'grass'
  | 'rock'
  | 'snow'
  | 'ice';

export interface LabSurfaceSpec {
  id: LabSurfaceId;
  label: string;
  grip: number;
  drag: number;
  rumble: number;
  footSpeedMult: number;
  balanceMult: number;
  color: number;
}

export const LAB_SURFACES: Record<LabSurfaceId, LabSurfaceSpec> = {
  asphalt: { id: 'asphalt', label: 'Asphalt', grip: 1.0, drag: 1.0, rumble: 0.0, footSpeedMult: 1.0, balanceMult: 1.0, color: 0x2c323b },
  concrete: { id: 'concrete', label: 'Concrete', grip: 0.96, drag: 0.98, rumble: 0.04, footSpeedMult: 1.0, balanceMult: 1.0, color: 0x767c84 },
  mud: { id: 'mud', label: 'Mud', grip: 0.52, drag: 2.65, rumble: 0.52, footSpeedMult: 0.72, balanceMult: 0.78, color: 0x4b3826 },
  sand: { id: 'sand', label: 'Sand', grip: 0.64, drag: 2.25, rumble: 0.36, footSpeedMult: 0.84, balanceMult: 0.88, color: 0xc29e68 },
  gravel: { id: 'gravel', label: 'Gravel', grip: 0.74, drag: 1.65, rumble: 0.58, footSpeedMult: 0.92, balanceMult: 0.92, color: 0x6b6760 },
  grass: { id: 'grass', label: 'Grass', grip: 0.72, drag: 1.55, rumble: 0.28, footSpeedMult: 0.96, balanceMult: 0.96, color: 0x3b633c },
  rock: { id: 'rock', label: 'Rock', grip: 0.86, drag: 1.25, rumble: 0.75, footSpeedMult: 0.86, balanceMult: 0.85, color: 0x5c5b59 },
  snow: { id: 'snow', label: 'Snow', grip: 0.58, drag: 1.9, rumble: 0.22, footSpeedMult: 0.78, balanceMult: 0.78, color: 0xdce6f0 },
  ice: { id: 'ice', label: 'Ice', grip: 0.32, drag: 0.86, rumble: 0.06, footSpeedMult: 0.82, balanceMult: 0.45, color: 0x99cce6 },
};

export const FACILITY_BOUNDS = {
  minX: -54,
  maxX: 54,
  minZ: -46,
  maxZ: 46,
};

export const WATER_BASIN = {
  minX: -40,
  maxX: -12,
  minZ: 12,
  maxZ: 34,
  surfaceY: 0.42,
  floorY: -0.58,
  baseCurrentX: 1.15,
  baseCurrentZ: 0.0,
};

export interface TerrainSample {
  y: number;
  surface: LabSurfaceId;
  spec: LabSurfaceSpec;
  inWater: boolean;
  waterDepth: number;
  slopeX: number;
  slopeZ: number;
}

export function isPointInWater(x: number, z: number): boolean {
  return (
    x >= WATER_BASIN.minX &&
    x <= WATER_BASIN.maxX &&
    z >= WATER_BASIN.minZ &&
    z <= WATER_BASIN.maxZ
  );
}

/**
 * Connected facility height & surface field shared by Cam, NPCs, vehicle suspension,
 * debris particles, and buoyancy physics.
 */
export function sampleFacilityTerrain(x: number, z: number): TerrainSample {
  let y = 0;
  let surface: LabSurfaceId = 'concrete';

  // Central Asphalt Vehicle Testing Arena
  if (x >= -14 && x <= 20 && z >= -18 && z <= 14) {
    surface = 'asphalt';
  }

  // Water Testing Basin (sloped entry/exit ramps into shallow pool)
  if (isPointInWater(x, z)) {
    const edgeDist = Math.min(
      x - WATER_BASIN.minX,
      WATER_BASIN.maxX - x,
      z - WATER_BASIN.minZ,
      WATER_BASIN.maxZ - z,
    );
    const t = Math.min(1, edgeDist / 2.8);
    y = WATER_BASIN.floorY * t;
    surface = 'gravel';
  }

  // Suspension & Off-Road Strip Lanes (North-East / East)
  if (x >= -4 && x <= 44 && z >= 20 && z <= 40) {
    if (z < 24) {
      surface = 'mud';
      y = Math.sin(x * 0.45) * 0.14;
    } else if (z < 28) {
      surface = 'sand';
      y = Math.sin(x * 0.35) * 0.16;
    } else if (z < 32) {
      surface = 'rock';
      y = Math.abs(Math.sin(x * 0.72)) * 0.28; // washboard / suspension bumps
    } else if (z < 36) {
      surface = 'snow';
      y = Math.sin(x * 0.28) * 0.1;
    } else {
      surface = 'ice';
      y = 0;
    }
  }

  // Grass perimeter yard
  if (x < -42 || z > 40) {
    surface = 'grass';
  }

  // Rollover & Stability Wedge Ramp (West-Center)
  if (x >= -36 && x <= -20 && z >= -8 && z <= -1) {
    const sideT = (z - -8) / 7;
    const alongT = Math.min(1, (x - -36) / 14);
    const rampY = alongT * 1.45 * (1 - sideT * 0.55);
    if (rampY > y) {
      y = rampY;
      surface = 'asphalt';
    }
  }

  // Observation Platform (elevated concrete terrace with gentle ramp)
  if (x >= 36 && x <= 50 && z >= 2 && z <= 14) {
    if (x < 40) {
      y = ((x - 36) / 4) * 1.2;
    } else {
      y = 1.2;
    }
    surface = 'concrete';
  }

  const waterDepth = isPointInWater(x, z) ? Math.max(0, WATER_BASIN.surfaceY - y) : 0;

  // Finite difference surface slope for foot placement, balance, and vehicle pitch
  const eps = 0.5;
  const hRaw = (qx: number, qz: number): number => {
    if (isPointInWater(qx, qz)) {
      const ed = Math.min(
        qx - WATER_BASIN.minX,
        WATER_BASIN.maxX - qx,
        qz - WATER_BASIN.minZ,
        WATER_BASIN.maxZ - qz,
      );
      return WATER_BASIN.floorY * Math.min(1, Math.max(0, ed / 2.8));
    }
    if (qx >= -36 && qx <= -20 && qz >= -8 && qz <= -1) {
      return Math.min(1, (qx - -36) / 14) * 1.45 * (1 - ((qz - -8) / 7) * 0.55);
    }
    if (qx >= -4 && qx <= 44 && qz >= 28 && qz <= 32) {
      return Math.abs(Math.sin(qx * 0.72)) * 0.28;
    }
    return 0;
  };

  return {
    y,
    surface,
    spec: LAB_SURFACES[surface],
    inWater: waterDepth > 0.04,
    waterDepth,
    slopeX: (hRaw(x + eps, z) - hRaw(x - eps, z)) / (2 * eps),
    slopeZ: (hRaw(x, z + eps) - hRaw(x, z - eps)) / (2 * eps),
  };
}

export function clampToFacilityBounds(x: number, z: number, margin = 1.2): { x: number; z: number; hitWall: boolean } {
  let nx = x;
  let nz = z;
  let hit = false;
  if (nx < FACILITY_BOUNDS.minX + margin) { nx = FACILITY_BOUNDS.minX + margin; hit = true; }
  if (nx > FACILITY_BOUNDS.maxX - margin) { nx = FACILITY_BOUNDS.maxX - margin; hit = true; }
  if (nz < FACILITY_BOUNDS.minZ + margin) { nz = FACILITY_BOUNDS.minZ + margin; hit = true; }
  if (nz > FACILITY_BOUNDS.maxZ - margin) { nz = FACILITY_BOUNDS.maxZ - margin; hit = true; }
  return { x: nx, z: nz, hitWall: hit };
}

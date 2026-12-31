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
  particleColor: number;
  footstepVolume: number;
}

export const LAB_SURFACES: Record<LabSurfaceId, LabSurfaceSpec> = {
  asphalt: { id: 'asphalt', label: 'Asphalt', grip: 1.0, drag: 1.0, rumble: 0.0, footSpeedMult: 1.0, balanceMult: 1.0, color: 0x2c323b, particleColor: 0x94a3b8, footstepVolume: 0.14 },
  concrete: { id: 'concrete', label: 'Concrete', grip: 0.96, drag: 0.98, rumble: 0.04, footSpeedMult: 1.0, balanceMult: 1.0, color: 0x767c84, particleColor: 0xcbd5e1, footstepVolume: 0.16 },
  mud: { id: 'mud', label: 'Mud', grip: 0.52, drag: 2.65, rumble: 0.52, footSpeedMult: 0.72, balanceMult: 0.78, color: 0x4b3826, particleColor: 0x5c4028, footstepVolume: 0.22 },
  sand: { id: 'sand', label: 'Sand', grip: 0.64, drag: 2.25, rumble: 0.36, footSpeedMult: 0.84, balanceMult: 0.88, color: 0xc29e68, particleColor: 0xd6b77f, footstepVolume: 0.15 },
  gravel: { id: 'gravel', label: 'Gravel', grip: 0.74, drag: 1.65, rumble: 0.58, footSpeedMult: 0.92, balanceMult: 0.92, color: 0x6b6760, particleColor: 0x9c958c, footstepVolume: 0.24 },
  grass: { id: 'grass', label: 'Grass', grip: 0.72, drag: 1.55, rumble: 0.28, footSpeedMult: 0.96, balanceMult: 0.96, color: 0x3b633c, particleColor: 0x5a8c4a, footstepVolume: 0.1 },
  rock: { id: 'rock', label: 'Rock', grip: 0.86, drag: 1.25, rumble: 0.75, footSpeedMult: 0.86, balanceMult: 0.85, color: 0x5c5b59, particleColor: 0x7d7b77, footstepVolume: 0.2 },
  snow: { id: 'snow', label: 'Snow', grip: 0.58, drag: 1.9, rumble: 0.22, footSpeedMult: 0.78, balanceMult: 0.78, color: 0xdce6f0, particleColor: 0xf1f5f9, footstepVolume: 0.12 },
  ice: { id: 'ice', label: 'Ice', grip: 0.32, drag: 0.86, rumble: 0.06, footSpeedMult: 0.82, balanceMult: 0.45, color: 0x99cce6, particleColor: 0xdff2ff, footstepVolume: 0.18 },
};

/** Expanded 220m × 170m open-world proving ground */
export const FACILITY_BOUNDS = {
  minX: -110,
  maxX: 110,
  minZ: -85,
  maxZ: 85,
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

export const SKIDPAD = {
  cx: -72,
  cz: 4,
  radius: 24,
};

export const HIGH_SPEED_STRAIGHT = {
  minX: -98,
  maxX: 98,
  minZ: -64,
  maxZ: -46,
};

export interface TerrainSample {
  y: number;
  surface: LabSurfaceId;
  spec: LabSurfaceSpec;
  inWater: boolean;
  waterDepth: number;
  slopeX: number;
  slopeZ: number;
  isSoftLanding: boolean;
}

export function isPointInWater(x: number, z: number): boolean {
  return (
    x >= WATER_BASIN.minX &&
    x <= WATER_BASIN.maxX &&
    z >= WATER_BASIN.minZ &&
    z <= WATER_BASIN.maxZ
  );
}

function sampleHeightOnly(x: number, z: number): {
  y: number;
  surface: LabSurfaceId;
  isSoftLanding: boolean;
} {
  let y = 0;
  let surface: LabSurfaceId = 'concrete';
  let isSoftLanding = false;

  // High-Speed Proving Straight (North edge of facility)
  if (
    x >= HIGH_SPEED_STRAIGHT.minX &&
    x <= HIGH_SPEED_STRAIGHT.maxX &&
    z >= HIGH_SPEED_STRAIGHT.minZ &&
    z <= HIGH_SPEED_STRAIGHT.maxZ
  ) {
    surface = 'asphalt';
  }

  // Central Asphalt Vehicle Testing Arena + 4-vehicle inspection paddock
  if (x >= -16 && x <= 24 && z >= -18 && z <= 16) {
    surface = 'asphalt';
  }

  // West Skidpad / Donut Circle
  const skidDist = Math.hypot(x - SKIDPAD.cx, z - SKIDPAD.cz);
  if (skidDist <= SKIDPAD.radius) {
    surface = 'asphalt';
  }

  // Grass outer perimeter yards
  if (x < -46 && skidDist > SKIDPAD.radius + 2 && (z < HIGH_SPEED_STRAIGHT.minZ || z > HIGH_SPEED_STRAIGHT.maxZ)) {
    surface = 'grass';
  }
  if (x > 76 || z > 58 || z < -68) {
    surface = 'grass';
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

  // Suspension & Off-Road Strip Lanes (East/South-East)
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

  // Extended South Off-Road Gravel & Dirt Mounds Course (ideal for dirt bikes!)
  if (x >= -36 && x <= 48 && z >= 44 && z <= 56) {
    surface = x < 8 ? 'gravel' : 'mud';
    const mound1 = Math.max(0, 1 - Math.hypot(x - -20, z - 50) / 7.5) * 1.65;
    const mound2 = Math.max(0, 1 - Math.hypot(x - 0, z - 50) / 8.5) * 2.1;
    const mound3 = Math.max(0, 1 - Math.hypot(x - 24, z - 50) / 8.0) * 1.85;
    y = Math.max(y, mound1, mound2, mound3);
  }

  // South-West Gravel Rally Switchback / Mud Pit Run
  if (x >= -90 && x <= -44 && z >= 38 && z <= 58) {
    surface = z < 48 ? 'gravel' : 'sand';
    y = Math.max(y, Math.sin(x * 0.24) * 0.22 + 0.12);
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

  // Triple Jump Ramp Course (North-East of Main Arena, aimed along +X)
  const checkJumpRamp = (rx: number, rz: number, len: number, wid: number, height: number) => {
    if (x >= rx && x <= rx + len && z >= rz - wid * 0.5 && z <= rz + wid * 0.5) {
      const rampY = ((x - rx) / len) * height;
      if (rampY > y) {
        y = rampY;
        surface = 'concrete';
      }
    }
  };
  checkJumpRamp(48, 36, 9, 4.5, 1.55); // Small bike/car ramp
  checkJumpRamp(60, 36, 11, 5.2, 2.65); // Medium jump ramp
  checkJumpRamp(74, 36, 13, 6.0, 3.85); // Big air ramp

  // High-Speed Crash Test Straight Lane (North-West ramp / downhill test)
  if (x >= -88 && x <= -60 && z >= -42 && z <= -32) {
    const t = Math.min(1, Math.max(0, (-60 - x) / 28));
    const hillY = t * 4.2;
    if (hillY > y) {
      y = hillY;
      surface = 'concrete';
    }
  }

  // Observation Platform (elevated concrete terrace with gentle ramp)
  if (x >= 36 && x <= 52 && z >= 2 && z <= 16) {
    const obsY = x < 40 ? ((x - 36) / 4) * 1.4 : 1.4;
    if (obsY > y) {
      y = obsY;
      surface = 'concrete';
    }
  }

  // Human Physics Fall/Recovery Tower + Soft Landing Mat (East Arena)
  if (x >= 58 && x <= 70 && z >= -18 && z <= -2) {
    if (z >= -18 && z < -13) {
      y = Math.max(y, 1.8);
      surface = 'concrete';
    } else if (z >= -13 && z < -8) {
      y = Math.max(y, 3.4);
      surface = 'concrete';
    } else if (z >= -8 && z <= -2) {
      // Soft safety foam landing mat at base
      y = Math.max(y, 0.25);
      surface = 'grass';
      isSoftLanding = true;
    }
  }

  // Suspension / Locomotion Staircase (East-Center)
  if (x >= 56 && x <= 72 && z >= 14 && z <= 22) {
    const stepIdx = Math.floor(((x - 56) / 16) * 8);
    y = Math.max(y, Math.min(2.2, stepIdx * 0.28));
    surface = 'concrete';
  }

  // Terrain Dynamics Circuit: Continuous Whoops & Alternating Suspension Ruts (West-North Loop)
  if (x >= -92 && x <= -48 && z >= -26 && z <= -16) {
    surface = 'gravel';
    const whoop = Math.max(0, Math.sin((x + 92) * 0.72)) * 0.62;
    const altRut = Math.sin((x + 92) * 0.55 + (z > -21 ? Math.PI : 0)) * 0.24;
    y = Math.max(y, Math.max(0, whoop + altRut));
  }

  // Terrain Dynamics Circuit: Articulated Rock Garden Crawl (South-East connector)
  if (x >= 52 && x <= 84 && z >= 46 && z <= 60) {
    surface = 'rock';
    const rockWave =
      Math.max(0, Math.sin(x * 0.85) * Math.cos(z * 0.75)) * 0.58 +
      Math.max(0, Math.sin(x * 1.4 + 0.9) * Math.sin(z * 1.2)) * 0.32;
    y = Math.max(y, rockWave);
  }

  // Terrain Dynamics Circuit: Off-Camber Banked Corner (South-West bend connecting straight to mud/sand)
  const bankDx = x - -80;
  const bankDz = z - 30;
  const bankDist = Math.hypot(bankDx, bankDz);
  if (bankDist >= 10 && bankDist <= 22 && z > 18 && x < -62) {
    surface = 'sand';
    const radialT = (bankDist - 10) / 12;
    y = Math.max(y, radialT * 1.85);
  }

  // Terrain Dynamics Circuit: Rough Cracked Asphalt Strip connecting main arena to straight
  if (x >= -46 && x <= -20 && z >= -42 && z <= -28) {
    surface = 'asphalt';
    const crackBump = Math.sin(x * 1.15) * Math.cos(z * 0.92) * 0.09;
    y = Math.max(y, crackBump > 0 ? crackBump : 0);
  }

  return { y, surface, isSoftLanding };
}

/**
 * Connected facility height & surface field shared by Cam, NPCs, all 4 vehicles,
 * debris particles, footsteps, and buoyancy physics.
 */
export function sampleFacilityTerrain(x: number, z: number): TerrainSample {
  const base = sampleHeightOnly(x, z);
  const waterDepth = isPointInWater(x, z) ? Math.max(0, WATER_BASIN.surfaceY - base.y) : 0;

  const eps = 0.5;
  const hXP = sampleHeightOnly(x + eps, z).y;
  const hXM = sampleHeightOnly(x - eps, z).y;
  const hZP = sampleHeightOnly(x, z + eps).y;
  const hZM = sampleHeightOnly(x, z - eps).y;

  return {
    y: base.y,
    surface: base.surface,
    spec: LAB_SURFACES[base.surface],
    inWater: waterDepth > 0.04,
    waterDepth,
    slopeX: (hXP - hXM) / (2 * eps),
    slopeZ: (hZP - hZM) / (2 * eps),
    isSoftLanding: base.isSoftLanding,
  };
}

export function clampToFacilityBounds(
  x: number,
  z: number,
  margin = 1.2,
): { x: number; z: number; hitWall: boolean } {
  let nx = x;
  let nz = z;
  let hit = false;
  if (nx < FACILITY_BOUNDS.minX + margin) { nx = FACILITY_BOUNDS.minX + margin; hit = true; }
  if (nx > FACILITY_BOUNDS.maxX - margin) { nx = FACILITY_BOUNDS.maxX - margin; hit = true; }
  if (nz < FACILITY_BOUNDS.minZ + margin) { nz = FACILITY_BOUNDS.minZ + margin; hit = true; }
  if (nz > FACILITY_BOUNDS.maxZ - margin) { nz = FACILITY_BOUNDS.maxZ - margin; hit = true; }
  return { x: nx, z: nz, hitWall: hit };
}

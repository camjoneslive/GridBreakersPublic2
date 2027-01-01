import { LAB_SURFACES, LabSurfaceId, sampleFacilityTerrain, TerrainSample } from './environmentCore';

export type WorldRegionId = 'hq' | 'lab' | 'city' | 'stunt' | 'outlands';
export type StreamTier = 'full' | 'lod' | 'culled';

export interface WorldRegionDef {
  id: WorldRegionId;
  name: string;
  shortLabel: string;
  tagline: string;
  centerX: number;
  centerZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  fullRadius: number;
  lodRadius: number;
  accentHex: number;
  roadSpawnX: number;
  roadSpawnZ: number;
}

/**
 * Connected 720m × 720m continuous GRIDBREAKER Open World:
 * - Reality Lab stays at its exact original coords (-110..110, -85..85)
 * - GRIDBREAKER HQ sits just North-Center connecting all 4 other regions by wide paved avenues
 * - Velocity District (modern city) extends East (x: 112..340)
 * - Stunt Zone (extreme engineered park w/ 360 loop) sits North-East (x: 40..300, z: -340..-130)
 * - The Outlands (mountains, canyon, forest, river, ruins) wraps West & South!
 */
export const CONNECTED_WORLD_BOUNDS = {
  minX: -350,
  maxX: 350,
  minZ: -350,
  maxZ: 350,
};

export const WORLD_REGIONS: Record<WorldRegionId, WorldRegionDef> = {
  lab: {
    id: 'lab',
    name: 'Reality Lab',
    shortLabel: 'LAB',
    tagline: 'Physics & Destruction Proving Grounds',
    centerX: 0,
    centerZ: 0,
    minX: -110,
    maxX: 110,
    minZ: -85,
    maxZ: 85,
    fullRadius: 210,
    lodRadius: 420,
    accentHex: 0x38bdf8,
    roadSpawnX: 0,
    roadSpawnZ: -74,
  },
  hq: {
    id: 'hq',
    name: 'GRIDBREAKER HQ',
    shortLabel: 'HQ',
    tagline: 'Central Command, Showroom & Vehicle Hub',
    centerX: 0,
    centerZ: -158,
    minX: -72,
    maxX: 72,
    minZ: -215,
    maxZ: -86,
    fullRadius: 190,
    lodRadius: 420,
    accentHex: 0xf59e0b,
    roadSpawnX: 0,
    roadSpawnZ: -145,
  },
  city: {
    id: 'city',
    name: 'Velocity District',
    shortLabel: 'CITY',
    tagline: 'Modern Skyline, Avenues & Traffic Loop',
    centerX: 222,
    centerZ: -10,
    minX: 112,
    maxX: 345,
    minZ: -135,
    maxZ: 155,
    fullRadius: 230,
    lodRadius: 500,
    accentHex: 0x60a5fa,
    roadSpawnX: 165,
    roadSpawnZ: -55,
  },
  stunt: {
    id: 'stunt',
    name: 'Stunt Zone',
    shortLabel: 'STUNT',
    tagline: 'Mega Ramps, 360° Loop & Moto Park',
    centerX: 165,
    centerZ: -238,
    minX: 74,
    maxX: 325,
    minZ: -340,
    maxZ: -136,
    fullRadius: 220,
    lodRadius: 480,
    accentHex: 0xf97316,
    roadSpawnX: 132,
    roadSpawnZ: -195,
  },
  outlands: {
    id: 'outlands',
    name: 'The Outlands',
    shortLabel: 'OUTLANDS',
    tagline: 'Canyons, Dunes, Pines & Abandoned Outpost',
    centerX: -225,
    centerZ: 85,
    minX: -350,
    maxX: -111,
    minZ: -340,
    maxZ: 345,
    fullRadius: 260,
    lodRadius: 540,
    accentHex: 0x84cc16,
    roadSpawnX: -145,
    roadSpawnZ: -55,
  },
};

export const WORLD_REGION_LIST: readonly WorldRegionDef[] = [
  WORLD_REGIONS.hq,
  WORLD_REGIONS.lab,
  WORLD_REGIONS.city,
  WORLD_REGIONS.stunt,
  WORLD_REGIONS.outlands,
];

export function getRegionAt(x: number, z: number): WorldRegionDef {
  if (x >= -110 && x <= 110 && z >= -85 && z <= 85) return WORLD_REGIONS.lab;
  if (x >= -72 && x <= 72 && z >= -215 && z < -85) return WORLD_REGIONS.hq;
  if (x > 110 && z >= -135 && z <= 155) return WORLD_REGIONS.city;
  if (x >= 72 && z < -135) return WORLD_REGIONS.stunt;
  return WORLD_REGIONS.outlands;
}

export function getRegionStreamTier(camX: number, camZ: number, regionId: WorldRegionId): StreamTier {
  const reg = WORLD_REGIONS[regionId];
  const dist = Math.hypot(camX - reg.centerX, camZ - reg.centerZ);
  if (dist <= reg.fullRadius) return 'full';
  if (dist <= reg.lodRadius) return 'lod';
  return 'culled';
}

export function isOnConnectingHighway(x: number, z: number): boolean {
  // Main North-South spine connecting HQ <-> Reality Lab <-> South Outlands Rim
  if (Math.abs(x) <= 9.5 && z >= -215 && z <= 220) return true;
  // East-West Velocity Expressway connecting Outlands <-> Lab High-Speed Straight <-> City
  if (Math.abs(z - -55) <= 9.5 && x >= -270 && x <= 315) return true;
  // Stunt Zone Connector Avenue (HQ East -> Stunt Zone -> City North)
  if (Math.abs(z - -175) <= 8.5 && x >= 0 && x <= 235) return true;
  if (Math.abs(x - 215) <= 9.5 && z >= -245 && z <= 120) return true;
  // South Perimeter Outlands/City Loop Road
  if (Math.abs(z - 125) <= 8.5 && x >= -215 && x <= 255) return true;
  return false;
}

function sampleOuterTerrainHeight(x: number, z: number): {
  y: number;
  surface: LabSurfaceId;
  inWater: boolean;
  waterDepth: number;
} {
  // Smooth connecting highways always sit flat at y = 0 for uninterrupted high-speed travel
  if (isOnConnectingHighway(x, z)) {
    return { y: 0, surface: 'asphalt', inWater: false, waterDepth: 0 };
  }

  // GRIDBREAKER HQ central concrete plaza
  if (x >= -64 && x <= 64 && z >= -208 && z <= -94) {
    return { y: 0, surface: 'concrete', inWater: false, waterDepth: 0 };
  }

  // Velocity District city grid (flat urban tarmac & sidewalks)
  if (x > 112 && x <= 332 && z >= -128 && z <= 148) {
    // East waterfront highway park strip
    const isPark = x >= 278 && z >= -35 && z <= 55;
    return { y: 0, surface: isPark ? 'grass' : 'asphalt', inWater: false, waterDepth: 0 };
  }

  // Stunt Zone engineered park pad with mega jump ramps & landing decks
  if (x >= 76 && x <= 310 && z >= -330 && z <= -140) {
    let sy = 0;
    let surf: LabSurfaceId = 'concrete';
    const checkRamp = (rx: number, rz: number, len: number, wid: number, h: number) => {
      if (x >= rx && x <= rx + len && z >= rz - wid * 0.5 && z <= rz + wid * 0.5) {
        const t = (x - rx) / len;
        const ry = t * h;
        if (ry > sy) {
          sy = ry;
          surf = 'concrete';
        }
      }
    };
    // Big engineered ramps flanking the loop runway
    checkRamp(96, -210, 22, 10, 6.2);
    checkRamp(126, -210, 20, 10, 5.2); // descending catch ramp approx flat crest
    checkRamp(102, -268, 16, 7.5, 4.4); // Moto freestyle kicker
    checkRamp(156, -282, 24, 11, 7.4); // Giant launch ramp
    // Gentle dirt moto berm track on north side of Stunt Zone
    if (z < -290 && x > 100 && x < 245) {
      const wave = Math.max(0, Math.sin((x - 100) * 0.14)) * 1.45;
      if (wave > sy) {
        sy = wave;
        surf = 'gravel';
      }
    }
    return { y: sy, surface: surf, inWater: false, waterDepth: 0 };
  }

  // The Outlands: natural desert/canyon/mountain/pine hills + shallow oasis river crossing
  const edgeFadeX = Math.min(1, Math.max(0, (Math.abs(x) - 114) / 26));
  const edgeFadeZ = Math.min(1, Math.max(0, (Math.abs(z) - 92) / 26));
  const fade = Math.max(edgeFadeX, edgeFadeZ);

  const dune = (Math.sin(x * 0.028) * Math.cos(z * 0.024) + 1) * 2.8;
  const ridge = Math.pow(Math.max(0, Math.sin(x * 0.017 + 1.2) * Math.cos(z * 0.015 - 0.5)), 2) * 14.0;
  // Rim mountains near world borders
  const rimDist = Math.max(Math.abs(x), Math.abs(z));
  const rimLift = rimDist > 265 ? Math.pow((rimDist - 265) / 85, 1.65) * 24 : 0;

  let y = (dune + ridge + rimLift) * fade;
  let surface: LabSurfaceId = y > 9 ? 'rock' : z < -40 ? 'sand' : x < -175 ? 'sand' : 'grass';

  // Outlands Shallow Oasis Lake (South-West crossing for Warhawk & Dirt Bike splashes)
  const lakeDist = Math.hypot(x - -195, z - 62);
  let inWater = false;
  let waterDepth = 0;
  if (lakeDist < 34) {
    const t = Math.max(0, 1 - lakeDist / 34);
    y = -0.85 * t;
    surface = 'sand';
    waterDepth = Math.max(0, 0.25 - y);
    inWater = waterDepth > 0.04;
  }

  // Abandoned desert outpost flat pad (West-North Outlands)
  if (x >= -265 && x <= -205 && z >= -195 && z <= -135) {
    y = 0;
    surface = 'gravel';
  }

  return { y, surface, inWater, waterDepth };
}

/**
 * Shared connected world terrain sampler:
 * Delegates 1:1 to `sampleFacilityTerrain` inside the original Reality Lab bounds
 * so ALL existing Reality Lab physics, ramps, water basin, and tests stay exact!
 */
export function sampleConnectedWorldTerrain(x: number, z: number): TerrainSample {
  if (x >= -108 && x <= 108 && z >= -83 && z <= 83) {
    // Keep the 4 perimeter highway exit aprons smooth asphalt instead of grass seam
    if ((Math.abs(x) > 78 || Math.abs(z) > 64) && isOnConnectingHighway(x, z)) {
      return {
        y: 0,
        surface: 'asphalt',
        spec: LAB_SURFACES.asphalt,
        inWater: false,
        waterDepth: 0,
        slopeX: 0,
        slopeZ: 0,
        isSoftLanding: false,
      };
    }
    return sampleFacilityTerrain(x, z);
  }
  const base = sampleOuterTerrainHeight(x, z);
  const eps = 1.0;
  const hXP = sampleOuterTerrainHeight(x + eps, z).y;
  const hXM = sampleOuterTerrainHeight(x - eps, z).y;
  const hZP = sampleOuterTerrainHeight(x, z + eps).y;
  const hZM = sampleOuterTerrainHeight(x, z - eps).y;
  return {
    y: base.y,
    surface: base.surface,
    spec: LAB_SURFACES[base.surface],
    inWater: base.inWater,
    waterDepth: base.waterDepth,
    slopeX: (hXP - hXM) / (2 * eps),
    slopeZ: (hZP - hZM) / (2 * eps),
    isSoftLanding: false,
  };
}

export function clampToConnectedWorldBounds(
  x: number,
  z: number,
  margin = 2.0,
): { x: number; z: number; hitWall: boolean } {
  let nx = x;
  let nz = z;
  let hit = false;
  if (nx < CONNECTED_WORLD_BOUNDS.minX + margin) { nx = CONNECTED_WORLD_BOUNDS.minX + margin; hit = true; }
  if (nx > CONNECTED_WORLD_BOUNDS.maxX - margin) { nx = CONNECTED_WORLD_BOUNDS.maxX - margin; hit = true; }
  if (nz < CONNECTED_WORLD_BOUNDS.minZ + margin) { nz = CONNECTED_WORLD_BOUNDS.minZ + margin; hit = true; }
  if (nz > CONNECTED_WORLD_BOUNDS.maxZ - margin) { nz = CONNECTED_WORLD_BOUNDS.maxZ - margin; hit = true; }
  return { x: nx, z: nz, hitWall: hit };
}

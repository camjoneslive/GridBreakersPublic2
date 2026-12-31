export type MaterialId =
  | 'drywall'
  | 'wood'
  | 'brick'
  | 'concrete'
  | 'steel'
  | 'glass'
  | 'rubber'
  | 'plastic'
  | 'aluminum'
  | 'stone'
  | 'fabric'
  | 'composite';

export interface MaterialSpec {
  id: MaterialId;
  name: string;
  density: number; // kg/m^3
  hardness: number; // 0..10
  strength: number; // base structural resistance
  elasticity: number; // restitution 0..1
  flexibility: number; // bend factor before crack/break
  friction: number; // 0..1.5
  deformThreshold: number; // J / impact impulse equivalent
  breakThreshold: number;
  fragmentCount: number;
  color: number;
  roughness: number;
  metalness: number;
  opacity?: number;
  buoyancyFactor: number; // >1 floats in water, <1 sinks
}

export const MATTER_SPECS: Record<MaterialId, MaterialSpec> = {
  drywall: {
    id: 'drywall',
    name: 'Drywall',
    density: 720,
    hardness: 1.5,
    strength: 38,
    elasticity: 0.08,
    flexibility: 0.15,
    friction: 0.65,
    deformThreshold: 14,
    breakThreshold: 34,
    fragmentCount: 8,
    color: 0xd8d3c8,
    roughness: 0.94,
    metalness: 0.0,
    buoyancyFactor: 0.72,
  },
  wood: {
    id: 'wood',
    name: 'Wood',
    density: 620,
    hardness: 3.4,
    strength: 85,
    elasticity: 0.22,
    flexibility: 0.48,
    friction: 0.62,
    deformThreshold: 28,
    breakThreshold: 76,
    fragmentCount: 7,
    color: 0x9b6b3e,
    roughness: 0.82,
    metalness: 0.02,
    buoyancyFactor: 1.48,
  },
  brick: {
    id: 'brick',
    name: 'Brick',
    density: 1920,
    hardness: 6.2,
    strength: 120,
    elasticity: 0.12,
    flexibility: 0.06,
    friction: 0.78,
    deformThreshold: 40,
    breakThreshold: 108,
    fragmentCount: 9,
    color: 0x9c4534,
    roughness: 0.88,
    metalness: 0.02,
    buoyancyFactor: 0.52,
  },
  concrete: {
    id: 'concrete',
    name: 'Concrete',
    density: 2350,
    hardness: 7.8,
    strength: 220,
    elasticity: 0.1,
    flexibility: 0.04,
    friction: 0.84,
    deformThreshold: 72,
    breakThreshold: 210,
    fragmentCount: 8,
    color: 0x868b90,
    roughness: 0.92,
    metalness: 0.05,
    buoyancyFactor: 0.42,
  },
  steel: {
    id: 'steel',
    name: 'Steel',
    density: 7850,
    hardness: 9.2,
    strength: 420,
    elasticity: 0.28,
    flexibility: 0.34,
    friction: 0.48,
    deformThreshold: 130,
    breakThreshold: 380,
    fragmentCount: 5,
    color: 0x5c6672,
    roughness: 0.34,
    metalness: 0.86,
    buoyancyFactor: 0.12,
  },
  glass: {
    id: 'glass',
    name: 'Glass',
    density: 2500,
    hardness: 5.5,
    strength: 24,
    elasticity: 0.16,
    flexibility: 0.02,
    friction: 0.28,
    deformThreshold: 8,
    breakThreshold: 20,
    fragmentCount: 12,
    color: 0x9fd8f0,
    roughness: 0.08,
    metalness: 0.15,
    opacity: 0.44,
    buoyancyFactor: 0.4,
  },
  rubber: {
    id: 'rubber',
    name: 'Rubber',
    density: 1120,
    hardness: 2.0,
    strength: 180,
    elasticity: 0.78,
    flexibility: 0.9,
    friction: 1.05,
    deformThreshold: 24,
    breakThreshold: 220,
    fragmentCount: 4,
    color: 0x202328,
    roughness: 0.86,
    metalness: 0.02,
    buoyancyFactor: 0.96,
  },
  plastic: {
    id: 'plastic',
    name: 'Plastic',
    density: 920,
    hardness: 3.1,
    strength: 62,
    elasticity: 0.42,
    flexibility: 0.65,
    friction: 0.42,
    deformThreshold: 18,
    breakThreshold: 56,
    fragmentCount: 6,
    color: 0xeb6e1f,
    roughness: 0.38,
    metalness: 0.06,
    buoyancyFactor: 1.15,
  },
  aluminum: {
    id: 'aluminum',
    name: 'Aluminum',
    density: 2700,
    hardness: 6.4,
    strength: 195,
    elasticity: 0.24,
    flexibility: 0.52,
    friction: 0.44,
    deformThreshold: 58,
    breakThreshold: 185,
    fragmentCount: 5,
    color: 0xbac3cd,
    roughness: 0.28,
    metalness: 0.88,
    buoyancyFactor: 0.37,
  },
  stone: {
    id: 'stone',
    name: 'Stone',
    density: 2600,
    hardness: 8.1,
    strength: 205,
    elasticity: 0.14,
    flexibility: 0.03,
    friction: 0.82,
    deformThreshold: 68,
    breakThreshold: 190,
    fragmentCount: 8,
    color: 0x6f6e6a,
    roughness: 0.95,
    metalness: 0.04,
    buoyancyFactor: 0.38,
  },
  fabric: {
    id: 'fabric',
    name: 'Fabric',
    density: 320,
    hardness: 0.6,
    strength: 28,
    elasticity: 0.2,
    flexibility: 0.96,
    friction: 0.72,
    deformThreshold: 6,
    breakThreshold: 26,
    fragmentCount: 6,
    color: 0x526554,
    roughness: 0.96,
    metalness: 0.0,
    buoyancyFactor: 1.35,
  },
  composite: {
    id: 'composite',
    name: 'Composite',
    density: 1580,
    hardness: 8.4,
    strength: 310,
    elasticity: 0.3,
    flexibility: 0.42,
    friction: 0.52,
    deformThreshold: 95,
    breakThreshold: 285,
    fragmentCount: 6,
    color: 0x262c34,
    roughness: 0.32,
    metalness: 0.45,
    buoyancyFactor: 0.63,
  },
};

export interface StructuralPanel {
  id: string;
  material: MaterialId;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  isLoadBearing: boolean;
  supportIds: string[]; // structural integrity dependencies
  health: number; // 1.0 -> 0.0
  deformation: number; // 0..1 bend/dent factor
  broken: boolean;
  collapsed: boolean;
  fallVy: number;
  tiltAngle: number;
  tiltAxisZ: number;
  lastImpactSource: string;
}

export interface DebrisPiece {
  active: boolean;
  material: MaterialId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
  life: number;
  maxLife: number;
}

export interface MaterialImpactResult {
  deformed: boolean;
  broke: boolean;
  damageApplied: number;
  spawnedDebris: number;
  collapsedNeighbors: number;
}

export const MAX_DEBRIS_POOL = 128;

export function createDebrisPool(capacity = MAX_DEBRIS_POOL): DebrisPiece[] {
  const pool: DebrisPiece[] = [];
  for (let i = 0; i < capacity; i++) {
    pool.push({
      active: false,
      material: 'concrete',
      x: 0,
      y: -20,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      scale: 0.2,
      life: 0,
      maxLife: 5,
    });
  }
  return pool;
}

export function spawnDebrisBurst(
  pool: DebrisPiece[],
  material: MaterialId,
  x: number,
  y: number,
  z: number,
  dirX: number,
  dirZ: number,
  count: number,
  speedScale: number,
): number {
  const spec = MATTER_SPECS[material];
  let spawned = 0;
  let cursor = 0;
  for (let n = 0; n < count; n++) {
    // Reuse inactive slots first; recycle oldest when saturated so pool never allocates
    let chosen = -1;
    let lowestLife = Infinity;
    let oldestIdx = 0;
    for (let i = 0; i < pool.length; i++) {
      const idx = (cursor + i) % pool.length;
      const p = pool[idx];
      if (!p.active) {
        chosen = idx;
        break;
      }
      if (p.life < lowestLife) {
        lowestLife = p.life;
        oldestIdx = idx;
      }
    }
    if (chosen === -1) chosen = oldestIdx;
    cursor = (chosen + 1) % pool.length;

    const p = pool[chosen];
    const spread = ((n * 1.618) % 1) * 2 - 1;
    const upKick = 2.0 + ((n * 0.73) % 1) * 4.5 * Math.min(1.8, speedScale);
    p.active = true;
    p.material = material;
    p.x = x + spread * 0.45;
    p.y = Math.max(0.25, y + (((n * 0.37) % 1) - 0.3) * 0.9);
    p.z = z + ((((n * 2.13) % 1) * 2) - 1) * 0.45;
    p.vx = dirX * (2.5 + speedScale * 4.2) + spread * 2.8;
    p.vy = upKick;
    p.vz = dirZ * (2.5 + speedScale * 4.2) + ((((n * 1.31) % 1) * 2) - 1) * 2.8;
    p.rx = n * 0.7;
    p.ry = n * 1.1;
    p.rz = n * 0.4;
    p.vrx = spread * 7.5;
    p.vry = ((n % 2 === 0 ? 1 : -1) * 5.2);
    p.vrz = spread * 6.0;
    p.scale =
      material === 'glass'
        ? 0.14 + (n % 3) * 0.05
        : material === 'brick'
          ? 0.22 + (n % 2) * 0.06
          : 0.18 + (n % 4) * 0.06;
    p.maxLife = 4.5 + (n % 3) * 1.2 + spec.elasticity;
    p.life = p.maxLife;
    spawned++;
  }
  return spawned;
}

/**
 * Shared physical impact evaluation used by vehicles, characters, projectiles, and props.
 */
export function applyMaterialImpact(
  panels: StructuralPanel[],
  panel: StructuralPanel,
  impactEnergy: number,
  dirX: number,
  dirZ: number,
  source: string,
  debrisPool: DebrisPiece[],
): MaterialImpactResult {
  const result: MaterialImpactResult = {
    deformed: false,
    broke: false,
    damageApplied: 0,
    spawnedDebris: 0,
    collapsedNeighbors: 0,
  };
  if (panel.broken || impactEnergy <= 0) return result;

  const spec = MATTER_SPECS[panel.material];
  panel.lastImpactSource = source;

  if (impactEnergy >= spec.deformThreshold) {
    const excess = impactEnergy - spec.deformThreshold * 0.5;
    const damage = Math.min(1.0, excess / Math.max(10, spec.breakThreshold));
    panel.health = Math.max(0, panel.health - damage);
    panel.deformation = Math.min(1, panel.deformation + damage * (0.4 + spec.flexibility * 0.6));
    result.deformed = true;
    result.damageApplied = damage;
    result.spawnedDebris += spawnDebrisBurst(
      debrisPool,
      panel.material,
      panel.x,
      panel.y,
      panel.z,
      dirX,
      dirZ,
      panel.health <= 0 ? spec.fragmentCount : Math.max(2, Math.round(spec.fragmentCount * 0.35)),
      Math.min(2.2, impactEnergy / Math.max(15, spec.breakThreshold)),
    );
  }

  if (panel.health <= 0.001 || impactEnergy >= spec.breakThreshold * 1.15) {
    panel.health = 0;
    panel.broken = true;
    result.broke = true;

    // Separate structural collapse propagation: any upper panel depending on this load-bearing support fails
    for (let i = 0; i < panels.length; i++) {
      const other = panels[i];
      if (!other.broken && !other.collapsed && other.supportIds.includes(panel.id)) {
        const remainingSupports = other.supportIds.filter((sid) => {
          const s = panels.find((cand) => cand.id === sid);
          return s && !s.broken && !s.collapsed;
        });
        if (remainingSupports.length === 0) {
          other.collapsed = true;
          other.fallVy = 0;
          other.tiltAxisZ = dirX >= 0 ? -1 : 1;
          result.collapsedNeighbors += 1;
        }
      }
    }
  }

  return result;
}

export function stepStructuralPanels(panels: StructuralPanel[], dt: number): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  for (let i = 0; i < panels.length; i++) {
    const p = panels[i];
    if (!p.collapsed || p.broken) continue;
    const groundY = p.h * 0.22;
    if (p.y > groundY || p.fallVy > 0) {
      p.fallVy -= 15.5 * safeDt;
      p.y += p.fallVy * safeDt;
      p.tiltAngle = Math.min(Math.PI * 0.48, p.tiltAngle + safeDt * 1.9);
      if (p.y <= groundY) {
        p.y = groundY;
        p.fallVy = 0;
        p.health = Math.max(0, p.health - 0.5);
        if (p.health <= 0.05) p.broken = true;
      }
    }
  }
}

export function stepDebrisPool(
  pool: DebrisPiece[],
  dt: number,
  sampleFloorY: (x: number, z: number) => number,
): number {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  let activeCount = 0;
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (!p.active) continue;
    p.life -= safeDt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    const spec = MATTER_SPECS[p.material];
    p.vy -= 16.5 * safeDt;
    p.x += p.vx * safeDt;
    p.y += p.vy * safeDt;
    p.z += p.vz * safeDt;
    p.rx += p.vrx * safeDt;
    p.ry += p.vry * safeDt;
    p.rz += p.vrz * safeDt;

    const floorY = sampleFloorY(p.x, p.z) + p.scale * 0.45;
    if (p.y <= floorY) {
      p.y = floorY;
      p.vy = -p.vy * Math.max(0.08, spec.elasticity * 0.6);
      const damp = Math.max(0.4, 1 - spec.friction * 4.5 * safeDt);
      p.vx *= damp;
      p.vz *= damp;
      p.vrx *= damp;
      p.vry *= damp;
      p.vrz *= damp;
      if (Math.abs(p.vy) < 0.35) p.vy = 0;
    }
    activeCount++;
  }
  return activeCount;
}

export function resetStructuralPanels(panels: StructuralPanel[]): void {
  for (const p of panels) {
    p.x = p.baseX;
    p.y = p.baseY;
    p.z = p.baseZ;
    p.health = 1;
    p.deformation = 0;
    p.broken = false;
    p.collapsed = false;
    p.fallVy = 0;
    p.tiltAngle = 0;
    p.lastImpactSource = '';
  }
}

export function createDefaultFacilityPanels(): StructuralPanel[] {
  const panels: StructuralPanel[] = [];
  const rowZ = -26;
  const specs: Array<{ id: string; mat: MaterialId; x: number; w: number; h: number }> = [
    { id: 'mat-drywall', mat: 'drywall', x: -24, w: 3.6, h: 2.6 },
    { id: 'mat-glass', mat: 'glass', x: -18, w: 3.6, h: 2.6 },
    { id: 'mat-wood', mat: 'wood', x: -12, w: 3.6, h: 2.6 },
    { id: 'mat-brick', mat: 'brick', x: -6, w: 3.6, h: 2.6 },
    { id: 'mat-concrete', mat: 'concrete', x: 0, w: 3.6, h: 2.6 },
    { id: 'mat-steel', mat: 'steel', x: 6, w: 3.6, h: 2.6 },
    { id: 'mat-rubber', mat: 'rubber', x: 12, w: 3.6, h: 2.2 },
    { id: 'mat-plastic', mat: 'plastic', x: 18, w: 3.6, h: 2.2 },
    { id: 'mat-aluminum', mat: 'aluminum', x: 24, w: 3.6, h: 2.6 },
  ];
  for (const s of specs) {
    panels.push({
      id: s.id,
      material: s.mat,
      x: s.x,
      y: s.h * 0.5,
      z: rowZ,
      w: s.w,
      h: s.h,
      d: 0.42,
      baseX: s.x,
      baseY: s.h * 0.5,
      baseZ: rowZ,
      isLoadBearing: false,
      supportIds: [],
      health: 1,
      deformation: 0,
      broken: false,
      collapsed: false,
      fallVy: 0,
      tiltAngle: 0,
      tiltAxisZ: 1,
      lastImpactSource: '',
    });
  }

  // Load-bearing structural integrity test rig (two wood columns supporting a concrete lintel beam)
  panels.push(
    {
      id: 'rig-col-l',
      material: 'wood',
      x: -16,
      y: 1.5,
      z: -34,
      w: 0.55,
      h: 3.0,
      d: 0.55,
      baseX: -16,
      baseY: 1.5,
      baseZ: -34,
      isLoadBearing: true,
      supportIds: [],
      health: 1,
      deformation: 0,
      broken: false,
      collapsed: false,
      fallVy: 0,
      tiltAngle: 0,
      tiltAxisZ: 1,
      lastImpactSource: '',
    },
    {
      id: 'rig-col-r',
      material: 'wood',
      x: -11.5,
      y: 1.5,
      z: -34,
      w: 0.55,
      h: 3.0,
      d: 0.55,
      baseX: -11.5,
      baseY: 1.5,
      baseZ: -34,
      isLoadBearing: true,
      supportIds: [],
      health: 1,
      deformation: 0,
      broken: false,
      collapsed: false,
      fallVy: 0,
      tiltAngle: 0,
      tiltAxisZ: 1,
      lastImpactSource: '',
    },
    {
      id: 'rig-beam-top',
      material: 'concrete',
      x: -13.75,
      y: 3.35,
      z: -34,
      w: 5.4,
      h: 0.65,
      d: 0.8,
      baseX: -13.75,
      baseY: 3.35,
      baseZ: -34,
      isLoadBearing: false,
      supportIds: ['rig-col-l', 'rig-col-r'],
      health: 1,
      deformation: 0,
      broken: false,
      collapsed: false,
      fallVy: 0,
      tiltAngle: 0,
      tiltAxisZ: 1,
      lastImpactSource: '',
    },
  );

  // Shooting Range Targets for NPC 02 (Maya - Autonomous Weapons Tester)
  const targetDefs: Array<{ id: string; mat: MaterialId; x: number; z: number }> = [
    { id: 'range-glass-1', mat: 'glass', x: 34, z: -18 },
    { id: 'range-drywall-1', mat: 'drywall', x: 34, z: -12 },
    { id: 'range-wood-1', mat: 'wood', x: 38, z: -16 },
    { id: 'range-brick-1', mat: 'brick', x: 38, z: -10 },
    { id: 'range-steel-1', mat: 'steel', x: 34, z: -6 },
    // High-Speed Crash Lane replaceable test barriers
    { id: 'crash-drywall-1', mat: 'drywall', x: -16, z: -55 },
    { id: 'crash-wood-1', mat: 'wood', x: 8, z: -55 },
    { id: 'crash-concrete-1', mat: 'concrete', x: 38, z: -55 },
  ];
  for (const t of targetDefs) {
    panels.push({
      id: t.id,
      material: t.mat,
      x: t.x,
      y: 1.25,
      z: t.z,
      w: t.id.startsWith('crash-') ? 0.5 : 0.3,
      h: t.id.startsWith('crash-') ? 2.2 : 2.0,
      d: t.id.startsWith('crash-') ? 5.2 : 1.8,
      baseX: t.x,
      baseY: 1.25,
      baseZ: t.z,
      isLoadBearing: false,
      supportIds: [],
      health: 1,
      deformation: 0,
      broken: false,
      collapsed: false,
      fallVy: 0,
      tiltAngle: 0,
      tiltAxisZ: 1,
      lastImpactSource: '',
    });
  }

  return panels;
}

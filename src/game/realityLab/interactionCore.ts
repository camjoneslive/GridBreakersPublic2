import { clampToFacilityBounds, isPointInWater, sampleFacilityTerrain, WATER_BASIN } from './environmentCore';
import { MaterialId, MATTER_SPECS } from './matterCore';
import { FleetVehicleId } from './vehicleFleet';

export interface InteractiveDoor {
  id: string;
  label: string;
  x: number;
  z: number;
  isOpen: boolean;
  openProgress: number; // 0 = closed, 1 = open
}

export interface InteractiveSwitch {
  id: string;
  label: string;
  x: number;
  z: number;
  active: boolean;
  kind: 'water_current' | 'reset_walls' | 'warning_lights';
}

export interface PhysicsProp {
  id: string;
  label: string;
  material: MaterialId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  mass: number;
  heldByCharId: string | null;
  baseX: number;
  baseZ: number;
  inWater: boolean;
}

export interface FacilityInteractions {
  doors: InteractiveDoor[];
  switches: InteractiveSwitch[];
  props: PhysicsProp[];
  currentMultiplier: number;
}

export function createFacilityInteractions(): FacilityInteractions {
  const propDefs: Array<{ id: string; label: string; mat: MaterialId; x: number; z: number; size: number }> = [
    { id: 'prop-wood-1', label: 'Wood Crate', mat: 'wood', x: -12, z: -18, size: 0.78 },
    { id: 'prop-wood-2', label: 'Wood Crate', mat: 'wood', x: -26, z: 22, size: 0.85 }, // floats in water basin!
    { id: 'prop-plastic-1', label: 'Buoy Cube', mat: 'plastic', x: -20, z: 24, size: 0.7 }, // floats!
    { id: 'prop-steel-1', label: 'Steel Drum', mat: 'steel', x: -18, z: 18, size: 0.72 }, // sinks!
    { id: 'prop-rubber-1', label: 'Rubber Block', mat: 'rubber', x: -8, z: -19, size: 0.72 },
    { id: 'prop-concrete-1', label: 'Concrete Block', mat: 'concrete', x: -14, z: -16, size: 0.68 },
    { id: 'prop-fabric-1', label: 'Sandbag', mat: 'fabric', x: -22, z: -20, size: 0.66 },
    { id: 'prop-alum-1', label: 'Alum Case', mat: 'aluminum', x: -10, z: -22, size: 0.64 },
    // Additional proving-ground movable crash cones / crates
    { id: 'prop-plastic-2', label: 'Crash Barrier', mat: 'plastic', x: -34, z: -55, size: 0.8 },
    { id: 'prop-plastic-3', label: 'Crash Barrier', mat: 'plastic', x: -30, z: -55, size: 0.8 },
    { id: 'prop-wood-3', label: 'Wood Pallet', mat: 'wood', x: -58, z: -50, size: 0.82 },
    { id: 'prop-rubber-2', label: 'Tire Stack', mat: 'rubber', x: -72, z: 24, size: 0.78 },
  ];

  const props: PhysicsProp[] = propDefs.map((d) => {
    const spec = MATTER_SPECS[d.mat];
    const volume = d.size * d.size * d.size;
    return {
      id: d.id,
      label: d.label,
      material: d.mat,
      x: d.x,
      y: sampleFacilityTerrain(d.x, d.z).y + d.size * 0.5,
      z: d.z,
      vx: 0,
      vy: 0,
      vz: 0,
      size: d.size,
      mass: Math.max(8, Math.round(spec.density * volume * 0.14)),
      heldByCharId: null,
      baseX: d.x,
      baseZ: d.z,
      inWater: isPointInWater(d.x, d.z),
    };
  });

  return {
    doors: [
      { id: 'door-garage-main', label: 'Inspection Garage Bay', x: -34, z: -22, isOpen: true, openProgress: 1 },
      { id: 'door-lab-side', label: 'East Range Gate', x: 26, z: -22, isOpen: false, openProgress: 0 },
    ],
    switches: [
      { id: 'sw-water-current', label: 'Toggle Water Current', x: -10, z: 14, active: true, kind: 'water_current' },
      { id: 'sw-reset-walls', label: 'Reset Material Walls', x: -6, z: -22, active: false, kind: 'reset_walls' },
      { id: 'sw-warning-lights', label: 'Hazard Beacons', x: 4, z: -22, active: true, kind: 'warning_lights' },
    ],
    props,
    currentMultiplier: 1.0,
  };
}

export function stepFacilityInteractions(
  state: FacilityInteractions,
  dt: number,
  waterCurrentEnabled: boolean,
): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  for (const d of state.doors) {
    const tgt = d.isOpen ? 1 : 0;
    d.openProgress += (tgt - d.openProgress) * (1 - Math.exp(-4.5 * safeDt));
  }

  state.currentMultiplier = waterCurrentEnabled ? 1.0 : 0.0;

  for (const p of state.props) {
    if (p.heldByCharId !== null) continue;
    const spec = MATTER_SPECS[p.material];
    const terr = sampleFacilityTerrain(p.x, p.z);
    p.inWater = terr.inWater;

    p.vy -= 16.5 * safeDt;
    if (terr.inWater) {
      const submerge = Math.max(0, Math.min(1, (WATER_BASIN.surfaceY - (p.y - p.size * 0.5)) / p.size));
      p.vy += submerge * spec.buoyancyFactor * 16.5 * safeDt;
      p.vx += WATER_BASIN.baseCurrentX * state.currentMultiplier * submerge * 1.45 * safeDt;
      p.vx *= Math.pow(0.28, safeDt);
      p.vz *= Math.pow(0.28, safeDt);
      p.vy *= Math.pow(0.22, safeDt);
    }

    p.x += p.vx * safeDt;
    p.y += p.vy * safeDt;
    p.z += p.vz * safeDt;

    if (terr.inWater) {
      const margin = p.size * 0.6;
      if (p.x > WATER_BASIN.maxX - margin) {
        p.x = WATER_BASIN.maxX - margin;
        p.vx = -Math.abs(p.vx) * 0.4;
      }
      if (p.x < WATER_BASIN.minX + margin) {
        p.x = WATER_BASIN.minX + margin;
        p.vx = Math.abs(p.vx) * 0.4;
      }
    }

    const cl = clampToFacilityBounds(p.x, p.z, p.size * 0.6);
    p.x = cl.x;
    p.z = cl.z;

    const floorY = terr.y + p.size * 0.5;
    if (p.y < floorY) {
      p.y = floorY;
      p.vy = Math.abs(p.vy) > 1.2 ? -p.vy * spec.elasticity * 0.45 : 0;
      const damp = Math.max(0.25, 1 - spec.friction * 5.2 * safeDt);
      p.vx *= damp;
      p.vz *= damp;
    }
  }
}

export interface FleetPromptCandidate {
  id: FleetVehicleId | 'vx01' | 'bike-player';
  kind: 'car' | 'dirtbike' | 'warhawk' | 'suv';
  label: string;
  x: number;
  z: number;
}

export type NearestInteraction =
  | { kind: 'vehicle'; id: FleetVehicleId | 'vx01' | 'bike-player'; label: string; dist: number }
  | { kind: 'door'; id: string; label: string; dist: number }
  | { kind: 'switch'; id: string; label: string; dist: number }
  | { kind: 'prop'; id: string; label: string; dist: number }
  | { kind: 'drop'; id: string; label: string; dist: number };

export function findNearestInteraction(
  x: number,
  z: number,
  carriedPropId: string | null,
  vehicleX: number,
  vehicleZ: number,
  inVehicle: boolean,
  interactions: FacilityInteractions,
  bikePos?: { x: number; z: number },
  activeVehicleId: FleetVehicleId | 'vx01' | 'bike-player' = 'vx01',
  extraVehicles?: FleetPromptCandidate[],
): NearestInteraction | null {
  if (inVehicle) {
    const exitLabel =
      activeVehicleId === 'bike-player' || activeVehicleId === 'bike-cam'
        ? 'Exit Bike (E)'
        : activeVehicleId === 'bike-marcus'
          ? "Exit Marcus's Bike (E)"
          : activeVehicleId === 'car-marcus'
            ? "Exit Marcus's GT (E)"
            : activeVehicleId === 'warhawk'
              ? 'Exit Warhawk (E)'
              : activeVehicleId === 'car-kane'
                ? 'Exit Interceptor SUV (E)'
                : 'Exit VX-01 (E)';
    return {
      kind: 'vehicle',
      id: activeVehicleId,
      label: exitLabel,
      dist: 0,
    };
  }
  if (carriedPropId) {
    return { kind: 'drop', id: carriedPropId, label: 'Drop Object (E)', dist: 0 };
  }

  let best: NearestInteraction | null = null;
  const check = (cand: NearestInteraction) => {
    if (!best || cand.dist < best.dist) best = cand;
  };

  if (extraVehicles && extraVehicles.length > 0) {
    for (const v of extraVehicles) {
      const dist = Math.hypot(x - v.x, z - v.z);
      const radius = v.kind === 'dirtbike' ? 3.4 : 4.5;
      if (dist < radius) {
        const verb = v.kind === 'dirtbike' ? 'Ride' : 'Drive';
        check({ kind: 'vehicle', id: v.id, label: `${verb} ${v.label} (E)`, dist });
      }
    }
  } else {
    const vDist = Math.hypot(x - vehicleX, z - vehicleZ);
    if (vDist < 4.2) check({ kind: 'vehicle', id: 'vx01', label: 'Drive VX-01 (E)', dist: vDist });

    if (bikePos) {
      const bDist = Math.hypot(x - bikePos.x, z - bikePos.z);
      if (bDist < 3.4) check({ kind: 'vehicle', id: 'bike-player', label: 'Ride Bike (E)', dist: bDist });
    }
  }

  for (const d of interactions.doors) {
    const dist = Math.hypot(x - d.x, z - d.z);
    if (dist < 4.0) {
      check({ kind: 'door', id: d.id, label: `${d.isOpen ? 'Close' : 'Open'} ${d.label} (E)`, dist });
    }
  }
  for (const sw of interactions.switches) {
    const dist = Math.hypot(x - sw.x, z - sw.z);
    if (dist < 3.0) {
      check({ kind: 'switch', id: sw.id, label: `${sw.label} (E)`, dist });
    }
  }
  for (const p of interactions.props) {
    if (p.heldByCharId !== null) continue;
    const dist = Math.hypot(x - p.x, z - p.z);
    if (dist < 2.6) {
      check({ kind: 'prop', id: p.id, label: `Pick Up ${p.label} (E)`, dist });
    }
  }
  return best;
}

export function resetFacilityInteractions(state: FacilityInteractions): void {
  for (const p of state.props) {
    p.x = p.baseX;
    p.z = p.baseZ;
    p.y = sampleFacilityTerrain(p.baseX, p.baseZ).y + p.size * 0.5;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.heldByCharId = null;
  }
  state.doors[0].isOpen = true;
  state.doors[1].isOpen = false;
  state.switches[0].active = true;
  state.switches[2].active = true;
}

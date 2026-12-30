import * as THREE from 'three';
import { SurfacePhysics, SURFACE_PROPS } from './physics';
import { ShiftSnapshot, SurfaceType, VehicleState } from './types';

export interface ShiftRegionSpec {
  id: 'coast' | 'desert' | 'mud' | 'snow' | 'industrial';
  name: string;
  startS: number;
  endS: number;
  surface: SurfaceType;
  surfaceLabel: string;
  tireSetup: string;
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  groundHex: number;
  roadHex: number;
  rideHeightTarget: number;
  terrainVisualTarget: number; // 0 = street, 1 = off-road armor/lift
}

export const SHIFT_TOTAL_LENGTH = 2000; // meters per full 5-region loop
export const SHIFT_ROAD_HALF_WIDTH = 9.5;
export const SHIFT_BLEND_ZONE = 70; // meters over which sky/fog/grip gradually blend
export const SHIFT_WARNING_DISTANCE = 95;

export const SHIFT_REGIONS: ShiftRegionSpec[] = [
  {
    id: 'coast',
    name: 'Coastal Paradise',
    startS: 0,
    endS: 400,
    surface: SurfaceType.Asphalt,
    surfaceLabel: 'Warm Tarmac',
    tireSetup: 'Street Slick',
    skyHex: 0x3b8fd8,
    fogHex: 0x8cc9f0,
    fogDensity: 0.0022,
    hemiSkyHex: 0x9edbff,
    hemiGroundHex: 0x456b4d,
    hemiIntensity: 1.05,
    groundHex: 0xd8c38a,
    roadHex: 0x333a45,
    rideHeightTarget: 0.0,
    terrainVisualTarget: 0.0,
  },
  {
    id: 'desert',
    name: 'Desert Dunes',
    startS: 400,
    endS: 800,
    surface: SurfaceType.Sand,
    surfaceLabel: 'Packed Sand',
    tireSetup: 'Dune All-Terrain',
    skyHex: 0xd98a45,
    fogHex: 0xe6a868,
    fogDensity: 0.0031,
    hemiSkyHex: 0xffc685,
    hemiGroundHex: 0x7d4c26,
    hemiIntensity: 1.0,
    groundHex: 0xc98b49,
    roadHex: 0x9c6e42,
    rideHeightTarget: 0.14,
    terrainVisualTarget: 0.85,
  },
  {
    id: 'mud',
    name: 'Mud Country',
    startS: 800,
    endS: 1200,
    surface: SurfaceType.Mud,
    surfaceLabel: 'Wet Mud Track',
    tireSetup: 'Deep-Lug Rally',
    skyHex: 0x4b5c52,
    fogHex: 0x627366,
    fogDensity: 0.0040,
    hemiSkyHex: 0x89a390,
    hemiGroundHex: 0x2e2318,
    hemiIntensity: 0.85,
    groundHex: 0x3c4d2e,
    roadHex: 0x4a3423,
    rideHeightTarget: 0.22,
    terrainVisualTarget: 1.0,
  },
  {
    id: 'snow',
    name: 'Frozen Wilderness',
    startS: 1200,
    endS: 1600,
    surface: SurfaceType.Snow,
    surfaceLabel: 'Snow & Black Ice',
    tireSetup: 'Studded Winter',
    skyHex: 0x7ea6cf,
    fogHex: 0xc7dced,
    fogDensity: 0.0036,
    hemiSkyHex: 0xdceeff,
    hemiGroundHex: 0x5c738a,
    hemiIntensity: 1.1,
    groundHex: 0xdbe6f0,
    roadHex: 0x9db4c8,
    rideHeightTarget: 0.18,
    terrainVisualTarget: 1.0,
  },
  {
    id: 'industrial',
    name: 'Industrial Frontier',
    startS: 1600,
    endS: 2000,
    surface: SurfaceType.Gravel,
    surfaceLabel: 'Concrete & Gravel',
    tireSetup: 'Reinforced GT',
    skyHex: 0x2c3648,
    fogHex: 0x465266,
    fogDensity: 0.0032,
    hemiSkyHex: 0x859bbd,
    hemiGroundHex: 0x2a2926,
    hemiIntensity: 0.9,
    groundHex: 0x4a4d52,
    roadHex: 0x3c4047,
    rideHeightTarget: 0.08,
    terrainVisualTarget: 0.45,
  },
];

export interface ShiftSample {
  region: ShiftRegionSpec;
  nextRegion: ShiftRegionSpec;
  blendT: number; // 0 = pure current, 0..1 blending into nextRegion
  distanceToNext: number;
  journeyProgress: number; // 0..1
  warningActive: boolean;
  surfacePhysics: SurfacePhysics;
  rideHeightTarget: number;
  terrainVisualTarget: number;
}

const _cA = new THREE.Color();
const _cB = new THREE.Color();

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Pure sampling function for SHIFT continuous road distance `s` (wraps cleanly).
 */
export function sampleShiftRegion(rawS: number): ShiftSample {
  const s = ((rawS % SHIFT_TOTAL_LENGTH) + SHIFT_TOTAL_LENGTH) % SHIFT_TOTAL_LENGTH;
  const idx = Math.min(
    SHIFT_REGIONS.length - 1,
    Math.floor(s / (SHIFT_TOTAL_LENGTH / SHIFT_REGIONS.length)),
  );
  const region = SHIFT_REGIONS[idx];
  const nextRegion = SHIFT_REGIONS[(idx + 1) % SHIFT_REGIONS.length];
  const distanceToNext = Math.max(0, region.endS - s);

  const blendT =
    distanceToNext < SHIFT_BLEND_ZONE
      ? smoothstep(1 - distanceToNext / SHIFT_BLEND_ZONE) * 0.5
      : s - region.startS < SHIFT_BLEND_ZONE
        ? 0
        : 0;

  // Also blend smoothly exiting the previous region for the first half of the transition
  const fromPrev = s - region.startS;
  const physA = SURFACE_PROPS[region.surface];
  const physB = SURFACE_PROPS[nextRegion.surface];

  let surfacePhysics: SurfacePhysics = { ...physA };
  let rideHeightTarget = region.rideHeightTarget;
  let terrainVisualTarget = region.terrainVisualTarget;

  if (distanceToNext < SHIFT_BLEND_ZONE) {
    const t = smoothstep(1 - distanceToNext / SHIFT_BLEND_ZONE) * 0.5;
    surfacePhysics = {
      grip: lerp(physA.grip, physB.grip, t),
      drag: lerp(physA.drag, physB.drag, t),
      rumble: lerp(physA.rumble, physB.rumble, t),
    };
    rideHeightTarget = lerp(region.rideHeightTarget, nextRegion.rideHeightTarget, t);
    terrainVisualTarget = lerp(region.terrainVisualTarget, nextRegion.terrainVisualTarget, t);
  } else if (fromPrev < SHIFT_BLEND_ZONE) {
    const prevRegion = SHIFT_REGIONS[(idx - 1 + SHIFT_REGIONS.length) % SHIFT_REGIONS.length];
    const physPrev = SURFACE_PROPS[prevRegion.surface];
    const t = 0.5 + smoothstep(fromPrev / SHIFT_BLEND_ZONE) * 0.5;
    surfacePhysics = {
      grip: lerp(physPrev.grip, physA.grip, t),
      drag: lerp(physPrev.drag, physA.drag, t),
      rumble: lerp(physPrev.rumble, physA.rumble, t),
    };
    rideHeightTarget = lerp(prevRegion.rideHeightTarget, region.rideHeightTarget, t);
    terrainVisualTarget = lerp(prevRegion.terrainVisualTarget, region.terrainVisualTarget, t);
  }

  return {
    region,
    nextRegion,
    blendT,
    distanceToNext,
    journeyProgress: s / SHIFT_TOTAL_LENGTH,
    warningActive: distanceToNext <= SHIFT_WARNING_DISTANCE,
    surfacePhysics,
    rideHeightTarget,
    terrainVisualTarget,
  };
}

/**
 * Centerline Z offset for a gently sweeping scenic highway along +X.
 */
export function getShiftRoadCenterZ(x: number): number {
  return Math.sin(x * 0.0085) * 18 + Math.sin(x * 0.0031) * 12;
}

export function getShiftRoadTangent(x: number): { tx: number; tz: number; nx: number; nz: number } {
  const dzdx = Math.cos(x * 0.0085) * 18 * 0.0085 + Math.cos(x * 0.0031) * 12 * 0.0031;
  const len = Math.hypot(1, dzdx);
  const tx = 1 / len;
  const tz = dzdx / len;
  return { tx, tz, nx: -tz, nz: tx };
}

export interface ShiftWorldRig {
  group: THREE.Group;
  hemiLight: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  getSample: (vehicleX: number) => ShiftSample;
  getSnapshot: (vehicleX: number) => ShiftSnapshot;
  update: (
    vehicle: VehicleState,
    scene: THREE.Scene,
    dt: number,
  ) => { crossedRegion: ShiftRegionSpec | null; sample: ShiftSample };
  keepVehicleInBounds: (vehicle: VehicleState) => void;
  reset: () => void;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createShiftWorld(): ShiftWorldRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Dedicated daylight/dusk atmosphere lighting active only while in SHIFT mode
  const hemiLight = new THREE.HemisphereLight(0x9edbff, 0x456b4d, 1.05);
  hemiLight.position.set(0, 120, 0);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.55);
  sunLight.position.set(80, 110, 60);
  group.add(sunLight);

  // Build continuous 2,000m scenic ribbon + extra wrap buffer on both ends
  const startX = -120;
  const endX = SHIFT_TOTAL_LENGTH + 180;
  const stepX = 10;
  const count = Math.floor((endX - startX) / stepX) + 1;

  const roadPos: number[] = [];
  const roadCol: number[] = [];
  const roadIdx: number[] = [];

  const groundPos: number[] = [];
  const groundCol: number[] = [];
  const groundIdx: number[] = [];

  const lanePos: number[] = [];
  const laneIdx: number[] = [];

  const groundHalf = 115;

  for (let i = 0; i < count; i++) {
    const x = startX + i * stepX;
    const cz = getShiftRoadCenterZ(x);
    const { nx, nz } = getShiftRoadTangent(x);
    const sample = sampleShiftRegion(x);

    // Smooth vertex color across road & terrain using region + transition blend
    const curRoad = _cA.setHex(sample.region.roadHex);
    const curGround = _cB.setHex(sample.region.groundHex);
    if (sample.blendT > 0.001) {
      const nRoad = new THREE.Color(sample.nextRegion.roadHex);
      const nGround = new THREE.Color(sample.nextRegion.groundHex);
      curRoad.lerp(nRoad, sample.blendT);
      curGround.lerp(nGround, sample.blendT);
    }

    // Road ribbon vertices
    roadPos.push(
      x - nx * SHIFT_ROAD_HALF_WIDTH, 0.02, cz - nz * SHIFT_ROAD_HALF_WIDTH,
      x + nx * SHIFT_ROAD_HALF_WIDTH, 0.02, cz + nz * SHIFT_ROAD_HALF_WIDTH,
    );
    roadCol.push(curRoad.r, curRoad.g, curRoad.b, curRoad.r, curRoad.g, curRoad.b);

    // Ground terrain ribbon vertices
    groundPos.push(
      x - nx * groundHalf, -0.05, cz - nz * groundHalf,
      x + nx * groundHalf, -0.05, cz + nz * groundHalf,
    );
    groundCol.push(curGround.r, curGround.g, curGround.b, curGround.r, curGround.g, curGround.b);

    // Center dashed stripe every 20m
    if (i % 2 === 0 && i + 1 < count) {
      const baseV = lanePos.length / 3;
      const x1 = x + stepX * 0.55;
      const cz1 = getShiftRoadCenterZ(x1);
      const w = 0.16;
      lanePos.push(
        x, 0.045, cz - w,
        x, 0.045, cz + w,
        x1, 0.045, cz1 - w,
        x1, 0.045, cz1 + w,
      );
      laneIdx.push(baseV, baseV + 1, baseV + 2, baseV + 1, baseV + 3, baseV + 2);
    }

    if (i + 1 < count) {
      const b = i * 2;
      roadIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      groundIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
  roadGeo.setAttribute('color', new THREE.Float32BufferAttribute(roadCol, 3));
  roadGeo.setIndex(roadIdx);
  roadGeo.computeVertexNormals();
  const roadMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  disposables.push(roadGeo, roadMat);

  const groundGeo = new THREE.BufferGeometry();
  groundGeo.setAttribute('position', new THREE.Float32BufferAttribute(groundPos, 3));
  groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(groundCol, 3));
  groundGeo.setIndex(groundIdx);
  groundGeo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  group.add(groundMesh);
  disposables.push(groundGeo, groundMat);

  const laneGeo = new THREE.BufferGeometry();
  laneGeo.setAttribute('position', new THREE.Float32BufferAttribute(lanePos, 3));
  laneGeo.setIndex(laneIdx);
  const laneMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const laneMesh = new THREE.Mesh(laneGeo, laneMat);
  group.add(laneMesh);
  disposables.push(laneGeo, laneMat);

  // Coastal ocean shimmer band alongside Region 1
  const oceanGeo = new THREE.PlaneGeometry(520, 120);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x1680b8,
    roughness: 0.16,
    metalness: 0.45,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(170, -0.01, -92);
  group.add(ocean);
  disposables.push(oceanGeo, oceanMat);

  // Region Transition Archways (visual landmarks + SHIFT warning cue)
  const archMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
  const accentColors = [0x38bdf8, 0xf59e0b, 0x84cc16, 0x93c5fd, 0xf97316];
  disposables.push(archMat);
  const pillarGeo = new THREE.BoxGeometry(0.9, 9.2, 0.9);
  const beamGeo = new THREE.BoxGeometry(1.1, 1.4, SHIFT_ROAD_HALF_WIDTH * 2 + 2.4);
  disposables.push(pillarGeo, beamGeo);

  for (let i = 1; i < SHIFT_REGIONS.length; i++) {
    const r = SHIFT_REGIONS[i];
    const cz = getShiftRoadCenterZ(r.startS);
    const { nx, nz } = getShiftRoadTangent(r.startS);
    const archGroup = new THREE.Group();
    archGroup.position.set(r.startS, 0, cz);
    archGroup.rotation.y = -Math.atan2(nz, nx) + Math.PI / 2;

    const leftP = new THREE.Mesh(pillarGeo, archMat);
    leftP.position.set(0, 4.6, -(SHIFT_ROAD_HALF_WIDTH + 0.9));
    const rightP = new THREE.Mesh(pillarGeo, archMat);
    rightP.position.set(0, 4.6, SHIFT_ROAD_HALF_WIDTH + 0.9);
    const beam = new THREE.Mesh(beamGeo, archMat);
    beam.position.set(0, 8.9, 0);

    const glowMat = new THREE.MeshStandardMaterial({
      color: accentColors[i],
      emissive: accentColors[i],
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    disposables.push(glowMat);
    const stripeGeo = new THREE.BoxGeometry(1.25, 0.36, SHIFT_ROAD_HALF_WIDTH * 2 + 1.4);
    disposables.push(stripeGeo);
    const stripe = new THREE.Mesh(stripeGeo, glowMat);
    stripe.position.set(0, 8.35, 0);

    archGroup.add(leftP, rightP, beam, stripe);
    group.add(archGroup);
  }

  // Instanced roadside environmental props per region (zero lag, crisp identity)
  const rand = seededRand(42071);
  const propBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const coneGeo = new THREE.ConeGeometry(2.2, 6.2, 7);
  const duneGeo = new THREE.ConeGeometry(9.5, 6.5, 7);
  disposables.push(propBoxGeo, coneGeo, duneGeo);

  // Coast: Palm trunks + green canopies
  const palmMat = new THREE.MeshStandardMaterial({ color: 0x228b52, roughness: 0.8 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5c3e, roughness: 0.9 });
  disposables.push(palmMat, trunkMat);
  const coastCount = 34;
  const coastTrunks = new THREE.InstancedMesh(propBoxGeo, trunkMat, coastCount);
  const coastLeaves = new THREE.InstancedMesh(coneGeo, palmMat, coastCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < coastCount; i++) {
    const x = 10 + rand() * 380;
    const side = rand() > 0.5 ? 1 : -1;
    const z = getShiftRoadCenterZ(x) + side * (16 + rand() * 26);
    dummy.position.set(x, 3.2, z);
    dummy.scale.set(0.45, 6.4, 0.45);
    dummy.rotation.set(0, rand() * Math.PI, (rand() - 0.5) * 0.14);
    dummy.updateMatrix();
    coastTrunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 6.4, z);
    dummy.scale.set(1.45, 0.34, 1.45);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.updateMatrix();
    coastLeaves.setMatrixAt(i, dummy.matrix);
  }
  group.add(coastTrunks, coastLeaves);

  // Desert: Dunes & sandstone mesas
  const duneMat = new THREE.MeshStandardMaterial({ color: 0xc27d3e, roughness: 0.95 });
  disposables.push(duneMat);
  const desertCount = 32;
  const dunes = new THREE.InstancedMesh(duneGeo, duneMat, desertCount);
  for (let i = 0; i < desertCount; i++) {
    const x = 415 + rand() * 375;
    const side = rand() > 0.5 ? 1 : -1;
    const z = getShiftRoadCenterZ(x) + side * (22 + rand() * 44);
    dummy.position.set(x, 2.2, z);
    dummy.scale.set(1.2 + rand() * 1.6, 0.7 + rand() * 1.2, 1.2 + rand() * 1.4);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.updateMatrix();
    dunes.setMatrixAt(i, dummy.matrix);
  }
  group.add(dunes);

  // Mud Country: Dark swamp pines
  const mudPineMat = new THREE.MeshStandardMaterial({ color: 0x263f2a, roughness: 0.92 });
  disposables.push(mudPineMat);
  const mudCount = 46;
  const mudTrees = new THREE.InstancedMesh(coneGeo, mudPineMat, mudCount);
  for (let i = 0; i < mudCount; i++) {
    const x = 810 + rand() * 380;
    const side = rand() > 0.5 ? 1 : -1;
    const z = getShiftRoadCenterZ(x) + side * (15 + rand() * 36);
    dummy.position.set(x, 3.0, z);
    dummy.scale.set(0.85 + rand() * 0.5, 0.95 + rand() * 0.7, 0.85 + rand() * 0.5);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.updateMatrix();
    mudTrees.setMatrixAt(i, dummy.matrix);
  }
  group.add(mudTrees);

  // Frozen Wilderness: Frosted pines & ice spires
  const snowTreeMat = new THREE.MeshStandardMaterial({ color: 0xe6f0fa, roughness: 0.75 });
  disposables.push(snowTreeMat);
  const snowCount = 44;
  const snowTrees = new THREE.InstancedMesh(coneGeo, snowTreeMat, snowCount);
  for (let i = 0; i < snowCount; i++) {
    const x = 1210 + rand() * 380;
    const side = rand() > 0.5 ? 1 : -1;
    const z = getShiftRoadCenterZ(x) + side * (15 + rand() * 38);
    dummy.position.set(x, 3.2, z);
    dummy.scale.set(0.9 + rand() * 0.6, 1.0 + rand() * 1.1, 0.9 + rand() * 0.6);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.updateMatrix();
    snowTrees.setMatrixAt(i, dummy.matrix);
  }
  group.add(snowTrees);

  // Industrial Frontier: Shipping containers & factory towers
  const indMat = new THREE.MeshStandardMaterial({ color: 0x3b4450, roughness: 0.65, metalness: 0.35 });
  disposables.push(indMat);
  const indCount = 34;
  const indBlocks = new THREE.InstancedMesh(propBoxGeo, indMat, indCount);
  for (let i = 0; i < indCount; i++) {
    const x = 1610 + rand() * 380;
    const side = rand() > 0.5 ? 1 : -1;
    const z = getShiftRoadCenterZ(x) + side * (22 + rand() * 36);
    const h = 4 + rand() * 14;
    dummy.position.set(x, h * 0.5, z);
    dummy.scale.set(6 + rand() * 9, h, 4 + rand() * 6);
    dummy.rotation.set(0, (rand() - 0.5) * 0.25, 0);
    dummy.updateMatrix();
    indBlocks.setMatrixAt(i, dummy.matrix);
  }
  group.add(indBlocks);

  let lastRegionId: ShiftRegionSpec['id'] = 'coast';
  const curSky = new THREE.Color(SHIFT_REGIONS[0].skyHex);
  const curFog = new THREE.Color(SHIFT_REGIONS[0].fogHex);
  const targetSky = new THREE.Color();
  const targetFog = new THREE.Color();
  const targetHemiSky = new THREE.Color();
  const targetHemiGround = new THREE.Color();

  return {
    group,
    hemiLight,
    sunLight,
    getSample: (vehicleX: number) => sampleShiftRegion(vehicleX),
    getSnapshot: (vehicleX: number): ShiftSnapshot => {
      const s = sampleShiftRegion(vehicleX);
      return {
        regionName: s.region.name,
        regionId: s.region.id,
        nextRegionName: s.nextRegion.name,
        distanceToNext: Math.round(s.distanceToNext),
        journeyProgress: s.journeyProgress,
        warningActive: s.warningActive,
        surfaceLabel: s.region.surfaceLabel,
        tireSetup: s.region.tireSetup,
      };
    },
    update: (vehicle: VehicleState, scene: THREE.Scene, dt: number) => {
      // Seamless infinite wrap around the 2,000m 5-region route
      if (vehicle.x >= SHIFT_TOTAL_LENGTH) {
        vehicle.x -= SHIFT_TOTAL_LENGTH;
        vehicle.prevX -= SHIFT_TOTAL_LENGTH;
      } else if (vehicle.x < 0) {
        vehicle.x += SHIFT_TOTAL_LENGTH;
        vehicle.prevX += SHIFT_TOTAL_LENGTH;
      }

      const sample = sampleShiftRegion(vehicle.x);
      let crossedRegion: ShiftRegionSpec | null = null;
      if (sample.region.id !== lastRegionId) {
        lastRegionId = sample.region.id;
        crossedRegion = sample.region;
      }

      // Smoothly interpolate scene sky/fog/hemi atmosphere colors
      const k = 1 - Math.exp(-1.8 * Math.min(0.05, dt));
      targetSky.setHex(sample.region.skyHex);
      targetFog.setHex(sample.region.fogHex);
      targetHemiSky.setHex(sample.region.hemiSkyHex);
      targetHemiGround.setHex(sample.region.hemiGroundHex);

      if (sample.blendT > 0.001) {
        targetSky.lerp(_cA.setHex(sample.nextRegion.skyHex), sample.blendT);
        targetFog.lerp(_cB.setHex(sample.nextRegion.fogHex), sample.blendT);
      }

      curSky.lerp(targetSky, k);
      curFog.lerp(targetFog, k);
      if (scene.background instanceof THREE.Color) {
        scene.background.copy(curSky);
      }
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(curFog);
        scene.fog.density += (sample.region.fogDensity - scene.fog.density) * k;
      }
      hemiLight.color.lerp(targetHemiSky, k);
      hemiLight.groundColor.lerp(targetHemiGround, k);
      hemiLight.intensity += (sample.region.hemiIntensity - hemiLight.intensity) * k;

      sunLight.position.set(vehicle.x + 70, 95, vehicle.z + 55);
      return { crossedRegion, sample };
    },
    keepVehicleInBounds: (vehicle: VehicleState) => {
      const cz = getShiftRoadCenterZ(vehicle.x);
      const maxOffset = SHIFT_ROAD_HALF_WIDTH + 9.5;
      const dz = vehicle.z - cz;
      if (Math.abs(dz) > maxOffset) {
        vehicle.z = cz + Math.sign(dz) * maxOffset;
        vehicle.vz *= -0.35;
        vehicle.vx *= 0.88;
        vehicle.impactIntensity = Math.max(vehicle.impactIntensity, 0.25);
      }
    },
    reset: () => {
      lastRegionId = 'coast';
      curSky.setHex(SHIFT_REGIONS[0].skyHex);
      curFog.setHex(SHIFT_REGIONS[0].fogHex);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

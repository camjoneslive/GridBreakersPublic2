import * as THREE from 'three';
import { StuntSnapshot, VehicleState } from './types';

export const STUNT_TRACK_HALF_WIDTH = 6.2;

export const STUNT_LOOP_CONFIG = {
  centerX: 168,
  centerZ: 0,
  radius: 14.5,
  width: 7.2,
  lateralShift: 9.0, // corkscrew offset so exit doesn't collide with entry
  minEntrySpeed: 21.0, // m/s (~75 km/h) needed to carry the 360° vertical loop
};

export interface StuntElementBox {
  id: string;
  kind: 'boost' | 'ramp';
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  height?: number;
  boostAccel?: number;
}

export const STUNT_ELEMENTS: StuntElementBox[] = [
  // Opening Boost Pad into Ramp 1
  { id: 'boost-1', kind: 'boost', xMin: 26, xMax: 44, zMin: -4.2, zMax: 4.2, boostAccel: 26 },
  // Launch Ramp 1 (clean ballistic airtime jump)
  { id: 'ramp-1', kind: 'ramp', xMin: 56, xMax: 78, zMin: -5.4, zMax: 5.4, height: 5.2 },
  // Boost Pad 2 feeding directly into the 360° Vertical Loop
  { id: 'boost-2', kind: 'boost', xMin: 120, xMax: 146, zMin: -4.6, zMax: 4.6, boostAccel: 34 },
  // Double Jump Exit Ramp after Loop
  { id: 'ramp-2', kind: 'ramp', xMin: 218, xMax: 238, zMin: STUNT_LOOP_CONFIG.lateralShift - 5.4, zMax: STUNT_LOOP_CONFIG.lateralShift + 5.4, height: 4.6 },
];

export interface StuntTrackerState {
  score: number;
  bestScore: number;
  combo: number;
  comboTimer: number;
  airtimeSec: number;
  wasAirborne: boolean;
  activeLabel: string;
  labelTimer: number;
  loopsCompleted: number;
  inLoop: boolean;
  loopAngle: number; // 0..2*PI
  loopSpeed: number;
  boostTimer: number;
}

export function createStuntTracker(bestScore: number): StuntTrackerState {
  return {
    score: 0,
    bestScore,
    combo: 1,
    comboTimer: 0,
    airtimeSec: 0,
    wasAirborne: false,
    activeLabel: '',
    labelTimer: 0,
    loopsCompleted: 0,
    inLoop: false,
    loopAngle: 0,
    loopSpeed: 0,
    boostTimer: 0,
  };
}

export function sampleStuntFloor(x: number, z: number): { y: number; slopePitch: number; onBoost: boolean; boostAccel: number } {
  let y = 0;
  let slopePitch = 0;
  let onBoost = false;
  let boostAccel = 0;

  for (const el of STUNT_ELEMENTS) {
    if (x >= el.xMin && x <= el.xMax && z >= el.zMin && z <= el.zMax) {
      if (el.kind === 'boost') {
        onBoost = true;
        boostAccel = Math.max(boostAccel, el.boostAccel ?? 24);
      } else if (el.kind === 'ramp' && el.height) {
        const t = (x - el.xMin) / (el.xMax - el.xMin);
        const h = t * t * el.height;
        if (h > y) {
          y = h;
          const dhdx = (2 * t * el.height) / (el.xMax - el.xMin);
          slopePitch = Math.atan(dhdx);
        }
      }
    }
  }
  return { y, slopePitch, onBoost, boostAccel };
}

function awardStunt(tracker: StuntTrackerState, points: number, label: string): void {
  tracker.score += Math.round(points * tracker.combo);
  if (tracker.score > tracker.bestScore) tracker.bestScore = tracker.score;
  tracker.combo = Math.min(8, tracker.combo + 1);
  tracker.comboTimer = 4.2;
  tracker.activeLabel = label;
  tracker.labelTimer = 2.0;
}

export interface StuntStepEvents {
  enteredBoost: boolean;
  launchedRamp: boolean;
  enteredLoop: boolean;
  completedLoop: boolean;
  landedClean: boolean;
  needsRespawn: boolean;
}

/**
 * Pure simulation step for STUNT WORLDS physics (ballistic ramps, boost pads,
 * genuine 360° parametric vertical loop, combo scoring, safe recovery).
 */
export function stepStuntSimulation(
  vehicle: VehicleState,
  tracker: StuntTrackerState,
  dt: number,
  throttleInput: number,
): StuntStepEvents {
  const events: StuntStepEvents = {
    enteredBoost: false,
    launchedRamp: false,
    enteredLoop: false,
    completedLoop: false,
    landedClean: false,
    needsRespawn: false,
  };

  if (tracker.comboTimer > 0) {
    tracker.comboTimer = Math.max(0, tracker.comboTimer - dt);
    if (tracker.comboTimer === 0) tracker.combo = 1;
  }
  if (tracker.labelTimer > 0) {
    tracker.labelTimer = Math.max(0, tracker.labelTimer - dt);
    if (tracker.labelTimer === 0) tracker.activeLabel = '';
  }
  if (tracker.boostTimer > 0) {
    tracker.boostTimer = Math.max(0, tracker.boostTimer - dt);
  }

  // Full 360° Vertical Loop Traversal
  if (tracker.inLoop) {
    const cfg = STUNT_LOOP_CONFIG;
    tracker.loopSpeed = Math.max(24, tracker.loopSpeed + (throttleInput * 8 - Math.sin(tracker.loopAngle) * 5.2) * dt);
    const dTheta = (tracker.loopSpeed / cfg.radius) * dt;
    tracker.loopAngle += dTheta;

    const p = tracker.loopAngle / (Math.PI * 2);
    vehicle.x = cfg.centerX + Math.sin(tracker.loopAngle) * cfg.radius;
    vehicle.y = cfg.radius * (1 - Math.cos(tracker.loopAngle));
    vehicle.z = cfg.centerZ + p * cfg.lateralShift;
    vehicle.heading = 0;
    vehicle.visualPitch = tracker.loopAngle;
    vehicle.visualRoll = 0;
    vehicle.vx = Math.cos(tracker.loopAngle) * tracker.loopSpeed;
    vehicle.vy = Math.sin(tracker.loopAngle) * tracker.loopSpeed;
    vehicle.vz = (cfg.lateralShift / (Math.PI * 2)) * (tracker.loopSpeed / cfg.radius);
    vehicle.speed = tracker.loopSpeed;
    vehicle.speedAbs = tracker.loopSpeed;
    vehicle.wheelSpin += (tracker.loopSpeed / 0.34) * dt;
    vehicle.isAirborne = false;

    if (tracker.loopAngle >= Math.PI * 2) {
      tracker.inLoop = false;
      tracker.loopAngle = 0;
      vehicle.y = 0;
      vehicle.vy = 0;
      vehicle.visualPitch = 0;
      vehicle.z = cfg.centerZ + cfg.lateralShift;
      vehicle.vx = Math.max(28, tracker.loopSpeed);
      vehicle.vz = 0;
      tracker.loopsCompleted += 1;
      awardStunt(tracker, 1200, 'PERFECT LOOP');
      events.completedLoop = true;
    }
    return events;
  }

  // Trigger Loop entry when crossing base straight at speed
  const loopCfg = STUNT_LOOP_CONFIG;
  if (
    !vehicle.isAirborne &&
    Math.abs(vehicle.x - loopCfg.centerX) < 4.5 &&
    Math.abs(vehicle.z - loopCfg.centerZ) < loopCfg.width * 0.65 &&
    vehicle.vx > loopCfg.minEntrySpeed
  ) {
    tracker.inLoop = true;
    tracker.loopAngle = 0.04;
    tracker.loopSpeed = Math.max(28, vehicle.speedAbs);
    events.enteredLoop = true;
    return events;
  }

  const floor = sampleStuntFloor(vehicle.x, vehicle.z);
  if (floor.onBoost && !vehicle.isAirborne) {
    if (tracker.boostTimer <= 0.1) {
      events.enteredBoost = true;
      awardStunt(tracker, 250, 'BOOST');
    }
    tracker.boostTimer = 0.6;
  }

  // Vertical jump / gravity physics
  const onRampEdge =
    floor.y === 0 &&
    vehicle.y > 0.6 &&
    !vehicle.isAirborne;

  if (onRampEdge) {
    vehicle.isAirborne = true;
    vehicle.vy = Math.max(7.5, Math.min(18, vehicle.speedAbs * 0.42));
    tracker.airtimeSec = 0;
    events.launchedRamp = true;
  }

  if (vehicle.isAirborne) {
    tracker.airtimeSec += dt;
    vehicle.vy -= 19.5 * dt; // punchy arcade gravity
    vehicle.y += vehicle.vy * dt;
    vehicle.visualPitch = THREE.MathUtils.lerp(vehicle.visualPitch, THREE.MathUtils.clamp(vehicle.vy * 0.028, -0.35, 0.42), 1 - Math.exp(-8 * dt));

    if (vehicle.y <= floor.y) {
      vehicle.y = floor.y;
      vehicle.vy = 0;
      vehicle.isAirborne = false;
      vehicle.visualPitch = floor.slopePitch;
      if (tracker.airtimeSec >= 0.45) {
        awardStunt(tracker, Math.round(tracker.airtimeSec * 420), tracker.airtimeSec >= 1.1 ? 'BIG AIRTIME' : 'CLEAN LANDING');
        events.landedClean = true;
      }
      tracker.airtimeSec = 0;
    }
  } else {
    // Follow ramp surface smoothly
    if (floor.y > vehicle.y) {
      vehicle.y = floor.y;
      vehicle.vy = 0;
    } else if (vehicle.y > floor.y + 0.35) {
      vehicle.isAirborne = true;
      vehicle.vy = Math.max(4.0, vehicle.speedAbs * 0.36);
      events.launchedRamp = true;
    } else {
      vehicle.y = floor.y;
      vehicle.vy = 0;
    }
    vehicle.visualPitch = THREE.MathUtils.lerp(vehicle.visualPitch, floor.slopePitch, 1 - Math.exp(-14 * dt));
  }

  // Track boundary auto-recovery if player drives far out of arena
  if (vehicle.x > 330 || vehicle.x < -30 || Math.abs(vehicle.z) > 65 || vehicle.y < -6) {
    events.needsRespawn = true;
  }

  tracker.wasAirborne = vehicle.isAirborne;
  return events;
}

export interface StuntWorldRig {
  group: THREE.Group;
  hemiLight: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  tracker: StuntTrackerState;
  getSnapshot: () => StuntSnapshot;
  updateVisuals: (elapsedTime: number) => void;
  reset: (bestScore: number) => void;
  dispose: () => void;
}

/**
 * Toybox City miniature stunt playground: oversized desk floor, giant blocks,
 * stacked books, mug, glowing animated boost pads, launch ramps, and full 360° loop.
 */
export function createStuntWorld(initialBestScore: number): StuntWorldRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const hemiLight = new THREE.HemisphereLight(0xfff6e5, 0x7c5a38, 1.15);
  hemiLight.position.set(0, 120, 0);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff0d4, 1.6);
  sunLight.position.set(60, 110, 80);
  group.add(sunLight);

  // Oversized Toybox Wooden Desk Floor
  const floorGeo = new THREE.PlaneGeometry(600, 260);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xc89a64,
    roughness: 0.72,
    metalness: 0.04,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(140, -0.04, 0);
  floor.receiveShadow = true;
  group.add(floor);
  disposables.push(floorGeo, floorMat);

  // Main bright plastic toy road sections (before loop + after loop)
  const trackMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.34, metalness: 0.1 });
  const sideRailMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.32, metalness: 0.12 });
  const boostMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x00e5ff,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  disposables.push(trackMat, sideRailMat, boostMat);

  const segAGeo = new THREE.BoxGeometry(205, 0.2, 13.5);
  const segA = new THREE.Mesh(segAGeo, trackMat);
  segA.position.set(85, -0.08, 0);
  const segBGeo = new THREE.BoxGeometry(175, 0.2, 13.5);
  const segB = new THREE.Mesh(segBGeo, trackMat);
  segB.position.set(250, -0.08, STUNT_LOOP_CONFIG.lateralShift);
  group.add(segA, segB);
  disposables.push(segAGeo, segBGeo);

  // Build glowing animated Boost Pads & curved Launch Ramps matching STUNT_ELEMENTS exactly
  const boostMeshes: THREE.Mesh[] = [];
  for (const el of STUNT_ELEMENTS) {
    const len = el.xMax - el.xMin;
    const width = el.zMax - el.zMin;
    const cx = (el.xMin + el.xMax) * 0.5;
    const cz = (el.zMin + el.zMax) * 0.5;

    if (el.kind === 'boost') {
      const bGeo = new THREE.BoxGeometry(len, 0.08, width);
      const mesh = new THREE.Mesh(bGeo, boostMat);
      mesh.position.set(cx, 0.04, cz);
      group.add(mesh);
      boostMeshes.push(mesh);
      disposables.push(bGeo);
    } else if (el.kind === 'ramp' && el.height) {
      const segs = 16;
      const verts: number[] = [];
      const idxs: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const x = el.xMin + t * len;
        const h = t * t * el.height;
        verts.push(x, h, el.zMin, x, h, el.zMax);
        if (i < segs) {
          const b = i * 2;
          idxs.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      rGeo.setIndex(idxs);
      rGeo.computeVertexNormals();
      const rMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        roughness: 0.28,
        metalness: 0.1,
        side: THREE.DoubleSide,
      });
      const rMesh = new THREE.Mesh(rGeo, rMat);
      group.add(rMesh);
      disposables.push(rGeo, rMat);
    }
  }

  // Full 360° Vertical Loop Mesh (aligned strictly to STUNT_LOOP_CONFIG!)
  const cfg = STUNT_LOOP_CONFIG;
  const loopSegs = 64;
  const loopVerts: number[] = [];
  const loopIdxs: number[] = [];
  for (let i = 0; i <= loopSegs; i++) {
    const theta = (i / loopSegs) * Math.PI * 2;
    const p = i / loopSegs;
    const lx = cfg.centerX + Math.sin(theta) * cfg.radius;
    const ly = cfg.radius * (1 - Math.cos(theta));
    const lz = cfg.centerZ + p * cfg.lateralShift;
    loopVerts.push(
      lx, ly, lz - cfg.width * 0.5,
      lx, ly, lz + cfg.width * 0.5,
    );
    if (i < loopSegs) {
      const b = i * 2;
      loopIdxs.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const loopGeo = new THREE.BufferGeometry();
  loopGeo.setAttribute('position', new THREE.Float32BufferAttribute(loopVerts, 3));
  loopGeo.setIndex(loopIdxs);
  loopGeo.computeVertexNormals();
  const loopMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.28,
    metalness: 0.2,
    side: THREE.DoubleSide,
  });
  const loopMesh = new THREE.Mesh(loopGeo, loopMat);
  group.add(loopMesh);
  disposables.push(loopGeo, loopMat);

  // Outer structural toy loop rings for silhouette clarity
  const ringGeo = new THREE.TorusGeometry(cfg.radius + 0.55, 0.36, 10, 64);
  const ringL = new THREE.Mesh(ringGeo, sideRailMat);
  ringL.position.set(cfg.centerX, cfg.radius, cfg.centerZ - cfg.width * 0.55);
  const ringR = new THREE.Mesh(ringGeo, sideRailMat);
  ringR.position.set(cfg.centerX, cfg.radius, cfg.centerZ + cfg.lateralShift + cfg.width * 0.55);
  group.add(ringL, ringR);
  disposables.push(ringGeo);

  // Oversized Toybox City Props (Giant Books, Building Blocks, Coffee Mug)
  const blockDefs = [
    { x: 40, y: 12, z: -38, w: 18, h: 24, d: 18, col: 0xef4444 },
    { x: 88, y: 16, z: 36, w: 24, h: 32, d: 20, col: 0x3b82f6 },
    { x: 148, y: 20, z: -48, w: 28, h: 40, d: 22, col: 0x10b981 },
    { x: 205, y: 14, z: 42, w: 22, h: 28, d: 22, col: 0xf59e0b },
    { x: 262, y: 18, z: -36, w: 26, h: 36, d: 24, col: 0x8b5cf6 },
    { x: 112, y: 9, z: -32, w: 34, h: 18, d: 18, col: 0xec4899 }, // stacked book
  ];
  for (const b of blockDefs) {
    const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    const mat = new THREE.MeshStandardMaterial({ color: b.col, roughness: 0.55, metalness: 0.06 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(b.x, b.y, b.z);
    mesh.rotation.y = (b.x % 7) * 0.04;
    group.add(mesh);
    disposables.push(geo, mat);
  }

  // Giant Ceramic Coffee Mug Landmark
  const mugGeo = new THREE.CylinderGeometry(16, 15, 28, 24, 1, false);
  const mugMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.08 });
  const mug = new THREE.Mesh(mugGeo, mugMat);
  mug.position.set(228, 14, -56);
  group.add(mug);
  disposables.push(mugGeo, mugMat);

  const tracker = createStuntTracker(initialBestScore);

  return {
    group,
    hemiLight,
    sunLight,
    tracker,
    getSnapshot: (): StuntSnapshot => ({
      worldName: 'Toybox City',
      score: tracker.score,
      bestScore: tracker.bestScore,
      combo: tracker.combo,
      airtimeSec: tracker.airtimeSec,
      activeLabel: tracker.activeLabel,
      loopsCompleted: tracker.loopsCompleted,
      boostActive: tracker.boostTimer > 0,
    }),
    updateVisuals: (elapsedTime: number) => {
      boostMat.emissiveIntensity = 1.2 + Math.sin(elapsedTime * 9) * 0.6;
    },
    reset: (bestScore: number) => {
      const fresh = createStuntTracker(bestScore);
      Object.assign(tracker, fresh);
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

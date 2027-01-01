import * as THREE from 'three';
import {
  CharacterMoveInput,
  CharacterRole,
  CharacterState,
  applyCharacterLook,
  createCharacter,
  createInitialRoster,
  resolveCharacterCollisions,
  stepCharacterPhysics,
  toggleCharacterWeapon,
  triggerCharacterReload,
  triggerRagdoll,
  triggerStumble,
} from './characterCore';
import {
  DirtBikeInput,
  DirtBikeState,
  getDirtBikeSeatWorld,
  resetDirtBike,
  stepDirtBikePhysics,
  VehicleSeatAnchor,
} from './dirtBikeCore';
import {
  FACILITY_BOUNDS,
  HIGH_SPEED_STRAIGHT,
  LAB_SURFACES,
  SKIDPAD,
  WATER_BASIN,
} from './environmentCore';
import {
  clampToConnectedWorldBounds as clampToFacilityBounds,
  CONNECTED_WORLD_BOUNDS,
  getRegionAt,
  sampleConnectedWorldTerrain as sampleFacilityTerrain,
  WorldRegionId,
} from './connectedWorldCore';
import { createConnectedWorldScene } from './connectedWorldScene';
import { createBrassCasingPool } from './brassCasingPool';
import {
  BodyguardAiState,
  CompanionSuvState,
  createBodyguardRuntime,
  createCompanionSuv,
  getSuvSeatWorld,
  resetCompanionSuv,
  stepBodyguardAi,
} from './bodyguardCore';
import {
  computeUniversalVehicleCamera,
  SHARED_VEHICLE_SPECS,
  SharedVehicleClass,
} from './vehicleDynamics';
import {
  advanceFixedStepClock,
  createFixedStepClock,
  EngineeringHistoryLog,
  resetFixedStepClock,
  SimDiagnosticsSnapshot,
  SimulationEventBus,
  triggerSlowMoPulse,
  VehicleControllerRegistry,
} from './simulationCore';
import {
  computeInspectionOrbitCamera,
  ControlDebugSnapshot,
  createTestTrackLapState,
  projectToRouteMap,
  stepTestTrackLap,
  TRACK_JUMP_STATIONS,
  TrackJumpStation,
  TrackTelemetrySnapshot,
  ULTIMATE_TRACK_WAYPOINTS,
} from './testTrackCore';
import {
  createExperimentRecorder,
  ExperimentRecorder,
  getReplayFrameAt,
  recordExperimentFrame,
  ReplayCameraAngle,
  resetExperimentRecorder,
} from './experimentCore';
import {
  createFacilityInteractions,
  FacilityInteractions,
  findNearestInteraction,
  FleetPromptCandidate,
  NearestInteraction,
  resetFacilityInteractions,
  stepFacilityInteractions,
} from './interactionCore';
import {
  buildDetailedRifleRig,
  createCarDamageOverlay,
  createDirtBikeRig,
  createInterceptorSuvRig,
  createLabParticleSystem,
  createMarcusCarRig,
} from './labRigs';
import {
  applyMaterialImpact,
  createDebrisPool,
  createDefaultFacilityPanels,
  DebrisPiece,
  MATTER_SPECS,
  resetStructuralPanels,
  stepDebrisPool,
  stepStructuralPanels,
  StructuralPanel,
} from './matterCore';
import {
  applyVehicleZoneDamage,
  createVehicleDamageState,
  resetVehicleDamageState,
  resolveVehicleCharacterCollisions,
  VehicleDamageState,
} from './vehicleDamageCore';
import {
  createLabVehicleFleet,
  FLEET_SPAWNS,
  FleetVehicleId,
  getCarSeatWorld,
  LabVehicleFleet,
  resetLabVehicleFleet,
  SimpleCarState,
} from './vehicleFleet';
import {
  createWarhawkState,
  cycleVehicleCameraMode,
  DEFAULT_LAB_TUNING,
  getCameraModeLabel,
  getWarhawkCameraTransform,
  getWarhawkDoorStandWorld,
  getWarhawkSeatWorld,
  LabLightingPreset,
  LabVehicleTuning,
  resetWarhawkState,
  stepWarhawkPhysics,
  VehicleCameraMode,
  WARHAWK_WHEEL_CORNERS,
  WarhawkInput,
  WarhawkState,
} from './warhawkCore';
import { createWarhawkRig } from './warhawkRig';
import { createTrackDecalPool } from './trackDecalPool';
import { VehicleState } from '../types';

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export interface CharacterVisualRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  lArm: THREE.Group;
  rArm: THREE.Group;
  lLeg: THREE.Group;
  rLeg: THREE.Group;
  weapon?: THREE.Group;
  muzzleFlash?: THREE.Mesh;
  nameSprite?: THREE.Sprite;
  setFirstPerson: (fp: boolean) => void;
  update: (char: CharacterState, elapsed: number, seatAnchor?: VehicleSeatAnchor | null) => void;
  dispose: () => void;
}

export type ActiveVehicleKind = 'none' | 'vx01' | 'dirtbike' | 'warhawk' | 'suv';

export interface FleetSummaryItem {
  id: FleetVehicleId;
  label: string;
  owner: 'cam' | 'marcus' | 'kane';
  kind: 'car' | 'dirtbike' | 'warhawk' | 'suv';
  damagePct: number;
  occupiedBy: string | null;
}

export interface LabCarInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake?: boolean;
}

export interface WarhawkTelemetrySnapshot {
  speedKmh: number;
  rpm: number;
  gear: number;
  boostBar: number;
  slipPct: number;
  suspAvgPct: number;
  rollDeg: number;
  pitchDeg: number;
  peakImpactG: number;
  damagePct: number;
  turretAmmo: number;
  turretReloading: boolean;
  turretSpinUp: number;
  turretBarrelHeat: number;
  inGunnerSeat: boolean;
  passengerDoorOpen: boolean;
  crew: { driver: string | null; passenger: string | null; gunner: string | null };
}

export interface RealityLabSnapshot {
  controllingVehicle: boolean;
  controllingVehicleKind: ActiveVehicleKind;
  activeVehicleId: FleetVehicleId | null;
  activeVehicleLabel: string | null;
  cameraFirstPerson: boolean;
  cameraMode: VehicleCameraMode;
  cameraModeLabel: string;
  lightingPreset: LabLightingPreset;
  tuning: LabVehicleTuning;
  showTelemetry: boolean;
  regionId: WorldRegionId;
  regionName: string;
  regionTagline: string;
  streamSummary: Record<WorldRegionId, string>;
  bodyguardState: BodyguardAiState;
  bodyguardStatus: string;
  bikeGear: number;
  bikeRpm: number;
  bikeManualMode: boolean;
  warhawk: WarhawkTelemetrySnapshot;
  posture: CharacterState['posture'];
  surfaceLabel: string;
  inWater: boolean;
  interactionLabel: string | null;
  interactionKind: NearestInteraction['kind'] | null;
  interactionTargetId: string | null;
  weaponEquipped: boolean;
  aiming: boolean;
  ammo: number;
  reloading: boolean;
  bikeSpeedKmh: number;
  bikeLeanDeg: number;
  bikeFallen: boolean;
  activeNpcs: Array<{ id: string; name: string; role: CharacterRole; posture: string; status: string }>;
  fleetSummary: FleetSummaryItem[];
  elenaStatus: string;
  elenaCommand: 'follow' | 'wait';
  experimentLog: string[];
  vehicleDamagePct: number;
  marcusCarDamagePct: number;
  paused: boolean;
  replaying: boolean;
  speedScale: number;
  replayCamera: ReplayCameraAngle;
  replayFrames: number;
  replayProgress: number;
  showDiagnostics: boolean;
  metrics: ExperimentRecorder['metrics'];
  diagnostics: SimDiagnosticsSnapshot;
  track: TrackTelemetrySnapshot;
}

function makeLabelTexture(text: string, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 56;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 56);
    ctx.fillStyle = 'rgba(10, 16, 24, 0.78)';
    const r = 10;
    ctx.beginPath();
    ctx.moveTo(r, 2);
    ctx.lineTo(254 - r, 2);
    ctx.quadraticCurveTo(254, 2, 254, 2 + r);
    ctx.lineTo(254, 54 - r);
    ctx.quadraticCurveTo(254, 54, 254 - r, 54);
    ctx.lineTo(r, 54);
    ctx.quadraticCurveTo(2, 54, 2, 54 - r);
    ctx.lineTo(2, 2 + r);
    ctx.quadraticCurveTo(2, 2, r, 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(10, 48, 236, 3);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 26);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeConcreteGridTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6c737c';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4200; i++) {
      const v = 96 + ((i * 37) % 34);
      ctx.fillStyle = `rgb(${v},${v + 4},${v + 9})`;
      ctx.fillRect((i * 73) % 512, (i * 197) % 512, 2, 2);
    }
    ctx.strokeStyle = 'rgba(42, 48, 56, 0.52)';
    ctx.lineWidth = 3;
    for (let p = 0; p <= 512; p += 128) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(512, p);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 15);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAsphaltGridTexture(repeatX = 4, repeatY = 4): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#262d36';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 6000; i++) {
      const v = 32 + ((i * 29) % 24);
      ctx.fillStyle = `rgb(${v},${v + 4},${v + 9})`;
      ctx.fillRect((i * 89) % 512, (i * 163) % 512, 2, 2);
    }
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.lineWidth = 2;
    for (let p = 0; p <= 512; p += 64) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(512, p);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
    ctx.lineWidth = 4;
    ctx.setLineDash([20, 18]);
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 512);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHazardStripeTexture(repeatX = 14): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#181c22';
    for (let x = -64; x < 320; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 24, 0);
      ctx.lineTo(x - 16, 64);
      ctx.lineTo(x - 40, 64);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Shared layered procedural tactical humanoid rig used by Cam and all 4 NPCs.
 * Supports standing, crouching, prone, car driving/passenger, dirt bike riding/pillion,
 * partial stumble, and true 7-limb ragdoll rendering driven directly from `char.limbs`.
 * Facing +X in local frame (+Y up, +Z right).
 */
export function createCharacterRig(role: CharacterRole, labelName: string): CharacterVisualRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const mkMat = (color: number, roughness = 0.72, metalness = 0.08) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    disposables.push(m);
    return m;
  };
  const mkBox = (w: number, h: number, d: number, mat: THREE.Material) => {
    const g = new THREE.BoxGeometry(w, h, d);
    disposables.push(g);
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  const mkCyl = (rt: number, rb: number, h: number, segs: number, mat: THREE.Material) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs);
    disposables.push(g);
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  const isCam = role === 'player';
  const isFemale = role === 'weapons' || role === 'companion';
  const skinHex =
    role === 'engineer' ? 0x8d5b3e :
    role === 'companion' ? 0xd8a382 :
    role === 'weapons' ? 0xe0b294 :
    0xd29c74;
  const shirtHex =
    isCam ? 0x4b5b3a :
    role === 'driver' ? 0x1e293b :
    role === 'weapons' ? 0x3f4752 :
    role === 'companion' ? 0x3c4d3b :
    0x1e3a5f;
  const pantsHex =
    isCam ? 0x424e33 :
    role === 'driver' ? 0x181c22 :
    role === 'companion' ? 0x22272c :
    0x2c343d;
  const accentHex =
    isCam ? 0x272c22 :
    role === 'driver' ? 0xf97316 :
    role === 'weapons' ? 0x4f5a44 :
    role === 'companion' ? 0x1d2428 :
    0xfacc15;

  const skinMat = mkMat(skinHex, 0.62, 0.02);
  const shirtMat = mkMat(shirtHex, 0.76, 0.04);
  const pantsMat = mkMat(pantsHex, 0.82, 0.04);
  const accentMat = mkMat(accentHex, 0.56, 0.16);
  const gearMat = mkMat(0x1f2428, 0.64, 0.25);
  const bootMat = mkMat(0x15181c, 0.54, 0.14);
  const soleMat = mkMat(0x2d3238, 0.9, 0.02);
  const darkHairMat = mkMat(role === 'companion' ? 0x3b2416 : 0x211915, 0.85, 0.02);
  const glassesMat = mkMat(0x0b0f16, 0.14, 0.85);

  const shoulderSpan = isCam ? 0.28 : isFemale ? 0.21 : 0.25;
  const torsoW = isCam ? 0.29 : isFemale ? 0.21 : 0.26;
  const torsoD = isCam ? 0.48 : isFemale ? 0.35 : 0.42;
  const heightScale = isCam ? 1.03 : isFemale ? 0.94 : 1.0;

  // Grounded contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.42, 16);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x090d12,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  disposables.push(shadowGeo, shadowMat);
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.94 * heightScale;
  root.add(pelvis);

  const hipMesh = mkBox(torsoW * 0.88, 0.2, torsoD * 0.82, pantsMat);
  const belt = mkBox(torsoW * 0.94, 0.065, torsoD * 0.88, gearMat);
  belt.position.y = 0.06;
  const holster = mkBox(0.08, 0.14, 0.055, gearMat);
  holster.position.set(0.0, -0.04, torsoD * 0.45);
  pelvis.add(hipMesh, belt, holster);

  const torso = new THREE.Group();
  torso.position.y = 0.11;
  pelvis.add(torso);

  // Layered chest & tapered waist silhouette
  const waistMesh = mkBox(torsoW * 0.82, 0.16, torsoD * 0.82, shirtMat);
  waistMesh.position.y = 0.08;
  const chestMesh = mkBox(torsoW, 0.34, torsoD, shirtMat);
  chestMesh.position.y = 0.31;
  const neck = mkCyl(0.058, 0.065, 0.12, 8, skinMat);
  neck.position.y = 0.51;
  torso.add(waistMesh, chestMesh, neck);

  // Tactical plate carrier + front mag pouches + rear pack
  const vest = mkBox(torsoW + 0.05, 0.31, torsoD * 0.84, accentMat);
  vest.position.y = 0.29;
  const pouchL = mkBox(0.045, 0.1, 0.075, gearMat);
  pouchL.position.set(torsoW * 0.5 + 0.035, 0.21, -0.085);
  const pouchC = pouchL.clone();
  pouchC.position.z = 0;
  const pouchR = pouchL.clone();
  pouchR.position.z = 0.085;
  const backPack = mkBox(0.085, 0.24, torsoD * 0.62, gearMat);
  backPack.position.set(-(torsoW * 0.5 + 0.05), 0.3, 0);
  torso.add(vest, pouchL, pouchC, pouchR, backPack);

  // Sculpted head + identity features
  const head = new THREE.Group();
  head.position.y = 0.56;
  torso.add(head);

  const skull = mkCyl(0.098, 0.086, 0.23, 10, skinMat);
  skull.scale.set(1.08, 1.0, 0.96);
  skull.position.y = 0.12;
  const nose = mkBox(0.035, 0.05, 0.028, skinMat);
  nose.position.set(0.105, 0.12, 0);
  head.add(skull, nose);

  if (isCam) {
    const beard = mkBox(0.1, 0.11, 0.18, darkHairMat);
    beard.position.set(0.068, 0.06, 0);
    const shades = mkBox(0.055, 0.048, 0.19, glassesMat);
    shades.position.set(0.095, 0.155, 0);
    const hair = mkBox(0.21, 0.065, 0.195, darkHairMat);
    hair.position.set(-0.008, 0.24, 0);
    head.add(beard, shades, hair);
  } else if (role === 'companion') {
    const hairTop = mkBox(0.21, 0.08, 0.2, darkHairMat);
    hairTop.position.set(-0.01, 0.235, 0);
    const hairBack = mkBox(0.085, 0.21, 0.19, darkHairMat);
    hairBack.position.set(-0.095, 0.13, 0);
    const ponytail = mkCyl(0.034, 0.024, 0.24, 8, darkHairMat);
    ponytail.position.set(-0.16, 0.08, 0);
    ponytail.rotation.z = 0.34;
    const eyes = mkBox(0.02, 0.026, 0.11, glassesMat);
    eyes.position.set(0.1, 0.15, 0);
    head.add(hairTop, hairBack, ponytail, eyes);
  } else if (role === 'weapons') {
    const hair = mkBox(0.205, 0.075, 0.195, darkHairMat);
    hair.position.set(-0.01, 0.235, 0);
    const earCupL = mkBox(0.055, 0.075, 0.048, accentMat);
    earCupL.position.set(0, 0.14, -0.105);
    const earCupR = earCupL.clone();
    earCupR.position.z = 0.105;
    const mic = mkBox(0.09, 0.016, 0.016, gearMat);
    mic.position.set(0.07, 0.095, 0.09);
    head.add(hair, earCupL, earCupR, mic);
  } else if (role === 'engineer') {
    const helmetMat = mkMat(0xf8fafc, 0.26, 0.12);
    const hat = mkCyl(0.115, 0.125, 0.11, 10, helmetMat);
    hat.position.set(0.0, 0.235, 0);
    const brim = mkBox(0.12, 0.024, 0.21, helmetMat);
    brim.position.set(0.11, 0.195, 0);
    head.add(hat, brim);
  } else {
    const hair = mkBox(0.21, 0.068, 0.195, darkHairMat);
    hair.position.set(-0.006, 0.24, 0);
    const shades = mkBox(0.05, 0.046, 0.185, glassesMat);
    shades.position.set(0.095, 0.15, 0);
    head.add(hair, shades);
  }

  const buildArm = (zSign: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.43, zSign * shoulderSpan);
    const pauldron = mkBox(isCam ? 0.145 : 0.118, 0.09, isCam ? 0.145 : 0.118, accentMat);
    pauldron.position.y = -0.02;
    const upper = mkCyl(isCam ? 0.062 : 0.048, isCam ? 0.056 : 0.043, 0.26, 8, shirtMat);
    upper.position.y = -0.14;
    const elbow = mkBox(isCam ? 0.11 : 0.085, 0.06, isCam ? 0.11 : 0.085, gearMat);
    elbow.position.y = -0.265;
    const forearm = mkCyl(isCam ? 0.054 : 0.042, isCam ? 0.046 : 0.036, 0.24, 8, skinMat);
    forearm.position.y = -0.39;
    const glove = mkBox(0.082, 0.082, 0.068, gearMat);
    glove.position.y = -0.53;
    const fingers = mkBox(0.064, 0.05, 0.06, skinMat);
    fingers.position.set(0.014, -0.58, 0);
    pivot.add(pauldron, upper, elbow, forearm, glove, fingers);
    torso.add(pivot);
    return pivot;
  };
  const lArm = buildArm(-1);
  const rArm = buildArm(1);

  let weapon: THREE.Group | undefined;
  let muzzleFlash: THREE.Mesh | undefined;
  if (role === 'weapons' || role === 'player') {
    const built = buildDetailedRifleRig(accentMat, disposables);
    weapon = built.group;
    muzzleFlash = built.muzzleFlash;
    weapon.position.set(0.06, -0.44, -0.05);
    weapon.rotation.z = -Math.PI / 2;
    weapon.visible = role === 'weapons';
    rArm.add(weapon);
  }

  const buildLeg = (zSign: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(0, -0.08, zSign * (isFemale ? 0.105 : 0.13));
    const thigh = mkCyl(isCam ? 0.08 : 0.066, isCam ? 0.072 : 0.058, 0.42 * heightScale, 8, pantsMat);
    thigh.position.y = -0.21 * heightScale;
    const knee = mkBox(0.145, 0.085, 0.135, gearMat);
    knee.position.set(0.015, -0.41 * heightScale, 0);
    const calf = mkCyl(isCam ? 0.068 : 0.056, isCam ? 0.056 : 0.048, 0.36 * heightScale, 8, pantsMat);
    calf.position.y = -0.58 * heightScale;
    const boot = mkBox(0.26, 0.125, 0.13, bootMat);
    boot.position.set(0.055, -0.78 * heightScale, 0);
    const sole = mkBox(0.27, 0.035, 0.136, soleMat);
    sole.position.set(0.055, -0.84 * heightScale, 0);
    pivot.add(thigh, knee, calf, boot, sole);
    pelvis.add(pivot);
    return pivot;
  };
  const lLeg = buildLeg(-1);
  const rLeg = buildLeg(1);

  let nameSprite: THREE.Sprite | undefined;
  if (!isCam) {
    const roleTagColor =
      role === 'driver' ? '#f97316' :
      role === 'weapons' ? '#ef4444' :
      role === 'companion' ? '#38bdf8' : '#facc15';
    const tex = makeLabelTexture(labelName, roleTagColor);
    disposables.push(tex);
    const sm = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      opacity: 0.9,
    });
    disposables.push(sm);
    nameSprite = new THREE.Sprite(sm);
    nameSprite.scale.set(0.88, 0.2, 1);
    nameSprite.position.set(0, 2.15, 0);
    root.add(nameSprite);
  }

  let firstPersonHidden = false;
  const _tmpVec = new THREE.Vector3();

  // Helper to aim an arm or leg pivot roughly toward a world-space ragdoll limb target
  const orientLimbToward = (
    pivot: THREE.Object3D,
    fromWorld: { x: number; y: number; z: number },
    toWorld: { x: number; y: number; z: number },
    rootYaw: number,
    defaultPitchZ: number,
  ) => {
    const dx = toWorld.x - fromWorld.x;
    const dy = toWorld.y - fromWorld.y;
    const dz = toWorld.z - fromWorld.z;
    const cosY = Math.cos(rootYaw);
    const sinY = Math.sin(rootYaw);
    const lx = dx * cosY + dz * sinY;
    const lz = -dx * sinY + dz * cosY;
    const tiltZ = Math.atan2(lx, -dy);
    const tiltX = Math.atan2(lz, Math.hypot(lx, dy) + 0.01);
    pivot.rotation.set(
      Math.max(-1.45, Math.min(1.45, tiltX * 0.9)),
      0,
      Math.max(-2.1, Math.min(2.1, tiltZ * 0.85 + defaultPitchZ * 0.15)),
    );
  };

  return {
    root,
    pelvis,
    torso,
    head,
    lArm,
    rArm,
    lLeg,
    rLeg,
    weapon,
    muzzleFlash,
    nameSprite,
    setFirstPerson: (fp: boolean) => {
      if (fp === firstPersonHidden) return;
      firstPersonHidden = fp;
      head.visible = !fp;
      chestMesh.visible = !fp;
      waistMesh.visible = !fp;
      neck.visible = !fp;
      vest.visible = !fp;
      pouchL.visible = !fp;
      pouchC.visible = !fp;
      pouchR.visible = !fp;
      backPack.visible = !fp;
      hipMesh.visible = !fp;
      belt.visible = !fp;
      holster.visible = !fp;
      lLeg.visible = !fp;
      rLeg.visible = !fp;
    },
    update: (char: CharacterState, elapsed: number, seatAnchor?: VehicleSeatAnchor | null) => {
      // NEVER hide characters when mounted in cars or on dirt bikes!
      root.visible = true;

      if (char.inVehicle && seatAnchor) {
        contactShadow.visible = false;
        root.position.set(seatAnchor.x, seatAnchor.y, seatAnchor.z);
        root.rotation.set(seatAnchor.roll, -seatAnchor.yaw, seatAnchor.pitch);
        pelvis.position.set(0, 0.06, 0);
        head.rotation.set(0, 0, -seatAnchor.pitch * 0.4);
        if (weapon) weapon.visible = false;
        if (muzzleFlash) muzzleFlash.visible = false;

        if (char.posture === 'riding_bike') {
          // Leaning forward gripping handlebars, knees tucked over footpegs
          torso.rotation.set(0, 0, -0.34);
          lArm.rotation.set(-0.22, 0, 1.08);
          rArm.rotation.set(0.22, 0, 1.08);
          lLeg.rotation.set(-0.18, 0, 0.92);
          rLeg.rotation.set(0.18, 0, 0.92);
          if (nameSprite) nameSprite.position.set(0, 1.38, 0);
        } else if (char.posture === 'passenger_bike') {
          // Elena seated on rear pillion pad gripping Cam's waist/strap!
          torso.rotation.set(0, 0, -0.30);
          lArm.rotation.set(-0.14, 0, 0.96);
          rArm.rotation.set(0.14, 0, 0.96);
          lLeg.rotation.set(-0.22, 0, 0.88);
          rLeg.rotation.set(0.22, 0, 0.88);
          if (nameSprite) nameSprite.position.set(0, 1.34, 0);
        } else if (char.posture === 'driving') {
          // Seated inside car reaching toward steering wheel
          torso.rotation.set(0, 0, 0.08);
          lArm.rotation.set(-0.08, 0, 1.15);
          rArm.rotation.set(0.08, 0, 1.15);
          lLeg.rotation.set(0, 0, 1.25);
          rLeg.rotation.set(0, 0, 1.25);
          if (nameSprite) nameSprite.position.set(0, 1.32, 0);
        } else {
          // Passenger inside car
          torso.rotation.set(0, 0, 0.12);
          lArm.rotation.set(-0.1, 0, 0.72);
          rArm.rotation.set(0.1, 0, 0.72);
          lLeg.rotation.set(0, 0, 1.28);
          rLeg.rotation.set(0, 0, 1.28);
          if (nameSprite) nameSprite.position.set(0, 1.32, 0);
        }
        return;
      }

      contactShadow.visible = !char.isRagdoll;
      root.position.set(char.x, char.y, char.z);
      root.rotation.set(0, -char.yaw, 0);

      if (char.isRagdoll) {
        // Real 7-limb ragdoll pose driven from simulated char.limbs world coordinates!
        const pel = char.limbs[0];
        const tor = char.limbs[1];
        const hd = char.limbs[2];
        const la = char.limbs[3];
        const ra = char.limbs[4];
        const ll = char.limbs[5];
        const rl = char.limbs[6];

        const tdx = tor.x - pel.x;
        const tdy = tor.y - pel.y;
        const tdz = tor.z - pel.z;
        const bodyYaw = Math.atan2(tdz, tdx);
        const horizLen = Math.hypot(tdx, tdz);
        // Pitch from upright vertical (+Y) toward horizontal lie
        const spineTilt = Math.atan2(horizLen, Math.max(-0.4, tdy));

        const groundY = sampleFacilityTerrain(pel.x, pel.z).y;
        root.position.set(pel.x, Math.max(groundY + 0.14, pel.y), pel.z);
        root.rotation.set(0, -bodyYaw, 0);
        pelvis.position.set(0, 0.04, 0);
        torso.rotation.set(0, 0, -spineTilt * 0.92);

        _tmpVec.set(hd.x - tor.x, hd.y - tor.y, hd.z - tor.z);
        head.rotation.set(0, 0, Math.max(-0.9, Math.min(0.9, -_tmpVec.y * 0.8)));

        orientLimbToward(lArm, tor, la, bodyYaw, -0.5);
        orientLimbToward(rArm, tor, ra, bodyYaw, 0.5);
        orientLimbToward(lLeg, pel, ll, bodyYaw, -0.15);
        orientLimbToward(rLeg, pel, rl, bodyYaw, 0.15);

        if (weapon) weapon.visible = false;
        if (muzzleFlash) muzzleFlash.visible = false;
        if (nameSprite) nameSprite.position.set(0, 1.15, 0);
        return;
      }

      if (nameSprite) nameSprite.position.set(0, 2.22 - char.crouchLevel * 0.65, 0);

      const crouchDrop = char.crouchLevel * 0.36;
      const isProne = char.crouchLevel >= 0.8;
      pelvis.position.y = (0.94 * heightScale) - crouchDrop;
      pelvis.position.x = 0;
      pelvis.position.z = 0;

      if (char.posture === 'stumble') {
        const leanMag = Math.min(1, char.stumbleTimer * 2.2) * 0.36;
        torso.rotation.set(char.stumbleDirZ * leanMag * 0.5, 0, -char.stumbleDirX * leanMag);
        lArm.rotation.set(-0.55, 0, 0.95);
        rArm.rotation.set(0.55, 0, 0.85);
        lLeg.rotation.set(0, 0, -0.22);
        rLeg.rotation.set(0, 0, 0.28);
        head.rotation.set(0, 0, -0.18);
        return;
      }

      torso.rotation.set(0, 0, isProne ? -Math.PI * 0.42 : -char.crouchLevel * 0.28);

      const moving =
        char.posture === 'walk' ||
        char.posture === 'jog' ||
        char.posture === 'sprint' ||
        char.posture === 'crouch' ||
        char.posture === 'crawl';
      const amp =
        char.posture === 'sprint' ? 0.84 :
        char.posture === 'jog' ? 0.64 :
        char.posture === 'walk' ? 0.42 :
        moving ? 0.25 : 0;

      const swing = moving ? Math.sin(char.walkPhase) * amp : 0;
      const breath = Math.sin(elapsed * 2.2) * 0.015;

      pelvis.position.y += moving ? Math.abs(Math.cos(char.walkPhase)) * 0.04 : breath;
      lLeg.rotation.set(0, 0, swing);
      rLeg.rotation.set(0, 0, -swing);

      if (weapon) weapon.visible = char.weaponEquipped;
      if (muzzleFlash) muzzleFlash.visible = char.weaponEquipped && char.recoilKick > 0.35;

      if (char.carriedObjectId) {
        lArm.rotation.set(0, 0, 1.25);
        rArm.rotation.set(0, 0, 1.25);
      } else if (char.weaponEquipped) {
        const adsLift = char.aiming ? 0.14 : 0;
        lArm.rotation.set(0.25, 0, 1.32 + adsLift);
        rArm.rotation.set(-0.1, 0, 1.44 + adsLift + char.recoilKick * 0.14);
      } else {
        lArm.rotation.set(0, 0, -swing * 0.85);
        rArm.rotation.set(0, 0, swing * 0.85);
      }

      head.rotation.set(0, 0, -char.pitch * 0.55);
      if (firstPersonHidden) {
        pelvis.position.y = 1.48 - crouchDrop;
        if (char.weaponEquipped) {
          lArm.rotation.set(0.28, 0, 1.25 + (char.aiming ? 0.16 : 0));
          rArm.rotation.set(-0.14, 0, 1.46 + (char.aiming ? 0.14 : 0) + char.recoilKick * 0.12);
        } else {
          lArm.rotation.set(0, 0, 0.72 + swing * 0.12);
          rArm.rotation.set(0, 0, 0.72 - swing * 0.12);
        }
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export interface RealityLabSystem {
  group: THREE.Group;
  roster: CharacterState[];
  panels: StructuralPanel[];
  debris: DebrisPiece[];
  interactions: FacilityInteractions;
  vehicleDamage: VehicleDamageState;
  fleet: LabVehicleFleet;
  warhawk: WarhawkState;
  kaneSuv: CompanionSuvState;
  kane: CharacterState;
  recorder: ExperimentRecorder;
  playerBike: DirtBikeState;
  controllingVehicle: boolean;
  controllingVehicleKind: ActiveVehicleKind;
  activeVehicleId: FleetVehicleId | null;
  cameraFirstPerson: boolean;
  cameraMode: VehicleCameraMode;
  lightingPreset: LabLightingPreset;
  tuning: LabVehicleTuning;
  inWarhawkGunnerSeat: boolean;
  stepSimulation: (
    dt: number,
    camInput: CharacterMoveInput,
    vehicle: VehicleState,
    bikeInput: DirtBikeInput,
    onWeaponShot?: (x: number, y: number, z: number) => void,
    onImpactSound?: (intensity: number) => void,
    carInput?: LabCarInput,
    warhawkInput?: WarhawkInput,
    onTurretShot?: (spinUp?: number) => void,
    onDoorClunk?: (open: boolean) => void,
  ) => void;
  updateVisuals: (elapsedTime: number, vehicle: VehicleState, vehicleRoot?: THREE.Group) => void;
  updateCamera: (
    camera: THREE.PerspectiveCamera,
    dt: number,
    vehicle: VehicleState,
    camDistanceScale: number,
  ) => void;
  tryInteract: (vehicle: VehicleState) => string | null;
  lookCamera: (yawDelta: number, pitchDelta: number) => void;
  toggleCameraView: () => void;
  toggleWarhawkGunner: () => boolean;
  setTurretFiring: (held: boolean) => void;
  reloadWarhawkTurret: () => void;
  setBikeRiderWeight: (value: number) => void;
  shiftBikeGear: (dir: -1 | 1) => void;
  toggleBikeManualMode: () => boolean;
  setLightingPreset: (preset: LabLightingPreset) => void;
  setTuning: (partial: Partial<LabVehicleTuning>) => void;
  resetTuning: () => void;
  toggleTelemetry: () => boolean;
  resetWarhawk: () => void;
  togglePosture: (mode: 'crouch' | 'prone') => void;
  toggleWeapon: () => boolean;
  setWeaponAiming: (active: boolean) => void;
  setWeaponFiring: (active: boolean) => void;
  reloadWeapon: () => boolean;
  toggleCompanionCommand: () => 'follow' | 'wait';
  resetWalls: () => void;
  resetVehicles: (vehicle: VehicleState) => void;
  resetNpcs: () => void;
  resetProps: () => void;
  resetExperiment: (vehicle: VehicleState) => void;
  detachOverlays: () => void;
  setRawControlDebug: (rawSteer: number, rawPedal: number, rawLean: number) => void;
  startInspection: (targetId: string) => void;
  stopInspection: () => void;
  setInspectionPose: (pose: 'idle' | 'walk' | 'run') => void;
  triggerTransformShowcase: (vehicle: VehicleState) => void;
  stopTransformShowcase: () => void;
  jumpToStation: (stationId: TrackJumpStation['id'], vehicle: VehicleState) => void;
  getSnapshot: (vehicle: VehicleState) => RealityLabSnapshot;
  dispose: () => void;
}

const MAYA_STATIONS: Array<[number, number, string]> = [
  [23.5, -18, 'Station Alpha'],
  [26.0, -12, 'Station Bravo'],
  [28.0, -16, 'Station Charlie'],
  [26.0, -6, 'Station Delta'],
];

function stepSimpleCarPhysics(car: SimpleCarState, inp: LabCarInput, dt: number): { hitWall: boolean; impactSpeed: number } {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const terr = sampleFacilityTerrain(car.x, car.z);
  const dmg = car.damage;
  const radius = Math.max(0.2, car.wheelRadius || 0.34);

  // Explicit parked hold state: unoccupied cars never drift, reverse, or spin wheels!
  if (car.parked && inp.throttle <= 0.001 && inp.brake <= 0.001 && Math.abs(inp.steer) <= 0.001) {
    car.braking = false;
    car.steerAngle *= Math.pow(0.08, safeDt);
    car.vx *= Math.pow(0.05, safeDt);
    car.vz *= Math.pow(0.05, safeDt);
    if (Math.hypot(car.vx, car.vz) < 0.05) {
      car.vx = 0;
      car.vz = 0;
      car.speed = 0;
      car.speedAbs = 0;
    } else {
      const cH = Math.cos(car.heading);
      const sH = Math.sin(car.heading);
      car.speed = car.vx * cH + car.vz * sH;
      car.speedAbs = Math.hypot(car.vx, car.vz);
      car.x += car.vx * safeDt;
      car.z += car.vz * safeDt;
      car.wheelSpin += (car.speed / radius) * safeDt;
    }
    car.y = sampleFacilityTerrain(car.x, car.z).y;
    car.roll *= Math.pow(0.1, safeDt);
    car.pitch *= Math.pow(0.1, safeDt);
    return { hitWall: false, impactSpeed: 0 };
  }

  const grip = Math.max(0.32, terr.spec.grip * dmg.gripMultiplier);
  const cosH = Math.cos(car.heading);
  const sinH = Math.sin(car.heading);

  let fwd = car.vx * cosH + car.vz * sinH;
  let lat = -car.vx * sinH + car.vz * cosH;

  const steerBias = Math.max(-1, Math.min(1, inp.steer + dmg.steeringPullBias));
  car.steerAngle += (steerBias * 0.48 - car.steerAngle) * Math.min(1, safeDt * 12);

  const maxSpeed = 42 * dmg.powerMultiplier;
  let longAccel = 0;
  if (inp.throttle > 0.01) {
    longAccel += inp.throttle * 18.5 * grip * dmg.powerMultiplier * (1 - Math.min(0.65, Math.max(0, fwd) / maxSpeed * 0.65));
  }
  car.braking = inp.brake > 0.1 || Boolean(inp.handbrake);
  if (inp.brake > 0.01) {
    if (fwd > 0.35) {
      longAccel -= inp.brake * 22 * grip;
    } else if (!car.parked) {
      longAccel -= inp.brake * 8.5 * grip;
    } else {
      fwd = 0;
    }
  }
  if (inp.handbrake) {
    fwd *= Math.pow(0.28, safeDt);
  }

  fwd += longAccel * safeDt;
  const drag = (0.35 + terr.spec.drag * 0.25) * (terr.inWater ? 2.2 : 1.0);
  fwd -= fwd * drag * safeDt;
  fwd = Math.max(-10, Math.min(maxSpeed, fwd));

  const latKill = Math.min(1, (inp.handbrake ? 2.6 : 7.5 + grip * 6.5) * safeDt);
  lat *= 1 - latKill;

  const turnRate = car.steerAngle * Math.min(1, Math.abs(fwd) / 3.0) * (fwd >= 0 ? 1 : -1) * 2.55;
  car.heading += turnRate * safeDt;

  const nCos = Math.cos(car.heading);
  const nSin = Math.sin(car.heading);
  car.vx = nCos * fwd - nSin * lat;
  car.vz = nSin * fwd + nCos * lat;
  car.speed = fwd;
  car.speedAbs = Math.hypot(car.vx, car.vz);

  car.x += car.vx * safeDt;
  car.z += car.vz * safeDt;
  let hitWall = false;
  let impactSpeed = 0;
  const cl = clampToFacilityBounds(car.x, car.z, 2.5);
  if (cl.hitWall) {
    hitWall = true;
    impactSpeed = car.speedAbs;
    car.x = cl.x;
    car.z = cl.z;
    if (car.speedAbs > 3.2) {
      applyVehicleZoneDamage(car.damage, car.heading, Math.cos(car.heading), Math.sin(car.heading), car.speedAbs * 0.65);
    }
    car.vx *= -0.28;
    car.vz *= -0.28;
  }

  car.y = sampleFacilityTerrain(car.x, car.z).y;
  if (Math.abs(fwd) > 0.02) {
    car.wheelSpin += (fwd / radius) * safeDt;
  }
  const tgtRoll = -car.steerAngle * Math.min(1, car.speedAbs / 18) * 0.08;
  const tgtPitch = Math.max(-0.07, Math.min(0.07, longAccel * 0.004));
  car.roll += (tgtRoll - car.roll) * Math.min(1, safeDt * 10);
  car.pitch += (tgtPitch - car.pitch) * Math.min(1, safeDt * 10);
  return { hitWall, impactSpeed };
}

export function createRealityLabSystem(): RealityLabSystem {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const roster = createInitialRoster();
  const kane = createCharacter('npc-bodyguard', 'Kane', 'companion', -14.8, -2.0, -Math.PI * 0.5, 96, 1.88);
  kane.statusText = 'Bodyguard · Guarding';
  kane.weaponEquipped = false;
  const kaneSuv = createCompanionSuv();
  const bodyguardRt = createBodyguardRuntime();
  const connectedWorld = createConnectedWorldScene();
  const brassCasings = createBrassCasingPool(96);
  group.add(connectedWorld.group, brassCasings.mesh);

  const panels = createDefaultFacilityPanels();
  const debris = createDebrisPool();
  const interactions = createFacilityInteractions();
  const vehicleDamage = createVehicleDamageState();
  const fleet = createLabVehicleFleet();
  const warhawk = createWarhawkState(
    FLEET_SPAWNS.warhawk.spawnX,
    FLEET_SPAWNS.warhawk.spawnZ,
    FLEET_SPAWNS.warhawk.spawnHeading,
  );
  const simClock = createFixedStepClock();
  const eventBus = new SimulationEventBus();
  const controllerReg = new VehicleControllerRegistry();
  for (const vid of ['car-cam', 'bike-cam', 'car-marcus', 'bike-marcus', 'warhawk', 'car-kane'] as const) {
    controllerReg.register(vid);
  }
  const crashHistory = new EngineeringHistoryLog();
  let lastPlayerInWater = false;
  let lastBodyguardState: BodyguardAiState = bodyguardRt.aiState;
  let wallCooldown = 0;

  const recorder = createExperimentRecorder();
  const experimentLog: string[] = ['Connected World online: 5 regions, 6 vehicles, THE WALL & Aquatics Lab ready'];

  const pushLog = (msg: string) => {
    const clean = msg.trim();
    if (!clean) return;
    if (experimentLog[0] === clean) return;
    experimentLog.unshift(clean);
    if (experimentLog.length > 6) experimentLog.pop();
  };

  let activeVehicleId: FleetVehicleId | null = null;
  let cameraFirstPerson = false;
  const cameraModeByVehicle = new Map<FleetVehicleId, VehicleCameraMode>();
  let inWarhawkGunnerSeat = false;
  let lightingPreset: LabLightingPreset = 'daylight';
  let tuning: LabVehicleTuning = { ...DEFAULT_LAB_TUNING };
  let showTelemetry = false;
  let turretFiringHeld = false;
  let turretReloadPending = false;
  let bikeRiderWeight = 0;
  let bikePendingShift: -1 | 0 | 1 = 0;
  let trackStampTimer = 0;
  let elenaDoorSoundFired = false;
  let nearestPrompt: NearestInteraction | null = null;
  let vehicleLookYaw = 0;
  let vehicleLookPitch = 0;
  let weaponFiringHeld = false;
  let smokeTimer = 0;
  let marcusModeTimer = 0;
  let marcusPrefersBike = false;
  let lastElapsed = 0;
  let lastCamX = 0;
  let lastCamZ = 0;
  const trackLap = createTestTrackLapState(FLEET_SPAWNS['car-cam'].spawnX, 0);
  let inspectionTarget: string | null = null;
  let inspectionPose: 'idle' | 'walk' | 'run' = 'idle';
  let inspectionYaw = 0.65;
  let inspectionPitch = 0.28;
  let transformShowcaseActive = false;
  let transformShowcaseTimer = 0;
  const controlDebug: ControlDebugSnapshot = {
    rawSteer: 0,
    rawPedal: 0,
    rawLean: 0,
    throttle: 0,
    brake: 0,
    steer: 0,
    riderWeight: 0,
    bikeForkDeg: 0,
    bikeYawRateDegS: 0,
  };
  let lastBikeHeading = fleet.camBike.heading;
  const wetPavingMats: THREE.MeshStandardMaterial[] = [];

  const getActiveCameraMode = (): VehicleCameraMode => {
    if (!activeVehicleId) return cameraFirstPerson ? 'cockpit' : 'chase';
    return cameraModeByVehicle.get(activeVehicleId) ?? (inWarhawkGunnerSeat ? 'gunner' : 'chase');
  };

  // Derived compatibility kind for existing HUD/TouchControls switching
  const getVehicleKind = (): ActiveVehicleKind => {
    if (!activeVehicleId) return 'none';
    if (activeVehicleId === 'warhawk') return 'warhawk';
    if (activeVehicleId === 'car-kane') return 'suv';
    return activeVehicleId === 'bike-cam' || activeVehicleId === 'bike-marcus' ? 'dirtbike' : 'vx01';
  };

  // Dynamic Proving Ground Lighting (Daylight / Overcast / Sunset / Night Floodlights)
  const hemi = new THREE.HemisphereLight(0xcbe0f5, 0x45494f, 1.12);
  hemi.position.set(0, 80, 0);
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.55);
  sun.position.set(68, 96, 54);
  group.add(hemi, sun);

  // Floodlight towers toggled brightly under Night Floodlights preset
  const floodlightBulbs: THREE.MeshStandardMaterial[] = [];
  const floodlightBeams: THREE.Mesh[] = [];
  const floodlightPointLights: THREE.PointLight[] = [];

  const mkMat = (color: number, roughness = 0.85, metalness = 0.06, opts?: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...opts });
    disposables.push(m);
    return m;
  };
  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    mesh.castShadow = h > 0.3;
    group.add(mesh);
    return mesh;
  };

  // Expanded 240×190 concrete base deck
  const deckTex = makeConcreteGridTexture();
  disposables.push(deckTex);
  const deckGeo = new THREE.PlaneGeometry(240, 190);
  const deck = new THREE.Mesh(deckGeo, mkMat(0xffffff, 0.92, 0.04, { map: deckTex }));
  deck.rotation.x = -Math.PI / 2;
  deck.position.y = -0.02;
  deck.receiveShadow = true;
  group.add(deck);
  disposables.push(deckGeo);

  const asphaltTex = makeAsphaltGridTexture(4, 4);
  const straightAsphaltTex = makeAsphaltGridTexture(16, 2);
  const hazardTex = makeHazardStripeTexture(16);
  const shortHazardTex = makeHazardStripeTexture(4);
  disposables.push(asphaltTex, straightAsphaltTex, hazardTex, shortHazardTex);
  const stripeMat = mkMat(0xffffff, 0.55, 0.02, { map: hazardTex });
  const shortStripeMat = mkMat(0xffffff, 0.55, 0.02, { map: shortHazardTex });
  const wallMat = mkMat(0x525b68, 0.84, 0.14);
  const wallTrimMat = mkMat(0x38bdf8, 0.35, 0.4, { emissive: 0x0c4a6e, emissiveIntensity: 0.45 });
  const steelMat = mkMat(0x2d3540, 0.42, 0.72);
  const grassMat = mkMat(LAB_SURFACES.grass.color, 0.96, 0.0);

  // Outer Grass Aprons
  addBox(64, 0.03, 170, -78, -0.005, 0, grassMat);
  addBox(34, 0.03, 170, 93, -0.005, 0, grassMat);
  addBox(220, 0.03, 27, 0, -0.005, 71.5, grassMat);
  addBox(220, 0.03, 17, 0, -0.005, -76.5, grassMat);

  // High-Speed Proving Straight (North) + Braking Distance Markers
  const hsW = HIGH_SPEED_STRAIGHT.maxX - HIGH_SPEED_STRAIGHT.minX;
  const hsD = HIGH_SPEED_STRAIGHT.maxZ - HIGH_SPEED_STRAIGHT.minZ;
  const hsCx = (HIGH_SPEED_STRAIGHT.minX + HIGH_SPEED_STRAIGHT.maxX) * 0.5;
  const hsCz = (HIGH_SPEED_STRAIGHT.minZ + HIGH_SPEED_STRAIGHT.maxZ) * 0.5;
  const straightAsphaltMat = mkMat(0xffffff, 0.7, 0.08, { map: straightAsphaltTex });
  wetPavingMats.push(straightAsphaltMat);
  addBox(hsW, 0.04, hsD, hsCx, 0.01, hsCz, straightAsphaltMat);
  addBox(hsW, 0.05, 0.45, hsCx, 0.02, HIGH_SPEED_STRAIGHT.minZ, stripeMat);
  addBox(hsW, 0.05, 0.45, hsCx, 0.02, HIGH_SPEED_STRAIGHT.maxZ, stripeMat);
  for (const [mx, lbl] of [
    [-50, '150m'],
    [0, '100m'],
    [50, '50m'],
    [90, '0m'],
  ] as Array<[number, string]>) {
    addBox(0.28, 3.2, 0.28, mx, 1.6, HIGH_SPEED_STRAIGHT.minZ - 0.8, steelMat);
    const bTex = makeLabelTexture(lbl, '#facc15');
    disposables.push(bTex);
    const bMat = new THREE.SpriteMaterial({ map: bTex, transparent: true });
    disposables.push(bMat);
    const spr = new THREE.Sprite(bMat);
    spr.scale.set(4.4, 1.0, 1);
    spr.position.set(mx, 3.7, HIGH_SPEED_STRAIGHT.minZ - 0.8);
    group.add(spr);
  }

  // West Skidpad Donut Circle with Concentric Painted Rings
  const skidGeo = new THREE.CircleGeometry(SKIDPAD.radius, 40);
  const skidMesh = new THREE.Mesh(skidGeo, mkMat(0x283039, 0.74, 0.06));
  skidMesh.rotation.x = -Math.PI / 2;
  skidMesh.position.set(SKIDPAD.cx, 0.012, SKIDPAD.cz);
  skidMesh.receiveShadow = true;
  group.add(skidMesh);
  disposables.push(skidGeo);
  for (const r of [8, 16, 23.4]) {
    const ringGeo = new THREE.RingGeometry(r - 0.22, r + 0.22, 40);
    const ringMat = mkMat(r > 20 ? 0xfacc15 : 0xe2e8f0, 0.6, 0.0);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(SKIDPAD.cx, 0.022, SKIDPAD.cz);
    group.add(ring);
    disposables.push(ringGeo);
  }

  // Central Asphalt Vehicle Arena + 5-Vehicle Paddock Bay Lines (incl. Warhawk!)
  const padAsphaltMat = mkMat(0xffffff, 0.72, 0.08, { map: asphaltTex });
  wetPavingMats.push(padAsphaltMat);
  addBox(40, 0.04, 34, 4, 0.01, -1, padAsphaltMat);
  addBox(40, 0.05, 0.45, 4, 0.025, -18, stripeMat);
  addBox(40, 0.05, 0.45, 4, 0.025, 16, stripeMat);
  addBox(56, 0.04, 0.38, 0, 0.02, -23.5, stripeMat);
  const bayMat = mkMat(0xe2e8f0, 0.65, 0.0);
  for (const bx of [-7.2, 1.4, 6, 11.2, 15.5]) {
    addBox(0.14, 0.05, 6.6, bx - 1.6, 0.024, bx === -7.2 ? -1.6 : 0, bayMat);
    addBox(0.14, 0.05, 6.6, bx + 1.6, 0.024, bx === -7.2 ? -1.6 : 0, bayMat);
  }
  const whSignTex = makeLabelTexture('WARHAWK BAY', '#ef4444');
  disposables.push(whSignTex);
  const whSignMat = new THREE.SpriteMaterial({ map: whSignTex, transparent: true });
  disposables.push(whSignMat);
  const whSign = new THREE.Sprite(whSignMat);
  whSign.scale.set(4.2, 0.92, 1);
  whSign.position.set(-7.2, 4.1, -4.8);
  group.add(whSign);

  // 6 Industrial Floodlight Towers illuminating proving ground in Night Floodlights preset
  const floodPositions: Array<[number, number, number]> = [
    [-22, -20, 0.6],
    [24, -20, -0.6],
    [-22, 18, 2.4],
    [28, 18, -2.4],
    [-68, -46, 0.2],
    [68, -46, -0.2],
  ];
  const beamGeo = new THREE.ConeGeometry(16, 28, 12, 1, true);
  disposables.push(beamGeo);
  const floodBeamMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.06,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(floodBeamMat);
  for (const [fx, fz] of floodPositions) {
    addBox(0.45, 13.5, 0.45, fx, 6.75, fz, steelMat);
    addBox(2.4, 0.8, 0.7, fx, 13.5, fz, steelMat);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xfff4d6,
      emissiveIntensity: 0.6,
      roughness: 0.2,
    });
    disposables.push(bulbMat);
    floodlightBulbs.push(bulbMat);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.52, 0.28), bulbMat);
    disposables.push(bulb.geometry);
    bulb.position.set(fx, 13.35, fz + (fz > 0 ? -0.35 : 0.35));
    group.add(bulb);

    const beam = new THREE.Mesh(beamGeo, floodBeamMat);
    beam.position.set(fx, 4.5, fz + (fz > 0 ? -6 : 6));
    beam.rotation.x = fz > 0 ? 0.42 : -0.42;
    beam.visible = false;
    group.add(beam);
    floodlightBeams.push(beam);

    // Light weight pool lamps only near center bays so mobile FPS stays crisp
    if (Math.abs(fx) < 35 && fz < 0) {
      const pl = new THREE.PointLight(0xffe9c2, 0, 58, 1.4);
      pl.position.set(fx, 12.2, fz + 2.5);
      group.add(pl);
      floodlightPointLights.push(pl);
    }
  }

  // Perimeter Walls WITH OPEN HIGHWAY GATEWAYS linking all 5 connected regions!
  // North gate (x: -12..12 -> GRIDBREAKER HQ)
  addBox(98, 10, 1.4, -61, 5, FACILITY_BOUNDS.minZ, wallMat);
  addBox(98, 10, 1.4, 61, 5, FACILITY_BOUNDS.minZ, wallMat);
  // South gate (x: -12..12 -> South Outlands Rim)
  addBox(98, 10, 1.4, -61, 5, FACILITY_BOUNDS.maxZ, wallMat);
  addBox(98, 10, 1.4, 61, 5, FACILITY_BOUNDS.maxZ, wallMat);
  // West gate (z: -67..-43 -> The Outlands Expressway)
  addBox(1.4, 10, 18, FACILITY_BOUNDS.minX, 5, -76, wallMat);
  addBox(1.4, 10, 128, FACILITY_BOUNDS.minX, 5, 21, wallMat);
  // East gate (z: -67..-43 -> Velocity District Avenue)
  addBox(1.4, 10, 18, FACILITY_BOUNDS.maxX, 5, -76, wallMat);
  addBox(1.4, 10, 128, FACILITY_BOUNDS.maxX, 5, 21, wallMat);
  addBox(96, 0.28, 0.2, -61, 7.2, FACILITY_BOUNDS.minZ + 0.8, wallTrimMat);
  addBox(96, 0.28, 0.2, 61, 7.2, FACILITY_BOUNDS.minZ + 0.8, wallTrimMat);
  addBox(96, 0.28, 0.2, -61, 7.2, FACILITY_BOUNDS.maxZ - 0.8, wallTrimMat);
  addBox(96, 0.28, 0.2, 61, 7.2, FACILITY_BOUNDS.maxZ - 0.8, wallTrimMat);
  for (let px = -95; px <= 95; px += 19) {
    if (Math.abs(px) < 16) continue;
    addBox(1.0, 10.2, 1.2, px, 5.1, FACILITY_BOUNDS.minZ + 0.9, steelMat);
    addBox(1.0, 10.2, 1.2, px, 5.1, FACILITY_BOUNDS.maxZ - 0.9, steelMat);
  }
  // Connected open-world regions (HQ, Velocity District, Stunt Zone, Outlands)
  // now provide the real distant skyline, arches, and terrain outside the perimeter.

  // Off-Road 5-Surface Test Lanes (Mud, Sand, Rock washboards, Snow, Ice)
  addBox(48, 0.06, 4, 20, 0.02, 22, mkMat(LAB_SURFACES.mud.color, 0.96, 0.0));
  addBox(48, 0.06, 4, 20, 0.02, 26, mkMat(LAB_SURFACES.sand.color, 0.94, 0.0));
  addBox(48, 0.06, 4, 20, 0.02, 30, mkMat(LAB_SURFACES.rock.color, 0.92, 0.06));
  addBox(48, 0.06, 4, 20, 0.02, 34, mkMat(LAB_SURFACES.snow.color, 0.78, 0.04));
  addBox(48, 0.06, 4, 20, 0.02, 38, mkMat(LAB_SURFACES.ice.color, 0.14, 0.25));
  for (let bx = 2; bx <= 40; bx += 4.35) {
    addBox(1.1, 0.26, 3.6, bx, 0.13, 30, mkMat(0x525254, 0.9, 0.05));
  }

  // South Dirt / Gravel Mounds Course matching sampleFacilityTerrain heightfield
  addBox(84, 0.04, 12, 6, 0.01, 50, mkMat(LAB_SURFACES.gravel.color, 0.96, 0.0));
  for (const [mx, mz, mr, mh, col] of [
    [-20, 50, 7.2, 1.65, LAB_SURFACES.gravel.color],
    [0, 50, 8.2, 2.1, LAB_SURFACES.mud.color],
    [24, 50, 7.8, 1.85, LAB_SURFACES.mud.color],
  ] as Array<[number, number, number, number, number]>) {
    const cg = new THREE.ConeGeometry(mr, mh, 18);
    disposables.push(cg);
    const cm = new THREE.Mesh(cg, mkMat(col, 0.96, 0.0));
    cm.position.set(mx, mh * 0.5, mz);
    cm.receiveShadow = true;
    cm.castShadow = true;
    group.add(cm);
  }
  // SW Gravel & Sand Rally Run
  addBox(46, 0.04, 10, -67, 0.015, 43, mkMat(LAB_SURFACES.gravel.color, 0.96, 0.0));
  addBox(46, 0.04, 10, -67, 0.015, 53, mkMat(LAB_SURFACES.sand.color, 0.96, 0.0));

  // Terrain Dynamics Circuit Visuals: Continuous Whoops Lane, Articulated Rock Garden, Off-Camber Bank & Rough Asphalt
  addBox(44, 0.04, 10, -70, 0.015, -21, mkMat(LAB_SURFACES.gravel.color, 0.96, 0.0));
  const whoopMat = mkMat(0x786f62, 0.94, 0.02);
  for (let wx = -90; wx <= -50; wx += 4.36) {
    addBox(1.85, 0.56, 4.6, wx, 0.24, -23.2, whoopMat);
    addBox(1.85, 0.42, 4.6, wx + 2.1, 0.18, -18.8, whoopMat);
  }
  const rockMat = mkMat(LAB_SURFACES.rock.color, 0.92, 0.08);
  addBox(32, 0.05, 14, 68, 0.015, 53, rockMat);
  for (let rx = 54; rx <= 82; rx += 4.6) {
    for (let rz = 48; rz <= 58; rz += 4.8) {
      const rh = 0.26 + Math.abs(Math.sin(rx * 0.8 + rz * 0.5)) * 0.44;
      const bGeo = new THREE.DodecahedronGeometry(0.95, 0);
      disposables.push(bGeo);
      const bMesh = new THREE.Mesh(bGeo, rockMat);
      bMesh.position.set(rx + Math.sin(rz) * 0.8, rh * 0.45, rz + Math.cos(rx) * 0.6);
      bMesh.scale.set(1.2, rh * 0.8, 1.0);
      bMesh.castShadow = true;
      bMesh.receiveShadow = true;
      group.add(bMesh);
    }
  }
  // Off-Camber Banked Curve arc visual
  const bankRingGeo = new THREE.RingGeometry(10, 22, 24, 1, Math.PI * 0.55, Math.PI * 0.65);
  disposables.push(bankRingGeo);
  const bankRing = new THREE.Mesh(bankRingGeo, mkMat(LAB_SURFACES.sand.color, 0.95, 0.0, { side: THREE.DoubleSide }));
  bankRing.rotation.x = -Math.PI * 0.5;
  bankRing.rotation.y = 0.14;
  bankRing.position.set(-80, 0.55, 30);
  group.add(bankRing);
  // Rough Cracked Asphalt connector
  addBox(26, 0.05, 14, -33, 0.02, -35, mkMat(0x2a3038, 0.88, 0.04));

  // Circuit Section Signposts for clear visual readability
  for (const [sx, sz, lbl, col] of [
    [-70, -14, 'WHOOPS & RUTS', '#f59e0b'],
    [68, 43, 'ROCK GARDEN', '#94a3b8'],
    [-80, 14, 'BANKED SAND', '#fbbf24'],
    [20, 42, '5-SURFACE TEST', '#38bdf8'],
  ] as Array<[number, number, string, string]>) {
    addBox(0.22, 3.0, 0.22, sx, 1.5, sz, steelMat);
    const sTex = makeLabelTexture(lbl, col);
    disposables.push(sTex);
    const sMat = new THREE.SpriteMaterial({ map: sTex, transparent: true });
    disposables.push(sMat);
    const sSpr = new THREE.Sprite(sMat);
    sSpr.scale.set(4.0, 0.88, 1);
    sSpr.position.set(sx, 3.45, sz);
    group.add(sSpr);
  }

  // Triple Jump Ramps (aimed along +X) with hazard edges
  const addJumpRamp = (rx: number, rz: number, len: number, wid: number, height: number) => {
    const rGeo = new THREE.BoxGeometry(Math.hypot(len, height), 0.36, wid);
    disposables.push(rGeo);
    const rm = new THREE.Mesh(rGeo, mkMat(0x64748b, 0.65, 0.14));
    rm.position.set(rx + len * 0.5, height * 0.5 - 0.12, rz);
    rm.rotation.z = Math.atan2(height, len);
    rm.receiveShadow = true;
    rm.castShadow = true;
    group.add(rm);
    const edge = addBox(0.45, 0.42, wid + 0.1, rx + len, height - 0.18, rz, shortStripeMat);
    edge.castShadow = false;
  };
  addJumpRamp(48, 36, 9, 4.5, 1.55);
  addJumpRamp(60, 36, 11, 5.2, 2.65);
  addJumpRamp(74, 36, 13, 6.0, 3.85);

  // NW High-Speed Crash Test Downhill Slope
  const downGeo = new THREE.BoxGeometry(28.3, 0.5, 10);
  disposables.push(downGeo);
  const downRamp = new THREE.Mesh(downGeo, mkMat(0x475569, 0.72, 0.14));
  downRamp.position.set(-74, 2.0, -37);
  downRamp.rotation.z = -Math.atan2(4.2, 28);
  downRamp.receiveShadow = true;
  downRamp.castShadow = true;
  group.add(downRamp);

  // Rollover & Stability Wedge Ramp
  const wedgeGeo = new THREE.BoxGeometry(14, 0.4, 7);
  disposables.push(wedgeGeo);
  const wedge = new THREE.Mesh(wedgeGeo, mkMat(0x3a424d, 0.65, 0.18));
  wedge.position.set(-29, 0.72, -4.5);
  wedge.rotation.z = 0.1;
  wedge.rotation.x = 0.09;
  group.add(wedge);

  // Observation Control Tower Deck + Ramp + Glass Railing
  addBox(12, 1.4, 14, 46, 0.7, 9, mkMat(0x7c848d, 0.85, 0.08));
  const obsRampGeo = new THREE.BoxGeometry(4.3, 0.25, 14);
  disposables.push(obsRampGeo);
  const obsRamp = new THREE.Mesh(obsRampGeo, mkMat(0x64748b, 0.82, 0.08));
  obsRamp.position.set(38, 0.68, 9);
  obsRamp.rotation.z = Math.atan2(1.4, 4);
  group.add(obsRamp);
  addBox(12, 1.1, 0.14, 46, 1.95, 2.1, mkMat(0x9bd7f2, 0.1, 0.2, { transparent: true, opacity: 0.45 }));

  // Fall / Recovery Tower (2 elevated decks + bright blue soft landing foam mat!)
  addBox(12, 1.8, 5, 64, 0.9, -15.5, mkMat(0x6b7280, 0.85, 0.1));
  addBox(12, 3.4, 5, 64, 1.7, -10.5, mkMat(0x525b68, 0.82, 0.12));
  addBox(12, 0.5, 6, 64, 0.25, -5, mkMat(0x0284c7, 0.88, 0.02));
  const matTex = makeLabelTexture('SOFT MAT', '#38bdf8');
  disposables.push(matTex);
  const matSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: matTex, transparent: true }));
  disposables.push(matSpr.material);
  matSpr.scale.set(3.2, 0.72, 1);
  matSpr.position.set(64, 1.2, -5);
  group.add(matSpr);

  // Locomotion Staircase (8 steps)
  for (let s = 0; s < 8; s++) {
    const h = (s + 1) * 0.28;
    addBox(2.0, h, 8, 57 + s * 2.0, h * 0.5, 18, mkMat(0x7c848d, 0.86, 0.08));
  }

  // Inspection Garage Structure + Framed Retracting Roll-up Doors
  addBox(16, 6.2, 12, -34, 3.1, -30, mkMat(0x3d4652, 0.78, 0.22));
  addBox(16.6, 0.5, 13.0, -34, 6.4, -30, steelMat);
  const doorMeshes = new Map<string, THREE.Mesh>();
  for (const d of interactions.doors) {
    addBox(0.55, 4.7, 0.55, d.x - 3.65, 2.35, d.z, steelMat);
    addBox(0.55, 4.7, 0.55, d.x + 3.65, 2.35, d.z, steelMat);
    addBox(7.9, 0.65, 0.75, d.x, 4.75, d.z, steelMat);
    const dm = addBox(6.8, 4.4, 0.22, d.x, 2.2, d.z, mkMat(0xd97706, 0.48, 0.42));
    doorMeshes.set(d.id, dm);
  }

  // Water Testing Basin
  const wW = WATER_BASIN.maxX - WATER_BASIN.minX;
  const wD = WATER_BASIN.maxZ - WATER_BASIN.minZ;
  const wCx = (WATER_BASIN.minX + WATER_BASIN.maxX) * 0.5;
  const wCz = (WATER_BASIN.minZ + WATER_BASIN.maxZ) * 0.5;
  addBox(wW + 1.2, 0.48, 0.8, wCx, 0.24, WATER_BASIN.minZ - 0.4, steelMat);
  addBox(wW + 1.2, 0.48, 0.8, wCx, 0.24, WATER_BASIN.maxZ + 0.4, steelMat);
  addBox(0.8, 0.48, wD, WATER_BASIN.minX - 0.4, 0.24, wCz, steelMat);
  addBox(0.8, 0.48, wD, WATER_BASIN.maxX + 0.4, 0.24, wCz, steelMat);
  const waterGeo = new THREE.PlaneGeometry(wW, wD, 16, 12);
  const waterMesh = new THREE.Mesh(
    waterGeo,
    mkMat(0x0ea5e9, 0.1, 0.35, { transparent: true, opacity: 0.64 }),
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(wCx, WATER_BASIN.surfaceY, wCz);
  group.add(waterMesh);
  disposables.push(waterGeo);

  // Aquatics Lab Elevated Waterfall Spillway & Animated Curtain feeding WATER_BASIN
  const wfX = WATER_BASIN.minX - 0.6;
  const wfZ = wCz;
  addBox(3.6, 6.6, 8.8, wfX - 2.2, 3.3, wfZ, mkMat(0x475569, 0.85, 0.18)); // concrete spillway tower
  addBox(3.2, 0.36, 7.6, wfX - 0.4, 6.25, wfZ, steelMat); // chute lip
  addBox(0.32, 1.1, 0.32, wfX + 0.9, 6.8, wfZ - 3.6, steelMat);
  addBox(0.32, 1.1, 0.32, wfX + 0.9, 6.8, wfZ + 3.6, steelMat);
  const wfTexCanvas = document.createElement('canvas');
  wfTexCanvas.width = 64;
  wfTexCanvas.height = 128;
  const wfCtx = wfTexCanvas.getContext('2d');
  if (wfCtx) {
    const grad = wfCtx.createLinearGradient(0, 0, 64, 0);
    grad.addColorStop(0, '#bae6fd');
    grad.addColorStop(0.5, '#38bdf8');
    grad.addColorStop(1, '#e0f2fe');
    wfCtx.fillStyle = grad;
    wfCtx.fillRect(0, 0, 64, 128);
    wfCtx.fillStyle = 'rgba(255,255,255,0.45)';
    for (let i = 0; i < 18; i++) {
      wfCtx.fillRect((i * 11) % 60, (i * 19) % 118, 4, 22);
    }
  }
  const waterfallTex = new THREE.CanvasTexture(wfTexCanvas);
  waterfallTex.wrapS = THREE.RepeatWrapping;
  waterfallTex.wrapT = THREE.RepeatWrapping;
  disposables.push(waterfallTex);
  const wfGeo = new THREE.PlaneGeometry(6.8, 6.1, 4, 6);
  const wfMat = mkMat(0xe0f2fe, 0.12, 0.1, {
    map: waterfallTex,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.35,
  });
  const waterfallMesh = new THREE.Mesh(wfGeo, wfMat);
  waterfallMesh.rotation.y = Math.PI / 2;
  waterfallMesh.position.set(wfX + 1.05, 3.25, wfZ);
  group.add(waterfallMesh);
  disposables.push(wfGeo);
  const foamGeo = new THREE.PlaneGeometry(4.2, 7.6);
  const foamMesh = new THREE.Mesh(
    foamGeo,
    mkMat(0xf0f9ff, 0.4, 0.05, { transparent: true, opacity: 0.62, emissive: 0x38bdf8, emissiveIntensity: 0.2 }),
  );
  foamMesh.rotation.x = -Math.PI / 2;
  foamMesh.position.set(wfX + 2.5, WATER_BASIN.surfaceY + 0.03, wfZ);
  group.add(foamMesh);
  disposables.push(foamGeo);
  const wfSpr = new THREE.Sprite(
    (() => {
      const m = new THREE.SpriteMaterial({ map: makeLabelTexture('AQUATICS LAB · WATERFALL', '#38bdf8'), transparent: true });
      disposables.push(m);
      return m;
    })(),
  );
  wfSpr.scale.set(8.6, 1.8, 1);
  wfSpr.position.set(wfX - 1.2, 8.2, wfZ);
  group.add(wfSpr);

  // THE WALL — Dedicated 76m Drag Strip & Reinforced Solid Steel Crash Barrier (North-East apron, clear of gates)
  const WALL_STRIP = { minX: 18, maxX: 94, centerZ: -73.5, halfWidth: 5.5, wallX: 94.0 };
  addBox(WALL_STRIP.maxX - WALL_STRIP.minX, 0.05, WALL_STRIP.halfWidth * 2, (WALL_STRIP.minX + WALL_STRIP.maxX) * 0.5, 0.02, WALL_STRIP.centerZ, mkMat(0x1f252e, 0.72, 0.1));
  addBox(WALL_STRIP.maxX - WALL_STRIP.minX, 0.06, 0.35, (WALL_STRIP.minX + WALL_STRIP.maxX) * 0.5, 0.03, WALL_STRIP.centerZ - WALL_STRIP.halfWidth, mkMat(0xfacc15, 0.5, 0.1));
  addBox(WALL_STRIP.maxX - WALL_STRIP.minX, 0.06, 0.35, (WALL_STRIP.minX + WALL_STRIP.maxX) * 0.5, 0.03, WALL_STRIP.centerZ + WALL_STRIP.halfWidth, mkMat(0xfacc15, 0.5, 0.1));
  // Heavy anchored steel crash wall + concrete thrust buttresses
  addBox(1.8, 4.4, WALL_STRIP.halfWidth * 2 + 1.2, WALL_STRIP.wallX + 0.9, 2.2, WALL_STRIP.centerZ, mkMat(0x334155, 0.45, 0.8));
  addBox(0.28, 3.2, WALL_STRIP.halfWidth * 2, WALL_STRIP.wallX - 0.04, 1.65, WALL_STRIP.centerZ, mkMat(0xf59e0b, 0.52, 0.25));
  for (let bz = WALL_STRIP.centerZ - 4.2; bz <= WALL_STRIP.centerZ + 4.2; bz += 4.2) {
    addBox(3.4, 2.8, 1.1, WALL_STRIP.wallX + 3.2, 1.4, bz, mkMat(0x64748b, 0.88, 0.12));
  }
  const wallLblMat = new THREE.SpriteMaterial({ map: makeLabelTexture('THE WALL · CRASH TEST', '#facc15'), transparent: true });
  disposables.push(wallLblMat);
  const wallLbl = new THREE.Sprite(wallLblMat);
  wallLbl.scale.set(9.2, 1.9, 1);
  wallLbl.position.set(WALL_STRIP.wallX, 6.2, WALL_STRIP.centerZ);
  group.add(wallLbl);
  for (const [mx, lbl] of [[34, '60m'], [54, '40m'], [74, '20m']] as Array<[number, string]>) {
    const mTex = makeLabelTexture(lbl, '#e2e8f0');
    disposables.push(mTex);
    const mMat = new THREE.SpriteMaterial({ map: mTex, transparent: true });
    disposables.push(mMat);
    const ms = new THREE.Sprite(mMat);
    ms.scale.set(3.2, 0.85, 1);
    ms.position.set(mx, 2.4, WALL_STRIP.centerZ - WALL_STRIP.halfWidth - 0.8);
    group.add(ms);
  }

  // Switch Pedestals
  const switchMeshes = new Map<string, THREE.Mesh>();
  for (const sw of interactions.switches) {
    addBox(0.45, 1.2, 0.45, sw.x, 0.6, sw.z, steelMat);
    const orbGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    disposables.push(orbGeo);
    const orb = new THREE.Mesh(
      orbGeo,
      mkMat(sw.active ? 0x22c55e : 0xf59e0b, 0.25, 0.2, {
        emissive: sw.active ? 0x22c55e : 0xf59e0b,
        emissiveIntensity: 1.4,
      }),
    );
    orb.position.set(sw.x, 1.38, sw.z);
    group.add(orb);
    switchMeshes.set(sw.id, orb);
  }

  // Interactive Physics Props
  const propMeshes = new Map<string, THREE.Mesh>();
  for (const p of interactions.props) {
    const spec = MATTER_SPECS[p.material];
    const geo = new THREE.BoxGeometry(p.size, p.size, p.size);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, mkMat(spec.color, spec.roughness, spec.metalness));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    propMeshes.set(p.id, mesh);
  }

  // Destructible Material Panels (material bay + shooting range + crash lane barriers)
  const panelMeshes = new Map<string, THREE.Mesh>();
  for (const p of panels) {
    const spec = MATTER_SPECS[p.material];
    const geo = new THREE.BoxGeometry(p.w, p.h, p.d);
    disposables.push(geo);
    const mesh = new THREE.Mesh(
      geo,
      mkMat(spec.color, spec.roughness, spec.metalness, {
        transparent: spec.opacity !== undefined,
        opacity: spec.opacity ?? 1,
      }),
    );
    mesh.position.set(p.x, p.y, p.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    panelMeshes.set(p.id, mesh);

    if (p.id.startsWith('mat-')) {
      const plaqueTex = makeLabelTexture(spec.name.toUpperCase(), '#38bdf8');
      disposables.push(plaqueTex);
      const plaqueMat = new THREE.SpriteMaterial({ map: plaqueTex, transparent: true, depthTest: true });
      disposables.push(plaqueMat);
      const plaque = new THREE.Sprite(plaqueMat);
      plaque.scale.set(2.35, 0.56, 1);
      plaque.position.set(p.x, p.h + 0.58, p.z);
      group.add(plaque);
    }
  }

  // Pooled Instanced Debris Mesh + Pooled Particle VFX System
  const debrisGeo = new THREE.BoxGeometry(1, 1, 1);
  const debrisMesh = new THREE.InstancedMesh(debrisGeo, mkMat(0xd6d3d1, 0.72, 0.14), debris.length);
  debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(debrisMesh);
  disposables.push(debrisGeo);

  const particles = createLabParticleSystem(180, disposables);
  group.add(particles.mesh);

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  // Shared Articulated Character Rigs
  const charRigs = new Map<string, CharacterVisualRig>();
  for (const ch of roster) {
    const rig = createCharacterRig(ch.role, ch.name);
    charRigs.set(ch.id, rig);
    group.add(rig.root);
  }

  // Fleet 3D Vehicle Rigs (Cam's VX-01 overlay attached lazily onto shared vehicleRoot!)
  const camBikeRig = createDirtBikeRig(FLEET_SPAWNS['bike-cam'].primaryColor, disposables);
  const marcusBikeRig = createDirtBikeRig(FLEET_SPAWNS['bike-marcus'].primaryColor, disposables);
  const marcusCarRig = createMarcusCarRig(disposables);
  const kaneSuvRig = createInterceptorSuvRig(disposables);
  const kaneRig = createCharacterRig('companion', 'Kane');
  const warhawkRig = createWarhawkRig();
  const trackDecals = createTrackDecalPool(320);
  const vx01DamageOverlay = createCarDamageOverlay(disposables);
  group.add(
    camBikeRig.root,
    marcusBikeRig.root,
    marcusCarRig.root,
    kaneSuvRig.root,
    kaneRig.root,
    warhawkRig.root,
    trackDecals.mesh,
  );

  let attachedVehicleRoot: THREE.Group | null = null;

  const getCam = () => roster[0];
  const getMarcus = () => roster.find((r) => r.role === 'driver');
  const getElena = () => roster.find((r) => r.role === 'companion');

  const getFleetAnchor = (
    id: FleetVehicleId | null,
    seat: 'driver' | 'passenger' | 'gunner',
    camCar: VehicleState,
  ): VehicleSeatAnchor | null => {
    if (!id) return null;
    if (id === 'warhawk') return getWarhawkSeatWorld(warhawk, seat);
    if (id === 'car-cam') return getCarSeatWorld(camCar, seat === 'gunner' ? 'passenger' : seat);
    if (id === 'car-marcus') return getCarSeatWorld(fleet.marcusCar, seat === 'gunner' ? 'passenger' : seat);
    if (id === 'car-kane') return getSuvSeatWorld(kaneSuv, seat === 'gunner' ? 'passenger' : seat);
    if (id === 'bike-cam') return getDirtBikeSeatWorld(fleet.camBike, seat === 'gunner' ? 'passenger' : seat);
    if (id === 'bike-marcus') return getDirtBikeSeatWorld(fleet.marcusBike, seat === 'gunner' ? 'passenger' : seat);
    return null;
  };

  const getVehicleCenter = (id: FleetVehicleId, camCar: VehicleState) => {
    if (id === 'warhawk') return { x: warhawk.x, y: warhawk.y, z: warhawk.z, heading: warhawk.heading, pitch: warhawk.pitch, roll: warhawk.roll, kind: 'warhawk' as const };
    if (id === 'car-cam') return { x: camCar.x, y: camCar.y, z: camCar.z, heading: camCar.heading, pitch: camCar.pitch, roll: camCar.roll, kind: 'car' as const };
    if (id === 'car-marcus') return { x: fleet.marcusCar.x, y: fleet.marcusCar.y, z: fleet.marcusCar.z, heading: fleet.marcusCar.heading, pitch: fleet.marcusCar.pitch, roll: fleet.marcusCar.roll, kind: 'car' as const };
    if (id === 'car-kane') return { x: kaneSuv.x, y: kaneSuv.y, z: kaneSuv.z, heading: kaneSuv.heading, pitch: kaneSuv.pitch, roll: kaneSuv.roll, kind: 'suv' as const };
    if (id === 'bike-cam') return { x: fleet.camBike.x, y: fleet.camBike.y, z: fleet.camBike.z, heading: fleet.camBike.heading, pitch: fleet.camBike.pitch + fleet.camBike.wheelieAngle, roll: fleet.camBike.leanAngle, kind: 'dirtbike' as const };
    return { x: fleet.marcusBike.x, y: fleet.marcusBike.y, z: fleet.marcusBike.z, heading: fleet.marcusBike.heading, pitch: fleet.marcusBike.pitch + fleet.marcusBike.wheelieAngle, roll: fleet.marcusBike.leanAngle, kind: 'dirtbike' as const };
  };

  const applyLightingPreset = (preset: LabLightingPreset) => {
    lightingPreset = preset;
    const isWet = preset === 'rain' || preset === 'night';
    for (const m of wetPavingMats) {
      m.roughness = preset === 'rain' ? 0.18 : preset === 'night' ? 0.30 : 0.72;
      m.metalness = preset === 'rain' ? 0.42 : preset === 'night' ? 0.24 : 0.08;
      m.envMapIntensity = isWet ? 1.55 : 0.9;
    }
    if (preset === 'rain') {
      hemi.color.setHex(0x4b6a94);
      hemi.groundColor.setHex(0x141b26);
      hemi.intensity = 0.85;
      sun.color.setHex(0x9bc4f2);
      sun.intensity = 0.92;
      sun.position.set(-40, 74, -32);
      floodlightBulbs.forEach((b) => { b.emissiveIntensity = 4.2; });
      floodlightBeams.forEach((bm) => { bm.visible = true; });
      floodlightPointLights.forEach((pl) => { pl.intensity = 72; });
    } else if (preset === 'night') {
      hemi.color.setHex(0x3a6499);
      hemi.groundColor.setHex(0x121824);
      hemi.intensity = 0.76;
      sun.color.setHex(0xaad0ff);
      sun.intensity = 0.88;
      sun.position.set(-48, 62, -38);
      floodlightBulbs.forEach((b) => { b.emissiveIntensity = 4.2; });
      floodlightBeams.forEach((bm) => { bm.visible = true; });
      floodlightPointLights.forEach((pl) => { pl.intensity = 78; });
    } else if (preset === 'sunset') {
      hemi.color.setHex(0xf9b27a);
      hemi.groundColor.setHex(0x2d2433);
      hemi.intensity = 0.98;
      sun.color.setHex(0xff8e47);
      sun.intensity = 1.72;
      sun.position.set(-92, 24, 48);
      floodlightBulbs.forEach((b) => { b.emissiveIntensity = 2.0; });
      floodlightBeams.forEach((bm) => { bm.visible = false; });
      floodlightPointLights.forEach((pl) => { pl.intensity = 22; });
    } else if (preset === 'overcast') {
      hemi.color.setHex(0x9fb0c4);
      hemi.groundColor.setHex(0x3f444c);
      hemi.intensity = 1.05;
      sun.color.setHex(0xd4dce6);
      sun.intensity = 0.78;
      sun.position.set(22, 85, 18);
      floodlightBulbs.forEach((b) => { b.emissiveIntensity = 0.6; });
      floodlightBeams.forEach((bm) => { bm.visible = false; });
      floodlightPointLights.forEach((pl) => { pl.intensity = 0; });
    } else {
      hemi.color.setHex(0xcbe0f5);
      hemi.groundColor.setHex(0x45494f);
      hemi.intensity = 1.18;
      sun.color.setHex(0xfff4e0);
      sun.intensity = 1.75;
      sun.position.set(68, 96, 54);
      floodlightBulbs.forEach((b) => { b.emissiveIntensity = 0.5; });
      floodlightBeams.forEach((bm) => { bm.visible = false; });
      floodlightPointLights.forEach((pl) => { pl.intensity = 0; });
    }
  };

  const spawnTracerAndPuff = (
    sx: number, sy: number, sz: number,
    tx: number, ty: number, tz: number,
    puffColor: number,
  ) => {
    const dx = tx - sx;
    const dy = ty - sy;
    const dz = tz - sz;
    const dist = Math.hypot(dx, dy, dz) || 1;
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      particles.spawn(sx + dx * t, sy + dy * t, sz + dz * t, (dx / dist) * 6, 0, (dz / dist) * 6, 0xfef08a, 0.08, 0.08, 0, 0);
    }
    for (let i = 0; i < 4; i++) {
      const ang = i * 1.57 + lastElapsed;
      particles.spawn(tx, ty, tz, Math.cos(ang) * 2.2, 1.4 + (i % 2), Math.sin(ang) * 2.2, puffColor, 0.16, 0.38, 6, 0.5);
    }
  };

  const fireCamWeapon = (onWeaponShot?: (x: number, y: number, z: number) => void) => {
    const cam = getCam();
    if (!cam.weaponEquipped || cam.inVehicle || cam.isRagdoll || cam.reloadTimer > 0 || cam.fireCooldown > 0) {
      return;
    }
    if (cam.ammo <= 0) {
      triggerCharacterReload(cam);
      return;
    }
    cam.ammo -= 1;
    cam.fireCooldown = 0.22;
    cam.recoilKick = 1.0;

    const dirX = Math.cos(cam.yaw) * Math.cos(cam.pitch);
    const dirY = -Math.sin(cam.pitch);
    const dirZ = Math.sin(cam.yaw) * Math.cos(cam.pitch);
    const eyeY = cam.y + 1.5 - cam.crouchLevel * 0.55;

    let bestPanel: StructuralPanel | null = null;
    let bestDist = 52;
    for (let i = 0; i < panels.length; i++) {
      const p = panels[i];
      if (p.broken) continue;
      const toX = p.x - cam.x;
      const toY = p.y - eyeY;
      const toZ = p.z - cam.z;
      const proj = toX * dirX + toY * dirY + toZ * dirZ;
      if (proj < 0.8 || proj > bestDist) continue;
      const closestX = cam.x + dirX * proj;
      const closestY = eyeY + dirY * proj;
      const closestZ = cam.z + dirZ * proj;
      const hitTolX = Math.max(p.w, p.d) * 0.55 + 0.35;
      const hitTolY = p.h * 0.58 + 0.35;
      if (Math.abs(closestX - p.x) <= hitTolX && Math.abs(closestZ - p.z) <= hitTolX && Math.abs(closestY - p.y) <= hitTolY) {
        bestDist = proj;
        bestPanel = p;
      }
    }

    if (bestPanel) {
      const res = applyMaterialImpact(panels, bestPanel, 34, dirX, dirZ, 'cam-carbine', debris);
      spawnTracerAndPuff(cam.x + dirX * 0.9, eyeY - 0.1, cam.z + dirZ * 0.9, bestPanel.x, bestPanel.y, bestPanel.z, MATTER_SPECS[bestPanel.material].color);
      recorder.metrics.collisionEvents += 1;
      if (res.broke) {
        recorder.metrics.structuralFailures += 1 + res.collapsedNeighbors;
        pushLog(`Cam broke ${MATTER_SPECS[bestPanel.material].name} panel`);
      }
      onWeaponShot?.(bestPanel.x, bestPanel.y, bestPanel.z);
    } else {
      const ex = cam.x + dirX * 16;
      const ey = eyeY + dirY * 16;
      const ez = cam.z + dirZ * 16;
      spawnTracerAndPuff(cam.x + dirX * 0.9, eyeY - 0.1, cam.z + dirZ * 0.9, ex, ey, ez, 0xcbd5e1);
      onWeaponShot?.(ex, ey, ez);
    }

    if (cam.ammo <= 0) {
      triggerCharacterReload(cam);
    }
  };

  const stepNpcBrain = (
    npc: CharacterState,
    cam: CharacterState,
    camCar: VehicleState,
    dt: number,
    onWeaponShot?: (x: number, y: number, z: number) => void,
    onDoorClunk?: (open: boolean) => void,
  ): CharacterMoveInput => {
    const input: CharacterMoveInput = { moveForward: 0, moveRight: 0, sprint: false, jump: false };
    if (npc.isRagdoll || npc.recoveryTimer > 0) return input;

    // ─── ELENA: Staged Door-Opening Warhawk/Car Passenger + Dirt Bike Pillion Companion ───
    if (npc.role === 'companion') {
      if (npc.companionCommand === 'wait' && !activeVehicleId) {
        npc.inVehicle = false;
        npc.occupiedVehicleId = null;
        npc.vehicleSeat = 'none';
        warhawk.seats.passenger = null;
        warhawk.passengerDoorTarget = 0;
        npc.companionState = 'waiting';
        npc.statusText = 'Waiting Here';
        return input;
      }

      if (activeVehicleId && npc.companionCommand === 'follow') {
        const veh = getVehicleCenter(activeVehicleId, camCar);
        const isBike = veh.kind === 'dirtbike';
        const isWarhawk = veh.kind === 'warhawk';
        const seatAnchor = getFleetAnchor(activeVehicleId, 'passenger', camCar)!;
        const standSpot = isWarhawk
          ? getWarhawkDoorStandWorld(warhawk)
          : {
              x: seatAnchor.x - Math.sin(veh.heading) * (isBike ? 0.9 : 1.35),
              y: seatAnchor.y,
              z: seatAnchor.z + Math.cos(veh.heading) * (isBike ? 0.9 : 1.35),
            };
        const dist = Math.hypot(standSpot.x - npc.x, standSpot.z - npc.z);

        if (npc.occupiedVehicleId === activeVehicleId && npc.inVehicle) {
          npc.companionState = isBike ? 'riding_bike' : 'riding_car';
          npc.posture = isBike ? 'passenger_bike' : 'passenger';
          npc.x = seatAnchor.x;
          npc.y = seatAnchor.y;
          npc.z = seatAnchor.z;
          npc.yaw = seatAnchor.yaw;
          npc.statusText = isBike ? 'Riding Pillion' : isWarhawk ? 'Warhawk Passenger' : 'Passenger in Car';
          if (isWarhawk && warhawk.passengerDoorTarget > 0) {
            warhawk.passengerDoorTarget = 0;
            onDoorClunk?.(false);
          }
          return input;
        }

        if (npc.companionState === 'boarding') {
          npc.boardingTimer -= dt;
          npc.posture = 'boarding';
          npc.statusText = isBike ? 'Mounting Pillion' : isWarhawk ? 'Opening Door & Boarding' : 'Boarding Car';
          if (isWarhawk && npc.boardingTimer > 0.25) {
            warhawk.passengerDoorTarget = 1.08;
            if (!elenaDoorSoundFired) {
              elenaDoorSoundFired = true;
              onDoorClunk?.(true);
            }
          }
          const stepT = isWarhawk ? Math.max(0, 1 - npc.boardingTimer / 0.85) : 1;
          npc.x += (seatAnchor.x - npc.x) * Math.min(1, dt * (isWarhawk ? 5.5 + stepT * 4 : 8));
          npc.z += (seatAnchor.z - npc.z) * Math.min(1, dt * (isWarhawk ? 5.5 + stepT * 4 : 8));
          npc.yaw = seatAnchor.yaw;
          if (npc.boardingTimer <= 0) {
            npc.inVehicle = true;
            npc.occupiedVehicleId = activeVehicleId;
            npc.vehicleSeat = 'passenger';
            if (isWarhawk) {
              warhawk.seats.passenger = npc.id;
              warhawk.passengerDoorTarget = 0;
              onDoorClunk?.(false);
            }
            elenaDoorSoundFired = false;
            npc.companionState = isBike ? 'riding_bike' : 'riding_car';
            pushLog(`Elena boarded ${FLEET_SPAWNS[activeVehicleId].label}`);
          }
          return input;
        }

        // Approaching vehicle — jog/sprint cleanly outside passenger door!
        npc.inVehicle = false;
        npc.occupiedVehicleId = null;
        if (warhawk.seats.passenger === npc.id) warhawk.seats.passenger = null;
        npc.companionState = isBike ? 'approaching_bike' : 'approaching_car';
        npc.yaw = Math.atan2(standSpot.z - npc.z, standSpot.x - npc.x);
        input.moveForward = 1;
        input.sprint = dist > 4.0;
        if (dist > 16) {
          npc.x += Math.cos(npc.yaw) * 14 * dt;
          npc.z += Math.sin(npc.yaw) * 14 * dt;
        }
        npc.statusText = isBike ? 'Running to Bike' : isWarhawk ? 'Approaching Door' : 'Running to Car';
        if (dist < (isWarhawk ? 1.85 : 2.2)) {
          npc.companionState = 'boarding';
          npc.boardingTimer = isWarhawk ? 0.92 : 0.42;
          elenaDoorSoundFired = false;
        }
        return input;
      }

      // Dismount safely when Cam exits vehicle (swings Warhawk door open then closes!)
      if (npc.inVehicle) {
        const prevVeh = npc.occupiedVehicleId as FleetVehicleId | null;
        npc.inVehicle = false;
        npc.occupiedVehicleId = null;
        npc.vehicleSeat = 'none';
        npc.companionState = 'exiting';
        if (prevVeh === 'warhawk') {
          const out = getWarhawkDoorStandWorld(warhawk);
          warhawk.seats.passenger = null;
          warhawk.passengerDoorTarget = 1.08;
          onDoorClunk?.(true);
          window.setTimeout(() => {
            if (!warhawk.seats.passenger) {
              warhawk.passengerDoorTarget = 0;
              onDoorClunk?.(false);
            }
          }, 750);
          npc.x = out.x;
          npc.z = out.z;
          npc.y = out.y;
        } else if (prevVeh) {
          const vc = getVehicleCenter(prevVeh, camCar);
          npc.x = vc.x - Math.sin(vc.heading) * 2.0;
          npc.z = vc.z + Math.cos(vc.heading) * 2.0;
          npc.y = sampleFacilityTerrain(npc.x, npc.z).y;
        }
        npc.statusText = 'Exited Vehicle';
        return input;
      }

      npc.companionState = 'following';
      const dx = cam.x - npc.x;
      const dz = cam.z - npc.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.4) {
        npc.yaw = Math.atan2(dz, dx);
        input.moveForward = 1;
        input.sprint = dist > 8.5;
        npc.statusText = dist > 8.5 ? 'Catching up' : 'Following Cam';
      } else {
        npc.yaw = Math.atan2(cam.z - npc.z, cam.x - npc.x);
        npc.statusText = 'Beside Cam';
      }
      return input;
    }

    // ─── MARCUS: Autonomous Owner of car-marcus AND bike-marcus ───
    if (npc.role === 'driver') {
      marcusModeTimer += dt;
      if (marcusModeTimer > 22) {
        marcusModeTimer = 0;
        marcusPrefersBike = !marcusPrefersBike;
        if (npc.inVehicle) {
          const prev = npc.occupiedVehicleId as FleetVehicleId;
          const vc = getVehicleCenter(prev, camCar);
          npc.inVehicle = false;
          npc.occupiedVehicleId = null;
          npc.vehicleSeat = 'none';
          npc.x = vc.x - Math.sin(vc.heading) * 2.2;
          npc.z = vc.z + Math.cos(vc.heading) * 2.2;
          npc.y = sampleFacilityTerrain(npc.x, npc.z).y;
        }
      }

      let targetVehId: 'car-marcus' | 'bike-marcus' = marcusPrefersBike ? 'bike-marcus' : 'car-marcus';
      if (activeVehicleId === targetVehId) {
        targetVehId = targetVehId === 'car-marcus' ? 'bike-marcus' : 'car-marcus';
      }
      if (activeVehicleId === targetVehId) {
        npc.statusText = 'Observing Fleet';
        return input;
      }

      if (targetVehId === 'car-marcus') {
        const car = fleet.marcusCar;
        const dToCar = Math.hypot(car.x - npc.x, car.z - npc.z);
        if (npc.occupiedVehicleId !== 'car-marcus') {
          if (dToCar > 2.8) {
            npc.yaw = Math.atan2(car.z - npc.z, car.x - npc.x);
            input.moveForward = 0.85;
            npc.statusText = "Walking to Marcus's GT";
            return input;
          }
          npc.inVehicle = true;
          npc.occupiedVehicleId = 'car-marcus';
          npc.vehicleSeat = 'driver';
          car.controller = 'ai';
          car.parked = false;
          controllerReg.assign('car-marcus', 'ai', npc.id);
        }
        const loop: Array<[number, number]> = [
          [20, -14],
          [20, 12],
          [-12, 12],
          [-12, -14],
        ];
        const [wx, wz] = loop[npc.aiWaypointIdx % loop.length];
        if (Math.hypot(wx - car.x, wz - car.z) < 5.5) {
          npc.aiWaypointIdx = (npc.aiWaypointIdx + 1) % loop.length;
        }
        const diff = wrapAngle(Math.atan2(wz - car.z, wx - car.x) - car.heading);
        stepSimpleCarPhysics(car, { throttle: 0.45, brake: Math.abs(diff) > 0.9 ? 0.35 : 0, steer: Math.max(-1, Math.min(1, diff * 1.4)) }, dt);
        const seat = getCarSeatWorld(car, 'driver');
        npc.x = seat.x; npc.y = seat.y; npc.z = seat.z; npc.yaw = seat.yaw;
        npc.posture = 'driving';
        npc.statusText = 'Driving GT Loop';
        return input;
      } else {
        const bike = fleet.marcusBike;
        const dToBike = Math.hypot(bike.x - npc.x, bike.z - npc.z);
        if (npc.occupiedVehicleId !== 'bike-marcus') {
          if (dToBike > 2.4) {
            npc.yaw = Math.atan2(bike.z - npc.z, bike.x - npc.x);
            input.moveForward = 0.9;
            npc.statusText = 'Walking to Dirt Bike';
            return input;
          }
          npc.inVehicle = true;
          npc.occupiedVehicleId = 'bike-marcus';
          npc.vehicleSeat = 'driver';
          bike.controller = 'ai';
          bike.parked = false;
          controllerReg.assign('bike-marcus', 'ai', npc.id);
        }
        const offroadLoop: Array<[number, number]> = [
          [38, 22],
          [38, 46],
          [-18, 46],
          [-12, 16],
        ];
        const [wx, wz] = offroadLoop[npc.aiWaypointIdx % offroadLoop.length];
        if (Math.hypot(wx - bike.x, wz - bike.z) < 6.0) {
          npc.aiWaypointIdx = (npc.aiWaypointIdx + 1) % offroadLoop.length;
        }
        const diff = wrapAngle(Math.atan2(wz - bike.z, wx - bike.x) - bike.heading);
        stepDirtBikePhysics(bike, { throttle: 0.48, brake: Math.abs(diff) > 1.0 ? 0.25 : 0, steer: Math.max(-1, Math.min(1, diff * 1.2)), lean: Math.max(-0.5, Math.min(0.5, diff * 0.7)) }, dt);
        const seat = getDirtBikeSeatWorld(bike, 'driver');
        npc.x = seat.x; npc.y = seat.y; npc.z = seat.z; npc.yaw = seat.yaw;
        npc.posture = 'riding_bike';
        npc.statusText = 'Off-Road Bike Test';
        return input;
      }
    }

    // ─── MAYA: Autonomous 10-Step Weapons Testing AI Across 4 Stations ───
    if (npc.role === 'weapons') {
      const targets = panels.filter((p) => p.id.startsWith('range-'));
      if (targets.length === 0) return input;
      const station = MAYA_STATIONS[npc.weaponsStationIdx % MAYA_STATIONS.length];
      const tgt = targets[npc.aimTargetIdx % targets.length];
      npc.aiTimer += dt;

      if (npc.weaponsPhase === 'moving_to_station') {
        const dx = station[0] - npc.x;
        const dz = station[1] - npc.z;
        const dist = Math.hypot(dx, dz);
        npc.aiming = false;
        npc.posture = dist > 0.9 ? 'walk' : 'idle';
        if (dist > 0.9) {
          npc.yaw = Math.atan2(dz, dx);
          input.moveForward = 0.78;
          npc.statusText = `Moving to ${station[2]}`;
        } else {
          npc.weaponsPhase = 'taking_stance';
          npc.aiTimer = 0;
          npc.statusText = `Stance at ${station[2]}`;
        }
        return input;
      }

      if (npc.weaponsPhase === 'taking_stance') {
        npc.yaw = Math.atan2(tgt.z - npc.z, tgt.x - npc.x);
        npc.aiming = true;
        npc.posture = npc.weaponsStationIdx % 2 === 1 ? 'kneel' : 'idle';
        npc.statusText = `Aiming ${MATTER_SPECS[tgt.material].name}`;
        if (npc.aiTimer >= 0.6) {
          npc.weaponsPhase = 'firing_burst';
          npc.burstRemaining = 2 + (npc.weaponsStationIdx % 3);
          npc.aiTimer = 0;
        }
        return input;
      }

      if (npc.weaponsPhase === 'firing_burst') {
        npc.yaw = Math.atan2(tgt.z - npc.z, tgt.x - npc.x);
        npc.aiming = true;
        if (npc.ammo <= 0) {
          npc.reloadTimer = 1.65;
          npc.weaponsPhase = 'reloading';
          npc.statusText = 'Reloading';
          return input;
        }
        if (npc.fireCooldown <= 0 && npc.burstRemaining > 0) {
          npc.ammo -= 1;
          npc.burstRemaining -= 1;
          npc.fireCooldown = 0.28;
          npc.recoilKick = 1.0;
          npc.statusText = `Firing ${MATTER_SPECS[tgt.material].name}`;
          if (!tgt.broken) {
            const res = applyMaterialImpact(panels, tgt, 26, 1, 0, 'weapons-test', debris);
            spawnTracerAndPuff(npc.x + Math.cos(npc.yaw) * 0.8, npc.y + 1.38, npc.z + Math.sin(npc.yaw) * 0.8, tgt.x, tgt.y, tgt.z, MATTER_SPECS[tgt.material].color);
            if (res.broke) {
              recorder.metrics.structuralFailures += 1;
              pushLog(`Maya breached ${MATTER_SPECS[tgt.material].name} @ ${station[2]}`);
            }
          }
          onWeaponShot?.(tgt.x, tgt.y, tgt.z);
        }
        if (npc.burstRemaining <= 0) {
          npc.weaponsPhase = 'assessing';
          npc.aiTimer = 0;
        }
        return input;
      }

      if (npc.weaponsPhase === 'reloading') {
        npc.aiming = false;
        npc.statusText = 'Reloading';
        if (npc.reloadTimer <= 0) {
          npc.weaponsPhase = 'assessing';
          npc.aiTimer = 0;
        }
        return input;
      }

      // Assessing damage -> log & rotate to next station
      npc.aiming = false;
      npc.statusText = `Logging ${MATTER_SPECS[tgt.material].name}`;
      if (npc.aiTimer >= 1.1) {
        if (tgt.broken) npc.aimTargetIdx = (npc.aimTargetIdx + 1) % targets.length;
        else pushLog(`Maya tested ${MATTER_SPECS[tgt.material].name} (${Math.round(tgt.health * 100)}% HP)`);
        npc.weaponsStationIdx = (npc.weaponsStationIdx + 1) % MAYA_STATIONS.length;
        npc.weaponsPhase = 'moving_to_station';
        npc.aiTimer = 0;
      }
      return input;
    }

    // ─── DEVON: Engineer Moving Props Between Test Bays ───
    if (npc.role === 'engineer') {
      npc.aiTimer += dt;
      const carryTarget = interactions.props.find((p) => p.material === 'wood' && p.heldByCharId === null && p.baseZ < 0);
      if (!npc.carriedObjectId && carryTarget) {
        const dx = carryTarget.x - npc.x;
        const dz = carryTarget.z - npc.z;
        if (Math.hypot(dx, dz) > 1.8) {
          npc.yaw = Math.atan2(dz, dx);
          input.moveForward = 0.72;
          npc.statusText = 'Fetching crate';
        } else {
          carryTarget.heldByCharId = npc.id;
          npc.carriedObjectId = carryTarget.id;
          npc.aiTimer = 0;
          npc.statusText = 'Carrying Wood Crate';
        }
      } else if (npc.carriedObjectId) {
        const dropX = npc.aiWaypointIdx % 2 === 0 ? -4 : -18;
        const dropZ = -18;
        const dx = dropX - npc.x;
        const dz = dropZ - npc.z;
        if (Math.hypot(dx, dz) > 2.2) {
          npc.yaw = Math.atan2(dz, dx);
          input.moveForward = 0.65;
          npc.statusText = 'Moving crate';
        } else {
          const prop = interactions.props.find((p) => p.id === npc.carriedObjectId);
          if (prop) {
            prop.heldByCharId = null;
            prop.vx = Math.cos(npc.yaw) * 1.4;
            prop.vz = Math.sin(npc.yaw) * 1.4;
          }
          npc.carriedObjectId = null;
          npc.aiWaypointIdx += 1;
          npc.statusText = 'Dropped crate';
        }
      } else {
        npc.statusText = 'Inspecting Rig';
      }
      return input;
    }

    return input;
  };

  const resolvePanelHitsForVehicle = (
    veh: { x: number; z: number; vx: number; vz: number; heading: number; speedAbs: number },
    radius: number,
    srcId: string,
    dmgState: VehicleDamageState | null,
    onImpactSound?: (intensity: number) => void,
  ) => {
    for (const p of panels) {
      if (p.broken || p.collapsed) continue;
      const dx = veh.x - p.x;
      const dz = veh.z - p.z;
      if (Math.abs(dx) < p.w * 0.5 + radius && Math.abs(dz) < p.d * 0.5 + radius && veh.speedAbs > 2.2) {
        const energy = veh.speedAbs * (dmgState ? 11.5 : 5.5);
        const dirX = Math.cos(veh.heading);
        const dirZ = Math.sin(veh.heading);
        const res = applyMaterialImpact(panels, p, energy, dirX, dirZ, srcId, debris);
        if (res.deformed || res.broke) {
          if (dmgState) applyVehicleZoneDamage(dmgState, veh.heading, dirX, dirZ, veh.speedAbs);
          recorder.metrics.collisionEvents += 1;
          recorder.metrics.maxImpactMs = Math.max(recorder.metrics.maxImpactMs, Math.round(veh.speedAbs * 10) / 10);
          if (res.broke) {
            recorder.metrics.structuralFailures += 1 + res.collapsedNeighbors;
            pushLog(`${srcId} breached ${MATTER_SPECS[p.material].name}`);
          }
          veh.vx *= 0.65;
          veh.vz *= 0.65;
          particles.spawn(p.x, p.y, p.z, -dirX * 3, 2.5, -dirZ * 3, 0xfbbf24, 0.2, 0.35, 9, 0.2);
          onImpactSound?.(0.65);
        }
      }
    }
  };

  const emitSurfaceParticles = (
    x: number, y: number, z: number,
    vx: number, vz: number, speed: number,
    dt: number,
  ) => {
    if (speed < 3.0) return;
    const terr = sampleFacilityTerrain(x, z);
    if (terr.surface === 'concrete' && !terr.inWater) return;
    if (Math.random() > Math.min(0.85, speed * dt * 1.4)) return;
    const color = terr.inWater ? 0xbae6fd : terr.spec.particleColor;
    particles.spawn(
      x + (Math.random() - 0.5) * 1.1,
      y + 0.14,
      z + (Math.random() - 0.5) * 1.1,
      -vx * 0.18 + (Math.random() - 0.5) * 1.4,
      terr.inWater ? 1.8 + Math.random() * 1.4 : 0.7 + Math.random() * 0.8,
      -vz * 0.18 + (Math.random() - 0.5) * 1.4,
      color,
      terr.inWater ? 0.24 : 0.28,
      0.55,
      4.5,
      1.1,
    );
  };

  const resetWalls = () => {
    resetStructuralPanels(panels);
    for (const d of debris) d.active = false;
    pushLog('Walls & debris reset');
  };

  const resetWarhawk = () => {
    resetWarhawkState(
      warhawk,
      FLEET_SPAWNS.warhawk.spawnX,
      FLEET_SPAWNS.warhawk.spawnZ,
      FLEET_SPAWNS.warhawk.spawnHeading,
    );
    warhawk.seats.driver = null;
    warhawk.seats.passenger = null;
    warhawk.seats.gunner = null;
    inWarhawkGunnerSeat = false;
    turretFiringHeld = false;
    if (activeVehicleId === 'warhawk') {
      const cam = getCam();
      activeVehicleId = null;
      cam.inVehicle = false;
      cam.occupiedVehicleId = null;
      cam.vehicleSeat = 'none';
    }
    pushLog('Warhawk reset & repaired');
  };

  const resetVehicles = (vehicle: VehicleState) => {
    resetLabVehicleFleet(fleet, vehicle);
    resetCompanionSuv(kaneSuv);
    resetVehicleDamageState(vehicleDamage);
    resetWarhawkState(
      warhawk,
      FLEET_SPAWNS.warhawk.spawnX,
      FLEET_SPAWNS.warhawk.spawnZ,
      FLEET_SPAWNS.warhawk.spawnHeading,
    );
    warhawk.seats.driver = null;
    warhawk.seats.passenger = null;
    warhawk.seats.gunner = null;
    inWarhawkGunnerSeat = false;
    turretFiringHeld = false;
    trackDecals.clear();
    brassCasings.clear();
    controllerReg.releaseAll();
    bikePendingShift = 0;
    bikeRiderWeight = 0;
    resetFixedStepClock(simClock);
    eventBus.publish({
      type: 'repair',
      participantA: 'fleet',
      detail: 'All 6 vehicles reset & parked',
      time: simClock.simTime,
    }, 0.05);
    if (activeVehicleId) {
      activeVehicleId = null;
      const cam = getCam();
      cam.inVehicle = false;
      cam.occupiedVehicleId = null;
      cam.vehicleSeat = 'none';
    }
    pushLog('All 6 vehicles & tracks reset');
  };

  const resetNpcs = () => {
    const cam = getCam();
    const fresh = createInitialRoster();
    for (let i = 1; i < fresh.length; i++) {
      roster[i] = fresh[i];
    }
    warhawk.seats.passenger = null;
    if (!activeVehicleId) {
      cam.occupiedVehicleId = null;
    }
    marcusModeTimer = 0;
    pushLog('NPC testers reset');
  };

  const resetProps = () => {
    resetFacilityInteractions(interactions);
    particles.clear();
    trackDecals.clear();
    pushLog('Props, doors, tracks & particles reset');
  };

  const fireWarhawkTurretRay = (onTurretShot?: (spinUp?: number) => void) => {
    const m = warhawk.turretMuzzleWorld;
    onTurretShot?.(warhawk.turretSpinUp);
    // Eject pooled spent brass shell casing to the right & upward from the rotary receiver
    const rightX = -m.dirZ;
    const rightZ = m.dirX;
    const ejectSpeed = 2.6 + Math.random() * 1.4;
    brassCasings.spawn(
      m.x - m.dirX * 0.85,
      m.y - 0.08,
      m.z - m.dirZ * 0.85,
      rightX * ejectSpeed + (Math.random() - 0.5) * 0.8,
      2.3 + Math.random() * 1.1,
      rightZ * ejectSpeed + (Math.random() - 0.5) * 0.8,
    );
    let bestPanel: StructuralPanel | null = null;
    let bestDist = 72;
    for (let i = 0; i < panels.length; i++) {
      const p = panels[i];
      if (p.broken) continue;
      const toX = p.x - m.x;
      const toY = p.y - m.y;
      const toZ = p.z - m.z;
      const proj = toX * m.dirX + toY * m.dirY + toZ * m.dirZ;
      if (proj < 1.2 || proj > bestDist) continue;
      const cx = m.x + m.dirX * proj;
      const cy = m.y + m.dirY * proj;
      const cz = m.z + m.dirZ * proj;
      const tol = Math.max(p.w, p.d) * 0.6 + 0.45;
      if (Math.abs(cx - p.x) <= tol && Math.abs(cz - p.z) <= tol && Math.abs(cy - p.y) <= p.h * 0.62 + 0.45) {
        bestDist = proj;
        bestPanel = p;
      }
    }
    if (bestPanel) {
      const res = applyMaterialImpact(panels, bestPanel, 42, m.dirX, m.dirZ, 'warhawk-turret', debris);
      spawnTracerAndPuff(m.x, m.y, m.z, bestPanel.x, bestPanel.y, bestPanel.z, MATTER_SPECS[bestPanel.material].color);
      recorder.metrics.collisionEvents += 1;
      if (res.broke) {
        recorder.metrics.structuralFailures += 1 + res.collapsedNeighbors;
        pushLog(`Warhawk breached ${MATTER_SPECS[bestPanel.material].name}`);
      }
    } else {
      spawnTracerAndPuff(
        m.x, m.y, m.z,
        m.x + m.dirX * 28,
        Math.max(0.15, m.y + m.dirY * 28),
        m.z + m.dirZ * 28,
        0xd6b77f,
      );
    }
  };

  return {
    group,
    roster,
    panels,
    debris,
    interactions,
    vehicleDamage,
    fleet,
    warhawk,
    kaneSuv,
    kane,
    recorder,
    get controllingVehicle() { return activeVehicleId !== null; },
    get controllingVehicleKind() { return getVehicleKind(); },
    get activeVehicleId() { return activeVehicleId; },
    get cameraFirstPerson() { return getActiveCameraMode() === 'cockpit' || cameraFirstPerson; },
    get cameraMode() { return getActiveCameraMode(); },
    get lightingPreset() { return lightingPreset; },
    get tuning() { return tuning; },
    get inWarhawkGunnerSeat() { return inWarhawkGunnerSeat; },
    playerBike: fleet.camBike,

    stepSimulation: (rawDt, camInput, vehicle, bikeInput, onWeaponShot, onImpactSound, carInput, warhawkInput, onTurretShot, onDoorClunk) => {
      if (recorder.paused) return;

      if (recorder.replaying && recorder.frames.length > 0) {
        recorder.replayTime += rawDt * recorder.speedScale;
        const endT = recorder.frames[recorder.frames.length - 1].t;
        if (recorder.replayTime > endT) recorder.replayTime = 0;
        const kf = getReplayFrameAt(recorder, recorder.replayTime);
        if (kf) {
          vehicle.x = kf.vehicle.x; vehicle.y = kf.vehicle.y; vehicle.z = kf.vehicle.z;
          vehicle.heading = kf.vehicle.heading; vehicle.speedAbs = kf.vehicle.speed;
          for (const rc of kf.chars) {
            const c = roster.find((x) => x.id === rc.id);
            if (c) {
              c.x = rc.x; c.y = rc.y; c.z = rc.z; c.yaw = rc.yaw;
              c.posture = rc.posture; c.isRagdoll = rc.isRagdoll;
            }
          }
        }
        return;
      }

      // Advance shared fixed-step physics clock with coherent slow-motion timeScale (drives Warhawk + all vehicles!)
      const tStepStart = typeof performance !== 'undefined' ? performance.now() : 0;
      simClock.timeScale = simClock.slowMoTimer > 0 ? simClock.timeScale : recorder.speedScale;
      const substeps = advanceFixedStepClock(simClock, rawDt);
      const dt = substeps > 0 ? simClock.fixedDt * substeps : Math.min(0.05, Math.max(0.001, rawDt)) * simClock.timeScale;
      wallCooldown = Math.max(0, wallCooldown - rawDt);
      const cam = getCam();

      // Step Warhawk Dune Buggy (driving, gunner turret aiming/firing, or parked!)
      if (activeVehicleId === 'warhawk') {
        controllerReg.assign('warhawk', 'player', cam.id);
      } else {
        controllerReg.release('warhawk');
      }
      const whInp: WarhawkInput = activeVehicleId === 'warhawk'
        ? {
            throttle: inWarhawkGunnerSeat ? 0 : (warhawkInput?.throttle ?? 0),
            brake: inWarhawkGunnerSeat ? 0 : (warhawkInput?.brake ?? 0),
            steer: inWarhawkGunnerSeat ? 0 : (warhawkInput?.steer ?? 0),
            handbrake: inWarhawkGunnerSeat ? true : Boolean(warhawkInput?.handbrake),
            aimYawDelta: warhawkInput?.aimYawDelta ?? 0,
            aimPitchDelta: warhawkInput?.aimPitchDelta ?? 0,
            fireTurret: turretFiringHeld || Boolean(warhawkInput?.fireTurret),
            reloadTurret: turretReloadPending || Boolean(warhawkInput?.reloadTurret),
          }
        : { throttle: 0, brake: 0, steer: 0, handbrake: true, aimYawDelta: 0, aimPitchDelta: 0, fireTurret: false };
      turretReloadPending = false;
      const whEv = stepWarhawkPhysics(warhawk, whInp, tuning, dt);
      if (whEv.turretFired) {
        fireWarhawkTurretRay(onTurretShot);
      }
      if (whEv.landedHard) {
        onImpactSound?.(Math.min(0.85, whEv.impactG / 10));
        particles.spawn(warhawk.x, warhawk.y + 0.15, warhawk.z, 0, 1.4, 0, 0xd6b77f, 0.35, 0.72, 4, 0.9);
      }

      // Animate Aquatics Lab waterfall cascade texture & mist spray
      waterfallTex.offset.y -= rawDt * 1.45 * simClock.timeScale;
      if (Math.random() < 0.35 * simClock.timeScale) {
        particles.spawn(
          WATER_BASIN.minX + 1.2 + Math.random() * 1.6,
          WATER_BASIN.surfaceY + 0.15,
          (WATER_BASIN.minZ + WATER_BASIN.maxZ) * 0.5 + (Math.random() - 0.5) * 6.4,
          0.8 + Math.random() * 0.8,
          1.4 + Math.random() * 1.6,
          (Math.random() - 0.5) * 1.2,
          0xe0f2fe,
          0.26,
          0.55,
          3.8,
          0.65,
        );
      }

      // Record live control diagnostics for throttle/brake/steer/bike fork transparency
      const activeBkDiag = activeVehicleId === 'bike-marcus' ? fleet.marcusBike : fleet.camBike;
      const bikeYawDelta = wrapAngle(activeBkDiag.heading - lastBikeHeading);
      lastBikeHeading = activeBkDiag.heading;
      controlDebug.throttle = Number(bikeInput.throttle.toFixed(2));
      controlDebug.brake = Number(bikeInput.brake.toFixed(2));
      controlDebug.steer = Number(bikeInput.steer.toFixed(2));
      controlDebug.riderWeight = Number((bikeInput.riderWeight ?? bikeRiderWeight).toFixed(2));
      controlDebug.bikeForkDeg = Math.round((activeBkDiag.steerAngle * 180) / Math.PI);
      controlDebug.bikeYawRateDegS = Math.round(((bikeYawDelta / Math.max(0.001, dt)) * 180) / Math.PI);

      // Step Slow-Motion VX-01 Transformation Showcase (reuses real terrainVisualBlend + rideHeightOffset!)
      if (transformShowcaseActive) {
        transformShowcaseTimer += rawDt;
        const duration = 6.5;
        const p = Math.min(1, transformShowcaseTimer / duration);
        // Smooth morph wave: street (0) -> rugged off-road armor (1) -> street (0)
        const wave = p < 0.5 ? p * 2 : (1 - p) * 2;
        const eased = wave * wave * (3 - 2 * wave);
        vehicle.terrainVisualBlend = eased;
        vehicle.rideHeightOffset = eased * 0.24;
        if (transformShowcaseTimer >= duration) {
          transformShowcaseActive = false;
          vehicle.terrainVisualBlend = 0;
          vehicle.rideHeightOffset = 0;
          pushLog('Transformation showcase complete');
        }
      }

      // Step dirt bikes, Marcus's GT & Kane's Interceptor SUV with strict parked/owner isolation
      const mergedBikeInput: DirtBikeInput = {
        ...bikeInput,
        riderWeight: bikeInput.riderWeight ?? bikeRiderWeight,
        manualShift: bikeInput.manualShift ?? bikePendingShift,
        parked: false,
      };
      bikePendingShift = 0;

      if (activeVehicleId === 'bike-cam') {
        fleet.camBike.parked = false;
        fleet.camBike.controller = 'player';
        controllerReg.assign('bike-cam', 'player', 'cam');
        const ev = stepDirtBikePhysics(fleet.camBike, mergedBikeInput, dt);
        if (ev.landedHard) onImpactSound?.(0.32);
        if (ev.tippedOver) onImpactSound?.(0.45);
      } else {
        fleet.camBike.parked = true;
        fleet.camBike.controller = 'none';
        controllerReg.release('bike-cam');
        stepDirtBikePhysics(fleet.camBike, { throttle: 0, brake: 0, steer: 0, lean: 0, parked: true }, dt);
      }

      if (activeVehicleId === 'bike-marcus') {
        fleet.marcusBike.parked = false;
        fleet.marcusBike.controller = 'player';
        controllerReg.assign('bike-marcus', 'player', 'cam');
        const ev = stepDirtBikePhysics(fleet.marcusBike, mergedBikeInput, dt);
        if (ev.landedHard) onImpactSound?.(0.32);
        if (ev.tippedOver) onImpactSound?.(0.45);
      } else {
        const marcus = getMarcus();
        if (!marcus || marcus.occupiedVehicleId !== 'bike-marcus') {
          fleet.marcusBike.parked = true;
          fleet.marcusBike.controller = 'none';
          controllerReg.release('bike-marcus');
          stepDirtBikePhysics(fleet.marcusBike, { throttle: 0, brake: 0, steer: 0, lean: 0, parked: true }, dt);
        }
      }

      if (activeVehicleId === 'car-marcus' && carInput) {
        fleet.marcusCar.parked = false;
        fleet.marcusCar.controller = 'player';
        controllerReg.assign('car-marcus', 'player', 'cam');
        stepSimpleCarPhysics(fleet.marcusCar, carInput, dt);
      } else {
        const marcus = getMarcus();
        if (!marcus || marcus.occupiedVehicleId !== 'car-marcus') {
          fleet.marcusCar.parked = true;
          fleet.marcusCar.controller = 'none';
          controllerReg.release('car-marcus');
          stepSimpleCarPhysics(fleet.marcusCar, { throttle: 0, brake: 0, steer: 0 }, dt);
        }
      }

      if (activeVehicleId === 'car-kane' && carInput) {
        kaneSuv.parked = false;
        kaneSuv.controller = 'player';
        controllerReg.assign('car-kane', 'player', 'cam');
        stepSimpleCarPhysics(kaneSuv as unknown as SimpleCarState, carInput, dt);
      }

      // THE WALL reinforced steel crash-barrier collision + auto slow-mo & Engineering History record
      if (activeVehicleId) {
        const vc = getVehicleCenter(activeVehicleId, vehicle);
        const speedNow = activeVehicleId === 'warhawk'
          ? warhawk.speedAbs
          : activeVehicleId === 'car-cam'
            ? vehicle.speedAbs
            : activeVehicleId === 'car-marcus'
              ? fleet.marcusCar.speedAbs
              : activeVehicleId === 'car-kane'
                ? kaneSuv.speedAbs
                : activeVehicleId === 'bike-cam'
                  ? fleet.camBike.speedAbs
                  : fleet.marcusBike.speedAbs;
        const hitWallZone =
          vc.x >= WALL_STRIP.wallX - 2.3 &&
          vc.x <= WALL_STRIP.wallX + 2.6 &&
          Math.abs(vc.z - WALL_STRIP.centerZ) <= WALL_STRIP.halfWidth + 0.8;
        if (hitWallZone && speedNow > 3.5 && wallCooldown <= 0) {
          wallCooldown = 1.6;
          const cls: SharedVehicleClass = FLEET_SPAWNS[activeVehicleId].kind;
          const massKg = SHARED_VEHICLE_SPECS[cls].massKg;
          const energyKj = Math.round((0.5 * massKg * speedNow * speedNow) / 1000);
          const impactForce = Math.min(1.0, speedNow / 34);
          if (activeVehicleId === 'car-cam') {
            applyVehicleZoneDamage(vehicleDamage, vehicle.heading, 1, 0, speedNow * 1.15);
            vehicle.vx *= -0.22;
            vehicle.vz *= -0.22;
            vehicle.x = WALL_STRIP.wallX - 2.5;
          } else if (activeVehicleId === 'car-marcus') {
            applyVehicleZoneDamage(fleet.marcusCar.damage, fleet.marcusCar.heading, 1, 0, speedNow * 1.15);
            fleet.marcusCar.vx *= -0.22;
            fleet.marcusCar.vz *= -0.22;
            fleet.marcusCar.x = WALL_STRIP.wallX - 2.5;
          } else if (activeVehicleId === 'car-kane') {
            applyVehicleZoneDamage(kaneSuv.damage, kaneSuv.heading, 1, 0, speedNow * 1.0);
            kaneSuv.vx *= -0.2;
            kaneSuv.vz *= -0.2;
            kaneSuv.x = WALL_STRIP.wallX - 2.6;
          } else if (activeVehicleId === 'warhawk') {
            warhawk.damagePct = Math.min(100, warhawk.damagePct + speedNow * 0.9);
            warhawk.vx *= -0.24;
            warhawk.vz *= -0.24;
            warhawk.x = WALL_STRIP.wallX - 2.7;
          } else {
            const bk = activeVehicleId === 'bike-marcus' ? fleet.marcusBike : fleet.camBike;
            bk.vx *= -0.25;
            bk.vz *= -0.25;
            bk.x = WALL_STRIP.wallX - 2.1;
          }
          const dmgPct = activeVehicleId === 'warhawk'
            ? Math.round(warhawk.damagePct)
            : activeVehicleId === 'car-cam'
              ? vehicleDamage.totalDamagePct
              : activeVehicleId === 'car-marcus'
                ? fleet.marcusCar.damage.totalDamagePct
                : activeVehicleId === 'car-kane'
                  ? kaneSuv.damage.totalDamagePct
                  : 0;
          crashHistory.record({
            facility: 'THE WALL',
            vehicleId: activeVehicleId,
            vehicleLabel: FLEET_SPAWNS[activeVehicleId].label,
            speedKmh: Math.round(speedNow * 3.6),
            massKg,
            impactEnergyKj: energyKj,
            damagePct: dmgPct,
            timeSec: Number(simClock.simTime.toFixed(1)),
          });
          eventBus.publish({
            type: 'impact',
            participantA: activeVehicleId,
            participantB: 'THE WALL',
            contactX: WALL_STRIP.wallX,
            contactY: 1.0,
            contactZ: vc.z,
            normalX: -1,
            normalY: 0,
            normalZ: 0,
            relativeSpeed: speedNow,
            impulseEstimate: Math.round(massKg * speedNow),
            energyJoules: Math.round(0.5 * massKg * speedNow * speedNow),
            materialA: 'steel',
            materialB: 'steel',
            time: simClock.simTime,
          });
          if (speedNow > 14) {
            triggerSlowMoPulse(simClock, 0.28, 1.8);
          }
          for (let s = 0; s < 14; s++) {
            particles.spawn(
              WALL_STRIP.wallX - 0.3,
              0.7 + Math.random() * 1.1,
              vc.z + (Math.random() - 0.5) * 1.8,
              -(2 + Math.random() * 5),
              1.5 + Math.random() * 4,
              (Math.random() - 0.5) * 5,
              s % 2 === 0 ? 0xfacc15 : 0xf97316,
              0.16,
              0.25,
              9.8,
              0.65,
            );
          }
          onImpactSound?.(impactForce);
          pushLog(`THE WALL: ${FLEET_SPAWNS[activeVehicleId].label} @ ${Math.round(speedNow * 3.6)} km/h · ${energyKj} kJ`);
        }
      }

      // Sync Cam locomotion or seated inside any of the 5 vehicles (incl. Warhawk gunner!)
      if (activeVehicleId) {
        const isGunner = activeVehicleId === 'warhawk' && inWarhawkGunnerSeat;
        const seatKey = isGunner ? 'gunner' : 'driver';
        const seat = getFleetAnchor(activeVehicleId, seatKey, vehicle)!;
        const isBike = activeVehicleId === 'bike-cam' || activeVehicleId === 'bike-marcus';
        cam.inVehicle = true;
        cam.occupiedVehicleId = activeVehicleId;
        cam.vehicleSeat = isGunner ? 'passenger' : 'driver';
        cam.aiming = false;
        cam.posture = isGunner ? 'idle' : isBike ? 'riding_bike' : 'driving';
        cam.x = seat.x;
        cam.y = seat.y;
        cam.z = seat.z;
        cam.yaw = seat.yaw;
        cam.statusText = isGunner
          ? 'Warhawk Gunner Turret'
          : `${isBike ? 'Riding' : 'Driving'} ${FLEET_SPAWNS[activeVehicleId].label}`;
      } else {
        cam.inVehicle = false;
        cam.occupiedVehicleId = null;
        cam.vehicleSeat = 'none';
        stepCharacterPhysics(cam, camInput, dt);
        if (weaponFiringHeld && cam.weaponEquipped) {
          fireCamWeapon(onWeaponShot);
        }
      }

      // Step autonomous NPCs (with Elena door sound hook!)
      for (let i = 1; i < roster.length; i++) {
        const npc = roster[i];
        const aiInput = stepNpcBrain(npc, cam, vehicle, dt, onWeaponShot, onDoorClunk);
        stepCharacterPhysics(npc, aiInput, dt);
      }

      // Step persistent AI bodyguard Kane & his Interceptor SUV
      const playerAnchor = activeVehicleId ? getVehicleCenter(activeVehicleId, vehicle) : { x: cam.x, y: cam.y, z: cam.z, heading: cam.yaw };
      const playerSpeedAbs = activeVehicleId
        ? (activeVehicleId === 'warhawk'
            ? warhawk.speedAbs
            : activeVehicleId === 'car-cam'
              ? vehicle.speedAbs
              : activeVehicleId === 'car-marcus'
                ? fleet.marcusCar.speedAbs
                : activeVehicleId === 'car-kane'
                  ? kaneSuv.speedAbs
                  : activeVehicleId === 'bike-cam'
                    ? fleet.camBike.speedAbs
                    : fleet.marcusBike.speedAbs)
        : Math.hypot(cam.vx, cam.vz);
      const bgOut = stepBodyguardAi(
        bodyguardRt,
        kane,
        kaneSuv,
        {
          playerInVehicle: activeVehicleId !== null,
          playerControllingKaneSuv: activeVehicleId === 'car-kane',
          playerX: playerAnchor.x,
          playerZ: playerAnchor.z,
          playerHeading: playerAnchor.heading,
          playerSpeedAbs,
          threatPos: null,
        },
        dt,
      );
      if (bodyguardRt.aiState !== lastBodyguardState) {
        lastBodyguardState = bodyguardRt.aiState;
        eventBus.publish({
          type: 'bodyguard_state',
          participantA: 'kane',
          detail: bodyguardRt.aiState,
          time: simClock.simTime,
        }, 0.05);
      }
      if (bodyguardRt.inSuv) {
        controllerReg.assign('car-kane', 'ai', kane.id);
      } else if (activeVehicleId !== 'car-kane') {
        controllerReg.release('car-kane');
      }
      // Step Ultimate Test Track circuit lap & segment tracking
      const lapEv = stepTestTrackLap(trackLap, playerAnchor.x, playerAnchor.z, dt);
      if (lapEv.completedLap) {
        eventBus.publish({
          type: 'vehicle_state',
          participantA: activeVehicleId ?? 'cam',
          detail: `Lap ${trackLap.currentLap - 1} (${trackLap.lastLapSec}s)`,
          time: simClock.simTime,
        }, 0.2);
        pushLog(`Circuit Lap ${trackLap.currentLap - 1} completed: ${trackLap.lastLapSec}s`);
      }

      // Track player water entry/exit events via shared event bus
      const pTerrNow = sampleFacilityTerrain(playerAnchor.x, playerAnchor.z);
      if (pTerrNow.inWater !== lastPlayerInWater) {
        lastPlayerInWater = pTerrNow.inWater;
        eventBus.publish({
          type: 'water_transition',
          participantA: activeVehicleId ?? 'cam',
          detail: pTerrNow.inWater ? 'Entered water' : 'Exited water',
          value: pTerrNow.waterDepth,
          time: simClock.simTime,
        }, 0.15);
      }
      if (!bodyguardRt.inSuv) {
        const kdx = bgOut.moveTargetX - kane.x;
        const kdz = bgOut.moveTargetZ - kane.z;
        const kdist = Math.hypot(kdx, kdz);
        if (kdist > 0.65) {
          kane.yaw = Math.atan2(kdz, kdx);
          stepCharacterPhysics(kane, { moveForward: kdist > 1.8 ? 1 : 0.45, moveRight: 0, sprint: bgOut.wantsSprint, jump: false }, dt);
        } else {
          stepCharacterPhysics(kane, { moveForward: 0, moveRight: 0, sprint: false, jump: false }, dt);
        }
      }
      if (typeof performance !== 'undefined') {
        simClock.physicsStepMs = Number((performance.now() - tStepStart).toFixed(2));
      }

      // Keep carried objects anchored in hands
      for (const p of interactions.props) {
        if (p.heldByCharId) {
          const holder = roster.find((c) => c.id === p.heldByCharId);
          if (holder && !holder.isRagdoll && !holder.inVehicle) {
            p.x = holder.x + Math.cos(holder.yaw) * 0.95;
            p.z = holder.z + Math.sin(holder.yaw) * 0.95;
            p.y = holder.y + 1.05;
            p.vx = 0; p.vy = 0; p.vz = 0;
          } else {
            p.heldByCharId = null;
          }
        }
      }

      // Character-to-character collisions
      const cEvents = resolveCharacterCollisions(roster);
      for (const ev of cEvents) {
        recorder.metrics.collisionEvents += 1;
        recorder.metrics.maxImpactMs = Math.max(recorder.metrics.maxImpactMs, Math.round(ev.impactSpeed * 10) / 10);
        if (ev.triggeredRagdoll) onImpactSound?.(0.32);
      }

      // Vehicle-to-character collisions for VX-01, Marcus GT, AND Warhawk
      for (const vi of resolveVehicleCharacterCollisions(vehicle, 1420, roster, vehicleDamage)) {
        recorder.metrics.collisionEvents += 1;
        recorder.metrics.maxImpactMs = Math.max(recorder.metrics.maxImpactMs, Math.round(vi.impactSpeed * 10) / 10);
        onImpactSound?.(Math.min(0.85, vi.impactSpeed / 16));
      }
      for (const vi of resolveVehicleCharacterCollisions(fleet.marcusCar as unknown as VehicleState, 1520, roster, fleet.marcusCar.damage)) {
        recorder.metrics.collisionEvents += 1;
        onImpactSound?.(Math.min(0.85, vi.impactSpeed / 16));
      }
      if (warhawk.speedAbs > 1.2) {
        for (const ch of roster) {
          if (ch.inVehicle) continue;
          const d = Math.hypot(ch.x - warhawk.x, ch.z - warhawk.z);
          if (d < 2.15) {
            const nx = (ch.x - warhawk.x) / (d || 1);
            const nz = (ch.z - warhawk.z) / (d || 1);
            triggerRagdoll(ch, nx * warhawk.speedAbs * 0.9, 2.8, nz * warhawk.speedAbs * 0.9, 0.95);
            onImpactSound?.(Math.min(0.9, warhawk.speedAbs / 12));
          }
        }
      }

      // Vehicle-to-Vehicle collision exchange (VX-01, Marcus GT, Warhawk)
      const collidePair = (
        a: { x: number; y: number; z: number; vx: number; vz: number; heading: number },
        b: { x: number; z: number; vx: number; vz: number; heading: number },
        minDist: number,
        dmgA: VehicleDamageState | null,
        dmgB: VehicleDamageState | null,
        label: string,
      ) => {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        if (dist < minDist) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;
          const closing = Math.max(0, (a.vx - b.vx) * nx + (a.vz - b.vz) * nz);
          if (closing > 1.8) {
            if (dmgA) applyVehicleZoneDamage(dmgA, a.heading, nx, nz, closing * 0.7);
            if (dmgB) applyVehicleZoneDamage(dmgB, b.heading, -nx, -nz, closing * 0.7);
            a.vx -= nx * closing * 0.52;
            a.vz -= nz * closing * 0.52;
            b.vx += nx * closing * 0.52;
            b.vz += nz * closing * 0.52;
            particles.spawn((a.x + b.x) * 0.5, a.y + 0.7, (a.z + b.z) * 0.5, 0, 2.8, 0, 0xfbbf24, 0.22, 0.32, 9, 0.1);
            pushLog(`${label} (${Math.round(closing)} m/s)`);
            onImpactSound?.(Math.min(0.9, closing / 14));
          }
        }
      };
      collidePair(vehicle, fleet.marcusCar, 3.4, vehicleDamage, fleet.marcusCar.damage, 'VX-01 / GT collision');
      collidePair(warhawk, vehicle, 3.6, null, vehicleDamage, 'Warhawk / VX-01 collision');
      collidePair(warhawk, fleet.marcusCar, 3.6, null, fleet.marcusCar.damage, 'Warhawk / GT collision');

      // Subtle bike-to-character stumble
      for (const bk of [fleet.camBike, fleet.marcusBike]) {
        if (bk.speedAbs < 1.5) continue;
        for (const ch of roster) {
          if (ch.inVehicle) continue;
          const bd = Math.hypot(ch.x - bk.x, ch.z - bk.z);
          if (bd < 1.15) {
            triggerStumble(ch, (ch.x - bk.x) || 1, (ch.z - bk.z) || 0, Math.min(0.9, bk.speedAbs / 12));
          }
        }
      }

      // Vehicle-to-material-panel destruction testing (incl. Warhawk spiked bumper!)
      resolvePanelHitsForVehicle(vehicle, 1.35, 'vx01-vehicle', vehicleDamage, onImpactSound);
      resolvePanelHitsForVehicle(fleet.marcusCar, 1.35, 'marcus-gt', fleet.marcusCar.damage, onImpactSound);
      resolvePanelHitsForVehicle(warhawk, 1.75, 'warhawk-ram', null, onImpactSound);
      resolvePanelHitsForVehicle(fleet.camBike, 0.9, 'bike-cam', null, onImpactSound);
      resolvePanelHitsForVehicle(fleet.marcusBike, 0.9, 'bike-marcus', null, onImpactSound);

      // Pooled surface particles & persistent damaged engine smoke
      emitSurfaceParticles(vehicle.x, vehicle.y, vehicle.z, vehicle.vx, vehicle.vz, vehicle.speedAbs, dt);
      emitSurfaceParticles(fleet.marcusCar.x, fleet.marcusCar.y, fleet.marcusCar.z, fleet.marcusCar.vx, fleet.marcusCar.vz, fleet.marcusCar.speedAbs, dt);
      emitSurfaceParticles(warhawk.x, warhawk.y, warhawk.z, warhawk.vx, warhawk.vz, warhawk.speedAbs, dt);
      emitSurfaceParticles(fleet.camBike.x, fleet.camBike.y, fleet.camBike.z, fleet.camBike.vx, fleet.camBike.vz, fleet.camBike.speedAbs, dt);
      emitSurfaceParticles(fleet.marcusBike.x, fleet.marcusBike.y, fleet.marcusBike.z, fleet.marcusBike.vx, fleet.marcusBike.vz, fleet.marcusBike.speedAbs, dt);

      // Pooled persistent tire track / skidmark decals driven by actual terrain & wheel slip!
      trackStampTimer += dt;
      if (trackStampTimer >= 0.085) {
        trackStampTimer = 0;
        if (warhawk.grounded && warhawk.speedAbs > 1.8) {
          const ch = Math.cos(warhawk.heading);
          const sh = Math.sin(warhawk.heading);
          for (const i of [2, 3]) {
            const c = WARHAWK_WHEEL_CORNERS[i];
            const wx = warhawk.x + c.localX * ch - c.localZ * sh;
            const wz = warhawk.z + c.localX * sh + c.localZ * ch;
            const tSample = sampleFacilityTerrain(wx, wz);
            trackDecals.stamp(wx, tSample.y, wz, warhawk.heading, 0.42, 0.85, tSample.surface, warhawk.slipRatio, tSample.slopeX, tSample.slopeZ);
          }
        }
        if (vehicle.speedAbs > 2.5) {
          const ch = Math.cos(vehicle.heading);
          const sh = Math.sin(vehicle.heading);
          for (const sz of [-0.9, 0.9]) {
            const wx = vehicle.x - 1.3 * ch - sz * sh;
            const wz = vehicle.z - 1.3 * sh + sz * ch;
            const tSample = sampleFacilityTerrain(wx, wz);
            trackDecals.stamp(wx, tSample.y, wz, vehicle.heading, 0.30, 0.8, tSample.surface, vehicle.slipRatio, tSample.slopeX, tSample.slopeZ);
          }
        }
        if (fleet.camBike.grounded && fleet.camBike.speedAbs > 2.0) {
          const tSample = sampleFacilityTerrain(fleet.camBike.x, fleet.camBike.z);
          trackDecals.stamp(fleet.camBike.x, tSample.y, fleet.camBike.z, fleet.camBike.heading, 0.16, 0.65, tSample.surface, 0.35, tSample.slopeX, tSample.slopeZ);
        }
      }

      smokeTimer += dt;
      if (smokeTimer > 0.14) {
        smokeTimer = 0;
        if (vehicleDamage.engine > 0.25) {
          const hx = vehicle.x + Math.cos(vehicle.heading) * 1.35;
          const hz = vehicle.z + Math.sin(vehicle.heading) * 1.35;
          particles.spawn(hx, vehicle.y + 0.95, hz, (Math.random() - 0.5) * 0.4, 1.5, (Math.random() - 0.5) * 0.4, vehicleDamage.engine > 0.65 ? 0x334155 : 0x94a3b8, 0.28, 0.9, -0.4, 1.6);
        }
        if (fleet.marcusCar.damage.engine > 0.25) {
          const hx = fleet.marcusCar.x + Math.cos(fleet.marcusCar.heading) * 1.35;
          const hz = fleet.marcusCar.z + Math.sin(fleet.marcusCar.heading) * 1.35;
          particles.spawn(hx, fleet.marcusCar.y + 0.95, hz, (Math.random() - 0.5) * 0.4, 1.5, (Math.random() - 0.5) * 0.4, fleet.marcusCar.damage.engine > 0.65 ? 0x334155 : 0x94a3b8, 0.28, 0.9, -0.4, 1.6);
        }
        if (warhawk.damagePct > 30) {
          const hx = warhawk.x + Math.cos(warhawk.heading) * 1.1;
          const hz = warhawk.z + Math.sin(warhawk.heading) * 1.1;
          particles.spawn(hx, warhawk.y + 1.25, hz, (Math.random() - 0.5) * 0.4, 1.6, (Math.random() - 0.5) * 0.4, warhawk.damagePct > 65 ? 0x1e293b : 0x94a3b8, 0.30, 0.95, -0.4, 1.6);
        }
      }

      // Facility props, doors, structural panels, debris, and particles
      const waterCurrentOn = interactions.switches.find((s) => s.kind === 'water_current')?.active ?? true;
      stepFacilityInteractions(interactions, dt, waterCurrentOn);
      stepStructuralPanels(panels, dt);
      const activeDebris = stepDebrisPool(debris, dt, (x, z) => sampleFacilityTerrain(x, z).y);
      brassCasings.update(dt, (x, z) => sampleFacilityTerrain(x, z).y);
      particles.update(dt);
      connectedWorld.update(lastCamX, lastCamZ, dt, lightingPreset);

      recorder.metrics.activeDebris = activeDebris;
      recorder.metrics.damagePct = activeVehicleId === 'warhawk' ? Math.round(warhawk.damagePct) : vehicleDamage.totalDamagePct;
      recorder.metrics.stabilityWarning = vehicleDamage.suspension > 0.65 || activeDebris > 105;

      // Contextual prompt covering all 6 independent fleet vehicles (incl. Kane's Interceptor SUV)
      const fleetCandidates: FleetPromptCandidate[] = [
        { id: 'warhawk', kind: 'warhawk', label: FLEET_SPAWNS.warhawk.label, x: warhawk.x, z: warhawk.z },
        { id: 'car-cam', kind: 'car', label: FLEET_SPAWNS['car-cam'].label, x: vehicle.x, z: vehicle.z },
        { id: 'bike-cam', kind: 'dirtbike', label: FLEET_SPAWNS['bike-cam'].label, x: fleet.camBike.x, z: fleet.camBike.z },
        { id: 'car-marcus', kind: 'car', label: FLEET_SPAWNS['car-marcus'].label, x: fleet.marcusCar.x, z: fleet.marcusCar.z },
        { id: 'bike-marcus', kind: 'dirtbike', label: FLEET_SPAWNS['bike-marcus'].label, x: fleet.marcusBike.x, z: fleet.marcusBike.z },
        { id: 'car-kane', kind: 'suv', label: FLEET_SPAWNS['car-kane'].label, x: kaneSuv.x, z: kaneSuv.z },
      ];
      nearestPrompt = findNearestInteraction(
        cam.x,
        cam.z,
        cam.carriedObjectId,
        vehicle.x,
        vehicle.z,
        activeVehicleId !== null,
        interactions,
        undefined,
        activeVehicleId ?? 'car-cam',
        fleetCandidates,
      );

      recordExperimentFrame(recorder, dt, roster, vehicle, vehicleDamage, panels);
    },

    updateVisuals: (elapsedTime, vehicle, vehicleRoot) => {
      lastElapsed = elapsedTime;

      // Attach persistent physical damage overlay lazily onto shared VX-01 chassis root
      if (vehicleRoot && attachedVehicleRoot !== vehicleRoot) {
        attachedVehicleRoot = vehicleRoot;
        vehicleRoot.add(vx01DamageOverlay.group);
      }
      vx01DamageOverlay.group.visible = true;
      vx01DamageOverlay.sync(vehicleDamage);

      // Sync Warhawk 3D armored dune buggy rig
      warhawkRig.sync(warhawk, lightingPreset);

      // Shimmer water basin waves
      const posAttr = waterGeo.attributes.position as THREE.BufferAttribute;
      const curOn = interactions.currentMultiplier > 0.1;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        posAttr.setZ(i, Math.sin(vx * 0.6 + elapsedTime * (curOn ? 3.2 : 1.0)) * 0.045 + Math.cos(vy * 0.8 + elapsedTime * 2.1) * 0.03);
      }
      posAttr.needsUpdate = true;

      for (const d of interactions.doors) {
        const mesh = doorMeshes.get(d.id);
        if (mesh) {
          const sy = Math.max(0.06, 1 - d.openProgress * 0.92);
          mesh.scale.y = sy;
          mesh.position.y = 4.4 - (4.4 * sy) * 0.5;
        }
      }
      for (const sw of interactions.switches) {
        const orb = switchMeshes.get(sw.id);
        if (orb && orb.material instanceof THREE.MeshStandardMaterial) {
          const hex = sw.active ? 0x22c55e : 0xf59e0b;
          orb.material.color.setHex(hex);
          orb.material.emissive.setHex(hex);
        }
      }
      for (const p of interactions.props) {
        const mesh = propMeshes.get(p.id);
        if (mesh) mesh.position.set(p.x, p.y, p.z);
      }

      for (const p of panels) {
        const mesh = panelMeshes.get(p.id);
        if (!mesh) continue;
        mesh.visible = !p.broken;
        if (!p.broken) {
          mesh.position.set(p.x, p.y, p.z);
          mesh.rotation.set(0, 0, p.tiltAngle * p.tiltAxisZ);
          mesh.scale.set(1, Math.max(0.75, 1 - p.deformation * 0.18), 1 + p.deformation * 0.25);
        }
      }

      let idx = 0;
      for (let i = 0; i < debris.length; i++) {
        const d = debris[i];
        if (!d.active) {
          dummy.position.set(0, -40, 0);
          dummy.scale.set(0.01, 0.01, 0.01);
        } else {
          dummy.position.set(d.x, d.y, d.z);
          dummy.rotation.set(d.rx, d.ry, d.rz);
          dummy.scale.set(d.scale, d.scale * 0.72, d.scale * 0.9);
          tmpColor.setHex(MATTER_SPECS[d.material].color);
          debrisMesh.setColorAt(idx, tmpColor);
        }
        dummy.updateMatrix();
        debrisMesh.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
      debrisMesh.instanceMatrix.needsUpdate = true;
      if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;

      // Sync both Dirt Bike rigs (including wheelie lift angle!)
      const syncBikeRig = (rig: ReturnType<typeof createDirtBikeRig>, bk: DirtBikeState) => {
        rig.root.position.set(bk.x, bk.y, bk.z);
        rig.root.rotation.set(0, -bk.heading, 0);
        rig.body.position.y = -(bk.frontSuspension + bk.rearSuspension) * 0.08;
        rig.body.rotation.set(bk.leanAngle, 0, bk.pitch + bk.wheelieAngle);
        rig.forkPivot.rotation.set(0, -bk.steerAngle, 0);
        rig.frontWheel.rotation.z = -bk.wheelSpin;
        rig.rearWheel.rotation.z = -bk.wheelSpin;
        if (rig.brakeLight.material instanceof THREE.MeshStandardMaterial) {
          rig.brakeLight.material.emissiveIntensity = bk.braking ? 3.2 : 0.7;
        }
      };
      syncBikeRig(camBikeRig, fleet.camBike);
      syncBikeRig(marcusBikeRig, fleet.marcusBike);

      // Sync Marcus's GT crimson coupe + persistent damage overlay
      const mc = fleet.marcusCar;
      marcusCarRig.root.position.set(mc.x, mc.y, mc.z);
      marcusCarRig.root.rotation.set(0, -mc.heading, 0);
      marcusCarRig.body.rotation.set(mc.roll + mc.damage.steeringPullBias * 0.16, 0, mc.pitch);
      marcusCarRig.damageOverlay.sync(mc.damage);
      if (marcusCarRig.brakeLights.material instanceof THREE.MeshStandardMaterial) {
        marcusCarRig.brakeLights.material.emissiveIntensity = mc.braking ? 3.2 : 0.8;
      }
      // Warhawk-grade 2-node wheel pivot sync (steerPivot Y -> spinPivot Z -> tireMesh)
      for (let i = 0; i < marcusCarRig.wheelPivots.length; i++) {
        const wp = marcusCarRig.wheelPivots[i];
        wp.steerPivot.rotation.y = i < 2 ? -mc.steerAngle : 0;
        wp.spinPivot.rotation.z = -mc.wheelSpin;
      }

      // Sync Kane's armored Interceptor SUV + Kane bodyguard character rig
      kaneSuvRig.root.position.set(kaneSuv.x, kaneSuv.y, kaneSuv.z);
      kaneSuvRig.root.rotation.set(0, -kaneSuv.heading, 0);
      kaneSuvRig.body.rotation.set(kaneSuv.roll, 0, kaneSuv.pitch);
      if (kaneSuvRig.brakeLights.material instanceof THREE.MeshStandardMaterial) {
        kaneSuvRig.brakeLights.material.emissiveIntensity = kaneSuv.braking ? 3.2 : 0.85;
      }
      if (kaneSuvRig.lightBar.material instanceof THREE.MeshStandardMaterial) {
        const alertMode = bodyguardRt.aiState === 'ThreatDetected' || bodyguardRt.aiState === 'ProtectPlayer';
        kaneSuvRig.lightBar.material.emissive.setHex(alertMode ? 0xef4444 : 0x0ea5e9);
        kaneSuvRig.lightBar.material.emissiveIntensity = alertMode ? 2.4 : lightingPreset === 'night' ? 1.8 : 1.0;
      }
      for (let i = 0; i < kaneSuvRig.wheelPivots.length; i++) {
        const wp = kaneSuvRig.wheelPivots[i];
        wp.steerPivot.rotation.y = i < 2 ? -kaneSuv.steerAngle : 0;
        wp.spinPivot.rotation.z = -kaneSuv.wheelSpin;
      }
      const kaneAnchor = bodyguardRt.inSuv ? getSuvSeatWorld(kaneSuv, 'driver') : null;
      if (inspectionTarget === 'npc-bodyguard' && inspectionPose !== 'idle' && !bodyguardRt.inSuv) {
        const previewKane = { ...kane, speed: inspectionPose === 'run' ? 6.2 : 2.3, posture: (inspectionPose === 'run' ? 'run' : 'walk') as CharacterState['posture'] };
        kaneRig.update(previewKane, elapsedTime, null);
      } else {
        kaneRig.update(kane, elapsedTime, kaneAnchor);
      }

      // Sync Cam + all 4 NPC rigs with REAL seat anchors (never hiding riders!)
      const activeMode = getActiveCameraMode();
      for (const ch of roster) {
        const rig = charRigs.get(ch.id);
        if (!rig) continue;
        if (ch.role === 'player') {
          rig.setFirstPerson(activeVehicleId ? (activeMode === 'cockpit' || activeMode === 'gunner') : cameraFirstPerson);
        }
        const seatKind =
          ch.inVehicle && ch.occupiedVehicleId === 'warhawk' && ch.role === 'player' && inWarhawkGunnerSeat
            ? 'gunner'
            : ch.vehicleSeat === 'passenger'
              ? 'passenger'
              : 'driver';
        const seatAnchor =
          ch.inVehicle && ch.occupiedVehicleId
            ? getFleetAnchor(ch.occupiedVehicleId as FleetVehicleId, seatKind, vehicle)
            : null;
        rig.update(ch, elapsedTime, seatAnchor);
      }

      if (vehicleRoot && vehicleDamage.totalDamagePct > 2) {
        vehicleRoot.rotation.z += Math.sin(vehicleDamage.steeringPullBias * 6) * 0.025 * vehicleDamage.suspension;
      }
      const vt = sampleFacilityTerrain(vehicle.x, vehicle.z);
      if (vt.inWater && vehicle.speedAbs > 1.0) {
        vehicle.vx *= 0.992;
        vehicle.vz *= 0.992;
      }
    },

    updateCamera: (camera, dt, vehicle, camDistanceScale) => {
      const cam = getCam();
      const k = 1 - Math.exp(-9.5 * Math.min(0.05, dt));

      // Non-destructive HQ Vehicle/Character Inspection or VX-01 Transformation Showcase orbit camera
      if (transformShowcaseActive || inspectionTarget) {
        const autoSpin = dt * (transformShowcaseActive ? 0.55 : 0.35);
        inspectionYaw = wrapAngle(inspectionYaw + autoSpin + vehicleLookYaw * 0.08);
        vehicleLookYaw *= 0.85;
        let tx = vehicle.x;
        let ty = vehicle.y;
        let tz = vehicle.z;
        let orbitDist = 6.2;
        if (!transformShowcaseActive && inspectionTarget) {
          if (inspectionTarget in FLEET_SPAWNS) {
            const vc = getVehicleCenter(inspectionTarget as FleetVehicleId, vehicle);
            tx = vc.x; ty = vc.y; tz = vc.z;
            orbitDist = vc.kind === 'dirtbike' ? 3.8 : vc.kind === 'warhawk' || vc.kind === 'suv' ? 7.2 : 6.0;
          } else {
            const ch = inspectionTarget === 'npc-bodyguard' ? kane : roster.find((r) => r.id === inspectionTarget);
            if (ch) {
              tx = ch.x; ty = ch.y; tz = ch.z;
              orbitDist = 3.1;
            }
          }
        }
        const orb = computeInspectionOrbitCamera(tx, ty, tz, inspectionYaw, inspectionPitch + vehicleLookPitch * 0.5, orbitDist);
        camera.position.lerp(new THREE.Vector3(orb.camX, orb.camY, orb.camZ), k);
        camera.lookAt(tx, orb.lookY, tz);
        lastCamX = orb.camX;
        lastCamZ = orb.camZ;
        if (Math.abs(camera.fov - 46) > 0.25) {
          camera.fov += (46 - camera.fov) * k;
          camera.updateProjectionMatrix();
        }
        return;
      }

      if (recorder.replaying && recorder.replayCamera !== 'follow') {
        const angle = recorder.replayCamera;
        const tgt = new THREE.Vector3(vehicle.x, vehicle.y + 1.0, vehicle.z);
        const pos = new THREE.Vector3();
        if (angle === 'overhead') pos.set(vehicle.x, vehicle.y + 22, vehicle.z + 8);
        else if (angle === 'side') pos.set(vehicle.x - Math.sin(vehicle.heading) * 11, vehicle.y + 2.8, vehicle.z + Math.cos(vehicle.heading) * 11);
        else if (angle === 'front') pos.set(vehicle.x + Math.cos(vehicle.heading) * 9, vehicle.y + 2.2, vehicle.z + Math.sin(vehicle.heading) * 9);
        else if (angle === 'firstperson') pos.set(cam.x, cam.y + 1.55, cam.z);
        else pos.set(vehicle.x + 14, vehicle.y + 7, vehicle.z + 14);
        camera.position.lerp(pos, k);
        camera.lookAt(tgt);
        return;
      }

      // Unified Vehicle Camera System (Chase / Hood / Cockpit / Warhawk Gunner)
      if (activeVehicleId) {
        const mode = getActiveCameraMode();
        if (activeVehicleId === 'warhawk') {
          const ct = getWarhawkCameraTransform(warhawk, mode);
          if (mode === 'chase') {
            const dx = ct.posX - warhawk.x;
            const dz = ct.posZ - warhawk.z;
            const baseDist = Math.hypot(dx, dz) * camDistanceScale;
            const orbitYaw = warhawk.heading + Math.PI + vehicleLookYaw;
            const ox = warhawk.x + Math.cos(orbitYaw) * baseDist;
            const oz = warhawk.z + Math.sin(orbitYaw) * baseDist;
            camera.position.lerp(new THREE.Vector3(ox, ct.posY + vehicleLookPitch * 2.0, oz), k);
            lastCamX = ox;
            lastCamZ = oz;
          } else {
            camera.position.lerp(new THREE.Vector3(ct.posX, ct.posY, ct.posZ), mode === 'gunner' ? 0.55 : 0.42);
            lastCamX = ct.posX;
            lastCamZ = ct.posZ;
          }
          camera.lookAt(ct.lookX, ct.lookY, ct.lookZ);
          if (Math.abs(camera.fov - ct.fov) > 0.3) {
            camera.fov += (ct.fov - camera.fov) * k;
            camera.updateProjectionMatrix();
          }
          return;
        }

        const vc = getVehicleCenter(activeVehicleId, vehicle);
        const cls: SharedVehicleClass =
          vc.kind === 'dirtbike' ? 'dirtbike' : vc.kind === 'suv' ? 'suv' : 'car';
        const spd =
          activeVehicleId === 'car-cam'
            ? vehicle.speedAbs
            : activeVehicleId === 'car-marcus'
              ? fleet.marcusCar.speedAbs
              : activeVehicleId === 'car-kane'
                ? kaneSuv.speedAbs
                : activeVehicleId === 'bike-cam'
                  ? fleet.camBike.speedAbs
                  : fleet.marcusBike.speedAbs;
        const ct = computeUniversalVehicleCamera(cls, mode, {
          x: vc.x,
          y: vc.y,
          z: vc.z,
          heading: vc.heading + (mode === 'chase' ? vehicleLookYaw : 0),
          pitch: vc.pitch,
          roll: vc.roll,
          speedAbs: spd,
        });
        if (mode === 'chase') {
          const dx = (ct.x - vc.x) * camDistanceScale;
          const dz = (ct.z - vc.z) * camDistanceScale;
          camera.position.lerp(new THREE.Vector3(vc.x + dx, ct.y + vehicleLookPitch * 2.2, vc.z + dz), k);
          lastCamX = vc.x + dx;
          lastCamZ = vc.z + dz;
        } else {
          camera.position.lerp(new THREE.Vector3(ct.x, ct.y, ct.z), 0.55);
          lastCamX = ct.x;
          lastCamZ = ct.z;
        }
        camera.lookAt(ct.lookX, ct.lookY - (mode === 'chase' ? vehicleLookPitch * 3.0 : vehicleLookPitch * 9.0), ct.lookZ);
        if (Math.abs(camera.fov - ct.fov) > 0.3) {
          camera.fov += (ct.fov - camera.fov) * k;
          camera.updateProjectionMatrix();
        }
        return;
      }

      const cosY = Math.cos(cam.yaw);
      const sinY = Math.sin(cam.yaw);
      const targetFov = cam.aiming && cam.weaponEquipped ? 48 : 65;
      if (Math.abs(camera.fov - targetFov) > 0.2) {
        camera.fov += (targetFov - camera.fov) * k;
        camera.updateProjectionMatrix();
      }
      if (cameraFirstPerson) {
        const eyeH = cam.isRagdoll ? 0.55 : 1.66 - cam.crouchLevel * 0.62;
        camera.position.set(cam.x + cosY * 0.14, cam.y + eyeH, cam.z + sinY * 0.14);
        camera.lookAt(cam.x + cosY * 18, cam.y + eyeH - cam.pitch * 6, cam.z + sinY * 18);
        lastCamX = cam.x;
        lastCamZ = cam.z;
      } else {
        const armed = cam.weaponEquipped && !cam.isRagdoll;
        const dist = (armed ? (cam.aiming ? 2.8 : 4.2) : 5.4) * camDistanceScale;
        const height = (armed ? (cam.aiming ? 1.82 : 2.15) : 2.75) - cam.crouchLevel * 0.45;
        const shoulderSide = armed ? (cam.aiming ? 0.72 : 0.66) : 0;
        const rightX = -sinY * shoulderSide;
        const rightZ = cosY * shoulderSide;
        const desiredX = Math.max(CONNECTED_WORLD_BOUNDS.minX + 1.5, Math.min(CONNECTED_WORLD_BOUNDS.maxX - 1.5, cam.x - cosY * dist + rightX));
        const desiredZ = Math.max(CONNECTED_WORLD_BOUNDS.minZ + 1.5, Math.min(CONNECTED_WORLD_BOUNDS.maxZ - 1.5, cam.z - sinY * dist + rightZ));
        camera.position.lerp(new THREE.Vector3(desiredX, cam.y + height, desiredZ), k);
        lastCamX = desiredX;
        lastCamZ = desiredZ;
        camera.lookAt(
          cam.x + cosY * (armed ? 10 : 3.2) + rightX * (armed ? 1.05 : 0),
          cam.y + (armed ? 1.48 : 1.25) - cam.crouchLevel * 0.35 - cam.pitch * (armed ? 6.5 : 4),
          cam.z + sinY * (armed ? 10 : 3.2) + rightZ * (armed ? 1.05 : 0),
        );
      }

      for (const ch of roster) {
        const rig = charRigs.get(ch.id);
        if (rig?.nameSprite) {
          const distToCam = camera.position.distanceTo(rig.root.position);
          const sm = rig.nameSprite.material as THREE.SpriteMaterial;
          sm.opacity = distToCam < 2.2 ? 0 : Math.min(0.88, (distToCam - 2.2) / 2.0);
        }
      }
    },

    tryInteract: (vehicle) => {
      const cam = getCam();
      if (activeVehicleId) {
        const exitedId = activeVehicleId;
        const vc = getVehicleCenter(exitedId, vehicle);
        if (exitedId === 'warhawk') {
          warhawk.seats.driver = null;
          warhawk.seats.gunner = null;
          inWarhawkGunnerSeat = false;
          turretFiringHeld = false;
        }
        controllerReg.release(exitedId);
        if (exitedId === 'bike-cam') { fleet.camBike.parked = true; fleet.camBike.controller = 'none'; }
        if (exitedId === 'bike-marcus') { fleet.marcusBike.parked = true; fleet.marcusBike.controller = 'none'; }
        if (exitedId === 'car-marcus') { fleet.marcusCar.parked = true; fleet.marcusCar.controller = 'none'; }
        if (exitedId === 'car-kane') { kaneSuv.parked = true; kaneSuv.controller = 'none'; }
        bikePendingShift = 0;
        bikeRiderWeight = 0;
        eventBus.publish({ type: 'vehicle_state', participantA: exitedId, detail: 'Cam exited', time: simClock.simTime }, 0.05);
        activeVehicleId = null;
        cam.inVehicle = false;
        cam.occupiedVehicleId = null;
        cam.vehicleSeat = 'none';
        vehicleLookYaw = 0;
        vehicleLookPitch = 0;
        weaponFiringHeld = false;
        cam.x = vc.x - Math.sin(vc.heading) * (vc.kind === 'dirtbike' ? 1.45 : 2.35);
        cam.z = vc.z + Math.cos(vc.heading) * (vc.kind === 'dirtbike' ? 1.45 : 2.35);
        cam.y = sampleFacilityTerrain(cam.x, cam.z).y;
        cam.yaw = vc.heading;
        pushLog(`Cam exited ${FLEET_SPAWNS[exitedId].label}`);
        return `Exited ${FLEET_SPAWNS[exitedId].label}`;
      }
      if (cam.carriedObjectId) {
        const prop = interactions.props.find((p) => p.id === cam.carriedObjectId);
        if (prop) {
          prop.heldByCharId = null;
          prop.vx = Math.cos(cam.yaw) * 3.8;
          prop.vz = Math.sin(cam.yaw) * 3.8;
          prop.vy = 1.6;
        }
        cam.carriedObjectId = null;
        return 'Dropped object';
      }
      if (!nearestPrompt) return null;
      if (nearestPrompt.kind === 'vehicle' || (nearestPrompt.kind as string) === 'suv') {
        const targetId = (nearestPrompt.id === 'vx01' ? 'car-cam' : nearestPrompt.id === 'bike-player' ? 'bike-cam' : nearestPrompt.id) as FleetVehicleId;
        weaponFiringHeld = false;
        cam.aiming = false;
        vehicleLookYaw = 0;
        vehicleLookPitch = 0;
        bikePendingShift = 0;
        bikeRiderWeight = 0;
        if (targetId === 'warhawk') {
          warhawk.seats.driver = cam.id;
          warhawk.seats.gunner = null;
          inWarhawkGunnerSeat = false;
        }
        // Eject Marcus politely if Cam takes his car/bike
        const marcus = getMarcus();
        if (marcus && marcus.occupiedVehicleId === targetId) {
          const vc = getVehicleCenter(targetId, vehicle);
          marcus.inVehicle = false;
          marcus.occupiedVehicleId = null;
          marcus.vehicleSeat = 'none';
          marcus.x = vc.x + Math.sin(vc.heading) * 2.2;
          marcus.z = vc.z - Math.cos(vc.heading) * 2.2;
          marcus.y = sampleFacilityTerrain(marcus.x, marcus.z).y;
        }
        controllerReg.assign(targetId, 'player', cam.id);
        eventBus.publish({ type: 'vehicle_state', participantA: targetId, detail: 'Cam entered', time: simClock.simTime }, 0.05);
        activeVehicleId = targetId;
        pushLog(`Cam entered ${FLEET_SPAWNS[targetId].label}`);
        return `${FLEET_SPAWNS[targetId].kind === 'dirtbike' ? 'Riding' : 'Driving'} ${FLEET_SPAWNS[targetId].label}`;
      }
      if (nearestPrompt.kind === 'door') {
        const d = interactions.doors.find((x) => x.id === nearestPrompt!.id);
        if (d) {
          d.isOpen = !d.isOpen;
          return `${d.label} ${d.isOpen ? 'Opening' : 'Closing'}`;
        }
      }
      if (nearestPrompt.kind === 'switch') {
        const sw = interactions.switches.find((x) => x.id === nearestPrompt!.id);
        if (sw) {
          sw.active = !sw.active;
          if (sw.kind === 'reset_walls') {
            resetWalls();
            sw.active = false;
            return 'Material Walls Reset';
          }
          return `${sw.label}: ${sw.active ? 'ON' : 'OFF'}`;
        }
      }
      if (nearestPrompt.kind === 'prop') {
        const prop = interactions.props.find((x) => x.id === nearestPrompt!.id);
        if (prop) {
          prop.heldByCharId = cam.id;
          cam.carriedObjectId = prop.id;
          return `Carrying ${prop.label}`;
        }
      }
      return null;
    },

    toggleCameraView: () => {
      if (!activeVehicleId) {
        cameraFirstPerson = !cameraFirstPerson;
        return;
      }
      const kind = FLEET_SPAWNS[activeVehicleId].kind;
      const cur = getActiveCameraMode();
      const next = cycleVehicleCameraMode(cur, kind, inWarhawkGunnerSeat);
      cameraModeByVehicle.set(activeVehicleId, next);
      cameraFirstPerson = next === 'cockpit';
      if (activeVehicleId === 'warhawk') {
        inWarhawkGunnerSeat = next === 'gunner';
        warhawk.seats.driver = inWarhawkGunnerSeat ? null : getCam().id;
        warhawk.seats.gunner = inWarhawkGunnerSeat ? getCam().id : null;
        if (!inWarhawkGunnerSeat) turretFiringHeld = false;
      }
    },

    toggleWarhawkGunner: () => {
      if (activeVehicleId !== 'warhawk') return false;
      inWarhawkGunnerSeat = !inWarhawkGunnerSeat;
      if (inWarhawkGunnerSeat) {
        warhawk.seats.driver = null;
        warhawk.seats.gunner = getCam().id;
        cameraModeByVehicle.set('warhawk', 'gunner');
        pushLog('Switched to Warhawk Turret Gunner');
      } else {
        warhawk.seats.gunner = null;
        warhawk.seats.driver = getCam().id;
        turretFiringHeld = false;
        cameraModeByVehicle.set('warhawk', 'chase');
        pushLog('Switched to Warhawk Driver');
      }
      return inWarhawkGunnerSeat;
    },

    setTurretFiring: (held) => {
      turretFiringHeld = held;
    },

    reloadWarhawkTurret: () => {
      turretReloadPending = true;
    },

    setBikeRiderWeight: (value) => {
      bikeRiderWeight = Math.max(-1, Math.min(1, value));
    },

    shiftBikeGear: (dir) => {
      bikePendingShift = dir;
    },

    toggleBikeManualMode: () => {
      const next = !fleet.camBike.manualMode;
      fleet.camBike.manualMode = next;
      fleet.marcusBike.manualMode = next;
      pushLog(`Dirt Bike shifting: ${next ? 'MANUAL' : 'AUTO'}`);
      return next;
    },

    setLightingPreset: applyLightingPreset,

    setTuning: (partial) => {
      tuning = { ...tuning, ...partial };
      pushLog('Vehicle tuning updated');
    },

    resetTuning: () => {
      tuning = { ...DEFAULT_LAB_TUNING };
      pushLog('Tuning reset to defaults');
    },

    toggleTelemetry: () => {
      showTelemetry = !showTelemetry;
      return showTelemetry;
    },

    resetWarhawk,

    lookCamera: (yawDelta, pitchDelta) => {
      if (activeVehicleId === 'warhawk' && (inWarhawkGunnerSeat || getActiveCameraMode() === 'gunner')) {
        warhawk.turretYaw += yawDelta;
        warhawk.turretPitch = Math.max(-0.22, Math.min(0.58, warhawk.turretPitch - pitchDelta));
        return;
      }
      if (activeVehicleId) {
        vehicleLookYaw = wrapAngle(vehicleLookYaw + yawDelta);
        vehicleLookPitch = Math.max(-0.55, Math.min(0.55, vehicleLookPitch + pitchDelta));
        return;
      }
      applyCharacterLook(getCam(), yawDelta, pitchDelta);
    },

    togglePosture: (mode) => {
      const cam = getCam();
      if (cam.inVehicle || cam.isRagdoll) return;
      if (mode === 'crouch') cam.posture = cam.posture === 'crouch' || cam.posture === 'kneel' ? 'idle' : 'kneel';
      else cam.posture = cam.posture === 'prone' || cam.posture === 'crawl' ? 'idle' : 'prone';
    },

    toggleWeapon: () => {
      const equipped = toggleCharacterWeapon(getCam());
      if (!equipped) weaponFiringHeld = false;
      return equipped;
    },

    setWeaponAiming: (active) => {
      const cam = getCam();
      if (!cam.weaponEquipped || cam.inVehicle) {
        cam.aiming = false;
        return;
      }
      cam.aiming = active;
    },

    setWeaponFiring: (active) => { weaponFiringHeld = active; },
    reloadWeapon: () => triggerCharacterReload(getCam()),

    toggleCompanionCommand: () => {
      const elena = getElena();
      if (!elena) return 'follow';
      elena.companionCommand = elena.companionCommand === 'follow' ? 'wait' : 'follow';
      pushLog(`Elena set to ${elena.companionCommand.toUpperCase()}`);
      return elena.companionCommand;
    },

    resetWalls,
    resetVehicles,
    resetNpcs,
    resetProps,

    resetExperiment: (vehicle) => {
      const fresh = createInitialRoster();
      roster.splice(0, roster.length, ...fresh);
      resetWalls();
      resetProps();
      resetVehicles(vehicle);
      resetExperimentRecorder(recorder);
      resetFixedStepClock(simClock);
      controllerReg.releaseAll();
      eventBus.clear();
      crashHistory.clear();
      bikePendingShift = 0;
      bikeRiderWeight = 0;
      activeVehicleId = null;
      inWarhawkGunnerSeat = false;
      turretFiringHeld = false;
      vehicleLookYaw = 0;
      vehicleLookPitch = 0;
      weaponFiringHeld = false;
      marcusModeTimer = 0;
      experimentLog.length = 0;
      experimentLog.push('Full Reality Lab reset');
    },

    detachOverlays: () => {
      vx01DamageOverlay.group.visible = false;
    },

    getSnapshot: (vehicle): RealityLabSnapshot => {
      const cam = getCam();
      const elena = getElena();
      const activePos = activeVehicleId ? getVehicleCenter(activeVehicleId, vehicle) : { x: cam.x, z: cam.z };
      const terr = sampleFacilityTerrain(activePos.x, activePos.z);
      const region = getRegionAt(activePos.x, activePos.z);
      const endT = recorder.frames.length > 0 ? recorder.frames[recorder.frames.length - 1].t : 0;
      const activeBike = activeVehicleId === 'bike-marcus' ? fleet.marcusBike : fleet.camBike;
      const activeMode = getActiveCameraMode();
      const occupantOf = (id: FleetVehicleId) => {
        if (kane.occupiedVehicleId === id && kane.inVehicle) return kane.name;
        const found = roster.find((r) => r.occupiedVehicleId === id && r.inVehicle);
        return found ? found.name : null;
      };
      const charNameById = (id: string | null) => (id ? roster.find((r) => r.id === id)?.name ?? id : null);
      const suspAvg =
        (warhawk.wheelCompression[0] + warhawk.wheelCompression[1] + warhawk.wheelCompression[2] + warhawk.wheelCompression[3]) * 25;

      const fleetSummary: FleetSummaryItem[] = [
        { id: 'warhawk', label: FLEET_SPAWNS.warhawk.label, owner: 'cam', kind: 'warhawk', damagePct: Math.round(warhawk.damagePct), occupiedBy: occupantOf('warhawk') },
        { id: 'car-cam', label: FLEET_SPAWNS['car-cam'].label, owner: 'cam', kind: 'car', damagePct: vehicleDamage.totalDamagePct, occupiedBy: occupantOf('car-cam') },
        { id: 'bike-cam', label: FLEET_SPAWNS['bike-cam'].label, owner: 'cam', kind: 'dirtbike', damagePct: 0, occupiedBy: occupantOf('bike-cam') },
        { id: 'car-marcus', label: FLEET_SPAWNS['car-marcus'].label, owner: 'marcus', kind: 'car', damagePct: fleet.marcusCar.damage.totalDamagePct, occupiedBy: occupantOf('car-marcus') },
        { id: 'bike-marcus', label: FLEET_SPAWNS['bike-marcus'].label, owner: 'marcus', kind: 'dirtbike', damagePct: 0, occupiedBy: occupantOf('bike-marcus') },
        { id: 'car-kane', label: FLEET_SPAWNS['car-kane'].label, owner: 'kane', kind: 'suv', damagePct: kaneSuv.damage.totalDamagePct, occupiedBy: occupantOf('car-kane') },
      ];

      return {
        controllingVehicle: activeVehicleId !== null,
        controllingVehicleKind: getVehicleKind(),
        activeVehicleId,
        activeVehicleLabel: activeVehicleId ? FLEET_SPAWNS[activeVehicleId].label : null,
        cameraFirstPerson: activeVehicleId ? activeMode === 'cockpit' : cameraFirstPerson,
        cameraMode: activeMode,
        cameraModeLabel: getCameraModeLabel(activeMode),
        lightingPreset,
        tuning: { ...tuning },
        showTelemetry,
        regionId: region.id,
        regionName: region.name,
        regionTagline: region.tagline,
        streamSummary: connectedWorld.getStreamSummary(),
        bodyguardState: bodyguardRt.aiState,
        bodyguardStatus: kane.statusText,
        bikeGear: activeBike.gear,
        bikeRpm: Math.round(activeBike.rpm),
        bikeManualMode: activeBike.manualMode,
        warhawk: {
          speedKmh: Math.round(warhawk.speedAbs * 3.6),
          rpm: Math.round(warhawk.rpm),
          gear: warhawk.gear,
          boostBar: Number(warhawk.boostBar.toFixed(2)),
          slipPct: Math.round(warhawk.slipRatio * 100),
          suspAvgPct: Math.round(suspAvg),
          rollDeg: Math.round((warhawk.roll * 180) / Math.PI),
          pitchDeg: Math.round((warhawk.pitch * 180) / Math.PI),
          peakImpactG: Number(warhawk.peakImpactG.toFixed(1)),
          damagePct: Math.round(warhawk.damagePct),
          turretAmmo: warhawk.turretAmmo,
          turretReloading: warhawk.turretReloadTimer > 0,
          turretSpinUp: Number(warhawk.turretSpinUp.toFixed(2)),
          turretBarrelHeat: Number(warhawk.turretBarrelHeat.toFixed(2)),
          inGunnerSeat: inWarhawkGunnerSeat,
          passengerDoorOpen: warhawk.passengerDoorAngle > 0.2,
          crew: {
            driver: charNameById(warhawk.seats.driver),
            passenger: charNameById(warhawk.seats.passenger),
            gunner: charNameById(warhawk.seats.gunner),
          },
        },
        posture: cam.posture,
        surfaceLabel: activeVehicleId === 'warhawk' ? warhawk.surfaceLabel : terr.spec.label,
        inWater: activeVehicleId === 'warhawk' ? warhawk.inWater : terr.inWater,
        interactionLabel: nearestPrompt?.label ?? null,
        interactionKind: nearestPrompt?.kind ?? null,
        interactionTargetId: nearestPrompt?.id ?? null,
        weaponEquipped: cam.weaponEquipped,
        aiming: cam.aiming,
        ammo: cam.ammo,
        reloading: cam.reloadTimer > 0,
        bikeSpeedKmh: Math.round(activeBike.speedAbs * 3.6),
        bikeLeanDeg: Math.round((activeBike.leanAngle * 180) / Math.PI),
        bikeFallen: activeBike.fallen,
        activeNpcs: roster.slice(1).map((n) => ({
          id: n.id,
          name: n.name,
          role: n.role,
          posture: n.posture,
          status: n.statusText,
        })),
        fleetSummary,
        elenaStatus: elena?.statusText ?? 'Offline',
        elenaCommand: elena?.companionCommand ?? 'follow',
        experimentLog: [...experimentLog],
        vehicleDamagePct: vehicleDamage.totalDamagePct,
        marcusCarDamagePct: fleet.marcusCar.damage.totalDamagePct,
        paused: recorder.paused,
        replaying: recorder.replaying,
        speedScale: recorder.speedScale,
        replayCamera: recorder.replayCamera,
        replayFrames: recorder.frames.length,
        replayProgress: endT > 0 ? Math.min(1, recorder.replayTime / endT) : 0,
        showDiagnostics: recorder.showDiagnostics,
        metrics: { ...recorder.metrics },
        diagnostics: {
          simTime: Number(simClock.simTime.toFixed(1)),
          timeScale: Number(simClock.timeScale.toFixed(2)),
          substepsLastTick: simClock.substepsLastTick,
          physicsStepMs: simClock.physicsStepMs,
          totalEvents: eventBus.getTotalCount(),
          recentEventLabels: eventBus.getRecent(5).map((ev) =>
            ev.type === 'impact'
              ? `IMPACT ${ev.participantA}→${ev.participantB} ${Math.round(ev.energyJoules / 1000)}kJ`
              : `${ev.type.toUpperCase()} ${ev.participantA}: ${ev.detail}`,
          ),
          vehicleRows: [
            { id: 'warhawk', label: 'Warhawk', owner: controllerReg.get('warhawk').owner, parked: controllerReg.get('warhawk').parked, speedKmh: Math.round(warhawk.speedAbs * 3.6), wheelSpinRad: Number(warhawk.wheelSpin.toFixed(1)), wheelRadiusM: 0.5 },
            { id: 'car-cam', label: "Cam's VX-01", owner: controllerReg.get('car-cam').owner, parked: controllerReg.get('car-cam').parked, speedKmh: Math.round(vehicle.speedAbs * 3.6), wheelSpinRad: 0, wheelRadiusM: 0.34 },
            { id: 'bike-cam', label: "Cam's Bike", owner: controllerReg.get('bike-cam').owner, parked: fleet.camBike.parked, speedKmh: Math.round(fleet.camBike.speedAbs * 3.6), wheelSpinRad: Number(fleet.camBike.wheelSpin.toFixed(1)), wheelRadiusM: 0.33 },
            { id: 'car-marcus', label: "Marcus's GT", owner: controllerReg.get('car-marcus').owner, parked: fleet.marcusCar.parked, speedKmh: Math.round(fleet.marcusCar.speedAbs * 3.6), wheelSpinRad: Number(fleet.marcusCar.wheelSpin.toFixed(1)), wheelRadiusM: fleet.marcusCar.wheelRadius },
            { id: 'bike-marcus', label: "Marcus's Bike", owner: controllerReg.get('bike-marcus').owner, parked: fleet.marcusBike.parked, speedKmh: Math.round(fleet.marcusBike.speedAbs * 3.6), wheelSpinRad: Number(fleet.marcusBike.wheelSpin.toFixed(1)), wheelRadiusM: 0.33 },
            { id: 'car-kane', label: "Kane's SUV", owner: controllerReg.get('car-kane').owner, parked: kaneSuv.parked, speedKmh: Math.round(kaneSuv.speedAbs * 3.6), wheelSpinRad: Number(kaneSuv.wheelSpin.toFixed(1)), wheelRadiusM: kaneSuv.wheelRadius },
          ],
          crashHistory: crashHistory.list(5),
        },
        track: (() => {
          const pPos = activeVehicleId ? getVehicleCenter(activeVehicleId, vehicle) : { x: cam.x, z: cam.z };
          const pm = projectToRouteMap(pPos.x, pPos.z);
          const targetLabel = inspectionTarget
            ? inspectionTarget in FLEET_SPAWNS
              ? FLEET_SPAWNS[inspectionTarget as FleetVehicleId].label
              : inspectionTarget === 'npc-bodyguard'
                ? 'Kane'
                : roster.find((r) => r.id === inspectionTarget)?.name ?? inspectionTarget
            : null;
          return {
            activeSegmentId: trackLap.activeSegmentId,
            activeSegmentLabel: trackLap.activeSegmentLabel,
            currentLap: trackLap.currentLap,
            lapTimerSec: Number(trackLap.lapTimerSec.toFixed(1)),
            bestLapSec: trackLap.bestLapSec,
            playerMapX: pm.mx,
            playerMapY: pm.my,
            waypoints: ULTIMATE_TRACK_WAYPOINTS.map((wp, idx) => {
              const p = projectToRouteMap(wp.x, wp.z);
              return {
                id: wp.id,
                label: wp.label,
                shortLabel: wp.shortLabel,
                mx: p.mx,
                my: p.my,
                color: wp.color,
                visited: (trackLap.visitedMask & (1 << idx)) !== 0,
              };
            }),
            inspectionActive: inspectionTarget !== null,
            inspectionTarget,
            inspectionLabel: targetLabel,
            inspectionPose,
            transformShowcaseActive,
            transformShowcasePct: transformShowcaseActive ? Math.round(Math.min(1, transformShowcaseTimer / 6.5) * 100) : 0,
            controls: { ...controlDebug },
          };
        })(),
      };
    },

    setRawControlDebug: (rawSteer, rawPedal, rawLean) => {
      controlDebug.rawSteer = Number(rawSteer.toFixed(2));
      controlDebug.rawPedal = Number(rawPedal.toFixed(2));
      controlDebug.rawLean = Number(rawLean.toFixed(2));
    },

    startInspection: (targetId) => {
      transformShowcaseActive = false;
      inspectionTarget = targetId;
      vehicleLookYaw = 0;
      vehicleLookPitch = 0;
      pushLog(`HQ Inspection: ${targetId}`);
    },

    stopInspection: () => {
      inspectionTarget = null;
      inspectionPose = 'idle';
      vehicleLookYaw = 0;
      vehicleLookPitch = 0;
    },

    setInspectionPose: (pose) => {
      inspectionPose = pose;
    },

    triggerTransformShowcase: (vehicle) => {
      inspectionTarget = null;
      transformShowcaseActive = true;
      transformShowcaseTimer = 0;
      triggerSlowMoPulse(simClock, 0.45, 2.2);
      vehicle.terrainVisualBlend = 0;
      vehicle.rideHeightOffset = 0;
      pushLog('VX-01 Terrain Morph Showcase (Slow-Mo)');
      eventBus.publish({ type: 'vehicle_state', participantA: 'car-cam', detail: 'Morph showcase', time: simClock.simTime }, 0.1);
    },

    stopTransformShowcase: () => {
      transformShowcaseActive = false;
      transformShowcaseTimer = 0;
    },

    jumpToStation: (stationId, vehicle) => {
      const st = TRACK_JUMP_STATIONS.find((s) => s.id === stationId);
      if (!st) return;
      inspectionTarget = null;
      transformShowcaseActive = false;
      const y = sampleFacilityTerrain(st.x, st.z).y;
      if (activeVehicleId === 'car-cam') {
        vehicle.x = st.x; vehicle.z = st.z; vehicle.y = y; vehicle.heading = st.heading;
        vehicle.vx = 0; vehicle.vz = 0; vehicle.speed = 0; vehicle.speedAbs = 0;
      } else if (activeVehicleId === 'warhawk') {
        warhawk.x = st.x; warhawk.z = st.z; warhawk.y = y; warhawk.heading = st.heading;
        warhawk.vx = 0; warhawk.vz = 0; warhawk.speed = 0; warhawk.speedAbs = 0;
      } else if (activeVehicleId === 'bike-cam') {
        fleet.camBike.x = st.x; fleet.camBike.z = st.z; fleet.camBike.y = y; fleet.camBike.heading = st.heading;
        fleet.camBike.vx = 0; fleet.camBike.vz = 0; fleet.camBike.speed = 0; fleet.camBike.speedAbs = 0;
      } else if (activeVehicleId === 'bike-marcus') {
        fleet.marcusBike.x = st.x; fleet.marcusBike.z = st.z; fleet.marcusBike.y = y; fleet.marcusBike.heading = st.heading;
        fleet.marcusBike.vx = 0; fleet.marcusBike.vz = 0; fleet.marcusBike.speed = 0; fleet.marcusBike.speedAbs = 0;
      } else if (activeVehicleId === 'car-marcus') {
        fleet.marcusCar.x = st.x; fleet.marcusCar.z = st.z; fleet.marcusCar.y = y; fleet.marcusCar.heading = st.heading;
        fleet.marcusCar.vx = 0; fleet.marcusCar.vz = 0; fleet.marcusCar.speed = 0; fleet.marcusCar.speedAbs = 0;
      } else if (activeVehicleId === 'car-kane') {
        kaneSuv.x = st.x; kaneSuv.z = st.z; kaneSuv.y = y; kaneSuv.heading = st.heading;
        kaneSuv.vx = 0; kaneSuv.vz = 0; kaneSuv.speed = 0; kaneSuv.speedAbs = 0;
      } else {
        const cam = getCam();
        cam.x = st.x; cam.z = st.z; cam.y = y; cam.yaw = st.heading;
      }
      pushLog(`Jumped to ${st.label}`);
    },

    dispose: () => {
      if (attachedVehicleRoot) {
        attachedVehicleRoot.remove(vx01DamageOverlay.group);
        attachedVehicleRoot = null;
      }
      connectedWorld.dispose();
      brassCasings.dispose();
      kaneRig.dispose();
      warhawkRig.dispose();
      trackDecals.dispose();
      charRigs.forEach((r) => r.dispose());
      disposables.forEach((d) => d.dispose());
    },
  };
}

export { triggerRagdoll };

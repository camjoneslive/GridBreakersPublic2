import * as THREE from 'three';
import {
  CharacterMoveInput,
  CharacterRole,
  CharacterState,
  applyCharacterLook,
  createInitialRoster,
  resolveCharacterCollisions,
  stepCharacterPhysics,
  toggleCharacterWeapon,
  triggerCharacterReload,
  triggerRagdoll,
} from './characterCore';
import {
  createDirtBike,
  DirtBikeInput,
  DirtBikeState,
  resetDirtBike,
  stepDirtBikePhysics,
} from './dirtBikeCore';
import {
  FACILITY_BOUNDS,
  LAB_SURFACES,
  sampleFacilityTerrain,
  WATER_BASIN,
} from './environmentCore';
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
  NearestInteraction,
  resetFacilityInteractions,
  stepFacilityInteractions,
} from './interactionCore';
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
  update: (char: CharacterState, elapsed: number) => void;
  dispose: () => void;
}

export type ActiveVehicleKind = 'none' | 'vx01' | 'dirtbike';

export interface RealityLabSnapshot {
  controllingVehicle: boolean;
  controllingVehicleKind: ActiveVehicleKind;
  cameraFirstPerson: boolean;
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
  vehicleDamagePct: number;
  paused: boolean;
  replaying: boolean;
  speedScale: number;
  replayCamera: ReplayCameraAngle;
  replayFrames: number;
  replayProgress: number;
  showDiagnostics: boolean;
  metrics: ExperimentRecorder['metrics'];
}

function makeLabelTexture(text: string, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 220;
  c.height = 52;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 220, 52);
    ctx.fillStyle = 'rgba(10, 16, 24, 0.72)';
    const r = 10;
    ctx.beginPath();
    ctx.moveTo(r, 2);
    ctx.lineTo(218 - r, 2);
    ctx.quadraticCurveTo(218, 2, 218, 2 + r);
    ctx.lineTo(218, 50 - r);
    ctx.quadraticCurveTo(218, 50, 218 - r, 50);
    ctx.lineTo(r, 50);
    ctx.quadraticCurveTo(2, 50, 2, 50 - r);
    ctx.lineTo(2, 2 + r);
    ctx.quadraticCurveTo(2, 2, r, 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(10, 44, 200, 3);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 110, 24);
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
    ctx.strokeStyle = 'rgba(42, 48, 56, 0.55)';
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
  tex.repeat.set(9, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAsphaltGridTexture(): THREE.CanvasTexture {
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
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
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
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 18]);
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 512);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHazardStripeTexture(): THREE.CanvasTexture {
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
  tex.repeat.set(14, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Shared articulated 3D character rig used identically by Cam and all 4 permanent NPCs.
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

  // Distinct role-tailored silhouettes & clothing (Cam uses muscular army fatigues + beard + shades)
  const isCam = role === 'player';
  const isFemale = role === 'weapons' || role === 'companion';
  const skinHex = role === 'engineer' ? 0x8d5b3e : role === 'companion' ? 0xd8a382 : role === 'weapons' ? 0xe0b294 : 0xd29c74;
  const shirtHex =
    isCam ? 0x4b5b3a : // olive army fatigues
    role === 'driver' ? 0x1e293b : // dark racing jacket
    role === 'weapons' ? 0x3f4752 : // tactical slate
    role === 'companion' ? 0x3c4d3b : // fitted dark olive tactical
    0x1e3a5f; // utility navy
  const pantsHex =
    isCam ? 0x424e33 :
    role === 'driver' ? 0x181c22 :
    role === 'companion' ? 0x22272c :
    0x2c343d;
  const accentHex =
    isCam ? 0x272c22 : // dark tactical vest
    role === 'driver' ? 0xf97316 : // orange racing stripe
    role === 'weapons' ? 0x4f5a44 : // plate carrier
    role === 'companion' ? 0x181c20 : // fitted belt/harness
    0xfacc15; // hi-vis engineer harness

  const skinMat = mkMat(skinHex, 0.64, 0.02);
  const shirtMat = mkMat(shirtHex, 0.78, 0.04);
  const pantsMat = mkMat(pantsHex, 0.82, 0.04);
  const accentMat = mkMat(accentHex, 0.62, 0.14);
  const bootMat = mkMat(0x16181c, 0.56, 0.12);
  const darkHairMat = mkMat(role === 'companion' ? 0x3b2416 : 0x211915, 0.85, 0.02);
  const glassesMat = mkMat(0x0b0f16, 0.14, 0.85);

  const shoulderSpan = isCam ? 0.29 : isFemale ? 0.21 : 0.25;
  const torsoW = isCam ? 0.3 : isFemale ? 0.22 : 0.27;
  const torsoD = isCam ? 0.52 : isFemale ? 0.36 : 0.44;
  const heightScale = isCam ? 1.03 : isFemale ? 0.94 : 1.0;

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.94 * heightScale;
  root.add(pelvis);

  // Grounded contact shadow disc so characters feel firmly planted on every surface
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

  const hipMesh = mkBox(torsoW * 0.9, 0.2, torsoD * 0.82, pantsMat);
  pelvis.add(hipMesh);

  const torso = new THREE.Group();
  torso.position.y = 0.12;
  pelvis.add(torso);

  const chestMesh = mkBox(torsoW, 0.48, torsoD, shirtMat);
  chestMesh.position.y = 0.24;
  torso.add(chestMesh);

  // Role tactical vest / harness
  const vest = mkBox(torsoW + 0.05, 0.34, torsoD * 0.88, accentMat);
  vest.position.y = 0.26;
  torso.add(vest);

  // Head + facial identity features
  const head = new THREE.Group();
  head.position.y = 0.54;
  torso.add(head);

  const skull = mkBox(0.21, 0.24, 0.2, skinMat);
  skull.position.y = 0.13;
  head.add(skull);

  if (isCam) {
    // Cam: Full beard, dark sunglasses, army haircut
    const beard = mkBox(0.11, 0.12, 0.2, darkHairMat);
    beard.position.set(0.075, 0.06, 0);
    const shades = mkBox(0.06, 0.055, 0.21, glassesMat);
    shades.position.set(0.1, 0.155, 0);
    const hair = mkBox(0.22, 0.07, 0.21, darkHairMat);
    hair.position.set(-0.005, 0.255, 0);
    head.add(beard, shades, hair);
  } else if (role === 'companion') {
    // Elena: Athletic brunette tactical soldier with expressive hair & ponytail
    const hairTop = mkBox(0.225, 0.09, 0.22, darkHairMat);
    hairTop.position.set(-0.01, 0.245, 0);
    const hairBack = mkBox(0.09, 0.24, 0.21, darkHairMat);
    hairBack.position.set(-0.1, 0.13, 0);
    const ponytail = mkBox(0.1, 0.24, 0.08, darkHairMat);
    ponytail.position.set(-0.18, 0.08, 0);
    ponytail.rotation.z = 0.22;
    const eyes = mkBox(0.02, 0.03, 0.12, glassesMat);
    eyes.position.set(0.102, 0.15, 0);
    head.add(hairTop, hairBack, ponytail, eyes);
  } else if (role === 'weapons') {
    // Maya: tactical headset + ponytail
    const hair = mkBox(0.22, 0.08, 0.215, darkHairMat);
    hair.position.set(-0.01, 0.245, 0);
    const earCupL = mkBox(0.06, 0.08, 0.05, accentMat);
    earCupL.position.set(0, 0.14, -0.115);
    const earCupR = earCupL.clone();
    earCupR.position.z = 0.115;
    head.add(hair, earCupL, earCupR);
  } else if (role === 'engineer') {
    // Devon: Engineering safety hard hat
    const helmetMat = mkMat(0xf8fafc, 0.28, 0.12);
    const hat = mkBox(0.26, 0.11, 0.24, helmetMat);
    hat.position.set(0.01, 0.255, 0);
    const brim = mkBox(0.12, 0.025, 0.22, helmetMat);
    brim.position.set(0.12, 0.21, 0);
    head.add(hat, brim);
  } else {
    // Marcus: trim hair + visor shades
    const hair = mkBox(0.22, 0.075, 0.21, darkHairMat);
    hair.position.set(-0.005, 0.255, 0);
    const shades = mkBox(0.05, 0.05, 0.2, glassesMat);
    shades.position.set(0.1, 0.15, 0);
    head.add(hair, shades);
  }

  // Articulated Arms + Hands + Thumb/Fingers block
  const buildArm = (zSign: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.44, zSign * shoulderSpan);
    const upper = mkBox(isCam ? 0.14 : 0.11, 0.29, isCam ? 0.14 : 0.11, shirtMat);
    upper.position.y = -0.14;
    const forearm = mkBox(isCam ? 0.12 : 0.095, 0.26, isCam ? 0.12 : 0.095, skinMat);
    forearm.position.y = -0.38;
    const hand = mkBox(0.085, 0.09, 0.07, skinMat);
    hand.position.y = -0.53;
    // Articulated fingers & thumb silhouette
    const fingers = mkBox(0.065, 0.055, 0.062, skinMat);
    fingers.position.set(0.015, -0.585, 0);
    const thumb = mkBox(0.032, 0.045, 0.028, skinMat);
    thumb.position.set(0.045, -0.54, -zSign * 0.038);
    pivot.add(upper, forearm, hand, fingers, thumb);
    torso.add(pivot);
    return pivot;
  };
  const lArm = buildArm(-1);
  const rArm = buildArm(1);

  // Fictional test carbine rifle shared by Maya (weapons NPC) and Cam (when equipped)
  let weapon: THREE.Group | undefined;
  let muzzleFlash: THREE.Mesh | undefined;
  if (role === 'weapons' || role === 'player') {
    weapon = new THREE.Group();
    weapon.position.set(0.06, -0.44, -0.05);
    weapon.rotation.z = -Math.PI / 2;
    const body = mkBox(0.76, 0.11, 0.07, mkMat(0x1f242b, 0.36, 0.65));
    const barrel = mkBox(0.32, 0.045, 0.045, mkMat(0x475569, 0.28, 0.85));
    barrel.position.set(0.5, 0.02, 0);
    const mag = mkBox(0.08, 0.18, 0.048, accentMat);
    mag.position.set(0.08, -0.11, 0);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    disposables.push(flashMat);
    const flashGeo = new THREE.SphereGeometry(0.11, 6, 6);
    disposables.push(flashGeo);
    muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
    muzzleFlash.position.set(0.68, 0.02, 0);
    muzzleFlash.visible = false;
    weapon.add(body, barrel, mag, muzzleFlash);
    weapon.visible = role === 'weapons';
    rArm.add(weapon);
  }

  // Articulated Legs + Combat Boots
  const buildLeg = (zSign: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(0, -0.08, zSign * (isFemale ? 0.11 : 0.135));
    const thigh = mkBox(0.16, 0.42 * heightScale, 0.15, pantsMat);
    thigh.position.y = -0.21 * heightScale;
    const calf = mkBox(0.135, 0.36 * heightScale, 0.13, pantsMat);
    calf.position.y = -0.56 * heightScale;
    const boot = mkBox(0.26, 0.14, 0.135, bootMat);
    boot.position.set(0.055, -0.78 * heightScale, 0);
    pivot.add(thigh, calf, boot);
    pelvis.add(pivot);
    return pivot;
  };
  const lLeg = buildLeg(-1);
  const rLeg = buildLeg(1);

  // Subtle floating role tag for NPCs so player immediately distinguishes the 4 permanent testers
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
    nameSprite.scale.set(0.84, 0.2, 1);
    nameSprite.position.set(0, 2.15, 0);
    root.add(nameSprite);
  }

  let firstPersonHidden = false;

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
      vest.visible = !fp;
      hipMesh.visible = !fp;
      lLeg.visible = !fp;
      rLeg.visible = !fp;
      // Arms & hands remain visible in first-person view!
    },
    update: (char: CharacterState, elapsed: number) => {
      root.visible = !char.inVehicle;
      if (char.inVehicle) return;

      root.position.set(char.x, char.y, char.z);
      root.rotation.set(0, -char.yaw, 0);

      if (char.isRagdoll) {
        // Collapse visual rig horizontally aligned with ragdoll pelvis/torso vector
        const pel = char.limbs[0];
        const tor = char.limbs[1];
        const dx = tor.x - pel.x;
        const dz = tor.z - pel.z;
        root.position.set(pel.x, pel.y - 0.14, pel.z);
        root.rotation.set(0, -Math.atan2(dz, dx), -Math.PI * 0.44);
        pelvis.position.y = 0.28;
        lArm.rotation.set(0.3, 0, -0.8);
        rArm.rotation.set(-0.3, 0, 0.9);
        lLeg.rotation.set(0.2, 0, 0.35);
        rLeg.rotation.set(-0.2, 0, -0.35);
        if (nameSprite) nameSprite.position.set(0, 1.3, 0);
        return;
      }

      if (nameSprite) nameSprite.position.set(0, 2.22 - char.crouchLevel * 0.65, 0);

      const crouchDrop = char.crouchLevel * 0.36;
      const isProne = char.crouchLevel >= 0.8;
      pelvis.position.y = (0.94 * heightScale) - crouchDrop;
      torso.rotation.set(0, 0, isProne ? -Math.PI * 0.42 : -char.crouchLevel * 0.28);

      const moving = char.posture === 'walk' || char.posture === 'jog' || char.posture === 'sprint' || char.posture === 'crouch' || char.posture === 'crawl';
      const amp =
        char.posture === 'sprint' ? 0.82 :
        char.posture === 'jog' ? 0.62 :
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
  recorder: ExperimentRecorder;
  playerBike: DirtBikeState;
  controllingVehicle: boolean;
  controllingVehicleKind: ActiveVehicleKind;
  cameraFirstPerson: boolean;
  stepSimulation: (
    dt: number,
    camInput: CharacterMoveInput,
    vehicle: VehicleState,
    bikeInput: DirtBikeInput,
    onWeaponShot?: (x: number, y: number, z: number) => void,
    onImpactSound?: (intensity: number) => void,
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
  togglePosture: (mode: 'crouch' | 'prone') => void;
  toggleWeapon: () => boolean;
  setWeaponAiming: (active: boolean) => void;
  setWeaponFiring: (active: boolean) => void;
  reloadWeapon: () => boolean;
  resetExperiment: (vehicle: VehicleState) => void;
  getSnapshot: (vehicle: VehicleState) => RealityLabSnapshot;
  dispose: () => void;
}

function createDirtBikeRig(disposables: Array<{ dispose: () => void }>) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const mkMat = (color: number, roughness = 0.55, metalness = 0.25, opts?: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...opts });
    disposables.push(m);
    return m;
  };
  const mkMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    disposables.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  const orangeMat = mkMat(0xf97316, 0.36, 0.3);
  const frameMat = mkMat(0x1f2937, 0.45, 0.72);
  const seatMat = mkMat(0x111827, 0.85, 0.05);
  const rubberMat = mkMat(0x15181c, 0.9, 0.05);
  const rimMat = mkMat(0xd1d5db, 0.28, 0.82);

  // Main chassis frame, tank, seat, exhaust (+X forward)
  body.add(mkMesh(new THREE.BoxGeometry(1.15, 0.22, 0.24), frameMat, 0.02, 0.62, 0));
  body.add(mkMesh(new THREE.BoxGeometry(0.46, 0.26, 0.3), orangeMat, 0.28, 0.86, 0));
  body.add(mkMesh(new THREE.BoxGeometry(0.68, 0.14, 0.24), seatMat, -0.24, 0.88, 0));
  body.add(mkMesh(new THREE.BoxGeometry(0.48, 0.12, 0.22), orangeMat, -0.62, 0.82, 0));
  body.add(mkMesh(new THREE.CylinderGeometry(0.045, 0.045, 0.66, 8), rimMat, -0.46, 0.68, 0.17));
  const muffler = body.children[body.children.length - 1];
  muffler.rotation.z = Math.PI * 0.46;

  // Engine block
  body.add(mkMesh(new THREE.BoxGeometry(0.42, 0.34, 0.28), rimMat, 0.08, 0.48, 0));

  // Rear wheel & swingarm
  const rearWheel = new THREE.Group();
  rearWheel.position.set(-0.74, 0.33, 0);
  const rTire = mkMesh(new THREE.TorusGeometry(0.27, 0.075, 8, 18), rubberMat);
  const rHub = mkMesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 10), rimMat);
  rHub.rotation.x = Math.PI / 2;
  rearWheel.add(rTire, rHub);
  body.add(rearWheel);

  // Steering fork pivot (+X front)
  const forkPivot = new THREE.Group();
  forkPivot.position.set(0.58, 0.88, 0);
  body.add(forkPivot);

  const forkL = mkMesh(new THREE.CylinderGeometry(0.032, 0.028, 0.64, 8), rimMat, 0.14, -0.26, -0.11);
  forkL.rotation.z = -0.34;
  const forkR = forkL.clone();
  forkR.position.z = 0.11;
  const handlebar = mkMesh(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 8), frameMat, -0.02, 0.18, 0);
  handlebar.rotation.x = Math.PI / 2;
  const fender = mkMesh(new THREE.BoxGeometry(0.42, 0.06, 0.16), orangeMat, 0.26, -0.12, 0);
  fender.rotation.z = -0.12;
  const headlight = mkMesh(
    new THREE.BoxGeometry(0.06, 0.12, 0.14),
    mkMat(0xe0f2fe, 0.15, 0.1, { emissive: 0xbae6fd, emissiveIntensity: 1.5 }),
    0.16,
    0.04,
    0,
  );
  forkPivot.add(forkL, forkR, handlebar, fender, headlight);

  const frontWheel = new THREE.Group();
  frontWheel.position.set(0.24, -0.55, 0);
  const fTire = mkMesh(new THREE.TorusGeometry(0.29, 0.062, 8, 18), rubberMat);
  const fHub = mkMesh(new THREE.CylinderGeometry(0.075, 0.075, 0.12, 10), rimMat);
  fHub.rotation.x = Math.PI / 2;
  frontWheel.add(fTire, fHub);
  forkPivot.add(frontWheel);

  // Subtle grounded contact shadow disc
  const shGeo = new THREE.CircleGeometry(0.75, 16);
  const shMat = new THREE.MeshBasicMaterial({ color: 0x090d12, transparent: true, opacity: 0.34, depthWrite: false });
  disposables.push(shGeo, shMat);
  const shadow = new THREE.Mesh(shGeo, shMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  return { root, body, forkPivot, frontWheel, rearWheel };
}

export function createRealityLabSystem(): RealityLabSystem {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const roster = createInitialRoster();
  const panels = createDefaultFacilityPanels();
  const debris = createDebrisPool();
  const interactions = createFacilityInteractions();
  const vehicleDamage = createVehicleDamageState();
  const recorder = createExperimentRecorder();
  const playerBike = createDirtBike('bike-player', 'cam', 1.4, -0.6, -Math.PI * 0.5);

  let controllingVehicleKind: ActiveVehicleKind = 'none';
  let cameraFirstPerson = false;
  let nearestPrompt: NearestInteraction | null = null;
  let vehicleLookYaw = 0;
  let vehicleLookPitch = 0;
  let weaponFiringHeld = false;

  // Daylight Industrial Research Facility Lighting
  const hemi = new THREE.HemisphereLight(0xcbe0f5, 0x45494f, 1.08);
  hemi.position.set(0, 60, 0);
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.55);
  sun.position.set(42, 68, 34);
  group.add(hemi, sun);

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

  // Base concrete facility deck with expansion joint grid texture
  const deckTex = makeConcreteGridTexture();
  disposables.push(deckTex);
  const deckGeo = new THREE.PlaneGeometry(120, 102);
  const deckMat = mkMat(0xffffff, 0.92, 0.04, { map: deckTex });
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.rotation.x = -Math.PI / 2;
  deck.position.y = -0.02;
  deck.receiveShadow = true;
  group.add(deck);
  disposables.push(deckGeo);

  // Central Asphalt Vehicle Testing Arena + crisp metric grid & hazard trim
  const asphaltTex = makeAsphaltGridTexture();
  const hazardTex = makeHazardStripeTexture();
  disposables.push(asphaltTex, hazardTex);
  addBox(34, 0.04, 32, 3, 0.01, -2, mkMat(0xffffff, 0.72, 0.08, { map: asphaltTex }));
  const stripeMat = mkMat(0xffffff, 0.55, 0.02, { map: hazardTex });
  addBox(34, 0.05, 0.45, 3, 0.025, -18, stripeMat);
  addBox(34, 0.05, 0.45, 3, 0.025, 14, stripeMat);
  // Subtle bay floor line in front of the material panels
  addBox(56, 0.04, 0.38, 0, 0.02, -23.5, stripeMat);

  // Perimeter Industrial Walls, Accent Band & Steel Support Columns
  const wallMat = mkMat(0x525b68, 0.84, 0.14);
  const wallTrimMat = mkMat(0x38bdf8, 0.35, 0.4, { emissive: 0x0c4a6e, emissiveIntensity: 0.45 });
  const steelMat = mkMat(0x2d3540, 0.42, 0.72);
  addBox(112, 8.5, 1.2, 0, 4.25, FACILITY_BOUNDS.minZ, wallMat);
  addBox(112, 8.5, 1.2, 0, 4.25, FACILITY_BOUNDS.maxZ, wallMat);
  addBox(1.2, 8.5, 94, FACILITY_BOUNDS.minX, 4.25, 0, wallMat);
  addBox(1.2, 8.5, 94, FACILITY_BOUNDS.maxX, 4.25, 0, wallMat);
  // Clean horizontal telemetry stripe along perimeter walls for depth
  addBox(110, 0.22, 0.18, 0, 6.2, FACILITY_BOUNDS.minZ + 0.65, wallTrimMat);
  addBox(110, 0.22, 0.18, 0, 6.2, FACILITY_BOUNDS.maxZ - 0.65, wallTrimMat);
  // Repeating steel structural pilasters along north wall
  for (let px = -46; px <= 46; px += 15.3) {
    addBox(0.9, 8.6, 1.1, px, 4.3, FACILITY_BOUNDS.minZ + 0.75, steelMat);
  }

  // Suspension & Off-Road 5-Surface Test Lanes (Mud, Sand, Rock washboards, Snow, Ice)
  addBox(48, 0.06, 4, 20, 0.02, 22, mkMat(LAB_SURFACES.mud.color, 0.96, 0.0));
  addBox(48, 0.06, 4, 20, 0.02, 26, mkMat(LAB_SURFACES.sand.color, 0.94, 0.0));
  addBox(48, 0.06, 4, 20, 0.02, 30, mkMat(LAB_SURFACES.rock.color, 0.92, 0.06));
  addBox(48, 0.06, 4, 20, 0.02, 34, mkMat(LAB_SURFACES.snow.color, 0.78, 0.04));
  addBox(48, 0.06, 4, 20, 0.02, 38, mkMat(LAB_SURFACES.ice.color, 0.14, 0.25));
  // Raised washboard speed bumps on Rock lane
  for (let bx = 2; bx <= 40; bx += 4.35) {
    addBox(1.1, 0.26, 3.6, bx, 0.13, 30, mkMat(0x525254, 0.9, 0.05));
  }

  // Rollover & Stability Wedge Ramp
  const wedgeGeo = new THREE.BoxGeometry(14, 0.4, 7);
  const wedge = new THREE.Mesh(wedgeGeo, mkMat(0x3a424d, 0.65, 0.18));
  wedge.position.set(-29, 0.72, -4.5);
  wedge.rotation.z = 0.1;
  wedge.rotation.x = 0.09;
  group.add(wedge);
  disposables.push(wedgeGeo);

  // Inspection Garage Structure + Framed Retracting Roll-up Doors (never float mid-air!)
  addBox(16, 6.2, 12, -34, 3.1, -30, mkMat(0x3d4652, 0.78, 0.22));
  addBox(16.6, 0.5, 13.0, -34, 6.4, -30, steelMat);
  const doorMeshes = new Map<string, THREE.Mesh>();
  for (const d of interactions.doors) {
    // Steel portal columns & overhead housing box enclosing the retracted shutter
    addBox(0.55, 4.7, 0.55, d.x - 3.65, 2.35, d.z, steelMat);
    addBox(0.55, 4.7, 0.55, d.x + 3.65, 2.35, d.z, steelMat);
    addBox(7.9, 0.65, 0.75, d.x, 4.75, d.z, steelMat);
    const dm = addBox(6.8, 4.4, 0.22, d.x, 2.2, d.z, mkMat(0xd97706, 0.48, 0.42));
    doorMeshes.set(d.id, dm);
  }

  // Elevated Glass Observation Platform
  addBox(12, 1.2, 12, 44, 0.6, 8, mkMat(0x7c848d, 0.85, 0.08));
  addBox(12, 1.1, 0.14, 44, 1.75, 2.1, mkMat(0x9bd7f2, 0.1, 0.2, { transparent: true, opacity: 0.45 }));

  // Water Testing Basin (translucent shimmering surface + foam curb)
  const wW = WATER_BASIN.maxX - WATER_BASIN.minX;
  const wD = WATER_BASIN.maxZ - WATER_BASIN.minZ;
  const wCx = (WATER_BASIN.minX + WATER_BASIN.maxX) * 0.5;
  const wCz = (WATER_BASIN.minZ + WATER_BASIN.maxZ) * 0.5;
  addBox(wW + 1.2, 0.48, 0.8, wCx, 0.24, WATER_BASIN.minZ - 0.4, steelMat);
  addBox(wW + 1.2, 0.48, 0.8, wCx, 0.24, WATER_BASIN.maxZ + 0.4, steelMat);
  addBox(0.8, 0.48, wD, WATER_BASIN.minX - 0.4, 0.24, wCz, steelMat);
  addBox(0.8, 0.48, wD, WATER_BASIN.maxX + 0.4, 0.24, wCz, steelMat);
  const waterGeo = new THREE.PlaneGeometry(wW, wD, 16, 12);
  const waterMat = mkMat(0x0ea5e9, 0.1, 0.35, { transparent: true, opacity: 0.64 });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(wCx, WATER_BASIN.surfaceY, wCz);
  group.add(waterMesh);
  disposables.push(waterGeo);

  // Switch Pedestals
  const switchMeshes = new Map<string, THREE.Mesh>();
  for (const sw of interactions.switches) {
    addBox(0.45, 1.2, 0.45, sw.x, 0.6, sw.z, steelMat);
    const orbGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    const orbMat = mkMat(sw.active ? 0x22c55e : 0xf59e0b, 0.25, 0.2, {
      emissive: sw.active ? 0x22c55e : 0xf59e0b,
      emissiveIntensity: 1.4,
    });
    const orb = new THREE.Mesh(orbGeo, orbMat);
    orb.position.set(sw.x, 1.38, sw.z);
    group.add(orb);
    switchMeshes.set(sw.id, orb);
    disposables.push(orbGeo);
  }

  // Interactive Physics Props
  const propMeshes = new Map<string, THREE.Mesh>();
  for (const p of interactions.props) {
    const spec = MATTER_SPECS[p.material];
    const geo = new THREE.BoxGeometry(p.size, p.size, p.size);
    const mat = mkMat(spec.color, spec.roughness, spec.metalness);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    propMeshes.set(p.id, mesh);
    disposables.push(geo);
  }

  // Destructible Material Panels (12-material specs + load-bearing beam + shooting range targets)
  const panelMeshes = new Map<string, THREE.Mesh>();
  for (const p of panels) {
    const spec = MATTER_SPECS[p.material];
    const geo = new THREE.BoxGeometry(p.w, p.h, p.d);
    const mat = mkMat(spec.color, spec.roughness, spec.metalness, {
      transparent: spec.opacity !== undefined,
      opacity: spec.opacity ?? 1,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(p.x, p.y, p.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    panelMeshes.set(p.id, mesh);
    disposables.push(geo);

    // Small crisp base label plaque in front of the main material test bay row
    if (p.id.startsWith('mat-')) {
      const plaqueTex = makeLabelTexture(spec.name.toUpperCase(), '#38bdf8');
      disposables.push(plaqueTex);
      const plaqueMat = new THREE.SpriteMaterial({
        map: plaqueTex,
        transparent: true,
        depthTest: true,
      });
      disposables.push(plaqueMat);
      const plaque = new THREE.Sprite(plaqueMat);
      plaque.scale.set(2.35, 0.56, 1);
      plaque.position.set(p.x, p.h + 0.58, p.z);
      group.add(plaque);
    }
  }

  // Pooled Instanced Debris Mesh
  const debrisGeo = new THREE.BoxGeometry(1, 1, 1);
  const debrisMat = mkMat(0xd6d3d1, 0.72, 0.14);
  const debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, debris.length);
  debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(debrisMesh);
  disposables.push(debrisGeo);
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  // Shared Character Visual Rigs for Cam + all 4 permanent NPCs
  const charRigs = new Map<string, CharacterVisualRig>();
  for (const ch of roster) {
    const rig = createCharacterRig(ch.role, ch.name);
    charRigs.set(ch.id, rig);
    group.add(rig.root);
  }

  // Player Dirt Bike 3D Rig (independent two-wheel vehicle!)
  const playerBikeRig = createDirtBikeRig(disposables);
  group.add(playerBikeRig.root);

  const getCam = () => roster[0];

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
    let bestDist = 48;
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
      recorder.metrics.collisionEvents += 1;
      if (res.broke) {
        recorder.metrics.structuralFailures += 1 + res.collapsedNeighbors;
      }
      onWeaponShot?.(bestPanel.x, bestPanel.y, bestPanel.z);
    } else {
      onWeaponShot?.(cam.x + dirX * 14, eyeY + dirY * 14, cam.z + dirZ * 14);
    }

    if (cam.ammo <= 0) {
      triggerCharacterReload(cam);
    }
  };

  const stepNpcBrain = (
    npc: CharacterState,
    cam: CharacterState,
    vehicle: VehicleState,
    dt: number,
    onWeaponShot?: (x: number, y: number, z: number) => void,
  ): CharacterMoveInput => {
    const input: CharacterMoveInput = { moveForward: 0, moveRight: 0, sprint: false, jump: false };
    if (npc.isRagdoll || npc.recoveryTimer > 0) return input;

    if (npc.role === 'companion') {
      // Elena: Follows Cam naturally, catches up when behind, rides passenger inside VX-01 car!
      if (controllingVehicleKind === 'vx01') {
        npc.inVehicle = true;
        npc.vehicleSeat = 'passenger';
        npc.statusText = 'Riding with Cam';
        npc.x = vehicle.x;
        npc.z = vehicle.z;
        npc.y = vehicle.y;
        return input;
      }
      if (npc.inVehicle) {
        npc.inVehicle = false;
        npc.vehicleSeat = 'none';
        npc.x = vehicle.x - Math.sin(vehicle.heading) * 2.2;
        npc.z = vehicle.z + Math.cos(vehicle.heading) * 2.2;
      }
      const dx = cam.x - npc.x;
      const dz = cam.z - npc.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.4) {
        npc.yaw = Math.atan2(dz, dx);
        input.moveForward = 1;
        input.sprint = dist > 9.5;
        npc.statusText = dist > 9.5 ? 'Catching up' : 'Following Cam';
      } else {
        npc.yaw = Math.atan2(cam.z - npc.z, cam.x - npc.x);
        npc.statusText = 'Beside Cam';
      }
      return input;
    }

    if (npc.role === 'driver') {
      // Marcus: Autonomously drives VX-01 around central testing loop when Cam isn't driving it
      if (controllingVehicleKind === 'vx01') {
        if (npc.inVehicle) {
          npc.inVehicle = false;
          npc.vehicleSeat = 'none';
          npc.x = vehicle.x + 2.4;
          npc.z = vehicle.z;
        }
        npc.statusText = 'Observing Drive';
        return input;
      }
      const dToCar = Math.hypot(vehicle.x - npc.x, vehicle.z - npc.z);
      if (!npc.inVehicle) {
        if (dToCar > 2.6) {
          npc.yaw = Math.atan2(vehicle.z - npc.z, vehicle.x - npc.x);
          input.moveForward = 0.85;
          npc.statusText = 'Walking to VX-01';
        } else {
          npc.inVehicle = true;
          npc.vehicleSeat = 'driver';
          npc.statusText = 'Driving Test Loop';
        }
        return input;
      }
      // Autonomous slow-to-moderate test loop steering
      const loopWaypoints: Array<[number, number]> = [
        [16, -12],
        [16, 10],
        [-10, 10],
        [-10, -12],
      ];
      const [wx, wz] = loopWaypoints[npc.aiWaypointIdx % loopWaypoints.length];
      const wdx = wx - vehicle.x;
      const wdz = wz - vehicle.z;
      if (Math.hypot(wdx, wdz) < 5.0) {
        npc.aiWaypointIdx = (npc.aiWaypointIdx + 1) % loopWaypoints.length;
      }
      const tgtAngle = Math.atan2(wdz, wdx);
      let diff = tgtAngle - vehicle.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const spd = 8.5 * vehicleDamage.powerMultiplier;
      vehicle.heading += Math.max(-1.6, Math.min(1.6, diff)) * dt;
      vehicle.vx = Math.cos(vehicle.heading) * spd;
      vehicle.vz = Math.sin(vehicle.heading) * spd;
      vehicle.x += vehicle.vx * dt;
      vehicle.z += vehicle.vz * dt;
      vehicle.y = sampleFacilityTerrain(vehicle.x, vehicle.z).y;
      vehicle.speed = spd;
      vehicle.speedAbs = spd;
      vehicle.wheelSpin += (spd / 0.34) * dt;
      vehicle.steerAngle = Math.max(-0.45, Math.min(0.45, diff));
      npc.x = vehicle.x;
      npc.z = vehicle.z;
      npc.y = vehicle.y;
      npc.statusText = 'Driving Test Loop';
      return input;
    }

    if (npc.role === 'weapons') {
      // Maya: Aims at glass/drywall/steel shooting range targets, fires, applies real Matter Core impact, reloads!
      const targets = panels.filter((p) => p.id.startsWith('range-'));
      const tgt = targets[npc.aimTargetIdx % Math.max(1, targets.length)];
      if (tgt) {
        npc.yaw = Math.atan2(tgt.z - npc.z, tgt.x - npc.x);
        if (npc.reloadTimer > 0) {
          npc.statusText = 'Reloading';
        } else if (npc.ammo <= 0) {
          npc.reloadTimer = 1.8;
          npc.statusText = 'Reloading';
        } else if (npc.fireCooldown <= 0) {
          npc.ammo -= 1;
          npc.fireCooldown = 1.15;
          npc.recoilKick = 1.0;
          npc.statusText = `Testing ${MATTER_SPECS[tgt.material].name}`;
          if (!tgt.broken) {
            const res = applyMaterialImpact(panels, tgt, 26, 1, 0, 'weapons-test', debris);
            if (res.broke) {
              recorder.metrics.structuralFailures += 1;
              npc.aimTargetIdx = (npc.aimTargetIdx + 1) % targets.length;
            }
          } else {
            npc.aimTargetIdx = (npc.aimTargetIdx + 1) % targets.length;
          }
          onWeaponShot?.(tgt.x, tgt.y, tgt.z);
        }
      }
      return input;
    }

    if (npc.role === 'engineer') {
      // Devon: Autonomously picks up crates, carries them across the test bay, drops them, toggles switches!
      npc.aiTimer += dt;
      const carryTarget = interactions.props.find((p) => p.material === 'wood' && p.heldByCharId === null && p.baseZ < 0);
      if (!npc.carriedObjectId && carryTarget) {
        const dx = carryTarget.x - npc.x;
        const dz = carryTarget.z - npc.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1.8) {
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

  return {
    group,
    roster,
    panels,
    debris,
    interactions,
    vehicleDamage,
    recorder,
    get controllingVehicle() { return controllingVehicleKind !== 'none'; },
    get controllingVehicleKind() { return controllingVehicleKind; },
    get cameraFirstPerson() { return cameraFirstPerson; },
    playerBike,

    stepSimulation: (rawDt, camInput, vehicle, bikeInput, onWeaponShot, onImpactSound) => {
      if (recorder.paused) return;

      // Replay playback overrides live physics with recorded snapshots
      if (recorder.replaying && recorder.frames.length > 0) {
        recorder.replayTime += rawDt * recorder.speedScale;
        const endT = recorder.frames[recorder.frames.length - 1].t;
        if (recorder.replayTime > endT) recorder.replayTime = 0;
        const kf = getReplayFrameAt(recorder, recorder.replayTime);
        if (kf) {
          vehicle.x = kf.vehicle.x;
          vehicle.y = kf.vehicle.y;
          vehicle.z = kf.vehicle.z;
          vehicle.heading = kf.vehicle.heading;
          vehicle.speedAbs = kf.vehicle.speed;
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

      const dt = Math.min(0.05, Math.max(0.001, rawDt)) * recorder.speedScale;
      const cam = getCam();

      // Step independent player dirt bike physics
      if (controllingVehicleKind === 'dirtbike') {
        const bikeEv = stepDirtBikePhysics(playerBike, bikeInput, dt);
        if (bikeEv.landedHard) onImpactSound?.(0.32);
        if (bikeEv.tippedOver) onImpactSound?.(0.45);
      } else {
        // Gentle coast when unmounted so bike settles cleanly
        stepDirtBikePhysics(playerBike, { throttle: 0, brake: 0.35, steer: 0, lean: 0 }, dt);
      }

      // Update Cam locomotion or seated position inside VX-01 or on Dirt Bike
      if (controllingVehicleKind === 'vx01') {
        cam.inVehicle = true;
        cam.vehicleSeat = 'driver';
        cam.aiming = false;
        cam.x = vehicle.x;
        cam.y = vehicle.y;
        cam.z = vehicle.z;
        cam.yaw = vehicle.heading;
        cam.statusText = 'Driving VX-01';
      } else if (controllingVehicleKind === 'dirtbike') {
        cam.inVehicle = true;
        cam.vehicleSeat = 'driver';
        cam.aiming = false;
        cam.x = playerBike.x;
        cam.y = playerBike.y;
        cam.z = playerBike.z;
        cam.yaw = playerBike.heading;
        cam.statusText = 'Riding Dirt Bike';
      } else {
        cam.inVehicle = false;
        cam.vehicleSeat = 'none';
        stepCharacterPhysics(cam, camInput, dt);
        if (weaponFiringHeld && cam.weaponEquipped) {
          fireCamWeapon(onWeaponShot);
        }
      }

      // Autonomous NPCs (all 4 permanent testers share the same physics & rig pipeline!)
      for (let i = 1; i < roster.length; i++) {
        const npc = roster[i];
        const aiInput = stepNpcBrain(npc, cam, vehicle, dt, onWeaponShot);
        stepCharacterPhysics(npc, aiInput, dt);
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

      // Shared character-to-character collisions (bumps, shoulder checks, ragdoll tripping)
      const cEvents = resolveCharacterCollisions(roster);
      for (const ev of cEvents) {
        recorder.metrics.collisionEvents += 1;
        recorder.metrics.maxImpactMs = Math.max(recorder.metrics.maxImpactMs, Math.round(ev.impactSpeed * 10) / 10);
        if (ev.triggeredRagdoll) onImpactSound?.(0.32);
      }

      // Physical vehicle-to-character collisions
      const vImpacts = resolveVehicleCharacterCollisions(vehicle, 1420, roster, vehicleDamage);
      for (const vi of vImpacts) {
        recorder.metrics.collisionEvents += 1;
        recorder.metrics.maxImpactMs = Math.max(recorder.metrics.maxImpactMs, Math.round(vi.impactSpeed * 10) / 10);
        onImpactSound?.(Math.min(0.85, vi.impactSpeed / 16));
      }

      // Vehicle-to-Material-Panel destruction testing
      for (const p of panels) {
        if (p.broken || p.collapsed) continue;
        const dx = vehicle.x - p.x;
        const dz = vehicle.z - p.z;
        const hitX = Math.abs(dx) < p.w * 0.5 + 1.35;
        const hitZ = Math.abs(dz) < p.d * 0.5 + 1.35;
        if (hitX && hitZ && vehicle.speedAbs > 2.2) {
          const energy = vehicle.speedAbs * 11.5;
          const dirX = Math.cos(vehicle.heading);
          const dirZ = Math.sin(vehicle.heading);
          const res = applyMaterialImpact(panels, p, energy, dirX, dirZ, 'vx01-vehicle', debris);
          if (res.deformed || res.broke) {
            applyVehicleZoneDamage(vehicleDamage, vehicle.heading, dirX, dirZ, vehicle.speedAbs);
            recorder.metrics.collisionEvents += 1;
            recorder.metrics.maxImpactMs = Math.max(recorder.metrics.maxImpactMs, Math.round(vehicle.speedAbs * 10) / 10);
            if (res.broke) recorder.metrics.structuralFailures += 1 + res.collapsedNeighbors;
            vehicle.vx *= 0.65;
            vehicle.vz *= 0.65;
            onImpactSound?.(0.65);
          }
        }
      }

      // Step facility doors, floating/sinking props, structural collapses, pooled debris
      const waterCurrentOn = interactions.switches.find((s) => s.kind === 'water_current')?.active ?? true;
      stepFacilityInteractions(interactions, dt, waterCurrentOn);
      stepStructuralPanels(panels, dt);
      const activeDebris = stepDebrisPool(debris, dt, (x, z) => sampleFacilityTerrain(x, z).y);

      recorder.metrics.activeDebris = activeDebris;
      recorder.metrics.damagePct = vehicleDamage.totalDamagePct;
      recorder.metrics.stabilityWarning = vehicleDamage.suspension > 0.65 || activeDebris > 105;

      // Update contextual interaction prompt for Cam (VX-01 car OR player dirt bike)
      nearestPrompt = findNearestInteraction(
        cam.x,
        cam.z,
        cam.carriedObjectId,
        vehicle.x,
        vehicle.z,
        controllingVehicleKind !== 'none',
        interactions,
        { x: playerBike.x, z: playerBike.z },
        controllingVehicleKind === 'dirtbike' ? 'bike-player' : 'vx01',
      );

      recordExperimentFrame(recorder, dt, roster, vehicle, vehicleDamage, panels);
    },

    updateVisuals: (elapsedTime, vehicle, vehicleRoot) => {
      // Shimmer water basin waves
      const posAttr = waterGeo.attributes.position as THREE.BufferAttribute;
      const curOn = interactions.currentMultiplier > 0.1;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        const wave =
          Math.sin(vx * 0.6 + elapsedTime * (curOn ? 3.2 : 1.0)) * 0.045 +
          Math.cos(vy * 0.8 + elapsedTime * 2.1) * 0.03;
        posAttr.setZ(i, wave);
      }
      posAttr.needsUpdate = true;

      // Sync animated retracting roll-up shutter doors (scale vertically inside header housing)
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

      // Sync destructible panels (deformation scale + tilt collapse + broken visibility)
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

      // Sync pooled debris instanced mesh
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

      // Sync independent player Dirt Bike 3D visual rig
      playerBikeRig.root.position.set(playerBike.x, playerBike.y, playerBike.z);
      playerBikeRig.root.rotation.set(0, -playerBike.heading, 0);
      playerBikeRig.body.position.y = -(playerBike.frontSuspension + playerBike.rearSuspension) * 0.08;
      playerBikeRig.body.rotation.set(playerBike.leanAngle, 0, playerBike.pitch);
      playerBikeRig.forkPivot.rotation.set(0, -playerBike.steerAngle, 0);
      playerBikeRig.frontWheel.rotation.z = -playerBike.wheelSpin;
      playerBikeRig.rearWheel.rotation.z = -playerBike.wheelSpin;

      // Sync Cam + 4 permanent NPC rigs
      for (const ch of roster) {
        const rig = charRigs.get(ch.id);
        if (!rig) continue;
        if (ch.role === 'player') {
          rig.setFirstPerson(cameraFirstPerson && controllingVehicleKind === 'none');
        }
        rig.update(ch, elapsedTime);
      }

      // Apply subtle visual damage deformation on shared VX-01 chassis root
      if (vehicleRoot && vehicleDamage.totalDamagePct > 2) {
        vehicleRoot.rotation.z += Math.sin(vehicleDamage.steeringPullBias * 6) * 0.025 * vehicleDamage.suspension;
      }
      // Subtle water drag on VX-01 inside basin
      const vt = sampleFacilityTerrain(vehicle.x, vehicle.z);
      if (vt.inWater && vehicle.speedAbs > 1.0) {
        vehicle.vx *= 0.992;
        vehicle.vz *= 0.992;
      }
    },

    updateCamera: (camera, dt, vehicle, camDistanceScale) => {
      const cam = getCam();
      const k = 1 - Math.exp(-9.5 * Math.min(0.05, dt));

      // Replay camera override angles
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

      if (controllingVehicleKind === 'vx01' || controllingVehicleKind === 'dirtbike') {
        const isBike = controllingVehicleKind === 'dirtbike';
        const tx = isBike ? playerBike.x : vehicle.x;
        const ty = isBike ? playerBike.y : vehicle.y;
        const tz = isBike ? playerBike.z : vehicle.z;
        const baseHeading = isBike ? playerBike.heading : vehicle.heading;
        const orbitYaw = baseHeading + vehicleLookYaw;
        const lookCos = Math.cos(orbitYaw);
        const lookSin = Math.sin(orbitYaw);
        const hCos = Math.cos(baseHeading);
        const hSin = Math.sin(baseHeading);
        if (cameraFirstPerson) {
          const eyeH = isBike ? 1.48 : 1.18;
          camera.position.set(tx + hCos * 0.25, ty + eyeH, tz + hSin * 0.25);
          camera.lookAt(
            tx + lookCos * 22,
            ty + eyeH - 0.1 - vehicleLookPitch * 12,
            tz + lookSin * 22,
          );
          camera.fov = 72;
        } else {
          const dist = (isBike ? 5.2 : 7.4) * camDistanceScale;
          const height = isBike ? 2.25 : 2.85;
          const desired = new THREE.Vector3(
            tx - lookCos * dist,
            ty + height + vehicleLookPitch * 2.2,
            tz - lookSin * dist,
          );
          camera.position.lerp(desired, k);
          camera.lookAt(
            tx + lookCos * 2.8,
            ty + (isBike ? 1.1 : 1.05) - vehicleLookPitch * 3.0,
            tz + lookSin * 2.8,
          );
          camera.fov = 66;
        }
        camera.updateProjectionMatrix();
        return;
      }

      // On-foot Cam Third-Person / First-Person (smooth ADS zoom when aiming!)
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
      } else {
        const armed = cam.weaponEquipped && !cam.isRagdoll;
        const dist = (armed ? (cam.aiming ? 2.8 : 4.2) : 5.4) * camDistanceScale;
        const height = (armed ? (cam.aiming ? 1.82 : 2.15) : 2.75) - cam.crouchLevel * 0.45;
        // Over-the-right-shoulder offset when armed so crosshair never sits behind Cam's head
        const shoulderSide = armed ? (cam.aiming ? 0.72 : 0.66) : 0;
        const rightX = -sinY * shoulderSide;
        const rightZ = cosY * shoulderSide;
        const desiredX = Math.max(FACILITY_BOUNDS.minX + 1.5, Math.min(FACILITY_BOUNDS.maxX - 1.5, cam.x - cosY * dist + rightX));
        const desiredZ = Math.max(FACILITY_BOUNDS.minZ + 1.5, Math.min(FACILITY_BOUNDS.maxZ - 1.5, cam.z - sinY * dist + rightZ));
        const desired = new THREE.Vector3(desiredX, cam.y + height, desiredZ);
        camera.position.lerp(desired, k);
        camera.lookAt(
          cam.x + cosY * (armed ? 10 : 3.2) + rightX * (armed ? 1.05 : 0),
          cam.y + (armed ? 1.48 : 1.25) - cam.crouchLevel * 0.35 - cam.pitch * (armed ? 6.5 : 4),
          cam.z + sinY * (armed ? 10 : 3.2) + rightZ * (armed ? 1.05 : 0),
        );
      }

      // Smoothly hide/fade NPC nameplates when very close to camera lens so they never obscure the view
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
      if (controllingVehicleKind !== 'none') {
        const exitedKind = controllingVehicleKind;
        controllingVehicleKind = 'none';
        cam.inVehicle = false;
        cam.vehicleSeat = 'none';
        vehicleLookYaw = 0;
        vehicleLookPitch = 0;
        weaponFiringHeld = false;
        if (exitedKind === 'dirtbike') {
          cam.x = playerBike.x - Math.sin(playerBike.heading) * 1.45;
          cam.z = playerBike.z + Math.cos(playerBike.heading) * 1.45;
          cam.yaw = playerBike.heading;
          return 'Exited Dirt Bike';
        }
        cam.x = vehicle.x - Math.sin(vehicle.heading) * 2.2;
        cam.z = vehicle.z + Math.cos(vehicle.heading) * 2.2;
        cam.yaw = vehicle.heading;
        return 'Exited VX-01';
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
      if (nearestPrompt.kind === 'vehicle') {
        weaponFiringHeld = false;
        cam.aiming = false;
        vehicleLookYaw = 0;
        vehicleLookPitch = 0;
        if (nearestPrompt.id === 'bike-player') {
          controllingVehicleKind = 'dirtbike';
          return 'Riding Dirt Bike';
        }
        controllingVehicleKind = 'vx01';
        return 'Driving VX-01';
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
            resetStructuralPanels(panels);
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
      cameraFirstPerson = !cameraFirstPerson;
    },

    lookCamera: (yawDelta, pitchDelta) => {
      if (controllingVehicleKind !== 'none') {
        vehicleLookYaw = wrapAngle(vehicleLookYaw + yawDelta);
        vehicleLookPitch = Math.max(-0.55, Math.min(0.55, vehicleLookPitch + pitchDelta));
        return;
      }
      applyCharacterLook(getCam(), yawDelta, pitchDelta);
    },

    togglePosture: (mode) => {
      const cam = getCam();
      if (cam.inVehicle || cam.isRagdoll) return;
      if (mode === 'crouch') {
        cam.posture = cam.posture === 'crouch' || cam.posture === 'kneel' ? 'idle' : 'kneel';
      } else {
        cam.posture = cam.posture === 'prone' || cam.posture === 'crawl' ? 'idle' : 'prone';
      }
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

    setWeaponFiring: (active) => {
      weaponFiringHeld = active;
    },

    reloadWeapon: () => {
      return triggerCharacterReload(getCam());
    },

    resetExperiment: (vehicle) => {
      const fresh = createInitialRoster();
      roster.splice(0, roster.length, ...fresh);
      resetStructuralPanels(panels);
      resetFacilityInteractions(interactions);
      resetVehicleDamageState(vehicleDamage);
      resetExperimentRecorder(recorder);
      resetDirtBike(playerBike, 1.4, -0.6, -Math.PI * 0.5);
      for (const d of debris) d.active = false;
      controllingVehicleKind = 'none';
      vehicleLookYaw = 0;
      vehicleLookPitch = 0;
      weaponFiringHeld = false;
      vehicle.x = 6;
      vehicle.z = 0;
      vehicle.y = 0;
      vehicle.vx = 0;
      vehicle.vz = 0;
      vehicle.heading = -Math.PI * 0.5;
      vehicle.speed = 0;
      vehicle.speedAbs = 0;
    },

    getSnapshot: (vehicle): RealityLabSnapshot => {
      const cam = getCam();
      const activeX =
        controllingVehicleKind === 'vx01'
          ? vehicle.x
          : controllingVehicleKind === 'dirtbike'
            ? playerBike.x
            : cam.x;
      const activeZ =
        controllingVehicleKind === 'vx01'
          ? vehicle.z
          : controllingVehicleKind === 'dirtbike'
            ? playerBike.z
            : cam.z;
      const terr = sampleFacilityTerrain(activeX, activeZ);
      const endT = recorder.frames.length > 0 ? recorder.frames[recorder.frames.length - 1].t : 0;
      return {
        controllingVehicle: controllingVehicleKind !== 'none',
        controllingVehicleKind,
        cameraFirstPerson,
        posture: cam.posture,
        surfaceLabel: terr.spec.label,
        inWater: terr.inWater,
        interactionLabel: nearestPrompt?.label ?? null,
        interactionKind: nearestPrompt?.kind ?? null,
        interactionTargetId: nearestPrompt?.id ?? null,
        weaponEquipped: cam.weaponEquipped,
        aiming: cam.aiming,
        ammo: cam.ammo,
        reloading: cam.reloadTimer > 0,
        bikeSpeedKmh: Math.round(playerBike.speedAbs * 3.6),
        bikeLeanDeg: Math.round((playerBike.leanAngle * 180) / Math.PI),
        bikeFallen: playerBike.fallen,
        activeNpcs: roster.slice(1).map((n) => ({
          id: n.id,
          name: n.name,
          role: n.role,
          posture: n.posture,
          status: n.statusText,
        })),
        vehicleDamagePct: vehicleDamage.totalDamagePct,
        paused: recorder.paused,
        replaying: recorder.replaying,
        speedScale: recorder.speedScale,
        replayCamera: recorder.replayCamera,
        replayFrames: recorder.frames.length,
        replayProgress: endT > 0 ? Math.min(1, recorder.replayTime / endT) : 0,
        showDiagnostics: recorder.showDiagnostics,
        metrics: { ...recorder.metrics },
      };
    },

    dispose: () => {
      charRigs.forEach((r) => r.dispose());
      disposables.forEach((d) => d.dispose());
    },
  };
}

export { triggerRagdoll };

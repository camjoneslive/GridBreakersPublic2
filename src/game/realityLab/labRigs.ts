import * as THREE from 'three';
import { VehicleDamageState } from './vehicleDamageCore';

/**
 * Detailed fictional tactical carbine rifle rig:
 * receiver, upper rail, vented handguard, fluted barrel, muzzle brake,
 * adjustable stock/buttpad, angled foregrip, pistol grip, curved magazine,
 * holo optic sight with tinted lens, ejection port, and layered muzzle flash.
 */
export function buildDetailedRifleRig(
  accentMat: THREE.Material,
  disposables: Array<{ dispose: () => void }>,
): { group: THREE.Group; muzzleFlash: THREE.Mesh } {
  const mkMat = (color: number, roughness: number, metalness: number, opts?: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...opts });
    disposables.push(m);
    return m;
  };
  const mkBox = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    return mesh;
  };

  const polymerMat = mkMat(0x1b2027, 0.56, 0.14);
  const receiverMat = mkMat(0x28303b, 0.36, 0.68);
  const gunmetalMat = mkMat(0x475569, 0.28, 0.88);
  const lensMat = mkMat(0x38bdf8, 0.08, 0.3, { transparent: true, opacity: 0.72, emissive: 0x0284c7, emissiveIntensity: 0.8 });

  const group = new THREE.Group();
  // Upper & lower receiver + ejection port
  group.add(mkBox(0.32, 0.095, 0.068, receiverMat, 0.0, 0.0, 0));
  group.add(mkBox(0.28, 0.022, 0.048, gunmetalMat, 0.04, 0.056, 0)); // picatinny top rail
  group.add(mkBox(0.08, 0.032, 0.012, gunmetalMat, 0.05, 0.01, 0.036)); // ejection port
  // Vented handguard & barrel assembly
  group.add(mkBox(0.28, 0.072, 0.062, polymerMat, 0.28, 0.008, 0));
  const barrelGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.28, 8);
  disposables.push(barrelGeo);
  const barrel = new THREE.Mesh(barrelGeo, gunmetalMat);
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(0.50, 0.012, 0);
  group.add(barrel);
  // Slotted muzzle brake
  const brake = mkBox(0.075, 0.044, 0.044, gunmetalMat, 0.65, 0.012, 0);
  group.add(brake);
  // Angled foregrip
  const foregrip = mkBox(0.055, 0.11, 0.038, polymerMat, 0.28, -0.065, 0);
  foregrip.rotation.z = 0.3;
  group.add(foregrip);
  // Ergonomic pistol grip
  const grip = mkBox(0.055, 0.13, 0.044, polymerMat, -0.10, -0.08, 0);
  grip.rotation.z = -0.26;
  group.add(grip);
  // Curved tactical magazine
  const magTop = mkBox(0.068, 0.10, 0.044, accentMat, 0.09, -0.075, 0);
  magTop.rotation.z = 0.1;
  const magBot = mkBox(0.068, 0.095, 0.044, polymerMat, 0.11, -0.155, 0);
  magBot.rotation.z = 0.24;
  group.add(magTop, magBot);
  // Adjustable stock & recoil buttpad
  const bufferTube = mkBox(0.18, 0.038, 0.038, gunmetalMat, -0.24, 0.018, 0);
  const stockBody = mkBox(0.18, 0.095, 0.046, polymerMat, -0.32, 0.002, 0);
  const buttpad = mkBox(0.025, 0.125, 0.052, mkMat(0x0f1216, 0.9, 0.02), -0.41, -0.01, 0);
  group.add(bufferTube, stockBody, buttpad);
  // Holo optic sight frame + lens
  const opticBase = mkBox(0.11, 0.024, 0.046, receiverMat, 0.02, 0.076, 0);
  const opticHoodL = mkBox(0.09, 0.048, 0.009, polymerMat, 0.02, 0.105, -0.02);
  const opticHoodR = mkBox(0.09, 0.048, 0.009, polymerMat, 0.02, 0.105, 0.02);
  const opticTop = mkBox(0.09, 0.009, 0.049, polymerMat, 0.02, 0.128, 0);
  const opticLens = mkBox(0.008, 0.038, 0.036, lensMat, 0.02, 0.105, 0);
  group.add(opticBase, opticHoodL, opticHoodR, opticTop, opticLens);

  // Layered muzzle flash star cone
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffcf56,
    transparent: true,
    opacity: 0.92,
  });
  disposables.push(flashMat);
  const flashGeo = new THREE.OctahedronGeometry(0.11, 0);
  disposables.push(flashGeo);
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.scale.set(1.9, 0.75, 0.75);
  muzzleFlash.position.set(0.79, 0.012, 0);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  return { group, muzzleFlash };
}

export interface DirtBikeRig {
  root: THREE.Group;
  body: THREE.Group;
  forkPivot: THREE.Group;
  frontWheel: THREE.Group;
  rearWheel: THREE.Group;
  brakeLight: THREE.Mesh;
}

/**
 * Dual-seat motocross dirt bike rig with modeled rear pillion pad & passenger footpegs
 * so Elena rides visibly behind Cam with zero clipping or floating!
 */
export function createDirtBikeRig(
  primaryColor: number,
  disposables: Array<{ dispose: () => void }>,
): DirtBikeRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const mkMat = (color: number, roughness = 0.5, metalness = 0.28, opts?: THREE.MeshStandardMaterialParameters) => {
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

  const frameMat = mkMat(0x1e242c, 0.42, 0.72);
  const paintMat = mkMat(primaryColor, 0.28, 0.24);
  const seatMat = mkMat(0x17191d, 0.88, 0.02);
  const pillionMat = mkMat(0x272a30, 0.82, 0.04);
  const rubberMat = mkMat(0x121417, 0.92, 0.02);
  const rimMat = mkMat(0xd1d5db, 0.24, 0.88);
  const exhaustMat = mkMat(0x9ca3af, 0.28, 0.82);

  // Chassis spine, engine block, tank shrouds, dual-seat (driver + pillion pad!)
  body.add(mkMesh(new THREE.BoxGeometry(1.12, 0.24, 0.26), frameMat, -0.08, 0.62, 0));
  body.add(mkMesh(new THREE.BoxGeometry(0.42, 0.34, 0.28), mkMat(0x374151, 0.45, 0.65), 0.0, 0.46, 0)); // engine
  body.add(mkMesh(new THREE.BoxGeometry(0.56, 0.24, 0.34), paintMat, 0.16, 0.80, 0)); // tank/shroud
  body.add(mkMesh(new THREE.BoxGeometry(0.56, 0.10, 0.24), seatMat, -0.18, 0.83, 0)); // rider saddle
  body.add(mkMesh(new THREE.BoxGeometry(0.42, 0.11, 0.24), pillionMat, -0.66, 0.89, 0)); // rear passenger pillion!
  // Rear passenger grab strap & fold-out footpegs for Elena
  body.add(mkMesh(new THREE.BoxGeometry(0.05, 0.06, 0.28), frameMat, -0.86, 0.94, 0));
  body.add(mkMesh(new THREE.BoxGeometry(0.06, 0.04, 0.48), exhaustMat, -0.62, 0.44, 0));
  // Rider footpegs
  body.add(mkMesh(new THREE.BoxGeometry(0.06, 0.04, 0.44), exhaustMat, -0.08, 0.34, 0));
  // Rear tail fender & brake light
  const tailFender = mkMesh(new THREE.BoxGeometry(0.46, 0.07, 0.20), paintMat, -0.92, 0.83, 0);
  tailFender.rotation.z = 0.18;
  body.add(tailFender);
  const brakeLight = mkMesh(
    new THREE.BoxGeometry(0.04, 0.06, 0.14),
    mkMat(0xef4444, 0.2, 0.1, { emissive: 0x991b1b, emissiveIntensity: 0.9 }),
    -1.12,
    0.87,
    0,
  );
  body.add(brakeLight);
  // Muffler, exhaust header, chain guard, rear sprocket & articulated swingarm shock!
  const headerPipe = mkMesh(new THREE.CylinderGeometry(0.024, 0.028, 0.52, 8), exhaustMat, 0.18, 0.42, 0.14);
  headerPipe.rotation.z = 0.92;
  body.add(headerPipe);
  const muffler = mkMesh(new THREE.CylinderGeometry(0.052, 0.058, 0.58, 10), exhaustMat, -0.58, 0.58, 0.17);
  muffler.rotation.z = Math.PI / 2 - 0.18;
  body.add(muffler);
  body.add(mkMesh(new THREE.BoxGeometry(0.72, 0.08, 0.24), frameMat, -0.44, 0.38, 0)); // swingarm
  // Chain & rear sprocket (left side -Z)
  const sprocket = mkMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.022, 12), exhaustMat, -0.76, 0.33, -0.105);
  sprocket.rotation.x = Math.PI / 2;
  body.add(sprocket);
  body.add(mkMesh(new THREE.BoxGeometry(0.68, 0.036, 0.018), mkMat(0x27272a, 0.6, 0.7), -0.44, 0.40, -0.105));
  // Visible red rear mono-shock spring!
  const rearShock = mkMesh(new THREE.CylinderGeometry(0.036, 0.036, 0.36, 8), mkMat(0xdc2626, 0.38, 0.42), -0.32, 0.54, 0);
  rearShock.rotation.z = 0.35;
  body.add(rearShock);
  // Radiator shrouds
  body.add(mkMesh(new THREE.BoxGeometry(0.28, 0.28, 0.40), paintMat, 0.34, 0.70, 0));

  // Rear knobby tire + brake disc
  const rearWheel = new THREE.Group();
  rearWheel.position.set(-0.76, 0.33, 0);
  const rTire = mkMesh(new THREE.TorusGeometry(0.28, 0.072, 8, 20), rubberMat);
  const rRim = mkMesh(new THREE.TorusGeometry(0.21, 0.022, 6, 18), rimMat);
  const rHub = mkMesh(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 10), rimMat);
  rHub.rotation.x = Math.PI / 2;
  const rDisc = mkMesh(new THREE.CylinderGeometry(0.13, 0.13, 0.012, 12), exhaustMat, 0, 0, 0.09);
  rDisc.rotation.x = Math.PI / 2;
  rearWheel.add(rTire, rRim, rHub, rDisc);
  body.add(rearWheel);

  // Steering USD Gold/Chrome fork pivot (turns left/right cleanly)
  const forkPivot = new THREE.Group();
  forkPivot.position.set(0.48, 0.88, 0);
  body.add(forkPivot);
  const goldForkMat = mkMat(0xd97706, 0.24, 0.82);
  const forkL = mkMesh(new THREE.CylinderGeometry(0.030, 0.026, 0.42, 8), goldForkMat, 0.06, -0.10, -0.11);
  forkL.rotation.z = 0.42;
  const forkLowL = mkMesh(new THREE.CylinderGeometry(0.022, 0.022, 0.38, 8), exhaustMat, 0.18, -0.38, -0.11);
  forkLowL.rotation.z = 0.42;
  const forkR = forkL.clone();
  forkR.position.z = 0.11;
  const forkLowR = forkLowL.clone();
  forkLowR.position.z = 0.11;
  const handlebar = mkMesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 8), frameMat, -0.02, 0.18, 0);
  handlebar.rotation.x = Math.PI / 2;
  const dashPod = mkMesh(new THREE.BoxGeometry(0.08, 0.055, 0.18), mkMat(0x0284c7, 0.2, 0.3, { emissive: 0x0ea5e9, emissiveIntensity: 0.9 }), 0.08, 0.19, 0);
  const handGripL = mkMesh(new THREE.CylinderGeometry(0.028, 0.028, 0.14, 8), rubberMat, -0.02, 0.18, -0.35);
  handGripL.rotation.x = Math.PI / 2;
  const handGripR = handGripL.clone();
  handGripR.position.z = 0.35;
  const fender = mkMesh(new THREE.BoxGeometry(0.46, 0.06, 0.17), paintMat, 0.28, -0.12, 0);
  fender.rotation.z = -0.12;
  const headlight = mkMesh(
    new THREE.BoxGeometry(0.06, 0.12, 0.14),
    mkMat(0xe0f2fe, 0.15, 0.1, { emissive: 0xbae6fd, emissiveIntensity: 1.5 }),
    0.16,
    0.04,
    0,
  );
  forkPivot.add(forkL, forkLowL, forkR, forkLowR, handlebar, dashPod, handGripL, handGripR, fender, headlight);

  const frontWheel = new THREE.Group();
  frontWheel.position.set(0.24, -0.55, 0);
  const fTire = mkMesh(new THREE.TorusGeometry(0.29, 0.064, 8, 18), rubberMat);
  const fRim = mkMesh(new THREE.TorusGeometry(0.22, 0.02, 6, 16), rimMat);
  const fHub = mkMesh(new THREE.CylinderGeometry(0.075, 0.075, 0.12, 10), rimMat);
  fHub.rotation.x = Math.PI / 2;
  frontWheel.add(fTire, fRim, fHub);
  forkPivot.add(frontWheel);

  // Subtle grounded contact shadow disc
  const shGeo = new THREE.CircleGeometry(0.82, 16);
  const shMat = new THREE.MeshBasicMaterial({ color: 0x090d12, transparent: true, opacity: 0.34, depthWrite: false });
  disposables.push(shGeo, shMat);
  const shadow = new THREE.Mesh(shGeo, shMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  return { root, body, forkPivot, frontWheel, rearWheel, brakeLight };
}

export interface PersistentCarDamageOverlay {
  group: THREE.Group;
  frontBumperBar: THREE.Mesh;
  rearBumperBar: THREE.Mesh;
  hoodDent: THREE.Mesh;
  crackedGlass: THREE.Mesh;
  leftDent: THREE.Mesh;
  rightDent: THREE.Mesh;
  sync: (dmg: VehicleDamageState) => void;
}

/**
 * Physical persistent deformation overlays mounted on cars (VX-01 and Marcus's GT)
 * driven directly by live VehicleDamageState values!
 */
export function createCarDamageOverlay(
  disposables: Array<{ dispose: () => void }>,
): PersistentCarDamageOverlay {
  const group = new THREE.Group();
  const mkMat = (color: number, roughness: number, metalness: number, opts?: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...opts });
    disposables.push(m);
    return m;
  };
  const mkBox = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    disposables.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  };

  const dentMat = mkMat(0x1f242c, 0.78, 0.35);
  const crackMat = mkMat(0xe0f2fe, 0.14, 0.25, { transparent: true, opacity: 0.0 });
  const scrapeMat = mkMat(0x334155, 0.65, 0.45);

  const frontBumperBar = mkBox(0.24, 0.28, 1.88, scrapeMat, 2.28, 0.38, 0);
  const rearBumperBar = mkBox(0.22, 0.28, 1.84, scrapeMat, -2.26, 0.42, 0);
  const hoodDent = mkBox(1.15, 0.08, 1.38, dentMat, 1.25, 0.79, 0);
  const crackedGlass = mkBox(0.85, 0.04, 1.42, crackMat, 0.35, 1.07, 0);
  crackedGlass.rotation.z = -0.44;
  const leftDent = mkBox(1.4, 0.32, 0.08, dentMat, 0.0, 0.62, -0.97);
  const rightDent = mkBox(1.4, 0.32, 0.08, dentMat, 0.0, 0.62, 0.97);

  frontBumperBar.visible = false;
  rearBumperBar.visible = false;
  hoodDent.visible = false;
  crackedGlass.visible = false;
  leftDent.visible = false;
  rightDent.visible = false;

  group.add(frontBumperBar, rearBumperBar, hoodDent, crackedGlass, leftDent, rightDent);

  return {
    group,
    frontBumperBar,
    rearBumperBar,
    hoodDent,
    crackedGlass,
    leftDent,
    rightDent,
    sync: (dmg) => {
      // Front bumper crunches crooked, then detaches completely when destroyed
      frontBumperBar.visible = dmg.frontBumper > 0.15 && !dmg.frontBumperDetached;
      if (frontBumperBar.visible) {
        frontBumperBar.position.x = 2.28 - dmg.frontBumper * 0.18;
        frontBumperBar.rotation.y = dmg.steeringPullBias * 0.9;
        frontBumperBar.rotation.x = dmg.frontBumper * 0.14;
      }
      rearBumperBar.visible = dmg.rearBumper > 0.15 && !dmg.rearBumperDetached;
      if (rearBumperBar.visible) {
        rearBumperBar.position.x = -2.26 + dmg.rearBumper * 0.16;
        rearBumperBar.rotation.x = -dmg.rearBumper * 0.12;
      }
      hoodDent.visible = dmg.hood > 0.18;
      if (hoodDent.visible) {
        hoodDent.rotation.z = -dmg.hood * 0.14;
        hoodDent.position.y = 0.79 + dmg.hood * 0.06;
      }
      crackedGlass.visible = dmg.glass > 0.2;
      if (crackedGlass.visible) {
        const gm = crackedGlass.material as THREE.MeshStandardMaterial;
        gm.opacity = dmg.glassShattered ? 0.15 : Math.min(0.68, dmg.glass * 0.8);
      }
      leftDent.visible = dmg.leftDoor > 0.18;
      if (leftDent.visible) leftDent.position.z = -0.97 + dmg.leftDoor * 0.09;
      rightDent.visible = dmg.rightDoor > 0.18;
      if (rightDent.visible) rightDent.position.z = 0.97 - dmg.rightDoor * 0.09;
    },
  };
}

export interface WheelPivotRig {
  steerPivot: THREE.Group;
  spinPivot: THREE.Group;
  tireMesh: THREE.Mesh;
}

export interface MarcusCarRig {
  root: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Mesh[];
  wheelPivots: WheelPivotRig[];
  brakeLights: THREE.Mesh;
  damageOverlay: PersistentCarDamageOverlay;
}

/**
 * Independent 3D muscle-coupe rig for Marcus's crimson GT with Warhawk-grade
 * 2-node wheel pivots (steerPivot Y -> spinPivot Z -> tireMesh), glowing brake lights,
 * suspension body roll/pitch, and persistent physical damage overlay!
 */
export function createMarcusCarRig(
  disposables: Array<{ dispose: () => void }>,
): MarcusCarRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const mkMat = (color: number, roughness = 0.35, metalness = 0.55, opts?: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...opts });
    disposables.push(m);
    return m;
  };
  const mkBox = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    disposables.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  const paintMat = mkMat(0xbe123c, 0.24, 0.62);
  const trimMat = mkMat(0x181c22, 0.52, 0.45);
  const glassMat = mkMat(0x0f172a, 0.08, 0.3, { transparent: true, opacity: 0.78 });
  const tireMat = mkMat(0x121417, 0.9, 0.04);
  const rimMat = mkMat(0xcbd5e1, 0.26, 0.85);
  const hubMat = mkMat(0x0f172a, 0.42, 0.65);

  body.add(mkBox(4.45, 0.52, 1.92, paintMat, 0, 0.52, 0));
  body.add(mkBox(4.62, 0.14, 1.96, trimMat, 0, 0.28, 0)); // splitter & skirts
  body.add(mkBox(1.85, 0.46, 1.56, glassMat, -0.25, 0.98, 0)); // greenhouse
  body.add(mkBox(1.18, 0.08, 1.58, paintMat, -0.32, 1.22, 0)); // roof panel
  body.add(mkBox(0.32, 0.10, 1.88, trimMat, -2.06, 0.94, 0)); // ducktail spoiler
  // Headlights
  body.add(mkBox(0.08, 0.12, 0.42, mkMat(0xe0f2fe, 0.1, 0.2, { emissive: 0xbae6fd, emissiveIntensity: 1.8 }), 2.23, 0.54, -0.62));
  body.add(mkBox(0.08, 0.12, 0.42, mkMat(0xe0f2fe, 0.1, 0.2, { emissive: 0xbae6fd, emissiveIntensity: 1.8 }), 2.23, 0.54, 0.62));
  const brakeLights = mkBox(
    0.08,
    0.12,
    1.56,
    mkMat(0xef4444, 0.18, 0.1, { emissive: 0x991b1b, emissiveIntensity: 0.8 }),
    -2.23,
    0.58,
    0,
  );
  body.add(brakeLights);

  const damageOverlay = createCarDamageOverlay(disposables);
  body.add(damageOverlay.group);

  const wheels: THREE.Mesh[] = [];
  const wheelPivots: WheelPivotRig[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 16);
  const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.275, 12);
  const hubGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.295, 10);
  disposables.push(wheelGeo, rimGeo, hubGeo);
  const wPos: Array<[number, number]> = [
    [1.36, -0.92],
    [1.36, 0.92],
    [-1.36, -0.92],
    [-1.36, 0.92],
  ];
  for (const [wx, wz] of wPos) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wx, 0.34, wz);
    const spinPivot = new THREE.Group();
    steerPivot.add(spinPivot);

    const tireMesh = new THREE.Mesh(wheelGeo, tireMat);
    tireMesh.rotation.x = Math.PI / 2;
    tireMesh.castShadow = true;
    tireMesh.add(new THREE.Mesh(rimGeo, rimMat));
    tireMesh.add(new THREE.Mesh(hubGeo, hubMat));
    spinPivot.add(tireMesh);

    root.add(steerPivot);
    wheels.push(tireMesh);
    wheelPivots.push({ steerPivot, spinPivot, tireMesh });
  }

  return { root, body, wheels, wheelPivots, brakeLights, damageOverlay };
}

export interface InterceptorSuvRig {
  root: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Mesh[];
  wheelPivots: WheelPivotRig[];
  brakeLights: THREE.Mesh;
  lightBar: THREE.Mesh;
}

/**
 * Heavy armored tactical SUV rig for Kane (persistent AI bodyguard companion).
 * Matte gunmetal body, push bumper, roof light bar, smoked armored glass, wide tires,
 * and Warhawk-grade 2-node wheel pivots (steerPivot Y -> spinPivot Z -> tireMesh).
 */
export function createInterceptorSuvRig(
  disposables: Array<{ dispose: () => void }>,
): InterceptorSuvRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const mkMat = (color: number, roughness = 0.45, metalness = 0.52, opts?: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...opts });
    disposables.push(m);
    return m;
  };
  const mkBox = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    disposables.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  const armorMat = mkMat(0x1e293b, 0.58, 0.48);
  const trimMat = mkMat(0x0f172a, 0.72, 0.35);
  const glassMat = mkMat(0x090f18, 0.14, 0.42, { transparent: true, opacity: 0.82 });
  const tireMat = mkMat(0x111317, 0.92, 0.04);

  body.add(mkBox(4.78, 0.78, 2.08, armorMat, 0, 0.78, 0)); // lower hull
  body.add(mkBox(4.92, 0.22, 2.12, trimMat, 0, 0.42, 0)); // side rock sliders & bumpers
  body.add(mkBox(3.05, 0.68, 1.88, glassMat, -0.45, 1.48, 0)); // armored cabin
  body.add(mkBox(2.96, 0.12, 1.90, armorMat, -0.48, 1.86, 0)); // roof rack cap
  body.add(mkBox(0.32, 0.46, 1.56, trimMat, 2.48, 0.70, 0)); // bull bar
  // Tactical roof light bar (amber/cyan standby glow)
  const lightBar = mkBox(0.18, 0.10, 1.32, mkMat(0x38bdf8, 0.18, 0.2, { emissive: 0x0ea5e9, emissiveIntensity: 1.4 }), 0.72, 1.97, 0);
  body.add(lightBar);
  // Headlights
  body.add(mkBox(0.08, 0.16, 0.46, mkMat(0xe0f2fe, 0.12, 0.2, { emissive: 0xfef3c7, emissiveIntensity: 1.9 }), 2.39, 0.84, -0.68));
  body.add(mkBox(0.08, 0.16, 0.46, mkMat(0xe0f2fe, 0.12, 0.2, { emissive: 0xfef3c7, emissiveIntensity: 1.9 }), 2.39, 0.84, 0.68));
  const brakeLights = mkBox(0.08, 0.18, 1.72, mkMat(0xef4444, 0.2, 0.1, { emissive: 0x991b1b, emissiveIntensity: 0.9 }), -2.39, 0.88, 0);
  body.add(brakeLights);

  const wheels: THREE.Mesh[] = [];
  const wheelPivots: WheelPivotRig[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.43, 0.43, 0.34, 16);
  const rimGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.355, 12);
  const hubGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.375, 10);
  const rimMat = mkMat(0x94a3b8, 0.28, 0.86);
  const hubMat = mkMat(0x0f172a, 0.42, 0.65);
  const spokeMat = mkMat(0x64748b, 0.32, 0.82);
  const spokeGeo = new THREE.BoxGeometry(0.055, 0.365, 0.48);
  disposables.push(wheelGeo, rimGeo, hubGeo, spokeGeo);
  for (const [wx, wz] of [[1.52, -1.04], [1.52, 1.04], [-1.52, -1.04], [-1.52, 1.04]]) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wx, 0.43, wz);
    const spinPivot = new THREE.Group();
    steerPivot.add(spinPivot);

    const tireMesh = new THREE.Mesh(wheelGeo, tireMat);
    tireMesh.rotation.x = Math.PI / 2;
    tireMesh.castShadow = true;

    const rim = new THREE.Mesh(rimGeo, rimMat);
    tireMesh.add(rim);
    const s1 = new THREE.Mesh(spokeGeo, spokeMat);
    const s2 = new THREE.Mesh(spokeGeo, spokeMat);
    s2.rotation.y = Math.PI / 2;
    tireMesh.add(s1, s2);
    const hub = new THREE.Mesh(hubGeo, hubMat);
    tireMesh.add(hub);

    spinPivot.add(tireMesh);
    root.add(steerPivot);
    wheels.push(tireMesh);
    wheelPivots.push({ steerPivot, spinPivot, tireMesh });
  }

  return { root, body, wheels, wheelPivots, brakeLights, lightBar };
}

/**
 * Pooled instanced particle system for surface dust, mud splashes, sand clouds,
 * water basin spray, engine damage smoke, impact sparks, and bullet puffs.
 */
export interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  grow: number;
  gravity: number;
  life: number;
  maxLife: number;
  color: number;
}

export interface LabParticleSystem {
  mesh: THREE.InstancedMesh;
  spawn: (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: number,
    scale: number,
    maxLife: number,
    gravity?: number,
    grow?: number,
  ) => void;
  update: (dt: number) => void;
  clear: () => void;
}

export function createLabParticleSystem(
  capacity: number,
  disposables: Array<{ dispose: () => void }>,
): LabParticleSystem {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  disposables.push(geo, mat);
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const pool: PooledParticle[] = [];
  for (let i = 0; i < capacity; i++) {
    pool.push({
      active: false,
      x: 0,
      y: -50,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      scale: 0.1,
      grow: 0,
      gravity: 0,
      life: 0,
      maxLife: 1,
      color: 0xffffff,
    });
  }

  let cursor = 0;
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  return {
    mesh,
    spawn: (x, y, z, vx, vy, vz, color, scale, maxLife, gravity = 6, grow = 0.3) => {
      let idx = cursor;
      for (let i = 0; i < pool.length; i++) {
        const cand = (cursor + i) % pool.length;
        if (!pool[cand].active) {
          idx = cand;
          break;
        }
      }
      cursor = (idx + 1) % pool.length;
      const p = pool[idx];
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = vx;
      p.vy = vy;
      p.vz = vz;
      p.color = color;
      p.scale = scale;
      p.maxLife = maxLife;
      p.life = maxLife;
      p.gravity = gravity;
      p.grow = grow;
    },
    update: (dt) => {
      const safeDt = Math.min(0.05, Math.max(0.001, dt));
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (!p.active) {
          dummy.position.set(0, -60, 0);
          dummy.scale.set(0.01, 0.01, 0.01);
        } else {
          p.life -= safeDt;
          if (p.life <= 0) {
            p.active = false;
            dummy.position.set(0, -60, 0);
            dummy.scale.set(0.01, 0.01, 0.01);
          } else {
            p.vy -= p.gravity * safeDt;
            p.x += p.vx * safeDt;
            p.y += p.vy * safeDt;
            p.z += p.vz * safeDt;
            const lifeFrac = p.life / p.maxLife;
            const s = p.scale * (1 + (1 - lifeFrac) * p.grow) * Math.min(1, lifeFrac * 1.4);
            dummy.position.set(p.x, p.y, p.z);
            dummy.rotation.set(p.life * 2, p.life * 3, 0);
            dummy.scale.set(s, s, s);
            tmpColor.setHex(p.color);
            mesh.setColorAt(i, tmpColor);
          }
        }
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    clear: () => {
      for (const p of pool) p.active = false;
    },
  };
}

import * as THREE from 'three';
import { LabLightingPreset, WARHAWK_WHEEL_CORNERS, WarhawkState } from './warhawkCore';

function makeWarhawkSkullArmorTexture(isDoorPanel: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Weathered dark charcoal base
    ctx.fillStyle = '#181a1f';
    ctx.fillRect(0, 0, 512, 256);

    // Splattered aggressive crimson war paint patches
    ctx.fillStyle = '#8b1518';
    ctx.beginPath();
    ctx.moveTo(0, 40);
    ctx.lineTo(290, 12);
    ctx.lineTo(420, 145);
    ctx.lineTo(180, 238);
    ctx.lineTo(0, 195);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(310, 0);
    ctx.lineTo(512, 32);
    ctx.lineTo(485, 195);
    ctx.lineTo(290, 130);
    ctx.closePath();
    ctx.fill();

    // Scratches, rust & mud splatter
    for (let i = 0; i < 65; i++) {
      const sx = (i * 79) % 512;
      const sy = (i * 43) % 256;
      const sw = 12 + (i % 40);
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(215, 222, 232, 0.28)' : i % 2 === 0 ? 'rgba(18, 12, 8, 0.55)' : 'rgba(148, 86, 46, 0.35)';
      ctx.lineWidth = 1.5 + (i % 2);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + sw, sy + ((i % 7) - 3) * 4);
      ctx.stroke();
    }

    // Welded plate seam + rivets
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 496, 240);
    ctx.fillStyle = '#9ca3af';
    for (let rx = 24; rx <= 488; rx += 42) {
      ctx.beginPath();
      ctx.arc(rx, 20, 3.2, 0, Math.PI * 2);
      ctx.arc(rx, 236, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bold tactical white skull decal centered on side/door armor
    const cx = isDoorPanel ? 256 : 240;
    const cy = 122;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#e5e7eb';
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 10;
    // Cranium
    ctx.beginPath();
    ctx.arc(0, -18, 56, Math.PI * 0.9, Math.PI * 0.1, false);
    ctx.lineTo(44, 24);
    ctx.lineTo(28, 62);
    ctx.lineTo(-28, 62);
    ctx.lineTo(-44, 24);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    // Eye sockets & nasal cavity
    ctx.fillStyle = '#14151a';
    ctx.beginPath();
    ctx.ellipse(-22, -6, 16, 12, 0.16, 0, Math.PI * 2);
    ctx.ellipse(22, -6, 16, 12, -0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-9, 26);
    ctx.lineTo(9, 26);
    ctx.closePath();
    ctx.fill();

    // Jagged jaw teeth lines
    ctx.strokeStyle = '#14151a';
    ctx.lineWidth = 5;
    for (let tx = -18; tx <= 18; tx += 9) {
      ctx.beginPath();
      ctx.moveTo(tx, 40);
      ctx.lineTo(tx, 64);
      ctx.stroke();
    }
    // Red war paint slash through eye
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(10, -40);
    ctx.lineTo(36, 22);
    ctx.stroke();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeOffroadTireTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1c1d21';
    ctx.fillRect(0, 0, 256, 128);
    // Deep chevron mud-terrain tread blocks
    ctx.fillStyle = '#2d2f35';
    for (let i = 0; i < 16; i++) {
      const x = i * 16;
      ctx.fillRect(x + 2, 6, 10, 32);
      ctx.fillRect(x + 6, 46, 10, 36);
      ctx.fillRect(x + 2, 90, 10, 32);
    }
    // Subtle desert dust packed in tread grooves
    ctx.fillStyle = 'rgba(138, 114, 82, 0.34)';
    for (let i = 0; i < 16; i++) {
      const x = i * 16;
      ctx.fillRect(x, 38, 16, 7);
      ctx.fillRect(x, 82, 16, 7);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function makeWarhawkDashTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#06131f';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 248, 120);
    // Radar / terrain grid box
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(16, 16, 92, 96);
    ctx.beginPath();
    ctx.arc(62, 64, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(58, 60, 8, 8);
    // Telemetry bars
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(126, 24, 108, 16);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(126, 52, 82, 14);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(126, 78, 96, 14);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPipeBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, Math.max(0.01, len), 8);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

function createCoiloverSpring(matRed: THREE.Material, matChrome: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.62, 8), matChrome);
  shaft.position.y = 0.31;
  g.add(shaft);
  const reservoir = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.30, 10), matRed);
  reservoir.position.y = 0.48;
  g.add(reservoir);
  // 5 bright red helical coil rings
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.017, 6, 14), matRed);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.14 + i * 0.088;
    g.add(ring);
  }
  return g;
}

export interface WarhawkRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  passengerDoorPivot: THREE.Group;
  turretYawPivot: THREE.Group;
  turretPitchPivot: THREE.Group;
  barrelCluster: THREE.Group;
  muzzleFlash: THREE.Group;
  steeringWheel: THREE.Group;
  sync: (state: WarhawkState, lighting: LabLightingPreset) => void;
  dispose: () => void;
}

/**
 * Procedural 3D Mad-Max-inspired Gridbreaker Warhawk armored dune buggy:
 * - Local +X = forward, +Y = up, +Z = right (passenger door side)
 * - Exposed tubular roll cage, weathered crimson/obsidian armor + skull decals
 * - Spiked front ramming bumper + dual red tow shackles
 * - Quad amber headlights + 6-lamp overhead roof light bar
 * - Articulating red coilovers, wishbone A-arms & beadlock deep-tread tires
 * - Open interior with glowing digital dash, steering wheel & twin bucket seats
 * - Hinged passenger door pivot & 6-barrel rotary roof turret with muzzle flash
 */
export function createWarhawkRig(): WarhawkRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const armorTex = makeWarhawkSkullArmorTexture(false);
  const doorArmorTex = makeWarhawkSkullArmorTexture(true);
  const tireTex = makeOffroadTireTexture();
  const dashTex = makeWarhawkDashTexture();

  const matArmorDark = new THREE.MeshStandardMaterial({ color: 0x1c1f25, roughness: 0.52, metalness: 0.62 });
  const matArmorRed = new THREE.MeshStandardMaterial({ color: 0x8f1a1d, roughness: 0.46, metalness: 0.44 });
  const matSkullSide = new THREE.MeshStandardMaterial({ map: armorTex, roughness: 0.55, metalness: 0.42 });
  const matSkullDoor = new THREE.MeshStandardMaterial({ map: doorArmorTex, roughness: 0.55, metalness: 0.42 });
  const matRollCage = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.48, metalness: 0.72 });
  const matRawSteel = new THREE.MeshStandardMaterial({ color: 0x626973, roughness: 0.36, metalness: 0.84 });
  const matChrome = new THREE.MeshStandardMaterial({ color: 0xd0d6de, roughness: 0.22, metalness: 0.92 });
  const matExhaust = new THREE.MeshStandardMaterial({ color: 0x5c4c40, roughness: 0.58, metalness: 0.72 });
  const matCoilRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32, metalness: 0.52 });
  const matTire = new THREE.MeshStandardMaterial({ map: tireTex, roughness: 0.94, metalness: 0.04 });
  const matRim = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.46, metalness: 0.76 });
  const matSeat = new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.72, metalness: 0.12 });
  const matCargo = new THREE.MeshStandardMaterial({ color: 0x4b5342, roughness: 0.86, metalness: 0.06 });
  const matFuelCan = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55, metalness: 0.25 });
  const matDashScreen = new THREE.MeshStandardMaterial({
    map: dashTex,
    emissive: 0x1ea8e8,
    emissiveMap: dashTex,
    emissiveIntensity: 1.4,
    roughness: 0.22,
  });
  const matAmberLamp = new THREE.MeshStandardMaterial({
    color: 0xffd580,
    emissive: 0xffa726,
    emissiveIntensity: 2.2,
    roughness: 0.18,
  });
  const matBrakeLamp = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.0,
    roughness: 0.25,
  });
  const matFlash = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // --- Lower armored chassis tub & skid belly plate ---
  const tub = new THREE.Mesh(new THREE.BoxGeometry(3.48, 0.32, 1.56), matArmorDark);
  tub.position.set(-0.08, 0.52, 0);
  tub.castShadow = true;
  tub.receiveShadow = true;
  bodyGroup.add(tub);

  const bellyPlate = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.09, 1.12), matRawSteel);
  bellyPlate.position.set(0.05, 0.34, 0);
  bodyGroup.add(bellyPlate);

  // Sloped armored hood + red center rib + side vent panels
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.14, 1.18), matArmorRed);
  hood.position.set(1.24, 1.04, 0);
  hood.rotation.z = -0.22;
  hood.castShadow = true;
  bodyGroup.add(hood);

  const hoodScoop = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.56), matArmorDark);
  hoodScoop.position.set(1.16, 1.14, 0);
  hoodScoop.rotation.z = -0.20;
  bodyGroup.add(hoodScoop);

  // Radiator grill frame inside nose
  const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 1.04), matArmorDark);
  radiator.position.set(1.96, 0.80, 0);
  bodyGroup.add(radiator);

  // Front armored flared fender arches (leaving wheels proudly exposed!)
  for (const side of [-1, 1]) {
    const fFender = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 0.34), matArmorRed);
    fFender.position.set(1.52, 1.06, side * 0.84);
    fFender.rotation.z = -0.18;
    bodyGroup.add(fFender);

    const rFender = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.12, 0.36), matArmorDark);
    rFender.position.set(-1.58, 1.12, side * 0.86);
    rFender.rotation.z = 0.08;
    bodyGroup.add(rFender);
  }

  // --- Aggressive Spiked Front Ramming Bumper + Dual Red Tow Shackles ---
  const ramBeam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 2.02), matArmorDark);
  ramBeam.position.set(2.14, 0.64, 0);
  ramBeam.castShadow = true;
  bodyGroup.add(ramBeam);

  const ramSkid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.10, 1.48), matRawSteel);
  ramSkid.position.set(2.08, 0.40, 0);
  ramSkid.rotation.z = 0.46;
  bodyGroup.add(ramSkid);

  // 7 tapered steel ramming spikes across front plow
  const spikeGeo = new THREE.ConeGeometry(0.068, 0.56, 6);
  spikeGeo.rotateZ(-Math.PI * 0.5);
  for (let i = -3; i <= 3; i++) {
    const spike = new THREE.Mesh(spikeGeo, matRawSteel);
    spike.position.set(2.48 - Math.abs(i) * 0.03, 0.64 - (i % 2 === 0 ? 0.05 : -0.05), i * 0.25);
    spike.rotation.z = 0.08;
    spike.castShadow = true;
    bodyGroup.add(spike);
  }

  // Dual bright red D-ring tow shackles
  for (const side of [-1, 1]) {
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.024, 6, 12, Math.PI * 1.4), matCoilRed);
    shackle.position.set(2.30, 0.72, side * 0.52);
    shackle.rotation.y = Math.PI * 0.5;
    shackle.rotation.x = Math.PI * 0.25;
    bodyGroup.add(shackle);
  }

  // --- Side Armor Flanks w/ Iconic Skull Decal + Hinged Passenger Door ---
  // Driver left side (-Z) fixed armored panel w/ skull decal
  const driverPanel = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.64, 0.08), matSkullSide);
  driverPanel.position.set(0.02, 0.76, -0.82);
  driverPanel.castShadow = true;
  bodyGroup.add(driverPanel);

  // Passenger right side (+Z) HINGED DOOR pivoted at front A-pillar edge!
  const passengerDoorPivot = new THREE.Group();
  passengerDoorPivot.position.set(0.72, 0.76, 0.82);
  const passengerDoorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.40, 0.64, 0.08), matSkullDoor);
  passengerDoorMesh.position.set(-0.70, 0, 0);
  passengerDoorMesh.castShadow = true;
  passengerDoorPivot.add(passengerDoorMesh);
  // Door roll-bar lip + latch handle
  const doorBar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.34, 8), matRollCage);
  doorBar.rotation.z = Math.PI * 0.5;
  doorBar.position.set(-0.70, 0.34, 0.02);
  passengerDoorPivot.add(doorBar);
  const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.08), matRawSteel);
  doorHandle.position.set(-1.18, 0.14, 0.06);
  passengerDoorPivot.add(doorHandle);
  bodyGroup.add(passengerDoorPivot);

  // Side armor rear quarter plates & twin side exhaust pipes w/ heat shields
  for (const side of [-1, 1]) {
    const rearQuarter = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.56, 0.10), matArmorRed);
    rearQuarter.position.set(-1.18, 0.78, side * 0.82);
    bodyGroup.add(rearQuarter);

    const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 1.88, 10), matExhaust);
    exhaustPipe.rotation.z = Math.PI * 0.5;
    exhaustPipe.position.set(-0.32, 0.45, side * 0.94);
    exhaustPipe.castShadow = true;
    bodyGroup.add(exhaustPipe);

    const heatShield = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.11, 0.06), matRawSteel);
    heatShield.position.set(0.02, 0.46, side * 0.99);
    bodyGroup.add(heatShield);
  }

  // --- Rear Cargo Deck, Fuel Cans, Field Packs & Brake Light Bar ---
  const engineDeck = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.44, 1.34), matArmorDark);
  engineDeck.position.set(-1.42, 0.84, 0);
  engineDeck.castShadow = true;
  bodyGroup.add(engineDeck);

  // Twin red fuel jerry cans & strapped packs on rear sides
  for (const side of [-1, 1]) {
    const fuelCan = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.24), matFuelCan);
    fuelCan.position.set(-1.78, 1.18, side * 0.62);
    fuelCan.castShadow = true;
    bodyGroup.add(fuelCan);

    const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.62, 8), matCargo);
    pack.rotation.z = Math.PI * 0.5;
    pack.position.set(-1.26, 1.24, side * 0.68);
    pack.castShadow = true;
    bodyGroup.add(pack);
  }

  // Rear red LED brake light bar
  const brakeBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.10, 1.24), matBrakeLamp);
  brakeBar.position.set(-2.14, 0.96, 0);
  bodyGroup.add(brakeBar);

  // --- Exposed Welded Tubular Roll Cage (iconic Dune Buggy silhouette!) ---
  const cageNodes: Record<string, THREE.Vector3> = {
    flBase: new THREE.Vector3(1.88, 0.72, -0.58),
    frBase: new THREE.Vector3(1.88, 0.72, 0.58),
    alBase: new THREE.Vector3(0.76, 1.06, -0.78),
    arBase: new THREE.Vector3(0.76, 1.06, 0.78),
    alTop: new THREE.Vector3(0.24, 1.78, -0.68),
    arTop: new THREE.Vector3(0.24, 1.78, 0.68),
    rlTop: new THREE.Vector3(-0.92, 1.76, -0.68),
    rrTop: new THREE.Vector3(-0.92, 1.76, 0.68),
    rlRear: new THREE.Vector3(-2.06, 1.02, -0.68),
    rrRear: new THREE.Vector3(-2.06, 1.02, 0.68),
  };
  const cagePairs: Array<[string, string, number]> = [
    ['alBase', 'alTop', 0.042], ['arBase', 'arTop', 0.042],
    ['alTop', 'arTop', 0.040], ['rlTop', 'rrTop', 0.040],
    ['alTop', 'rlTop', 0.042], ['arTop', 'rrTop', 0.042],
    ['alTop', 'rrTop', 0.030], ['arTop', 'rlTop', 0.030], // roof X-brace
    ['rlTop', 'rlRear', 0.040], ['rrTop', 'rrRear', 0.040],
    ['rlRear', 'rrRear', 0.038],
    ['alBase', 'flBase', 0.034], ['arBase', 'frBase', 0.034],
    ['flBase', 'frBase', 0.034],
    ['alBase', 'rlTop', 0.028], ['arBase', 'rrTop', 0.028],
  ];
  for (const [a, b, rad] of cagePairs) {
    bodyGroup.add(createPipeBetween(cageNodes[a], cageNodes[b], rad, matRollCage));
  }

  // --- Quad Recessed Amber Headlights + 6-Lamp Overhead Roof Light Bar ---
  const headFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 1.08), matArmorDark);
  headFrame.position.set(1.98, 0.90, 0);
  bodyGroup.add(headFrame);
  for (const lz of [-0.38, -0.20, 0.20, 0.38]) {
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.06, 12), matAmberLamp);
    lens.rotation.z = Math.PI * 0.5;
    lens.position.set(2.06, 0.90, lz);
    bodyGroup.add(lens);
  }

  const lightBarMount = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 1.38), matArmorDark);
  lightBarMount.position.set(0.32, 1.88, 0);
  bodyGroup.add(lightBarMount);
  const lampRefs: THREE.MeshStandardMaterial[] = [matAmberLamp];
  for (let i = 0; i < 6; i++) {
    const lz = -0.54 + i * 0.216;
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.078, 0.12, 10), matArmorDark);
    housing.rotation.z = Math.PI * 0.5;
    housing.position.set(0.36, 1.92, lz);
    bodyGroup.add(housing);
    const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.074, 10), matAmberLamp);
    bulb.rotation.y = Math.PI * 0.5;
    bulb.position.set(0.425, 1.92, lz);
    bodyGroup.add(bulb);
  }

  // --- Open Interior Detail (dashboard, cyan screen, turning steering wheel, console, twin bucket seats) ---
  const dashCowl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.26, 1.44), matArmorDark);
  dashCowl.position.set(0.56, 1.02, 0);
  bodyGroup.add(dashCowl);

  const dashScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.19), matDashScreen);
  dashScreen.rotation.y = -Math.PI * 0.5;
  dashScreen.position.set(0.33, 1.03, 0.0);
  bodyGroup.add(dashScreen);

  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.24, 0.26), matArmorDark);
  consoleBox.position.set(0.02, 0.72, 0);
  bodyGroup.add(consoleBox);

  const shifter = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.26, 6), matChrome);
  shifter.position.set(0.20, 0.94, 0);
  bodyGroup.add(shifter);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0.30, 1.04, -0.44);
  steeringWheel.rotation.z = 0.28;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.022, 8, 18), matSeat);
  wheelRim.rotation.y = Math.PI * 0.5;
  steeringWheel.add(wheelRim);
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.032, 0.29), matRawSteel);
  steeringWheel.add(spoke);
  bodyGroup.add(steeringWheel);

  // Twin bolstered racing bucket seats
  for (const side of [-1, 1]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.10, 0.44), matSeat);
    base.position.set(0.02, 0.72, side * 0.44);
    bodyGroup.add(base);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.68, 0.42), matSeat);
    back.position.set(-0.22, 1.06, side * 0.44);
    back.rotation.z = 0.18;
    bodyGroup.add(back);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.20, 0.28), matArmorRed);
    trim.position.set(-0.22, 1.24, side * 0.44);
    trim.rotation.z = 0.18;
    bodyGroup.add(trim);
  }

  // Elevated rear gunner stand/ring platform
  const gunnerRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.042, 8, 18), matRollCage);
  gunnerRing.rotation.x = Math.PI * 0.5;
  gunnerRing.position.set(-0.34, 1.76, 0);
  bodyGroup.add(gunnerRing);

  // --- Articulated 4-Corner Off-Road Suspension (Visible Red Coilovers + A-Arms + Beadlock Tires) ---
  interface WheelRigParts {
    steerPivot: THREE.Group;
    spinPivot: THREE.Group;
    upperArm: THREE.Mesh;
    lowerArm: THREE.Mesh;
    coilover: THREE.Group;
    corner: typeof WARHAWK_WHEEL_CORNERS[number];
  }
  const wheels: WheelRigParts[] = [];
  const tireGeo = new THREE.CylinderGeometry(0.50, 0.50, 0.38, 22);
  tireGeo.rotateX(Math.PI * 0.5);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.40, 14);
  rimGeo.rotateX(Math.PI * 0.5);
  const beadlockGeo = new THREE.TorusGeometry(0.27, 0.028, 6, 16);
  const hubGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.43, 8);
  hubGeo.rotateX(Math.PI * 0.5);

  for (const corner of WARHAWK_WHEEL_CORNERS) {
    const side = Math.sign(corner.localZ);
    const steerPivot = new THREE.Group();
    steerPivot.position.set(corner.localX, 0.50, corner.localZ);
    root.add(steerPivot);

    const spinPivot = new THREE.Group();
    steerPivot.add(spinPivot);

    const tire = new THREE.Mesh(tireGeo, matTire);
    tire.castShadow = true;
    tire.receiveShadow = true;
    spinPivot.add(tire);

    const rim = new THREE.Mesh(rimGeo, matRim);
    spinPivot.add(rim);

    const beadlock = new THREE.Mesh(beadlockGeo, matRawSteel);
    beadlock.position.z = side * 0.19;
    spinPivot.add(beadlock);

    const hub = new THREE.Mesh(hubGeo, matCoilRed);
    spinPivot.add(hub);

    // Visible upper & lower A-arm wishbones anchored from chassis frame out to hub
    const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.56), matRollCage);
    const lowerArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.62), matRawSteel);
    bodyGroup.add(upperArm);
    bodyGroup.add(lowerArm);

    // Visible red coilover spring + damper piston angled from shock tower to lower arm
    const coilover = createCoiloverSpring(matCoilRed, matChrome);
    bodyGroup.add(coilover);

    wheels.push({ steerPivot, spinPivot, upperArm, lowerArm, coilover, corner });
  }

  // --- Roof/Rear 6-Barrel Rotary Minigun Turret ---
  const turretYawPivot = new THREE.Group();
  turretYawPivot.position.set(-0.34, 1.84, 0);
  bodyGroup.add(turretYawPivot);

  const turretPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.24, 10), matArmorDark);
  turretYawPivot.add(turretPedestal);

  const turretPitchPivot = new THREE.Group();
  turretPitchPivot.position.set(0, 0.14, 0);
  turretYawPivot.add(turretPitchPivot);

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.24), matArmorDark);
  receiver.castShadow = true;
  turretPitchPivot.add(receiver);

  const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.18), matCargo);
  ammoBox.position.set(-0.08, -0.10, -0.22);
  turretPitchPivot.add(ammoBox);

  // Rear twin spade handles
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 6), matRollCage);
    grip.position.set(-0.34, 0, side * 0.09);
    turretPitchPivot.add(grip);
  }

  // Spinning 6-barrel cluster with thermal heat glow material
  const barrelHeatMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.34,
    metalness: 0.86,
    emissive: 0xff5a1f,
    emissiveIntensity: 0,
  });
  const barrelCluster = new THREE.Group();
  barrelCluster.position.set(0.28, 0.02, 0);
  turretPitchPivot.add(barrelCluster);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.24, 6), barrelHeatMat);
    barrel.rotation.z = Math.PI * 0.5;
    barrel.position.set(0.62, Math.cos(ang) * 0.048, Math.sin(ang) * 0.048);
    barrel.castShadow = true;
    barrelCluster.add(barrel);
  }
  for (const rx of [0.36, 0.78, 1.18]) {
    const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.045, 10), matArmorDark);
    clamp.rotation.z = Math.PI * 0.5;
    clamp.position.set(rx, 0, 0);
    barrelCluster.add(clamp);
  }

  // Layered additive muzzle flash star
  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.set(1.52, 0.02, 0);
  muzzleFlash.visible = false;
  const flashCore = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.68, 6), matFlash);
  flashCore.rotation.z = -Math.PI * 0.5;
  muzzleFlash.add(flashCore);
  const flashCross = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), matFlash);
  flashCross.rotation.y = Math.PI * 0.5;
  muzzleFlash.add(flashCross);
  turretPitchPivot.add(muzzleFlash);

  // Night-mode forward beam cone (subtle lightweight additive light pool)
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd580,
    transparent: true,
    opacity: 0.065,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const headBeamGeo = new THREE.ConeGeometry(2.8, 14, 14, 1, true);
  headBeamGeo.rotateZ(Math.PI * 0.5);
  const headBeam = new THREE.Mesh(headBeamGeo, beamMat);
  headBeam.position.set(9.1, 0.52, 0);
  headBeam.visible = false;
  bodyGroup.add(headBeam);

  // Subtle damage dark tint overlay
  const tmpUp = new THREE.Vector3(0, 1, 0);
  const tmpStart = new THREE.Vector3();
  const tmpEnd = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();

  const sync = (state: WarhawkState, lighting: LabLightingPreset) => {
    root.position.set(state.x, state.y, state.z);
    root.rotation.set(0, -state.heading, 0);

    // Local body heave + pitch (+nose up => +rotation.z) + roll (+right down => +rotation.x)
    bodyGroup.position.y = state.heave;
    bodyGroup.rotation.order = 'YXZ';
    bodyGroup.rotation.z = state.pitch;
    bodyGroup.rotation.x = state.roll;

    // Hinged passenger door swings outward cleanly on front hinge pivot
    passengerDoorPivot.rotation.y = state.passengerDoorAngle;

    // Steering wheel rotates opposite visual turn
    steeringWheel.rotation.x = -state.steerAngle * 2.2;

    // Turret yaw/pitch/recoil/flash
    turretYawPivot.rotation.y = -state.turretYaw;
    turretPitchPivot.rotation.z = state.turretPitch;
    barrelCluster.position.x = 0.28 - state.turretRecoil * 0.14;
    barrelCluster.rotation.x = state.turretBarrelSpin;
    barrelHeatMat.emissiveIntensity = state.turretBarrelHeat * 2.2;
    muzzleFlash.visible = state.muzzleFlashTimer > 0;
    if (muzzleFlash.visible) {
      const s = 0.85 + Math.random() * 0.55;
      muzzleFlash.scale.set(s * 1.15, s, s);
      muzzleFlash.rotation.x = Math.random() * Math.PI;
    }

    // Quad headlights + roof light bar intensity & braking tail bar
    const isDark = lighting === 'night' || lighting === 'sunset';
    matAmberLamp.emissiveIntensity = lighting === 'night' ? 3.8 : isDark ? 2.8 : 1.4;
    matBrakeLamp.emissiveIntensity = state.braking ? 3.8 : lighting === 'night' ? 1.8 : 0.9;
    headBeam.visible = lighting === 'night';
    void lampRefs;

    // Dynamic 4-wheel suspension travel, A-arm articulation & red coilover compression!
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      const side = Math.sign(w.corner.localZ);
      const comp = state.wheelCompression[i];
      // Wheel rides lower/higher in root space to hug actual terrain contour
      const wheelY = 0.44 + (comp - 0.36) * 0.32;
      w.steerPivot.position.y = wheelY;
      w.steerPivot.rotation.y = i < 2 ? -state.steerAngle : 0;
      w.spinPivot.rotation.z = -state.wheelSpin;

      // Local hub target expressed in bodyGroup frame (compensate for body heave/pitch/roll approx)
      const hubBodyY = wheelY - state.heave - w.corner.localX * Math.sin(state.pitch) + w.corner.localZ * Math.sin(state.roll);
      const hubX = w.corner.localX;
      const hubZ = side * 0.88;

      // Upper & lower wishbone A-arms spanning from chassis mount to wheel knuckle
      const frameInnerZ = side * 0.46;
      w.lowerArm.position.set(hubX, (0.48 + hubBodyY - 0.08) * 0.5, (frameInnerZ + hubZ) * 0.5);
      w.lowerArm.rotation.x = Math.atan2(hubBodyY - 0.48, hubZ - frameInnerZ) * -side;

      w.upperArm.position.set(hubX, (0.74 + hubBodyY + 0.14) * 0.5, (frameInnerZ + hubZ) * 0.5);
      w.upperArm.rotation.x = Math.atan2(hubBodyY + 0.14 - 0.74, hubZ - frameInnerZ) * -side;

      // Stretch red coilover spring directly between shock tower & lower A-arm
      tmpStart.set(hubX, hubBodyY - 0.04, side * 0.78);
      tmpEnd.set(hubX - 0.08, 1.06, side * 0.56);
      tmpDir.subVectors(tmpEnd, tmpStart);
      const spanLen = tmpDir.length();
      w.coilover.position.copy(tmpStart);
      w.coilover.quaternion.setFromUnitVectors(tmpUp, tmpDir.normalize());
      w.coilover.scale.set(1, Math.max(0.55, spanLen / 0.62), 1);
    }
  };

  const dispose = () => {
    armorTex.dispose();
    doorArmorTex.dispose();
    tireTex.dispose();
    dashTex.dispose();
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    for (const mat of [
      matArmorDark, matArmorRed, matSkullSide, matSkullDoor, matRollCage,
      matRawSteel, matChrome, matExhaust, matCoilRed, matTire, matRim,
      matSeat, matCargo, matFuelCan, matDashScreen, matAmberLamp, matBrakeLamp, matFlash, beamMat, barrelHeatMat,
    ]) {
      mat.dispose();
    }
  };

  return {
    root,
    bodyGroup,
    passengerDoorPivot,
    turretYawPivot,
    turretPitchPivot,
    barrelCluster,
    muzzleFlash,
    steeringWheel,
    sync,
    dispose,
  };
}

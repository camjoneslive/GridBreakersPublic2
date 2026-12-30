import * as THREE from 'three';
import { VEHICLE_SPECS } from './physics';
import { ProceduralTextureSet } from './textures';
import { VehicleState } from './types';

export interface VehicleRig {
  root: THREE.Group; // Positioned at world (x, 0, z), rotated by -heading around Y
  chassis: THREE.Group; // Suspended sprung mass (pitch, roll, heave)
  wheelPivots: THREE.Group[]; // [FL, FR, RL, RR] positioned & steered
  wheelSpinGroups: THREE.Group[]; // [FL, FR, RL, RR] rotated around local Z (spin)
  steeringWheel: THREE.Group;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  headLightMat: THREE.MeshStandardMaterial;
  cockpitHoodAnchor: THREE.Object3D;
  contactShadow: THREE.Mesh;
  setCockpitView: (isCockpit: boolean) => void;
  update: (state: VehicleState) => void;
  dispose: () => void;
}

/**
 * GRIDBREAKER VX-01 Signature V8 Supercar.
 * Facing +X in local space: +X = front, -X = rear, +Y = up, +Z = right, -Z = left.
 * Built from sculpted, separated 3D components with dedicated exterior/cockpit
 * visibility groups so first-person driver view is unobstructed and natural.
 */
export function createVehicleRig(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): VehicleRig {
  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  // Exterior-only meshes hidden during first-person driver view (roof, rear deck, upper glass)
  const exteriorOnlyGroup = new THREE.Group();
  chassis.add(exteriorOnlyGroup);

  // Cockpit frame + interior group (stays visible in first-person view; low profile)
  const interiorGroup = new THREE.Group();
  chassis.add(interiorGroup);

  // Low front hood & nose (kept visible in both Chase & Cockpit for authentic road sightline!)
  const frontAeroGroup = new THREE.Group();
  chassis.add(frontAeroGroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // --- VX-01 Signature PBR Materials ---
  // Deep metallic electric-blue paint with controlled wet-night clearcoat (never chrome mirror!)
  const electricBlueMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b43cf, // Deep Metallic Electric Blue
      metalness: 0.62,
      roughness: 0.24,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.42,
    }),
  );

  // Slightly deeper blue for recessed vents/seam contrast
  const deepBlueMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x07247a,
      metalness: 0.56,
      roughness: 0.30,
      clearcoat: 0.78,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.15,
    }),
  );

  // Signature VX-01 racing crimson lower-body accent & brake calipers
  const redAccentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe61e2a,
      metalness: 0.42,
      roughness: 0.24,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
    }),
  );

  // Satin matte carbon-fiber aero kit (splitter, skirts, diffuser, wing, intake blades)
  const carbonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x11151d,
      metalness: 0.36,
      roughness: 0.34,
      envMapIntensity: 1.0,
    }),
  );

  // Dark matte grille mesh / recessed cavity
  const darkRecessMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x080b10,
      metalness: 0.2,
      roughness: 0.78,
    }),
  );

  // Dark tinted supercar glass with crisp night-city sky reflections
  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x071220,
      metalness: 0.16,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.65,
      transparent: true,
      opacity: isSoftwareGl ? 0.58 : 0.54,
      depthWrite: false,
    }),
  );

  // Ultra-clear low-opacity windshield tint used inside cockpit so road sightline stays razor crisp
  const cockpitGlassMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x1b3a5f,
      transparent: true,
      opacity: 0.032,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // Wet-rubber performance tire with procedural radial rain tread bump
  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b1f26,
      map: textures.tireTreadMap,
      bumpMap: textures.tireTreadBump,
      bumpScale: 0.018,
      metalness: 0.04,
      roughness: 0.62,
    }),
  );

  // Sidewall smoother damp rubber
  const sidewallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x13161c,
      metalness: 0.06,
      roughness: 0.54,
    }),
  );

  // Forged gunmetal performance alloy wheels with polished metallic rim lip
  const rimGunmetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4454,
      metalness: 0.90,
      roughness: 0.22,
      envMapIntensity: 1.4,
    }),
  );
  const rimLipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.96,
      roughness: 0.12,
      envMapIntensity: 1.5,
    }),
  );

  const brakeDiscMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8b949e,
      metalness: 0.85,
      roughness: 0.30,
    }),
  );

  const titaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0d8e4,
      metalness: 0.95,
      roughness: 0.14,
      envMapIntensity: 1.45,
    }),
  );

  const mirrorGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      metalness: 0.98,
      roughness: 0.06,
      envMapIntensity: 1.6,
    }),
  );

  const headLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fbff,
      emissive: 0xc2e6ff,
      emissiveIntensity: 4.2,
      roughness: 0.08,
    }),
  );

  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c0c12,
      emissive: 0xff1e24,
      emissiveIntensity: 1.45,
      roughness: 0.12,
    }),
  );

  const reverseLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0xf0f9ff,
      emissiveIntensity: 0.0,
      roughness: 0.18,
    }),
  );

  const interiorAlcantaraMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x141820,
      metalness: 0.06,
      roughness: 0.86,
    }),
  );

  const interiorTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x242c38,
      metalness: 0.55,
      roughness: 0.36,
    }),
  );

  const dashScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.dashMap,
      emissive: 0x38bdf8,
      emissiveMap: textures.dashMap,
      emissiveIntensity: 1.0,
      roughness: 0.24,
    }),
  );

  const plateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0e131b,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.4,
    }),
  );

  // =========================================================================
  // 1. PRIMARY SCULPTED VX-01 BODYWORK (Low, wide, mid-engine wedge profile)
  // =========================================================================
  // Lower central monocoque chassis tub (kept low so cockpit sightline is completely clear)
  const tubShape = new THREE.Shape();
  tubShape.moveTo(-2.22, 0.24);
  tubShape.lineTo(-2.28, 0.56); // diffuser lip
  tubShape.lineTo(-2.18, 0.84); // rear fascia edge
  tubShape.lineTo(-1.32, 0.90); // rear haunch crest
  tubShape.lineTo(-0.78, 0.88); // mid-engine beltline
  tubShape.lineTo(0.84, 0.82); // windshield cowl base (low for crisp driver view!)
  tubShape.quadraticCurveTo(1.52, 0.72, 2.08, 0.50); // sleek diving hood nose
  tubShape.lineTo(2.30, 0.34); // sharp supercar front prow
  tubShape.lineTo(2.26, 0.22); // splitter join
  tubShape.lineTo(-2.22, 0.22);
  tubShape.closePath();

  const tubGeo = trackGeo(
    new THREE.ExtrudeGeometry(tubShape, {
      depth: 1.56,
      bevelEnabled: true,
      bevelThickness: 0.11,
      bevelSize: 0.05,
      bevelSegments: 3,
      curveSegments: 12,
    }),
  );
  tubGeo.translate(0, 0, -0.78);
  const mainTub = new THREE.Mesh(tubGeo, electricBlueMat);
  mainTub.castShadow = true;
  mainTub.receiveShadow = true;
  exteriorOnlyGroup.add(mainTub);

  // Sloped front hood assembly (visible subtly from cockpit as sleek blue curves!)
  const hoodShape = new THREE.Shape();
  hoodShape.moveTo(0.82, 0.83);
  hoodShape.quadraticCurveTo(1.52, 0.75, 2.12, 0.52);
  hoodShape.lineTo(2.28, 0.36);
  hoodShape.lineTo(0.82, 0.36);
  hoodShape.closePath();
  const hoodGeo = trackGeo(
    new THREE.ExtrudeGeometry(hoodShape, {
      depth: 1.38,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.03,
      bevelSegments: 3,
      curveSegments: 12,
    }),
  );
  hoodGeo.translate(0, 0, -0.69);
  const hoodMesh = new THREE.Mesh(hoodGeo, electricBlueMat);
  hoodMesh.castShadow = true;
  frontAeroGroup.add(hoodMesh);

  // Sculpted hood aero crease / flush twin heat extractor louvers & panel seam lines
  const hoodCenterSpine = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.16, 0.010, 0.044)),
    deepBlueMat,
  );
  hoodCenterSpine.position.set(1.52, 0.728, 0);
  hoodCenterSpine.rotation.z = -0.235;
  frontAeroGroup.add(hoodCenterSpine);

  for (const side of [-1, 1]) {
    // Sleek flush hood heat-extractor vent recessed cleanly into slope
    const vent = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.42, 0.014, 0.19)),
      darkRecessMat,
    );
    vent.position.set(1.56, 0.708, side * 0.35);
    vent.rotation.z = -0.245;
    vent.rotation.y = side * 0.11;
    frontAeroGroup.add(vent);

    // Subtle sculpted blue divider louver inside hood vent
    const ventSlat = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.035, 0.016, 0.17)),
      deepBlueMat,
    );
    ventSlat.position.set(1.56, 0.71, side * 0.35);
    ventSlat.rotation.z = -0.245;
    ventSlat.rotation.y = side * 0.11;
    frontAeroGroup.add(ventSlat);

    // Hood panel seam groove
    const seam = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.12, 0.010, 0.014)),
      darkRecessMat,
    );
    seam.position.set(1.46, 0.736, side * 0.56);
    seam.rotation.z = -0.23;
    frontAeroGroup.add(seam);
  }

  // Aggressive sculpted front bumper & corner air intakes
  const frontBumperCore = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.22, 1.88)),
    darkRecessMat,
  );
  frontBumperCore.position.set(2.14, 0.35, 0);
  frontAeroGroup.add(frontBumperCore);

  // Horizontal carbon grille crossbar
  const grilleBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.04, 1.18)),
    carbonMat,
  );
  grilleBar.position.set(2.26, 0.34, 0);
  frontAeroGroup.add(grilleBar);

  // Aggressive front fender crests + top louver vents (visible from cockpit corners!)
  const frontFenderShape = new THREE.Shape();
  frontFenderShape.moveTo(0.68, 0.54);
  frontFenderShape.quadraticCurveTo(1.26, 0.87, 1.86, 0.74);
  frontFenderShape.quadraticCurveTo(2.12, 0.62, 2.22, 0.42);
  frontFenderShape.lineTo(1.90, 0.32);
  frontFenderShape.quadraticCurveTo(1.34, 0.76, 0.76, 0.34);
  frontFenderShape.closePath();

  const frontFenderGeo = trackGeo(
    new THREE.ExtrudeGeometry(frontFenderShape, {
      depth: 0.30,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.03,
      bevelSegments: 2,
      curveSegments: 10,
    }),
  );
  for (const side of [-1, 1]) {
    const ff = new THREE.Mesh(frontFenderGeo, electricBlueMat);
    ff.position.z = side > 0 ? 0.68 : -0.98;
    ff.castShadow = true;
    frontAeroGroup.add(ff);

    // Subtle flush fender crest louver vent recessed cleanly into arch
    const fv = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.30, 0.012, 0.14)),
      darkRecessMat,
    );
    fv.position.set(1.32, 0.816, side * 0.86);
    fv.rotation.z = -0.05;
    frontAeroGroup.add(fv);

    // Lower front dive-plane aero canard
    const canard = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.28, 0.028, 0.18)),
      carbonMat,
    );
    canard.position.set(2.16, 0.36, side * 0.96);
    canard.rotation.x = side * -0.22;
    canard.rotation.z = 0.25;
    frontAeroGroup.add(canard);
  }

  // Wide muscular rear haunch fenders + deeply sculpted side air intake scoops
  const rearFenderShape = new THREE.Shape();
  rearFenderShape.moveTo(-2.22, 0.42);
  rearFenderShape.lineTo(-2.12, 0.88);
  rearFenderShape.quadraticCurveTo(-1.38, 1.00, -0.78, 0.90);
  rearFenderShape.lineTo(-0.46, 0.48);
  rearFenderShape.lineTo(-0.78, 0.28);
  rearFenderShape.quadraticCurveTo(-1.36, 0.78, -1.96, 0.30);
  rearFenderShape.closePath();

  const rearFenderGeo = trackGeo(
    new THREE.ExtrudeGeometry(rearFenderShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.03,
      bevelSegments: 2,
      curveSegments: 10,
    }),
  );
  for (const side of [-1, 1]) {
    const rf = new THREE.Mesh(rearFenderGeo, electricBlueMat);
    rf.position.z = side > 0 ? 0.69 : -1.03;
    rf.castShadow = true;
    exteriorOnlyGroup.add(rf);

    // Sculpted side air intake recess (dark carbon aperture + blue horizontal splitter vane)
    const intakeHole = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.46, 0.38, 0.20)),
      darkRecessMat,
    );
    intakeHole.position.set(-0.52, 0.60, side * 0.88);
    intakeHole.rotation.y = side * -0.14;
    exteriorOnlyGroup.add(intakeHole);

    const intakeVane = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.36, 0.045, 0.16)),
      electricBlueMat,
    );
    intakeVane.position.set(-0.48, 0.60, side * 0.95);
    intakeVane.rotation.z = -0.12;
    exteriorOnlyGroup.add(intakeVane);

    // Door seam vertical crease
    const doorSeam = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.016, 0.46, 0.016)),
      darkRecessMat,
    );
    doorSeam.position.set(0.68, 0.60, side * 0.89);
    exteriorOnlyGroup.add(doorSeam);
  }

  // =========================================================================
  // 2. BLACK CARBON AERO KIT + SIGNATURE RED LOWER-BODY ACCENTS
  // =========================================================================
  // Aggressive projecting front splitter + red pinstripe edge
  const splitter = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.64, 0.05, 2.08)),
    carbonMat,
  );
  splitter.position.set(2.14, 0.195, 0);
  splitter.castShadow = true;
  frontAeroGroup.add(splitter);

  const frontRedTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.04, 0.028, 2.06)),
    redAccentMat,
  );
  frontRedTrim.position.set(2.45, 0.20, 0);
  frontAeroGroup.add(frontRedTrim);

  // Sculpted side skirts with red lower accent pinstripe + rear aero winglets
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.94, 0.075, 0.18)),
      carbonMat,
    );
    skirt.position.set(0, 0.205, side * 0.94);
    exteriorOnlyGroup.add(skirt);

    const skirtRed = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.88, 0.028, 0.026)),
      redAccentMat,
    );
    skirtRed.position.set(0, 0.205, side * 1.03);
    exteriorOnlyGroup.add(skirtRed);

    const rearSkirtWing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.20, 0.04)),
      carbonMat,
    );
    rearSkirtWing.position.set(-0.84, 0.28, side * 1.02);
    exteriorOnlyGroup.add(rearSkirtWing);
  }

  // Large 6-strake rear diffuser + red accent lip
  const diffuserBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.24, 1.82)),
    carbonMat,
  );
  diffuserBase.position.set(-2.14, 0.28, 0);
  exteriorOnlyGroup.add(diffuserBase);

  const diffStrakeGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.22, 0.032));
  for (const zFin of [-0.72, -0.44, -0.16, 0.16, 0.44, 0.72]) {
    const fin = new THREE.Mesh(diffStrakeGeo, deepBlueMat);
    fin.position.set(-2.22, 0.25, zFin);
    fin.rotation.z = -0.16;
    exteriorOnlyGroup.add(fin);
  }

  const rearRedTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.05, 0.03, 1.80)),
    redAccentMat,
  );
  rearRedTrim.position.set(-2.37, 0.39, 0);
  exteriorOnlyGroup.add(rearRedTrim);

  // Quad chamfered titanium exhaust outlets with subtle high-RPM internal heat glow
  const exhaustGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff8a32,
      transparent: true,
      opacity: 0.0,
    }),
  );
  const exhaustOuterGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.074, 0.28, 16));
  exhaustOuterGeo.rotateZ(Math.PI / 2);
  const exhaustInnerGeo = trackGeo(new THREE.CylinderGeometry(0.054, 0.054, 0.29, 14));
  exhaustInnerGeo.rotateZ(Math.PI / 2);
  const glowGeo = trackGeo(new THREE.CircleGeometry(0.052, 12));
  glowGeo.rotateY(-Math.PI / 2);

  for (const zOff of [-0.46, -0.29, 0.29, 0.46]) {
    const tip = new THREE.Mesh(exhaustOuterGeo, titaniumMat);
    tip.position.set(-2.26, 0.34, zOff);
    exteriorOnlyGroup.add(tip);
    const bore = new THREE.Mesh(exhaustInnerGeo, darkRecessMat);
    bore.position.set(-2.275, 0.34, zOff);
    exteriorOnlyGroup.add(bore);
    const glow = new THREE.Mesh(glowGeo, exhaustGlowMat);
    glow.position.set(-2.42, 0.34, zOff);
    exteriorOnlyGroup.add(glow);
  }

  // Rear license plate recessed bay
  const plateMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.03, 0.14, 0.46)),
    plateMat,
  );
  plateMesh.position.set(-2.26, 0.56, 0);
  exteriorOnlyGroup.add(plateMesh);

  // =========================================================================
  // 3. TEARDROP CANOPY, TINTED GLASS, V8 ENGINE BAY WINDOW & ACTIVE REAR WING
  // =========================================================================
  // Low sleek carbon/blue roof dome (exterior only so first-person camera is never blocked!)
  const roof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.06, 0.052, 1.16)),
    carbonMat,
  );
  roof.position.set(-0.24, 1.225, 0);
  roof.castShadow = true;
  exteriorOnlyGroup.add(roof);

  // Blue roof edge side rails
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.04, 0.058, 0.075)),
      electricBlueMat,
    );
    rail.position.set(-0.24, 1.222, side * 0.59);
    exteriorOnlyGroup.add(rail);
  }

  // Roofline central fin scoop (feeds mid-mounted V8 airbox)
  const roofScoop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.40, 0.068, 0.26)),
    electricBlueMat,
  );
  roofScoop.position.set(-0.48, 1.268, 0);
  exteriorOnlyGroup.add(roofScoop);

  // C-pillars / sweeping fastback buttresses (exterior only)
  for (const side of [-1, 1]) {
    const cPillar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.19, 0.76, 0.11)),
      electricBlueMat,
    );
    cPillar.position.set(-1.10, 1.045, side * 0.59);
    cPillar.rotation.z = -1.16;
    cPillar.rotation.x = side * 0.09;
    exteriorOnlyGroup.add(cPillar);

    // Side tinted cabin glass (exterior)
    const sideGlass = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(1.06, 0.32)),
      glassMat,
    );
    sideGlass.position.set(-0.18, 1.05, side * 0.66);
    sideGlass.rotation.y = side > 0 ? 0 : Math.PI;
    sideGlass.rotation.x = side * -0.22;
    sideGlass.renderOrder = 3;
    exteriorOnlyGroup.add(sideGlass);
  }

  // Subtle visible mid-mounted V8 intake plenum + red valve covers + strut X-brace under rear louver glass!
  const engineBlock = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.76, 0.16, 0.52)),
    titaniumMat,
  );
  engineBlock.position.set(-1.18, 0.89, 0);
  exteriorOnlyGroup.add(engineBlock);
  for (const side of [-1, 1]) {
    const valveCover = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.66, 0.06, 0.16)),
      redAccentMat,
    );
    valveCover.position.set(-1.18, 0.99, side * 0.19);
    exteriorOnlyGroup.add(valveCover);
  }

  // Rear fastback louvered engine bay glass
  const rearGlass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.98, 1.08)),
    glassMat,
  );
  rearGlass.position.set(-1.18, 1.08, 0);
  rearGlass.rotation.order = 'YXZ';
  rearGlass.rotation.y = -Math.PI / 2;
  rearGlass.rotation.x = -1.24;
  rearGlass.renderOrder = 3;
  exteriorOnlyGroup.add(rearGlass);

  // Exterior Windshield (rich tinted reflective glass)
  const exteriorWindshield = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.96, 1.24)),
    glassMat,
  );
  exteriorWindshield.position.set(0.56, 1.05, 0);
  exteriorWindshield.rotation.order = 'YXZ';
  exteriorWindshield.rotation.y = Math.PI / 2;
  exteriorWindshield.rotation.x = -0.96;
  exteriorWindshield.renderOrder = 3;
  exteriorOnlyGroup.add(exteriorWindshield);

  // Ultra-clear cockpit windshield tint (shown only in first-person view)
  const cockpitWindshield = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.96, 1.22)),
    cockpitGlassMat,
  );
  cockpitWindshield.position.set(0.56, 1.05, 0);
  cockpitWindshield.rotation.order = 'YXZ';
  cockpitWindshield.rotation.y = Math.PI / 2;
  cockpitWindshield.rotation.x = -0.96;
  cockpitWindshield.visible = false;
  interiorGroup.add(cockpitWindshield);

  // Active Rear GT Wing (animated pitch angle with speed / airbrake!)
  const wingAssembly = new THREE.Group();
  wingAssembly.position.set(-2.06, 1.12, 0);
  const wingBladeMain = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.048, 2.02)),
    carbonMat,
  );
  wingBladeMain.castShadow = true;
  wingAssembly.add(wingBladeMain);

  // Secondary upper flap edge with crimson trim
  const wingRedStrip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.06, 0.025, 2.00)),
    redAccentMat,
  );
  wingRedStrip.position.set(-0.14, 0.032, 0);
  wingAssembly.add(wingRedStrip);

  for (const side of [-1, 1]) {
    const endplate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.42, 0.24, 0.032)),
      electricBlueMat,
    );
    endplate.position.set(-0.02, -0.02, side * 1.01);
    wingAssembly.add(endplate);
    const endRed = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.40, 0.028, 0.036)),
      redAccentMat,
    );
    endRed.position.set(-0.02, -0.125, side * 1.01);
    wingAssembly.add(endRed);
  }
  exteriorOnlyGroup.add(wingAssembly);

  // Swan-neck carbon wing pylons
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.18, 0.30, 0.045)),
      carbonMat,
    );
    pylon.position.set(-1.96, 0.99, side * 0.44);
    pylon.rotation.z = -0.22;
    exteriorOnlyGroup.add(pylon);
  }

  // =========================================================================
  // 4. INTERIOR COCKPIT & FIRST-PERSON DRIVER FRAMING
  //    Low dashboard, crisp wide windshield view, slim A-pillars, mirrors!
  // =========================================================================
  // Slim aerodynamic A-pillars placed wide for panoramic supercar windshield view
  const aPillarGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.64, 0.032));
  for (const side of [-1, 1]) {
    const aP = new THREE.Mesh(aPillarGeo, interiorAlcantaraMat);
    aP.position.set(0.58, 1.04, side * 0.72);
    aP.rotation.z = 0.86;
    aP.rotation.x = side * -0.10;
    interiorGroup.add(aP);
  }

  // Slim upper windshield header frame (well above driver horizon)
  const headerBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 0.038, 1.38)),
    interiorAlcantaraMat,
  );
  headerBar.position.set(0.32, 1.265, 0);
  interiorGroup.add(headerBar);

  // Sleek low contoured Alcantara dashboard cowl (stays cleanly in bottom ~20% of screen!)
  const dash = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.095, 1.36)),
    interiorAlcantaraMat,
  );
  dash.position.set(0.70, 0.81, 0);
  interiorGroup.add(dash);

  // Subtle blue dash accent strip
  const dashAccent = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.025, 0.014, 1.30)),
    electricBlueMat,
  );
  dashAccent.position.set(0.47, 0.85, 0);
  interiorGroup.add(dashAccent);

  // Digital VX-01 instrument cluster clearly legible above/inside wheel rim
  const dashScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.28, 0.092)),
    dashScreenMat,
  );
  dashScreen.position.set(0.54, 0.905, -0.34);
  dashScreen.rotation.order = 'YXZ';
  dashScreen.rotation.y = -Math.PI / 2;
  dashScreen.rotation.x = -0.12;
  interiorGroup.add(dashScreen);

  // Center console tunnel + red start button detail
  const centerConsole = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.92, 0.14, 0.22)),
    interiorAlcantaraMat,
  );
  centerConsole.position.set(0.14, 0.70, 0);
  interiorGroup.add(centerConsole);

  const startBtn = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 10)),
    redAccentMat,
  );
  startBtn.position.set(0.36, 0.775, 0);
  interiorGroup.add(startBtn);

  // Twin bolstered racing bucket seats (behind driver eyes)
  const seatBackGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.42, 0.36));
  const seatBolsterGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.36, 0.06));
  for (const sz of [-0.34, 0.34]) {
    const seat = new THREE.Mesh(seatBackGeo, interiorAlcantaraMat);
    seat.position.set(-0.34, 0.82, sz);
    seat.rotation.z = 0.24;
    interiorGroup.add(seat);
    for (const bs of [-1, 1]) {
      const bolster = new THREE.Mesh(seatBolsterGeo, deepBlueMat);
      bolster.position.set(-0.30, 0.80, sz + bs * 0.18);
      bolster.rotation.z = 0.24;
      interiorGroup.add(bolster);
    }
  }

  // Flat-bottom motorsport steering wheel (compact, tucked forward & low so cluster shines above rim)
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0.45, 0.84, -0.34);
  steeringWheel.rotation.z = -0.22;
  const swRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.095, 0.013, 8, 24)),
    interiorAlcantaraMat,
  );
  swRim.rotation.y = Math.PI / 2;
  steeringWheel.add(swRim);
  const swSpokeH = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.018, 0.022, 0.17)),
    interiorTrimMat,
  );
  steeringWheel.add(swSpokeH);
  const swSpokeV = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.018, 0.085, 0.024)),
    interiorTrimMat,
  );
  swSpokeV.position.set(0, -0.042, 0);
  steeringWheel.add(swSpokeV);
  const swTopMarker = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.022, 0.020, 0.018)),
    redAccentMat,
  );
  swTopMarker.position.set(0, 0.095, 0);
  steeringWheel.add(swTopMarker);
  interiorGroup.add(steeringWheel);

  // Side aerodynamic mirrors (sleek thin stems, tapered blue housings at cabin edges)
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.065, 0.026, 0.22)),
      carbonMat,
    );
    arm.position.set(0.58, 0.865, side * 0.84);
    interiorGroup.add(arm);

    const cap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.13, 0.072, 0.165)),
      electricBlueMat,
    );
    cap.position.set(0.55, 0.885, side * 0.98);
    cap.rotation.y = side * -0.14;
    cap.castShadow = true;
    interiorGroup.add(cap);

    const mirrorFace = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.14, 0.056)),
      mirrorGlassMat,
    );
    mirrorFace.position.set(0.48, 0.885, side * 0.98);
    mirrorFace.rotation.y = -Math.PI / 2 + side * -0.14;
    interiorGroup.add(mirrorFace);
  }

  // First-person driver eye camera anchor: natural forward road sightline over sleek low dash & hood
  const cockpitHoodAnchor = new THREE.Object3D();
  cockpitHoodAnchor.position.set(0.22, 1.175, -0.34);
  chassis.add(cockpitHoodAnchor);

  // =========================================================================
  // 5. DISTINCTIVE LED HEADLIGHTS, RAIN CONES, TAILLIGHT BLADE & REVERSE LAMPS
  // =========================================================================
  const beamGeo = trackGeo(new THREE.PlaneGeometry(3.4, 14.5));
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.rotateY(-Math.PI / 2);
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.headlightBeamMap,
      color: 0xcbe8ff,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  for (const side of [-1, 1]) {
    // Dark recessed headlight housing pod nested cleanly proud of the fender brow (no hood clipping)
    const pod = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.28, 0.088, 0.44)),
      darkRecessMat,
    );
    pod.position.set(2.13, 0.542, side * 0.70);
    pod.rotation.y = side * -0.34;
    pod.rotation.z = -0.18;
    frontAeroGroup.add(pod);

    // Sharp swept-back aggressive angular LED DRL signature blade
    const drl = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.25, 0.036, 0.42)),
      headLightMat,
    );
    drl.position.set(2.165, 0.568, side * 0.71);
    drl.rotation.y = side * -0.34;
    drl.rotation.z = -0.18;
    frontAeroGroup.add(drl);

    // Twin inner projector bulbs
    const bulb = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.11, 0.044, 0.16)),
      headLightMat,
    );
    bulb.position.set(2.215, 0.532, side * 0.65);
    bulb.rotation.y = side * -0.30;
    frontAeroGroup.add(bulb);

    // Volumetric translucent forward rain headlight cone
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(9.1, 0.34, side * 0.72);
    beam.rotation.z = -0.025;
    beam.renderOrder = 3;
    frontAeroGroup.add(beam);
  }

  // Deep recessed rear taillight fascia cavity
  const tailFascia = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.09, 0.22, 1.88)),
    darkRecessMat,
  );
  tailFascia.position.set(-2.22, 0.68, 0);
  exteriorOnlyGroup.add(tailFascia);

  // Full-width LED rear brake/tail blade + aggressive twin outer wing blades
  const tailBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 0.052, 1.78)),
    brakeLightMat,
  );
  tailBar.position.set(-2.275, 0.72, 0);
  exteriorOnlyGroup.add(tailBar);

  for (const side of [-1, 1]) {
    const tailWing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.10, 0.048, 0.36)),
      brakeLightMat,
    );
    tailWing.position.set(-2.265, 0.635, side * 0.72);
    tailWing.rotation.x = side * 0.22;
    exteriorOnlyGroup.add(tailWing);

    const rev = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.075, 0.042, 0.22)),
      reverseLightMat,
    );
    rev.position.set(-2.275, 0.57, side * 0.42);
    exteriorOnlyGroup.add(rev);
  }

  // =========================================================================
  // 6. STAGGERED PERFORMANCE WHEELS, RAIN TREAD, Y-SPOKES & RED CALIPERS
  // =========================================================================
  const wheelR = VEHICLE_SPECS.wheelRadius;
  const wheelConfigs: Array<[number, number, boolean, number]> = [
    [1.34, -0.94, true, 0.28], // FL
    [1.34, 0.94, true, 0.28], // FR
    [-1.34, -0.96, false, 0.36], // RL (wider rear tires!)
    [-1.34, 0.96, false, 0.36], // RR (wider rear tires!)
  ];

  const discGeo = trackGeo(new THREE.CylinderGeometry(wheelR * 0.56, wheelR * 0.56, 0.048, 18));
  discGeo.rotateX(Math.PI / 2);
  const discHatGeo = trackGeo(new THREE.CylinderGeometry(wheelR * 0.26, wheelR * 0.26, 0.068, 14));
  discHatGeo.rotateX(Math.PI / 2);
  const rimRingGeo = trackGeo(new THREE.TorusGeometry(wheelR * 0.72, 0.026, 8, 28));
  const spokeGeo = trackGeo(new THREE.BoxGeometry(0.032, wheelR * 0.74, 0.030));
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.062, 0.062, 0.075, 12));
  hubGeo.rotateX(Math.PI / 2);
  const centerNutGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.09, 6));
  centerNutGeo.rotateX(Math.PI / 2);
  const calGeo = trackGeo(new THREE.BoxGeometry(0.115, 0.20, 0.095));

  const wheelPivots: THREE.Group[] = [];
  const wheelSpinGroups: THREE.Group[] = [];

  for (let i = 0; i < 4; i++) {
    const [wx, wz, isFront, tireW] = wheelConfigs[i];
    const sideSign = wz > 0 ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.position.set(wx, wheelR, wz);

    // Non-spinning oversized crimson brake caliper mounted cleanly on hub pivot
    const cal = new THREE.Mesh(calGeo, redAccentMat);
    cal.position.set(isFront ? -0.125 : 0.125, 0.035, sideSign * (tireW * 0.34));
    pivot.add(cal);

    const spinGroup = new THREE.Group();
    const tireGeo = trackGeo(new THREE.CylinderGeometry(wheelR, wheelR, tireW, 28));
    tireGeo.rotateX(Math.PI / 2);
    // Assign tread texture to cylindrical cap vs sidewall cleanly
    const tire = new THREE.Mesh(tireGeo, [tireMat, sidewallMat, sidewallMat]);
    tire.castShadow = true;
    spinGroup.add(tire);

    // Dark recessed wheel barrel cavity behind open Y-spokes
    const barrelGeo = trackGeo(new THREE.CylinderGeometry(wheelR * 0.73, wheelR * 0.73, tireW + 0.004, 24));
    barrelGeo.rotateX(Math.PI / 2);
    spinGroup.add(new THREE.Mesh(barrelGeo, darkRecessMat));

    // Metallic polished outer rim lip
    const outerFaceZ = sideSign * (tireW * 0.505);
    const outerRim = new THREE.Mesh(rimRingGeo, rimLipMat);
    outerRim.position.z = outerFaceZ - sideSign * 0.012;
    spinGroup.add(outerRim);

    // Cross-drilled metallic brake disc clearly visible behind spokes
    const disc = new THREE.Mesh(discGeo, brakeDiscMat);
    disc.position.z = sideSign * (tireW * 0.25);
    spinGroup.add(disc);
    const hat = new THREE.Mesh(discHatGeo, carbonMat);
    hat.position.z = sideSign * (tireW * 0.27);
    spinGroup.add(hat);

    // Forged 5-twin (10-spoke Y-split) gunmetal alloy wheel design
    for (let s = 0; s < 5; s++) {
      const baseAngle = (s / 5) * Math.PI * 2;
      for (const split of [-0.16, 0.16]) {
        const spoke = new THREE.Mesh(spokeGeo, rimGunmetalMat);
        const ang = baseAngle + split;
        const midR = wheelR * 0.40;
        spoke.position.set(
          Math.cos(ang) * midR,
          Math.sin(ang) * midR,
          outerFaceZ - sideSign * 0.005,
        );
        spoke.rotation.z = ang - Math.PI * 0.5 + split * 0.35;
        spinGroup.add(spoke);
      }
    }

    const hub = new THREE.Mesh(hubGeo, rimGunmetalMat);
    hub.position.z = outerFaceZ - sideSign * 0.01;
    spinGroup.add(hub);

    // Signature anodized red center-lock hub nut
    const nut = new THREE.Mesh(centerNutGeo, redAccentMat);
    nut.position.z = outerFaceZ + sideSign * 0.008;
    spinGroup.add(nut);

    pivot.add(spinGroup);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelSpinGroups.push(spinGroup);
  }

  // =========================================================================
  // 7. SOFT RADIAL CONTACT SHADOW DISC
  // =========================================================================
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(5.8, 3.05));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.shadowMap,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.032, 0);
  contactShadow.renderOrder = 1;
  root.add(contactShadow);

  const setCockpitView = (isCockpit: boolean) => {
    exteriorOnlyGroup.visible = !isCockpit;
    cockpitWindshield.visible = isCockpit;
    // Slight adjustment keeps steering wheel crisp without interfering with third-person look
    steeringWheel.visible = true;
  };

  let smoothWingAngle = 0.14;
  const update = (state: VehicleState) => {
    root.position.set(state.x, state.y, state.z);
    root.rotation.y = -state.heading;

    chassis.position.y = state.heave;
    chassis.rotation.z = state.pitch;
    chassis.rotation.x = state.roll;

    for (let i = 0; i < 4; i++) {
      const pivot = wheelPivots[i];
      pivot.position.y = wheelR + state.wheelCompression[i] * 0.4;
      if (i < 2) {
        pivot.rotation.y = -state.steerAngle;
      }
      wheelSpinGroups[i].rotation.z = -state.wheelSpin;
    }

    // Steering wheel rotates in cockpit proportionally to front steering angle
    steeringWheel.rotation.x = state.steerAngle * 2.25;

    // Active rear wing tilts into airbrake angle under hard braking at speed, flattens at top speed
    const targetWing =
      state.isBraking && state.speedAbs > 14
        ? 0.36
        : state.speedAbs > 44
          ? 0.07
          : 0.14;
    smoothWingAngle += (targetWing - smoothWingAngle) * 0.12;
    wingAssembly.rotation.z = smoothWingAngle;

    // Functional brake, reverse, and high-RPM exhaust glow feedback
    brakeLightMat.emissiveIntensity = state.isBraking ? 4.8 : 0.95;
    reverseLightMat.emissiveIntensity = state.isReversing ? 3.0 : 0.0;
    const highRpmBoost =
      state.throttleApplied > 0.65 && state.rpm > 6500
        ? Math.min(0.9, (state.rpm - 6500) / 1400)
        : 0;
    exhaustGlowMat.opacity = highRpmBoost;
  };

  return {
    root,
    chassis,
    wheelPivots,
    wheelSpinGroups,
    steeringWheel,
    brakeLightMat,
    reverseLightMat,
    headLightMat,
    cockpitHoodAnchor,
    contactShadow,
    setCockpitView,
    update,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

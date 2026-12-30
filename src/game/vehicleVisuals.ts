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
  update: (state: VehicleState) => void;
  dispose: () => void;
}

/**
 * Builds a sleek modern GT performance coupe facing +X in local space:
 * +X = front, -X = rear, +Y = up, +Z = right side, -Z = left side.
 */
export function createVehicleRig(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): VehicleRig {
  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Materials — rain-slicked clearcoat metallic paint, crisp tinted glass, damp rubber, bright LED lights
  const paintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xcf2f16, // Deep Wet Corsa Solar Vermilion
      metalness: 0.46,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.45,
    }),
  );

  const secondaryAccentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x141a24, // Wet satin graphite aero / roof trim
      metalness: 0.42,
      roughness: 0.36,
      clearcoat: 0.65,
      clearcoatRoughness: 0.14,
    }),
  );

  const carbonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x12161d,
      metalness: 0.32,
      roughness: 0.36,
    }),
  );

  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b1624,
      metalness: 0.18,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.65,
      transparent: true,
      opacity: isSoftwareGl ? 0.50 : 0.46,
      depthWrite: false,
    }),
  );

  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x14171c,
      metalness: 0.06,
      roughness: 0.58, // damp rain-slicked rubber sheen
    }),
  );

  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4dde8,
      metalness: 0.92,
      roughness: 0.16,
      envMapIntensity: 1.35,
    }),
  );

  const brakeDiscMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7a8088,
      metalness: 0.8,
      roughness: 0.34,
    }),
  );

  const caliperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff451d,
      metalness: 0.35,
      roughness: 0.30,
    }),
  );

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6ebf0,
      metalness: 0.96,
      roughness: 0.10,
    }),
  );

  const headLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6fbff,
      emissive: 0xcbe8ff,
      emissiveIntensity: 3.4,
      roughness: 0.1,
    }),
  );

  const brakeLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x661214,
      emissive: 0xff2218,
      emissiveIntensity: 1.35,
      roughness: 0.14,
    }),
  );

  const reverseLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9e2ea,
      emissive: 0xeef6ff,
      emissiveIntensity: 0.0,
      roughness: 0.18,
    }),
  );

  const interiorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c2026,
      metalness: 0.08,
      roughness: 0.82,
    }),
  );

  const dashScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.dashMap,
      emissive: 0x3b82f6,
      emissiveMap: textures.dashMap,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    }),
  );

  // 1. Primary sculpted GT body silhouette extruded laterally (along Z)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.22, 0.30); // rear diffuser top
  bodyShape.lineTo(-2.26, 0.62); // rear bumper tip
  bodyShape.lineTo(-2.14, 0.92); // rear decklip
  bodyShape.lineTo(-1.38, 0.98); // rear haunch crest
  bodyShape.lineTo(-0.96, 1.00); // beltline behind cabin
  bodyShape.lineTo(0.84, 0.93); // base of windshield
  bodyShape.quadraticCurveTo(1.56, 0.84, 2.08, 0.62); // sloped sculpted hood
  bodyShape.lineTo(2.26, 0.42); // nose tip
  bodyShape.lineTo(2.22, 0.26); // splitter join
  bodyShape.lineTo(-2.22, 0.26);
  bodyShape.closePath();

  const bodyGeo = trackGeo(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.72,
      bevelEnabled: true,
      bevelThickness: 0.11,
      bevelSize: 0.06,
      bevelSegments: 3,
      curveSegments: 10,
    }),
  );
  bodyGeo.translate(0, 0, -0.86);
  const mainBody = new THREE.Mesh(bodyGeo, paintMat);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  chassis.add(mainBody);

  // Sculpted flared fenders (4 wide haunch blisters around wheel arches)
  const archGeo = trackGeo(new THREE.BoxGeometry(1.06, 0.42, 0.2));
  const archPositions: Array<[number, number, number]> = [
    [1.34, 0.62, 0.89],
    [1.34, 0.62, -0.89],
    [-1.34, 0.66, 0.91],
    [-1.34, 0.66, -0.91],
  ];
  for (const [ax, ay, az] of archPositions) {
    const arch = new THREE.Mesh(archGeo, paintMat);
    arch.position.set(ax, ay, az);
    arch.castShadow = true;
    chassis.add(arch);
  }

  // Hood racing center accent + vent recess
  const hoodStripeGeo = trackGeo(new THREE.BoxGeometry(1.18, 0.035, 0.54));
  const hoodStripe = new THREE.Mesh(hoodStripeGeo, secondaryAccentMat);
  hoodStripe.position.set(1.38, 0.86, 0);
  hoodStripe.rotation.z = -0.17;
  chassis.add(hoodStripe);

  // 2. Carbon Aero Kit (front splitter, side skirts, rear diffuser, dual exhausts)
  const splitterGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.06, 1.98));
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(2.12, 0.23, 0);
  chassis.add(splitter);

  const skirtGeo = trackGeo(new THREE.BoxGeometry(2.12, 0.09, 0.14));
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(0, 0.24, side * 0.93);
    chassis.add(skirt);
  }

  const diffuserGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.22, 1.72));
  const diffuser = new THREE.Mesh(diffuserGeo, carbonMat);
  diffuser.position.set(-2.12, 0.30, 0);
  chassis.add(diffuser);

  const exhaustGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff9a44,
      transparent: true,
      opacity: 0.0,
    }),
  );
  const exhaustGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.075, 0.24, 12));
  exhaustGeo.rotateZ(Math.PI / 2);
  const glowGeo = trackGeo(new THREE.CircleGeometry(0.056, 10));
  glowGeo.rotateY(-Math.PI / 2);
  for (const zOff of [-0.46, -0.30, 0.30, 0.46]) {
    const tip = new THREE.Mesh(exhaustGeo, chromeMat);
    tip.position.set(-2.26, 0.30, zOff);
    chassis.add(tip);
    const glow = new THREE.Mesh(glowGeo, exhaustGlowMat);
    glow.position.set(-2.385, 0.30, zOff);
    chassis.add(glow);
  }

  // Front grille air intake recess
  const grilleGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.24, 1.18));
  const grille = new THREE.Mesh(grilleGeo, carbonMat);
  grille.position.set(2.24, 0.39, 0);
  chassis.add(grille);

  // 3. Sculpted Fastback Cabin Greenhouse (tall clear windshield opening for First-Person view!)
  const roofGeo = trackGeo(new THREE.BoxGeometry(1.18, 0.075, 1.24));
  const roof = new THREE.Mesh(roofGeo, secondaryAccentMat);
  roof.position.set(-0.22, 1.44, 0);
  roof.castShadow = true;
  chassis.add(roof);

  // Roof shark-fin antenna
  const finGeo = trackGeo(new THREE.ConeGeometry(0.04, 0.14, 4));
  const fin = new THREE.Mesh(finGeo, secondaryAccentMat);
  fin.position.set(-0.62, 1.52, 0);
  fin.rotation.z = 0.35;
  chassis.add(fin);

  // Pillars (A-pillars forward, C-pillars sweeping back)
  const aPillarGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.64, 0.075));
  for (const side of [-1, 1]) {
    const aP = new THREE.Mesh(aPillarGeo, secondaryAccentMat);
    aP.position.set(0.58, 1.20, side * 0.63);
    aP.rotation.z = 0.72;
    aP.rotation.x = side * -0.10;
    chassis.add(aP);

    const cP = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.72, 0.11)), paintMat);
    cP.position.set(-1.05, 1.18, side * 0.64);
    cP.rotation.z = -0.96;
    chassis.add(cP);
  }

  // Windshield + rear fastback glass
  const windshieldGeo = trackGeo(new THREE.PlaneGeometry(0.84, 1.24));
  const windshield = new THREE.Mesh(windshieldGeo, glassMat);
  windshield.position.set(0.58, 1.20, 0);
  windshield.rotation.order = 'YXZ';
  windshield.rotation.y = Math.PI / 2;
  windshield.rotation.x = -0.78;
  windshield.renderOrder = 3;
  chassis.add(windshield);

  const rearGlassGeo = trackGeo(new THREE.PlaneGeometry(0.96, 1.18));
  const rearGlass = new THREE.Mesh(rearGlassGeo, glassMat);
  rearGlass.position.set(-1.14, 1.22, 0);
  rearGlass.rotation.order = 'YXZ';
  rearGlass.rotation.y = -Math.PI / 2;
  rearGlass.rotation.x = -1.04;
  rearGlass.renderOrder = 3;
  chassis.add(rearGlass);

  // Interior dashboard raised cleanly above extruded body cowl so First-Person view sees full wheel & gauge cluster!
  const dashGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.18, 1.28));
  const dash = new THREE.Mesh(dashGeo, interiorMat);
  dash.position.set(0.68, 1.03, 0);
  chassis.add(dash);

  const dashScreenGeo = trackGeo(new THREE.PlaneGeometry(0.32, 0.11));
  const dashScreen = new THREE.Mesh(dashScreenGeo, dashScreenMat);
  dashScreen.position.set(0.44, 1.08, -0.32); // Left-hand drive cluster
  dashScreen.rotation.y = -Math.PI / 2;
  dashScreen.rotation.x = 0.12;
  chassis.add(dashScreen);

  // Center console
  const consoleMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.96, 0.18, 0.22)),
    interiorMat,
  );
  consoleMesh.position.set(0.16, 0.88, 0);
  chassis.add(consoleMesh);

  // Seats (subtle silhouettes tucked behind cockpit)
  const seatGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.38, 0.42));
  for (const sz of [-0.32, 0.32]) {
    const seat = new THREE.Mesh(seatGeo, interiorMat);
    seat.position.set(-0.36, 0.96, sz);
    seat.rotation.z = 0.22;
    chassis.add(seat);
  }

  // Interactive Steering Wheel (rotates live with steering input!)
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0.36, 1.08, -0.32); // Driver side (-Z left side when facing +X)
  steeringWheel.rotation.z = -0.26;
  const swRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.128, 0.019, 8, 22)),
    interiorMat,
  );
  swRim.rotation.y = Math.PI / 2;
  steeringWheel.add(swRim);
  const swSpoke = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.024, 0.032, 0.22)),
    chromeMat,
  );
  steeringWheel.add(swSpoke);
  const swTopMarker = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.034, 0.024)),
    caliperMat,
  );
  swTopMarker.position.set(0, 0.128, 0);
  steeringWheel.add(swTopMarker);
  chassis.add(steeringWheel);

  // Camera anchor for crisp cockpit windshield + hood + steering wheel framing
  const cockpitHoodAnchor = new THREE.Object3D();
  cockpitHoodAnchor.position.set(0.02, 1.24, -0.32);
  chassis.add(cockpitHoodAnchor);

  // 4. GT Rear Wing / Spoiler with pylons & endplates
  const wingBladeGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.055, 1.92));
  const wingBlade = new THREE.Mesh(wingBladeGeo, carbonMat);
  wingBlade.position.set(-2.06, 1.18, 0);
  wingBlade.rotation.z = 0.14;
  wingBlade.castShadow = true;
  chassis.add(wingBlade);

  const pylonGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.26, 0.05));
  const endplateGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.22, 0.035));
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(pylonGeo, carbonMat);
    pylon.position.set(-1.98, 1.05, side * 0.48);
    pylon.rotation.z = -0.2;
    chassis.add(pylon);

    const endplate = new THREE.Mesh(endplateGeo, paintMat);
    endplate.position.set(-2.06, 1.16, side * 0.96);
    chassis.add(endplate);
  }

  // 5. Aerodynamic Side Mirrors
  const mirrorArmGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.05, 0.22));
  const mirrorCapGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.1, 0.18));
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(mirrorArmGeo, carbonMat);
    arm.position.set(0.58, 0.94, side * 0.86);
    chassis.add(arm);
    const cap = new THREE.Mesh(mirrorCapGeo, paintMat);
    cap.position.set(0.54, 0.97, side * 0.98);
    chassis.add(cap);
  }

  // 6. Functional Headlights, Rain Light Cones, Dark Rear Taillight Housing, Brake Bar & Reverse Lamps
  const hlGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.10, 0.34));
  const beamGeo = trackGeo(new THREE.PlaneGeometry(3.2, 13.5));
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
    const hl = new THREE.Mesh(hlGeo, headLightMat);
    hl.position.set(2.18, 0.56, side * 0.62);
    hl.rotation.y = side * -0.24;
    chassis.add(hl);

    // Subtle rain-lit forward headlight haze beam
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(8.6, 0.36, side * 0.72);
    beam.rotation.z = -0.025;
    beam.renderOrder = 3;
    chassis.add(beam);
  }

  // Dark recessed rear fascia behind taillight bar for dramatic GT contrast
  const tailFascia = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.08, 0.17, 1.76)),
    carbonMat,
  );
  tailFascia.position.set(-2.22, 0.74, 0);
  chassis.add(tailFascia);

  // Full-width sculpted LED rear taillight + brake light strip
  const tailBarGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.085, 1.62));
  const tailBar = new THREE.Mesh(tailBarGeo, brakeLightMat);
  tailBar.position.set(-2.26, 0.74, 0);
  chassis.add(tailBar);

  const revGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.05, 0.24));
  for (const side of [-1, 1]) {
    const rev = new THREE.Mesh(revGeo, reverseLightMat);
    rev.position.set(-2.27, 0.59, side * 0.56);
    chassis.add(rev);
  }

  // 7. Four detailed independent wheel assemblies (FL, FR, RL, RR)
  const wheelR = VEHICLE_SPECS.wheelRadius;
  const wheelCoords: Array<[number, number, boolean]> = [
    [1.34, -0.92, true], // FL
    [1.34, 0.92, true], // FR
    [-1.34, -0.94, false], // RL
    [-1.34, 0.94, false], // RR
  ];

  const tireGeo = trackGeo(new THREE.CylinderGeometry(wheelR, wheelR, 0.30, 24));
  tireGeo.rotateX(Math.PI / 2);
  const cavityGeo = trackGeo(new THREE.CylinderGeometry(wheelR * 0.70, wheelR * 0.70, 0.306, 20));
  cavityGeo.rotateX(Math.PI / 2);
  const rimRingGeo = trackGeo(new THREE.TorusGeometry(wheelR * 0.67, 0.028, 8, 22));
  const discGeo = trackGeo(new THREE.CylinderGeometry(wheelR * 0.48, wheelR * 0.48, 0.06, 16));
  discGeo.rotateX(Math.PI / 2);
  const spokeGeo = trackGeo(new THREE.BoxGeometry(0.048, wheelR * 1.28, 0.036));
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.06, 10));
  hubGeo.rotateX(Math.PI / 2);
  const calGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.17, 0.09));

  const wheelPivots: THREE.Group[] = [];
  const wheelSpinGroups: THREE.Group[] = [];

  for (let i = 0; i < 4; i++) {
    const [wx, wz, isFront] = wheelCoords[i];
    const sideSign = wz > 0 ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.position.set(wx, wheelR, wz);

    // Non-spinning brake caliper attached to hub pivot
    const cal = new THREE.Mesh(calGeo, caliperMat);
    cal.position.set(isFront ? -0.105 : 0.105, 0.03, sideSign * 0.10);
    pivot.add(cal);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spinGroup.add(tire);

    // Dark recessed wheel well behind spokes so alloy rim pops!
    const cavity = new THREE.Mesh(cavityGeo, carbonMat);
    spinGroup.add(cavity);

    const outerFaceZ = sideSign * 0.156;
    const outerRim = new THREE.Mesh(rimRingGeo, rimMat);
    outerRim.position.z = outerFaceZ - sideSign * 0.01;
    spinGroup.add(outerRim);

    const disc = new THREE.Mesh(discGeo, brakeDiscMat);
    disc.position.z = sideSign * 0.075;
    spinGroup.add(disc);

    // Crisp protruding 5-spoke star alloy wheel silhouette
    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.z = (s / 5) * Math.PI * 2;
      spoke.position.z = outerFaceZ;
      spinGroup.add(spoke);
    }

    const hub = new THREE.Mesh(hubGeo, rimMat);
    hub.position.z = outerFaceZ + sideSign * 0.012;
    spinGroup.add(hub);

    pivot.add(spinGroup);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelSpinGroups.push(spinGroup);
  }

  // 8. Soft Radial Contact Shadow Disc for grounded realism
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(5.6, 2.9));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.shadowMap,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.032, 0);
  contactShadow.renderOrder = 1;
  root.add(contactShadow);

  const update = (state: VehicleState) => {
    root.position.set(state.x, state.y, state.z);
    // In Three.js right-handed coords (+X right, +Z down-screen), heading increasing +Z rotates -Y
    root.rotation.y = -state.heading;

    // Suspension pitch (nose up = +rotation.z when facing +X) & body roll (+rotation.x)
    chassis.position.y = state.heave;
    chassis.rotation.z = state.pitch;
    chassis.rotation.x = state.roll;

    // Steer front wheels & spin all 4 wheels + apply per-wheel suspension compression
    for (let i = 0; i < 4; i++) {
      const pivot = wheelPivots[i];
      pivot.position.y = wheelR + state.wheelCompression[i] * 0.4;
      if (i < 2) {
        pivot.rotation.y = -state.steerAngle;
      }
      wheelSpinGroups[i].rotation.z = -state.wheelSpin;
    }

    // Steering wheel rotates in cockpit proportionally
    steeringWheel.rotation.x = state.steerAngle * 2.15;

    // Functional brake, reverse, and high-RPM exhaust glow feedback
    brakeLightMat.emissiveIntensity = state.isBraking ? 4.4 : 0.72;
    reverseLightMat.emissiveIntensity = state.isReversing ? 2.8 : 0.0;
    const highRpmBoost = state.throttleApplied > 0.65 && state.rpm > 6500
      ? Math.min(0.85, (state.rpm - 6500) / 1400)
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
    update,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

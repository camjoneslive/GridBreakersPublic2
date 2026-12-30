import * as THREE from 'three';
import { CURB_WIDTH, GRAVEL_MARGIN, PLAZA_BOUNDS, ROAD_HALF_WIDTH, TRACK } from './track';
import { RoadReflectionAnchor } from './reflectionSystem';
import { VehicleState } from './types';

export interface StreetLampPosition {
  x: number;
  y: number;
  z: number;
  colorHex: number;
}

export interface CityLightingRig {
  group: THREE.Group;
  lampPositions: StreetLampPosition[];
  reflectionAnchors: RoadReflectionAnchor[];
  updateDynamicLights: (vehicle: VehicleState, maxStreetLights: number) => void;
  dispose: () => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Constructs repeating urban streetlights, traffic signal poles, and a tightly capped
 * pooled dynamic light rig that glides to the nearest lamps around the player's car.
 */
export function createCityLighting(): CityLightingRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const lampPositions: StreetLampPosition[] = [];
  const reflectionAnchors: RoadReflectionAnchor[] = [];
  const poleMatrices: THREE.Matrix4[] = [];
  const armMatrices: THREE.Matrix4[] = [];
  const headMatrices: THREE.Matrix4[] = [];
  const bulbColors: number[] = [];

  const addLamp = (
    x: number,
    z: number,
    rotY: number, // local +X arm points toward the road
    roadHeading: number,
    colorHex: number,
  ) => {
    _dummy.position.set(x, 0, z);
    _dummy.rotation.set(0, rotY, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    poleMatrices.push(_dummy.matrix.clone());

    const armX = Math.cos(-rotY);
    const armZ = Math.sin(-rotY);
    const headX = x + armX * 3.1;
    const headZ = z + armZ * 3.1;

    _dummy.position.set(x + armX * 1.6, 8.75, z + armZ * 1.6);
    _dummy.rotation.set(0, rotY, -0.14);
    _dummy.updateMatrix();
    armMatrices.push(_dummy.matrix.clone());

    _dummy.position.set(headX, 8.85, headZ);
    _dummy.rotation.set(0, rotY, 0);
    _dummy.updateMatrix();
    headMatrices.push(_dummy.matrix.clone());

    bulbColors.push(colorHex);
    lampPositions.push({ x: headX, y: 8.6, z: headZ, colorHex });

    // Corresponding elongated wet-road puddle reflection streak underneath
    reflectionAnchors.push({
      x: x + armX * 5.2,
      z: z + armZ * 5.2,
      heading: roadHeading,
      colorHex,
      width: 3.1,
      length: 14.5,
      opacity: colorHex === 0xffb35c ? 0.85 : 0.72,
    });
  };

  // Place streetlamps evenly around the closed circuit (skipping plaza connector mouth)
  const lampOffset = ROAD_HALF_WIDTH + CURB_WIDTH + GRAVEL_MARGIN + 2.1;
  for (let i = 0; i < TRACK.points.length; i += 16) {
    const p = TRACK.points[i];
    const roadHeading = Math.atan2(p.tz, p.tx);
    const alternateSide = Math.floor(i / 16) % 2 === 0 ? 1 : -1;

    // Outer lamp
    const ox = p.x + p.nx * lampOffset;
    const oz = p.z + p.nz * lampOffset;
    const inPlazaMouth =
      ox > PLAZA_BOUNDS.connectorMinX - 4 &&
      ox < PLAZA_BOUNDS.connectorMaxX + 4 &&
      oz > 6 &&
      oz < 44;
    if (!inPlazaMouth) {
      const toRoadRot = -Math.atan2(-p.nz, -p.nx);
      // Warm amber sodium mixed occasionally with cool modern LED streetlamps
      const col = i % 64 === 0 ? 0xaee3ff : 0xffb35c;
      addLamp(ox, oz, toRoadRot, roadHeading, col);
    }

    // Extra inner lamp on straights & sweeping corners (skip grandstand front directly)
    if (alternateSide === -1) {
      const ix = p.x - p.nx * (ROAD_HALF_WIDTH + CURB_WIDTH + 3.6);
      const iz = p.z - p.nz * (ROAD_HALF_WIDTH + CURB_WIDTH + 3.6);
      const inPit = ix > -56 && ix < 48 && iz < -12 && iz > -32;
      if (!inPit) {
        const toRoadRot = -Math.atan2(p.nz, p.nx);
        addLamp(ix, iz, toRoadRot, roadHeading, 0xffb35c);
      }
    }
  }

  // Drift Plaza perimeter floodlights
  const pLeft = PLAZA_BOUNDS.centerX - PLAZA_BOUNDS.halfW - 3;
  const pRight = PLAZA_BOUNDS.centerX + PLAZA_BOUNDS.halfW + 3;
  const pTop = PLAZA_BOUNDS.centerZ - PLAZA_BOUNDS.halfD - 3;
  const pBot = PLAZA_BOUNDS.centerZ + PLAZA_BOUNDS.halfD + 3;
  addLamp(pLeft, pTop + 14, 0, Math.PI * 0.5, 0x9be2ff);
  addLamp(pRight, pTop + 14, Math.PI, Math.PI * 0.5, 0x9be2ff);
  addLamp(pLeft + 18, pBot, -Math.PI * 0.5, 0, 0xffb35c);
  addLamp(pRight - 18, pBot, -Math.PI * 0.5, 0, 0xffb35c);
  addLamp(PLAZA_BOUNDS.centerX, pBot, -Math.PI * 0.5, 0, 0x9be2ff);

  // Instanced Streetlamp Geometry (3 clean draw calls total for entire circuit!)
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.17, 9.0, 6));
  poleGeo.translate(0, 4.5, 0);
  const armGeo = trackGeo(new THREE.BoxGeometry(3.4, 0.18, 0.2));
  const headGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.2, 0.48));
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x262f3d, metalness: 0.72, roughness: 0.36 }),
  );
  const bulbMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );

  const count = poleMatrices.length;
  const poleInst = new THREE.InstancedMesh(poleGeo, steelMat, count);
  const armInst = new THREE.InstancedMesh(armGeo, steelMat, count);
  const headInst = new THREE.InstancedMesh(headGeo, bulbMat, count);
  for (let i = 0; i < count; i++) {
    poleInst.setMatrixAt(i, poleMatrices[i]);
    armInst.setMatrixAt(i, armMatrices[i]);
    headInst.setMatrixAt(i, headMatrices[i]);
    _color.setHex(bulbColors[i]).multiplyScalar(2.2); // drives crisp selective bloom!
    headInst.setColorAt(i, _color);
  }
  for (const inst of [poleInst, armInst, headInst]) {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }
  if (headInst.instanceColor) headInst.instanceColor.needsUpdate = true;

  // Roadside Traffic Signal Poles (Turn 1 entry, Chicane, Drift Plaza Exit)
  const signalSpots: Array<{ x: number; z: number; rotY: number; active: 'red' | 'amber' | 'green' }> = [
    { x: 92, z: -ROAD_HALF_WIDTH - 2.6, rotY: -Math.PI * 0.5, active: 'red' },
    { x: 26, z: -86 + ROAD_HALF_WIDTH + 2.6, rotY: Math.PI * 0.5, active: 'amber' },
    { x: PLAZA_BOUNDS.connectorMaxX + 1.8, z: 22, rotY: Math.PI, active: 'green' },
  ];
  const sigHousingMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.45, metalness: 0.5 }));
  const lensGeo = trackGeo(new THREE.CircleGeometry(0.24, 12));
  const housingGeo = trackGeo(new THREE.BoxGeometry(0.65, 2.0, 0.55));
  const sigPoleGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.13, 6.2, 6));

  for (const s of signalSpots) {
    const sg = new THREE.Group();
    sg.position.set(s.x, 0, s.z);
    sg.rotation.y = s.rotY;
    const sp = new THREE.Mesh(sigPoleGeo, steelMat);
    sp.position.y = 3.1;
    sg.add(sp);
    const box = new THREE.Mesh(housingGeo, sigHousingMat);
    box.position.set(0, 5.4, 0.34);
    sg.add(box);
    const lensColors: Array<[number, 'red' | 'amber' | 'green', number]> = [
      [6.0, 'red', 0xff2c24],
      [5.4, 'amber', 0xffb324],
      [4.8, 'green', 0x22e07c],
    ];
    for (const [ly, name, hex] of lensColors) {
      const lit = name === s.active;
      const lm = trackMat(
        new THREE.MeshBasicMaterial({
          color: lit ? new THREE.Color(hex).multiplyScalar(2.4) : new THREE.Color(0x181c22),
        }),
      );
      const lens = new THREE.Mesh(lensGeo, lm);
      lens.position.set(0, ly, 0.63);
      sg.add(lens);
    }
    group.add(sg);

    const activeHex = s.active === 'red' ? 0xff2c24 : s.active === 'amber' ? 0xffb324 : 0x22e07c;
    reflectionAnchors.push({
      x: s.x,
      z: s.z + (s.z < 0 ? 5.5 : -5.5),
      heading: 0,
      colorHex: activeHex,
      width: 2.2,
      length: 11.0,
      opacity: 0.72,
    });
  }

  // Dynamic Light Pool: max 3 moving PointLights snapping smoothly to the nearest streetlamps
  const pooledStreetLights: THREE.PointLight[] = [];
  for (let i = 0; i < 3; i++) {
    const pl = new THREE.PointLight(0xffb35c, 13, 26, 1.95);
    pl.visible = false;
    group.add(pl);
    pooledStreetLights.push(pl);
  }

  // Hero Vehicle Dynamic Headlight SpotLight (projects real beam onto wet asphalt!)
  const headSpot = new THREE.SpotLight(0xdceeff, 96, 62, Math.PI * 0.24, 0.56, 1.32);
  headSpot.castShadow = false;
  group.add(headSpot);
  group.add(headSpot.target);

  // Hero Vehicle Dynamic Brake/Taillight Glow Pool behind bumper
  const tailPoint = new THREE.PointLight(0xff261c, 2.8, 12, 1.9);
  group.add(tailPoint);

  // Preallocated ranking buffer for zero-GC nearest lamp lookup
  const rankedIdx = lampPositions.map((_, idx) => ({ idx, d2: 0 }));

  const updateDynamicLights = (vehicle: VehicleState, maxStreetLights: number) => {
    const fwdX = Math.cos(vehicle.heading);
    const fwdZ = Math.sin(vehicle.heading);

    headSpot.position.set(vehicle.x + fwdX * 1.9, 0.85, vehicle.z + fwdZ * 1.9);
    headSpot.target.position.set(vehicle.x + fwdX * 22, 0.0, vehicle.z + fwdZ * 22);
    headSpot.target.updateMatrixWorld();

    tailPoint.position.set(vehicle.x - fwdX * 3.55, 0.56, vehicle.z - fwdZ * 3.55);
    tailPoint.intensity = vehicle.isBraking ? 15.0 : 2.8;
    tailPoint.color.setHex(vehicle.isReversing ? 0xeef5ff : 0xff261c);

    if (maxStreetLights <= 0) {
      for (const pl of pooledStreetLights) pl.visible = false;
      return;
    }

    for (let i = 0; i < rankedIdx.length; i++) {
      const lp = lampPositions[i];
      const dx = lp.x - vehicle.x;
      const dz = lp.z - vehicle.z;
      rankedIdx[i].idx = i;
      rankedIdx[i].d2 = dx * dx + dz * dz;
    }
    rankedIdx.sort((a, b) => a.d2 - b.d2);

    const activeCount = Math.min(maxStreetLights, pooledStreetLights.length, rankedIdx.length);
    for (let i = 0; i < pooledStreetLights.length; i++) {
      const pl = pooledStreetLights[i];
      if (i < activeCount) {
        const lp = lampPositions[rankedIdx[i].idx];
        pl.visible = true;
        pl.position.set(lp.x, lp.y, lp.z);
        pl.color.setHex(lp.colorHex);
      } else {
        pl.visible = false;
      }
    }
  };

  return {
    group,
    lampPositions,
    reflectionAnchors,
    updateDynamicLights,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

import * as THREE from 'three';
import { CityLightingRig, createCityLighting } from './cityLighting';
import {
  createWetRoadReflections,
  ReflectionSystem,
  RoadReflectionAnchor,
} from './reflectionSystem';
import { ProceduralTextureSet } from './textures';
import {
  CURB_WIDTH,
  GRAVEL_MARGIN,
  PLAZA_BOUNDS,
  ROAD_HALF_WIDTH,
  TRACK,
} from './track';
import { GraphicsProfile, SurfaceType, VehicleState } from './types';
import { createWetRoadMaterials, WetRoadMaterials } from './wetRoad';

export interface EnvironmentRig {
  group: THREE.Group;
  moonDirection: THREE.Vector3;
  gantryLights: THREE.MeshStandardMaterial[];
  wetRoad: WetRoadMaterials;
  cityLighting: CityLightingRig;
  reflections: ReflectionSystem;
  applyGraphicsProfile: (profile: GraphicsProfile) => void;
  update: (
    camera: THREE.Camera,
    vehicle: VehicleState,
    dt: number,
    elapsedTime: number,
    profile: GraphicsProfile,
  ) => void;
  updateGantryLights: (countdown: number, raceStarted: boolean, isTimeTrial: boolean) => void;
  resetParticles: () => void;
  dispose: () => void;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  grow: number;
  isSpray: boolean;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function buildTrackRibbon(
  halfLeft: number,
  halfRight: number,
  yHeight: number,
  uRepeat: number,
  vScale: number,
): THREE.BufferGeometry {
  const pts = TRACK.points;
  const n = pts.length;
  const positions = new Float32Array((n + 1) * 2 * 3);
  const normals = new Float32Array((n + 1) * 2 * 3);
  const uvs = new Float32Array((n + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const p = pts[i % n];
    const s = i === n ? TRACK.totalLength : p.s;
    const lx = p.x - p.nx * halfLeft;
    const lz = p.z - p.nz * halfLeft;
    const rx = p.x + p.nx * halfRight;
    const rz = p.z + p.nz * halfRight;

    const vi = i * 2;
    positions[vi * 3] = lx;
    positions[vi * 3 + 1] = yHeight;
    positions[vi * 3 + 2] = lz;
    positions[(vi + 1) * 3] = rx;
    positions[(vi + 1) * 3 + 1] = yHeight;
    positions[(vi + 1) * 3 + 2] = rz;

    normals[vi * 3 + 1] = 1;
    normals[(vi + 1) * 3 + 1] = 1;

    const vCoord = s * vScale;
    uvs[vi * 2] = 0;
    uvs[vi * 2 + 1] = vCoord;
    uvs[(vi + 1) * 2] = uRepeat;
    uvs[(vi + 1) * 2 + 1] = vCoord;

    if (i < n) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createRoundedRectShape(
  halfW: number,
  halfD: number,
  radius: number,
): THREE.Shape {
  const s = new THREE.Shape();
  const x = -halfW;
  const y = -halfD;
  const w = halfW * 2;
  const h = halfD * 2;
  s.moveTo(x + radius, y);
  s.lineTo(x + w - radius, y);
  s.quadraticCurveTo(x + w, y, x + w, y + radius);
  s.lineTo(x + w, y + h - radius);
  s.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  s.lineTo(x + radius, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - radius);
  s.lineTo(x, y + radius);
  s.quadraticCurveTo(x, y, x + radius, y);
  return s;
}

function isClearForBuilding(x: number, z: number, pad: number): boolean {
  // Keep paddock & grandstand clear
  if (x > -72 - pad && x < 68 + pad && z > -50 - pad && z < 16 + pad) {
    return false;
  }
  // Keep Drift Plaza + connector apron clear
  if (
    x > PLAZA_BOUNDS.centerX - PLAZA_BOUNDS.halfW - 10 - pad &&
    x < PLAZA_BOUNDS.centerX + PLAZA_BOUNDS.halfW + 10 + pad &&
    z > PLAZA_BOUNDS.centerZ - PLAZA_BOUNDS.halfD - 10 - pad &&
    z < PLAZA_BOUNDS.centerZ + PLAZA_BOUNDS.halfD + 10 + pad
  ) {
    return false;
  }
  if (
    x > PLAZA_BOUNDS.connectorMinX - 8 - pad &&
    x < PLAZA_BOUNDS.connectorMaxX + 8 + pad &&
    z > -4 &&
    z < PLAZA_BOUNDS.connectorMaxZ + 10 + pad
  ) {
    return false;
  }
  // Check distance to every spline sample (conservative)
  const minClear = ROAD_HALF_WIDTH + CURB_WIDTH + GRAVEL_MARGIN + 7.5 + pad;
  const minClearSq = minClear * minClear;
  for (let i = 0; i < TRACK.points.length; i += 2) {
    const p = TRACK.points[i];
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz < minClearSq) return false;
  }
  return true;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _tempQuat = new THREE.Quaternion();

export function createEnvironment(
  textures: ProceduralTextureSet,
  initialProfile: GraphicsProfile,
): EnvironmentRig {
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

  // Cool silver moonlight casting crisp directional shadows over the wet city district
  const moonDirection = new THREE.Vector3(-0.48, 0.56, -0.68).normalize();

  // 1. Cinematic Midnight Urban Sky Dome with Horizon City Light Pollution & Clouds
  const skyGeo = trackGeo(new THREE.SphereGeometry(620, 32, 18));
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uMoonDir: { value: moonDirection.clone() },
        uZenithColor: { value: new THREE.Color(0x060b18) },
        uMidColor: { value: new THREE.Color(0x0d1930) },
        uHorizonColor: { value: new THREE.Color(0x202642) },
        uGlowAmber: { value: new THREE.Color(0x4b2a36) },
        uGlowCyan: { value: new THREE.Color(0x163856) },
        uMoonColor: { value: new THREE.Color(0xdbeafe) },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uMoonDir;
        uniform vec3 uZenithColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGlowAmber;
        uniform vec3 uGlowCyan;
        uniform vec3 uMoonColor;
        varying vec3 vWorldDir;

        float cloudBand(vec2 p) {
          float n1 = sin(p.x * 1.9 + sin(p.y * 1.3)) * 0.5 + 0.5;
          float n2 = sin(p.x * 4.4 - p.y * 2.8 + 1.2) * 0.5 + 0.5;
          float n3 = sin(p.x * 7.8 + p.y * 5.2 - 0.7) * 0.5 + 0.5;
          return smoothstep(0.46, 0.88, n1 * 0.52 + n2 * 0.30 + n3 * 0.18);
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, 0.0, 1.0);
          float az = atan(d.z, d.x);
          // Warm/violet and cool cyan city light-pollution wash around horizon
          vec3 horizonMix = mix(uHorizonColor, uGlowAmber, 0.35 + 0.25 * sin(az * 2.0 + 0.8));
          horizonMix = mix(horizonMix, uGlowCyan, 0.28 + 0.22 * cos(az * 3.0 - 0.4));

          vec3 col = mix(horizonMix, uMidColor, smoothstep(0.0, 0.26, h));
          col = mix(col, uZenithColor, smoothstep(0.20, 0.86, h));

          // Low night clouds with soft city-lit undersides
          if (d.y > 0.03) {
            vec2 skyUv = d.xz / (d.y + 0.24);
            float c = cloudBand(skyUv * 1.25 + vec2(-0.5, 0.3));
            float fade = smoothstep(0.03, 0.16, d.y) * smoothstep(0.82, 0.24, d.y);
            vec3 cloudCol = mix(vec3(0.09, 0.14, 0.24), horizonMix * 1.35, 0.52);
            col = mix(col, cloudCol, c * fade * 0.58);
          }

          // Subtle soft moon disc + atmospheric halo
          float moonDot = max(dot(d, uMoonDir), 0.0);
          col += uMoonColor * pow(moonDot, 420.0) * 1.1;
          col += uMoonColor * pow(moonDot, 24.0) * 0.12;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // 2. Rain-Soaked Flat Urban District Ground Plane (wet dark concrete/plaza grid)
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(780, 780, 1, 1));
  terrainGeo.rotateX(-Math.PI / 2);
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.grassMap,
      roughness: 0.48,
      metalness: 0.12,
    }),
  );
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.position.set(0, 0, -35);
  terrain.receiveShadow = true;
  group.add(terrain);

  // 3. Wet Asphalt PBR Material System (normal, roughness, wetness & animated puddles)
  const wetRoad = createWetRoadMaterials(textures, initialProfile.wetRippleQuality);

  // Dark damp ballast/drainage shoulder ribbon
  const gravelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.gravelMap,
      roughness: 0.56,
      metalness: 0.06,
    }),
  );
  const gravelRibbon = new THREE.Mesh(
    trackGeo(
      buildTrackRibbon(
        ROAD_HALF_WIDTH + CURB_WIDTH + GRAVEL_MARGIN,
        ROAD_HALF_WIDTH + CURB_WIDTH + GRAVEL_MARGIN,
        0.014,
        1,
        0.08,
      ),
    ),
    gravelMat,
  );
  gravelRibbon.receiveShadow = true;
  group.add(gravelRibbon);

  // Damp glossy red/white racing curbs
  const curbLeft = new THREE.Mesh(
    trackGeo(buildTrackRibbon(ROAD_HALF_WIDTH + CURB_WIDTH, -ROAD_HALF_WIDTH + 0.05, 0.032, 1, 0.3)),
    wetRoad.curbMat,
  );
  const curbRight = new THREE.Mesh(
    trackGeo(buildTrackRibbon(-ROAD_HALF_WIDTH + 0.05, ROAD_HALF_WIDTH + CURB_WIDTH, 0.032, 1, 0.3)),
    wetRoad.curbMat,
  );
  curbLeft.receiveShadow = true;
  curbRight.receiveShadow = true;
  group.add(curbLeft, curbRight);

  // Main Wet Asphalt Racing Circuit
  const roadMesh = new THREE.Mesh(
    trackGeo(buildTrackRibbon(ROAD_HALF_WIDTH, ROAD_HALF_WIDTH, 0.046, 1, 0.065)),
    wetRoad.asphaltMat,
  );
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Start / Finish Checkered Strip right at (16, 0)
  const finishMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.finishLineMap,
      roughness: 0.28,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const finishStrip = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(3.4, ROAD_HALF_WIDTH * 2 - 0.6)),
    finishMat,
  );
  finishStrip.rotation.x = -Math.PI / 2;
  finishStrip.position.set(16, 0.062, 0);
  finishStrip.receiveShadow = true;
  group.add(finishStrip);

  // Starting Grid Boxes
  const gridLineMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe6edf6,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const buildGridBox = (gx: number, gz: number) => {
    const front = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.32, 2.7)), gridLineMat);
    front.rotation.x = -Math.PI / 2;
    front.position.set(gx + 2.4, 0.06, gz);
    group.add(front);
    for (const side of [-1.25, 1.25]) {
      const wing = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.7, 0.24)), gridLineMat);
      wing.rotation.x = -Math.PI / 2;
      wing.position.set(gx + 1.65, 0.06, gz + side);
      group.add(wing);
    }
  };
  buildGridBox(-4, 0);
  buildGridBox(-10, -3.5);
  buildGridBox(-10, 3.5);

  // Pedestrian Crosswalks & Stop Lines (urban circuit identity!)
  const crosswalkMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.crosswalkMap,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const cwPlaza = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(32, 4.2)), crosswalkMat);
  cwPlaza.rotation.x = -Math.PI / 2;
  cwPlaza.position.set(12, 0.059, 36);
  group.add(cwPlaza);

  const cwStraight = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.8, ROAD_HALF_WIDTH * 2 - 1.2)), crosswalkMat);
  cwStraight.rotation.x = -Math.PI / 2;
  cwStraight.position.set(86, 0.06, 0);
  group.add(cwStraight);

  // Roadside Drainage Grates along circuit edges
  const grateGeo = trackGeo(new THREE.PlaneGeometry(0.95, 1.9));
  grateGeo.rotateX(-Math.PI / 2);
  const grateMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.drainGrateMap,
      roughness: 0.4,
      metalness: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const gratePts = TRACK.points.filter((_, i) => i % 10 === 0);
  const grateInst = new THREE.InstancedMesh(grateGeo, grateMat, gratePts.length * 2);
  gratePts.forEach((p, idx) => {
    const yaw = -Math.atan2(p.tz, p.tx) + Math.PI * 0.5;
    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      const side = sideIdx === 0 ? -1 : 1;
      _dummy.position.set(
        p.x + p.nx * side * (ROAD_HALF_WIDTH - 0.55),
        0.058,
        p.z + p.nz * side * (ROAD_HALF_WIDTH - 0.55),
      );
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      grateInst.setMatrixAt(idx * 2 + sideIdx, _dummy.matrix);
    }
  });
  grateInst.instanceMatrix.needsUpdate = true;
  grateInst.computeBoundingSphere();
  group.add(grateInst);

  // Reflective Road Studs ("cat's eyes") along track edges & centerline — catches headlights & neon!
  const studGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.045, 0.24));
  const studMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const studPts = TRACK.points.filter((_, i) => i % 4 === 0);
  const studInst = new THREE.InstancedMesh(studGeo, studMat, studPts.length * 3);
  studPts.forEach((p, idx) => {
    const yaw = -Math.atan2(p.tz, p.tx);
    // Left edge (warm amber), right edge (crimson/white), center (cool white)
    const configs: Array<[number, number]> = [
      [-ROAD_HALF_WIDTH + 0.35, 0xffaa33],
      [ROAD_HALF_WIDTH - 0.35, 0xff4438],
      [0, 0x93d9ff],
    ];
    configs.forEach(([off, hex], cIdx) => {
      _dummy.position.set(p.x + p.nx * off, 0.068, p.z + p.nz * off);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      const k = idx * 3 + cIdx;
      studInst.setMatrixAt(k, _dummy.matrix);
      _color.setHex(hex).multiplyScalar(1.65);
      studInst.setColorAt(k, _color);
    });
  });
  studInst.instanceMatrix.needsUpdate = true;
  if (studInst.instanceColor) studInst.instanceColor.needsUpdate = true;
  studInst.computeBoundingSphere();
  group.add(studInst);

  // 4. Open Driving / Drift Testing Plaza (Wet Concrete) + Connector Apron
  const plazaShape = createRoundedRectShape(
    PLAZA_BOUNDS.halfW,
    PLAZA_BOUNDS.halfD,
    PLAZA_BOUNDS.cornerRadius,
  );
  const plazaGeo = trackGeo(new THREE.ShapeGeometry(plazaShape, 12));
  plazaGeo.rotateX(-Math.PI / 2);
  const pUv = plazaGeo.attributes.uv;
  const pPos = plazaGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    pUv.setXY(i, (pPos.getX(i) + 50) / 100, (pPos.getZ(i) + 32) / 64);
  }
  const plazaMesh = new THREE.Mesh(plazaGeo, wetRoad.skidpadMat);
  plazaMesh.position.set(PLAZA_BOUNDS.centerX, 0.036, PLAZA_BOUNDS.centerZ);
  plazaMesh.receiveShadow = true;
  group.add(plazaMesh);

  const apronW = PLAZA_BOUNDS.connectorMaxX - PLAZA_BOUNDS.connectorMinX;
  const apronD = PLAZA_BOUNDS.connectorMaxZ - PLAZA_BOUNDS.connectorMinZ + 4;
  const apronGeo = trackGeo(new THREE.PlaneGeometry(apronW, apronD));
  apronGeo.rotateX(-Math.PI / 2);
  const apronMesh = new THREE.Mesh(apronGeo, wetRoad.skidpadMat);
  apronMesh.position.set(
    (PLAZA_BOUNDS.connectorMinX + PLAZA_BOUNDS.connectorMaxX) * 0.5,
    0.034,
    (PLAZA_BOUNDS.connectorMinZ + PLAZA_BOUNDS.connectorMaxZ) * 0.5,
  );
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  // Drift Plaza painted amber rings + subtle entry guides
  const ringMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf5b041,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const skidRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(15.2, 15.85, 48)), ringMat);
  skidRing.rotation.x = -Math.PI / 2;
  skidRing.position.set(PLAZA_BOUNDS.centerX - 12, 0.056, PLAZA_BOUNDS.centerZ);
  group.add(skidRing);

  const skidRingInner = new THREE.Mesh(trackGeo(new THREE.RingGeometry(8.2, 8.65, 36)), ringMat);
  skidRingInner.rotation.x = -Math.PI / 2;
  skidRingInner.position.set(PLAZA_BOUNDS.centerX - 12, 0.056, PLAZA_BOUNDS.centerZ);
  group.add(skidRingInner);

  const chevronGeo = trackGeo(new THREE.PlaneGeometry(6.5, 0.9));
  chevronGeo.rotateX(-Math.PI / 2);
  for (let c = 0; c < 3; c++) {
    const ch = new THREE.Mesh(chevronGeo, ringMat);
    ch.position.set(12, 0.058, 17 + c * 7.5);
    group.add(ch);
  }

  // Reflective Safety Cones on Drift Plaza
  const coneGeo = trackGeo(new THREE.ConeGeometry(0.32, 0.85, 10));
  coneGeo.translate(0, 0.425, 0);
  const coneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      emissive: 0xff4512,
      emissiveIntensity: 0.25,
      roughness: 0.42,
      metalness: 0.05,
    }),
  );
  const cones = new THREE.InstancedMesh(coneGeo, coneMat, TRACK.plazaCones.length);
  TRACK.plazaCones.forEach((c, idx) => {
    _dummy.position.set(c.x, 0.04, c.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    cones.setMatrixAt(idx, _dummy.matrix);
  });
  cones.instanceMatrix.needsUpdate = true;
  cones.computeBoundingSphere();
  cones.castShadow = true;
  group.add(cones);

  // 5. Nightfall Illuminated Start / Finish Gantry Landmark
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e2634, metalness: 0.78, roughness: 0.30 }),
  );
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2a313e, metalness: 0.08, roughness: 0.62 }),
  );
  const cyanNeonMat = trackMat(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x22d3ee).multiplyScalar(1.9) }),
  );
  const magentaNeonMat = trackMat(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe879f9).multiplyScalar(1.8) }),
  );
  const amberNeonMat = trackMat(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb347).multiplyScalar(1.9) }),
  );
  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(16, 0, 0);

  const legGeo = trackGeo(new THREE.BoxGeometry(1.4, 9.6, 1.4));
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(0, 4.8, side * (ROAD_HALF_WIDTH + 2.4));
    leg.castShadow = true;
    gantryGroup.add(leg);
    const foot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 1.1, 2.2)), concreteMat);
    foot.position.set(0, 0.55, side * (ROAD_HALF_WIDTH + 2.4));
    gantryGroup.add(foot);
    // Vertical glowing LED accent strip along each gantry leg
    const legStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 8.2, 0.16)), side === -1 ? cyanNeonMat : amberNeonMat);
    legStrip.position.set(-0.74, 4.8, side * (ROAD_HALF_WIDTH + 2.4));
    gantryGroup.add(legStrip);
  }

  const beamGeo = trackGeo(new THREE.BoxGeometry(2.1, 2.8, ROAD_HALF_WIDTH * 2 + 6.4));
  const beam = new THREE.Mesh(beamGeo, steelMat);
  beam.position.set(0, 8.8, 0);
  beam.castShadow = true;
  gantryGroup.add(beam);

  const bannerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: textures.gantryBannerMap,
    }),
  );
  const bannerGeo = trackGeo(new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2 + 2.0, 2.3));
  const bannerFront = new THREE.Mesh(bannerGeo, bannerMat);
  bannerFront.position.set(-1.08, 8.8, 0);
  bannerFront.rotation.y = -Math.PI / 2;
  gantryGroup.add(bannerFront);
  const bannerBack = new THREE.Mesh(bannerGeo, bannerMat);
  bannerBack.position.set(1.08, 8.8, 0);
  bannerBack.rotation.y = Math.PI / 2;
  gantryGroup.add(bannerBack);

  // Under-beam cool cyan LED trim bar
  const underTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.28, 0.14, ROAD_HALF_WIDTH * 2 + 2.2)),
    cyanNeonMat,
  );
  underTrim.position.set(0, 7.35, 0);
  gantryGroup.add(underTrim);

  // 3 Live Starting Signal Light Pods
  const gantryLights: THREE.MeshStandardMaterial[] = [];
  const podGeo = trackGeo(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 14));
  podGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const lMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1b1e24,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.2,
      }),
    );
    const pod = new THREE.Mesh(podGeo, lMat);
    pod.position.set(-1.14, 7.05, (i - 1) * 2.2);
    gantryGroup.add(pod);
    gantryLights.push(lMat);
  }
  group.add(gantryGroup);

  // 6. Modernized Nightfall Grandstand & Pit Garage Complex (-Z North side of Main Straight)
  const grandstandGroup = new THREE.Group();
  grandstandGroup.position.set(18, 0, -24);

  const seatTierMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1c314c, roughness: 0.62, metalness: 0.14 }),
  );
  const accentOrangeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe34724,
      emissive: 0xd93818,
      emissiveIntensity: 0.25,
      roughness: 0.42,
      metalness: 0.18,
    }),
  );

  const standRear = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44, 7.6, 4.2)), concreteMat);
  standRear.position.set(0, 3.8, -6.8);
  standRear.castShadow = true;
  standRear.receiveShadow = true;
  grandstandGroup.add(standRear);

  const pressBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(36, 1.85, 3.2)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x122236,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.48,
        roughness: 0.15,
        metalness: 0.72,
      }),
    ),
  );
  pressBox.position.set(0, 8.2, -5.8);
  grandstandGroup.add(pressBox);

  for (let tier = 0; tier < 6; tier++) {
    const stepBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44, 0.95, 1.65)), concreteMat);
    stepBase.position.set(0, 0.48 + tier * 0.92, 3.2 - tier * 1.45);
    stepBase.receiveShadow = true;
    grandstandGroup.add(stepBase);
    const row = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(43, 0.28, 1.0)),
      tier % 2 === 0 ? seatTierMat : accentOrangeMat,
    );
    row.position.set(0, 1.06 + tier * 0.92, 3.2 - tier * 1.45);
    grandstandGroup.add(row);
  }
  const frontLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44.2, 1.15, 0.45)), concreteMat);
  frontLip.position.set(0, 0.58, 4.25);
  grandstandGroup.add(frontLip);
  const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(46, 0.6, 13.5)), steelMat);
  canopy.position.set(0, 10.6, -1.4);
  canopy.rotation.x = 0.08;
  canopy.castShadow = true;
  grandstandGroup.add(canopy);
  // Glowing LED canopy strip
  const canopyLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(46.2, 0.52, 0.42)), amberNeonMat);
  canopyLip.position.set(0, 11.05, 5.1);
  grandstandGroup.add(canopyLip);
  for (const sx of [-18, -6, 6, 18]) {
    const col = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.6, 10.5, 0.6)), steelMat);
    col.position.set(sx, 5.25, -7.2);
    grandstandGroup.add(col);
  }
  group.add(grandstandGroup);

  // Illuminated Pit Garage Building
  const pitBuilding = new THREE.Group();
  pitBuilding.position.set(-34, 0, -25);
  const pitHull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36, 6.2, 12)), concreteMat);
  pitHull.position.set(0, 3.1, 0);
  pitHull.castShadow = true;
  pitHull.receiveShadow = true;
  pitBuilding.add(pitHull);
  const pitFascia = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36.4, 1.15, 12.4)), steelMat);
  pitFascia.position.set(0, 6.4, 0);
  pitBuilding.add(pitFascia);
  const pitNeonStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36.4, 0.28, 0.25)), cyanNeonMat);
  pitNeonStrip.position.set(0, 6.1, 6.25);
  pitBuilding.add(pitNeonStrip);
  const bayMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffd28c }),
  );
  const bayDimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x162233, emissive: 0x38bdf8, emissiveIntensity: 0.35, roughness: 0.45 }),
  );
  for (let b = 0; b < 4; b++) {
    const bay = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.6, 3.8)), b % 2 === 0 ? bayMat : bayDimMat);
    bay.position.set(-12 + b * 8, 2.0, 6.04);
    pitBuilding.add(bay);
  }
  group.add(pitBuilding);

  // 7. Sector Checkpoint Pylons (CP1, CP2, CP3) with Illuminated Cyan Tops
  for (let i = 1; i < TRACK.checkpoints.length; i++) {
    const cp = TRACK.checkpoints[i];
    const gate = new THREE.Group();
    gate.position.set(cp.x, 0, cp.z);
    gate.rotation.y = -Math.atan2(cp.tz, cp.tx);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 5.8, 0.65)), steelMat);
      post.position.set(0, 2.9, side * (ROAD_HALF_WIDTH + 1.8));
      gate.add(post);
      const topFlag = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.85, 1.15, 0.85)),
        i === 2 ? magentaNeonMat : cyanNeonMat,
      );
      topFlag.position.set(0, 5.6, side * (ROAD_HALF_WIDTH + 1.8));
      gate.add(topFlag);
    }
    group.add(gate);
  }

  // Illuminated Corner Chevron Signboards on sharp turns
  const chevronPts = TRACK.points.filter((_, i) => i % 10 === 0 && Math.abs(_.curvature) > 0.015);
  if (chevronPts.length > 0) {
    const signGeo = trackGeo(new THREE.BoxGeometry(0.18, 1.15, 1.55));
    const signMat = trackMat(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb03a).multiplyScalar(1.45) }),
    );
    const chevronInst = new THREE.InstancedMesh(signGeo, signMat, chevronPts.length);
    chevronPts.forEach((p, idx) => {
      const signSide = p.curvature > 0 ? -1 : 1;
      const ox = p.x + p.nx * signSide * (ROAD_HALF_WIDTH + CURB_WIDTH + 2.8);
      const oz = p.z + p.nz * signSide * (ROAD_HALF_WIDTH + CURB_WIDTH + 2.8);
      _dummy.position.set(ox, 1.25, oz);
      _dummy.rotation.set(0, -Math.atan2(p.tz, p.tx) + Math.PI * 0.5, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      chevronInst.setMatrixAt(idx, _dummy.matrix);
    });
    chevronInst.instanceMatrix.needsUpdate = true;
    chevronInst.computeBoundingSphere();
    group.add(chevronInst);
  }

  // 8. Instanced Trackside Guardrails & High-Contrast Urban Tire Barriers
  const railSegs = TRACK.barriers.filter((b) => b.kind === 'guardrail');
  const tireSegs = TRACK.barriers.filter((b) => b.kind === 'tirewall');

  const railGeo = trackGeo(new THREE.BoxGeometry(1, 0.92, 0.36));
  const railMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x627084, metalness: 0.78, roughness: 0.28 }),
  );
  if (railSegs.length > 0) {
    const railInst = new THREE.InstancedMesh(railGeo, railMat, railSegs.length);
    railSegs.forEach((seg, idx) => {
      _dummy.position.set((seg.ax + seg.bx) * 0.5, 0.55, (seg.az + seg.bz) * 0.5);
      _dummy.rotation.set(0, -Math.atan2(seg.bz - seg.az, seg.bx - seg.ax), 0);
      _dummy.scale.set(seg.length + 0.25, 1, 1);
      _dummy.updateMatrix();
      railInst.setMatrixAt(idx, _dummy.matrix);
    });
    railInst.instanceMatrix.needsUpdate = true;
    railInst.computeBoundingSphere();
    railInst.receiveShadow = true;
    group.add(railInst);
  }

  const tireWallGeo = trackGeo(new THREE.BoxGeometry(1, 1.05, 0.92));
  const tireWallMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.08 }),
  );
  if (tireSegs.length > 0) {
    const tireInst = new THREE.InstancedMesh(tireWallGeo, tireWallMat, tireSegs.length);
    tireSegs.forEach((seg, idx) => {
      _dummy.position.set((seg.ax + seg.bx) * 0.5, 0.525, (seg.az + seg.bz) * 0.5);
      _dummy.rotation.set(0, -Math.atan2(seg.bz - seg.az, seg.bx - seg.ax), 0);
      _dummy.scale.set(seg.length + 0.3, 1, 1);
      _dummy.updateMatrix();
      tireInst.setMatrixAt(idx, _dummy.matrix);
      tireInst.setColorAt(idx, idx % 2 === 0 ? _color.setHex(0xd62e26) : _color.setHex(0xd8e0ea));
    });
    tireInst.instanceMatrix.needsUpdate = true;
    if (tireInst.instanceColor) tireInst.instanceColor.needsUpdate = true;
    tireInst.computeBoundingSphere();
    tireInst.receiveShadow = true;
    group.add(tireInst);
  }

  // 9. City Lighting System (Streetlamps, Traffic Signals & Pooled Dynamic Lights)
  const cityLighting = createCityLighting();
  group.add(cityLighting.group);

  // Additional neon reflection anchors from gantry & billboards
  const extraAnchors: RoadReflectionAnchor[] = [
    { x: 14, z: -2.2, heading: 0, colorHex: 0x22d3ee, width: 4.5, length: 18, opacity: 0.72 },
    { x: 14, z: 2.2, heading: 0, colorHex: 0xff9b38, width: 4.5, length: 18, opacity: 0.68 },
    { x: 18, z: -4.8, heading: 0, colorHex: 0xffa842, width: 5.0, length: 22, opacity: 0.55 },
  ];

  // 10. Overhead Pedestrian Bridges (framing skyline & backstretch without blocking clearance!)
  const bridgeSpots = [
    { x: 52, z: -108, rotY: Math.PI * 0.25 },
    { x: -148, z: -48, rotY: Math.PI * 0.65 },
  ];
  for (const b of bridgeSpots) {
    const bg = new THREE.Group();
    bg.position.set(b.x, 0, b.z);
    bg.rotation.y = b.rotY;
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 10.5, 1.6)), concreteMat);
      col.position.set(0, 5.25, side * 14.5);
      bg.add(col);
    }
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 2.2, 31)), steelMat);
    deck.position.set(0, 9.6, 0);
    bg.add(deck);
    const glassStrip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(3.92, 0.9, 28)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0.55,
        }),
      ),
    );
    glassStrip.position.set(0, 9.8, 0);
    bg.add(glassStrip);
    group.add(bg);
  }

  // 11. Parking Garage Landmark flanking East side of Drift Plaza
  const garage = new THREE.Group();
  garage.position.set(86, 0, 70);
  const gCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(22, 16, 46)), concreteMat);
  gCore.position.y = 8;
  garage.add(gCore);
  const gLightMat = trackMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xbae6fd).multiplyScalar(1.35) }));
  for (let floor = 0; floor < 4; floor++) {
    const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(23.2, 0.7, 47.2)), steelMat);
    slab.position.y = 3.2 + floor * 3.8;
    garage.add(slab);
    const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.3, 0.55, 42)), gLightMat);
    strip.position.set(-11.4, 2.5 + floor * 3.8, 0);
    garage.add(strip);
  }
  group.add(garage);

  // 12. Diverse Multi-Tier Urban Architecture District (4 Facade Styles + Rooftops & Aviation Beacons)
  const buildingMeshes: THREE.Object3D[] = [];
  const facadeMats = textures.buildingBaseMaps.map((base, idx) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        map: base,
        emissive: 0xffffff,
        emissiveMap: textures.buildingFacades[idx],
        emissiveIntensity: idx === 0 ? 1.15 : 1.0,
        roughness: idx === 0 ? 0.18 : 0.62,
        metalness: idx === 0 ? 0.68 : 0.22,
      }),
    ),
  );
  const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.78, metalness: 0.22 }));
  const beaconMat = trackMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2c24).multiplyScalar(2.4) }));
  const boxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.45, 6, 6));

  const rand = seededRand(2049);
  interface BuildingSpec {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    style: number;
    rot: number;
    hasCrown: boolean;
    hasBeacon: boolean;
  }
  const specs: BuildingSpec[] = [];

  // Hand-curated skyline heroes anchoring the Start/Finish straight & Turn 1 vistas
  const heroBuildings: BuildingSpec[] = [
    { x: 112, z: -38, w: 22, d: 18, h: 68, style: 0, rot: 0.12, hasCrown: true, hasBeacon: true },
    { x: 138, z: 24, w: 20, d: 18, h: 52, style: 0, rot: -0.08, hasCrown: true, hasBeacon: true },
    { x: 56, z: -56, w: 26, d: 16, h: 38, style: 2, rot: 0, hasCrown: true, hasBeacon: false },
    { x: -12, z: -64, w: 28, d: 18, h: 48, style: 0, rot: 0, hasCrown: true, hasBeacon: true },
    { x: -64, z: -66, w: 22, d: 20, h: 42, style: 1, rot: 0.06, hasCrown: true, hasBeacon: false },
    { x: -96, z: -36, w: 24, d: 18, h: 28, style: 2, rot: 0.1, hasCrown: false, hasBeacon: false },
    { x: 88, z: 32, w: 24, d: 16, h: 26, style: 2, rot: 0, hasCrown: true, hasBeacon: false },
    { x: -64, z: 46, w: 24, d: 20, h: 34, style: 1, rot: 0, hasCrown: true, hasBeacon: false },
    { x: -66, z: 86, w: 22, d: 22, h: 44, style: 0, rot: 0.15, hasCrown: true, hasBeacon: true },
    { x: 12, z: 126, w: 32, d: 20, h: 56, style: 0, rot: 0, hasCrown: true, hasBeacon: true },
  ];
  for (const hb of heroBuildings) {
    if (isClearForBuilding(hb.x, hb.z, Math.max(hb.w, hb.d) * 0.5)) {
      specs.push(hb);
    }
  }

  // Procedural outer city blocks ringing the entire circuit out to 280m
  for (let i = 0; i < 420 && specs.length < 96; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 42 + Math.pow(rand(), 0.72) * 238;
    const bx = Math.cos(angle) * dist;
    const bz = -35 + Math.sin(angle) * dist;
    const style = Math.floor(rand() * 4);
    const w = style === 3 ? 20 + rand() * 14 : 13 + rand() * 14;
    const d = style === 3 ? 16 + rand() * 12 : 12 + rand() * 13;
    const pad = Math.max(w, d) * 0.56;
    if (!isClearForBuilding(bx, bz, pad)) continue;
    // Avoid overlapping existing buildings
    if (specs.some((s) => Math.hypot(bx - s.x, bz - s.z) < Math.max(w, s.w) * 0.85 + 6)) {
      continue;
    }
    const baseH =
      style === 0
        ? 44 + rand() * 58
        : style === 1
          ? 24 + rand() * 26
          : style === 2
            ? 14 + rand() * 20
            : 10 + rand() * 8;
    specs.push({
      x: bx,
      z: bz,
      w,
      d,
      h: baseH,
      style,
      rot: Math.floor(rand() * 4) * (Math.PI * 0.5) + (rand() - 0.5) * 0.08,
      hasCrown: style < 2 && rand() < 0.72,
      hasBeacon: baseH > 46 && rand() < 0.65,
    });
  }

  specs.forEach((b, idx) => {
    const bg = new THREE.Group();
    bg.position.set(b.x, 0, b.z);
    bg.rotation.y = b.rot;

    const main = new THREE.Mesh(boxGeo, facadeMats[b.style]);
    main.position.y = b.h * 0.5;
    main.scale.set(b.w, b.h, b.d);
    bg.add(main);

    const roofCap = new THREE.Mesh(boxGeo, roofMat);
    roofCap.position.y = b.h + 0.35;
    roofCap.scale.set(b.w + 0.3, 0.7, b.d + 0.3);
    bg.add(roofCap);

    if (b.hasCrown) {
      const tier = new THREE.Mesh(boxGeo, b.style === 0 ? facadeMats[0] : roofMat);
      const th = 4.5 + (idx % 4) * 1.8;
      tier.position.y = b.h + 0.7 + th * 0.5;
      tier.scale.set(b.w * 0.62, th, b.d * 0.62);
      bg.add(tier);
      // Rooftop neon accent trim on flagship towers
      if (b.style === 0 && idx % 3 === 0) {
        const trim = new THREE.Mesh(boxGeo, idx % 2 === 0 ? cyanNeonMat : magentaNeonMat);
        trim.position.y = b.h + 0.85;
        trim.scale.set(b.w + 0.5, 0.45, b.d + 0.5);
        bg.add(trim);
      }
      if (b.hasBeacon) {
        const spire = new THREE.Mesh(boxGeo, steelMat);
        spire.position.y = b.h + th + 4.5;
        spire.scale.set(0.35, 8.0, 0.35);
        bg.add(spire);
        const bulb = new THREE.Mesh(beaconGeo, beaconMat);
        bulb.position.y = b.h + th + 8.6;
        bg.add(bulb);
      }
    }

    group.add(bg);
    buildingMeshes.push(bg);
  });

  // 13. Neon Roadside Billboards (matched with colored reflection streaks on wet tarmac!)
  const billboardSpots: Array<{ x: number; z: number; y: number; rotY: number; signIdx: number; color: number; streakX: number; streakZ: number; streakHeading: number }> = [
    { x: 64, z: -15.5, y: 6.2, rotY: -Math.PI * 0.16, signIdx: 0, color: 0x22d3ee, streakX: 60, streakZ: -2.2, streakHeading: 0 },
    { x: 162, z: -48, y: 7.4, rotY: Math.PI * 0.62, signIdx: 1, color: 0xe879f9, streakX: 158, streakZ: -46, streakHeading: -Math.PI * 0.45 },
    { x: -120, z: -102, y: 6.8, rotY: Math.PI * 0.25, signIdx: 2, color: 0xf97316, streakX: -116, streakZ: -114, streakHeading: Math.PI * 0.08 },
    { x: -8, z: 36, y: 5.8, rotY: Math.PI * 0.35, signIdx: 3, color: 0xfbbf24, streakX: 12, streakZ: 34, streakHeading: Math.PI * 0.5 },
  ];
  const boardGeo = trackGeo(new THREE.PlaneGeometry(11.5, 4.3));
  const boardFrameGeo = trackGeo(new THREE.BoxGeometry(12.0, 4.7, 0.35));
  for (const bs of billboardSpots) {
    const bb = new THREE.Group();
    bb.position.set(bs.x, bs.y, bs.z);
    bb.rotation.y = bs.rotY;
    const pole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, bs.y, 0.45)), steelMat);
    pole.position.y = -bs.y * 0.5;
    bb.add(pole);
    const frame = new THREE.Mesh(boardFrameGeo, steelMat);
    bb.add(frame);
    const signMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.neonSignMaps[bs.signIdx],
        color: new THREE.Color(1.2, 1.2, 1.2),
      }),
    );
    const front = new THREE.Mesh(boardGeo, signMat);
    front.position.z = 0.2;
    bb.add(front);
    const back = new THREE.Mesh(boardGeo, signMat);
    back.position.z = -0.2;
    back.rotation.y = Math.PI;
    bb.add(back);
    group.add(bb);

    extraAnchors.push({
      x: bs.streakX,
      z: bs.streakZ,
      heading: bs.streakHeading,
      colorHex: bs.color,
      width: 4.0,
      length: 16.0,
      opacity: 0.65,
    });
  }

  // 14. Moody Rain-Darkened Urban Street Trees (sparse accents in medians & outskirts)
  const treeCoords: Array<{ x: number; z: number; s: number; rot: number }> = [];
  for (let i = 0; i < 160 && treeCoords.length < 36; i++) {
    const tx = (rand() - 0.5) * 320;
    const tz = -35 + (rand() - 0.5) * 280;
    if (!isClearForBuilding(tx, tz, 2.5)) continue;
    if (specs.some((s) => Math.hypot(tx - s.x, tz - s.z) < Math.max(s.w, s.d) * 0.65 + 2)) continue;
    treeCoords.push({ x: tx, z: tz, s: 0.78 + rand() * 0.45, rot: rand() * Math.PI * 2 });
  }
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.34, 3.0, 6));
  trunkGeo.translate(0, 1.5, 0);
  const crownGeo = trackGeo(new THREE.DodecahedronGeometry(2.1, 0));
  crownGeo.translate(0, 4.4, 0);
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262220, roughness: 0.72 }));
  const foliageMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x162925, roughness: 0.55 }));
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeCoords.length));
  const crowns = new THREE.InstancedMesh(crownGeo, foliageMat, Math.max(1, treeCoords.length));
  treeCoords.forEach((t, idx) => {
    _dummy.position.set(t.x, 0, t.z);
    _dummy.rotation.set(0, t.rot, 0);
    _dummy.scale.set(t.s, t.s, t.s);
    _dummy.updateMatrix();
    trunks.setMatrixAt(idx, _dummy.matrix);
    crowns.setMatrixAt(idx, _dummy.matrix);
  });
  trunks.count = treeCoords.length;
  crowns.count = treeCoords.length;
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  group.add(trunks, crowns);

  // 15. Layered Wet-Road Reflections (Static streetlight/neon streaks + dynamic car pools)
  const reflections = createWetRoadReflections(textures, [
    ...cityLighting.reflectionAnchors,
    ...extraAnchors,
  ]);
  group.add(reflections.group);

  // 16. Zero-GC Pooled Wet Tire Spray & Road Mist System
  const MAX_POOL = 240;
  const slots: ParticleSlot[] = Array.from({ length: MAX_POOL }, () => ({
    active: false,
    x: 0,
    y: -100,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    life: 1,
    size: 1,
    grow: 1,
    isSpray: true,
  }));
  const particleGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const particleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: textures.smokeMap,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  const particleInst = new THREE.InstancedMesh(particleGeo, particleMat, MAX_POOL);
  particleInst.frustumCulled = false;
  particleInst.renderOrder = 3;
  for (let i = 0; i < MAX_POOL; i++) {
    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0.001, 0.001, 0.001);
    _dummy.updateMatrix();
    particleInst.setMatrixAt(i, _dummy.matrix);
    particleInst.setColorAt(i, _color.setHex(0xb8d4f0));
  }
  particleInst.instanceMatrix.needsUpdate = true;
  if (particleInst.instanceColor) particleInst.instanceColor.needsUpdate = true;
  group.add(particleInst);

  let particleBudget = initialProfile.maxParticles;
  let spawnCursor = 0;
  let emitAccum = 0;

  const spawnParticle = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    isSpray: boolean,
    intensity: number,
  ) => {
    const slot = slots[spawnCursor];
    spawnCursor = (spawnCursor + 1) % Math.max(1, Math.min(particleBudget, MAX_POOL));
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.life = isSpray ? 0.42 + Math.random() * 0.28 : 0.6 + Math.random() * 0.3;
    slot.size = 0.42 + intensity * 0.62;
    slot.grow = isSpray ? 2.4 : 2.2;
    slot.isSpray = isSpray;
  };

  const applyGraphicsProfile = (profile: GraphicsProfile) => {
    particleBudget = Math.min(profile.maxParticles, MAX_POOL);
    wetRoad.setRippleQuality(profile.wetRippleQuality);
    // Keep hero buildings always visible; gracefully scale distant outer towers
    const keepCount = Math.max(heroBuildings.length, Math.floor(buildingMeshes.length * profile.buildingDensity));
    buildingMeshes.forEach((bm, idx) => {
      bm.visible = idx < keepCount;
    });
    const tCount = Math.max(8, Math.floor(treeCoords.length * profile.treeDensity));
    trunks.count = tCount;
    crowns.count = tCount;
  };
  applyGraphicsProfile(initialProfile);

  const resetParticles = () => {
    for (let i = 0; i < MAX_POOL; i++) {
      slots[i].active = false;
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0.001, 0.001, 0.001);
      _dummy.updateMatrix();
      particleInst.setMatrixAt(i, _dummy.matrix);
    }
    particleInst.instanceMatrix.needsUpdate = true;
  };

  const update = (
    camera: THREE.Camera,
    vehicle: VehicleState,
    dt: number,
    elapsedTime: number,
    profile: GraphicsProfile,
  ) => {
    wetRoad.update(elapsedTime);
    cityLighting.updateDynamicLights(vehicle, profile.dynamicStreetLights);
    reflections.updateCarReflections(vehicle);

    const onWetRoad =
      vehicle.surface === SurfaceType.Asphalt ||
      vehicle.surface === SurfaceType.Skidpad ||
      vehicle.surface === SurfaceType.Curb;

    // Emit realistic rain spray behind rear tires proportionally to speed AND drifting slip!
    const speedFactor = onWetRoad ? Math.max(0, (vehicle.speedAbs - 6.5) / 48) : 0;
    const driftFactor = vehicle.slipRatio > 0.14 && vehicle.speedAbs > 3.5 ? vehicle.slipRatio : 0;
    const sprayIntensity = Math.min(1.0, speedFactor * 0.72 + driftFactor * 0.92);

    if (sprayIntensity > 0.05) {
      emitAccum += dt * (10 + sprayIntensity * 48);
      const fwdX = Math.cos(vehicle.heading);
      const fwdZ = Math.sin(vehicle.heading);
      const rightX = -fwdZ;
      const rightZ = fwdX;
      while (emitAccum >= 1) {
        emitAccum -= 1;
        for (const side of [-0.90, 0.90]) {
          const wx = vehicle.x - fwdX * 1.48 + rightX * side + (Math.random() - 0.5) * 0.18;
          const wz = vehicle.z - fwdZ * 1.48 + rightZ * side + (Math.random() - 0.5) * 0.18;
          spawnParticle(
            wx,
            0.18,
            wz,
            -vehicle.vx * 0.16 + rightX * side * 0.9 + (Math.random() - 0.5) * 0.8,
            0.65 + sprayIntensity * 1.45 + Math.random() * 0.7,
            -vehicle.vz * 0.16 + rightZ * side * 0.9 + (Math.random() - 0.5) * 0.8,
            onWetRoad,
            sprayIntensity,
          );
        }
      }
    }

    _tempQuat.copy(camera.quaternion);
    let dirty = false;
    for (let i = 0; i < MAX_POOL; i++) {
      const s = slots[i];
      if (!s.active) continue;
      dirty = true;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0.001, 0.001, 0.001);
        _dummy.updateMatrix();
        particleInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const p = s.age / s.life;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.vy -= 1.8 * dt;
      if (s.y < 0.15) s.y = 0.15;

      const scale = s.size * (0.55 + p * s.grow) * (1 - p * 0.52);
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.quaternion.copy(_tempQuat);
      _dummy.scale.set(scale, scale, scale);
      _dummy.updateMatrix();
      particleInst.setMatrixAt(i, _dummy.matrix);
      particleInst.setColorAt(
        i,
        s.isSpray ? _color.setHex(0xb4d0ec) : _color.setHex(0x6b707a),
      );
    }
    if (dirty) {
      particleInst.instanceMatrix.needsUpdate = true;
      if (particleInst.instanceColor) particleInst.instanceColor.needsUpdate = true;
    }
  };

  const updateGantryLights = (
    countdown: number,
    raceStarted: boolean,
    isTimeTrial: boolean,
  ) => {
    if (!isTimeTrial) {
      for (const m of gantryLights) {
        m.emissive.setHex(0x14d87a);
        m.emissiveIntensity = 1.6;
      }
      return;
    }
    if (!raceStarted && countdown > 0) {
      const litCount = Math.max(0, Math.min(3, Math.ceil(3.01 - countdown)));
      gantryLights.forEach((m, idx) => {
        if (idx < litCount) {
          m.emissive.setHex(0xff2a1f);
          m.emissiveIntensity = 3.8;
        } else {
          m.emissive.setHex(0x111111);
          m.emissiveIntensity = 0;
        }
      });
    } else {
      for (const m of gantryLights) {
        m.emissive.setHex(0x1ef08a);
        m.emissiveIntensity = 2.8;
      }
    }
  };

  return {
    group,
    moonDirection,
    gantryLights,
    wetRoad,
    cityLighting,
    reflections,
    applyGraphicsProfile,
    update,
    updateGantryLights,
    resetParticles,
    dispose: () => {
      wetRoad.dispose();
      cityLighting.dispose();
      reflections.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}

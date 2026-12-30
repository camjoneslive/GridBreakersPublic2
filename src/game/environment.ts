import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import {
  CURB_WIDTH,
  GRAVEL_MARGIN,
  groundHeightAt,
  PLAZA_BOUNDS,
  ROAD_HALF_WIDTH,
  TRACK,
} from './track';
import { GraphicsProfile, SurfaceType, VehicleState } from './types';

export interface EnvironmentRig {
  group: THREE.Group;
  sunDirection: THREE.Vector3;
  gantryLights: THREE.MeshStandardMaterial[]; // 3 start light pods
  treeMeshes: THREE.InstancedMesh[];
  rockMesh: THREE.InstancedMesh;
  applyGraphicsProfile: (profile: GraphicsProfile) => void;
  updateParticles: (
    camera: THREE.Camera,
    vehicle: VehicleState,
    dt: number,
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
  isDust: boolean;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Generates a ribbon BufferGeometry along the closed circuit spline at constant Y offset.
 */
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
      // CCW winding when viewed from +Y gives upward (+Y) face normals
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

/**
 * Creates a rounded rectangle shape in XZ for the open Drift/Testing Plaza.
 */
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

  // Sun direction matching the directional key light (golden late-afternoon California/Alpine sunlight)
  const sunDirection = new THREE.Vector3(0.55, 0.44, 0.70).normalize();

  // 1. Dynamic Atmospheric Sky Dome Shader with lightweight procedural clouds (zero extra draw calls)
  const skyGeo = trackGeo(new THREE.SphereGeometry(580, 32, 18));
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: sunDirection.clone() },
        uTopColor: { value: new THREE.Color(0x1f5ea8) },
        uMidColor: { value: new THREE.Color(0x6db0e4) },
        uHorizonColor: { value: new THREE.Color(0xedd6bc) },
        uSunColor: { value: new THREE.Color(0xfff0c4) },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;

        float cloudBand(vec2 p) {
          float n = sin(p.x * 2.1 + sin(p.y * 1.4)) * 0.5 + 0.5;
          float n2 = sin(p.x * 4.7 - p.y * 3.1) * 0.5 + 0.5;
          return smoothstep(0.56, 0.88, n * 0.65 + n2 * 0.35);
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.24, h));
          col = mix(col, uTopColor, smoothstep(0.20, 0.86, h));

          // Soft sunlit horizon clouds
          if (d.y > 0.04) {
            vec2 skyUv = d.xz / (d.y + 0.22);
            float c = cloudBand(skyUv * 1.35 + vec2(0.8, -0.4));
            float fade = smoothstep(0.04, 0.18, d.y) * smoothstep(0.85, 0.26, d.y);
            vec3 cloudCol = mix(vec3(0.96, 0.94, 0.92), uSunColor, 0.22);
            col = mix(col, cloudCol, c * fade * 0.42);
          }

          float sunDot = max(dot(d, uSunDir), 0.0);
          col += uSunColor * pow(sunDot, 240.0) * 1.25;
          col += uSunColor * pow(sunDot, 14.0) * 0.26;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // 2. Extended Sculpted Valley Terrain with Vertex-Colored Elevation Gradients
  const terrainSize = 680;
  const terrainSegs = 96;
  const terrainGeo = trackGeo(
    new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs),
  );
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cMeadow = new THREE.Color(0x4c7333);
  const cHill = new THREE.Color(0x566b38);
  const cRock = new THREE.Color(0x7d6d59);
  const cPeak = new THREE.Color(0xa69888);

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i) - 35;
    posAttr.setZ(i, vz);
    const h = groundHeightAt(vx, vz);
    posAttr.setY(i, h);

    if (h < 3.5) {
      _color.copy(cMeadow);
    } else if (h < 14) {
      _color.copy(cMeadow).lerp(cHill, (h - 3.5) / 10.5);
    } else if (h < 28) {
      _color.copy(cHill).lerp(cRock, (h - 14) / 14);
    } else {
      _color.copy(cRock).lerp(cPeak, Math.min(1, (h - 28) / 22));
    }
    colors[i * 3] = _color.r;
    colors[i * 3 + 1] = _color.g;
    colors[i * 3 + 2] = _color.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.grassMap,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // 3. Gravel Runoff Ribbon (y = 0.014) + Racing Curb Ribbons (y = 0.028) + Main Asphalt (y = 0.042)
  const gravelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.gravelMap,
      roughness: 0.96,
      metalness: 0.0,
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

  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.curbMap,
      roughness: 0.78,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const curbLeft = new THREE.Mesh(
    trackGeo(buildTrackRibbon(ROAD_HALF_WIDTH + CURB_WIDTH, -ROAD_HALF_WIDTH + 0.05, 0.032, 1, 0.3)),
    curbMat,
  );
  const curbRight = new THREE.Mesh(
    trackGeo(buildTrackRibbon(-ROAD_HALF_WIDTH + 0.05, ROAD_HALF_WIDTH + CURB_WIDTH, 0.032, 1, 0.3)),
    curbMat,
  );
  curbLeft.receiveShadow = true;
  curbRight.receiveShadow = true;
  group.add(curbLeft, curbRight);

  const asphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.asphaltMap,
      bumpMap: textures.asphaltBump,
      bumpScale: 0.025,
      roughness: 0.84,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const roadMesh = new THREE.Mesh(
    trackGeo(buildTrackRibbon(ROAD_HALF_WIDTH, ROAD_HALF_WIDTH, 0.046, 1, 0.065)),
    asphaltMat,
  );
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Start / Finish Checkered Strip right at (16, 0)
  const finishMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.finishLineMap,
      roughness: 0.72,
      metalness: 0.02,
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

  // Painted starting grid box directly around spawn (-4, 0)
  const gridLineMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf4f7fb,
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

  // 4. Open Driving / Drift Testing Plaza (Skidpad) + Connector Apron
  const skidpadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.skidpadMap,
      roughness: 0.85,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const plazaShape = createRoundedRectShape(
    PLAZA_BOUNDS.halfW,
    PLAZA_BOUNDS.halfD,
    PLAZA_BOUNDS.cornerRadius,
  );
  const plazaGeo = trackGeo(new THREE.ShapeGeometry(plazaShape, 12));
  plazaGeo.rotateX(-Math.PI / 2);
  // Normalize UVs smoothly across plaza surface
  const pUv = plazaGeo.attributes.uv;
  const pPos = plazaGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    pUv.setXY(i, (pPos.getX(i) + 50) / 100, (pPos.getZ(i) + 32) / 64);
  }
  const plazaMesh = new THREE.Mesh(plazaGeo, skidpadMat);
  plazaMesh.position.set(PLAZA_BOUNDS.centerX, 0.036, PLAZA_BOUNDS.centerZ);
  plazaMesh.receiveShadow = true;
  group.add(plazaMesh);

  // Wide paved connector apron linking Main Straight to Drift Plaza
  const apronW = PLAZA_BOUNDS.connectorMaxX - PLAZA_BOUNDS.connectorMinX;
  const apronD = PLAZA_BOUNDS.connectorMaxZ - PLAZA_BOUNDS.connectorMinZ + 4;
  const apronGeo = trackGeo(new THREE.PlaneGeometry(apronW, apronD));
  apronGeo.rotateX(-Math.PI / 2);
  const apronMesh = new THREE.Mesh(apronGeo, skidpadMat);
  apronMesh.position.set(
    (PLAZA_BOUNDS.connectorMinX + PLAZA_BOUNDS.connectorMaxX) * 0.5,
    0.034,
    (PLAZA_BOUNDS.connectorMinZ + PLAZA_BOUNDS.connectorMaxZ) * 0.5,
  );
  apronMesh.receiveShadow = true;
  group.add(apronMesh);

  // Painted circular drift ring guides on the skidpad
  const ringMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf5b041,
      transparent: true,
      opacity: 0.78,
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

  // Entry guide chevrons pointing from main straight toward Drift Plaza
  const chevronGeo = trackGeo(new THREE.PlaneGeometry(6.5, 0.9));
  chevronGeo.rotateX(-Math.PI / 2);
  for (let c = 0; c < 3; c++) {
    const ch = new THREE.Mesh(chevronGeo, ringMat);
    ch.position.set(12, 0.058, 17 + c * 7.5);
    group.add(ch);
  }

  // Instanced safety cones on Drift Plaza
  const coneGeo = trackGeo(new THREE.ConeGeometry(0.32, 0.85, 10));
  coneGeo.translate(0, 0.425, 0);
  const coneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      roughness: 0.52,
      metalness: 0.04,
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

  // 5. Iconic Start/Finish Gantry Arch Landmark (frames initial spawn view!)
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262e39,
      metalness: 0.72,
      roughness: 0.36,
    }),
  );
  const gantryWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6ebf0,
      metalness: 0.25,
      roughness: 0.5,
    }),
  );
  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(16, 0, 0);

  const legGeo = trackGeo(new THREE.BoxGeometry(1.4, 9.6, 1.4));
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(0, 4.8, side * (ROAD_HALF_WIDTH + 2.4));
    leg.castShadow = true;
    gantryGroup.add(leg);
    const foot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 1.1, 2.2)), gantryWhiteMat);
    foot.position.set(0, 0.55, side * (ROAD_HALF_WIDTH + 2.4));
    gantryGroup.add(foot);
  }

  const beamGeo = trackGeo(new THREE.BoxGeometry(2.1, 2.8, ROAD_HALF_WIDTH * 2 + 6.4));
  const beam = new THREE.Mesh(beamGeo, steelMat);
  beam.position.set(0, 8.8, 0);
  beam.castShadow = true;
  gantryGroup.add(beam);

  const bannerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.gantryBannerMap,
      roughness: 0.42,
      metalness: 0.1,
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

  // 3 live starting signal light pods facing spawn (-X)
  const gantryLights: THREE.MeshStandardMaterial[] = [];
  const podGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.2, 14));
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
    pod.position.set(-1.14, 7.1, (i - 1) * 2.2);
    gantryGroup.add(pod);
    gantryLights.push(lMat);
  }
  group.add(gantryGroup);

  // 6. Grandstand & Pit Garage Complex on North Side of Main Straight (-Z)
  const grandstandGroup = new THREE.Group();
  grandstandGroup.position.set(18, 0, -24);

  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.85, metalness: 0.04 }),
  );
  const seatTierMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2f5a87, roughness: 0.72, metalness: 0.06 }),
  );
  const accentOrangeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe34724, roughness: 0.48, metalness: 0.14 }),
  );

  // Tiered seating rows visibly facing +Z toward the main straight
  const standRear = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44, 7.6, 4.2)), concreteMat);
  standRear.position.set(0, 3.8, -6.8);
  standRear.castShadow = true;
  standRear.receiveShadow = true;
  grandstandGroup.add(standRear);
  const pressBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(36, 1.8, 3.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.16, metalness: 0.65 })),
  );
  pressBox.position.set(0, 8.2, -5.8);
  grandstandGroup.add(pressBox);
  for (let tier = 0; tier < 6; tier++) {
    const stepBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44, 0.95, 1.65)), concreteMat);
    stepBase.position.set(0, 0.48 + tier * 0.92, 3.2 - tier * 1.45);
    stepBase.receiveShadow = true;
    grandstandGroup.add(stepBase);
    const row = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(43, 0.28, 1.0)), tier % 2 === 0 ? seatTierMat : accentOrangeMat);
    row.position.set(0, 1.06 + tier * 0.92, 3.2 - tier * 1.45);
    grandstandGroup.add(row);
  }
  // Low concrete trackside wall lip
  const frontLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44.2, 1.15, 0.45)), concreteMat);
  frontLip.position.set(0, 0.58, 4.25);
  grandstandGroup.add(frontLip);
  // Cantilevered canopy roof
  const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(46, 0.6, 13.5)), gantryWhiteMat);
  canopy.position.set(0, 10.6, -1.4);
  canopy.rotation.x = 0.08;
  canopy.castShadow = true;
  grandstandGroup.add(canopy);
  const canopyLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(46.2, 0.85, 0.5)), accentOrangeMat);
  canopyLip.position.set(0, 11.1, 5.1);
  grandstandGroup.add(canopyLip);
  for (const sx of [-18, -6, 6, 18]) {
    const col = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.6, 10.5, 0.6)), steelMat);
    col.position.set(sx, 5.25, -7.2);
    grandstandGroup.add(col);
  }
  group.add(grandstandGroup);

  // Pit Garage Building beside Grandstand
  const pitBuilding = new THREE.Group();
  pitBuilding.position.set(-34, 0, -25);
  const pitHull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36, 6.2, 12)), gantryWhiteMat);
  pitHull.position.set(0, 3.1, 0);
  pitHull.castShadow = true;
  pitHull.receiveShadow = true;
  pitBuilding.add(pitHull);
  const pitFascia = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(36.4, 1.2, 12.4)), steelMat);
  pitFascia.position.set(0, 6.4, 0);
  pitBuilding.add(pitFascia);
  const bayMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.65 }));
  for (let b = 0; b < 4; b++) {
    const bay = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.6, 3.8)), bayMat);
    bay.position.set(-12 + b * 8, 2.0, 6.04);
    pitBuilding.add(bay);
  }
  group.add(pitBuilding);

  // 7. Sector Checkpoint Pylons (CP1, CP2, CP3) so timing gates read visually in 3D
  for (let i = 1; i < TRACK.checkpoints.length; i++) {
    const cp = TRACK.checkpoints[i];
    const gate = new THREE.Group();
    gate.position.set(cp.x, 0, cp.z);
    gate.rotation.y = -Math.atan2(cp.tz, cp.tx);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 5.8, 0.65)), gantryWhiteMat);
      post.position.set(0, 2.9, side * (ROAD_HALF_WIDTH + 1.8));
      post.castShadow = true;
      gate.add(post);
      const topFlag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.85, 1.2, 0.85)), accentOrangeMat);
      topFlag.position.set(0, 5.6, side * (ROAD_HALF_WIDTH + 1.8));
      gate.add(topFlag);
    }
    group.add(gate);
  }

  // 7b. Trackside Corner Chevron Boards & Paddock Pennant Flags for visual depth & turn readability
  const chevronPts = TRACK.points.filter((_, i) => i % 10 === 0 && Math.abs(_.curvature) > 0.015);
  if (chevronPts.length > 0) {
    const signGeo = trackGeo(new THREE.BoxGeometry(0.18, 1.15, 1.55));
    const signMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf5b041, roughness: 0.42, metalness: 0.08 }),
    );
    const chevronInst = new THREE.InstancedMesh(signGeo, signMat, chevronPts.length);
    chevronPts.forEach((p, idx) => {
      const signSide = p.curvature > 0 ? -1 : 1; // outside of corner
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

  // Subtle dark rubber braking-zone decals approaching Turn 1 & on Drift Plaza ring
  const skidDecalMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x0b0e12,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );
  const brakeTrackGeo = trackGeo(new THREE.PlaneGeometry(24, 0.52));
  brakeTrackGeo.rotateX(-Math.PI / 2);
  for (const laneZ of [-2.4, -0.8, 0.8, 2.4]) {
    const mark = new THREE.Mesh(brakeTrackGeo, skidDecalMat);
    mark.position.set(82, 0.056, laneZ);
    group.add(mark);
  }
  const driftRingMark = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(11.4, 13.0, 44)),
    skidDecalMat,
  );
  driftRingMark.rotation.x = -Math.PI / 2;
  driftRingMark.position.set(PLAZA_BOUNDS.centerX - 12, 0.052, PLAZA_BOUNDS.centerZ);
  group.add(driftRingMark);

  // Colorful racing pennant flags along grandstand flank
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 7.6, 6));
  const flagGeo = trackGeo(new THREE.BoxGeometry(0.1, 2.2, 1.15));
  const flagColors = [0xf25c2a, 0xf5b041, 0x2a7ec9, 0xe8edf4];
  for (let f = 0; f < 6; f++) {
    const fx = -10 + f * 12;
    const fz = -15.6;
    const pole = new THREE.Mesh(poleGeo, steelMat);
    pole.position.set(fx, 3.8, fz);
    group.add(pole);
    const flagMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: flagColors[f % flagColors.length],
        roughness: 0.55,
      }),
    );
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(fx, 6.4, fz + 0.58);
    flag.rotation.y = 0.28;
    group.add(flag);
  }

  // 8. Instanced Trackside Guardrails & Red/White Tire Barrier Walls
  const railSegs = TRACK.barriers.filter((b) => b.kind === 'guardrail');
  const tireSegs = TRACK.barriers.filter((b) => b.kind === 'tirewall');

  const railGeo = trackGeo(new THREE.BoxGeometry(1, 0.88, 0.36));
  const railMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xbac2cc, metalness: 0.68, roughness: 0.38 }),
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
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.06 }),
  );
  if (tireSegs.length > 0) {
    const tireInst = new THREE.InstancedMesh(tireWallGeo, tireWallMat, tireSegs.length);
    tireSegs.forEach((seg, idx) => {
      _dummy.position.set((seg.ax + seg.bx) * 0.5, 0.525, (seg.az + seg.bz) * 0.5);
      _dummy.rotation.set(0, -Math.atan2(seg.bz - seg.az, seg.bx - seg.ax), 0);
      _dummy.scale.set(seg.length + 0.3, 1, 1);
      _dummy.updateMatrix();
      tireInst.setMatrixAt(idx, _dummy.matrix);
      tireInst.setColorAt(idx, idx % 2 === 0 ? _color.setHex(0xd63928) : _color.setHex(0xf0f2f5));
    });
    tireInst.instanceMatrix.needsUpdate = true;
    if (tireInst.instanceColor) tireInst.instanceColor.needsUpdate = true;
    tireInst.computeBoundingSphere();
    tireInst.castShadow = true;
    tireInst.receiveShadow = true;
    group.add(tireInst);
  }

  // 9. Instanced Stylized Mediterranean/Alpine Trees (composite trunk + 2-tier canopy)
  const rand = seededRand(9021);
  const treeCoords: Array<{ x: number; z: number; y: number; s: number; rot: number }> = [];
  for (let i = 0; i < 650 && treeCoords.length < 180; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 24 + Math.pow(rand(), 0.72) * 208;
    const tx = Math.cos(angle) * dist;
    const tz = -35 + Math.sin(angle) * dist;

    // Keep track, gravel, plaza, connector, and grandstand completely clear
    const h = groundHeightAt(tx, tz);
    if (h <= 0.15) {
      // Allow a few infield decorative trees far from road/buildings
      const onPaddock = tx > -64 && tx < 56 && tz > -42 && tz < 14;
      const inPlaza =
        tx > PLAZA_BOUNDS.centerX - PLAZA_BOUNDS.halfW - 10 &&
        tx < PLAZA_BOUNDS.centerX + PLAZA_BOUNDS.halfW + 10 &&
        tz > PLAZA_BOUNDS.centerZ - PLAZA_BOUNDS.halfD - 10 &&
        tz < PLAZA_BOUNDS.centerZ + PLAZA_BOUNDS.halfD + 10;
      const nearTrack = TRACK.points.some((p) => Math.hypot(tx - p.x, tz - p.z) < ROAD_HALF_WIDTH + 14);
      if (onPaddock || inPlaza || nearTrack) continue;
    }
    if (h > 34) continue;
    treeCoords.push({
      x: tx,
      z: tz,
      y: h,
      s: 0.78 + rand() * 0.62,
      rot: rand() * Math.PI * 2,
    });
  }

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.42, 3.2, 6));
  trunkGeo.translate(0, 1.6, 0);
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c4636, roughness: 0.92 }));
  const canopyLowGeo = trackGeo(new THREE.ConeGeometry(2.6, 5.4, 7));
  canopyLowGeo.translate(0, 5.1, 0);
  const canopyTopGeo = trackGeo(new THREE.ConeGeometry(1.9, 4.4, 7));
  canopyTopGeo.translate(0, 7.6, 0);
  const foliageMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }));

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const crownsA = new THREE.InstancedMesh(canopyLowGeo, foliageMat, treeCoords.length);
  const crownsB = new THREE.InstancedMesh(canopyTopGeo, foliageMat, treeCoords.length);

  treeCoords.forEach((t, idx) => {
    _dummy.position.set(t.x, t.y, t.z);
    _dummy.rotation.set(0, t.rot, 0);
    _dummy.scale.set(t.s, t.s, t.s);
    _dummy.updateMatrix();
    trunks.setMatrixAt(idx, _dummy.matrix);
    crownsA.setMatrixAt(idx, _dummy.matrix);
    crownsB.setMatrixAt(idx, _dummy.matrix);
    const shade = 0.72 + rand() * 0.42;
    const warmPick = rand();
    if (warmPick > 0.72) {
      // Sunlit golden-olive Mediterranean cypress tint
      crownsA.setColorAt(idx, _color.setRGB(0.18 * shade, 0.29 * shade, 0.11 * shade));
      crownsB.setColorAt(idx, _color.setRGB(0.24 * shade, 0.36 * shade, 0.13 * shade));
    } else {
      crownsA.setColorAt(idx, _color.setRGB(0.09 * shade, 0.23 * shade, 0.10 * shade));
      crownsB.setColorAt(idx, _color.setRGB(0.13 * shade, 0.30 * shade, 0.13 * shade));
    }
  });
  for (const m of [trunks, crownsA, crownsB]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    group.add(m);
  }
  crownsA.castShadow = true;
  crownsB.castShadow = true;
  const treeMeshes = [trunks, crownsA, crownsB];

  // 10. Instanced Hillside Rocks / Boulders
  const rockCoords: Array<{ x: number; z: number; y: number; sx: number; sy: number; sz: number; rot: number }> = [];
  for (let i = 0; i < 320 && rockCoords.length < 75; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 62 + rand() * 190;
    const rx = Math.cos(angle) * dist;
    const rz = -35 + Math.sin(angle) * dist;
    const ry = groundHeightAt(rx, rz);
    if (ry < 1.2) continue;
    const base = 1.4 + rand() * 3.8;
    rockCoords.push({
      x: rx,
      z: rz,
      y: ry - base * 0.25,
      sx: base * (0.9 + rand() * 0.6),
      sy: base * (0.65 + rand() * 0.45),
      sz: base * (0.85 + rand() * 0.55),
      rot: rand() * Math.PI * 2,
    });
  }
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1, 0));
  const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.04 }));
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCoords.length);
  rockCoords.forEach((r, idx) => {
    _dummy.position.set(r.x, r.y, r.z);
    _dummy.rotation.set(rand() * 0.3, r.rot, rand() * 0.3);
    _dummy.scale.set(r.sx, r.sy, r.sz);
    _dummy.updateMatrix();
    rockMesh.setMatrixAt(idx, _dummy.matrix);
    const tone = 0.48 + rand() * 0.16;
    rockMesh.setColorAt(idx, _color.setRGB(tone * 1.04, tone, tone * 0.94));
  });
  rockMesh.instanceMatrix.needsUpdate = true;
  if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
  rockMesh.computeBoundingSphere();
  group.add(rockMesh);

  // 11. Zero-GC Object-Pooled Particle System (tire smoke & grass/gravel dust)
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
    isDust: false,
  }));
  const particleGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const particleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: textures.smokeMap,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    }),
  );
  const particleInst = new THREE.InstancedMesh(particleGeo, particleMat, MAX_POOL);
  particleInst.frustumCulled = false;
  for (let i = 0; i < MAX_POOL; i++) {
    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0.001, 0.001, 0.001);
    _dummy.updateMatrix();
    particleInst.setMatrixAt(i, _dummy.matrix);
    particleInst.setColorAt(i, _color.setHex(0xe8eef4));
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
    isDust: boolean,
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
    slot.life = isDust ? 0.55 + Math.random() * 0.25 : 0.72 + Math.random() * 0.35;
    slot.size = 0.55 + intensity * 0.55;
    slot.grow = isDust ? 2.1 : 2.8;
    slot.isDust = isDust;
  };

  const applyGraphicsProfile = (profile: GraphicsProfile) => {
    particleBudget = Math.min(profile.maxParticles, MAX_POOL);
    const tCount = Math.max(20, Math.floor(treeCoords.length * profile.treeDensity));
    for (const m of treeMeshes) m.count = tCount;
    rockMesh.count = Math.max(18, Math.floor(rockCoords.length * profile.rockDensity));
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

  const updateParticles = (camera: THREE.Camera, vehicle: VehicleState, dt: number) => {
    const isDust =
      vehicle.surface === SurfaceType.Gravel || vehicle.surface === SurfaceType.Grass;

    if (vehicle.slipRatio > 0.14 && vehicle.speedAbs > 4.0) {
      emitAccum += dt * (18 + vehicle.slipRatio * 48);
      const fwdX = Math.cos(vehicle.heading);
      const fwdZ = Math.sin(vehicle.heading);
      const rightX = -fwdZ;
      const rightZ = fwdX;
      while (emitAccum >= 1) {
        emitAccum -= 1;
        // Rear left & right tires
        for (const side of [-0.88, 0.88]) {
          const wx = vehicle.x - fwdX * 1.38 + rightX * side + (Math.random() - 0.5) * 0.2;
          const wz = vehicle.z - fwdZ * 1.38 + rightZ * side + (Math.random() - 0.5) * 0.2;
          spawnParticle(
            wx,
            0.22,
            wz,
            -vehicle.vx * 0.08 + (Math.random() - 0.5) * 1.1,
            0.9 + Math.random() * 1.2,
            -vehicle.vz * 0.08 + (Math.random() - 0.5) * 1.1,
            isDust,
            vehicle.slipRatio,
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
      s.vy *= 0.96;

      const scale = s.size * (0.6 + p * s.grow) * (1 - p * 0.55);
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.quaternion.copy(_tempQuat);
      _dummy.scale.set(scale, scale, scale);
      _dummy.updateMatrix();
      particleInst.setMatrixAt(i, _dummy.matrix);
      if (s.isDust) {
        particleInst.setColorAt(i, _color.setHex(0xb8a88d));
      } else {
        particleInst.setColorAt(i, _color.setHex(0xe9eef4));
      }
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
        m.emissive.setHex(0x14b866);
        m.emissiveIntensity = 0.7;
      }
      return;
    }
    if (!raceStarted && countdown > 0) {
      const litCount = Math.max(0, Math.min(3, Math.ceil(3.01 - countdown)));
      gantryLights.forEach((m, idx) => {
        if (idx < litCount) {
          m.emissive.setHex(0xef3224);
          m.emissiveIntensity = 3.2;
        } else {
          m.emissive.setHex(0x111111);
          m.emissiveIntensity = 0;
        }
      });
    } else {
      for (const m of gantryLights) {
        m.emissive.setHex(0x1be07a);
        m.emissiveIntensity = 2.4;
      }
    }
  };

  return {
    group,
    sunDirection,
    gantryLights,
    treeMeshes,
    rockMesh,
    applyGraphicsProfile,
    updateParticles,
    updateGantryLights,
    resetParticles,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

import * as THREE from 'three';
import {
  getRegionStreamTier,
  sampleConnectedWorldTerrain,
  WORLD_REGIONS,
  WorldRegionId,
} from './connectedWorldCore';
import { LabLightingPreset } from './warhawkCore';

export interface ConnectedWorldScene {
  group: THREE.Group;
  update: (camX: number, camZ: number, dt: number, lighting: LabLightingPreset) => void;
  getStreamSummary: () => Record<WorldRegionId, string>;
  dispose: () => void;
}

interface TrafficCarEntry {
  mesh: THREE.Group;
  axis: 'x' | 'z';
  laneCoord: number;
  pos: number;
  dir: 1 | -1;
  min: number;
  max: number;
  speed: number;
}

function makeRegionSignTexture(title: string, sub: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 118, 512, 10);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 62);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText(sub, 256, 98);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the 4 seamlessly connected regions surrounding the preserved Reality Lab:
 * - GRIDBREAKER HQ (North central command plaza & glass showroom)
 * - Velocity District (East modern city skyline, avenues, streetlights & looping ambient traffic)
 * - Stunt Zone (North-East engineered mega-ramps, giant 360° vertical loop & moto berms)
 * - The Outlands (West/South sculpted canyon terrain, oasis lake, instanced pines & abandoned radar outpost)
 *
 * Uses per-region chunk streaming visibility & instanced vegetation to stay mobile-safe!
 */
export function createConnectedWorldScene(): ConnectedWorldScene {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  const hqGroup = new THREE.Group();
  const cityGroup = new THREE.Group();
  const stuntGroup = new THREE.Group();
  const outlandsGroup = new THREE.Group();
  const roadGroup = new THREE.Group();

  const cityDetailGroup = new THREE.Group();
  const stuntDetailGroup = new THREE.Group();
  const outlandsDetailGroup = new THREE.Group();
  cityGroup.add(cityDetailGroup);
  stuntGroup.add(stuntDetailGroup);
  outlandsGroup.add(outlandsDetailGroup);

  group.add(roadGroup, hqGroup, cityGroup, stuntGroup, outlandsGroup);

  const mkMat = (
    color: number,
    roughness = 0.72,
    metalness = 0.14,
    opts?: THREE.MeshStandardMaterialParameters,
  ) => track(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...opts }));

  const addBox = (
    parent: THREE.Group,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    castShadow = false,
  ) => {
    const geo = track(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const addHighwayArch = (x: number, z: number, rotY: number, title: string, sub: string, accentHex: string) => {
    const arch = new THREE.Group();
    arch.position.set(x, 0, z);
    arch.rotation.y = rotY;
    const steel = mkMat(0x1f2937, 0.45, 0.75);
    addBox(arch, 0.9, 9.2, 0.9, steel, -10.5, 4.6, 0);
    addBox(arch, 0.9, 9.2, 0.9, steel, 10.5, 4.6, 0);
    addBox(arch, 22, 0.75, 0.9, steel, 0, 8.9, 0);
    const tex = track(makeRegionSignTexture(title, sub, accentHex));
    const boardMat = track(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
    const board = new THREE.Mesh(track(new THREE.PlaneGeometry(10.5, 2.6)), boardMat);
    board.position.set(0, 9.1, 0.52);
    const boardBack = board.clone();
    boardBack.rotation.y = Math.PI;
    boardBack.position.z = -0.52;
    arch.add(board, boardBack);
    roadGroup.add(arch);
  };

  // --- Shared Continuous Outer Ground Base (one vast continuous landmass!) ---
  const roadMat = mkMat(0x28303b, 0.85, 0.08);
  const laneStripeMat = track(new THREE.MeshBasicMaterial({ color: 0xeab308 }));
  const whiteStripeMat = track(new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));

  const addRoadSegment = (x: number, z: number, lenX: number, lenZ: number, dashedAxis: 'x' | 'z') => {
    addBox(roadGroup, lenX, 0.08, lenZ, roadMat, x, -0.02, z);
    const count = Math.floor((dashedAxis === 'x' ? lenX : lenZ) / 14);
    const dashGeo = track(new THREE.BoxGeometry(dashedAxis === 'x' ? 5 : 0.28, 0.02, dashedAxis === 'x' ? 0.28 : 5));
    const inst = new THREE.InstancedMesh(dashGeo, laneStripeMat, Math.max(1, count));
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const t = -((dashedAxis === 'x' ? lenX : lenZ) * 0.5) + 7 + i * 14;
      dummy.position.set(
        dashedAxis === 'x' ? x + t : x,
        0.04,
        dashedAxis === 'z' ? z + t : z,
      );
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    roadGroup.add(inst);
  };

  // Connecting Highways tying all 5 regions together smoothly at y = 0!
  addRoadSegment(0, -148, 19, 134, 'z'); // HQ <-> Reality Lab North Gate
  addRoadSegment(0, 152, 19, 136, 'z'); // Reality Lab South Gate <-> Outlands Rim
  addRoadSegment(212, -55, 206, 19, 'x'); // Reality Lab East <-> Velocity District Main Ave
  addRoadSegment(-190, -55, 162, 19, 'x'); // Reality Lab West <-> Outlands Canyon Pass
  addRoadSegment(118, -175, 236, 17, 'x'); // HQ East <-> Stunt Zone Entrance
  addRoadSegment(215, -62, 19, 366, 'z'); // City North-South Arterial <-> Stunt Zone
  addRoadSegment(20, 125, 470, 17, 'x'); // South Outlands <-> City Loop Road

  // Landmark Highway Gateway Arches between regions
  addHighwayArch(0, -88, 0, 'GRIDBREAKER HQ', 'COMMAND & SHOWROOM NORTH', '#f59e0b');
  addHighwayArch(0, -134, 0, 'START / FINISH', 'ULTIMATE TEST TRACK CIRCUIT', '#22d3ee');
  addHighwayArch(114, -55, Math.PI * 0.5, 'VELOCITY DISTRICT', 'DOWNTOWN SKYLINE EAST', '#60a5fa');
  addHighwayArch(78, -175, Math.PI * 0.5, 'STUNT ZONE', '360° LOOP & MEGA RAMPS', '#f97316');
  addHighwayArch(-116, -55, Math.PI * 0.5, 'THE OUTLANDS', 'CANYONS · DUNES · OASIS', '#84cc16');

  // --- TRANSFORMATION SHOWCASE BAY (between HQ Start and Reality Lab North Gate) ---
  const morphBayMat = mkMat(0x1e1b4b, 0.36, 0.45, { emissive: 0x312e81, emissiveIntensity: 0.45 });
  const morphRingMat = mkMat(0xa78bfa, 0.25, 0.4, { emissive: 0x7c3aed, emissiveIntensity: 0.9 });
  const nightEmissiveMats: THREE.MeshStandardMaterial[] = [morphRingMat];
  addBox(hqGroup, 16, 0.09, 16, morphBayMat, 0, 0.01, -98);
  const morphRing = new THREE.Mesh(track(new THREE.RingGeometry(6.2, 6.9, 36)), morphRingMat);
  morphRing.rotation.x = -Math.PI / 2;
  morphRing.position.set(0, 0.07, -98);
  hqGroup.add(morphRing);

  // --- REGION 1: GRIDBREAKER HEADQUARTERS (x:-64..64, z:-208..-94) ---
  const hqPadMat = mkMat(0x3a4656, 0.66, 0.18);
  const hqAccentMat = mkMat(0xf59e0b, 0.32, 0.38, { emissive: 0x78350f, emissiveIntensity: 0.65 });
  const hqSteelMat = mkMat(0x1e293b, 0.38, 0.78);
  const hqGlassMat = mkMat(0x38bdf8, 0.08, 0.45, { transparent: true, opacity: 0.64 });
  nightEmissiveMats.push(hqAccentMat);

  addBox(hqGroup, 128, 0.06, 114, hqPadMat, 0, -0.04, -151);
  // Central Showroom Pavilion + Glowing Gold Trim + Control Tower
  addBox(hqGroup, 42, 0.4, 24, mkMat(0x334155, 0.58, 0.28), 0, 0.2, -188);
  addBox(hqGroup, 40, 11, 20, hqSteelMat, 0, 5.7, -188, true);
  addBox(hqGroup, 36, 7.2, 0.4, hqGlassMat, 0, 4.6, -177.9);
  addBox(hqGroup, 42, 0.65, 22, hqAccentMat, 0, 11.4, -188);
  // Control Tower overlooking the proving ground
  addBox(hqGroup, 10, 22, 10, hqSteelMat, -30, 11, -184, true);
  const towerGlass = mkMat(0x7dd3fc, 0.1, 0.3, { emissive: 0x0284c7, emissiveIntensity: 0.55, transparent: true, opacity: 0.85 });
  nightEmissiveMats.push(towerGlass);
  addBox(hqGroup, 13, 4.2, 13, towerGlass, -30, 22.5, -184);
  addBox(hqGroup, 14.5, 0.9, 14.5, hqSteelMat, -30, 25, -184);
  // HQ Helipad / Collection Circle + Signage
  const padRing = new THREE.Mesh(track(new THREE.RingGeometry(11.5, 13.0, 32)), hqAccentMat);
  padRing.rotation.x = -Math.PI / 2;
  padRing.position.set(28, 0.05, -154);
  hqGroup.add(padRing);
  const hqSignTex = track(makeRegionSignTexture('GRIDBREAKER', 'HEADQUARTERS', '#f59e0b'));
  const hqSign = new THREE.Mesh(
    track(new THREE.PlaneGeometry(24, 6)),
    track(new THREE.MeshBasicMaterial({ map: hqSignTex, side: THREE.DoubleSide })),
  );
  hqSign.position.set(0, 15.2, -177.2);
  hqGroup.add(hqSign);

  // --- REGION 2: VELOCITY DISTRICT (Modern City Skyline + Ambient Traffic) ---
  const cityGroundMat = mkMat(0x2d3642, 0.88, 0.06);
  addBox(cityGroup, 228, 0.06, 286, cityGroundMat, 226, -0.04, 10);

  const cityPalette = [0x334155, 0x1e293b, 0x475569, 0x263244, 0x3b485b];
  const windowEmissive = mkMat(0xbae6fd, 0.16, 0.45, { emissive: 0x38bdf8, emissiveIntensity: 0.25 });
  const warmWindowEmissive = mkMat(0xfde68a, 0.18, 0.35, { emissive: 0xf59e0b, emissiveIntensity: 0.25 });
  nightEmissiveMats.push(windowEmissive, warmWindowEmissive);

  // Varied skyline towers across downtown, commercial & industrial blocks
  const buildings: Array<[number, number, number, number, number, number]> = [
    [146, -96, 22, 42, 22, 0], [180, -98, 24, 66, 24, 1], [250, -96, 28, 78, 24, 2], [290, -94, 22, 48, 24, 3],
    [144, -18, 24, 58, 24, 4], [178, -16, 22, 86, 22, 1], [254, -18, 26, 94, 24, 0], [292, -14, 20, 52, 22, 2],
    [148, 36, 22, 44, 26, 3], [182, 40, 24, 62, 22, 2], [250, 38, 28, 72, 24, 4], [296, 44, 24, 36, 26, 1],
    [150, 88, 26, 30, 24, 0], [186, 90, 22, 38, 22, 3], [252, 88, 26, 46, 24, 2], [294, 92, 26, 28, 22, 4],
    [152, 152, 24, 22, 20, 1], [248, 152, 28, 26, 20, 3],
  ];
  for (let i = 0; i < buildings.length; i++) {
    const [bx, bz, bw, bh, bd, colIdx] = buildings[i];
    const mat = mkMat(cityPalette[colIdx % cityPalette.length], 0.45, 0.36);
    addBox(cityGroup, bw, bh, bd, mat, bx, bh * 0.5, bz);
    // Stepped crown & glowing window bands for distinct skyline silhouettes
    addBox(cityGroup, bw * 0.68, 4.5, bd * 0.68, mat, bx, bh + 2.25, bz);
    const winMat = i % 2 === 0 ? windowEmissive : warmWindowEmissive;
    for (let fy = 8; fy < bh - 4; fy += 10) {
      addBox(cityDetailGroup, bw + 0.3, 1.35, bd + 0.3, winMat, bx, fy, bz);
    }
  }

  // City Waterfront Park strip + Streetlamps
  addBox(cityGroup, 38, 0.08, 86, mkMat(0x2f6838, 0.92, 0.02), 300, 0.01, 12);
  const poleGeo = track(new THREE.CylinderGeometry(0.18, 0.22, 8.5, 6));
  const poleMat = mkMat(0x1f2937, 0.5, 0.65);
  const lampHeadMat = mkMat(0xfef08a, 0.2, 0.1, { emissive: 0xfde047, emissiveIntensity: 0.7 });
  nightEmissiveMats.push(lampHeadMat);
  const lampPositions: Array<[number, number]> = [];
  for (let lx = 132; lx <= 300; lx += 32) {
    lampPositions.push([lx, -44], [lx, -66]);
  }
  for (let lz = -105; lz <= 105; lz += 35) {
    lampPositions.push([204, lz], [226, lz]);
  }
  const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
  const dummy = new THREE.Object3D();
  lampPositions.forEach(([lx, lz], i) => {
    dummy.position.set(lx, 4.25, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    polesInst.setMatrixAt(i, dummy.matrix);
    addBox(cityDetailGroup, 1.8, 0.28, 0.7, lampHeadMat, lx, 8.6, lz);
  });
  polesInst.instanceMatrix.needsUpdate = true;
  cityDetailGroup.add(polesInst);

  // Ambient Looping City Traffic Cars (low-cost animated boxes + headlights!)
  const trafficCars: TrafficCarEntry[] = [];
  const trafficColors = [0xdc2626, 0x2563eb, 0xf8fafc, 0x10b981, 0xf59e0b, 0x64748b];
  const makeTrafficCar = (color: number) => {
    const g = new THREE.Group();
    const m = mkMat(color, 0.3, 0.5);
    addBox(g, 4.2, 1.0, 1.88, m, 0, 0.65, 0);
    addBox(g, 2.2, 0.62, 1.62, mkMat(0x0f172a, 0.15, 0.3), -0.2, 1.4, 0);
    addBox(g, 0.12, 0.22, 1.5, lampHeadMat, 2.12, 0.68, 0);
    addBox(g, 0.12, 0.22, 1.5, mkMat(0xef4444, 0.2, 0.1, { emissive: 0xdc2626, emissiveIntensity: 1.0 }), -2.12, 0.72, 0);
    cityDetailGroup.add(g);
    return g;
  };
  for (let i = 0; i < 6; i++) {
    const alongX = i < 3;
    const mesh = makeTrafficCar(trafficColors[i % trafficColors.length]);
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    if (alongX) {
      trafficCars.push({
        mesh, axis: 'x', laneCoord: dir > 0 ? -51 : -59, pos: 135 + i * 52, dir, min: 118, max: 312, speed: 16 + i * 2.5,
      });
    } else {
      trafficCars.push({
        mesh, axis: 'z', laneCoord: dir > 0 ? 211 : 219, pos: -100 + (i - 3) * 72, dir, min: -135, max: 115, speed: 15 + (i - 3) * 2.2,
      });
    }
  }

  // --- REGION 3: STUNT ZONE (Extreme Engineered Park w/ 360° Vertical Loop!) ---
  addBox(stuntGroup, 240, 0.06, 198, mkMat(0x3a4350, 0.75, 0.1), 194, -0.04, -235);
  const stuntOrange = mkMat(0xf97316, 0.36, 0.28);
  const stuntCyan = mkMat(0x06b6d4, 0.32, 0.32, { emissive: 0x0e7490, emissiveIntensity: 0.22 });
  const stuntSteel = mkMat(0x334155, 0.44, 0.75);

  // Iconic Giant 360° Engineered Vertical Stunt Loop
  const loopGeo = track(new THREE.TorusGeometry(20, 4.2, 10, 44));
  const loopMesh = new THREE.Mesh(loopGeo, stuntOrange);
  loopMesh.position.set(175, 20.2, -210);
  loopMesh.scale.set(1, 1, 0.55);
  stuntGroup.add(loopMesh);
  const loopTrimGeo = track(new THREE.TorusGeometry(20.6, 0.65, 6, 44));
  const loopTrim = new THREE.Mesh(loopTrimGeo, stuntCyan);
  loopTrim.position.set(175, 20.2, -207.2);
  stuntGroup.add(loopTrim);
  const loopTrimBack = loopTrim.clone();
  loopTrimBack.position.z = -212.8;
  stuntGroup.add(loopTrimBack);
  // Support A-frame trusses
  addBox(stuntDetailGroup, 2.2, 22, 12, stuntSteel, 152, 11, -210);
  addBox(stuntDetailGroup, 2.2, 22, 12, stuntSteel, 198, 11, -210);

  // Mega Jump Ramps matching `connectedWorldCore.ts` physics ramps exactly!
  const addWedgeMesh = (rx: number, rz: number, len: number, wid: number, h: number, mat: THREE.Material) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(len, 0);
    shape.lineTo(len, h);
    shape.closePath();
    const geo = track(new THREE.ExtrudeGeometry(shape, { depth: wid, bevelEnabled: false }));
    geo.translate(0, 0, -wid * 0.5);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(rx, 0, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    stuntGroup.add(mesh);
  };
  addWedgeMesh(96, -210, 22, 10, 6.2, stuntOrange);
  addWedgeMesh(102, -268, 16, 7.5, 4.4, stuntCyan);
  addWedgeMesh(156, -282, 24, 11, 7.4, stuntOrange);
  // Bold checkered edge stripes along Stunt Zone approach lane
  addBox(stuntDetailGroup, 95, 0.04, 0.5, whiteStripeMat, 145, 0.04, -202);
  addBox(stuntDetailGroup, 95, 0.04, 0.5, whiteStripeMat, 145, 0.04, -218);

  // --- REGION 4: THE OUTLANDS (Sculpted Canyon Terrain, Oasis Lake, Pines, Abandoned Outpost) ---
  // Low-cost heightfield rings wrapping West & South seamlessly outside Reality Lab!
  const buildTerrainPatch = (cx: number, cz: number, w: number, d: number, segX: number, segZ: number, baseTint: number) => {
    const geo = track(new THREE.PlaneGeometry(w, d, segX, segZ));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + cx;
      const wz = pos.getZ(i) + cz;
      // Avoid clipping up through Reality Lab
      const s = sampleConnectedWorldTerrain(wx, wz);
      pos.setY(i, (wx > -110 && wx < 110 && wz > -85 && wz < 85) ? -0.15 : s.y - 0.05);
      c.setHex(s.surface === 'rock' ? 0x6b665d : s.surface === 'sand' ? 0xc8a46e : s.surface === 'asphalt' ? 0x2a313b : baseTint);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = mkMat(0xffffff, 0.94, 0.02, { vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, 0, cz);
    mesh.receiveShadow = true;
    outlandsGroup.add(mesh);
  };

  buildTerrainPatch(-230, 0, 240, 680, 42, 68, 0x4b7042); // West desert/canyon/pine belt
  buildTerrainPatch(0, 218, 232, 265, 34, 34, 0x436a3c); // South Outlands hills & rim

  // Shallow Oasis Lake shimmering water surface
  const lakeGeo = track(new THREE.CircleGeometry(33, 32));
  const lakeMat = mkMat(0x0ea5e9, 0.14, 0.35, { transparent: true, opacity: 0.72 });
  const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
  lakeMesh.rotation.x = -Math.PI / 2;
  lakeMesh.position.set(-195, 0.25, 62);
  outlandsGroup.add(lakeMesh);

  // Instanced Pine Trees & Outland Boulders (single draw call each — mobile friendly!)
  const treeCoords: Array<[number, number, number]> = [];
  for (let i = 0; i < 64; i++) {
    const angle = i * 2.39996;
    const rad = 140 + (i % 7) * 28;
    const tx = i % 2 === 0 ? -125 - (i % 9) * 22 : -180 + Math.cos(angle) * rad;
    const tz = i % 2 === 0 ? -240 + i * 7.8 : 140 + (i % 6) * 26;
    if (tx > -115 && tx < 115 && tz > -95 && tz < 95) continue;
    if (Math.hypot(tx - -195, tz - 62) < 40) continue;
    if (Math.abs(tz - -55) < 16 || Math.abs(tz - 125) < 16 || Math.abs(tx) < 16) continue;
    const ty = sampleConnectedWorldTerrain(tx, tz).y;
    treeCoords.push([tx, ty, tz]);
  }
  const trunkGeo = track(new THREE.CylinderGeometry(0.35, 0.55, 3.8, 6));
  const foliageGeo = track(new THREE.ConeGeometry(2.8, 7.6, 7));
  const trunkInst = new THREE.InstancedMesh(trunkGeo, mkMat(0x5c3d28, 0.92, 0.02), Math.max(1, treeCoords.length));
  const foliageInst = new THREE.InstancedMesh(foliageGeo, mkMat(0x2a5430, 0.88, 0.02), Math.max(1, treeCoords.length));
  treeCoords.forEach(([tx, ty, tz], i) => {
    const sc = 0.8 + (i % 5) * 0.16;
    dummy.position.set(tx, ty + 1.9 * sc, tz);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(tx, ty + 5.6 * sc, tz);
    dummy.updateMatrix();
    foliageInst.setMatrixAt(i, dummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  foliageInst.instanceMatrix.needsUpdate = true;
  outlandsDetailGroup.add(trunkInst, foliageInst);

  // Abandoned Outlands Radar Outpost (West-North exploration landmark!)
  const rustMat = mkMat(0x6b3a2e, 0.86, 0.35);
  const concrRuins = mkMat(0x78716c, 0.92, 0.06);
  addBox(outlandsGroup, 26, 0.08, 26, concrRuins, -235, 0.02, -165);
  addBox(outlandsGroup, 14, 7.5, 10, concrRuins, -242, 3.75, -172);
  addBox(outlandsGroup, 2.2, 16, 2.2, rustMat, -225, 8, -160);
  const dish = new THREE.Mesh(track(new THREE.ConeGeometry(4.8, 2.4, 12, 1, true)), mkMat(0xd6d3d1, 0.6, 0.45, { side: THREE.DoubleSide }));
  dish.position.set(-225, 17, -160);
  dish.rotation.set(0.6, 0.4, 0);
  outlandsGroup.add(dish);

  const streamTiers: Record<WorldRegionId, string> = {
    hq: 'full',
    lab: 'full',
    city: 'lod',
    stunt: 'lod',
    outlands: 'lod',
  };

  let lastLighting: LabLightingPreset = 'daylight';

  return {
    group,
    update: (camX, camZ, dt, lighting) => {
      // Streaming visibility & LOD tiers keep mobile draw calls under tight budget
      (['hq', 'lab', 'city', 'stunt', 'outlands'] as WorldRegionId[]).forEach((rid) => {
        streamTiers[rid] = getRegionStreamTier(camX, camZ, rid);
      });
      hqGroup.visible = streamTiers.hq !== 'culled';
      cityGroup.visible = streamTiers.city !== 'culled';
      cityDetailGroup.visible = streamTiers.city === 'full';
      stuntGroup.visible = streamTiers.stunt !== 'culled';
      stuntDetailGroup.visible = streamTiers.stunt === 'full';
      outlandsGroup.visible = streamTiers.outlands !== 'culled';
      outlandsDetailGroup.visible = streamTiers.outlands === 'full';

      // Sync night & storm emissive brightness + wet-asphalt reflection roughness across HQ, roads, and Velocity District
      if (lighting !== lastLighting) {
        lastLighting = lighting;
        const glow = lighting === 'night' || lighting === 'rain' ? 1.85 : lighting === 'sunset' ? 0.78 : 0.25;
        for (const m of nightEmissiveMats) {
          m.emissiveIntensity = glow;
        }
        const isWet = lighting === 'rain' || lighting === 'night';
        roadMat.roughness = isWet ? 0.24 : 0.78;
        roadMat.metalness = isWet ? 0.34 : 0.1;
        hqPadMat.roughness = isWet ? 0.26 : 0.66;
        hqPadMat.metalness = isWet ? 0.3 : 0.18;
      }

      // Move ambient city traffic smoothly when Velocity District is loaded
      if (cityDetailGroup.visible) {
        const safeDt = Math.min(0.05, Math.max(0.001, dt));
        for (const tc of trafficCars) {
          tc.pos += tc.dir * tc.speed * safeDt;
          if (tc.dir > 0 && tc.pos > tc.max) tc.pos = tc.min;
          if (tc.dir < 0 && tc.pos < tc.min) tc.pos = tc.max;
          if (tc.axis === 'x') {
            tc.mesh.position.set(tc.pos, 0, tc.laneCoord);
            tc.mesh.rotation.y = tc.dir > 0 ? 0 : Math.PI;
          } else {
            tc.mesh.position.set(tc.laneCoord, 0, tc.pos);
            tc.mesh.rotation.y = tc.dir > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
          }
        }
      }
    },
    getStreamSummary: () => ({ ...streamTiers }),
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

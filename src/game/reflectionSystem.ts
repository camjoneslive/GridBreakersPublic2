import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { VehicleState } from './types';

export interface RoadReflectionAnchor {
  x: number;
  z: number;
  heading: number; // angle along road tangent for elongated streaks
  colorHex: number;
  length: number;
  width: number;
  opacity: number;
}

export interface ReflectionSystem {
  group: THREE.Group;
  updateCarReflections: (vehicle: VehicleState) => void;
  setEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

/**
 * Layer A: Generates a procedural Nighttime Urban PMREM Environment Map.
 * Gives vehicle clearcoat paint, glass, chrome rims, and wet asphalt genuine
 * warm-amber streetlamp, cool-cyan tower, and magenta-neon reflections on all devices.
 */
export function createNightCityEnvironmentMap(
  renderer: THREE.WebGLRenderer,
): THREE.Texture {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b1528);

  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  // Overhead midnight sky cap
  const skyCap = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(24, 16, 10)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x0c1830, side: THREE.BackSide })),
  );
  envScene.add(skyCap);

  // Dark wet horizon ground bounce
  const ground = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(24, 24)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x090d16 })),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -4;
  envScene.add(ground);

  // Overhead warm-amber & cool-white streetlamp strip softboxes (authentic car paint ribbons!)
  const stripGeo = trackGeo(new THREE.PlaneGeometry(18, 2.2));
  const amberStripMat = trackMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.72, 0.92) }));
  const coolStripMat = trackMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.0, 2.95) }));
  const cyanMat = trackMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 1.75, 2.65) }));
  const deepBlueMat = trackMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 0.65, 1.85) }));
  const warmStoreMat = trackMat(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.55, 1.15, 0.68) }));

  const addPanel = (
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    sx = 1,
    sy = 1,
  ) => {
    const m = new THREE.Mesh(stripGeo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, 1);
    m.lookAt(0, 0, 0);
    envScene.add(m);
  };

  // Overhead streetlight ribbon sequence
  addPanel(0, 10, -8, amberStripMat, 1.0, 0.85);
  addPanel(0, 10, 8, amberStripMat, 1.0, 0.85);
  addPanel(-10, 9.5, 0, coolStripMat, 0.95, 0.78);
  addPanel(10, 9.5, 0, coolStripMat, 0.95, 0.78);

  // Skyscraper window / neon horizon band accents (clean warm/cool contrast, zero magenta cast)
  addPanel(-16, 2.2, -10, cyanMat, 0.55, 2.2);
  addPanel(16, 2.5, -10, deepBlueMat, 0.60, 2.2);
  addPanel(15, 1.8, 11, warmStoreMat, 0.55, 1.7);
  addPanel(-15, 1.6, 11, amberStripMat, 0.35, 1.2);
  addPanel(0, 2.2, -18, cyanMat, 0.85, 1.7);
  addPanel(0, 1.5, 18, coolStripMat, 0.9, 1.35);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(envScene, 0.032).texture;
  pmrem.dispose();
  for (const d of disposables) d.dispose();
  return envTex;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Layer C: Wet-Road Reflection Fallback & Local Streak Approximation.
 * Note: Three.js 0.188.0 does not ship SSRPass in standard addons, and full screen-space
 * ray-marching is too heavy for baseline Android mobile devices. We pair Layer A (Night City PMREM)
 * with elongated road reflection streaks under streetlights/neon/signals + real-time dynamic
 * headlight & brake-light wet tarmac reflection pools attached to the hero vehicle.
 */
export function createWetRoadReflections(
  textures: ProceduralTextureSet,
  anchors: RoadReflectionAnchor[],
): ReflectionSystem {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const streakGeo = new THREE.PlaneGeometry(1, 1);
  streakGeo.rotateX(-Math.PI / 2);
  disposables.push(streakGeo);

  // Instanced static reflection streaks aligned to streetlights, neon signs & gantry
  const staticMat = new THREE.MeshBasicMaterial({
    map: textures.reflectionStreakMap,
    color: 0xffffff,
    transparent: true,
    opacity: 0.46,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  disposables.push(staticMat);

  let staticInst: THREE.InstancedMesh | null = null;
  if (anchors.length > 0) {
    staticInst = new THREE.InstancedMesh(streakGeo, staticMat, anchors.length);
    staticInst.renderOrder = 2;
    anchors.forEach((a, idx) => {
      _dummy.position.set(a.x, 0.059, a.z);
      // Orient elongated streak along the road axis (+X local = road length)
      _dummy.rotation.set(0, -a.heading + Math.PI * 0.5, 0);
      _dummy.scale.set(a.width, 1, a.length);
      _dummy.updateMatrix();
      staticInst!.setMatrixAt(idx, _dummy.matrix);
      _color.setHex(a.colorHex).multiplyScalar(a.opacity);
      staticInst!.setColorAt(idx, _color);
    });
    staticInst.instanceMatrix.needsUpdate = true;
    if (staticInst.instanceColor) staticInst.instanceColor.needsUpdate = true;
    staticInst.computeBoundingSphere();
    group.add(staticInst);
  }

  // Dynamic hero car headlight wet-road spill reflection + red taillight/brake streak
  const carHeadReflMat = new THREE.MeshBasicMaterial({
    map: textures.reflectionStreakMap,
    color: 0xd8ecff,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const carTailReflMat = new THREE.MeshBasicMaterial({
    map: textures.reflectionStreakMap,
    color: 0xff2b20,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const carRevReflMat = new THREE.MeshBasicMaterial({
    map: textures.reflectionStreakMap,
    color: 0xeef6ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  disposables.push(carHeadReflMat, carTailReflMat, carRevReflMat);

  const carHeadLeft = new THREE.Mesh(streakGeo, carHeadReflMat);
  const carHeadRight = new THREE.Mesh(streakGeo, carHeadReflMat);
  const carTailStreak = new THREE.Mesh(streakGeo, carTailReflMat);
  const carRevStreak = new THREE.Mesh(streakGeo, carRevReflMat);
  for (const m of [carHeadLeft, carHeadRight, carTailStreak, carRevStreak]) {
    m.renderOrder = 2;
    group.add(m);
  }

  const updateCarReflections = (vehicle: VehicleState) => {
    const fwdX = Math.cos(vehicle.heading);
    const fwdZ = Math.sin(vehicle.heading);
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const rotY = -vehicle.heading + Math.PI * 0.5;

    // Two stretched cool-white headlight reflection pools ahead of the car
    carHeadLeft.position.set(
      vehicle.x + fwdX * 8.2 - rightX * 0.72,
      0.064,
      vehicle.z + fwdZ * 8.2 - rightZ * 0.72,
    );
    carHeadLeft.rotation.y = rotY;
    carHeadLeft.scale.set(2.4, 1, 13.0);

    carHeadRight.position.set(
      vehicle.x + fwdX * 8.2 + rightX * 0.72,
      0.064,
      vehicle.z + fwdZ * 8.2 + rightZ * 0.72,
    );
    carHeadRight.rotation.y = rotY;
    carHeadRight.scale.set(2.4, 1, 13.0);

    // Rich crimson brake/taillight streak stretching across wet asphalt behind the car
    const brakingBoost = vehicle.isBraking ? 1.0 : 0.0;
    carTailStreak.position.set(
      vehicle.x - fwdX * (5.2 + brakingBoost * 1.4),
      0.064,
      vehicle.z - fwdZ * (5.2 + brakingBoost * 1.4),
    );
    carTailStreak.rotation.y = rotY;
    carTailStreak.scale.set(3.4 + brakingBoost * 1.2, 1, 7.6 + brakingBoost * 4.2);
    carTailReflMat.opacity = vehicle.isBraking ? 0.62 : 0.28;

    carRevStreak.position.set(vehicle.x - fwdX * 4.6, 0.064, vehicle.z - fwdZ * 4.6);
    carRevStreak.rotation.y = rotY;
    carRevStreak.scale.set(2.4, 1, 5.2);
    carRevReflMat.opacity = vehicle.isReversing ? 0.36 : 0.0;
  };

  return {
    group,
    updateCarReflections,
    setEnabled: (enabled: boolean) => {
      if (staticInst) staticInst.visible = enabled;
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

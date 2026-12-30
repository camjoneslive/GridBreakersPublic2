import * as THREE from 'three';

export type GarageCameraPreset =
  | 'hero'
  | 'front'
  | 'rear'
  | 'side'
  | 'top'
  | 'engine'
  | 'wheels'
  | 'cockpit'
  | 'reset';

interface PresetTarget {
  yaw: number; // rad around car (0 = front +X, PI = rear -X)
  pitch: number; // rad elevation above horizon
  dist: number;
  lookOffset: [number, number, number];
  fov: number;
}

export const GARAGE_PRESETS: Record<Exclude<GarageCameraPreset, 'reset'>, PresetTarget> = {
  hero: { yaw: 0.62, pitch: 0.24, dist: 6.2, lookOffset: [0, 0.72, 0], fov: 44 },
  front: { yaw: 0.0, pitch: 0.14, dist: 5.1, lookOffset: [0.3, 0.62, 0], fov: 42 },
  rear: { yaw: Math.PI, pitch: 0.2, dist: 5.2, lookOffset: [-0.3, 0.72, 0], fov: 42 },
  side: { yaw: Math.PI * 0.5, pitch: 0.12, dist: 6.2, lookOffset: [0, 0.66, 0], fov: 40 },
  top: { yaw: 0.35, pitch: 1.24, dist: 7.4, lookOffset: [0, 0.35, 0], fov: 44 },
  engine: { yaw: Math.PI * 0.88, pitch: 0.78, dist: 3.7, lookOffset: [-1.05, 0.86, 0], fov: 42 },
  wheels: { yaw: 0.92, pitch: 0.14, dist: 3.25, lookOffset: [1.32, 0.4, 0.95], fov: 38 },
  cockpit: { yaw: Math.PI * 0.65, pitch: 0.34, dist: 2.35, lookOffset: [0.22, 0.86, 0], fov: 50 },
};

export interface GarageStageRig {
  group: THREE.Group;
  applyPreset: (preset: GarageCameraPreset, snap?: boolean) => void;
  orbitBy: (dx: number, dy: number) => void;
  zoomBy: (delta: number) => void;
  updateCamera: (camera: THREE.PerspectiveCamera, dt: number) => void;
  getPreset: () => GarageCameraPreset;
  dispose: () => void;
}

/**
 * Dedicated lightweight 3D showroom turntable stage inside the shared WebGL context.
 * Reuses the exact gameplay VX-01 VehicleRig with zero duplicate renderer overhead.
 */
export function createGarageStage(): GarageStageRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const floorGeo = new THREE.PlaneGeometry(60, 60);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f17,
    roughness: 0.42,
    metalness: 0.55,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  floor.receiveShadow = true;
  group.add(floor);
  disposables.push(floorGeo, floorMat);

  const plinthGeo = new THREE.CylinderGeometry(3.85, 4.0, 0.08, 48);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x151c27,
    roughness: 0.22,
    metalness: 0.72,
  });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = -0.04;
  plinth.receiveShadow = true;
  group.add(plinth);
  disposables.push(plinthGeo, plinthMat);

  const ringGeo = new THREE.RingGeometry(3.86, 3.96, 64);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.65,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.004;
  group.add(ring);
  disposables.push(ringGeo, ringMat);

  const softboxMat = new THREE.MeshBasicMaterial({ color: 0xeef6ff });
  const softboxGeo = new THREE.PlaneGeometry(6.8, 0.55);
  disposables.push(softboxMat, softboxGeo);
  for (const zOff of [-2.4, 0, 2.4]) {
    const panel = new THREE.Mesh(softboxGeo, softboxMat);
    panel.rotation.x = Math.PI / 2;
    panel.position.set(0, 5.2, zOff);
    group.add(panel);
  }

  const hemi = new THREE.HemisphereLight(0xb8d4ff, 0x1a2230, 0.95);
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(6, 9, 5);
  const rim = new THREE.DirectionalLight(0x7cc4ff, 1.25);
  rim.position.set(-7, 4, -5);
  const warmFill = new THREE.DirectionalLight(0xffb57c, 0.55);
  warmFill.position.set(5, 2, -6);
  group.add(hemi, key, rim, warmFill);

  let activePreset: GarageCameraPreset = 'hero';
  let curYaw = GARAGE_PRESETS.hero.yaw;
  let curPitch = GARAGE_PRESETS.hero.pitch;
  let curDist = GARAGE_PRESETS.hero.dist;
  let curFov = GARAGE_PRESETS.hero.fov;
  const curLook = new THREE.Vector3(...GARAGE_PRESETS.hero.lookOffset);

  let targetYaw = curYaw;
  let targetPitch = curPitch;
  let targetDist = curDist;
  let targetFov = curFov;
  const targetLook = curLook.clone();

  const applyPreset = (preset: GarageCameraPreset, snap = false): void => {
    const resolved = preset === 'reset' ? 'hero' : preset;
    activePreset = resolved;
    const p = GARAGE_PRESETS[resolved];
    targetYaw = p.yaw;
    targetPitch = p.pitch;
    targetDist = p.dist;
    targetFov = p.fov;
    targetLook.set(p.lookOffset[0], p.lookOffset[1], p.lookOffset[2]);
    if (snap) {
      curYaw = targetYaw;
      curPitch = targetPitch;
      curDist = targetDist;
      curFov = targetFov;
      curLook.copy(targetLook);
    }
  };

  return {
    group,
    applyPreset,
    orbitBy: (dx: number, dy: number) => {
      targetYaw -= dx * 0.0075;
      targetPitch = Math.max(0.06, Math.min(1.38, targetPitch + dy * 0.006));
    },
    zoomBy: (delta: number) => {
      targetDist = Math.max(2.1, Math.min(10.5, targetDist + delta));
    },
    getPreset: () => activePreset,
    updateCamera: (camera: THREE.PerspectiveCamera, dt: number) => {
      const k = 1 - Math.exp(-9.0 * Math.min(0.05, dt));
      curYaw += (targetYaw - curYaw) * k;
      curPitch += (targetPitch - curPitch) * k;
      curDist += (targetDist - curDist) * k;
      curFov += (targetFov - curFov) * k;
      curLook.lerp(targetLook, k);

      const horiz = Math.cos(curPitch) * curDist;
      camera.position.set(
        curLook.x + Math.cos(curYaw) * horiz,
        Math.max(0.32, curLook.y + Math.sin(curPitch) * curDist),
        curLook.z + Math.sin(curYaw) * horiz,
      );
      camera.up.set(0, 1, 0);
      camera.lookAt(curLook);
      if (Math.abs(camera.fov - curFov) > 0.05) {
        camera.fov = curFov;
        camera.updateProjectionMatrix();
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

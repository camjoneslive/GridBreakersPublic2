import * as THREE from 'three';

export interface RainSystem {
  mesh: THREE.InstancedMesh;
  update: (cameraPos: THREE.Vector3, dt: number, vehicleSpeed: number) => void;
  setDensity: (count: number) => void;
  dispose: () => void;
}

const MAX_DROPS = 1650;
const BOX_W = 54;
const BOX_H = 26;
const BOX_D = 54;

const _dummy = new THREE.Object3D();

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Zero-GC camera-relative pooled rain streak system rendered in a single draw call.
 * Wraps seamlessly around the active camera so rain stays dense everywhere on the circuit.
 */
export function createRainSystem(initialCount: number): RainSystem {
  const rand = seededRand(8821);
  // Thin elongated double-sided raindrop blade
  const geo = new THREE.PlaneGeometry(0.017, 1.0);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xaad4ff,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, MAX_DROPS);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;

  // Typed arrays avoid object allocation inside the frame loop
  const ox = new Float32Array(MAX_DROPS);
  const oy = new Float32Array(MAX_DROPS);
  const oz = new Float32Array(MAX_DROPS);
  const speed = new Float32Array(MAX_DROPS);
  const len = new Float32Array(MAX_DROPS);
  const widthScale = new Float32Array(MAX_DROPS);

  for (let i = 0; i < MAX_DROPS; i++) {
    ox[i] = (rand() - 0.5) * BOX_W;
    oy[i] = rand() * BOX_H;
    oz[i] = (rand() - 0.5) * BOX_D;
    speed[i] = 24 + rand() * 14;
    len[i] = 0.85 + rand() * 1.15;
    widthScale[i] = 0.75 + rand() * 0.9;
  }

  let activeCount = Math.min(Math.max(0, initialCount), MAX_DROPS);
  mesh.count = activeCount;

  const update = (cameraPos: THREE.Vector3, dt: number, vehicleSpeed: number) => {
    if (activeCount <= 0) return;
    const windX = 2.6 + Math.min(5.0, vehicleSpeed * 0.08);
    const windZ = 1.4;
    const baseTiltZ = -Math.atan2(windX, 26);

    for (let i = 0; i < activeCount; i++) {
      oy[i] -= speed[i] * dt;
      ox[i] += windX * dt;
      oz[i] += windZ * dt;

      if (oy[i] < -1.0) oy[i] += BOX_H;
      if (ox[i] > BOX_W * 0.5) ox[i] -= BOX_W;
      if (ox[i] < -BOX_W * 0.5) ox[i] += BOX_W;
      if (oz[i] > BOX_D * 0.5) oz[i] -= BOX_D;
      if (oz[i] < -BOX_D * 0.5) oz[i] += BOX_D;

      const wx = cameraPos.x + ox[i];
      const wy = Math.max(0.2, cameraPos.y - 3.5 + oy[i]);
      const wz = cameraPos.z + oz[i];

      _dummy.position.set(wx, wy, wz);
      // Slight billboarding toward camera around Y axis keeps streaks crisp from any angle
      const yaw = Math.atan2(cameraPos.x - wx, cameraPos.z - wz);
      _dummy.rotation.set(0.06, yaw, baseTiltZ);
      _dummy.scale.set(widthScale[i], len[i] + Math.min(0.65, vehicleSpeed * 0.012), 1);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    mesh,
    update,
    setDensity: (count: number) => {
      activeCount = Math.min(Math.max(0, count), MAX_DROPS);
      mesh.count = activeCount;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

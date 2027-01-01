import * as THREE from 'three';

export interface BrassCasingItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  life: number;
  bounces: number;
}

export interface BrassCasingPool {
  mesh: THREE.InstancedMesh;
  spawn: (x: number, y: number, z: number, vx: number, vy: number, vz: number) => void;
  update: (dt: number, getGroundY: (x: number, z: number) => number) => void;
  activeCount: () => number;
  clear: () => void;
  dispose: () => void;
}

/**
 * Pooled InstancedMesh spent brass shell casing system for the Warhawk Gatling turret.
 * Single draw call, zero per-frame allocations, gravity + bounce physics for mobile safety.
 */
export function createBrassCasingPool(capacity = 96): BrassCasingPool {
  const geo = new THREE.CylinderGeometry(0.016, 0.018, 0.078, 6);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xe6b84c,
    roughness: 0.28,
    metalness: 0.88,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;

  const items: BrassCasingItem[] = [];
  for (let i = 0; i < capacity; i++) {
    items.push({
      active: false,
      x: 0, y: -50, z: 0,
      vx: 0, vy: 0, vz: 0,
      rotX: 0, rotY: 0, rotZ: 0,
      spinX: 0, spinY: 0,
      life: 0,
      bounces: 0,
    });
  }

  let cursor = 0;
  const dummy = new THREE.Object3D();

  for (let i = 0; i < capacity; i++) {
    dummy.position.set(0, -60, 0);
    dummy.scale.set(0.001, 0.001, 0.001);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return {
    mesh,
    spawn: (x, y, z, vx, vy, vz) => {
      const idx = cursor;
      cursor = (cursor + 1) % capacity;
      const c = items[idx];
      c.active = true;
      c.x = x;
      c.y = y;
      c.z = z;
      c.vx = vx;
      c.vy = vy;
      c.vz = vz;
      c.rotX = Math.random() * Math.PI;
      c.rotY = Math.random() * Math.PI;
      c.rotZ = Math.random() * Math.PI;
      c.spinX = 8 + Math.random() * 14;
      c.spinY = 5 + Math.random() * 10;
      c.life = 4.2;
      c.bounces = 0;
    },
    update: (dt, getGroundY) => {
      const safeDt = Math.min(0.05, Math.max(0.001, dt));
      let dirty = false;
      for (let i = 0; i < items.length; i++) {
        const c = items[i];
        if (!c.active) continue;
        dirty = true;
        c.life -= safeDt;
        if (c.life <= 0) {
          c.active = false;
          dummy.position.set(0, -60, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        c.vy -= 14.5 * safeDt;
        c.x += c.vx * safeDt;
        c.y += c.vy * safeDt;
        c.z += c.vz * safeDt;
        c.rotX += c.spinX * safeDt;
        c.rotY += c.spinY * safeDt;

        const gY = getGroundY(c.x, c.z) + 0.025;
        if (c.y < gY) {
          c.y = gY;
          if (Math.abs(c.vy) > 0.65 && c.bounces < 3) {
            c.vy = -c.vy * 0.36;
            c.vx *= 0.58;
            c.vz *= 0.58;
            c.spinX *= 0.5;
            c.spinY *= 0.5;
            c.bounces += 1;
          } else {
            c.vy = 0;
            c.vx *= 0.85;
            c.vz *= 0.85;
            c.spinX *= 0.72;
            c.spinY *= 0.72;
          }
        }
        const scale = c.life < 0.6 ? Math.max(0.001, c.life / 0.6) : 1.0;
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(c.rotX, c.rotY, c.rotZ);
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    },
    activeCount: () => {
      let n = 0;
      for (let i = 0; i < items.length; i++) if (items[i].active) n++;
      return n;
    },
    clear: () => {
      for (let i = 0; i < items.length; i++) {
        items[i].active = false;
        dummy.position.set(0, -60, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

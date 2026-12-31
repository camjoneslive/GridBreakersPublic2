import * as THREE from 'three';
import { LabSurfaceId } from './environmentCore';

export interface TrackDecalPool {
  mesh: THREE.InstancedMesh;
  stamp: (
    x: number,
    y: number,
    z: number,
    heading: number,
    width: number,
    length: number,
    surface: LabSurfaceId,
    slip: number,
    slopeX: number,
    slopeZ: number,
  ) => void;
  clear: () => void;
  getActiveCount: () => number;
  dispose: () => void;
}

const SURFACE_TRACK_COLORS: Record<LabSurfaceId, number> = {
  asphalt: 0x101216,
  concrete: 0x26292e,
  mud: 0x291c11,
  sand: 0x8f6f42,
  gravel: 0x45413b,
  grass: 0x2c3b20,
  rock: 0x2f2e2c,
  snow: 0x99afc4,
  ice: 0xc2e6f7,
};

/**
 * Pooled persistent InstancedMesh tire track & skidmark system.
 * Uses a ring buffer with zero per-frame allocations — dark rubber skids on pavement
 * under slip/brake, and disturbed ruts across sand, mud, gravel, grass, and snow.
 */
export function createTrackDecalPool(capacity = 320): TrackDecalPool {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.renderOrder = 1;

  // Preallocate reusable transform objects (zero GC churn)
  const dummyObj = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const normalVec = new THREE.Vector3();
  const tiltQuat = new THREE.Quaternion();
  const yawQuat = new THREE.Quaternion();
  const color = new THREE.Color();

  let writeIdx = 0;
  let activeCount = 0;

  const stamp = (
    x: number,
    y: number,
    z: number,
    heading: number,
    width: number,
    length: number,
    surface: LabSurfaceId,
    slip: number,
    slopeX: number,
    slopeZ: number,
  ) => {
    // On pavement only stamp visible tracks under real slip/braking
    if ((surface === 'asphalt' || surface === 'concrete') && slip < 0.24) return;

    normalVec.set(-slopeX, 1, -slopeZ).normalize();
    tiltQuat.setFromUnitVectors(upVec, normalVec);
    yawQuat.setFromAxisAngle(upVec, -heading + Math.PI * 0.5);

    dummyObj.position.set(x, y + 0.032, z);
    dummyObj.quaternion.multiplyQuaternions(tiltQuat, yawQuat);
    dummyObj.scale.set(width, 1, length);
    dummyObj.updateMatrix();

    mesh.setMatrixAt(writeIdx, dummyObj.matrix);
    color.setHex(SURFACE_TRACK_COLORS[surface] ?? 0x1a1a1a);
    mesh.setColorAt(writeIdx, color);

    writeIdx = (writeIdx + 1) % capacity;
    if (activeCount < capacity) {
      activeCount++;
      mesh.count = activeCount;
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };

  const clear = () => {
    writeIdx = 0;
    activeCount = 0;
    mesh.count = 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };

  const dispose = () => {
    geo.dispose();
    mat.dispose();
  };

  return {
    mesh,
    stamp,
    clear,
    getActiveCount: () => activeCount,
    dispose,
  };
}

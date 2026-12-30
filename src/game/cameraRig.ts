import * as THREE from 'three';
import { CameraMode, GameSettings, GameState, VehicleState } from './types';
import { VehicleRig } from './vehicleVisuals';

const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _anchorWorld = new THREE.Vector3();
const _currentLook = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class CameraRig {
  private readonly camera: THREE.PerspectiveCamera;
  private smoothPos = new THREE.Vector3();
  private smoothLook = new THREE.Vector3();
  private smoothHeading = 0;
  private trauma = 0;
  private tourAngle = 0;
  private initialized = false;
  private lastMode: CameraMode = CameraMode.Chase;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  public snapToVehicle(vehicle: VehicleState, distanceScale: number): void {
    const fwdX = Math.cos(vehicle.heading);
    const fwdZ = Math.sin(vehicle.heading);
    const dist = 7.4 * distanceScale;
    this.smoothHeading = vehicle.heading;
    this.smoothPos.set(vehicle.x - fwdX * dist, 2.95 + (distanceScale - 1) * 1.1, vehicle.z - fwdZ * dist);
    this.smoothLook.set(vehicle.x + fwdX * 6.5, 1.15, vehicle.z + fwdZ * 6.5);
    this.camera.position.copy(this.smoothPos);
    this.camera.lookAt(this.smoothLook);
    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
    this.initialized = true;
  }

  public update(
    dt: number,
    gameState: GameState,
    cameraMode: CameraMode,
    vehicle: VehicleState,
    rig: VehicleRig,
    settings: GameSettings,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    this.trauma = Math.max(0, this.trauma - safeDt * 1.9);
    const shake = this.trauma * this.trauma;

    // Cinematic live world tour orbit on Title screen
    if (gameState === GameState.Title) {
      this.tourAngle += safeDt * 0.14;
      const radius = 8.4;
      // Gently orbit front-three-quarter -> side -> rear-three-quarter showing car + gantry landmark
      const angle = Math.PI * 0.72 + Math.sin(this.tourAngle) * 0.65;
      _desiredPos.set(
        vehicle.x + Math.cos(angle) * radius,
        2.65 + Math.sin(this.tourAngle * 0.6) * 0.35,
        vehicle.z + Math.sin(angle) * radius,
      );
      _desiredLook.set(vehicle.x + 2.8, 1.25, vehicle.z);
      if (!this.initialized) {
        this.smoothPos.copy(_desiredPos);
        this.smoothLook.copy(_desiredLook);
        this.initialized = true;
      } else {
        const k = 1 - Math.exp(-3.5 * safeDt);
        this.smoothPos.lerp(_desiredPos, k);
        this.smoothLook.lerp(_desiredLook, k);
      }
      this.camera.position.copy(this.smoothPos);
      this.camera.lookAt(this.smoothLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 50, 4, safeDt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Smooth camera perspective switch
    const modeChanged = cameraMode !== this.lastMode;
    this.lastMode = cameraMode;

    if (cameraMode === CameraMode.Cockpit) {
      rig.cockpitHoodAnchor.getWorldPosition(_anchorWorld);
      // Forward vector from vehicle heading + subtle pitch/roll coupling
      const cosH = Math.cos(vehicle.heading);
      const sinH = Math.sin(vehicle.heading);
      _fwd.set(cosH, -vehicle.pitch * 0.32 - 0.04, sinH).normalize();

      _desiredPos.copy(_anchorWorld);
      _desiredLook.copy(_anchorWorld).addScaledVector(_fwd, 28);

      if (modeChanged) {
        this.smoothPos.copy(_desiredPos);
        this.smoothLook.copy(_desiredLook);
      } else {
        const k = 1 - Math.exp(-28 * safeDt);
        this.smoothPos.lerp(_desiredPos, k);
        this.smoothLook.lerp(_desiredLook, k);
      }

      this.camera.position.copy(this.smoothPos);
      if (shake > 0.001) {
        this.camera.position.x += (Math.random() - 0.5) * shake * 0.14;
        this.camera.position.y += (Math.random() - 0.5) * shake * 0.10;
      }
      this.camera.lookAt(this.smoothLook);
      // Subtle speed FOV stretch inside cockpit
      const targetFov = 68 + Math.min(8, vehicle.speedAbs * 0.12);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, safeDt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Third-Person Chase Camera
    // Handle shortest angular wrap for smooth drift lag
    let angleDiff = vehicle.heading - this.smoothHeading;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    const sens = settings.cameraSensitivity;
    const followLambda = (vehicle.isDrifting ? 4.2 : 6.4) * (0.65 + sens * 0.35);
    this.smoothHeading += angleDiff * (1 - Math.exp(-followLambda * safeDt));

    const fwdX = Math.cos(this.smoothHeading);
    const fwdZ = Math.sin(this.smoothHeading);
    const speedNorm = Math.min(1, vehicle.speedAbs / 55);
    const dist = (7.2 + speedNorm * 1.45) * settings.cameraDistance;
    const height = 2.85 + (settings.cameraDistance - 1.0) * 1.05 + speedNorm * 0.32;

    // Slight velocity offset when reversing keeps view facing backward cleanly
    const camSign = vehicle.speed < -2.2 ? -1 : 1;
    _desiredPos.set(
      vehicle.x - fwdX * dist * camSign,
      Math.max(1.4, height + vehicle.heave * 0.25),
      vehicle.z - fwdZ * dist * camSign,
    );
    _desiredLook.set(
      vehicle.x + fwdX * (5.2 * camSign) + Math.cos(vehicle.heading) * 2.2 * camSign,
      1.22,
      vehicle.z + fwdZ * (5.2 * camSign) + Math.sin(vehicle.heading) * 2.2 * camSign,
    );

    const posLambda = modeChanged ? 8.5 : 10.5 * (0.7 + sens * 0.3);
    const lookLambda = modeChanged ? 10 : 14;
    this.smoothPos.lerp(_desiredPos, 1 - Math.exp(-posLambda * safeDt));
    this.smoothLook.lerp(_desiredLook, 1 - Math.exp(-lookLambda * safeDt));

    // Never allow camera to dip under road surface
    if (this.smoothPos.y < 1.1) this.smoothPos.y = 1.1;

    this.camera.position.copy(this.smoothPos);
    if (shake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * shake * 0.42;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.28;
      this.camera.position.z += (Math.random() - 0.5) * shake * 0.42;
    }
    this.camera.up.copy(_up);
    _currentLook.copy(this.smoothLook);
    this.camera.lookAt(_currentLook);

    // Subtle dynamic FOV widening with speed
    const targetFov = 56 + speedNorm * 13;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 4.5, safeDt);
    this.camera.updateProjectionMatrix();
  }
}

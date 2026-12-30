import * as THREE from 'three';
import { CameraMode, GameSettings, GameState, SurfaceType, VehicleState } from './types';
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
  private roadPhase = 0;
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
    this.smoothPos.set(
      vehicle.x - fwdX * dist,
      2.85 + (distanceScale - 1) * 1.1,
      vehicle.z - fwdZ * dist,
    );
    this.smoothLook.set(vehicle.x + fwdX * 6.5, 1.05, vehicle.z + fwdZ * 6.5);
    this.camera.position.copy(this.smoothPos);
    this.camera.lookAt(this.smoothLook);
    this.camera.fov = 56;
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

    // Cinematic live world tour orbit on Title screen — showcase VX-01 hero front-3/4 silhouette
    if (gameState === GameState.Title) {
      rig.setCockpitView(false);
      this.tourAngle += safeDt * 0.14;
      const radius = 6.9;
      // Front-right 3/4 sweep highlighting electric-blue bodywork, LED blades, red splitter & wheels
      const angle = Math.PI * 0.24 + Math.sin(this.tourAngle) * 0.52;
      _desiredPos.set(
        vehicle.x + Math.cos(angle) * radius,
        1.95 + Math.sin(this.tourAngle * 0.6) * 0.28,
        vehicle.z + Math.sin(angle) * radius,
      );
      _desiredLook.set(vehicle.x + 0.15, 0.82, vehicle.z);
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
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 4, safeDt);
      this.camera.updateProjectionMatrix();
      return;
    }

    const modeChanged = cameraMode !== this.lastMode;
    this.lastMode = cameraMode;
    const isCockpit = cameraMode === CameraMode.Cockpit;
    rig.setCockpitView(isCockpit);

    if (isCockpit) {
      rig.cockpitHoodAnchor.getWorldPosition(_anchorWorld);
      const speedNorm = Math.min(1, vehicle.speedAbs / 62);
      this.roadPhase += safeDt * (10 + speedNorm * 28);

      // Subtle, comfortable road texture & curb vibration (never dizzying)
      const isRough =
        vehicle.surface === SurfaceType.Curb ||
        vehicle.surface === SurfaceType.Gravel ||
        vehicle.surface === SurfaceType.Grass;
      const vibAmp =
        (isRough ? 0.011 : 0.0022) * Math.min(1, vehicle.speedAbs / 20);
      const vibY = Math.sin(this.roadPhase) * vibAmp;

      // Forward look vector coupled subtly to suspension pitch & slight steering apex anticipation
      const apexYaw = vehicle.heading + vehicle.steerAngle * 0.11;
      const cosH = Math.cos(apexYaw);
      const sinH = Math.sin(apexYaw);
      _fwd.set(cosH, -vehicle.pitch * 0.24 - 0.055, sinH).normalize();

      _desiredPos.set(
        _anchorWorld.x,
        _anchorWorld.y + vibY,
        _anchorWorld.z,
      );
      _desiredLook.copy(_desiredPos).addScaledVector(_fwd, 32);

      if (modeChanged) {
        this.smoothPos.copy(_desiredPos);
        this.smoothLook.copy(_desiredLook);
      } else {
        const k = 1 - Math.exp(-32 * safeDt);
        this.smoothPos.lerp(_desiredPos, k);
        this.smoothLook.lerp(_desiredLook, k);
      }

      this.camera.position.copy(this.smoothPos);
      if (shake > 0.001) {
        this.camera.position.x += (Math.random() - 0.5) * shake * 0.11;
        this.camera.position.y += (Math.random() - 0.5) * shake * 0.08;
      }
      this.camera.up.copy(_up);
      this.camera.lookAt(this.smoothLook);

      // Speed-sensitive FOV sensation inside cockpit
      const targetFov = 66 + speedNorm * 9;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, safeDt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Third-Person Chase Camera
    let angleDiff = vehicle.heading - this.smoothHeading;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    const sens = settings.cameraSensitivity;
    const followLambda = (vehicle.isDrifting ? 4.4 : 6.6) * (0.65 + sens * 0.35);
    this.smoothHeading += angleDiff * (1 - Math.exp(-followLambda * safeDt));

    const fwdX = Math.cos(this.smoothHeading);
    const fwdZ = Math.sin(this.smoothHeading);
    const speedNorm = Math.min(1, vehicle.speedAbs / 55);
    const dist = (6.8 + speedNorm * 1.45) * settings.cameraDistance;
    const height = 2.45 + (settings.cameraDistance - 1.0) * 1.0 + speedNorm * 0.28;

    const camSign = vehicle.speed < -2.2 ? -1 : 1;
    _desiredPos.set(
      vehicle.x - fwdX * dist * camSign,
      Math.max(1.25, height + vehicle.heave * 0.25),
      vehicle.z - fwdZ * dist * camSign,
    );
    _desiredLook.set(
      vehicle.x + fwdX * (5.2 * camSign) + Math.cos(vehicle.heading) * 2.2 * camSign,
      0.98,
      vehicle.z + fwdZ * (5.2 * camSign) + Math.sin(vehicle.heading) * 2.2 * camSign,
    );

    const posLambda = modeChanged ? 9.5 : 10.5 * (0.7 + sens * 0.3);
    const lookLambda = modeChanged ? 11 : 14;
    this.smoothPos.lerp(_desiredPos, 1 - Math.exp(-posLambda * safeDt));
    this.smoothLook.lerp(_desiredLook, 1 - Math.exp(-lookLambda * safeDt));

    if (this.smoothPos.y < 1.05) this.smoothPos.y = 1.05;

    this.camera.position.copy(this.smoothPos);
    if (shake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * shake * 0.36;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.24;
      this.camera.position.z += (Math.random() - 0.5) * shake * 0.36;
    }
    this.camera.up.set(0, 1, 0);
    _currentLook.copy(this.smoothLook);
    this.camera.lookAt(_currentLook);

    const targetFov = 55 + speedNorm * 13;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 4.5, safeDt);
    this.camera.updateProjectionMatrix();
  }
}

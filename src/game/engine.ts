import * as THREE from 'three';
import { VehicleAudio } from './audio';
import { CameraRig } from './cameraRig';
import { CinematicPipeline, createCinematicPipeline } from './cinematicPipeline';
import { CinematicController } from './cinematicSystem';
import { createEnvironment, EnvironmentRig } from './environment';
import { createGarageStage, GarageCameraPreset, GarageStageRig } from './garageViewer';
import { InputController } from './input';
import { copyVehicleState, interpolateVehicleState } from './interpolation';
import { PerfGovernor } from './perfGovernor';
import {
  createLapState,
  createVehicleState,
  PhysicsOverrides,
  stepLapLogic,
  stepVehiclePhysics,
} from './physics';
import { createRainSystem, RainSystem } from './rainSystem';
import { createNightCityEnvironmentMap } from './reflectionSystem';
import {
  GRAPHICS_PROFILES,
  loadBestLap,
  loadBestStuntScore,
  loadSettings,
  saveBestLap,
  saveBestStuntScore,
  saveSettings,
} from './settings';
import {
  createShiftWorld,
  getShiftRoadCenterZ,
  SHIFT_TOTAL_LENGTH,
  ShiftWorldRig,
} from './shiftWorld';
import {
  createStuntWorld,
  sampleStuntFloor,
  stepStuntSimulation,
  StuntWorldRig,
} from './stuntWorld';
import {
  createRealityLabSystem,
  RealityLabSystem,
  triggerRagdoll,
} from './realityLab/realityLabWorld';
import { LabLightingPreset, LabVehicleTuning } from './realityLab/warhawkCore';
import { TrackJumpStation } from './realityLab/testTrackCore';
import { ReplayCameraAngle } from './realityLab/experimentCore';
import {
  clampToConnectedWorldBounds as clampToFacilityBounds,
  sampleConnectedWorldTerrain as sampleFacilityTerrain,
} from './realityLab/connectedWorldCore';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { TRACK } from './track';
import {
  CameraMode,
  GameMode,
  GameSettings,
  GameState,
  GraphicsPreset,
  HudSnapshot,
  LapState,
  SurfaceType,
  TouchControlName,
  VehicleState,
} from './types';
import {
  INDUCTION_SPECS,
  loadVehicleConfig,
  saveVehicleConfig,
  VehicleConfig,
} from './vehicleConfig';
import { createVehicleRig, VehicleRig } from './vehicleVisuals';

export interface EngineCallbacks {
  onSnapshot: (snap: HudSnapshot) => void;
  onWebGLFailed: () => void;
}

const FIXED_DT = 1 / 60;
const MAX_STEPS_PER_FRAME = 4;

export function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private nightHemiLight: THREE.HemisphereLight | null = null;
  private nightRimLight: THREE.DirectionalLight | null = null;
  private moonLight: THREE.DirectionalLight | null = null;
  private envTex: THREE.Texture | null = null;
  private textures: ProceduralTextureSet | null = null;
  private environment: EnvironmentRig | null = null;
  private shiftWorld: ShiftWorldRig | null = null;
  private stuntWorld: StuntWorldRig | null = null;
  private realityLab: RealityLabSystem | null = null;
  private readonly labVirtualMove = { fwd: 0, right: 0, sprint: false };
  private labVirtualJump = false;
  private labVirtualAim = false;
  private labVirtualFire = false;
  private labMouseAim = false;
  private labMouseFire = false;
  private garageStage: GarageStageRig | null = null;
  private rain: RainSystem | null = null;
  private pipeline: CinematicPipeline | null = null;
  private vehicleRig: VehicleRig | null = null;
  private cameraRig: CameraRig | null = null;
  private audio = new VehicleAudio();
  private input: InputController;
  private perfGovernor = new PerfGovernor();
  private cinematic = new CinematicController();

  private gameState: GameState = GameState.Title;
  private mode: GameMode = GameMode.TimeTrial;
  private cameraMode: CameraMode = CameraMode.Chase;
  private settings: GameSettings;
  private vehicleConfig: VehicleConfig;

  private prevVehicle: VehicleState = createVehicleState();
  private vehicle: VehicleState = createVehicleState();
  private renderVehicle: VehicleState = createVehicleState();
  private lap: LapState;

  // Target ride height & visual armor blend for SHIFT transitions
  private targetRideHeight = 0;
  private targetTerrainVisual = 0;

  // Garage pointer orbit tracking
  private garagePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist: number | null = null;

  private frameId = 0;
  private isTimeoutFrame = false;
  private lastTime = 0;
  private elapsedTime = 0;
  private accumulator = 0;
  private lastSnapshotTime = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private resizeTimerId: number | null = null;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    initialMode: GameMode,
    autostart: boolean,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.settings = { ...loadSettings(), ...initialSettings };
    this.vehicleConfig = loadVehicleConfig();
    this.mode = initialMode;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.lap = createLapState(initialMode, loadBestLap(), 3);
    this.audio.setMuted(this.settings.muted);
    this.audio.setInduction(this.vehicleConfig.induction);
    this.perfGovernor.setEnabled(this.settings.adaptivePerformance);

    this.input = new InputController(
      {
        onToggleCamera: () => this.toggleCamera(),
        onTogglePause: () => {
          if (this.gameState === GameState.Playing) this.setGameState(GameState.Paused);
          else if (this.gameState === GameState.Paused) this.setGameState(GameState.Playing);
          else if (this.gameState === GameState.Garage) this.closeGarage();
        },
        onRestart: () => {
          if (
            this.mode === GameMode.RealityLab &&
            this.gameState === GameState.Playing &&
            this.realityLab &&
            (
              (!this.realityLab.controllingVehicle && this.realityLab.roster[0]?.weaponEquipped) ||
              (this.realityLab.activeVehicleId === 'warhawk' && this.realityLab.inWarhawkGunnerSeat)
            )
          ) {
            this.labReloadWeapon();
            return;
          }
          if (
            this.gameState === GameState.Playing ||
            this.gameState === GameState.Paused ||
            this.gameState === GameState.Finished
          ) {
            this.restartRun();
          }
        },
        onToggleMute: () => this.updateSettings({ muted: !this.settings.muted }),
        onStartFromTitle: () => this.startGame(this.mode),
        onSkipCinematic: () => this.skipCinematic(),
        onFirstInteraction: () => this.audio.unlock(),
        onLabInteract: () => {
          if (this.mode === GameMode.RealityLab && this.gameState === GameState.Playing) this.labInteract();
        },
        onLabCrouch: () => {
          if (this.mode === GameMode.RealityLab && this.gameState === GameState.Playing) this.labTogglePosture('crouch');
        },
        onLabProne: () => {
          if (this.mode === GameMode.RealityLab && this.gameState === GameState.Playing) this.labTogglePosture('prone');
        },
        onLabWeaponToggle: () => {
          if (this.mode === GameMode.RealityLab && this.gameState === GameState.Playing) this.labToggleWeapon();
        },
      },
      () => this.gameState === GameState.Title,
    );

    this.input.setSteeringStyle(this.settings.steeringStyle);
    this.input.setSteeringDeadZone(this.settings.steeringDeadZone);

    if (autostart) {
      this.gameState = GameState.Playing;
    }

    this.resetVehicleForMode(this.mode);
    this.syncBodyState();
    this.initScene();
  }

  private initScene(): void {
    const profile = GRAPHICS_PROFILES[this.settings.graphicsPreset];
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl && profile.antialias,
        powerPreference: 'high-performance',
      });
    } catch {
      this.callbacks.onWebGLFailed();
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    this.applyPixelRatio(renderer);
    renderer.shadowMap.enabled = !this.isSoftwareGl && profile.shadowsEnabled;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'game-canvas');
    renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    renderer.domElement.addEventListener('pointerdown', this.handleGaragePointerDown);
    renderer.domElement.addEventListener('pointermove', this.handleGaragePointerMove);
    renderer.domElement.addEventListener('pointerup', this.handleGaragePointerUp);
    renderer.domElement.addEventListener('pointercancel', this.handleGaragePointerUp);
    renderer.domElement.addEventListener('wheel', this.handleGarageWheel, { passive: true });
    renderer.domElement.addEventListener('contextmenu', this.handleLabContextMenu);

    this.container.innerHTML = '';
    this.container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1426);
    scene.fog = new THREE.FogExp2(0x0e182e, 0.0029);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(56, w / h, 0.12, profile.drawDistance);
    this.camera = camera;

    this.envTex = createNightCityEnvironmentMap(renderer);
    scene.environment = this.envTex;

    const textures = createProceduralTextures(
      renderer.capabilities.getMaxAnisotropy(),
      this.settings.graphicsPreset === GraphicsPreset.Performance,
    );
    this.textures = textures;

    // 1. Flagship NIGHTFALL Urban Circuit
    const env = createEnvironment(textures, profile);
    this.environment = env;
    scene.add(env.group);

    // 2. SHIFT Multi-Terrain World
    const shiftWorld = createShiftWorld();
    shiftWorld.group.visible = false;
    this.shiftWorld = shiftWorld;
    scene.add(shiftWorld.group);

    // 3. STUNT WORLDS Toybox City
    const stuntWorld = createStuntWorld(loadBestStuntScore());
    stuntWorld.group.visible = false;
    this.stuntWorld = stuntWorld;
    scene.add(stuntWorld.group);

    // 3b. GRIDBREAKER: REALITY LAB Experimental Facility
    const lab = createRealityLabSystem();
    lab.group.visible = false;
    this.realityLab = lab;
    scene.add(lab.group);

    // 4. Interactive 3D Garage Showroom
    const garageStage = createGarageStage();
    garageStage.group.visible = false;
    this.garageStage = garageStage;
    scene.add(garageStage.group);

    // Rain streaks (active in Nightfall only)
    const rain = createRainSystem(profile.rainCount);
    this.rain = rain;
    scene.add(rain.mesh);

    // Nightfall lighting rig
    const hemi = new THREE.HemisphereLight(0x3a6499, 0x161c28, 0.78);
    hemi.position.set(0, 120, 0);
    scene.add(hemi);
    this.nightHemiLight = hemi;

    const moon = new THREE.DirectionalLight(0xaad0ff, 1.35);
    moon.position.copy(env.moonDirection).multiplyScalar(140);
    moon.castShadow = !this.isSoftwareGl && profile.shadowsEnabled;
    moon.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    moon.shadow.camera.near = 20;
    moon.shadow.camera.far = 280;
    const d = 54;
    moon.shadow.camera.left = -d;
    moon.shadow.camera.right = d;
    moon.shadow.camera.top = d;
    moon.shadow.camera.bottom = -d;
    moon.shadow.bias = -0.0005;
    moon.shadow.normalBias = 0.03;
    scene.add(moon);
    scene.add(moon.target);
    this.moonLight = moon;

    const rimLight = new THREE.DirectionalLight(0xffb57a, 0.42);
    rimLight.position.set(90, 28, 85);
    scene.add(rimLight);
    this.nightRimLight = rimLight;

    // Shared VX-01 Signature Vehicle Rig (reused across Garage, Nightfall, SHIFT, STUNT)
    const rig = createVehicleRig(textures, this.isSoftwareGl, this.vehicleConfig);
    this.vehicleRig = rig;
    scene.add(rig.root);
    rig.update(this.vehicle);

    const camRig = new CameraRig(camera);
    this.cameraRig = camRig;

    this.pipeline = createCinematicPipeline(
      renderer,
      scene,
      camera,
      this.isSoftwareGl,
      profile,
    );

    this.syncActiveWorldVisibility();

    if (this.gameState === GameState.Playing) {
      camRig.snapToVehicle(this.vehicle, this.settings.cameraDistance);
    } else {
      camRig.update(0.016, this.gameState, this.cameraMode, this.vehicle, rig, this.settings);
    }

    if (!this.isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    this.input.attach();
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationResize);
    document.addEventListener('fullscreenchange', this.handleOrientationResize);
    document.addEventListener('visibilitychange', this.handleVisibilityPause);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
    this.emitSnapshot(true);

    this.lastTime = performance.now();
    this.scheduleNextFrame(false);
  }

  private applyPixelRatio(renderer: THREE.WebGLRenderer): void {
    const profile = GRAPHICS_PROFILES[this.settings.graphicsPreset];
    const scale = this.settings.adaptivePerformance ? this.perfGovernor.getRenderScale() : 1.0;
    const pr = this.isSoftwareGl
      ? 1
      : Math.max(0.7, Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap) * scale);
    renderer.setPixelRatio(pr);
  }

  private handleVisibilityPause = (): void => {
    if (document.hidden && this.cinematic.isActive()) {
      this.cinematic.skip();
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.cancelFrame();
  };

  private handleContextRestored = (): void => {
    this.lastTime = performance.now();
    this.scheduleNextFrame(false);
  };

  private handleOrientationResize = (): void => {
    this.handleResize();
    if (this.resizeTimerId !== null) window.clearTimeout(this.resizeTimerId);
    this.resizeTimerId = window.setTimeout(() => {
      this.resizeTimerId = null;
      this.handleResize();
    }, 180);
  };

  private handleResize = (): void => {
    if (!this.renderer || !this.camera) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w < 10 || h < 10) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.pipeline?.setSize(w, h);
  };

  // Interactive 3D Garage Orbit / Pinch-Zoom & Desktop Reality Lab Weapon Pointer Handlers
  private handleLabContextMenu = (e: MouseEvent): void => {
    if (
      this.mode === GameMode.RealityLab &&
      this.gameState === GameState.Playing &&
      this.realityLab &&
      !this.realityLab.controllingVehicle &&
      this.realityLab.roster[0]?.weaponEquipped
    ) {
      e.preventDefault();
    }
  };

  private handleGaragePointerDown = (e: PointerEvent): void => {
    if (
      this.mode === GameMode.RealityLab &&
      this.gameState === GameState.Playing &&
      e.pointerType === 'mouse' &&
      this.realityLab &&
      !this.realityLab.controllingVehicle &&
      this.realityLab.roster[0]?.weaponEquipped
    ) {
      if (e.button === 0) {
        this.labMouseFire = true;
      } else if (e.button === 2) {
        this.labMouseAim = true;
      }
      this.syncLabWeaponInputs();
      return;
    }
    if (this.gameState !== GameState.Garage) return;
    this.garagePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.renderer?.domElement.setPointerCapture?.(e.pointerId);
    if (this.garagePointers.size === 2) {
      const pts = Array.from(this.garagePointers.values());
      this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  };

  private handleGaragePointerMove = (e: PointerEvent): void => {
    if (this.gameState !== GameState.Garage || !this.garageStage) return;
    const prev = this.garagePointers.get(e.pointerId);
    if (!prev) return;

    if (this.garagePointers.size === 1) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.garageStage.orbitBy(dx, dy);
    } else if (this.garagePointers.size === 2) {
      this.garagePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pts = Array.from(this.garagePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (this.lastPinchDist !== null) {
        this.garageStage.zoomBy((this.lastPinchDist - dist) * 0.014);
      }
      this.lastPinchDist = dist;
    }
    this.garagePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };

  private handleGaragePointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && (this.labMouseFire || this.labMouseAim)) {
      if (e.button === 0) this.labMouseFire = false;
      if (e.button === 2) this.labMouseAim = false;
      if (e.type === 'pointercancel') {
        this.labMouseFire = false;
        this.labMouseAim = false;
      }
      this.syncLabWeaponInputs();
    }
    this.garagePointers.delete(e.pointerId);
    if (this.garagePointers.size < 2) {
      this.lastPinchDist = null;
    }
  };

  private handleGarageWheel = (e: WheelEvent): void => {
    if (this.gameState !== GameState.Garage || !this.garageStage) return;
    this.garageStage.zoomBy(e.deltaY * 0.004);
  };

  private syncBodyState(): void {
    document.body.dataset.state =
      this.gameState === GameState.Finished ? 'gameover' : this.gameState;
  }

  private syncActiveWorldVisibility(): void {
    const inGarage = this.gameState === GameState.Garage;
    const inShift = !inGarage && this.gameState !== GameState.Title && this.mode === GameMode.Shift;
    const inStunt = !inGarage && this.gameState !== GameState.Title && this.mode === GameMode.Stunt;
    const inLab = !inGarage && this.gameState !== GameState.Title && this.mode === GameMode.RealityLab;
    const inNightfall = !inGarage && !inShift && !inStunt && !inLab;

    const labRainActive = inLab && this.realityLab?.lightingPreset === 'rain';
    if (this.environment) this.environment.group.visible = inNightfall;
    if (this.rain) this.rain.mesh.visible = inNightfall || labRainActive;
    if (this.nightHemiLight) this.nightHemiLight.visible = inNightfall;
    if (this.nightRimLight) this.nightRimLight.visible = inNightfall;
    if (this.moonLight) this.moonLight.visible = inNightfall;

    if (this.shiftWorld) this.shiftWorld.group.visible = inShift;
    if (this.stuntWorld) this.stuntWorld.group.visible = inStunt;
    if (this.realityLab) {
      this.realityLab.group.visible = inLab;
      if (!inLab) this.realityLab.detachOverlays();
    }
    if (this.garageStage) this.garageStage.group.visible = inGarage;

    if (this.scene && this.scene.background instanceof THREE.Color && this.scene.fog instanceof THREE.FogExp2) {
      if (inGarage) {
        this.scene.background.setHex(0x0b0f17);
        this.scene.fog.color.setHex(0x0b0f17);
        this.scene.fog.density = 0.018;
      } else if (inNightfall) {
        this.scene.background.setHex(0x0b1426);
        this.scene.fog.color.setHex(0x0e182e);
        this.scene.fog.density = 0.0029;
      } else if (inStunt) {
        this.scene.background.setHex(0x7ac7f6);
        this.scene.fog.color.setHex(0xbbe1fa);
        this.scene.fog.density = 0.0018;
      } else if (inShift) {
        this.scene.background.setHex(0x3b8fd8);
        this.scene.fog.color.setHex(0x8cc9f0);
        this.scene.fog.density = 0.0022;
      } else if (inLab) {
        this.applyLabSkyColors(this.realityLab?.lightingPreset ?? 'daylight');
      }
    }

    if (this.vehicleRig) {
      this.vehicleRig.setEngineBayOpen(inGarage && this.garageStage?.getPreset() === 'engine');
    }
  }

  private resetVehicleForMode(mode: GameMode): void {
    const v = createVehicleState(TRACK);
    if (mode === GameMode.Shift) {
      v.x = 12;
      v.z = getShiftRoadCenterZ(12);
      v.prevX = v.x;
      v.prevZ = v.z;
      v.y = 0;
      v.heading = 0;
      v.surface = SurfaceType.Asphalt;
      this.targetRideHeight = 0;
      this.targetTerrainVisual = 0;
      this.shiftWorld?.reset();
    } else if (mode === GameMode.Stunt) {
      v.x = 0;
      v.z = 0;
      v.prevX = 0;
      v.prevZ = 0;
      v.y = 0;
      v.heading = 0;
      v.surface = SurfaceType.Plastic;
      this.targetRideHeight = 0;
      this.targetTerrainVisual = 0;
      this.stuntWorld?.reset(loadBestStuntScore());
    } else if (mode === GameMode.RealityLab) {
      v.x = 6;
      v.z = 0;
      v.prevX = 6;
      v.prevZ = 0;
      v.y = 0;
      v.heading = -Math.PI * 0.5;
      v.surface = SurfaceType.Asphalt;
      this.targetRideHeight = 0;
      this.targetTerrainVisual = 0;
      this.realityLab?.resetExperiment(v);
    } else {
      this.targetRideHeight = 0;
      this.targetTerrainVisual = 0;
    }
    this.vehicle = v;
    copyVehicleState(v, this.prevVehicle);
    copyVehicleState(v, this.renderVehicle);
  }

  public startGame(mode: GameMode): void {
    this.audio.unlock();
    this.cinematic.cancel();
    this.mode = mode;
    this.resetVehicleForMode(mode);
    this.lap = createLapState(mode, loadBestLap(), 3);
    this.environment?.resetParticles();
    this.vehicleRig?.setEngineBayOpen(false);
    this.vehicleRig?.update(this.vehicle);
    this.perfGovernor.reset();
    this.input.clearAll();
    this.setGameState(GameState.Playing);
    this.syncActiveWorldVisibility();
    this.cameraRig?.snapToVehicle(this.vehicle, this.settings.cameraDistance);
    this.emitSnapshot(true);
  }

  public openGarage(): void {
    this.audio.unlock();
    this.cinematic.cancel();
    this.input.clearAll();
    this.audio.silenceLoops();
    this.garagePointers.clear();
    // Place VX-01 cleanly at turntable origin
    const showroomCar = createVehicleState(TRACK);
    showroomCar.x = 0;
    showroomCar.y = 0;
    showroomCar.z = 0;
    showroomCar.heading = 0;
    showroomCar.rideHeightOffset = 0;
    showroomCar.terrainVisualBlend = 0;
    this.vehicle = showroomCar;
    copyVehicleState(showroomCar, this.prevVehicle);
    copyVehicleState(showroomCar, this.renderVehicle);
    this.vehicleRig?.setCockpitView(false);
    this.vehicleRig?.update(this.vehicle);
    this.garageStage?.applyPreset('hero', true);
    this.setGameState(GameState.Garage);
    this.syncActiveWorldVisibility();
    this.emitSnapshot(true);
  }

  public closeGarage(): void {
    this.garagePointers.clear();
    this.vehicleRig?.setEngineBayOpen(false);
    this.resetVehicleForMode(GameMode.TimeTrial);
    this.setGameState(GameState.Title);
    this.syncActiveWorldVisibility();
    this.vehicleRig?.update(this.vehicle);
    this.emitSnapshot(true);
  }

  public setGaragePreset(preset: GarageCameraPreset): void {
    this.garageStage?.applyPreset(preset, true);
    if (this.vehicleRig) {
      this.vehicleRig.setEngineBayOpen(preset === 'engine');
    }
  }

  public getVehicleConfig(): VehicleConfig {
    return this.vehicleConfig;
  }

  public setVehicleConfig(partial: Partial<VehicleConfig>): void {
    this.vehicleConfig = { ...this.vehicleConfig, ...partial };
    saveVehicleConfig(this.vehicleConfig);
    this.vehicleRig?.applyConfig(this.vehicleConfig);
    this.audio.setInduction(this.vehicleConfig.induction);
    if (partial.induction) {
      this.vehicle.boostBar = 0;
      this.audio.playBeep(true);
    }
    this.emitSnapshot(true);
  }

  public skipCinematic(): boolean {
    if (!this.cinematic.isActive()) return false;
    const skipped = this.cinematic.skip();
    if (skipped) {
      // Snap SHIFT vehicle armor/suspension immediately on skip
      if (this.mode === GameMode.Shift) {
        this.vehicle.rideHeightOffset = this.targetRideHeight;
        this.vehicle.terrainVisualBlend = this.targetTerrainVisual;
        copyVehicleState(this.vehicle, this.renderVehicle);
      }
      this.emitSnapshot(true);
    }
    return skipped;
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
    if (this.gameState !== GameState.Title && this.gameState !== GameState.Garage) {
      this.startGame(mode);
    } else {
      this.emitSnapshot(true);
    }
  }

  public restartRun(): void {
    this.startGame(this.mode);
  }

  public setGameState(next: GameState): void {
    this.gameState = next;
    this.syncBodyState();
    if (next === GameState.Paused || next === GameState.Title || next === GameState.Finished) {
      this.input.clearAll();
      this.labVirtualMove.fwd = 0;
      this.labVirtualMove.right = 0;
      this.labVirtualMove.sprint = false;
      this.labVirtualJump = false;
      this.labVirtualAim = false;
      this.labVirtualFire = false;
      this.labMouseAim = false;
      this.labMouseFire = false;
      this.syncLabWeaponInputs();
      this.audio.silenceLoops();
      if (next !== GameState.Paused && this.cinematic.isActive()) {
        this.cinematic.cancel();
      }
    }
    this.syncActiveWorldVisibility();
    this.emitSnapshot(true);
  }

  public toggleCamera(): void {
    if (this.mode === GameMode.RealityLab && this.realityLab) {
      this.realityLab.toggleCameraView();
      this.emitSnapshot(true);
      return;
    }
    this.cameraMode =
      this.cameraMode === CameraMode.Chase ? CameraMode.Cockpit : CameraMode.Chase;
    this.emitSnapshot(true);
  }

  public labInteract(): void {
    if (!this.realityLab) return;
    this.realityLab.tryInteract(this.vehicle);
    this.emitSnapshot(true);
  }

  public labTogglePosture(mode: 'crouch' | 'prone'): void {
    this.realityLab?.togglePosture(mode);
    this.emitSnapshot(true);
  }

  public labTogglePause(): void {
    if (!this.realityLab) return;
    this.realityLab.recorder.paused = !this.realityLab.recorder.paused;
    this.emitSnapshot(true);
  }

  public labSetSpeed(scale: number): void {
    if (!this.realityLab) return;
    this.realityLab.recorder.speedScale = scale;
    this.emitSnapshot(true);
  }

  public labToggleReplay(): void {
    if (!this.realityLab) return;
    const rec = this.realityLab.recorder;
    if (rec.replaying) {
      rec.replaying = false;
    } else if (rec.frames.length > 0) {
      rec.replaying = true;
      rec.replayTime = 0;
      rec.paused = false;
    }
    this.emitSnapshot(true);
  }

  public labSetReplayCamera(cam: ReplayCameraAngle): void {
    if (!this.realityLab) return;
    this.realityLab.recorder.replayCamera = cam;
    this.emitSnapshot(true);
  }

  public labToggleDiagnostics(): void {
    if (!this.realityLab) return;
    this.realityLab.recorder.showDiagnostics = !this.realityLab.recorder.showDiagnostics;
    this.emitSnapshot(true);
  }

  public labReset(): void {
    if (!this.realityLab) return;
    this.realityLab.resetExperiment(this.vehicle);
    this.emitSnapshot(true);
  }

  public labResetWalls(): void {
    if (!this.realityLab) return;
    this.realityLab.resetWalls();
    this.emitSnapshot(true);
  }

  public labResetVehicles(): void {
    if (!this.realityLab) return;
    this.realityLab.resetVehicles(this.vehicle);
    this.emitSnapshot(true);
  }

  public labResetNpcs(): void {
    if (!this.realityLab) return;
    this.realityLab.resetNpcs();
    this.emitSnapshot(true);
  }

  private applyLabSkyColors(preset: LabLightingPreset): void {
    if (!this.scene || !(this.scene.background instanceof THREE.Color) || !(this.scene.fog instanceof THREE.FogExp2)) return;
    if (preset === 'rain') {
      this.scene.background.setHex(0x0c1728);
      this.scene.fog.color.setHex(0x132238);
      this.scene.fog.density = 0.0038;
      if (this.renderer) this.renderer.toneMappingExposure = 1.18;
    } else if (preset === 'night') {
      this.scene.background.setHex(0x091326);
      this.scene.fog.color.setHex(0x0d172c);
      this.scene.fog.density = 0.0031;
      if (this.renderer) this.renderer.toneMappingExposure = 1.24;
    } else if (preset === 'sunset') {
      this.scene.background.setHex(0xc26e4f);
      this.scene.fog.color.setHex(0xd48b63);
      this.scene.fog.density = 0.0025;
      if (this.renderer) this.renderer.toneMappingExposure = 1.08;
    } else if (preset === 'overcast') {
      this.scene.background.setHex(0x8896a6);
      this.scene.fog.color.setHex(0x97a4b3);
      this.scene.fog.density = 0.0029;
      if (this.renderer) this.renderer.toneMappingExposure = 1.04;
    } else {
      this.scene.background.setHex(0x8eb8dc);
      this.scene.fog.color.setHex(0xb8cfe4);
      this.scene.fog.density = 0.0021;
      if (this.renderer) this.renderer.toneMappingExposure = 1.02;
    }
    if (this.rain && this.mode === GameMode.RealityLab && this.gameState !== GameState.Garage) {
      this.rain.mesh.visible = preset === 'rain';
    }
  }

  public labSetLightingPreset(preset: LabLightingPreset): void {
    if (!this.realityLab) return;
    this.realityLab.setLightingPreset(preset);
    if (this.mode === GameMode.RealityLab) {
      this.applyLabSkyColors(preset);
    }
    this.emitSnapshot(true);
  }

  public labStartInspection(targetId: string): void {
    this.realityLab?.startInspection(targetId);
    this.emitSnapshot(true);
  }

  public labStopInspection(): void {
    this.realityLab?.stopInspection();
    this.emitSnapshot(true);
  }

  public labSetInspectionPose(pose: 'idle' | 'walk' | 'run'): void {
    this.realityLab?.setInspectionPose(pose);
    this.emitSnapshot(true);
  }

  public labTriggerTransformShowcase(): void {
    if (!this.realityLab) return;
    this.audio.unlock();
    this.audio.playTransformSweep();
    this.realityLab.triggerTransformShowcase(this.vehicle);
    this.emitSnapshot(true);
  }

  public labStopTransformShowcase(): void {
    this.realityLab?.stopTransformShowcase();
    this.emitSnapshot(true);
  }

  public labJumpToStation(stationId: TrackJumpStation['id']): void {
    if (!this.realityLab) return;
    this.realityLab.jumpToStation(stationId, this.vehicle);
    this.emitSnapshot(true);
  }

  public labSetTuning(partial: Partial<LabVehicleTuning>): void {
    if (!this.realityLab) return;
    this.realityLab.setTuning(partial);
    this.emitSnapshot(true);
  }

  public labResetTuning(): void {
    if (!this.realityLab) return;
    this.realityLab.resetTuning();
    this.emitSnapshot(true);
  }

  public labToggleTelemetry(): void {
    if (!this.realityLab) return;
    this.realityLab.toggleTelemetry();
    this.emitSnapshot(true);
  }

  public labResetWarhawk(): void {
    if (!this.realityLab) return;
    this.realityLab.resetWarhawk();
    this.emitSnapshot(true);
  }

  public labToggleWarhawkGunner(): void {
    if (!this.realityLab) return;
    this.realityLab.toggleWarhawkGunner();
    this.emitSnapshot(true);
  }

  public labSetTurretFire(active: boolean): void {
    if (active) this.audio.unlock();
    this.realityLab?.setTurretFiring(active);
  }

  public labReloadTurret(): void {
    this.realityLab?.reloadWarhawkTurret();
    this.emitSnapshot(true);
  }

  public labSetBikeRiderWeight(value: number): void {
    this.realityLab?.setBikeRiderWeight(value);
  }

  public labShiftBikeGear(dir: -1 | 1): void {
    this.realityLab?.shiftBikeGear(dir);
    this.emitSnapshot(true);
  }

  public labToggleBikeManualMode(): void {
    this.realityLab?.toggleBikeManualMode();
    this.emitSnapshot(true);
  }

  public labResetProps(): void {
    if (!this.realityLab) return;
    this.realityLab.resetProps();
    this.emitSnapshot(true);
  }

  public labToggleElenaCommand(): void {
    if (!this.realityLab) return;
    this.realityLab.toggleCompanionCommand();
    this.emitSnapshot(true);
  }

  public labTriggerRagdollTest(): void {
    if (!this.realityLab) return;
    const target = this.realityLab.roster[1] ?? this.realityLab.roster[0]; // bump NPC or Cam
    if (target) {
      triggerRagdoll(target, 4.5, 2.4, 2.8, 0.9);
      this.audio.playImpact(0.35);
    }
    this.emitSnapshot(true);
  }

  public labSetVirtualMove(fwd: number, right: number, sprint: boolean): void {
    const hasInput = fwd !== 0 || right !== 0 || sprint;
    const hadInput =
      this.labVirtualMove.fwd !== 0 ||
      this.labVirtualMove.right !== 0 ||
      this.labVirtualMove.sprint;
    if (hasInput && !hadInput) this.audio.unlock();
    const magnitude = Math.hypot(fwd, right);
    const scale = magnitude > 1 ? 1 / magnitude : 1;
    this.labVirtualMove.fwd = Math.max(-1, Math.min(1, fwd * scale));
    this.labVirtualMove.right = Math.max(-1, Math.min(1, right * scale));
    this.labVirtualMove.sprint = sprint;
  }

  public labSetVirtualJump(active: boolean): void {
    if (active) this.audio.unlock();
    this.labVirtualJump = active;
  }

  public labLookCamera(deltaX: number, deltaY: number): void {
    if (this.mode !== GameMode.RealityLab || this.gameState !== GameState.Playing) return;
    this.realityLab?.lookCamera(
      deltaX * 0.0035 * this.settings.touchLookSensitivity,
      deltaY * 0.0035 * this.settings.touchLookSensitivity,
    );
  }

  private syncLabWeaponInputs(): void {
    if (!this.realityLab) return;
    const keyFire = this.mode === GameMode.RealityLab && this.gameState === GameState.Playing && this.input.isKeyDown('KeyF');
    this.realityLab.setWeaponAiming(this.labVirtualAim || this.labMouseAim);
    this.realityLab.setWeaponFiring(this.labVirtualFire || this.labMouseFire || keyFire);
  }

  public labToggleWeapon(): void {
    if (!this.realityLab) return;
    const equipped = this.realityLab.toggleWeapon();
    if (!equipped) {
      this.labVirtualAim = false;
      this.labVirtualFire = false;
      this.labMouseAim = false;
      this.labMouseFire = false;
    }
    this.syncLabWeaponInputs();
    this.emitSnapshot(true);
  }

  public labSetWeaponAim(active: boolean): void {
    if (active) this.audio.unlock();
    this.labVirtualAim = active;
    this.syncLabWeaponInputs();
    this.emitSnapshot(true);
  }

  public labSetWeaponFire(active: boolean): void {
    if (active) this.audio.unlock();
    this.labVirtualFire = active;
    this.syncLabWeaponInputs();
  }

  public labReloadWeapon(): void {
    if (!this.realityLab) return;
    this.realityLab.reloadWeapon();
    this.emitSnapshot(true);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.emitSnapshot(true);
  }

  public setTouchInput(control: TouchControlName, active: boolean): void {
    this.input.setTouchControl(control, active);
  }

  public setTouchPointer(pointerId: number, control: TouchControlName, active: boolean): void {
    this.input.setTouchPointer(pointerId, control, active);
  }

  public setAnalogSteer(pointerId: number, rawValue: number, active: boolean): void {
    this.input.setAnalogSteer(pointerId, rawValue, active);
  }

  public setAnalogPedal(pointerId: number, rawValue: number, active: boolean): void {
    this.input.setAnalogPedal(pointerId, rawValue, active);
  }

  public setAnalogLean(pointerId: number, rawValue: number, active: boolean): void {
    this.input.setAnalogLean(pointerId, rawValue, active);
  }

  public clearTouchInputs(): void {
    this.input.clearTouch();
    this.labVirtualMove.fwd = 0;
    this.labVirtualMove.right = 0;
    this.labVirtualMove.sprint = false;
    this.labVirtualJump = false;
    this.labVirtualAim = false;
    this.labVirtualFire = false;
    this.syncLabWeaponInputs();
  }

  public forceResize(): void {
    this.handleOrientationResize();
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    const prevPreset = this.settings.graphicsPreset;
    this.settings = { ...this.settings, ...partial };
    saveSettings(this.settings);
    this.audio.setMuted(this.settings.muted);
    if (partial.steeringStyle !== undefined) {
      this.input.setSteeringStyle(this.settings.steeringStyle);
    }
    if (partial.steeringDeadZone !== undefined) {
      this.input.setSteeringDeadZone(this.settings.steeringDeadZone);
    }
    if (partial.adaptivePerformance !== undefined) {
      this.perfGovernor.setEnabled(this.settings.adaptivePerformance);
      if (this.renderer) this.applyPixelRatio(this.renderer);
    }

    if (
      this.renderer &&
      this.camera &&
      this.moonLight &&
      this.environment &&
      partial.graphicsPreset &&
      partial.graphicsPreset !== prevPreset
    ) {
      const profile = GRAPHICS_PROFILES[this.settings.graphicsPreset];
      this.applyPixelRatio(this.renderer);
      const enableShadows = !this.isSoftwareGl && profile.shadowsEnabled;
      this.renderer.shadowMap.enabled = enableShadows;
      this.moonLight.castShadow = enableShadows;
      this.camera.far = profile.drawDistance;
      this.camera.updateProjectionMatrix();
      this.environment.applyGraphicsProfile(profile);
      this.rain?.setDensity(profile.rainCount);
      this.pipeline?.applyProfile(profile);
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.pipeline?.setSize(w, h);
    }
    this.emitSnapshot(true);
  }

  private scheduleNextFrame(afterSoftwareDraw: boolean): void {
    if (this.disposed) return;
    if (afterSoftwareDraw && this.renderer) {
      this.isTimeoutFrame = true;
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(this.tick, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
        return;
      }
      this.frameId = window.setTimeout(this.tick, 80);
      return;
    }
    this.isTimeoutFrame = false;
    this.frameId = window.requestAnimationFrame(this.tick);
  }

  private cancelFrame(): void {
    if (this.isTimeoutFrame) {
      window.clearTimeout(this.frameId);
    } else {
      window.cancelAnimationFrame(this.frameId);
    }
  }

  private tick = (): void => {
    if (
      this.disposed ||
      !this.renderer ||
      !this.scene ||
      !this.camera ||
      !this.environment ||
      !this.vehicleRig ||
      !this.cameraRig
    ) {
      return;
    }

    const now = performance.now();
    const rawMs = now - this.lastTime;
    const rawDt = rawMs / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedTime += dt;

    // Adaptive Frame-Time Governor (smooth hysteresis pixel ratio scaling)
    if (this.perfGovernor.recordFrame(rawMs, dt, this.isSoftwareGl)) {
      this.applyPixelRatio(this.renderer);
    }

    const cineState = this.cinematic.step(dt);

    if (this.gameState === GameState.Playing) {
      this.accumulator = Math.min(this.accumulator + dt, FIXED_DT * MAX_STEPS_PER_FRAME);
      const inp = this.input.getInputState();

      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
        copyVehicleState(this.vehicle, this.prevVehicle);

        if (this.mode === GameMode.Shift && this.shiftWorld) {
          const sample = this.shiftWorld.getSample(this.vehicle.x);
          const overrides: PhysicsOverrides = {
            induction: this.vehicleConfig.induction,
            surfaceOverride: sample.surfacePhysics,
            surfaceTypeOverride: sample.region.surface,
            skipCircuitCollisions: true,
          };
          stepVehiclePhysics(this.vehicle, inp, FIXED_DT, false, TRACK, overrides);
          this.shiftWorld.keepVehicleInBounds(this.vehicle);

          // Smoothly morph suspension height & rugged armor toward active region target
          const morphRate = this.cinematic.isActive() ? 1.8 : 4.2;
          this.vehicle.rideHeightOffset +=
            (this.targetRideHeight - this.vehicle.rideHeightOffset) * (1 - Math.exp(-morphRate * FIXED_DT));
          this.vehicle.terrainVisualBlend +=
            (this.targetTerrainVisual - this.vehicle.terrainVisualBlend) * (1 - Math.exp(-morphRate * FIXED_DT));
        } else if (this.mode === GameMode.Stunt && this.stuntWorld) {
          const floor = sampleStuntFloor(this.vehicle.x, this.vehicle.z);
          const overrides: PhysicsOverrides = {
            induction: this.vehicleConfig.induction,
            surfaceOverride: { grip: 1.08, drag: 0.9, rumble: 0.06 },
            surfaceTypeOverride: SurfaceType.Plastic,
            skipCircuitCollisions: true,
            externalForceBoost: floor.onBoost ? floor.boostAccel : 0,
            maxSpeedOverride: this.stuntWorld.tracker.boostTimer > 0 ? 88 : 74,
          };
          if (!this.stuntWorld.tracker.inLoop) {
            stepVehiclePhysics(this.vehicle, inp, FIXED_DT, false, TRACK, overrides);
          }
          const stEv = stepStuntSimulation(
            this.vehicle,
            this.stuntWorld.tracker,
            FIXED_DT,
            inp.throttle,
          );
          if (stEv.enteredBoost) {
            this.audio.playBoostWhoosh();
            this.cameraRig.addTrauma(0.22);
          }
          if (stEv.launchedRamp) {
            this.cinematic.start('stunt_jump', 1.4, 'BIG AIR', {
              skippable: true,
              phaseResolver: () => 'Airborne Jump',
            });
          }
          if (stEv.enteredLoop) {
            this.audio.playBoostWhoosh();
            this.cinematic.start('stunt_loop', 2.4, '360° LOOP', {
              skippable: true,
              phaseResolver: (p) => (p < 0.5 ? 'Ascending Loop' : 'Exiting Inverted'),
            });
          }
          if (stEv.completedLoop) {
            this.audio.playLapChime(false);
            saveBestStuntScore(this.stuntWorld.tracker.bestScore);
          }
          if (stEv.landedClean) {
            this.audio.playImpact(0.28);
            this.cameraRig.addTrauma(0.25);
            saveBestStuntScore(this.stuntWorld.tracker.bestScore);
          }
          if (stEv.needsRespawn) {
            this.resetVehicleForMode(GameMode.Stunt);
            this.cameraRig.snapToVehicle(this.vehicle, this.settings.cameraDistance);
          }
        } else if (this.mode === GameMode.RealityLab && this.realityLab) {
          const lab = this.realityLab;
          const cam = lab.roster[0];
          const turnKey =
            (this.input.isKeyDown('KeyD') || this.input.isKeyDown('ArrowRight') ? 1 : 0) -
            (this.input.isKeyDown('KeyA') || this.input.isKeyDown('ArrowLeft') ? 1 : 0);
          const fwdKey =
            (this.input.isKeyDown('KeyW') || this.input.isKeyDown('ArrowUp') ? 1 : 0) -
            (this.input.isKeyDown('KeyS') || this.input.isKeyDown('ArrowDown') ? 1 : 0) +
            this.labVirtualMove.fwd;

          if (lab.activeVehicleId === 'car-cam' && !lab.recorder.paused && !lab.recorder.replaying) {
            const vt = sampleFacilityTerrain(this.vehicle.x, this.vehicle.z);
            const dmg = lab.vehicleDamage;
            const biasedSteer = inp.steer + dmg.steeringPullBias;
            stepVehiclePhysics(
              this.vehicle,
              { ...inp, steer: Math.max(-1, Math.min(1, biasedSteer)) },
              FIXED_DT * lab.recorder.speedScale,
              false,
              TRACK,
              {
                induction: this.vehicleConfig.induction,
                surfaceOverride: {
                  grip: vt.spec.grip * dmg.gripMultiplier,
                  drag: vt.spec.drag,
                  rumble: vt.spec.rumble,
                },
                skipCircuitCollisions: true,
                maxSpeedOverride: 55 * dmg.powerMultiplier,
              },
            );
            this.vehicle.y = vt.y;
            const clamped = clampToFacilityBounds(this.vehicle.x, this.vehicle.z, 2.4);
            if (clamped.hitWall) {
              this.vehicle.x = clamped.x;
              this.vehicle.z = clamped.z;
              this.vehicle.vx *= -0.25;
              this.vehicle.vz *= -0.25;
            }
          } else if (!lab.controllingVehicle && cam && !cam.isRagdoll) {
            cam.yaw += turnKey * 2.4 * FIXED_DT * lab.recorder.speedScale;
          }

          this.syncLabWeaponInputs();
          const leanKey =
            (this.input.isKeyDown('KeyL') ? 1 : 0) - (this.input.isKeyDown('KeyJ') ? 1 : 0);
          const bikeLean = leanKey !== 0 ? leanKey : this.input.getAnalogLeanRaw();

          const keyFireTurret =
            this.input.isKeyDown('KeyF') ||
            (lab.activeVehicleId === 'warhawk' && lab.inWarhawkGunnerSeat && this.labMouseFire);
          const keyReloadTurret =
            lab.activeVehicleId === 'warhawk' && this.input.isKeyDown('KeyR');

          lab.setRawControlDebug(
            this.input.getAnalogSteerRaw(),
            this.input.getAnalogPedalRaw(),
            this.input.getAnalogLeanRaw(),
          );
          lab.stepSimulation(
            FIXED_DT,
            {
              moveForward: Math.max(-1, Math.min(1, fwdKey)),
              moveRight: this.labVirtualMove.right,
              sprint: this.input.isKeyDown('ShiftLeft') || this.input.isKeyDown('ShiftRight') || this.labVirtualMove.sprint,
              jump: this.input.isKeyDown('Space') || this.labVirtualJump,
            },
            this.vehicle,
            {
              throttle: inp.throttle,
              brake: inp.brake,
              steer: inp.steer,
              lean: Math.max(-1, Math.min(1, bikeLean)),
            },
            () => this.audio.playImpact(0.18),
            (intensity) => this.audio.playImpact(intensity),
            {
              throttle: inp.throttle,
              brake: inp.brake,
              steer: inp.steer,
              handbrake: inp.handbrake,
            },
            {
              throttle: inp.throttle,
              brake: inp.brake,
              steer: inp.steer,
              handbrake: inp.handbrake,
              fireTurret: keyFireTurret,
              reloadTurret: keyReloadTurret,
            },
            (spinUp?: number) => this.audio.playTurretShot(spinUp ?? 1.0),
            (open) => this.audio.playDoorClunk(open),
          );
        } else {
          // Flagship NIGHTFALL Velocity Circuit (Time Trial / Free Drive)
          const holdLaunch = this.mode === GameMode.TimeTrial && this.lap.countdown > 0;
          const overrides: PhysicsOverrides = {
            induction: this.vehicleConfig.induction,
          };
          stepVehiclePhysics(this.vehicle, inp, FIXED_DT, holdLaunch, TRACK, overrides);
          const ev = stepLapLogic(this.lap, this.vehicle, this.mode, FIXED_DT, TRACK);

          if (this.vehicle.impactIntensity > 0.08) {
            this.cameraRig.addTrauma(this.vehicle.impactIntensity * 0.72);
            this.audio.playImpact(this.vehicle.impactIntensity);
          }
          if (ev.countdownTick !== null) {
            this.audio.playBeep(ev.countdownTick === 0);
          }
          if (ev.checkpointPassed) {
            this.audio.playBeep(false);
          }
          if (ev.lapCompleted) {
            if (this.lap.isNewBest && this.lap.bestLap !== null) {
              saveBestLap(this.lap.bestLap);
            }
            this.audio.playLapChime(ev.raceFinished);
          }
          if (ev.raceFinished) {
            this.setGameState(GameState.Finished);
          }
        }

        this.accumulator -= FIXED_DT;
        steps += 1;
      }

      // Interpolate strictly between prev & current physics steps (zero variable-Hz jitter!)
      const alpha = Math.max(0, Math.min(1, this.accumulator / FIXED_DT));
      interpolateVehicleState(this.prevVehicle, this.vehicle, alpha, this.renderVehicle);

      // Update active world visual environment & SHIFT transformation trigger
      if (this.mode === GameMode.Shift && this.shiftWorld) {
        const shiftTick = this.shiftWorld.update(this.vehicle, this.scene, dt);
        this.targetRideHeight = shiftTick.sample.rideHeightTarget;
        this.targetTerrainVisual = shiftTick.sample.terrainVisualTarget;
        if (shiftTick.crossedRegion) {
          this.audio.playTransformSweep();
          const reg = shiftTick.crossedRegion;
          this.cinematic.start('transform', 12.0, `SHIFT: ${reg.name.toUpperCase()}`, {
            skippable: true,
            phaseResolver: (p) => {
              if (p < 0.25) return 'Lifting Active Suspension';
              if (p < 0.55) return `Swapping to ${reg.tireSetup}`;
              if (p < 0.82) return 'Deploying Terrain Skid Armor';
              return `Entering ${reg.name}`;
            },
          });
        }
      } else if (this.mode === GameMode.Stunt && this.stuntWorld) {
        this.stuntWorld.updateVisuals(this.elapsedTime);
      } else if (this.mode === GameMode.RealityLab && this.realityLab) {
        this.realityLab.updateVisuals(this.elapsedTime, this.vehicle, this.vehicleRig.root);
      }

      if (this.mode === GameMode.RealityLab && this.realityLab) {
        const lab = this.realityLab;
        const vid = lab.activeVehicleId;
        if (vid === 'car-cam') {
          this.audio.setVehicleProfile('car');
          this.audio.setCameraBlend(lab.cameraMode);
          this.audio.setInduction(this.vehicleConfig.induction);
          this.audio.update(this.vehicle, true);
        } else if (vid === 'warhawk') {
          const wh = lab.warhawk;
          this.audio.updateLabVehicle({
            active: true,
            profile: 'warhawk',
            cameraMode: lab.cameraMode,
            rpm: wh.rpm,
            maxRpm: 7600,
            throttle: wh.throttleApplied,
            speedAbs: wh.speedAbs,
            lateralSpeed: wh.lateralSpeed,
            slipRatio: wh.slipRatio,
            boostBar: wh.boostBar,
            induction: lab.tuning.induction,
            surface: wh.surface,
            inWater: wh.inWater,
            isAirborne: !wh.grounded,
            shiftTimer: wh.shiftTimer,
            shiftDir: wh.shiftDir,
            braking: wh.braking,
          });
        } else if (vid === 'bike-cam' || vid === 'bike-marcus') {
          const bk = vid === 'bike-cam' ? lab.fleet.camBike : lab.fleet.marcusBike;
          this.audio.updateLabVehicle({
            active: true,
            profile: 'dirtbike',
            cameraMode: lab.cameraMode,
            rpm: bk.rpm,
            maxRpm: bk.maxRpm,
            throttle: bk.throttleApplied,
            speedAbs: bk.speedAbs,
            lateralSpeed: 0,
            slipRatio: bk.slipRatio,
            boostBar: 0,
            induction: 'na',
            surface: bk.surfaceLabel,
            inWater: bk.inWater,
            isAirborne: !bk.grounded,
            shiftTimer: bk.shiftTimer,
            shiftDir: bk.shiftDir,
            braking: bk.braking,
          });
        } else if (vid === 'car-marcus' || vid === 'car-kane') {
          const mc = vid === 'car-kane' ? lab.kaneSuv : lab.fleet.marcusCar;
          this.audio.updateLabVehicle({
            active: true,
            profile: vid === 'car-kane' ? 'warhawk' : 'car',
            cameraMode: lab.cameraMode,
            rpm: 920 + (mc.speedAbs / 44) * (vid === 'car-kane' ? 5400 : 6800),
            maxRpm: vid === 'car-kane' ? 6600 : 8000,
            throttle: inp.throttle,
            speedAbs: mc.speedAbs,
            lateralSpeed: 0,
            slipRatio: mc.braking ? 0.4 : 0.05,
            boostBar: 0,
            induction: 'na',
            surface: sampleFacilityTerrain(mc.x, mc.z).surface,
            inWater: sampleFacilityTerrain(mc.x, mc.z).inWater,
            isAirborne: false,
            shiftTimer: 0,
            shiftDir: 0,
            braking: mc.braking,
          });
        } else {
          this.audio.update(this.vehicle, false);
        }
      } else {
        this.audio.setVehicleProfile('car');
        this.audio.setCameraBlend(this.cameraMode === CameraMode.Cockpit ? 'cockpit' : 'chase');
        this.audio.update(this.vehicle, true);
      }
    } else {
      this.accumulator = 0;
      copyVehicleState(this.vehicle, this.renderVehicle);
      this.audio.update(this.vehicle, false);
    }

    // Update vehicle rig using strictly interpolated renderVehicle
    this.vehicleRig.update(this.renderVehicle);

    if (this.gameState === GameState.Garage && this.garageStage) {
      this.garageStage.updateCamera(this.camera, dt);
    } else if (this.mode === GameMode.RealityLab && this.realityLab && this.gameState !== GameState.Title) {
      this.realityLab.updateCamera(this.camera, dt, this.renderVehicle, this.settings.cameraDistance);
      if (this.rain && this.rain.mesh.visible) {
        const labSpd =
          this.realityLab.activeVehicleId === 'warhawk'
            ? this.realityLab.warhawk.speedAbs
            : this.realityLab.activeVehicleId === 'bike-cam'
              ? this.realityLab.fleet.camBike.speedAbs
              : this.renderVehicle.speedAbs;
        this.rain.update(this.camera.position, dt, labSpd);
      }
    } else {
      if (this.moonLight && this.moonLight.visible && this.moonLight.castShadow) {
        this.moonLight.position
          .copy(this.environment.moonDirection)
          .multiplyScalar(110)
          .add(this.vehicleRig.root.position);
        this.moonLight.target.position.copy(this.vehicleRig.root.position);
        this.moonLight.target.updateMatrixWorld();
      }

      const activeProfile = GRAPHICS_PROFILES[this.settings.graphicsPreset];
      if (this.environment.group.visible) {
        this.environment.updateGantryLights(
          this.lap.countdown,
          this.lap.raceStarted,
          this.mode === GameMode.TimeTrial,
        );
        this.environment.update(this.camera, this.renderVehicle, dt, this.elapsedTime, activeProfile);
      }

      this.cameraRig.update(
        dt,
        this.gameState,
        this.cameraMode,
        this.renderVehicle,
        this.vehicleRig,
        this.settings,
        cineState,
      );

      if (this.rain && this.rain.mesh.visible) {
        this.rain.update(this.camera.position, dt, this.renderVehicle.speedAbs);
      }
    }

    const useLabComposer =
      this.mode === GameMode.RealityLab &&
      this.realityLab !== null &&
      (this.realityLab.lightingPreset === 'night' ||
        this.realityLab.lightingPreset === 'rain' ||
        this.realityLab.lightingPreset === 'sunset');
    if (this.pipeline && (this.environment.group.visible || useLabComposer) && !this.isSoftwareGl) {
      this.pipeline.render(this.scene, this.camera, this.elapsedTime);
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Throttle HUD React updates to ~12 Hz so UI never steals frame budget
    if (now - this.lastSnapshotTime >= 80) {
      this.lastSnapshotTime = now;
      this.emitSnapshot(false);
    }

    this.scheduleNextFrame(this.isSoftwareGl);
  };

  private emitSnapshot(force: boolean): void {
    if (force) this.lastSnapshotTime = performance.now();
    const speedKmh = Math.round(this.vehicle.speedAbs * 3.6);
    const gearLabel =
      this.vehicle.gear === -1
        ? 'R'
        : this.vehicle.gear === 0
          ? 'N'
          : String(this.vehicle.gear);
    const driftRad =
      this.vehicle.speedAbs > 3.5
        ? Math.atan2(Math.abs(this.vehicle.lateralSpeed), Math.max(1, Math.abs(this.vehicle.speed)))
        : 0;
    const cine = this.cinematic.getState();

    this.callbacks.onSnapshot({
      gameState: this.gameState,
      mode: this.mode,
      cameraMode: this.cameraMode,
      speedKmh,
      gearLabel,
      rpmRatio: Math.max(0, Math.min(1, (this.vehicle.rpm - 900) / 7200)),
      boostBar: this.vehicle.boostBar,
      maxBoostBar: INDUCTION_SPECS[this.vehicleConfig.induction].maxBoostBar,
      induction: this.vehicleConfig.induction,
      surface: this.vehicle.surface,
      zone: this.vehicle.zone,
      isDrifting: this.vehicle.isDrifting,
      driftAngleDeg: Math.round((driftRad * 180) / Math.PI),
      wrongWay: this.mode === GameMode.TimeTrial ? this.lap.wrongWay : false,
      countdown: this.mode === GameMode.TimeTrial ? this.lap.countdown : 0,
      currentLap: this.lap.currentLap,
      totalLaps: this.lap.totalLaps,
      lapTimer: this.lap.lapTimer,
      totalTime: this.lap.totalTime,
      bestLap: this.lap.bestLap,
      lastLapTime: this.lap.lastLapTime,
      lapTimes: [...this.lap.lapTimes],
      isNewBest: this.lap.isNewBest,
      checkpointsPassed: this.lap.checkpointsPassed,
      totalCheckpoints: TRACK.checkpoints.length - 1,
      lastCheckpointFlash: this.lap.lastCheckpointFlash,
      lastLapFlash: this.lap.lastLapFlash,
      carX: this.vehicle.x,
      carZ: this.vehicle.z,
      carHeading: this.vehicle.heading,
      shift:
        this.mode === GameMode.Shift && this.shiftWorld
          ? this.shiftWorld.getSnapshot(this.vehicle.x)
          : null,
      stunt:
        this.mode === GameMode.Stunt && this.stuntWorld
          ? this.stuntWorld.getSnapshot()
          : null,
      cinematic: cine.active
        ? {
            active: true,
            label: cine.label,
            phaseText: cine.phaseText,
            progress: cine.progress,
            skippable: cine.skippable,
          }
        : null,
      perf:
        this.settings.showPerfOverlay && this.renderer
          ? this.perfGovernor.getStats(
              this.renderer.info.render.calls,
              this.renderer.info.render.triangles,
            )
          : null,
      realityLab:
        this.mode === GameMode.RealityLab && this.realityLab
          ? this.realityLab.getSnapshot(this.vehicle)
          : null,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.cancelFrame();
    if (this.resizeTimerId !== null) {
      window.clearTimeout(this.resizeTimerId);
      this.resizeTimerId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.input.detach();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationResize);
    document.removeEventListener('fullscreenchange', this.handleOrientationResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityPause);
    this.audio.dispose();
    this.pipeline?.dispose();
    this.rain?.dispose();
    this.vehicleRig?.dispose();
    this.environment?.dispose();
    this.shiftWorld?.dispose();
    this.stuntWorld?.dispose();
    this.realityLab?.dispose();
    this.garageStage?.dispose();
    this.textures?.dispose();
    this.envTex?.dispose();
    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.domElement.removeEventListener('pointerdown', this.handleGaragePointerDown);
      this.renderer.domElement.removeEventListener('pointermove', this.handleGaragePointerMove);
      this.renderer.domElement.removeEventListener('pointerup', this.handleGaragePointerUp);
      this.renderer.domElement.removeEventListener('pointercancel', this.handleGaragePointerUp);
      this.renderer.domElement.removeEventListener('wheel', this.handleGarageWheel);
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}

export { SHIFT_TOTAL_LENGTH };

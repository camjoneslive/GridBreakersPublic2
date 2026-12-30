import * as THREE from 'three';
import { VehicleAudio } from './audio';
import { CameraRig } from './cameraRig';
import { CinematicPipeline, createCinematicPipeline } from './cinematicPipeline';
import { createEnvironment, EnvironmentRig } from './environment';
import { InputController } from './input';
import {
  createLapState,
  createVehicleState,
  stepLapLogic,
  stepVehiclePhysics,
} from './physics';
import { createRainSystem, RainSystem } from './rainSystem';
import { createNightCityEnvironmentMap } from './reflectionSystem';
import {
  GRAPHICS_PROFILES,
  loadBestLap,
  saveBestLap,
  saveSettings,
} from './settings';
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
  TouchControlName,
  VehicleState,
} from './types';
import { createVehicleRig, VehicleRig } from './vehicleVisuals';

export interface EngineCallbacks {
  onSnapshot: (snap: HudSnapshot) => void;
  onWebGLFailed: () => void;
}

const FIXED_DT = 1 / 60;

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
  private moonLight: THREE.DirectionalLight | null = null;
  private envTex: THREE.Texture | null = null;
  private textures: ProceduralTextureSet | null = null;
  private environment: EnvironmentRig | null = null;
  private rain: RainSystem | null = null;
  private pipeline: CinematicPipeline | null = null;
  private vehicleRig: VehicleRig | null = null;
  private cameraRig: CameraRig | null = null;
  private audio = new VehicleAudio();
  private input: InputController;

  private gameState: GameState = GameState.Title;
  private mode: GameMode = GameMode.TimeTrial;
  private cameraMode: CameraMode = CameraMode.Chase;
  private settings: GameSettings;
  private vehicle: VehicleState = createVehicleState();
  private lap: LapState;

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
    this.settings = { ...initialSettings };
    this.mode = initialMode;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.lap = createLapState(initialMode, loadBestLap(), 3);
    this.audio.setMuted(initialSettings.muted);

    this.input = new InputController(
      {
        onToggleCamera: () => this.toggleCamera(),
        onTogglePause: () => {
          if (this.gameState === GameState.Playing) this.setGameState(GameState.Paused);
          else if (this.gameState === GameState.Paused) this.setGameState(GameState.Playing);
        },
        onRestart: () => {
          if (this.gameState === GameState.Playing || this.gameState === GameState.Paused || this.gameState === GameState.Finished) {
            this.restartRun();
          }
        },
        onToggleMute: () => this.updateSettings({ muted: !this.settings.muted }),
        onStartFromTitle: () => this.startGame(this.mode),
        onFirstInteraction: () => this.audio.unlock(),
      },
      () => this.gameState === GameState.Title,
    );

    this.input.setSteeringStyle(initialSettings.steeringStyle);
    this.input.setSteeringDeadZone(initialSettings.steeringDeadZone);

    if (autostart) {
      this.gameState = GameState.Playing;
    }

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
    const pr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap);
    renderer.setPixelRatio(pr);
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

    this.container.innerHTML = '';
    this.container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1426);
    // Layered midnight urban haze: clear near the road, atmospheric fade into the skyline
    scene.fog = new THREE.FogExp2(0x0e182e, 0.0029);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(56, w / h, 0.12, profile.drawDistance);
    this.camera = camera;

    // Layer A: Procedural Nighttime Urban PMREM Reflection Map
    this.envTex = createNightCityEnvironmentMap(renderer);
    scene.environment = this.envTex;

    // Procedural PBR textures (wet asphalt, puddles, facades, neon signs, crosswalks)
    const textures = createProceduralTextures(
      renderer.capabilities.getMaxAnisotropy(),
      this.settings.graphicsPreset === GraphicsPreset.Performance,
    );
    this.textures = textures;

    // Nightfall Urban District Environment
    const env = createEnvironment(textures, profile);
    this.environment = env;
    scene.add(env.group);

    // Pooled Camera-Relative Rain Streaks
    const rain = createRainSystem(profile.rainCount);
    this.rain = rain;
    scene.add(rain.mesh);

    // Cinematic Nighttime Lighting Rig (cool moonlight key + midnight hemi + subtle warm/cyan fill)
    const hemi = new THREE.HemisphereLight(0x3a6499, 0x161c28, 0.78);
    hemi.position.set(0, 120, 0);
    scene.add(hemi);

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

    // Subtle warm city horizon bounce fill for vehicle silhouette separation
    const rimLight = new THREE.DirectionalLight(0xffb57a, 0.42);
    rimLight.position.set(90, 28, 85);
    scene.add(rimLight);

    // Vehicle Hero Rig
    const rig = createVehicleRig(textures, this.isSoftwareGl);
    this.vehicleRig = rig;
    scene.add(rig.root);
    rig.update(this.vehicle);

    // Camera Rig
    const camRig = new CameraRig(camera);
    this.cameraRig = camRig;
    if (this.gameState === GameState.Playing) {
      camRig.snapToVehicle(this.vehicle, this.settings.cameraDistance);
    } else {
      camRig.update(0.016, this.gameState, this.cameraMode, this.vehicle, rig, this.settings);
    }

    // Controlled Cinematic Post-Processing Pipeline (skipped cleanly on Software WebGL / Performance)
    this.pipeline = createCinematicPipeline(
      renderer,
      scene,
      camera,
      this.isSoftwareGl,
      profile,
    );

    // Pre-warm shaders on GPU devices
    if (!this.isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    this.input.attach();
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationResize);
    document.addEventListener('fullscreenchange', this.handleOrientationResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
    this.emitSnapshot(true);

    this.lastTime = performance.now();
    this.scheduleNextFrame(false);
  }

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
    // Mobile browsers often settle visualViewport/innerHeight a beat after rotation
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

  private syncBodyState(): void {
    document.body.dataset.state =
      this.gameState === GameState.Finished ? 'gameover' : this.gameState;
  }

  public startGame(mode: GameMode): void {
    this.audio.unlock();
    this.mode = mode;
    this.vehicle = createVehicleState(TRACK);
    this.lap = createLapState(mode, loadBestLap(), 3);
    this.environment?.resetParticles();
    this.vehicleRig?.update(this.vehicle);
    this.cameraRig?.snapToVehicle(this.vehicle, this.settings.cameraDistance);
    this.input.clearAll();
    this.setGameState(GameState.Playing);
    this.emitSnapshot(true);
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
    if (this.gameState !== GameState.Title) {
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
      this.audio.silenceLoops();
    }
    this.emitSnapshot(true);
  }

  public toggleCamera(): void {
    this.cameraMode =
      this.cameraMode === CameraMode.Chase ? CameraMode.Cockpit : CameraMode.Chase;
    this.emitSnapshot(true);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.emitSnapshot(true);
  }

  public setTouchInput(
    control: TouchControlName,
    active: boolean,
  ): void {
    this.input.setTouchControl(control, active);
  }

  public setTouchPointer(
    pointerId: number,
    control: TouchControlName,
    active: boolean,
  ): void {
    this.input.setTouchPointer(pointerId, control, active);
  }

  public setAnalogSteer(
    pointerId: number,
    rawValue: number,
    active: boolean,
  ): void {
    this.input.setAnalogSteer(pointerId, rawValue, active);
  }

  public clearTouchInputs(): void {
    this.input.clearTouch();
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

    if (this.renderer && this.camera && this.moonLight && this.environment && partial.graphicsPreset && partial.graphicsPreset !== prevPreset) {
      const profile = GRAPHICS_PROFILES[this.settings.graphicsPreset];
      const pr = this.isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap);
      this.renderer.setPixelRatio(pr);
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
    if (this.disposed || !this.renderer || !this.scene || !this.camera || !this.environment || !this.vehicleRig || !this.cameraRig) {
      return;
    }

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedTime += dt;

    if (this.gameState === GameState.Playing) {
      this.accumulator += dt;
      const inp = this.input.getInputState();
      while (this.accumulator >= FIXED_DT) {
        const holdLaunch = this.mode === GameMode.TimeTrial && this.lap.countdown > 0;
        stepVehiclePhysics(this.vehicle, inp, FIXED_DT, holdLaunch, TRACK);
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
        this.accumulator -= FIXED_DT;
      }
      this.audio.update(this.vehicle, true);
    } else {
      this.accumulator = 0;
      this.audio.update(this.vehicle, false);
    }

    // Keep directional moonlight shadow frustum centered around the car for crisp mobile shadows
    if (this.moonLight && this.moonLight.castShadow) {
      this.moonLight.position
        .copy(this.environment.moonDirection)
        .multiplyScalar(110)
        .add(this.vehicleRig.root.position);
      this.moonLight.target.position.copy(this.vehicleRig.root.position);
      this.moonLight.target.updateMatrixWorld();
    }

    const activeProfile = GRAPHICS_PROFILES[this.settings.graphicsPreset];
    this.vehicleRig.update(this.vehicle);
    this.environment.updateGantryLights(
      this.lap.countdown,
      this.lap.raceStarted,
      this.mode === GameMode.TimeTrial,
    );
    this.cameraRig.update(
      dt,
      this.gameState,
      this.cameraMode,
      this.vehicle,
      this.vehicleRig,
      this.settings,
    );
    this.environment.update(this.camera, this.vehicle, dt, this.elapsedTime, activeProfile);
    this.rain?.update(this.camera.position, dt, this.vehicle.speedAbs);

    if (this.pipeline) {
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

    this.callbacks.onSnapshot({
      gameState: this.gameState,
      mode: this.mode,
      cameraMode: this.cameraMode,
      speedKmh,
      gearLabel,
      rpmRatio: Math.max(0, Math.min(1, (this.vehicle.rpm - 900) / 7200)),
      surface: this.vehicle.surface,
      zone: this.vehicle.zone,
      isDrifting: this.vehicle.isDrifting,
      driftAngleDeg: Math.round((driftRad * 180) / Math.PI),
      wrongWay: this.lap.wrongWay,
      countdown: this.lap.countdown,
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
    this.audio.dispose();
    this.pipeline?.dispose();
    this.rain?.dispose();
    this.vehicleRig?.dispose();
    this.environment?.dispose();
    this.textures?.dispose();
    this.envTex?.dispose();
    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}

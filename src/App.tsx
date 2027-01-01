import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { GarageModal } from './components/GarageModal';
import { Hud } from './components/Hud';
import { PauseModal } from './components/PauseModal';
import { RealityLabHud } from './components/RealityLabHud';
import { ResultsModal } from './components/ResultsModal';
import { TitleScreen } from './components/TitleScreen';
import { DirtBikeTouchControls, TouchControls } from './components/TouchControls';
import {
  exitFullscreenSafe,
  isFullscreenActive,
  isFullscreenSupported,
  isPortraitViewport,
  launchLandscapeFullscreen,
  requestFullscreenSafe,
  tryLockLandscape,
} from './game/display';
import { GameEngine } from './game/engine';
import { GarageCameraPreset } from './game/garageViewer';
import { detectTouchDevice, loadBestLap, loadSettings } from './game/settings';
import {
  CameraMode,
  GameMode,
  GameSettings,
  GameState,
  HudSnapshot,
  SurfaceType,
  TouchControlsMode,
} from './game/types';
import { loadVehicleConfig, VehicleConfig } from './game/vehicleConfig';

function readInitialQueryParams(): { autostart: boolean; mode: GameMode } {
  if (typeof window === 'undefined') {
    return { autostart: false, mode: GameMode.TimeTrial };
  }
  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1';
  const modeParam = params.get('mode');
  const mode =
    modeParam === 'freedrive'
      ? GameMode.FreeDrive
      : modeParam === 'shift'
        ? GameMode.Shift
        : modeParam === 'stunt'
          ? GameMode.Stunt
          : modeParam === 'realitylab'
            ? GameMode.RealityLab
            : modeParam === 'timetrial'
              ? GameMode.TimeTrial
              : autostart
                ? GameMode.FreeDrive
                : GameMode.TimeTrial;
  return { autostart, mode };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [webglError, setWebglError] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [vehicleConfig, setVehicleConfig] = useState<VehicleConfig>(() => loadVehicleConfig());
  const [garagePreset, setGaragePreset] = useState<GarageCameraPreset>('hero');
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [rotateHint, setRotateHint] = useState<string | null>(null);
  const [rotateBannerDismissed, setRotateBannerDismissed] = useState(false);
  const [titleSettingsOpen, setTitleSettingsOpen] = useState(false);

  const initialQuery = useRef(readInitialQueryParams());

  const [snap, setSnap] = useState<HudSnapshot>(() => ({
    gameState: initialQuery.current.autostart ? GameState.Playing : GameState.Title,
    mode: initialQuery.current.mode,
    cameraMode: CameraMode.Chase,
    speedKmh: 0,
    gearLabel: '1',
    rpmRatio: 0,
    boostBar: 0,
    maxBoostBar: 0,
    induction: loadVehicleConfig().induction,
    surface: SurfaceType.Asphalt,
    zone: 'circuit',
    isDrifting: false,
    driftAngleDeg: 0,
    wrongWay: false,
    countdown: initialQuery.current.mode === GameMode.TimeTrial ? 3 : 0,
    currentLap: 1,
    totalLaps: 3,
    lapTimer: 0,
    totalTime: 0,
    bestLap: loadBestLap(),
    lastLapTime: null,
    lapTimes: [],
    isNewBest: false,
    checkpointsPassed: 0,
    totalCheckpoints: 3,
    lastCheckpointFlash: 0,
    lastLapFlash: 0,
    carX: -4,
    carZ: 0,
    carHeading: 0,
    shift: null,
    stunt: null,
    cinematic: null,
    perf: null,
    realityLab: null,
  }));

  useEffect(() => {
    setIsTouchDevice(detectTouchDevice());
    setFullscreenSupported(isFullscreenSupported());

    const syncViewportState = () => {
      const portrait = isPortraitViewport();
      setIsPortrait(portrait);
      setIsFullscreen(isFullscreenActive());
      if (!portrait) {
        setRotateHint(null);
        setRotateBannerDismissed(false);
      }
      engineRef.current?.forceResize();
    };

    syncViewportState();
    window.addEventListener('resize', syncViewportState);
    window.addEventListener('orientationchange', syncViewportState);
    document.addEventListener('fullscreenchange', syncViewportState);
    window.visualViewport?.addEventListener('resize', syncViewportState);

    return () => {
      window.removeEventListener('resize', syncViewportState);
      window.removeEventListener('orientationchange', syncViewportState);
      document.removeEventListener('fullscreenchange', syncViewportState);
      window.visualViewport?.removeEventListener('resize', syncViewportState);
    };
  }, []);

  useEffect(() => {
    if (!mountRef.current) return;

    const engine = new GameEngine(
      mountRef.current,
      loadSettings(),
      initialQuery.current.mode,
      initialQuery.current.autostart,
      {
        onSnapshot: (next) => setSnap(next),
        onWebGLFailed: () => setWebglError(true),
      },
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleUpdateSettings = useCallback((partial: Partial<GameSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
    engineRef.current?.updateSettings(partial);
  }, []);

  const handleUpdateVehicleConfig = useCallback((partial: Partial<VehicleConfig>) => {
    setVehicleConfig((prev) => {
      const next = { ...prev, ...partial };
      return next;
    });
    engineRef.current?.setVehicleConfig(partial);
  }, []);

  const handleOpenGarage = useCallback(() => {
    setTitleSettingsOpen(false);
    setGaragePreset('hero');
    engineRef.current?.openGarage();
  }, []);

  const handleSelectGaragePreset = useCallback((preset: GarageCameraPreset) => {
    setGaragePreset(preset === 'reset' ? 'hero' : preset);
    engineRef.current?.setGaragePreset(preset);
  }, []);

  const handleStartMode = useCallback(
    async (targetMode: GameMode) => {
      if (launching) return;
      setTitleSettingsOpen(false);
      const shouldTryLandscape = isTouchDevice || isPortraitViewport();
      if (!shouldTryLandscape) {
        engineRef.current?.startGame(targetMode);
        return;
      }
      setLaunching(true);
      try {
        const result = await launchLandscapeFullscreen(true);
        setIsFullscreen(result.fullscreenEntered || isFullscreenActive());
        engineRef.current?.forceResize();
        if (result.needsManualRotate) {
          setRotateHint('ROTATE YOUR DEVICE TO LANDSCAPE');
          setRotateBannerDismissed(false);
        } else {
          setRotateHint(null);
        }
      } finally {
        setLaunching(false);
        engineRef.current?.startGame(targetMode);
      }
    },
    [isTouchDevice, launching],
  );

  const handleToggleFullscreen = useCallback(async () => {
    if (isFullscreenActive()) {
      await exitFullscreenSafe();
      setIsFullscreen(false);
    } else {
      const entered = await requestFullscreenSafe();
      if (entered) await tryLockLandscape();
      setIsFullscreen(isFullscreenActive());
    }
    engineRef.current?.forceResize();
  }, []);

  const handleReturnTitle = useCallback(() => {
    setTitleSettingsOpen(false);
    engineRef.current?.clearTouchInputs();
    engineRef.current?.setGameState(GameState.Title);
  }, []);

  const handleClearTouch = useCallback(() => {
    engineRef.current?.clearTouchInputs();
  }, []);

  const handleLabVirtualMove = useCallback(
    (fwd: number, right: number, sprint: boolean) => {
      engineRef.current?.labSetVirtualMove(fwd, right, sprint);
    },
    [],
  );

  const handleLabVirtualJump = useCallback((active: boolean) => {
    engineRef.current?.labSetVirtualJump(active);
  }, []);

  const handleLabLook = useCallback((deltaX: number, deltaY: number) => {
    engineRef.current?.labLookCamera(deltaX, deltaY);
  }, []);

  const handlePointerControl = useCallback(
    (
      pointerId: number,
      control: 'left' | 'right' | 'throttle' | 'brake' | 'handbrake',
      active: boolean,
    ) => {
      engineRef.current?.setTouchPointer(pointerId, control, active);
    },
    [],
  );

  const handleAnalogSteer = useCallback(
    (pointerId: number, rawValue: number, active: boolean) => {
      engineRef.current?.setAnalogSteer(pointerId, rawValue, active);
    },
    [],
  );

  const handleAnalogPedal = useCallback(
    (pointerId: number, rawValue: number, active: boolean) => {
      engineRef.current?.setAnalogPedal(pointerId, rawValue, active);
    },
    [],
  );

  const handleAnalogLean = useCallback(
    (pointerId: number, rawValue: number, active: boolean) => {
      engineRef.current?.setAnalogLean(pointerId, rawValue, active);
    },
    [],
  );

  const handleLabToggleWeapon = useCallback(() => {
    engineRef.current?.labToggleWeapon();
  }, []);

  const handleLabSetAim = useCallback((active: boolean) => {
    engineRef.current?.labSetWeaponAim(active);
  }, []);

  const handleLabSetFire = useCallback((active: boolean) => {
    engineRef.current?.labSetWeaponFire(active);
  }, []);

  const handleLabReload = useCallback(() => {
    engineRef.current?.labReloadWeapon();
  }, []);

  const isTouchOrPortrait = isTouchDevice || isPortrait;

  const showTouchControls =
    snap.gameState === GameState.Playing &&
    (settings.touchControls === TouchControlsMode.On ||
      (settings.touchControls === TouchControlsMode.Auto && isTouchDevice));

  const showRotateBanner =
    snap.gameState === GameState.Playing &&
    isPortrait &&
    (isTouchDevice || settings.touchControls === TouchControlsMode.On) &&
    !rotateBannerDismissed;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0c1218]">
      {/* Dedicated isolated WebGL canvas mount */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full"
        aria-hidden="true"
      />

      {webglError ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0c1218] p-6 text-center">
          <div className="max-w-sm rounded-xl border border-white/15 bg-[#121b26] p-6">
            <h1 className="font-display font-bold text-3xl text-white mb-2">
              GRIDBREAKER: VELOCITY
            </h1>
            <p className="text-sm text-slate-300">
              WebGL 3D rendering is unavailable in this browser. Enable hardware
              acceleration or try a modern mobile/desktop browser to play.
            </p>
          </div>
        </div>
      ) : (
        <>
          {snap.gameState === GameState.Title && (
            <>
              <TitleScreen
                selectedMode={snap.mode}
                bestLap={snap.bestLap}
                isTouchOrPortrait={isTouchOrPortrait}
                launching={launching}
                rotateHint={rotateHint}
                onSelectMode={(m) => engineRef.current?.setMode(m)}
                onStart={() => handleStartMode(snap.mode)}
                onStartMode={handleStartMode}
                onOpenGarage={handleOpenGarage}
                onOpenSettings={() => setTitleSettingsOpen(true)}
              />
              {titleSettingsOpen && (
                <PauseModal
                  isFromTitle
                  mode={snap.mode}
                  cameraMode={snap.cameraMode}
                  settings={settings}
                  fullscreenSupported={fullscreenSupported}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={handleToggleFullscreen}
                  onResume={() => setTitleSettingsOpen(false)}
                  onRestart={() => setTitleSettingsOpen(false)}
                  onChangeMode={(m) => engineRef.current?.setMode(m)}
                  onChangeCamera={(c) => engineRef.current?.setCameraMode(c)}
                  onUpdateSettings={handleUpdateSettings}
                  onOpenGarage={handleOpenGarage}
                  onReturnTitle={handleReturnTitle}
                />
              )}
            </>
          )}

          {snap.gameState === GameState.Garage && (
            <GarageModal
              config={vehicleConfig}
              activePreset={garagePreset}
              onSelectPreset={handleSelectGaragePreset}
              onUpdateConfig={handleUpdateVehicleConfig}
              onClose={() => engineRef.current?.closeGarage()}
              onDrive={handleStartMode}
            />
          )}

          {snap.gameState === GameState.Playing && (
            <>
              {snap.mode === GameMode.RealityLab && snap.realityLab ? (
                <RealityLabHud
                  snap={snap.realityLab}
                  showTouchControls={showTouchControls}
                  onInteract={() => engineRef.current?.labInteract()}
                  onToggleCamera={() => engineRef.current?.toggleCamera()}
                  onToggleCrouch={() => engineRef.current?.labTogglePosture('crouch')}
                  onToggleProne={() => engineRef.current?.labTogglePosture('prone')}
                  onTogglePause={() => engineRef.current?.labTogglePause()}
                  onSetSpeed={(scale) => engineRef.current?.labSetSpeed(scale)}
                  onToggleReplay={() => engineRef.current?.labToggleReplay()}
                  onSetReplayCamera={(cam) => engineRef.current?.labSetReplayCamera(cam)}
                  onToggleDiagnostics={() => engineRef.current?.labToggleDiagnostics()}
                  onResetLab={() => engineRef.current?.labReset()}
                  onResetWalls={() => engineRef.current?.labResetWalls()}
                  onResetVehicles={() => engineRef.current?.labResetVehicles()}
                  onResetNpcs={() => engineRef.current?.labResetNpcs()}
                  onResetProps={() => engineRef.current?.labResetProps()}
                  onResetWarhawk={() => engineRef.current?.labResetWarhawk()}
                  onSetLightingPreset={(p) => engineRef.current?.labSetLightingPreset(p)}
                  onSetTuning={(t) => engineRef.current?.labSetTuning(t)}
                  onResetTuning={() => engineRef.current?.labResetTuning()}
                  onToggleTelemetry={() => engineRef.current?.labToggleTelemetry()}
                  onToggleWarhawkGunner={() => engineRef.current?.labToggleWarhawkGunner()}
                  onSetTurretFire={(a) => engineRef.current?.labSetTurretFire(a)}
                  onReloadTurret={() => engineRef.current?.labReloadTurret()}
                  onToggleElenaCommand={() => engineRef.current?.labToggleElenaCommand()}
                  onToggleBikeManualMode={() => engineRef.current?.labToggleBikeManualMode()}
                  onRagdollTest={() => engineRef.current?.labTriggerRagdollTest()}
                  onPauseMenu={() => {
                    engineRef.current?.clearTouchInputs();
                    engineRef.current?.setGameState(GameState.Paused);
                  }}
                  onVirtualMove={handleLabVirtualMove}
                  onVirtualJump={handleLabVirtualJump}
                  onLook={handleLabLook}
                  onToggleWeapon={handleLabToggleWeapon}
                  onSetAim={handleLabSetAim}
                  onSetFire={handleLabSetFire}
                  onReload={handleLabReload}
                  onStartInspection={(id) => engineRef.current?.labStartInspection(id)}
                  onStopInspection={() => engineRef.current?.labStopInspection()}
                  onSetInspectionPose={(pose) => engineRef.current?.labSetInspectionPose(pose)}
                  onTriggerTransformShowcase={() => engineRef.current?.labTriggerTransformShowcase()}
                  onStopTransformShowcase={() => engineRef.current?.labStopTransformShowcase()}
                  onJumpToStation={(st) => engineRef.current?.labJumpToStation(st)}
                  touchSettings={settings}
                />
              ) : (
                <Hud
                  snap={snap}
                  muted={settings.muted}
                  showTouchControls={showTouchControls}
                  fullscreenSupported={fullscreenSupported}
                  isFullscreen={isFullscreen}
                  onToggleCamera={() => engineRef.current?.toggleCamera()}
                  onToggleMute={() => handleUpdateSettings({ muted: !settings.muted })}
                  onToggleFullscreen={handleToggleFullscreen}
                  onRestart={() => engineRef.current?.restartRun()}
                  onPause={() => {
                    engineRef.current?.clearTouchInputs();
                    engineRef.current?.setGameState(GameState.Paused);
                  }}
                  onSkipCinematic={() => engineRef.current?.skipCinematic()}
                />
              )}

              {showRotateBanner && (
                <div
                  className="fixed inset-x-3 top-28 z-25 flex items-center justify-between gap-3 rounded-lg border border-amber-300/50 bg-[#1a1409]/92 px-3.5 py-2.5 text-amber-100 shadow-lg"
                  role="status"
                >
                  <div className="flex items-center gap-2.5 text-xs font-semibold tracking-wide">
                    <RotateCw className="w-4 h-4 shrink-0 text-amber-300" />
                    <span>ROTATE YOUR DEVICE TO LANDSCAPE</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRotateBannerDismissed(true)}
                    className="px-2.5 py-1 rounded bg-white/12 hover:bg-white/20 text-[11px] font-semibold text-white shrink-0 cursor-pointer"
                  >
                    Continue
                  </button>
                </div>
              )}

              {showTouchControls &&
                snap.mode === GameMode.RealityLab &&
                snap.realityLab?.controllingVehicleKind === 'dirtbike' && (
                  <DirtBikeTouchControls
                    steeringStyle={settings.steeringStyle}
                    buttonSize={settings.touchButtonSize}
                    buttonOpacity={settings.touchButtonOpacity}
                    onAnalogSteer={handleAnalogSteer}
                    onAnalogPedal={handleAnalogPedal}
                    onAnalogLean={handleAnalogLean}
                    onRiderWeight={(v) => engineRef.current?.labSetBikeRiderWeight(v)}
                    onBikeShift={(dir) => engineRef.current?.labShiftBikeGear(dir)}
                    onPointerControl={handlePointerControl}
                    onClearAll={handleClearTouch}
                  />
                )}

              {showTouchControls &&
                (snap.mode !== GameMode.RealityLab ||
                  snap.realityLab?.controllingVehicleKind === 'vx01' ||
                  snap.realityLab?.controllingVehicleKind === 'suv' ||
                  (snap.realityLab?.controllingVehicleKind === 'warhawk' && !snap.realityLab?.warhawk.inGunnerSeat)) && (
                  <TouchControls
                    steeringStyle={settings.steeringStyle}
                    buttonSize={settings.touchButtonSize}
                    buttonOpacity={settings.touchButtonOpacity}
                    onAnalogSteer={handleAnalogSteer}
                    onAnalogPedal={handleAnalogPedal}
                    onPointerControl={handlePointerControl}
                    onClearAll={handleClearTouch}
                  />
                )}
            </>
          )}

          {snap.gameState === GameState.Paused && (
            <PauseModal
              mode={snap.mode}
              cameraMode={snap.cameraMode}
              settings={settings}
              fullscreenSupported={fullscreenSupported}
              isFullscreen={isFullscreen}
              onToggleFullscreen={handleToggleFullscreen}
              onResume={() => engineRef.current?.setGameState(GameState.Playing)}
              onRestart={() => engineRef.current?.restartRun()}
              onChangeMode={(m) => engineRef.current?.setMode(m)}
              onChangeCamera={(c) => engineRef.current?.setCameraMode(c)}
              onUpdateSettings={handleUpdateSettings}
              onOpenGarage={handleOpenGarage}
              onReturnTitle={handleReturnTitle}
            />
          )}

          {snap.gameState === GameState.Finished && (
            <ResultsModal
              snap={snap}
              onRaceAgain={() => engineRef.current?.startGame(GameMode.TimeTrial)}
              onFreeDrive={() => engineRef.current?.startGame(GameMode.FreeDrive)}
              onReturnTitle={handleReturnTitle}
            />
          )}
        </>
      )}
    </main>
  );
}

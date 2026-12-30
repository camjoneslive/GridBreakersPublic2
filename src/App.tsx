import { useEffect, useRef, useState } from 'react';
import { Hud } from './components/Hud';
import { PauseModal } from './components/PauseModal';
import { ResultsModal } from './components/ResultsModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { GameEngine } from './game/engine';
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
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  const initialQuery = useRef(readInitialQueryParams());

  const [snap, setSnap] = useState<HudSnapshot>(() => ({
    gameState: initialQuery.current.autostart ? GameState.Playing : GameState.Title,
    mode: initialQuery.current.mode,
    cameraMode: CameraMode.Chase,
    speedKmh: 0,
    gearLabel: '1',
    rpmRatio: 0,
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
  }));

  useEffect(() => {
    setIsTouchDevice(detectTouchDevice());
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

  const handleUpdateSettings = (partial: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      return next;
    });
    engineRef.current?.updateSettings(partial);
  };

  const showTouchControls =
    snap.gameState === GameState.Playing &&
    (settings.touchControls === TouchControlsMode.On ||
      (settings.touchControls === TouchControlsMode.Auto && isTouchDevice));

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0c1218]">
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
            <TitleScreen
              selectedMode={snap.mode}
              bestLap={snap.bestLap}
              onSelectMode={(m) => engineRef.current?.setMode(m)}
              onStart={() => engineRef.current?.startGame(snap.mode)}
            />
          )}

          {snap.gameState === GameState.Playing && (
            <>
              <Hud
                snap={snap}
                muted={settings.muted}
                showTouchControls={showTouchControls}
                onToggleCamera={() => engineRef.current?.toggleCamera()}
                onToggleMute={() => handleUpdateSettings({ muted: !settings.muted })}
                onRestart={() => engineRef.current?.restartRun()}
                onPause={() => engineRef.current?.setGameState(GameState.Paused)}
              />
              {showTouchControls && (
                <TouchControls
                  onControl={(c, active) =>
                    engineRef.current?.setTouchInput(c, active)
                  }
                />
              )}
            </>
          )}

          {snap.gameState === GameState.Paused && (
            <PauseModal
              mode={snap.mode}
              cameraMode={snap.cameraMode}
              settings={settings}
              onResume={() => engineRef.current?.setGameState(GameState.Playing)}
              onRestart={() => engineRef.current?.restartRun()}
              onChangeMode={(m) => engineRef.current?.setMode(m)}
              onChangeCamera={(c) => engineRef.current?.setCameraMode(c)}
              onUpdateSettings={handleUpdateSettings}
              onReturnTitle={() => engineRef.current?.setGameState(GameState.Title)}
            />
          )}

          {snap.gameState === GameState.Finished && (
            <ResultsModal
              snap={snap}
              onRaceAgain={() => engineRef.current?.startGame(GameMode.TimeTrial)}
              onFreeDrive={() => engineRef.current?.startGame(GameMode.FreeDrive)}
              onReturnTitle={() => engineRef.current?.setGameState(GameState.Title)}
            />
          )}
        </>
      )}
    </main>
  );
}

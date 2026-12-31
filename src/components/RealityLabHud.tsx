import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  ChevronDown,
  ChevronUp,
  Crosshair,
  FlaskConical,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SlidersHorizontal,
} from 'lucide-react';
import { ReplayCameraAngle } from '../game/realityLab/experimentCore';
import { RealityLabSnapshot } from '../game/realityLab/realityLabWorld';
import { GameSettings } from '../game/types';

interface RealityLabHudProps {
  snap: RealityLabSnapshot;
  showTouchControls: boolean;
  onInteract: () => void;
  onToggleCamera: () => void;
  onToggleCrouch: () => void;
  onToggleProne: () => void;
  onTogglePause: () => void;
  onSetSpeed: (scale: number) => void;
  onToggleReplay: () => void;
  onSetReplayCamera: (cam: ReplayCameraAngle) => void;
  onToggleDiagnostics: () => void;
  onResetLab: () => void;
  onResetWalls: () => void;
  onResetVehicles: () => void;
  onResetNpcs: () => void;
  onResetProps: () => void;
  onToggleElenaCommand: () => void;
  onRagdollTest: () => void;
  onPauseMenu: () => void;
  onVirtualMove: (fwd: number, right: number, sprint: boolean) => void;
  onVirtualJump: (active: boolean) => void;
  onLook: (deltaX: number, deltaY: number) => void;
  onToggleWeapon: () => void;
  onSetAim: (active: boolean) => void;
  onSetFire: (active: boolean) => void;
  onReload: () => void;
  touchSettings: Pick<
    GameSettings,
    | 'touchButtonOpacity'
    | 'touchButtonSize'
    | 'touchJoystickOffset'
    | 'touchJoystickSize'
  >;
}

const SPEEDS = [0.25, 0.5, 1, 2];
const REPLAY_CAMS: Array<[ReplayCameraAngle, string]> = [
  ['follow', 'Follow'],
  ['firstperson', '1st Person'],
  ['side', 'Side'],
  ['front', 'Front'],
  ['overhead', 'Overhead'],
  ['free', 'Free'],
];

interface HoldActionProps {
  label: string;
  size: number;
  opacity: number;
  bgRgb?: string;
  className?: string;
  onChange: (active: boolean) => void;
  children: React.ReactNode;
}

const HoldAction: React.FC<HoldActionProps> = ({
  label,
  size,
  opacity,
  bgRgb = '11, 18, 24',
  className = '',
  onChange,
  children,
}) => {
  const heldPointers = useRef(new Set<number>());
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const syncActiveVisual = () => {
    if (buttonRef.current) {
      buttonRef.current.dataset.active = String(heldPointers.current.size > 0);
    }
  };

  const clearHeld = useCallback(() => {
    if (heldPointers.current.size === 0) return;
    heldPointers.current.clear();
    syncActiveVisual();
    onChangeRef.current(false);
  }, []);

  useEffect(() => {
    window.addEventListener('blur', clearHeld);
    const onVisibilityChange = () => {
      if (document.hidden) clearHeld();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearHeld();
    };
  }, [clearHeld]);

  const handleDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (heldPointers.current.has(event.pointerId)) return;
    const wasReleased = heldPointers.current.size === 0;
    heldPointers.current.add(event.pointerId);
    syncActiveVisual();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Some embedded browsers do not support pointer capture.
    }
    if (wasReleased) onChangeRef.current(true);
  };

  const handleUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!heldPointers.current.delete(event.pointerId)) return;
    syncActiveVisual();
    if (heldPointers.current.size === 0) onChangeRef.current(false);
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      tabIndex={-1}
      aria-label={label}
      data-active="false"
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onLostPointerCapture={handleUp}
      onContextMenu={(event) => event.preventDefault()}
      className={`lab-action-btn pointer-events-auto flex shrink-0 select-none flex-col items-center justify-center rounded-2xl border border-white/30 bg-[#0b1218]/80 text-white shadow-lg shadow-black/40 ${className}`}
      style={{
        width: size,
        height: size,
        backgroundColor: `rgba(${bgRgb}, ${opacity})`,
      }}
    >
      {children}
    </button>
  );
};

export const RealityLabHud: React.FC<RealityLabHudProps> = ({
  snap,
  showTouchControls,
  onInteract,
  onToggleCamera,
  onToggleCrouch,
  onToggleProne,
  onTogglePause,
  onSetSpeed,
  onToggleReplay,
  onSetReplayCamera,
  onToggleDiagnostics,
  onResetLab,
  onResetWalls,
  onResetVehicles,
  onResetNpcs,
  onResetProps,
  onToggleElenaCommand,
  onRagdollTest,
  onPauseMenu,
  onVirtualMove,
  onVirtualJump,
  onLook,
  onToggleWeapon,
  onSetAim,
  onSetFire,
  onReload,
  touchSettings,
}) => {
  const [labDrawerOpen, setLabDrawerOpen] = useState(false);
  const joystickRef = useRef<HTMLDivElement | null>(null);
  const joystickPuckRef = useRef<HTMLDivElement | null>(null);
  const joystickPointerRef = useRef<number | null>(null);
  const joystickOriginRef = useRef({ x: 0, y: 0 });
  const movementRef = useRef({ fwd: 0, right: 0, sprint: false });
  const onVirtualMoveRef = useRef(onVirtualMove);
  onVirtualMoveRef.current = onVirtualMove;
  const onVirtualJumpRef = useRef(onVirtualJump);
  onVirtualJumpRef.current = onVirtualJump;
  const lookPointersRef = useRef(new Map<number, { x: number; y: number }>());
  const onLookRef = useRef(onLook);
  onLookRef.current = onLook;

  const syncMovement = useCallback(() => {
    const move = movementRef.current;
    onVirtualMoveRef.current(move.fwd, move.right, move.sprint);
  }, []);

  const resetJoystick = useCallback(() => {
    joystickPointerRef.current = null;
    movementRef.current.fwd = 0;
    movementRef.current.right = 0;
    if (joystickPuckRef.current) {
      joystickPuckRef.current.style.transform = 'translate3d(-50%, -50%, 0)';
    }
    if (joystickRef.current) joystickRef.current.dataset.active = 'false';
    syncMovement();
  }, [syncMovement]);

  const onSetAimRef = useRef(onSetAim);
  onSetAimRef.current = onSetAim;
  const onSetFireRef = useRef(onSetFire);
  onSetFireRef.current = onSetFire;

  const isCrouching = snap.posture === 'crouch' || snap.posture === 'kneel';
  const isProne = snap.posture === 'prone' || snap.posture === 'crawl';

  useEffect(() => {
    const resetPointers = () => {
      resetJoystick();
      lookPointersRef.current.clear();
      movementRef.current.sprint = false;
      syncMovement();
      onVirtualJumpRef.current(false);
      onSetAimRef.current(false);
      onSetFireRef.current(false);
    };
    const onVisibilityChange = () => {
      if (document.hidden) resetPointers();
    };
    window.addEventListener('blur', resetPointers);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', resetPointers);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resetPointers();
    };
  }, [resetJoystick, syncMovement]);

  // Clear stuck virtual movement/look/action inputs on drawer toggle or vehicle enter/exit
  useEffect(() => {
    resetJoystick();
    movementRef.current.sprint = false;
    syncMovement();
    lookPointersRef.current.clear();
    onVirtualJumpRef.current(false);
    onSetAimRef.current(false);
    onSetFireRef.current(false);
  }, [labDrawerOpen, snap.controllingVehicleKind, resetJoystick, syncMovement]);

  useEffect(() => {
    if (!snap.weaponEquipped) {
      onSetAimRef.current(false);
      onSetFireRef.current(false);
    }
  }, [snap.weaponEquipped]);

  const updateJoystick = (clientX: number, clientY: number) => {
    const base = joystickRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const maxRadius = rect.width * 0.34;
    let dx = clientX - joystickOriginRef.current.x;
    let dy = clientY - joystickOriginRef.current.y;
    const distance = Math.hypot(dx, dy);
    if (distance > maxRadius) {
      const ratio = maxRadius / distance;
      dx *= ratio;
      dy *= ratio;
    }
    const magnitude = Math.hypot(dx, dy) / maxRadius;
    const deadZone = 0.08;
    const inputMagnitude = magnitude <= deadZone
      ? 0
      : (magnitude - deadZone) / (1 - deadZone);
    const normalized = magnitude > 0 ? inputMagnitude / magnitude : 0;
    movementRef.current.right = (dx / maxRadius) * normalized;
    movementRef.current.fwd = (-dy / maxRadius) * normalized;
    if (joystickPuckRef.current) {
      joystickPuckRef.current.style.transform =
        `translate3d(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px), 0)`;
    }
    syncMovement();
  };

  const handleLookDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.pointerType === 'mouse') return;
    lookPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer events still work when capture is unavailable.
    }
  };

  const handleLookMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const previous = lookPointersRef.current.get(event.pointerId);
    if (!previous) return;
    event.preventDefault();
    const deltaX = event.clientX - previous.x;
    const deltaY = event.clientY - previous.y;
    previous.x = event.clientX;
    previous.y = event.clientY;
    onLookRef.current(deltaX, deltaY);
  };

  const handleLookEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    lookPointersRef.current.delete(event.pointerId);
  };

  const handleStickDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (joystickPointerRef.current !== null || event.pointerType === 'mouse') return;
    joystickPointerRef.current = event.pointerId;
    const rect = event.currentTarget.getBoundingClientRect();
    joystickOriginRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    event.currentTarget.dataset.active = 'true';
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer events still work when capture is unavailable.
    }
    updateJoystick(event.clientX, event.clientY);
  };

  const handleStickMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (joystickPointerRef.current !== event.pointerId) return;
    event.preventDefault();
    updateJoystick(event.clientX, event.clientY);
  };

  const handleStickEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (joystickPointerRef.current !== event.pointerId) return;
    resetJoystick();
  };

  const handleSprint = (active: boolean) => {
    movementRef.current.sprint = active;
    syncMovement();
  };

  return (
    <div
      className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between safe-hud-pad"
      aria-label="Reality Lab HUD"
    >
      {showTouchControls && !labDrawerOpen && (
        <div
          className="lab-look-region pointer-events-auto absolute right-0 top-[15%] z-[1] h-[85%] w-[54%]"
          aria-label="Touch camera look area"
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookEnd}
          onPointerCancel={handleLookEnd}
          onLostPointerCapture={handleLookEnd}
        >
          <span className="pointer-events-none absolute right-3 top-6 rounded-full border border-white/10 bg-[#0b1218]/25 px-2 py-1 text-[9px] font-semibold tracking-[0.18em] text-white/40">
            LOOK
          </span>
        </div>
      )}

      {!snap.controllingVehicle && snap.weaponEquipped && !labDrawerOpen && (
        <div
          className="pointer-events-none fixed inset-0 z-[5] flex items-center justify-center"
          aria-hidden="true"
        >
          <div
            className={`relative rounded-full transition-all duration-100 ${
              snap.aiming
                ? 'h-5 w-5 border border-sky-300/95 shadow-[0_0_8px_rgba(56,189,248,0.55)]'
                : 'h-8 w-8 border border-white/55'
            }`}
          >
            <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300" />
          </div>
        </div>
      )}

      {/* Top Perimeter Bar */}
      <div className="relative z-10 flex items-start justify-between gap-2 p-2 sm:p-3">
        <div className="flex flex-col gap-1.5">
          <div className="rounded-lg border border-emerald-400/35 bg-[#0b1218]/86 px-3 py-1.5 min-w-[168px]">
            <div className="flex items-center gap-1.5 text-[9px] font-semibold tracking-widest text-emerald-300 uppercase">
              <FlaskConical className="w-3 h-3" />
              <span>Reality Lab</span>
            </div>
            <div className="font-display font-bold text-lg leading-tight text-white">
              {snap.controllingVehicleKind === 'dirtbike'
                ? `${snap.activeVehicleLabel ?? 'Dirt Bike'} · ${snap.bikeSpeedKmh} km/h`
                : snap.controllingVehicleKind === 'vx01'
                  ? `Driving ${snap.activeVehicleLabel ?? 'VX-01'}`
                  : `Cam · ${snap.posture.toUpperCase()}`}
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-300">
              <span>{snap.inWater ? 'Water Basin' : snap.surfaceLabel}</span>
              {snap.controllingVehicleKind === 'dirtbike' ? (
                <span className={snap.bikeFallen ? 'text-red-300 font-semibold' : 'text-amber-300'}>
                  {snap.bikeFallen ? 'FALLEN' : `LEAN ${snap.bikeLeanDeg > 0 ? '+' : ''}${snap.bikeLeanDeg}°`}
                </span>
              ) : (
                <span className={snap.vehicleDamagePct > 0 ? 'text-amber-300' : 'text-slate-400'}>
                  DMG {snap.vehicleDamagePct}%
                </span>
              )}
            </div>
          </div>

          {snap.showDiagnostics && (
            <div
              className="rounded-lg border border-sky-400/35 bg-[#080e14]/90 px-2.5 py-2 text-[10px] font-mono-num text-sky-200 space-y-0.5 max-w-[210px]"
              data-testid="lab-diagnostics"
            >
              <div>Collisions: {snap.metrics.collisionEvents}</div>
              <div>Peak Impact: {snap.metrics.maxImpactMs.toFixed(1)} m/s</div>
              <div>Failures: {snap.metrics.structuralFailures}</div>
              <div>Active Debris: {snap.metrics.activeDebris}</div>
              <div>Replay Buffer: {snap.replayFrames} fr</div>
              {snap.metrics.stabilityWarning && (
                <div className="text-amber-300 font-semibold">⚠ High load / dmg</div>
              )}
            </div>
          )}
        </div>

        {/* Top-Right Compact Controls */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            data-testid="lab-camera-toggle"
            onClick={onToggleCamera}
            className="h-9 px-2.5 rounded-lg border border-white/15 bg-[#0b1218]/86 hover:bg-[#192634] text-white flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{snap.cameraFirstPerson ? '1st Person' : '3rd Person'}</span>
          </button>

          <button
            type="button"
            data-testid="lab-drawer-toggle"
            onClick={() => setLabDrawerOpen((v) => !v)}
            className="h-9 px-2.5 rounded-lg border border-emerald-400/35 bg-[#0c1a16]/88 hover:bg-[#142c24] text-emerald-200 flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Lab</span>
            {labDrawerOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={onPauseMenu}
            aria-label="Open menu"
            className="w-9 h-9 rounded-lg border border-white/15 bg-[#0b1218]/86 hover:bg-[#192634] text-white flex items-center justify-center cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Collapsible Experiment & NPC Roster Panel */}
      {labDrawerOpen && (
        <aside className="pointer-events-auto fixed right-2 sm:right-3 top-16 z-30 w-[252px] rounded-xl border border-white/15 bg-[#0b1218] p-3 space-y-3 shadow-2xl max-h-[75dvh] overflow-y-auto text-xs">
          <section className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-300">
              Experiment Controls
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={onTogglePause}
                className="px-2 py-1.5 rounded bg-white/10 hover:bg-white/20 text-white font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                {snap.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                <span>{snap.paused ? 'Run' : 'Hold'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleReplay}
                className={`px-2 py-1.5 rounded font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                  snap.replaying ? 'bg-sky-600 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <SkipBack className="w-3 h-3" />
                <span>{snap.replaying ? 'Stop' : 'Replay'}</span>
              </button>
              <button
                type="button"
                onClick={onResetLab}
                className="px-2 py-1.5 rounded bg-white/10 hover:bg-white/20 text-white font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            <div className="flex items-center gap-1 pt-1">
              {SPEEDS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onSetSpeed(spd)}
                  className={`flex-1 py-1 rounded font-mono-num text-[11px] font-semibold cursor-pointer ${
                    Math.abs(snap.speedScale - spd) < 0.01
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/8 text-slate-300 hover:text-white'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>

            {snap.replaying && (
              <div className="grid grid-cols-3 gap-1 pt-1">
                {REPLAY_CAMS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSetReplayCamera(id)}
                    className={`px-1 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                      snap.replayCamera === id
                        ? 'bg-sky-600 text-white'
                        : 'bg-white/8 text-slate-300 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1 pt-1">
              <button
                type="button"
                onClick={onRagdollTest}
                className="px-2 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/35 text-amber-200 font-semibold cursor-pointer"
              >
                Test Ragdoll
              </button>
              <button
                type="button"
                onClick={onToggleDiagnostics}
                className="px-2 py-1.5 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/35 text-sky-200 font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Activity className="w-3 h-3" />
                <span>Metrics</span>
              </button>
            </div>

            {/* Granular Station Resets */}
            <div className="pt-1.5 space-y-1">
              <div className="text-[9px] font-semibold uppercase tracking-widest text-slate-400">
                Reset Stations
              </div>
              <div className="grid grid-cols-4 gap-1">
                <button type="button" onClick={onResetWalls} className="px-1 py-1 rounded bg-white/8 hover:bg-white/20 text-slate-200 text-[10px] font-semibold cursor-pointer">
                  Walls
                </button>
                <button type="button" onClick={onResetVehicles} className="px-1 py-1 rounded bg-white/8 hover:bg-white/20 text-slate-200 text-[10px] font-semibold cursor-pointer">
                  Fleet
                </button>
                <button type="button" onClick={onResetNpcs} className="px-1 py-1 rounded bg-white/8 hover:bg-white/20 text-slate-200 text-[10px] font-semibold cursor-pointer">
                  NPCs
                </button>
                <button type="button" onClick={onResetProps} className="px-1 py-1 rounded bg-white/8 hover:bg-white/20 text-slate-200 text-[10px] font-semibold cursor-pointer">
                  Props
                </button>
              </div>
            </div>
          </section>

          {/* Elena Companion Control */}
          <section className="pt-2 border-t border-white/10 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-sky-300">
                  Elena Companion
                </div>
                <div className="text-[10px] text-slate-300 truncate">{snap.elenaStatus}</div>
              </div>
              <button
                type="button"
                data-testid="lab-elena-toggle"
                onClick={onToggleElenaCommand}
                className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wide shrink-0 cursor-pointer border ${
                  snap.elenaCommand === 'follow'
                    ? 'bg-emerald-600/30 border-emerald-400/50 text-emerald-200'
                    : 'bg-amber-600/30 border-amber-400/50 text-amber-200'
                }`}
              >
                {snap.elenaCommand === 'follow' ? 'Follow' : 'Wait'}
              </button>
            </div>
          </section>

          {/* 4-Vehicle Fleet Status */}
          <section className="pt-2 border-t border-white/10 space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-300">
              Vehicle Fleet (4)
            </div>
            <div className="grid grid-cols-2 gap-1">
              {snap.fleetSummary.map((v) => (
                <div key={v.id} className="rounded bg-white/[0.04] px-1.5 py-1">
                  <div className="text-[10px] font-semibold text-white truncate">{v.label}</div>
                  <div className="flex items-center justify-between text-[9px] text-slate-400 font-mono-num">
                    <span>{v.occupiedBy ?? 'Parked'}</span>
                    {v.kind === 'car' && (
                      <span className={v.damagePct > 0 ? 'text-amber-300' : ''}>{v.damagePct}%</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 4 Permanent Autonomous NPCs */}
          <section className="pt-2 border-t border-white/10 space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-300">
              Permanent Testers (4)
            </div>
            {snap.activeNpcs.map((npc) => (
              <div
                key={npc.id}
                className="flex items-center justify-between gap-2 rounded bg-white/[0.04] px-2 py-1"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-white leading-tight truncate">
                    {npc.name}{' '}
                    <span className="text-[9px] uppercase text-slate-400">({npc.role})</span>
                  </div>
                  <div className="text-[10px] text-emerald-300 truncate">{npc.status}</div>
                </div>
                <span className="text-[9px] font-mono-num text-slate-400 uppercase shrink-0">
                  {npc.posture}
                </span>
              </div>
            ))}
          </section>

          {/* Compact Experiment Log */}
          {snap.experimentLog.length > 0 && (
            <section className="pt-2 border-t border-white/10 space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-300">
                Experiment Log
              </div>
              <div className="space-y-0.5 text-[10px] text-slate-300 font-mono-num">
                {snap.experimentLog.slice(0, 5).map((entry, idx) => (
                  <div key={`${idx}-${entry}`} className="truncate text-slate-300/90">
                    · {entry}
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
      )}

      {showTouchControls && !labDrawerOpen && !snap.controllingVehicle && (
        <>
          <div
            ref={joystickRef}
            role="group"
            aria-label="Movement joystick"
            data-active="false"
            data-testid="lab-movement-joystick"
            onPointerDown={handleStickDown}
            onPointerMove={handleStickMove}
            onPointerUp={handleStickEnd}
            onPointerCancel={handleStickEnd}
            onLostPointerCapture={handleStickEnd}
            onContextMenu={(event) => event.preventDefault()}
            className="lab-joystick pointer-events-auto fixed z-20 select-none rounded-full border border-white/35 bg-[#0b1218]/55 shadow-xl shadow-black/40"
            style={{
              width: touchSettings.touchJoystickSize,
              height: touchSettings.touchJoystickSize,
              left: `calc(max(12px, env(safe-area-inset-left)) + ${touchSettings.touchJoystickOffset}vw)`,
              bottom: 'calc(max(12px, env(safe-area-inset-bottom)) + 8px)',
              opacity: touchSettings.touchButtonOpacity,
            }}
          >
            <div className="pointer-events-none absolute inset-[12%] rounded-full border border-white/20" />
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-[2px] w-[52%] -translate-x-1/2 -translate-y-1/2 bg-white/15" />
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-[52%] w-[2px] -translate-x-1/2 -translate-y-1/2 bg-white/15" />
            <div
              ref={joystickPuckRef}
              className="lab-joystick-puck pointer-events-none absolute left-1/2 top-1/2 flex h-[42%] w-[42%] items-center justify-center rounded-full border-2 border-emerald-100/85 bg-gradient-to-b from-emerald-500/90 to-emerald-800/90 shadow-[0_4px_14px_rgba(16,185,129,0.5)]"
              style={{ transform: 'translate3d(-50%, -50%, 0)' }}
            >
              <span className="h-[34%] w-[34%] rounded-full bg-white/80" />
            </div>
            <span className="pointer-events-none absolute inset-x-0 bottom-[8%] text-center text-[9px] font-bold uppercase tracking-[0.18em] text-white/85">
              Move
            </span>
          </div>

          <div
            className="pointer-events-none fixed z-20 flex flex-col items-end gap-1.5"
            style={{
              right: 'calc(max(12px, env(safe-area-inset-right)) + 6px)',
              bottom: 'calc(max(12px, env(safe-area-inset-bottom)) + 8px)',
            }}
          >
            {snap.interactionLabel && (
              <button
                type="button"
                data-testid="lab-interact-btn"
                onClick={onInteract}
                className="lab-action-btn pointer-events-auto flex min-h-[36px] items-center justify-center rounded-xl border border-amber-300/65 bg-[#1a1409]/92 px-3 py-1 text-center font-display text-xs font-bold uppercase tracking-wide text-amber-100 shadow-lg shadow-black/40"
                style={{ opacity: Math.min(1, touchSettings.touchButtonOpacity + 0.08) }}
              >
                {snap.interactionLabel}
              </button>
            )}

            {/* Compact Contextual Weapon Cluster (keeps center screen unobstructed on 667x375) */}
            {snap.weaponEquipped ? (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="lab-reload-btn"
                  onClick={onReload}
                  aria-label="Reload weapon"
                  className="lab-action-btn pointer-events-auto flex h-[34px] items-center justify-center gap-1 rounded-xl border border-sky-300/50 bg-[#0b1218]/86 px-2 text-white shadow-lg"
                  style={{
                    width: touchSettings.touchButtonSize,
                    opacity: Math.min(1, touchSettings.touchButtonOpacity + 0.08),
                  }}
                >
                  <span className="text-[9px] font-bold leading-none">
                    {snap.reloading ? '...' : 'RLD'}
                  </span>
                  <span className="font-mono-num text-[9px] text-sky-200 leading-none">
                    {snap.ammo}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="lab-weapon-toggle"
                  data-active="true"
                  onClick={onToggleWeapon}
                  aria-label="Holster rifle"
                  className="lab-action-btn pointer-events-auto flex h-[34px] items-center justify-center rounded-xl border border-amber-300/80 px-2 text-amber-100 shadow-lg"
                  style={{
                    width: touchSettings.touchButtonSize,
                    opacity: Math.min(1, touchSettings.touchButtonOpacity + 0.08),
                  }}
                >
                  <span className="text-[9px] font-bold tracking-wide">HOLSTER</span>
                </button>
                <HoldAction
                  label="Aim down sights"
                  size={touchSettings.touchButtonSize}
                  opacity={Math.min(1, touchSettings.touchButtonOpacity + 0.08)}
                  bgRgb="12, 34, 58"
                  className={`border-sky-300/65 ${snap.aiming ? 'ring-2 ring-sky-300' : ''}`}
                  onChange={onSetAim}
                >
                  <Crosshair className="h-4 w-4 text-sky-200" />
                  <span className="text-[9px] font-bold tracking-wider">ADS</span>
                </HoldAction>
                <HoldAction
                  label="Fire weapon"
                  size={touchSettings.touchButtonSize}
                  opacity={Math.min(1, touchSettings.touchButtonOpacity + 0.14)}
                  bgRgb="154, 52, 18"
                  className="border-orange-300/85"
                  onChange={onSetFire}
                >
                  <span className="text-xs font-extrabold tracking-wide text-orange-100">FIRE</span>
                </HoldAction>
              </div>
            ) : (
              <button
                type="button"
                data-testid="lab-weapon-toggle"
                data-active="false"
                onClick={onToggleWeapon}
                aria-label="Equip rifle"
                className="lab-action-btn pointer-events-auto flex h-[36px] items-center justify-center rounded-xl border border-white/30 bg-[#0b1218]/86 px-3 text-white shadow-lg"
                style={{
                  minWidth: touchSettings.touchButtonSize,
                  opacity: Math.min(1, touchSettings.touchButtonOpacity + 0.08),
                }}
              >
                <span className="text-[10px] font-bold tracking-wide">RIFLE</span>
              </button>
            )}

            {/* Locomotion Action Grid */}
            <div className="grid grid-cols-2 gap-1.5">
              <HoldAction
                label="Jump"
                size={touchSettings.touchButtonSize}
                opacity={touchSettings.touchButtonOpacity}
                className="border-sky-200/45"
                onChange={onVirtualJump}
              >
                <span className="text-xs font-bold">JUMP</span>
                <ChevronUp className="h-3.5 w-3.5" />
              </HoldAction>
              <HoldAction
                label="Sprint"
                size={touchSettings.touchButtonSize}
                opacity={touchSettings.touchButtonOpacity}
                className="border-emerald-200/45"
                onChange={handleSprint}
              >
                <span className="text-xs font-bold">SPRINT</span>
                <span className="text-[8px] uppercase tracking-wider text-emerald-100/80">Hold</span>
              </HoldAction>
              <button
                type="button"
                data-active={String(isCrouching)}
                onClick={onToggleCrouch}
                aria-label="Toggle crouch"
                className={`lab-action-btn pointer-events-auto flex flex-col items-center justify-center rounded-2xl border shadow-lg shadow-black/40 ${
                  isCrouching
                    ? 'border-emerald-300/85 bg-emerald-600/40 text-emerald-100'
                    : 'border-white/25 text-white'
                }`}
                style={{
                  width: touchSettings.touchButtonSize,
                  height: Math.max(40, Math.round(touchSettings.touchButtonSize * 0.78)),
                  backgroundColor: isCrouching
                    ? undefined
                    : `rgba(11, 18, 24, ${touchSettings.touchButtonOpacity})`,
                }}
              >
                <span className="text-[11px] font-bold">CROUCH</span>
              </button>
              <button
                type="button"
                data-active={String(isProne)}
                onClick={onToggleProne}
                aria-label="Toggle prone"
                className={`lab-action-btn pointer-events-auto flex flex-col items-center justify-center rounded-2xl border shadow-lg shadow-black/40 ${
                  isProne
                    ? 'border-emerald-300/85 bg-emerald-600/40 text-emerald-100'
                    : 'border-white/25 text-white'
                }`}
                style={{
                  width: touchSettings.touchButtonSize,
                  height: Math.max(40, Math.round(touchSettings.touchButtonSize * 0.78)),
                  backgroundColor: isProne
                    ? undefined
                    : `rgba(11, 18, 24, ${touchSettings.touchButtonOpacity})`,
                }}
              >
                <span className="text-[11px] font-bold">PRONE</span>
              </button>
            </div>
          </div>
        </>
      )}

      {showTouchControls && snap.controllingVehicle && (
        <div className="pointer-events-none fixed bottom-[calc(10px+env(safe-area-inset-bottom))] left-1/2 z-20 flex -translate-x-1/2 items-center gap-2">
          {snap.controllingVehicleKind === 'dirtbike' && (
            <div className="rounded-xl border border-amber-300/45 bg-[#120e07]/86 px-2.5 py-1.5 font-mono-num text-[11px] font-bold text-amber-200 shadow-lg">
              {snap.bikeSpeedKmh} KM/H · {snap.bikeLeanDeg > 0 ? '+' : ''}{snap.bikeLeanDeg}°
            </div>
          )}
          <button
            type="button"
            data-testid="lab-interact-btn"
            onClick={onInteract}
            className="pointer-events-auto rounded-xl border border-amber-300/65 bg-[#1a1409]/92 px-4 py-2 text-xs font-bold uppercase tracking-wide text-amber-100 shadow-lg"
          >
            Exit {snap.activeVehicleLabel ?? (snap.controllingVehicleKind === 'dirtbike' ? 'Bike' : 'VX-01')}
          </button>
        </div>
      )}

      {/* Desktop contextual prompt and control hints */}
      <div className="flex flex-col items-center gap-2 p-2 sm:p-3">
        {!showTouchControls && snap.interactionLabel && (
          <button
            type="button"
            data-testid="lab-interact-btn"
            onClick={onInteract}
            className="pointer-events-auto px-4 py-2 rounded-lg border border-amber-400/60 bg-[#1a1409]/92 hover:bg-[#2a200e] text-amber-200 font-display font-bold text-base tracking-wide uppercase shadow-lg cursor-pointer"
          >
            {snap.interactionLabel}
          </button>
        )}

        <div className="w-full flex items-end justify-between gap-2">
          {!showTouchControls && (
            <div className="hidden sm:block text-[11px] text-slate-200/85 hud-text-shadow">
              {snap.controllingVehicleKind === 'dirtbike'
                ? 'WASD Ride · J/L Lean · E Exit Bike · C Camera'
                : 'WASD Move/Drive · Shift Sprint · Z Crouch · X Prone · Q Rifle · F/Click Fire · RMB Aim · R Reload · E Interact · C Camera'}
            </div>
          )}

          {!showTouchControls && !snap.controllingVehicle && (
            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                data-testid="lab-weapon-toggle"
                onClick={onToggleWeapon}
                className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  snap.weaponEquipped
                    ? 'border-amber-300/70 bg-amber-600/35 text-amber-100'
                    : 'border-white/15 bg-[#0b1218]/86 hover:bg-[#192634] text-white'
                }`}
              >
                {snap.weaponEquipped ? `Rifle ${snap.ammo}/12` : 'Rifle (Q)'}
              </button>
              {snap.weaponEquipped && (
                <button
                  type="button"
                  onClick={onReload}
                  className="whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg border border-sky-300/40 bg-[#0b1218]/86 hover:bg-[#192634] text-sky-200 text-xs font-semibold cursor-pointer"
                >
                  {snap.reloading ? 'Reloading…' : 'Reload (R)'}
                </button>
              )}
              <button
                type="button"
                onClick={onToggleCrouch}
                className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  isCrouching
                    ? 'border-emerald-300/75 bg-emerald-600/35 text-emerald-100'
                    : 'border-white/15 bg-[#0b1218]/86 hover:bg-[#192634] text-white'
                }`}
              >
                Crouch
              </button>
              <button
                type="button"
                onClick={onToggleProne}
                className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  isProne
                    ? 'border-emerald-300/75 bg-emerald-600/35 text-emerald-100'
                    : 'border-white/15 bg-[#0b1218]/86 hover:bg-[#192634] text-white'
                }`}
              >
                Prone
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

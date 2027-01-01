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
import { LabLightingPreset, LabVehicleTuning } from '../game/realityLab/warhawkCore';
import { getVehicleCatalog, TRACK_JUMP_STATIONS, TrackJumpStation } from '../game/realityLab/testTrackCore';
import { EngineInduction } from '../game/vehicleConfig';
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
  onResetWarhawk: () => void;
  onSetLightingPreset: (preset: LabLightingPreset) => void;
  onSetTuning: (partial: Partial<LabVehicleTuning>) => void;
  onResetTuning: () => void;
  onToggleTelemetry: () => void;
  onToggleWarhawkGunner: () => void;
  onSetTurretFire: (active: boolean) => void;
  onReloadTurret: () => void;
  onToggleElenaCommand: () => void;
  onToggleBikeManualMode?: () => void;
  onRagdollTest: () => void;
  onPauseMenu: () => void;
  onVirtualMove: (fwd: number, right: number, sprint: boolean) => void;
  onVirtualJump: (active: boolean) => void;
  onLook: (deltaX: number, deltaY: number) => void;
  onToggleWeapon: () => void;
  onSetAim: (active: boolean) => void;
  onSetFire: (active: boolean) => void;
  onReload: () => void;
  onStartInspection?: (targetId: string) => void;
  onStopInspection?: () => void;
  onSetInspectionPose?: (pose: 'idle' | 'walk' | 'run') => void;
  onTriggerTransformShowcase?: () => void;
  onStopTransformShowcase?: () => void;
  onJumpToStation?: (stationId: TrackJumpStation['id']) => void;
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
  onResetWarhawk,
  onSetLightingPreset,
  onSetTuning,
  onResetTuning,
  onToggleTelemetry,
  onToggleWarhawkGunner,
  onSetTurretFire,
  onReloadTurret,
  onToggleElenaCommand,
  onToggleBikeManualMode,
  onRagdollTest,
  onPauseMenu,
  onVirtualMove,
  onVirtualJump,
  onLook,
  onToggleWeapon,
  onSetAim,
  onSetFire,
  onReload,
  onStartInspection,
  onStopInspection,
  onSetInspectionPose,
  onTriggerTransformShowcase,
  onStopTransformShowcase,
  onJumpToStation,
  touchSettings,
}) => {
  const [labDrawerOpen, setLabDrawerOpen] = useState(false);
  const vehicleCatalog = React.useMemo(() => getVehicleCatalog(), []);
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

      {snap.activeVehicleId === 'warhawk' && snap.warhawk.inGunnerSeat && !labDrawerOpen && (
        <div
          className="pointer-events-none fixed inset-0 z-[5] flex items-center justify-center"
          aria-hidden="true"
        >
          <div className="relative h-10 w-10 rounded-full border border-amber-300/85 shadow-[0_0_10px_rgba(251,191,36,0.45)]">
            <span className="absolute left-1/2 top-0 h-2 w-[1px] -translate-x-1/2 bg-amber-300" />
            <span className="absolute left-1/2 bottom-0 h-2 w-[1px] -translate-x-1/2 bg-amber-300" />
            <span className="absolute top-1/2 left-0 w-2 h-[1px] -translate-y-1/2 bg-amber-300" />
            <span className="absolute top-1/2 right-0 w-2 h-[1px] -translate-y-1/2 bg-amber-300" />
            <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-400" />
          </div>
        </div>
      )}

      {/* Top Perimeter Bar */}
      <div className="relative z-10 flex items-start justify-between gap-2 p-2 sm:p-3">
        <div className="flex flex-col gap-1.5">
          <div className="rounded-lg border border-emerald-400/35 bg-[#0b1218]/86 px-3 py-1.5 min-w-[184px]">
            <div className="flex items-center justify-between gap-2 text-[9px] font-semibold tracking-widest text-emerald-300 uppercase">
              <span className="flex items-center gap-1" data-testid="lab-region-badge">
                <FlaskConical className="w-3 h-3" />
                <span>{snap.regionName}</span>
              </span>
              <span className="text-slate-400 font-mono-num">{snap.lightingPreset}</span>
            </div>
            <div className="font-display font-bold text-lg leading-tight text-white">
              {snap.controllingVehicleKind === 'dirtbike'
                ? `${snap.activeVehicleLabel ?? 'Dirt Bike'} · ${snap.bikeSpeedKmh} km/h`
                : snap.controllingVehicleKind === 'warhawk'
                  ? `Warhawk · ${snap.warhawk.speedKmh} km/h`
                  : snap.controllingVehicleKind === 'vx01' || snap.controllingVehicleKind === 'suv'
                    ? `Driving ${snap.activeVehicleLabel ?? 'VX-01'}`
                    : `Cam · ${snap.posture.toUpperCase()}`}
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono-num text-slate-300">
              <span>{snap.inWater ? 'Water Basin' : snap.surfaceLabel}</span>
              {snap.controllingVehicleKind === 'dirtbike' ? (
                <span className={snap.bikeFallen ? 'text-red-300 font-semibold' : 'text-amber-300'}>
                  {snap.bikeFallen ? 'FALLEN' : `G${snap.bikeGear} · ${snap.bikeRpm} RPM`}
                </span>
              ) : snap.controllingVehicleKind === 'warhawk' ? (
                <span className={snap.warhawk.damagePct > 0 ? 'text-amber-300' : 'text-red-300'}>
                  {snap.warhawk.inGunnerSeat
                    ? `AMMO ${snap.warhawk.turretReloading ? 'RLD' : snap.warhawk.turretAmmo} · ${Math.round(snap.warhawk.turretBarrelHeat * 100)}°`
                    : `G${snap.warhawk.gear} · DMG ${snap.warhawk.damagePct}%`}
                </span>
              ) : (
                <span className="text-sky-300" data-testid="lab-bodyguard-badge">
                  KANE · {snap.bodyguardState === 'FollowInVehicle' ? 'ESCORT' : snap.bodyguardState === 'ProtectPlayer' || snap.bodyguardState === 'ThreatDetected' ? 'ALERT' : 'GUARD'}
                </span>
              )}
            </div>
          </div>

          {snap.showTelemetry && (
            <div
              className="rounded-lg border border-amber-400/35 bg-[#0a0e13]/90 px-2.5 py-1.5 text-[10px] font-mono-num text-amber-100 grid grid-cols-2 gap-x-3 gap-y-0.5 max-w-[232px]"
              data-testid="lab-telemetry"
            >
              <div>SPD: {snap.warhawk.speedKmh} km/h</div>
              <div>RPM: {snap.warhawk.rpm}</div>
              <div>GEAR: G{snap.warhawk.gear}</div>
              <div>BST: {snap.warhawk.boostBar.toFixed(2)} bar</div>
              <div>SLIP: {snap.warhawk.slipPct}%</div>
              <div>SUSP: {snap.warhawk.suspAvgPct}%</div>
              <div>ROLL: {snap.warhawk.rollDeg}°</div>
              <div>PITCH: {snap.warhawk.pitchDeg}°</div>
              <div>PK-G: {snap.warhawk.peakImpactG}g</div>
              <div>DMG: {snap.warhawk.damagePct}%</div>
            </div>
          )}

          {snap.showDiagnostics && (
            <div
              className="rounded-lg border border-sky-400/35 bg-[#080e14]/92 px-2.5 py-2 text-[10px] font-mono-num text-sky-200 space-y-1 max-w-[260px]"
              data-testid="lab-diagnostics"
            >
              <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-sky-300 font-semibold border-b border-white/10 pb-0.5">
                <span>Sim Diagnostics</span>
                <span>{snap.diagnostics.timeScale}x · {snap.diagnostics.physicsStepMs.toFixed(2)}ms</span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
                <div>SimT: {snap.diagnostics.simTime.toFixed(1)}s</div>
                <div>Steps: {snap.diagnostics.substepsLastTick}</div>
                <div>Events: {snap.diagnostics.totalEvents}</div>
                <div>Peak: {snap.metrics.maxImpactMs.toFixed(1)} m/s</div>
                <div>Failures: {snap.metrics.structuralFailures}</div>
                <div>Replay: {snap.replayFrames} fr</div>
              </div>
              <div className="border-t border-white/10 pt-1 space-y-0.5">
                <div className="text-[9px] uppercase text-slate-400">Vehicles (Owner / Park)</div>
                {snap.diagnostics.vehicleRows.map((v) => (
                  <div key={v.id} className="flex justify-between text-[9px] text-slate-200">
                    <span>{v.label}</span>
                    <span className={v.parked ? 'text-slate-400' : 'text-emerald-300'}>
                      {v.owner}{v.parked ? '·P' : `·${v.speedKmh}kmh`}
                    </span>
                  </div>
                ))}
              </div>
              {snap.diagnostics.crashHistory.length > 0 && (
                <div className="border-t border-white/10 pt-1 space-y-0.5">
                  <div className="text-[9px] uppercase text-amber-300">THE WALL Runs</div>
                  {snap.diagnostics.crashHistory.slice(0, 3).map((r) => (
                    <div key={r.id} className="text-[9px] text-amber-100 truncate">
                      {r.vehicleLabel}: {r.speedKmh}km/h · {r.impactEnergyKj}kJ · {r.damagePct}%
                    </div>
                  ))}
                </div>
              )}
              {snap.diagnostics.recentEventLabels.length > 0 && (
                <div className="border-t border-white/10 pt-1 space-y-0.5">
                  <div className="text-[9px] uppercase text-slate-400">Event Trace</div>
                  {snap.diagnostics.recentEventLabels.slice(-3).map((lbl, idx) => (
                    <div key={idx} className="text-[9px] text-sky-100/80 truncate">{lbl}</div>
                  ))}
                </div>
              )}
              <div className="border-t border-white/10 pt-1 space-y-0.5">
                <div className="text-[9px] uppercase text-emerald-300">Controls / Bike</div>
                <div className="grid grid-cols-2 gap-x-2 text-[9px] text-slate-200">
                  <div>RawStr: {snap.track.controls.rawSteer}</div>
                  <div>RawPed: {snap.track.controls.rawPedal}</div>
                  <div>Thr: {Math.round(snap.track.controls.throttle * 100)}%</div>
                  <div>Brk: {Math.round(snap.track.controls.brake * 100)}%</div>
                  <div>Fork: {snap.track.controls.bikeForkDeg}°</div>
                  <div>Yaw/s: {snap.track.controls.bikeYawRateDegS}°</div>
                </div>
              </div>
              {snap.metrics.stabilityWarning && (
                <div className="text-amber-300 font-semibold">⚠ High load / dmg</div>
              )}
            </div>
          )}

          {/* Compact Ultimate Test Track Route Map + Segment / Lap Counter */}
          {!snap.showDiagnostics && !snap.showTelemetry && !snap.track.inspectionActive && !snap.track.transformShowcaseActive && (
            <div
              className="hidden sm:flex items-center gap-2 rounded-lg border border-white/15 bg-[#080e14]/82 px-2 py-1.5"
              data-testid="lab-route-map"
            >
              <svg width="76" height="58" viewBox="0 0 100 76" className="shrink-0">
                <polyline
                  points={snap.track.waypoints.map((w) => `${(w.mx * 100).toFixed(1)},${(w.my * 76).toFixed(1)}`).join(' ')}
                  fill="none"
                  stroke="rgba(148,163,184,0.38)"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                {snap.track.waypoints.map((w) => (
                  <circle
                    key={w.id}
                    cx={w.mx * 100}
                    cy={w.my * 76}
                    r={w.id === snap.track.activeSegmentId ? 4.4 : 2.7}
                    fill={w.visited ? w.color : 'rgba(226,232,240,0.45)'}
                  />
                ))}
                <circle
                  cx={snap.track.playerMapX * 100}
                  cy={snap.track.playerMapY * 76}
                  r="4.2"
                  fill="#ffffff"
                  stroke="#0ea5e9"
                  strokeWidth="2"
                />
              </svg>
              <div className="flex flex-col text-[10px] font-mono-num leading-tight min-w-[106px]">
                <span className="text-[9px] font-semibold uppercase tracking-wider text-sky-300 truncate max-w-[116px]">
                  {snap.track.activeSegmentLabel}
                </span>
                <span className="text-white font-bold">
                  LAP {snap.track.currentLap} · {snap.track.lapTimerSec.toFixed(1)}s
                </span>
                <span className="text-slate-400 text-[9px]">
                  {snap.track.bestLapSec !== null ? `BEST ${snap.track.bestLapSec.toFixed(1)}s` : 'HQ CIRCUIT'}
                </span>
              </div>
            </div>
          )}

          {/* Active HQ Inspection / Transformation Showcase Exit Banner */}
          {(snap.track.inspectionActive || snap.track.transformShowcaseActive) && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-violet-400/55 bg-[#120d21]/92 px-2.5 py-1.5 text-[10px]">
              <span className="font-semibold text-violet-200 uppercase tracking-wider">
                {snap.track.transformShowcaseActive
                  ? `VX-01 Morph ${snap.track.transformShowcasePct}%`
                  : `Inspecting: ${snap.track.inspectionLabel}`}
              </span>
              {snap.track.inspectionActive && onSetInspectionPose && (
                <div className="flex gap-1">
                  {(['idle', 'walk', 'run'] as const).map((pose) => (
                    <button
                      key={pose}
                      type="button"
                      onClick={() => onSetInspectionPose(pose)}
                      className={`px-1.5 py-0.5 rounded uppercase text-[9px] font-bold cursor-pointer ${
                        snap.track.inspectionPose === pose ? 'bg-violet-500 text-white' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {pose}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                data-testid="lab-exit-showcase"
                onClick={() => {
                  onStopInspection?.();
                  onStopTransformShowcase?.();
                }}
                className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white font-bold cursor-pointer"
              >
                Exit
              </button>
            </div>
          )}
        </div>

        {/* Top-Right Compact Controls */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
          {snap.controllingVehicleKind === 'dirtbike' && onToggleBikeManualMode && (
            <button
              type="button"
              data-testid="lab-bike-shift-mode"
              onClick={onToggleBikeManualMode}
              className={`h-9 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                snap.bikeManualMode
                  ? 'border-amber-300/75 bg-amber-600/35 text-amber-100'
                  : 'border-white/15 bg-[#0b1218]/86 hover:bg-[#192634] text-slate-200'
              }`}
            >
              {snap.bikeManualMode ? 'MANUAL' : 'AUTO'}
            </button>
          )}

          {snap.activeVehicleId === 'warhawk' && (
            <button
              type="button"
              data-testid="lab-gunner-toggle"
              onClick={onToggleWarhawkGunner}
              className={`h-9 px-2.5 rounded-lg border flex items-center gap-1 text-xs font-semibold cursor-pointer ${
                snap.warhawk.inGunnerSeat
                  ? 'border-amber-300/75 bg-amber-600/35 text-amber-100'
                  : 'border-red-400/40 bg-[#1a0d0e]/88 hover:bg-[#2a1517] text-red-200'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>{snap.warhawk.inGunnerSeat ? 'Drive' : 'Turret'}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="lab-camera-toggle"
            onClick={onToggleCamera}
            className="h-9 px-2.5 rounded-lg border border-white/15 bg-[#0b1218]/86 hover:bg-[#192634] text-white flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{snap.controllingVehicle ? snap.cameraModeLabel : snap.cameraFirstPerson ? '1st Person' : '3rd Person'}</span>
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
              <div className="grid grid-cols-5 gap-1">
                <button type="button" onClick={onResetWarhawk} className="px-1 py-1 rounded bg-red-600/25 hover:bg-red-600/45 text-red-200 text-[9px] font-semibold cursor-pointer">
                  Buggy
                </button>
                <button type="button" onClick={onResetWalls} className="px-1 py-1 rounded bg-white/8 hover:bg-white/20 text-slate-200 text-[9px] font-semibold cursor-pointer">
                  Walls
                </button>
                <button type="button" onClick={onResetVehicles} className="px-1 py-1 rounded bg-white/8 hover:bg-white/20 text-slate-200 text-[9px] font-semibold cursor-pointer">
                  Fleet
                </button>
                <button type="button" onClick={onResetNpcs} className="px-1 py-1 rounded bg-white/8 hover:bg-white/20 text-slate-200 text-[9px] font-semibold cursor-pointer">
                  NPCs
                </button>
                <button type="button" onClick={onResetProps} className="px-1 py-1 rounded bg-white/8 hover:bg-white/20 text-slate-200 text-[9px] font-semibold cursor-pointer">
                  Props
                </button>
              </div>
            </div>

            {/* Lighting Presets */}
            <div className="pt-1.5 space-y-1">
              <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-widest text-slate-400">
                <span>Lighting</span>
                <button
                  type="button"
                  data-testid="lab-telemetry-toggle"
                  onClick={onToggleTelemetry}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold cursor-pointer ${
                    snap.showTelemetry ? 'bg-amber-500/35 text-amber-200' : 'bg-white/8 text-slate-300'
                  }`}
                >
                  {snap.showTelemetry ? 'TELEM ON' : 'TELEM OFF'}
                </button>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {(['daylight', 'overcast', 'sunset', 'night', 'rain'] as LabLightingPreset[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    data-testid={`lab-light-${p}`}
                    onClick={() => onSetLightingPreset(p)}
                    className={`px-1 py-1 rounded text-[9px] font-semibold capitalize cursor-pointer ${
                      snap.lightingPreset === p
                        ? 'bg-sky-600 text-white'
                        : 'bg-white/8 text-slate-300 hover:text-white'
                    }`}
                  >
                    {p === 'daylight' ? 'Day' : p === 'overcast' ? 'Cloud' : p === 'sunset' ? 'Dusk' : p === 'night' ? 'Night' : 'Rain'}
                  </button>
                ))}
              </div>
            </div>

            {/* Ultimate Test Track Quick-Jump & Slow-Mo Transformation Showcase */}
            <div className="pt-1.5 border-t border-white/10 space-y-1">
              <div className="text-[9px] font-semibold uppercase tracking-widest text-violet-300">
                Test Track &amp; Showcase
              </div>
              <div className="grid grid-cols-3 gap-1">
                {TRACK_JUMP_STATIONS.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    data-testid={`lab-jump-${st.id}`}
                    onClick={() => onJumpToStation?.(st.id)}
                    className="px-1 py-1 rounded bg-white/8 hover:bg-white/20 text-slate-200 text-[9px] font-semibold cursor-pointer truncate"
                  >
                    {st.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                data-testid="lab-transform-showcase"
                onClick={() => onTriggerTransformShowcase?.()}
                className="w-full py-1.5 rounded bg-violet-600/35 hover:bg-violet-600/55 border border-violet-400/45 text-violet-100 text-[10px] font-bold uppercase tracking-wider cursor-pointer"
              >
                VX-01 Slow-Mo Morph
              </button>
            </div>

            {/* HQ Showroom Vehicle & Character Orbit Inspection */}
            {onStartInspection && (
              <div className="pt-1.5 border-t border-white/10 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-semibold uppercase tracking-widest text-amber-300">
                    HQ Inspect
                  </span>
                  {snap.track.inspectionActive && (
                    <button
                      type="button"
                      onClick={() => onStopInspection?.()}
                      className="text-[9px] text-slate-300 hover:text-white underline cursor-pointer"
                    >
                      Close
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {vehicleCatalog.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      data-testid={`lab-inspect-${v.id}`}
                      onClick={() => onStartInspection(v.id)}
                      className={`px-1.5 py-1 rounded text-left text-[9px] cursor-pointer ${
                        snap.track.inspectionTarget === v.id
                          ? 'bg-amber-600/45 border border-amber-300/60 text-white'
                          : 'bg-white/8 hover:bg-white/16 text-slate-200'
                      }`}
                    >
                      <div className="font-bold truncate">{v.label}</div>
                      <div className="text-[8px] text-slate-400">{v.topSpeedKmh} km/h · {v.gears}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Live Vehicle Tuning Sliders */}
          <section className="pt-2 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-amber-300">
                Live Tuning
              </span>
              <button
                type="button"
                onClick={onResetTuning}
                className="text-[9px] font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Reset
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(['na', 'turbo', 'supercharged'] as EngineInduction[]).map((ind) => (
                <button
                  key={ind}
                  type="button"
                  onClick={() => onSetTuning({ induction: ind })}
                  className={`py-1 rounded text-[9px] font-bold uppercase cursor-pointer ${
                    snap.tuning.induction === ind
                      ? 'bg-amber-600 text-white'
                      : 'bg-white/8 text-slate-300 hover:text-white'
                  }`}
                >
                  {ind === 'na' ? 'NA' : ind === 'turbo' ? 'Turbo' : 'SC'}
                </button>
              ))}
            </div>
            <label className="block space-y-0.5 text-[9px] text-slate-300">
              <div className="flex justify-between font-mono-num">
                <span>Stiffness</span><span>{Math.round(snap.tuning.suspensionStiffness * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.55}
                max={1.75}
                step={0.05}
                value={snap.tuning.suspensionStiffness}
                onChange={(e) => onSetTuning({ suspensionStiffness: parseFloat(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>
            <label className="block space-y-0.5 text-[9px] text-slate-300">
              <div className="flex justify-between font-mono-num">
                <span>Damping</span><span>{Math.round(snap.tuning.suspensionDamping * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.55}
                max={1.75}
                step={0.05}
                value={snap.tuning.suspensionDamping}
                onChange={(e) => onSetTuning({ suspensionDamping: parseFloat(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>
            <label className="block space-y-0.5 text-[9px] text-slate-300">
              <div className="flex justify-between font-mono-num">
                <span>Ride Height</span><span>{snap.tuning.rideHeight >= 0 ? '+' : ''}{Math.round(snap.tuning.rideHeight * 100)} cm</span>
              </div>
              <input
                type="range"
                min={-0.10}
                max={0.24}
                step={0.02}
                value={snap.tuning.rideHeight}
                onChange={(e) => onSetTuning({ rideHeight: parseFloat(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>
            <label className="block space-y-0.5 text-[9px] text-slate-300">
              <div className="flex justify-between font-mono-num">
                <span>Tire Grip</span><span>{Math.round(snap.tuning.tireGrip * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.45}
                step={0.05}
                value={snap.tuning.tireGrip}
                onChange={(e) => onSetTuning({ tireGrip: parseFloat(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>
          </section>

          {/* Companions: Elena & Persistent Bodyguard Kane */}
          <section className="pt-2 border-t border-white/10 space-y-1.5">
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
            <div className="flex items-center justify-between gap-2 rounded bg-white/[0.04] px-2 py-1">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-indigo-300">
                  Kane Bodyguard
                </div>
                <div className="text-[10px] text-slate-300 truncate">{snap.bodyguardStatus}</div>
              </div>
              <span className="text-[9px] font-mono-num uppercase text-indigo-200 shrink-0">{snap.bodyguardState}</span>
            </div>
          </section>

          {/* 6-Vehicle Connected Fleet Status (incl. Warhawk 3-Person Crew & Kane's Interceptor SUV) */}
          <section className="pt-2 border-t border-white/10 space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-300">
              Vehicle Fleet ({snap.fleetSummary.length})
            </div>
            <div className="grid grid-cols-2 gap-1">
              {snap.fleetSummary.map((v) => (
                <div
                  key={v.id}
                  className={`rounded px-1.5 py-1 ${v.id === 'warhawk' ? 'col-span-2 bg-red-950/45 border border-red-500/30' : v.id === 'car-kane' ? 'col-span-2 bg-slate-800/70 border border-sky-400/25' : 'bg-white/[0.04]'}`}
                >
                  <div className="flex items-center justify-between text-[10px] font-semibold text-white">
                    <span className="truncate">{v.label}</span>
                    {(v.kind === 'car' || v.kind === 'warhawk' || v.kind === 'suv') && (
                      <span className={`font-mono-num text-[9px] ${v.damagePct > 0 ? 'text-amber-300' : 'text-slate-400'}`}>{v.damagePct}%</span>
                    )}
                  </div>
                  {v.id === 'warhawk' ? (
                    <div className="text-[9px] text-slate-300 font-mono-num truncate">
                      D:{snap.warhawk.crew.driver ?? '—'} · P:{snap.warhawk.crew.passenger ?? '—'} · G:{snap.warhawk.crew.gunner ?? '—'}
                    </div>
                  ) : (
                    <div className="text-[9px] text-slate-400 font-mono-num">{v.occupiedBy ?? 'Parked'}</div>
                  )}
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
              {snap.bikeSpeedKmh} KM/H · G{snap.bikeGear} · {snap.bikeRpm} RPM
            </div>
          )}
          {snap.activeVehicleId === 'warhawk' && snap.warhawk.inGunnerSeat && (
            <>
              <HoldAction
                label="Fire turret"
                size={Math.max(48, Math.round(touchSettings.touchButtonSize * 0.92))}
                opacity={0.92}
                bgRgb="154, 52, 18"
                className="border-orange-300/90"
                onChange={onSetTurretFire}
              >
                <span className="text-[10px] font-extrabold text-orange-100">FIRE</span>
              </HoldAction>
              <button
                type="button"
                onClick={onReloadTurret}
                className="pointer-events-auto rounded-xl border border-sky-300/60 bg-[#0b1218]/90 px-3 py-2 font-mono-num text-[10px] font-bold text-sky-200 shadow-lg"
              >
                {snap.warhawk.turretReloading ? 'RLD…' : `RLD ${snap.warhawk.turretAmmo}`}
              </button>
            </>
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
            <div className="hidden lg:block text-[11px] text-slate-200/85 hud-text-shadow">
              {snap.controllingVehicleKind === 'warhawk'
                ? 'WASD Drive · Space Drift · F/Click Fire Turret · R Reload · E Exit · C Camera'
                : snap.controllingVehicleKind === 'dirtbike'
                  ? 'WASD Ride · J/L Lean · E Exit Bike · C Camera'
                  : snap.controllingVehicleKind === 'suv'
                    ? 'WASD Drive Interceptor SUV · Space Handbrake · E Exit · C Camera'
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

import React, { useState } from 'react';
import {
  Activity,
  Camera,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SlidersHorizontal,
} from 'lucide-react';
import { ReplayCameraAngle } from '../game/realityLab/experimentCore';
import { RealityLabSnapshot } from '../game/realityLab/realityLabWorld';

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
  onRagdollTest: () => void;
  onPauseMenu: () => void;
  onVirtualMove: (fwd: number, turn: number, sprint: boolean) => void;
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
  onRagdollTest,
  onPauseMenu,
  onVirtualMove,
}) => {
  const [labDrawerOpen, setLabDrawerOpen] = useState(false);

  return (
    <div
      className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between safe-hud-pad"
      aria-label="Reality Lab HUD"
    >
      {/* Top Perimeter Bar */}
      <div className="flex items-start justify-between gap-2 p-2 sm:p-3">
        <div className="flex flex-col gap-1.5">
          <div className="rounded-lg border border-emerald-400/35 bg-[#0b1218]/86 px-3 py-1.5 min-w-[168px]">
            <div className="flex items-center gap-1.5 text-[9px] font-semibold tracking-widest text-emerald-300 uppercase">
              <FlaskConical className="w-3 h-3" />
              <span>Reality Lab</span>
            </div>
            <div className="font-display font-bold text-lg leading-tight text-white">
              {snap.controllingVehicle ? 'Driving VX-01' : `Cam · ${snap.posture.toUpperCase()}`}
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-300">
              <span>{snap.inWater ? 'Water Basin' : snap.surfaceLabel}</span>
              <span className={snap.vehicleDamagePct > 0 ? 'text-amber-300' : 'text-slate-400'}>
                DMG {snap.vehicleDamagePct}%
              </span>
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
        <aside className="pointer-events-auto fixed right-2 sm:right-3 top-14 w-[248px] rounded-xl border border-white/15 bg-[#0b1218]/92 p-3 space-y-3 shadow-2xl max-h-[72dvh] overflow-y-auto text-xs">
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
        </aside>
      )}

      {/* Bottom Center Contextual Prompt + Posture / Mobile Pad */}
      <div className="flex flex-col items-center gap-2 p-2 sm:p-3">
        {snap.interactionLabel && (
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
          {showTouchControls ? (
            <div className="pointer-events-auto grid grid-cols-3 gap-1 w-32">
              <div />
              <button
                type="button"
                onPointerDown={() => onVirtualMove(1, 0, false)}
                onPointerUp={() => onVirtualMove(0, 0, false)}
                onPointerCancel={() => onVirtualMove(0, 0, false)}
                className="h-10 rounded-lg bg-[#0b1218]/85 border border-white/20 text-white text-xs font-bold"
              >
                ▲
              </button>
              <div />
              <button
                type="button"
                onPointerDown={() => onVirtualMove(0, -1, false)}
                onPointerUp={() => onVirtualMove(0, 0, false)}
                onPointerCancel={() => onVirtualMove(0, 0, false)}
                className="h-10 rounded-lg bg-[#0b1218]/85 border border-white/20 text-white text-xs font-bold"
              >
                ◀
              </button>
              <button
                type="button"
                onPointerDown={() => onVirtualMove(-1, 0, false)}
                onPointerUp={() => onVirtualMove(0, 0, false)}
                onPointerCancel={() => onVirtualMove(0, 0, false)}
                className="h-10 rounded-lg bg-[#0b1218]/85 border border-white/20 text-white text-xs font-bold"
              >
                ▼
              </button>
              <button
                type="button"
                onPointerDown={() => onVirtualMove(0, 1, false)}
                onPointerUp={() => onVirtualMove(0, 0, false)}
                onPointerCancel={() => onVirtualMove(0, 0, false)}
                className="h-10 rounded-lg bg-[#0b1218]/85 border border-white/20 text-white text-xs font-bold"
              >
                ▶
              </button>
            </div>
          ) : (
            <div className="hidden sm:block text-[11px] text-slate-200/85 hud-text-shadow">
              WASD Move / Drive · Shift Sprint · Z Crouch · X Prone · E Interact · C Camera
            </div>
          )}

          {!snap.controllingVehicle && (
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleCrouch}
                className="px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#0b1218]/86 hover:bg-[#192634] text-white text-xs font-semibold cursor-pointer"
              >
                Crouch
              </button>
              <button
                type="button"
                onClick={onToggleProne}
                className="px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#0b1218]/86 hover:bg-[#192634] text-white text-xs font-semibold cursor-pointer"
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

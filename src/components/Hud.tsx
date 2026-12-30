import React, { useMemo } from 'react';
import {
  Camera,
  Maximize2,
  Minimize2,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TRACK } from '../game/track';
import { CameraMode, GameMode, HudSnapshot } from '../game/types';
import { formatRaceTime } from './format';

interface HudProps {
  snap: HudSnapshot;
  muted: boolean;
  showTouchControls: boolean;
  fullscreenSupported: boolean;
  isFullscreen: boolean;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onRestart: () => void;
  onPause: () => void;
}

export const Hud: React.FC<HudProps> = ({
  snap,
  muted,
  showTouchControls,
  fullscreenSupported,
  isFullscreen,
  onToggleCamera,
  onToggleMute,
  onToggleFullscreen,
  onRestart,
  onPause,
}) => {
  // Precompute normalized SVG path for the live circuit minimap
  const mapGeom = useMemo(() => {
    const pts = TRACK.minimapPoints;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of pts) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    maxZ = Math.max(maxZ, 102);
    const pad = 16;
    const spanX = maxX - minX + pad * 2;
    const spanZ = maxZ - minZ + pad * 2;
    const size = 108;
    const scale = size / Math.max(spanX, spanZ);
    const offX = (size - spanX * scale) * 0.5;
    const offZ = (size - spanZ * scale) * 0.5;

    const toSvg = (wx: number, wz: number): [number, number] => [
      (wx - minX + pad) * scale + offX,
      (wz - minZ + pad) * scale + offZ,
    ];

    const d =
      pts
        .map(([x, z], idx) => {
          const [sx, sy] = toSvg(x, z);
          return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
        })
        .join(' ') + ' Z';

    const [pLeft, pTop] = toSvg(-36, 40);
    const [pRight, pBottom] = toSvg(60, 100);
    const [sfX, sfY] = toSvg(16, 0);

    return {
      d,
      size,
      toSvg,
      plaza: { x: pLeft, y: pTop, w: pRight - pLeft, h: pBottom - pTop },
      sfX,
      sfY,
    };
  }, []);

  const [carMx, carMy] = mapGeom.toSvg(snap.carX, snap.carZ);
  const rpmSegments = 16;
  const activeRpm = Math.round(snap.rpmRatio * rpmSegments);
  const countdownLabel = snap.countdown > 0 ? String(Math.ceil(snap.countdown)) : '';

  return (
    <div
      className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between safe-hud-pad"
      aria-label="Racing HUD"
    >
      {/* Top Perimeter Row */}
      <div className="flex items-start justify-between gap-2.5">
        {/* Top-Left: Lap / Gate / Timer / Best + Compact Minimap */}
        <div className="flex items-start gap-2">
          <div className="hidden sm:block rounded-lg border border-white/15 bg-[#0c121a]/82 p-1.5">
            <svg
              viewBox={`0 0 ${mapGeom.size} ${mapGeom.size}`}
              className="w-16 h-16 md:w-20 md:h-20 lg:w-24 lg:h-24"
              aria-hidden="true"
            >
              <rect
                x={mapGeom.plaza.x}
                y={mapGeom.plaza.y}
                width={mapGeom.plaza.w}
                height={mapGeom.plaza.h}
                rx="4"
                fill="rgba(245, 176, 65, 0.16)"
                stroke="rgba(245, 176, 65, 0.55)"
                strokeWidth="1"
              />
              <path
                d={mapGeom.d}
                fill="none"
                stroke="rgba(244, 247, 251, 0.78)"
                strokeWidth="4.2"
                strokeLinejoin="round"
              />
              <circle cx={mapGeom.sfX} cy={mapGeom.sfY} r="3" fill="#ffffff" />
              <circle
                cx={carMx}
                cy={carMy}
                r="4.2"
                fill="#f25c2a"
                stroke="#ffffff"
                strokeWidth="1.4"
              />
            </svg>
          </div>

          {snap.mode === GameMode.TimeTrial ? (
            <div className="rounded-lg border border-white/15 bg-[#0c121a]/84 px-3 py-1.5 sm:px-3.5 sm:py-2 min-w-[144px] sm:min-w-[164px]">
              <div className="flex items-baseline justify-between gap-3">
                <div>
                  <div className="text-[9px] sm:text-[10px] font-medium tracking-wider text-slate-300/80 uppercase">
                    Lap
                  </div>
                  <div
                    className="font-display font-bold text-xl sm:text-3xl leading-none text-white tabular-nums"
                    data-testid="hud-lap"
                  >
                    {snap.currentLap}
                    <span className="text-sm sm:text-base text-slate-400 font-medium">
                      /{snap.totalLaps}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[9px] sm:text-[10px] font-medium tracking-wider text-slate-300/80 uppercase">
                    Gate
                  </div>
                  <div className="font-mono-num text-xs sm:text-sm font-semibold text-amber-300">
                    {snap.checkpointsPassed}/{snap.totalCheckpoints}
                  </div>
                </div>
              </div>

              <div className="mt-1 pt-1 border-t border-white/10">
                <div
                  className="font-mono-num text-base sm:text-xl font-bold text-white leading-tight"
                  data-testid="hud-timer"
                >
                  {formatRaceTime(snap.lapTimer)}
                </div>
                <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-slate-300/80 font-mono-num">
                  <span>Best</span>
                  <span className="text-amber-300">
                    {formatRaceTime(snap.bestLap)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-white/15 bg-[#0c121a]/84 px-3 py-1.5 sm:px-3.5 sm:py-2">
              <div className="text-[9px] sm:text-[10px] font-medium tracking-wider text-slate-300/80 uppercase">
                Free Drive
              </div>
              <div className="font-display font-bold text-lg sm:text-2xl leading-tight text-white">
                {snap.zone === 'plaza'
                  ? 'Drift Plaza'
                  : snap.zone === 'circuit'
                    ? 'Main Circuit'
                    : 'Off Track'}
              </div>
              {snap.isDrifting && snap.driftAngleDeg >= 8 && (
                <div className="text-[11px] font-mono-num font-semibold text-amber-300">
                  Slip {snap.driftAngleDeg}°
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-Right: Compact Utility Icon Buttons */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Switch camera (currently ${snap.cameraMode === CameraMode.Chase ? 'third-person' : 'cockpit'})`}
            title="Switch Camera (C)"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCamera();
            }}
            className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-lg border border-white/15 bg-[#0c121a]/84 hover:bg-[#192330] text-white flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors"
          >
            <Camera className="w-4 h-4" />
            <span className="hidden md:inline whitespace-nowrap">
              {snap.cameraMode === CameraMode.Chase ? 'Chase' : 'Cockpit'}
            </span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute / Unmute (M)"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg border border-white/15 bg-[#0c121a]/84 hover:bg-[#192330] text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {fullscreenSupported && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFullscreen();
              }}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg border border-white/15 bg-[#0c121a]/84 hover:bg-[#192330] text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            aria-label="Restart session"
            title="Restart (R)"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg border border-white/15 bg-[#0c121a]/84 hover:bg-[#192330] text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause game"
            title="Pause (P / Esc)"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg border border-white/15 bg-[#0c121a]/84 hover:bg-[#192330] text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Transient Center-Upper Event Cues */}
      <div className="absolute inset-x-0 top-14 sm:top-16 flex flex-col items-center pointer-events-none gap-1.5">
        {snap.mode === GameMode.TimeTrial && countdownLabel !== '' && (
          <div
            className="font-display font-bold italic text-6xl sm:text-8xl text-white hud-text-shadow"
            data-testid="countdown"
          >
            {countdownLabel}
          </div>
        )}
        {snap.wrongWay && (
          <div className="px-4 py-1 rounded-md bg-red-600/92 text-white font-display font-bold text-lg sm:text-xl tracking-wider uppercase">
            Wrong Way
          </div>
        )}
        {!snap.wrongWay && snap.lastLapFlash > 0 && snap.lastLapTime !== null && (
          <div className="px-4 py-1 rounded-md bg-[#0c121a]/90 border border-amber-400/60 text-amber-300 font-display font-bold text-base sm:text-lg tracking-wide">
            Lap {formatRaceTime(snap.lastLapTime)}
            {snap.isNewBest ? ' · Best' : ''}
          </div>
        )}
        {!snap.wrongWay && snap.lastLapFlash <= 0 && snap.lastCheckpointFlash > 0 && (
          <div className="px-3.5 py-0.5 rounded-md bg-[#0c121a]/85 border border-white/20 text-white font-display font-semibold text-sm sm:text-base tracking-wide">
            Checkpoint {snap.checkpointsPassed}/{snap.totalCheckpoints}
          </div>
        )}
      </div>

      {/* Bottom Speedometer: Compact horizontal strip at bottom-center for touch, full card at bottom-right for desktop */}
      <div
        className={`flex items-end ${
          showTouchControls ? 'justify-center' : 'justify-end'
        }`}
      >
        {showTouchControls ? (
          <div className="rounded-lg border border-white/15 bg-[#0c121a]/86 px-3 py-1.5 flex flex-col gap-1 min-w-[172px]">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-1">
                <span
                  className="font-display font-bold text-2xl sm:text-3xl leading-none text-white tabular-nums"
                  data-testid="hud-speed"
                >
                  {snap.speedKmh}
                </span>
                <span className="text-[9px] font-medium tracking-widest text-slate-300/80 uppercase">
                  km/h
                </span>
              </div>
              <div className="h-4 w-px bg-white/15 self-center" aria-hidden="true" />
              <div className="flex items-baseline gap-1">
                <span className="text-[9px] font-medium tracking-widest text-slate-300/80 uppercase">
                  Gear
                </span>
                <span
                  className={`font-display font-bold text-2xl sm:text-3xl leading-none tabular-nums ${
                    snap.gearLabel === 'R' ? 'text-amber-300' : 'text-[#f25c2a]'
                  }`}
                  data-testid="hud-gear"
                >
                  {snap.gearLabel}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-[2px]" aria-hidden="true">
              {Array.from({ length: rpmSegments }).map((_, i) => {
                const lit = i < activeRpm;
                const color =
                  i >= 13 ? '#ef4444' : i >= 10 ? '#f5b041' : '#f25c2a';
                return (
                  <div
                    key={i}
                    className="h-1 flex-1 rounded-[1px]"
                    style={{
                      backgroundColor: lit ? color : 'rgba(255,255,255,0.14)',
                    }}
                  />
                );
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-white/15 bg-[#0c121a]/84 px-4 py-2.5 min-w-[168px]">
            <div className="flex items-end justify-between gap-4">
              <div>
                <div
                  className="font-display font-bold leading-[0.88] text-white tabular-nums text-5xl sm:text-6xl"
                  data-testid="hud-speed"
                >
                  {snap.speedKmh}
                </div>
                <div className="text-[10px] font-medium tracking-widest text-slate-300/80 uppercase mt-0.5">
                  km/h
                </div>
              </div>
              <div className="text-right pb-0.5">
                <div className="text-[10px] font-medium tracking-widest text-slate-300/80 uppercase">
                  Gear
                </div>
                <div
                  className={`font-display font-bold leading-none tabular-nums text-4xl ${
                    snap.gearLabel === 'R' ? 'text-amber-300' : 'text-[#f25c2a]'
                  }`}
                  data-testid="hud-gear"
                >
                  {snap.gearLabel}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-[3px] mt-2" aria-hidden="true">
              {Array.from({ length: rpmSegments }).map((_, i) => {
                const lit = i < activeRpm;
                const color =
                  i >= 13 ? '#ef4444' : i >= 10 ? '#f5b041' : '#f25c2a';
                return (
                  <div
                    key={i}
                    className="h-1.5 flex-1 rounded-[1px]"
                    style={{
                      backgroundColor: lit ? color : 'rgba(255,255,255,0.14)',
                    }}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

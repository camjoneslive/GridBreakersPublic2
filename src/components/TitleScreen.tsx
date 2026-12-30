import React from 'react';
import { Compass, Flame, FlaskConical, Settings, Smartphone, Wrench } from 'lucide-react';
import { formatRaceTime } from './format';
import { GameMode } from '../game/types';

interface TitleScreenProps {
  selectedMode: GameMode;
  bestLap: number | null;
  isTouchOrPortrait: boolean;
  launching: boolean;
  rotateHint: string | null;
  onSelectMode: (mode: GameMode) => void;
  onStart: () => void;
  onStartMode: (mode: GameMode) => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  selectedMode,
  bestLap,
  isTouchOrPortrait,
  launching,
  rotateHint,
  onSelectMode,
  onStart,
  onStartMode,
  onOpenGarage,
  onOpenSettings,
}) => {
  const isVelocity = selectedMode === GameMode.TimeTrial || selectedMode === GameMode.FreeDrive;

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between safe-hud-pad"
      aria-label="Title screen"
    >
      {/* Directional scrim preserving live Nightfall VX-01 hero view */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(96deg, rgba(8,12,18,0.88) 0%, rgba(8,12,18,0.68) 42%, rgba(8,12,18,0.20) 76%, rgba(8,12,18,0) 100%)',
        }}
      />
      <div
        className="absolute inset-x-0 bottom-0 h-28 pointer-events-none"
        style={{
          background:
            'linear-gradient(0deg, rgba(8,12,18,0.80) 0%, rgba(8,12,18,0) 100%)',
        }}
      />

      {/* Top-Right Garage & Settings access */}
      <div className="relative z-10 flex justify-end gap-2 px-2 pt-1 sm:px-4 sm:pt-1">
        <button
          type="button"
          data-testid="open-garage"
          onClick={onOpenGarage}
          className="pointer-events-auto h-9 px-3 rounded-lg border border-sky-400/35 bg-[#0c1624]/88 hover:bg-[#172840] text-sky-100 flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors"
        >
          <Wrench className="w-3.5 h-3.5 text-sky-300" />
          <span>Garage</span>
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open settings"
          className="pointer-events-auto h-9 px-2.5 sm:px-3 rounded-lg border border-white/18 bg-[#0c121a]/86 hover:bg-[#192330] text-white flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors"
        >
          <Settings className="w-3.5 h-3.5" />
          <span className="sm:inline">Settings</span>
        </button>
      </div>

      {/* Primary Left-Aligned Main Hub */}
      <div className="relative z-10 flex-1 flex flex-col justify-center px-3 sm:px-10 lg:px-14 max-w-4xl">
        <div className="mb-3 sm:mb-4">
          <svg
            viewBox="0 0 420 112"
            className="w-[240px] sm:w-[360px] h-auto"
            role="img"
            aria-label="GRIDBREAKER VELOCITY"
          >
            <polygon points="0,12 22,12 10,40 0,40" fill="#f25c2a" />
            <polygon points="28,12 38,12 26,40 16,40" fill="#f5b041" />
            <text
              x="48"
              y="34"
              fill="#e6edf6"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="600"
              fontSize="24"
              letterSpacing="5.5"
            >
              GRIDBREAKER
            </text>
            <text
              x="0"
              y="98"
              fill="#ffffff"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="700"
              fontStyle="italic"
              fontSize="82"
              letterSpacing="1.5"
            >
              VELOCITY
            </text>
            <rect x="0" y="106" width="168" height="4" fill="#f25c2a" />
          </svg>
        </div>

        <p className="text-xs sm:text-sm text-slate-200/90 max-w-xl mb-4 leading-relaxed hud-text-shadow">
          VX-01 V8 Supercar · Nightfall Circuit, SHIFT, Stunt Worlds &amp; Reality Lab.
          {bestLap !== null && (
            <span className="block mt-1 font-mono-num text-sky-300 text-xs">
              Best lap {formatRaceTime(bestLap)}
            </span>
          )}
        </p>

        {/* Primary Mode Selector */}
        <div className="pointer-events-auto inline-flex flex-wrap items-center p-1 rounded-lg border border-white/15 bg-[#0c121a]/88 w-fit mb-3 gap-1">
          <button
            type="button"
            onClick={() => onSelectMode(GameMode.TimeTrial)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedMode === GameMode.TimeTrial
                ? 'bg-[#2563eb] text-white'
                : 'text-slate-200 hover:text-white'
            }`}
          >
            Time Trial
          </button>
          <button
            type="button"
            onClick={() => onSelectMode(GameMode.FreeDrive)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedMode === GameMode.FreeDrive
                ? 'bg-[#2563eb] text-white'
                : 'text-slate-200 hover:text-white'
            }`}
          >
            Free Drive
          </button>
        </div>

        {/* Launch Row: Primary Velocity + SHIFT + STUNT WORLDS + REALITY LAB */}
        <div className="pointer-events-auto flex flex-wrap lg:flex-nowrap items-center gap-2.5">
          <button
            type="button"
            data-start="true"
            disabled={launching}
            onClick={onStart}
            className="px-6 sm:px-7 py-2.5 sm:py-3 rounded-lg bg-[#2563eb] hover:bg-[#3b82f6] active:scale-[0.98] disabled:opacity-75 text-white font-display font-bold text-xl sm:text-2xl tracking-wider uppercase transition-all cursor-pointer shadow-lg shadow-black/40 whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            {isTouchOrPortrait && <Smartphone className="w-4 h-4" />}
            <span>
              {launching
                ? 'Starting...'
                : isTouchOrPortrait
                  ? 'Play in Landscape'
                  : isVelocity
                    ? selectedMode === GameMode.TimeTrial
                      ? 'Start Time Trial'
                      : 'Enter Free Drive'
                    : 'Play'}
            </span>
          </button>

          <button
            type="button"
            data-testid="launch-shift"
            onClick={() => onStartMode(GameMode.Shift)}
            className="px-3.5 py-2.5 sm:py-3 rounded-lg border border-amber-400/45 bg-[#1b1409]/88 hover:bg-[#2c2110] text-amber-200 font-display font-bold text-base sm:text-lg tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <Compass className="w-4 h-4 text-amber-300" />
            <span>Shift</span>
          </button>

          <button
            type="button"
            data-testid="launch-stunt"
            onClick={() => onStartMode(GameMode.Stunt)}
            className="px-3.5 py-2.5 sm:py-3 rounded-lg border border-cyan-400/45 bg-[#0a1822]/88 hover:bg-[#122b3d] text-cyan-200 font-display font-bold text-base sm:text-lg tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <Flame className="w-4 h-4 text-cyan-300" />
            <span>Stunt Worlds</span>
          </button>

          <button
            type="button"
            data-testid="launch-lab"
            onClick={() => onStartMode(GameMode.RealityLab)}
            className="px-3.5 py-2.5 sm:py-3 rounded-lg border border-emerald-400/45 bg-[#0a1c17]/88 hover:bg-[#12332a] text-emerald-200 font-display font-bold text-base sm:text-lg tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <FlaskConical className="w-4 h-4 text-emerald-300" />
            <span>Reality Lab</span>
          </button>
        </div>

        {rotateHint && (
          <div className="mt-3 max-w-sm px-3 py-2 rounded-lg border border-amber-300/45 bg-[#20180c]/90 text-amber-200 text-xs font-semibold tracking-wide">
            {rotateHint}
          </div>
        )}
      </div>

      {/* Clear Mobile vs Desktop Control Legend */}
      <div className="relative z-10 px-3 sm:px-10 lg:px-14 pb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-200/85 hud-text-shadow">
        {isTouchOrPortrait ? (
          <span>
            LEFT SLIDER = STEER · RIGHT SLIDER = GAS UP / BRAKE DOWN · HB = DRIFT
          </span>
        ) : (
          <span>
            WASD / Arrows Drive · Space Handbrake · C Camera · R Restart · M Mute · P Pause
          </span>
        )}
      </div>
    </div>
  );
};

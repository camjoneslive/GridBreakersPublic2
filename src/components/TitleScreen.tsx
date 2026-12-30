import React from 'react';
import { Settings, Smartphone } from 'lucide-react';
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
  onOpenSettings,
}) => {
  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between safe-hud-pad"
      aria-label="Title screen"
    >
      {/* Measured directional scrim for sharp legibility over live sunlit circuit */}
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

      {/* Top-Right quick Settings access */}
      <div className="relative z-10 flex justify-end px-2 pt-1 sm:px-4 sm:pt-1">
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

      {/* Primary Left-Aligned Title Lockup */}
      <div className="relative z-10 flex-1 flex flex-col justify-center px-3 sm:px-10 lg:px-14 max-w-xl">
        <div className="mb-4 sm:mb-5">
          <svg
            viewBox="0 0 420 112"
            className="w-[260px] sm:w-[390px] h-auto"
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

        <p className="text-sm sm:text-base text-slate-200/90 max-w-md mb-5 leading-relaxed hud-text-shadow">
          Nightfall District · Rain-slicked urban circuit and drift plaza.
          {bestLap !== null && (
            <span className="block mt-1 font-mono-num text-amber-300 text-xs sm:text-sm">
              Best lap {formatRaceTime(bestLap)}
            </span>
          )}
        </p>

        {/* Mode selection segmented toggle */}
        <div className="pointer-events-auto inline-flex items-center p-1 rounded-lg border border-white/15 bg-[#0c121a]/88 w-fit mb-4">
          <button
            type="button"
            onClick={() => onSelectMode(GameMode.TimeTrial)}
            className={`px-4 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-orange-400 ${
              selectedMode === GameMode.TimeTrial
                ? 'bg-[#f25c2a] text-white'
                : 'text-slate-200 hover:text-white'
            }`}
          >
            Time Trial
          </button>
          <button
            type="button"
            onClick={() => onSelectMode(GameMode.FreeDrive)}
            className={`px-4 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-orange-400 ${
              selectedMode === GameMode.FreeDrive
                ? 'bg-[#f25c2a] text-white'
                : 'text-slate-200 hover:text-white'
            }`}
          >
            Free Drive
          </button>
        </div>

        {/* Primary Launch Action */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            disabled={launching}
            onClick={onStart}
            className="px-7 sm:px-9 py-3.5 rounded-lg bg-[#f25c2a] hover:bg-[#ff6e3d] active:scale-[0.98] disabled:opacity-75 text-white font-display font-bold text-2xl tracking-wider uppercase transition-all cursor-pointer shadow-lg shadow-black/40 focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap shrink-0 flex items-center gap-2.5"
          >
            {isTouchOrPortrait && <Smartphone className="w-5 h-5" />}
            <span>
              {launching
                ? 'Starting...'
                : isTouchOrPortrait
                  ? 'Play in Landscape'
                  : selectedMode === GameMode.TimeTrial
                    ? 'Start Time Trial'
                    : 'Enter Free Drive'}
            </span>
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
            LEFT / RIGHT = STEER · GAS = ACCELERATE · BRAKE = SLOW DOWN / REVERSE · HB = HANDBRAKE / DRIFT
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

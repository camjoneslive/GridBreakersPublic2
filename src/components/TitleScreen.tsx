import React from 'react';
import { formatRaceTime } from './format';
import { GameMode } from '../game/types';

interface TitleScreenProps {
  selectedMode: GameMode;
  bestLap: number | null;
  onSelectMode: (mode: GameMode) => void;
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  selectedMode,
  bestLap,
  onSelectMode,
  onStart,
}) => {
  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between"
      aria-label="Title screen"
    >
      {/* Measured directional scrim on left edge for sharp typography contrast over sunlit sky */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(96deg, rgba(8,12,18,0.82) 0%, rgba(8,12,18,0.50) 36%, rgba(8,12,18,0.08) 68%, rgba(8,12,18,0) 100%)',
        }}
      />
      <div
        className="absolute inset-x-0 bottom-0 h-28 pointer-events-none"
        style={{
          background:
            'linear-gradient(0deg, rgba(8,12,18,0.72) 0%, rgba(8,12,18,0) 100%)',
        }}
      />

      {/* Primary left-aligned Title Lockup */}
      <div className="relative z-10 flex-1 flex flex-col justify-center px-6 sm:px-12 lg:px-16 max-w-xl">
        {/* Custom inline SVG brand & title lockup */}
        <div className="mb-5">
          <svg
            viewBox="0 0 420 112"
            className="w-[290px] sm:w-[390px] h-auto"
            role="img"
            aria-label="GRIDBREAKER VELOCITY"
          >
            {/* Geometric motorsport slash mark */}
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

        <p className="text-sm sm:text-base text-slate-200/90 max-w-md mb-6 leading-relaxed hud-text-shadow">
          Canyon Vista Circuit · Closed racing loop and open drift plaza.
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

        {/* Single primary Start CTA */}
        <div className="pointer-events-auto flex items-center gap-4">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-9 py-3.5 rounded-lg bg-[#f25c2a] hover:bg-[#ff6e3d] active:scale-[0.98] text-white font-display font-bold text-2xl tracking-wider transition-all cursor-pointer shadow-lg shadow-black/35 focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap shrink-0"
          >
            {selectedMode === GameMode.TimeTrial ? 'Start Time Trial' : 'Enter Free Drive'}
          </button>
        </div>
      </div>

      {/* Quiet borderless control hint in bottom safe margin */}
      <div className="relative z-10 px-6 sm:px-12 lg:px-16 pb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200/80 hud-text-shadow">
        <span>
          WASD / Arrows Drive · Space Handbrake · C Camera · R Restart · P Pause
        </span>
        <span className="hidden sm:inline text-slate-300/70">
          Touch controls appear automatically on mobile
        </span>
      </div>
    </div>
  );
};

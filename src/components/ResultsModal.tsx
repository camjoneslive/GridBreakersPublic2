import React from 'react';
import { HudSnapshot } from '../game/types';
import { formatRaceTime } from './format';

interface ResultsModalProps {
  snap: HudSnapshot;
  onRaceAgain: () => void;
  onFreeDrive: () => void;
  onReturnTitle: () => void;
}

export const ResultsModal: React.FC<ResultsModalProps> = ({
  snap,
  onRaceAgain,
  onFreeDrive,
  onReturnTitle,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/68"
      role="dialog"
      aria-modal="true"
      aria-label="Time trial results"
    >
      <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#0f1620] p-6 shadow-2xl">
        <div className="text-xs font-medium tracking-widest text-amber-300 uppercase">
          Time Trial Complete
        </div>
        <h2 className="font-display font-bold text-4xl text-white mt-0.5">
          {snap.isNewBest ? 'New Best Lap' : 'Finish'}
        </h2>

        <div className="grid grid-cols-2 gap-3 my-5">
          <div className="rounded-lg bg-black/35 border border-white/10 p-3">
            <div className="text-[11px] text-slate-400">Total Time</div>
            <div className="font-mono-num text-xl font-bold text-white mt-0.5">
              {formatRaceTime(snap.totalTime)}
            </div>
          </div>
          <div className="rounded-lg bg-black/35 border border-white/10 p-3">
            <div className="text-[11px] text-slate-400">Best Lap</div>
            <div className="font-mono-num text-xl font-bold text-amber-300 mt-0.5">
              {formatRaceTime(snap.bestLap)}
            </div>
          </div>
        </div>

        <div className="border-t border-white/10 pt-3 mb-5 space-y-1.5">
          {snap.lapTimes.map((t, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between text-sm"
            >
              <span className="text-slate-300">Lap {idx + 1}</span>
              <span className="font-mono-num text-white font-semibold">
                {formatRaceTime(t)}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRaceAgain}
            className="flex-1 py-2.5 rounded-lg bg-[#f25c2a] hover:bg-[#ff6e3d] text-white font-semibold text-sm cursor-pointer transition-colors"
          >
            Race Again
          </button>
          <button
            type="button"
            onClick={onFreeDrive}
            className="flex-1 py-2.5 rounded-lg border border-white/15 hover:bg-white/10 text-white font-semibold text-sm cursor-pointer transition-colors"
          >
            Free Drive
          </button>
        </div>
        <button
          type="button"
          onClick={onReturnTitle}
          className="w-full mt-3 text-xs text-slate-400 hover:text-white cursor-pointer"
        >
          Return to Title
        </button>
      </div>
    </div>
  );
};

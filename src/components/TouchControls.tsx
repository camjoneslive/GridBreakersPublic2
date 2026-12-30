import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface TouchControlsProps {
  onControl: (
    control: 'left' | 'right' | 'throttle' | 'brake' | 'handbrake',
    active: boolean,
  ) => void;
}

interface HoldButtonProps {
  label: string;
  className: string;
  onChange: (active: boolean) => void;
  children: React.ReactNode;
}

const HoldButton: React.FC<HoldButtonProps> = ({
  label,
  className,
  onChange,
  children,
}) => {
  const handleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Fallback if capture unavailable
    }
    onChange(true);
  };

  const handleUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    onChange(false);
  };

  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onPointerLeave={handleUp}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-btn pointer-events-auto select-none flex items-center justify-center rounded-xl border border-white/25 bg-[#0c121a]/75 active:bg-[#f25c2a]/90 active:border-white/50 text-white transition-colors ${className}`}
    >
      {children}
    </button>
  );
};

export const TouchControls: React.FC<TouchControlsProps> = ({ onControl }) => {
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-15 pointer-events-none flex items-end justify-between px-4 pb-4 sm:px-6 sm:pb-6"
      aria-label="Touch driving controls"
    >
      {/* Left Thumb: Steering */}
      <div className="flex items-center gap-3">
        <HoldButton
          label="Steer left"
          className="w-16 h-16 sm:w-20 sm:h-20"
          onChange={(active) => onControl('left', active)}
        >
          <ChevronLeft className="w-9 h-9" />
        </HoldButton>
        <HoldButton
          label="Steer right"
          className="w-16 h-16 sm:w-20 sm:h-20"
          onChange={(active) => onControl('right', active)}
        >
          <ChevronRight className="w-9 h-9" />
        </HoldButton>
      </div>

      {/* Right Thumb: Handbrake, Brake/Reverse, Accelerate */}
      <div className="flex items-end gap-2.5 sm:gap-3">
        <HoldButton
          label="Handbrake"
          className="w-14 h-14 sm:w-16 sm:h-16 text-[11px] font-display font-bold tracking-wider uppercase"
          onChange={(active) => onControl('handbrake', active)}
        >
          HB
        </HoldButton>
        <HoldButton
          label="Brake or reverse"
          className="w-16 h-16 sm:w-18 sm:h-18 text-xs font-display font-bold tracking-wider uppercase bg-[#2a1214]/78 active:bg-red-600/90"
          onChange={(active) => onControl('brake', active)}
        >
          Brake
        </HoldButton>
        <HoldButton
          label="Accelerate"
          className="w-18 h-24 sm:w-20 sm:h-26 text-sm font-display font-bold tracking-wider uppercase bg-[#1f2933]/82 active:bg-[#f25c2a]/92"
          onChange={(active) => onControl('throttle', active)}
        >
          Gas
        </HoldButton>
      </div>
    </div>
  );
};

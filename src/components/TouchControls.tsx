import React, { useCallback, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { TouchControlName } from '../game/types';

interface TouchControlsProps {
  onPointerControl: (
    pointerId: number,
    control: TouchControlName,
    active: boolean,
  ) => void;
  onClearAll: () => void;
}

interface HoldButtonProps {
  control: TouchControlName;
  label: string;
  className: string;
  onPointerChange: (pointerId: number, control: TouchControlName, active: boolean) => void;
  children: React.ReactNode;
}

const HoldButton: React.FC<HoldButtonProps> = ({
  control,
  label,
  className,
  onPointerChange,
  children,
}) => {
  const heldPointersRef = useRef<Set<number>>(new Set());
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const syncVisual = useCallback(() => {
    if (btnRef.current) {
      btnRef.current.dataset.active = heldPointersRef.current.size > 0 ? 'true' : 'false';
    }
  }, []);

  useEffect(() => {
    const clearVisual = () => {
      heldPointersRef.current.clear();
      syncVisual();
    };
    window.addEventListener('blur', clearVisual);
    document.addEventListener('visibilitychange', clearVisual);
    return () => {
      window.removeEventListener('blur', clearVisual);
      document.removeEventListener('visibilitychange', clearVisual);
    };
  }, [syncVisual]);

  const handleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (heldPointersRef.current.has(e.pointerId)) return;
    heldPointersRef.current.add(e.pointerId);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Some embedded browsers restrict capture; fallback listeners still clean up.
    }
    syncVisual();
    onPointerChange(e.pointerId, control, true);
  };

  const releasePointer = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!heldPointersRef.current.has(e.pointerId)) return;
    heldPointersRef.current.delete(e.pointerId);
    syncVisual();
    onPointerChange(e.pointerId, control, false);
  };

  return (
    <button
      ref={btnRef}
      type="button"
      tabIndex={-1}
      data-active="false"
      data-control={control}
      aria-label={label}
      onPointerDown={handleDown}
      onPointerUp={releasePointer}
      onPointerCancel={releasePointer}
      onLostPointerCapture={releasePointer}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-btn pointer-events-auto select-none flex flex-col items-center justify-center rounded-2xl border border-white/28 bg-[#0c121a]/76 text-white shadow-lg shadow-black/35 ${className}`}
    >
      {children}
    </button>
  );
};

export const TouchControls: React.FC<TouchControlsProps> = ({
  onPointerControl,
  onClearAll,
}) => {
  useEffect(() => {
    return () => {
      onClearAll();
    };
  }, [onClearAll]);

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-15 pointer-events-none flex items-end justify-between safe-touch-pad"
      aria-label="Touch driving controls"
    >
      {/* Left Thumb: Large crisp Left / Right steering buttons */}
      <div className="flex items-center gap-2.5 sm:gap-3.5">
        <HoldButton
          control="left"
          label="Steer left"
          className="w-[72px] h-[72px] sm:w-[86px] sm:h-[86px]"
          onPointerChange={onPointerControl}
        >
          <ChevronLeft className="w-10 h-10 sm:w-11 sm:h-11" strokeWidth={2.6} />
        </HoldButton>
        <HoldButton
          control="right"
          label="Steer right"
          className="w-[72px] h-[72px] sm:w-[86px] sm:h-[86px]"
          onPointerChange={onPointerControl}
        >
          <ChevronRight className="w-10 h-10 sm:w-11 sm:h-11" strokeWidth={2.6} />
        </HoldButton>
      </div>

      {/* Right Thumb: Handbrake, Brake / Reverse, Gas */}
      <div className="flex items-end gap-2 sm:gap-3">
        <HoldButton
          control="handbrake"
          label="Handbrake drift"
          className="touch-btn-hb w-[56px] h-[56px] sm:w-[66px] sm:h-[66px] text-xs font-display font-bold tracking-wider uppercase bg-[#2a2212]/78 border-amber-300/35"
          onPointerChange={onPointerControl}
        >
          <span>HB</span>
          <span className="text-[9px] font-sans font-semibold text-amber-200/85 tracking-normal uppercase">
            Drift
          </span>
        </HoldButton>
        <HoldButton
          control="brake"
          label="Brake or reverse"
          className="touch-btn-brake w-[68px] h-[68px] sm:w-[78px] sm:h-[78px] text-xs font-display font-bold tracking-wider uppercase bg-[#2c1215]/80 border-red-300/35"
          onPointerChange={onPointerControl}
        >
          Brake
        </HoldButton>
        <HoldButton
          control="throttle"
          label="Gas accelerate"
          className="w-[74px] h-[94px] sm:w-[86px] sm:h-[108px] text-sm sm:text-base font-display font-bold tracking-wider uppercase bg-[#1b2733]/84 border-orange-300/45"
          onPointerChange={onPointerControl}
        >
          Gas
        </HoldButton>
      </div>
    </div>
  );
};

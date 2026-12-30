import React, { useCallback, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SteeringStyle, TouchControlName } from '../game/types';

interface TouchControlsProps {
  steeringStyle: SteeringStyle;
  onAnalogSteer: (pointerId: number, rawValue: number, active: boolean) => void;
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
      // Embedded browsers may restrict pointer capture; global listeners handle cleanup.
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
      className={`touch-btn pointer-events-auto select-none flex flex-col items-center justify-center rounded-2xl border border-white/28 bg-[#0c121a]/78 text-white shadow-lg shadow-black/35 ${className}`}
    >
      {children}
    </button>
  );
};

interface AnalogSteerSliderProps {
  onAnalogSteer: (pointerId: number, rawValue: number, active: boolean) => void;
}

/**
 * Precision Left-Thumb Horizontal Analog Drag Steering Control.
 * Updates visual puck & fill directly via DOM refs for zero-GC 60fps feedback.
 * Far left = -1.0, Center = 0, Far right = +1.0.
 */
const AnalogSteerSlider: React.FC<AnalogSteerSliderProps> = ({ onAnalogSteer }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const puckRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const originXRef = useRef<number>(0);

  const renderPosition = useCallback((norm: number, active: boolean) => {
    const track = trackRef.current;
    const puck = puckRef.current;
    const fill = fillRef.current;
    if (!track || !puck || !fill) return;
    const clamped = Math.max(-1, Math.min(1, norm));
    track.dataset.active = active ? 'true' : 'false';
    track.setAttribute('aria-valuenow', clamped.toFixed(2));
    // Travel range maps -1..+1 across inner track span (±38% of track width)
    const pct = clamped * 38;
    puck.style.transform = `translate3d(calc(-50% + ${pct.toFixed(2)}%), -50%, 0) scale(${active ? 1.06 : 1})`;
    puck.style.left = '50%';
    puck.style.top = '58%';
    if (clamped >= 0) {
      fill.style.left = '50%';
      fill.style.width = `${(clamped * 38).toFixed(2)}%`;
    } else {
      const w = Math.abs(clamped) * 38;
      fill.style.left = `${(50 - w).toFixed(2)}%`;
      fill.style.width = `${w.toFixed(2)}%`;
    }
    fill.style.opacity = active && Math.abs(clamped) > 0.015 ? '1' : '0';
  }, []);

  const resetSlider = useCallback(() => {
    const pid = activePointerRef.current;
    activePointerRef.current = null;
    if (pid !== null) {
      onAnalogSteer(pid, 0, false);
    }
    renderPosition(0, false);
  }, [onAnalogSteer, renderPosition]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) resetSlider();
    };
    window.addEventListener('blur', resetSlider);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', resetSlider);
      document.removeEventListener('visibilitychange', handleVisibility);
      resetSlider();
    };
  }, [resetSlider]);

  const computeNormFromClientX = (clientX: number): number => {
    const track = trackRef.current;
    if (!track) return 0;
    const rect = track.getBoundingClientRect();
    // Generous half-span travel makes fine 5% adjustments effortless while reaching full lock comfortably
    const halfTravel = Math.max(58, rect.width * 0.40);
    // Relative-to-touchdown centering prevents sudden jumps when thumb lands off-center
    const delta = clientX - originXRef.current;
    return Math.max(-1, Math.min(1, delta / halfTravel));
  };

  const handleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (activePointerRef.current !== null && activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = e.pointerId;
    originXRef.current = e.clientX;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Fallback listeners still release cleanly on pointercancel/blur
    }
    renderPosition(0, true);
    onAnalogSteer(e.pointerId, 0, true);
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const norm = computeNormFromClientX(e.clientX);
    renderPosition(norm, true);
    onAnalogSteer(e.pointerId, norm, true);
  };

  const handleUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerRef.current = null;
    renderPosition(0, false);
    onAnalogSteer(e.pointerId, 0, false);
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={-1}
      data-testid="analog-steer-slider"
      data-active="false"
      aria-label="Steering slider"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={0}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onLostPointerCapture={handleUp}
      onContextMenu={(e) => e.preventDefault()}
      className="analog-steer-zone pointer-events-auto relative select-none w-[204px] sm:w-[244px] h-[78px] sm:h-[88px] rounded-2xl border border-sky-300/32 bg-[#0a121d]/80 shadow-lg shadow-black/45 overflow-hidden flex items-center justify-center pt-3.5"
    >
      {/* Subtle inner groove track */}
      <div className="relative w-[84%] h-[42%] rounded-full border border-white/14 bg-black/38 flex items-center">
        {/* Precision tick marks: -100, -50, 0, +50, +100 */}
        <div className="absolute inset-x-[12%] flex items-center justify-between pointer-events-none">
          <span className="w-[2px] h-3.5 rounded-full bg-white/32" />
          <span className="w-[1.5px] h-2 rounded-full bg-white/22" />
          <span className="w-[2px] h-4 rounded-full bg-sky-300/65" />
          <span className="w-[1.5px] h-2 rounded-full bg-white/22" />
          <span className="w-[2px] h-3.5 rounded-full bg-white/32" />
        </div>

        {/* Dynamic electric-blue deflection fill from center */}
        <div
          ref={fillRef}
          className="absolute top-1/2 -translate-y-1/2 h-[6px] rounded-full bg-gradient-to-r from-[#2563eb] to-[#38bdf8] pointer-events-none"
          style={{ left: '50%', width: '0%', opacity: 0 }}
        />
      </div>

      {/* Edge directional chevrons */}
      <ChevronLeft className="absolute left-1.5 top-[58%] -translate-y-1/2 w-4 h-4 text-sky-200/55 pointer-events-none" />
      <ChevronRight className="absolute right-1.5 top-[58%] -translate-y-1/2 w-4 h-4 text-sky-200/55 pointer-events-none" />

      {/* Center micro-label */}
      <span className="absolute top-1.5 left-1/2 -translate-x-1/2 text-[9px] leading-none font-display font-semibold tracking-[0.22em] text-sky-200/72 uppercase pointer-events-none">
        Steer
      </span>

      {/* Movable thumb puck */}
      <div
        ref={puckRef}
        className="analog-steer-puck absolute w-[44px] h-[44px] sm:w-[48px] sm:h-[48px] rounded-full border-2 border-sky-200/90 bg-gradient-to-b from-[#1d4ed8] to-[#0f2b66] shadow-[0_4px_14px_rgba(29,78,216,0.55)] flex items-center justify-center pointer-events-none"
        style={{ left: '50%', top: '58%', transform: 'translate3d(-50%, -50%, 0)' }}
      >
        <div className="w-1.5 h-4.5 rounded-full bg-white/90" />
      </div>
    </div>
  );
};

export const TouchControls: React.FC<TouchControlsProps> = ({
  steeringStyle,
  onAnalogSteer,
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
      {/* Left Thumb: Precision Analog Drag Steering Slider (or optional button fallback) */}
      {steeringStyle === 'slider' ? (
        <AnalogSteerSlider onAnalogSteer={onAnalogSteer} />
      ) : (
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
      )}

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
          className="w-[74px] h-[94px] sm:w-[86px] sm:h-[108px] text-sm sm:text-base font-display font-bold tracking-wider uppercase bg-[#132138]/84 border-sky-300/45"
          onPointerChange={onPointerControl}
        >
          Gas
        </HoldButton>
      </div>
    </div>
  );
};

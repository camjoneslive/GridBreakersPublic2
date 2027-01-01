import React, { useCallback, useEffect, useRef } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import { SteeringStyle, TouchControlName } from '../game/types';
import {
  computeTrackPuckOffsetPx,
  normalizeHorizontalTrackAxis,
  normalizeVerticalTrackAxis,
  normalizeVirtualStick2D,
} from '../game/steering';

interface TouchControlsProps {
  steeringStyle: SteeringStyle;
  buttonSize: number;
  buttonOpacity: number;
  onAnalogSteer: (pointerId: number, rawValue: number, active: boolean) => void;
  onAnalogPedal: (pointerId: number, rawValue: number, active: boolean) => void;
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
  size: number;
  height?: number;
  opacity: number;
  onPointerChange: (pointerId: number, control: TouchControlName, active: boolean) => void;
  children: React.ReactNode;
}

const HoldButton: React.FC<HoldButtonProps> = ({
  control,
  label,
  className,
  size,
  height = size,
  opacity,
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
      style={{ width: size, height, opacity }}
    >
      {children}
    </button>
  );
};

interface AnalogSteerSliderProps {
  onAnalogSteer: (pointerId: number, rawValue: number, active: boolean) => void;
  opacity: number;
}

/**
 * Left-Thumb Horizontal Analog Drag Steering Control (-1.0 left .. +1.0 right).
 */
const AnalogSteerSlider: React.FC<AnalogSteerSliderProps> = ({ onAnalogSteer, opacity }) => {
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
    const trackW = track.clientWidth || 200;
    const puckW = puck.offsetWidth || 44;
    const offsetPx = computeTrackPuckOffsetPx(clamped, trackW, puckW, 12);
    puck.style.transform = `translate3d(calc(-50% + ${offsetPx.toFixed(1)}px), -50%, 0) scale(${active ? 1.06 : 1})`;
    puck.style.left = '50%';
    puck.style.top = '58%';
    const halfPct = 48;
    if (clamped >= 0) {
      fill.style.left = '50%';
      fill.style.width = `${(clamped * halfPct).toFixed(2)}%`;
    } else {
      const w = Math.abs(clamped) * halfPct;
      fill.style.left = `${(50 - w).toFixed(2)}%`;
      fill.style.width = `${w.toFixed(2)}%`;
    }
    fill.style.opacity = active && Math.abs(clamped) > 0.015 ? '1' : '0';
  }, []);

  const resetSlider = useCallback(() => {
    const pid = activePointerRef.current;
    activePointerRef.current = null;
    if (pid !== null) onAnalogSteer(pid, 0, false);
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

  const computeNorm = (clientX: number): number => {
    const track = trackRef.current;
    if (!track) return 0;
    const rect = track.getBoundingClientRect();
    const puckW = puckRef.current?.offsetWidth || 44;
    return normalizeHorizontalTrackAxis(clientX, rect.left, rect.width, puckW, 12);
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
      // Fallback listeners handle cleanup
    }
    const norm = computeNorm(e.clientX);
    renderPosition(norm, true);
    onAnalogSteer(e.pointerId, norm, true);
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const norm = computeNorm(e.clientX);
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
      className="analog-steer-zone pointer-events-auto relative select-none w-[200px] sm:w-[238px] h-[78px] sm:h-[88px] rounded-2xl border border-sky-300/32 bg-[#0a121d]/80 shadow-lg shadow-black/45 overflow-hidden flex items-center justify-center pt-3.5"
      style={{ opacity }}
    >
      <div className="relative w-[84%] h-[42%] rounded-full border border-white/14 bg-black/38 flex items-center">
        <div className="absolute inset-x-[12%] flex items-center justify-between pointer-events-none">
          <span className="w-[2px] h-3.5 rounded-full bg-white/32" />
          <span className="w-[1.5px] h-2 rounded-full bg-white/22" />
          <span className="w-[2px] h-4 rounded-full bg-sky-300/65" />
          <span className="w-[1.5px] h-2 rounded-full bg-white/22" />
          <span className="w-[2px] h-3.5 rounded-full bg-white/32" />
        </div>
        <div
          ref={fillRef}
          className="absolute top-1/2 -translate-y-1/2 h-[6px] rounded-full bg-gradient-to-r from-[#2563eb] to-[#38bdf8] pointer-events-none"
          style={{ left: '50%', width: '0%', opacity: 0 }}
        />
      </div>

      <ChevronLeft className="absolute left-1.5 top-[58%] -translate-y-1/2 w-4 h-4 text-sky-200/55 pointer-events-none" />
      <ChevronRight className="absolute right-1.5 top-[58%] -translate-y-1/2 w-4 h-4 text-sky-200/55 pointer-events-none" />

      <span className="absolute top-1.5 left-1/2 -translate-x-1/2 text-[9px] leading-none font-display font-semibold tracking-[0.22em] text-sky-200/72 uppercase pointer-events-none">
        Steer
      </span>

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

interface AnalogPedalSliderProps {
  onAnalogPedal: (pointerId: number, rawValue: number, active: boolean) => void;
  opacity: number;
}

/**
 * Right-Thumb Vertical Analog Throttle / Brake Axis.
 * Center = 0 (coasting). Drag UP = 0..100% Throttle. Drag DOWN = 0..100% Brake/Reverse.
 * Mutually exclusive on one smooth axis; zero-GC DOM ref feedback.
 */
const AnalogPedalSlider: React.FC<AnalogPedalSliderProps> = ({ onAnalogPedal, opacity }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const puckRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const readoutRef = useRef<HTMLSpanElement | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const originYRef = useRef<number>(0);

  const renderPosition = useCallback((norm: number, active: boolean) => {
    const track = trackRef.current;
    const puck = puckRef.current;
    const fill = fillRef.current;
    const readout = readoutRef.current;
    if (!track || !puck || !fill || !readout) return;

    const clamped = Math.max(-1, Math.min(1, norm));
    track.dataset.active = active ? 'true' : 'false';
    track.setAttribute('aria-valuenow', clamped.toFixed(2));

    // Pixel-exact vertical travel spanning the ENTIRE visible groove (-1 bottom .. +1 top)
    const trackH = track.clientHeight || 168;
    const puckH = puck.offsetHeight || 36;
    const offsetPx = computeTrackPuckOffsetPx(-clamped, trackH, puckH, 22);
    puck.style.left = '50%';
    puck.style.top = '50%';
    puck.style.transform = `translate3d(-50%, calc(-50% + ${offsetPx.toFixed(1)}px), 0) scale(${active ? 1.05 : 1})`;

    const maxFillPct = 46;
    if (clamped >= 0.02) {
      fill.style.top = `${(50 - clamped * maxFillPct).toFixed(2)}%`;
      fill.style.height = `${(clamped * maxFillPct).toFixed(2)}%`;
      fill.style.background = 'linear-gradient(0deg, #2563eb, #22d3ee)';
      fill.style.opacity = active ? '1' : '0';
      puck.style.borderColor = 'rgba(125, 211, 252, 0.95)';
      readout.textContent = `GAS ${Math.round(clamped * 100)}%`;
      readout.style.color = '#7dd3fc';
    } else if (clamped <= -0.02) {
      const mag = Math.abs(clamped);
      fill.style.top = '50%';
      fill.style.height = `${(mag * maxFillPct).toFixed(2)}%`;
      fill.style.background = 'linear-gradient(180deg, #ef4444, #f97316)';
      fill.style.opacity = active ? '1' : '0';
      puck.style.borderColor = 'rgba(252, 165, 165, 0.95)';
      readout.textContent = `BRK ${Math.round(mag * 100)}%`;
      readout.style.color = '#fca5a5';
    } else {
      fill.style.opacity = '0';
      puck.style.borderColor = 'rgba(226, 232, 240, 0.85)';
      readout.textContent = active ? 'COAST' : 'GAS / BRK';
      readout.style.color = 'rgba(226, 232, 240, 0.72)';
    }
  }, []);

  const resetPedal = useCallback(() => {
    const pid = activePointerRef.current;
    activePointerRef.current = null;
    if (pid !== null) onAnalogPedal(pid, 0, false);
    renderPosition(0, false);
  }, [onAnalogPedal, renderPosition]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) resetPedal();
    };
    window.addEventListener('blur', resetPedal);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', resetPedal);
      document.removeEventListener('visibilitychange', handleVisibility);
      resetPedal();
    };
  }, [resetPedal]);

  const computeNorm = (clientY: number): number => {
    const track = trackRef.current;
    if (!track) return 0;
    const rect = track.getBoundingClientRect();
    const puckH = puckRef.current?.offsetHeight || 36;
    // Full track center-anchored range so touching anywhere & sliding edge-to-edge reaches exact 0..100%!
    return normalizeVerticalTrackAxis(clientY, rect.top, rect.height, puckH, 22);
  };

  const handleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (activePointerRef.current !== null && activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = e.pointerId;
    originYRef.current = e.clientY;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Fallback listeners handle cleanup
    }
    const norm = computeNorm(e.clientY);
    renderPosition(norm, true);
    onAnalogPedal(e.pointerId, norm, true);
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const norm = computeNorm(e.clientY);
    renderPosition(norm, true);
    onAnalogPedal(e.pointerId, norm, true);
  };

  const handleUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerRef.current = null;
    renderPosition(0, false);
    onAnalogPedal(e.pointerId, 0, false);
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={-1}
      data-testid="analog-pedal-slider"
      data-active="false"
      aria-label="Throttle and brake slider"
      aria-orientation="vertical"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={0}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onLostPointerCapture={handleUp}
      onContextMenu={(e) => e.preventDefault()}
      className="analog-steer-zone pointer-events-auto relative select-none w-[82px] sm:w-[92px] h-[168px] sm:h-[190px] rounded-2xl border border-sky-300/32 bg-[#0a121d]/82 shadow-lg shadow-black/45 overflow-hidden flex items-center justify-center"
      style={{ opacity }}
    >
      {/* Top GAS & Bottom BRK directional cues */}
      <div className="absolute top-1.5 inset-x-0 flex flex-col items-center pointer-events-none">
        <ChevronUp className="w-3.5 h-3.5 text-sky-300/80" />
        <span className="text-[8px] font-display font-bold tracking-[0.2em] text-sky-200/80 leading-none uppercase">
          Gas
        </span>
      </div>
      <div className="absolute bottom-1.5 inset-x-0 flex flex-col items-center pointer-events-none">
        <span className="text-[8px] font-display font-bold tracking-[0.2em] text-red-300/80 leading-none uppercase">
          Brk
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-red-300/80" />
      </div>

      <span
        ref={readoutRef}
        className="absolute top-[22px] left-1/2 -translate-x-1/2 z-10 text-[9px] font-mono-num font-bold tracking-wider uppercase text-slate-200/90 pointer-events-none whitespace-nowrap"
      >
        GAS / BRK
      </span>

      {/* Vertical groove track */}
      <div className="relative w-[36%] h-[70%] rounded-full border border-white/14 bg-black/42 flex justify-center">
        {/* Center neutral coast notch */}
        <div className="absolute top-1/2 -translate-y-1/2 inset-x-1 h-[2px] rounded-full bg-white/50 pointer-events-none" />
        <div
          ref={fillRef}
          className="absolute left-1/2 -translate-x-1/2 w-[6px] rounded-full pointer-events-none"
          style={{ top: '50%', height: '0%', opacity: 0 }}
        />
      </div>

      {/* Vertical movable thumb puck */}
      <div
        ref={puckRef}
        className="absolute w-[48px] h-[36px] sm:w-[54px] sm:h-[38px] rounded-xl border-2 border-slate-200/85 bg-gradient-to-b from-[#1e293b] to-[#0f172a] shadow-[0_4px_14px_rgba(0,0,0,0.6)] flex items-center justify-center pointer-events-none"
        style={{ left: '50%', top: '50%', transform: 'translate3d(-50%, -50%, 0)' }}
      >
        <div className="w-6 h-1.5 rounded-full bg-white/85" />
      </div>
    </div>
  );
};

export const TouchControls: React.FC<TouchControlsProps> = ({
  steeringStyle,
  buttonSize,
  buttonOpacity,
  onAnalogSteer,
  onAnalogPedal,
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
      {/* Left Thumb: Horizontal Analog Drag Steering (or Buttons fallback) */}
      {steeringStyle === 'slider' ? (
        <AnalogSteerSlider onAnalogSteer={onAnalogSteer} opacity={buttonOpacity} />
      ) : (
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          <HoldButton
            control="left"
            label="Steer left"
            size={buttonSize}
            opacity={buttonOpacity}
            className="w-[72px] h-[72px] sm:w-[86px] sm:h-[86px]"
            onPointerChange={onPointerControl}
          >
            <ChevronLeft className="w-10 h-10 sm:w-11 sm:h-11" strokeWidth={2.6} />
          </HoldButton>
          <HoldButton
            control="right"
            label="Steer right"
            size={buttonSize}
            opacity={buttonOpacity}
            className="w-[72px] h-[72px] sm:w-[86px] sm:h-[86px]"
            onPointerChange={onPointerControl}
          >
            <ChevronRight className="w-10 h-10 sm:w-11 sm:h-11" strokeWidth={2.6} />
          </HoldButton>
        </div>
      )}

      {/* Right Thumb: Dual-Thumb Vertical Analog Throttle/Brake + Separate HB Drift */}
      {steeringStyle === 'slider' ? (
        <div className="flex items-end gap-2.5 sm:gap-3">
          <HoldButton
            control="handbrake"
            label="Handbrake drift"
            size={buttonSize}
            opacity={buttonOpacity}
            className="touch-btn-hb w-[56px] h-[56px] sm:w-[64px] sm:h-[64px] text-xs font-display font-bold tracking-wider uppercase bg-[#2a2212]/78 border-amber-300/35"
            onPointerChange={onPointerControl}
          >
            <span>HB</span>
            <span className="text-[9px] font-sans font-semibold text-amber-200/85 tracking-normal uppercase">
              Drift
            </span>
          </HoldButton>
          <AnalogPedalSlider onAnalogPedal={onAnalogPedal} opacity={buttonOpacity} />
        </div>
      ) : (
        <div className="flex items-end gap-2 sm:gap-3">
          <HoldButton
            control="handbrake"
            label="Handbrake drift"
            size={buttonSize}
            opacity={buttonOpacity}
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
            size={buttonSize}
            opacity={buttonOpacity}
            className="touch-btn-brake w-[68px] h-[68px] sm:w-[78px] sm:h-[78px] text-xs font-display font-bold tracking-wider uppercase bg-[#2c1215]/80 border-red-300/35"
            onPointerChange={onPointerControl}
          >
            Brake
          </HoldButton>
          <HoldButton
            control="throttle"
            label="Gas accelerate"
            size={buttonSize}
            height={buttonSize * 1.45}
            opacity={buttonOpacity}
            className="w-[74px] h-[94px] sm:w-[86px] sm:h-[108px] text-sm sm:text-base font-display font-bold tracking-wider uppercase bg-[#132138]/84 border-sky-300/45"
            onPointerChange={onPointerControl}
          >
            Gas
          </HoldButton>
        </div>
      )}
    </div>
  );
};
interface AnalogLeanSliderProps {
  onAnalogLean: (pointerId: number, rawValue: number, active: boolean) => void;
  opacity: number;
}

/**
 * Dedicated Dirt Bike Horizontal Analog Lean Control (-1.0 lean left .. +1.0 lean right).
 * Zero-GC DOM ref updates with full pointer cancellation cleanup.
 */
const AnalogLeanSlider: React.FC<AnalogLeanSliderProps> = ({ onAnalogLean, opacity }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const puckRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const readoutRef = useRef<HTMLSpanElement | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const originXRef = useRef<number>(0);

  const renderPosition = useCallback((norm: number, active: boolean) => {
    const track = trackRef.current;
    const puck = puckRef.current;
    const fill = fillRef.current;
    const readout = readoutRef.current;
    if (!track || !puck || !fill || !readout) return;
    const clamped = Math.max(-1, Math.min(1, norm));
    track.dataset.active = active ? 'true' : 'false';
    track.setAttribute('aria-valuenow', clamped.toFixed(2));
    const trackW = track.clientWidth || 200;
    const puckW = puck.offsetWidth || 34;
    const offsetPx = computeTrackPuckOffsetPx(clamped, trackW, puckW, 10);
    puck.style.left = '50%';
    puck.style.top = '59%';
    puck.style.transform = `translate3d(calc(-50% + ${offsetPx.toFixed(1)}px), -50%, 0) rotate(${(clamped * 22).toFixed(1)}deg) scale(${active ? 1.06 : 1})`;
    if (clamped >= 0) {
      fill.style.left = '50%';
      fill.style.width = `${(clamped * 46).toFixed(2)}%`;
    } else {
      const w = Math.abs(clamped) * 46;
      fill.style.left = `${(50 - w).toFixed(2)}%`;
      fill.style.width = `${w.toFixed(2)}%`;
    }
    fill.style.opacity = active && Math.abs(clamped) > 0.015 ? '1' : '0';
    const deg = Math.round(clamped * 42);
    readout.textContent = active && Math.abs(deg) > 1 ? `LEAN ${deg > 0 ? '+' : ''}${deg}°` : 'LEAN';
  }, []);

  const resetSlider = useCallback(() => {
    const pid = activePointerRef.current;
    activePointerRef.current = null;
    if (pid !== null) onAnalogLean(pid, 0, false);
    renderPosition(0, false);
  }, [onAnalogLean, renderPosition]);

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

  const computeNorm = (clientX: number): number => {
    const track = trackRef.current;
    if (!track) return 0;
    const rect = track.getBoundingClientRect();
    const puckW = puckRef.current?.offsetWidth || 34;
    return normalizeHorizontalTrackAxis(clientX, rect.left, rect.width, puckW, 10);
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
      // Fallback listeners handle cleanup
    }
    const norm = computeNorm(e.clientX);
    renderPosition(norm, true);
    onAnalogLean(e.pointerId, norm, true);
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const norm = computeNorm(e.clientX);
    renderPosition(norm, true);
    onAnalogLean(e.pointerId, norm, true);
  };

  const handleUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerRef.current = null;
    renderPosition(0, false);
    onAnalogLean(e.pointerId, 0, false);
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={-1}
      data-testid="analog-lean-slider"
      data-active="false"
      aria-label="Dirt bike lean slider"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={0}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onLostPointerCapture={handleUp}
      onContextMenu={(e) => e.preventDefault()}
      className="analog-steer-zone pointer-events-auto relative select-none w-[200px] sm:w-[238px] h-[54px] sm:h-[60px] rounded-2xl border border-amber-300/40 bg-[#18120a]/82 shadow-lg shadow-black/45 overflow-hidden flex items-center justify-center pt-3"
      style={{ opacity }}
    >
      <div className="relative w-[84%] h-[42%] rounded-full border border-white/14 bg-black/40 flex items-center">
        <div className="absolute inset-x-[12%] flex items-center justify-between pointer-events-none">
          <span className="w-[2px] h-2.5 rounded-full bg-amber-300/40" />
          <span className="w-[1.5px] h-1.5 rounded-full bg-white/20" />
          <span className="w-[2px] h-3 rounded-full bg-amber-300/75" />
          <span className="w-[1.5px] h-1.5 rounded-full bg-white/20" />
          <span className="w-[2px] h-2.5 rounded-full bg-amber-300/40" />
        </div>
        <div
          ref={fillRef}
          className="absolute top-1/2 -translate-y-1/2 h-[5px] rounded-full bg-gradient-to-r from-[#f59e0b] to-[#fb923c] pointer-events-none"
          style={{ left: '50%', width: '0%', opacity: 0 }}
        />
      </div>

      <span
        ref={readoutRef}
        className="absolute top-1 left-1/2 -translate-x-1/2 text-[9px] leading-none font-display font-semibold tracking-[0.2em] text-amber-200/85 uppercase pointer-events-none"
      >
        LEAN
      </span>

      <div
        ref={puckRef}
        className="absolute w-[34px] h-[34px] sm:w-[38px] sm:h-[38px] rounded-full border-2 border-amber-200/90 bg-gradient-to-b from-[#d97706] to-[#78350f] shadow-[0_3px_10px_rgba(217,119,6,0.5)] flex items-center justify-center pointer-events-none"
        style={{ left: '50%', top: '59%', transform: 'translate3d(-50%, -50%, 0)' }}
      >
        <div className="w-1 h-4 rounded-full bg-white/90" />
      </div>
    </div>
  );
};

interface BikeVirtualStick2DProps {
  onAnalogSteer: (pointerId: number, rawValue: number, active: boolean) => void;
  onAnalogLean: (pointerId: number, rawValue: number, active: boolean) => void;
  onRiderWeight?: (rawValue: number) => void;
  opacity: number;
}

/**
 * Unified GTA-style Left-Thumb 2D Virtual Stick for Dirt Bikes:
 * - Horizontal (X): Steering + coordinated motorcycle lean
 * - Vertical (Y): Rider body weight transfer (UP = tuck forward, DOWN = lean back / wheelie)
 */
const BikeVirtualStick2D: React.FC<BikeVirtualStick2DProps> = ({
  onAnalogSteer,
  onAnalogLean,
  onRiderWeight,
  opacity,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const puckRef = useRef<HTMLDivElement | null>(null);
  const readoutRef = useRef<HTMLSpanElement | null>(null);
  const activePointerRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const renderStick = useCallback((nx: number, ny: number, active: boolean) => {
    const pad = padRef.current;
    const puck = puckRef.current;
    const readout = readoutRef.current;
    if (!pad || !puck || !readout) return;
    pad.dataset.active = active ? 'true' : 'false';
    pad.setAttribute('data-steer', nx.toFixed(2));
    pad.setAttribute('data-weight', ny.toFixed(2));
    const padR = (pad.clientWidth || 138) * 0.5;
    const puckR = (puck.offsetWidth || 50) * 0.5;
    const maxPx = Math.max(24, padR - puckR - 6);
    const px = nx * maxPx;
    const py = -ny * maxPx;
    puck.style.transform = `translate3d(calc(-50% + ${px.toFixed(1)}px), calc(-50% + ${py.toFixed(1)}px), 0) scale(${active ? 1.07 : 1})`;
    if (!active) readout.textContent = 'STEER · WT';
    else if (Math.abs(ny) > 0.35 && Math.abs(ny) > Math.abs(nx) * 0.9) {
      readout.textContent = ny > 0 ? 'TUCK FWD' : 'WHEELIE';
    } else if (Math.abs(nx) > 0.08) {
      readout.textContent = `${nx < 0 ? 'L' : 'R'} ${Math.round(Math.abs(nx) * 100)}%`;
    } else {
      readout.textContent = 'CENTER';
    }
  }, []);

  const resetStick = useCallback(() => {
    const pid = activePointerRef.current;
    activePointerRef.current = null;
    if (pid !== null) {
      onAnalogSteer(pid, 0, false);
      onAnalogLean(pid, 0, false);
    }
    onRiderWeight?.(0);
    renderStick(0, 0, false);
  }, [onAnalogSteer, onAnalogLean, onRiderWeight, renderStick]);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden) resetStick();
    };
    window.addEventListener('blur', resetStick);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('blur', resetStick);
      document.removeEventListener('visibilitychange', onVis);
      resetStick();
    };
  }, [resetStick]);

  const computeXY = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return { x: 0, y: 0 };
    const rect = pad.getBoundingClientRect();
    const puckR = (puckRef.current?.offsetWidth || 50) * 0.5;
    const maxRadius = Math.max(28, rect.width * 0.5 - puckR - 6);
    const centerX = originRef.current.x || rect.left + rect.width * 0.5;
    const centerY = originRef.current.y || rect.top + rect.height * 0.5;
    return normalizeVirtualStick2D(clientX, clientY, centerX, centerY, maxRadius);
  };

  return (
    <div
      ref={padRef}
      data-testid="bike-virtual-stick"
      data-active="false"
      role="application"
      aria-label="Dirt bike steering and rider weight stick"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (activePointerRef.current !== null && activePointerRef.current !== e.pointerId) return;
        activePointerRef.current = e.pointerId;
        const rect = e.currentTarget.getBoundingClientRect();
        originRef.current = { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
        const { x, y } = computeXY(e.clientX, e.clientY);
        renderStick(x, y, true);
        onAnalogSteer(e.pointerId, x, true);
        onAnalogLean(e.pointerId, x * 0.85, true);
        onRiderWeight?.(y);
      }}
      onPointerMove={(e) => {
        if (activePointerRef.current !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        const { x, y } = computeXY(e.clientX, e.clientY);
        renderStick(x, y, true);
        onAnalogSteer(e.pointerId, x, true);
        onAnalogLean(e.pointerId, x * 0.85, true);
        onRiderWeight?.(y);
      }}
      onPointerUp={(e) => {
        if (activePointerRef.current !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        resetStick();
      }}
      onPointerCancel={(e) => {
        if (activePointerRef.current === e.pointerId) resetStick();
      }}
      onLostPointerCapture={(e) => {
        if (activePointerRef.current === e.pointerId) resetStick();
      }}
      onContextMenu={(e) => e.preventDefault()}
      className="analog-steer-zone pointer-events-auto relative select-none w-[138px] h-[138px] sm:w-[154px] sm:h-[154px] rounded-full border-2 border-amber-300/42 bg-[#141009]/78 shadow-lg shadow-black/45 flex items-center justify-center"
      style={{ opacity }}
    >
      <div className="absolute inset-4 rounded-full border border-white/15 pointer-events-none" />
      <span ref={readoutRef} className="absolute top-2.5 text-[8px] font-display font-bold tracking-[0.18em] text-amber-200/85 uppercase pointer-events-none">
        STEER · WT
      </span>
      <span className="absolute bottom-2 text-[8px] font-sans font-semibold text-amber-200/55 uppercase pointer-events-none">
        BACK
      </span>
      <div
        ref={puckRef}
        className="absolute left-1/2 top-1/2 w-[50px] h-[50px] sm:w-[56px] sm:h-[56px] rounded-full border-2 border-amber-200/95 bg-gradient-to-b from-[#d97706] to-[#78350f] shadow-[0_4px_14px_rgba(217,119,6,0.55)] pointer-events-none"
        style={{ transform: 'translate3d(-50%, -50%, 0)' }}
      />
    </div>
  );
};

interface DirtBikeTouchControlsProps {
  steeringStyle: SteeringStyle;
  buttonSize: number;
  buttonOpacity: number;
  onAnalogSteer: (pointerId: number, rawValue: number, active: boolean) => void;
  onAnalogPedal: (pointerId: number, rawValue: number, active: boolean) => void;
  onAnalogLean: (pointerId: number, rawValue: number, active: boolean) => void;
  onRiderWeight?: (rawValue: number) => void;
  onBikeShift?: (dir: -1 | 1) => void;
  onPointerControl: (
    pointerId: number,
    control: TouchControlName,
    active: boolean,
  ) => void;
  onClearAll: () => void;
}

export const DirtBikeTouchControls: React.FC<DirtBikeTouchControlsProps> = ({
  steeringStyle,
  buttonSize,
  buttonOpacity,
  onAnalogSteer,
  onAnalogPedal,
  onAnalogLean,
  onRiderWeight,
  onBikeShift,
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
      aria-label="Touch dirt bike controls"
    >
      {/* Left Thumb: Unified 2D Virtual Stick (X = Steer/Lean, Y = Rider Weight / Wheelie) */}
      <div className="flex flex-col items-start gap-1.5">
        {steeringStyle === 'slider' ? (
          <BikeVirtualStick2D
            onAnalogSteer={onAnalogSteer}
            onAnalogLean={onAnalogLean}
            onRiderWeight={onRiderWeight}
            opacity={buttonOpacity}
          />
        ) : (
          <>
            <AnalogLeanSlider onAnalogLean={onAnalogLean} opacity={buttonOpacity} />
            <div className="flex items-center gap-2.5">
              <HoldButton
                control="left"
                label="Steer bike left"
                size={buttonSize}
                opacity={buttonOpacity}
                className="w-[68px] h-[68px] sm:w-[78px] sm:h-[78px]"
                onPointerChange={onPointerControl}
              >
                <ChevronLeft className="w-9 h-9" strokeWidth={2.6} />
              </HoldButton>
              <HoldButton
                control="right"
                label="Steer bike right"
                size={buttonSize}
                opacity={buttonOpacity}
                className="w-[68px] h-[68px] sm:w-[78px] sm:h-[78px]"
                onPointerChange={onPointerControl}
              >
                <ChevronRight className="w-9 h-9" strokeWidth={2.6} />
              </HoldButton>
            </div>
          </>
        )}
      </div>

      {/* Right Thumb: Optional compact Manual Shift + Progressive Throttle/Brake axis */}
      <div className="flex items-end gap-2">
        {onBikeShift && (
          <div className="flex flex-col gap-1.5 pointer-events-auto">
            <button
              type="button"
              aria-label="Shift gear up"
              onPointerDown={(e) => { e.preventDefault(); onBikeShift(1); }}
              className="w-11 h-10 rounded-lg border border-amber-300/45 bg-[#191309]/85 text-amber-200 font-display font-bold text-xs shadow cursor-pointer"
            >
              G+
            </button>
            <button
              type="button"
              aria-label="Shift gear down"
              onPointerDown={(e) => { e.preventDefault(); onBikeShift(-1); }}
              className="w-11 h-10 rounded-lg border border-white/25 bg-[#0f172a]/85 text-slate-200 font-display font-bold text-xs shadow cursor-pointer"
            >
              G-
            </button>
          </div>
        )}
        {steeringStyle === 'slider' ? (
          <AnalogPedalSlider onAnalogPedal={onAnalogPedal} opacity={buttonOpacity} />
        ) : (
          <div className="flex items-end gap-2 sm:gap-3">
            <HoldButton
              control="brake"
              label="Bike brake"
              size={buttonSize}
              opacity={buttonOpacity}
              className="touch-btn-brake w-[68px] h-[68px] sm:w-[78px] sm:h-[78px] text-xs font-display font-bold tracking-wider uppercase bg-[#2c1215]/80 border-red-300/35"
              onPointerChange={onPointerControl}
            >
              Brake
            </HoldButton>
            <HoldButton
              control="throttle"
              label="Bike throttle"
              size={buttonSize}
              height={buttonSize * 1.45}
              opacity={buttonOpacity}
              className="w-[74px] h-[94px] sm:w-[86px] sm:h-[108px] text-sm sm:text-base font-display font-bold tracking-wider uppercase bg-[#1a2210]/84 border-amber-300/50"
              onPointerChange={onPointerControl}
            >
              Gas
            </HoldButton>
          </div>
        )}
      </div>
    </div>
  );
};

import {
  applyPedalAxisCurve,
  applySteeringCurve,
  smoothSteeringInput,
  STEERING_DEFAULTS,
} from './steering';
import { InputState, SteeringStyle, TouchControlName } from './types';

export interface InputCallbacks {
  onToggleCamera: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onStartFromTitle: () => void;
  onSkipCinematic: () => boolean;
  onFirstInteraction: () => void;
  onLabInteract?: () => void;
  onLabCrouch?: () => void;
  onLabProne?: () => void;
  onLabWeaponToggle?: () => void;
}

/**
 * Unified keyboard + dual-thumb multi-touch input hub.
 * Tracks individual pointer IDs independently:
 * - Left thumb: horizontal analog steering (-1..+1) with progressive curve & dead zone
 * - Right thumb: vertical analog pedal axis (+1 gas .. 0 coast .. -1 brake/reverse)
 * - Separate handbrake / drift pointer control
 * - Desktop keyboard controls remain sharp and simultaneously supported
 */
export class InputController {
  private keys = new Set<string>();
  private activePointers = new Map<number, TouchControlName>();
  private manualTouch = new Map<TouchControlName, boolean>();
  private steeringStyle: SteeringStyle = 'slider';
  private steeringDeadZone = STEERING_DEFAULTS.deadZone;

  private analogSteerPointerId: number | null = null;
  private analogSteerRaw = 0;

  private analogPedalPointerId: number | null = null;
  private analogPedalRaw = 0; // +1 = full throttle (up), 0 = coast, -1 = full brake (down)

  private analogLeanPointerId: number | null = null;
  private analogLeanRaw = 0; // -1 = lean left .. +1 = lean right

  private filteredSteer = 0;
  private lastSampleMs = 0;
  private callbacks: InputCallbacks;
  private isTitleActive: () => boolean;
  private attached = false;

  constructor(callbacks: InputCallbacks, isTitleActive: () => boolean) {
    this.callbacks = callbacks;
    this.isTitleActive = isTitleActive;
  }

  public getSteeringStyle(): SteeringStyle {
    return this.steeringStyle;
  }

  public setSteeringStyle(style: SteeringStyle): void {
    this.steeringStyle = style;
    this.clearTouch();
  }

  public setSteeringDeadZone(deadZone: number): void {
    this.steeringDeadZone = Math.max(0, Math.min(0.12, deadZone));
  }

  public attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    window.addEventListener('pointercancel', this.handleGlobalPointerCancel);
  }

  public detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    window.removeEventListener('pointercancel', this.handleGlobalPointerCancel);
    this.clearAll();
  }

  public clearTouch(): void {
    this.activePointers.clear();
    this.manualTouch.clear();
    this.analogSteerPointerId = null;
    this.analogSteerRaw = 0;
    this.analogPedalPointerId = null;
    this.analogPedalRaw = 0;
    this.analogLeanPointerId = null;
    this.analogLeanRaw = 0;
  }

  public clearAll(): void {
    this.keys.clear();
    this.clearTouch();
    this.filteredSteer = 0;
    this.lastSampleMs = 0;
  }

  public setAnalogSteer(pointerId: number, rawValue: number, active: boolean): void {
    if (active) {
      this.callbacks.onFirstInteraction();
      if (this.analogSteerPointerId === null || this.analogSteerPointerId === pointerId) {
        this.analogSteerPointerId = pointerId;
        this.analogSteerRaw = Math.max(-1, Math.min(1, rawValue));
      }
    } else if (this.analogSteerPointerId === pointerId) {
      this.analogSteerPointerId = null;
      this.analogSteerRaw = 0;
    }
  }

  public setAnalogPedal(pointerId: number, rawValue: number, active: boolean): void {
    if (active) {
      this.callbacks.onFirstInteraction();
      if (this.analogPedalPointerId === null || this.analogPedalPointerId === pointerId) {
        this.analogPedalPointerId = pointerId;
        this.analogPedalRaw = Math.max(-1, Math.min(1, rawValue));
      }
    } else if (this.analogPedalPointerId === pointerId) {
      this.analogPedalPointerId = null;
      this.analogPedalRaw = 0;
    }
  }

  public setAnalogLean(pointerId: number, rawValue: number, active: boolean): void {
    if (active) {
      this.callbacks.onFirstInteraction();
      if (this.analogLeanPointerId === null || this.analogLeanPointerId === pointerId) {
        this.analogLeanPointerId = pointerId;
        this.analogLeanRaw = Math.max(-1, Math.min(1, rawValue));
      }
    } else if (this.analogLeanPointerId === pointerId) {
      this.analogLeanPointerId = null;
      this.analogLeanRaw = 0;
    }
  }

  public getAnalogSteerRaw(): number {
    return this.analogSteerRaw;
  }

  public getAnalogPedalRaw(): number {
    return this.analogPedalRaw;
  }

  public getAnalogLeanRaw(): number {
    return this.analogLeanRaw;
  }

  public setTouchPointer(
    pointerId: number,
    control: TouchControlName,
    active: boolean,
  ): void {
    if (active) {
      this.callbacks.onFirstInteraction();
      this.activePointers.set(pointerId, control);
    } else if (this.activePointers.has(pointerId)) {
      this.activePointers.delete(pointerId);
    }
  }

  public setTouchControl(control: TouchControlName, active: boolean): void {
    if (active) this.callbacks.onFirstInteraction();
    this.manualTouch.set(control, active);
  }

  public isTouchControlActive(control: TouchControlName): boolean {
    if (this.manualTouch.get(control)) return true;
    for (const active of this.activePointers.values()) {
      if (active === control) return true;
    }
    return false;
  }

  public isKeyDown(code: string): boolean {
    return this.keys.has(code);
  }

  public getInputState(): InputState {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt =
      this.lastSampleMs > 0
        ? Math.max(0.004, Math.min(0.05, (now - this.lastSampleMs) / 1000))
        : 1 / 60;
    this.lastSampleMs = now;

    const k = this.keys;
    const keyThrottle = k.has('KeyW') || k.has('ArrowUp');
    const keyBrake = k.has('KeyS') || k.has('ArrowDown');
    const keyLeft = k.has('KeyA') || k.has('ArrowLeft');
    const keyRight = k.has('KeyD') || k.has('ArrowRight');
    const touchLeft = this.isTouchControlActive('left');
    const touchRight = this.isTouchControlActive('right');
    const handbrake = k.has('Space') || this.isTouchControlActive('handbrake');

    // Right-thumb vertical analog pedal axis (mutually exclusive gas vs brake)
    let throttle = 0;
    let brake = 0;
    if (keyThrottle || keyBrake) {
      throttle = keyThrottle ? 1 : 0;
      brake = keyBrake ? 1 : 0;
    } else if (this.analogPedalPointerId !== null) {
      const mapped = applyPedalAxisCurve(this.analogPedalRaw);
      throttle = mapped.throttle;
      brake = mapped.brake;
    } else {
      throttle = this.isTouchControlActive('throttle') ? 1 : 0;
      brake = this.isTouchControlActive('brake') ? 1 : 0;
    }

    // Left-thumb horizontal analog steering
    let targetSteer = 0;
    if (keyLeft || keyRight) {
      targetSteer = (keyRight ? 1 : 0) - (keyLeft ? 1 : 0);
    } else if (this.analogSteerPointerId !== null) {
      targetSteer = applySteeringCurve(this.analogSteerRaw, this.steeringDeadZone);
    } else if (touchLeft || touchRight) {
      targetSteer = (touchRight ? 1 : 0) - (touchLeft ? 1 : 0);
    }

    const turnInLambda = this.analogSteerPointerId !== null ? 24.0 : 18.0;
    const returnLambda = 26.0;
    this.filteredSteer = smoothSteeringInput(
      this.filteredSteer,
      targetSteer,
      dt,
      turnInLambda,
      returnLambda,
    );

    return {
      throttle,
      brake,
      steer: this.filteredSteer,
      handbrake,
    };
  }

  private handleGlobalPointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.analogSteerPointerId === e.pointerId) {
      this.analogSteerPointerId = null;
      this.analogSteerRaw = 0;
    }
    if (this.analogPedalPointerId === e.pointerId) {
      this.analogPedalPointerId = null;
      this.analogPedalRaw = 0;
    }
    if (this.analogLeanPointerId === e.pointerId) {
      this.analogLeanPointerId = null;
      this.analogLeanRaw = 0;
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onFirstInteraction();
    const code = e.code;

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) {
      this.keys.add(code);
      return;
    }

    if (this.isTitleActive() && (code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      this.callbacks.onStartFromTitle();
      return;
    }

    if ((code === 'Space' || code === 'Escape') && this.callbacks.onSkipCinematic()) {
      e.preventDefault();
      return;
    }

    if (code === 'KeyC') {
      this.callbacks.onToggleCamera();
    } else if (code === 'KeyP' || code === 'Escape') {
      this.callbacks.onTogglePause();
    } else if (code === 'KeyR') {
      this.callbacks.onRestart();
    } else if (code === 'KeyM') {
      this.callbacks.onToggleMute();
    } else if (code === 'KeyE') {
      this.callbacks.onLabInteract?.();
    } else if (code === 'KeyZ' || code === 'ControlLeft') {
      this.callbacks.onLabCrouch?.();
    } else if (code === 'KeyX') {
      this.callbacks.onLabProne?.();
    } else if (code === 'KeyQ') {
      this.callbacks.onLabWeaponToggle?.();
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.clearAll();
  };

  private handleVisibility = (): void => {
    if (document.hidden) this.clearAll();
  };
}

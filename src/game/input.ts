import { InputState, SteeringStyle, TouchControlName } from './types';

export interface InputCallbacks {
  onToggleCamera: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onStartFromTitle: () => void;
  onFirstInteraction: () => void;
}

/**
 * Unified keyboard + multi-touch input hub.
 * Tracks individual pointer IDs per control so releasing one finger never
 * cancels another simultaneously pressed control, and opposing left/right
 * inputs resolve deterministically to neutral (0).
 */
export class InputController {
  private keys = new Set<string>();
  private activePointers = new Map<number, TouchControlName>();
  private manualTouch = new Map<TouchControlName, boolean>();
  private steeringStyle: SteeringStyle = 'buttons';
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
  }

  public clearAll(): void {
    this.keys.clear();
    this.clearTouch();
  }

  public setTouchPointer(
    pointerId: number,
    control: TouchControlName,
    active: boolean,
  ): void {
    if (active) {
      this.callbacks.onFirstInteraction();
      this.activePointers.set(pointerId, control);
    } else {
      // Only remove if this pointer actually owned a control
      if (this.activePointers.has(pointerId)) {
        this.activePointers.delete(pointerId);
      }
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

  public getInputState(): InputState {
    const k = this.keys;
    const throttle =
      k.has('KeyW') || k.has('ArrowUp') || this.isTouchControlActive('throttle') ? 1 : 0;
    const brake =
      k.has('KeyS') || k.has('ArrowDown') || this.isTouchControlActive('brake') ? 1 : 0;
    const left =
      k.has('KeyA') || k.has('ArrowLeft') || this.isTouchControlActive('left') ? 1 : 0;
    const right =
      k.has('KeyD') || k.has('ArrowRight') || this.isTouchControlActive('right') ? 1 : 0;
    const handbrake =
      k.has('Space') || this.isTouchControlActive('handbrake');

    // Opposing simultaneous left+right inputs cancel cleanly to neutral (0)
    return {
      throttle,
      brake,
      steer: right - left,
      handbrake,
    };
  }

  private handleGlobalPointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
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

    if (code === 'KeyC') {
      this.callbacks.onToggleCamera();
    } else if (code === 'KeyP' || code === 'Escape') {
      this.callbacks.onTogglePause();
    } else if (code === 'KeyR') {
      this.callbacks.onRestart();
    } else if (code === 'KeyM') {
      this.callbacks.onToggleMute();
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

import { InputState } from './types';

export interface InputCallbacks {
  onToggleCamera: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
  onStartFromTitle: () => void;
  onFirstInteraction: () => void;
}

export class InputController {
  private keys = new Set<string>();
  private touch = {
    left: false,
    right: false,
    throttle: false,
    brake: false,
    handbrake: false,
  };
  private callbacks: InputCallbacks;
  private isTitleActive: () => boolean;
  private attached = false;

  constructor(callbacks: InputCallbacks, isTitleActive: () => boolean) {
    this.callbacks = callbacks;
    this.isTitleActive = isTitleActive;
  }

  public attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
  }

  public detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.clearAll();
  }

  public clearAll(): void {
    this.keys.clear();
    this.touch.left = false;
    this.touch.right = false;
    this.touch.throttle = false;
    this.touch.brake = false;
    this.touch.handbrake = false;
  }

  public setTouchControl(
    control: 'left' | 'right' | 'throttle' | 'brake' | 'handbrake',
    active: boolean,
  ): void {
    if (active) this.callbacks.onFirstInteraction();
    this.touch[control] = active;
  }

  public getInputState(): InputState {
    const k = this.keys;
    const throttle =
      k.has('KeyW') || k.has('ArrowUp') || this.touch.throttle ? 1 : 0;
    const brake =
      k.has('KeyS') || k.has('ArrowDown') || this.touch.brake ? 1 : 0;
    const left =
      k.has('KeyA') || k.has('ArrowLeft') || this.touch.left ? 1 : 0;
    const right =
      k.has('KeyD') || k.has('ArrowRight') || this.touch.right ? 1 : 0;
    const handbrake = k.has('Space') || this.touch.handbrake;

    return {
      throttle,
      brake,
      steer: right - left,
      handbrake,
    };
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onFirstInteraction();
    const code = e.code;

    // Prevent browser scrolling on driving keys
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

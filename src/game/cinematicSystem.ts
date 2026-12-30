export type CinematicKind = 'none' | 'transform' | 'stunt_jump' | 'stunt_loop' | 'world_entry';

export interface CinematicState {
  active: boolean;
  kind: CinematicKind;
  elapsed: number;
  duration: number;
  progress: number; // 0..1
  blend: number; // smooth ease-in/out weight 0..1
  label: string;
  phaseText: string;
  skippable: boolean;
}

export interface CinematicCallbacks {
  onComplete?: (kind: CinematicKind) => void;
  onSkip?: (kind: CinematicKind) => void;
}

/**
 * Reusable event-driven cinematic camera & transition controller.
 * Guarantees smooth blend-in/out, safe skip/cancel, and clean state restoration
 * across SHIFT transformations, STUNT WORLDS jumps/loops, and world entries.
 */
export class CinematicController {
  private active = false;
  private kind: CinematicKind = 'none';
  private elapsed = 0;
  private duration = 12;
  private label = '';
  private skippable = true;
  private phaseResolver: ((progress: number) => string) | null = null;
  private callbacks: CinematicCallbacks = {};

  public start(
    kind: CinematicKind,
    duration: number,
    label: string,
    options?: {
      skippable?: boolean;
      phaseResolver?: (progress: number) => string;
      callbacks?: CinematicCallbacks;
    },
  ): void {
    this.active = true;
    this.kind = kind;
    this.elapsed = 0;
    this.duration = Math.max(0.6, duration);
    this.label = label;
    this.skippable = options?.skippable ?? true;
    this.phaseResolver = options?.phaseResolver ?? null;
    this.callbacks = options?.callbacks ?? {};
  }

  public skip(): boolean {
    if (!this.active || !this.skippable) return false;
    const prevKind = this.kind;
    const cb = this.callbacks.onSkip;
    this.cancel();
    cb?.(prevKind);
    return true;
  }

  public cancel(): void {
    this.active = false;
    this.kind = 'none';
    this.elapsed = 0;
    this.label = '';
    this.phaseResolver = null;
    this.callbacks = {};
  }

  public isActive(): boolean {
    return this.active;
  }

  public getState(): CinematicState {
    if (!this.active) {
      return {
        active: false,
        kind: 'none',
        elapsed: 0,
        duration: 0,
        progress: 0,
        blend: 0,
        label: '',
        phaseText: '',
        skippable: false,
      };
    }
    const progress = Math.max(0, Math.min(1, this.elapsed / this.duration));
    // Smooth 12% ease-in and 12% ease-out blend weight for zero camera snapping
    const edge = Math.min(0.14, 0.8 / this.duration);
    const inW = progress < edge ? smoothstep(0, edge, progress) : 1;
    const outW = progress > 1 - edge ? smoothstep(1, 1 - edge, progress) : 1;
    return {
      active: true,
      kind: this.kind,
      elapsed: this.elapsed,
      duration: this.duration,
      progress,
      blend: Math.min(inW, outW),
      label: this.label,
      phaseText: this.phaseResolver ? this.phaseResolver(progress) : '',
      skippable: this.skippable,
    };
  }

  public step(dt: number): CinematicState {
    if (!this.active) return this.getState();
    this.elapsed += Math.max(0, Math.min(0.05, dt));
    if (this.elapsed >= this.duration) {
      const prevKind = this.kind;
      const cb = this.callbacks.onComplete;
      this.cancel();
      cb?.(prevKind);
      return this.getState();
    }
    return this.getState();
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-6) return 1;
  const t = Math.max(0, Math.min(1, (x - edge0) / denom));
  return t * t * (3 - 2 * t);
}

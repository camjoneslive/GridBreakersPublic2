export interface PerfStats {
  fps: number;
  frameMs: number;
  spikes: number;
  renderScale: number;
  drawCalls: number;
  triangles: number;
}

/**
 * Lightweight adaptive frame-time governor with hysteresis.
 * Tracks exponentially smoothed frame times and gently adjusts render scale
 * (0.72..1.0) only after sustained budget pressure so quality never flickers.
 */
export class PerfGovernor {
  private smoothedMs = 16.67;
  private spikes = 0;
  private renderScale = 1.0;
  private slowDuration = 0;
  private fastDuration = 0;
  private cooldown = 0;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.renderScale = 1.0;
      this.slowDuration = 0;
      this.fastDuration = 0;
    }
  }

  public reset(): void {
    this.smoothedMs = 16.67;
    this.spikes = 0;
    this.slowDuration = 0;
    this.fastDuration = 0;
    this.cooldown = 1.5;
  }

  public getRenderScale(): number {
    return this.renderScale;
  }

  /**
   * Records a frame delta in milliseconds and returns true if renderScale changed.
   */
  public recordFrame(rawFrameMs: number, dtSeconds: number, isSoftwareGl: boolean): boolean {
    const clampedMs = Math.max(1, Math.min(200, rawFrameMs));
    this.smoothedMs += (clampedMs - this.smoothedMs) * 0.08;
    if (clampedMs > 42 && !isSoftwareGl) {
      this.spikes += 1;
    }
    if (!this.enabled || isSoftwareGl) return false;

    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dtSeconds);
      return false;
    }

    // Hysteresis thresholds: step down if sustained >25ms (~<40fps), recover if <18ms (~>55fps)
    if (this.smoothedMs > 25.5 && this.renderScale > 0.72) {
      this.slowDuration += dtSeconds;
      this.fastDuration = 0;
      if (this.slowDuration >= 2.2) {
        this.renderScale = Math.max(0.72, Math.round((this.renderScale - 0.08) * 100) / 100);
        this.slowDuration = 0;
        this.cooldown = 3.0;
        return true;
      }
    } else if (this.smoothedMs < 18.2 && this.renderScale < 1.0) {
      this.fastDuration += dtSeconds;
      this.slowDuration = 0;
      if (this.fastDuration >= 4.0) {
        this.renderScale = Math.min(1.0, Math.round((this.renderScale + 0.06) * 100) / 100);
        this.fastDuration = 0;
        this.cooldown = 4.0;
        return true;
      }
    } else {
      this.slowDuration = Math.max(0, this.slowDuration - dtSeconds * 0.5);
      this.fastDuration = Math.max(0, this.fastDuration - dtSeconds * 0.5);
    }
    return false;
  }

  public getStats(drawCalls = 0, triangles = 0): PerfStats {
    const ms = Math.max(1, this.smoothedMs);
    return {
      fps: Math.round(1000 / ms),
      frameMs: Math.round(ms * 10) / 10,
      spikes: this.spikes,
      renderScale: this.renderScale,
      drawCalls,
      triangles,
    };
  }
}

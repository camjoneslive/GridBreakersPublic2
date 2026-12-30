import { SurfaceType, VehicleState } from './types';

export class VehicleAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private muted = false;
  private initialized = false;
  private lastGear = 1;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.32;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Dual-oscillator performance exhaust synth
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 340;
      engFilter.Q.value = 2.6;

      const engGain = ctx.createGain();
      engGain.gain.value = 0.0;
      engFilter.connect(engGain);
      engGain.connect(master);

      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 55;
      oscA.connect(engFilter);

      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 110;
      const bGain = ctx.createGain();
      bGain.gain.value = 0.55;
      oscB.connect(bGain);
      bGain.connect(engFilter);

      oscA.start();
      oscB.start();

      // Filtered white noise loop for tire screech / gravel rumble
      const bufSize = ctx.sampleRate * 1.5;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const screechFilter = ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1650;
      screechFilter.Q.value = 4.2;

      const screechGain = ctx.createGain();
      screechGain.gain.value = 0.0;
      noiseSrc.connect(screechFilter);
      screechFilter.connect(screechGain);
      screechGain.connect(master);
      noiseSrc.start();

      this.engineOscA = oscA;
      this.engineOscB = oscB;
      this.engineFilter = engFilter;
      this.engineGain = engGain;
      this.screechFilter = screechFilter;
      this.screechGain = screechGain;
      this.initialized = true;
    } catch {
      // Audio unavailable (e.g., restricted sandbox)
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.32, this.ctx.currentTime, 0.03);
    }
  }

  public silenceLoops(): void {
    if (!this.ctx || !this.engineGain || !this.screechGain) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.04);
    this.screechGain.gain.setTargetAtTime(0, t, 0.04);
  }

  public update(vehicle: VehicleState, active: boolean): void {
    if (!this.initialized || !this.ctx || !this.engineOscA || !this.engineOscB || !this.engineFilter || !this.engineGain || !this.screechGain || !this.screechFilter) {
      return;
    }
    const t = this.ctx.currentTime;
    if (!active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.06);
      this.screechGain.gain.setTargetAtTime(0, t, 0.06);
      return;
    }

    const rpmNorm = Math.max(0, Math.min(1, (vehicle.rpm - 950) / 7150));
    const baseFreq = 46 + rpmNorm * 145;
    this.engineOscA.frequency.setTargetAtTime(baseFreq, t, 0.035);
    this.engineOscB.frequency.setTargetAtTime(baseFreq * 1.99, t, 0.035);
    this.engineFilter.frequency.setTargetAtTime(240 + rpmNorm * 1150 + vehicle.throttleApplied * 420, t, 0.05);
    this.engineGain.gain.setTargetAtTime(0.08 + rpmNorm * 0.11 + vehicle.throttleApplied * 0.08, t, 0.05);

    // Subtle shift blip on upshift
    if (vehicle.gear !== this.lastGear && vehicle.gear > this.lastGear && vehicle.speedAbs > 5) {
      this.engineGain.gain.setValueAtTime(0.05, t);
    }
    this.lastGear = vehicle.gear;

    // Tire screech on pavement vs lower-frequency rumble on gravel/grass
    const isOffroad = vehicle.surface === SurfaceType.Gravel || vehicle.surface === SurfaceType.Grass;
    const isCurb = vehicle.surface === SurfaceType.Curb && vehicle.speedAbs > 6;
    if (isOffroad && vehicle.speedAbs > 4) {
      this.screechFilter.frequency.setTargetAtTime(260, t, 0.05);
      this.screechFilter.Q.setTargetAtTime(1.1, t, 0.05);
      this.screechGain.gain.setTargetAtTime(Math.min(0.18, vehicle.speedAbs / 120), t, 0.05);
    } else if (isCurb) {
      this.screechFilter.frequency.setTargetAtTime(140, t, 0.04);
      this.screechFilter.Q.setTargetAtTime(2.0, t, 0.04);
      this.screechGain.gain.setTargetAtTime(0.11, t, 0.04);
    } else if (vehicle.slipRatio > 0.22 && vehicle.speedAbs > 4.5) {
      this.screechFilter.frequency.setTargetAtTime(1600 + vehicle.slipRatio * 480, t, 0.04);
      this.screechFilter.Q.setTargetAtTime(4.8, t, 0.04);
      this.screechGain.gain.setTargetAtTime(vehicle.slipRatio * 0.15, t, 0.04);
    } else {
      this.screechGain.gain.setTargetAtTime(0, t, 0.06);
    }
  }

  public playImpact(intensity: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || intensity < 0.08) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    g.gain.setValueAtTime(Math.min(0.55, 0.18 + intensity * 0.4), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  public playBeep(isGo: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, t);
    g.gain.setValueAtTime(0.26, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (isGo ? 0.42 : 0.18));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + (isGo ? 0.45 : 0.2));
  }

  public playLapChime(isFinish: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const notes = isFinish ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = this.ctx.currentTime + i * 0.09;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}

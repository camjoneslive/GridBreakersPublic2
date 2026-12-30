import { SurfaceType, VehicleState } from './types';

function makeSoftClipCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 512;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const k = Math.max(1, amount);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Smooth tanh-style exhaust warmth without harsh digital clipping
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

/**
 * Procedural Naturally Aspirated Free-Flowing Cross-Plane V8 Exhaust Synth.
 * Zero external audio files required; 100% offline-ready and mobile safe.
 *
 * Layers:
 * 1. Sub-order engine foundation (0.5x firing freq -> deep chesty V8 pulse)
 * 2. Cross-plane V8 combustion core (1.0x sawtooth + 1.5x rumble harmonic + 2.0x body)
 * 3. Midrange exhaust growl formant bandpass + gentle saturation WaveShaper
 * 4. High-RPM free-flowing exhaust harmonic roar
 * 5. Throttle-reactive induction / intake air layer
 * 6. Tire scrub, gravel/curb rumble & rain-water spray hiss (stereo blended)
 * Protected by a DynamicsCompressor limiter against clipping.
 */
export class VehicleAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineBus: GainNode | null = null;

  // V8 Oscillators & Shapers
  private subOsc: OscillatorNode | null = null;
  private combOscA: OscillatorNode | null = null;
  private combOscB: OscillatorNode | null = null;
  private combOscC: OscillatorNode | null = null;
  private harmOsc: OscillatorNode | null = null;
  private lopeLfo: OscillatorNode | null = null;
  private lopeDepth: GainNode | null = null;

  private subGain: GainNode | null = null;
  private harmGain: GainNode | null = null;
  private growlFilter: BiquadFilterNode | null = null;
  private exhaustLp: BiquadFilterNode | null = null;
  private exhaustBodyPeak: BiquadFilterNode | null = null;
  private intakeGain: GainNode | null = null;
  private intakeFilter: BiquadFilterNode | null = null;

  // Tire, surface & rain water spray loops
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private tirePanner: StereoPannerNode | null = null;
  private waterGain: GainNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;

  private muted = false;
  private initialized = false;
  private lastThrottle = 0;
  private lastOverrunMs = 0;
  private lastShiftTimer = 0;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Safety limiter prevents digital clipping across phone speakers & headphones
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.knee.value = 12;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.004;
      limiter.release.value = 0.12;
      limiter.connect(ctx.destination);

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(limiter);
      this.masterGain = master;

      // Subtle exhaust stereo bus
      const engineBus = ctx.createGain();
      engineBus.gain.value = 0.0;
      engineBus.connect(master);
      this.engineBus = engineBus;

      // Warm exhaust saturation shaper (gives free-flowing metallic grit!)
      const shaper = ctx.createWaveShaper();
      shaper.curve = makeSoftClipCurve(2.6);
      shaper.oversample = '2x';

      // Rich low-mid exhaust resonance peak (~165 Hz chesty V8 punch)
      const bodyPeak = ctx.createBiquadFilter();
      bodyPeak.type = 'peaking';
      bodyPeak.frequency.value = 165;
      bodyPeak.Q.value = 1.4;
      bodyPeak.gain.value = 5.5;
      this.exhaustBodyPeak = bodyPeak;

      // Main dynamic exhaust tone lowpass
      const exhaustLp = ctx.createBiquadFilter();
      exhaustLp.type = 'lowpass';
      exhaustLp.frequency.value = 460;
      exhaustLp.Q.value = 1.8;
      this.exhaustLp = exhaustLp;

      // Midrange exhaust growl formant bandpass
      const growlFilter = ctx.createBiquadFilter();
      growlFilter.type = 'bandpass';
      growlFilter.frequency.value = 340;
      growlFilter.Q.value = 1.65;
      this.growlFilter = growlFilter;

      const growlGain = ctx.createGain();
      growlGain.gain.value = 0.62;

      shaper.connect(bodyPeak);
      bodyPeak.connect(exhaustLp);
      exhaustLp.connect(engineBus);

      shaper.connect(growlFilter);
      growlFilter.connect(growlGain);
      growlGain.connect(engineBus);

      // Layer 1: Low-frequency engine foundation (sub-harmonic crank throb)
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.value = 28;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.42;
      subOsc.connect(subGain);
      subGain.connect(engineBus);
      this.subOsc = subOsc;
      this.subGain = subGain;

      // Layer 2: Cross-plane V8 firing triad (1.0x primary, 1.5x uneven rumble, 2.0x body)
      const combOscA = ctx.createOscillator();
      combOscA.type = 'sawtooth';
      combOscA.frequency.value = 36;
      const gA = ctx.createGain();
      gA.gain.value = 0.56;
      combOscA.connect(gA);
      gA.connect(shaper);

      const combOscB = ctx.createOscillator();
      combOscB.type = 'sawtooth';
      combOscB.frequency.value = 54; // 1.5x cross-plane V8 lope interval
      const gB = ctx.createGain();
      gB.gain.value = 0.34;
      combOscB.connect(gB);
      gB.connect(shaper);

      const combOscC = ctx.createOscillator();
      combOscC.type = 'triangle';
      combOscC.frequency.value = 72; // 2.0x exhaust pulse fundamental
      const gC = ctx.createGain();
      gC.gain.value = 0.38;
      combOscC.connect(gC);
      gC.connect(shaper);

      this.combOscA = combOscA;
      this.combOscB = combOscB;
      this.combOscC = combOscC;

      // Layer 4: Upper harmonic free-flowing V8 roar (opens up high RPM)
      const harmOsc = ctx.createOscillator();
      harmOsc.type = 'sawtooth';
      harmOsc.frequency.value = 144;
      const harmBp = ctx.createBiquadFilter();
      harmBp.type = 'bandpass';
      harmBp.frequency.value = 980;
      harmBp.Q.value = 1.9;
      const harmGain = ctx.createGain();
      harmGain.gain.value = 0.04;
      harmOsc.connect(harmBp);
      harmBp.connect(harmGain);
      harmGain.connect(engineBus);
      this.harmOsc = harmOsc;
      this.harmGain = harmGain;

      // Subtle idle lope modulation (gives organic burble at low RPM)
      const lopeLfo = ctx.createOscillator();
      lopeLfo.type = 'sine';
      lopeLfo.frequency.value = 8.2;
      const lopeDepth = ctx.createGain();
      lopeDepth.gain.value = 0.08;
      lopeLfo.connect(lopeDepth);
      lopeDepth.connect(gA.gain);
      this.lopeLfo = lopeLfo;
      this.lopeDepth = lopeDepth;

      // Shared seamless pink-tinted noise buffer for induction, rain water & tire scrub
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99 * b0 + white * 0.08;
        b1 = 0.92 * b1 + white * 0.14;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + white * 0.25) * 1.4));
      }

      // Layer 5: Throttle-responsive intake / induction air rush
      const intakeSrc = ctx.createBufferSource();
      intakeSrc.buffer = noiseBuf;
      intakeSrc.loop = true;
      const intakeFilter = ctx.createBiquadFilter();
      intakeFilter.type = 'bandpass';
      intakeFilter.frequency.value = 650;
      intakeFilter.Q.value = 1.2;
      const intakeGain = ctx.createGain();
      intakeGain.gain.value = 0;
      intakeSrc.connect(intakeFilter);
      intakeFilter.connect(intakeGain);
      intakeGain.connect(engineBus);
      this.intakeFilter = intakeFilter;
      this.intakeGain = intakeGain;

      // Layer 6a: Tire scrub / gravel / curb rumble with gentle lateral stereo pan
      const screechSrc = ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;
      const screechFilter = ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1520;
      screechFilter.Q.value = 4.2;
      const screechGain = ctx.createGain();
      screechGain.gain.value = 0;
      const tirePanner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      screechSrc.connect(screechFilter);
      screechFilter.connect(screechGain);
      if (tirePanner) {
        screechGain.connect(tirePanner);
        tirePanner.connect(master);
      } else {
        screechGain.connect(master);
      }
      this.screechFilter = screechFilter;
      this.screechGain = screechGain;
      this.tirePanner = tirePanner;

      // Layer 6b: Wet asphalt rain tire-water interaction hiss
      const waterSrc = ctx.createBufferSource();
      waterSrc.buffer = noiseBuf;
      waterSrc.loop = true;
      const waterFilter = ctx.createBiquadFilter();
      waterFilter.type = 'bandpass';
      waterFilter.frequency.value = 2100;
      waterFilter.Q.value = 0.85;
      const waterGain = ctx.createGain();
      waterGain.gain.value = 0;
      waterSrc.connect(waterFilter);
      waterFilter.connect(waterGain);
      waterGain.connect(master);
      this.waterFilter = waterFilter;
      this.waterGain = waterGain;

      subOsc.start();
      combOscA.start();
      combOscB.start();
      combOscC.start();
      harmOsc.start();
      lopeLfo.start();
      intakeSrc.start();
      screechSrc.start();
      waterSrc.start();

      this.initialized = true;
    } catch {
      // Audio unavailable in restricted sandbox
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.03);
    }
  }

  public silenceLoops(): void {
    if (!this.ctx || !this.engineBus || !this.screechGain || !this.waterGain) return;
    const t = this.ctx.currentTime;
    this.engineBus.gain.setTargetAtTime(0, t, 0.045);
    this.screechGain.gain.setTargetAtTime(0, t, 0.045);
    this.waterGain.gain.setTargetAtTime(0, t, 0.045);
  }

  /** Occasional subtle exhaust overrun burble when lifting off throttle at high RPM. */
  private triggerOverrunBurble(intensity: number): void {
    if (!this.ctx || !this.engineBus || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.lastOverrunMs < 850) return;
    this.lastOverrunMs = nowMs;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(112 + Math.random() * 28, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.09);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(Math.min(0.16, 0.06 + intensity * 0.1), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.engineBus);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  public update(vehicle: VehicleState, active: boolean): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.engineBus ||
      !this.subOsc ||
      !this.combOscA ||
      !this.combOscB ||
      !this.combOscC ||
      !this.harmOsc ||
      !this.subGain ||
      !this.harmGain ||
      !this.growlFilter ||
      !this.exhaustLp ||
      !this.exhaustBodyPeak ||
      !this.intakeGain ||
      !this.intakeFilter ||
      !this.lopeLfo ||
      !this.lopeDepth ||
      !this.screechGain ||
      !this.screechFilter ||
      !this.waterGain ||
      !this.waterFilter
    ) {
      return;
    }

    const t = this.ctx.currentTime;
    if (!active || this.muted) {
      this.engineBus.gain.setTargetAtTime(0, t, 0.06);
      this.screechGain.gain.setTargetAtTime(0, t, 0.06);
      this.waterGain.gain.setTargetAtTime(0, t, 0.06);
      return;
    }

    // Real V8 fundamental derived directly from simulated RPM (cross-plane 4-stroke)
    const rpmClamped = Math.max(950, Math.min(8200, vehicle.rpm));
    const rpmNorm = (rpmClamped - 950) / 7250;
    const throttle = vehicle.throttleApplied;

    // Firing frequency scales authentically from ~34 Hz idle rumble up to ~195 Hz redline roar
    const coreFreq = 34 + Math.pow(rpmNorm, 1.04) * 158;
    const idleFactor = Math.max(0, 1 - rpmNorm * 3.8);

    // Subtle rev limiter shimmer right at max RPM
    const limiterHit = rpmClamped > 7920 && throttle > 0.7 ? (Math.sin(t * 95) > 0 ? 0.55 : 1.0) : 1.0;

    // Real gear-shift ignition-cut dip on upshift / subtle rev-match blip on downshift
    let shiftGainMult = 1.0;
    let shiftFreqBoost = 1.0;
    if (vehicle.shiftTimer > 0) {
      if (vehicle.shiftDir === 1) {
        shiftGainMult = 0.42; // brief free-flowing upshift bark cut
      } else if (vehicle.shiftDir === -1) {
        shiftFreqBoost = 1.08; // rev-matched downshift blip
      }
    } else if (this.lastShiftTimer > 0 && vehicle.shiftDir === 0) {
      shiftGainMult = 1.08; // crisp post-shift exhaust snap-back
    }
    this.lastShiftTimer = vehicle.shiftTimer;

    this.subOsc.frequency.setTargetAtTime(coreFreq * 0.5 * shiftFreqBoost, t, 0.025);
    this.combOscA.frequency.setTargetAtTime(coreFreq * shiftFreqBoost, t, 0.022);
    this.combOscB.frequency.setTargetAtTime(coreFreq * 1.498 * shiftFreqBoost, t, 0.022);
    this.combOscC.frequency.setTargetAtTime(coreFreq * 2.005 * shiftFreqBoost, t, 0.022);
    this.harmOsc.frequency.setTargetAtTime(coreFreq * 3.98 * shiftFreqBoost, t, 0.022);

    // Organic idle lope pulses slow & deepen at idle, vanish smoothly above ~2,600 RPM
    this.lopeLfo.frequency.setTargetAtTime(7.2 + rpmNorm * 8, t, 0.06);
    this.lopeDepth.gain.setTargetAtTime(0.11 * idleFactor + 0.015, t, 0.05);

    // Dynamic tone shaping: deep chesty idle -> growling midrange -> aggressive open-pipe scream
    const lpCutoff = 260 + rpmNorm * 1450 + throttle * 680;
    const growlFreq = 220 + rpmNorm * 880 + throttle * 240;
    this.exhaustLp.frequency.setTargetAtTime(lpCutoff, t, 0.035);
    this.growlFilter.frequency.setTargetAtTime(growlFreq, t, 0.035);
    this.exhaustBodyPeak.frequency.setTargetAtTime(135 + rpmNorm * 130, t, 0.04);

    // Layer gains balance load, throttle deceleration, and RPM roar
    this.subGain.gain.setTargetAtTime(0.46 - rpmNorm * 0.14 + throttle * 0.12, t, 0.04);
    this.harmGain.gain.setTargetAtTime(
      Math.max(0.015, Math.pow(rpmNorm, 1.8) * (0.14 + throttle * 0.22)),
      t,
      0.035,
    );

    // Intake air rush responds immediately to pedal stomp
    this.intakeFilter.frequency.setTargetAtTime(480 + rpmNorm * 1400, t, 0.04);
    this.intakeGain.gain.setTargetAtTime(0.015 + throttle * (0.06 + rpmNorm * 0.14), t, 0.03);

    // Overall engine bus level (smooth deceleration rumble, never silent on lift-off!)
    const targetBus = (0.14 + rpmNorm * 0.22 + throttle * 0.18) * shiftGainMult * limiterHit;
    this.engineBus.gain.setTargetAtTime(targetBus, t, 0.028);

    // Subtle occasional overrun burble ONLY on quick lift-off from high RPM & load
    if (this.lastThrottle - throttle > 0.35 && rpmNorm > 0.42 && vehicle.speedAbs > 10) {
      this.triggerOverrunBurble(rpmNorm);
    }
    this.lastThrottle = throttle;

    // Surface, tire scrub & rain-water spray audio
    const isOffroad =
      vehicle.surface === SurfaceType.Gravel || vehicle.surface === SurfaceType.Grass;
    const isCurb = vehicle.surface === SurfaceType.Curb && vehicle.speedAbs > 6;
    const onWetPavement =
      vehicle.surface === SurfaceType.Asphalt ||
      vehicle.surface === SurfaceType.Skidpad ||
      vehicle.surface === SurfaceType.Curb;

    if (this.tirePanner) {
      const pan = Math.max(-0.55, Math.min(0.55, vehicle.lateralSpeed * 0.06));
      this.tirePanner.pan.setTargetAtTime(pan, t, 0.06);
    }

    if (isOffroad && vehicle.speedAbs > 4) {
      this.screechFilter.frequency.setTargetAtTime(240, t, 0.05);
      this.screechFilter.Q.setTargetAtTime(1.1, t, 0.05);
      this.screechGain.gain.setTargetAtTime(Math.min(0.18, vehicle.speedAbs / 110), t, 0.05);
    } else if (isCurb) {
      this.screechFilter.frequency.setTargetAtTime(135, t, 0.04);
      this.screechFilter.Q.setTargetAtTime(2.0, t, 0.04);
      this.screechGain.gain.setTargetAtTime(0.12, t, 0.04);
    } else if (vehicle.slipRatio > 0.18 && vehicle.speedAbs > 4.5) {
      this.screechFilter.frequency.setTargetAtTime(1350 + vehicle.slipRatio * 540, t, 0.04);
      this.screechFilter.Q.setTargetAtTime(4.2, t, 0.04);
      this.screechGain.gain.setTargetAtTime(vehicle.slipRatio * 0.14, t, 0.04);
    } else {
      this.screechGain.gain.setTargetAtTime(0, t, 0.06);
    }

    // Subtle rain tire-water hiss scales naturally with speed on wet urban tarmac
    if (onWetPavement && vehicle.speedAbs > 5) {
      const spdNorm = Math.min(1, vehicle.speedAbs / 60);
      this.waterFilter.frequency.setTargetAtTime(1600 + spdNorm * 1400, t, 0.08);
      this.waterGain.gain.setTargetAtTime(spdNorm * 0.075, t, 0.08);
    } else {
      this.waterGain.gain.setTargetAtTime(0, t, 0.08);
    }
  }

  public playImpact(intensity: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || intensity < 0.08) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(128, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.18);
    g.gain.setValueAtTime(Math.min(0.55, 0.18 + intensity * 0.42), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  public playBeep(isGo: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, t);
    g.gain.setValueAtTime(0.24, t);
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
      g.gain.setValueAtTime(0.2, t);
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

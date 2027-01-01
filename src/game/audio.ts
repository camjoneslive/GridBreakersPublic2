import { SurfaceType, VehicleState } from './types';
import { EngineInduction, INDUCTION_SPECS } from './vehicleConfig';

function makeSoftClipCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 512;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const k = Math.max(1, amount);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

/**
 * Procedural Offline Web Audio Engine for VX-01:
 * Supports three distinct, synchronized induction identities:
 * 1. Naturally Aspirated V8: crisp cross-plane rumble & free-flowing 8,200 RPM scream
 * 2. Twin-Turbo V8: rising exhaust-driven turbo spool whistle + genuine BOV/wastegate flutter on lift/shift
 * 3. Supercharged V8: belt-driven positive-displacement gear whine tracking RPM directly
 * Protected by a DynamicsCompressor safety limiter.
 */
export class VehicleAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineBus: GainNode | null = null;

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

  // Induction layers (mutually switched by EngineInduction config)
  private turboWhistleOsc: OscillatorNode | null = null;
  private turboWhistleGain: GainNode | null = null;
  private turboAirGain: GainNode | null = null;
  private turboAirFilter: BiquadFilterNode | null = null;

  private scWhineOscA: OscillatorNode | null = null;
  private scWhineOscB: OscillatorNode | null = null;
  private scWhineGain: GainNode | null = null;
  private scWhineFilter: BiquadFilterNode | null = null;

  // Surface & rain water spray
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private tirePanner: StereoPannerNode | null = null;
  private waterGain: GainNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;

  private induction: EngineInduction = 'na';
  private vehicleProfile: 'car' | 'dirtbike' | 'warhawk' = 'car';
  private cameraBlend: 'chase' | 'hood' | 'cockpit' | 'gunner' = 'chase';
  private muted = false;
  private initialized = false;
  private lastThrottle = 0;
  private lastBoost = 0;
  private lastOverrunMs = 0;
  private lastBovMs = 0;
  private lastShiftTimer = 0;

  public setInduction(induction: EngineInduction): void {
    this.induction = induction;
  }

  public setVehicleProfile(profile: 'car' | 'dirtbike' | 'warhawk'): void {
    this.vehicleProfile = profile;
  }

  public setCameraBlend(mode: 'chase' | 'hood' | 'cockpit' | 'gunner'): void {
    this.cameraBlend = mode;
  }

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

      const engineBus = ctx.createGain();
      engineBus.gain.value = 0.0;
      engineBus.connect(master);
      this.engineBus = engineBus;

      const shaper = ctx.createWaveShaper();
      shaper.curve = makeSoftClipCurve(2.6);
      shaper.oversample = '2x';

      const bodyPeak = ctx.createBiquadFilter();
      bodyPeak.type = 'peaking';
      bodyPeak.frequency.value = 165;
      bodyPeak.Q.value = 1.4;
      bodyPeak.gain.value = 5.5;
      this.exhaustBodyPeak = bodyPeak;

      const exhaustLp = ctx.createBiquadFilter();
      exhaustLp.type = 'lowpass';
      exhaustLp.frequency.value = 460;
      exhaustLp.Q.value = 1.8;
      this.exhaustLp = exhaustLp;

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

      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.value = 28;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.42;
      subOsc.connect(subGain);
      subGain.connect(engineBus);
      this.subOsc = subOsc;
      this.subGain = subGain;

      const combOscA = ctx.createOscillator();
      combOscA.type = 'sawtooth';
      combOscA.frequency.value = 36;
      const gA = ctx.createGain();
      gA.gain.value = 0.56;
      combOscA.connect(gA);
      gA.connect(shaper);

      const combOscB = ctx.createOscillator();
      combOscB.type = 'sawtooth';
      combOscB.frequency.value = 54;
      const gB = ctx.createGain();
      gB.gain.value = 0.34;
      combOscB.connect(gB);
      gB.connect(shaper);

      const combOscC = ctx.createOscillator();
      combOscC.type = 'triangle';
      combOscC.frequency.value = 72;
      const gC = ctx.createGain();
      gC.gain.value = 0.38;
      combOscC.connect(gC);
      gC.connect(shaper);

      this.combOscA = combOscA;
      this.combOscB = combOscB;
      this.combOscC = combOscC;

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

      const lopeLfo = ctx.createOscillator();
      lopeLfo.type = 'sine';
      lopeLfo.frequency.value = 8.2;
      const lopeDepth = ctx.createGain();
      lopeDepth.gain.value = 0.08;
      lopeLfo.connect(lopeDepth);
      lopeDepth.connect(gA.gain);
      this.lopeLfo = lopeLfo;
      this.lopeDepth = lopeDepth;

      // Shared seamless pink-tinted noise buffer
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

      // Twin-Turbo spool whistle + high-pressure compressor whoosh
      const turboWhistleOsc = ctx.createOscillator();
      turboWhistleOsc.type = 'sine';
      turboWhistleOsc.frequency.value = 1800;
      const turboWhistleGain = ctx.createGain();
      turboWhistleGain.gain.value = 0;
      turboWhistleOsc.connect(turboWhistleGain);
      turboWhistleGain.connect(engineBus);
      this.turboWhistleOsc = turboWhistleOsc;
      this.turboWhistleGain = turboWhistleGain;

      const turboAirSrc = ctx.createBufferSource();
      turboAirSrc.buffer = noiseBuf;
      turboAirSrc.loop = true;
      const turboAirFilter = ctx.createBiquadFilter();
      turboAirFilter.type = 'bandpass';
      turboAirFilter.frequency.value = 2600;
      turboAirFilter.Q.value = 3.2;
      const turboAirGain = ctx.createGain();
      turboAirGain.gain.value = 0;
      turboAirSrc.connect(turboAirFilter);
      turboAirFilter.connect(turboAirGain);
      turboAirGain.connect(engineBus);
      this.turboAirFilter = turboAirFilter;
      this.turboAirGain = turboAirGain;

      // Supercharger belt-driven mechanical whine (two detuned gear harmonics)
      const scWhineOscA = ctx.createOscillator();
      scWhineOscA.type = 'sawtooth';
      scWhineOscA.frequency.value = 920;
      const scWhineOscB = ctx.createOscillator();
      scWhineOscB.type = 'triangle';
      scWhineOscB.frequency.value = 1380;
      const scWhineFilter = ctx.createBiquadFilter();
      scWhineFilter.type = 'bandpass';
      scWhineFilter.frequency.value = 1400;
      scWhineFilter.Q.value = 2.8;
      const scWhineGain = ctx.createGain();
      scWhineGain.gain.value = 0;
      scWhineOscA.connect(scWhineFilter);
      scWhineOscB.connect(scWhineFilter);
      scWhineFilter.connect(scWhineGain);
      scWhineGain.connect(engineBus);
      this.scWhineOscA = scWhineOscA;
      this.scWhineOscB = scWhineOscB;
      this.scWhineFilter = scWhineFilter;
      this.scWhineGain = scWhineGain;

      // Tire scrub / gravel / curb rumble with gentle lateral stereo pan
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

      // Rain / wet asphalt spray hiss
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
      turboWhistleOsc.start();
      turboAirSrc.start();
      scWhineOscA.start();
      scWhineOscB.start();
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

  /** Distinct Twin-Turbo blow-off / wastegate flutter fired only on throttle lift or upshift under real boost. */
  private triggerBlowOffValve(boostNorm: number): void {
    if (!this.ctx || !this.masterGain || this.muted || boostNorm < 0.25) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBovMs < 480) return;
    this.lastBovMs = nowMs;

    const t = this.ctx.currentTime;
    // 3 quick decaying flutter chirps (classic twin-turbo stututu)
    const pulses = [0, 0.075, 0.145];
    for (let i = 0; i < pulses.length; i++) {
      const start = t + pulses[i];
      const dur = 0.065;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2700 - i * 320, start);
      osc.frequency.exponentialRampToValueAtTime(1250 - i * 160, start + dur);
      const amp = Math.min(0.16, (0.08 + boostNorm * 0.12) * (1 - i * 0.28));
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(amp, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + dur + 0.01);
    }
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
      !this.waterFilter ||
      !this.turboWhistleOsc ||
      !this.turboWhistleGain ||
      !this.turboAirFilter ||
      !this.turboAirGain ||
      !this.scWhineOscA ||
      !this.scWhineOscB ||
      !this.scWhineFilter ||
      !this.scWhineGain
    ) {
      return;
    }

    const t = this.ctx.currentTime;
    if (!active || this.muted) {
      this.engineBus.gain.setTargetAtTime(0, t, 0.06);
      this.screechGain.gain.setTargetAtTime(0, t, 0.06);
      this.waterGain.gain.setTargetAtTime(0, t, 0.06);
      this.turboWhistleGain.gain.setTargetAtTime(0, t, 0.04);
      this.turboAirGain.gain.setTargetAtTime(0, t, 0.04);
      this.scWhineGain.gain.setTargetAtTime(0, t, 0.04);
      return;
    }

    const rpmClamped = Math.max(950, Math.min(8200, vehicle.rpm));
    const rpmNorm = (rpmClamped - 950) / 7250;
    const throttle = vehicle.throttleApplied;
    const spec = INDUCTION_SPECS[this.induction];
    const boostNorm = spec.maxBoostBar > 0 ? Math.min(1, vehicle.boostBar / spec.maxBoostBar) : 0;

    // Slight induction character differentiation in exhaust pitch/timbre
    const baseFreqMult = this.induction === 'turbo' ? 0.94 : this.induction === 'supercharged' ? 1.03 : 1.0;
    const coreFreq = (34 + Math.pow(rpmNorm, 1.04) * 158) * baseFreqMult;
    const idleFactor = Math.max(0, 1 - rpmNorm * 3.8);
    const limiterHit = rpmClamped > 7920 && throttle > 0.7 ? (Math.sin(t * 95) > 0 ? 0.55 : 1.0) : 1.0;

    let shiftGainMult = 1.0;
    let shiftFreqBoost = 1.0;
    if (vehicle.shiftTimer > 0) {
      if (vehicle.shiftDir === 1) {
        shiftGainMult = 0.42;
        if (this.induction === 'turbo' && this.lastShiftTimer === 0 && boostNorm > 0.25) {
          this.triggerBlowOffValve(boostNorm);
        }
      } else if (vehicle.shiftDir === -1) {
        shiftFreqBoost = 1.08;
      }
    } else if (this.lastShiftTimer > 0 && vehicle.shiftDir === 0) {
      shiftGainMult = 1.08;
    }
    this.lastShiftTimer = vehicle.shiftTimer;

    this.subOsc.frequency.setTargetAtTime(coreFreq * 0.5 * shiftFreqBoost, t, 0.025);
    this.combOscA.frequency.setTargetAtTime(coreFreq * shiftFreqBoost, t, 0.022);
    this.combOscB.frequency.setTargetAtTime(coreFreq * 1.498 * shiftFreqBoost, t, 0.022);
    this.combOscC.frequency.setTargetAtTime(coreFreq * 2.005 * shiftFreqBoost, t, 0.022);
    this.harmOsc.frequency.setTargetAtTime(coreFreq * 3.98 * shiftFreqBoost, t, 0.022);

    this.lopeLfo.frequency.setTargetAtTime(7.2 + rpmNorm * 8, t, 0.06);
    this.lopeDepth.gain.setTargetAtTime(0.11 * idleFactor + 0.015, t, 0.05);

    const lpCutoff =
      (this.induction === 'turbo' ? 230 : 260) +
      rpmNorm * (this.induction === 'na' ? 1580 : 1320) +
      throttle * 680 +
      boostNorm * 320;
    this.exhaustLp.frequency.setTargetAtTime(lpCutoff, t, 0.035);
    this.growlFilter.frequency.setTargetAtTime(220 + rpmNorm * 880 + throttle * 240, t, 0.035);
    this.exhaustBodyPeak.frequency.setTargetAtTime(135 + rpmNorm * 130, t, 0.04);

    this.subGain.gain.setTargetAtTime(0.46 - rpmNorm * 0.14 + throttle * 0.12 + (this.induction === 'turbo' ? 0.08 : 0), t, 0.04);
    this.harmGain.gain.setTargetAtTime(
      Math.max(0.015, Math.pow(rpmNorm, 1.8) * (this.induction === 'na' ? 0.18 + throttle * 0.25 : 0.11 + throttle * 0.18)),
      t,
      0.035,
    );

    this.intakeFilter.frequency.setTargetAtTime(480 + rpmNorm * 1400, t, 0.04);
    this.intakeGain.gain.setTargetAtTime(0.015 + throttle * (0.06 + rpmNorm * 0.14), t, 0.03);

    // Distinct Twin-Turbo spool whistle + rush (silent in NA / SC)
    if (this.induction === 'turbo') {
      this.turboWhistleOsc.frequency.setTargetAtTime(1450 + boostNorm * 3400, t, 0.04);
      this.turboWhistleGain.gain.setTargetAtTime(boostNorm * 0.095, t, 0.04);
      this.turboAirFilter.frequency.setTargetAtTime(2200 + boostNorm * 2400, t, 0.04);
      this.turboAirGain.gain.setTargetAtTime(boostNorm * (0.06 + throttle * 0.11), t, 0.04);
    } else {
      this.turboWhistleGain.gain.setTargetAtTime(0, t, 0.05);
      this.turboAirGain.gain.setTargetAtTime(0, t, 0.05);
    }

    // Distinct Supercharger belt-driven mechanical whine (silent in NA / Turbo)
    if (this.induction === 'supercharged') {
      const whineBase = 620 + rpmNorm * 2350;
      this.scWhineOscA.frequency.setTargetAtTime(whineBase, t, 0.025);
      this.scWhineOscB.frequency.setTargetAtTime(whineBase * 1.49, t, 0.025);
      this.scWhineFilter.frequency.setTargetAtTime(whineBase * 1.25, t, 0.03);
      this.scWhineGain.gain.setTargetAtTime(0.018 + rpmNorm * (0.055 + throttle * 0.085), t, 0.03);
    } else {
      this.scWhineGain.gain.setTargetAtTime(0, t, 0.05);
    }

    const targetBus = (0.14 + rpmNorm * 0.22 + throttle * 0.18) * shiftGainMult * limiterHit;
    this.engineBus.gain.setTargetAtTime(targetBus, t, 0.028);

    // Real lift-off overrun burble & Twin-Turbo BOV flutter
    if (this.lastThrottle - throttle > 0.35 && rpmNorm > 0.40 && vehicle.speedAbs > 9) {
      this.triggerOverrunBurble(rpmNorm);
      if (this.induction === 'turbo' && this.lastBoost > 0.3) {
        this.triggerBlowOffValve(Math.min(1, this.lastBoost / Math.max(0.1, spec.maxBoostBar)));
      }
    }
    this.lastThrottle = throttle;
    this.lastBoost = vehicle.boostBar;

    // Tire scrub / offroad terrain / rain spray
    const isOffroad =
      vehicle.surface === SurfaceType.Gravel ||
      vehicle.surface === SurfaceType.Grass ||
      vehicle.surface === SurfaceType.Sand ||
      vehicle.surface === SurfaceType.Mud ||
      vehicle.surface === SurfaceType.Snow;
    const isCurb = vehicle.surface === SurfaceType.Curb && vehicle.speedAbs > 6;
    const onWetPavement =
      vehicle.surface === SurfaceType.Asphalt ||
      vehicle.surface === SurfaceType.Skidpad ||
      vehicle.surface === SurfaceType.Curb;

    if (this.tirePanner) {
      this.tirePanner.pan.setTargetAtTime(
        Math.max(-0.55, Math.min(0.55, vehicle.lateralSpeed * 0.06)),
        t,
        0.06,
      );
    }

    if (vehicle.isAirborne) {
      this.screechGain.gain.setTargetAtTime(0, t, 0.04);
      this.waterGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }

    if (isOffroad && vehicle.speedAbs > 4) {
      this.screechFilter.frequency.setTargetAtTime(
        vehicle.surface === SurfaceType.Mud ? 185 : vehicle.surface === SurfaceType.Snow ? 520 : 250,
        t,
        0.05,
      );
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

    if (onWetPavement && vehicle.speedAbs > 5) {
      const spdNorm = Math.min(1, vehicle.speedAbs / 60);
      this.waterFilter.frequency.setTargetAtTime(1600 + spdNorm * 1400, t, 0.08);
      this.waterGain.gain.setTargetAtTime(spdNorm * 0.075, t, 0.08);
    } else {
      this.waterGain.gain.setTargetAtTime(0, t, 0.08);
    }
  }

  public playBoostWhoosh(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.25);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.55);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1200, t);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.6);
  }

  public playTransformSweep(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.65);
    osc.frequency.exponentialRampToValueAtTime(160, t + 1.2);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 1.28);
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

  /**
   * Simulation-driven audio helper for Reality Lab fleet vehicles (Warhawk, Dirt Bikes, Marcus GT).
   * Reuses the exact same Web Audio oscillators, induction layers, surface noise, and limiter.
   */
  public updateLabVehicle(params: {
    active: boolean;
    profile: 'car' | 'dirtbike' | 'warhawk';
    cameraMode: 'chase' | 'hood' | 'cockpit' | 'gunner';
    rpm: number;
    maxRpm: number;
    throttle: number;
    speedAbs: number;
    lateralSpeed: number;
    slipRatio: number;
    boostBar: number;
    induction: EngineInduction;
    surface: string;
    inWater: boolean;
    isAirborne: boolean;
    shiftTimer: number;
    shiftDir: -1 | 0 | 1;
    braking: boolean;
  }): void {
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
      !this.waterFilter ||
      !this.turboWhistleOsc ||
      !this.turboWhistleGain ||
      !this.turboAirFilter ||
      !this.turboAirGain ||
      !this.scWhineOscA ||
      !this.scWhineOscB ||
      !this.scWhineFilter ||
      !this.scWhineGain
    ) {
      return;
    }

    const t = this.ctx.currentTime;
    if (!params.active || this.muted) {
      this.engineBus.gain.setTargetAtTime(0, t, 0.06);
      this.screechGain.gain.setTargetAtTime(0, t, 0.06);
      this.waterGain.gain.setTargetAtTime(0, t, 0.06);
      this.turboWhistleGain.gain.setTargetAtTime(0, t, 0.04);
      this.turboAirGain.gain.setTargetAtTime(0, t, 0.04);
      this.scWhineGain.gain.setTargetAtTime(0, t, 0.04);
      return;
    }

    this.vehicleProfile = params.profile;
    this.cameraBlend = params.cameraMode;
    this.induction = params.induction;

    const rpmNorm = Math.max(0, Math.min(1, (params.rpm - 900) / Math.max(1000, params.maxRpm - 900)));
    const throttle = Math.max(0, Math.min(1, params.throttle));
    const spec = INDUCTION_SPECS[params.induction];
    const boostNorm = spec.maxBoostBar > 0 ? Math.min(1, params.boostBar / spec.maxBoostBar) : 0;

    // Distinct drivetrain pitch & harmonic timbre per vehicle class
    const isBike = params.profile === 'dirtbike';
    const isWarhawk = params.profile === 'warhawk';
    const coreFreq = isBike
      ? 38 + Math.pow(rpmNorm, 0.96) * 142
      : isWarhawk
        ? 26 + Math.pow(rpmNorm, 1.03) * 124
        : 34 + Math.pow(rpmNorm, 1.04) * 156;

    let shiftGainMult = 1.0;
    if (params.shiftTimer > 0 && params.shiftDir === 1) {
      shiftGainMult = isBike ? 0.36 : 0.48;
      if (params.induction === 'turbo' && this.lastShiftTimer === 0 && boostNorm > 0.22) {
        this.triggerBlowOffValve(boostNorm);
      }
      if (isBike && this.lastShiftTimer === 0) {
        this.playBikeShiftBark();
      }
    } else if (isBike && throttle < 0.08 && params.speedAbs > 4) {
      // Audible 4-stroke engine braking thump on throttle off
      shiftGainMult = 0.78 + Math.sin(t * 28) * 0.08;
    }
    this.lastShiftTimer = params.shiftTimer;

    this.subOsc.frequency.setTargetAtTime(coreFreq * (isBike ? 0.72 : 0.5), t, 0.024);
    this.combOscA.frequency.setTargetAtTime(coreFreq, t, 0.020);
    this.combOscB.frequency.setTargetAtTime(coreFreq * (isBike ? 1.505 : isWarhawk ? 1.33 : 1.498), t, 0.020);
    this.combOscC.frequency.setTargetAtTime(coreFreq * (isBike ? 2.52 : 2.005), t, 0.020);
    this.harmOsc.frequency.setTargetAtTime(coreFreq * (isBike ? 3.85 : 3.98), t, 0.020);

    this.lopeLfo.frequency.setTargetAtTime(isWarhawk ? 5.6 + rpmNorm * 6 : isBike ? 8.5 + rpmNorm * 18 : 7.2 + rpmNorm * 8, t, 0.06);
    this.lopeDepth.gain.setTargetAtTime((isWarhawk ? 0.16 : isBike ? 0.20 : 0.10) * Math.max(0, 1 - rpmNorm * 2.4) + (isBike ? 0.04 : 0.015), t, 0.05);

    // Subtle interior/exterior acoustic filtering based on camera mode
    const camFilterMult =
      params.cameraMode === 'cockpit'
        ? 0.62
        : params.cameraMode === 'hood'
          ? 1.12
          : params.cameraMode === 'gunner'
            ? 1.18
            : 0.96;
    const lpCutoff = ((isWarhawk ? 210 : isBike ? 420 : 260) + rpmNorm * (isWarhawk ? 1180 : 1520) + throttle * 560) * camFilterMult;
    this.exhaustLp.frequency.setTargetAtTime(Math.max(180, lpCutoff), t, 0.04);
    this.growlFilter.frequency.setTargetAtTime((isWarhawk ? 165 : isBike ? 390 : 240) + rpmNorm * 720, t, 0.04);
    this.exhaustBodyPeak.frequency.setTargetAtTime(isWarhawk ? 96 + rpmNorm * 75 : isBike ? 210 + rpmNorm * 160 : 135 + rpmNorm * 125, t, 0.04);

    this.subGain.gain.setTargetAtTime(isWarhawk ? 0.62 : isBike ? 0.24 : 0.44, t, 0.04);
    this.harmGain.gain.setTargetAtTime(Math.max(0.02, Math.pow(rpmNorm, 1.6) * (isBike ? 0.24 : 0.16)), t, 0.035);
    this.intakeFilter.frequency.setTargetAtTime(520 + rpmNorm * 1300, t, 0.04);
    this.intakeGain.gain.setTargetAtTime(0.015 + throttle * (0.05 + rpmNorm * 0.12), t, 0.03);

    // Induction layers
    if (!isBike && params.induction === 'turbo') {
      this.turboWhistleOsc.frequency.setTargetAtTime(1350 + boostNorm * 3200, t, 0.04);
      this.turboWhistleGain.gain.setTargetAtTime(boostNorm * (isWarhawk ? 0.11 : 0.09), t, 0.04);
      this.turboAirFilter.frequency.setTargetAtTime(2100 + boostNorm * 2300, t, 0.04);
      this.turboAirGain.gain.setTargetAtTime(boostNorm * (0.06 + throttle * 0.11), t, 0.04);
    } else {
      this.turboWhistleGain.gain.setTargetAtTime(0, t, 0.05);
      this.turboAirGain.gain.setTargetAtTime(0, t, 0.05);
    }

    if (!isBike && params.induction === 'supercharged') {
      const whineBase = (isWarhawk ? 520 : 620) + rpmNorm * 2200;
      this.scWhineOscA.frequency.setTargetAtTime(whineBase, t, 0.025);
      this.scWhineOscB.frequency.setTargetAtTime(whineBase * 1.49, t, 0.025);
      this.scWhineFilter.frequency.setTargetAtTime(whineBase * 1.25, t, 0.03);
      this.scWhineGain.gain.setTargetAtTime(0.02 + rpmNorm * (0.055 + throttle * 0.09), t, 0.03);
    } else {
      this.scWhineGain.gain.setTargetAtTime(0, t, 0.05);
    }

    const camVolMult = params.cameraMode === 'cockpit' ? 0.84 : params.cameraMode === 'gunner' ? 0.92 : 1.0;
    const baseGain = (isWarhawk ? 0.18 : 0.13) + rpmNorm * 0.21 + throttle * 0.16;
    this.engineBus.gain.setTargetAtTime(baseGain * shiftGainMult * camVolMult, t, 0.03);

    // Lift-off BOV flutter & overrun pop
    if (this.lastThrottle - throttle > 0.34 && rpmNorm > 0.38 && params.speedAbs > 6) {
      this.triggerOverrunBurble(rpmNorm);
      if (!isBike && params.induction === 'turbo' && this.lastBoost > 0.28) {
        this.triggerBlowOffValve(Math.min(1, this.lastBoost / Math.max(0.1, spec.maxBoostBar)));
      }
    }
    this.lastThrottle = throttle;
    this.lastBoost = params.boostBar;

    // Surface-aware rolling noise & brake squeal
    if (this.tirePanner) {
      this.tirePanner.pan.setTargetAtTime(Math.max(-0.55, Math.min(0.55, params.lateralSpeed * 0.06)), t, 0.06);
    }

    if (params.isAirborne) {
      this.screechGain.gain.setTargetAtTime(0, t, 0.04);
      this.waterGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }

    const surf = params.surface.toLowerCase();
    const isLoose = surf.includes('gravel') || surf.includes('sand') || surf.includes('mud') || surf.includes('grass') || surf.includes('rock') || surf.includes('snow');
    if (params.inWater && params.speedAbs > 2) {
      this.waterFilter.frequency.setTargetAtTime(920 + Math.min(1, params.speedAbs / 24) * 1100, t, 0.06);
      this.waterGain.gain.setTargetAtTime(Math.min(0.19, params.speedAbs / 70), t, 0.06);
      this.screechGain.gain.setTargetAtTime(0.05, t, 0.06);
    } else {
      this.waterGain.gain.setTargetAtTime(0, t, 0.08);
      if (isLoose && params.speedAbs > 2.2) {
        this.screechFilter.frequency.setTargetAtTime(
          surf.includes('mud') ? 175 : surf.includes('sand') ? 410 : surf.includes('rock') ? 140 : surf.includes('snow') ? 540 : 285,
          t,
          0.05,
        );
        this.screechFilter.Q.setTargetAtTime(1.15, t, 0.05);
        this.screechGain.gain.setTargetAtTime(Math.min(0.20, params.speedAbs / 80), t, 0.05);
      } else if ((params.slipRatio > 0.2 || (params.braking && params.speedAbs > 8)) && params.speedAbs > 3.5) {
        this.screechFilter.frequency.setTargetAtTime(1280 + params.slipRatio * 560, t, 0.04);
        this.screechFilter.Q.setTargetAtTime(4.0, t, 0.04);
        this.screechGain.gain.setTargetAtTime(Math.min(0.16, 0.04 + params.slipRatio * 0.14), t, 0.04);
      } else {
        this.screechGain.gain.setTargetAtTime(0, t, 0.06);
      }
    }
  }

  private playBikeShiftBark(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(68, t + 0.075);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, t);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  /** Punchy rotary Gatling cannon blast + motor whir harmonic + brass casing clink */
  public playTurretShot(spinUp = 1.0): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(138 + spinUp * 42 + Math.random() * 24, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.068);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1180 + spinUp * 540, t);
    lp.frequency.exponentialRampToValueAtTime(280, t + 0.072);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.078);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.082);

    // Rotary electric drive motor whir + subtle spent brass clink
    const motor = this.ctx.createOscillator();
    const mg = this.ctx.createGain();
    motor.type = 'triangle';
    motor.frequency.setValueAtTime(240 + spinUp * 420, t);
    mg.gain.setValueAtTime(0.04 + spinUp * 0.03, t);
    mg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    motor.connect(mg);
    mg.connect(this.masterGain);
    motor.start(t);
    motor.stop(t + 0.095);

    if (Math.random() < 0.45) {
      const clink = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      clink.type = 'sine';
      clink.frequency.setValueAtTime(3400 + Math.random() * 900, t + 0.16);
      cg.gain.setValueAtTime(0.018, t + 0.16);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
      clink.connect(cg);
      cg.connect(this.masterGain);
      clink.start(t + 0.16);
      clink.stop(t + 0.22);
    }
  }

  /** Subtle mechanical door latch / clunk for staged passenger entry/exit */
  public playDoorClunk(open: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(open ? 185 : 132, t);
    osc.frequency.exponentialRampToValueAtTime(open ? 92 : 48, t + 0.09);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}

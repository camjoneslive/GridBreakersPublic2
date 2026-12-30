export type EngineInduction = 'na' | 'turbo' | 'supercharged';

export interface PaintOption {
  id: string;
  name: string;
  hex: number;
  deepHex: number;
  swatch: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export interface WheelOption {
  id: string;
  name: string;
  hex: number;
  lipHex: number;
  swatch: string;
}

export interface CaliperOption {
  id: string;
  name: string;
  hex: number;
  swatch: string;
}

export interface LightAccentOption {
  id: string;
  name: string;
  headHex: number;
  headEmissive: number;
  swatch: string;
}

export interface InductionSpec {
  id: EngineInduction;
  name: string;
  shortName: string;
  hpLabel: string;
  maxBoostBar: number;
  spoolRate: number; // per second responsiveness
  decayRate: number;
  powerGainAtFullBoost: number; // additive multiplier (e.g. 0.24 = +24% peak force)
  parasiticLoss: number; // belt drive loss (supercharger only)
  maxSpeedBonus: number; // m/s
  summary: string;
}

export interface VehicleConfig {
  paintId: string;
  wheelId: string;
  caliperId: string;
  lightAccentId: string;
  induction: EngineInduction;
}

export const VEHICLE_CONFIG_STORAGE_KEY = 'gridbreaker_velocity_config_v1';

export const PAINT_OPTIONS: PaintOption[] = [
  { id: 'electric-blue', name: 'Electric Blue', hex: 0x0b43cf, deepHex: 0x07247a, swatch: '#1d4ed8', metalness: 0.62, roughness: 0.24, clearcoat: 0.92 },
  { id: 'crimson-spec', name: 'Crimson Spec', hex: 0xb91c2b, deepHex: 0x6e0f19, swatch: '#dc2626', metalness: 0.58, roughness: 0.22, clearcoat: 0.94 },
  { id: 'silver-apex', name: 'Silver Apex', hex: 0x9aa6b5, deepHex: 0x4b5563, swatch: '#cbd5e1', metalness: 0.78, roughness: 0.20, clearcoat: 0.92 },
  { id: 'obsidian-carbon', name: 'Obsidian', hex: 0x161b24, deepHex: 0x0a0d12, swatch: '#1f2937', metalness: 0.45, roughness: 0.28, clearcoat: 0.85 },
  { id: 'solar-gold', name: 'Solar Gold', hex: 0xd98a12, deepHex: 0x7c4806, swatch: '#f59e0b', metalness: 0.66, roughness: 0.23, clearcoat: 0.90 },
];

export const WHEEL_OPTIONS: WheelOption[] = [
  { id: 'gunmetal', name: 'Gunmetal', hex: 0x3b4454, lipHex: 0xcbd5e1, swatch: '#475569' },
  { id: 'bronze', name: 'Bronze Forged', hex: 0x8d6738, lipHex: 0xd8bd91, swatch: '#926c3b' },
  { id: 'silver', name: 'Satin Silver', hex: 0xb9c2cf, lipHex: 0xe2e8f0, swatch: '#cbd5e1' },
  { id: 'stealth', name: 'Stealth Black', hex: 0x181c22, lipHex: 0x525d6d, swatch: '#1f2937' },
];

export const CALIPER_OPTIONS: CaliperOption[] = [
  { id: 'red', name: 'Racing Red', hex: 0xe61e2a, swatch: '#ef4444' },
  { id: 'cyan', name: 'Electric Cyan', hex: 0x0ea5e9, swatch: '#38bdf8' },
  { id: 'yellow', name: 'Acid Yellow', hex: 0xfacc15, swatch: '#facc15' },
  { id: 'titanium', name: 'Titanium', hex: 0x94a3b8, swatch: '#94a3b8' },
];

export const LIGHT_ACCENT_OPTIONS: LightAccentOption[] = [
  { id: 'ice', name: 'Ice White', headHex: 0xf8fbff, headEmissive: 0xc2e6ff, swatch: '#e0f2fe' },
  { id: 'cyan', name: 'Laser Cyan', headHex: 0xe0fbff, headEmissive: 0x38e8ff, swatch: '#22d3ee' },
  { id: 'amber', name: 'GT Amber', headHex: 0xfff8dc, headEmissive: 0xffb347, swatch: '#fbbf24' },
];

export const INDUCTION_SPECS: Record<EngineInduction, InductionSpec> = {
  na: {
    id: 'na',
    name: 'Naturally Aspirated V8',
    shortName: 'NA V8',
    hpLabel: '620 HP',
    maxBoostBar: 0,
    spoolRate: 0,
    decayRate: 4.0,
    powerGainAtFullBoost: 0,
    parasiticLoss: 0,
    maxSpeedBonus: 0,
    summary: 'Instant linear throttle response, razor-sharp 8,200 RPM scream.',
  },
  turbo: {
    id: 'turbo',
    name: 'Twin-Turbo V8',
    shortName: 'TT V8',
    hpLabel: '785 HP',
    maxBoostBar: 1.35,
    spoolRate: 1.15, // noticeable progressive spool & lag
    decayRate: 2.35,
    powerGainAtFullBoost: 0.25,
    parasiticLoss: 0,
    maxSpeedBonus: 7.5, // ~+27 km/h top end
    summary: 'Rear-mounted twin turbos, midrange boost surge, audible BOV flutter on lift.',
  },
  supercharged: {
    id: 'supercharged',
    name: 'Supercharged V8',
    shortName: 'SC V8',
    hpLabel: '745 HP',
    maxBoostBar: 1.05,
    spoolRate: 6.5, // near-instant belt-driven boost
    decayRate: 5.5,
    powerGainAtFullBoost: 0.21,
    parasiticLoss: 0.035, // minor belt-drive loss off boost
    maxSpeedBonus: 5.2, // ~+19 km/h top end
    summary: 'Belt-driven blower with instant low-RPM torque and signature gear whine.',
  },
};

export const DEFAULT_VEHICLE_CONFIG: VehicleConfig = {
  paintId: 'electric-blue',
  wheelId: 'gunmetal',
  caliperId: 'red',
  lightAccentId: 'ice',
  induction: 'na',
};

export function resolvePaintOption(id: string): PaintOption {
  return PAINT_OPTIONS.find((p) => p.id === id) ?? PAINT_OPTIONS[0];
}

export function resolveWheelOption(id: string): WheelOption {
  return WHEEL_OPTIONS.find((w) => w.id === id) ?? WHEEL_OPTIONS[0];
}

export function resolveCaliperOption(id: string): CaliperOption {
  return CALIPER_OPTIONS.find((c) => c.id === id) ?? CALIPER_OPTIONS[0];
}

export function resolveLightAccentOption(id: string): LightAccentOption {
  return LIGHT_ACCENT_OPTIONS.find((l) => l.id === id) ?? LIGHT_ACCENT_OPTIONS[0];
}

/**
 * Pure boost model step shared by physics, HUD boost gauge, and Web Audio synthesis.
 */
export function stepInductionBoost(
  currentBoostBar: number,
  rpmRatio: number,
  throttle: number,
  induction: EngineInduction,
  dt: number,
): number {
  const spec = INDUCTION_SPECS[induction];
  if (spec.id === 'na' || spec.maxBoostBar <= 0) return 0;

  const r = Math.max(0, Math.min(1, rpmRatio));
  const thr = Math.max(0, Math.min(1, throttle));

  let target = 0;
  if (spec.id === 'turbo') {
    // Exhaust-energy driven: weak below 28% RPM, builds sharply into midrange/top
    const exhaustEnergy = Math.max(0, (r - 0.22) / 0.78);
    target = spec.maxBoostBar * Math.pow(exhaustEnergy, 1.35) * Math.pow(thr, 1.15);
  } else {
    // Positive displacement blower: directly coupled to RPM with mild bypass modulation
    target = spec.maxBoostBar * (0.28 + 0.72 * r) * (0.25 + 0.75 * thr);
  }

  const rate = target > currentBoostBar ? spec.spoolRate : spec.decayRate;
  const next = currentBoostBar + (target - currentBoostBar) * (1 - Math.exp(-rate * Math.max(0.001, Math.min(0.05, dt))));
  return Math.max(0, Math.min(spec.maxBoostBar, next));
}

export function loadVehicleConfig(): VehicleConfig {
  try {
    const raw = window.localStorage.getItem(VEHICLE_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VEHICLE_CONFIG };
    const parsed = JSON.parse(raw) as Partial<VehicleConfig>;
    const induction: EngineInduction =
      parsed.induction === 'turbo' || parsed.induction === 'supercharged' || parsed.induction === 'na'
        ? parsed.induction
        : DEFAULT_VEHICLE_CONFIG.induction;
    return {
      paintId: resolvePaintOption(parsed.paintId ?? '').id,
      wheelId: resolveWheelOption(parsed.wheelId ?? '').id,
      caliperId: resolveCaliperOption(parsed.caliperId ?? '').id,
      lightAccentId: resolveLightAccentOption(parsed.lightAccentId ?? '').id,
      induction,
    };
  } catch {
    return { ...DEFAULT_VEHICLE_CONFIG };
  }
}

export function saveVehicleConfig(config: VehicleConfig): void {
  try {
    window.localStorage.setItem(VEHICLE_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

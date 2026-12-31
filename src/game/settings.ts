import {
  GameSettings,
  GraphicsPreset,
  GraphicsProfile,
  TouchControlsMode,
} from './types';

export const SETTINGS_STORAGE_KEY = 'gridbreaker_velocity_settings_v1';
export const BEST_LAP_STORAGE_KEY = 'gridbreaker_velocity_best_lap_v1';
export const BEST_STUNT_STORAGE_KEY = 'gridbreaker_velocity_best_stunt_v1';

export const GRAPHICS_PROFILES: Record<GraphicsPreset, GraphicsProfile> = {
  [GraphicsPreset.Performance]: {
    preset: GraphicsPreset.Performance,
    label: 'Performance',
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    antialias: false,
    maxParticles: 90,
    drawDistance: 460,
    treeDensity: 0.45,
    rockDensity: 0.5,
    rainCount: 420,
    buildingDensity: 0.72,
    bloomEnabled: false,
    bloomStrength: 0,
    colorGradeEnabled: false,
    wetRippleQuality: 0,
    dynamicStreetLights: 1,
  },
  [GraphicsPreset.Balanced]: {
    preset: GraphicsPreset.Balanced,
    label: 'Balanced',
    pixelRatioCap: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    antialias: true,
    maxParticles: 160,
    drawDistance: 600,
    treeDensity: 0.8,
    rockDensity: 0.85,
    rainCount: 950,
    buildingDensity: 0.88,
    bloomEnabled: true,
    bloomStrength: 0.34,
    colorGradeEnabled: true,
    wetRippleQuality: 1,
    dynamicStreetLights: 2,
  },
  [GraphicsPreset.Quality]: {
    preset: GraphicsPreset.Quality,
    label: 'Quality',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    antialias: true,
    maxParticles: 240,
    drawDistance: 720,
    treeDensity: 1.0,
    rockDensity: 1.0,
    rainCount: 1650,
    buildingDensity: 1.0,
    bloomEnabled: true,
    bloomStrength: 0.44,
    colorGradeEnabled: true,
    wetRippleQuality: 2,
    dynamicStreetLights: 3,
  },
};

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsPreset: GraphicsPreset.Balanced,
  cameraDistance: 1.0,
  cameraSensitivity: 1.0,
  touchControls: TouchControlsMode.Auto,
  steeringStyle: 'slider',
  steeringDeadZone: 0.03,
  touchLookSensitivity: 1.0,
  touchJoystickSize: 128,
  touchButtonSize: 60,
  touchButtonOpacity: 0.7,
  touchJoystickOffset: 4,
  adaptivePerformance: true,
  showPerfOverlay: false,
  muted: false,
};

export function loadSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const preset =
      parsed.graphicsPreset &&
      Object.values(GraphicsPreset).includes(parsed.graphicsPreset)
        ? parsed.graphicsPreset
        : DEFAULT_SETTINGS.graphicsPreset;
    const touchControls =
      parsed.touchControls &&
      Object.values(TouchControlsMode).includes(parsed.touchControls)
        ? parsed.touchControls
        : DEFAULT_SETTINGS.touchControls;
    const steeringStyle =
      parsed.steeringStyle === 'buttons' || parsed.steeringStyle === 'slider'
        ? parsed.steeringStyle
        : DEFAULT_SETTINGS.steeringStyle;
    return {
      graphicsPreset: preset,
      cameraDistance: clamp(
        typeof parsed.cameraDistance === 'number'
          ? parsed.cameraDistance
          : DEFAULT_SETTINGS.cameraDistance,
        0.75,
        1.5,
      ),
      cameraSensitivity: clamp(
        typeof parsed.cameraSensitivity === 'number'
          ? parsed.cameraSensitivity
          : DEFAULT_SETTINGS.cameraSensitivity,
        0.5,
        1.5,
      ),
      touchControls,
      steeringStyle,
      steeringDeadZone: clamp(
        typeof parsed.steeringDeadZone === 'number'
          ? parsed.steeringDeadZone
          : DEFAULT_SETTINGS.steeringDeadZone,
        0.0,
        0.12,
      ),
      touchLookSensitivity: clamp(
        typeof parsed.touchLookSensitivity === 'number'
          ? parsed.touchLookSensitivity
          : DEFAULT_SETTINGS.touchLookSensitivity,
        0.5,
        2.0,
      ),
      touchJoystickSize: clamp(
        typeof parsed.touchJoystickSize === 'number'
          ? parsed.touchJoystickSize
          : DEFAULT_SETTINGS.touchJoystickSize,
        88,
        148,
      ),
      touchButtonSize: clamp(
        typeof parsed.touchButtonSize === 'number'
          ? parsed.touchButtonSize
          : DEFAULT_SETTINGS.touchButtonSize,
        48,
        76,
      ),
      touchButtonOpacity: clamp(
        typeof parsed.touchButtonOpacity === 'number'
          ? parsed.touchButtonOpacity
          : DEFAULT_SETTINGS.touchButtonOpacity,
        0.35,
        0.9,
      ),
      touchJoystickOffset: clamp(
        typeof parsed.touchJoystickOffset === 'number'
          ? parsed.touchJoystickOffset
          : DEFAULT_SETTINGS.touchJoystickOffset,
        0,
        20,
      ),
      adaptivePerformance:
        typeof parsed.adaptivePerformance === 'boolean'
          ? parsed.adaptivePerformance
          : DEFAULT_SETTINGS.adaptivePerformance,
      showPerfOverlay:
        typeof parsed.showPerfOverlay === 'boolean'
          ? parsed.showPerfOverlay
          : DEFAULT_SETTINGS.showPerfOverlay,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or sandbox restrictions.
  }
}

export function loadBestLap(): number | null {
  try {
    const raw = window.localStorage.getItem(BEST_LAP_STORAGE_KEY);
    if (!raw) return null;
    const val = Number(raw);
    return Number.isFinite(val) && val > 5 ? val : null;
  } catch {
    return null;
  }
}

export function saveBestLap(seconds: number): void {
  try {
    window.localStorage.setItem(BEST_LAP_STORAGE_KEY, seconds.toFixed(3));
  } catch {
    // Ignore storage quota or sandbox restrictions.
  }
}

export function loadBestStuntScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_STUNT_STORAGE_KEY);
    if (!raw) return 0;
    const val = Number(raw);
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  } catch {
    return 0;
  }
}

export function saveBestStuntScore(score: number): void {
  try {
    window.localStorage.setItem(BEST_STUNT_STORAGE_KEY, String(Math.floor(score)));
  } catch {
    // Ignore storage quota or sandbox restrictions.
  }
}

export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

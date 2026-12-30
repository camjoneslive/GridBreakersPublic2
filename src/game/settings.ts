import {
  GameSettings,
  GraphicsPreset,
  GraphicsProfile,
  TouchControlsMode,
} from './types';

export const SETTINGS_STORAGE_KEY = 'gridbreaker_velocity_settings_v1';
export const BEST_LAP_STORAGE_KEY = 'gridbreaker_velocity_best_lap_v1';

export const GRAPHICS_PROFILES: Record<GraphicsPreset, GraphicsProfile> = {
  [GraphicsPreset.Performance]: {
    preset: GraphicsPreset.Performance,
    label: 'Performance',
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    antialias: false,
    maxParticles: 70,
    drawDistance: 420,
    treeDensity: 0.5,
    rockDensity: 0.55,
  },
  [GraphicsPreset.Balanced]: {
    preset: GraphicsPreset.Balanced,
    label: 'Balanced',
    pixelRatioCap: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    antialias: true,
    maxParticles: 140,
    drawDistance: 560,
    treeDensity: 0.8,
    rockDensity: 0.85,
  },
  [GraphicsPreset.Quality]: {
    preset: GraphicsPreset.Quality,
    label: 'Quality',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    antialias: true,
    maxParticles: 240,
    drawDistance: 680,
    treeDensity: 1.0,
    rockDensity: 1.0,
  },
};

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsPreset: GraphicsPreset.Balanced,
  cameraDistance: 1.0,
  cameraSensitivity: 1.0,
  touchControls: TouchControlsMode.Auto,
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

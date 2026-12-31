import React from 'react';
import {
  CameraMode,
  GameMode,
  GameSettings,
  GraphicsPreset,
  TouchControlsMode,
} from '../game/types';

interface PauseModalProps {
  isFromTitle?: boolean;
  mode: GameMode;
  cameraMode: CameraMode;
  settings: GameSettings;
  fullscreenSupported: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onResume: () => void;
  onRestart: () => void;
  onChangeMode: (mode: GameMode) => void;
  onChangeCamera: (cam: CameraMode) => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onOpenGarage: () => void;
  onReturnTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  isFromTitle = false,
  mode,
  cameraMode,
  settings,
  fullscreenSupported,
  isFullscreen,
  onToggleFullscreen,
  onResume,
  onRestart,
  onChangeMode,
  onChangeCamera,
  onUpdateSettings,
  onOpenGarage,
  onReturnTitle,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/62"
      role="dialog"
      aria-modal="true"
      aria-label={isFromTitle ? 'Settings' : 'Pause and settings'}
    >
      <div className="w-full max-w-lg rounded-xl border border-white/15 bg-[#0f1620] p-5 sm:p-6 shadow-2xl max-h-[92dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 className="font-display font-bold text-3xl text-white tracking-wide">
            {isFromTitle ? 'Settings' : 'Paused'}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResume}
              className="px-4 py-2 rounded-lg bg-[#f25c2a] hover:bg-[#ff6e3d] text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              {isFromTitle ? 'Done' : 'Resume'}
            </button>
            {!isFromTitle && (
              <button
                type="button"
                onClick={onRestart}
                className="px-3.5 py-2 rounded-lg border border-white/15 hover:bg-white/10 text-slate-100 text-sm font-medium cursor-pointer transition-colors"
              >
                Restart
              </button>
            )}
          </div>
        </div>

        <div className="space-y-4 text-sm">
          {/* Driving Mode */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
            <span className="text-slate-300 font-medium">Mode</span>
            <div className="inline-flex flex-wrap p-0.5 rounded-lg bg-black/35 border border-white/10">
              {([
                [GameMode.TimeTrial, 'Time Trial'],
                [GameMode.FreeDrive, 'Free Drive'],
                [GameMode.Shift, 'SHIFT'],
                [GameMode.Stunt, 'STUNT'],
                [GameMode.RealityLab, 'Reality Lab'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onChangeMode(val)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    mode === val
                      ? 'bg-[#f25c2a] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Camera Perspective */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
            <span className="text-slate-300 font-medium">Camera</span>
            <div className="inline-flex p-0.5 rounded-lg bg-black/35 border border-white/10">
              {([
                [CameraMode.Chase, 'Third-Person'],
                [CameraMode.Cockpit, 'Cockpit'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onChangeCamera(val)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    cameraMode === val
                      ? 'bg-[#f25c2a] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Camera Distance & Sensitivity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/10">
            <label className="block">
              <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                <span>Chase Distance</span>
                <span className="font-mono-num text-white">
                  {Math.round(settings.cameraDistance * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.8}
                max={1.45}
                step={0.05}
                value={settings.cameraDistance}
                onChange={(e) => onUpdateSettings({ cameraDistance: Number(e.target.value) })}
                className="gb-slider"
              />
            </label>
            <label className="block">
              <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                <span>Camera Follow</span>
                <span className="font-mono-num text-white">
                  {Math.round(settings.cameraSensitivity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.5}
                step={0.05}
                value={settings.cameraSensitivity}
                onChange={(e) => onUpdateSettings({ cameraSensitivity: Number(e.target.value) })}
                className="gb-slider"
              />
            </label>
          </div>

          {/* Graphics Quality Preset */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
            <span className="text-slate-300 font-medium">Graphics</span>
            <div className="inline-flex p-0.5 rounded-lg bg-black/35 border border-white/10">
              {([
                [GraphicsPreset.Performance, 'Performance'],
                [GraphicsPreset.Balanced, 'Balanced'],
                [GraphicsPreset.Quality, 'Quality'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ graphicsPreset: val })}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    settings.graphicsPreset === val
                      ? 'bg-[#f25c2a] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Adaptive Performance & Optional Perf Overlay */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ adaptivePerformance: !settings.adaptivePerformance })
              }
              className="text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
            >
              Adaptive Scaling:{' '}
              <span className={settings.adaptivePerformance ? 'text-emerald-400' : 'text-slate-400'}>
                {settings.adaptivePerformance ? 'On' : 'Off'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ showPerfOverlay: !settings.showPerfOverlay })}
              className="text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
            >
              Perf Overlay:{' '}
              <span className={settings.showPerfOverlay ? 'text-sky-400' : 'text-slate-400'}>
                {settings.showPerfOverlay ? 'On' : 'Off'}
              </span>
            </button>
          </div>

          {/* Touch Controls Toggle */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
            <span className="text-slate-300 font-medium">Touch Controls</span>
            <div className="inline-flex p-0.5 rounded-lg bg-black/35 border border-white/10">
              {([
                [TouchControlsMode.Auto, 'Auto'],
                [TouchControlsMode.On, 'On'],
                [TouchControlsMode.Off, 'Off'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ touchControls: val })}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    settings.touchControls === val
                      ? 'bg-[#2563eb] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile Steering Style & Center Dead Zone */}
          <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/10">
            <span className="text-slate-300 font-medium">Mobile Controls</span>
            <div className="inline-flex p-0.5 rounded-lg bg-black/35 border border-white/10">
              {([
                ['slider', 'Dual Analog'],
                ['buttons', 'Buttons'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ steeringStyle: val })}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    settings.steeringStyle === val
                      ? 'bg-[#2563eb] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {settings.steeringStyle === 'slider' && (
            <label className="block pt-1">
              <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                <span>Steering Dead Zone</span>
                <span className="font-mono-num text-white">
                  {Math.round(settings.steeringDeadZone * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.1}
                step={0.01}
                value={settings.steeringDeadZone}
                onChange={(e) => onUpdateSettings({ steeringDeadZone: Number(e.target.value) })}
                className="gb-slider"
              />
            </label>
          )}

          <details className="pt-3 border-t border-white/10">
            <summary className="cursor-pointer text-xs font-semibold text-slate-200">
              Touch layout and feel
            </summary>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                  <span>Look Sensitivity</span>
                  <span className="font-mono-num text-white">
                    {Math.round(settings.touchLookSensitivity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.05}
                  value={settings.touchLookSensitivity}
                  onChange={(e) =>
                    onUpdateSettings({ touchLookSensitivity: Number(e.target.value) })
                  }
                  className="gb-slider"
                />
              </label>
              <label className="block">
                <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                  <span>Joystick Size</span>
                  <span className="font-mono-num text-white">{settings.touchJoystickSize}px</span>
                </div>
                <input
                  type="range"
                  min={88}
                  max={148}
                  step={4}
                  value={settings.touchJoystickSize}
                  onChange={(e) =>
                    onUpdateSettings({ touchJoystickSize: Number(e.target.value) })
                  }
                  className="gb-slider"
                />
              </label>
              <label className="block">
                <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                  <span>Action Button Size</span>
                  <span className="font-mono-num text-white">{settings.touchButtonSize}px</span>
                </div>
                <input
                  type="range"
                  min={48}
                  max={76}
                  step={2}
                  value={settings.touchButtonSize}
                  onChange={(e) =>
                    onUpdateSettings({ touchButtonSize: Number(e.target.value) })
                  }
                  className="gb-slider"
                />
              </label>
              <label className="block">
                <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                  <span>Control Opacity</span>
                  <span className="font-mono-num text-white">
                    {Math.round(settings.touchButtonOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.35}
                  max={0.9}
                  step={0.05}
                  value={settings.touchButtonOpacity}
                  onChange={(e) =>
                    onUpdateSettings({ touchButtonOpacity: Number(e.target.value) })
                  }
                  className="gb-slider"
                />
              </label>
              <label className="block sm:col-span-2">
                <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                  <span>Joystick Horizontal Position</span>
                  <span className="font-mono-num text-white">
                    {settings.touchJoystickOffset}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={20}
                  step={1}
                  value={settings.touchJoystickOffset}
                  onChange={(e) =>
                    onUpdateSettings({ touchJoystickOffset: Number(e.target.value) })
                  }
                  className="gb-slider"
                />
              </label>
            </div>
          </details>

          {/* Bottom actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={onOpenGarage}
                className="text-xs font-semibold text-sky-300 hover:text-sky-200 underline underline-offset-4 cursor-pointer"
              >
                Open Garage
              </button>
              {!isFromTitle && (
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="text-xs font-medium text-slate-300 hover:text-white underline underline-offset-4 cursor-pointer"
                >
                  Return to Hub
                </button>
              )}
              {fullscreenSupported && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                >
                  {isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ muted: !settings.muted })}
              className="text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Audio: {settings.muted ? 'Muted' : 'On'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

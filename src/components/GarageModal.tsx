import React, { useState } from 'react';
import { ArrowLeft, Play, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { GarageCameraPreset } from '../game/garageViewer';
import { GameMode } from '../game/types';
import {
  CALIPER_OPTIONS,
  EngineInduction,
  INDUCTION_SPECS,
  LIGHT_ACCENT_OPTIONS,
  PAINT_OPTIONS,
  VehicleConfig,
  WHEEL_OPTIONS,
} from '../game/vehicleConfig';

interface GarageModalProps {
  config: VehicleConfig;
  activePreset: GarageCameraPreset;
  onSelectPreset: (preset: GarageCameraPreset) => void;
  onUpdateConfig: (partial: Partial<VehicleConfig>) => void;
  onClose: () => void;
  onDrive: (mode: GameMode) => void;
}

const PRESET_LIST: Array<[GarageCameraPreset, string]> = [
  ['hero', 'Hero'],
  ['front', 'Front'],
  ['rear', 'Rear'],
  ['side', 'Side'],
  ['top', 'Top'],
  ['engine', 'Engine'],
  ['wheels', 'Wheels'],
  ['cockpit', 'Cockpit'],
  ['reset', 'Reset'],
];

const INDUCTION_ORDER: EngineInduction[] = ['na', 'turbo', 'supercharged'];

export const GarageModal: React.FC<GarageModalProps> = ({
  config,
  activePreset,
  onSelectPreset,
  onUpdateConfig,
  onClose,
  onDrive,
}) => {
  const [panelOpen, setPanelOpen] = useState(true);
  const spec = INDUCTION_SPECS[config.induction];

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between safe-hud-pad"
      aria-label="VX-01 3D Garage"
    >
      {/* Top Bar */}
      <div className="flex items-start justify-between gap-2 p-2 sm:p-4">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3 rounded-lg border border-white/18 bg-[#0b1018]/86 hover:bg-[#192330] text-white flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Hub</span>
          </button>
          <div className="rounded-lg border border-white/15 bg-[#0b1018]/82 px-3 py-1.5">
            <div className="font-display font-bold text-lg leading-none tracking-wide text-white">
              VX-01 GARAGE
            </div>
            <div className="text-[10px] text-sky-300 font-mono-num tracking-wide">
              {spec.shortName} · {spec.hpLabel}
              {spec.maxBoostBar > 0 ? ` · ${spec.maxBoostBar.toFixed(2)} BAR` : ''}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            className="h-9 px-3 rounded-lg border border-white/18 bg-[#0b1018]/86 hover:bg-[#192330] text-white flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors"
          >
            {panelOpen ? <X className="w-3.5 h-3.5" /> : <SlidersHorizontal className="w-3.5 h-3.5" />}
            <span>{panelOpen ? 'Hide' : 'Customize'}</span>
          </button>
          <button
            type="button"
            onClick={() => onDrive(GameMode.FreeDrive)}
            className="h-9 px-3.5 rounded-lg bg-[#2563eb] hover:bg-[#3b82f6] text-white flex items-center gap-1.5 text-xs font-bold tracking-wide cursor-pointer transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Drive</span>
          </button>
        </div>
      </div>

      {/* Right-Side Compact Non-Blocking Customization Drawer */}
      {panelOpen && (
        <aside
          className="pointer-events-auto fixed right-2 sm:right-4 top-16 bottom-16 w-[252px] sm:w-[278px] rounded-xl border border-white/15 bg-[#0b1018]/88 p-3 sm:p-3.5 overflow-y-auto shadow-2xl space-y-3.5"
          aria-label="Vehicle customization"
        >
          {/* Engine Induction */}
          <section>
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-300 mb-1.5">
              Engine Induction
            </div>
            <div className="space-y-1.5">
              {INDUCTION_ORDER.map((id) => {
                const opt = INDUCTION_SPECS[id];
                const selected = config.induction === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`induction-${id}`}
                    onClick={() => {
                      onUpdateConfig({ induction: id });
                      onSelectPreset('engine');
                    }}
                    className={`w-full text-left rounded-lg border p-2 transition-colors cursor-pointer ${
                      selected
                        ? 'border-sky-400 bg-sky-500/18 text-white'
                        : 'border-white/12 bg-white/[0.03] hover:bg-white/[0.08] text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-sm tracking-wide">
                        {opt.name}
                      </span>
                      <span className="text-[10px] font-mono-num text-amber-300 shrink-0">
                        {opt.hpLabel}
                      </span>
                    </div>
                    <p className="text-[10px] leading-snug text-slate-300/90 mt-0.5">
                      {opt.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Paint Swatches */}
          <section className="pt-2.5 border-t border-white/10">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-300 mb-1.5">
              Exterior Paint
            </div>
            <div className="flex flex-wrap gap-2">
              {PAINT_OPTIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.name}
                  aria-label={`Paint ${p.name}`}
                  onClick={() => onUpdateConfig({ paintId: p.id })}
                  className={`w-8 h-8 rounded-full border-2 cursor-pointer transition-transform active:scale-95 ${
                    config.paintId === p.id ? 'border-white scale-110' : 'border-white/25'
                  }`}
                  style={{ backgroundColor: p.swatch }}
                />
              ))}
            </div>
          </section>

          {/* Wheel Finish */}
          <section className="pt-2.5 border-t border-white/10">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-300 mb-1.5">
              Wheels
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {WHEEL_OPTIONS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onUpdateConfig({ wheelId: w.id })}
                  className={`px-2 py-1.5 rounded-md border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                    config.wheelId === w.id
                      ? 'border-sky-400 bg-sky-500/18 text-white'
                      : 'border-white/12 bg-white/[0.03] text-slate-300 hover:text-white'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                    style={{ backgroundColor: w.swatch }}
                  />
                  <span className="truncate">{w.name}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Brake Calipers */}
          <section className="pt-2.5 border-t border-white/10">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-300 mb-1.5">
              Brake Calipers
            </div>
            <div className="flex flex-wrap gap-2">
              {CALIPER_OPTIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.name}
                  aria-label={`Caliper ${c.name}`}
                  onClick={() => {
                    onUpdateConfig({ caliperId: c.id });
                    onSelectPreset('wheels');
                  }}
                  className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                    config.caliperId === c.id ? 'border-white scale-110' : 'border-white/25'
                  }`}
                  style={{ backgroundColor: c.swatch }}
                />
              ))}
            </div>
          </section>

          {/* Headlight Accent */}
          <section className="pt-2.5 border-t border-white/10">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-300 mb-1.5">
              Lighting Accent
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {LIGHT_ACCENT_OPTIONS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    onUpdateConfig({ lightAccentId: l.id });
                    onSelectPreset('front');
                  }}
                  className={`px-1.5 py-1.5 rounded-md border text-[10px] font-semibold cursor-pointer transition-colors ${
                    config.lightAccentId === l.id
                      ? 'border-sky-400 bg-sky-500/18 text-white'
                      : 'border-white/12 bg-white/[0.03] text-slate-300 hover:text-white'
                  }`}
                >
                  {l.name.split(' ')[1] ?? l.name}
                </button>
              ))}
            </div>
          </section>

          <p className="text-[10px] text-slate-400 pt-1">
            Drag anywhere on the showroom floor to orbit 360°. Scroll or pinch to zoom.
          </p>
        </aside>
      )}

      {/* Bottom Camera Preset Strip */}
      <div className="flex items-center justify-center p-2 sm:p-3">
        <div className="pointer-events-auto flex items-center gap-1 overflow-x-auto max-w-full rounded-lg border border-white/15 bg-[#0b1018]/86 p-1">
          {PRESET_LIST.map(([id, label]) => {
            const active = activePreset === id && id !== 'reset';
            return (
              <button
                key={id}
                type="button"
                data-testid={`garage-preset-${id}`}
                onClick={() => onSelectPreset(id)}
                className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 transition-colors ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {id === 'reset' && <RotateCcw className="w-3 h-3" />}
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

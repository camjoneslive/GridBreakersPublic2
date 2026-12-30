import { CharacterState } from './characterCore';
import { StructuralPanel } from './matterCore';
import { VehicleDamageState } from './vehicleDamageCore';
import { VehicleState } from '../types';

export type ReplayCameraAngle =
  | 'follow'
  | 'firstperson'
  | 'side'
  | 'front'
  | 'overhead'
  | 'free';

export interface ReplayKeyframe {
  t: number;
  chars: Array<{
    id: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    posture: CharacterState['posture'];
    isRagdoll: boolean;
  }>;
  vehicle: {
    x: number;
    y: number;
    z: number;
    heading: number;
    speed: number;
    damagePct: number;
  };
  brokenPanels: string[];
}

export interface ExperimentMetrics {
  collisionEvents: number;
  maxImpactMs: number;
  structuralFailures: number;
  activeDebris: number;
  damagePct: number;
  stabilityWarning: boolean;
}

export interface ExperimentRecorder {
  recording: boolean;
  replaying: boolean;
  paused: boolean;
  speedScale: number; // 0.25, 0.5, 1, 2
  replayCamera: ReplayCameraAngle;
  replayTime: number;
  frames: ReplayKeyframe[];
  sampleAccum: number;
  metrics: ExperimentMetrics;
  showDiagnostics: boolean;
}

export const MAX_REPLAY_FRAMES = 600; // 60s @ 10Hz snapshot recording

export function createExperimentRecorder(): ExperimentRecorder {
  return {
    recording: true,
    replaying: false,
    paused: false,
    speedScale: 1.0,
    replayCamera: 'follow',
    replayTime: 0,
    frames: [],
    sampleAccum: 0,
    showDiagnostics: false,
    metrics: {
      collisionEvents: 0,
      maxImpactMs: 0,
      structuralFailures: 0,
      activeDebris: 0,
      damagePct: 0,
      stabilityWarning: false,
    },
  };
}

export function recordExperimentFrame(
  rec: ExperimentRecorder,
  dt: number,
  roster: CharacterState[],
  vehicle: VehicleState,
  damage: VehicleDamageState,
  panels: StructuralPanel[],
): void {
  if (!rec.recording || rec.replaying || rec.paused) return;
  rec.sampleAccum += dt;
  if (rec.sampleAccum < 0.1) return;
  rec.sampleAccum = 0;

  const t = rec.frames.length > 0 ? rec.frames[rec.frames.length - 1].t + 0.1 : 0;
  rec.frames.push({
    t,
    chars: roster.map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      z: c.z,
      yaw: c.yaw,
      posture: c.posture,
      isRagdoll: c.isRagdoll,
    })),
    vehicle: {
      x: vehicle.x,
      y: vehicle.y,
      z: vehicle.z,
      heading: vehicle.heading,
      speed: vehicle.speedAbs,
      damagePct: damage.totalDamagePct,
    },
    brokenPanels: panels.filter((p) => p.broken).map((p) => p.id),
  });
  if (rec.frames.length > MAX_REPLAY_FRAMES) {
    rec.frames.shift();
  }
}

export function getReplayFrameAt(
  rec: ExperimentRecorder,
  timeSec: number,
): ReplayKeyframe | null {
  if (rec.frames.length === 0) return null;
  const first = rec.frames[0];
  const last = rec.frames[rec.frames.length - 1];
  const clamped = Math.max(first.t, Math.min(last.t, timeSec));
  for (let i = 0; i < rec.frames.length; i++) {
    if (rec.frames[i].t >= clamped) return rec.frames[i];
  }
  return last;
}

export function resetExperimentRecorder(rec: ExperimentRecorder): void {
  rec.replaying = false;
  rec.paused = false;
  rec.replayTime = 0;
  rec.frames = [];
  rec.sampleAccum = 0;
  rec.metrics.collisionEvents = 0;
  rec.metrics.maxImpactMs = 0;
  rec.metrics.structuralFailures = 0;
  rec.metrics.activeDebris = 0;
  rec.metrics.damagePct = 0;
  rec.metrics.stabilityWarning = false;
}

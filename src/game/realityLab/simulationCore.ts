/**
 * GRIDBREAKER Shared Simulation Backbone (`simulationCore.ts`)
 *
 * Single authoritative source for:
 * - World physics constants & units (SI: meters, seconds, m/s, kg, Joules)
 * - Fixed-step physics clock with bounded catch-up & coherent slow-motion timeScale
 * - Deduplicated event bus & bounded telemetry ring buffer
 * - Single-owner vehicle controller registry (prevents duplicate AI/player ownership)
 * - Performance tier classifier (near / region / distant)
 * - Bounded engineering crash-test history log
 */

export const WORLD_GRAVITY = 9.81;
export const FIXED_DT = 1 / 60;
export const MAX_SUBSTEPS = 4;
export const MAX_FRAME_DT = 0.08;
export const MAX_RECENT_EVENTS = 64;
export const MAX_CRASH_HISTORY = 24;

export type PerformanceTier = 'near' | 'region' | 'distant';

export type SimEventType =
  | 'impact'
  | 'vehicle_state'
  | 'water_transition'
  | 'structural_damage'
  | 'bodyguard_state'
  | 'repair'
  | 'crash_test';

export type VehicleControllerOwner = 'none' | 'player' | 'ai';

export interface SharedCollisionEvent {
  type: 'impact';
  participantA: string;
  participantB: string;
  contactX: number;
  contactY: number;
  contactZ: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  relativeSpeed: number;
  impulseEstimate: number; // N*s estimate
  energyJoules: number; // 0.5 * m * v^2
  materialA: string;
  materialB: string;
  time: number;
}

export interface GenericSimEvent {
  type: Exclude<SimEventType, 'impact'>;
  participantA: string;
  participantB?: string;
  detail: string;
  value?: number;
  time: number;
}

export type SimEvent = SharedCollisionEvent | GenericSimEvent;

export interface FixedStepClock {
  fixedDt: number;
  maxSubsteps: number;
  accumulator: number;
  simTime: number;
  timeScale: number; // 1.0 normal, 0.25 slow-mo, etc.
  alpha: number; // interpolation factor 0..1 between steps
  substepsLastTick: number;
  physicsStepMs: number;
  slowMoTimer: number;
}

export function createFixedStepClock(fixedDt = FIXED_DT, maxSubsteps = MAX_SUBSTEPS): FixedStepClock {
  return {
    fixedDt,
    maxSubsteps,
    accumulator: 0,
    simTime: 0,
    timeScale: 1.0,
    alpha: 0,
    substepsLastTick: 0,
    physicsStepMs: 0,
    slowMoTimer: 0,
  };
}

/**
 * Trigger a temporary coherent slow-motion pulse (e.g., on high-speed THE WALL impact).
 * Slows the actual simulation clock (fixed steps), never just visual animations.
 */
export function triggerSlowMoPulse(clock: FixedStepClock, scale = 0.28, durationSec = 2.0): void {
  clock.timeScale = Math.max(0.15, Math.min(1.0, scale));
  clock.slowMoTimer = Math.max(clock.slowMoTimer, durationSec);
}

/**
 * Advance the fixed-step accumulator and return how many fixed physics steps to run this frame.
 */
export function advanceFixedStepClock(clock: FixedStepClock, rawFrameDt: number): number {
  const clampedRaw = Math.max(0, Math.min(MAX_FRAME_DT, Number.isFinite(rawFrameDt) ? rawFrameDt : 0));

  if (clock.slowMoTimer > 0) {
    clock.slowMoTimer -= clampedRaw;
    if (clock.slowMoTimer <= 0) {
      clock.slowMoTimer = 0;
      clock.timeScale = 1.0;
    }
  }

  clock.accumulator += clampedRaw * clock.timeScale;

  let steps = 0;
  while (clock.accumulator >= clock.fixedDt && steps < clock.maxSubsteps) {
    clock.accumulator -= clock.fixedDt;
    clock.simTime += clock.fixedDt;
    steps += 1;
  }

  // Prevent spiral-of-death runaway on severe frame drops
  if (steps === clock.maxSubsteps && clock.accumulator > clock.fixedDt) {
    clock.accumulator = clock.fixedDt * 0.5;
  }

  clock.alpha = clock.fixedDt > 0 ? Math.min(1, Math.max(0, clock.accumulator / clock.fixedDt)) : 0;
  clock.substepsLastTick = steps;
  return steps;
}

export function resetFixedStepClock(clock: FixedStepClock): void {
  clock.accumulator = 0;
  clock.timeScale = 1.0;
  clock.alpha = 0;
  clock.substepsLastTick = 0;
  clock.slowMoTimer = 0;
}

/**
 * Zero-external-dependency event bus with duplicate-dispatch guarding and bounded ring trace.
 */
export class SimulationEventBus {
  private readonly handlers = new Map<SimEventType, Set<(ev: SimEvent) => void>>();
  private readonly recentEvents: SimEvent[] = [];
  private readonly lastEmitTime = new Map<string, number>();
  private totalPublished = 0;

  subscribe(type: SimEventType, handler: (ev: SimEvent) => void): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }

  publish(ev: SimEvent, dedupeWindowSec = 0.08): boolean {
    const key = `${ev.type}:${ev.participantA}:${ev.participantB ?? ''}`;
    const prev = this.lastEmitTime.get(key);
    if (dedupeWindowSec > 0 && prev !== undefined && ev.time - prev < dedupeWindowSec && ev.time >= prev) {
      return false;
    }
    this.lastEmitTime.set(key, ev.time);
    this.totalPublished += 1;

    this.recentEvents.push(ev);
    if (this.recentEvents.length > MAX_RECENT_EVENTS) {
      this.recentEvents.shift();
    }

    const listeners = this.handlers.get(ev.type);
    if (listeners) {
      for (const fn of listeners) fn(ev);
    }
    return true;
  }

  getRecent(limit = 8): readonly SimEvent[] {
    if (limit >= this.recentEvents.length) return this.recentEvents;
    return this.recentEvents.slice(this.recentEvents.length - limit);
  }

  getTotalCount(): number {
    return this.totalPublished;
  }

  clear(): void {
    this.recentEvents.length = 0;
    this.lastEmitTime.clear();
  }
}

export interface VehicleOwnershipEntry {
  vehicleId: string;
  owner: VehicleControllerOwner;
  driverId: string | null;
  parked: boolean;
}

/**
 * Enforces single authoritative controller ownership per vehicle.
 * Prevents duplicate AI/player controllers and ensures parked vehicles stay completely motionless.
 */
export class VehicleControllerRegistry {
  private readonly entries = new Map<string, VehicleOwnershipEntry>();

  register(vehicleId: string): void {
    if (!this.entries.has(vehicleId)) {
      this.entries.set(vehicleId, {
        vehicleId,
        owner: 'none',
        driverId: null,
        parked: true,
      });
    }
  }

  get(vehicleId: string): VehicleOwnershipEntry {
    let entry = this.entries.get(vehicleId);
    if (!entry) {
      entry = { vehicleId, owner: 'none', driverId: null, parked: true };
      this.entries.set(vehicleId, entry);
    }
    return entry;
  }

  assign(vehicleId: string, owner: VehicleControllerOwner, driverId: string | null): void {
    // Prevent one driver from simultaneously owning two vehicles
    if (driverId) {
      for (const existing of this.entries.values()) {
        if (existing.vehicleId !== vehicleId && existing.driverId === driverId) {
          existing.owner = 'none';
          existing.driverId = null;
          existing.parked = true;
        }
      }
    }
    const entry = this.get(vehicleId);
    entry.owner = owner;
    entry.driverId = owner === 'none' ? null : driverId;
    entry.parked = owner === 'none';
  }

  release(vehicleId: string): void {
    const entry = this.get(vehicleId);
    entry.owner = 'none';
    entry.driverId = null;
    entry.parked = true;
  }

  releaseAll(): void {
    for (const entry of this.entries.values()) {
      entry.owner = 'none';
      entry.driverId = null;
      entry.parked = true;
    }
  }

  list(): VehicleOwnershipEntry[] {
    return Array.from(this.entries.values());
  }
}

export function classifyPerformanceTier(distanceMeters: number): PerformanceTier {
  if (distanceMeters <= 95) return 'near';
  if (distanceMeters <= 240) return 'region';
  return 'distant';
}

export interface CrashTestRecord {
  id: string;
  facility: 'THE WALL' | 'Aquatics Lab' | 'Facility';
  vehicleId: string;
  vehicleLabel: string;
  speedKmh: number;
  massKg: number;
  impactEnergyKj: number;
  damagePct: number;
  timeSec: number;
}

export class EngineeringHistoryLog {
  private readonly records: CrashTestRecord[] = [];
  private seq = 1;

  record(entry: Omit<CrashTestRecord, 'id'>): CrashTestRecord {
    const rec: CrashTestRecord = { ...entry, id: `run-${this.seq++}` };
    this.records.unshift(rec);
    if (this.records.length > MAX_CRASH_HISTORY) {
      this.records.pop();
    }
    return rec;
  }

  list(limit = 6): readonly CrashTestRecord[] {
    return limit >= this.records.length ? this.records : this.records.slice(0, limit);
  }

  clear(): void {
    this.records.length = 0;
  }
}

export interface VehicleDiagnosticRow {
  id: string;
  label: string;
  owner: VehicleControllerOwner;
  parked: boolean;
  speedKmh: number;
  wheelSpinRad: number;
  wheelRadiusM: number;
}

export interface SimDiagnosticsSnapshot {
  simTime: number;
  timeScale: number;
  substepsLastTick: number;
  physicsStepMs: number;
  totalEvents: number;
  recentEventLabels: string[];
  vehicleRows: VehicleDiagnosticRow[];
  crashHistory: readonly CrashTestRecord[];
}

import type { EngineInduction } from './vehicleConfig';
import type { PerfStats } from './perfGovernor';
import type { RealityLabSnapshot } from './realityLab/realityLabWorld';

export enum GameState {
  Title = 'title',
  Garage = 'garage',
  Playing = 'playing',
  Paused = 'paused',
  Finished = 'finished',
}

export enum GameMode {
  FreeDrive = 'freedrive',
  TimeTrial = 'timetrial',
  Shift = 'shift',
  Stunt = 'stunt',
  RealityLab = 'realitylab',
}

export enum CameraMode {
  Chase = 'chase',
  Cockpit = 'cockpit',
}

export enum GraphicsPreset {
  Performance = 'performance',
  Balanced = 'balanced',
  Quality = 'quality',
}

export enum TouchControlsMode {
  Auto = 'auto',
  On = 'on',
  Off = 'off',
}

export enum SurfaceType {
  Asphalt = 'asphalt',
  Skidpad = 'skidpad',
  Curb = 'curb',
  Grass = 'grass',
  Gravel = 'gravel',
  Sand = 'sand',
  Mud = 'mud',
  Snow = 'snow',
  Ice = 'ice',
  Plastic = 'plastic',
}

export type SteeringStyle = 'slider' | 'buttons';

export type TouchControlName = 'left' | 'right' | 'throttle' | 'brake' | 'handbrake';

export interface GameSettings {
  graphicsPreset: GraphicsPreset;
  cameraDistance: number; // 0.8 to 1.5 multiplier
  cameraSensitivity: number; // 0.5 to 1.5 multiplier
  touchControls: TouchControlsMode;
  steeringStyle: SteeringStyle; // 'slider' = dual-thumb analog, 'buttons' = classic digital fallback
  steeringDeadZone: number; // 0.00 to 0.12
  touchLookSensitivity: number; // 0.5 to 2.0 multiplier
  touchJoystickSize: number; // 88 to 148 px
  touchButtonSize: number; // 48 to 76 px
  touchButtonOpacity: number; // 0.35 to 0.9
  touchJoystickOffset: number; // 0 to 20vw from safe-area edge
  adaptivePerformance: boolean;
  showPerfOverlay: boolean;
  muted: boolean;
}

export interface GraphicsProfile {
  preset: GraphicsPreset;
  label: string;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  antialias: boolean;
  maxParticles: number;
  drawDistance: number;
  treeDensity: number; // 0.45 to 1.0
  rockDensity: number;
  rainCount: number;
  buildingDensity: number;
  bloomEnabled: boolean;
  bloomStrength: number;
  colorGradeEnabled: boolean;
  wetRippleQuality: number; // 0 = off/minimal, 1 = standard, 2 = rich
  dynamicStreetLights: number; // pooled moving PointLights near car
}

export interface InputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
}

export interface TrackPoint {
  x: number;
  z: number;
  tx: number; // unit tangent x
  tz: number; // unit tangent z
  nx: number; // unit right-hand normal x (tangent rotated +90deg on XZ: (-tz, tx))
  nz: number; // unit right-hand normal z
  s: number; // cumulative arc length from start/finish line
  curvature: number; // signed curvature (rad/m)
}

export interface BarrierSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  nx: number; // inward normal pointing toward playable side
  nz: number;
  length: number;
  kind: 'guardrail' | 'tirewall' | 'building' | 'cone_boundary';
}

export interface Checkpoint {
  index: number; // 0 = finish line, 1..3 = sector gates
  s: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  halfWidth: number;
}

export interface VehicleState {
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number; // vertical speed for Stunt jumps/ramps
  heading: number; // radians; 0 = +X, +PI/2 = +Z (clockwise seen from above)
  visualPitch: number; // radians for ramps/loops/airtime
  visualRoll: number; // radians for barrel rolls/banked turns
  angularVel: number;
  speed: number; // signed forward speed (m/s)
  speedAbs: number; // magnitude of velocity (m/s)
  lateralSpeed: number; // sideways velocity in local frame (m/s)
  steerAngle: number; // front wheel steer angle (radians)
  wheelSpin: number; // cumulative wheel rotation (radians)
  gear: number; // -1 = R, 0 = N, 1..6
  rpm: number; // 900..8200
  boostBar: number; // 0..1.35 bar for turbo/supercharger
  throttleApplied: number; // smoothed 0..1
  brakeApplied: number; // smoothed 0..1
  isBraking: boolean;
  isReversing: boolean;
  isDrifting: boolean;
  isAirborne: boolean;
  slipRatio: number; // 0..1 tire smoke intensity driver
  surface: SurfaceType;
  pitch: number; // suspension pitch (rad, +nose up)
  roll: number; // suspension roll (rad)
  heave: number; // chassis vertical bounce (m)
  pitchVel: number;
  rollVel: number;
  heaveVel: number;
  wheelCompression: [number, number, number, number]; // FL, FR, RL, RR
  impactIntensity: number; // 0..1 last step collision impulse
  shiftDir: -1 | 0 | 1; // -1 downshift, +1 upshift, 0 none
  shiftTimer: number; // countdown seconds remaining for active shift transition
  prevX: number;
  prevZ: number;
  zone: 'circuit' | 'plaza' | 'offtrack';
  rideHeightOffset: number; // SHIFT terrain suspension lift (m)
  terrainVisualBlend: number; // 0 = street/aero, 1 = rugged off-road setup
}

export interface LapState {
  currentLap: number; // 1-based
  totalLaps: number;
  nextCheckpoint: number; // 1, 2, 3, then 0 for finish line
  checkpointsPassed: number; // count in current lap (0..3)
  countdown: number; // seconds remaining before GO (>0 holds car)
  raceStarted: boolean;
  lapTimer: number; // current lap elapsed (s)
  totalTime: number; // total trial time (s)
  lapTimes: number[]; // completed lap durations
  bestLap: number | null;
  isNewBest: boolean;
  finished: boolean;
  wrongWay: boolean;
  lastCheckpointFlash: number; // seconds remaining for sector feedback
  lastLapFlash: number;
  lastLapTime: number | null;
}

export interface ShiftSnapshot {
  regionName: string;
  regionId: string;
  nextRegionName: string;
  distanceToNext: number;
  journeyProgress: number; // 0..1
  warningActive: boolean;
  surfaceLabel: string;
  tireSetup: string;
}

export interface StuntSnapshot {
  worldName: string;
  score: number;
  bestScore: number;
  combo: number;
  airtimeSec: number;
  activeLabel: string;
  loopsCompleted: number;
  boostActive: boolean;
}

export interface CinematicSnapshot {
  active: boolean;
  label: string;
  phaseText: string;
  progress: number;
  skippable: boolean;
}

export interface HudSnapshot {
  gameState: GameState;
  mode: GameMode;
  cameraMode: CameraMode;
  speedKmh: number;
  gearLabel: string;
  rpmRatio: number;
  boostBar: number;
  maxBoostBar: number;
  induction: EngineInduction;
  surface: SurfaceType;
  zone: 'circuit' | 'plaza' | 'offtrack';
  isDrifting: boolean;
  driftAngleDeg: number;
  wrongWay: boolean;
  countdown: number;
  currentLap: number;
  totalLaps: number;
  lapTimer: number;
  totalTime: number;
  bestLap: number | null;
  lastLapTime: number | null;
  lapTimes: number[];
  isNewBest: boolean;
  checkpointsPassed: number;
  totalCheckpoints: number;
  lastCheckpointFlash: number;
  lastLapFlash: number;
  carX: number;
  carZ: number;
  carHeading: number;
  shift: ShiftSnapshot | null;
  stunt: StuntSnapshot | null;
  cinematic: CinematicSnapshot | null;
  perf: PerfStats | null;
  realityLab?: RealityLabSnapshot | null;
}

# GRIDBREAKER Connected World & Simulation Architecture

## 1. Shared Simulation Backbone (`src/game/realityLab/simulationCore.ts`)
- **SI Conventions**: meters, seconds, m/s, kg, Joules, `WORLD_GRAVITY = 9.81 m/s²`.
- **Fixed-Step Clock (`FixedStepClock`)**: `FIXED_DT = 1/60s`, `MAX_SUBSTEPS = 4`, clamped `rawFrameDt <= 0.08s`. Coherent `timeScale` slow motion (`triggerSlowMoPulse`) slows the actual simulation steps, never just visual animations.
- **Event Bus (`SimulationEventBus`)**: Typed events (`impact`, `vehicle_state`, `water_transition`, `structural_damage`, `bodyguard_state`, `repair`, `crash_test`) with `(type, participantA, participantB)` deduplication and a bounded 64-event ring trace.
- **Authoritative Ownership (`VehicleControllerRegistry`)**: Enforces single driver/controller ownership (`none` | `player` | `ai`) across all 6 vehicles and marks unoccupied vehicles strictly `parked = true`.
- **Engineering History (`EngineeringHistoryLog`)**: Bounded 24-run log capturing `THE WALL` crash-test speed, mass, kinetic energy (`0.5 * m * v^2`), and damage %.

## 2. Authoritative Update Order (per frame inside `realityLabWorld.ts`)
1. Input merging & pause/replay guard (`experimentCore.ts`).
2. `advanceFixedStepClock(simClock, rawDt)` -> fixed `dt` + slow-mo pulse decay.
3. Connected world streaming (`connectedWorldScene.ts` / `connectedWorldCore.ts`).
4. Specialized vehicle solvers (single owner per vehicle):
   - Warhawk 4-wheel buggy (`warhawkCore.ts` + `warhawkRig.ts`)
   - Cam's & Marcus's 6-speed Dirt Bikes (`dirtBikeCore.ts` — 2-wheel + lean + wheelie + parked hold)
   - Marcus's GT & Kane's Interceptor SUV (`stepSimpleCarPhysics` with `wheelRadius` & parked hold)
5. `THE WALL` steel crash-barrier impact check -> zone damage, spark pool, audio, auto slow-mo, `EngineeringHistoryLog`, `SimulationEventBus`.
6. Persistent Bodyguard AI (`bodyguardCore.ts`) — exclusive owner of `car-kane` when `inSuv === true`.
7. Character locomotion/ragdoll, material panels, debris pool, props, water basin (`WATER_BASIN` + animated Aquatics Waterfall).
8. Rig transforms & 2-node wheel pivot sync (`steerPivot` Y → `spinPivot` Z → `tireMesh`).
9. Universal camera rig (`vehicleDynamics.ts`), replay buffer capture, audio telemetry, HUD snapshot.

## 3. Root-Cause Bug Fixes Recorded in This Milestone
- **Bug A — Bodyguard SUV / Marcus GT erratic wheel spin**: Both rigs previously applied `rotation.z` and `rotation.y` directly to a mesh pre-rotated `rotation.x = Math.PI / 2` (Euler `'XYZ'` gimbal turning rolling spin into vertical turntable yaw), and `stepSimpleCarPhysics` hardcoded wheel radius `0.34` instead of Kane's SUV `0.43`. **Fixed** by upgrading both rigs to Warhawk's 2-node `steerPivot` → `spinPivot` → `tireMesh` hierarchy and using `car.wheelRadius`.
- **Bug B — Empty motorcycles / Marcus GT driving away on spawn**: Passing `{ brake: 0.35 }` to unoccupied vehicles hit the reverse-acceleration branch (`fwdSpeed <= 0.65 => longAccel -= brake * 6.5 * grip`), reversing empty vehicles away from Frame 1. **Fixed** with explicit `parked: true` hold state in `dirtBikeCore.ts` and `stepSimpleCarPhysics` plus zeroed inputs on spawn/dismount/reset.

## 4. Implementation Maturity Matrix
- **Implemented & Unit-Tested**: Shared fixed-step clock, event bus, controller registry, performance tier helper, 6-vehicle fleet, Warhawk turret/spin-up/heat/casings, 6-speed dirt bike + parked hold, Kane 10-state escort AI, SUV 2-node wheel pivots, connected 5-region world terrain/LOD, `THE WALL` steel barrier & energy log, Aquatics Waterfall animation + mist + water transition events, diagnostics UI overlay.
- **Foundational / Partial**: Zone-based car deformation (not BeamNG full soft-body node/beam); pre-defined structural panel failure (not full multi-story building collapse); shader + animated plane + mist particle waterfall (not full SPH/Eulerian fluid sim); roaming enemy AI threats are not yet spawned in-world to trigger Kane's live combat state outside tests.
- **Unverified on Physical Hardware**: Android Moto G Play (2024) real-world FPS, thermals, WebAudio mix balance, and multi-finger touch ergonomics.

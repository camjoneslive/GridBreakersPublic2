import {
  clampToConnectedWorldBounds as clampToFacilityBounds,
  sampleConnectedWorldTerrain as sampleFacilityTerrain,
} from './connectedWorldCore';

export type CharacterRole = 'player' | 'driver' | 'weapons' | 'companion' | 'engineer';

export type CharacterPosture =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'sprint'
  | 'crouch'
  | 'kneel'
  | 'prone'
  | 'crawl'
  | 'jump'
  | 'driving'
  | 'riding_bike'
  | 'passenger'
  | 'passenger_bike'
  | 'boarding'
  | 'stumble'
  | 'ragdoll'
  | 'recovering';

export type CompanionState =
  | 'following'
  | 'waiting'
  | 'approaching_car'
  | 'approaching_bike'
  | 'boarding'
  | 'riding_car'
  | 'riding_bike'
  | 'exiting';

export type WeaponsAiPhase =
  | 'moving_to_station'
  | 'taking_stance'
  | 'firing_burst'
  | 'assessing'
  | 'reloading';

export interface RagdollLimb {
  name: 'pelvis' | 'torso' | 'head' | 'lArm' | 'rArm' | 'lLeg' | 'rLeg';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  mass: number;
  radius: number;
}

export interface CharacterState {
  id: string;
  name: string;
  role: CharacterRole;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number; // radians; 0 = +X, +PI/2 = +Z
  pitch: number; // look pitch
  mass: number; // kg
  radius: number;
  height: number;
  posture: CharacterPosture;
  crouchLevel: number; // 0 = stand, 0.5 = crouch/kneel, 1.0 = prone
  grounded: boolean;
  walkPhase: number;
  balance: number; // 0..1; dropping below 0 triggers ragdoll; <0.72 triggers partial stumble
  stumbleTimer: number;
  stumbleDirX: number;
  stumbleDirZ: number;
  ragdollTimer: number;
  recoveryTimer: number;
  isRagdoll: boolean;
  limbs: RagdollLimb[];
  carriedObjectId: string | null;
  inVehicle: boolean;
  occupiedVehicleId: string | null;
  vehicleSeat: 'none' | 'driver' | 'passenger';
  boardingTimer: number;
  // Companion (Elena) state machine
  companionState: CompanionState;
  companionCommand: 'follow' | 'wait';
  // Weapons Tester / shooter state
  weaponEquipped: boolean;
  aiming: boolean;
  ammo: number;
  reloadTimer: number;
  fireCooldown: number;
  recoilKick: number;
  aimTargetIdx: number;
  weaponsPhase: WeaponsAiPhase;
  weaponsStationIdx: number;
  burstRemaining: number;
  // AI memory
  aiTimer: number;
  aiWaypointIdx: number;
  statusText: string;
  lastImpactBodyPart: string;
}

export interface CharacterMoveInput {
  moveForward: number; // -1..1
  moveRight: number; // -1..1
  sprint: boolean;
  jump: boolean;
  crouchToggle?: boolean;
  proneToggle?: boolean;
}

export function applyCharacterLook(
  char: CharacterState,
  yawDelta: number,
  pitchDelta: number,
): void {
  char.yaw = Math.atan2(Math.sin(char.yaw + yawDelta), Math.cos(char.yaw + yawDelta));
  char.pitch = Math.max(-0.65, Math.min(0.65, char.pitch + pitchDelta));
}

export function toggleCharacterWeapon(char: CharacterState): boolean {
  if (char.inVehicle) return char.weaponEquipped;
  char.weaponEquipped = !char.weaponEquipped;
  if (!char.weaponEquipped) {
    char.aiming = false;
  } else if (char.ammo <= 0 && char.reloadTimer <= 0) {
    char.ammo = 12;
  }
  return char.weaponEquipped;
}

export function triggerCharacterReload(char: CharacterState): boolean {
  if (!char.weaponEquipped || char.inVehicle || char.reloadTimer > 0 || char.ammo >= 12) {
    return false;
  }
  char.reloadTimer = 1.6;
  return true;
}

export function createRagdollLimbs(x: number, y: number, z: number): RagdollLimb[] {
  return [
    { name: 'pelvis', x, y: y + 0.94, z, vx: 0, vy: 0, vz: 0, mass: 18, radius: 0.2 },
    { name: 'torso', x, y: y + 1.32, z, vx: 0, vy: 0, vz: 0, mass: 26, radius: 0.22 },
    { name: 'head', x, y: y + 1.66, z, vx: 0, vy: 0, vz: 0, mass: 6, radius: 0.14 },
    { name: 'lArm', x, y: y + 1.24, z: z - 0.34, vx: 0, vy: 0, vz: 0, mass: 6, radius: 0.09 },
    { name: 'rArm', x, y: y + 1.24, z: z + 0.34, vx: 0, vy: 0, vz: 0, mass: 6, radius: 0.09 },
    { name: 'lLeg', x, y: y + 0.48, z: z - 0.14, vx: 0, vy: 0, vz: 0, mass: 12, radius: 0.11 },
    { name: 'rLeg', x, y: y + 0.48, z: z + 0.14, vx: 0, vy: 0, vz: 0, mass: 12, radius: 0.11 },
  ];
}

export function createCharacter(
  id: string,
  name: string,
  role: CharacterRole,
  x: number,
  z: number,
  yaw: number,
  mass: number,
  height = 1.82,
): CharacterState {
  const floor = sampleFacilityTerrain(x, z);
  return {
    id,
    name,
    role,
    x,
    y: floor.y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    pitch: 0,
    mass,
    radius: 0.4,
    height,
    posture: 'idle',
    crouchLevel: 0,
    grounded: true,
    walkPhase: 0,
    balance: 1,
    stumbleTimer: 0,
    stumbleDirX: 0,
    stumbleDirZ: 0,
    ragdollTimer: 0,
    recoveryTimer: 0,
    isRagdoll: false,
    limbs: createRagdollLimbs(x, floor.y, z),
    carriedObjectId: null,
    inVehicle: false,
    occupiedVehicleId: null,
    vehicleSeat: 'none',
    boardingTimer: 0,
    companionState: 'following',
    companionCommand: 'follow',
    weaponEquipped: role === 'weapons',
    aiming: false,
    ammo: 12,
    reloadTimer: 0,
    fireCooldown: 0.8,
    recoilKick: 0,
    aimTargetIdx: 0,
    weaponsPhase: 'moving_to_station',
    weaponsStationIdx: 0,
    burstRemaining: 3,
    aiTimer: 0,
    aiWaypointIdx: 0,
    statusText: role === 'player' ? 'Ready' : 'Active',
    lastImpactBodyPart: 'torso',
  };
}

export function createInitialRoster(): CharacterState[] {
  return [
    // Playable Hero: Cam (muscular build, full beard, sunglasses, tactical fatigues)
    createCharacter('cam', 'Cam', 'player', -2, 4, -Math.PI * 0.5, 92, 1.86),
    // NPC 01 — Driver / Rider (Marcus owns car-marcus and bike-marcus!)
    createCharacter('npc-driver', 'Marcus', 'driver', 18.2, 1.5, Math.PI, 82, 1.82),
    // NPC 02 — Weapons Tester (Maya navigates between 4 firing stations!)
    createCharacter('npc-weapons', 'Maya', 'weapons', 23.5, -10, 0, 65, 1.72),
    // NPC 03 — Cam's Companion (Elena boards both car-cam AND bike-cam pillion!)
    createCharacter('npc-companion', 'Elena', 'companion', -3.8, 2.0, -Math.PI * 0.5, 64, 1.71),
    // NPC 04 — Engineer / Interaction Tester (Devon)
    createCharacter('npc-engineer', 'Devon', 'engineer', -16, -20, Math.PI * 0.25, 84, 1.80),
  ];
}

/**
 * Partial physics stumble reaction for glancing blows / loss of balance before full ragdoll.
 */
export function triggerStumble(
  char: CharacterState,
  dirX: number,
  dirZ: number,
  severity = 0.45,
): void {
  if (char.inVehicle || char.isRagdoll) return;
  const len = Math.hypot(dirX, dirZ) || 1;
  char.stumbleTimer = Math.max(char.stumbleTimer, 0.42 + severity * 0.35);
  char.stumbleDirX = dirX / len;
  char.stumbleDirZ = dirZ / len;
  char.balance = Math.max(0.05, char.balance - severity * 0.45);
  char.vx += (dirX / len) * (1.8 + severity * 2.2);
  char.vz += (dirZ / len) * (1.8 + severity * 2.2);
  char.posture = 'stumble';
}

/**
 * Transitions a character from animation into full multi-limb ragdoll state
 * preserving linear momentum plus rotational torque around the contact point.
 * No exaggerated upward float — vertical impulse scales realistically with hit height.
 */
export function triggerRagdoll(
  char: CharacterState,
  impulseVx: number,
  impulseVy: number,
  impulseVz: number,
  contactOffsetY = 1.0,
): void {
  if (char.inVehicle) return;
  char.isRagdoll = true;
  char.posture = 'ragdoll';
  char.ragdollTimer = 1.65;
  char.recoveryTimer = 0;
  char.stumbleTimer = 0;
  char.balance = 0;
  char.vx = impulseVx;
  char.vy = Math.min(4.8, impulseVy);
  char.vz = impulseVz;
  char.lastImpactBodyPart =
    contactOffsetY > 1.4 ? 'head' : contactOffsetY > 0.75 ? 'torso' : 'legs';

  const cosY = Math.cos(char.yaw);
  const sinY = Math.sin(char.yaw);
  const rightX = -sinY;
  const rightZ = cosY;

  const offsets: Array<[number, number, number]> = [
    [0, 0.92, 0],
    [0, 1.32, 0],
    [0, 1.66, 0],
    [0, 1.24, -0.34],
    [0, 1.24, 0.34],
    [0, 0.48, -0.14],
    [0, 0.48, 0.14],
  ];

  // Clamp total horizontal impulse so bodies tumble plausibly rather than launching across the map
  const hSpd = Math.hypot(impulseVx, impulseVz);
  const scale = hSpd > 14 ? 14 / hSpd : 1;
  const safeVx = impulseVx * scale;
  const safeVz = impulseVz * scale;
  const safeVy = Math.min(4.6, Math.max(-2.0, impulseVy));

  for (let i = 0; i < char.limbs.length; i++) {
    const l = char.limbs[i];
    const [ox, oy, oz] = offsets[i];
    l.x = char.x + cosY * ox + rightX * oz;
    l.y = Math.max(char.y + l.radius + 0.05, char.y + oy);
    l.z = char.z + sinY * ox + rightZ * oz;
    // Leverage torque: hitting low flips feet out while upper body lags; hitting high pushes head back
    const lever = 1 + (oy - contactOffsetY) * 0.42;
    const detJitter = Math.sin((i + 1) * 2.13 + char.x) * 0.45;
    l.vx = safeVx * Math.max(0.28, Math.min(1.55, lever)) + detJitter;
    l.vy = safeVy + (oy > contactOffsetY ? 0.35 : -0.25);
    l.vz = safeVz * Math.max(0.28, Math.min(1.55, lever)) - detJitter;
  }
}

const RAGDOLL_LINKS: Array<[number, number, number]> = [
  [0, 1, 0.38], // pelvis - torso
  [1, 2, 0.33], // torso - head
  [1, 3, 0.36], // torso - left arm
  [1, 4, 0.36], // torso - right arm
  [0, 5, 0.48], // pelvis - left leg
  [0, 6, 0.48], // pelvis - right leg
];

export function stepCharacterPhysics(
  char: CharacterState,
  input: CharacterMoveInput,
  dt: number,
): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  char.recoilKick = Math.max(0, char.recoilKick - safeDt * 6.0);
  if (char.reloadTimer > 0) {
    char.reloadTimer = Math.max(0, char.reloadTimer - safeDt);
    if (char.reloadTimer === 0) char.ammo = 12;
  }
  if (char.fireCooldown > 0) char.fireCooldown = Math.max(0, char.fireCooldown - safeDt);

  if (char.inVehicle) {
    char.isRagdoll = false;
    char.stumbleTimer = 0;
    return;
  }

  // Ragdoll articulated 7-body limb simulation with joint relaxation, surface friction & damping
  if (char.isRagdoll) {
    for (let i = 0; i < char.limbs.length; i++) {
      const l = char.limbs[i];
      const terr = sampleFacilityTerrain(l.x, l.z);
      l.vy -= 18.0 * safeDt;
      // Air drag prevents runaway floating
      const airDamp = Math.pow(0.76, safeDt);
      l.vx *= airDamp;
      l.vz *= airDamp;
      l.x += l.vx * safeDt;
      l.y += l.vy * safeDt;
      l.z += l.vz * safeDt;

      // Water buoyancy resistance (settles gently near surface without skyrocketing)
      if (terr.inWater && l.y < terr.y + terr.waterDepth) {
        l.vy += 12.0 * safeDt;
        l.vx *= Math.pow(0.18, safeDt);
        l.vz *= Math.pow(0.18, safeDt);
        l.vy *= Math.pow(0.18, safeDt);
      }

      const floorY = terr.y + l.radius;
      if (l.y < floorY) {
        l.y = floorY;
        const bounce = terr.isSoftLanding ? 0.04 : 0.16;
        l.vy = Math.abs(l.vy) > 1.6 ? -l.vy * bounce : 0;
        const fric = Math.max(0.28, 1 - 7.5 * Math.max(0.35, terr.spec.grip) * safeDt);
        l.vx *= fric;
        l.vz *= fric;
        // Downhill slope slide force on ramps/hills
        if (Math.hypot(terr.slopeX, terr.slopeZ) > 0.15) {
          l.vx -= terr.slopeX * 9.5 * safeDt;
          l.vz -= terr.slopeZ * 9.5 * safeDt;
        }
      }
      const cl = clampToFacilityBounds(l.x, l.z, l.radius);
      l.x = cl.x;
      l.z = cl.z;
      if (cl.hitWall) {
        l.vx *= -0.25;
        l.vz *= -0.25;
      }
    }

    // 4 relaxation iterations preserve anatomical lengths tightly with velocity bleed
    for (let iter = 0; iter < 4; iter++) {
      for (let k = 0; k < RAGDOLL_LINKS.length; k++) {
        const [aIdx, bIdx, restLen] = RAGDOLL_LINKS[k];
        const a = char.limbs[aIdx];
        const b = char.limbs[bIdx];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dy, dz) || 0.0001;
        const diff = (dist - restLen) / dist;
        const invA = 1 / a.mass;
        const invB = 1 / b.mass;
        const sumInv = invA + invB;
        const pushA = diff * (invA / sumInv) * 0.92;
        const pushB = diff * (invB / sumInv) * 0.92;
        a.x += dx * pushA;
        a.y += dy * pushA;
        a.z += dz * pushA;
        b.x -= dx * pushB;
        b.y -= dy * pushB;
        b.z -= dz * pushB;
        // Keep solved limbs above floor so legs/head never tunnel underground
        const ta = sampleFacilityTerrain(a.x, a.z).y + a.radius;
        const tb = sampleFacilityTerrain(b.x, b.z).y + b.radius;
        if (a.y < ta) a.y = ta;
        if (b.y < tb) b.y = tb;
      }
    }

    // Anchor character root directly to settled pelvis position (zero teleportation)
    const pelvis = char.limbs[0];
    char.x = pelvis.x;
    char.z = pelvis.z;
    const tGround = sampleFacilityTerrain(char.x, char.z);
    char.y = Math.max(tGround.y, pelvis.y - pelvis.radius);
    char.vx = pelvis.vx;
    char.vy = pelvis.vy;
    char.vz = pelvis.vz;

    const speed = Math.hypot(pelvis.vx, pelvis.vz);
    if (speed < 0.85 && Math.abs(pelvis.vy) < 0.6) {
      char.ragdollTimer -= safeDt;
    } else {
      char.ragdollTimer = Math.max(char.ragdollTimer, 0.45);
    }

    if (char.ragdollTimer <= 0) {
      char.isRagdoll = false;
      char.posture = 'recovering';
      char.recoveryTimer = 0.65;
      char.balance = 0.72;
      char.y = tGround.y;
    }
    return;
  }

  // Smooth stand-up recovery from fallen ragdoll pose
  if (char.recoveryTimer > 0) {
    char.recoveryTimer = Math.max(0, char.recoveryTimer - safeDt);
    char.posture = 'recovering';
    char.balance = Math.min(1, char.balance + safeDt * 0.7);
    const terr = sampleFacilityTerrain(char.x, char.z);
    char.y += (terr.y - char.y) * (1 - Math.exp(-10 * safeDt));
    char.vx *= 0.82;
    char.vz *= 0.82;
    return;
  }

  // Partial physics stumble decay (still on feet, upper body tilts off-balance)
  if (char.stumbleTimer > 0) {
    char.stumbleTimer = Math.max(0, char.stumbleTimer - safeDt);
    char.posture = 'stumble';
    char.vx *= Math.pow(0.18, safeDt);
    char.vz *= Math.pow(0.18, safeDt);
    char.x += char.vx * safeDt;
    char.z += char.vz * safeDt;
    const cl = clampToFacilityBounds(char.x, char.z, char.radius);
    char.x = cl.x;
    char.z = cl.z;
    char.y = sampleFacilityTerrain(char.x, char.z).y;
    return;
  }

  // Normal standing / crouch / prone locomotion
  const terr = sampleFacilityTerrain(char.x, char.z);
  const cosY = Math.cos(char.yaw);
  const sinY = Math.sin(char.yaw);
  const rightX = -sinY;
  const rightZ = cosY;

  let wishX = cosY * input.moveForward + rightX * input.moveRight;
  let wishZ = sinY * input.moveForward + rightZ * input.moveRight;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  const targetCrouch =
    char.posture === 'prone' || char.posture === 'crawl'
      ? 1.0
      : char.posture === 'crouch' || char.posture === 'kneel'
        ? 0.5
        : 0.0;
  char.crouchLevel += (targetCrouch - char.crouchLevel) * (1 - Math.exp(-10 * safeDt));

  let maxSpd = 3.8; // walk
  if (char.crouchLevel >= 0.8) maxSpd = 1.6;
  else if (char.crouchLevel >= 0.35) maxSpd = 2.4;
  else if (input.sprint && wishLen > 0.1) maxSpd = 7.2;
  else if (wishLen > 0.75) maxSpd = 5.1; // jog

  maxSpd *= terr.spec.footSpeedMult * (terr.inWater ? 0.72 : 1.0);

  const accel = char.grounded ? 22 * terr.spec.grip : 6;
  const targetVx = wishX * maxSpd;
  const targetVz = wishZ * maxSpd;
  char.vx += (targetVx - char.vx) * Math.min(1, accel * safeDt);
  char.vz += (targetVz - char.vz) * Math.min(1, accel * safeDt);

  if (input.jump && char.grounded && char.crouchLevel < 0.7) {
    char.vy = 6.2;
    char.grounded = false;
    char.posture = 'jump';
  }

  const prevY = char.y;
  char.vy -= 16.5 * safeDt;
  char.x += char.vx * safeDt;
  char.z += char.vz * safeDt;
  char.y += char.vy * safeDt;

  const clamped = clampToFacilityBounds(char.x, char.z, char.radius);
  if (clamped.hitWall) {
    char.x = clamped.x;
    char.z = clamped.z;
    char.vx *= 0.2;
    char.vz *= 0.2;
  }

  const nextTerr = sampleFacilityTerrain(char.x, char.z);
  if (char.y <= nextTerr.y) {
    const landingVy = -char.vy;
    char.y = nextTerr.y;
    char.vy = 0;
    char.grounded = true;
    // Heavy fall from tower / platform triggers realistic landing ragdoll (softened by landing mat!)
    if (!nextTerr.isSoftLanding && landingVy > 7.8 && prevY > nextTerr.y - 0.1) {
      triggerRagdoll(char, char.vx * 0.55, 0.2, char.vz * 0.55, 0.25);
      return;
    } else if (!nextTerr.isSoftLanding && landingVy > 5.4 && char.vy === 0) {
      triggerStumble(char, char.vx || Math.cos(char.yaw), char.vz || Math.sin(char.yaw), 0.35);
    }
  } else {
    char.grounded = false;
  }

  const hSpd = Math.hypot(char.vx, char.vz);
  if (hSpd > 0.2) {
    char.walkPhase += hSpd * safeDt * 2.55;
  }
  char.balance = Math.min(1, char.balance + safeDt * 0.65 * nextTerr.spec.balanceMult);

  if (!char.grounded) {
    char.posture = 'jump';
  } else if (char.crouchLevel >= 0.8) {
    char.posture = hSpd > 0.2 ? 'crawl' : 'prone';
  } else if (char.crouchLevel >= 0.35) {
    char.posture = hSpd > 0.2 ? 'crouch' : 'kneel';
  } else if (hSpd > 5.6) {
    char.posture = 'sprint';
  } else if (hSpd > 3.6) {
    char.posture = 'jog';
  } else if (hSpd > 0.2) {
    char.posture = 'walk';
  } else {
    char.posture = 'idle';
  }
}

export interface CharacterCollisionEvent {
  aId: string;
  bId: string;
  impactSpeed: number;
  triggeredRagdoll: boolean;
}

/**
 * Shared character-to-character collision solver handling walking bumps, partial stumbles,
 * running shoulder checks, and tripping over fallen ragdoll bodies without passing through.
 */
export function resolveCharacterCollisions(
  roster: CharacterState[],
): CharacterCollisionEvent[] {
  const events: CharacterCollisionEvent[] = [];
  for (let i = 0; i < roster.length; i++) {
    const a = roster[i];
    if (a.inVehicle) continue;
    for (let j = i + 1; j < roster.length; j++) {
      const b = roster[j];
      if (b.inVehicle) continue;

      const minDist = a.radius + b.radius + 0.08;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz) || 0.0001;
      if (dist >= minDist) continue;

      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = minDist - dist;
      const totalMass = a.mass + b.mass;
      const shareA = b.mass / totalMass;
      const shareB = a.mass / totalMass;

      a.x -= nx * overlap * shareA;
      a.z -= nz * overlap * shareA;
      b.x += nx * overlap * shareB;
      b.z += nz * overlap * shareB;

      const relVx = a.vx - b.vx;
      const relVz = a.vz - b.vz;
      const closing = relVx * nx + relVz * nz;
      if (closing <= 0) continue;

      const impulse = closing * 1.15;
      a.vx -= nx * impulse * shareA;
      a.vz -= nz * impulse * shareA;
      b.vx += nx * impulse * shareB;
      b.vz += nz * impulse * shareB;

      const aSpeed = Math.hypot(a.vx, a.vz);
      const bSpeed = Math.hypot(b.vx, b.vz);
      const impactSpeed = Math.max(closing, Math.abs(aSpeed - bSpeed));
      let ragdolled = false;

      if (b.isRagdoll && !a.isRagdoll && aSpeed > 3.2) {
        triggerRagdoll(a, a.vx * 0.72, 1.1, a.vz * 0.72, 0.35);
        ragdolled = true;
      } else if (a.isRagdoll && !b.isRagdoll && bSpeed > 3.2) {
        triggerRagdoll(b, b.vx * 0.72, 1.1, b.vz * 0.72, 0.35);
        ragdolled = true;
      } else if (closing > 3.4) {
        const bHit = closing * (a.mass / b.mass);
        const aHit = closing * (b.mass / a.mass);
        b.balance -= bHit * 0.26;
        a.balance -= aHit * 0.22;
        if (b.balance <= 0 && !b.isRagdoll) {
          triggerRagdoll(b, nx * closing * 0.85, 0.8, nz * closing * 0.85, 1.1);
          ragdolled = true;
        } else if (b.balance < 0.72 && !b.isRagdoll) {
          triggerStumble(b, nx, nz, 0.35);
        }
        if (a.balance <= 0 && !a.isRagdoll) {
          triggerRagdoll(a, -nx * closing * 0.85, 0.8, -nz * closing * 0.85, 1.1);
          ragdolled = true;
        }
      } else if (closing > 1.6) {
        triggerStumble(b, nx, nz, 0.22);
      }

      if (impactSpeed > 0.8 || ragdolled) {
        events.push({ aId: a.id, bId: b.id, impactSpeed, triggeredRagdoll: ragdolled });
      }
    }
  }
  return events;
}

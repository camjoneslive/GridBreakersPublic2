import { clampToFacilityBounds, sampleFacilityTerrain } from './environmentCore';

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
  | 'passenger'
  | 'ragdoll'
  | 'recovering';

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
  balance: number; // 0..1; dropping below 0 triggers ragdoll
  ragdollTimer: number;
  recoveryTimer: number;
  isRagdoll: boolean;
  limbs: RagdollLimb[];
  carriedObjectId: string | null;
  inVehicle: boolean;
  vehicleSeat: 'none' | 'driver' | 'passenger';
  // Weapons Tester / shooter state
  weaponEquipped: boolean;
  aiming: boolean;
  ammo: number;
  reloadTimer: number;
  fireCooldown: number;
  recoilKick: number;
  aimTargetIdx: number;
  // AI memory
  aiTimer: number;
  aiWaypointIdx: number;
  statusText: string;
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
    { name: 'pelvis', x, y: y + 0.94, z, vx: 0, vy: 0, vz: 0, mass: 18, radius: 0.22 },
    { name: 'torso', x, y: y + 1.32, z, vx: 0, vy: 0, vz: 0, mass: 26, radius: 0.24 },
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
    ragdollTimer: 0,
    recoveryTimer: 0,
    isRagdoll: false,
    limbs: createRagdollLimbs(x, floor.y, z),
    carriedObjectId: null,
    inVehicle: false,
    vehicleSeat: 'none',
    weaponEquipped: role === 'weapons',
    aiming: false,
    ammo: role === 'weapons' ? 12 : 12,
    reloadTimer: 0,
    fireCooldown: 0.8,
    recoilKick: 0,
    aimTargetIdx: 0,
    aiTimer: 0,
    aiWaypointIdx: 0,
    statusText: role === 'player' ? 'Ready' : 'Active',
  };
}

export function createInitialRoster(): CharacterState[] {
  return [
    // Playable Hero: Cam (muscular build, full beard, sunglasses, army fatigues)
    createCharacter('cam', 'Cam', 'player', -2, 4, -Math.PI * 0.5, 92, 1.86),
    // NPC 01 — Driver (Male)
    createCharacter('npc-driver', 'Marcus', 'driver', 7.2, 2.5, Math.PI, 82, 1.82),
    // NPC 02 — Weapons Tester (Female)
    createCharacter('npc-weapons', 'Maya', 'weapons', 23.5, -12, 0, 65, 1.72),
    // NPC 03 — Cam's Companion (Female — athletic brunette tactical soldier)
    createCharacter('npc-companion', 'Elena', 'companion', -3.8, 2.0, -Math.PI * 0.5, 64, 1.71),
    // NPC 04 — Engineer / Interaction Tester (Male)
    createCharacter('npc-engineer', 'Devon', 'engineer', -16, -20, Math.PI * 0.25, 84, 1.80),
  ];
}

/**
 * Transitions a character from animation into full multi-limb ragdoll state
 * preserving linear momentum plus rotational impulse offset.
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
  char.ragdollTimer = 1.85;
  char.recoveryTimer = 0;
  char.balance = 0;
  char.vx = impulseVx;
  char.vy = impulseVy;
  char.vz = impulseVz;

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

  for (let i = 0; i < char.limbs.length; i++) {
    const l = char.limbs[i];
    const [ox, oy, oz] = offsets[i];
    l.x = char.x + cosY * ox + rightX * oz;
    l.y = char.y + oy;
    l.z = char.z + sinY * ox + rightZ * oz;
    // Higher limbs swing faster if struck low (torque around center of mass!)
    const lever = 1 + (oy - contactOffsetY) * 0.35;
    l.vx = impulseVx * Math.max(0.4, lever) + (Math.random() - 0.5) * 0.6;
    l.vy = Math.max(0.8, impulseVy + (i <= 2 ? 0.6 : 0.1));
    l.vz = impulseVz * Math.max(0.4, lever) + (Math.random() - 0.5) * 0.6;
  }
}

const RAGDOLL_LINKS: Array<[number, number, number]> = [
  [0, 1, 0.4], // pelvis - torso
  [1, 2, 0.35], // torso - head
  [1, 3, 0.38], // torso - left arm
  [1, 4, 0.38], // torso - right arm
  [0, 5, 0.5], // pelvis - left leg
  [0, 6, 0.5], // pelvis - right leg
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
    char.posture = char.vehicleSeat === 'driver' ? 'driving' : 'passenger';
    char.isRagdoll = false;
    return;
  }

  // Ragdoll articulated limb simulation with distance constraints & ground friction
  if (char.isRagdoll) {
    for (let i = 0; i < char.limbs.length; i++) {
      const l = char.limbs[i];
      const terr = sampleFacilityTerrain(l.x, l.z);
      l.vy -= 16.5 * safeDt;
      l.x += l.vx * safeDt;
      l.y += l.vy * safeDt;
      l.z += l.vz * safeDt;

      // Water buoyancy resistance if falling into the water basin
      if (terr.inWater && l.y < terr.y + terr.waterDepth) {
        l.vy += 13.5 * safeDt;
        l.vx *= 0.94;
        l.vz *= 0.94;
      }

      const floorY = terr.y + l.radius;
      if (l.y < floorY) {
        l.y = floorY;
        l.vy = Math.abs(l.vy) > 1.8 ? -l.vy * 0.22 : 0;
        const fric = Math.max(0.5, 1 - 5.8 * terr.spec.grip * safeDt);
        l.vx *= fric;
        l.vz *= fric;
      }
      const cl = clampToFacilityBounds(l.x, l.z, l.radius);
      l.x = cl.x;
      l.z = cl.z;
    }

    // 3 relaxation iterations keep limb joints natural without snapping/exploding
    for (let iter = 0; iter < 3; iter++) {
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
        const pushA = diff * (invA / sumInv) * 0.85;
        const pushB = diff * (invB / sumInv) * 0.85;
        a.x += dx * pushA;
        a.y += dy * pushA;
        a.z += dz * pushA;
        b.x -= dx * pushB;
        b.y -= dy * pushB;
        b.z -= dz * pushB;
      }
    }

    // Anchor root smoothly to pelvis position (no teleportation!)
    const pelvis = char.limbs[0];
    char.x = pelvis.x;
    char.z = pelvis.z;
    const tGround = sampleFacilityTerrain(char.x, char.z);
    char.y = Math.max(tGround.y, pelvis.y - 0.14);
    char.vx = pelvis.vx;
    char.vy = pelvis.vy;
    char.vz = pelvis.vz;

    const speed = Math.hypot(pelvis.vx, pelvis.vz);
    if (speed < 1.1) {
      char.ragdollTimer -= safeDt;
    } else {
      char.ragdollTimer = Math.max(char.ragdollTimer, 0.55);
    }

    if (char.ragdollTimer <= 0) {
      char.isRagdoll = false;
      char.posture = 'recovering';
      char.recoveryTimer = 0.65;
      char.balance = 0.65;
    }
    return;
  }

  // Smooth stand-up recovery from ragdoll
  if (char.recoveryTimer > 0) {
    char.recoveryTimer = Math.max(0, char.recoveryTimer - safeDt);
    char.posture = 'recovering';
    char.balance = Math.min(1, char.balance + safeDt * 0.7);
    const terr = sampleFacilityTerrain(char.x, char.z);
    char.y += (terr.y - char.y) * (1 - Math.exp(-9 * safeDt));
    char.vx *= 0.85;
    char.vz *= 0.85;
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
  else if (input.sprint && wishLen > 0.1) maxSpd = 6.9;
  else if (wishLen > 0.75) maxSpd = 4.9; // jog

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
    char.y = nextTerr.y;
    char.vy = 0;
    char.grounded = true;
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
 * Shared character-to-character collision solver handling walking bumps, running impacts,
 * shoulder checks, and tripping over fallen ragdoll bodies without passing through.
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

      // Trip over fallen ragdoll body when moving briskly
      if (b.isRagdoll && !a.isRagdoll && aSpeed > 3.2) {
        triggerRagdoll(a, a.vx * 0.75, 1.8, a.vz * 0.75, 0.35);
        ragdolled = true;
      } else if (a.isRagdoll && !b.isRagdoll && bSpeed > 3.2) {
        triggerRagdoll(b, b.vx * 0.75, 1.8, b.vz * 0.75, 0.35);
        ragdolled = true;
      } else if (closing > 3.4) {
        // Running shoulder collision destabilizes lighter character first
        const bHit = closing * (a.mass / b.mass);
        const aHit = closing * (b.mass / a.mass);
        b.balance -= bHit * 0.26;
        a.balance -= aHit * 0.22;
        if (b.balance <= 0 && !b.isRagdoll) {
          triggerRagdoll(b, nx * closing * 0.85, 1.4, nz * closing * 0.85, 1.1);
          ragdolled = true;
        }
        if (a.balance <= 0 && !a.isRagdoll) {
          triggerRagdoll(a, -nx * closing * 0.85, 1.4, -nz * closing * 0.85, 1.1);
          ragdolled = true;
        }
      }

      if (impactSpeed > 0.8 || ragdolled) {
        events.push({ aId: a.id, bId: b.id, impactSpeed, triggeredRagdoll: ragdolled });
      }
    }
  }
  return events;
}

import { BarrierSegment, Checkpoint, SurfaceType, TrackPoint } from './types';

export const ROAD_WIDTH = 14.0;
export const ROAD_HALF_WIDTH = ROAD_WIDTH * 0.5;
export const CURB_WIDTH = 1.25;
export const GRAVEL_MARGIN = 4.2;
export const WORLD_PLAY_RADIUS = 232;

// Open testing plaza (skidpad) connected directly to the south side of the main straight
export const PLAZA_BOUNDS = {
  centerX: 12,
  centerZ: 70,
  halfW: 48, // x in [-36, +60]
  halfD: 30, // z in [+40, +100]
  cornerRadius: 12,
  connectorMinX: -6,
  connectorMaxX: 30,
  connectorMinZ: ROAD_HALF_WIDTH - 1.5, // overlaps main straight cleanly
  connectorMaxZ: 42,
};

// Closed circuit control points (clockwise in XZ, car drives +X on main straight at z=0)
// Start/finish line is at (16, 0). Car spawns behind the line at (-8, 0) facing +X.
const RAW_CONTROL_POINTS: ReadonlyArray<[number, number]> = [
  [16, 0], // Start / Finish line
  [92, 0], // End of main straight
  [148, -12], // Turn 1 entry (fast right -> North-East)
  [178, -60], // Turn 2 apex (wide sweeping hairpin)
  [144, -118], // Turn 3 exit heading West-North
  [76, -126], // Back straight entry
  [26, -86], // Flowing chicane apex
  [-28, -126], // Fast sweeping north corner
  [-108, -120], // West backstretch
  [-160, -68], // West bowl apex
  [-142, -14], // Final corner apex
  [-74, 0], // Exit onto main straight
];

export interface TrackData {
  points: TrackPoint[];
  totalLength: number;
  checkpoints: Checkpoint[];
  barriers: BarrierSegment[];
  spawn: { x: number; z: number; heading: number };
  skidpadCenter: { x: number; z: number };
  plazaCones: Array<{ x: number; z: number }>;
  minimapPoints: Array<[number, number]>;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function buildClosedSpline(
  control: ReadonlyArray<[number, number]>,
  samples: number,
): TrackPoint[] {
  const n = control.length;
  const raw: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < samples; i++) {
    const u = (i / samples) * n;
    const seg = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const p0 = control[(seg - 1 + n) % n];
    const p1 = control[seg];
    const p2 = control[(seg + 1) % n];
    const p3 = control[(seg + 2) % n];
    raw.push({
      x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
      z: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
    });
  }

  // Compute cumulative arc lengths
  const arcLengths: number[] = [0];
  let total = 0;
  for (let i = 1; i < samples; i++) {
    const dx = raw[i].x - raw[i - 1].x;
    const dz = raw[i].z - raw[i - 1].z;
    total += Math.hypot(dx, dz);
    arcLengths.push(total);
  }
  const closeDx = raw[0].x - raw[samples - 1].x;
  const closeDz = raw[0].z - raw[samples - 1].z;
  total += Math.hypot(closeDx, closeDz);

  // Resample uniformly by arc length so texture UVs & checkpoints are even
  const uniform: Array<{ x: number; z: number; s: number }> = [];
  let cursor = 0;
  for (let i = 0; i < samples; i++) {
    const targetS = (i / samples) * total;
    while (cursor < samples - 1 && arcLengths[cursor + 1] < targetS) {
      cursor++;
    }
    const nextIdx = (cursor + 1) % samples;
    const s0 = arcLengths[cursor];
    const s1 = nextIdx === 0 ? total : arcLengths[nextIdx];
    const frac = s1 > s0 ? (targetS - s0) / (s1 - s0) : 0;
    uniform.push({
      x: raw[cursor].x + (raw[nextIdx].x - raw[cursor].x) * frac,
      z: raw[cursor].z + (raw[nextIdx].z - raw[cursor].z) * frac,
      s: targetS,
    });
  }

  // Compute smooth tangents, right-hand normals, and signed curvature
  const points: TrackPoint[] = [];
  for (let i = 0; i < samples; i++) {
    const prev = uniform[(i - 1 + samples) % samples];
    const curr = uniform[i];
    const next = uniform[(i + 1) % samples];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    // Right-hand normal on XZ when Y is up: rotating (tx, tz) +90 deg toward +Z from +X is (-tz, tx)
    const nx = -tz;
    const nz = tx;

    const dx1 = curr.x - prev.x;
    const dz1 = curr.z - prev.z;
    const dx2 = next.x - curr.x;
    const dz2 = next.z - curr.z;
    const l1 = Math.hypot(dx1, dz1) || 1;
    const l2 = Math.hypot(dx2, dz2) || 1;
    const cross = (dx1 * dz2 - dz1 * dx2) / (l1 * l2);
    const curvature = cross / ((l1 + l2) * 0.5);

    points.push({ x: curr.x, z: curr.z, tx, tz, nx, nz, s: curr.s, curvature });
  }
  return points;
}

function isInPlazaConnectorGap(x: number, z: number): boolean {
  return (
    x >= PLAZA_BOUNDS.connectorMinX - 2 &&
    x <= PLAZA_BOUNDS.connectorMaxX + 2 &&
    z > 1.0 &&
    z < PLAZA_BOUNDS.connectorMaxZ
  );
}

function pointInRoundedRect(
  x: number,
  z: number,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  radius: number,
): number {
  // Returns signed distance (< 0 inside, > 0 outside)
  const dx = Math.abs(x - cx) - (halfW - radius);
  const dz = Math.abs(z - cz) - (halfD - radius);
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
  const inside = Math.min(Math.max(dx, dz), 0);
  return outside + inside - radius;
}

function buildBarriers(points: TrackPoint[]): BarrierSegment[] {
  const barriers: BarrierSegment[] = [];
  const outerOffset = ROAD_HALF_WIDTH + CURB_WIDTH + GRAVEL_MARGIN + 1.4;
  const innerOffset = ROAD_HALF_WIDTH + CURB_WIDTH + 3.4;
  const step = 4;

  // Trackside outer barrier loop (skipping opening to Drift Plaza apron)
  for (let i = 0; i < points.length; i += step) {
    const a = points[i];
    const b = points[(i + step) % points.length];
    const ax = a.x - a.nx * outerOffset; // left-side of clockwise = outer loop edge? Wait check!
    const az = a.z - a.nz * outerOffset;
    const bx = b.x - b.nx * outerOffset;
    const bz = b.z - b.nz * outerOffset;

    // Because control points travel Counter-Clockwise in (+X, -Z) (Wait: (16,0)->(92,0)->(178,-60)->(76,-126)->(-160,-68)->(16,0)):
    // Right-hand normal (-tz, tx) on main straight (tx=1, tz=0) is (0, +1) -> SOUTH (+Z, outer side!)
    // So +n is outer side, -n is inner infield side!
    const oAx = a.x + a.nx * outerOffset;
    const oAz = a.z + a.nz * outerOffset;
    const oBx = b.x + b.nx * outerOffset;
    const oBz = b.z + b.nz * outerOffset;

    const midX = (oAx + oBx) * 0.5;
    const midZ = (oAz + oBz) * 0.5;

    // Skip the opening where the connector apron exits to the Drift Plaza
    if (!isInPlazaConnectorGap(midX, midZ)) {
      const len = Math.hypot(oBx - oAx, oBz - oAz);
      const isTireZone = Math.abs(a.curvature) > 0.014;
      barriers.push({
        ax: oAx,
        az: oAz,
        bx: oBx,
        bz: oBz,
        nx: -((a.nx + b.nx) * 0.5),
        nz: -((a.nz + b.nz) * 0.5),
        length: len,
        kind: isTireZone ? 'tirewall' : 'guardrail',
      });
    }

    // Add selective inner barriers along high-speed corners so player stays framed cleanly
    if (Math.abs(a.curvature) > 0.012 && !isInPlazaConnectorGap(ax, az)) {
      // Keep main straight inner edge open for paddock view/runoff
      const inPitFront = ax > -58 && ax < 48 && az < 0 && az > -30;
      if (!inPitFront) {
        const len = Math.hypot(bx - ax, bz - az);
        barriers.push({
          ax,
          az,
          bx,
          bz,
          nx: (a.nx + b.nx) * 0.5,
          nz: (a.nz + b.nz) * 0.5,
          length: len,
          kind: 'guardrail',
        });
      }
    }
  }

  // Pit lane / Grandstand front safety wall on north side of main straight
  barriers.push({
    ax: -56,
    az: -innerOffset - 2.2,
    bx: 52,
    bz: -innerOffset - 2.2,
    nx: 0,
    nz: 1,
    length: 108,
    kind: 'guardrail',
  });

  // Drift Plaza outer safety perimeter (leaving the northern connector opening clear)
  const { centerX, centerZ, halfW, halfD } = PLAZA_BOUNDS;
  const pad = 2.0;
  const left = centerX - halfW - pad;
  const right = centerX + halfW + pad;
  const top = centerZ - halfD - pad;
  const bottom = centerZ + halfD + pad;

  const pushWall = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
    barriers.push({
      ax,
      az,
      bx,
      bz,
      nx,
      nz,
      length: Math.hypot(bx - ax, bz - az),
      kind: 'tirewall',
    });
  };
  // South wall
  pushWall(left, bottom, right, bottom, 0, -1);
  // West wall
  pushWall(left, top, left, bottom, 1, 0);
  // East wall
  pushWall(right, top, right, bottom, -1, 0);
  // North-west wing wall
  pushWall(left, top, PLAZA_BOUNDS.connectorMinX - 1.5, top, 0, 1);
  // North-east wing wall
  pushWall(PLAZA_BOUNDS.connectorMaxX + 1.5, top, right, top, 0, 1);

  // Connector side fences
  pushWall(
    PLAZA_BOUNDS.connectorMinX - 1.5,
    ROAD_HALF_WIDTH + CURB_WIDTH + GRAVEL_MARGIN + 0.5,
    PLAZA_BOUNDS.connectorMinX - 1.5,
    top,
    1,
    0,
  );
  pushWall(
    PLAZA_BOUNDS.connectorMaxX + 1.5,
    ROAD_HALF_WIDTH + CURB_WIDTH + GRAVEL_MARGIN + 0.5,
    PLAZA_BOUNDS.connectorMaxX + 1.5,
    top,
    -1,
    0,
  );

  // Normalize all barrier normals
  for (const seg of barriers) {
    const nl = Math.hypot(seg.nx, seg.nz) || 1;
    seg.nx /= nl;
    seg.nz /= nl;
  }
  return barriers;
}

function buildPlazaCones(): Array<{ x: number; z: number }> {
  const cones: Array<{ x: number; z: number }> = [];
  const { centerX, centerZ } = PLAZA_BOUNDS;
  // Circular skidpad ring
  const ringR = 16;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    cones.push({ x: centerX - 12 + Math.cos(a) * ringR, z: centerZ + Math.sin(a) * ringR });
  }
  // Slalom gate line on the east side of the plaza
  for (let i = 0; i < 4; i++) {
    cones.push({ x: centerX + 26, z: centerZ - 16 + i * 11 });
  }
  // Entry chevron markers
  cones.push({ x: PLAZA_BOUNDS.connectorMinX + 2, z: 22 });
  cones.push({ x: PLAZA_BOUNDS.connectorMaxX - 2, z: 22 });
  cones.push({ x: PLAZA_BOUNDS.connectorMinX + 2, z: 34 });
  cones.push({ x: PLAZA_BOUNDS.connectorMaxX - 2, z: 34 });
  return cones;
}

export function createTrackData(): TrackData {
  const points = buildClosedSpline(RAW_CONTROL_POINTS, 320);
  const last = points[points.length - 1];
  const totalLength = last.s + Math.hypot(points[0].x - last.x, points[0].z - last.z);

  const checkpoints: Checkpoint[] = [0, 0.25, 0.5, 0.75].map((frac, index) => {
    const idx = Math.floor(frac * points.length) % points.length;
    const p = points[idx];
    return {
      index,
      s: p.s,
      x: p.x,
      z: p.z,
      tx: p.tx,
      tz: p.tz,
      nx: p.nx,
      nz: p.nz,
      halfWidth: ROAD_HALF_WIDTH + CURB_WIDTH + 3.2,
    };
  });

  const barriers = buildBarriers(points);
  const plazaCones = buildPlazaCones();

  // Spawn 20m behind the start/finish line on the main straight, facing +X
  const spawn = { x: -4, z: 0, heading: 0 };

  const minimapPoints: Array<[number, number]> = [];
  for (let i = 0; i < points.length; i += 4) {
    minimapPoints.push([points[i].x, points[i].z]);
  }

  return {
    points,
    totalLength,
    checkpoints,
    barriers,
    spawn,
    skidpadCenter: { x: PLAZA_BOUNDS.centerX, z: PLAZA_BOUNDS.centerZ },
    plazaCones,
    minimapPoints,
  };
}

export const TRACK = createTrackData();

export interface ClosestTrackSample {
  point: TrackPoint;
  index: number;
  distance: number;
  signedOffset: number; // + right/south of centerline, - left/north
}

export function findClosestTrackPoint(
  x: number,
  z: number,
  track: TrackData = TRACK,
): ClosestTrackSample {
  const pts = track.points;
  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const dx = x - pts[i].x;
    const dz = z - pts[i].z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }
  const p = pts[bestIdx];
  const dx = x - p.x;
  const dz = z - p.z;
  return {
    point: p,
    index: bestIdx,
    distance: Math.sqrt(bestDistSq),
    signedOffset: dx * p.nx + dz * p.nz,
  };
}

export function isOnPlazaOrConnector(x: number, z: number): boolean {
  const inConnector =
    x >= PLAZA_BOUNDS.connectorMinX &&
    x <= PLAZA_BOUNDS.connectorMaxX &&
    z >= PLAZA_BOUNDS.connectorMinZ &&
    z <= PLAZA_BOUNDS.connectorMaxZ;
  if (inConnector) return true;
  const sd = pointInRoundedRect(
    x,
    z,
    PLAZA_BOUNDS.centerX,
    PLAZA_BOUNDS.centerZ,
    PLAZA_BOUNDS.halfW,
    PLAZA_BOUNDS.halfD,
    PLAZA_BOUNDS.cornerRadius,
  );
  return sd <= 0;
}

export function getSurfaceAt(
  x: number,
  z: number,
  track: TrackData = TRACK,
): { surface: SurfaceType; zone: 'circuit' | 'plaza' | 'offtrack'; closest: ClosestTrackSample } {
  const closest = findClosestTrackPoint(x, z, track);
  const absOff = closest.distance;

  if (absOff <= ROAD_HALF_WIDTH) {
    return { surface: SurfaceType.Asphalt, zone: 'circuit', closest };
  }
  if (isOnPlazaOrConnector(x, z)) {
    return { surface: SurfaceType.Skidpad, zone: 'plaza', closest };
  }
  if (absOff <= ROAD_HALF_WIDTH + CURB_WIDTH) {
    return { surface: SurfaceType.Curb, zone: 'circuit', closest };
  }
  if (absOff <= ROAD_HALF_WIDTH + CURB_WIDTH + GRAVEL_MARGIN) {
    return { surface: SurfaceType.Gravel, zone: 'offtrack', closest };
  }
  return { surface: SurfaceType.Grass, zone: 'offtrack', closest };
}

/**
 * Shared terrain height function for grounding trees, boulders, and hills.
 * Keeps the racing circuit, infield apron, and testing plaza strictly flat at y = 0.
 */
export function groundHeightAt(x: number, z: number, track: TrackData = TRACK): number {
  const closest = findClosestTrackPoint(x, z, track);
  const clearDist = ROAD_HALF_WIDTH + CURB_WIDTH + GRAVEL_MARGIN + 8;
  const inPlaza =
    pointInRoundedRect(
      x,
      z,
      PLAZA_BOUNDS.centerX,
      PLAZA_BOUNDS.centerZ,
      PLAZA_BOUNDS.halfW + 12,
      PLAZA_BOUNDS.halfD + 12,
      PLAZA_BOUNDS.cornerRadius + 4,
    ) <= 0;
  const inConnector =
    x >= PLAZA_BOUNDS.connectorMinX - 10 &&
    x <= PLAZA_BOUNDS.connectorMaxX + 10 &&
    z >= -4 &&
    z <= PLAZA_BOUNDS.connectorMaxZ + 8;
  const inPaddock = x >= -72 && x <= 68 && z >= -48 && z <= 12;

  if (closest.distance <= clearDist || inPlaza || inConnector || inPaddock) {
    return 0;
  }

  // Smooth fade outward into rolling alpine hills and distant mountain ridges
  const trackBlend = smoothstep(clearDist, clearDist + 28, closest.distance);
  const centerDist = Math.hypot(x - 0, z + 35);
  const ridgeBlend = smoothstep(178, 305, centerDist);

  const rolling =
    Math.sin(x * 0.022) * Math.cos(z * 0.02) * 3.8 +
    Math.sin(x * 0.055 + 1.4) * Math.sin(z * 0.048 - 0.7) * 1.4;
  const ridge =
    ridgeBlend *
    (36 +
      Math.sin(Math.atan2(z + 35, x) * 5.0 + 0.6) * 11 +
      Math.cos(Math.atan2(z + 35, x) * 9.0) * 6);

  return Math.max(0, rolling * trackBlend + ridge);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Checks whether a 2D line segment (ax, az)->(bx, bz) crosses a checkpoint gate forward.
 */
export function crossesCheckpointForward(
  prevX: number,
  prevZ: number,
  currX: number,
  currZ: number,
  cp: Checkpoint,
): boolean {
  const prevDist = (prevX - cp.x) * cp.tx + (prevZ - cp.z) * cp.tz;
  const currDist = (currX - cp.x) * cp.tx + (currZ - cp.z) * cp.tz;
  if (!(prevDist < 0 && currDist >= 0)) return false;
  const denom = currDist - prevDist;
  const frac = denom > 1e-6 ? -prevDist / denom : 0;
  const hitX = prevX + (currX - prevX) * frac;
  const hitZ = prevZ + (currZ - prevZ) * frac;
  const lateral = Math.abs((hitX - cp.x) * cp.nx + (hitZ - cp.z) * cp.nz);
  return lateral <= cp.halfWidth;
}

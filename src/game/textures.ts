import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltNormal: THREE.DataTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  wetnessMask: THREE.CanvasTexture;
  puddleMask: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture; // dark rain-soaked urban ground/turf
  gravelMap: THREE.CanvasTexture; // wet concrete/ballast shoulder
  skidpadMap: THREE.CanvasTexture;
  skidpadRoughness: THREE.CanvasTexture;
  finishLineMap: THREE.CanvasTexture;
  crosswalkMap: THREE.CanvasTexture;
  drainGrateMap: THREE.CanvasTexture;
  shadowMap: THREE.CanvasTexture;
  smokeMap: THREE.CanvasTexture; // soft water spray mist puff
  gantryBannerMap: THREE.CanvasTexture;
  dashMap: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  tireTreadBump: THREE.CanvasTexture;
  reflectionStreakMap: THREE.CanvasTexture;
  headlightBeamMap: THREE.CanvasTexture;
  buildingFacades: THREE.CanvasTexture[]; // emissive window maps
  buildingBaseMaps: THREE.CanvasTexture[]; // diffuse architectural masonry/glass maps
  neonSignMaps: THREE.CanvasTexture[]; // 4 urban billboard signs
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a tileable tangent-space normal map from a procedural grayscale height canvas.
 */
function heightCanvasToNormalTexture(
  srcCanvas: HTMLCanvasElement,
  strength: number,
  anisotropy: number,
): THREE.DataTexture {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const ctx = srcCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h * 4);

  const sampleH = (x: number, y: number): number => {
    const wx = (x + w) % w;
    const wy = (y + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hL = sampleH(x - 1, y);
      const hR = sampleH(x + 1, y);
      const hD = sampleH(x, y - 1);
      const hU = sampleH(x, y + 1);
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** Smooth 2D value noise for organic puddle & wetness masks. */
function makeNoise2D(seed: number) {
  const rand = seededRand(seed);
  const grid = 32;
  const vals = new Float32Array(grid * grid);
  for (let i = 0; i < vals.length; i++) vals[i] = rand();

  const sample = (x: number, y: number): number => {
    const gx = ((x % grid) + grid) % grid;
    const gy = ((y % grid) + grid) % grid;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = (x0 + 1) % grid;
    const y1 = (y0 + 1) % grid;
    const fx = gx - x0;
    const fy = gy - y0;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = vals[y0 * grid + x0];
    const b = vals[y0 * grid + x1];
    const c = vals[y1 * grid + x0];
    const d = vals[y1 * grid + x1];
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  return (u: number, v: number, freq: number): number => {
    let sum = 0;
    let amp = 0.52;
    let f = freq;
    let norm = 0;
    for (let o = 0; o < 4; o++) {
      sum += sample(u * f, v * f) * amp;
      norm += amp;
      f *= 2.02;
      amp *= 0.48;
    }
    return sum / norm;
  };
}

function buildBuildingTextures(
  aniso: number,
  seed: number,
  cols: number,
  rows: number,
  wallHex: string,
  litColors: string[],
  litChance: number,
  style: 'office' | 'apartment' | 'commercial' | 'industrial',
): { base: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const rand = seededRand(seed);
  const w = 256;
  const h = 512;
  const [bCanvas, bCtx] = makeCanvas(w, h);
  const [eCanvas, eCtx] = makeCanvas(w, h);

  bCtx.fillStyle = wallHex;
  bCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Subtle vertical architectural mullions / panel joints
  bCtx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let x = 0; x < w; x += Math.floor(w / cols)) {
    bCtx.fillRect(x, 0, 2, h);
  }
  bCtx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < h; y += Math.floor(h / rows)) {
    bCtx.fillRect(0, y, w, 3);
  }

  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    // Office floors occasionally glow in horizontal bands
    const floorActive =
      style === 'office'
        ? rand() < 0.72
        : style === 'industrial'
          ? r > rows - 4 || rand() < 0.35
          : true;

    for (let c = 0; c < cols; c++) {
      const padX = style === 'office' ? 2 : style === 'industrial' ? 4 : 5;
      const padY = style === 'office' ? 3 : style === 'commercial' ? 4 : 6;
      const wx = c * cellW + padX;
      const wy = r * cellH + padY;
      const ww = cellW - padX * 2;
      const wh = cellH - padY * 2;

      // Dark reflective glass base
      bCtx.fillStyle = style === 'office' ? '#122033' : '#111622';
      bCtx.fillRect(wx, wy, ww, wh);

      // Ground-floor warm storefronts for commercial/apartment buildings
      const isGroundStore = (style === 'commercial' || style === 'apartment') && r >= rows - 2;
      const isLit = isGroundStore || (floorActive && rand() < litChance);

      if (isLit) {
        const col = isGroundStore
          ? rand() < 0.6
            ? '#ffd093'
            : '#6ee7f9'
          : litColors[Math.floor(rand() * litColors.length)];
        const alpha = isGroundStore ? 0.92 : 0.45 + rand() * 0.52;
        eCtx.save();
        eCtx.globalAlpha = alpha;
        eCtx.fillStyle = col;
        eCtx.fillRect(wx, wy, ww, wh);
        // Subtle interior ceiling blind / silhouette break
        if (style === 'office' && rand() < 0.55) {
          eCtx.fillStyle = 'rgba(0,0,0,0.34)';
          eCtx.fillRect(wx, wy, ww, wh * (0.25 + rand() * 0.25));
        }
        if (style === 'apartment' && rand() < 0.4) {
          eCtx.fillStyle = 'rgba(0,0,0,0.45)';
          eCtx.fillRect(wx + ww * 0.62, wy, ww * 0.38, wh);
        }
        eCtx.restore();

        bCtx.save();
        bCtx.globalAlpha = alpha * 0.35;
        bCtx.fillStyle = col;
        bCtx.fillRect(wx, wy, ww, wh);
        bCtx.restore();
      } else {
        // Subtle cool night-sky reflection glint on dark panes
        bCtx.fillStyle = 'rgba(72, 118, 178, 0.14)';
        bCtx.fillRect(wx, wy, ww, wh * 0.45);
      }
    }
  }

  return {
    base: finalizeTexture(bCanvas, true, aniso, 1, 1),
    emissive: finalizeTexture(eCanvas, true, aniso, 1, 1),
  };
}

function buildNeonSign(
  aniso: number,
  bg: string,
  accent: string,
  title: string,
  subtitle: string,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);

  // Subtle horizontal scanlines for LED billboard realism
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < 192; y += 4) ctx.fillRect(0, y, 512, 1);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = accent;
  ctx.shadowBlur = 18;
  ctx.font = '700 66px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 82);

  ctx.fillStyle = accent;
  ctx.shadowBlur = 10;
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, 256, 138);

  return finalizeTexture(c, true, aniso, 1, 1, true);
}

export function createProceduralTextures(
  maxAnisotropy: number,
  isLowQuality = false,
): ProceduralTextureSet {
  const aniso = Math.min(Math.max(1, maxAnisotropy), isLowQuality ? 4 : 8);
  const roadSize = isLowQuality ? 256 : 512;
  const rand = seededRand(4207);
  const noiseA = makeNoise2D(7103);
  const noiseB = makeNoise2D(3391);

  // 1. Wet Asphalt Albedo, Bump, Roughness & Normal Maps
  const [aCanvas, aCtx] = makeCanvas(roadSize, roadSize);
  const [abCanvas, abCtx] = makeCanvas(roadSize, roadSize);
  const [arCanvas, arCtx] = makeCanvas(roadSize, roadSize);

  aCtx.fillStyle = '#1b2029';
  aCtx.fillRect(0, 0, roadSize, roadSize);
  abCtx.fillStyle = '#808080';
  abCtx.fillRect(0, 0, roadSize, roadSize);
  // Linear roughness base: damp asphalt ~0.46 (gray ~118)
  arCtx.fillStyle = 'rgb(118,118,118)';
  arCtx.fillRect(0, 0, roadSize, roadSize);

  // Darker, glossier worn rubber tire grooves + wet drainage edges
  const lineGrad = aCtx.createLinearGradient(0, 0, roadSize, 0);
  lineGrad.addColorStop(0.0, 'rgba(6,9,14,0.75)');
  lineGrad.addColorStop(0.14, 'rgba(18,22,28,0.0)');
  lineGrad.addColorStop(0.30, 'rgba(5,7,10,0.48)');
  lineGrad.addColorStop(0.5, 'rgba(26,31,40,0.06)');
  lineGrad.addColorStop(0.70, 'rgba(5,7,10,0.48)');
  lineGrad.addColorStop(0.86, 'rgba(18,22,28,0.0)');
  lineGrad.addColorStop(1.0, 'rgba(6,9,14,0.75)');
  aCtx.fillStyle = lineGrad;
  aCtx.fillRect(0, 0, roadSize, roadSize);

  const roughGrad = arCtx.createLinearGradient(0, 0, roadSize, 0);
  roughGrad.addColorStop(0.0, 'rgba(30,30,30,0.75)'); // wet runoff edge
  roughGrad.addColorStop(0.16, 'rgba(128,128,128,0.0)');
  roughGrad.addColorStop(0.30, 'rgba(42,42,42,0.68)'); // glossy left tire groove
  roughGrad.addColorStop(0.5, 'rgba(136,136,136,0.18)'); // slightly coarser crown
  roughGrad.addColorStop(0.70, 'rgba(42,42,42,0.68)'); // glossy right tire groove
  roughGrad.addColorStop(0.84, 'rgba(128,128,128,0.0)');
  roughGrad.addColorStop(1.0, 'rgba(30,30,30,0.75)');
  arCtx.fillStyle = roughGrad;
  arCtx.fillRect(0, 0, roadSize, roadSize);

  // Fine mineral aggregate speckle (keeps wet road textured, never flat mirror)
  const grainCount = isLowQuality ? 7500 : 22000;
  for (let i = 0; i < grainCount; i++) {
    const x = rand() * roadSize;
    const y = rand() * roadSize;
    const v = 22 + Math.floor(rand() * 38);
    const sz = rand() < 0.72 ? 1.3 : 2.3;
    aCtx.fillStyle = `rgba(${v},${v + 2},${v + 7},0.46)`;
    aCtx.fillRect(x, y, sz, sz);
    const bv = 72 + Math.floor(rand() * 116);
    abCtx.fillStyle = `rgba(${bv},${bv},${bv},0.52)`;
    abCtx.fillRect(x, y, sz, sz);
    const rv = 70 + Math.floor(rand() * 92);
    arCtx.fillStyle = `rgba(${rv},${rv},${rv},0.22)`;
    arCtx.fillRect(x, y, sz, sz);
  }

  // Subtle dark tar repair patch seams + expansion joints
  const sScale = roadSize / 512;
  aCtx.fillStyle = 'rgba(8, 10, 14, 0.42)';
  aCtx.fillRect(roadSize * 0.16, roadSize * 0.42, roadSize * 0.24, roadSize * 0.16);
  arCtx.fillStyle = 'rgba(42, 42, 42, 0.5)';
  arCtx.fillRect(roadSize * 0.16, roadSize * 0.42, roadSize * 0.24, roadSize * 0.16);
  abCtx.strokeStyle = 'rgba(30,30,30,0.45)';
  abCtx.lineWidth = Math.max(1, 2 * sScale);
  abCtx.beginPath();
  abCtx.moveTo(0, roadSize * 0.5);
  abCtx.lineTo(roadSize, roadSize * 0.5);
  abCtx.stroke();

  // Subtle longitudinal tire wear streaks
  for (let i = 0; i < 120; i++) {
    const x = rand() * roadSize;
    aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.08)';
    aCtx.fillRect(x, 0, (1.5 + rand() * 4.5) * sScale, roadSize);
  }

  // Crisp bright wet track edge lines & dashed center lane stripe
  aCtx.fillStyle = 'rgba(240, 245, 252, 0.96)';
  aCtx.fillRect(14 * sScale, 0, 13 * sScale, roadSize);
  aCtx.fillRect(roadSize - 27 * sScale, 0, 13 * sScale, roadSize);
  aCtx.fillStyle = 'rgba(235, 242, 250, 0.58)';
  for (let y = 16 * sScale; y < roadSize; y += 128 * sScale) {
    aCtx.fillRect(roadSize * 0.5 - 4 * sScale, y, 8 * sScale, 54 * sScale);
  }

  const asphaltMap = finalizeTexture(aCanvas, true, aniso, 1, 1);
  const asphaltBump = finalizeTexture(abCanvas, false, aniso, 1, 1);
  const asphaltRoughness = finalizeTexture(arCanvas, false, aniso, 1, 1);
  const asphaltNormal = heightCanvasToNormalTexture(abCanvas, 2.4, aniso);

  // 2. Organic World-Space Wetness Mask & Puddle Mask (non-circular FBM noise)
  const maskSize = isLowQuality ? 128 : 256;
  const [wmCanvas, wmCtx] = makeCanvas(maskSize, maskSize);
  const [pmCanvas, pmCtx] = makeCanvas(maskSize, maskSize);
  const wmImg = wmCtx.createImageData(maskSize, maskSize);
  const pmImg = pmCtx.createImageData(maskSize, maskSize);
  for (let y = 0; y < maskSize; y++) {
    for (let x = 0; x < maskSize; x++) {
      const u = x / maskSize;
      const v = y / maskSize;
      const wet = Math.max(0, Math.min(1, 0.35 + noiseA(u, v, 4) * 0.85));
      const pBase = noiseB(u + 0.17, v + 0.31, 5);
      // Organic irregular puddles with soft-to-crisp shoreline
      const puddle = Math.max(0, Math.min(1, (pBase - 0.49) / 0.18));
      const wByte = Math.round(wet * 255);
      const pByte = Math.round(puddle * puddle * (3 - 2 * puddle) * 255);
      const idx = (y * maskSize + x) * 4;
      wmImg.data[idx] = wByte;
      wmImg.data[idx + 1] = wByte;
      wmImg.data[idx + 2] = wByte;
      wmImg.data[idx + 3] = 255;
      pmImg.data[idx] = pByte;
      pmImg.data[idx + 1] = pByte;
      pmImg.data[idx + 2] = pByte;
      pmImg.data[idx + 3] = 255;
    }
  }
  wmCtx.putImageData(wmImg, 0, 0);
  pmCtx.putImageData(pmImg, 0, 0);
  const wetnessMask = finalizeTexture(wmCanvas, false, aniso, 1, 1);
  const puddleMask = finalizeTexture(pmCanvas, false, aniso, 1, 1);

  // 3. Night-Readable Crimson & White Racing Curb (damp gloss)
  const [cCanvas, cCtx] = makeCanvas(256, 256);
  cCtx.fillStyle = '#dde4ec';
  cCtx.fillRect(0, 0, 256, 256);
  cCtx.fillStyle = '#d9281f';
  cCtx.fillRect(0, 0, 256, 128);
  cCtx.fillStyle = 'rgba(0,0,0,0.28)';
  cCtx.fillRect(0, 124, 256, 6);
  cCtx.fillRect(0, 250, 256, 6);
  for (let i = 0; i < 1600; i++) {
    cCtx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.08)';
    cCtx.fillRect(rand() * 256, rand() * 256, 3, 2);
  }
  const curbMap = finalizeTexture(cCanvas, true, aniso, 1, 1);

  // 4. Rain-Soaked Urban Ground / Park Turf & Wet Concrete Shoulder
  const [gCanvas, gCtx] = makeCanvas(256, 256);
  gCtx.fillStyle = '#141a24';
  gCtx.fillRect(0, 0, 256, 256);
  // Subtle sidewalk/plaza tile grid
  gCtx.strokeStyle = 'rgba(255,255,255,0.045)';
  gCtx.lineWidth = 2;
  for (let k = 0; k <= 256; k += 64) {
    gCtx.beginPath();
    gCtx.moveTo(k, 0);
    gCtx.lineTo(k, 256);
    gCtx.stroke();
    gCtx.beginPath();
    gCtx.moveTo(0, k);
    gCtx.lineTo(256, k);
    gCtx.stroke();
  }
  for (let i = 0; i < 6500; i++) {
    const v = 18 + Math.floor(rand() * 28);
    gCtx.fillStyle = `rgba(${v},${v + 4},${v + 12},0.35)`;
    gCtx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  const grassMap = finalizeTexture(gCanvas, true, aniso, 34, 34);

  const [grCanvas, grCtx] = makeCanvas(256, 256);
  grCtx.fillStyle = '#252a34';
  grCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const lum = 28 + Math.floor(rand() * 36);
    grCtx.fillStyle = `rgba(${lum},${lum + 2},${lum + 8},0.48)`;
    grCtx.fillRect(rand() * 256, rand() * 256, 2 + rand() * 2, 2 + rand() * 2);
  }
  const gravelMap = finalizeTexture(grCanvas, true, aniso, 2, 2);

  // 5. Wet Skidpad Concrete & Roughness
  const [spCanvas, spCtx] = makeCanvas(roadSize, roadSize);
  const [sprCanvas, sprCtx] = makeCanvas(roadSize, roadSize);
  spCtx.fillStyle = '#1e242e';
  spCtx.fillRect(0, 0, roadSize, roadSize);
  sprCtx.fillStyle = 'rgb(108,108,108)';
  sprCtx.fillRect(0, 0, roadSize, roadSize);
  for (let i = 0; i < grainCount * 0.6; i++) {
    const x = rand() * roadSize;
    const y = rand() * roadSize;
    const v = 24 + Math.floor(rand() * 34);
    spCtx.fillStyle = `rgba(${v},${v + 3},${v + 8},0.38)`;
    spCtx.fillRect(x, y, 2, 2);
    const rv = 55 + Math.floor(rand() * 90);
    sprCtx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
    sprCtx.fillRect(x, y, 3, 3);
  }
  spCtx.strokeStyle = 'rgba(8,10,16,0.42)';
  spCtx.lineWidth = Math.max(1, 2 * sScale);
  for (let k = 0; k <= roadSize; k += roadSize / 4) {
    spCtx.beginPath();
    spCtx.moveTo(k, 0);
    spCtx.lineTo(k, roadSize);
    spCtx.stroke();
    spCtx.beginPath();
    spCtx.moveTo(0, k);
    spCtx.lineTo(roadSize, k);
    spCtx.stroke();
  }
  const skidpadMap = finalizeTexture(spCanvas, true, aniso, 6, 4);
  const skidpadRoughness = finalizeTexture(sprCanvas, false, aniso, 6, 4);

  // 6. Start/Finish Checkered Line
  const [flCanvas, flCtx] = makeCanvas(512, 128);
  const cols = 16;
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      flCtx.fillStyle = (r + c) % 2 === 0 ? '#e6edf6' : '#11151d';
      flCtx.fillRect((c * 512) / cols, (r * 128) / rows, 512 / cols, 128 / rows);
    }
  }
  const finishLineMap = finalizeTexture(flCanvas, true, aniso, 1, 1, true);

  // 7. Urban Pedestrian Crosswalk Stripe Decal
  const [cwCanvas, cwCtx] = makeCanvas(256, 256);
  cwCtx.clearRect(0, 0, 256, 256);
  cwCtx.fillStyle = 'rgba(235, 240, 248, 0.86)';
  for (let y = 16; y < 240; y += 38) {
    cwCtx.fillRect(10, y, 236, 20);
  }
  const crosswalkMap = finalizeTexture(cwCanvas, true, aniso, 1, 1, true);

  // 8. Roadside Drainage Grate & Manhole Texture
  const [dgCanvas, dgCtx] = makeCanvas(128, 128);
  dgCtx.fillStyle = '#202630';
  dgCtx.fillRect(0, 0, 128, 128);
  dgCtx.strokeStyle = '#3f4958';
  dgCtx.lineWidth = 6;
  dgCtx.strokeRect(4, 4, 120, 120);
  dgCtx.fillStyle = '#090c12';
  for (let x = 18; x < 110; x += 16) {
    dgCtx.fillRect(x, 16, 8, 96);
  }
  const drainGrateMap = finalizeTexture(dgCanvas, true, aniso, 1, 1, true);

  // 9. Radial Contact Shadow
  const [shCanvas, shCtx] = makeCanvas(128, 128);
  const sg = shCtx.createRadialGradient(64, 64, 10, 64, 64, 60);
  sg.addColorStop(0, 'rgba(3, 5, 10, 0.85)');
  sg.addColorStop(0.55, 'rgba(3, 5, 10, 0.52)');
  sg.addColorStop(1, 'rgba(3, 5, 10, 0.0)');
  shCtx.fillStyle = sg;
  shCtx.fillRect(0, 0, 128, 128);
  const shadowMap = finalizeTexture(shCanvas, true, 1, 1, 1, true);

  // 10. Wet Tire Spray / Water Mist Puff
  const [smCanvas, smCtx] = makeCanvas(128, 128);
  const smg = smCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  smg.addColorStop(0, 'rgba(218, 234, 255, 0.82)');
  smg.addColorStop(0.45, 'rgba(176, 206, 240, 0.44)');
  smg.addColorStop(1, 'rgba(130, 168, 212, 0.0)');
  smCtx.fillStyle = smg;
  smCtx.fillRect(0, 0, 128, 128);
  const smokeMap = finalizeTexture(smCanvas, true, 1, 1, 1, true);

  // 11. Illuminated Nightfall Gantry Banner
  const [gbCanvas, gbCtx] = makeCanvas(1024, 128);
  gbCtx.fillStyle = '#070b14';
  gbCtx.fillRect(0, 0, 1024, 128);
  gbCtx.fillStyle = '#f25c2a';
  gbCtx.beginPath();
  gbCtx.moveTo(0, 0);
  gbCtx.lineTo(82, 0);
  gbCtx.lineTo(54, 128);
  gbCtx.lineTo(0, 128);
  gbCtx.closePath();
  gbCtx.fill();
  gbCtx.fillStyle = '#22d3ee';
  gbCtx.beginPath();
  gbCtx.moveTo(1024, 0);
  gbCtx.lineTo(942, 0);
  gbCtx.lineTo(970, 128);
  gbCtx.lineTo(1024, 128);
  gbCtx.closePath();
  gbCtx.fill();
  gbCtx.fillStyle = '#f4f8ff';
  gbCtx.shadowColor = '#38bdf8';
  gbCtx.shadowBlur = 12;
  gbCtx.font = '700 50px "Barlow Condensed", sans-serif';
  gbCtx.textAlign = 'center';
  gbCtx.textBaseline = 'middle';
  gbCtx.fillText('GRIDBREAKER  VELOCITY', 512, 54);
  gbCtx.fillStyle = '#38bdf8';
  gbCtx.shadowBlur = 8;
  gbCtx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  gbCtx.fillText('NIGHTFALL  DISTRICT  CIRCUIT', 512, 98);
  const gantryBannerMap = finalizeTexture(gbCanvas, true, aniso, 1, 1, true);

  // 12. Interior Dashboard Digital Instrument Cluster (VX-01 Telemetry)
  const [dCanvas, dCtx] = makeCanvas(256, 96);
  dCtx.fillStyle = '#040812';
  dCtx.fillRect(0, 0, 256, 96);
  dCtx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
  dCtx.lineWidth = 3;
  dCtx.strokeRect(4, 4, 248, 88);
  // Curved RPM bar ticks
  for (let i = 0; i < 14; i++) {
    dCtx.fillStyle = i < 8 ? '#38bdf8' : i < 11 ? '#f5b041' : '#ef4444';
    dCtx.fillRect(16 + i * 16, 14, 12, 13);
  }
  dCtx.fillStyle = '#93c5fd';
  dCtx.font = '700 13px sans-serif';
  dCtx.textAlign = 'left';
  dCtx.fillText('VX-01', 18, 48);
  dCtx.fillStyle = '#f43f5e';
  dCtx.font = '700 11px monospace';
  dCtx.textAlign = 'right';
  dCtx.fillText('V8 SPORT', 238, 48);
  dCtx.fillStyle = '#ffffff';
  dCtx.font = '700 22px monospace';
  dCtx.textAlign = 'center';
  dCtx.fillText('NIGHTFALL', 128, 76);
  const dashMap = finalizeTexture(dCanvas, true, aniso, 1, 1, true);

  // 12b. Procedural Performance Tire Tread Albedo & Bump Maps
  const [ttCanvas, ttCtx] = makeCanvas(128, 256);
  const [tbCanvas, tbCtx] = makeCanvas(128, 256);
  ttCtx.fillStyle = '#15181e';
  ttCtx.fillRect(0, 0, 128, 256);
  tbCtx.fillStyle = '#d0d0d0';
  tbCtx.fillRect(0, 0, 128, 256);
  // 4 longitudinal rain drainage channels
  for (const gx of [24, 50, 76, 102]) {
    ttCtx.fillStyle = '#07080b';
    ttCtx.fillRect(gx - 3, 0, 6, 256);
    tbCtx.fillStyle = '#181818';
    tbCtx.fillRect(gx - 3, 0, 6, 256);
  }
  // Directional V-sipe tread cuts for rain dispersion
  ttCtx.strokeStyle = '#08090d';
  ttCtx.lineWidth = 3;
  tbCtx.strokeStyle = '#242424';
  tbCtx.lineWidth = 3;
  for (let y = 0; y < 256; y += 16) {
    for (const ctxPair of [ttCtx, tbCtx]) {
      ctxPair.beginPath();
      ctxPair.moveTo(4, y + 6);
      ctxPair.lineTo(48, y);
      ctxPair.moveTo(124, y + 6);
      ctxPair.lineTo(80, y);
      ctxPair.stroke();
    }
  }
  const tireTreadMap = finalizeTexture(ttCanvas, true, aniso, 1, 3);
  const tireTreadBump = finalizeTexture(tbCanvas, false, aniso, 1, 3);

  // 13. Elongated Wet-Road Reflection Streak Sprite
  const [rsCanvas, rsCtx] = makeCanvas(128, 256);
  const rg = rsCtx.createRadialGradient(64, 128, 4, 64, 128, 118);
  rg.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
  rg.addColorStop(0.32, 'rgba(255, 255, 255, 0.42)');
  rg.addColorStop(0.7, 'rgba(255, 255, 255, 0.08)');
  rg.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  rsCtx.save();
  rsCtx.translate(64, 128);
  rsCtx.scale(0.38, 1.0);
  rsCtx.translate(-64, -128);
  rsCtx.fillStyle = rg;
  rsCtx.fillRect(-128, 0, 384, 256);
  rsCtx.restore();
  // Subtle horizontal ripple breaks inside reflection streak
  rsCtx.globalCompositeOperation = 'destination-out';
  for (let y = 12; y < 244; y += 14) {
    rsCtx.fillStyle = `rgba(0,0,0,${0.12 + rand() * 0.2})`;
    rsCtx.fillRect(0, y, 128, 3 + rand() * 4);
  }
  const reflectionStreakMap = finalizeTexture(rsCanvas, true, 1, 1, 1, true);

  // 14. Volumetric Headlight Rain Beam Cone
  const [hbCanvas, hbCtx] = makeCanvas(128, 256);
  const hbg = hbCtx.createLinearGradient(0, 256, 0, 0);
  hbg.addColorStop(0.0, 'rgba(225, 240, 255, 0.52)');
  hbg.addColorStop(0.45, 'rgba(195, 224, 255, 0.16)');
  hbg.addColorStop(1.0, 'rgba(180, 215, 255, 0.0)');
  hbCtx.fillStyle = hbg;
  hbCtx.beginPath();
  hbCtx.moveTo(46, 256);
  hbCtx.lineTo(82, 256);
  hbCtx.lineTo(126, 0);
  hbCtx.lineTo(2, 0);
  hbCtx.closePath();
  hbCtx.fill();
  const headlightBeamMap = finalizeTexture(hbCanvas, true, 1, 1, 1, true);

  // 15. Four Distinct Urban Building Facade Sets
  const facadeSpecs = [
    buildBuildingTextures(
      aniso,
      1001,
      8,
      18,
      '#152030',
      ['#7dd3fc', '#bae6fd', '#fde68a', '#38bdf8'],
      0.56,
      'office',
    ),
    buildBuildingTextures(
      aniso,
      2002,
      6,
      14,
      '#1e2029',
      ['#fcd34d', '#fdba74', '#fef3c7', '#93c5fd'],
      0.42,
      'apartment',
    ),
    buildBuildingTextures(
      aniso,
      3003,
      6,
      10,
      '#181c28',
      ['#67e8f9', '#f0abfc', '#fde68a', '#e2e8f0'],
      0.52,
      'commercial',
    ),
    buildBuildingTextures(
      aniso,
      4004,
      5,
      6,
      '#1a1e24',
      ['#fbbf24', '#fcd34d', '#7dd3fc'],
      0.34,
      'industrial',
    ),
  ];

  // 16. Four Crisp Urban Neon Billboards
  const neonSignMaps = [
    buildNeonSign(aniso, '#08111f', '#22d3ee', 'VELOCITY', 'NIGHTFALL GP'),
    buildNeonSign(aniso, '#17081c', '#e879f9', 'APEX LAB', 'PERFORMANCE TUNING'),
    buildNeonSign(aniso, '#1a0c08', '#f97316', 'GRIDBREAKER', 'URBAN CIRCUIT 01'),
    buildNeonSign(aniso, '#0b1420', '#fbbf24', 'DRIFT PLAZA', 'SOUTH SECTOR EXIT'),
  ];

  const allTex: THREE.Texture[] = [
    asphaltMap,
    asphaltNormal,
    asphaltRoughness,
    asphaltBump,
    wetnessMask,
    puddleMask,
    curbMap,
    grassMap,
    gravelMap,
    skidpadMap,
    skidpadRoughness,
    finishLineMap,
    crosswalkMap,
    drainGrateMap,
    shadowMap,
    smokeMap,
    gantryBannerMap,
    dashMap,
    tireTreadMap,
    tireTreadBump,
    reflectionStreakMap,
    headlightBeamMap,
    ...facadeSpecs.map((f) => f.base),
    ...facadeSpecs.map((f) => f.emissive),
    ...neonSignMaps,
  ];

  return {
    asphaltMap,
    asphaltNormal,
    asphaltRoughness,
    asphaltBump,
    wetnessMask,
    puddleMask,
    curbMap,
    grassMap,
    gravelMap,
    skidpadMap,
    skidpadRoughness,
    finishLineMap,
    crosswalkMap,
    drainGrateMap,
    shadowMap,
    smokeMap,
    gantryBannerMap,
    dashMap,
    tireTreadMap,
    tireTreadBump,
    reflectionStreakMap,
    headlightBeamMap,
    buildingBaseMaps: facadeSpecs.map((f) => f.base),
    buildingFacades: facadeSpecs.map((f) => f.emissive),
    neonSignMaps,
    dispose: () => {
      for (const t of allTex) t.dispose();
    },
  };
}

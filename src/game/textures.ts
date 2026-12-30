import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  gravelMap: THREE.CanvasTexture;
  skidpadMap: THREE.CanvasTexture;
  finishLineMap: THREE.CanvasTexture;
  shadowMap: THREE.CanvasTexture;
  smokeMap: THREE.CanvasTexture;
  gantryBannerMap: THREE.CanvasTexture;
  dashMap: THREE.CanvasTexture;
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
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(Math.max(1, maxAnisotropy), 8);
  const rand = seededRand(4207);

  // 1. Asphalt albedo + bump (across width U: [0..1], along road V: repeats)
  const [aCanvas, aCtx] = makeCanvas(512, 512);
  const [abCanvas, abCtx] = makeCanvas(512, 512);
  aCtx.fillStyle = '#333840';
  aCtx.fillRect(0, 0, 512, 512);
  abCtx.fillStyle = '#808080';
  abCtx.fillRect(0, 0, 512, 512);

  // Subtle worn racing line darker bands
  const lineGrad = aCtx.createLinearGradient(0, 0, 512, 0);
  lineGrad.addColorStop(0.0, 'rgba(30,34,40,0.45)');
  lineGrad.addColorStop(0.16, 'rgba(20,23,28,0.0)');
  lineGrad.addColorStop(0.32, 'rgba(18,20,24,0.28)');
  lineGrad.addColorStop(0.5, 'rgba(28,32,38,0.04)');
  lineGrad.addColorStop(0.68, 'rgba(18,20,24,0.28)');
  lineGrad.addColorStop(0.84, 'rgba(20,23,28,0.0)');
  lineGrad.addColorStop(1.0, 'rgba(30,34,40,0.45)');
  aCtx.fillStyle = lineGrad;
  aCtx.fillRect(0, 0, 512, 512);

  // Aggregate mineral speckle
  for (let i = 0; i < 16000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const v = 40 + Math.floor(rand() * 38);
    const sz = rand() < 0.7 ? 1.4 : 2.6;
    aCtx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.38)`;
    aCtx.fillRect(x, y, sz, sz);
    const bv = 90 + Math.floor(rand() * 85);
    abCtx.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    abCtx.fillRect(x, y, sz, sz);
  }
  // Subtle longitudinal brushing
  for (let i = 0; i < 90; i++) {
    const x = rand() * 512;
    aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.05)';
    aCtx.fillRect(x, 0, 2 + rand() * 5, 512);
  }
  // Crisp white track boundary lines
  aCtx.fillStyle = 'rgba(244, 246, 248, 0.92)';
  aCtx.fillRect(14, 0, 12, 512);
  aCtx.fillRect(486, 0, 12, 512);
  // Subtle dashed centerline for visual speed sensation
  aCtx.fillStyle = 'rgba(235, 238, 242, 0.4)';
  for (let y = 16; y < 512; y += 128) {
    aCtx.fillRect(253, y, 6, 54);
  }

  const asphaltMap = finalizeTexture(aCanvas, true, aniso, 1, 1);
  const asphaltBump = finalizeTexture(abCanvas, false, aniso, 1, 1);

  // 2. Red & White Racing Curb
  const [cCanvas, cCtx] = makeCanvas(256, 256);
  cCtx.fillStyle = '#f2f3f5';
  cCtx.fillRect(0, 0, 256, 256);
  cCtx.fillStyle = '#d93728';
  cCtx.fillRect(0, 0, 256, 128);
  // Concrete wear
  for (let i = 0; i < 1800; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    cCtx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';
    cCtx.fillRect(x, y, 3, 2);
  }
  // Dark outer edge line
  cCtx.fillStyle = 'rgba(0,0,0,0.22)';
  cCtx.fillRect(0, 0, 18, 256);
  const curbMap = finalizeTexture(cCanvas, true, aniso, 1, 1);

  // 3. Sunlit Meadow Grass
  const [gCanvas, gCtx] = makeCanvas(512, 512);
  gCtx.fillStyle = '#537e3c';
  gCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const pick = rand();
    if (pick < 0.35) gCtx.fillStyle = 'rgba(105,146,66,0.34)';
    else if (pick < 0.7) gCtx.fillStyle = 'rgba(66,102,48,0.36)';
    else gCtx.fillStyle = 'rgba(128,158,74,0.26)';
    gCtx.fillRect(x, y, 3 + rand() * 4, 2 + rand() * 4);
  }
  const grassMap = finalizeTexture(gCanvas, true, aniso, 28, 28);

  // 4. Gravel Runoff
  const [grCanvas, grCtx] = makeCanvas(256, 256);
  grCtx.fillStyle = '#b4a58d';
  grCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 7500; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const lum = 135 + Math.floor(rand() * 75);
    grCtx.fillStyle = `rgba(${lum},${lum - 12},${lum - 30},0.5)`;
    grCtx.fillRect(x, y, 2 + rand() * 2.5, 2 + rand() * 2.5);
  }
  const gravelMap = finalizeTexture(grCanvas, true, aniso, 2, 2);

  // 5. Skidpad / Testing Plaza Concrete
  const [spCanvas, spCtx] = makeCanvas(512, 512);
  spCtx.fillStyle = '#404650';
  spCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const v = 54 + Math.floor(rand() * 34);
    spCtx.fillStyle = `rgba(${v},${v + 3},${v + 6},0.35)`;
    spCtx.fillRect(x, y, 2, 2);
  }
  // Subtle expansion joints
  spCtx.strokeStyle = 'rgba(20,24,28,0.28)';
  spCtx.lineWidth = 2;
  for (let k = 0; k <= 512; k += 128) {
    spCtx.beginPath();
    spCtx.moveTo(k, 0);
    spCtx.lineTo(k, 512);
    spCtx.stroke();
    spCtx.beginPath();
    spCtx.moveTo(0, k);
    spCtx.lineTo(512, k);
    spCtx.stroke();
  }
  const skidpadMap = finalizeTexture(spCanvas, true, aniso, 6, 4);

  // 6. Start/Finish Checkered Line
  const [flCanvas, flCtx] = makeCanvas(512, 128);
  const cols = 16;
  const rows = 4;
  const cw = 512 / cols;
  const rh = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      flCtx.fillStyle = (r + c) % 2 === 0 ? '#f3f5f8' : '#181c22';
      flCtx.fillRect(c * cw, r * rh, cw, rh);
    }
  }
  const finishLineMap = finalizeTexture(flCanvas, true, aniso, 1, 1, true);

  // 7. Radial Contact Shadow
  const [shCanvas, shCtx] = makeCanvas(128, 128);
  const sg = shCtx.createRadialGradient(64, 64, 10, 64, 64, 60);
  sg.addColorStop(0, 'rgba(6, 10, 14, 0.72)');
  sg.addColorStop(0.55, 'rgba(6, 10, 14, 0.42)');
  sg.addColorStop(1, 'rgba(6, 10, 14, 0.0)');
  shCtx.fillStyle = sg;
  shCtx.fillRect(0, 0, 128, 128);
  const shadowMap = finalizeTexture(shCanvas, true, 1, 1, 1, true);

  // 8. Soft Tire Smoke / Dust Puff
  const [smCanvas, smCtx] = makeCanvas(128, 128);
  const smg = smCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  smg.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  smg.addColorStop(0.45, 'rgba(240, 244, 248, 0.56)');
  smg.addColorStop(1, 'rgba(220, 226, 232, 0.0)');
  smCtx.fillStyle = smg;
  smCtx.fillRect(0, 0, 128, 128);
  const smokeMap = finalizeTexture(smCanvas, true, 1, 1, 1, true);

  // 9. Start/Finish Gantry Banner (wide banner matches 30m x 2.3m aspect ratio cleanly)
  const [gbCanvas, gbCtx] = makeCanvas(1024, 128);
  gbCtx.fillStyle = '#0e151f';
  gbCtx.fillRect(0, 0, 1024, 128);
  // Diagonal race stripe accents tucked cleanly at outer ends
  gbCtx.fillStyle = '#f25c2a';
  gbCtx.beginPath();
  gbCtx.moveTo(0, 0);
  gbCtx.lineTo(82, 0);
  gbCtx.lineTo(54, 128);
  gbCtx.lineTo(0, 128);
  gbCtx.closePath();
  gbCtx.fill();
  gbCtx.beginPath();
  gbCtx.moveTo(1024, 0);
  gbCtx.lineTo(942, 0);
  gbCtx.lineTo(970, 128);
  gbCtx.lineTo(1024, 128);
  gbCtx.closePath();
  gbCtx.fill();
  gbCtx.fillStyle = '#f4f7fb';
  gbCtx.font = '700 50px "Barlow Condensed", sans-serif';
  gbCtx.textAlign = 'center';
  gbCtx.textBaseline = 'middle';
  gbCtx.fillText('GRIDBREAKER  VELOCITY', 512, 54);
  gbCtx.fillStyle = '#f5b041';
  gbCtx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  gbCtx.fillText('CANYON VISTA CIRCUIT', 512, 98);
  const gantryBannerMap = finalizeTexture(gbCanvas, true, aniso, 1, 1, true);

  // 10. Interior Dashboard Digital Screen Texture
  const [dCanvas, dCtx] = makeCanvas(256, 96);
  dCtx.fillStyle = '#0a0f15';
  dCtx.fillRect(0, 0, 256, 96);
  dCtx.strokeStyle = 'rgba(242, 92, 42, 0.85)';
  dCtx.lineWidth = 4;
  dCtx.strokeRect(4, 4, 248, 88);
  // Simple crisp shift bar segments
  for (let i = 0; i < 12; i++) {
    dCtx.fillStyle = i < 7 ? '#38bdf8' : i < 10 ? '#f5b041' : '#ef4444';
    dCtx.fillRect(22 + i * 18, 16, 13, 12);
  }
  dCtx.fillStyle = '#e5edf7';
  dCtx.font = '700 22px monospace';
  dCtx.textAlign = 'center';
  dCtx.fillText('GT TRACK', 128, 66);
  const dashMap = finalizeTexture(dCanvas, true, aniso, 1, 1, true);

  return {
    asphaltMap,
    asphaltBump,
    curbMap,
    grassMap,
    gravelMap,
    skidpadMap,
    finishLineMap,
    shadowMap,
    smokeMap,
    gantryBannerMap,
    dashMap,
    dispose: () => {
      asphaltMap.dispose();
      asphaltBump.dispose();
      curbMap.dispose();
      grassMap.dispose();
      gravelMap.dispose();
      skidpadMap.dispose();
      finishLineMap.dispose();
      shadowMap.dispose();
      smokeMap.dispose();
      gantryBannerMap.dispose();
      dashMap.dispose();
    },
  };
}

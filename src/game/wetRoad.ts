import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';

export interface WetRoadMaterials {
  asphaltMat: THREE.MeshPhysicalMaterial;
  skidpadMat: THREE.MeshPhysicalMaterial;
  curbMat: THREE.MeshPhysicalMaterial;
  update: (elapsedTime: number) => void;
  setRippleQuality: (quality: number) => void;
  dispose: () => void;
}

interface WetShaderUniforms {
  uTime: { value: number };
  uRippleStrength: { value: number };
  uWetnessMask: { value: THREE.Texture };
  uPuddleMask: { value: THREE.Texture };
}

/**
 * Enhances a MeshPhysicalMaterial via onBeforeCompile with:
 * - Non-repeating world-space wetness & organic puddle masks
 * - Smooth mirror-like roughness inside puddles vs textured damp aggregate
 * - Subtle darkened wet-albedo film in puddles and drainage edges
 * - Animated raindrop concentric ripple normal perturbation inside puddles
 */
function injectWetRoadShader(
  mat: THREE.MeshPhysicalMaterial,
  sharedUniforms: WetShaderUniforms,
  cacheKey: string,
  maskScale: number,
  maxPuddleDarken: number,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uRippleStrength = sharedUniforms.uRippleStrength;
    shader.uniforms.uWetnessMask = sharedUniforms.uWetnessMask;
    shader.uniforms.uPuddleMask = sharedUniforms.uPuddleMask;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWetWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uRippleStrength;
        uniform sampler2D uWetnessMask;
        uniform sampler2D uPuddleMask;
        varying vec3 vWetWorldPos;

        float puddleHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        // Animated concentric raindrop ripple height gradient in world space
        vec2 rainRippleGrad(vec2 wp, float t) {
          vec2 cell = floor(wp * 0.85);
          vec2 local = fract(wp * 0.85) - 0.5;
          float h1 = puddleHash(cell);
          float h2 = puddleHash(cell + 19.7);
          vec2 center = vec2(h1 - 0.5, h2 - 0.5) * 0.45;
          vec2 d = local - center;
          float dist = length(d);
          float phase = fract(t * (0.75 + h1 * 0.5) + h2);
          float radius = phase * 0.46;
          float ring = dist - radius;
          float env = exp(-ring * ring * 260.0) * (1.0 - phase) * smoothstep(0.01, 0.05, dist);
          float wave = cos(ring * 85.0) * env;
          return d / max(dist, 0.001) * wave;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 wetUvA = vWetWorldPos.xz * ${maskScale.toFixed(4)};
        vec2 wetUvB = vWetWorldPos.xz * ${(maskScale * 0.37).toFixed(4)} + vec2(0.41, 0.23);
        float wetMacro = texture2D(uWetnessMask, wetUvA).r;
        float puddleA = texture2D(uPuddleMask, wetUvA).r;
        float puddleB = texture2D(uPuddleMask, wetUvB).r;
        float puddleVal = smoothstep(0.32, 0.72, puddleA * 0.65 + puddleB * 0.48);
        // Darken diffuse slightly where thin water films and puddles collect
        diffuseColor.rgb *= mix(1.0, ${maxPuddleDarken.toFixed(2)}, wetMacro * 0.45 + puddleVal * 0.55);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Damp asphalt stays textured (0.28..0.52), puddles drop glossy (0.04..0.11)
        float dampRough = mix(roughnessFactor, min(roughnessFactor, 0.34), wetMacro * 0.68);
        roughnessFactor = mix(dampRough, 0.055, puddleVal);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (uRippleStrength > 0.01 && puddleVal > 0.08) {
          vec2 ripA = rainRippleGrad(vWetWorldPos.xz, uTime);
          vec2 ripB = rainRippleGrad(vWetWorldPos.xz * 1.45 + vec2(3.7, 7.2), uTime * 1.18 + 0.37);
          vec2 rip = (ripA + ripB * 0.7) * puddleVal * uRippleStrength;
          vec3 ripView = (viewMatrix * vec4(rip.x, 0.0, rip.y, 0.0)).xyz;
          normal = normalize(mix(normal, nonPerturbedNormal, puddleVal * 0.78) + ripView * 0.24);
        } else if (puddleVal > 0.15) {
          normal = normalize(mix(normal, nonPerturbedNormal, puddleVal * 0.72));
        }`,
      );
  };
}

export function createWetRoadMaterials(
  textures: ProceduralTextureSet,
  initialRippleQuality: number,
): WetRoadMaterials {
  const sharedUniforms: WetShaderUniforms = {
    uTime: { value: 0 },
    uRippleStrength: {
      value: initialRippleQuality >= 2 ? 1.0 : initialRippleQuality === 1 ? 0.62 : 0.0,
    },
    uWetnessMask: { value: textures.wetnessMask },
    uPuddleMask: { value: textures.puddleMask },
  };

  // Main racing circuit wet asphalt (non-metallic dielectric with crisp clearcoat water film)
  const asphaltMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.62, 0.62),
    roughnessMap: textures.asphaltRoughness,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.018,
    roughness: 0.80, // multiplied by roughnessMap & lowered further by shader puddles
    metalness: 0.04,
    clearcoat: 0.82,
    clearcoatRoughness: 0.17,
    envMapIntensity: 1.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  injectWetRoadShader(asphaltMat, sharedUniforms, 'nightfall-wet-asphalt-v2', 0.022, 0.58);

  // Open Drift Plaza rain-slicked concrete pad (tempered clearcoat eliminates spawn-angle washout glare)
  const skidpadMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.skidpadMap,
    roughnessMap: textures.skidpadRoughness,
    roughness: 0.84,
    metalness: 0.02,
    clearcoat: 0.52,
    clearcoatRoughness: 0.30,
    envMapIntensity: 0.66,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  injectWetRoadShader(skidpadMat, sharedUniforms, 'nightfall-wet-skidpad-v2', 0.018, 0.64);

  // Damp glossy curbs
  const curbMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.curbMap,
    roughness: 0.44,
    metalness: 0.02,
    clearcoat: 0.50,
    clearcoatRoughness: 0.25,
    envMapIntensity: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  return {
    asphaltMat,
    skidpadMat,
    curbMat,
    update: (elapsedTime: number) => {
      sharedUniforms.uTime.value = elapsedTime;
    },
    setRippleQuality: (quality: number) => {
      sharedUniforms.uRippleStrength.value =
        quality >= 2 ? 1.0 : quality === 1 ? 0.62 : 0.0;
    },
    dispose: () => {
      asphaltMat.dispose();
      skidpadMat.dispose();
      curbMat.dispose();
    },
  };
}

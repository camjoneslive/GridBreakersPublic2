import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GraphicsProfile } from './types';

const NightfallGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.34 },
    uGrain: { value: 0.018 },
    uGradeEnabled: { value: 1.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uGradeEnabled;
    varying vec2 vUv;

    float randGrain(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      if (uGradeEnabled > 0.5) {
        // Subtle cinematic Nightfall grading (in linear space before OutputPass tone mapping)
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        // Deep midnight-blue shadows, neutral-warm amber highlight rolloff
        vec3 shadowTint = vec3(0.92, 0.98, 1.12);
        vec3 highTint = vec3(1.06, 1.01, 0.95);
        col *= mix(shadowTint, highTint, smoothstep(0.08, 0.75, luma));

        // Gentle contrast bump while protecting bright emissive neon
        col = max(col, vec3(0.0));
        col = mix(col, col * 1.08, 0.35);

        // Restrained edge vignette for cinematic tunnel focus (keeps HUD & center razor clear)
        vec2 centered = vUv - 0.5;
        float dist = length(centered * vec2(1.05, 0.92));
        float vig = 1.0 - smoothstep(0.42, 0.88, dist) * uVignette;
        col *= vig;

        // Ultra-subtle film grain
        float grain = (randGrain(vUv * 512.0 + fract(uTime * 1.37)) - 0.5) * uGrain;
        col += grain * smoothstep(0.0, 0.25, luma + 0.05);
      }

      gl_FragColor = vec4(max(col, vec3(0.0)), tex.a);
    }
  `,
};

export interface CinematicPipeline {
  render: (scene: THREE.Scene, camera: THREE.PerspectiveCamera, elapsedTime: number) => void;
  setSize: (w: number, h: number) => void;
  applyProfile: (profile: GraphicsProfile) => void;
  isUsingComposer: () => boolean;
  dispose: () => void;
}

/**
 * Controlled EffectComposer pipeline:
 * RenderPass -> Half-Res Selective UnrealBloomPass -> Nightfall Color Grade & Vignette -> OutputPass.
 * OutputPass performs ACESFilmicToneMapping + sRGB conversion exactly once.
 * Gracefully bypasses composer on Software WebGL or Performance preset.
 */
export function createCinematicPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  isSoftwareGl: boolean,
  initialProfile: GraphicsProfile,
): CinematicPipeline {
  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  let gradePass: ShaderPass | null = null;
  let useComposer = false;

  const w = renderer.domElement.width || window.innerWidth;
  const h = renderer.domElement.height || window.innerHeight;

  if (!isSoftwareGl) {
    try {
      composer = new EffectComposer(renderer);
      const renderPass = new RenderPass(scene, camera);
      composer.addPass(renderPass);

      // Half-resolution bloom target saves substantial mobile fill-rate
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        initialProfile.bloomStrength,
        0.42,
        0.86, // high threshold so road keeps crisp texture & only bright lights/neon bloom!
      );
      composer.addPass(bloomPass);

      gradePass = new ShaderPass(NightfallGradeShader);
      composer.addPass(gradePass);

      const outputPass = new OutputPass();
      composer.addPass(outputPass);
    } catch {
      composer?.dispose();
      composer = null;
      bloomPass = null;
      gradePass = null;
    }
  }

  const applyProfile = (profile: GraphicsProfile) => {
    const wantComposer =
      !isSoftwareGl &&
      composer !== null &&
      (profile.bloomEnabled || profile.colorGradeEnabled);
    useComposer = wantComposer;
    if (bloomPass) {
      bloomPass.enabled = profile.bloomEnabled;
      bloomPass.strength = profile.bloomStrength;
    }
    if (gradePass) {
      gradePass.enabled = profile.colorGradeEnabled;
      gradePass.uniforms.uGradeEnabled.value = profile.colorGradeEnabled ? 1.0 : 0.0;
    }
  };
  applyProfile(initialProfile);

  return {
    render: (s, c, elapsedTime) => {
      if (useComposer && composer) {
        if (gradePass) {
          gradePass.uniforms.uTime.value = elapsedTime;
        }
        composer.render();
      } else {
        renderer.render(s, c);
      }
    },
    setSize: (newW: number, newH: number) => {
      if (composer) {
        composer.setSize(newW, newH);
        const pr = renderer.getPixelRatio();
        composer.setPixelRatio(pr);
      }
      if (bloomPass) {
        bloomPass.resolution.set(
          Math.max(1, Math.floor(newW * 0.5)),
          Math.max(1, Math.floor(newH * 0.5)),
        );
      }
    },
    applyProfile,
    isUsingComposer: () => useComposer,
    dispose: () => {
      bloomPass?.dispose();
      composer?.dispose();
    },
  };
}

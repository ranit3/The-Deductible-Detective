import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { HDRIPreset } from './HDRISky';

/**
 * GLSL screen-space procedural noise & filmic grain shader.
 * Designed to run AFTER OutputPass (in perceptual sRGB space) so grain response
 * stays natural across midtones and shadows while keeping bright sky & signage crisp.
 *
 * Combines:
 *  1. 24fps-stepped hash film grain with subtle chromatic sub-channel shift
 *  2. Multi-octave procedural value noise (macro surface breakup)
 *  3. Interleaved Gradient Noise (IGN) dither to eliminate 8-bit sky/fog banding
 *  4. Luma-weighted envelope + subtle optical vignette
 */
export const ProceduralNoiseShader = {
  name: 'ProceduralNoiseShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uStrength: { value: 0.012 },
    uSurfaceNoiseStrength: { value: 0.0 },
    uDitherStrength: { value: 1.0 / 255.0 },
    uVignetteStrength: { value: 0.030 },
    uEnabled: { value: 1.0 },
    // Zero-cost cinematic color grading uniforms (synced to active HDRI preset)
    uGradingEnabled: { value: 1.0 },
    uContrast: { value: 1.08 },
    uSaturation: { value: 1.04 },
    uTempBalance: { value: new THREE.Vector3(1.02, 1.00, 0.97) },
    uShadowTint: { value: new THREE.Vector3(-0.004, -0.002, 0.006) },
    uHighlightTint: { value: new THREE.Vector3(0.020, 0.010, -0.012) }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uStrength;
    uniform float uSurfaceNoiseStrength;
    uniform float uDitherStrength;
    uniform float uVignetteStrength;
    uniform float uEnabled;
    uniform float uGradingEnabled;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uTempBalance;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;

    varying vec2 vUv;

    // Fast, bias-free 2D -> 1D hash (no trigonometric banding artifacts)
    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    // Smooth value noise for subtle multi-octave surface breakup
    float valueNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);

      float a = hash12(i + vec2(0.0, 0.0));
      float b = hash12(i + vec2(1.0, 0.0));
      float c = hash12(i + vec2(0.0, 1.0));
      float d = hash12(i + vec2(1.0, 1.0));

      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    // Two-octave fBm value noise centered around 0
    float fbm2(vec2 p) {
      float n = 0.65 * valueNoise(p) + 0.35 * valueNoise(p * 2.13 + vec2(17.1, 31.7));
      return n - 0.5;
    }

    // Interleaved Gradient Noise (Jorge Jimenez) for smooth anti-banding dither
    float interleavedGradientNoise(vec2 pixelPos) {
      return fract(52.9829189 * fract(dot(pixelPos, vec2(0.06711056, 0.00583715))));
    }

    void main() {
      vec4 baseSample = texture2D(tDiffuse, vUv);
      vec3 col = baseSample.rgb;

      // 1. Cinematic Color Grading (white balance, split-toning, contrast, luma-safe saturation)
      if (uGradingEnabled > 0.5) {
        col *= uTempBalance;
        float gLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float shadowW = pow(clamp(1.0 - gLuma, 0.0, 1.0), 1.6);
        float highW = pow(clamp(gLuma, 0.0, 1.0), 1.6);
        col += uShadowTint * shadowW + uHighlightTint * highW;
        // Soft mid-pivot contrast curve
        col = (col - 0.5) * uContrast + 0.5;
        col = max(col, vec3(0.0));
        // Saturation around perceptual luma
        float postLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(postLuma), col, uSaturation);
        col = clamp(col, 0.0, 1.0);
      }

      if (uEnabled < 0.5) {
        gl_FragColor = vec4(col, baseSample.a);
        return;
      }

      vec2 pixel = vUv * uResolution;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));

      // Cinema-cadence seed (24 fps) so grain breathes naturally rather than harsh TV static
      float frame = floor(uTime * 24.0);
      vec2 seed = vec2(mod(frame * 37.0, 997.0), mod(frame * 17.0, 991.0));

      // Softly shaped luma envelope: rich in shadows & midtones, cleaner in bright sky/highlights
      float shadowMidWeight = mix(0.32, 1.0, pow(clamp(1.0 - luma, 0.0, 1.0), 1.15));
      float midBell = 0.55 + 0.45 * (1.0 - abs(luma * 2.0 - 1.0));
      float grainWeight = shadowMidWeight * midBell;

      // Fine monochrome core grain + subtle organic chromatic emulsion shift
      float gCore = hash12(pixel + seed) - 0.5;
      float gFine = hash12(pixel * 0.5 + seed * 1.37 + 11.7) - 0.5;
      float gBase = gCore * 0.72 + gFine * 0.28;

      vec3 grainChroma = vec3(
        hash12(pixel + seed + vec2(3.1, 7.9)) - 0.5,
        gBase,
        hash12(pixel + seed + vec2(19.3, 5.7)) - 0.5
      );
      vec3 grain = mix(vec3(gBase), grainChroma, 0.22);

      col += grain * (uStrength * grainWeight);

      // Subtle slow-drifting spatial procedural fBm noise for flat-surface texture depth
      float aspect = uResolution.x / max(uResolution.y, 1.0);
      vec2 macroUv = vec2(vUv.x * aspect, vUv.y) * 9.5;
      float macroNoise = fbm2(macroUv + vec2(uTime * 0.008, -uTime * 0.005));
      float macroMask = smoothstep(0.02, 0.20, luma) * smoothstep(0.96, 0.62, luma);
      col += macroNoise * (uSurfaceNoiseStrength * macroMask);

      // Subtle triangular anti-banding dither on smooth sky/fog gradients
      float d1 = interleavedGradientNoise(pixel + mod(frame, 64.0) * 5.588238);
      float d2 = interleavedGradientNoise(pixel + vec2(47.0, 17.0) + mod(frame, 64.0) * 3.17157);
      float triDither = (d1 + d2) - 1.0;
      col += triDither * uDitherStrength;

      // Gentle optical vignette to frame the 3D viewport
      vec2 centered = vUv - 0.5;
      float vig = dot(centered, centered) * 2.15;
      col *= 1.0 - clamp(vig, 0.0, 1.0) * uVignetteStrength;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), baseSample.a);
    }
  `
};

/**
 * Half-resolution Ground-Truth Ambient Occlusion (GTAO) pass tuned for an open-world
 * urban scene with glass storefronts, vehicle windshields, sky dome, and decals.
 *
 * Key optimizations & safeguards vs. stock GTAOPass:
 *  - Runs G-buffer, horizon sampling, and Poisson denoise at 0.5x resolution (~4x faster)
 *    with smooth bilinear upscale onto the full-res HDR buffer before ACES tone mapping.
 *  - Excludes transparent meshes (glass, windshields, shadow decals), sky dome / depthWrite=false
 *    surfaces, points, lines, sprites, and `userData.ignoreAO` objects so glass never casts black
 *    AO blobs and already-hidden objects stay hidden.
 */
export class SmartGTAOPass extends GTAOPass {
  private readonly resolutionScale: number;
  private readonly hiddenForAO: THREE.Object3D[] = [];
  private readonly traverseStack: THREE.Object3D[] = [];

  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    resolutionScale: number = 0.32
  ) {
    const scaledW = Math.max(1, Math.floor(width * resolutionScale));
    const scaledH = Math.max(1, Math.floor(height * resolutionScale));
    super(scene, camera, scaledW, scaledH);
    this.resolutionScale = resolutionScale;

    this.blendIntensity = 0.68;
    this.updateGtaoMaterial({
      radius: 0.56,
      distanceExponent: 1.35,
      thickness: 0.85,
      distanceFallOff: 0.85,
      scale: 1.0,
      samples: 6,
      screenSpaceRadius: false
    });
    this.updatePdMaterial({
      lumaPhi: 10.0,
      depthPhi: 2.2,
      normalPhi: 3.2,
      radius: 5,
      radiusExponent: 1.6,
      rings: 1,
      samples: 4
    });
  }

  public applyQuality(mode: 'balanced' | 'high'): void {
    if (mode === 'high') {
      this.updateGtaoMaterial({ samples: 12 });
      this.updatePdMaterial({ rings: 2, samples: 8, radius: 6 });
    } else {
      this.updateGtaoMaterial({ samples: 6 });
      this.updatePdMaterial({ rings: 1, samples: 4, radius: 5 });
    }
  }

  override setSize(width: number, height: number): void {
    const scaledW = Math.max(1, Math.floor(width * this.resolutionScale));
    const scaledH = Math.max(1, Math.floor(height * this.resolutionScale));
    super.setSize(scaledW, scaledH);
  }

  override overrideVisibility(): void {
    // Visibility-pruning stack walk skips entire hidden subtrees (unloaded interiors, distant chunks, etc.)
    this.hiddenForAO.length = 0;
    const stack = this.traverseStack;
    stack.length = 0;
    stack.push(this.scene);

    while (stack.length > 0) {
      const obj = stack.pop()!;
      if (!obj.visible) continue;

      if (
        (obj as THREE.Points).isPoints ||
        (obj as THREE.Line).isLine ||
        (obj as THREE.Sprite).isSprite ||
        obj.userData?.ignoreAO === true
      ) {
        obj.visible = false;
        this.hiddenForAO.push(obj);
        continue;
      }

      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        let skip = false;
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (m && (m.transparent || m.depthWrite === false)) {
            skip = true;
            break;
          }
        }
        if (skip) {
          obj.visible = false;
          this.hiddenForAO.push(obj);
          continue;
        }
      }

      const children = obj.children;
      for (let i = 0; i < children.length; i++) {
        stack.push(children[i]);
      }
    }
  }

  override restoreVisibility(): void {
    for (let i = 0; i < this.hiddenForAO.length; i++) {
      this.hiddenForAO[i].visible = true;
    }
    this.hiddenForAO.length = 0;
  }
}

export interface ProceduralNoisePipeline {
  composer: EffectComposer;
  renderPass: RenderPass;
  gtaoPass: SmartGTAOPass;
  outputPass: OutputPass;
  noisePass: ShaderPass;
  setColorGradePreset: (preset: HDRIPreset) => void;
  bloomPass: UnrealBloomPass;
  resize: (width: number, height: number, pixelRatio: number) => void;
  dispose: () => void;
}

/**
 * Builds an HDR-safe post-processing composer with:
 *   1. RenderPass (linear HDR HalfFloat + WebGL2 hardware MSAA for crisp, non-blurry edges)
 *   2. SmartGTAOPass (0.38x Ground-Truth Ambient Occlusion + Poisson denoise in linear HDR)
 *   3. OutputPass (ACESFilmic tone mapping + sRGB conversion)
 *   4. ProceduralNoiseShader (subtle clean film grain + anti-banding dither)
 */
export function createProceduralNoisePipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera
): ProceduralNoisePipeline {
  const bufSize = new THREE.Vector2();
  renderer.getDrawingBufferSize(bufSize);
  const w = Math.max(1, Math.floor(bufSize.x));
  const h = Math.max(1, Math.floor(bufSize.y));

  // 2x hardware MSAA keeps crisp edges with zero FXAA blur while cutting MSAA VRAM & resolve bandwidth in half
  const isWebGL2 = renderer.capabilities.isWebGL2;
  const maxSamples = isWebGL2 ? renderer.capabilities.maxSamples : 0;
  const renderTarget = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    samples: maxSamples > 0 ? Math.min(2, maxSamples) : 0
  });
  renderTarget.texture.name = 'ProceduralNoiseComposer.rt';

  const composer = new EffectComposer(renderer, renderTarget);
  const cssSize = new THREE.Vector2();
  renderer.getSize(cssSize);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(Math.max(1, Math.floor(cssSize.x)), Math.max(1, Math.floor(cssSize.y)));

  const renderPass = new RenderPass(scene, camera);
  const gtaoPass = new SmartGTAOPass(scene, camera, w, h, 0.32);
  gtaoPass.output = GTAOPass.OUTPUT.Default;
  const outputPass = new OutputPass();

  // Emissive Bloom: runs in linear HDR BEFORE ACES tone mapping. The high-pass keys off the brightest
  // colour channel (not luma) so saturated emissives (red tail-lights, signals, neon) glow, while
  // sunlit diffuse surfaces (max channel ~<=1.0) stay crisp - no global haze.
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(Math.max(1, w >> 1), Math.max(1, h >> 1)), 0.28, 0.50, 1.20);
  bloomPass.threshold = 1.20;
  bloomPass.materialHighPassFilter.fragmentShader = /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 defaultColor;
    uniform float defaultOpacity;
    uniform float luminosityThreshold;
    uniform float smoothWidth;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      float peak = max(max(texel.r, texel.g), texel.b);
      float k = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, peak);
      // Soft-knee: only the energy above the threshold contributes
      vec3 excess = texel.rgb * (max(peak - luminosityThreshold, 0.0) / max(peak, 1e-4));
      gl_FragColor = vec4(mix(defaultColor, excess * k, k), mix(defaultOpacity, texel.a, k));
    }
  `;
  bloomPass.materialHighPassFilter.needsUpdate = true;
  // Keep bloom mips at half of the composer size (cheap, and wide soft glow looks better anyway)
  const bloomSetSize = bloomPass.setSize.bind(bloomPass);
  bloomPass.setSize = (bw: number, bh: number) => bloomSetSize(Math.max(1, bw >> 1), Math.max(1, bh >> 1));

  const noisePass = new ShaderPass(ProceduralNoiseShader);
  noisePass.uniforms.uResolution.value.set(w, h);

  composer.addPass(renderPass);
  composer.addPass(gtaoPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);
  composer.addPass(noisePass);

  return {
    composer,
    renderPass,
    gtaoPass,
    bloomPass,
    outputPass,
    noisePass,
    setColorGradePreset(preset: HDRIPreset) {
      const u = noisePass.uniforms;
      if (preset === 'golden') {
        u.uContrast.value = 1.09;
        u.uSaturation.value = 1.08;
        u.uTempBalance.value.set(1.04, 1.00, 0.94);
        u.uShadowTint.value.set(-0.008, -0.004, 0.012);
        u.uHighlightTint.value.set(0.030, 0.012, -0.016);
      } else if (preset === 'overcast') {
        u.uContrast.value = 1.07;
        u.uSaturation.value = 0.94;
        u.uTempBalance.value.set(0.99, 1.00, 1.01);
        u.uShadowTint.value.set(-0.006, -0.002, 0.008);
        u.uHighlightTint.value.set(0.006, 0.006, 0.008);
      } else {
        u.uContrast.value = 1.08;
        u.uSaturation.value = 1.04;
        u.uTempBalance.value.set(1.02, 1.00, 0.97);
        u.uShadowTint.value.set(-0.004, -0.002, 0.006);
        u.uHighlightTint.value.set(0.020, 0.010, -0.012);
      }
    },
    resize(width: number, height: number, pixelRatio: number) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      const nextBuf = new THREE.Vector2();
      renderer.getDrawingBufferSize(nextBuf);
      noisePass.uniforms.uResolution.value.set(
        Math.max(1, nextBuf.x),
        Math.max(1, nextBuf.y)
      );
    },
    dispose() {
      gtaoPass.dispose();
      bloomPass.dispose();
      outputPass.dispose();
      noisePass.dispose();
      composer.renderTarget1.dispose();
      composer.renderTarget2.dispose();
    }
  };
}

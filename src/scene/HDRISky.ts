import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

export type HDRIPreset = 'day' | 'golden' | 'overcast';

export interface HDRILightingConfig {
  preset: HDRIPreset;
  label: string;
  sunPosition: THREE.Vector3;
  sunColor: number;
  sunIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  bounceColor: number;
  bounceIntensity: number;
  fogColor: number;
  fogDensity: number;
  exposure: number;
  envIntensity: number;
}

const PRESET_CONFIGS: Record<HDRIPreset, HDRILightingConfig> = {
  day: {
    preset: 'day',
    label: '☀️ CLEAR DAY',
    sunPosition: new THREE.Vector3(22, 42, -18),
    sunColor: 0xfff6e0,
    sunIntensity: 2.15,
    hemiSkyColor: 0xdbeeff,
    hemiGroundColor: 0x5c6878,
    hemiIntensity: 0.38,
    bounceColor: 0xc2e0ff,
    bounceIntensity: 0.22,
    fogColor: 0xcbe9fc,
    fogDensity: 0.0036,
    exposure: 0.98,
    envIntensity: 1.35
  },
  golden: {
    preset: 'golden',
    label: '🌅 GOLDEN HOUR',
    sunPosition: new THREE.Vector3(46, 11.5, -24),
    sunColor: 0xffb060,
    sunIntensity: 2.60,
    hemiSkyColor: 0xffcca3,
    hemiGroundColor: 0x4c3d3b,
    hemiIntensity: 0.30,
    bounceColor: 0x8eaee8,
    bounceIntensity: 0.18,
    fogColor: 0xf0c29e,
    fogDensity: 0.0044,
    exposure: 1.00,
    envIntensity: 1.45
  },
  overcast: {
    preset: 'overcast',
    label: '🌤️ OVERCAST',
    sunPosition: new THREE.Vector3(18, 48, -12),
    sunColor: 0xf4f7fb,
    sunIntensity: 1.05,
    hemiSkyColor: 0xd9e3ef,
    hemiGroundColor: 0x616b78,
    hemiIntensity: 0.46,
    bounceColor: 0xdbe6f2,
    bounceIntensity: 0.24,
    fogColor: 0xcbd5e1,
    fogDensity: 0.0048,
    exposure: 0.98,
    envIntensity: 1.65
  }
};

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm3(x: number, y: number): number {
  let val = 0;
  let amp = 0.5;
  for (let i = 0; i < 3; i++) {
    val += amp * noise2D(x, y);
    const nx = x * 0.8 - y * 0.6;
    const ny = x * 0.6 + y * 0.8;
    x = nx * 2.05 + 11.3;
    y = ny * 2.05 + 7.7;
    amp *= 0.5;
  }
  return val;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * LAYER 2: HDRI EQUIRECTANGULAR SKY & IBL ENVIRONMENT SYSTEM
 *
 * Generates a physically-scaled HalfFloatType equirectangular HDRI sky map (zero network
 * dependency, works 100% offline & in Electron) and feeds the exact same HDRI texture into:
 *   1. `scene.background` (crisp skybox rendered identically in both FAST & post-FX modes)
 *   2. `PMREMGenerator.fromEquirectangular(...)` -> `scene.environment` (true matching sky,
 *      clouds, horizon bounce, and blazing HDR sun specular reflections on cars, glass & water)
 *
 * Also supports loading external `.hdr` files via `RGBELoader` with `loadFromURL(url)`.
 */
export class HDRISky {
  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly rgbeLoader = new RGBELoader();

  private currentEquirect: THREE.Texture | null = null;
  private currentEnvRT: THREE.WebGLRenderTarget | null = null;
  private customHDRIs: Map<HDRIPreset, THREE.Texture> = new Map();
  private cachedEquirects: Map<HDRIPreset, THREE.DataTexture> = new Map();

  public currentPreset: HDRIPreset = 'day';

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, initialPreset: HDRIPreset = 'day') {
    this.scene = scene;
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    this.applyPreset(initialPreset);
  }

  public getConfig(preset: HDRIPreset = this.currentPreset): HDRILightingConfig {
    return PRESET_CONFIGS[preset];
  }

  /**
   * Switches between Clear Day, Golden Hour, and Overcast HDRI sky & IBL maps.
   * Returns the matched lighting config so SceneManager updates sun/hemi/fog in lockstep.
   */
  public applyPreset(preset: HDRIPreset): HDRILightingConfig {
    this.currentPreset = preset;
    const cfg = PRESET_CONFIGS[preset];

    const customTex = this.customHDRIs.get(preset);
    if (customTex) {
      this.bindEquirectTexture(customTex, cfg);
      return cfg;
    }

    let tex = this.cachedEquirects.get(preset);
    if (!tex) {
      tex = this.synthesizeEquirectangularHDRI(preset, cfg, 1024, 512);
      this.cachedEquirects.set(preset, tex);
    }
    this.bindEquirectTexture(tex, cfg);
    return cfg;
  }

  /**
   * Optionally loads an external Radiance `.hdr` equirectangular file (e.g. from `/hdri/sky.hdr`)
   * and binds it seamlessly as both the visible sky and PMREM IBL environment.
   */
  public loadFromURL(url: string, onLoaded?: () => void, onError?: (err: unknown) => void): void {
    this.rgbeLoader.setDataType(THREE.HalfFloatType);
    this.rgbeLoader.load(
      url,
      (hdrTex) => {
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        hdrTex.magFilter = THREE.LinearFilter;
        hdrTex.minFilter = THREE.LinearFilter;
        hdrTex.needsUpdate = true;

        this.customHDRIs.set(this.currentPreset, hdrTex);
        this.bindEquirectTexture(hdrTex, PRESET_CONFIGS[this.currentPreset]);
        onLoaded?.();
      },
      undefined,
      (err) => onError?.(err)
    );
  }

  private bindEquirectTexture(tex: THREE.Texture, cfg: HDRILightingConfig): void {
    if (this.currentEnvRT) {
      this.currentEnvRT.dispose();
      this.currentEnvRT = null;
    }
    const envRT = this.pmrem.fromEquirectangular(tex);
    this.currentEnvRT = envRT;
    this.currentEquirect = tex;

    this.scene.background = tex;
    this.scene.environment = envRT.texture;
    // Set scene.environmentIntensity for future Three r163+ AND explicitly scale material.envMapIntensity
    // because Three 0.160.0 ignores scene.environmentIntensity!
    (this.scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = cfg.envIntensity;
    this.applyEnvIntensity(cfg.envIntensity);

    // Slight alignment so background exposure feels crisp without washing shadows
    if (this.scene.fog && this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(cfg.fogColor);
      this.scene.fog.density = cfg.fogDensity;
    }
    this.renderer.toneMappingExposure = cfg.exposure;
  }

  /**
   * Calibrates `material.envMapIntensity` across every MeshStandard/PhysicalMaterial in the scene
   * so Image-Based Lighting strength scales faithfully on Three.js 0.160.0 while preserving
   * each material's authored reflection boost (e.g. car clearcoat, chrome, glass).
   */
  public applyEnvIntensity(scale: number = PRESET_CONFIGS[this.currentPreset].envIntensity): void {
    const applyToMat = (mat: THREE.Material) => {
      const m = mat as THREE.MeshStandardMaterial & { envMapIntensity?: number };
      if (typeof m.envMapIntensity !== 'number') return;
      if (m.userData._baseEnvMapIntensity === undefined) {
        m.userData._baseEnvMapIntensity = m.envMapIntensity;
      }
      m.envMapIntensity = m.userData._baseEnvMapIntensity * scale;
    };
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.material) return;
      if (Array.isArray(mesh.material)) {
        for (let i = 0; i < mesh.material.length; i++) applyToMat(mesh.material[i]);
      } else {
        applyToMat(mesh.material);
      }
    });
  }

  /**
   * Synthesizes a linear HalfFloatType equirectangular HDRI panorama containing:
   *  - Physical Rayleigh/Mie atmospheric sky dome gradient
   *  - High-dynamic-range solar disc (16–20× linear) + warm Mie forward-scattering aureole
   *  - Multi-octave cumulus deck & high-altitude wispy cirrus streaks with silver-lining glow
   *  - Ground-plane grass/asphalt ambient hemisphere bounce (crucial for car underside & chrome!)
   */
  private synthesizeEquirectangularHDRI(
    preset: HDRIPreset,
    cfg: HDRILightingConfig,
    width: number,
    height: number
  ): THREE.DataTexture {
    const data = new Uint16Array(width * height * 4);
    const sunDir = cfg.sunPosition.clone().normalize();
    const toHalf = THREE.DataUtils.toHalfFloat;
    const oneHalf = toHalf(1.0);

    // Linear HDR color palettes per mood
    const palette = preset === 'golden'
      ? {
          zenith: [0.05, 0.13, 0.40],
          midSky: [0.46, 0.30, 0.40],
          horizon: [1.65, 0.68, 0.26],
          sunTint: [1.0, 0.54, 0.22],
          sunPeak: 26.0,
          cloudLit: [2.25, 1.18, 0.60],
          cloudShade: [0.20, 0.16, 0.24],
          cloudCoverMin: 0.44,
          cloudCoverMax: 0.72,
          groundHor: [0.34, 0.22, 0.16],
          groundNadir: [0.09, 0.07, 0.08],
          skylineDark: [0.09, 0.07, 0.11],
          skylineLit: [0.95, 0.48, 0.22],
          miePow: 8.0,
          mieStrength: 1.45
        }
      : preset === 'overcast'
        ? {
            zenith: [0.40, 0.48, 0.58],
            midSky: [0.56, 0.64, 0.73],
            horizon: [0.78, 0.84, 0.90],
            sunTint: [1.0, 0.98, 0.94],
            sunPeak: 6.0,
            cloudLit: [1.26, 1.32, 1.40],
            cloudShade: [0.30, 0.36, 0.44],
            cloudCoverMin: 0.20,
            cloudCoverMax: 0.58,
            groundHor: [0.24, 0.27, 0.30],
            groundNadir: [0.10, 0.12, 0.14],
            skylineDark: [0.14, 0.17, 0.21],
            skylineLit: [0.44, 0.48, 0.53],
            miePow: 6.0,
            mieStrength: 0.36
          }
        : {
            zenith: [0.075, 0.26, 0.78],
            midSky: [0.26, 0.58, 0.98],
            horizon: [0.94, 1.18, 1.42],
            sunTint: [1.0, 0.94, 0.80],
            sunPeak: 22.0,
            cloudLit: [2.05, 2.08, 2.12],
            cloudShade: [0.40, 0.52, 0.70],
            cloudCoverMin: 0.45,
            cloudCoverMax: 0.73,
            groundHor: [0.22, 0.29, 0.24],
            groundNadir: [0.09, 0.11, 0.14],
            skylineDark: [0.11, 0.15, 0.20],
            skylineLit: [0.68, 0.74, 0.82],
            miePow: 10.0,
            mieStrength: 0.75
          };

    for (let y = 0; y < height; y++) {
      // V = 0 bottom (-PI/2 nadir), V = 1 top (+PI/2 zenith)
      const v = (y + 0.5) / height;
      const theta = (1.0 - v) * Math.PI; // 0 zenith -> PI nadir
      const sinTheta = Math.sin(theta);
      const dy = Math.cos(theta);

      for (let x = 0; x < width; x++) {
        const u = (x + 0.5) / width;
        // Match Three.js equirectUv(dir): u = atan(dir.z, dir.x) / (2*PI) + 0.5
        const phi = (u - 0.5) * Math.PI * 2.0;
        const dx = sinTheta * Math.cos(phi);
        const dz = sinTheta * Math.sin(phi);

        let r: number;
        let g: number;
        let b: number;

        if (dy >= 0) {
          // 1. Atmospheric sky dome gradient (horizon -> midSky -> zenith)
          const tMid = smoothstep(0.0, 0.26, dy);
          const tZen = smoothstep(0.18, 0.86, dy);
          r = mix(mix(palette.horizon[0], palette.midSky[0], tMid), palette.zenith[0], tZen);
          g = mix(mix(palette.horizon[1], palette.midSky[1], tMid), palette.zenith[1], tZen);
          b = mix(mix(palette.horizon[2], palette.midSky[2], tMid), palette.zenith[2], tZen);

          // 2. Solar disc & Mie aureole in true linear HDR
          const sunDot = Math.max(0, dx * sunDir.x + dy * sunDir.y + dz * sunDir.z);
          const halo = Math.pow(sunDot, palette.miePow) * palette.mieStrength * 0.45
                     + Math.pow(sunDot, 64.0) * 1.45;
          const disc = smoothstep(0.9988, 0.99975, sunDot) * palette.sunPeak;
          const sunFade = smoothstep(-0.02, 0.09, dy);
          r += palette.sunTint[0] * (halo + disc) * sunFade;
          g += palette.sunTint[1] * (halo + disc) * sunFade;
          b += palette.sunTint[2] * (halo + disc) * sunFade;

          // 3. Multi-octave spherical clouds (seamless in phi using 3D projection coordinates!)
          if (dy > 0.02) {
            const shellScale = 1.65 / (dy + 0.24);
            const cx = dx * shellScale * 0.55;
            const cz = dz * shellScale * 0.55;

            // High wispy cirrus streaks
            const cirrusN = fbm3(cx * 0.85 + 3.1, cz * 1.75 - 1.9);
            const cirrus = smoothstep(0.46, 0.72, cirrusN) * 0.35 * smoothstep(0.02, 0.20, dy);
            r = mix(r, palette.cloudLit[0] * 0.88, cirrus);
            g = mix(g, palette.cloudLit[1] * 0.88, cirrus);
            b = mix(b, palette.cloudLit[2] * 0.90, cirrus);

            // Billowy mid-deck cumulus clouds with directional sun self-shadowing
            const warp = fbm3(cx * 0.65 - 2.4, cz * 0.65 + 5.7) * 0.55;
            const cumN = fbm3((cx + warp) * 0.95, (cz + warp * 0.7) * 0.95);
            const density = smoothstep(palette.cloudCoverMin, palette.cloudCoverMax, cumN);
            if (density > 0.005) {
              const stepN = fbm3(
                (cx + sunDir.x * 0.22 + warp) * 0.95,
                (cz + sunDir.z * 0.22 + warp * 0.7) * 0.95
              );
              const litT = Math.max(0.15, Math.min(1.0, Math.exp(-smoothstep(0.38, 0.68, stepN) * 1.5) + 0.20));
              const silver = Math.pow(sunDot, 5.0) * (1.0 - density * 0.5) * 0.65;

              let cr = mix(palette.cloudShade[0], palette.cloudLit[0], litT) + palette.sunTint[0] * silver;
              let cg = mix(palette.cloudShade[1], palette.cloudLit[1], litT) + palette.sunTint[1] * silver;
              let cb = mix(palette.cloudShade[2], palette.cloudLit[2], litT) + palette.sunTint[2] * silver;

              const horFade = smoothstep(0.02, 0.24, dy);
              cr = mix(palette.horizon[0], cr, mix(0.42, 1.0, horFade));
              cg = mix(palette.horizon[1], cg, mix(0.42, 1.0, horFade));
              cb = mix(palette.horizon[2], cb, mix(0.42, 1.0, horFade));

              const alpha = Math.min(0.95, density * 0.96) * horFade;
              r = mix(r, cr, alpha);
              g = mix(g, cg, alpha);
              b = mix(b, cb, alpha);
            }
          }
        } else {
          // 4. Lower ground hemisphere (horizon treeline/city silhouette + asphalt/grass directional bounce!)
          const tGround = smoothstep(0.0, -0.58, dy);
          const tHorBlend = smoothstep(-0.08, 0.0, dy);
          // Subtle directional sunlit ground bounce facing sun vs cooler shaded ground opposite sun
          const sunAzim = Math.max(0, dx * sunDir.x + dz * sunDir.z);
          const bounceBoost = 0.78 + 0.58 * sunAzim;
          const patch = 0.88 + 0.24 * noise2D(dx * 5.2 + 2.1, dz * 5.2 - 3.4);
          const gr = mix(palette.groundHor[0], palette.groundNadir[0], tGround) * bounceBoost * patch;
          const gg = mix(palette.groundHor[1], palette.groundNadir[1], tGround) * bounceBoost * patch;
          const gb = mix(palette.groundHor[2], palette.groundNadir[2], tGround) * (0.88 + 0.26 * (1 - sunAzim)) * patch;
          r = mix(gr, palette.horizon[0], tHorBlend);
          g = mix(gg, palette.horizon[1], tHorBlend);
          b = mix(gb, palette.horizon[2], tHorBlend);
        }

        // 5. Crisp distant urban skyline & ridge silhouette band right on the horizon for rich car/chrome/glass IBL reflections
        if (dy > -0.02 && dy < 0.085) {
          const ridgeH = 0.022 + 0.032 * noise2D(Math.cos(phi) * 4.5 + 1.2, Math.sin(phi) * 4.5 + 3.7);
          const blockIdx = Math.floor(((phi + Math.PI) / (Math.PI * 2)) * 42);
          const blockH = hash2(blockIdx, 7.3) > 0.58 ? 0.018 + hash2(blockIdx, 19.1) * 0.048 : 0.0;
          const sillTop = Math.max(ridgeH, blockH);
          if (dy < sillTop) {
            const sillAlpha = smoothstep(sillTop, sillTop - 0.008, dy) * 0.65;
            const facingSun = Math.max(0, dx * sunDir.x + dz * sunDir.z);
            const sr = mix(palette.skylineDark[0], palette.skylineLit[0], facingSun * 0.72);
            const sg = mix(palette.skylineDark[1], palette.skylineLit[1], facingSun * 0.72);
            const sb = mix(palette.skylineDark[2], palette.skylineLit[2], facingSun * 0.72);
            r = mix(r, sr, sillAlpha);
            g = mix(g, sg, sillAlpha);
            b = mix(b, sb, sillAlpha);
          }
        }

        const idx = (y * width + x) * 4;
        data[idx] = toHalf(Math.max(0, Math.min(65500, r)));
        data[idx + 1] = toHalf(Math.max(0, Math.min(65500, g)));
        data[idx + 2] = toHalf(Math.max(0, Math.min(65500, b)));
        data[idx + 3] = oneHalf;
      }
    }

    const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.LinearSRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    // Row y=0 is nadir (-Y -> v=0), row y=height-1 is zenith (+Y -> v=1)
    tex.flipY = false;
    tex.needsUpdate = true;
    return tex;
  }

  public getCurrentTexture(): THREE.Texture | null {
    return this.currentEquirect;
  }

  public dispose(): void {
    if (this.currentEnvRT) {
      this.currentEnvRT.dispose();
      this.currentEnvRT = null;
    }
    this.cachedEquirects.forEach((t) => t.dispose());
    this.cachedEquirects.clear();
    this.customHDRIs.forEach((t) => t.dispose());
    this.customHDRIs.clear();
    this.pmrem.dispose();
  }
}

import * as THREE from 'three';

/**
 * Procedural Atmospheric Sky Dome & Volumetric-Style Multi-Layer Clouds.
 *
 * Features:
 * - Rayleigh/Mie-inspired atmospheric sky gradient (zenith -> mid-sky -> horizon haze)
 * - Solar disc & warm Mie forward-scattering glow aligned with the scene's key sun light
 * - Spherical-shell perspective projection (true foreshortening toward the horizon)
 * - High-altitude wispy cirrus layer + mid-altitude billowy cumulus deck
 * - Directional sun self-shadowing (Beer-Lambert transmittance) & Henyey-Greenstein silver lining
 * - Smooth atmospheric horizon fade matching the scene's exponential fog
 */
export class SkyAndClouds {
  public readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uZenithColor: { value: THREE.Color };
    uMidSkyColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uCloudShadowColor: { value: THREE.Color };
    uCameraPos: { value: THREE.Vector3 };
  };

  constructor(
    scene: THREE.Scene,
    sunPosition: THREE.Vector3 = new THREE.Vector3(22, 42, -18),
    horizonHex: number = 0xcbe9fc
  ) {
    const sunDir = sunPosition.clone().normalize();

    this.uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: sunDir },
      uZenithColor: { value: new THREE.Color(0x2868b8) },
      uMidSkyColor: { value: new THREE.Color(0x6ab4eb) },
      uHorizonColor: { value: new THREE.Color(horizonHex) },
      uSunColor: { value: new THREE.Color(0xfff4d6) },
      uCloudShadowColor: { value: new THREE.Color(0x88a4c2) },
      uCameraPos: { value: new THREE.Vector3() }
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vLocalDir;

        void main() {
          vLocalDir = normalize(position);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uCloudShadowColor;
        uniform vec3 uCameraPos;

        varying vec3 vLocalDir;

        // --- Fast, artifact-free 2D value noise & FBM ---
        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2D(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);

          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));

          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        // Rotated octave matrix to eliminate grid alignment artifacts
        const mat2 OCTAVE_ROT = mat2(0.80, -0.60, 0.60, 0.80);

        float fbm3(vec2 p) {
          float value = 0.0;
          float amp = 0.5;
          for (int i = 0; i < 3; i++) {
            value += amp * noise2D(p);
            p = OCTAVE_ROT * p * 2.04 + vec2(17.1, 31.7);
            amp *= 0.5;
          }
          return value;
        }

        float fbm2(vec2 p) {
          return 0.5 * noise2D(p) + 0.25 * noise2D(OCTAVE_ROT * p * 2.07 + vec2(9.3, 14.2));
        }

        // Fast billowy cumulus shaping: single 3-octave pass + light domain warp
        float cumulusDensity(vec2 uv, float time) {
          vec2 wind = vec2(time * 0.012, time * 0.004);
          vec2 q = uv + wind;

          float warp = fbm2(q * 0.65 + vec2(0.0, time * 0.002));
          float combined = fbm3((q + vec2(warp, warp * 0.7) * 0.45) * 0.90);

          return smoothstep(0.42, 0.68, combined);
        }

        // High-altitude wispy cirrus streaks
        float cirrusDensity(vec2 uv, float time) {
          vec2 wind = vec2(time * 0.006, time * 0.0015);
          vec2 stretched = vec2(uv.x * 0.45, uv.y * 1.65) + wind;
          float streak = fbm2(stretched * 1.45 + vec2(noise2D(stretched * 0.7) * 0.6, 0.0));
          return smoothstep(0.42, 0.70, streak) * 0.42;
        }

        // Ray-sphere distance for curved atmospheric cloud shell (gives realistic horizon perspective)
        float cloudShellDist(float rayY, float shellHeight) {
          const float earthR = 45.0;
          float rPlusH = earthR + shellHeight;
          float b = earthR * rayY;
          float disc = b * b + (rPlusH * rPlusH - earthR * earthR);
          return -b + sqrt(max(disc, 0.0));
        }

        // Henyey-Greenstein phase function for realistic cloud silver-lining
        float hgPhase(float cosTheta, float g) {
          float g2 = g * g;
          return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.001), 1.5));
        }

        void main() {
          vec3 rd = normalize(vLocalDir);
          float elev = rd.y;

          // 1. Atmospheric Sky Gradient
          float skyT = clamp(elev, 0.0, 1.0);
          vec3 skyCol = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.24, skyT));
          skyCol = mix(skyCol, uZenithColor, smoothstep(0.18, 0.85, skyT));

          if (elev < 0.0) {
            skyCol = mix(uHorizonColor, uHorizonColor * 0.85, clamp(-elev * 3.0, 0.0, 1.0));
          }

          // 2. Solar Disc & Mie Scattering Aureole
          float sunDot = max(dot(rd, normalize(uSunDir)), 0.0);
          float sunHalo = pow(sunDot, 7.0) * 0.22 + pow(sunDot, 48.0) * 0.35;
          float sunDisc = smoothstep(0.9992, 0.99985, sunDot) * 2.2;
          skyCol += uSunColor * (sunHalo + sunDisc) * smoothstep(-0.04, 0.08, elev);

          // 3. Multi-Layer Clouds above the horizon
          if (elev > 0.005) {
            vec2 parallax = uCameraPos.xz * 0.0018;
            vec2 sunStep = normalize(uSunDir.xz + vec2(1e-4)) * 0.16;

            // --- Layer A: High-Altitude Cirrus Wisps ---
            float cirrusDist = cloudShellDist(elev, 2.8);
            vec2 cirrusUV = rd.xz * (cirrusDist * 0.11) + parallax * 0.4;
            float cirrus = cirrusDensity(cirrusUV, uTime);
            float cirrusFade = smoothstep(0.01, 0.18, elev);
            vec3 cirrusCol = mix(vec3(0.95, 0.97, 1.0), uSunColor, 0.22 + 0.25 * pow(sunDot, 4.0));
            skyCol = mix(skyCol, cirrusCol, cirrus * cirrusFade * 0.65);

            // --- Layer B: Mid-Altitude Volumetric-Style Cumulus Deck ---
            float cumDist = cloudShellDist(elev, 1.15);
            vec2 cumUV = rd.xz * (cumDist * 0.18) + parallax;

            float density = cumulusDensity(cumUV, uTime);
            if (density > 0.004) {
              // Fast directional self-shadowing (Beer-Lambert single-step FBM2 lookup)
              vec2 sunSampleUv = (cumUV + sunStep + vec2(uTime * 0.012, uTime * 0.004)) * 0.90;
              float shadowSample = smoothstep(0.36, 0.64, fbm2(sunSampleUv));
              float transmittance = exp(-shadowSample * 1.85);

              float phase = hgPhase(sunDot, 0.58) * 0.42 + hgPhase(sunDot, -0.2) * 0.08;
              vec3 litTop = mix(vec3(0.98, 0.99, 1.0), uSunColor, 0.28);
              vec3 shadedBase = mix(uCloudShadowColor, skyCol * 0.85, 0.25);

              float edgeGlow = (1.0 - density * 0.65) * phase;
              vec3 cloudCol = mix(shadedBase, litTop, clamp(transmittance + 0.14, 0.0, 1.0));
              cloudCol += uSunColor * edgeGlow * 0.55;

              float horizonFade = smoothstep(0.012, 0.24, elev);
              cloudCol = mix(uHorizonColor, cloudCol, mix(0.35, 1.0, horizonFade));

              float alpha = clamp(density * 0.94, 0.0, 1.0) * horizonFade;
              skyCol = mix(skyCol, cloudCol, alpha);
            }
          }

          gl_FragColor = vec4(skyCol, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });

    const geometry = new THREE.SphereGeometry(450, 28, 18);
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'AtmosphericSkyDome';
    this.mesh.renderOrder = -10;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  /**
   * Advances cloud drift and keeps the sky dome centered on the camera's XZ position.
   */
  public update(elapsedSeconds: number, cameraPosition: THREE.Vector3): void {
    this.uniforms.uTime.value = elapsedSeconds;
    this.uniforms.uCameraPos.value.copy(cameraPosition);
    this.mesh.position.set(cameraPosition.x, 0, cameraPosition.z);
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

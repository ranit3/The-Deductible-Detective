import * as THREE from 'three';

export interface HeadlightBeamOptions {
  color?: number;
  maxOpacity?: number;
  edgePower?: number;
  falloffPower?: number;
}

/**
 * Physically-inspired atmospheric headlight beam ShaderMaterial.
 *
 * Uses soft Fresnel edge attenuation (zero hard projector-cone borders),
 * inverse-square longitudinal decay, and ambient-luminance visibility scaling:
 *   - Clear daylight (`uVisibility = 0.0`): beams are hidden entirely (only the lit lens reads!)
 *   - Overcast mist (`uVisibility ≈ 0.12`): ultra-faint near-lens haze
 *   - Golden hour / dusk (`uVisibility ≈ 0.30`): soft warm scattering
 *   - Night / dark tunnel (`uVisibility ≈ 0.85`): gentle visible volumetric rays
 */
export function createHeadlightBeamMaterial(opts: HeadlightBeamOptions = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(opts.color ?? 0xfff7d6) },
      uVisibility: { value: 0.0 },
      uMaxOpacity: { value: opts.maxOpacity ?? 0.16 },
      uEdgePower: { value: opts.edgePower ?? 2.6 },
      uFalloffPower: { value: opts.falloffPower ?? 2.25 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vAlong;

      void main() {
        // ConeGeometry UVs: v = 1 at apex (lens), v = 0 at wide far end
        vAlong = clamp(1.0 - uv.y, 0.0, 1.0);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uVisibility;
      uniform float uMaxOpacity;
      uniform float uEdgePower;
      uniform float uFalloffPower;

      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vAlong;

      void main() {
        if (uVisibility <= 0.002) discard;

        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        // Smooth edge fade from any viewing angle so the cone never reads as a hard solid triangle
        float ndotv = abs(dot(n, v));
        float edgeFade = pow(ndotv, uEdgePower);

        // Inverse-square distance decay + gentle launch fade off the lens glass
        float distFade = pow(1.0 - vAlong, uFalloffPower) * smoothstep(0.0, 0.10, vAlong);

        float alpha = edgeFade * distFade * uMaxOpacity * uVisibility;
        if (alpha <= 0.001) discard;

        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
}

/**
 * Returns physically-appropriate atmospheric beam visibility for an active HDRI preset.
 * In clear daylight, Mie scattering of headlights is invisible against skylight -> 0.0!
 */
export function getAmbientBeamVisibility(preset: 'day' | 'golden' | 'overcast' | 'night'): number {
  switch (preset) {
    case 'night': return 0.90;
    case 'golden': return 0.28;
    case 'overcast': return 0.10;
    case 'day':
    default:
      return 0.0;
  }
}

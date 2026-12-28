import * as THREE from 'three';
import type { HDRIPreset } from './HDRISky';

interface BeamCluster {
  group: THREE.Group;
  cx: number;
  cz: number;
  maxDistSq: number;
}

interface BeamEntry {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  baseIntensity: number;
  anchor: THREE.Vector3;
  height: number;
}

/**
 * LAYER 2: HDRI-SYNCED VOLUMETRIC LIGHTING & ATMOSPHERIC SCATTER
 *
 * Two ultra-fast, zero-post-blur volumetric layers:
 *  1. Proximity-streamed landmark sunbeam shafts ("god rays") aligned dynamically to the active
 *     HDRI sun direction, color, and mood (Clear Day / Golden Hour / Overcast).
 *     Shares a single unit CylinderGeometry across all shafts for minimal VRAM.
 *  2. A single-draw-call world-space Mie forward-scattering sun glow halo surrounding the HDR sun
 *     direction (renders cleanly anywhere in the city or mountains).
 *
 * All meshes carry `userData.ignoreAO = true` so SmartGTAOPass skips them cleanly.
 */
export class VolumetricLighting {
  public readonly group: THREE.Group = new THREE.Group();
  private readonly clusters: BeamCluster[] = [];
  private readonly beams: BeamEntry[] = [];
  private readonly sharedBeamGeo: THREE.CylinderGeometry;
  private readonly timeUniform = { value: 0 };
  private readonly scatterMesh: THREE.Mesh;
  private readonly scatterMat: THREE.ShaderMaterial;
  private enabled: boolean = true;

  private readonly sunDir = new THREE.Vector3(22, 42, -18).normalize();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly _quat = new THREE.Quaternion();

  constructor(scene: THREE.Scene) {
    this.group.name = 'VolumetricLightingGroup';
    // Shared unit cylinder geometry scaled per beam (1 GPU vertex buffer total)
    this.sharedBeamGeo = new THREE.CylinderGeometry(0.5, 1.0, 1.0, 14, 1, true);

    // 1. Auto Gallery Showroom Sunbeams (angled onto the rotating hero NSX & glass bay)
    const dealerCluster = new THREE.Group();
    dealerCluster.name = 'VolumetricDealership';
    this.addBeam(dealerCluster, -5.0, 2.5, -56.9, 3.6, 8.8, 0xfff3c9, 0.135);
    this.addBeam(dealerCluster, -9.2, 2.5, -56.2, 2.6, 7.8, 0xe8f4ff, 0.095);
    this.addBeam(dealerCluster, -0.6, 2.5, -56.5, 2.6, 7.8, 0xfff1d6, 0.095);
    this.registerCluster(dealerCluster, -5.0, -57.0, 62);

    // 2. Main Street & Bakery Morning Shafts (visible right from initial city spawn)
    const cityCluster = new THREE.Group();
    cityCluster.name = 'VolumetricCityCore';
    this.addBeam(cityCluster, 0.0, 4.2, -2.2, 3.4, 11.5, 0xfff2cc, 0.088);
    this.addBeam(cityCluster, 15.5, 5.2, -6.5, 4.2, 13.5, 0xfff5d8, 0.072);
    this.addBeam(cityCluster, -10.8, 4.6, -13.5, 3.5, 12.0, 0xfff3d1, 0.068);
    this.registerCluster(cityCluster, 2.0, -6.5, 68);

    // 3. Silverpine Camping Area & Pond Morning Shafts
    const campCluster = new THREE.Group();
    campCluster.name = 'VolumetricCamping';
    this.addBeam(campCluster, 8.5, 5.6, 75.5, 5.2, 16.0, 0xfff6d4, 0.095);
    this.addBeam(campCluster, 18.8, 5.8, 74.2, 4.4, 15.5, 0xffeed0, 0.082);
    this.addBeam(campCluster, 22.5, 6.0, 70.5, 3.8, 14.5, 0xfff4d6, 0.070);
    this.registerCluster(campCluster, 14.0, 74.0, 105);

    // 4. Canyon Bridge & Silverpine River Valley Shafts
    const valleyCluster = new THREE.Group();
    valleyCluster.name = 'VolumetricCanyon';
    this.addBeam(valleyCluster, 70.5, 6.2, 24.4, 6.4, 18.0, 0xfff7dc, 0.088);
    this.addBeam(valleyCluster, 28.0, 5.2, 55.5, 5.2, 15.5, 0xeef7ff, 0.068);
    this.registerCluster(valleyCluster, 52.0, 38.0, 118);

    // 5. Camera-relative single-draw-call atmospheric Mie forward-scatter shell
    this.scatterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      uniforms: {
        uSunDir: { value: this.sunDir.clone() },
        uColor: { value: new THREE.Color(0xfff1cc) },
        uIntensity: { value: 0.22 }
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float s = max(dot(d, normalize(uSunDir)), 0.0);
          float horizonBand = smoothstep(-0.08, 0.08, d.y) * smoothstep(0.95, 0.05, d.y);
          float wide = pow(s, 3.8) * 0.45;
          float tight = pow(s, 14.0) * 0.90;
          float glow = (wide + tight) * mix(0.35, 1.0, horizonBand) * uIntensity;
          gl_FragColor = vec4(uColor * glow, glow);
        }
      `
    });
    const scatterGeo = new THREE.SphereGeometry(280, 16, 12);
    this.scatterMesh = new THREE.Mesh(scatterGeo, this.scatterMat);
    this.scatterMesh.name = 'VolumetricSunScatter';
    this.scatterMesh.frustumCulled = false;
    this.scatterMesh.renderOrder = 3;
    this.scatterMesh.userData.ignoreAO = true;
    this.group.add(this.scatterMesh);

    scene.add(this.group);
  }

  private registerCluster(cluster: THREE.Group, cx: number, cz: number, maxDist: number): void {
    this.group.add(cluster);
    this.clusters.push({
      group: cluster,
      cx,
      cz,
      maxDistSq: maxDist * maxDist
    });
  }

  private addBeam(
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    botR: number,
    height: number,
    colorHex: number,
    intensity: number
  ): void {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uTime: this.timeUniform,
        uColor: { value: new THREE.Color(colorHex) },
        uIntensity: { value: intensity }
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vWorldPos;

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          // Smooth Fresnel edge fade so cone silhouette never looks hard-edged
          float edgeFade = pow(abs(dot(normalize(vNormalW), V)), 2.2);

          // Distance attenuation so walking straight through a shaft feels gentle
          float camDist = length(cameraPosition - vWorldPos);
          float nearFade = smoothstep(1.4, 5.2, camDist);

          // Vertical gradient: bright core softly tapering into sky & ground
          float vertFade = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.56, vUv.y);

          // Subtle drifting crepuscular rays / dust streaks
          float streak = 0.72 + 0.28 * sin(vUv.x * 18.84 + uTime * 0.42) * cos(vUv.y * 8.0 - uTime * 0.28);

          float alpha = uIntensity * edgeFade * vertFade * nearFade * streak;
          gl_FragColor = vec4(uColor * alpha, alpha);
        }
      `
    });

    const beam = new THREE.Mesh(this.sharedBeamGeo, mat);
    const anchor = new THREE.Vector3(x, y, z);
    beam.position.copy(anchor);
    beam.scale.set(botR, height, botR);
    beam.quaternion.setFromUnitVectors(this.upAxis, this.sunDir);
    beam.userData.ignoreAO = true;
    beam.renderOrder = 4;
    parent.add(beam);

    this.beams.push({ mesh: beam, mat, baseIntensity: intensity, anchor, height });
  }

  /**
   * Aligns every volumetric sunbeam and atmospheric Mie glow with the active HDRI sun & mood.
   */
  public setSunConfig(sunPosition: THREE.Vector3, sunColorHex: number, preset: HDRIPreset): void {
    this.sunDir.copy(sunPosition).normalize();
    this._quat.setFromUnitVectors(this.upAxis, this.sunDir);

    const moodMult = preset === 'golden' ? 1.85 : (preset === 'overcast' ? 0.32 : 1.0);
    const sunCol = new THREE.Color(sunColorHex);
    const white = new THREE.Color(0xffffff);
    const beamTint = sunCol.clone().lerp(white, preset === 'golden' ? 0.16 : 0.40);

    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      b.mesh.quaternion.copy(this._quat);
      b.mat.uniforms.uColor.value.copy(beamTint);
      b.mat.uniforms.uIntensity.value = b.baseIntensity * moodMult;
    }

    this.scatterMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.scatterMat.uniforms.uColor.value.copy(beamTint);
    this.scatterMat.uniforms.uIntensity.value =
      preset === 'golden' ? 0.34 : (preset === 'overcast' ? 0.08 : 0.20);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  public update(elapsedSeconds: number, focusPos: THREE.Vector3, cameraPos?: THREE.Vector3): void {
    if (!this.enabled) return;
    this.timeUniform.value = elapsedSeconds;
    if (cameraPos) {
      this.scatterMesh.position.copy(cameraPos);
    } else {
      this.scatterMesh.position.copy(focusPos);
    }
    for (let i = 0; i < this.clusters.length; i++) {
      const c = this.clusters[i];
      const dx = focusPos.x - c.cx;
      const dz = focusPos.z - c.cz;
      c.group.visible = (dx * dx + dz * dz) <= c.maxDistSq;
    }
  }

  public dispose(): void {
    this.sharedBeamGeo.dispose();
    for (let i = 0; i < this.beams.length; i++) {
      this.beams[i].mat.dispose();
    }
    this.beams.length = 0;
    this.scatterMesh.geometry.dispose();
    this.scatterMat.dispose();
  }
}

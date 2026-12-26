import * as THREE from 'three';

interface BeamCluster {
  group: THREE.Group;
  cx: number;
  cz: number;
  maxDistSq: number;
}

/**
 * LAYER 2: VOLUMETRIC LIGHT SHAFTS ("GOD RAYS")
 * Places feathered, view-angle Fresnel-faded additive sunbeams aligned with the
 * scene's key sun vector (24, 44, -18) across hero landmarks:
 *  - Auto Gallery Glass Dealership (angled shafts onto the rotating hero NSX)
 *  - Silverpine Camping Area & Pond (morning shafts through the pine clearing)
 *  - Canyon Bridge & Silverpine River Gorge (valley light shafts)
 *  - Bakery Porch warm storefront glow shaft
 *
 * Performance:
 *  - Zero full-screen blur or post-processing pass cost (keeps viewport razor sharp!)
 *  - Proximity-streamed per cluster so off-area shafts cost 0 draw calls
 *  - Tagged `userData.ignoreAO = true` so SmartGTAOPass skips them cleanly
 */
export class VolumetricLighting {
  public readonly group: THREE.Group = new THREE.Group();
  private readonly clusters: BeamCluster[] = [];
  private readonly timeUniform = { value: 0 };
  private enabled: boolean = true;

  private readonly sunDir = new THREE.Vector3(24, 44, -18).normalize();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene) {
    this.group.name = 'VolumetricLightingGroup';

    // 1. Auto Gallery Showroom Sunbeams (cool-gold shafts slanting onto the hero rotating NSX & glass bay)
    const dealerCluster = new THREE.Group();
    dealerCluster.name = 'VolumetricDealership';
    this.addBeam(dealerCluster, -5.0, 2.4, -56.9, 1.4, 3.6, 8.2, 0xfff3c9, 0.085);
    this.addBeam(dealerCluster, -9.2, 2.5, -56.2, 0.9, 2.5, 7.6, 0xe8f4ff, 0.062);
    this.addBeam(dealerCluster, -0.6, 2.5, -56.5, 0.9, 2.5, 7.6, 0xfff1d6, 0.062);
    this.registerCluster(dealerCluster, -5.0, -57.0, 62);

    // 2. Silverpine Camping Area & Pond Morning Shafts
    const campCluster = new THREE.Group();
    campCluster.name = 'VolumetricCamping';
    this.addBeam(campCluster, 8.5, 5.2, 75.5, 1.6, 5.4, 15.5, 0xfff6d4, 0.075);
    this.addBeam(campCluster, 18.8, 5.5, 74.2, 1.2, 4.4, 15.0, 0xffeed0, 0.065);
    this.addBeam(campCluster, 22.5, 5.8, 70.5, 1.1, 3.8, 14.5, 0xfff4d6, 0.055);
    this.registerCluster(campCluster, 14.0, 74.0, 105);

    // 3. Canyon Bridge & Silverpine River Valley Shafts
    const valleyCluster = new THREE.Group();
    valleyCluster.name = 'VolumetricCanyon';
    this.addBeam(valleyCluster, 70.5, 5.8, 24.4, 2.0, 6.2, 17.5, 0xfff7dc, 0.068);
    this.addBeam(valleyCluster, 28.0, 5.0, 55.5, 1.8, 5.2, 15.0, 0xeef7ff, 0.052);
    this.registerCluster(valleyCluster, 52.0, 38.0, 118);

    // 4. Bakery Porch Warm Morning Sunbeam
    const bakeryCluster = new THREE.Group();
    bakeryCluster.name = 'VolumetricBakery';
    this.addBeam(bakeryCluster, 0.0, 3.6, -1.6, 1.1, 3.0, 9.5, 0xfff2cc, 0.060);
    this.registerCluster(bakeryCluster, 0.0, 1.0, 48);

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
    topR: number,
    botR: number,
    height: number,
    colorHex: number,
    intensity: number
  ): void {
    const geo = new THREE.CylinderGeometry(topR, botR, height, 18, 1, true);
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
          // Soft Fresnel edge fade so beam silhouette disappears completely at glancing angles
          float edgeFade = pow(abs(dot(normalize(vNormalW), V)), 2.4);

          // Vertical fade: bright core gently fading to zero at both top & ground ends
          float vertFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.62, vUv.y);

          // Subtle slow-moving atmospheric dust-mote streaks inside shaft
          float streak = 0.78 + 0.22 * sin(vUv.x * 18.84 + uTime * 0.45) * cos(vUv.y * 10.0 - uTime * 0.35);

          float alpha = uIntensity * edgeFade * vertFade * streak;
          gl_FragColor = vec4(uColor * alpha, alpha);
        }
      `
    });

    const beam = new THREE.Mesh(geo, mat);
    beam.position.set(x, y, z);
    beam.quaternion.setFromUnitVectors(this.upAxis, this.sunDir);
    beam.userData.ignoreAO = true;
    beam.renderOrder = 4;
    parent.add(beam);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  public update(elapsedSeconds: number, focusPos: THREE.Vector3): void {
    if (!this.enabled) return;
    this.timeUniform.value = elapsedSeconds;
    for (let i = 0; i < this.clusters.length; i++) {
      const c = this.clusters[i];
      const dx = focusPos.x - c.cx;
      const dz = focusPos.z - c.cz;
      c.group.visible = (dx * dx + dz * dz) <= c.maxDistSq;
    }
  }
}

import * as THREE from 'three';
import type { TownEnvironment } from '../TownEnvironment';
import type { MountainOffroad } from '../MountainOffroad';
import type { RailNetwork } from './RailNetwork';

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

/**
 * Builds a multi-blade curved meadow grass clump BufferGeometry (zero flat billboards).
 * Each blade tapers smoothly to a point and archives softly outward for realistic silhouette & lighting.
 */
function createMeadowGrassClumpGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const bladeCount = 7;
  const baseCol = new THREE.Color(0x365b21);
  const midCol = new THREE.Color(0x5f8f2e);
  const tipCol = new THREE.Color(0xa6c449);

  let vOffset = 0;
  for (let b = 0; b < bladeCount; b++) {
    const angle = (b / bladeCount) * Math.PI * 2 + (hash2(b, 3.1) - 0.5) * 0.45;
    const rad = 0.03 + hash2(b, 7.7) * 0.14;
    const h = 0.34 + hash2(b, 11.3) * 0.24;
    const wBase = 0.042;
    const bend = 0.10 + hash2(b, 19.7) * 0.14;

    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const px = -dz;
    const pz = dx;
    const bx = dx * rad;
    const bz = dz * rad;

    // 3 vertical tiers per blade: base -> mid -> pointed tip
    const pts: Array<[number, number, number, number, THREE.Color]> = [
      [bx - px * wBase, 0.0, bz - pz * wBase, 0.0, baseCol],
      [bx + px * wBase, 0.0, bz + pz * wBase, 0.0, baseCol],
      [bx + dx * bend * 0.38 - px * wBase * 0.65, h * 0.52, bz + dz * bend * 0.38 - pz * wBase * 0.65, 0.52, midCol],
      [bx + dx * bend * 0.38 + px * wBase * 0.65, h * 0.52, bz + dz * bend * 0.38 + pz * wBase * 0.65, 0.52, midCol],
      [bx + dx * bend, h, bz + dz * bend, 1.0, tipCol]
    ];

    for (const [x, y, z, v, c] of pts) {
      positions.push(x, y, z);
      uvs.push(0.5, v);
      colors.push(c.r, c.g, c.b);
    }

    indices.push(
      vOffset, vOffset + 1, vOffset + 2,
      vOffset + 1, vOffset + 3, vOffset + 2,
      vOffset + 2, vOffset + 3, vOffset + 4
    );
    vOffset += 5;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a low clustered wildflower sprig (3 slender stems + cupped blossom heads).
 */
function createWildflowerClusterGeo(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const stems = [
    { ox: -0.09, oz: 0.06, h: 0.36, r: 0.075 },
    { ox: 0.08, oz: -0.05, h: 0.42, r: 0.085 },
    { ox: 0.01, oz: 0.09, h: 0.31, r: 0.065 }
  ];

  for (const s of stems) {
    // 5-petal cupped star blossom facing upward
    const centerIdx = vOff;
    positions.push(s.ox, s.h - 0.012, s.oz);
    uvs.push(0.5, 1.0);
    vOff++;

    const petals = 6;
    for (let p = 0; p < petals; p++) {
      const a = (p / petals) * Math.PI * 2;
      const a2 = ((p + 0.5) / petals) * Math.PI * 2;
      positions.push(s.ox + Math.cos(a) * s.r, s.h + 0.012, s.oz + Math.sin(a) * s.r);
      uvs.push(0.5, 1.0);
      positions.push(s.ox + Math.cos(a2) * s.r * 0.48, s.h + 0.002, s.oz + Math.sin(a2) * s.r * 0.48);
      uvs.push(0.5, 1.0);
      vOff += 2;
    }

    for (let p = 0; p < petals; p++) {
      const cur = centerIdx + 1 + p * 2;
      const nxt = centerIdx + 1 + ((p + 1) % petals) * 2;
      indices.push(centerIdx, cur, cur + 1, centerIdx, cur + 1, nxt);
    }

    // Tiny vertical stem quad supporting the blossom
    const sb = vOff;
    positions.push(
      s.ox - 0.012, 0, s.oz,
      s.ox + 0.012, 0, s.oz,
      s.ox - 0.008, s.h - 0.01, s.oz,
      s.ox + 0.008, s.h - 0.01, s.oz
    );
    uvs.push(0.5, 0, 0.5, 0, 0.5, 0.9, 0.5, 0.9);
    indices.push(sb, sb + 1, sb + 2, sb + 1, sb + 3, sb + 2);
    vOff += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a multi-lobe organic shrub / bush cluster geometry (merges 3 squashed icosahedrons).
 */
function createShrubClusterGeo(): THREE.BufferGeometry {
  const lobes = [
    { x: 0, y: 0.30, z: 0, rx: 0.44, ry: 0.34, rz: 0.42 },
    { x: -0.26, y: 0.22, z: 0.14, rx: 0.32, ry: 0.25, rz: 0.30 },
    { x: 0.24, y: 0.21, z: -0.12, rx: 0.30, ry: 0.24, rz: 0.31 }
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  for (const l of lobes) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i);
      const ly = p.getY(i);
      const lz = p.getZ(i);
      // Subtle organic leaf-cluster lumpiness
      const bump = 0.88 + 0.22 * Math.sin(lx * 3.7 + lz * 4.1) * Math.cos(ly * 3.2);
      positions.push(l.x + lx * l.rx * bump, Math.max(0, l.y + ly * l.ry * bump), l.z + lz * l.rz * bump);
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) indices.push(g.index.getX(i) + vOff);
    } else {
      for (let i = 0; i < p.count; i++) indices.push(i + vOff);
    }
    vOff += p.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setIndex(indices);
  out.computeVertexNormals();
  return out;
}

interface ExcludeRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * SPATIALLY-CHUNKED GPU-INSTANCED FOLIAGE SCATTERING SYSTEM
 *
 * Deterministically scatters clumped wind-swaying wild meadow grass, colorful wildflower sprigs,
 * organic multi-lobe shrubs, and half-buried fieldstones across open meadows, greenway edges,
 * railway embankments, and foothills — while strictly excluding every road, sidewalk, building,
 * railway trackbed, station, level crossing, trail, and pond.
 *
 * All instances are bucketed into 2×2 spatial chunks with explicit bounding spheres so Three.js
 * frustum culling skips off-camera quadrants with minimal draw calls (~16 total!).
 */
export class FoliageScatter {
  public readonly group: THREE.Group = new THREE.Group();
  private readonly timeUniform = { value: 0 };
  public readonly counts = { grass: 0, flowers: 0, shrubs: 0, pebbles: 0, drawCalls: 0 };

  constructor(
    scene: THREE.Scene,
    town: TownEnvironment,
    mountain: MountainOffroad,
    railNetwork: RailNetwork
  ) {
    this.group.name = 'MeadowFoliageScatter';

    // 1. Gather exact building keep-out rects dynamically so nothing sprouts indoors
    const keepOuts: ExcludeRect[] = [
      { minX: -7.5, maxX: 7.5, minZ: -1.8, maxZ: 11.2 },      // Le Croissant Dore Bakery & porch
      { minX: -29.0, maxX: -15.5, minZ: -25.0, maxZ: -9.5 },  // Corner Bite Cafe patio & yard
      { minX: -20.0, maxX: 11.5, minZ: -64.5, maxZ: -47.0 },  // Auto Gallery Showroom & apron
      { minX: 15.0, maxX: 28.5, minZ: -24.5, maxZ: -11.0 },   // Apex Auto Garage & lot
      { minX: -20.5, maxX: -2.0, minZ: -27.5, maxZ: -9.0 },   // Hawthorne House & driveway
      { minX: 31.0, maxX: 41.5, minZ: -78.5, maxZ: -61.5 },   // South Bay Level Crossing
      { minX: 46.5, maxX: 65.0, minZ: 19.5, maxZ: 29.2 },     // Oakridge Rail Crossing & approach ramps
      { minX: 61.0, maxX: 80.5, minZ: 19.5, maxZ: 29.2 }      // Canyon Timber Bridge deck & abutments
    ];

    const addBounds = (b: { minX: number; maxX: number; minZ: number; maxZ: number } | undefined, pad = 2.0) => {
      if (!b) return;
      keepOuts.push({ minX: b.minX - pad, maxX: b.maxX + pad, minZ: b.minZ - pad, maxZ: b.maxZ + pad });
    };
    addBounds(town.garage?.bounds, 2.2);
    addBounds(town.dealership?.bounds, 2.5);
    if (town.cafe?.bounds) {
      const cb = town.cafe.bounds;
      keepOuts.push({ minX: cb.lotMinX - 1.8, maxX: cb.lotMaxX + 1.8, minZ: cb.lotMinZ - 1.8, maxZ: cb.lotMaxZ + 1.8 });
    }
    if (town.house?.bounds) {
      addBounds(town.house.bounds, 2.5);
      keepOuts.push({
        minX: town.house.bounds.garageMinX - 2.0,
        maxX: town.house.bounds.garageMaxX + 2.0,
        minZ: town.house.bounds.garageMinZ - 2.0,
        maxZ: town.house.bounds.garageMaxZ + 2.0
      });
    }

    // Pre-extract rail track sample XZ positions for fast trackbed exclusion (3.6 m half-width)
    const railSamples = railNetwork.getTrackSamples();
    const isNearRail = (x: number, z: number, minClearSq: number): boolean => {
      for (let i = 0; i < railSamples.length; i += 2) {
        const p = railSamples[i].pos;
        const dx = x - p.x;
        const dz = z - p.z;
        if (dx * dx + dz * dz < minClearSq) return true;
      }
      return false;
    };

    const isBlocked = (x: number, z: number, padRail = 3.5): boolean => {
      for (let i = 0; i < keepOuts.length; i++) {
        const r = keepOuts[i];
        if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return true;
      }
      if (town.getGroundHeight(x, z) !== null) return true;
      if (railNetwork.getStationSurfaceHeight(x, z) !== null) return true;
      if (railNetwork.getLevelCrossingSurfaceHeight(x, z) !== null) return true;
      if (isNearRail(x, z, padRail * padRail)) return true;
      if (mountain.isOffroadSurface(x, z)) return true;
      return false;
    };

    // Deterministic RNG
    let seed = 42071;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    const grassMats: THREE.Matrix4[][] = [[], [], [], []];
    const grassCols: THREE.Color[][] = [[], [], [], []];
    const flowerMats: THREE.Matrix4[][] = [[], [], [], []];
    const flowerCols: THREE.Color[][] = [[], [], [], []];
    const shrubMats: THREE.Matrix4[][] = [[], [], [], []];
    const shrubCols: THREE.Color[][] = [[], [], [], []];
    const pebbleMats: THREE.Matrix4[][] = [[], [], [], []];

    const flowerPalette = [0xfef9c3, 0xffffff, 0xc4b5fd, 0x93c5fd, 0xfde68a, 0xfbcfe8];
    const shrubPalette = [0x2f6b32, 0x3b7d39, 0x4b8735, 0x2a5c38, 0x56802d];

    const getQuad = (x: number, z: number) => (x >= 0 ? 1 : 0) + (z >= 0 ? 2 : 0);

    // 2. Scatter Wild Meadow Grass Clumps & Wildflowers (natural noise-clumped patches!)
    const maxGrass = 2100;
    const maxFlowers = 460;
    for (let attempt = 0; attempt < 24000 && this.counts.grass < maxGrass; attempt++) {
      const x = -132 + rnd() * 246;
      const z = -90 + rnd() * 194;

      // Clumped growth probability driven by smooth value noise
      const clump = noise2D(x * 0.085 + 3.4, z * 0.085 - 5.1);
      if (clump < 0.36 && rnd() > 0.25) continue;
      if (isBlocked(x, z, 3.2)) continue;

      const rawY = mountain.getGroundHeight(x, z);
      if (rawY < -0.35) continue; // Keep out of submerged pond/creek beds (flat city meadow sits at -0.16 -> 0.0)
      const y = Math.max(0.0, rawY);

      // Skip steep rock cliffs
      const yX = Math.max(0.0, mountain.getGroundHeight(x + 0.6, z));
      const yZ = Math.max(0.0, mountain.getGroundHeight(x, z + 0.6));
      if (Math.hypot(yX - y, yZ - y) / 0.6 > 0.52) continue;

      const q = getQuad(x, z);
      const sc = 0.72 + rnd() * 0.78 + clump * 0.32;
      dummy.position.set(x, y - 0.02, z);
      dummy.rotation.set((rnd() - 0.5) * 0.08, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.08);
      dummy.scale.set(sc, sc * (0.78 + rnd() * 0.42), sc);
      dummy.updateMatrix();
      grassMats[q].push(dummy.matrix.clone());

      // Rich natural color variation: deep clover -> sunlit meadow -> golden tips
      tmpCol.setHSL(0.24 + (rnd() - 0.5) * 0.07, 0.42 + rnd() * 0.16, 0.72 + (clump - 0.5) * 0.24);
      grassCols[q].push(tmpCol.clone());
      this.counts.grass++;

      // Sprout wildflower sprigs inside the lushest meadow patches (re-check bounds so zero hit roads!)
      if (clump > 0.52 && this.counts.flowers < maxFlowers && rnd() < 0.30) {
        const fx = x + (rnd() - 0.5) * 0.42;
        const fz = z + (rnd() - 0.5) * 0.42;
        if (!isBlocked(fx, fz, 3.2)) {
          dummy.position.set(fx, y - 0.01, fz);
          dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
          const fsc = 0.85 + rnd() * 0.55;
          dummy.scale.setScalar(fsc);
          dummy.updateMatrix();
          flowerMats[q].push(dummy.matrix.clone());
          tmpCol.setHex(flowerPalette[Math.floor(rnd() * flowerPalette.length)]);
          flowerCols[q].push(tmpCol.clone());
          this.counts.flowers++;
        }
      }
    }

    // 3. Scatter Organic Multi-Lobe Shrubs & Bushes (clear of road visibility & rail tracks)
    const maxShrubs = 260;
    for (let attempt = 0; attempt < 9000 && this.counts.shrubs < maxShrubs; attempt++) {
      const x = -130 + rnd() * 244;
      const z = -88 + rnd() * 190;
      const patch = noise2D(x * 0.055 - 8.2, z * 0.055 + 4.9);
      if (patch < 0.48) continue;
      if (isBlocked(x, z, 4.4)) continue;

      const rawY = mountain.getGroundHeight(x, z);
      if (rawY < -0.30) continue;
      const y = Math.max(0.0, rawY);
      const yX = Math.max(0.0, mountain.getGroundHeight(x + 0.8, z));
      const yZ = Math.max(0.0, mountain.getGroundHeight(x, z + 0.8));
      if (Math.hypot(yX - y, yZ - y) / 0.8 > 0.48) continue;

      const q = getQuad(x, z);
      const sc = 0.72 + rnd() * 0.85;
      dummy.position.set(x, y - 0.04, z);
      dummy.rotation.set(0, rnd() * Math.PI * 2, 0);
      dummy.scale.set(sc * (0.9 + rnd() * 0.28), sc * (0.78 + rnd() * 0.36), sc * (0.9 + rnd() * 0.28));
      dummy.updateMatrix();
      shrubMats[q].push(dummy.matrix.clone());
      tmpCol.setHex(shrubPalette[Math.floor(rnd() * shrubPalette.length)]);
      shrubCols[q].push(tmpCol.clone());
      this.counts.shrubs++;
    }

    // 4. Scatter Half-Buried Granite Fieldstones & Verge Pebbles
    const maxPebbles = 300;
    for (let attempt = 0; attempt < 6000 && this.counts.pebbles < maxPebbles; attempt++) {
      const x = -130 + rnd() * 244;
      const z = -88 + rnd() * 190;
      if (isBlocked(x, z, 2.7)) continue;
      const rawY = mountain.getGroundHeight(x, z);
      if (rawY < -0.35) continue;
      const y = Math.max(0.0, rawY);

      const q = getQuad(x, z);
      const sc = 0.55 + rnd() * 0.85;
      dummy.position.set(x, y - 0.03 * sc, z);
      dummy.rotation.set(rnd() * 0.4, rnd() * Math.PI * 2, rnd() * 0.4);
      dummy.scale.set(sc * (0.9 + rnd() * 0.5), sc * 0.48, sc * (0.9 + rnd() * 0.4));
      dummy.updateMatrix();
      pebbleMats[q].push(dummy.matrix.clone());
      this.counts.pebbles++;
    }

    // 5. Build GPU-Instanced Meshes with Wind-Sway Vertex Shader (4 spatial chunks per species)
    const grassGeo = createMeadowGrassClumpGeo();
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide
    });
    this.attachWindShader(grassMat, 0.14);

    const flowerGeo = createWildflowerClusterGeo();
    const flowerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide
    });
    this.attachWindShader(flowerMat, 0.11);

    const shrubGeo = createShrubClusterGeo();
    const shrubMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.90,
      metalness: 0.0
    });

    const pebbleGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const pebbleMat = new THREE.MeshStandardMaterial({
      color: 0x7c8085,
      roughness: 0.94,
      metalness: 0.04
    });

    const addChunked = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      mats: THREE.Matrix4[][],
      cols: THREE.Color[][] | null,
      namePrefix: string,
      castShadow: boolean
    ) => {
      for (let q = 0; q < 4; q++) {
        const list = mats[q];
        if (list.length === 0) continue;
        const inst = new THREE.InstancedMesh(geo, mat, list.length);
        inst.name = `${namePrefix}_q${q}`;
        inst.castShadow = castShadow;
        inst.receiveShadow = true;
        for (let i = 0; i < list.length; i++) {
          inst.setMatrixAt(i, list[i]);
          if (cols) inst.setColorAt(i, cols[q][i]);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingBox();
        inst.computeBoundingSphere();
        this.group.add(inst);
        this.counts.drawCalls++;
      }
    };

    addChunked(grassGeo, grassMat, grassMats, grassCols, 'MeadowGrass', false);
    addChunked(flowerGeo, flowerMat, flowerMats, flowerCols, 'MeadowFlowers', false);
    addChunked(shrubGeo, shrubMat, shrubMats, shrubCols, 'MeadowShrubs', false);
    addChunked(pebbleGeo, pebbleMat, pebbleMats, null, 'MeadowPebbles', false);

    scene.add(this.group);
  }

  private attachWindShader(mat: THREE.MeshStandardMaterial, strength: number): void {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.timeUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWindTime;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float hWeight = clamp(uv.y, 0.0, 1.0);
           vec4 wRef = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float gust = sin(uWindTime * 1.9 + wRef.x * 0.22 + wRef.z * 0.17)
                      + 0.45 * sin(uWindTime * 3.3 - wRef.z * 0.31);
           transformed.x += gust * ${strength.toFixed(3)} * hWeight * hWeight;
           transformed.z += gust * ${(strength * 0.52).toFixed(3)} * hWeight * hWeight;`
        );
    };
  }

  public update(elapsedSeconds: number): void {
    this.timeUniform.value = elapsedSeconds;
  }
}

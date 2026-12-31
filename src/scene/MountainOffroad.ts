import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { BoundingBox2D } from './PlayerCharacter';
import { Textures } from './Textures';
import { CampingArea, FootbridgeConfig, PondConfig } from './CampingArea';
import { isPointNearRailOrStation, type RailNetwork } from './world/RailNetwork';

export const WORLD_BOUNDS = {
  minX: -152,
  maxX: 248,
  minZ: -130,
  maxZ: 152
};

interface TrailPoint {
  x: number;
  y: number;
  z: number;
  halfWidth: number;
  shoulderWidth: number;
  isAsphalt?: boolean;
}

interface SampledTrailSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  ay: number;
  by: number;
  lenSq: number;
  halfWidth: number;
  shoulderWidth: number;
  isAsphalt: boolean;
}

/**
 * Deterministic 2D hash & gradient-free value noise utilities for procedural topography & foliage.
 */
function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, octaves: number = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    val += amp * (noise2D(x * freq, z * freq) * 2 - 1);
    const nx = x * 0.8 - z * 0.6;
    const nz = x * 0.6 + z * 0.8;
    x = nx;
    z = nz;
    freq *= 2.04;
    amp *= 0.5;
  }
  return val;
}

function ridgedMultifractal(x: number, z: number, octaves: number = 5): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < octaves; i++) {
    let n = 1.0 - Math.abs(noise2D(x * freq, z * freq) * 2 - 1);
    n = n * n * weight;
    weight = Math.max(0.15, Math.min(1.0, n * 1.6));
    sum += n * amp;
    const nx = x * 0.8 - z * 0.6;
    const nz = x * 0.6 + z * 0.8;
    x = nx + 11.3;
    z = nz + 7.7;
    freq *= 2.08;
    amp *= 0.5;
  }
  return sum;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * LAYER 2: PINECREST RIDGE & BOULDER CREEK OFFROAD RESERVE
 *
 * Realistic sculpted mountain range, cliff escarpments, winding canyon creek,
 * timber-and-steel canyon bridge, drivable switchback pass up to Eagle's Crest Overlook,
 * rugged 4x4 Boulder Creek loop, and instanced organic alpine conifers, boulders & grass.
 */
export class MountainOffroad {
  private readonly scene: THREE.Scene;
  public readonly colliders: BoundingBox2D[] = [];

  // Terrain grid configuration (covers expanded city, wide Westside rail loop & mountain massif with zero void edge)
  private readonly gridMinX = -164;
  private readonly gridMaxX = 254;
  private readonly gridMinZ = -144;
  private readonly gridMaxZ = 164;
  private readonly cellSize = 1.9;
  private readonly cols: number;
  private readonly rows: number;
  private readonly heightGrid: Float32Array;
  private readonly trailGrid: Float32Array;

  private readonly mainTrailSegments: SampledTrailSegment[] = [];
  private readonly offroadLoopSegments: SampledTrailSegment[] = [];
  private readonly creekPoints: THREE.Vector3[] = [];
  private readonly silverpineRiverPoints: THREE.Vector3[] = [];

  private waterMaterial: THREE.ShaderMaterial | null = null;
  private waterMesh: THREE.Mesh | null = null;
  private riverWaterMaterial: THREE.ShaderMaterial | null = null;
  private riverWaterMesh: THREE.Mesh | null = null;
  private pondWaterMaterial: THREE.ShaderMaterial | null = null;
  private pondWaterMesh: THREE.Mesh | null = null;
  private pondReflector: Reflector | null = null;
  public planarReflectionsEnabled: boolean = true;
  public campingArea: CampingArea | null = null;
  private terrainUniformTime = { value: 0 };
  private grassUniformTime = { value: 0 };
  private grassMeshes: THREE.InstancedMesh[] = [];
  private mountainPropsGroup: THREE.Group = new THREE.Group();
  private shadowFloraMeshes: THREE.InstancedMesh[] = [];
  private terrainChunks: Array<{ mesh: THREE.Mesh; cx: number; cz: number }> = [];
  private anemometerRotor: THREE.Group | null = null;

  // Bridge bounds (span over the carved canyon creek at x = 64.1..79.2, z = 24.3, flush with Oakridge crossing east ramp)
  private readonly bridge = {
    minX: 64.1,
    maxX: 79.2,
    minZ: 20.6,
    maxZ: 28.0,
    deckY: 1.85
  };

  // Arched footbridge spanning Silverpine River (links North Ridge Pkwy directly to the camping area)
  private readonly footbridge: FootbridgeConfig = {
    minX: 11.4,
    maxX: 16.6,
    minZ: 50.2,
    maxZ: 62.6,
    baseY: 0.42,
    archHeight: 0.92
  };

  // Pinecrest Pond & lakeside camping terrace bounds (north of Silverpine River)
  private readonly pond: PondConfig = {
    x: 6.5,
    z: 76.5,
    rx: 7.4,
    rz: 5.4,
    waterY: 0.55
  };
  private readonly campCenter = {
    x: 15.8,
    z: 75.5,
    terraceY: 0.88
  };

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.cols = Math.floor((this.gridMaxX - this.gridMinX) / this.cellSize) + 1;
    this.rows = Math.floor((this.gridMaxZ - this.gridMinZ) / this.cellSize) + 1;
    this.heightGrid = new Float32Array(this.cols * this.rows);
    this.trailGrid = new Float32Array(this.cols * this.rows);

    this.initSplines();
    this.scene.add(this.mountainPropsGroup);
    this.buildTerrain();
    this.buildCanyonBridge();
    this.buildCreekWater();
    this.buildSilverpineRiverAndPondWater();
    this.buildTrailheadAndOverlook();
    this.buildGuardrails();
    this.populateBouldersAndTrees();
    this.campingArea = new CampingArea(
      this.scene,
      (x, z, curY) => this.getGroundHeight(x, z, curY),
      this.footbridge,
      this.pond,
      this.silverpineRiverPoints
    );
    this.colliders.push(...this.campingArea.colliders);
  }

  private initSplines(): void {
    // 1. Main Drivable Switchback Pass: City East (Oakridge Blvd) -> Canyon Bridge -> Hairpin 1 -> Cliff Shelf -> Summit Overlook
    const mainControl: TrailPoint[] = [
      { x: 37.0, y: 0.03, z: 24.0, halfWidth: 3.1, shoulderWidth: 3.0, isAsphalt: true },
      { x: 46.0, y: 0.06, z: 24.2, halfWidth: 3.1, shoulderWidth: 3.2, isAsphalt: true },
      { x: 50.8, y: 0.68, z: 24.3, halfWidth: 3.3, shoulderWidth: 3.5, isAsphalt: false },
      { x: 55.0, y: 1.12, z: 24.3, halfWidth: 3.3, shoulderWidth: 3.5, isAsphalt: false },
      { x: 59.3, y: 1.18, z: 24.3, halfWidth: 3.4, shoulderWidth: 3.6 },
      { x: 64.1, y: 1.85, z: 24.3, halfWidth: 3.5, shoulderWidth: 3.6 }, // West Abutment meets bridge deck at exact 1.85m
      { x: 71.5, y: 1.85, z: 24.3, halfWidth: 3.5, shoulderWidth: 2.5 }, // Over Canyon Bridge
      { x: 79.2, y: 1.85, z: 24.3, halfWidth: 3.5, shoulderWidth: 3.6 }, // East Abutment meets bridge deck at exact 1.85m
      { x: 84.5, y: 2.25, z: 24.0, halfWidth: 3.3, shoulderWidth: 3.8 },
      { x: 92.0, y: 3.10, z: 22.0, halfWidth: 3.2, shoulderWidth: 4.2 },
      { x: 108.0, y: 5.00, z: 14.0, halfWidth: 3.2, shoulderWidth: 4.5 },
      { x: 122.0, y: 7.10, z: 1.0, halfWidth: 3.3, shoulderWidth: 4.6 },
      { x: 130.0, y: 9.00, z: -15.0, halfWidth: 3.4, shoulderWidth: 4.8 },
      { x: 121.0, y: 10.90, z: -27.5, halfWidth: 3.6, shoulderWidth: 5.0 }, // Hairpin 1 apex
      { x: 106.0, y: 12.70, z: -21.0, halfWidth: 3.3, shoulderWidth: 4.8 },
      { x: 98.0, y: 14.60, z: -5.0, halfWidth: 3.2, shoulderWidth: 4.8 },  // Scenic West Ridge Shelf
      { x: 104.0, y: 16.60, z: 13.0, halfWidth: 3.2, shoulderWidth: 4.8 },
      { x: 118.0, y: 18.60, z: 31.0, halfWidth: 3.2, shoulderWidth: 4.8 },
      { x: 136.0, y: 20.50, z: 47.0, halfWidth: 3.3, shoulderWidth: 5.0 },
      { x: 155.0, y: 22.10, z: 54.0, halfWidth: 3.5, shoulderWidth: 5.2 }, // Hairpin 2 apex
      { x: 171.0, y: 23.30, z: 43.0, halfWidth: 3.4, shoulderWidth: 5.2 },
      { x: 183.0, y: 24.40, z: 28.0, halfWidth: 3.5, shoulderWidth: 5.4 },
      { x: 192.0, y: 24.80, z: 14.0, halfWidth: 7.5, shoulderWidth: 6.5 }  // Eagle's Crest Overlook Plateau
    ];
    this.sampleTrailCurve(mainControl, 220, this.mainTrailSegments);

    // 2. Boulder Creek 4x4 Offroad Loop: branches South at (88, 2.7, 22) -> Creek Ford -> Moguls -> rejoins near (126, 10.2, -24)
    const offroadControl: TrailPoint[] = [
      { x: 88.0, y: 2.75, z: 22.0, halfWidth: 2.8, shoulderWidth: 3.6 },
      { x: 92.0, y: 1.85, z: 9.0, halfWidth: 2.8, shoulderWidth: 3.8 },
      { x: 89.0, y: 0.45, z: -4.5, halfWidth: 2.9, shoulderWidth: 4.0 },
      { x: 80.5, y: -0.45, z: -18.5, halfWidth: 3.1, shoulderWidth: 4.2 }, // Creek Ford crossing
      { x: 86.0, y: 0.85, z: -34.0, halfWidth: 2.9, shoulderWidth: 4.2 },
      { x: 104.0, y: 2.90, z: -47.0, halfWidth: 3.0, shoulderWidth: 4.5 }, // Mogul stretch
      { x: 126.0, y: 5.40, z: -51.0, halfWidth: 3.0, shoulderWidth: 4.5 },
      { x: 146.0, y: 8.10, z: -43.0, halfWidth: 2.9, shoulderWidth: 4.4 },
      { x: 141.0, y: 10.00, z: -31.0, halfWidth: 2.9, shoulderWidth: 4.2 },
      { x: 125.0, y: 10.75, z: -25.5, halfWidth: 3.0, shoulderWidth: 4.0 }
    ];
    this.sampleTrailCurve(offroadControl, 130, this.offroadLoopSegments);

    // 3. Mountain Creek Gorge Spline (flows from high spring down through ford & under Canyon Bridge)
    const creekControl = [
      new THREE.Vector3(166, 11.2, -58),
      new THREE.Vector3(136, 4.8, -42),
      new THREE.Vector3(106, 1.3, -30),
      new THREE.Vector3(80.5, -0.75, -18.5), // Shallow 4x4 ford crossing
      new THREE.Vector3(73.5, -1.65, 2.0),
      new THREE.Vector3(70.5, -2.15, 25.0),  // Directly beneath Canyon Bridge
      new THREE.Vector3(65.0, -2.35, 58.0),
      new THREE.Vector3(58.0, -2.50, 96.0),
      new THREE.Vector3(52.0, -2.65, 138.0)
    ];
    const creekCurve = new THREE.CatmullRomCurve3(creekControl, false, 'catmullrom', 0.5);
    const sampled = creekCurve.getPoints(160);
    this.creekPoints.push(...sampled);

    // 4. Silverpine River Spline (winds directly between the city ring road & offroad foothills, joining the creek)
    const riverControl = [
      new THREE.Vector3(-44.0, -0.80, 64.5),
      new THREE.Vector3(-24.0, -0.92, 60.5),
      new THREE.Vector3(-4.0, -1.04, 57.5),
      new THREE.Vector3(14.0, -1.16, 56.4), // Beneath Silverpine Arched Footbridge
      new THREE.Vector3(32.0, -1.30, 56.0),
      new THREE.Vector3(47.5, -1.46, 51.8),
      new THREE.Vector3(59.0, -1.68, 43.0),
      new THREE.Vector3(66.5, -1.94, 34.0),
      new THREE.Vector3(69.2, -2.12, 27.5) // Merges into Canyon Creek right below the bridge
    ];
    const riverCurve = new THREE.CatmullRomCurve3(riverControl, false, 'catmullrom', 0.5);
    this.silverpineRiverPoints.push(...riverCurve.getPoints(120));
  }

  private sampleTrailCurve(
    control: TrailPoint[],
    steps: number,
    outSegments: SampledTrailSegment[]
  ): void {
    const posCurve = new THREE.CatmullRomCurve3(
      control.map(p => new THREE.Vector3(p.x, p.y, p.z)),
      false,
      'catmullrom',
      0.45
    );

    const pts: TrailPoint[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const v = posCurve.getPoint(t);
      // Interpolate width/asphalt smoothly along control indices
      const fIdx = t * (control.length - 1);
      const idx0 = Math.min(control.length - 1, Math.floor(fIdx));
      const idx1 = Math.min(control.length - 1, idx0 + 1);
      const frac = fIdx - idx0;
      const c0 = control[idx0];
      const c1 = control[idx1];
      pts.push({
        x: v.x,
        y: v.y,
        z: v.z,
        halfWidth: c0.halfWidth + (c1.halfWidth - c0.halfWidth) * frac,
        shoulderWidth: c0.shoulderWidth + (c1.shoulderWidth - c0.shoulderWidth) * frac,
        isAsphalt: (c0.isAsphalt && frac < 0.75) || (c1.isAsphalt && frac >= 0.75)
      });
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      outSegments.push({
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        ay: a.y,
        by: b.y,
        lenSq: dx * dx + dz * dz,
        halfWidth: 0.5 * (a.halfWidth + b.halfWidth),
        shoulderWidth: 0.5 * (a.shoulderWidth + b.shoulderWidth),
        isAsphalt: Boolean(a.isAsphalt && b.isAsphalt)
      });
    }
  }

  private closestTrailSample(
    x: number,
    z: number,
    segments: SampledTrailSegment[]
  ): { dist: number; y: number; halfWidth: number; shoulderWidth: number; isAsphalt: boolean } {
    let minDistSq = Infinity;
    let bestY = 0;
    let bestHW = 3.0;
    let bestSW = 4.0;
    let bestAsphalt = false;

    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      const dx = s.bx - s.ax;
      const dz = s.bz - s.az;
      let t = ((x - s.ax) * dx + (z - s.az) * dz) / (s.lenSq || 1);
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = s.ax + t * dx;
      const pz = s.az + t * dz;
      const distSq = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (distSq < minDistSq) {
        minDistSq = distSq;
        bestY = s.ay + t * (s.by - s.ay);
        bestHW = s.halfWidth;
        bestSW = s.shoulderWidth;
        bestAsphalt = s.isAsphalt;
      }
    }

    return {
      dist: Math.sqrt(minDistSq),
      y: bestY,
      halfWidth: bestHW,
      shoulderWidth: bestSW,
      isAsphalt: bestAsphalt
    };
  }

  private closestCreekSample(x: number, z: number): { dist: number; bedY: number } {
    let minDistSq = Infinity;
    let bestY = 0;
    for (let i = 0; i < this.creekPoints.length; i++) {
      const p = this.creekPoints[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDistSq) {
        minDistSq = dSq;
        bestY = p.y;
      }
    }
    return { dist: Math.sqrt(minDistSq), bedY: bestY };
  }

  private closestRiverSample(x: number, z: number): { dist: number; bedY: number } {
    let minDistSq = Infinity;
    let bestY = -1.0;
    for (let i = 0; i < this.silverpineRiverPoints.length; i++) {
      const p = this.silverpineRiverPoints[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDistSq) {
        minDistSq = dSq;
        bestY = p.y;
      }
    }
    return { dist: Math.sqrt(minDistSq), bedY: bestY };
  }

  /**
   * Signed normalized distance to the organic kidney-shaped Pinecrest Pond (< 1.0 = inside basin).
   */
  private pondNormDist(x: number, z: number): number {
    const dx = (x - this.pond.x) / this.pond.rx;
    const dz = (z - this.pond.z) / this.pond.rz;
    const angle = Math.atan2(dz, dx);
    // Subtle organic kidney indentation on north/south edges
    const wobble = 1.0 + 0.11 * Math.sin(angle * 2.0 + 0.6) - 0.06 * Math.cos(angle * 3.0);
    return Math.hypot(dx, dz) / wobble;
  }

  /**
   * Returns true if (x, z) is inside the river, pond, or camping clearing footprint.
   */
  private isNearWaterOrCamp(x: number, z: number, extraPad: number = 0): boolean {
    if (this.closestRiverSample(x, z).dist < 6.4 + extraPad) return true;
    if (this.pondNormDist(x, z) < 1.32 + extraPad * 0.12) return true;
    const cdx = (x - this.campCenter.x) / (13.8 + extraPad);
    const cdz = (z - this.campCenter.z) / (10.5 + extraPad);
    if (cdx * cdx + cdz * cdz < 1.0) return true;
    if (
      x >= this.footbridge.minX - 2.0 - extraPad &&
      x <= this.footbridge.maxX + 2.0 + extraPad &&
      z >= this.footbridge.minZ - 2.0 - extraPad &&
      z <= this.footbridge.maxZ + 2.0 + extraPad
    ) {
      return true;
    }
    return false;
  }

  /**
   * Computes sculpted mountain elevation + carved creek canyon + graded switchback roads at (x, z).
   */
  private evaluateHeightAndMasks(x: number, z: number): {
    y: number;
    trailWeight: number;
    asphaltWeight: number;
    wetWeight: number;
  } {
    // 1. Expanded City Core Protection Mask: keep terrain flat beneath TownGroundMeadow
    //    across the city core, Westside road loop, Westside Central station, South Harbor station road & outer rail loop
    const insideCityBox = x > -140.0 && x < 54.0 && z > -92.0 && z < 48.5;
    const cityEdgeFade = smoothstep(51.5, 62.0, x) +
      smoothstep(46.0, 58.0, z) +
      smoothstep(-90.0, -106.0, z) +
      smoothstep(-138.0, -154.0, x);
    const mountainEnvelope = Math.min(1.0, cityEdgeFade);

    // 2. Macro Massif Profile: Foothills -> Main Ridge Spine -> Towering Backcountry Peaks
    const eastRamp = smoothstep(54.0, 125.0, x);
    const highMassif = smoothstep(115.0, 228.0, x);
    const northSpur = smoothstep(32.0, 125.0, z) * smoothstep(30.0, 95.0, x + 20);
    const southSpur = smoothstep(-28.0, -108.0, z) * smoothstep(30.0, 95.0, x + 20);

    // Domain warp for authentic curved geological ridges
    const warpX = fbm(x * 0.011, z * 0.011, 3) * 26.0;
    const warpZ = fbm(x * 0.011 + 41.7, z * 0.011 - 19.2, 3) * 26.0;

    const ridge = ridgedMultifractal((x + warpX) * 0.013, (z + warpZ) * 0.013, 5);
    const foothill = (fbm(x * 0.022 + 5.1, z * 0.022 - 3.4, 4) * 0.5 + 0.5);
    const micro = fbm(x * 0.075, z * 0.075, 2) * 0.45;

    let rawH =
      mountainEnvelope * (
        eastRamp * 5.5 +
        foothill * (4.0 + eastRamp * 8.5) +
        ridge * (6.0 * eastRamp + 38.0 * highMassif + 19.0 * northSpur + 17.0 * southSpur) +
        micro * (0.35 + eastRamp * 0.85)
      );

    // Keep immediate expanded city meadow, Auto Gallery dealership & southern/western rail corridor flat
    if (insideCityBox) {
      const distFromEdge = Math.min(54.0 - x, x - (-140.0), 48.5 - z, z - (-92.0));
      const sink = smoothstep(0.0, 4.5, Math.max(0, distFromEdge));
      rawH = rawH * (1 - sink) - 0.16 * sink;
    }
    if (x > -46.0 && x < 44.0 && z > -90.0 && z < -48.0) {
      rawH = -0.14;
    }

    // 3. Carve Mountain Creek Canyon Gorge
    const creek = this.closestCreekSample(x, z);
    let wetWeight = 0;
    if (creek.dist < 14.0) {
      const canyonT = 1.0 - smoothstep(1.8, 13.5, creek.dist);
      // Carve deep canyon beneath the bridge, gentler valley further south
      const channelDepth = creek.bedY - 0.2 + smoothstep(1.6, 5.2, creek.dist) * 1.1;
      rawH = rawH * (1 - canyonT * 0.92) + channelDepth * (canyonT * 0.92);
      wetWeight = 1.0 - smoothstep(1.2, 4.4, creek.dist);
    }

    // 3b. Flatten gentle lakeside clearing for the Silverpine Camping Area & Pond terrace
    const campDx = (x - this.campCenter.x) / 18.5;
    const campDz = (z - this.campCenter.z) / 13.5;
    const campEll = Math.hypot(campDx, campDz);
    if (campEll < 1.35) {
      const campBlend = 1.0 - smoothstep(0.68, 1.32, campEll);
      rawH = rawH * (1 - campBlend) + this.campCenter.terraceY * campBlend;
    }

    // 3c. Carve Silverpine River channel directly between the city outer ring road & offroad hills
    const river = this.closestRiverSample(x, z);
    if (river.dist < 11.5) {
      const bankT = 1.0 - smoothstep(3.2, 10.8, river.dist);
      const bankShelf = smoothstep(2.8, 7.2, river.dist);
      const riverTargetY = river.bedY + bankShelf * 1.35;
      rawH = rawH * (1 - bankT * 0.96) + riverTargetY * (bankT * 0.96);
      wetWeight = Math.max(wetWeight, 1.0 - smoothstep(2.8, 6.2, river.dist));
    }

    // 3d. Carve Pinecrest Pond basin cleanly inside the lakeside camping terrace
    const pondD = this.pondNormDist(x, z);
    if (pondD < 1.38) {
      const pondBlend = 1.0 - smoothstep(0.55, 1.32, pondD);
      const pondTargetY = -0.38 + smoothstep(0.25, 1.05, pondD) * 1.24;
      rawH = rawH * (1 - pondBlend) + pondTargetY * pondBlend;
      wetWeight = Math.max(wetWeight, 1.0 - smoothstep(0.82, 1.20, pondD));
    }

    // 4. Carve Drivable Trails (Main Switchback Pass + 4x4 Boulder Creek Loop)
    const main = this.closestTrailSample(x, z, this.mainTrailSegments);
    const loop = this.closestTrailSample(x, z, this.offroadLoopSegments);

    // Skip trail carving only across the open central gorge span (between stone abutments) so ramps meet bridge seamlessly!
    const onBridgeSpan = x > 66.0 && x < 76.5 && Math.abs(z - 24.3) < 7.2;

    let trailWeight = 0;
    let asphaltWeight = 0;

    if (!onBridgeSpan && main.dist < main.halfWidth + main.shoulderWidth) {
      const roadBlend = 1.0 - smoothstep(main.halfWidth * 0.72, main.halfWidth + main.shoulderWidth, main.dist);
      const surfaceMask = 1.0 - smoothstep(main.halfWidth * 0.65, main.halfWidth * 1.15, main.dist);
      rawH = rawH * (1 - roadBlend) + main.y * roadBlend;
      trailWeight = Math.max(trailWeight, surfaceMask);
      if (main.isAsphalt) {
        asphaltWeight = Math.max(asphaltWeight, surfaceMask);
      }
    }

    if (loop.dist < loop.halfWidth + loop.shoulderWidth) {
      const loopBlend = 1.0 - smoothstep(loop.halfWidth * 0.68, loop.halfWidth + loop.shoulderWidth, loop.dist);
      const loopSurface = 1.0 - smoothstep(loop.halfWidth * 0.60, loop.halfWidth * 1.12, loop.dist);
      let loopTargetY = loop.y;

      // Off-camber mogul undulations along the southern offroad stretch (z in [-52, -33], x in [92, 138])
      if (x > 92 && x < 138 && z < -33 && z > -53) {
        const mogulEnv = smoothstep(92, 100, x) * (1 - smoothstep(130, 138, x));
        loopTargetY += Math.sin(x * 0.72 + z * 0.55) * 0.20 * mogulEnv;
      }

      rawH = rawH * (1 - loopBlend) + loopTargetY * loopBlend;
      trailWeight = Math.max(trailWeight, loopSurface);
    }

    // Keep terrain cleanly below the bridge sub-deck so bank dirt never pokes through the timber planks
    if (
      x >= this.bridge.minX - 0.5 &&
      x <= this.bridge.maxX + 0.5 &&
      z >= this.bridge.minZ - 0.5 &&
      z <= this.bridge.maxZ + 0.5
    ) {
      rawH = Math.min(rawH, this.bridge.deckY - 0.30);
    }

    return { y: rawH, trailWeight, asphaltWeight, wetWeight };
  }

  private buildTerrain(): void {
    const vertexCount = this.cols * this.rows;
    const normalsArr = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 3);
    const terrainData = new Float32Array(vertexCount * 4); // trail, rock, wet, asphalt

    // First pass: evaluate heights & trail/wet masks across unified heightfield grid
    const asphaltArr = new Float32Array(vertexCount);
    const wetArr = new Float32Array(vertexCount);

    for (let iz = 0; iz < this.rows; iz++) {
      const z = this.gridMinZ + iz * this.cellSize;
      for (let ix = 0; ix < this.cols; ix++) {
        const x = this.gridMinX + ix * this.cellSize;
        const idx = iz * this.cols + ix;
        const sample = this.evaluateHeightAndMasks(x, z);

        this.heightGrid[idx] = sample.y;
        this.trailGrid[idx] = sample.trailWeight;
        asphaltArr[idx] = sample.asphaltWeight;
        wetArr[idx] = sample.wetWeight;
      }
    }

    // Second pass: compute seamless central-difference normals (guarantees zero seams between terrain chunks!)
    const twoCell = 2.0 * this.cellSize;
    for (let iz = 0; iz < this.rows; iz++) {
      const iz0 = Math.max(0, iz - 1);
      const iz1 = Math.min(this.rows - 1, iz + 1);
      for (let ix = 0; ix < this.cols; ix++) {
        const ix0 = Math.max(0, ix - 1);
        const ix1 = Math.min(this.cols - 1, ix + 1);
        const idx = iz * this.cols + ix;

        const dhdx = (this.heightGrid[iz * this.cols + ix1] - this.heightGrid[iz * this.cols + ix0]) / ((ix1 - ix0) * this.cellSize || twoCell);
        const dhdz = (this.heightGrid[iz1 * this.cols + ix] - this.heightGrid[iz0 * this.cols + ix]) / ((iz1 - iz0) * this.cellSize || twoCell);
        const invLen = 1.0 / Math.hypot(-dhdx, 1.0, -dhdz);
        normalsArr[idx * 3] = -dhdx * invLen;
        normalsArr[idx * 3 + 1] = invLen;
        normalsArr[idx * 3 + 2] = -dhdz * invLen;
      }
    }

    // Third pass: compute slope-based rock weights & biome vertex colors
    const cGrass = new THREE.Color(0x4b7424);
    const cAlpineMeadow = new THREE.Color(0x637e34);
    const cForestFloor = new THREE.Color(0x3a5622);
    const cGravelTrail = new THREE.Color(0x8e795e);
    const cRiverSand = new THREE.Color(0x9a8c6e);
    const cRiverBed = new THREE.Color(0x4b4a3e);
    const cAsphalt = new THREE.Color(0x374151);
    const cRockCliff = new THREE.Color(0x696d73);
    const cHighPeak = new THREE.Color(0x9ca3af);
    const cSnowDust = new THREE.Color(0xdbe4ee);
    const tmpCol = new THREE.Color();

    for (let iz = 0; iz < this.rows; iz++) {
      const z = this.gridMinZ + iz * this.cellSize;
      for (let ix = 0; ix < this.cols; ix++) {
        const x = this.gridMinX + ix * this.cellSize;
        const idx = iz * this.cols + ix;
        const y = this.heightGrid[idx];
        const ny = Math.max(0, Math.min(1, normalsArr[idx * 3 + 1]));
        const slope = 1.0 - ny;

        const trailW = this.trailGrid[idx];
        const asphaltW = asphaltArr[idx];
        const wetW = wetArr[idx];

        const cliffRaw = smoothstep(0.11, 0.30, slope) * (1.0 - trailW * 0.85);
        const highAltRock = smoothstep(23.0, 38.0, y) * 0.65 * (1.0 - trailW);
        const rockW = Math.min(1.0, cliffRaw + highAltRock);

        const patchNoise = fbm(x * 0.045, z * 0.045, 2) * 0.5 + 0.5;
        tmpCol.copy(cGrass).lerp(cAlpineMeadow, patchNoise * 0.75);
        tmpCol.lerp(cForestFloor, smoothstep(4.0, 14.0, y) * 0.55);

        const summitSnow = smoothstep(39.0, 54.0, y) * smoothstep(0.72, 0.92, ny);
        const rockCol = cRockCliff.clone().lerp(cHighPeak, smoothstep(18.0, 38.0, y));
        tmpCol.lerp(rockCol, rockW);
        tmpCol.lerp(cSnowDust, summitSnow * 0.75);

        tmpCol.lerp(cGravelTrail, trailW);
        tmpCol.lerp(cAsphalt, asphaltW);

        if (wetW > 0.01) {
          // Sandy shore pebbles blending into dark wet river/pond bed beneath translucent water
          const bedBlend = smoothstep(0.12, 0.72, wetW);
          const bedCol = cRiverSand.clone().lerp(cRiverBed, smoothstep(0.35, 0.95, wetW));
          tmpCol.lerp(bedCol, bedBlend * 0.92);
          tmpCol.multiplyScalar(1.0 - wetW * 0.16);
        }

        colors[idx * 3] = tmpCol.r;
        colors[idx * 3 + 1] = tmpCol.g;
        colors[idx * 3 + 2] = tmpCol.b;

        terrainData[idx * 4] = trailW;
        terrainData[idx * 4 + 1] = rockW;
        terrainData[idx * 4 + 2] = wetW;
        terrainData[idx * 4 + 3] = asphaltW;
      }
    }

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.04
    });

    // Lightweight 3-tap Triplanar rock strata & meadow/gravel shader + underwater Voronoi caustics
    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uCausticTime = this.terrainUniformTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          attribute vec4 aTerrainData;
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNorm;
          varying vec4 vTerrainData;
          `
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `
          #include <worldpos_vertex>
          vec4 terrainWp = modelMatrix * vec4(transformed, 1.0);
          vTerrainWorldPos = terrainWp.xyz;
          vTerrainWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
          vTerrainData = aTerrainData;
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uCausticTime;
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNorm;
          varying vec4 vTerrainData;

          float tHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }

          vec2 tHash2(vec2 p) {
            p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
            return fract(sin(p) * 43758.5453123);
          }

          float tNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
              mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }

          // Fast zero-loop trigonometric interference caustic web (~10x faster than nested Voronoi loops!)
          float tVoronoiEdge(vec2 uv, float t) {
            vec2 p = uv * 2.4;
            float a = sin(p.x + sin(p.y * 1.15 + t * 0.9)) + cos(p.y - sin(p.x * 0.85 - t * 0.8));
            float b = sin(p.x * 1.37 - p.y * 0.92 + t * 0.7) + cos(p.x * 0.65 + p.y * 1.41 - t * 1.05);
            float ridge = 1.0 - min(abs(a), abs(b)) * 0.52;
            return pow(clamp(ridge, 0.0, 1.0), 3.4);
          }
          `
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          vec3 wp = vTerrainWorldPos;
          float trailW = vTerrainData.x;
          float rockW = vTerrainData.y;
          float wetW = vTerrainData.z;
          float asphaltW = vTerrainData.w;

          // Fast 3-tap procedural detail (strata + triplanar rock grain + ground speckle)
          float strataY = sin(wp.y * 2.8 + wp.x * 0.14 + wp.z * 0.11) * 0.5 + 0.5;
          float groundGrain = tNoise(wp.xz * 1.4);
          float cliffGrain = tNoise(vec2(wp.x + wp.z, wp.y * 1.8) * 1.35);
          float rockVal = mix(groundGrain, cliffGrain, rockW);

          vec3 rockMod = mix(vec3(0.76, 0.78, 0.82), vec3(1.16, 1.13, 1.08), strataY * 0.52 + rockVal * 0.48);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * rockMod, rockW);

          float detailNoise = mix(groundGrain, tNoise(wp.xz * 5.2), 0.42);
          float meadowOrTrail = max((1.0 - rockW) * (1.0 - trailW), max(0.0, trailW - asphaltW));
          diffuseColor.rgb *= mix(1.0, 0.84 + detailNoise * 0.32, meadowOrTrail);

          // Projected underwater Voronoi caustics on submerged river & pond beds (skipped on dry land!)
          if (wetW > 0.25 && vTerrainWorldNorm.y > 0.35) {
            float cMask = smoothstep(0.28, 0.78, wetW) * smoothstep(0.35, 0.80, vTerrainWorldNorm.y);
            vec2 cUvA = wp.xz * 0.82 + vec2(uCausticTime * 0.18, -uCausticTime * 0.12);
            vec2 cUvB = wp.xz * 1.35 - vec2(uCausticTime * 0.14, uCausticTime * 0.11);
            float c1 = tVoronoiEdge(cUvA, uCausticTime * 1.35);
            float c2 = tVoronoiEdge(cUvB, uCausticTime * 0.95 + 2.1);
            float cWeb = c1 * 0.65 + c2 * 0.55;
            vec3 cTint = mix(vec3(0.28, 0.88, 0.96), vec3(0.95, 1.0, 0.86), clamp(cWeb, 0.0, 1.0));
            diffuseColor.rgb += cTint * (cWeb * 0.72 * cMask);
          }
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.24, clamp(vTerrainData.z * 1.1, 0.0, 1.0));
          `
        );
    };

    // Split terrain into 5x4 spatial chunks for automatic Three.js frustum culling & distance shadow culling
    const chunksX = 5;
    const chunksZ = 4;
    const stepX = Math.ceil((this.cols - 1) / chunksX);
    const stepZ = Math.ceil((this.rows - 1) / chunksZ);

    for (let cz = 0; cz < chunksZ; cz++) {
      const izStart = cz * stepZ;
      const izEnd = Math.min(this.rows - 1, (cz + 1) * stepZ);
      if (izStart >= izEnd) continue;

      for (let cx = 0; cx < chunksX; cx++) {
        const ixStart = cx * stepX;
        const ixEnd = Math.min(this.cols - 1, (cx + 1) * stepX);
        if (ixStart >= ixEnd) continue;

        const cCols = ixEnd - ixStart + 1;
        const cRows = izEnd - izStart + 1;
        const cVerts = cCols * cRows;

        const cPos = new Float32Array(cVerts * 3);
        const cNorm = new Float32Array(cVerts * 3);
        const cCol = new Float32Array(cVerts * 3);
        const cData = new Float32Array(cVerts * 4);
        const cIndices: number[] = [];

        for (let rz = 0; rz < cRows; rz++) {
          const iz = izStart + rz;
          const z = this.gridMinZ + iz * this.cellSize;
          for (let rx = 0; rx < cCols; rx++) {
            const ix = ixStart + rx;
            const x = this.gridMinX + ix * this.cellSize;
            const srcIdx = iz * this.cols + ix;
            const dstIdx = rz * cCols + rx;

            cPos[dstIdx * 3] = x;
            cPos[dstIdx * 3 + 1] = this.heightGrid[srcIdx];
            cPos[dstIdx * 3 + 2] = z;

            cNorm[dstIdx * 3] = normalsArr[srcIdx * 3];
            cNorm[dstIdx * 3 + 1] = normalsArr[srcIdx * 3 + 1];
            cNorm[dstIdx * 3 + 2] = normalsArr[srcIdx * 3 + 2];

            cCol[dstIdx * 3] = colors[srcIdx * 3];
            cCol[dstIdx * 3 + 1] = colors[srcIdx * 3 + 1];
            cCol[dstIdx * 3 + 2] = colors[srcIdx * 3 + 2];

            cData[dstIdx * 4] = terrainData[srcIdx * 4];
            cData[dstIdx * 4 + 1] = terrainData[srcIdx * 4 + 1];
            cData[dstIdx * 4 + 2] = terrainData[srcIdx * 4 + 2];
            cData[dstIdx * 4 + 3] = terrainData[srcIdx * 4 + 3];
          }
        }

        for (let rz = 0; rz < cRows - 1; rz++) {
          for (let rx = 0; rx < cCols - 1; rx++) {
            const i00 = rz * cCols + rx;
            const i10 = i00 + 1;
            const i01 = i00 + cCols;
            const i11 = i01 + 1;
            cIndices.push(i00, i01, i10, i10, i01, i11);
          }
        }

        const chunkGeo = new THREE.BufferGeometry();
        chunkGeo.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
        chunkGeo.setAttribute('normal', new THREE.BufferAttribute(cNorm, 3));
        chunkGeo.setAttribute('color', new THREE.BufferAttribute(cCol, 3));
        chunkGeo.setAttribute('aTerrainData', new THREE.BufferAttribute(cData, 4));
        chunkGeo.setIndex(cIndices);
        chunkGeo.computeBoundingBox();
        chunkGeo.computeBoundingSphere();

        const chunkMesh = new THREE.Mesh(chunkGeo, terrainMat);
        chunkMesh.name = `PinecrestTerrainChunk_${cx}_${cz}`;
        chunkMesh.receiveShadow = true;
        chunkMesh.castShadow = false; // Enabled dynamically only on near chunks
        this.scene.add(chunkMesh);

        const centerX = this.gridMinX + 0.5 * (ixStart + ixEnd) * this.cellSize;
        const centerZ = this.gridMinZ + 0.5 * (izStart + izEnd) * this.cellSize;
        this.terrainChunks.push({ mesh: chunkMesh, cx: centerX, cz: centerZ });
      }
    }
  }

  /**
   * Returns exact barycentric terrain surface elevation at (x, z),
   * including the elevated Canyon Bridge deck when above the gorge.
   */
  public getGroundHeight(x: number, z: number, currentY?: number): number {
    // 1. Check Canyon Bridge Deck (spans creek gorge at bridge.deckY)
    if (
      x >= this.bridge.minX &&
      x <= this.bridge.maxX &&
      z >= this.bridge.minZ &&
      z <= this.bridge.maxZ &&
      (currentY === undefined || currentY >= this.bridge.deckY - 1.0)
    ) {
      return this.bridge.deckY;
    }

    // 1b. Check Silverpine Arched Footbridge Deck (links city edge to camping area)
    if (
      x >= this.footbridge.minX &&
      x <= this.footbridge.maxX &&
      z >= this.footbridge.minZ &&
      z <= this.footbridge.maxZ &&
      (currentY === undefined || currentY >= -0.05)
    ) {
      return CampingArea.getFootbridgeDeckY(z, this.footbridge);
    }

    // 2. Barycentric triangle lookup matching the exact BufferGeometry split
    const fxTotal = (x - this.gridMinX) / this.cellSize;
    const fzTotal = (z - this.gridMinZ) / this.cellSize;

    const ix = Math.max(0, Math.min(this.cols - 2, Math.floor(fxTotal)));
    const iz = Math.max(0, Math.min(this.rows - 2, Math.floor(fzTotal)));

    const fx = Math.max(0, Math.min(1, fxTotal - ix));
    const fz = Math.max(0, Math.min(1, fzTotal - iz));

    const i00 = iz * this.cols + ix;
    const h00 = this.heightGrid[i00];
    const h10 = this.heightGrid[i00 + 1];
    const h01 = this.heightGrid[i00 + this.cols];
    const h11 = this.heightGrid[i00 + this.cols + 1];

    if (fx + fz <= 1.0) {
      return h00 + fx * (h10 - h00) + fz * (h01 - h00);
    } else {
      return h11 + (1.0 - fx) * (h01 - h11) + (1.0 - fz) * (h10 - h11);
    }
  }

  /**
   * Returns true when (x, z) lies within the offroad mountain/ridge sector (for suspension/tire feel).
   */
  public isOffroadSurface(x: number, z: number): boolean {
    if (x < 50 && z < 44 && z > -48) return false;
    const fxTotal = (x - this.gridMinX) / this.cellSize;
    const fzTotal = (z - this.gridMinZ) / this.cellSize;
    if (fxTotal < 0 || fxTotal > this.cols - 1 || fzTotal < 0 || fzTotal > this.rows - 1) return false;
    const ix = Math.round(fxTotal);
    const iz = Math.round(fzTotal);
    const idx = iz * this.cols + ix;
    return this.heightGrid[idx] > 0.25 || this.trailGrid[idx] > 0.35;
  }

  /**
   * Timber-and-Steel Truss Canyon Bridge spanning the Mountain Creek Gorge (x = 64.1..79.2, z = 24.3).
   */
  private buildCanyonBridge(): void {
    const group = new THREE.Group();
    group.name = 'CanyonTimberBridge';

    const timberMat = Textures.buildPBRMaterial(
      { color: 0xffffff, roughness: 0.84, transparent: false, opacity: 1.0 },
      Textures.createWeatheredTimberTexture(4, 1),
      { normalStrength: 2.5, minRough: 0.64, maxRough: 0.94 }
    );
    const underDeckMat = new THREE.MeshStandardMaterial({
      color: 0x2c221b,
      roughness: 0.9,
      transparent: false,
      opacity: 1.0
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.48,
      metalness: 0.72
    });
    const brStoneTex = Textures.createGraniteRockTexture(2, 2);
    const stoneMat = Textures.buildPBRMaterial(
      { color: 0x768394, roughness: 0.92, transparent: false, opacity: 1.0 },
      brStoneTex,
      { normalStrength: 2.5, minRough: 0.74, maxRough: 0.96 }
    );

    const spanLen = this.bridge.maxX - this.bridge.minX;
    const deckWidth = this.bridge.maxZ - this.bridge.minZ;
    const midX = 0.5 * (this.bridge.minX + this.bridge.maxX);
    const midZ = 0.5 * (this.bridge.minZ + this.bridge.maxZ);
    const deckY = this.bridge.deckY;
    const halfSpanZ = deckWidth * 0.5;

    // Solid Stone Masonry Abutments + Wing-Walls anchored deep into canyon banks (top cleanly below sub-deck to prevent z-fighting!)
    [this.bridge.minX + 1.6, this.bridge.maxX - 1.6].forEach((ax) => {
      const abutment = new THREE.Mesh(new THREE.BoxGeometry(3.2, 5.5, deckWidth + 0.8), stoneMat);
      abutment.position.set(ax, deckY - 3.05, midZ);
      abutment.castShadow = true;
      abutment.receiveShadow = true;
      group.add(abutment);

      // Solid stone parapet end-posts seated cleanly onto lowered abutment shoulders
      [-halfSpanZ - 0.1, halfSpanZ + 0.1].forEach((dz) => {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.65, 0.55), stoneMat);
        pillar.position.set(ax, deckY + 0.50, midZ + dz);
        pillar.castShadow = true;
        group.add(pillar);
      });
    });

    // Twin heavy steel I-beam stringers underneath deck
    [-2.4, 0, 2.4].forEach((dz) => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(spanLen, 0.36, 0.28), steelMat);
      beam.position.set(midX, deckY - 0.42, midZ + dz);
      beam.castShadow = true;
      group.add(beam);
    });

    // Continuous 100% Opaque Structural Deck Slab (prevents any light or water bleed-through)
    const solidSubDeck = new THREE.Mesh(new THREE.BoxGeometry(spanLen, 0.26, deckWidth), underDeckMat);
    solidSubDeck.position.set(midX, deckY - 0.16, midZ);
    solidSubDeck.castShadow = true;
    solidSubDeck.receiveShadow = true;
    group.add(solidSubDeck);

    // Tightly-fitted weathered timber deck planks directly atop the solid slab
    const plankCount = 28;
    const plankStep = spanLen / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const px = this.bridge.minX + (i + 0.5) * plankStep;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(plankStep * 0.99, 0.08, deckWidth - 0.1), timberMat);
      plank.position.set(px, deckY - 0.04, midZ);
      plank.castShadow = true;
      plank.receiveShadow = true;
      group.add(plank);
    }

    // Solid abutment colliders strictly inside the lower gorge beneath the deck (never block ramp traffic above!)
    this.colliders.push(
      { minX: this.bridge.minX + 1.4, maxX: this.bridge.minX + 3.4, minZ: this.bridge.minZ - 0.3, maxZ: this.bridge.maxZ + 0.3, minY: -3.5, maxY: this.bridge.deckY - 0.85 },
      { minX: this.bridge.maxX - 3.4, maxX: this.bridge.maxX - 1.4, minZ: this.bridge.minZ - 0.3, maxZ: this.bridge.maxZ + 0.3, minY: -3.5, maxY: this.bridge.deckY - 0.85 }
    );

    // Twin longitudinal timber wheel-runner wear strips
    [-1.2, 1.2].forEach((dz) => {
      const runner = new THREE.Mesh(new THREE.BoxGeometry(spanLen, 0.04, 0.95), timberMat);
      runner.position.set(midX, deckY + 0.005, midZ + dz);
      runner.receiveShadow = true;
      group.add(runner);
    });

    // Steel Warren-Truss side railings + timber rub-rails
    [-halfSpanZ - 0.05, halfSpanZ + 0.05].forEach((dz) => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(spanLen, 0.26, 0.28), timberMat);
      curb.position.set(midX, deckY + 0.13, midZ + dz * 0.94);
      curb.castShadow = true;
      group.add(curb);

      const topChord = new THREE.Mesh(new THREE.BoxGeometry(spanLen - 1.2, 0.14, 0.14), steelMat);
      topChord.position.set(midX, deckY + 1.25, midZ + dz);
      topChord.castShadow = true;
      group.add(topChord);

      const bays = 6;
      const bayLen = (spanLen - 1.2) / bays;
      for (let b = 0; b <= bays; b++) {
        const px = this.bridge.minX + 0.6 + b * bayLen;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.32, 0.14), steelMat);
        post.position.set(px, deckY + 0.64, midZ + dz);
        post.castShadow = true;
        group.add(post);

        if (b < bays) {
          const diag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.72, 0.1), steelMat);
          diag.position.set(px + bayLen * 0.5, deckY + 0.65, midZ + dz);
          diag.rotation.z = b % 2 === 0 ? 0.68 : -0.68;
          diag.castShadow = true;
          group.add(diag);
        }
      }
    });

    this.scene.add(group);

    // Bridge side rail colliders (only active at bridge elevation so canyon underneath stays open)
    this.colliders.push({
      minX: this.bridge.minX,
      maxX: this.bridge.maxX,
      minZ: this.bridge.minZ - 0.55,
      maxZ: this.bridge.minZ - 0.05,
      minY: this.bridge.deckY - 0.8,
      maxY: this.bridge.deckY + 1.8
    });
    this.colliders.push({
      minX: this.bridge.minX,
      maxX: this.bridge.maxX,
      minZ: this.bridge.maxZ + 0.05,
      maxZ: this.bridge.maxZ + 0.55,
      minY: this.bridge.deckY - 0.8,
      maxY: this.bridge.deckY + 1.8
    });
  }

  /**
   * Animated flowing Mountain Creek water ribbon following the carved canyon gorge.
   */
  private buildCreekWater(): void {
    const pts = this.creekPoints;
    const count = pts.length;
    const positions = new Float32Array(count * 2 * 3);
    const uvs = new Float32Array(count * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i < count; i++) {
      const p = pts[i];
      const next = pts[Math.min(count - 1, i + 1)];
      const prev = pts[Math.max(0, i - 1)];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;

      // Creek widens gradually as it descends from upper spring into canyon
      const t = i / (count - 1);
      const halfW = 1.6 + t * 2.8;
      const waterY = p.y + 0.68;

      const vIdx = i * 2;
      positions[vIdx * 3] = p.x - nx * halfW;
      positions[vIdx * 3 + 1] = waterY;
      positions[vIdx * 3 + 2] = p.z - nz * halfW;

      positions[(vIdx + 1) * 3] = p.x + nx * halfW;
      positions[(vIdx + 1) * 3 + 1] = waterY;
      positions[(vIdx + 1) * 3 + 2] = p.z + nz * halfW;

      uvs[vIdx * 2] = 0;
      uvs[vIdx * 2 + 1] = t * 28.0;
      uvs[(vIdx + 1) * 2] = 1;
      uvs[(vIdx + 1) * 2 + 1] = t * 28.0;

      if (i < count - 1) {
        const a = vIdx;
        const b = vIdx + 1;
        const c = vIdx + 2;
        const d = vIdx + 3;
        // CCW winding from above (+Y normal) so water is visible from camera above
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.waterMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uShallowColor: { value: new THREE.Color(0x38bdf8) },
        uDeepColor: { value: new THREE.Color(0x0f4c5c) },
        uSkyColor: { value: new THREE.Color(0xcbe9fc) }
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;

        void main() {
          vUv = uv;
          vec3 pos = position;
          pos.y += sin(uv.y * 5.0 - uTime * 3.2 + uv.x * 6.0) * 0.025;
          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;
        uniform vec3 uSkyColor;

        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;

        float wHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        vec2 wHash2(vec2 p) {
          p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
          return fract(sin(p) * 43758.5453123);
        }

        float wNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
            mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float wCaustic(vec2 uv, float t) {
          vec2 p = uv * 2.2;
          float a = sin(p.x + sin(p.y * 1.2 + t * 0.9)) + cos(p.y - sin(p.x * 0.85 - t * 0.8));
          float b = sin(p.x * 1.35 - p.y * 0.95 + t * 0.7) + cos(p.x * 0.65 + p.y * 1.4 - t * 1.05);
          return pow(clamp(1.0 - min(abs(a), abs(b)) * 0.52, 0.0, 1.0), 3.4);
        }

        void main() {
          float bankDist = abs(vUv.x - 0.5) * 2.0; // 0 center, 1 bank
          vec2 flowUv = vec2(vUv.x * 3.5, vUv.y * 1.4 - uTime * 1.15);
          float ripple1 = wNoise(flowUv * 4.5);
          float ripple2 = wNoise(flowUv * 9.0 + vec2(uTime * 0.35, -uTime * 0.8));
          float ripples = ripple1 * 0.6 + ripple2 * 0.4;

          // Dual-layer Voronoi caustic filaments drifting downstream
          float c1 = wCaustic(vec2(vUv.x * 5.2, vUv.y * 2.4 - uTime * 0.65), uTime * 1.3);
          float c2 = wCaustic(vec2(vUv.x * 8.4 + 1.7, vUv.y * 3.8 - uTime * 0.92), uTime * 0.95 + 1.9);
          float caustic = (c1 * 0.65 + c2 * 0.55) * (1.0 - bankDist * 0.42);

          vec3 N = normalize(vNormalW + vec3((ripple1 - 0.5) * 0.18, 0.0, (ripple2 - 0.5) * 0.18));
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(viewDir, N), 0.0), 3.0);

          vec3 baseCol = mix(uDeepColor, uShallowColor, bankDist * 0.75 + ripples * 0.25);
          baseCol += mix(vec3(0.18, 0.52, 0.62), vec3(0.75, 0.96, 0.92), clamp(caustic, 0.0, 1.0)) * (caustic * 0.85);
          vec3 waterCol = mix(baseCol, uSkyColor, clamp(fresnel * 0.70 + 0.08, 0.0, 0.80));

          // Crisp sun specular sparkle aligned with directional sun
          vec3 sunDir = normalize(vec3(22.0, 42.0, -18.0));
          float spec = pow(max(dot(reflect(-sunDir, N), viewDir), 0.0), 72.0);
          waterCol += vec3(1.0, 0.97, 0.88) * spec * 0.75;

          // Whitewater foam along banks & riffles
          float foam = smoothstep(0.66, 0.88, ripples + bankDist * 0.28);
          waterCol = mix(waterCol, vec3(0.95, 0.98, 1.0), foam * 0.55);

          float alpha = (1.0 - smoothstep(0.78, 1.0, bankDist)) * (0.68 + foam * 0.22 + caustic * 0.08);
          gl_FragColor = vec4(waterCol, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });

    const waterMesh = new THREE.Mesh(geo, this.waterMaterial);
    waterMesh.name = 'MountainCreekWater';
    waterMesh.renderOrder = 2;
    this.waterMesh = waterMesh;
    this.mountainPropsGroup.add(waterMesh);
  }

  /**
   * Builds the wide flowing Silverpine River (between city ring road & offroad foothills)
   * and the calm glassy Pinecrest Pond inside the lakeside camping clearing.
   */
  private buildSilverpineRiverAndPondWater(): void {
    // --- 1. Silverpine River Ribbon ---
    const pts = this.silverpineRiverPoints;
    const count = pts.length;
    const positions = new Float32Array(count * 2 * 3);
    const uvs = new Float32Array(count * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i < count; i++) {
      const p = pts[i];
      const next = pts[Math.min(count - 1, i + 1)];
      const prev = pts[Math.max(0, i - 1)];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;

      const t = i / (count - 1);
      // Generous scenic river width (8.4m – 10.6m bank-to-bank)
      const halfW = 4.2 + Math.sin(t * Math.PI) * 1.1;
      const waterY = p.y + 0.72;

      const vIdx = i * 2;
      positions[vIdx * 3] = p.x - nx * halfW;
      positions[vIdx * 3 + 1] = waterY;
      positions[vIdx * 3 + 2] = p.z - nz * halfW;

      positions[(vIdx + 1) * 3] = p.x + nx * halfW;
      positions[(vIdx + 1) * 3 + 1] = waterY;
      positions[(vIdx + 1) * 3 + 2] = p.z + nz * halfW;

      uvs[vIdx * 2] = 0;
      uvs[vIdx * 2 + 1] = t * 22.0;
      uvs[(vIdx + 1) * 2] = 1;
      uvs[(vIdx + 1) * 2 + 1] = t * 22.0;

      if (i < count - 1) {
        const a = vIdx;
        const b = vIdx + 1;
        const c = vIdx + 2;
        const d = vIdx + 3;
        // CCW winding from above (+Y normal) so water surface faces sky & reflects properly
        indices.push(a, b, c, b, d, c);
      }
    }

    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    rGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    rGeo.setIndex(indices);
    rGeo.computeVertexNormals();

    this.riverWaterMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uShallowColor: { value: new THREE.Color(0x38bdf8) },
        uDeepColor: { value: new THREE.Color(0x0b4f6c) },
        uSkyColor: { value: new THREE.Color(0xd0ecff) }
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        void main() {
          vUv = uv;
          vec3 pos = position;
          pos.y += sin(uv.y * 4.2 - uTime * 2.4 + uv.x * 5.0) * 0.022;
          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;
        uniform vec3 uSkyColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;

        float rHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        vec2 rHash2(vec2 p) {
          p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
          return fract(sin(p) * 43758.5453123);
        }
        float rNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(rHash(i), rHash(i + vec2(1.0, 0.0)), u.x),
            mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float rCaustic(vec2 uv, float t) {
          vec2 p = uv * 2.2;
          float a = sin(p.x + sin(p.y * 1.18 + t * 0.9)) + cos(p.y - sin(p.x * 0.88 - t * 0.8));
          float b = sin(p.x * 1.36 - p.y * 0.94 + t * 0.72) + cos(p.x * 0.66 + p.y * 1.42 - t * 1.05);
          return pow(clamp(1.0 - min(abs(a), abs(b)) * 0.52, 0.0, 1.0), 3.4);
        }

        void main() {
          float bankDist = abs(vUv.x - 0.5) * 2.0;
          vec2 flow1 = vec2(vUv.x * 3.8, vUv.y * 1.25 - uTime * 0.92);
          vec2 flow2 = vec2(vUv.x * 5.5 + 1.3, vUv.y * 1.9 - uTime * 1.35);
          float rip1 = rNoise(flow1 * 4.0);
          float rip2 = rNoise(flow2 * 5.5);
          float ripples = rip1 * 0.55 + rip2 * 0.45;

          // Interconnected shimmering Voronoi caustic web scrolling downstream
          float c1 = rCaustic(vec2(vUv.x * 4.8, vUv.y * 2.1 - uTime * 0.52), uTime * 1.25);
          float c2 = rCaustic(vec2(vUv.x * 7.8 + 2.3, vUv.y * 3.5 - uTime * 0.78), uTime * 0.88 + 1.7);
          float caustics = (c1 * 0.65 + c2 * 0.55) * (1.0 - bankDist * 0.35);

          vec3 N = normalize(vNormalW + vec3((rip1 - 0.5) * 0.16, 0.0, (rip2 - 0.5) * 0.16));
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(viewDir, N), 0.0), 3.0);

          vec3 baseCol = mix(uDeepColor, uShallowColor, clamp(bankDist * 0.8 + ripples * 0.25, 0.0, 1.0));
          // Subtle cyan-to-warm-white refracted caustic glow
          vec3 cColor = mix(vec3(0.20, 0.70, 0.82), vec3(0.92, 1.0, 0.94), clamp(caustics, 0.0, 1.0));
          baseCol += cColor * (caustics * 0.82);
          vec3 col = mix(baseCol, uSkyColor, clamp(fresnel * 0.68 + 0.08, 0.0, 0.78));

          // Crisp sunlit water sparkles
          vec3 sunDir = normalize(vec3(22.0, 42.0, -18.0));
          float spec = pow(max(dot(reflect(-sunDir, N), viewDir), 0.0), 68.0);
          col += vec3(1.0, 0.96, 0.86) * spec * 0.78;

          float foam = smoothstep(0.68, 0.90, ripples + bankDist * 0.28);
          col = mix(col, vec3(0.95, 0.98, 1.0), foam * 0.52);

          float alpha = (1.0 - smoothstep(0.80, 1.0, bankDist)) * (0.76 + foam * 0.18 + caustics * 0.06);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });

    this.riverWaterMesh = new THREE.Mesh(rGeo, this.riverWaterMaterial);
    this.riverWaterMesh.name = 'SilverpineRiverWater';
    this.riverWaterMesh.renderOrder = 2;
    this.scene.add(this.riverWaterMesh);

    // --- 2. Organic Kidney-Shaped Pinecrest Pond ---
    const pGeo = new THREE.CircleGeometry(1.0, 48);
    pGeo.rotateX(-Math.PI / 2);
    const pPos = pGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pPos.count; i++) {
      const lx = pPos.getX(i);
      const lz = pPos.getZ(i);
      const angle = Math.atan2(lz, lx);
      const wobble = 1.0 + 0.11 * Math.sin(angle * 2.0 + 0.6) - 0.06 * Math.cos(angle * 3.0);
      pPos.setXYZ(i, lx * this.pond.rx * wobble * 1.12, 0, lz * this.pond.rz * wobble * 1.12);
    }
    pGeo.computeVertexNormals();

    this.pondWaterMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uShallowColor: { value: new THREE.Color(0x5eead4) },
        uDeepColor: { value: new THREE.Color(0x0f5257) },
        uSkyColor: { value: new THREE.Color(0xcbe9fc) }
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;
        uniform vec3 uSkyColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        float pHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        vec2 pHash2(vec2 p) {
          p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
          return fract(sin(p) * 43758.5453123);
        }
        float pNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x),
            mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float pCaustic(vec2 uv, float t) {
          vec2 p = uv * 2.3;
          float a = sin(p.x + sin(p.y * 1.18 + t * 0.9)) + cos(p.y - sin(p.x * 0.85 - t * 0.78));
          float b = sin(p.x * 1.34 - p.y * 0.92 + t * 0.7) + cos(p.x * 0.64 + p.y * 1.38 - t * 1.02);
          return pow(clamp(1.0 - min(abs(a), abs(b)) * 0.52, 0.0, 1.0), 3.4);
        }

        void main() {
          vec2 c = (vUv - 0.5) * 2.0;
          float r = length(c);
          float ring = sin(r * 24.0 - uTime * 2.1) * 0.5 + 0.5;
          float n1 = pNoise(vWorldPos.xz * 0.9 + vec2(uTime * 0.08, -uTime * 0.06));
          float n2 = pNoise(vWorldPos.xz * 2.3 - vec2(uTime * 0.14, uTime * 0.10));
          float n = n1 * 0.6 + n2 * 0.4;

          // Gentle calm-pond Voronoi caustic web drifting organically
          float c1 = pCaustic(vWorldPos.xz * 0.62 + vec2(uTime * 0.08, -uTime * 0.06), uTime * 0.95);
          float c2 = pCaustic(vWorldPos.xz * 1.05 - vec2(uTime * 0.05, uTime * 0.07), uTime * 0.72 + 2.4);
          float caustics = (c1 * 0.62 + c2 * 0.52) * (1.0 - smoothstep(0.68, 0.98, r));

          vec3 N = normalize(vec3((n1 - 0.5) * 0.12, 1.0, (n2 - 0.5) * 0.12));
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(viewDir, N), 0.0), 2.8);

          vec3 baseCol = mix(uDeepColor, uShallowColor, clamp(r * 0.72 + n * 0.25, 0.0, 1.0));
          vec3 cColor = mix(vec3(0.24, 0.80, 0.78), vec3(0.92, 1.0, 0.90), clamp(caustics, 0.0, 1.0));
          baseCol += cColor * (caustics * 0.78 + ring * 0.05);
          vec3 col = mix(baseCol, uSkyColor, clamp(fresnel * 0.72 + 0.10, 0.0, 0.82));

          // Sun specular sparkle across pond ripples
          vec3 sunDir = normalize(vec3(22.0, 42.0, -18.0));
          float spec = pow(max(dot(reflect(-sunDir, N), viewDir), 0.0), 76.0);
          col += vec3(1.0, 0.97, 0.88) * spec * 0.72;

          float shoreFoam = smoothstep(0.78, 0.95, r + n * 0.08);
          col = mix(col, vec3(0.92, 0.97, 0.96), shoreFoam * 0.38);

          float alpha = (1.0 - smoothstep(0.84, 1.0, r)) * (0.54 + caustics * 0.10);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });

    this.pondWaterMesh = new THREE.Mesh(pGeo, this.pondWaterMaterial);
    this.pondWaterMesh.name = 'PinecrestPondWater';
    this.pondWaterMesh.position.set(this.pond.x, this.pond.waterY, this.pond.z);
    this.pondWaterMesh.renderOrder = 2;
    this.scene.add(this.pondWaterMesh);

    // Real-time 256x256 planar water reflection beneath translucent ripples & caustics (4x faster fill-rate)
    const reflGeo = pGeo.clone();
    reflGeo.rotateX(Math.PI / 2); // Reflector expects XY plane before rotating flat to XZ
    const pondReflector = new Reflector(reflGeo, {
      clipBias: 0.004,
      textureWidth: 256,
      textureHeight: 256,
      color: 0x7cb4c4
    });
    pondReflector.name = 'PinecrestPondReflector';
    pondReflector.rotation.x = -Math.PI / 2;
    pondReflector.position.set(this.pond.x, this.pond.waterY - 0.015, this.pond.z);
    pondReflector.userData.ignoreAO = true;
    this.pondReflector = pondReflector;
    this.scene.add(pondReflector);
  }

  /**
   * Rustic Timber Trailhead Gateway (at Oakridge East exit) & Eagle's Crest Summit Overlook Platform.
   */
  private buildTrailheadAndOverlook(): void {
    const timberMat = Textures.buildPBRMaterial(
      { color: 0xffffff, roughness: 0.85 },
      Textures.createWeatheredTimberTexture(2, 1),
      { normalStrength: 2.4, minRough: 0.64, maxRough: 0.94 }
    );
    const steelMat = Textures.buildPBRMaterial(
      { color: 0x475569, roughness: 0.45, metalness: 0.75 },
      Textures.createBrushedMetalTexture(2, 2),
      { normalStrength: 1.1, minRough: 0.30, maxRough: 0.56 }
    );

    // --- 1. Trailhead Welcome Sign & Log Archway at (46.5, y, 24.2) ---
    const thY = this.getGroundHeight(46.5, 24.2, 0);
    const archGroup = new THREE.Group();
    archGroup.position.set(46.5, thY, 24.2);

    [-3.7, 3.7].forEach((dz) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.4, 10), timberMat);
      post.position.set(0, 2.2, dz);
      post.castShadow = true;
      archGroup.add(post);
      this.colliders.push({
        minX: 46.2,
        maxX: 46.8,
        minZ: 24.2 + dz - 0.3,
        maxZ: 24.2 + dz + 0.3
      });
    });

    const crossBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 8.2, 10), timberMat);
    crossBeam.rotation.x = Math.PI / 2;
    crossBeam.position.set(0, 4.25, 0);
    crossBeam.castShadow = true;
    archGroup.add(crossBeam);

    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createTrailSignTexture('PINECREST RIDGE', 'OFFROAD RESERVE • SUMMIT 820m', '#FBBF24'),
      roughness: 0.6
    });
    const archSign = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, 3.8), signMat);
    archSign.position.set(0, 3.7, 0);
    archSign.castShadow = true;
    archGroup.add(archSign);
    this.scene.add(archGroup);

    // --- 2. Eagle's Crest Summit Overlook Deck, Trail Kiosk, Stone Cairn & Weather Mast (198, y, 14) ---
    const ovX = 199.0;
    const ovZ = 14.0;
    const ovY = this.getGroundHeight(ovX - 3.0, ovZ, 25.0);
    const overlook = new THREE.Group();
    overlook.position.set(ovX, ovY, ovZ);

    // Timber viewing platform with support stilts anchored down slope
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.24, 9.2), timberMat);
    deck.position.set(0, 0.18, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    overlook.add(deck);

    [[-2.4, -4.1], [2.4, -4.1], [-2.4, 4.1], [2.4, 4.1], [2.4, 0]].forEach(([sx, sz]) => {
      const stilt = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.0, 8), timberMat);
      stilt.position.set(sx, -1.8, sz);
      stilt.castShadow = true;
      overlook.add(stilt);
    });

    // Timber overlook railing around East/North/South edges
    const railPosts = [
      [2.6, -4.3], [2.6, -1.4], [2.6, 1.4], [2.6, 4.3],
      [0.0, -4.3], [-2.5, -4.3], [0.0, 4.3], [-2.5, 4.3]
    ];
    railPosts.forEach(([px, pz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.15, 8), timberMat);
      post.position.set(px, 0.72, pz);
      post.castShadow = true;
      overlook.add(post);
    });
    const eastRail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 8.8), timberMat);
    eastRail.position.set(2.6, 1.22, 0);
    overlook.add(eastRail);

    // Trail Info Kiosk
    const kioskSignMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createTrailSignTexture("EAGLE'S CREST", 'SUMMIT OVERLOOK • PINECREST RIDGE', '#38BDF8'),
      roughness: 0.55
    });
    const kioskBoard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 1.9), kioskSignMat);
    kioskBoard.position.set(-1.5, 1.4, -3.2);
    kioskBoard.rotation.y = -0.35;
    kioskBoard.castShadow = true;
    overlook.add(kioskBoard);

    // Weather Station / Fire Lookout Anemometer Mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 4.8, 10), steelMat);
    mast.position.set(-1.8, 2.4, 3.4);
    mast.castShadow = true;
    overlook.add(mast);

    this.anemometerRotor = new THREE.Group();
    this.anemometerRotor.position.set(-1.8, 4.85, 3.4);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.45, 6), steelMat);
      arm.rotation.z = Math.PI / 2;
      arm.rotation.y = a;
      arm.position.set(Math.cos(a) * 0.22, 0, -Math.sin(a) * 0.22);
      this.anemometerRotor.add(arm);
    }
    overlook.add(this.anemometerRotor);

    this.scene.add(overlook);
    this.colliders.push({
      minX: ovX - 2.9,
      maxX: ovX + 2.9,
      minZ: ovZ - 4.7,
      maxZ: ovZ + 4.7,
      minY: ovY - 1.0,
      maxY: ovY + 4.0
    });
  }

  /**
   * Weathered timber cliff-edge safety barriers along exposed ridge hairpins.
   */
  private buildGuardrails(): void {
    const timberMat = Textures.buildPBRMaterial(
      { color: 0xffffff, roughness: 0.85 },
      Textures.createWeatheredTimberTexture(2, 1),
      { normalStrength: 2.4, minRough: 0.64, maxRough: 0.94 }
    );

    // Place rustic log guardrail arcs on outer cliff edges (West ridge shelf & Hairpin 1 outer bend)
    const guardrailArcs: Array<Array<[number, number]>> = [
      // Hairpin 1 outer East/South edge
      [[133.5, -12.0], [134.5, -18.5], [131.0, -25.5], [124.5, -31.0], [116.0, -31.0]],
      // Exposed West Ridge Shelf edge overlooking town valley
      [[94.0, -11.0], [93.2, -4.0], [94.5, 4.0], [97.5, 11.5], [103.0, 20.0]]
    ];

    guardrailArcs.forEach((arc) => {
      for (let i = 0; i < arc.length; i++) {
        const [px, pz] = arc[i];
        const py = this.getGroundHeight(px, pz, 0);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.95, 7), timberMat);
        post.position.set(px, py + 0.42, pz);
        post.castShadow = true;
        this.scene.add(post);

        if (i < arc.length - 1) {
          const [nx, nz] = arc[i + 1];
          const ny = this.getGroundHeight(nx, nz, 0);
          const dx = nx - px;
          const dy = ny - py;
          const dz = nz - pz;
          const len = Math.hypot(dx, dy, dz);
          const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, len, 7), timberMat);
          rail.position.set(0.5 * (px + nx), 0.5 * (py + ny) + 0.72, 0.5 * (pz + nz));
          const dir = new THREE.Vector3(dx, dy, dz).normalize();
          rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          rail.castShadow = true;
          this.scene.add(rail);
        }
      }
    });
  }

  /**
   * Builds 4 sculpted stratified rock archetypes, 3 organic alpine conifer archetypes,
   * and wind-swaying grass tufts, instanced cleanly across the mountain biome.
   */
  private populateBouldersAndTrees(): void {
    // --- 1. Sculpted Stratified Boulders (4 procedural archetypes + granite rock PBR maps) ---
    const rockTex = Textures.createGraniteRockTexture(2, 2);
    const boulderMat = Textures.buildPBRMaterial(
      { vertexColors: true, roughness: 0.92, metalness: 0.04 },
      rockTex,
      { normalStrength: 2.8, minRough: 0.74, maxRough: 0.97 }
    );

    const boulderGeos = [1, 2, 3, 4].map(seed => this.createSculptedBoulderGeo(seed));
    const boulderBatches: Array<Array<{ pos: THREE.Vector3; scale: THREE.Vector3; rotY: number; rotX: number }>> = [[], [], [], []];

    // Deterministic scatter across mountain slopes, creek banks, and hairpin shoulders
    for (let i = 0; i < 420; i++) {
      const rx = 56 + hash2(i * 1.7, 13.1) * 184;
      const rz = -102 + hash2(i * 2.3, 47.9) * 232;

      const main = this.closestTrailSample(rx, rz, this.mainTrailSegments);
      const loop = this.closestTrailSample(rx, rz, this.offroadLoopSegments);
      // Keep drivable trail surfaces, river, pond & camping clearing clear
      if (main.dist < main.halfWidth + 1.35 || loop.dist < loop.halfWidth + 1.35) continue;
      if (rx > this.bridge.minX - 2 && rx < this.bridge.maxX + 2 && Math.abs(rz - 24.3) < 6.0) continue;
      if (this.isNearWaterOrCamp(rx, rz, 0.2)) continue;
      if (isPointNearRailOrStation(rx, rz, 4.6)) continue;

      const y = this.getGroundHeight(rx, rz, 0);
      const creek = this.closestCreekSample(rx, rz);
      const nearCreek = creek.dist < 5.5;
      const slopeApprox = Math.abs(this.getGroundHeight(rx + 1.2, rz, 0) - y) + Math.abs(this.getGroundHeight(rx, rz + 1.2, 0) - y);

      if (!nearCreek && slopeApprox < 0.25 && hash2(i, 91.3) > 0.32) continue;

      const variant = i % 4;
      const baseS = nearCreek ? (0.45 + hash2(i, 3.7) * 0.95) : (0.65 + hash2(i, 5.9) * 1.95);
      const sy = baseS * (0.62 + hash2(i, 11.4) * 0.55);
      const sz = baseS * (0.78 + hash2(i, 19.2) * 0.45);

      boulderBatches[variant].push({
        pos: new THREE.Vector3(rx, y - sy * 0.18, rz),
        scale: new THREE.Vector3(baseS, sy, sz),
        rotY: hash2(i, 29.1) * Math.PI * 2,
        rotX: (hash2(i, 37.5) - 0.5) * 0.35
      });

      // Add collider for large boulders close enough to road/walkways
      if (baseS > 1.15 && (main.dist < 14 || loop.dist < 14)) {
        const cr = baseS * 0.72;
        this.colliders.push({
          minX: rx - cr,
          maxX: rx + cr,
          minZ: rz - cr,
          maxZ: rz + cr,
          minY: y - 1.0,
          maxY: y + sy * 1.1
        });
      }
    }

    const dummy = new THREE.Object3D();
    // Split boulders into 2x2 spatial quadrants with explicit bounding spheres for per-zone frustum culling
    boulderGeos.forEach((geo, v) => {
      const list = boulderBatches[v];
      if (list.length === 0) return;
      const quads: Array<typeof list> = [[], [], [], []];
      list.forEach((item) => {
        const q = (item.pos.x >= 135 ? 1 : 0) + (item.pos.z >= 10 ? 2 : 0);
        quads[q].push(item);
      });
      quads.forEach((qList) => {
        if (qList.length === 0) return;
        const inst = new THREE.InstancedMesh(geo, boulderMat, qList.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        qList.forEach((item, idx) => {
          dummy.position.copy(item.pos);
          dummy.rotation.set(item.rotX, item.rotY, 0);
          dummy.scale.copy(item.scale);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingBox();
        inst.computeBoundingSphere();
        this.shadowFloraMeshes.push(inst);
        this.mountainPropsGroup.add(inst);
      });
    });

    // --- 2. Organic Alpine Conifers (3 multi-branch curved-trunk variants, NO basic cones!) ---
    const barkMat = Textures.buildPBRMaterial(
      { color: 0xffffff, roughness: 0.92 },
      Textures.createMountainBarkTexture(1, 3),
      { normalStrength: 2.8, minRough: 0.72, maxRough: 0.96 }
    );
    const pineTex = Textures.createFoliageTexture(2, 2);
    const needleMat = Textures.buildPBRMaterial(
      { vertexColors: true, roughness: 0.82, side: THREE.DoubleSide },
      pineTex,
      { normalStrength: 1.9, minRough: 0.70, maxRough: 0.94 }
    );

    const treePrototypes = [0, 1, 2].map(v => this.createOrganicConiferParts(v));
    const treeBatches: Array<Array<{ pos: THREE.Vector3; scale: number; rotY: number; leanX: number; leanZ: number }>> = [[], [], []];

    for (let i = 0; i < 460; i++) {
      const tx = 53 + hash2(i * 3.1, 7.3) * 180;
      const tz = -104 + hash2(i * 4.7, 23.9) * 234;

      const main = this.closestTrailSample(tx, tz, this.mainTrailSegments);
      const loop = this.closestTrailSample(tx, tz, this.offroadLoopSegments);
      if (main.dist < main.halfWidth + 2.6 || loop.dist < loop.halfWidth + 2.6) continue;

      const creek = this.closestCreekSample(tx, tz);
      if (creek.dist < 3.6) continue;
      if (this.isNearWaterOrCamp(tx, tz, 1.5)) continue;
      if (isPointNearRailOrStation(tx, tz, 6.2)) continue;

      const y = this.getGroundHeight(tx, tz, 0);
      // Trees thrive between foothills (0.1m) and subalpine timberline (~30m), avoiding sheer cliffs
      if (y < 0.05 || y > 31.0) continue;

      const slope = Math.abs(this.getGroundHeight(tx + 1.5, tz, 0) - y) + Math.abs(this.getGroundHeight(tx, tz + 1.5, 0) - y);
      if (slope > 1.35) continue;

      const variant = i % 3;
      const scale = 0.82 + hash2(i, 61.7) * 0.72;
      treeBatches[variant].push({
        pos: new THREE.Vector3(tx, y - 0.12, tz),
        scale,
        rotY: hash2(i, 71.1) * Math.PI * 2,
        leanX: (hash2(i, 81.3) - 0.5) * 0.08,
        leanZ: (hash2(i, 83.9) - 0.5) * 0.08
      });

      this.colliders.push({
        minX: tx - 0.45 * scale,
        maxX: tx + 0.45 * scale,
        minZ: tz - 0.45 * scale,
        maxZ: tz + 0.45 * scale,
        minY: y - 0.5,
        maxY: y + 4.5 * scale
      });

      if (treeBatches[0].length + treeBatches[1].length + treeBatches[2].length >= 210) break;
    }

    // Add a scenic backdrop ring of pine conifers framing the Silverpine Camping Area & Pond
    // (kept clear of Silverpine Pond Halt station & the railway track corridor)
    const campRingTrees: Array<[number, number, number]> = [
      [-5.5, 72.0, 0.95], [-10.5, 79.5, 1.15], [-6.5, 100.5, 1.10], [6.5, 101.0, 1.25],
      [18.5, 100.5, 1.12], [29.5, 98.5, 1.18], [32.0, 82.0, 1.02], [32.8, 72.0, 1.12],
      [30.5, 64.5, 0.92], [-14.5, 68.0, 1.08], [-21.5, 71.5, 1.22], [-29.0, 74.0, 1.05],
      [42.5, 64.0, 1.10], [49.5, 62.5, 1.00]
    ];
    campRingTrees.forEach(([tx, tz, scale], idx) => {
      if (isPointNearRailOrStation(tx, tz, 5.8)) return;
      const y = this.getGroundHeight(tx, tz, 0.5);
      treeBatches[idx % 3].push({
        pos: new THREE.Vector3(tx, y - 0.12, tz),
        scale,
        rotY: idx * 1.9,
        leanX: 0,
        leanZ: 0
      });
      this.colliders.push({
        minX: tx - 0.45 * scale,
        maxX: tx + 0.45 * scale,
        minZ: tz - 0.45 * scale,
        maxZ: tz + 0.45 * scale,
        minY: y - 0.5,
        maxY: y + 4.5 * scale
      });
    });

    // Split conifers into 2x2 spatial quadrants with explicit bounding spheres so off-camera slopes cull cleanly
    treePrototypes.forEach((proto, v) => {
      const list = treeBatches[v];
      if (list.length === 0) return;
      const quads: Array<typeof list> = [[], [], [], []];
      list.forEach((t) => {
        const q = (t.pos.x >= 140 ? 1 : 0) + (t.pos.z >= 10 ? 2 : 0);
        quads[q].push(t);
      });
      quads.forEach((qList) => {
        if (qList.length === 0) return;
        const trunkInst = new THREE.InstancedMesh(proto.trunkGeo, barkMat, qList.length);
        const foliageInst = new THREE.InstancedMesh(proto.foliageGeo, needleMat, qList.length);
        trunkInst.castShadow = true;
        trunkInst.receiveShadow = true;
        foliageInst.castShadow = true;
        foliageInst.receiveShadow = true;

        qList.forEach((t, idx) => {
          dummy.position.copy(t.pos);
          dummy.rotation.set(t.leanX, t.rotY, t.leanZ);
          dummy.scale.setScalar(t.scale);
          dummy.updateMatrix();
          trunkInst.setMatrixAt(idx, dummy.matrix);
          foliageInst.setMatrixAt(idx, dummy.matrix);
        });
        trunkInst.instanceMatrix.needsUpdate = true;
        foliageInst.instanceMatrix.needsUpdate = true;
        trunkInst.computeBoundingBox();
        trunkInst.computeBoundingSphere();
        foliageInst.computeBoundingBox();
        foliageInst.computeBoundingSphere();
        this.shadowFloraMeshes.push(trunkInst, foliageInst);
        this.mountainPropsGroup.add(trunkInst);
        this.mountainPropsGroup.add(foliageInst);
      });
    });

    // --- 3. Wind-Swaying Alpine Grass Tufts (Instanced multi-blade curved geometry) ---
    const grassGeo = this.createAlpineGrassTuftGeo();
    const grassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      side: THREE.DoubleSide
    });
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassUniformTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;`)
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          float sway = sin(uTime * 1.9 + position.x * 2.1 + instanceMatrix[3][0] * 0.45 + instanceMatrix[3][2] * 0.35);
          transformed.x += sway * max(0.0, position.y) * 0.16;
          `
        );
    };

    const grassTransforms: THREE.Matrix4[] = [];
    for (let i = 0; i < 950; i++) {
      const gx = 54 + hash2(i * 5.3, 17.7) * 165;
      const gz = -90 + hash2(i * 6.1, 31.3) * 205;
      const main = this.closestTrailSample(gx, gz, this.mainTrailSegments);
      const loop = this.closestTrailSample(gx, gz, this.offroadLoopSegments);
      if (main.dist < main.halfWidth + 0.5 || loop.dist < loop.halfWidth + 0.5) continue;
      if (this.isNearWaterOrCamp(gx, gz, 0.0)) continue;
      if (isPointNearRailOrStation(gx, gz, 3.8)) continue;

      const y = this.getGroundHeight(gx, gz, 0);
      if (y < 0.0 || y > 26.0) continue;
      const slope = Math.abs(this.getGroundHeight(gx + 1.0, gz, 0) - y) + Math.abs(this.getGroundHeight(gx, gz + 1.0, 0) - y);
      if (slope > 0.7) continue;

      dummy.position.set(gx, y - 0.04, gz);
      dummy.rotation.set(0, hash2(i, 41.1) * Math.PI * 2, 0);
      const gs = 0.75 + hash2(i, 53.7) * 0.85;
      dummy.scale.set(gs, gs * (0.8 + hash2(i, 67.3) * 0.6), gs);
      dummy.updateMatrix();
      grassTransforms.push(dummy.matrix.clone());
      if (grassTransforms.length >= 480) break;
    }

    if (grassTransforms.length > 0) {
      // Split alpine grass into 2x2 spatial chunks with explicit bounding spheres (prevents culling failure)
      const grassQuads: THREE.Matrix4[][] = [[], [], [], []];
      const posTmp = new THREE.Vector3();
      for (let i = 0; i < grassTransforms.length; i++) {
        posTmp.setFromMatrixPosition(grassTransforms[i]);
        const q = (posTmp.x >= 136 ? 1 : 0) + (posTmp.z >= 10 ? 2 : 0);
        grassQuads[q].push(grassTransforms[i]);
      }
      grassQuads.forEach((qList) => {
        if (qList.length === 0) return;
        const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, qList.length);
        grassInst.receiveShadow = true;
        qList.forEach((m, idx) => grassInst.setMatrixAt(idx, m));
        grassInst.instanceMatrix.needsUpdate = true;
        grassInst.computeBoundingBox();
        grassInst.computeBoundingSphere();
        this.grassMeshes.push(grassInst);
        this.mountainPropsGroup.add(grassInst);
      });
    }
  }

  /**
   * Sculpted craggy granite boulder using subdivided icosahedron + fracture plane cleavage + 3D noise + crevice AO.
   */
  private createSculptedBoulderGeo(seed: number): THREE.BufferGeometry {
    const base = new THREE.IcosahedronGeometry(1, 3);
    const geo = base.index ? base.toNonIndexed() : base;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    // Generate 5 random cleavage planes to give realistic angular granite facets
    const planes: Array<{ nx: number; ny: number; nz: number; d: number }> = [];
    for (let p = 0; p < 5; p++) {
      const a = hash2(seed * 13 + p, 1.7) * Math.PI * 2;
      const b = (hash2(seed * 17 + p, 9.3) - 0.3) * 1.4;
      const v = new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)).normalize();
      planes.push({ nx: v.x, ny: v.y, nz: v.z, d: 0.62 + hash2(seed * 7 + p, 3.1) * 0.28 });
    }

    const cDark = new THREE.Color(0x475569);
    const cMid = new THREE.Color(0x717882);
    const cLichen = new THREE.Color(0x8a9581);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);

      // Planar cleavage cuts
      for (const pl of planes) {
        const proj = vx * pl.nx + vy * pl.ny + vz * pl.nz;
        if (proj > pl.d) {
          const excess = (proj - pl.d) * 0.85;
          vx -= pl.nx * excess;
          vy -= pl.ny * excess;
          vz -= pl.nz * excess;
        }
      }

      // Multi-frequency rocky surface perturbation + subtle strata
      const n = fbm(vx * 2.1 + seed * 3.7, vz * 2.1 - vy * 1.5, 3);
      const strata = Math.sin(vy * 8.0 + seed) * 0.04;
      const radial = 1.0 + n * 0.22 + strata;
      vx *= radial;
      vy *= radial;
      vz *= radial;

      // Flatten base slightly so boulders sit anchored in ground
      if (vy < -0.55) vy = -0.55 + (vy + 0.55) * 0.35;

      pos.setXYZ(i, vx, vy, vz);

      const ao = smoothstep(0.65, 1.25, Math.hypot(vx, vy, vz));
      tmp.copy(cDark).lerp(cMid, ao);
      if (vy > 0.28) {
        tmp.lerp(cLichen, smoothstep(0.28, 0.72, vy) * 0.45);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Builds a curved, root-flared trunk + multi-tier drooping scalloped pine boughs (zero basic cones!).
   */
  private createOrganicConiferParts(variant: number): {
    trunkGeo: THREE.BufferGeometry;
    foliageGeo: THREE.BufferGeometry;
  } {
    const height = 6.2 + variant * 1.1;
    const baseRadius = 0.24 + variant * 0.03;

    // 1. Curved organic tapered trunk with root flare
    const trunkPos: number[] = [];
    const trunkUV: number[] = [];
    const trunkIdx: number[] = [];
    const rings = 12;
    const segs = 9;

    for (let r = 0; r <= rings; r++) {
      const t = r / rings;
      const y = t * height * 0.88;
      // Root buttress flare near base
      const flare = t < 0.14 ? 1.0 + Math.pow(1.0 - t / 0.14, 2) * 0.65 : 1.0;
      const rad = baseRadius * (1.0 - t * 0.86) * flare;
      const bendX = Math.sin(t * 2.4 + variant * 1.7) * 0.16 * t;
      const bendZ = Math.cos(t * 1.9 + variant * 2.3) * 0.12 * t;

      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const lobe = t < 0.18 ? 1.0 + Math.sin(a * 4.0) * 0.12 * (1.0 - t / 0.18) : 1.0;
        trunkPos.push(
          bendX + Math.cos(a) * rad * lobe,
          y,
          bendZ + Math.sin(a) * rad * lobe
        );
        trunkUV.push(s / segs, t * 3.0);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * (segs + 1) + s;
        const b = a + 1;
        const c = a + (segs + 1);
        const d = c + 1;
        trunkIdx.push(a, b, c, b, d, c);
      }
    }
    const trunkGeo = new THREE.BufferGeometry();
    trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(trunkPos, 3));
    trunkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(trunkUV, 2));
    trunkGeo.setIndex(trunkIdx);
    trunkGeo.computeVertexNormals();

    // 2. Layered drooping scalloped pine bough whorls (custom arched frond ribs + vertex shading)
    const folPos: number[] = [];
    const folCol: number[] = [];
    const folIdx: number[] = [];
    const cInner = new THREE.Color(0x112d1a);
    const cMid = new THREE.Color(0x1f4e2a);
    const cTip = new THREE.Color(0x366d34);
    const tmp = new THREE.Color();

    const tiers = 7 + (variant % 2);
    let vCursor = 0;

    for (let tier = 0; tier < tiers; tier++) {
      const t = tier / (tiers - 1);
      const tierY = height * (0.24 + t * 0.68);
      const bendX = Math.sin(t * 2.4 + variant * 1.7) * 0.16 * t;
      const bendZ = Math.cos(t * 1.9 + variant * 2.3) * 0.12 * t;
      const tierRadius = (2.15 - t * 1.68) * (0.92 + (variant === 1 ? 0.1 : 0));
      const boughs = Math.max(5, Math.round(9 - t * 3.5));

      for (let b = 0; b < boughs; b++) {
        const baseAngle = (b / boughs) * Math.PI * 2 + tier * 0.65 + variant * 0.9;
        const boughLen = tierRadius * (0.85 + hash2(tier * 13 + b, variant + 3) * 0.34);
        const boughWidth = boughLen * 0.44;
        const droop = (0.34 - t * 0.18) * boughLen;

        // Build each drooping bough as a 3-segment curved, V-creased foliage frond fan
        const segLen = 3;
        const rowStart = vCursor;
        const dirX = Math.cos(baseAngle);
        const dirZ = Math.sin(baseAngle);
        const sideX = -dirZ;
        const sideZ = dirX;

        for (let sl = 0; sl <= segLen; sl++) {
          const lt = sl / segLen;
          const dist = lt * boughLen;
          // Arch downward then flick slightly up at the needle tip
          const archY = -droop * Math.sin(lt * Math.PI * 0.72) + Math.pow(lt, 3) * 0.12 * boughLen;
          const width = boughWidth * Math.sin(Math.max(0.08, lt) * Math.PI * 0.85) * (1.0 - lt * 0.35);

          // Left wing, center spine, right wing
          const cx = bendX + dirX * dist;
          const cy = tierY + archY;
          const cz = bendZ + dirZ * dist;

          const jitter = (hash2(tier * 31 + b, sl * 7 + variant) - 0.5) * 0.12;
          folPos.push(cx - sideX * width, cy - width * 0.22 + jitter, cz - sideZ * width);
          folPos.push(cx, cy + 0.08, cz);
          folPos.push(cx + sideX * width, cy - width * 0.22 - jitter, cz + sideZ * width);

          tmp.copy(cInner).lerp(cMid, Math.min(1, lt * 1.4)).lerp(cTip, Math.max(0, lt - 0.35) * 1.3);
          const tipTint = 0.85 + hash2(b, tier) * 0.25;
          for (let k = 0; k < 3; k++) {
            const shade = k === 1 ? 1.05 : 0.92;
            folCol.push(tmp.r * shade * tipTint, tmp.g * shade * tipTint, tmp.b * shade * tipTint);
          }
          vCursor += 3;
        }

        for (let sl = 0; sl < segLen; sl++) {
          const r0 = rowStart + sl * 3;
          const r1 = r0 + 3;
          // Left half & right half triangles
          folIdx.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
          folIdx.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
        }
      }
    }

    // Crown leader cluster at top
    const topY = height * 0.94;
    const crownBase = vCursor;
    folPos.push(0, topY + 0.65, 0);
    folCol.push(cTip.r, cTip.g, cTip.b);
    vCursor++;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      folPos.push(Math.cos(a) * 0.36, topY - 0.18, Math.sin(a) * 0.36);
      folCol.push(cMid.r, cMid.g, cMid.b);
      vCursor++;
    }
    for (let k = 0; k < 5; k++) {
      folIdx.push(crownBase, crownBase + 1 + k, crownBase + 1 + ((k + 1) % 5));
    }

    const foliageGeo = new THREE.BufferGeometry();
    foliageGeo.setAttribute('position', new THREE.Float32BufferAttribute(folPos, 3));
    foliageGeo.setAttribute('color', new THREE.Float32BufferAttribute(folCol, 3));
    foliageGeo.setIndex(folIdx);
    foliageGeo.computeVertexNormals();

    return { trunkGeo, foliageGeo };
  }

  /**
   * Curved multi-blade alpine grass tuft geometry with warm olive-to-gold gradient.
   */
  private createAlpineGrassTuftGeo(): THREE.BufferGeometry {
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const cRoot = new THREE.Color(0x365314);
    const cBlade = new THREE.Color(0x65872a);
    const cTip = new THREE.Color(0xa3a642);
    const tmp = new THREE.Color();

    const blades = 10;
    let cursor = 0;
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * Math.PI * 2 + hash2(b, 3.1) * 0.4;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const sx = -dz;
      const sz = dx;

      const ox = dx * 0.12;
      const oz = dz * 0.12;
      const h = 0.38 + hash2(b, 7.9) * 0.32;
      const lean = 0.16 + hash2(b, 13.7) * 0.22;

      // Base pair -> Mid pair -> Tip vertex
      pos.push(ox - sx * 0.045, 0, oz - sz * 0.045);
      pos.push(ox + sx * 0.045, 0, oz + sz * 0.045);
      pos.push(ox + dx * lean * 0.45 - sx * 0.03, h * 0.52, oz + dz * lean * 0.45 - sz * 0.03);
      pos.push(ox + dx * lean * 0.45 + sx * 0.03, h * 0.52, oz + dz * lean * 0.45 + sz * 0.03);
      pos.push(ox + dx * lean, h, oz + dz * lean);

      [cRoot, cRoot, cBlade, cBlade, cTip].forEach((c) => {
        tmp.copy(c);
        col.push(tmp.r, tmp.g, tmp.b);
      });

      idx.push(cursor, cursor + 1, cursor + 2);
      idx.push(cursor + 1, cursor + 3, cursor + 2);
      idx.push(cursor + 2, cursor + 3, cursor + 4);
      cursor += 5;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Grades shallow open-air rail cuttings directly beneath the ballast AND carves hollow arched openings
   * at every railway tunnel portal so zero grass or rock ever blocks tracks or tunnel mouths!
   */
  public applyRailGradingAndTunnels(rail: RailNetwork): void {
    const samples = rail.getTrackSamples();
    if (samples.length === 0) return;

    // 1. Update heightGrid along open-air rail corridor cuttings (leaves hills ABOVE tunnels untouched!)
    const cutHalfW = 2.65;
    const blendOuterW = 5.6;
    const blendSq = blendOuterW * blendOuterW;
    const modifiedChunks = new Set<number>();

    for (let cIdx = 0; cIdx < this.terrainChunks.length; cIdx++) {
      const chunk = this.terrainChunks[cIdx];
      const geo = chunk.mesh.geometry;
      const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
      const count = posAttr.count;
      let dirty = false;

      // Quick AABB pre-filter per chunk using chunk center
      for (let vi = 0; vi < count; vi++) {
        const vx = posAttr.getX(vi);
        const vy = posAttr.getY(vi);
        const vz = posAttr.getZ(vi);

        // Find nearest OPEN-AIR rail sample (skip deep tunnel interiors so hill overburden stays intact!)
        let bestDistSq = blendSq;
        let bestY = 0;
        let found = false;

        for (let i = 0; i < samples.length - 1; i++) {
          const s = samples[i];
          if (s.inTunnel) continue;
          const dx = vx - s.pos.x;
          const dz = vz - s.pos.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestY = s.pos.y - 0.16;
            found = true;
          }
        }

        if (found && vy > bestY) {
          const dist = Math.sqrt(bestDistSq);
          // Only grade modest open-air cuttings (< 2.6 m); taller ridges are handled by tunnel portals!
          if (vy - bestY < 2.9) {
            const w = 1.0 - smoothstep(cutHalfW, blendOuterW, dist);
            const newY = vy * (1.0 - w) + bestY * w;
            posAttr.setY(vi, newY);
            const ix = Math.round((vx - this.gridMinX) / this.cellSize);
            const iz = Math.round((vz - this.gridMinZ) / this.cellSize);
            if (ix >= 0 && ix < this.cols && iz >= 0 && iz < this.rows) {
              this.heightGrid[iz * this.cols + ix] = newY;
            }
            dirty = true;
          }
        }
      }

      // 2. Carve hollow openings right at every tunnel Entry & Exit portal mouth
      if (rail.tunnels.length > 0) {
        const indexAttr = geo.getIndex();
        if (indexAttr) {
          const oldIdx = indexAttr.array;
          const newIdx: number[] = [];
          let cutAnyTri = false;

          const portals = rail.tunnels.flatMap((t) => [
            { pos: t.entryPos, intoDir: t.entryTan },
            { pos: t.exitPos, intoDir: t.exitTan.clone().negate() }
          ]);

          for (let ti = 0; ti < oldIdx.length; ti += 3) {
            const a = oldIdx[ti];
            const b = oldIdx[ti + 1];
            const c = oldIdx[ti + 2];
            const cx = (posAttr.getX(a) + posAttr.getX(b) + posAttr.getX(c)) / 3;
            const cy = (posAttr.getY(a) + posAttr.getY(b) + posAttr.getY(c)) / 3;
            const cz = (posAttr.getZ(a) + posAttr.getZ(b) + posAttr.getZ(c)) / 3;

            let insideMouth = false;
            for (const p of portals) {
              const dx = cx - p.pos.x;
              const dz = cz - p.pos.z;
              const along = dx * p.intoDir.x + dz * p.intoDir.z;
              const lat = Math.abs(-dx * p.intoDir.z + dz * p.intoDir.x);
              // Drop triangles blocking the arched mouth opening right behind/at the stone headwall
              if (lat < 2.65 && along > -2.4 && along < 4.5 && cy < p.pos.y + 4.55) {
                insideMouth = true;
                break;
              }
            }
            if (insideMouth) {
              cutAnyTri = true;
            } else {
              newIdx.push(a, b, c);
            }
          }

          if (cutAnyTri) {
            geo.setIndex(newIdx);
            dirty = true;
          }
        }
      }

      if (dirty) {
        posAttr.needsUpdate = true;
        geo.computeVertexNormals();
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
        modifiedChunks.add(cIdx);
      }
    }
    void modifiedChunks;
  }

  public update(elapsedSeconds: number, delta: number, focusPos?: THREE.Vector3): void {
    const fx = focusPos ? focusPos.x : 0;
    const fz = focusPos ? focusPos.z : 0;

    // Spatial chunk streaming & distance-based shadow culling (load only visually available chunks)
    for (let i = 0; i < this.terrainChunks.length; i++) {
      const c = this.terrainChunks[i];
      const dx = c.cx - fx;
      const dz = c.cz - fz;
      const distSq = dx * dx + dz * dz;
      c.mesh.visible = distSq <= 195 * 195;
      c.mesh.castShadow = distSq <= 58 * 58;
      c.mesh.receiveShadow = distSq <= 130 * 130;
    }

    // Stream mountain flora, animated grass tufts, water bodies & camping area by proximity
    const nearMountain = fx > 24;
    const showRiver = fz > -18 || fx > -10;
    const showPond = fz > 6 && fx < 75;
    const campDx = fx - 16.0;
    const campDz = fz - 72.0;
    const campDistSq = campDx * campDx + campDz * campDz;
    const showCamp = campDistSq <= 95 * 95;

    this.mountainPropsGroup.visible = fx > -55;
    const showGrass = fx > 34;
    for (let i = 0; i < this.grassMeshes.length; i++) {
      this.grassMeshes[i].visible = showGrass;
    }
    if (this.waterMesh) {
      this.waterMesh.visible = fx > -10;
    }
    if (this.riverWaterMesh) {
      this.riverWaterMesh.visible = showRiver;
    }
    if (this.pondWaterMesh) {
      this.pondWaterMesh.visible = showPond;
    }
    if (this.pondReflector) {
      const pdx = fx - this.pond.x;
      const pdz = fz - this.pond.z;
      this.pondReflector.visible = showPond && this.planarReflectionsEnabled && (pdx * pdx + pdz * pdz <= 48 * 48);
    }
    if (this.riverWaterMaterial && showRiver) {
      this.riverWaterMaterial.uniforms.uTime.value = elapsedSeconds;
    }
    if (this.pondWaterMaterial && showPond) {
      this.pondWaterMaterial.uniforms.uTime.value = elapsedSeconds;
    }
    if (this.campingArea) {
      this.campingArea.group.visible = showCamp;
      if (showCamp && campDistSq <= 82 * 82) {
        this.campingArea.update(elapsedSeconds, delta, focusPos);
      }
    }
    const castFloraShadows = fx > 28;
    for (let i = 0; i < this.shadowFloraMeshes.length; i++) {
      this.shadowFloraMeshes[i].castShadow = castFloraShadows;
    }

    if (this.waterMaterial && this.waterMesh?.visible) {
      this.waterMaterial.uniforms.uTime.value = elapsedSeconds;
    }
    if (showRiver || showPond || this.waterMesh?.visible) {
      this.terrainUniformTime.value = elapsedSeconds;
    }
    if (nearMountain) {
      if (this.grassMeshes.length > 0 && this.grassMeshes[0].visible) {
        this.grassUniformTime.value = elapsedSeconds;
      }
      if (this.anemometerRotor) {
        this.anemometerRotor.rotation.y += delta * 3.8;
      }
    }
  }
}

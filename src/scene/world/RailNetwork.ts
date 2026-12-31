import * as THREE from 'three';
import { Textures } from '../Textures';
import { createInstancedPropBatch, PropInstanceTransform } from './LODAndBatching';

export interface RailStationAnchor {
  id: string;
  name: string;
  subtitle: string;
  accentHex: string;
  bodyColor: number;
  roofColor: number;
  /** Exact world position of track centerline directly in front of the station platform */
  trackPos: THREE.Vector3;
  /** Forward unit tangent along the rail loop (direction a future train travels) */
  tangent: THREE.Vector3;
  /** Outward side (+1 right / -1 left) where the station platform sits */
  platformSide: 1 | -1;
  /** Distance along the loop [0, totalLength) where a future train should stop */
  trackDistance: number;
  /** Heading yaw (radians) aligned with tangent */
  heading: number;
}

export interface RailTunnelSpan {
  id: string;
  name: string;
  startIdx: number;
  endIdx: number;
  startDist: number;
  endDist: number;
  entryPos: THREE.Vector3;
  entryTan: THREE.Vector3;
  exitPos: THREE.Vector3;
  exitTan: THREE.Vector3;
}

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  heading: number;
}

/**
 * REALISTIC LOW-ELEVATION SCENIC RAILWAY LOOP
 *
 * Civil-engineering design:
 *  - Entire loop stays grounded between y = 0.26 m and y = 2.25 m (gentle grade <= ~4.3%).
 *  - NO climbing 25 m cliffs, NO floating stations, NO giant skyscraper viaducts in the city!
 *  - Bores straight THROUGH hills via vaulted stone/concrete tunnels with arched portals & lights.
 *  - Uses compact low-level steel/stone bridges strictly for river dips & slight contour drops.
 *
 * Draw-call budget across the entire ~515 m loop:
 *  - Ballast ribbon:          1 draw call
 *  - Twin steel rails:        2 draw calls
 *  - Wooden sleepers:         1 InstancedMesh draw call
 *  - Low-level bridge parts:  <= 4 InstancedMesh draw calls (only over river/contour dips)
 *  - Tunnel liners + lights:  ~2 draw calls per tunnel + stone arched portals
 *  - Signal / lamp masts:     1 InstancedMesh draw call
 *
 * Future trains can simply call `railNetwork.sampleAt(distance)` every frame.
 */
export interface LevelCrossingDef {
  id: string;
  label: string;
  x: number;
  z: number;
  roadWidth: number;
  /** Direction the ROAD travels (radians around Y; 0 = +Z, PI/2 = +X) */
  roadHeading: number;
  /** Road surface elevation beneath the crossing (0.0 for flat city streets) */
  baseY?: number;
  /** Optional length of the local -Z approach ramp (defaults to 4.8 m) */
  westRampLen?: number;
  /** Optional length of the local +Z approach ramp (defaults to 4.8 m) */
  eastRampLen?: number;
  /** Optional world Y at the outer end of the local -Z approach ramp (defaults to baseY + 0.03) */
  westEndY?: number;
  /** Optional world Y at the outer end of the local +Z approach ramp (defaults to baseY + 0.03) */
  eastEndY?: number;
}

export const LEVEL_CROSSING_DEFS: LevelCrossingDef[] = [
  { id: 'crossing_south', label: 'SOUTH BAY CROSSING', x: 36.0, z: -70.0, roadWidth: 9.6, roadHeading: 0 },
  {
    id: 'crossing_east',
    label: 'OAKRIDGE RAIL CROSSING',
    x: 57.0,
    z: 24.3,
    roadWidth: 7.4,
    roadHeading: Math.PI / 2,
    baseY: 0.86,
    westRampLen: 7.5,
    westEndY: 0.08,
    eastRampLen: 4.8,
    eastEndY: 1.85
  }
];

export const RAIL_CONTROL_POINTS: Array<[number, number, number]> = [
  // Station 1: Auto Gallery Central (flat ground beside showroom & South Bay Crossing)
  [-4.0, 0.26, -70.0],
  [18.0, 0.26, -70.0],
  [40.0, 0.26, -70.0],
  // Curve into Southeast Ridge Tunnel #1 (bores straight through the 4.5-6.5 m hill!)
  [56.0, 0.45, -67.0],
  [70.0, 0.85, -56.0],
  [76.0, 1.25, -40.0],
  [70.0, 1.48, -22.0],
  // Clean open valley track past East Riverside (no cramped station blocking the curve!)
  [62.0, 1.45, -4.0],
  [58.0, 1.38, 12.0],
  // Flush Oakridge East Crossing (clear of Trailhead arch x=46.5 & Canyon Bridge x=61.8+)
  [57.0, 1.28, 24.2],
  // Low-level river bridge across Silverpine River / Canyon Creek confluence
  [59.0, 1.55, 42.0],
  [59.0, 1.72, 56.0],
  // Curve into Silverpine Knoll Tunnel #2 (bores straight through the 4.5-6.0 m hill!)
  [51.0, 1.88, 72.0],
  [41.0, 2.00, 84.0],
  [28.0, 2.08, 91.0],
  // Station 3: Silverpine Pond Halt (level lakeside terrace behind Pinecrest Pond)
  [16.0, 2.10, 92.0],
  [6.0, 2.10, 92.0],
  [-14.0, 2.10, 92.0],
  // Grand sweeping Western Express arc pulled wide around the entire city!
  [-48.0, 2.08, 90.0],
  [-86.0, 1.85, 82.0],
  [-114.0, 1.20, 62.0],
  [-124.0, 0.50, 34.0],
  // Station 2: Westside Central (west of LOT_W3/LOT_W4, directly facing Westside Station Ave!)
  [-124.0, 0.28, 10.0],
  [-124.0, 0.28, -6.5],
  [-124.0, 0.28, -24.0],
  // Wide sweeping South-West return curve clear of LOT_S1/S2 & Auto Gallery Station Rd
  [-120.0, 0.26, -50.0],
  [-102.0, 0.26, -72.0],
  [-72.0, 0.26, -80.0],
  [-40.0, 0.26, -78.0],
  [-18.0, 0.26, -72.0]
];

const RAIL_STATION_KEEP_OUT: Array<[number, number, number]> = [
  [18.0, -65.4, 15.5],   // Auto Gallery Central
  [-119.3, -6.5, 15.5],  // Westside Central (platform faces East toward Westside Station Ave!)
  [6.0, 87.3, 16.0]      // Silverpine Pond Halt
];

let _cachedExclusionPts: THREE.Vector3[] | null = null;
function getRailExclusionPoints(): THREE.Vector3[] {
  if (!_cachedExclusionPts) {
    const c = new THREE.CatmullRomCurve3(
      RAIL_CONTROL_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      true,
      'catmullrom',
      0.42
    );
    _cachedExclusionPts = c.getPoints(260);
  }
  return _cachedExclusionPts;
}

/**
 * Returns true if (x, z) lies inside the railway track corridor or any station platform keep-out zone.
 * Used by MountainOffroad so zero trees, boulders, or grass tufts ever spawn on tracks or platforms.
 */
export function isPointNearRailOrStation(x: number, z: number, trackPad: number = 5.4): boolean {
  for (let i = 0; i < RAIL_STATION_KEEP_OUT.length; i++) {
    const [sx, sz, r] = RAIL_STATION_KEEP_OUT[i];
    const dx = x - sx;
    const dz = z - sz;
    if (dx * dx + dz * dz <= r * r) return true;
  }
  const pts = getRailExclusionPoints();
  const padSq = trackPad * trackPad;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz <= padSq) return true;
  }
  return false;
}

interface InternalSample {
  pos: THREE.Vector3;
  tan: THREE.Vector3;
  right: THREE.Vector3;
  dist: number;
  groundY: number;
  inTunnel: boolean;
}

export class RailNetwork {
  public readonly group: THREE.Group = new THREE.Group();
  public readonly curve: THREE.CatmullRomCurve3;
  public totalLength: number;
  public readonly stations: RailStationAnchor[] = [];
  public readonly tunnels: RailTunnelSpan[] = [];
  public readonly trackGauge = 1.435; // Standard gauge (m)
  public readonly bedHalfWidth = 1.72;

  private readonly samples: InternalSample[] = [];
  private readonly sampleCount = 380;
  private readonly groundHeightFn: (x: number, z: number, currentY?: number) => number;
  public bridgeDeckSegments = 0;
  public maxBridgeClearance = 0;
  public maxHillOverburden = 0;
  public maxGrade = 0;

  // Waypoint specs for the 3 grounded themed stations
  private readonly stationDefs: Array<{
    id: string;
    name: string;
    subtitle: string;
    accentHex: string;
    bodyColor: number;
    roofColor: number;
    targetX: number;
    targetZ: number;
    platformSide: 1 | -1;
  }> = [
    {
      id: 'rail_station_showroom',
      name: 'AUTO GALLERY CENTRAL',
      subtitle: 'SOUTH BAY • SHOWROOM LINE',
      accentHex: '#38BDF8',
      bodyColor: 0x1e293b,
      roofColor: 0x0284c7,
      targetX: 12.4,
      targetZ: -70.0,
      platformSide: 1 // North side (z ~ -65.35, clear 2.2m gap before South Bay Crossing!)
    },
    {
      id: 'rail_station_west',
      name: 'WESTSIDE CENTRAL',
      subtitle: 'WEST DISTRICT • EXPRESS LINE',
      accentHex: '#F59E0B',
      bodyColor: 0x1e293b,
      roofColor: 0x0f766e,
      targetX: -124.0,
      targetZ: -6.5,
      platformSide: 1 // East side (x ~ -119.35, opens directly onto Westside Station Ave & empty lots!)
    },
    {
      id: 'rail_station_pond',
      name: 'SILVERPINE POND HALT',
      subtitle: 'LAKESIDE • CAMPING RESERVE',
      accentHex: '#4ADE80',
      bodyColor: 0x4b3626,
      roofColor: 0x334155,
      targetX: 6.0,
      targetZ: 92.0,
      platformSide: -1 // South side (z ~ 87.35, looks across Pinecrest Pond & camping tents)
    }
  ];

  // Thresholds for tunneling vs low-level contour bridges
  private readonly TUNNEL_MIN_OVERBURDEN = 1.35;
  private readonly BRIDGE_MIN_CLEARANCE = 0.95;

  constructor(
    scene: THREE.Scene,
    groundHeightFn: (x: number, z: number, currentY?: number) => number
  ) {
    this.groundHeightFn = groundHeightFn;
    this.group.name = 'SilverpineRailNetwork';

    const controlPoints = RAIL_CONTROL_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.42);
    this.totalLength = this.curve.getLength();

    this.precomputeSamples();
    this.detectTunnelSpans();
    this.resolveStationAnchors();
    this.buildBallastAndRails();
    this.buildInstancedSleepersAndBridges();
    this.buildTunnelsAndPortals();

    scene.add(this.group);
  }

  private precomputeSamples(): void {
    const rawPos: THREE.Vector3[] = [];
    const groundAt: number[] = [];

    for (let i = 0; i <= this.sampleCount; i++) {
      const u = i / this.sampleCount;
      const p = this.curve.getPointAt(u);
      // Keep the engineered low-elevation grade directly (never force track up over hills!)
      p.y = Math.max(0.24, p.y);
      const g = this.groundHeightFn(p.x, p.z, p.y);
      rawPos.push(p);
      groundAt.push(g);
    }

    // Light vertical smoothing only (keeps track smooth and respects exact low station grades!)
    const smoothedY = rawPos.map((p) => p.y);
    for (let pass = 0; pass < 3; pass++) {
      const prevY = smoothedY.slice();
      for (let i = 0; i < this.sampleCount; i++) {
        const a = prevY[(i - 1 + this.sampleCount) % this.sampleCount];
        const b = prevY[i];
        const c = prevY[(i + 1) % this.sampleCount];
        smoothedY[i] = (a + b * 2 + c) * 0.25;
      }
      smoothedY[this.sampleCount] = smoothedY[0];
    }

    const up = new THREE.Vector3(0, 1, 0);
    let accDist = 0;
    let prev: THREE.Vector3 | null = null;
    this.maxGrade = 0;
    this.maxHillOverburden = 0;

    for (let i = 0; i <= this.sampleCount; i++) {
      const pos = rawPos[i].clone();
      pos.y = smoothedY[i];
      const nextPos = rawPos[(i + 1) % this.sampleCount];
      const prevPos = rawPos[(i - 1 + this.sampleCount) % this.sampleCount];
      const nextY = smoothedY[(i + 1) % this.sampleCount];
      const prevY = smoothedY[(i - 1 + this.sampleCount) % this.sampleCount];
      const tan = new THREE.Vector3(
        nextPos.x - prevPos.x,
        nextY - prevY,
        nextPos.z - prevPos.z
      ).normalize();
      const right = new THREE.Vector3().crossVectors(tan, up).normalize();
      if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
      if (prev) {
        const dSeg = pos.distanceTo(prev);
        accDist += dSeg;
        const hd = Math.hypot(pos.x - prev.x, pos.z - prev.z);
        if (hd > 0.05) {
          const grade = Math.abs(pos.y - prev.y) / hd;
          if (grade > this.maxGrade) this.maxGrade = grade;
        }
      }
      const gY = groundAt[i];
      const overburden = gY - pos.y;
      if (overburden > this.maxHillOverburden) this.maxHillOverburden = overburden;

      this.samples.push({
        pos,
        tan,
        right,
        dist: accDist,
        groundY: gY,
        inTunnel: overburden > this.TUNNEL_MIN_OVERBURDEN
      });
      prev = pos;
    }

    if (this.samples.length > 0) {
      this.totalLength = this.samples[this.samples.length - 1].dist;
    }

    // Keep spline synchronized with smoothed sample heights so future trains ride smoothly on rails
    const exactPts = this.samples.slice(0, this.sampleCount).filter((_, idx) => idx % 4 === 0).map((s) => s.pos.clone());
    if (exactPts.length >= 4) {
      this.curve.points = exactPts;
      this.curve.updateArcLengths();
      this.totalLength = this.curve.getLength();
      let dAcc = 0;
      for (let i = 0; i <= this.sampleCount; i++) {
        if (i > 0) dAcc += this.samples[i].pos.distanceTo(this.samples[i - 1].pos);
        this.samples[i].dist = dAcc;
      }
      this.totalLength = this.samples[this.samples.length - 1].dist;
    }
  }

  /**
   * Groups contiguous hill-piercing samples into clean mountain tunnel spans with portals.
   */
  private detectTunnelSpans(): void {
    const flags = this.samples.slice(0, this.sampleCount).map((s) => s.inTunnel);

    // Bridge tiny open-air dips (< 5 samples) inside the same hillside
    const avgStep = this.totalLength / this.sampleCount;
    const maxGapSamples = Math.max(2, Math.round(7.5 / avgStep));
    for (let i = 0; i < this.sampleCount; i++) {
      if (!flags[i]) continue;
      for (let g = 1; g <= maxGapSamples; g++) {
        const nextIdx = (i + g) % this.sampleCount;
        if (flags[nextIdx]) {
          for (let f = 1; f < g; f++) flags[(i + f) % this.sampleCount] = true;
          break;
        }
      }
    }

    // Extract contiguous spans (ignoring tiny non-hill blips < 10 m)
    const minLenSamples = Math.max(4, Math.round(10.0 / avgStep));
    const names = [
      'SOUTHEAST RIDGE TUNNEL',
      'SILVERPINE KNOLL TUNNEL',
      'FOOTHILL PASS TUNNEL'
    ];
    let i = 0;
    let tCount = 0;
    while (i < this.sampleCount) {
      if (!flags[i]) {
        i++;
        continue;
      }
      const startIdx = i;
      while (i < this.sampleCount && flags[i]) i++;
      const endIdx = i - 1;
      if (endIdx - startIdx + 1 >= minLenSamples) {
        // Ensure every sample inside the span is marked inTunnel
        for (let k = startIdx; k <= endIdx; k++) {
          this.samples[k].inTunnel = true;
        }
        const sStart = this.samples[startIdx];
        const sEnd = this.samples[endIdx];
        this.tunnels.push({
          id: `rail_tunnel_${tCount + 1}`,
          name: names[tCount % names.length],
          startIdx,
          endIdx,
          startDist: sStart.dist,
          endDist: sEnd.dist,
          entryPos: sStart.pos.clone(),
          entryTan: sStart.tan.clone(),
          exitPos: sEnd.pos.clone(),
          exitTan: sEnd.tan.clone()
        });
        tCount++;
      } else {
        for (let k = startIdx; k <= endIdx; k++) {
          this.samples[k].inTunnel = false;
        }
      }
    }
    // Keep wrapped final sample synced with sample 0
    if (this.samples.length > this.sampleCount) {
      this.samples[this.sampleCount].inTunnel = this.samples[0].inTunnel;
    }
  }

  /**
   * Read-only sample list used by MountainOffroad to grade open-air railway cuts & cut tunnel mouths.
   */
  public getTrackSamples(): ReadonlyArray<{
    pos: THREE.Vector3;
    tan: THREE.Vector3;
    right: THREE.Vector3;
    dist: number;
    inTunnel: boolean;
  }> {
    return this.samples;
  }

  /**
   * Returns true if world coordinate (x, z) lies inside any railway tunnel bore.
   */
  public isInsideTunnel(x: number, z: number): boolean {
    const padSq = 2.6 * 2.6;
    for (const s of this.samples) {
      if (!s.inTunnel) continue;
      const dx = x - s.pos.x;
      const dz = z - s.pos.z;
      if (dx * dx + dz * dz <= padSq) return true;
    }
    return false;
  }

  private resolveStationAnchors(): void {
    for (const def of this.stationDefs) {
      let bestIdx = 0;
      let bestDistSq = Infinity;
      for (let i = 0; i < this.samples.length - 1; i++) {
        const p = this.samples[i].pos;
        const dx = p.x - def.targetX;
        const dz = p.z - def.targetZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      const s = this.samples[bestIdx];
      this.stations.push({
        id: def.id,
        name: def.name,
        subtitle: def.subtitle,
        accentHex: def.accentHex,
        bodyColor: def.bodyColor,
        roofColor: def.roofColor,
        trackPos: s.pos.clone(),
        tangent: s.tan.clone(),
        platformSide: def.platformSide,
        trackDistance: s.dist,
        heading: Math.atan2(s.tan.x, s.tan.z)
      });
    }
  }

  /**
   * Public future-train API: sample exact position, tangent, right vector & yaw at any loop distance.
   */
  public sampleAt(distance: number): TrackSample {
    const len = this.totalLength;
    let d = distance % len;
    if (d < 0) d += len;
    const u = d / len;
    const position = this.curve.getPointAt(u);
    const tangent = this.curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
    return {
      position,
      tangent,
      right,
      heading: Math.atan2(tangent.x, tangent.z)
    };
  }

  /**
   * Returns trackbed or station platform surface height when a player or vehicle steps onto the rail corridor.
   */
  /**
   * Returns exact walkable surface elevation on any railway station platform, solid end ramp,
   * front approach staircase, or arrival apron (checked BEFORE town roads so buried roadboxes
   * never drop players underneath elevated stairs or platforms!).
   */
  public getStationSurfaceHeight(x: number, z: number): number | null {
    for (const st of this.stations) {
      const dx = x - st.trackPos.x;
      const dz = z - st.trackPos.z;
      const along = dx * st.tangent.x + dz * st.tangent.z;
      const rx = -st.tangent.z;
      const rz = st.tangent.x;
      const side = (dx * rx + dz * rz) * st.platformSide;
      // Elevated platform deck (exact span matching 6.54 m wide x 22.4 m long coping cap)
      if (side >= 1.38 && side <= 7.95 && Math.abs(along) <= 11.22) {
        return st.trackPos.y + 0.72;
      }
      // Solid sloped access ramps on both ends of the platform (11.2 m .. 16.4 m)
      if (side >= 1.65 && side <= 7.65 && Math.abs(along) > 11.22 && Math.abs(along) <= 16.42) {
        const t = 1 - (Math.abs(along) - 11.22) / 5.2;
        return st.trackPos.y + 0.72 * Math.max(0, t);
      }
      // Front center approach staircase on the city/road-facing side (side 7.90 .. 10.50)
      if (side > 7.90 && side <= 10.55 && Math.abs(along) <= 2.48) {
        const t = Math.min(1, Math.max(0, (side - 7.90) / 2.60));
        return st.trackPos.y + 0.72 * (1 - t);
      }
    }
    return null;
  }

  /**
   * Returns exact walkable elevation on railroad level-crossing aprons and sloped approach ramps
   * so players and vehicles ride flush over the crossing instead of sinking to town road level (0.03 m).
   */
  public getLevelCrossingSurfaceHeight(x: number, z: number): number | null {
    const apronHalfLen = 2.3;
    for (const xing of LEVEL_CROSSING_DEFS) {
      const dx = x - xing.x;
      const dz = z - xing.z;
      const c = Math.cos(xing.roadHeading);
      const s = Math.sin(xing.roadHeading);
      // Inverse Y-rotation into local crossing coordinates (local Z = road direction, local X = across road)
      const localX = dx * c - dz * s;
      const localZ = dx * s + dz * c;
      const absZ = Math.abs(localZ);
      const halfW = xing.roadWidth * 0.5 + 0.2;
      const westRampLen = xing.westRampLen ?? 4.8;
      const eastRampLen = xing.eastRampLen ?? 4.8;
      const isEast = localZ > 0;
      const rampLen = isEast ? eastRampLen : westRampLen;
      if (Math.abs(localX) > halfW || absZ > apronHalfLen + rampLen) continue;

      const baseY = xing.baseY ?? 0.0;
      const trackH = this.getTrackbedHeightAt(xing.x, xing.z) ?? (baseY + 0.42);
      // Deck top sits flush 1 cm beneath the steel rail running head (p.y + 0.285)!
      const relPeakY = Math.max(0.11, trackH - baseY + 0.045);
      const deckTopY = baseY + relPeakY + 0.09;
      // Apron deck spans [-2.3, +2.3] at exact box top; ramps slope smoothly to each side's target endY
      if (absZ <= apronHalfLen) {
        return deckTopY;
      }
      const endY = isEast ? (xing.eastEndY ?? (baseY + 0.03)) : (xing.westEndY ?? (baseY + 0.03));
      const t = 1 - (absZ - apronHalfLen) / rampLen;
      return endY + (deckTopY - endY) * Math.max(0, Math.min(1, t));
    }
    return null;
  }

  private getTrackbedHeightAt(x: number, z: number): number | null {
    let bestSq = 3.2 * 3.2;
    let bestY: number | null = null;
    for (let i = 0; i < this.samples.length - 1; i++) {
      const p = this.samples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestSq) {
        bestSq = dSq;
        bestY = p.y + 0.14;
      }
    }
    return bestY;
  }

  public getSupportHeight(x: number, z: number): number | null {
    // 1. Check station platforms, end ramps & front approach staircases first
    const stationH = this.getStationSurfaceHeight(x, z);
    if (stationH !== null) return stationH;

    // 2. Check level-crossing aprons & approach ramps
    const xingH = this.getLevelCrossingSurfaceHeight(x, z);
    if (xingH !== null) return xingH;

    // 3. Quick trackbed check
    let bestSq = 2.1 * 2.1;
    let bestY: number | null = null;
    for (let i = 0; i < this.samples.length - 1; i++) {
      const p = this.samples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestSq) {
        bestSq = dSq;
        bestY = p.y + 0.14;
      }
    }
    return bestY;
  }

  private buildBallastAndRails(): void {
    const ballastMat = Textures.buildPBRMaterial(
      { color: 0xe2ddd4, roughness: 0.96, metalness: 0.02, side: THREE.DoubleSide },
      Textures.createRailBallastTexture(1, 1),
      { normalStrength: 2.8, minRough: 0.80, maxRough: 0.98 }
    );
    const railSteelMat = Textures.buildPBRMaterial(
      { color: 0xe8edf5, roughness: 0.34, metalness: 0.82 },
      Textures.createRailSteelTexture(1, 1),
      { normalStrength: 1.15, minRough: 0.22, maxRough: 0.68 }
    );

    // 1. Trapezoidal crushed-gravel ballast embankment (world-scaled UVs with oil/rust center band!)
    const ballastGeo = this.buildProfileRibbon([
      [-this.bedHalfWidth - 1.25, -0.82],
      [-this.bedHalfWidth, 0.035],
      [this.bedHalfWidth, 0.035],
      [this.bedHalfWidth + 1.25, -0.82]
    ], 0.42);
    const ballastMesh = new THREE.Mesh(ballastGeo, ballastMat);
    ballastMesh.name = 'RailBallastEmbankment';
    ballastMesh.receiveShadow = true;
    this.group.add(ballastMesh);

    // 2. Authentic flanged Vignoles I-profile twin steel rails (foot flange -> rusty web -> burnished crown)
    const hg = this.trackGauge * 0.5;
    for (const side of [-1, 1]) {
      const cx = side * hg;
      const railGeo = this.buildProfileRibbon([
        [cx - 0.072, 0.135],
        [cx - 0.068, 0.155],
        [cx - 0.028, 0.165],
        [cx - 0.026, 0.245],
        [cx - 0.046, 0.252],
        [cx - 0.044, 0.285],
        [cx + 0.044, 0.285],
        [cx + 0.046, 0.252],
        [cx + 0.026, 0.245],
        [cx + 0.028, 0.165],
        [cx + 0.068, 0.155],
        [cx + 0.072, 0.135]
      ], 0.55);
      const railMesh = new THREE.Mesh(railGeo, railSteelMat);
      railMesh.name = side < 0 ? 'RailSteelLeft' : 'RailSteelRight';
      railMesh.castShadow = true;
      railMesh.receiveShadow = true;
      this.group.add(railMesh);
    }
  }

  private buildProfileRibbon(
    profile: Array<[number, number]>,
    uvScaleLen: number,
    startIdx: number = 0,
    endIdx: number = this.samples.length - 1
  ): THREE.BufferGeometry {
    const pCount = profile.length;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const count = endIdx - startIdx + 1;
    for (let k = 0; k < count; k++) {
      const s = this.samples[startIdx + k];
      for (let j = 0; j < pCount; j++) {
        const [rx, ry] = profile[j];
        positions.push(
          s.pos.x + s.right.x * rx,
          s.pos.y + ry,
          s.pos.z + s.right.z * rx
        );
        uvs.push(j / (pCount - 1), s.dist * uvScaleLen);
      }
      if (k < count - 1) {
        const aBase = k * pCount;
        const bBase = (k + 1) * pCount;
        for (let j = 0; j < pCount - 1; j++) {
          const a0 = aBase + j;
          const a1 = aBase + j + 1;
          const b0 = bBase + j;
          const b1 = bBase + j + 1;
          indices.push(a0, b0, a1, a1, b0, b1);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private buildInstancedSleepersAndBridges(): void {
    const sleeperMat = Textures.buildPBRMaterial(
      { color: 0xccb8a3, roughness: 0.92 },
      Textures.createRailSleeperTexture(1, 1),
      { normalStrength: 2.3, minRough: 0.72, maxRough: 0.96 }
    );
    const tiePlateMat = new THREE.MeshStandardMaterial({
      color: 0x3b2f2a,
      roughness: 0.62,
      metalness: 0.74
    });
    const pierMat = Textures.buildPBRMaterial(
      { color: 0x9ca3af, roughness: 0.88 },
      Textures.createGraniteRockTexture(2, 2),
      { normalStrength: 2.1, minRough: 0.70, maxRough: 0.95 }
    );
    const bridgeDeckMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.55,
      metalness: 0.45
    });
    const bridgeRailMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.40,
      metalness: 0.72
    });
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.78
    });

    // 1. Pitch-aligned Creosote Wooden Sleepers / Ties (~0.95 m spacing) + Cast-Iron Tie Plates (2 draw calls total!)
    const sleeperGeo = new THREE.BoxGeometry(2.38, 0.10, 0.25);
    const sleeperSpacing = 0.95;
    const numSleepers = Math.floor(this.totalLength / sleeperSpacing);
    const sleeperInst = new THREE.InstancedMesh(sleeperGeo, sleeperMat, numSleepers);
    sleeperInst.name = 'RailSleepersInstanced';
    sleeperInst.receiveShadow = true;

    const plateGeo = new THREE.BoxGeometry(0.24, 0.028, 0.22);
    const plateInst = new THREE.InstancedMesh(plateGeo, tiePlateMat, numSleepers * 2);
    plateInst.name = 'RailTiePlatesInstanced';

    const sDummy = new THREE.Object3D();
    const sUp = new THREE.Vector3(0, 1, 0);
    const sBasis = new THREE.Matrix4();
    const hg = this.trackGauge * 0.5;
    for (let i = 0; i < numSleepers; i++) {
      const s = this.sampleAt(i * sleeperSpacing);
      const localRight = new THREE.Vector3().crossVectors(sUp, s.tangent).normalize();
      const localUp = new THREE.Vector3().crossVectors(s.tangent, localRight).normalize();
      sBasis.makeBasis(localRight, localUp, s.tangent);
      sDummy.position.set(s.position.x, s.position.y + 0.095, s.position.z);
      sDummy.quaternion.setFromRotationMatrix(sBasis);
      sDummy.scale.set(1, 1, 1);
      sDummy.updateMatrix();
      sleeperInst.setMatrixAt(i, sDummy.matrix);

      // Left & right cast-iron rail tie plates + clip shoulders seated beneath rail foot flange
      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const side = sideIdx === 0 ? -1 : 1;
        sDummy.position.set(
          s.position.x + localRight.x * side * hg + localUp.x * 0.145,
          s.position.y + 0.145,
          s.position.z + localRight.z * side * hg + localUp.z * 0.145
        );
        sDummy.quaternion.setFromRotationMatrix(sBasis);
        sDummy.updateMatrix();
        plateInst.setMatrixAt(i * 2 + sideIdx, sDummy.matrix);
      }
    }
    sleeperInst.instanceMatrix.needsUpdate = true;
    sleeperInst.computeBoundingSphere();
    plateInst.instanceMatrix.needsUpdate = true;
    plateInst.computeBoundingSphere();
    this.group.add(sleeperInst, plateInst);

    // 2. Compact Low-Level Bridges strictly for river dips & slight contour drops (NEVER in tunnels or flat city!)
    const bridgeDeckMats: THREE.Matrix4[] = [];
    const bridgeParapetMats: THREE.Matrix4[] = [];
    const pierTransforms: PropInstanceTransform[] = [];
    const capTransforms: PropInstanceTransform[] = [];
    const poleTransforms: PropInstanceTransform[] = [];
    this.maxBridgeClearance = 0;

    const segStep = 3.8;
    const numBridgeSamples = Math.floor(this.totalLength / segStep);
    for (let i = 0; i < numBridgeSamples; i++) {
      const d = i * segStep;
      if (this.isInsideAnyStation(d) || this.isDistanceInTunnel(d)) continue;
      const s = this.sampleAt(d);
      const gC = this.groundHeightFn(s.position.x, s.position.z, s.position.y);
      const gL = this.groundHeightFn(s.position.x - s.right.x * 2.0, s.position.z - s.right.z * 2.0, s.position.y);
      const gR = this.groundHeightFn(s.position.x + s.right.x * 2.0, s.position.z + s.right.z * 2.0, s.position.y);
      const minG = Math.min(gC, gL, gR);
      const clearance = s.position.y - minG;

      if (clearance > this.maxBridgeClearance) this.maxBridgeClearance = clearance;

      if (clearance > this.BRIDGE_MIN_CLEARANCE) {
        const localRight = new THREE.Vector3().crossVectors(sUp, s.tangent).normalize();
        const localUp = new THREE.Vector3().crossVectors(s.tangent, localRight).normalize();
        sBasis.makeBasis(localRight, localUp, s.tangent);

        // Sleek low-profile steel girder deck right under the ballast
        sDummy.position.set(s.position.x, s.position.y - 0.30, s.position.z);
        sDummy.quaternion.setFromRotationMatrix(sBasis);
        sDummy.scale.set(1, 1, 1);
        sDummy.updateMatrix();
        bridgeDeckMats.push(sDummy.matrix.clone());

        // Compact side steel guard parapets / handrails
        for (const side of [-1, 1]) {
          sDummy.position.set(
            s.position.x + s.right.x * side * 1.92,
            s.position.y + 0.32,
            s.position.z + s.right.z * side * 1.92
          );
          sDummy.quaternion.setFromRotationMatrix(sBasis);
          sDummy.scale.set(1, 1, 1);
          sDummy.updateMatrix();
          bridgeParapetMats.push(sDummy.matrix.clone());
        }
      }
    }
    this.bridgeDeckSegments = bridgeDeckMats.length;

    if (bridgeDeckMats.length > 0) {
      const deckGeo = new THREE.BoxGeometry(4.0, 0.48, segStep * 1.12);
      const deckInst = new THREE.InstancedMesh(deckGeo, bridgeDeckMat, bridgeDeckMats.length);
      deckInst.name = 'RailBridgeDecksInstanced';
      deckInst.receiveShadow = true;
      bridgeDeckMats.forEach((m, idx) => deckInst.setMatrixAt(idx, m));
      deckInst.instanceMatrix.needsUpdate = true;
      deckInst.computeBoundingSphere();
      this.group.add(deckInst);

      const parapetGeo = new THREE.BoxGeometry(0.16, 0.72, segStep * 1.12);
      const parapetInst = new THREE.InstancedMesh(parapetGeo, bridgeRailMat, bridgeParapetMats.length);
      parapetInst.name = 'RailBridgeParapetsInstanced';
      bridgeParapetMats.forEach((m, idx) => parapetInst.setMatrixAt(idx, m));
      parapetInst.instanceMatrix.needsUpdate = true;
      parapetInst.computeBoundingSphere();
      this.group.add(parapetInst);
    }

    // 3. Compact Stone Bridge Piers only under true low-level river/contour bridge spans
    const pierSpacing = 10.5;
    const numPiers = Math.floor(this.totalLength / pierSpacing);

    for (let i = 0; i < numPiers; i++) {
      const d = i * pierSpacing;
      if (this.isInsideAnyStation(d) || this.isDistanceInTunnel(d)) continue;
      const s = this.sampleAt(d);
      const gC = this.groundHeightFn(s.position.x, s.position.z, s.position.y);
      const gL = this.groundHeightFn(s.position.x - s.right.x * 1.8, s.position.z - s.right.z * 1.8, s.position.y);
      const gR = this.groundHeightFn(s.position.x + s.right.x * 1.8, s.position.z + s.right.z * 1.8, s.position.y);
      const groundY = Math.min(gC, gL, gR);
      const clearance = s.position.y - 0.50 - groundY;

      if (clearance > 0.65) {
        const h = Math.max(1.1, clearance + 1.8); // Anchored cleanly into riverbed/contour
        pierTransforms.push({
          x: s.position.x,
          y: groundY + h * 0.5 - 1.8,
          z: s.position.z,
          rotY: s.heading,
          scale: [1, h, 1]
        });
        capTransforms.push({
          x: s.position.x,
          y: s.position.y - 0.62,
          z: s.position.z,
          rotY: s.heading
        });
      }

      // Scenic trackside signal masts every ~21 m (clear of stations, tunnels & level crossings)
      const nearSouthXing = Math.hypot(s.position.x - 36.0, s.position.z - (-70.0)) < 9.5;
      const nearEastXing = Math.hypot(s.position.x - 57.0, s.position.z - 24.2) < 9.5;
      if (i % 2 === 0 && !nearSouthXing && !nearEastXing) {
        poleTransforms.push({
          x: s.position.x - s.right.x * 2.55,
          y: s.position.y + 2.3,
          z: s.position.z - s.right.z * 2.55,
          rotY: s.heading
        });
      }
    }

    if (pierTransforms.length > 0) {
      const pierGeo = new THREE.BoxGeometry(1.9, 1.0, 0.95);
      this.group.add(
        createInstancedPropBatch(pierGeo, pierMat, pierTransforms, {
          name: 'RailBridgePiersInstanced',
          receiveShadow: true
        })
      );
      const capGeo = new THREE.BoxGeometry(3.95, 0.34, 1.35);
      this.group.add(
        createInstancedPropBatch(capGeo, pierMat, capTransforms, {
          name: 'RailBridgeCapsInstanced',
          receiveShadow: true
        })
      );
    }

    if (poleTransforms.length > 0) {
      const poleGeo = new THREE.CylinderGeometry(0.06, 0.09, 4.6, 6);
      this.group.add(
        createInstancedPropBatch(poleGeo, poleMat, poleTransforms, {
          name: 'RailSignalMastsInstanced'
        })
      );
    }
  }

  /**
   * Builds vaulted stone/concrete tunnel liners, recessed warm lights, and dressed-stone arched portals
   * wherever the railway cuts straight through a hill!
   */
  private buildTunnelsAndPortals(): void {
    if (this.tunnels.length === 0) return;

    const tunnelStoneMat = Textures.buildPBRMaterial(
      { color: 0x64748b, roughness: 0.90, metalness: 0.05 },
      Textures.createGraniteRockTexture(2, 2),
      { normalStrength: 2.3, minRough: 0.76, maxRough: 0.96 }
    );
    const linerMat = new THREE.MeshStandardMaterial({
      color: 0x1e242e,
      roughness: 0.94,
      metalness: 0.06,
      side: THREE.DoubleSide
    });
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.85,
      metalness: 0.14
    });
    const tunnelLampMat = new THREE.MeshStandardMaterial({
      color: 0xffedd5,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.9,
      roughness: 0.2
    });
    const darkBackingMat = new THREE.MeshBasicMaterial({ color: 0x05070b, side: THREE.DoubleSide });
    void darkBackingMat;

    // Horseshoe vault cross-section profile around centerline (clear of ballast & future trains)
    const archHalfW = 2.55;
    const springY = 2.45;
    const archSegs = 12;
    const profile: Array<[number, number]> = [[-archHalfW, -0.45]];
    for (let k = 0; k <= archSegs; k++) {
      const ang = Math.PI - (k / archSegs) * Math.PI; // PI (left) -> 0 (right)
      profile.push([
        Math.cos(ang) * archHalfW,
        springY + Math.sin(ang) * (archHalfW * 0.88)
      ]);
    }
    profile.push([archHalfW, -0.45]);

    const lampTransforms: PropInstanceTransform[] = [];
    const ribTransforms: PropInstanceTransform[] = [];
    const sUp = new THREE.Vector3(0, 1, 0);

    for (const tunnel of this.tunnels) {
      // Extend liner 2 samples slightly into portal headwalls so zero light ever leaks around edges
      const sIdx = Math.max(0, tunnel.startIdx - 1);
      const eIdx = Math.min(this.samples.length - 1, tunnel.endIdx + 1);
      const linerGeo = this.buildProfileRibbon(profile, 0.22, sIdx, eIdx);
      const linerMesh = new THREE.Mesh(linerGeo, linerMat);
      linerMesh.name = `RailTunnelLiner_${tunnel.id}`;
      linerMesh.receiveShadow = true;
      this.group.add(linerMesh);

      // Interior concrete vault ribs & warm bulkhead lamps along tunnel length
      const tLen = tunnel.endDist - tunnel.startDist;
      for (let dOff = 4.0; dOff < tLen - 2.0; dOff += 7.5) {
        const s = this.sampleAt(tunnel.startDist + dOff);
        ribTransforms.push({
          x: s.position.x,
          y: s.position.y,
          z: s.position.z,
          rotY: s.heading
        });
        const side = Math.floor(dOff / 7.5) % 2 === 0 ? 1 : -1;
        lampTransforms.push({
          x: s.position.x + s.right.x * side * 2.15,
          y: s.position.y + 3.05,
          z: s.position.z + s.right.z * side * 2.15,
          rotY: s.heading
        });
      }

      // Build dressed-stone arched portals at both Entry and Exit faces
      const portals: Array<{ pos: THREE.Vector3; tan: THREE.Vector3; faceOut: THREE.Vector3; label: string }> = [
        {
          pos: tunnel.entryPos,
          tan: tunnel.entryTan,
          faceOut: tunnel.entryTan.clone().negate(),
          label: 'PORTAL IN'
        },
        {
          pos: tunnel.exitPos,
          tan: tunnel.exitTan,
          faceOut: tunnel.exitTan.clone(),
          label: 'PORTAL OUT'
        }
      ];

      for (const p of portals) {
        const pg = new THREE.Group();
        pg.name = `RailTunnelPortal_${tunnel.id}_${p.label === 'PORTAL IN' ? 'In' : 'Out'}`;
        pg.position.copy(p.pos);
        const hYaw = Math.atan2(p.faceOut.x, p.faceOut.z);
        pg.rotation.y = hYaw;

        // Left & right massive stone wing piers (leaving 5.0 m clear opening for tracks & trains)
        for (const side of [-1, 1]) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(1.7, 5.7, 1.5), tunnelStoneMat);
          pier.position.set(side * 3.35, 2.25, -0.35);
          pier.castShadow = true;
          pier.receiveShadow = true;
          pg.add(pier);

          // Flared retaining wing wall anchoring into adjacent hillside cut slope
          const wing = new THREE.Mesh(new THREE.BoxGeometry(0.9, 4.1, 4.2), tunnelStoneMat);
          wing.position.set(side * 4.95, 1.45, 1.25);
          wing.rotation.y = side * -0.52;
          wing.castShadow = true;
          wing.receiveShadow = true;
          pg.add(wing);
        }

        // Upper stone headwall spandrel beam spanning over the arched opening
        const headwall = new THREE.Mesh(new THREE.BoxGeometry(8.6, 1.9, 1.55), tunnelStoneMat);
        headwall.position.set(0, 5.15, -0.35);
        headwall.castShadow = true;
        headwall.receiveShadow = true;
        pg.add(headwall);

        // Projecting coping cornice cap across the top of the portal
        const cornice = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.38, 1.95), ribMat);
        cornice.position.set(0, 6.22, -0.32);
        cornice.castShadow = true;
        pg.add(cornice);

        // Curved stone voussoir arch ring framing the dark tunnel mouth
        const archRingGeo = new THREE.TorusGeometry(2.65, 0.36, 8, 18, Math.PI);
        const archRing = new THREE.Mesh(archRingGeo, ribMat);
        archRing.position.set(0, 2.42, 0.38);
        archRing.scale.set(1.0, 0.88, 1.15);
        pg.add(archRing);

        // Crisp mounted tunnel name plaque above the keystone
        const signTex = Textures.createTrailSignTexture(
          tunnel.name,
          `LOW-GRADE TUNNEL • ${Math.round(tLen)}m`,
          '#F59E0B'
        );
        const plaque = new THREE.Mesh(
          new THREE.BoxGeometry(4.2, 0.82, 0.14),
          new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })
        );
        plaque.position.set(0, 5.22, 0.48);
        pg.add(plaque);

        this.group.add(pg);
      }
    }

    if (ribTransforms.length > 0) {
      const ribGeo = new THREE.TorusGeometry(2.44, 0.12, 6, 16, Math.PI);
      ribGeo.scale(1.0, 0.88, 1.0);
      ribGeo.translate(0, 2.45, 0);
      const ribInst = new THREE.InstancedMesh(ribGeo, ribMat, ribTransforms.length);
      ribInst.name = 'RailTunnelRibsInstanced';
      const dummy = new THREE.Object3D();
      ribTransforms.forEach((t, idx) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.rotY ?? 0, 0);
        dummy.updateMatrix();
        ribInst.setMatrixAt(idx, dummy.matrix);
      });
      ribInst.instanceMatrix.needsUpdate = true;
      ribInst.computeBoundingSphere();
      this.group.add(ribInst);
    }

    if (lampTransforms.length > 0) {
      const lampGeo = new THREE.BoxGeometry(0.16, 0.18, 0.48);
      this.group.add(
        createInstancedPropBatch(lampGeo, tunnelLampMat, lampTransforms, {
          name: 'RailTunnelLampsInstanced'
        })
      );
    }

    void sUp;
  }

  private isInsideAnyStation(distance: number): boolean {
    for (const st of this.stations) {
      let diff = Math.abs(distance - st.trackDistance);
      diff = Math.min(diff, this.totalLength - diff);
      if (diff < 18) return true;
    }
    return false;
  }

  private isDistanceInTunnel(distance: number): boolean {
    for (const t of this.tunnels) {
      if (distance >= t.startDist - 1.5 && distance <= t.endDist + 1.5) return true;
    }
    return false;
  }

  public getDrawCallInfo(): { childMeshes: number; stations: number; tunnels: number; totalLength: number } {
    return {
      childMeshes: this.group.children.length,
      stations: this.stations.length,
      tunnels: this.tunnels.length,
      totalLength: this.totalLength
    };
  }
}

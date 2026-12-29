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

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  heading: number;
}

/**
 * OPTIMIZED SCENIC RAILWAY LOOP
 * Connects 3 stations with smooth grades, crushed-stone ballast, twin steel rails,
 * instanced wooden sleepers, automatic stone viaduct piers over valleys, and signal masts.
 *
 * Draw-call budget across the entire ~720 m loop:
 *  - Ballast ribbon:       1 draw call
 *  - Twin steel rails:     2 draw calls (left + right swept ribbons)
 *  - Wooden sleepers:      1 InstancedMesh draw call (~500 ties)
 *  - Viaduct piers + caps: 2 InstancedMesh draw calls (only where track rises above terrain)
 *  - Signal / lamp masts:  1 InstancedMesh draw call
 *  Total: ~7 draw calls for the ENTIRE railway network!
 *
 * Future trains can simply call `railNetwork.sampleAt(distance)` every frame.
 */
export class RailNetwork {
  public readonly group: THREE.Group = new THREE.Group();
  public readonly curve: THREE.CatmullRomCurve3;
  public totalLength: number;
  public readonly stations: RailStationAnchor[] = [];
  public readonly trackGauge = 1.435; // Standard gauge (m)
  public readonly bedHalfWidth = 1.65;

  private readonly samples: Array<{ pos: THREE.Vector3; tan: THREE.Vector3; right: THREE.Vector3; dist: number }> = [];
  private readonly sampleCount = 320;
  private readonly groundHeightFn: (x: number, z: number, currentY?: number) => number;

  // Waypoint specs for the 3 themed stations (indices match control point references)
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
      targetX: 18.0,
      targetZ: -70.0,
      platformSide: 1 // North side (z ~ -65.35, right beside the Car Dealership!)
    },
    {
      id: 'rail_station_hill',
      name: 'PINECREST SUMMIT',
      subtitle: 'HILLSTATION • ELEV 820m',
      accentHex: '#F59E0B',
      bodyColor: 0x5c3d28,
      roofColor: 0x1e4d3b,
      targetX: 182.0,
      targetZ: -2.0,
      platformSide: -1 // East side (opens onto Eagle's Crest Overlook plateau)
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

  constructor(
    scene: THREE.Scene,
    groundHeightFn: (x: number, z: number, currentY?: number) => number
  ) {
    this.groundHeightFn = groundHeightFn;
    this.group.name = 'SilverpineRailNetwork';

    // Closed scenic loop connecting Auto Gallery Showroom -> Pinecrest Hillstation -> Silverpine Pond -> West Return
    const controlPoints = [
      // Station 1: Auto Gallery Central (level Eastbound straight beside showroom)
      new THREE.Vector3(-4.0, 0.24, -70.0),
      new THREE.Vector3(18.0, 0.24, -70.0),
      new THREE.Vector3(40.0, 0.24, -70.0),
      // East Coastal curve & smooth viaduct climb onto Pinecrest Ridge
      new THREE.Vector3(74.0, 1.40, -60.0),
      new THREE.Vector3(114.0, 6.20, -40.0),
      new THREE.Vector3(154.0, 15.20, -24.0),
      new THREE.Vector3(178.0, 24.40, -18.0),
      // Station 2: Pinecrest Summit Hillstation (level ridge shelf beside Eagle's Crest Overlook)
      new THREE.Vector3(182.0, 25.00, -10.0),
      new THREE.Vector3(182.0, 25.00, -2.0),
      new THREE.Vector3(182.0, 25.00, 8.0),
      // Grand Alpine Ridge descent overlooking river valley
      new THREE.Vector3(170.0, 21.80, 28.0),
      new THREE.Vector3(144.0, 14.50, 56.0),
      new THREE.Vector3(106.0, 8.20, 78.0),
      new THREE.Vector3(62.0, 3.40, 89.0),
      new THREE.Vector3(30.0, 1.05, 92.0),
      // Station 3: Silverpine Pond Halt (level lakeside straight behind the pond)
      new THREE.Vector3(18.0, 0.90, 92.0),
      new THREE.Vector3(6.0, 0.90, 92.0),
      new THREE.Vector3(-12.0, 0.90, 92.0),
      // Western Scenic Express return loop outside town meadow
      new THREE.Vector3(-42.0, 0.55, 84.0),
      new THREE.Vector3(-60.0, 0.42, 54.0),
      new THREE.Vector3(-62.0, 0.36, 12.0),
      new THREE.Vector3(-62.0, 0.36, -34.0),
      new THREE.Vector3(-46.0, 0.30, -64.0),
      new THREE.Vector3(-24.0, 0.24, -70.0)
    ];

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.42);
    this.totalLength = this.curve.getLength();

    this.precomputeSamples();
    this.resolveStationAnchors();
    this.buildBallastAndRails();
    this.buildInstancedSleepersAndViaduct();

    scene.add(this.group);
  }

  private precomputeSamples(): void {
    // 1. Sample base curve positions and guarantee ZERO buried track by clamping smoothly above terrain
    const rawPos: THREE.Vector3[] = [];
    for (let i = 0; i <= this.sampleCount; i++) {
      const u = i / this.sampleCount;
      const p = this.curve.getPointAt(u);
      const t = this.curve.getTangentAt(u).normalize();
      const rx = -t.z;
      const rz = t.x;
      // Sample center + left/right ballast edges so sloped hillsides NEVER bury the inner rail!
      const gC = this.groundHeightFn(p.x, p.z, p.y);
      const gL = this.groundHeightFn(p.x - rx * 1.4, p.z - rz * 1.4, p.y);
      const gR = this.groundHeightFn(p.x + rx * 1.4, p.z + rz * 1.4, p.y);
      const groundY = Math.max(gC, gL, gR);
      const minTrackY = Math.max(0.26, groundY + 0.52);
      if (p.y < minTrackY) p.y = minTrackY;
      rawPos.push(p);
    }

    // Gentle 2-pass closed moving-average smoothing on Y so grades flow like a real railroad (never dipping below minTrackY!)
    const smoothedY = rawPos.map((p) => p.y);
    for (let pass = 0; pass < 3; pass++) {
      const prevY = smoothedY.slice();
      for (let i = 0; i < this.sampleCount; i++) {
        const a = prevY[(i - 1 + this.sampleCount) % this.sampleCount];
        const b = prevY[i];
        const c = prevY[(i + 1) % this.sampleCount];
        const avg = (a + b * 2 + c) * 0.25;
        smoothedY[i] = Math.max(rawPos[i].y, avg);
      }
      smoothedY[this.sampleCount] = smoothedY[0];
    }

    const up = new THREE.Vector3(0, 1, 0);
    let accDist = 0;
    let prev: THREE.Vector3 | null = null;

    for (let i = 0; i <= this.sampleCount; i++) {
      const pos = rawPos[i].clone();
      pos.y = smoothedY[i];
      const nextPos = rawPos[(i + 1) % this.sampleCount];
      const prevPos = rawPos[(i - 1 + this.sampleCount) % this.sampleCount];
      const tan = new THREE.Vector3(
        nextPos.x - prevPos.x,
        smoothedY[(i + 1) % this.sampleCount] - smoothedY[(i - 1 + this.sampleCount) % this.sampleCount],
        nextPos.z - prevPos.z
      ).normalize();
      const right = new THREE.Vector3().crossVectors(tan, up).normalize();
      if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
      if (prev) accDist += pos.distanceTo(prev);
      this.samples.push({ pos, tan, right, dist: accDist });
      prev = pos;
    }
    if (this.samples.length > 0) {
      this.samples[this.samples.length - 1].dist = this.totalLength;
    }
    // Keep spline synchronized with terrain-adjusted heights so future trains ride directly on top of the rails!
    const exactPts = this.samples.slice(0, this.sampleCount).filter((_, idx) => idx % 4 === 0).map((s) => s.pos.clone());
    if (exactPts.length >= 4) {
      this.curve.points = exactPts;
      this.curve.updateArcLengths();
      this.totalLength = this.curve.getLength();
      // Re-index sample arc distances cleanly
      let dAcc = 0;
      for (let i = 0; i <= this.sampleCount; i++) {
        if (i > 0) dAcc += this.samples[i].pos.distanceTo(this.samples[i - 1].pos);
        this.samples[i].dist = dAcc;
      }
      if (this.samples.length > 0) {
        this.totalLength = this.samples[this.samples.length - 1].dist;
      }
    }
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
  public getSupportHeight(x: number, z: number): number | null {
    // 1. Check station platforms & access ramps first (generous comfortable walk surface)
    for (const st of this.stations) {
      const dx = x - st.trackPos.x;
      const dz = z - st.trackPos.z;
      const along = dx * st.tangent.x + dz * st.tangent.z;
      const rx = -st.tangent.z;
      const rz = st.tangent.x;
      const side = (dx * rx + dz * rz) * st.platformSide;
      // Platform deck sits 2.0 m -> 7.6 m to platformSide, 22 m long
      if (side >= 1.55 && side <= 7.8 && Math.abs(along) <= 11.2) {
        return st.trackPos.y + 0.72;
      }
      // Sloped access ramps on both ends of the platform (11.2 m .. 16.5 m)
      if (side >= 1.8 && side <= 6.8 && Math.abs(along) > 11.2 && Math.abs(along) <= 16.5) {
        const t = 1 - (Math.abs(along) - 11.2) / 5.3;
        return st.trackPos.y + 0.72 * Math.max(0, t);
      }
    }

    // 2. Quick trackbed check (coarse stride then refine)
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
      { color: 0x8b867e, roughness: 0.94, metalness: 0.02, side: THREE.DoubleSide },
      Textures.createGraniteRockTexture(1, 2),
      { normalStrength: 2.2, minRough: 0.78, maxRough: 0.98 }
    );
    const railSteelMat = new THREE.MeshStandardMaterial({
      color: 0xd0d7e2,
      roughness: 0.28,
      metalness: 0.88
    });

    // 1. Trapezoidal gravel ballast ribbon anchored deep (-1.25 m) so slopes never leave floating gaps (1 draw call)
    const ballastGeo = this.buildProfileRibbon([
      [-this.bedHalfWidth - 1.35, -1.25],
      [-this.bedHalfWidth, 0.06],
      [this.bedHalfWidth, 0.06],
      [this.bedHalfWidth + 1.35, -1.25]
    ], 0.35);
    const ballastMesh = new THREE.Mesh(ballastGeo, ballastMat);
    ballastMesh.name = 'RailBallastEmbankment';
    ballastMesh.receiveShadow = true;
    this.group.add(ballastMesh);

    // 2. Twin standard-gauge steel rails (2 draw calls total for the whole loop!)
    const hg = this.trackGauge * 0.5;
    for (const side of [-1, 1]) {
      const cx = side * hg;
      const railGeo = this.buildProfileRibbon([
        [cx - 0.055, 0.10],
        [cx - 0.048, 0.24],
        [cx + 0.048, 0.24],
        [cx + 0.055, 0.10]
      ], 0.5);
      const railMesh = new THREE.Mesh(railGeo, railSteelMat);
      railMesh.name = side < 0 ? 'RailSteelLeft' : 'RailSteelRight';
      railMesh.receiveShadow = true;
      this.group.add(railMesh);
    }
  }

  private buildProfileRibbon(profile: Array<[number, number]>, uvScaleLen: number): THREE.BufferGeometry {
    const pCount = profile.length;
    const sCount = this.samples.length;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i < sCount; i++) {
      const s = this.samples[i];
      for (let j = 0; j < pCount; j++) {
        const [rx, ry] = profile[j];
        positions.push(
          s.pos.x + s.right.x * rx,
          s.pos.y + ry,
          s.pos.z + s.right.z * rx
        );
        uvs.push(j / (pCount - 1), s.dist * uvScaleLen);
      }
      if (i < sCount - 1) {
        const aBase = i * pCount;
        const bBase = (i + 1) * pCount;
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

  private buildInstancedSleepersAndViaduct(): void {
    const sleeperMat = Textures.buildPBRMaterial(
      { color: 0x5c4230, roughness: 0.90 },
      Textures.createWeatheredTimberTexture(2, 1),
      { normalStrength: 2.0, minRough: 0.72, maxRough: 0.96 }
    );
    const pierMat = Textures.buildPBRMaterial(
      { color: 0x9ca3af, roughness: 0.88 },
      Textures.createGraniteRockTexture(2, 3),
      { normalStrength: 2.1, minRough: 0.70, maxRough: 0.95 }
    );
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.78
    });

    // 1. Wooden Sleepers / Ties (~1.05 m spacing -> 1 InstancedMesh draw call!)
    const sleeperTransforms: PropInstanceTransform[] = [];
    const sleeperSpacing = 1.15;
    const numSleepers = Math.floor(this.totalLength / sleeperSpacing);
    for (let i = 0; i < numSleepers; i++) {
      const s = this.sampleAt(i * sleeperSpacing);
      sleeperTransforms.push({
        x: s.position.x,
        y: s.position.y + 0.085,
        z: s.position.z,
        rotY: s.heading
      });
    }
    const sleeperGeo = new THREE.BoxGeometry(2.25, 0.10, 0.24);
    const sleepers = createInstancedPropBatch(sleeperGeo, sleeperMat, sleeperTransforms, {
      name: 'RailSleepersInstanced',
      receiveShadow: true
    });
    this.group.add(sleepers);

    // 2. Automatic Stone Viaduct Piers & Cross-Head Caps wherever track rises > 0.7 m above terrain
    const pierTransforms: PropInstanceTransform[] = [];
    const capTransforms: PropInstanceTransform[] = [];
    const poleTransforms: PropInstanceTransform[] = [];
    const pierSpacing = 14.0;
    const numPiers = Math.floor(this.totalLength / pierSpacing);

    for (let i = 0; i < numPiers; i++) {
      const d = i * pierSpacing;
      const s = this.sampleAt(d);
      const groundY = this.groundHeightFn(s.position.x, s.position.z, s.position.y);
      const clearance = s.position.y - 0.30 - groundY;
      if (clearance > 0.65) {
        const h = Math.max(1.0, clearance + 1.8); // Embedded 1.8 m deep so zero gaps on slopes
        pierTransforms.push({
          x: s.position.x,
          y: groundY + h * 0.5 - 1.8,
          z: s.position.z,
          rotY: s.heading,
          scale: [1, h, 1]
        });
        capTransforms.push({
          x: s.position.x,
          y: s.position.y - 0.45,
          z: s.position.z,
          rotY: s.heading
        });
      }

      // Scenic trackside signal / power masts every 28 m (clear of station platforms)
      if (i % 2 === 0 && !this.isInsideAnyStation(d)) {
        const mx = s.position.x - s.right.x * 2.55;
        const mz = s.position.z - s.right.z * 2.55;
        poleTransforms.push({
          x: mx,
          y: s.position.y + 2.3,
          z: mz,
          rotY: s.heading
        });
      }
    }

    if (pierTransforms.length > 0) {
      const pierGeo = new THREE.BoxGeometry(2.6, 1.0, 1.25);
      this.group.add(
        createInstancedPropBatch(pierGeo, pierMat, pierTransforms, {
          name: 'RailViaductPiersInstanced',
          receiveShadow: true
        })
      );
      const capGeo = new THREE.BoxGeometry(4.1, 0.38, 1.65);
      this.group.add(
        createInstancedPropBatch(capGeo, pierMat, capTransforms, {
          name: 'RailViaductCapsInstanced',
          receiveShadow: true
        })
      );
    }

    if (poleTransforms.length > 0) {
      const poleGeo = new THREE.CylinderGeometry(0.06, 0.09, 4.8, 6);
      this.group.add(
        createInstancedPropBatch(poleGeo, poleMat, poleTransforms, {
          name: 'RailSignalMastsInstanced'
        })
      );
    }
  }

  private isInsideAnyStation(distance: number): boolean {
    for (const st of this.stations) {
      let diff = Math.abs(distance - st.trackDistance);
      diff = Math.min(diff, this.totalLength - diff);
      if (diff < 18) return true;
    }
    return false;
  }

  public getDrawCallInfo(): { childMeshes: number; stations: number; totalLength: number } {
    return {
      childMeshes: this.group.children.length,
      stations: this.stations.length,
      totalLength: this.totalLength
    };
  }
}

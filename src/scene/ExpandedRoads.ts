import * as THREE from 'three';
import { Textures } from './Textures';
import { BoundingBox2D } from './PlayerCharacter';

interface RoundaboutDef {
  name: string;
  cx: number;
  cz: number;
  innerR: number;
  outerR: number;
}

interface CurvedRoadDef {
  name: string;
  width: number;
  samples: number;
  points: Array<[number, number]>;
  /** Optional position-dependent width (e.g. tapers near the Auto Gallery forecourt) */
  widthAt?: (x: number, z: number) => number;
  sampled?: THREE.Vector2[];
  sampledWidths?: number[];
}

const smoothstep01 = (e0: number, e1: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * EXPANDED ASYMMETRIC ROADWAYS, SWEEPING CURVES & ROUNDABOUTS
 * Surrounds the existing city core on the flat meadow (x in [-53, 52], z in [-52, 47])
 * while keeping the Oakridge mountain trailhead (x >= 38.6, z in [19.5, 28.5]) clear.
 */
export class ExpandedRoads {
  private readonly scene: THREE.Scene;
  public readonly colliders: BoundingBox2D[] = [];

  private readonly roundabouts: RoundaboutDef[] = [
    { name: 'West Civic Roundabout', cx: -42.5, cz: -6.5, innerR: 3.5, outerR: 12.0 },
    { name: 'South Harbor Roundabout', cx: 15.7, cz: -42.5, innerR: 3.3, outerR: 11.2 }
  ];

  // All three outer roads are true 4-lane parkways (2 lanes each way, ~3 m lanes) so cars and traffic
  // have room to pass; widths are limited only by the meadow slab, Harbor/Oakridge sidewalks and the Auto Gallery plaza.
  private readonly curvedRoads: CurvedRoadDef[] = [
    {
      // 4-lane sweeping loop: West Roundabout -> West Sunset -> North Ridge Pkwy -> Oakridge Blvd
      name: 'West Sunset & North Ridge Pkwy',
      width: 12.2,
      samples: 64,
      points: [
        [-42.5, -13.0],
        [-46.2, 2.0],
        [-46.0, 21.5],
        [-40.2, 36.0],
        [-22.5, 41.6],
        [-1.0, 42.0],
        [16.5, 40.4],
        [24.0, 33.4],
        [25.2, 27.5]
      ]
    },
    {
      // 4-lane southern coastal curve; tapers back to the original width in front of the Auto Gallery plaza
      name: 'South Bay Drive',
      width: 12.4,
      samples: 56,
      widthAt: (x: number) => {
        const dOutside = Math.max(-17.0 - x, x - 7.0, 0);
        return 8.4 + (12.4 - 8.4) * smoothstep01(0, 9, dOutside);
      },
      points: [
        [-42.5, -13.0],
        [-47.2, -24.5],
        [-43.4, -40.0],
        [-30.0, -46.2],
        [-20.0, -45.0],
        [-11.0, -44.0],
        [4.0, -43.0],
        [12.0, -42.5]
      ]
    },
    {
      // 4-lane scenic S-curve: South Harbor Roundabout -> East Riverside Curve -> Main Street East
      name: 'East Riverside Curve',
      width: 11.0,
      samples: 50,
      points: [
        [20.5, -43.6],
        [34.0, -45.0],
        [44.0, -37.5],
        [46.0, -21.0],
        [45.0, -9.0],
        [36.5, -6.5]
      ]
    },
    {
      // Westside Station Avenue: exits West Civic Roundabout -> Westside District -> Westside Central Station plaza
      name: 'Westside Station Ave',
      width: 10.2,
      samples: 36,
      points: [
        [-49.5, -6.5],
        [-62.0, -6.5],
        [-80.0, -6.5],
        [-96.0, -6.5],
        [-115.5, -6.5]
      ]
    },
    {
      // Westside Development Loop: wide drivable loop framing dynamic-size empty zoned plots west of the railway
      name: 'Westside North Loop',
      width: 8.8,
      samples: 44,
      points: [
        [-74.0, -6.5],
        [-74.0, -24.0],
        [-80.0, -34.0],
        [-92.0, -34.0],
        [-96.0, -24.0],
        [-96.0, -6.5]
      ]
    },
    {
      name: 'Westside South Loop',
      width: 8.8,
      samples: 44,
      points: [
        [-74.0, -6.5],
        [-74.0, 14.0],
        [-80.0, 26.0],
        [-92.0, 26.0],
        [-96.0, 14.0],
        [-96.0, -6.5]
      ]
    },
    {
      // South Station Boulevard: South Harbor Roundabout -> Auto Gallery Central Station -> Level Crossing #2 at (36, -70)
      name: 'Auto Gallery Station Rd',
      width: 9.6,
      samples: 48,
      points: [
        [15.7, -50.5],
        [18.0, -58.5],
        [28.0, -60.5],
        [35.5, -64.0],
        [36.0, -70.0],
        [35.5, -79.5],
        [26.0, -83.0],
        [14.0, -82.0]
      ]
    }
  ];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    for (const r of this.curvedRoads) {
      const curve3 = new THREE.CatmullRomCurve3(
        r.points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
        false,
        'catmullrom',
        0.45
      );
      r.sampled = curve3.getPoints(r.samples).map(p => new THREE.Vector2(p.x, p.z));
      r.sampledWidths = r.sampled.map(p => (r.widthAt ? r.widthAt(p.x, p.y) : r.width));
    }
    this.buildMeshes();
  }

  /**
   * Returns exact road (0.03m), curb/island edge (0.10m), or island turf (0.11m),
   * or null if outside all expanded roads and roundabouts.
   */
  public getGroundHeight(x: number, z: number): number | null {
    // 1. Roundabouts (check ring asphalt first so approach roads connect seamlessly)
    for (const rb of this.roundabouts) {
      const d = Math.hypot(x - rb.cx, z - rb.cz);
      if (d <= rb.outerR && d >= rb.innerR) return 0.03;
      if (d < rb.innerR && d >= rb.innerR - 0.55) return 0.10;
      if (d < rb.innerR - 0.55) return 0.11;
      if (d > rb.outerR && d <= rb.outerR + 0.85) return 0.10;
    }

    // 2. Curved roadways (check distance to sampled polyline)
    let onCurb = false;
    for (const road of this.curvedRoads) {
      const pts = road.sampled;
      if (!pts || pts.length < 2) continue;
      const wArr = road.sampledWidths;
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i].x;
        const az = pts[i].y;
        const bx = pts[i + 1].x;
        const bz = pts[i + 1].y;
        const abx = bx - ax;
        const abz = bz - az;
        const lenSq = abx * abx + abz * abz;
        if (lenSq < 1e-6) continue;
        let t = ((x - ax) * abx + (z - az) * abz) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const dx = x - (ax + abx * t);
        const dz = z - (az + abz * t);
        const dSq = dx * dx + dz * dz;
        const w = wArr ? wArr[i] + (wArr[i + 1] - wArr[i]) * t : road.width;
        const hw = w * 0.5;
        const curbW = hw + 0.85;
        if (dSq <= hw * hw) return 0.03;
        if (dSq <= curbW * curbW) onCurb = true;
      }
    }
    return onCurb ? 0.10 : null;
  }

  private buildMeshes() {
    const asphaltMat = Textures.buildPBRMaterial(
      { color: 0xFFFFFF, roughness: 0.88, metalness: 0.04, side: THREE.DoubleSide },
      Textures.createAsphaltTexture(0.24, 0.24),
      { normalStrength: 2.3, minRough: 0.74, maxRough: 0.96 }
    );
    const curbMat = Textures.buildPBRMaterial(
      { color: 0xCBD5E1, roughness: 0.78, side: THREE.DoubleSide },
      Textures.createGraniteRockTexture(2, 2),
      { normalStrength: 2.0, minRough: 0.68, maxRough: 0.92 }
    );
    const islandGrassMat = Textures.buildPBRMaterial(
      { color: 0xe2f0c8, roughness: 0.92 },
      Textures.createGrassTexture(3, 3),
      { heightSource: Textures.createGrassBumpTexture(3, 3), normalStrength: 1.8, minRough: 0.80, maxRough: 0.98 }
    );
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xFACC15 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xF8FAFC });

    // Build curved roads using flat extruded ribbon BufferGeometries
    for (const road of this.curvedRoads) {
      const pts = road.sampled!;
      const widths = road.sampledWidths!;
      this.buildRibbon(pts, widths, 0.032, asphaltMat);
      this.buildRibbon(pts, widths.map(w => w + 1.5), 0.018, curbMat, false);

      // Lane markings: 4-lane roads get a solid double-yellow median + dashed white lane dividers
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b.x - a.x;
        const dz = b.y - a.y;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.05) continue;
        const angle = Math.atan2(dx, dz);
        const nx = -dz / segLen;
        const nz = dx / segLen;
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.y + b.y) * 0.5;
        const segW = (widths[i] + widths[i + 1]) * 0.5;
        const fourLane = segW >= 10.4;

        if (fourLane) {
          // Double yellow median
          for (const s of [-1, 1]) {
            const line = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.008, segLen * 1.04), yellowMat);
            line.position.set(mx + nx * s * 0.17, 0.039, mz + nz * s * 0.17);
            line.rotation.y = angle;
            this.scene.add(line);
          }
          // Dashed white lane dividers at +/- quarter width
          if (i % 2 === 0) {
            for (const s of [-1, 1]) {
              const off = s * segW * 0.25;
              const dash = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.008, segLen * 0.7), whiteMat);
              dash.position.set(mx + nx * off, 0.039, mz + nz * off);
              dash.rotation.y = angle;
              this.scene.add(dash);
            }
          }
        } else if (i % 2 === 0) {
          // 2-lane: dashed yellow centerline
          const dash = new THREE.Mesh(
            new THREE.BoxGeometry(0.16, 0.008, segLen * 0.72),
            yellowMat
          );
          dash.position.set(mx, 0.039, mz);
          dash.rotation.y = angle;
          this.scene.add(dash);
        }

        // White shoulder lines rendered cleanly as continuous offset ribbons below (zero choppy segments on curves!)
      }
      // Smooth continuous outer white shoulder edge lines (2 draw calls total per curved road!)
      this.buildOffsetRibbon(pts, widths, -0.35, -1, 0.14, 0.041, whiteMat);
      this.buildOffsetRibbon(pts, widths, -0.35, 1, 0.14, 0.041, whiteMat);
    }

    // Build Roundabouts with landscaped green central islands & stone planter curbs
    const trunkMat = Textures.buildPBRMaterial(
      { color: 0xFFFFFF, roughness: 0.9 },
      Textures.createMountainBarkTexture(1, 3),
      { normalStrength: 2.6, minRough: 0.74, maxRough: 0.96 }
    );
    const leafMat = Textures.buildPBRMaterial(
      { color: 0x2F855A, roughness: 0.85 },
      Textures.createFoliageTexture(2, 2),
      { normalStrength: 1.8, minRough: 0.68, maxRough: 0.92 }
    );

    for (const rb of this.roundabouts) {
      // Circulating asphalt ring
      const ringGeo = new THREE.RingGeometry(rb.innerR, rb.outerR, 48);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMesh = new THREE.Mesh(ringGeo, asphaltMat);
      ringMesh.position.set(rb.cx, 0.034, rb.cz);
      ringMesh.receiveShadow = true;
      this.scene.add(ringMesh);

      // Outer concrete shoulder ring
      const outerCurbGeo = new THREE.RingGeometry(rb.outerR - 0.05, rb.outerR + 0.85, 48);
      outerCurbGeo.rotateX(-Math.PI / 2);
      const outerCurb = new THREE.Mesh(outerCurbGeo, curbMat);
      outerCurb.position.set(rb.cx, 0.025, rb.cz);
      outerCurb.receiveShadow = true;
      this.scene.add(outerCurb);

      // Inner concrete island curb ring
      const innerCurbGeo = new THREE.RingGeometry(rb.innerR - 0.55, rb.innerR + 0.05, 40);
      innerCurbGeo.rotateX(-Math.PI / 2);
      const innerCurb = new THREE.Mesh(innerCurbGeo, curbMat);
      innerCurb.position.set(rb.cx, 0.095, rb.cz);
      innerCurb.receiveShadow = true;
      this.scene.add(innerCurb);

      // Raised cylindrical island base
      const island = new THREE.Mesh(
        new THREE.CylinderGeometry(rb.innerR - 0.55, rb.innerR - 0.45, 0.14, 36),
        islandGrassMat
      );
      island.position.set(rb.cx, 0.05, rb.cz);
      island.receiveShadow = true;
      this.scene.add(island);

      // Dashed white circulating lane divider inside roundabout
      const midR = (rb.innerR + rb.outerR) * 0.5;
      const dashCount = 18;
      for (let i = 0; i < dashCount; i++) {
        const theta = (i / dashCount) * Math.PI * 2;
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.008, 1.05), whiteMat);
        dash.position.set(rb.cx + Math.cos(theta) * midR, 0.041, rb.cz + Math.sin(theta) * midR);
        dash.rotation.y = -theta;
        this.scene.add(dash);
      }

      // Decorative centerpiece tree on the island (solid narrow trunk collider)
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.30, 1.9, 10), trunkMat);
      trunk.position.set(rb.cx, 1.05, rb.cz);
      trunk.castShadow = true;
      this.scene.add(trunk);

      const canopy1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 1), leafMat);
      canopy1.position.set(rb.cx, 2.55, rb.cz);
      canopy1.scale.set(1.05, 0.85, 1.05);
      canopy1.castShadow = true;
      this.scene.add(canopy1);

      const canopy2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), leafMat);
      canopy2.position.set(rb.cx, 3.35, rb.cz);
      canopy2.castShadow = true;
      this.scene.add(canopy2);

      // Low perimeter shrub ring inside island (visual landmark, never blocks circulating cars)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), leafMat);
        shrub.position.set(rb.cx + Math.cos(a) * (rb.innerR - 1.3), 0.32, rb.cz + Math.sin(a) * (rb.innerR - 1.3));
        shrub.scale.set(1.2, 0.72, 1.2);
        this.scene.add(shrub);
      }

      this.colliders.push({
        minX: rb.cx - 0.55,
        maxX: rb.cx + 0.55,
        minZ: rb.cz - 0.55,
        maxZ: rb.cz + 0.55,
        minY: 0,
        maxY: 3.8
      });
    }
  }

  private buildOffsetRibbon(
    pts: THREE.Vector2[],
    roadWidths: number[],
    edgeInset: number,
    side: -1 | 1,
    lineWidth: number,
    yTop: number,
    material: THREE.Material
  ) {
    const hw = lineWidth * 0.5;
    const positions: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tx = next.x - prev.x;
      const tz = next.y - prev.y;
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;
      const off = side * (roadWidths[i] * 0.5 + edgeInset);
      const cx = pts[i].x + nx * off;
      const cz = pts[i].y + nz * off;

      positions.push(
        cx - nx * hw, yTop, cz - nz * hw,
        cx + nx * hw, yTop, cz + nz * hw
      );
      if (i < pts.length - 1) {
        const b = i * 2;
        indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    this.scene.add(new THREE.Mesh(geo, material));
  }

  private buildRibbon(
    pts: THREE.Vector2[],
    widths: number[],
    yTop: number,
    material: THREE.Material,
    castReceive: boolean = true
  ) {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    let accLen = 0;
    for (let i = 0; i < pts.length; i++) {
      const hw = widths[i] * 0.5;
      const width = widths[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tx = next.x - prev.x;
      const tz = next.y - prev.y;
      const tLen = Math.hypot(tx, tz) || 1;
      const nx = -tz / tLen;
      const nz = tx / tLen;

      if (i > 0) accLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);

      positions.push(
        pts[i].x - nx * hw, yTop, pts[i].y - nz * hw,
        pts[i].x + nx * hw, yTop, pts[i].y + nz * hw
      );
      uvs.push(0, accLen * 0.25, width * 0.25, accLen * 0.25);

      if (i < pts.length - 1) {
        const b = i * 2;
        indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = castReceive;
    this.scene.add(mesh);
  }
}

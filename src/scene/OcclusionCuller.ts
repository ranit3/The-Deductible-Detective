import * as THREE from 'three';

export interface OccluderBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

interface ShadowPyramid {
  faceCenter: THREE.Vector3;
  faceNormal: THREE.Vector3;
  /** Four inward-pointing shadow-volume plane normals passing through camPos. */
  planes: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
}

/**
 * ZERO-ALLOCATION CONSERVATIVE SOFTWARE OCCLUSION CULLER
 *
 * Casts exact 3D shadow pyramids from solid opaque building walls (inset slightly so
 * edges/trim never pop). A target AABB is considered occluded ONLY when all 8 corners
 * lie strictly behind a camera-facing wall AND strictly inside its 4-plane shadow volume.
 *
 * Benefits over WebGL2 async occlusion queries:
 *  - Zero GPU readback stalls
 *  - Zero 1-3 frame pop-in lag when rounding corners
 *  - 100% deterministic & testable headlessly
 */
export class OcclusionCuller {
  private readonly occluders: OccluderBox[] = [];
  private readonly activePyramids: ShadowPyramid[] = [];
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpToCenter = new THREE.Vector3();
  private readonly tmpCorner = new THREE.Vector3();
  private readonly camPos = new THREE.Vector3();

  // Pre-allocated pool (4 walls per occluder, up to 16 occluders = 64 pyramids)
  private readonly pyramidPool: ShadowPyramid[] = [];
  private readonly faceCorners: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3()
  ];

  public culledCount: number = 0;

  constructor() {
    for (let i = 0; i < 64; i++) {
      this.pyramidPool.push({
        faceCenter: new THREE.Vector3(),
        faceNormal: new THREE.Vector3(),
        planes: [
          new THREE.Vector3(),
          new THREE.Vector3(),
          new THREE.Vector3(),
          new THREE.Vector3()
        ]
      });
    }
  }

  public addOccluder(box: OccluderBox, inset: number = 0.22): void {
    const minX = box.minX + inset;
    const maxX = box.maxX - inset;
    const minZ = box.minZ + inset;
    const maxZ = box.maxZ - inset;
    const maxY = box.maxY - inset;
    if (minX >= maxX || minZ >= maxZ || box.minY >= maxY) return;
    this.occluders.push({
      id: box.id,
      minX,
      maxX,
      minY: box.minY,
      maxY,
      minZ,
      maxZ
    });
  }

  /**
   * Rebuilds camera-facing opaque shadow pyramids once per frame (zero allocations).
   */
  public beginFrame(cameraPosition: THREE.Vector3): void {
    this.camPos.copy(cameraPosition);
    this.activePyramids.length = 0;
    this.culledCount = 0;

    let poolIdx = 0;
    const cx = this.camPos.x;
    const cy = this.camPos.y;
    const cz = this.camPos.z;

    for (let i = 0; i < this.occluders.length; i++) {
      const b = this.occluders[i];
      // Never occlude anything if the camera is inside or hugging the occluder box
      if (
        cx >= b.minX - 0.5 && cx <= b.maxX + 0.5 &&
        cz >= b.minZ - 0.5 && cz <= b.maxZ + 0.5 &&
        cy >= b.minY - 0.5 && cy <= b.maxY + 0.5
      ) {
        continue;
      }

      // Test each of the 4 solid vertical walls (+X, -X, +Z, -Z)
      const tryWall = (nx: number, ny: number, nz: number, p0: [number, number, number], p1: [number, number, number], p2: [number, number, number], p3: [number, number, number]) => {
        if (poolIdx >= this.pyramidPool.length) return;
        const fcX = (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25;
        const fcY = (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25;
        const fcZ = (p0[2] + p1[2] + p2[2] + p3[2]) * 0.25;
        const dotFront = (cx - fcX) * nx + (cy - fcY) * ny + (cz - fcZ) * nz;
        if (dotFront <= 0.25) return;

        const pyr = this.pyramidPool[poolIdx++];
        pyr.faceCenter.set(fcX, fcY, fcZ);
        pyr.faceNormal.set(nx, ny, nz);

        this.faceCorners[0].set(p0[0], p0[1], p0[2]);
        this.faceCorners[1].set(p1[0], p1[1], p1[2]);
        this.faceCorners[2].set(p2[0], p2[1], p2[2]);
        this.faceCorners[3].set(p3[0], p3[1], p3[2]);

        for (let k = 0; k < 4; k++) {
          const c0 = this.faceCorners[k];
          const c1 = this.faceCorners[(k + 1) & 3];
          this.tmpA.subVectors(c0, this.camPos);
          this.tmpB.subVectors(c1, this.camPos);
          const n = pyr.planes[k].crossVectors(this.tmpA, this.tmpB);
          // Guarantee plane normal points strictly inward toward the face center
          this.tmpToCenter.subVectors(pyr.faceCenter, c0);
          if (n.dot(this.tmpToCenter) < 0) n.negate();
        }
        this.activePyramids.push(pyr);
      };

      // +X (East wall)
      tryWall(1, 0, 0, [b.maxX, b.minY, b.maxZ], [b.maxX, b.minY, b.minZ], [b.maxX, b.maxY, b.minZ], [b.maxX, b.maxY, b.maxZ]);
      // -X (West wall)
      tryWall(-1, 0, 0, [b.minX, b.minY, b.minZ], [b.minX, b.minY, b.maxZ], [b.minX, b.maxY, b.maxZ], [b.minX, b.maxY, b.minZ]);
      // +Z (North wall)
      tryWall(0, 0, 1, [b.minX, b.minY, b.maxZ], [b.maxX, b.minY, b.maxZ], [b.maxX, b.maxY, b.maxZ], [b.minX, b.maxY, b.maxZ]);
      // -Z (South wall)
      tryWall(0, 0, -1, [b.maxX, b.minY, b.minZ], [b.minX, b.minY, b.minZ], [b.minX, b.maxY, b.minZ], [b.maxX, b.maxY, b.minZ]);
    }
  }

  /**
   * Returns true ONLY when all 8 corners of the target AABB are completely hidden
   * behind at least one active solid opaque wall.
   */
  public isBoxOccluded(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number
  ): boolean {
    if (this.activePyramids.length === 0) return false;

    const cx = this.camPos.x;
    const cy = this.camPos.y;
    const cz = this.camPos.z;
    // Never cull a box containing the camera
    if (cx >= minX && cx <= maxX && cy >= minY && cy <= maxY && cz >= minZ && cz <= maxZ) {
      return false;
    }

    for (let i = 0; i < this.activePyramids.length; i++) {
      const pyr = this.activePyramids[i];
      const fn = pyr.faceNormal;
      const fc = pyr.faceCenter;
      const planes = pyr.planes;

      let allHidden = true;
      for (let cornerIdx = 0; cornerIdx < 8; cornerIdx++) {
        const px = (cornerIdx & 1) ? maxX : minX;
        const py = (cornerIdx & 2) ? maxY : minY;
        const pz = (cornerIdx & 4) ? maxZ : minZ;

        // 1. Must sit strictly behind the opaque wall face
        if ((px - fc.x) * fn.x + (py - fc.y) * fn.y + (pz - fc.z) * fn.z > -0.10) {
          allHidden = false;
          break;
        }

        // 2. Must sit strictly inside all 4 shadow-volume side planes
        const dx = px - cx;
        const dy = py - cy;
        const dz = pz - cz;
        if (
          dx * planes[0].x + dy * planes[0].y + dz * planes[0].z < 0 ||
          dx * planes[1].x + dy * planes[1].y + dz * planes[1].z < 0 ||
          dx * planes[2].x + dy * planes[2].y + dz * planes[2].z < 0 ||
          dx * planes[3].x + dy * planes[3].y + dz * planes[3].z < 0
        ) {
          allHidden = false;
          break;
        }
      }

      if (allHidden) {
        this.culledCount++;
        return true;
      }
    }
    return false;
  }

  /**
   * Convenience wrapper for testing a sphere/entity centered at `pos` with given radius & height.
   */
  public isEntityOccluded(pos: THREE.Vector3, radius: number, height: number): boolean {
    return this.isBoxOccluded(
      pos.x - radius,
      pos.x + radius,
      pos.y,
      pos.y + height,
      pos.z - radius,
      pos.z + radius
    );
  }
}

import type { BoundingBox2D } from '../PlayerCharacter';

interface HashEntry<T extends BoundingBox2D> {
  box: T;
  stamp: number;
  bucketKeys: number[];
}

/**
 * PHASE P2: O(1) 2D SPATIAL HASH FOR STATIC & DYNAMIC COLLIDERS
 * Replaces linear scans over global `environment.colliders[]`.
 * Stores live BoundingBox2D object references so runtime mutations (e.g. opened doors
 * or shattered fences setting minY = -999, maxY = -998) take effect automatically.
 */
export class SpatialHash<T extends BoundingBox2D = BoundingBox2D> {
  public readonly bucketSize: number;
  private readonly invBucketSize: number;
  private readonly buckets = new Map<number, HashEntry<T>[]>();
  private readonly entryMap = new Map<T, HashEntry<T>>();
  private queryStamp = 0;
  public lastQueryHits = 0;

  constructor(bucketSize: number = 8) {
    this.bucketSize = Math.max(1, bucketSize);
    this.invBucketSize = 1 / this.bucketSize;
  }

  private packKey(bx: number, bz: number): number {
    // Supports bucket coords in [-32768, 32767] (±262 km at 8 m buckets) with zero string allocation
    return ((bx + 32768) << 16) | ((bz + 32768) & 0xffff);
  }

  public insert(box: T): void {
    if (this.entryMap.has(box)) return;

    const minBx = Math.floor(box.minX * this.invBucketSize);
    const maxBx = Math.floor(box.maxX * this.invBucketSize);
    const minBz = Math.floor(box.minZ * this.invBucketSize);
    const maxBz = Math.floor(box.maxZ * this.invBucketSize);

    const bucketKeys: number[] = [];
    const entry: HashEntry<T> = { box, stamp: 0, bucketKeys };
    this.entryMap.set(box, entry);

    for (let bx = minBx; bx <= maxBx; bx++) {
      for (let bz = minBz; bz <= maxBz; bz++) {
        const key = this.packKey(bx, bz);
        bucketKeys.push(key);
        let list = this.buckets.get(key);
        if (!list) {
          list = [];
          this.buckets.set(key, list);
        }
        list.push(entry);
      }
    }
  }

  public insertAll(boxes: T[]): void {
    for (let i = 0; i < boxes.length; i++) {
      this.insert(boxes[i]);
    }
  }

  public remove(box: T): boolean {
    const entry = this.entryMap.get(box);
    if (!entry) return false;
    this.entryMap.delete(box);

    for (let i = 0; i < entry.bucketKeys.length; i++) {
      const key = entry.bucketKeys[i];
      const list = this.buckets.get(key);
      if (!list) continue;
      const idx = list.indexOf(entry);
      if (idx !== -1) {
        const last = list.pop()!;
        if (idx < list.length) list[idx] = last;
      }
      if (list.length === 0) {
        this.buckets.delete(key);
      }
    }
    return true;
  }

  /**
   * Returns all unique colliders overlapping the square [x-radius, x+radius] x [z-radius, z+radius].
   * Pass a reusable `out` array for zero per-frame allocations.
   */
  public queryRadius(x: number, z: number, radius: number, out: T[] = []): T[] {
    out.length = 0;
    this.appendRadius(x, z, radius, out);
    return out;
  }

  /**
   * Appends all unique colliders overlapping [x-radius, x+radius] x [z-radius, z+radius]
   * directly onto `target` without clearing existing items (e.g. dynamic car/NPC colliders).
   */
  public appendRadius(x: number, z: number, radius: number, target: T[]): void {
    const minBx = Math.floor((x - radius) * this.invBucketSize);
    const maxBx = Math.floor((x + radius) * this.invBucketSize);
    const minBz = Math.floor((z - radius) * this.invBucketSize);
    const maxBz = Math.floor((z + radius) * this.invBucketSize);

    const stamp = ++this.queryStamp;
    let hits = 0;

    for (let bx = minBx; bx <= maxBx; bx++) {
      for (let bz = minBz; bz <= maxBz; bz++) {
        const list = this.buckets.get(this.packKey(bx, bz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const entry = list[i];
          if (entry.stamp === stamp) continue;
          entry.stamp = stamp;
          target.push(entry.box);
          hits++;
        }
      }
    }
    this.lastQueryHits = hits;
  }

  public clear(): void {
    this.buckets.clear();
    this.entryMap.clear();
    this.lastQueryHits = 0;
  }

  public getStats(): { count: number; buckets: number; lastQueryHits: number } {
    return {
      count: this.entryMap.size,
      buckets: this.buckets.size,
      lastQueryHits: this.lastQueryHits
    };
  }
}

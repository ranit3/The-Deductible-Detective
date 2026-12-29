import * as THREE from 'three';

interface RefEntry<T> {
  value: T;
  refs: number;
  dispose: (v: T) => void;
}

export interface AssetCacheStats {
  textures: number;
  materials: number;
  geometries: number;
  totalRefs: number;
  disposedCount: number;
}

/**
 * PHASE P3: REF-COUNTED GPU ASSET CACHE
 * Shares procedural/loaded textures, materials, and geometries across streamed WorldCells
 * so 50 buildings never allocate 50 duplicate GPU resources, and disposes each resource
 * exactly once when its final owning cell unloads.
 */
export class AssetCache {
  private readonly textures = new Map<string, RefEntry<THREE.Texture>>();
  private readonly materials = new Map<string, RefEntry<THREE.Material>>();
  private readonly geometries = new Map<string, RefEntry<THREE.BufferGeometry>>();
  private readonly managedObjects = new WeakSet<object>();
  private disposedCount = 0;

  public acquireTexture<T extends THREE.Texture>(key: string, factory: () => T): T {
    return this.acquire(this.textures, key, factory, (t) => t.dispose());
  }

  public releaseTexture(key: string): boolean {
    return this.release(this.textures, key);
  }

  public acquireMaterial<T extends THREE.Material>(key: string, factory: () => T): T {
    return this.acquire(this.materials, key, factory, (m) => m.dispose());
  }

  public releaseMaterial(key: string): boolean {
    return this.release(this.materials, key);
  }

  public acquireGeometry<T extends THREE.BufferGeometry>(key: string, factory: () => T): T {
    return this.acquire(this.geometries, key, factory, (g) => g.dispose());
  }

  public releaseGeometry(key: string): boolean {
    return this.release(this.geometries, key);
  }

  /**
   * Returns true if a texture/material/geometry is owned by this cache
   * and must NOT be disposed directly by disposeObject3D().
   */
  public isManaged(obj: object): boolean {
    return this.managedObjects.has(obj);
  }

  /**
   * Safely disposes all non-shared BufferGeometries & Materials inside a cell's Object3D tree.
   */
  public disposeObject3D(root: THREE.Object3D): void {
    root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.geometry && !this.managedObjects.has(mesh.geometry)) {
        mesh.geometry.dispose();
        this.disposedCount++;
      }
      const mat = mesh.material;
      if (!mat) return;
      if (Array.isArray(mat)) {
        for (let i = 0; i < mat.length; i++) {
          if (mat[i] && !this.managedObjects.has(mat[i])) {
            mat[i].dispose();
            this.disposedCount++;
          }
        }
      } else if (!this.managedObjects.has(mat)) {
        mat.dispose();
        this.disposedCount++;
      }
    });
  }

  private acquire<Base extends object, T extends Base>(
    map: Map<string, RefEntry<Base>>,
    key: string,
    factory: () => T,
    dispose: (v: Base) => void
  ): T {
    const existing = map.get(key);
    if (existing) {
      existing.refs++;
      return existing.value as T;
    }
    const value = factory();
    this.managedObjects.add(value);
    map.set(key, { value, refs: 1, dispose });
    return value;
  }

  private release<Base extends object>(map: Map<string, RefEntry<Base>>, key: string): boolean {
    const entry = map.get(key);
    if (!entry) return false;
    entry.refs--;
    if (entry.refs <= 0) {
      entry.dispose(entry.value);
      this.managedObjects.delete(entry.value);
      map.delete(key);
      this.disposedCount++;
      return true;
    }
    return false;
  }

  public getStats(): AssetCacheStats {
    let totalRefs = 0;
    for (const e of this.textures.values()) totalRefs += e.refs;
    for (const e of this.materials.values()) totalRefs += e.refs;
    for (const e of this.geometries.values()) totalRefs += e.refs;
    return {
      textures: this.textures.size,
      materials: this.materials.size,
      geometries: this.geometries.size,
      totalRefs,
      disposedCount: this.disposedCount
    };
  }

  public disposeAll(): void {
    for (const e of this.textures.values()) {
      e.dispose(e.value);
      this.managedObjects.delete(e.value);
      this.disposedCount++;
    }
    for (const e of this.materials.values()) {
      e.dispose(e.value);
      this.managedObjects.delete(e.value);
      this.disposedCount++;
    }
    for (const e of this.geometries.values()) {
      e.dispose(e.value);
      this.managedObjects.delete(e.value);
      this.disposedCount++;
    }
    this.textures.clear();
    this.materials.clear();
    this.geometries.clear();
  }
}

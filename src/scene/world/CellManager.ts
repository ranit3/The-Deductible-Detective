import * as THREE from 'three';
import type { BoundingBox2D } from '../PlayerCharacter';
import { AssetCache } from './AssetCache';
import {
  CELL_SIZE,
  CellContext,
  CellState,
  WorldCell,
  getCellCenter
} from './WorldCell';

interface RegisteredCell {
  cell: WorldCell;
  centerX: number;
  centerZ: number;
  state: CellState;
  loaded: boolean;
  loading: boolean;
  lastDist: number;
  lastUsedSeq: number;
}

export interface CellManagerStats {
  total: number;
  active: number;
  visible: number;
  proxy: number;
  unloaded: number;
  queuedLoads: number;
  warmCells: number;
  evictions: number;
  focusX: number;
  focusZ: number;
  lookAheadX: number;
  lookAheadZ: number;
}

export interface CellDebugEntry {
  id: string;
  label: string;
  cx: number;
  cz: number;
  bounds: WorldCell['bounds'];
  state: CellState;
  loaded: boolean;
  dist: number;
}

export interface CellManagerOptions {
  /** Per-frame time budget (ms) for starting lazy cell load() calls (default 3 ms). */
  frameLoadBudgetMs?: number;
  /** Number of recently unloaded lazy cells kept warm before full unload() & GPU dispose (default 6). */
  maxWarmCells?: number;
  /** Optional collider registration hooks (wired to Environment.colliderHash). */
  onAddCollider?: (box: BoundingBox2D) => void;
  onRemoveCollider?: (box: BoundingBox2D) => void;
}

/**
 * PHASE P1–P3: CENTRAL WORLD CELL STREAMING MANAGER
 * - Single registry with hysteresis rings & velocity look-ahead focus
 * - Time-sliced async load queue (~3 ms/frame budget so cell streaming never hitches)
 * - LRU warm cache (keeps recently left cells warm; persists state & disposes GPU resources on eviction)
 * - Ref-counted AssetCache shared by all lazy cells
 */
export class CellManager {
  private readonly entries = new Map<string, RegisteredCell>();
  private readonly savedState = new Map<string, Record<string, unknown>>();
  private readonly loadQueue: RegisteredCell[] = [];
  private readonly warmSet = new Set<string>();
  public readonly assets: AssetCache = new AssetCache();
  private readonly ctx: CellContext;

  // Standard 64 m ring defaults (when a cell does not declare custom legacy radii)
  public readonly defaultActiveRadius = CELL_SIZE * 1.0;  // 64 m
  public readonly defaultVisibleRadius = CELL_SIZE * 2.0; // 128 m
  public readonly defaultProxyRadius = CELL_SIZE * 3.0;   // 192 m
  public readonly defaultHysteresis = CELL_SIZE * 0.25;   // 16 m (prevents border thrashing)

  // Phase P3 queue & LRU warm cache settings
  public frameLoadBudgetMs: number;
  public maxWarmCells: number;
  private useSeq = 0;
  public evictions = 0;

  // Velocity look-ahead tracking for fast driving
  private readonly _cellCullBox = new THREE.Box3();
  private hasPrevFocus = false;
  private prevFocusX = 0;
  private prevFocusZ = 0;
  private smoothVelX = 0;
  private smoothVelZ = 0;
  public lastFocusX = 0;
  public lastFocusZ = 0;
  public lastLookAheadX = 0;
  public lastLookAheadZ = 0;

  /** Look-ahead seconds along velocity vector (clamped to maxLookAheadDist) */
  public lookAheadSeconds = 1.2;
  public maxLookAheadDist = 28;

  constructor(scene: THREE.Scene, options?: CellManagerOptions) {
    this.frameLoadBudgetMs = options?.frameLoadBudgetMs ?? 3.0;
    this.maxWarmCells = options?.maxWarmCells ?? 6;
    this.ctx = {
      scene,
      assets: this.assets,
      addCollider: options?.onAddCollider ?? (() => {}),
      removeCollider: options?.onRemoveCollider ?? (() => {})
    };
  }

  public register(cell: WorldCell): void {
    const center = getCellCenter(cell.bounds);
    const entry: RegisteredCell = {
      cell,
      centerX: center.x,
      centerZ: center.z,
      state: 'unloaded',
      loaded: Boolean(cell.preloaded),
      loading: false,
      lastDist: Infinity,
      lastUsedSeq: 0
    };
    this.entries.set(cell.id, entry);
  }

  public getCellState(id: string): CellState | undefined {
    return this.entries.get(id)?.state;
  }

  public isCellLoaded(id: string): boolean {
    return this.entries.get(id)?.loaded ?? false;
  }

  public getCells(): WorldCell[] {
    return Array.from(this.entries.values(), (e) => e.cell);
  }

  /**
   * Computes desired state with ring hysteresis so walking on a boundary never flickers.
   */
  private computeNextState(entry: RegisteredCell, dist: number): CellState {
    const { cell, state } = entry;
    const activeR = cell.activeRadius ?? this.defaultActiveRadius;
    const visibleR = cell.visibleRadius ?? Math.max(activeR, this.defaultVisibleRadius);
    const proxyR = cell.proxyRadius ?? Math.max(visibleR, this.defaultProxyRadius);

    // Keep hysteresis proportional for small tight-radius interiors (e.g. 21 m bakery -> ~3.5 m margin)
    const hyst = cell.activeRadius !== undefined
      ? Math.min(this.defaultHysteresis, Math.max(3.0, activeR * 0.16))
      : this.defaultHysteresis;

    const activeLimit = state === 'active' ? activeR + hyst : activeR;
    const visibleLimit = (state === 'active' || state === 'visible') ? visibleR + hyst : visibleR;
    const proxyLimit = state !== 'unloaded' ? proxyR + hyst : proxyR;

    if (dist <= activeLimit) return 'active';
    if (dist <= visibleLimit) return 'visible';
    if (dist <= proxyLimit) return 'proxy';
    return 'unloaded';
  }

  /**
   * Updates cell ring states, drains the time-sliced load queue, evicts excess warm cells,
   * and runs per-frame update hooks for ACTIVE (and VISIBLE) cells.
   */
  public update(elapsedSeconds: number, delta: number, focusPos: THREE.Vector3, frustum?: THREE.Frustum): void {
    const fx = focusPos.x;
    const fz = focusPos.z;
    const dt = Math.max(0.0001, Math.min(0.1, delta));

    if (this.hasPrevFocus) {
      const vx = (fx - this.prevFocusX) / dt;
      const vz = (fz - this.prevFocusZ) / dt;
      if (vx * vx + vz * vz < 80 * 80) {
        const alpha = Math.min(1, dt * 6);
        this.smoothVelX += (vx - this.smoothVelX) * alpha;
        this.smoothVelZ += (vz - this.smoothVelZ) * alpha;
      } else {
        this.smoothVelX = 0;
        this.smoothVelZ = 0;
      }
    } else {
      this.hasPrevFocus = true;
    }
    this.prevFocusX = fx;
    this.prevFocusZ = fz;

    let leadX = this.smoothVelX * this.lookAheadSeconds;
    let leadZ = this.smoothVelZ * this.lookAheadSeconds;
    const leadLen = Math.hypot(leadX, leadZ);
    if (leadLen > this.maxLookAheadDist) {
      const scale = this.maxLookAheadDist / leadLen;
      leadX *= scale;
      leadZ *= scale;
    }
    const speedSq = this.smoothVelX * this.smoothVelX + this.smoothVelZ * this.smoothVelZ;
    const evalX = speedSq > 18 ? fx + leadX : fx;
    const evalZ = speedSq > 18 ? fz + leadZ : fz;

    this.lastFocusX = fx;
    this.lastFocusZ = fz;
    this.lastLookAheadX = evalX;
    this.lastLookAheadZ = evalZ;

    for (const entry of this.entries.values()) {
      const dx0 = fx - entry.centerX;
      const dz0 = fz - entry.centerZ;
      const dx1 = evalX - entry.centerX;
      const dz1 = evalZ - entry.centerZ;
      const dist = Math.min(Math.hypot(dx0, dz0), Math.hypot(dx1, dz1));
      entry.lastDist = dist;

      const nextState = this.computeNextState(entry, dist);
      if (nextState !== entry.state) {
        const prevState = entry.state;
        entry.state = nextState;

        if (nextState !== 'unloaded') {
          entry.lastUsedSeq = ++this.useSeq;
          this.warmSet.delete(entry.cell.id);

          if (entry.loaded) {
            entry.cell.setState(nextState);
          } else {
            this.enqueueLoad(entry);
          }
        } else {
          // Dropped outside proxy ring: hide immediately & place lazy cells into LRU warm cache
          if (entry.loaded) {
            entry.cell.setState('unloaded');
            if (!entry.cell.preloaded && prevState !== 'unloaded') {
              this.warmSet.add(entry.cell.id);
              entry.lastUsedSeq = ++this.useSeq;
            }
          }
          // Cancel pending queued load if player moved back away before it ran
          const qIdx = this.loadQueue.indexOf(entry);
          if (qIdx !== -1) this.loadQueue.splice(qIdx, 1);
        }
      }

      if (entry.loaded) {
        if (entry.state === 'active' && entry.cell.update) {
          entry.cell.update(elapsedSeconds, delta, focusPos);
        } else if (entry.state === 'visible' && entry.cell.updateVisible) {
          if (frustum) {
            const b = entry.cell.bounds;
            this._cellCullBox.min.set(b.minX - 6, -25, b.minZ - 6);
            this._cellCullBox.max.set(b.maxX + 6, 45, b.maxZ + 6);
            if (!frustum.intersectsBox(this._cellCullBox)) {
              continue;
            }
          }
          entry.cell.updateVisible(elapsedSeconds, delta, focusPos);
        }
      }
    }

    // Drain nearest queued lazy loads within the per-frame time budget (~3 ms)
    this.processLoadQueue();

    // Evict least-recently-used warm cells beyond maxWarmCells (saves persistent state & disposes GPU resources)
    this.evictWarmCache();
  }

  private enqueueLoad(entry: RegisteredCell): void {
    if (entry.loaded || entry.loading) return;
    if (!this.loadQueue.includes(entry)) {
      this.loadQueue.push(entry);
    }
  }

  private processLoadQueue(): void {
    if (this.loadQueue.length === 0) return;

    // Closest cells load first so the player always sees what is right in front of them
    this.loadQueue.sort((a, b) => a.lastDist - b.lastDist);

    const startMs = performance.now();
    let startedAny = false;

    while (this.loadQueue.length > 0) {
      if (startedAny && performance.now() - startMs >= this.frameLoadBudgetMs) {
        break;
      }
      const entry = this.loadQueue.shift()!;
      if (entry.loaded || entry.loading || entry.state === 'unloaded') continue;

      entry.loading = true;
      startedAny = true;

      const finish = () => {
        entry.loading = false;
        // If player already left while async load was in flight, unload/warm-cache cleanly
        if (entry.state === 'unloaded') {
          entry.loaded = true;
          entry.cell.setState('unloaded');
          if (!entry.cell.preloaded) {
            this.warmSet.add(entry.cell.id);
            entry.lastUsedSeq = ++this.useSeq;
          }
          return;
        }
        entry.loaded = true;
        const saved = this.savedState.get(entry.cell.id);
        if (saved) {
          entry.cell.applyPersistentState(saved);
        }
        entry.cell.setState(entry.state);
      };

      try {
        const result = entry.cell.load(this.ctx);
        if (result && typeof (result as Promise<void>).then === 'function') {
          result.then(finish, (err) => {
            entry.loading = false;
            console.warn(`Cell '${entry.cell.id}' failed to load:`, err);
          });
        } else {
          finish();
        }
      } catch (err) {
        entry.loading = false;
        console.warn(`Cell '${entry.cell.id}' failed to load:`, err);
      }
    }
  }

  private evictWarmCache(): void {
    while (this.warmSet.size > this.maxWarmCells) {
      let oldest: RegisteredCell | null = null;
      for (const id of this.warmSet) {
        const candidate = this.entries.get(id);
        if (!candidate) {
          this.warmSet.delete(id);
          continue;
        }
        if (!oldest || candidate.lastUsedSeq < oldest.lastUsedSeq) {
          oldest = candidate;
        }
      }
      if (!oldest) break;

      this.warmSet.delete(oldest.cell.id);
      if (oldest.loaded && !oldest.cell.preloaded) {
        this.savedState.set(oldest.cell.id, oldest.cell.getPersistentState());
        oldest.cell.unload();
        oldest.loaded = false;
        this.evictions++;
      }
    }
  }

  public getStats(): CellManagerStats {
    let active = 0;
    let visible = 0;
    let proxy = 0;
    let unloaded = 0;
    for (const e of this.entries.values()) {
      if (e.state === 'active') active++;
      else if (e.state === 'visible') visible++;
      else if (e.state === 'proxy') proxy++;
      else unloaded++;
    }
    return {
      total: this.entries.size,
      active,
      visible,
      proxy,
      unloaded,
      queuedLoads: this.loadQueue.length,
      warmCells: this.warmSet.size,
      evictions: this.evictions,
      focusX: this.lastFocusX,
      focusZ: this.lastFocusZ,
      lookAheadX: this.lastLookAheadX,
      lookAheadZ: this.lastLookAheadZ
    };
  }

  public getDebugEntries(): CellDebugEntry[] {
    const out: CellDebugEntry[] = [];
    for (const e of this.entries.values()) {
      out.push({
        id: e.cell.id,
        label: e.cell.label ?? e.cell.id,
        cx: e.cell.cx,
        cz: e.cell.cz,
        bounds: e.cell.bounds,
        state: e.state,
        loaded: e.loaded,
        dist: e.lastDist
      });
    }
    return out;
  }

  public getPersistentSnapshot(): Record<string, Record<string, unknown>> {
    const out: Record<string, Record<string, unknown>> = {};
    for (const e of this.entries.values()) {
      out[e.cell.id] = e.loaded
        ? e.cell.getPersistentState()
        : (this.savedState.get(e.cell.id) ?? {});
    }
    return out;
  }

  /** Phase P5: Per-cell snapshot lookup for lazy co-op sync. */
  public getCellPersistentState(cellId: string): Record<string, unknown> | null {
    const entry = this.entries.get(cellId);
    if (!entry) return null;
    return entry.loaded ? entry.cell.getPersistentState() : (this.savedState.get(cellId) ?? {});
  }

  /** Phase P5: Applies a single cell's persistent snapshot received from host. */
  public applyCellPersistentState(cellId: string, state: Record<string, unknown>): void {
    this.savedState.set(cellId, state);
    const entry = this.entries.get(cellId);
    if (entry && entry.loaded) {
      entry.cell.applyPersistentState(state);
    }
  }

  public applyPersistentSnapshot(snapshot: Record<string, Record<string, unknown>>): void {
    for (const [id, state] of Object.entries(snapshot)) {
      if (!state) continue;
      this.savedState.set(id, state);
      const entry = this.entries.get(id);
      if (entry && entry.loaded) {
        entry.cell.applyPersistentState(state);
      }
    }
  }

  public dispose(): void {
    for (const entry of this.entries.values()) {
      if (entry.loaded) {
        entry.cell.unload();
        entry.loaded = false;
      }
    }
    this.loadQueue.length = 0;
    this.warmSet.clear();
    this.savedState.clear();
    this.entries.clear();
    this.assets.disposeAll();
  }
}

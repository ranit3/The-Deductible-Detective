import * as THREE from 'three';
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
}

export interface CellManagerStats {
  total: number;
  active: number;
  visible: number;
  proxy: number;
  unloaded: number;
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
  dist: number;
}

/**
 * PHASE P1: CENTRAL WORLD CELL STREAMING MANAGER
 * Replaces scattered distSq checks with a single registry, hysteresis rings,
 * velocity look-ahead focus (for fast vehicles), and clean persistent-state hooks.
 */
export class CellManager {
  private readonly entries = new Map<string, RegisteredCell>();
  private readonly ctx: CellContext;

  // Standard 64 m ring defaults (when a cell does not declare custom legacy radii)
  public readonly defaultActiveRadius = CELL_SIZE * 1.0;  // 64 m
  public readonly defaultVisibleRadius = CELL_SIZE * 2.0; // 128 m
  public readonly defaultProxyRadius = CELL_SIZE * 3.0;   // 192 m
  public readonly defaultHysteresis = CELL_SIZE * 0.25;   // 16 m (prevents border thrashing)

  // Velocity look-ahead tracking for fast driving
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

  constructor(scene: THREE.Scene) {
    this.ctx = { scene };
  }

  public register(cell: WorldCell): void {
    const center = getCellCenter(cell.bounds);
    const entry: RegisteredCell = {
      cell,
      centerX: center.x,
      centerZ: center.z,
      state: 'unloaded',
      loaded: false,
      loading: false,
      lastDist: Infinity
    };
    this.entries.set(cell.id, entry);
  }

  public getCellState(id: string): CellState | undefined {
    return this.entries.get(id)?.state;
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
   * Updates cell ring states & runs per-frame update hooks for ACTIVE (and VISIBLE) cells.
   * Uses a smoothed look-ahead point when moving quickly so upcoming cells wake cleanly.
   */
  public update(elapsedSeconds: number, delta: number, focusPos: THREE.Vector3): void {
    const fx = focusPos.x;
    const fz = focusPos.z;
    const dt = Math.max(0.0001, Math.min(0.1, delta));

    if (this.hasPrevFocus) {
      const vx = (fx - this.prevFocusX) / dt;
      const vz = (fz - this.prevFocusZ) / dt;
      // Ignore teleports (> 80 m/s) when estimating velocity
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
    // Only apply look-ahead when actually moving fast (> ~15 km/h) so on-foot interior distances stay exact
    const speedSq = this.smoothVelX * this.smoothVelX + this.smoothVelZ * this.smoothVelZ;
    const evalX = speedSq > 18 ? fx + leadX : fx;
    const evalZ = speedSq > 18 ? fz + leadZ : fz;

    this.lastFocusX = fx;
    this.lastFocusZ = fz;
    this.lastLookAheadX = evalX;
    this.lastLookAheadZ = evalZ;

    for (const entry of this.entries.values()) {
      // Measure from closest of actual player pos or look-ahead point so driving past never drops current cell
      const dx0 = fx - entry.centerX;
      const dz0 = fz - entry.centerZ;
      const dx1 = evalX - entry.centerX;
      const dz1 = evalZ - entry.centerZ;
      const dist = Math.min(Math.hypot(dx0, dz0), Math.hypot(dx1, dz1));
      entry.lastDist = dist;

      const nextState = this.computeNextState(entry, dist);
      if (nextState !== entry.state) {
        if (nextState !== 'unloaded' && !entry.loaded && !entry.loading) {
          entry.loading = true;
          Promise.resolve(entry.cell.load(this.ctx)).then(() => {
            entry.loaded = true;
            entry.loading = false;
            entry.cell.setState(entry.state);
          });
        }
        entry.state = nextState;
        if (entry.loaded) {
          entry.cell.setState(nextState);
        } else if (nextState !== 'unloaded') {
          // For P1 synchronous adapters (already constructed), apply state immediately so zero frame lag
          entry.cell.setState(nextState);
          entry.loaded = true;
          entry.loading = false;
        }
      }

      if (entry.state === 'active' && entry.cell.update) {
        entry.cell.update(elapsedSeconds, delta, focusPos);
      } else if (entry.state === 'visible' && entry.cell.updateVisible) {
        entry.cell.updateVisible(elapsedSeconds, delta, focusPos);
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
        dist: e.lastDist
      });
    }
    return out;
  }

  public getPersistentSnapshot(): Record<string, Record<string, unknown>> {
    const out: Record<string, Record<string, unknown>> = {};
    for (const e of this.entries.values()) {
      out[e.cell.id] = e.cell.getPersistentState();
    }
    return out;
  }

  public applyPersistentSnapshot(snapshot: Record<string, Record<string, unknown>>): void {
    for (const [id, state] of Object.entries(snapshot)) {
      const entry = this.entries.get(id);
      if (entry && state) {
        entry.cell.applyPersistentState(state);
      }
    }
  }

  public dispose(): void {
    for (const entry of this.entries.values()) {
      if (entry.loaded) {
        entry.cell.unload();
      }
    }
    this.entries.clear();
  }
}

import type * as THREE from 'three';
import type { BoundingBox2D } from '../PlayerCharacter';
import type { AssetCache } from './AssetCache';

/**
 * PHASE P1: WORLD CELL STREAMING CONTRACT
 * See docs/WORLD_STREAMING_PLAN.md — every building, plot, biome, or NPC spawner
 * implements WorldCell so streaming math lives in one place (CellManager).
 */

export const CELL_SIZE = 64;

export type CellState = 'active' | 'visible' | 'proxy' | 'unloaded';

export interface CellBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CellContext {
  scene: THREE.Scene;
  assets: AssetCache;
  addCollider: (box: BoundingBox2D) => void;
  removeCollider: (box: BoundingBox2D) => void;
}

export interface WorldCell {
  /** Stable deterministic id, e.g. "house_-1_-1" */
  readonly id: string;
  /** Primary grid cell X coordinate (floor(centerX / CELL_SIZE)) */
  readonly cx: number;
  /** Primary grid cell Z coordinate (floor(centerZ / CELL_SIZE)) */
  readonly cz: number;
  /** World-space footprint used for distance rings and the F3 debug overlay */
  readonly bounds: CellBounds;
  /** Human-readable label shown in the F3 debug overlay */
  readonly label?: string;

  /**
   * Optional per-cell radii (in metres from the cell centre).
   * Used during Phase P1 so wrapped buildings keep their exact legacy streaming distances
   * with zero behaviour change. When omitted, CellManager uses the standard 64 m rings.
   */
  readonly activeRadius?: number;
  readonly visibleRadius?: number;
  readonly proxyRadius?: number;

  /**
   * True for legacy P1 wrappers whose geometry was built eagerly at startup.
   * Lazy cells omit this (or set false) so CellManager schedules them through the
   * time-sliced load queue and fully unloads/disposes them after LRU warm eviction.
   */
  readonly preloaded?: boolean;

  /** Heavy work — async & idempotent. Builds meshes/colliders/spawners lazily in later phases. */
  load(ctx: CellContext): Promise<void>;
  /** Switch detail level without rebuilding. Called only when state changes. */
  setState(state: CellState): void;
  /** Dispose geometry/materials/textures and remove colliders/NPCs/lights. */
  unload(): void;
  /** Per-frame update — called only while the cell is in the ACTIVE state. */
  update?(elapsedSeconds: number, delta: number, focusPos: THREE.Vector3): void;
  /** Optional lightweight per-frame update while in VISIBLE state (e.g. proximity reflectors). */
  updateVisible?(elapsedSeconds: number, delta: number, focusPos: THREE.Vector3): void;
  /** Small serialisable snapshot for co-op persistence (doors, broken fences, etc.). */
  getPersistentState(): Record<string, unknown>;
  /** Restore a snapshot received from save data or co-op host. */
  applyPersistentState(state: Record<string, unknown>): void;
}

export function worldToCellCoord(coord: number): number {
  return Math.floor(coord / CELL_SIZE);
}

export function cellKey(cx: number, cz: number): string {
  return `${cx}_${cz}`;
}

export function getCellCenter(bounds: CellBounds): { x: number; z: number } {
  return {
    x: (bounds.minX + bounds.maxX) * 0.5,
    z: (bounds.minZ + bounds.maxZ) * 0.5
  };
}

/**
 * PHASE P4: DETERMINISTIC NPC RECORD / AGENT SPLIT & PER-CELL SPAWNERS
 * Zero Three.js imports — simulates hundreds of NPCs cheaply as pure math records.
 * Only NPCs near the player (capped at `maxLiveAgents`) are promoted to full 3D agents;
 * distant NPCs advance deterministically from a shared `worldSeed` so co-op peers agree
 * on off-screen positions with zero network traffic.
 */

export interface NpcWaypoint {
  x: number;
  z: number;
}

export interface NpcSpawnerDef {
  /** Owning WorldCell ID (e.g. "city_core_0_0") */
  cellId: string;
  /** Number of logical NPCs declared by this cell */
  count: number;
  /** Loopable footpath route waypoints */
  route: NpcWaypoint[];
  /** Walking speed range in m/s */
  speedRange?: [number, number];
  /** Archetype pool for visual variety when promoted to live 3D agents */
  archetypes?: string[];
  /** Deterministic seed offset unique to this spawner */
  seedOffset?: number;
}

export interface NpcRecord {
  readonly id: string;
  readonly cellId: string;
  readonly seed: number;
  readonly archetype: string;
  readonly route: NpcWaypoint[];
  readonly routeLength: number;
  readonly speed: number;
  readonly direction: 1 | -1;
  /** Distance travelled along the closed route loop [0, routeLength) */
  progress: number;
  /** Cached world position derived from progress */
  x: number;
  z: number;
  yaw: number;
  /** True while promoted to a full 3D rig/agent inside the live agent budget */
  isLiveAgent: boolean;
}

export interface NpcSchedulerStats {
  totalRecords: number;
  liveAgents: number;
  maxLiveAgents: number;
  spawners: number;
}

/**
 * Fast, deterministic 32-bit PRNG (Mulberry32).
 * Shared across host and guest so off-screen schedules match identically.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function computeRouteLength(route: NpcWaypoint[]): number {
  if (route.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < route.length; i++) {
    const a = route[i];
    const b = route[(i + 1) % route.length];
    total += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return total;
}

function sampleRoute(
  route: NpcWaypoint[],
  routeLength: number,
  distance: number,
  direction: 1 | -1
): { x: number; z: number; yaw: number } {
  if (route.length === 0) return { x: 0, z: 0, yaw: 0 };
  if (route.length === 1 || routeLength <= 1e-4) {
    return { x: route[0].x, z: route[0].z, yaw: 0 };
  }

  let d = distance % routeLength;
  if (d < 0) d += routeLength;

  for (let i = 0; i < route.length; i++) {
    const a = route[i];
    const b = route[(i + 1) % route.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen <= 1e-6) continue;
    if (d <= segLen || i === route.length - 1) {
      const t = Math.max(0, Math.min(1, d / segLen));
      const x = a.x + dx * t;
      const z = a.z + dz * t;
      const yaw = Math.atan2(dx * direction, dz * direction);
      return { x, z, yaw };
    }
    d -= segLen;
  }

  return { x: route[0].x, z: route[0].z, yaw: 0 };
}

export class NpcScheduler {
  public readonly worldSeed: number;
  public readonly maxLiveAgents: number;
  public readonly promoteRadius: number;
  public readonly demoteRadius: number;

  private readonly records = new Map<string, NpcRecord>();
  private readonly spawnerCells = new Set<string>();
  private readonly candidates: Array<{ rec: NpcRecord; distSq: number }> = [];

  public onPromoteAgent: ((rec: NpcRecord) => void) | null = null;
  public onDemoteAgent: ((rec: NpcRecord) => void) | null = null;

  constructor(opts?: {
    worldSeed?: number;
    maxLiveAgents?: number;
    promoteRadius?: number;
    demoteRadius?: number;
  }) {
    this.worldSeed = (opts?.worldSeed ?? 20260429) >>> 0;
    this.maxLiveAgents = Math.max(1, opts?.maxLiveAgents ?? 40);
    this.promoteRadius = opts?.promoteRadius ?? 52;
    this.demoteRadius = Math.max(this.promoteRadius + 4, opts?.demoteRadius ?? 64);
  }

  /**
   * Registers a cell's deterministic NPC spawner. Idempotent per cellId.
   */
  public registerSpawner(def: NpcSpawnerDef): NpcRecord[] {
    if (def.route.length < 1 || def.count <= 0) return [];
    const created: NpcRecord[] = [];
    const routeLen = computeRouteLength(def.route);
    const [minSpd, maxSpd] = def.speedRange ?? [1.15, 1.85];
    const pool = def.archetypes && def.archetypes.length > 0 ? def.archetypes : ['commuter'];
    const baseSeed = (this.worldSeed ^ hashString(def.cellId) ^ (def.seedOffset ?? 0)) >>> 0;
    const rng = mulberry32(baseSeed);

    for (let i = 0; i < def.count; i++) {
      const id = `${def.cellId}:npc:${i}`;
      if (this.records.has(id)) continue;

      const seed = Math.floor(rng() * 0xffffffff) >>> 0;
      const progress = routeLen > 0 ? rng() * routeLen : 0;
      const speed = minSpd + rng() * (maxSpd - minSpd);
      const direction: 1 | -1 = rng() >= 0.5 ? 1 : -1;
      const archetype = pool[Math.floor(rng() * pool.length)];
      const sample = sampleRoute(def.route, routeLen, progress, direction);

      const rec: NpcRecord = {
        id,
        cellId: def.cellId,
        seed,
        archetype,
        route: def.route,
        routeLength: routeLen,
        speed,
        direction,
        progress,
        x: sample.x,
        z: sample.z,
        yaw: sample.yaw,
        isLiveAgent: false
      };
      this.records.set(id, rec);
      created.push(rec);
    }

    this.spawnerCells.add(def.cellId);
    return created;
  }

  /**
   * Removes all records belonging to a cell (e.g. permanent despawn).
   */
  public removeCellSpawners(cellId: string): number {
    let removed = 0;
    for (const [id, rec] of this.records) {
      if (rec.cellId !== cellId) continue;
      if (rec.isLiveAgent) {
        rec.isLiveAgent = false;
        this.onDemoteAgent?.(rec);
      }
      this.records.delete(id);
      removed++;
    }
    this.spawnerCells.delete(cellId);
    return removed;
  }

  /**
   * Advances ALL logical NPC records using lightweight math and promotes/demotes
   * nearby records within `maxLiveAgents` using hysteresis radii.
   */
  public update(delta: number, focusX: number, focusZ: number): void {
    const dt = Math.max(0, Math.min(0.25, delta));
    const promoteSq = this.promoteRadius * this.promoteRadius;
    const demoteSq = this.demoteRadius * this.demoteRadius;

    this.candidates.length = 0;

    for (const rec of this.records.values()) {
      // Advance position purely by math (zero meshes, zero raycasts)
      if (rec.routeLength > 1e-4) {
        rec.progress = (rec.progress + rec.speed * rec.direction * dt) % rec.routeLength;
        if (rec.progress < 0) rec.progress += rec.routeLength;
        const sample = sampleRoute(rec.route, rec.routeLength, rec.progress, rec.direction);
        rec.x = sample.x;
        rec.z = sample.z;
        rec.yaw = sample.yaw;
      }

      const dx = rec.x - focusX;
      const dz = rec.z - focusZ;
      const distSq = dx * dx + dz * dz;

      const limitSq = rec.isLiveAgent ? demoteSq : promoteSq;
      if (distSq <= limitSq) {
        this.candidates.push({ rec, distSq });
      } else if (rec.isLiveAgent) {
        rec.isLiveAgent = false;
        this.onDemoteAgent?.(rec);
      }
    }

    // Prioritize closest candidates inside the live agent budget
    this.candidates.sort((a, b) => a.distSq - b.distSq);

    const budget = Math.min(this.maxLiveAgents, this.candidates.length);
    for (let i = 0; i < budget; i++) {
      const rec = this.candidates[i].rec;
      if (!rec.isLiveAgent) {
        rec.isLiveAgent = true;
        this.onPromoteAgent?.(rec);
      }
    }
    for (let i = budget; i < this.candidates.length; i++) {
      const rec = this.candidates[i].rec;
      if (rec.isLiveAgent) {
        rec.isLiveAgent = false;
        this.onDemoteAgent?.(rec);
      }
    }
  }

  public getRecords(): NpcRecord[] {
    return Array.from(this.records.values());
  }

  public getLiveRecords(): NpcRecord[] {
    const out: NpcRecord[] = [];
    for (const r of this.records.values()) {
      if (r.isLiveAgent) out.push(r);
    }
    return out;
  }

  public getStats(): NpcSchedulerStats {
    let liveAgents = 0;
    for (const r of this.records.values()) {
      if (r.isLiveAgent) liveAgents++;
    }
    return {
      totalRecords: this.records.size,
      liveAgents,
      maxLiveAgents: this.maxLiveAgents,
      spawners: this.spawnerCells.size
    };
  }
}

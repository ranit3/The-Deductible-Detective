# World Streaming & Co-Op Scaling Plan

Goal: keep adding buildings, NPCs and game logic without the whole world being loaded at once, while 2-player co-op
stays low-latency. This plan is built on what the code does **today** and is split into small, shippable phases.

## 1. Where we are today (baseline)

| Area | Current behaviour | Problem when the world grows |
|---|---|---|
| Visibility | Each building/biome has hand-written `distSq <= R*R` checks in `Environment.update`, `MountainOffroad.update`, `TownEnvironment` | Every new building needs new hard-coded math; easy to forget |
| Loading | Everything is **built at startup**; "streaming" only flips `.visible` | Startup time + RAM + draw-call count grow linearly with the world |
| Colliders | One global `environment.colliders[]` array (~130+) scanned by player, cars, NPCs | O(N) per query; grows with every building |
| NPCs / cars | One global list, all updated (cars sleep beyond 46 m) | CPU grows with NPC count |
| Lights | Fixed pool of 4 real lights (done) | OK, keep |
| Co-op | Whole-world snapshot on join; 20 Hz state of 1 player + 1 car | Snapshot grows with world; no interest filtering |

Already good and kept: pooled lights, scene prewarm, proximity toggles, terrain chunks (5x4), `VirtualPointLight`.

## 2. Target design: grid of "Cells" (world map)

Divide the world into square **cells of 64 m** (`cellX = floor(x/64)`, `cellZ = floor(z/64)`). Every placeable thing belongs to exactly one cell.

```
  z+
   ^   C(-1,1)  C(0,1)  C(1,1)   C(2,1)  ... mountain / camp / pond
   |   C(-1,0)  C(0,0)  C(1,0)   C(2,0)
   |   C(-1,-1) C(0,-1) C(1,-1)  C(2,-1)
   +-----------------------------------> x+
   C(0,0)   = Bakery, Main Street, Garage     (spawn)
   C(-1,-1) = Hawthorne House + attached garage, Auto Gallery dealership (z~-57)
   C(1..3,*)= East road, Pinecrest mountain, Silverpine river, camp + pond (x>24, camp ~16,72)
```

### Cell states (distance rings around the focus = driven car if driving, else player)

| Ring | Distance | State | What exists |
|---|---|---|---|
| 0 (active) | <= 1 cell | **ACTIVE** | Full meshes, interiors, colliders, NPC AI, lights, physics |
| 1 (near) | <= 2 cells | **VISIBLE** | Exterior LOD meshes only, no interiors, colliders on, NPCs simplified |
| 2 (far) | <= 3 cells | **PROXY** | Merged low-poly silhouette / impostor, no colliders, no NPCs |
| 3+ | beyond | **UNLOADED** | Geometry/material/texture **disposed**; only a tiny record kept (id, position, persistent state) |

Hysteresis: load at ring N, unload at ring N+0.25 cell so walking on a border never thrashes.
Vehicles are fast, so use a **look-ahead point** (`pos + velocity * 2s`) as the focus for load decisions.

## 3. The Cell contract (how new content is added)

Every building, plot, biome, NPC spawner implements one small interface, so adding content never touches
`Environment.update` again:

```ts
interface WorldCell {
  id: string;                    // "city_0_0"
  bounds: { minX; maxX; minZ; maxZ };
  // Heavy work. Async, can be split across frames. Idempotent.
  load(ctx: CellContext): Promise<void>;
  // Switch detail level without rebuilding (exterior <-> interior <-> proxy)
  setState(state: 'active' | 'visible' | 'proxy'): void;
  unload(): void;                // dispose geometry/materials/textures, remove colliders/NPCs/lights
  update?(dt: number): void;     // only called while ACTIVE
  getPersistentState(): object;  // doors open, broken fences, bought cars (small!)
  applyPersistentState(s: object): void;
}
```

`CellManager` (new, `src/scene/world/CellManager.ts`) owns: the cell registry, the ring math, a **load queue with a per-frame
time budget (~3 ms)** so loading never spikes a frame, and a warm cache of recently unloaded cells (LRU, ~6 cells).

Existing classes map 1:1: `HawthorneHouse`, `CarDealership`, `ModernCarGarage`, `CampingArea`, `MountainOffroad` chunks
become cells with minimal refactor (their `setInteriorLoaded` becomes `setState`).

## 4. Collision, NPCs, vehicles per cell

- **Colliders:** each cell owns its collider list. A `SpatialHash` (cell-sized buckets, 8 m sub-grid) answers
  "colliders near (x,z)" in O(1). Player/cars/NPCs query only their bucket + neighbours instead of the global array.
- **NPCs:** a `NpcSpawner` per cell declares population (`{ count, routes, schedule }`). NPCs only *exist as live
  agents* in ACTIVE/VISIBLE cells. When a cell leaves VISIBLE, its NPCs collapse to a **tiny record**
  `{id, route, progress}` that advances by math (no meshes, no physics). When the cell wakes, they are re-spawned at the
  simulated position. This is what lets you add hundreds of NPCs cheaply.
- **Traffic / parked cars:** same idea; only ACTIVE cells run `DrivableCar.update` (today's 46 m sleep rule becomes
  the cell rule). Player-owned/purchased cars are *persistent entities* that keep a record even when their cell unloads.
- **Interiors:** exist only while the cell is ACTIVE *and* the player is within the door radius (two-level streaming,
  as house/dealership do today but through the contract).

## 5. Assets and loading

- Build geometry **lazily in `load()`**, not in constructors (today everything is built at boot).
- Share materials/textures through a ref-counted `AssetCache` (procedural textures are currently created per call;
  cache by key so 50 houses don't make 50 copies).
- Use `InstancedMesh` for repeated props (trees, fences, lamps, grass); merge static building shells per material.
- Dispose properly on unload (`geometry.dispose()`, `material.dispose()`, textures via cache refcount).
- Keep the existing **prewarm** idea but per cell type: compile one representative of each material/shader once at boot
  (hidden), so first-time loads of a cell never trigger shader compiles. Light count stays constant (pool).

## 6. Co-op that stays low-latency as the world grows

Principles: **sync intent, not the world; only send what the partner can see.**

1. **Deterministic world, small deltas.** World content comes from the repo (same on both PCs). Only *changes* are
   networked: door toggles, broken fences, bought cars, damage. These are keyed by `cellId + entityId`.
2. **Interest management.** Each peer sends its `cellId` with state. Per-entity events (door, fence, shot, car) are
   only sent if the partner is within ~2 cells. Far partner => only the 20 Hz player state (about 60 bytes).
3. **Join snapshot per cell, lazily.** Instead of one giant snapshot, the guest requests `getPersistentState(cellId)`
   when it *loads* that cell. Snapshot size never grows with world size.
4. **Authority rules (host-authoritative for shared sim):**
   - Each player is authoritative for their own avatar and the car they drive (already true).
   - **NPCs & traffic are simulated on the host only**, and the host sends compact NPC state for NPCs in the cells
     the guest occupies (id, x, z, yaw, anim, 10 Hz, quantized to int16). Guest just interpolates.
   - Seed NPC schedules from a shared `worldSeed + time`, so far-away NPCs need **no** network traffic at all.
5. **Latency tricks (already partly in place):** 20 Hz send, interpolation (14/s lerp), snap on teleport > 20 m.
   Next: send as **binary** (`serialization: 'binary'`, quantized ints) instead of JSON, add a 100 ms render delay
   with 2-snapshot interpolation, add dead-reckoning (extrapolate by velocity <= 250 ms) for cars, and a small
   client-side prediction for the local player (already instant, since it's local).
6. **Reliability split:** unreliable channel for transforms (drop old packets), reliable channel for events.
7. **TURN fallback** (Cloudflare/coturn) for strict NATs so connection stays direct-or-relayed with low RTT.

## 7. Content workflow for developers

Adding a new building becomes:
1. Create `src/scene/world/cells/<Name>Cell.ts` implementing `WorldCell`.
2. Register it in `worldMap.ts` with its cell coordinates (one line).
3. Declare NPC spawners / colliders / persistent state inside the cell. **No edits to `Environment`, `SceneManager`
   or `main.ts`.**

`worldMap.ts` is the single readable "map" of the game (id -> cell coords -> class), plus a debug overlay (toggle with a
key) drawing cell borders and each cell's state colour so streaming is visible while developing.

## 8. Phased rollout (each phase is shippable and testable)

| Phase | Work | Win |
|---|---|---|
| P0 (done) | Pooled lights, scene prewarm, auto-quality, camera drag fix | Removed chunk-crossing hitches |
| P1 (done) | `CellManager` + `WorldCell` interface + debug overlay; wrap existing buildings (no behaviour change) | One place for all streaming math |
| P2 (done) | Per-cell collider lists + `SpatialHash`; cars/player/NPC queries use it | Collision cost flat as world grows |
| P3 (done) | Lazy `load()`/`unload()` with time-sliced queue + `AssetCache` + dispose | Startup and RAM drop; unlimited buildings |
| P4 (done) | NPC record/agent split + per-cell spawners + shared schedule seed | Hundreds of NPCs at ~constant cost |
| P5 (done) | Co-op interest management + per-cell snapshots + host-sim NPC sync | Co-op cost independent of world size |
| P6 (done) | Binary quantized netcode, render delay + dead-reckoning, TURN | Smooth, low-latency on bad networks |
| P7 (done) | Instancing/merging pass + proxy LODs for ring 2 | Draw calls stay flat |

## 9. Budgets to enforce (add as asserts / debug HUD)

- Frame: <= 16.6 ms; cell load slice <= 3 ms/frame.
- Live meshes <= ~4,000; draw calls <= ~600; real lights = 4 + muzzle.
- Live NPC agents <= ~40 (the rest are records); live cars <= ~15.
- Co-op: <= 5 KB/s steady, snapshot per cell <= 2 KB, RTT shown in the HUD pill (already present).

## 10. Risks / notes

- Refactoring constructors into async `load()` is the biggest change: do it building by building (P1 wraps first).
- Dispose bugs leak GPU memory; add a debug counter (`renderer.info.memory`) to the overlay and watch it while walking
  a loop around the map.
- Keep deterministic ids (`cellId:entity:n`) from day one so co-op events line up across both PCs.

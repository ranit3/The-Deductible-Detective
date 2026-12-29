import assert from 'assert';
import * as THREE from 'three';
import { BoundingBox2D } from '../PlayerCharacter';
import { AssetCache } from '../world/AssetCache';
import { CellManager } from '../world/CellManager';
import { CellContext, CellState, WorldCell, worldToCellCoord } from '../world/WorldCell';

console.log('--- RUNNING PHASE P3 LAZY STREAMING & ASSET CACHE TEST SUITE ---');

// 1. AssetCache ref-counting & safe disposeObject3D
const cache = new AssetCache();
let matDisposeCalls = 0;
let geoDisposeCalls = 0;

const sharedMatA = cache.acquireMaterial('brick', () => {
  const m = new THREE.MeshBasicMaterial({ color: 0xaa3333 });
  const orig = m.dispose.bind(m);
  m.dispose = () => {
    matDisposeCalls++;
    orig();
  };
  return m;
});
const sharedMatB = cache.acquireMaterial('brick', () => new THREE.MeshBasicMaterial({ color: 0x00ff00 }));
assert.strictEqual(sharedMatA, sharedMatB, 'Expected cached material to be reused');
assert.strictEqual(cache.getStats().totalRefs, 2);

const uniqueGeo = new THREE.BoxGeometry(1, 1, 1);
const origGeoDispose = uniqueGeo.dispose.bind(uniqueGeo);
uniqueGeo.dispose = () => {
  geoDisposeCalls++;
  origGeoDispose();
};
const group = new THREE.Group();
group.add(new THREE.Mesh(uniqueGeo, sharedMatA));

// disposeObject3D must dispose non-shared geo, but keep shared AssetCache material alive!
cache.disposeObject3D(group);
assert.strictEqual(geoDisposeCalls, 1, 'Unique geometry should be disposed');
assert.strictEqual(matDisposeCalls, 0, 'AssetCache-managed material must NOT be disposed directly');

// Release first ref -> still alive
assert.strictEqual(cache.releaseMaterial('brick'), false);
assert.strictEqual(matDisposeCalls, 0);

// Release final ref -> disposed exactly once
assert.strictEqual(cache.releaseMaterial('brick'), true);
assert.strictEqual(matDisposeCalls, 1);
assert.strictEqual(cache.getStats().materials, 0);

// 2. CellManager lazy load queue, LRU warm eviction, collider lifecycle & persistent state round-trip
const scene = new THREE.Scene();
const liveColliders = new Set<BoundingBox2D>();
const manager = new CellManager(scene, {
  frameLoadBudgetMs: 0.0, // forces at most 1 queued lazy cell start per frame
  maxWarmCells: 2,
  onAddCollider: (b) => liveColliders.add(b),
  onRemoveCollider: (b) => liveColliders.delete(b)
});

interface LazyTestHandle {
  cell: WorldCell;
  loads: number;
  unloads: number;
  doorOpen: boolean;
  box: BoundingBox2D;
}

const makeLazyCell = (id: string, x: number): LazyTestHandle => {
  const box: BoundingBox2D = { minX: x - 5, maxX: x + 5, minZ: -5, maxZ: 5 };
  let activeCtx: CellContext | null = null;
  let shared: THREE.Material | null = null;
  const handle: LazyTestHandle = {
    loads: 0,
    unloads: 0,
    doorOpen: false,
    box,
    cell: {
      id,
      cx: worldToCellCoord(x),
      cz: 0,
      bounds: { minX: x - 5, maxX: x + 5, minZ: -5, maxZ: 5 },
      activeRadius: 20,
      visibleRadius: 35,
      proxyRadius: 50,
      async load(ctx) {
        activeCtx = ctx;
        handle.loads++;
        shared = ctx.assets.acquireMaterial('shared_wall', () => new THREE.MeshBasicMaterial());
        ctx.addCollider(box);
      },
      setState(_s: CellState) {},
      unload() {
        handle.unloads++;
        if (activeCtx && shared) {
          activeCtx.removeCollider(box);
          activeCtx.assets.releaseMaterial('shared_wall');
        }
        shared = null;
        activeCtx = null;
      },
      getPersistentState() {
        return { doorOpen: handle.doorOpen };
      },
      applyPersistentState(state) {
        handle.doorOpen = Boolean(state.doorOpen);
      }
    }
  };
  return handle;
};

const cA = makeLazyCell('lazy_a', 0);
const cB = makeLazyCell('lazy_b', 100);
const cC = makeLazyCell('lazy_c', 200);
const cD = makeLazyCell('lazy_d', 0); // colocated with cA to test time-sliced queue (2 queued at origin)

manager.register(cA.cell);
manager.register(cB.cell);
manager.register(cC.cell);
manager.register(cD.cell);

const waitMicrotasks = () => new Promise((r) => setTimeout(r, 10));

(async () => {
  // Frame 1 at x=0: queues cA + cD, starts only 1 because frameLoadBudgetMs = 0
  manager.update(0, 0.016, new THREE.Vector3(0, 0, 0));
  assert.strictEqual(manager.getStats().queuedLoads, 1, 'Time-sliced budget should leave 1 load queued');
  await waitMicrotasks();

  // Frame 2 at x=0: drains the second queued cell
  manager.update(0.1, 0.016, new THREE.Vector3(0, 0, 0));
  await waitMicrotasks();
  assert.strictEqual(cA.loads, 1);
  assert.strictEqual(cD.loads, 1);
  assert.strictEqual(liveColliders.size, 2);

  // Persist a state change in cA before leaving
  cA.doorOpen = true;

  // Move to x=100 (cA and cD enter warm cache, count = 2 == maxWarmCells -> no eviction yet)
  manager.update(0.2, 0.016, new THREE.Vector3(100, 0, 0));
  await waitMicrotasks();
  assert.strictEqual(manager.getStats().warmCells, 2);
  assert.strictEqual(manager.evictions, 0);

  // Move to x=200 (cB enters warm cache -> count = 3 > 2 -> oldest cell evicted!)
  manager.update(0.3, 0.016, new THREE.Vector3(200, 0, 0));
  await waitMicrotasks();
  assert.strictEqual(manager.evictions, 1, 'LRU warm cache must evict oldest cell');
  assert.strictEqual(cA.unloads + cD.unloads, 1, 'Exactly one cell unloaded on first eviction');

  // Force cA eviction if cD went first by visiting x=400 (cC joins warm cache)
  manager.update(0.4, 0.016, new THREE.Vector3(400, 0, 0));
  assert.strictEqual(cA.unloads, 1, 'cA should now be evicted and unloaded');
  assert.strictEqual(liveColliders.has(cA.box), false, 'Evicted cell collider must be removed');

  // Return to x=0: cA reloads from scratch and MUST restore doorOpen = true!
  cA.doorOpen = false;
  manager.update(0.5, 0.016, new THREE.Vector3(0, 0, 0));
  await waitMicrotasks();
  if (!manager.isCellLoaded(cA.cell.id)) {
    manager.update(0.6, 0.016, new THREE.Vector3(0, 0, 0));
    await waitMicrotasks();
  }
  assert.strictEqual(cA.loads, 2, 'Evicted cell must reload on re-entry');
  assert.strictEqual(cA.doorOpen, true, 'Persistent state must be restored on reload');
  assert.strictEqual(liveColliders.has(cA.box), true, 'Reloaded cell collider must re-register');

  manager.dispose();
  assert.strictEqual(manager.assets.getStats().materials, 0, 'dispose() must clear AssetCache');

  console.log('✓ Verified AssetCache ref-counting, time-sliced queue, LRU eviction & state restore.');
  console.log('--- ALL PHASE P3 STREAMING TESTS PASSED SUCCESSFULLY! ---');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

import assert from 'assert';
import * as THREE from 'three';
import { CellManager } from '../world/CellManager';
import { CellState, WorldCell, worldToCellCoord } from '../world/WorldCell';

console.log('--- RUNNING PHASE P1 CELL MANAGER TEST SUITE ---');

const scene = new THREE.Scene();
const manager = new CellManager(scene);

const transitions: CellState[] = [];
let activeUpdates = 0;
let visibleUpdates = 0;
let persistedFlag = false;

const testCell: WorldCell = {
  id: 'test_0_0',
  label: 'Test Cell',
  cx: worldToCellCoord(0),
  cz: worldToCellCoord(0),
  bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
  activeRadius: 20,
  visibleRadius: 40,
  proxyRadius: 60,
  preloaded: true,
  async load() {},
  setState(s) {
    transitions.push(s);
  },
  unload() {},
  update() {
    activeUpdates++;
  },
  updateVisible() {
    visibleUpdates++;
  },
  getPersistentState() {
    return { flag: persistedFlag };
  },
  applyPersistentState(state) {
    persistedFlag = Boolean(state.flag);
  }
};

manager.register(testCell);

// 1. Inside active radius -> active + update() called
manager.update(0, 0.016, new THREE.Vector3(5, 0, 0));
assert.strictEqual(manager.getCellState('test_0_0'), 'active');
assert.strictEqual(activeUpdates, 1);

// 2. Hysteresis check: moving just past 20 m (to 22 m) stays active (< 20 + 3.2)
manager.update(0.1, 0.016, new THREE.Vector3(22, 0, 0));
assert.strictEqual(manager.getCellState('test_0_0'), 'active');

// 3. Past hysteresis margin (to 28 m) -> drops to visible + updateVisible() called
manager.update(0.2, 0.016, new THREE.Vector3(28, 0, 0));
assert.strictEqual(manager.getCellState('test_0_0'), 'visible');
assert.strictEqual(visibleUpdates, 1);

// 4. Further out (to 50 m) -> proxy
manager.update(0.3, 0.016, new THREE.Vector3(50, 0, 0));
assert.strictEqual(manager.getCellState('test_0_0'), 'proxy');

// 5. Far beyond proxy (to 100 m) -> unloaded
manager.update(0.4, 0.016, new THREE.Vector3(100, 0, 0));
assert.strictEqual(manager.getCellState('test_0_0'), 'unloaded');

// 6. Look-ahead pre-activation: jump to 32 m moving quickly toward origin at -25 m/s
manager.update(0.5, 0.016, new THREE.Vector3(32, 0, 0)); // resets velocity (teleport ignored)
for (let i = 0; i < 12; i++) {
  manager.update(0.6 + i * 0.05, 0.05, new THREE.Vector3(32 - i * 0.8, 0, 0));
}
assert.strictEqual(
  manager.getCellState('test_0_0'),
  'active',
  'Fast approach should pre-activate cell via look-ahead'
);

// 7. Persistent state round-trip
persistedFlag = true;
const snap = manager.getPersistentSnapshot();
persistedFlag = false;
manager.applyPersistentSnapshot(snap);
assert.strictEqual(persistedFlag, true);

// 8. Stats check
const stats = manager.getStats();
assert.strictEqual(stats.total, 1);
assert.strictEqual(stats.active, 1);

manager.dispose();
console.log(`✓ Transitions verified: ${transitions.join(' -> ')}`);
console.log('--- ALL PHASE P1 CELL MANAGER TESTS PASSED SUCCESSFULLY! ---');

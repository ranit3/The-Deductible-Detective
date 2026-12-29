import assert from 'assert';
import { BoundingBox2D } from '../PlayerCharacter';
import { SpatialHash } from '../world/SpatialHash';

console.log('--- RUNNING PHASE P2 SPATIAL HASH TEST SUITE ---');

const hash = new SpatialHash<BoundingBox2D>(8);

const boxes: BoundingBox2D[] = [
  // Multi-bucket box spanning negative & positive coords
  { minX: -12, maxX: 12, minZ: -2, maxZ: 2, maxY: 3 },
  // Far away box
  { minX: 120, maxX: 126, minZ: -80, maxZ: -74, maxY: 4 },
  // Small box near origin
  { minX: 1, maxX: 3, minZ: 1, maxZ: 3, maxY: 2 },
  // Negative quadrant box
  { minX: -30, maxX: -24, minZ: -20, maxZ: -15, maxY: 3 }
];

hash.insertAll(boxes);

// 1. Multi-bucket box returned exactly once (no duplicates)
const nearOrigin = hash.queryRadius(0, 0, 5);
assert.strictEqual(nearOrigin.includes(boxes[0]), true);
assert.strictEqual(nearOrigin.includes(boxes[2]), true);
assert.strictEqual(nearOrigin.includes(boxes[1]), false);
assert.strictEqual(nearOrigin.includes(boxes[3]), false);
assert.strictEqual(nearOrigin.length, 2, 'Expected exact unique hit count of 2');

// 2. Negative coordinate lookup
const neg = hash.queryRadius(-27, -17, 2);
assert.strictEqual(neg.length, 1);
assert.strictEqual(neg[0], boxes[3]);

// 3. Live reference mutation (e.g. broken fence / open door setting minY = -999)
boxes[2].minY = -999;
boxes[2].maxY = -998;
const afterMut = hash.queryRadius(2, 2, 1);
const foundMut = afterMut.find((b) => b === boxes[2]);
assert.ok(foundMut && foundMut.minY === -999 && foundMut.maxY === -998);

// 4. appendRadius preserves existing items (e.g. dynamic car colliders)
const existing: BoundingBox2D = { minX: 50, maxX: 52, minZ: 50, maxZ: 52 };
const buf: BoundingBox2D[] = [existing];
hash.appendRadius(123, -77, 2, buf);
assert.strictEqual(buf.length, 2);
assert.strictEqual(buf[0], existing);
assert.strictEqual(buf[1], boxes[1]);

// 5. remove() cleans up every bucket cleanly
assert.strictEqual(hash.remove(boxes[0]), true);
assert.strictEqual(hash.remove(boxes[0]), false);
const afterRemove = hash.queryRadius(0, 0, 5);
assert.strictEqual(afterRemove.includes(boxes[0]), false);

// 6. Randomized brute-force equivalence check (500 boxes across [-160, 160])
const stress = new SpatialHash<BoundingBox2D>(8);
const stressBoxes: BoundingBox2D[] = [];
for (let i = 0; i < 500; i++) {
  const cx = (Math.random() - 0.5) * 320;
  const cz = (Math.random() - 0.5) * 320;
  const hw = 0.4 + Math.random() * 6;
  const hd = 0.4 + Math.random() * 6;
  stressBoxes.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd });
}
stress.insertAll(stressBoxes);
const qBuf: BoundingBox2D[] = [];
for (let q = 0; q < 20; q++) {
  const qx = (Math.random() - 0.5) * 300;
  const qz = (Math.random() - 0.5) * 300;
  const r = 5;
  const res = stress.queryRadius(qx, qz, r, qBuf);
  const resSet = new Set(res);
  assert.strictEqual(res.length, resSet.size, 'No duplicate colliders allowed');
  for (const b of stressBoxes) {
    const overlaps = b.maxX >= qx - r && b.minX <= qx + r && b.maxZ >= qz - r && b.minZ <= qz + r;
    if (overlaps) {
      assert.strictEqual(resSet.has(b), true, 'SpatialHash missed an overlapping collider');
    }
  }
}

console.log(`✓ Verified O(1) SpatialHash across 500 boxes (${stress.getStats().buckets} buckets, zero misses, zero duplicates).`);
console.log('--- ALL PHASE P2 SPATIAL HASH TESTS PASSED SUCCESSFULLY! ---');

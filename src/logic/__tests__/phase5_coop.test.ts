import assert from 'assert';
import {
  INTEREST_CELL_RADIUS,
  decodeNpcTuple,
  encodeNpcTuple,
  isWithinInterestRange,
  worldCoordToCell
} from '../multiplayerTypes';

console.log('--- RUNNING PHASE P5 CO-OP INTEREST & NPC SYNC TEST SUITE ---');

// 1. Cell coordinate mapping
assert.strictEqual(worldCoordToCell(0), 0);
assert.strictEqual(worldCoordToCell(63.9), 0);
assert.strictEqual(worldCoordToCell(64), 1);
assert.strictEqual(worldCoordToCell(-0.1), -1);
assert.strictEqual(worldCoordToCell(-64.1), -2);

// 2. Interest range (+/- 2 cells Chebyshev)
assert.strictEqual(isWithinInterestRange(0, 0, 0, 0), true);
assert.strictEqual(isWithinInterestRange(0, 0, INTEREST_CELL_RADIUS, -INTEREST_CELL_RADIUS), true);
assert.strictEqual(isWithinInterestRange(0, 0, INTEREST_CELL_RADIUS + 1, 0), false);
assert.strictEqual(isWithinInterestRange(-1, -1, 2, -1), false);
assert.strictEqual(isWithinInterestRange(-1, -1, 1, 1), true);

// 3. Compact quantized NPC tuple round-trip accuracy
const encoded = encodeNpcTuple('npc_courier_leo', -14.374, 29.886, 1.5708, true, true);
const decoded = decodeNpcTuple(encoded);
assert.strictEqual(decoded.id, 'npc_courier_leo');
assert.ok(Math.abs(decoded.x - (-14.374)) <= 0.005, `Position quantization drift: ${decoded.x}`);
assert.ok(Math.abs(decoded.z - 29.886) <= 0.005, `Position quantization drift: ${decoded.z}`);
assert.ok(Math.abs(decoded.yaw - 1.5708) <= 0.001, `Yaw quantization drift: ${decoded.yaw}`);
assert.strictEqual(decoded.isDowned, true);
assert.strictEqual(decoded.isFighting, true);

// 4. Compact byte size check (<= 48 bytes JSON per NPC tuple)
const jsonBytes = JSON.stringify(encoded).length;
assert.ok(jsonBytes <= 48, `Expected compact NPC tuple <= 48 bytes, got ${jsonBytes}`);

// 5. Standing idle NPC flags clear properly
const idle = decodeNpcTuple(encodeNpcTuple('npc_1', 0, 0, 0, false, false));
assert.strictEqual(idle.isDowned, false);
assert.strictEqual(idle.isFighting, false);

console.log(`✓ Interest range, per-cell coords, and quantized NPC tuple (${jsonBytes} B/NPC) verified.`);
console.log('--- ALL PHASE P5 CO-OP TESTS PASSED SUCCESSFULLY! ---');

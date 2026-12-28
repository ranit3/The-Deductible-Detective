import assert from 'assert';
import {
  ROOM_CODE_LENGTH,
  ROOM_PEER_PREFIX,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  roomCodeToPeerId,
  sanitizeDisplayName
} from '../multiplayerTypes';

console.log('--- RUNNING MULTIPLAYER PROTOCOL TEST SUITE ---');

// 1. Room code generation produces valid unambiguous 6-char codes
for (let i = 0; i < 40; i++) {
  const code = generateRoomCode();
  assert.strictEqual(code.length, ROOM_CODE_LENGTH, 'Room code must be 6 chars');
  assert.strictEqual(isValidRoomCode(code), true, 'Generated code must be valid');
  assert.strictEqual(/[01OIL]/.test(code), false, 'Should avoid ambiguous characters');
}

// 2. Normalization strips punctuation/spaces and uppercases
assert.strictEqual(normalizeRoomCode(' ab-c 234 '), 'ABC234');
assert.strictEqual(normalizeRoomCode('k7p2m9xyz'), 'K7P2M9');
assert.strictEqual(isValidRoomCode('AB-C23'), false);
assert.strictEqual(isValidRoomCode('AB-C234'), true);

// 3. Deterministic peer IDs
assert.strictEqual(roomCodeToPeerId('ab-c234'), `${ROOM_PEER_PREFIX}ABC234`);

// 4. Display name sanitization
assert.strictEqual(sanitizeDisplayName('   Alice   Smith   '), 'Alice Smith');
assert.strictEqual(sanitizeDisplayName('   ', 'Detective 1'), 'Detective 1');
assert.strictEqual(sanitizeDisplayName('A'.repeat(40)).length, 18);

console.log('--- ALL MULTIPLAYER PROTOCOL TESTS PASSED SUCCESSFULLY! ---');

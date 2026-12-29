import assert from 'assert';
import { decodeStatePacket, encodeStatePacket } from '../BinaryNetCodec';
import { SnapshotBuffer } from '../SnapshotBuffer';
import type { PlayerNetState, VehicleNetState } from '../../logic/multiplayerTypes';

console.log('--- RUNNING PHASE P6 BINARY NETCODE & SNAPSHOT BUFFER TEST SUITE ---');

// 1. Player-only binary round-trip
const playerState: PlayerNetState = {
  x: -14.234,
  y: 3.141,
  z: 27.896,
  cellX: -1,
  cellZ: 0,
  yaw: 1.842,
  speed: 6.45,
  isGrounded: true,
  isRunning: true,
  isPistolEquipped: true,
  isAiming: false,
  housePoseMode: 'sit',
  meleeType: 'punch_hook',
  activeCarId: null,
  activeCarBodyType: null
};

const pBuf = encodeStatePacket(playerState, null);
const pDec = decodeStatePacket(pBuf);
assert.ok(pDec, 'Failed to decode player binary packet');
assert.ok(pDec.byteLength <= 28, `Expected compact on-foot packet <= 28 B, got ${pDec.byteLength}`);
assert.ok(Math.abs(pDec.state.x - playerState.x) <= 0.01);
assert.ok(Math.abs(pDec.state.y - playerState.y) <= 0.01);
assert.ok(Math.abs(pDec.state.z - playerState.z) <= 0.01);
assert.ok(Math.abs(pDec.state.yaw - playerState.yaw) <= 0.002);
assert.strictEqual(pDec.state.cellX, -1);
assert.strictEqual(pDec.state.cellZ, 0);
assert.strictEqual(pDec.state.isRunning, true);
assert.strictEqual(pDec.state.isPistolEquipped, true);
assert.strictEqual(pDec.state.isAiming, false);
assert.strictEqual(pDec.state.housePoseMode, 'sit');
assert.strictEqual(pDec.state.meleeType, 'punch_hook');
assert.strictEqual(pDec.vehicle, null);

// 2. Player + active vehicle binary round-trip
const carState: VehicleNetState = {
  id: 'car_nsx_red',
  x: 12.5,
  y: 0.03,
  z: -42.75,
  heading: -1.57,
  speed: 24.3,
  steerAngle: 0.42,
  suspPitch: -0.04,
  suspRoll: 0.08,
  crashRoll: 0,
  crashPitch: 0,
  damage: 34,
  headlightsOn: true,
  doorsOpen: false,
  doorFLOpen: true,
  doorFROpen: false,
  hoodOpen: false,
  trunkOpen: true,
  roofOpen: false,
  engineHatchOpen: true,
  isFallen: false
};
const vBuf = encodeStatePacket({ ...playerState, activeCarId: 'car_nsx_red', activeCarBodyType: 'nsx' }, carState);
const vDec = decodeStatePacket(vBuf);
assert.ok(vDec && vDec.vehicle, 'Failed to decode player+vehicle binary packet');
assert.ok(vDec.byteLength <= 80, `Expected compact car packet <= 80 B, got ${vDec.byteLength}`);
assert.strictEqual(vDec.vehicle.id, 'car_nsx_red');
assert.strictEqual(vDec.vehicle.headlightsOn, true);
assert.strictEqual(vDec.vehicle.doorFLOpen, true);
assert.strictEqual(vDec.vehicle.trunkOpen, true);
assert.strictEqual(vDec.vehicle.engineHatchOpen, true);
assert.strictEqual(vDec.vehicle.damage, 34);
assert.ok(Math.abs(vDec.vehicle.speed - 24.3) <= 0.02);

// 3. Reject corrupt / truncated buffers cleanly
assert.strictEqual(decodeStatePacket(new ArrayBuffer(5)), null);
const badMagic = new Uint8Array(vBuf.slice(0));
badMagic[0] = 0x00;
assert.strictEqual(decodeStatePacket(badMagic), null);

// 4. SnapshotBuffer 100 ms render-delay interpolation & angle wrap
const sb = new SnapshotBuffer({ renderDelayMs: 100, maxExtrapMs: 250 });
sb.push({ tMs: 1000, x: 0, y: 0, z: 0, heading: 3.1, speed: 10 });
sb.push({ tMs: 1100, x: 10, y: 0, z: 0, heading: -3.1, speed: 10 });
const mid = sb.sample(1150); // targetT = 1050 (exact midpoint)
assert.ok(mid, 'Expected interpolated sample');
assert.ok(Math.abs(mid.x - 5.0) < 0.001, `Midpoint X mismatch: ${mid.x}`);
assert.ok(Math.abs(Math.abs(mid.heading) - Math.PI) < 0.08, `Shortest-angle wrap failed: ${mid.heading}`);

// 5. Dead-reckoning extrapolation clamped to 250 ms
const straight = new SnapshotBuffer({ renderDelayMs: 100, maxExtrapMs: 250 });
straight.push({ tMs: 1000, x: 0, y: 0, z: 0, heading: 0, speed: 10 });
straight.push({ tMs: 1100, x: 0, y: 0, z: 1, heading: 0, speed: 10 });
const ex100 = straight.sample(1300); // targetT = 1200 -> +100ms = +1.0m
assert.ok(ex100 && Math.abs(ex100.z - 2.0) < 0.01, `Dead-reckoning +100ms failed: ${ex100?.z}`);
const exHuge = straight.sample(2500); // targetT = 2400 -> clamped to +250ms = +2.5m
assert.ok(exHuge && Math.abs(exHuge.z - 3.5) < 0.01, `Dead-reckoning clamp failed: ${exHuge?.z}`);

console.log(
  `✓ Binary packets (${pDec.byteLength} B foot / ${vDec.byteLength} B car), ` +
  `100 ms render-delay interp & 250 ms dead-reckoning verified.`
);
console.log('--- ALL PHASE P6 NETCODE TESTS PASSED SUCCESSFULLY! ---');

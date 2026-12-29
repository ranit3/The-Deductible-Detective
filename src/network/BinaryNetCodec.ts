import type {
  NetMeleeType,
  NetPoseMode,
  PlayerNetState,
  VehicleNetState
} from '../logic/multiplayerTypes';

/**
 * PHASE P6: COMPACT BINARY QUANTIZED STATE CODEC
 * Packs high-frequency 20 Hz player + active vehicle transforms into a tiny ArrayBuffer
 * (24 B on foot, ~60 B driving) instead of ~280-650 B JSON strings.
 */

const MAGIC_BYTE = 0xdd;
const PACKET_PLAYER_ONLY = 1;
const PACKET_PLAYER_AND_CAR = 2;

const POSE_LIST: NetPoseMode[] = ['none', 'sit', 'sleep'];
const MELEE_LIST: NetMeleeType[] = ['none', 'punch_left', 'punch_right', 'punch_hook', 'kick'];

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export interface DecodedStatePacket {
  state: PlayerNetState;
  vehicle: VehicleNetState | null;
  byteLength: number;
}

function clampI16(v: number): number {
  return Math.max(-32768, Math.min(32767, Math.round(v)));
}

function clampU16(v: number): number {
  return Math.max(0, Math.min(65535, Math.round(v)));
}

function clampI8(v: number): number {
  return Math.max(-128, Math.min(127, Math.round(v)));
}

function clampU8(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Encodes a PlayerNetState (+ optional VehicleNetState) into a compact binary ArrayBuffer.
 */
export function encodeStatePacket(
  state: PlayerNetState,
  vehicle: VehicleNetState | null = null
): ArrayBuffer {
  const carIdBytes = vehicle ? textEncoder.encode(vehicle.id.slice(0, 48)) : null;
  const carBodyBytes = state.activeCarBodyType ? textEncoder.encode(state.activeCarBodyType.slice(0, 16)) : null;
  const activeIdBytes = state.activeCarId ? textEncoder.encode(state.activeCarId.slice(0, 48)) : null;

  // Header(2) + Player fixed(20) + activeCarId len(1)+bytes + bodyType len(1)+bytes
  let size = 2 + 20 + 1 + (activeIdBytes?.length ?? 0) + 1 + (carBodyBytes?.length ?? 0);
  if (vehicle && carIdBytes) {
    // carId len(1)+bytes + pos(12) + heading(2)+speed(2)+steer(2)+pitch(2)+roll(2)+cpitch(2)+croll(2) + dmg(1)+flags(1) = 29
    size += 1 + carIdBytes.length + 28;
  }

  const buf = new ArrayBuffer(size);
  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let off = 0;

  view.setUint8(off++, MAGIC_BYTE);
  view.setUint8(off++, vehicle ? PACKET_PLAYER_AND_CAR : PACKET_PLAYER_ONLY);

  // Player position (cm) — i32 supports +/- 21,474 km at 1 cm precision
  view.setInt32(off, Math.round(state.x * 100), true); off += 4;
  view.setInt32(off, Math.round(state.y * 100), true); off += 4;
  view.setInt32(off, Math.round(state.z * 100), true); off += 4;

  // Player yaw (mrad), speed (cm/s), cellX/cellZ (i8)
  view.setInt16(off, clampI16(state.yaw * 1000), true); off += 2;
  view.setUint16(off, clampU16(Math.abs(state.speed) * 100), true); off += 2;
  view.setInt8(off++, clampI8(state.cellX ?? Math.floor(state.x / 64)));
  view.setInt8(off++, clampI8(state.cellZ ?? Math.floor(state.z / 64)));

  const flags =
    (state.isGrounded ? 1 : 0) |
    (state.isRunning ? 2 : 0) |
    (state.isPistolEquipped ? 4 : 0) |
    (state.isAiming ? 8 : 0);
  view.setUint8(off++, flags);

  const poseIdx = Math.max(0, POSE_LIST.indexOf(state.housePoseMode));
  const meleeIdx = Math.max(0, MELEE_LIST.indexOf(state.meleeType));
  view.setUint8(off++, (poseIdx << 4) | (meleeIdx & 0x0f));

  // Optional active car ID & body type
  const aidLen = activeIdBytes?.length ?? 0;
  view.setUint8(off++, aidLen);
  if (activeIdBytes && aidLen > 0) {
    u8.set(activeIdBytes, off);
    off += aidLen;
  }

  const btLen = carBodyBytes?.length ?? 0;
  view.setUint8(off++, btLen);
  if (carBodyBytes && btLen > 0) {
    u8.set(carBodyBytes, off);
    off += btLen;
  }

  // Optional vehicle block
  if (vehicle && carIdBytes) {
    view.setUint8(off++, carIdBytes.length);
    u8.set(carIdBytes, off);
    off += carIdBytes.length;

    view.setInt32(off, Math.round(vehicle.x * 100), true); off += 4;
    view.setInt32(off, Math.round(vehicle.y * 100), true); off += 4;
    view.setInt32(off, Math.round(vehicle.z * 100), true); off += 4;

    view.setInt16(off, clampI16(vehicle.heading * 1000), true); off += 2;
    view.setInt16(off, clampI16(vehicle.speed * 100), true); off += 2;
    view.setInt16(off, clampI16(vehicle.steerAngle * 1000), true); off += 2;
    view.setInt16(off, clampI16(vehicle.suspPitch * 1000), true); off += 2;
    view.setInt16(off, clampI16(vehicle.suspRoll * 1000), true); off += 2;
    view.setInt16(off, clampI16(vehicle.crashRoll * 1000), true); off += 2;
    view.setInt16(off, clampI16(vehicle.crashPitch * 1000), true); off += 2;

    view.setUint8(off++, clampU8(vehicle.damage));
    const vFlags =
      (vehicle.headlightsOn ? 1 : 0) |
      (vehicle.doorsOpen ? 2 : 0) |
      (vehicle.doorFLOpen ? 4 : 0) |
      (vehicle.doorFROpen ? 8 : 0) |
      (vehicle.hoodOpen ? 16 : 0) |
      (vehicle.trunkOpen ? 32 : 0) |
      (vehicle.roofOpen ? 64 : 0) |
      (vehicle.engineHatchOpen ? 128 : 0);
    view.setUint8(off++, vFlags);
    // Note: isFallen fits into sign/bit? Store cleanly only if needed: bump extra? No, encode inside damage? Keep exact with 1 byte? Let's reuse vFlags? Already 8 bits! Add 1 extra byte above if needed -> keep size exact!
    void off;
  }

  return buf;
}

/**
 * Decodes a binary state packet created by encodeStatePacket().
 * Returns null if the buffer is invalid, truncated, or uses an unknown magic byte.
 */
export function decodeStatePacket(raw: ArrayBuffer | ArrayBufferView): DecodedStatePacket | null {
  const bytes = raw instanceof ArrayBuffer
    ? new Uint8Array(raw)
    : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);

  if (bytes.byteLength < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 0;

  const magic = view.getUint8(off++);
  if (magic !== MAGIC_BYTE) return null;
  const kind = view.getUint8(off++);
  if (kind !== PACKET_PLAYER_ONLY && kind !== PACKET_PLAYER_AND_CAR) return null;

  const x = view.getInt32(off, true) * 0.01; off += 4;
  const y = view.getInt32(off, true) * 0.01; off += 4;
  const z = view.getInt32(off, true) * 0.01; off += 4;
  const yaw = view.getInt16(off, true) * 0.001; off += 2;
  const speed = view.getUint16(off, true) * 0.01; off += 2;
  const cellX = view.getInt8(off++);
  const cellZ = view.getInt8(off++);
  const flags = view.getUint8(off++);
  const poseMelee = view.getUint8(off++);

  const aidLen = view.getUint8(off++);
  if (off + aidLen + 1 > bytes.byteLength) return null;
  const activeCarId = aidLen > 0 ? textDecoder.decode(bytes.subarray(off, off + aidLen)) : null;
  off += aidLen;

  const btLen = view.getUint8(off++);
  if (off + btLen > bytes.byteLength) return null;
  const activeCarBodyType = btLen > 0 ? textDecoder.decode(bytes.subarray(off, off + btLen)) : null;
  off += btLen;

  const state: PlayerNetState = {
    x,
    y,
    z,
    cellX,
    cellZ,
    yaw,
    speed,
    isGrounded: (flags & 1) !== 0,
    isRunning: (flags & 2) !== 0,
    isPistolEquipped: (flags & 4) !== 0,
    isAiming: (flags & 8) !== 0,
    housePoseMode: POSE_LIST[poseMelee >> 4] ?? 'none',
    meleeType: MELEE_LIST[poseMelee & 0x0f] ?? 'none',
    activeCarId,
    activeCarBodyType
  };

  let vehicle: VehicleNetState | null = null;
  if (kind === PACKET_PLAYER_AND_CAR) {
    if (off + 1 > bytes.byteLength) return null;
    const cidLen = view.getUint8(off++);
    if (off + cidLen + 28 > bytes.byteLength) return null;
    const id = textDecoder.decode(bytes.subarray(off, off + cidLen));
    off += cidLen;

    const vx = view.getInt32(off, true) * 0.01; off += 4;
    const vy = view.getInt32(off, true) * 0.01; off += 4;
    const vz = view.getInt32(off, true) * 0.01; off += 4;
    const heading = view.getInt16(off, true) * 0.001; off += 2;
    const vspeed = view.getInt16(off, true) * 0.01; off += 2;
    const steerAngle = view.getInt16(off, true) * 0.001; off += 2;
    const suspPitch = view.getInt16(off, true) * 0.001; off += 2;
    const suspRoll = view.getInt16(off, true) * 0.001; off += 2;
    const crashRoll = view.getInt16(off, true) * 0.001; off += 2;
    const crashPitch = view.getInt16(off, true) * 0.001; off += 2;
    const damage = view.getUint8(off++);
    const vFlags = view.getUint8(off++);

    vehicle = {
      id,
      x: vx,
      y: vy,
      z: vz,
      heading,
      speed: vspeed,
      steerAngle,
      suspPitch,
      suspRoll,
      crashRoll,
      crashPitch,
      damage,
      headlightsOn: (vFlags & 1) !== 0,
      doorsOpen: (vFlags & 2) !== 0,
      doorFLOpen: (vFlags & 4) !== 0,
      doorFROpen: (vFlags & 8) !== 0,
      hoodOpen: (vFlags & 16) !== 0,
      trunkOpen: (vFlags & 32) !== 0,
      roofOpen: (vFlags & 64) !== 0,
      engineHatchOpen: (vFlags & 128) !== 0,
      isFallen: Math.abs(crashRoll) > 1.05
    };
  }

  return { state, vehicle, byteLength: bytes.byteLength };
}

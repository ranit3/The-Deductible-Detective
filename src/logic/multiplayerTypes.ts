/**
 * LAYER 1: PURE MULTIPLAYER PROTOCOL & ROOM TYPES
 * Zero Three.js, zero DOM imports — safe for unit tests and shared across layers.
 */

export type RoomRole = 'none' | 'host' | 'guest';

export type RoomConnectionState =
  | 'idle'
  | 'connecting'
  | 'waiting'
  | 'connected'
  | 'error';

export type NetPoseMode = 'none' | 'sit' | 'sleep';
export type NetMeleeType = 'none' | 'punch_left' | 'punch_right' | 'punch_hook' | 'kick';

export interface PlayerNetState {
  x: number;
  y: number;
  z: number;
  /** Phase P5: 64 m world cell coordinates for server/host interest management */
  cellX?: number;
  cellZ?: number;
  yaw: number;
  speed: number;
  isGrounded: boolean;
  isRunning: boolean;
  isPistolEquipped: boolean;
  isAiming: boolean;
  housePoseMode: NetPoseMode;
  meleeType: NetMeleeType;
  activeCarId: string | null;
  activeCarBodyType: string | null;
}

export interface VehicleNetState {
  id: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  steerAngle: number;
  suspPitch: number;
  suspRoll: number;
  crashRoll: number;
  crashPitch: number;
  damage: number;
  headlightsOn: boolean;
  doorsOpen: boolean;
  doorFLOpen: boolean;
  doorFROpen: boolean;
  hoodOpen: boolean;
  trunkOpen: boolean;
  roofOpen: boolean;
  engineHatchOpen: boolean;
  isFallen: boolean;
}

export interface DealershipSpawnNetPayload {
  carId: string;
  specId: string;
}

export interface WorldSnapshotPayload {
  openDoorIds: string[];
  brokenFenceIds: string[];
  purchasedCars: DealershipSpawnNetPayload[];
}

export interface ChatMessageEntry {
  id: string;
  senderName: string;
  isSelf: boolean;
  text: string;
  timestamp: number;
}

/** Compact quantized NPC state tuple: [id, xCm, zCm, yawMrad, flags] */
export type NpcNetTuple = [string, number, number, number, number];
// flags bits: 1 = downed, 2 = fightingBack
export const NPC_FLAG_DOWNED = 1;
export const NPC_FLAG_FIGHTING = 2;

export const COOP_CELL_SIZE = 64;
export const INTEREST_CELL_RADIUS = 2; // Partner within +/- 2 cells (~128 m Chebyshev)

export function worldCoordToCell(coord: number): number {
  return Math.floor(coord / COOP_CELL_SIZE);
}

/**
 * Phase P5: Returns true if two 64 m cell coordinates are within interest range.
 */
export function isWithinInterestRange(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  radiusCells: number = INTEREST_CELL_RADIUS
): boolean {
  return Math.abs(ax - bx) <= radiusCells && Math.abs(az - bz) <= radiusCells;
}

/** Quantizes NPC world transform into a compact int-friendly tuple (~24 bytes JSON / ~10 bytes binary). */
export function encodeNpcTuple(
  id: string,
  x: number,
  z: number,
  yaw: number,
  isDowned: boolean,
  isFighting: boolean
): NpcNetTuple {
  const flags = (isDowned ? NPC_FLAG_DOWNED : 0) | (isFighting ? NPC_FLAG_FIGHTING : 0);
  return [id, Math.round(x * 100), Math.round(z * 100), Math.round(yaw * 1000), flags];
}

export function decodeNpcTuple(t: NpcNetTuple): {
  id: string;
  x: number;
  z: number;
  yaw: number;
  isDowned: boolean;
  isFighting: boolean;
} {
  return {
    id: t[0],
    x: t[1] * 0.01,
    z: t[2] * 0.01,
    yaw: t[3] * 0.001,
    isDowned: (t[4] & NPC_FLAG_DOWNED) !== 0,
    isFighting: (t[4] & NPC_FLAG_FIGHTING) !== 0
  };
}

export type NetMessage =
  | { type: 'hello'; name: string; role: 'host' | 'guest' }
  | { type: 'welcome'; hostName: string; snapshot: WorldSnapshotPayload }
  | { type: 'room_full' }
  | { type: 'player_state'; state: PlayerNetState; vehicle?: VehicleNetState | null }
  | { type: 'vehicle_release'; vehicle: VehicleNetState }
  | { type: 'house_door'; doorId: string; isOpen: boolean; cx?: number; cz?: number }
  | { type: 'fence_break'; fenceId: string; dirX: number; dirZ: number; cx?: number; cz?: number }
  | {
      type: 'pistol_shot';
      origin: [number, number, number];
      end: [number, number, number];
      hitPoint: [number, number, number] | null;
    }
  | { type: 'car_horn'; carId: string }
  | { type: 'car_repair'; carId: string }
  | { type: 'car_purchase'; payload: DealershipSpawnNetPayload }
  | { type: 'npc_sync'; entries: NpcNetTuple[] }
  | { type: 'cell_snapshot_req'; cellId: string }
  | { type: 'cell_snapshot'; cellId: string; state: Record<string, unknown> }
  | { type: 'chat'; text: string; senderName: string }
  | { type: 'ping'; ts: number }
  | { type: 'pong'; ts: number }
  | { type: 'leave' };

export const ROOM_CODE_LENGTH = 6;
export const ROOM_PEER_PREFIX = 'tdd-coop-room-v1-';

// Unambiguous alphanumeric alphabet (no 0/O or 1/I/L confusion)
const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * Generates a readable 6-character uppercase room code.
 */
export function generateRoomCode(rng: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    out += ROOM_ALPHABET[Math.floor(rng() * ROOM_ALPHABET.length)];
  }
  return out;
}

/**
 * Strips whitespace/punctuation and uppercases user-entered room codes.
 */
export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(code: string): boolean {
  const clean = normalizeRoomCode(code);
  return clean.length === ROOM_CODE_LENGTH;
}

export function roomCodeToPeerId(code: string): string {
  return `${ROOM_PEER_PREFIX}${normalizeRoomCode(code)}`;
}

export function sanitizeDisplayName(raw: string, fallback: string = 'Detective'): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, 18);
  return trimmed.length > 0 ? trimmed : fallback;
}

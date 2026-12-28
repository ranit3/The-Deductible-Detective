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

export type NetMessage =
  | { type: 'hello'; name: string; role: 'host' | 'guest' }
  | { type: 'welcome'; hostName: string; snapshot: WorldSnapshotPayload }
  | { type: 'room_full' }
  | { type: 'player_state'; state: PlayerNetState; vehicle?: VehicleNetState | null }
  | { type: 'vehicle_release'; vehicle: VehicleNetState }
  | { type: 'house_door'; doorId: string; isOpen: boolean }
  | { type: 'fence_break'; fenceId: string; dirX: number; dirZ: number }
  | {
      type: 'pistol_shot';
      origin: [number, number, number];
      end: [number, number, number];
      hitPoint: [number, number, number] | null;
    }
  | { type: 'car_horn'; carId: string }
  | { type: 'car_repair'; carId: string }
  | { type: 'car_purchase'; payload: DealershipSpawnNetPayload }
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

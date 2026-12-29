import Peer, { DataConnection } from 'peerjs';
import { decodeStatePacket, encodeStatePacket } from './BinaryNetCodec';
import {
  ChatMessageEntry,
  NetMessage,
  NpcNetTuple,
  PlayerNetState,
  RoomConnectionState,
  RoomRole,
  VehicleNetState,
  WorldSnapshotPayload,
  generateRoomCode,
  isValidRoomCode,
  isWithinInterestRange,
  normalizeRoomCode,
  roomCodeToPeerId,
  sanitizeDisplayName,
  worldCoordToCell
} from '../logic/multiplayerTypes';

export interface RoomStatusSnapshot {
  state: RoomConnectionState;
  role: RoomRole;
  roomCode: string;
  localName: string;
  remoteName: string | null;
  pingMs: number | null;
  errorMessage: string | null;
  chat: ChatMessageEntry[];
}

const TURN_STORAGE_KEY = 'tdd_turn_config';

export interface TurnServerConfig {
  urls: string | string[];
  username: string;
  credential: string;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' }
];

function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [...DEFAULT_ICE_SERVERS];
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(TURN_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<TurnServerConfig>;
        if (parsed.urls && parsed.username && parsed.credential) {
          servers.push({
            urls: parsed.urls,
            username: parsed.username,
            credential: parsed.credential
          });
        }
      }
    }
  } catch {
    // ignore invalid localStorage entry
  }
  return servers;
}

export function saveTurnServerConfig(cfg: TurnServerConfig | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!cfg) localStorage.removeItem(TURN_STORAGE_KEY);
    else localStorage.setItem(TURN_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

/**
 * Zero-backend WebRTC 2-player online room system powered by PeerJS cloud signaling.
 * Anyone who downloads the game can click HOST ROOM to get a 6-character code,
 * and a second player can enter that code to play together peer-to-peer.
 */
export class MultiplayerRoom {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;

  public role: RoomRole = 'none';
  public state: RoomConnectionState = 'idle';
  public roomCode: string = '';
  public localName: string = 'Detective';
  public remoteName: string | null = null;
  public pingMs: number | null = null;
  public errorMessage: string | null = null;
  public chat: ChatMessageEntry[] = [];

  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastStateSendMs = 0;
  private readonly stateIntervalMs = 50; // 20 Hz smooth updates
  private lastNpcSendMs = 0;
  private readonly npcIntervalMs = 100; // 10 Hz host-authoritative NPC sync
  private hostRetryCount = 0;
  private chatSeq = 0;
  private intentionalLeave = false;

  // Phase P5: Interest management tracking (partner cell coords + local cell coords)
  public localCellX = 0;
  public localCellZ = 0;
  public remoteCellX: number | null = null;
  public remoteCellZ: number | null = null;
  public remotePosX: number | null = null;
  public remotePosZ: number | null = null;
  public interestStats = {
    sentEvents: 0,
    filteredEvents: 0,
    npcSyncPackets: 0,
    lastNpcSyncCount: 0,
    lastStateBytes: 0,
    txStatePackets: 0,
    rxStatePackets: 0
  };

  // Event callbacks wired by App / SceneManager / UI
  public onStatusChange: ((status: RoomStatusSnapshot) => void) | null = null;
  public onPartnerConnected: ((name: string) => void) | null = null;
  public onPartnerDisconnected: ((name: string, reason?: string) => void) | null = null;
  public onRemotePlayerState: ((state: PlayerNetState, vehicle?: VehicleNetState | null) => void) | null = null;
  public onRemoteVehicleRelease: ((vehicle: VehicleNetState) => void) | null = null;
  public onRemoteHouseDoor: ((doorId: string, isOpen: boolean) => void) | null = null;
  public onRemoteFenceBreak: ((fenceId: string, dirX: number, dirZ: number) => void) | null = null;
  public onRemotePistolShot: ((
    origin: [number, number, number],
    end: [number, number, number],
    hitPoint: [number, number, number] | null
  ) => void) | null = null;
  public onRemoteCarHorn: ((carId: string) => void) | null = null;
  public onRemoteCarRepair: ((carId: string) => void) | null = null;
  public onRemoteCarPurchase: ((carId: string, specId: string) => void) | null = null;
  public onWorldSnapshot: ((snapshot: WorldSnapshotPayload) => void) | null = null;
  public getWorldSnapshot: (() => WorldSnapshotPayload) | null = null;
  public getCellSnapshot: ((cellId: string) => Record<string, unknown> | null) | null = null;
  public onCellSnapshot: ((cellId: string, state: Record<string, unknown>) => void) | null = null;
  public onRemoteNpcSync: ((entries: NpcNetTuple[]) => void) | null = null;
  public onChatMessage: ((entry: ChatMessageEntry) => void) | null = null;

  public getStatus(): RoomStatusSnapshot {
    return {
      state: this.state,
      role: this.role,
      roomCode: this.roomCode,
      localName: this.localName,
      remoteName: this.remoteName,
      pingMs: this.pingMs,
      errorMessage: this.errorMessage,
      chat: this.chat.slice(-40)
    };
  }

  public isConnected(): boolean {
    return this.state === 'connected' && this.conn !== null && this.conn.open;
  }

  public isInRoom(): boolean {
    return this.state === 'waiting' || this.state === 'connecting' || this.state === 'connected';
  }

  /**
   * Hosts a new 2-player online room and emits a shareable 6-character code.
   */
  public hostRoom(displayName: string): void {
    this.leaveRoom(false);
    this.intentionalLeave = false;
    this.hostRetryCount = 0;
    this.role = 'host';
    this.localName = sanitizeDisplayName(displayName, 'Detective 1');
    this.errorMessage = null;
    this.chat = [];
    this.openHostPeer();
  }

  private openHostPeer(): void {
    this.roomCode = generateRoomCode();
    this.state = 'connecting';
    this.emitStatus();

    const peerId = roomCodeToPeerId(this.roomCode);
    const peer = new Peer(peerId, {
      debug: 0,
      config: { iceServers: buildIceServers() }
    });
    this.peer = peer;

    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.state = 'waiting';
      this.errorMessage = null;
      this.emitStatus();
    });

    peer.on('connection', (incoming) => {
      if (this.peer !== peer) {
        incoming.close();
        return;
      }
      // Enforce strict 2-player room limit
      if (this.conn && this.conn.open) {
        incoming.on('open', () => {
          try {
            incoming.send({ type: 'room_full' } satisfies NetMessage);
          } catch {
            // ignore
          }
          setTimeout(() => incoming.close(), 120);
        });
        return;
      }
      this.attachConnection(incoming);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      if (err.type === 'unavailable-id' && this.hostRetryCount < 4) {
        // Extremely rare random code collision — retry with a fresh code
        this.hostRetryCount++;
        try { peer.destroy(); } catch { /* ignore */ }
        this.peer = null;
        this.openHostPeer();
        return;
      }
      this.state = 'error';
      this.errorMessage = this.formatPeerError(err.type, err.message);
      this.emitStatus();
    });

    peer.on('disconnected', () => {
      if (this.intentionalLeave || this.peer !== peer) return;
      // Keep direct P2P DataChannel alive; attempt quiet signaling reconnect
      try { peer.reconnect(); } catch { /* ignore */ }
    });
  }

  /**
   * Joins an existing 2-player room by its 6-character Room Code.
   */
  public joinRoom(rawCode: string, displayName: string): void {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) {
      this.state = 'error';
      this.errorMessage = 'Please enter a valid 6-character room code.';
      this.emitStatus();
      return;
    }

    this.leaveRoom(false);
    this.intentionalLeave = false;
    this.role = 'guest';
    this.roomCode = code;
    this.localName = sanitizeDisplayName(displayName, 'Detective 2');
    this.state = 'connecting';
    this.errorMessage = null;
    this.chat = [];
    this.emitStatus();

    const peer = new Peer({
      debug: 0,
      config: { iceServers: buildIceServers() }
    });
    this.peer = peer;

    peer.on('open', () => {
      if (this.peer !== peer) return;
      const conn = peer.connect(roomCodeToPeerId(code), {
        reliable: true,
        serialization: 'binary'
      });
      this.attachConnection(conn);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      this.state = 'error';
      this.errorMessage = this.formatPeerError(err.type, err.message);
      this.emitStatus();
    });
  }

  private attachConnection(conn: DataConnection): void {
    this.conn = conn;

    conn.on('open', () => {
      if (this.conn !== conn) return;
      this.send({ type: 'hello', name: this.localName, role: this.role === 'host' ? 'host' : 'guest' });
      this.startPingLoop();
    });

    conn.on('data', (raw) => {
      if (this.conn !== conn || !raw) return;
      // Phase P6: Fast binary state packet path (~24 B on foot, ~60 B driving)
      if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
        const decoded = decodeStatePacket(raw);
        if (decoded) {
          this.interestStats.rxStatePackets++;
          this.interestStats.lastStateBytes = decoded.byteLength;
          this.remotePosX = decoded.state.x;
          this.remotePosZ = decoded.state.z;
          this.remoteCellX = decoded.state.cellX ?? worldCoordToCell(decoded.state.x);
          this.remoteCellZ = decoded.state.cellZ ?? worldCoordToCell(decoded.state.z);
          this.onRemotePlayerState?.(decoded.state, decoded.vehicle);
        }
        return;
      }
      if (typeof raw !== 'object') return;
      this.handleMessage(raw as NetMessage);
    });

    conn.on('close', () => {
      if (this.conn !== conn) return;
      this.handlePartnerClosed('Connection closed.');
    });

    conn.on('error', () => {
      if (this.conn !== conn) return;
      this.handlePartnerClosed('Connection interrupted.');
    });
  }

  private handleMessage(msg: NetMessage): void {
    switch (msg.type) {
      case 'room_full': {
        this.intentionalLeave = true;
        this.errorMessage = 'Room is full (2/2 players already connected).';
        this.state = 'error';
        this.role = 'none';
        this.cleanupTransport();
        this.emitStatus();
        break;
      }
      case 'hello': {
        const partner = sanitizeDisplayName(msg.name, this.role === 'host' ? 'Detective 2' : 'Detective 1');
        const wasConnected = this.state === 'connected';
        this.remoteName = partner;
        this.state = 'connected';
        this.errorMessage = null;
        if (this.role === 'host') {
          const snapshot = this.getWorldSnapshot?.() ?? {
            openDoorIds: [],
            brokenFenceIds: [],
            purchasedCars: []
          };
          this.send({
            type: 'welcome',
            hostName: this.localName,
            snapshot
          });
        }
        this.emitStatus();
        if (!wasConnected) {
          this.onPartnerConnected?.(partner);
        }
        break;
      }
      case 'welcome': {
        const hostName = sanitizeDisplayName(msg.hostName, 'Detective 1');
        const wasConnected = this.state === 'connected';
        this.remoteName = hostName;
        this.state = 'connected';
        this.errorMessage = null;
        this.onWorldSnapshot?.(msg.snapshot);
        this.emitStatus();
        if (!wasConnected) {
          this.onPartnerConnected?.(hostName);
        }
        break;
      }
      case 'player_state': {
        this.remotePosX = msg.state.x;
        this.remotePosZ = msg.state.z;
        this.remoteCellX = msg.state.cellX ?? worldCoordToCell(msg.state.x);
        this.remoteCellZ = msg.state.cellZ ?? worldCoordToCell(msg.state.z);
        this.onRemotePlayerState?.(msg.state, msg.vehicle ?? null);
        break;
      }
      case 'npc_sync': {
        if (this.role === 'guest') {
          this.onRemoteNpcSync?.(msg.entries);
        }
        break;
      }
      case 'cell_snapshot_req': {
        if (this.role === 'host' && this.getCellSnapshot) {
          const state = this.getCellSnapshot(msg.cellId);
          if (state) {
            this.send({ type: 'cell_snapshot', cellId: msg.cellId, state });
          }
        }
        break;
      }
      case 'cell_snapshot': {
        if (this.role === 'guest') {
          this.onCellSnapshot?.(msg.cellId, msg.state);
        }
        break;
      }
      case 'vehicle_release': {
        this.onRemoteVehicleRelease?.(msg.vehicle);
        break;
      }
      case 'house_door': {
        this.onRemoteHouseDoor?.(msg.doorId, msg.isOpen);
        break;
      }
      case 'fence_break': {
        this.onRemoteFenceBreak?.(msg.fenceId, msg.dirX, msg.dirZ);
        break;
      }
      case 'pistol_shot': {
        this.onRemotePistolShot?.(msg.origin, msg.end, msg.hitPoint);
        break;
      }
      case 'car_horn': {
        this.onRemoteCarHorn?.(msg.carId);
        break;
      }
      case 'car_repair': {
        this.onRemoteCarRepair?.(msg.carId);
        break;
      }
      case 'car_purchase': {
        this.onRemoteCarPurchase?.(msg.payload.carId, msg.payload.specId);
        break;
      }
      case 'chat': {
        const clean = msg.text.trim().slice(0, 140);
        if (!clean) break;
        const entry: ChatMessageEntry = {
          id: `c_${++this.chatSeq}`,
          senderName: sanitizeDisplayName(msg.senderName, this.remoteName || 'Partner'),
          isSelf: false,
          text: clean,
          timestamp: Date.now()
        };
        this.chat.push(entry);
        if (this.chat.length > 40) this.chat.shift();
        this.onChatMessage?.(entry);
        this.emitStatus();
        break;
      }
      case 'ping': {
        this.send({ type: 'pong', ts: msg.ts });
        break;
      }
      case 'pong': {
        const rtt = Math.max(0, Math.round(performance.now() - msg.ts));
        this.pingMs = this.pingMs === null ? rtt : Math.round(this.pingMs * 0.6 + rtt * 0.4);
        this.emitStatus();
        break;
      }
      case 'leave': {
        this.handlePartnerClosed('Partner left the room.');
        break;
      }
    }
  }

  private handlePartnerClosed(reason: string): void {
    const prevPartner = this.remoteName;
    this.stopPingLoop();
    try { this.conn?.close(); } catch { /* ignore */ }
    this.conn = null;
    this.remoteName = null;
    this.pingMs = null;

    if (this.intentionalLeave) return;

    if (this.role === 'host') {
      // Host stays open in waiting state so another player can join with the same code
      this.state = 'waiting';
      this.errorMessage = null;
      this.emitStatus();
      if (prevPartner) {
        this.onPartnerDisconnected?.(prevPartner, reason);
      }
    } else {
      this.state = 'error';
      this.errorMessage = prevPartner ? `${prevPartner} disconnected.` : reason;
      this.role = 'none';
      this.cleanupTransport();
      this.emitStatus();
      if (prevPartner) {
        this.onPartnerDisconnected?.(prevPartner, reason);
      }
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.pingTimer = setInterval(() => {
      if (this.isConnected()) {
        this.send({ type: 'ping', ts: performance.now() });
      }
    }, 2000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private cleanupTransport(): void {
    this.stopPingLoop();
    if (this.conn) {
      try { this.conn.close(); } catch { /* ignore */ }
      this.conn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
    }
  }

  public leaveRoom(emit: boolean = true): void {
    this.intentionalLeave = true;
    if (this.conn && this.conn.open) {
      try {
        this.conn.send({ type: 'leave' } satisfies NetMessage);
      } catch {
        // ignore
      }
    }
    const prevPartner = this.remoteName;
    this.cleanupTransport();
    this.role = 'none';
    this.state = 'idle';
    this.roomCode = '';
    this.remoteName = null;
    this.remoteCellX = null;
    this.remoteCellZ = null;
    this.remotePosX = null;
    this.remotePosZ = null;
    this.pingMs = null;
    this.errorMessage = null;
    this.chat = [];
    if (emit) {
      if (prevPartner) this.onPartnerDisconnected?.(prevPartner, 'Left room.');
      this.emitStatus();
    }
  }

  /**
   * Sends a throttled local player & active vehicle transform (~20 Hz).
   */
  public sendPlayerState(state: PlayerNetState, vehicle?: VehicleNetState | null, force: boolean = false): void {
    if (!this.isConnected()) return;
    const now = performance.now();
    if (!force && now - this.lastStateSendMs < this.stateIntervalMs) return;
    this.lastStateSendMs = now;
    const cx = state.cellX ?? worldCoordToCell(state.x);
    const cz = state.cellZ ?? worldCoordToCell(state.z);
    this.localCellX = cx;
    this.localCellZ = cz;
    const packed = encodeStatePacket({ ...state, cellX: cx, cellZ: cz }, vehicle ?? null);
    this.interestStats.txStatePackets++;
    this.interestStats.lastStateBytes = packed.byteLength;
    if (this.conn && this.conn.open) {
      try {
        this.conn.send(packed);
      } catch {
        // Fallback to JSON if underlying transport rejects binary frame
        this.send({ type: 'player_state', state: { ...state, cellX: cx, cellZ: cz }, vehicle: vehicle ?? null });
      }
    }
  }

  /** Returns true when the partner is close enough (within +/- 2 cells) to care about a spatial event. */
  public isPartnerInInterestRange(cellX: number = this.localCellX, cellZ: number = this.localCellZ): boolean {
    if (this.remoteCellX === null || this.remoteCellZ === null) return true;
    return isWithinInterestRange(cellX, cellZ, this.remoteCellX, this.remoteCellZ);
  }

  /**
   * Host-only 10 Hz compact NPC sync — sends only NPCs near the guest's position.
   */
  public sendNpcSync(entries: NpcNetTuple[]): void {
    if (this.role !== 'host' || !this.isConnected() || entries.length === 0) return;
    const now = performance.now();
    if (now - this.lastNpcSendMs < this.npcIntervalMs) return;
    this.lastNpcSendMs = now;
    this.interestStats.npcSyncPackets++;
    this.interestStats.lastNpcSyncCount = entries.length;
    this.send({ type: 'npc_sync', entries });
  }

  /** Guest requests persistent state for a single cell lazily instead of downloading the whole world. */
  public requestCellSnapshot(cellId: string): void {
    if (this.role !== 'guest' || !this.isConnected()) return;
    this.send({ type: 'cell_snapshot_req', cellId });
  }

  public sendVehicleRelease(vehicle: VehicleNetState): void {
    this.send({ type: 'vehicle_release', vehicle });
  }

  public sendHouseDoor(doorId: string, isOpen: boolean, cx?: number, cz?: number): void {
    if (!this.isPartnerInInterestRange(cx, cz)) {
      this.interestStats.filteredEvents++;
      return;
    }
    this.interestStats.sentEvents++;
    this.send({ type: 'house_door', doorId, isOpen, cx, cz });
  }

  public sendFenceBreak(fenceId: string, dirX: number, dirZ: number, cx?: number, cz?: number): void {
    if (!this.isPartnerInInterestRange(cx, cz)) {
      this.interestStats.filteredEvents++;
      return;
    }
    this.interestStats.sentEvents++;
    this.send({ type: 'fence_break', fenceId, dirX, dirZ, cx, cz });
  }

  public sendPistolShot(
    origin: [number, number, number],
    end: [number, number, number],
    hitPoint: [number, number, number] | null
  ): void {
    if (!this.isPartnerInInterestRange(worldCoordToCell(origin[0]), worldCoordToCell(origin[2]))) {
      this.interestStats.filteredEvents++;
      return;
    }
    this.interestStats.sentEvents++;
    this.send({ type: 'pistol_shot', origin, end, hitPoint });
  }

  public sendCarHorn(carId: string): void {
    if (!this.isPartnerInInterestRange()) {
      this.interestStats.filteredEvents++;
      return;
    }
    this.interestStats.sentEvents++;
    this.send({ type: 'car_horn', carId });
  }

  public sendCarRepair(carId: string): void {
    if (!this.isPartnerInInterestRange()) {
      this.interestStats.filteredEvents++;
      return;
    }
    this.interestStats.sentEvents++;
    this.send({ type: 'car_repair', carId });
  }

  public sendCarPurchase(carId: string, specId: string): void {
    this.send({ type: 'car_purchase', payload: { carId, specId } });
  }

  public sendChat(rawText: string): boolean {
    const text = rawText.trim().slice(0, 140);
    if (!text || !this.isConnected()) return false;
    const entry: ChatMessageEntry = {
      id: `c_${++this.chatSeq}`,
      senderName: this.localName,
      isSelf: true,
      text,
      timestamp: Date.now()
    };
    this.chat.push(entry);
    if (this.chat.length > 40) this.chat.shift();
    this.send({ type: 'chat', text, senderName: this.localName });
    this.onChatMessage?.(entry);
    this.emitStatus();
    return true;
  }

  private send(msg: NetMessage): void {
    if (!this.conn || !this.conn.open) return;
    try {
      this.conn.send(msg);
    } catch {
      // ignore transient send failure
    }
  }

  private emitStatus(): void {
    this.onStatusChange?.(this.getStatus());
  }

  private formatPeerError(type: string, fallback: string): string {
    switch (type) {
      case 'peer-unavailable':
        return 'Room code not found. Double-check the 6-character code and try again.';
      case 'network':
      case 'server-error':
      case 'socket-error':
        return 'Could not reach signaling server. Check your internet connection.';
      case 'unavailable-id':
        return 'Room ID is already in use. Please try hosting again.';
      default:
        return fallback || 'Connection error.';
    }
  }

  public dispose(): void {
    this.leaveRoom(false);
  }
}

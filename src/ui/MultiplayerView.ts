import {
  normalizeRoomCode,
  ROOM_CODE_LENGTH
} from '../logic/multiplayerTypes';
import type { RoomStatusSnapshot } from '../network/MultiplayerRoom';

const NAME_STORAGE_KEY = 'tdd_mp_display_name';

/**
 * LAYER 3: 2-PLAYER ONLINE ROOM UI & LIVE HUD PILL
 * Allows any player who downloaded the game to Host a room (gets a 6-character code)
 * or Join an existing room by entering the host's code.
 */
export class MultiplayerView {
  private modalEl: HTMLElement;
  private hudPillEl: HTMLButtonElement;
  public isOpen: boolean = false;
  private status: RoomStatusSnapshot = {
    state: 'idle',
    role: 'none',
    roomCode: '',
    localName: this.loadSavedName(),
    remoteName: null,
    pingMs: null,
    errorMessage: null,
    chat: []
  };
  private joinCodeDraft: string = '';
  private copyFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
  private copied = false;

  public onHostRoom?: (displayName: string) => void;
  public onJoinRoom?: (roomCode: string, displayName: string) => void;
  public onLeaveRoom?: () => void;
  public onSendChat?: (text: string) => void;
  public onOpen?: () => void;
  public onClose?: () => void;

  constructor() {
    // Modal overlay
    this.modalEl = document.createElement('div');
    this.modalEl.id = 'multiplayerOverlay';
    this.modalEl.className = 'mp-overlay';
    document.body.appendChild(this.modalEl);

    // Compact live top-left HUD pill (only visible while in/hosting a room)
    this.hudPillEl = document.createElement('button');
    this.hudPillEl.id = 'mpHudPill';
    this.hudPillEl.className = 'mp-hud-pill';
    this.hudPillEl.type = 'button';
    this.hudPillEl.title = 'Open Online Room Panel (2-Player Co-Op)';
    this.hudPillEl.addEventListener('click', () => this.open());
    document.body.appendChild(this.hudPillEl);

    // Close modal when clicking backdrop
    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) {
        this.close();
      }
    });
  }

  private loadSavedName(): string {
    try {
      const saved = localStorage.getItem(NAME_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim().slice(0, 18);
    } catch {
      // ignore storage errors
    }
    return `Detective ${Math.floor(100 + Math.random() * 899)}`;
  }

  private saveName(name: string): void {
    try {
      localStorage.setItem(NAME_STORAGE_KEY, name);
    } catch {
      // ignore
    }
  }

  public open(): void {
    this.isOpen = true;
    this.render();
    this.modalEl.classList.add('open');
    this.onOpen?.();
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.modalEl.classList.remove('open');
    this.onClose?.();
  }

  public toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  public updateStatus(next: RoomStatusSnapshot): void {
    const prevName = this.status.localName;
    this.status = {
      ...next,
      localName: next.localName || prevName
    };
    this.renderHudPill();
    if (this.isOpen) {
      // Preserve focused chat/code input when only ping or chat updates
      const activeId = document.activeElement?.id;
      const focusedVal =
        activeId === 'mpChatInput' || activeId === 'mpJoinCodeInput' || activeId === 'mpNameInput'
          ? (document.activeElement as HTMLInputElement).value
          : null;
      this.render();
      if (activeId && focusedVal !== null) {
        const refocused = this.modalEl.querySelector(`#${activeId}`) as HTMLInputElement | null;
        if (refocused) {
          if (refocused.value !== focusedVal && activeId !== 'mpChatInput') {
            refocused.value = focusedVal;
          }
          refocused.focus();
          const len = refocused.value.length;
          refocused.setSelectionRange(len, len);
        }
      }
    }
  }

  public setHudVisible(visible: boolean): void {
    this.hudPillEl.classList.toggle('hud-hidden', !visible);
    this.renderHudPill();
  }

  private renderHudPill(): void {
    const s = this.status;
    const active = s.state === 'waiting' || s.state === 'connecting' || s.state === 'connected';
    this.hudPillEl.classList.toggle('visible', active);
    if (!active) return;

    const dotClass =
      s.state === 'connected' ? 'mp-dot-live' : 'mp-dot-wait';
    const label =
      s.state === 'connected'
        ? `${this.escape(s.remoteName || 'Partner')} • ${s.pingMs !== null ? `${s.pingMs}ms` : '...'}`
        : s.state === 'waiting'
          ? 'WAITING 1/2'
          : 'CONNECTING...';

    this.hudPillEl.innerHTML = `
      <span class="mp-dot ${dotClass}"></span>
      <span class="mp-pill-code">${this.escape(s.roomCode || 'ROOM')}</span>
      <span class="mp-pill-sep">|</span>
      <span class="mp-pill-meta">${label}</span>
    `;
  }

  private render(): void {
    const s = this.status;
    const inRoom = s.state === 'waiting' || s.state === 'connected' || s.state === 'connecting';

    this.modalEl.innerHTML = `
      <div class="mp-card" role="dialog" aria-modal="true" aria-label="Online Co-Op Room">
        <div class="mp-header">
          <div>
            <div class="mp-eyebrow">
              <span class="menu-pill">ONLINE CO-OP</span>
              <span class="mp-max-tag">2 PLAYERS MAX • P2P</span>
            </div>
            <h2 class="mp-title">Online Room</h2>
          </div>
          <button class="mp-close-btn" id="btnMpClose" type="button" title="Close (Esc)">✕</button>
        </div>

        ${s.errorMessage ? `
          <div class="mp-error-banner" id="mpErrorBanner">⚠️ ${this.escape(s.errorMessage)}</div>
        ` : ''}

        ${inRoom ? this.renderActiveRoom(s) : this.renderLobby(s)}
      </div>
    `;

    this.bindEvents(inRoom);
  }

  private renderLobby(s: RoomStatusSnapshot): string {
    return `
      <p class="mp-desc">
        Host a private room to get a 6-character code, or enter a friend's room code to roam, drive, and investigate together.
      </p>

      <div class="mp-field">
        <label class="mp-label" for="mpNameInput">YOUR DETECTIVE NAME</label>
        <input
          id="mpNameInput"
          class="mp-input"
          type="text"
          maxlength="18"
          placeholder="Detective"
          value="${this.escape(s.localName)}"
          autocomplete="off"
        />
      </div>

      <div class="mp-split">
        <div class="mp-box">
          <div class="mp-box-title">HOST A ROOM</div>
          <p class="mp-box-sub">Create a new 2-player session and share the generated code.</p>
          <button class="mp-btn mp-btn-host" id="btnMpHost" type="button">
            <span>📡</span> HOST ROOM
          </button>
        </div>

        <div class="mp-box">
          <div class="mp-box-title">JOIN BY CODE</div>
          <input
            id="mpJoinCodeInput"
            class="mp-input mp-code-input"
            type="text"
            maxlength="${ROOM_CODE_LENGTH}"
            placeholder="ABC234"
            value="${this.escape(this.joinCodeDraft)}"
            autocomplete="off"
          />
          <button class="mp-btn mp-btn-join" id="btnMpJoin" type="button">
            <span>🚪</span> JOIN ROOM
          </button>
        </div>
      </div>

      <div class="mp-hint-row">
        Direct WebRTC peer-to-peer connection — no port forwarding or custom server needed.
      </div>
    `;
  }

  private renderActiveRoom(s: RoomStatusSnapshot): string {
    const isConnected = s.state === 'connected';
    const statusLabel = isConnected
      ? 'CONNECTED (2/2)'
      : s.state === 'waiting'
        ? 'WAITING FOR PLAYER 2 (1/2)'
        : 'CONNECTING...';

    const chatHtml = s.chat.length
      ? s.chat.map((c) => `
          <div class="mp-chat-line ${c.isSelf ? 'self' : 'partner'}">
            <span class="mp-chat-sender">${this.escape(c.senderName)}:</span>
            <span class="mp-chat-text">${this.escape(c.text)}</span>
          </div>
        `).join('')
      : `<div class="mp-chat-empty">${isConnected ? 'Say hello to your partner!' : 'Share the Room Code above with your friend so they can join.'}</div>`;

    return `
      <div class="mp-code-banner">
        <div>
          <div class="mp-label">ROOM CODE (${s.role === 'host' ? 'HOST' : 'GUEST'})</div>
          <div class="mp-big-code" id="mpBigCode">${this.escape(s.roomCode || '------')}</div>
        </div>
        <button class="mp-copy-btn" id="btnMpCopyCode" type="button">
          ${this.copied ? '✓ COPIED' : '📋 COPY CODE'}
        </button>
      </div>

      <div class="mp-roster">
        <div class="mp-slot filled">
          <span class="mp-dot mp-dot-live"></span>
          <span class="mp-slot-name">${this.escape(s.localName)} <small>(You)</small></span>
          <span class="mp-slot-role">${s.role === 'host' ? 'HOST' : 'GUEST'}</span>
        </div>
        <div class="mp-slot ${isConnected ? 'filled' : 'empty'}">
          <span class="mp-dot ${isConnected ? 'mp-dot-live' : 'mp-dot-wait'}"></span>
          <span class="mp-slot-name">${isConnected ? this.escape(s.remoteName || 'Partner') : statusLabel}</span>
          <span class="mp-slot-role">${isConnected && s.pingMs !== null ? `${s.pingMs} ms` : (s.role === 'host' ? 'GUEST' : 'HOST')}</span>
        </div>
      </div>

      <div class="mp-chat-box">
        <div class="mp-chat-log" id="mpChatLog">${chatHtml}</div>
        <form class="mp-chat-form" id="mpChatForm">
          <input
            id="mpChatInput"
            class="mp-input mp-chat-input"
            type="text"
            maxlength="140"
            placeholder="${isConnected ? 'Send a message...' : 'Waiting for partner to join...'}"
            ${isConnected ? '' : 'disabled'}
            autocomplete="off"
          />
          <button class="mp-btn mp-btn-send" id="btnMpSendChat" type="submit" ${isConnected ? '' : 'disabled'}>
            SEND
          </button>
        </form>
      </div>

      <div class="mp-footer-actions">
        <button class="mp-btn mp-btn-leave" id="btnMpLeave" type="button">
          LEAVE ROOM
        </button>
        <button class="mp-btn mp-btn-resume" id="btnMpPlay" type="button">
          BACK TO GAME
        </button>
      </div>
    `;
  }

  private bindEvents(inRoom: boolean): void {
    // Stop gameplay hotkeys while interacting with inputs inside modal
    this.modalEl.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).key !== 'Escape') {
          e.stopPropagation();
        }
      });
    });

    this.modalEl.querySelector('#btnMpClose')?.addEventListener('click', () => this.close());
    this.modalEl.querySelector('#btnMpPlay')?.addEventListener('click', () => this.close());

    if (!inRoom) {
      const nameInput = this.modalEl.querySelector('#mpNameInput') as HTMLInputElement | null;
      const codeInput = this.modalEl.querySelector('#mpJoinCodeInput') as HTMLInputElement | null;

      nameInput?.addEventListener('input', () => {
        this.status.localName = nameInput.value;
        this.saveName(nameInput.value.trim() || 'Detective');
      });

      codeInput?.addEventListener('input', () => {
        const clean = normalizeRoomCode(codeInput.value);
        this.joinCodeDraft = clean;
        if (codeInput.value !== clean) codeInput.value = clean;
      });

      codeInput?.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).key === 'Enter') {
          e.preventDefault();
          const name = (nameInput?.value ?? this.status.localName).trim() || 'Detective 2';
          this.saveName(name);
          this.onJoinRoom?.(codeInput.value, name);
        }
      });

      this.modalEl.querySelector('#btnMpHost')?.addEventListener('click', () => {
        const name = (nameInput?.value ?? this.status.localName).trim() || 'Detective 1';
        this.saveName(name);
        this.onHostRoom?.(name);
      });

      this.modalEl.querySelector('#btnMpJoin')?.addEventListener('click', () => {
        const name = (nameInput?.value ?? this.status.localName).trim() || 'Detective 2';
        this.saveName(name);
        this.onJoinRoom?.(codeInput?.value ?? this.joinCodeDraft, name);
      });
      return;
    }

    this.modalEl.querySelector('#btnMpCopyCode')?.addEventListener('click', async () => {
      const code = this.status.roomCode;
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code);
      } catch {
        // Fallback clipboard copy for non-HTTPS contexts
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      this.copied = true;
      if (this.copyFeedbackTimer) clearTimeout(this.copyFeedbackTimer);
      this.render();
      this.copyFeedbackTimer = setTimeout(() => {
        this.copied = false;
        if (this.isOpen) this.render();
      }, 1500);
    });

    this.modalEl.querySelector('#btnMpLeave')?.addEventListener('click', () => {
      this.onLeaveRoom?.();
    });

    const chatForm = this.modalEl.querySelector('#mpChatForm') as HTMLFormElement | null;
    const chatInput = this.modalEl.querySelector('#mpChatInput') as HTMLInputElement | null;
    chatForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!chatInput) return;
      const text = chatInput.value.trim();
      if (!text) return;
      chatInput.value = '';
      this.onSendChat?.(text);
    });

    const logEl = this.modalEl.querySelector('#mpChatLog') as HTMLElement | null;
    if (logEl) logEl.scrollTop = logEl.scrollHeight;
  }

  private escape(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}

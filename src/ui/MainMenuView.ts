export interface MenuSettingsState {
  isMuted: boolean;
  viewMode: 'tpp' | 'fpp';
  graphicsQuality: 'fast' | 'balanced' | 'high';
  hdriPreset: 'day' | 'golden' | 'overcast';
  shadowsEnabled: boolean;
  ambientOcclusionEnabled: boolean;
  noiseEnabled: boolean;
}

/**
 * LAYER 3: OPEN-WORLD GAME MAIN MENU & SETTINGS OVERLAY
 * Displayed over the live slow-moving 3D city flyover after engine initialization.
 */
export class MainMenuView {
  private el: HTMLElement;
  public isOpen: boolean = false;
  private isPausedMode: boolean = false;
  private activeScreen: 'main' | 'settings' = 'main';
  private statusMessage: string = '';
  private settings: MenuSettingsState = {
    isMuted: false,
    viewMode: 'tpp',
    graphicsQuality: 'balanced',
    hdriPreset: 'day',
    shadowsEnabled: true,
    ambientOcclusionEnabled: true,
    noiseEnabled: true
  };

  public onExplore?: () => void;
  public onOpenOnlineRoom?: () => void;
  public onResume?: () => void;
  public onReturnToTitle?: () => void;
  public onQuitGame?: () => void;
  public onContinueStory?: () => void;
  public onToggleSound?: () => boolean;
  public onChangeViewMode?: (mode: 'tpp' | 'fpp') => void;
  public onCycleGraphicsQuality?: () => 'fast' | 'balanced' | 'high';
  public onCycleHDRIPreset?: () => 'day' | 'golden' | 'overcast';
  public onToggleShadows?: () => boolean;
  public onToggleAmbientOcclusion?: () => boolean;
  public onToggleNoise?: () => boolean;

  constructor() {
    this.el = document.createElement('div');
    this.el.id = 'mainMenuOverlay';
    this.el.className = 'main-menu-overlay';
    document.body.appendChild(this.el);
  }

  public setSettings(partial: Partial<MenuSettingsState>) {
    this.settings = { ...this.settings, ...partial };
    if (this.isOpen && this.activeScreen === 'settings') {
      this.render();
    }
  }

  public show(pausedMode: boolean = false) {
    this.isOpen = true;
    this.isPausedMode = pausedMode;
    this.activeScreen = 'main';
    this.statusMessage = '';
    this.render();
    this.el.classList.add('open');
  }

  public openPauseMenu() {
    this.show(true);
  }

  /**
   * Handles Escape while the menu overlay is open:
   *  - On Settings screen -> returns to main/pause menu root
   *  - On Pause menu root -> resumes gameplay
   * Returns true if Escape was consumed.
   */
  public handleEscape(): boolean {
    if (!this.isOpen) return false;
    if (this.activeScreen === 'settings') {
      this.activeScreen = 'main';
      this.render();
      return true;
    }
    if (this.isPausedMode) {
      this.hide();
      this.onResume?.();
      return true;
    }
    return true;
  }

  public hide() {
    this.isOpen = false;
    this.el.classList.remove('open');
  }

  public showStatusNotice(message: string) {
    this.statusMessage = message;
    if (this.isOpen && this.activeScreen === 'main') {
      this.render();
    }
  }

  private render() {
    if (this.activeScreen === 'settings') {
      this.renderSettings();
      return;
    }

    this.el.innerHTML = `
      <div class="main-menu-shell">
        <div class="main-menu-panel">
          <div class="menu-eyebrow">
            <span class="menu-pill">${this.isPausedMode ? 'GAME PAUSED' : 'OPEN WORLD'}</span>
            <span class="menu-edition">${this.isPausedMode ? 'ESC MENU • LIVE WORLD' : 'CITY SANDBOX • v1.0'}</span>
          </div>

          <h1 class="menu-logo-title">
            ${this.isPausedMode
              ? 'GAME<br><span class="menu-logo-accent">MENU</span>'
              : 'THE DEDUCTIBLE<br><span class="menu-logo-accent">DETECTIVE</span>'}
          </h1>
          <p class="menu-tagline">
            ${this.isPausedMode
              ? 'Adjust settings, resume your investigation, return to the title screen, or quit the game.'
              : 'Roam the open city, drive vehicles across town &amp; Pinecrest Ridge, or investigate high-stakes insurance claims.'}
          </p>

          <nav class="menu-nav" aria-label="${this.isPausedMode ? 'Pause Menu' : 'Main Menu'}">
            ${this.isPausedMode ? `
              <button class="menu-btn menu-btn-primary" id="btnMenuResume">
                <div class="menu-btn-icon">▶</div>
                <div class="menu-btn-copy">
                  <span class="menu-btn-title">RESUME GAME</span>
                  <span class="menu-btn-sub">Continue playing right where you left off</span>
                </div>
                <span class="menu-btn-arrow">→</span>
              </button>

              <button class="menu-btn menu-btn-secondary" id="btnMenuOnline">
                <div class="menu-btn-icon">🌐</div>
                <div class="menu-btn-copy">
                  <span class="menu-btn-title">ONLINE ROOM</span>
                  <span class="menu-btn-sub">Host or join a 2-player co-op room with a code</span>
                </div>
                <span class="menu-btn-arrow">›</span>
              </button>

              <button class="menu-btn menu-btn-secondary" id="btnMenuSettings">
                <div class="menu-btn-icon">⚙️</div>
                <div class="menu-btn-copy">
                  <span class="menu-btn-title">SETTINGS</span>
                  <span class="menu-btn-sub">Audio, camera perspective, graphics &amp; controls</span>
                </div>
                <span class="menu-btn-arrow">›</span>
              </button>

              <button class="menu-btn menu-btn-secondary" id="btnMenuTitle">
                <div class="menu-btn-icon">🏠</div>
                <div class="menu-btn-copy">
                  <span class="menu-btn-title">MAIN MENU</span>
                  <span class="menu-btn-sub">Return to the title flyover screen</span>
                </div>
                <span class="menu-btn-arrow">›</span>
              </button>

              <button class="menu-btn menu-btn-secondary" id="btnMenuQuit">
                <div class="menu-btn-icon">🚪</div>
                <div class="menu-btn-copy">
                  <span class="menu-btn-title">QUIT GAME</span>
                  <span class="menu-btn-sub">Exit The Deductible Detective</span>
                </div>
                <span class="menu-btn-arrow">✕</span>
              </button>
            ` : `
              <button class="menu-btn menu-btn-primary" id="btnMenuExplore">
                <div class="menu-btn-icon">🌆</div>
                <div class="menu-btn-copy">
                  <span class="menu-btn-title">EXPLORE</span>
                  <span class="menu-btn-sub">Enter the open world &amp; roam freely</span>
                </div>
                <span class="menu-btn-arrow">→</span>
              </button>

              <button class="menu-btn menu-btn-secondary" id="btnMenuOnline">
                <div class="menu-btn-icon">🌐</div>
                <div class="menu-btn-copy">
                  <span class="menu-btn-title">ONLINE CO-OP</span>
                  <span class="menu-btn-sub">Host a room or join a friend with a 6-digit code</span>
                </div>
                <span class="menu-btn-arrow">›</span>
              </button>

              <button class="menu-btn menu-btn-secondary" id="btnMenuContinue">
                <div class="menu-btn-icon">📖</div>
                <div class="menu-btn-copy">
                  <span class="menu-btn-title">
                    CONTINUE STORY
                    <span class="menu-soon-tag">SOON</span>
                  </span>
                  <span class="menu-btn-sub">Resume active casualty case campaign</span>
                </div>
                <span class="menu-btn-arrow">›</span>
              </button>

              <button class="menu-btn menu-btn-secondary" id="btnMenuOnline">
                <div class="menu-btn-icon">🌐</div>
                <div class="menu-btn-copy">
                  <span class="menu-btn-title">ONLINE ROOM</span>
                  <span class="menu-btn-sub">Host or join a 2-player co-op room with a code</span>
                </div>
                <span class="menu-btn-arrow">›</span>
              </button>

              <button class="menu-btn menu-btn-secondary" id="btnMenuSettings">
                <div class="menu-btn-icon">⚙️</div>
                <div class="menu-btn-copy">
                  <span class="menu-btn-title">SETTINGS</span>
                  <span class="menu-btn-sub">Audio, camera perspective, graphics &amp; controls</span>
                </div>
                <span class="menu-btn-arrow">›</span>
              </button>

              <button class="menu-btn menu-btn-secondary" id="btnMenuQuit">
                <div class="menu-btn-icon">🚪</div>
                <div class="menu-btn-copy">
                  <span class="menu-btn-title">QUIT GAME</span>
                  <span class="menu-btn-sub">Exit The Deductible Detective</span>
                </div>
                <span class="menu-btn-arrow">✕</span>
              </button>
            `}
          </nav>

          ${this.statusMessage ? `
            <div class="menu-status-notice" id="menuStatusNotice">${this.statusMessage}</div>
          ` : ''}

          <div class="menu-footer-hints">
            <span><span class="kbd">Esc</span> Game Menu</span>
            <span><span class="kbd">I</span> Inventory</span>
            <span><span class="kbd">F</span> Drive</span>
            <span><span class="kbd">WASD</span> Move</span>
          </div>
        </div>

        <div class="menu-city-badge">
          <span class="menu-live-dot"></span>
          LIVE CITY VIEW • RUE DE LA BOULANGERIE
        </div>
      </div>
    `;

    this.el.querySelector('#btnMenuResume')?.addEventListener('click', () => {
      this.hide();
      this.onResume?.();
    });

    this.el.querySelector('#btnMenuTitle')?.addEventListener('click', () => {
      this.isPausedMode = false;
      this.statusMessage = '';
      this.render();
      this.onReturnToTitle?.();
    });

    this.el.querySelector('#btnMenuQuit')?.addEventListener('click', () => {
      if (this.onQuitGame) {
        this.onQuitGame();
      } else {
        window.close();
      }
    });

    this.el.querySelector('#btnMenuExplore')?.addEventListener('click', () => {
      if (this.onExplore) this.onExplore();
    });

    this.el.querySelector('#btnMenuContinue')?.addEventListener('click', () => {
      if (this.onContinueStory) this.onContinueStory();
    });

    this.el.querySelector('#btnMenuOnline')?.addEventListener('click', () => {
      this.onOpenOnlineRoom?.();
    });

    this.el.querySelector('#btnMenuSettings')?.addEventListener('click', () => {
      this.activeScreen = 'settings';
      this.statusMessage = '';
      this.render();
    });
  }

  private renderSettings() {
    this.el.innerHTML = `
      <div class="main-menu-shell">
        <div class="main-menu-panel main-menu-settings-panel">
          <div class="menu-settings-header">
            <div>
              <div class="menu-eyebrow" style="margin-bottom:6px;">
                <span class="menu-pill">PREFERENCES</span>
              </div>
              <h2 class="menu-settings-title">GAME SETTINGS</h2>
            </div>
            <button class="btn-close" id="btnSettingsBack" title="Back to Menu">✕</button>
          </div>

          <div class="menu-settings-list">
            <div class="menu-setting-row">
              <div class="menu-setting-info">
                <div class="menu-setting-name">🔊 Sound &amp; Engine Audio</div>
                <div class="menu-setting-desc">Procedural SFX, shutter clicks &amp; vehicle engines</div>
              </div>
              <button class="btn ${this.settings.isMuted ? '' : 'btn-primary'}" id="btnSettingAudio">
                ${this.settings.isMuted ? '🔇 MUTED' : '🔊 ON'}
              </button>
            </div>

            <div class="menu-setting-row">
              <div class="menu-setting-info">
                <div class="menu-setting-name">👁️ Default Camera Mode</div>
                <div class="menu-setting-desc">Third-Person GTA orbit or First-Person world view</div>
              </div>
              <button class="btn btn-primary" id="btnSettingCamera">
                ${this.settings.viewMode === 'tpp' ? '🎥 TPP FREE' : '👁️ FPP WORLD'}
              </button>
            </div>

            <div class="menu-setting-row">
              <div class="menu-setting-info">
                <div class="menu-setting-name">⚡ Graphics Quality</div>
                <div class="menu-setting-desc">FAST bypasses post-processing for peak 60 FPS on any PC</div>
              </div>
              <button class="btn btn-primary" id="btnSettingQuality">
                ${this.settings.graphicsQuality === 'fast'
                  ? '⚡ FAST (MAX FPS)'
                  : (this.settings.graphicsQuality === 'balanced' ? '⚖️ BALANCED' : '✨ HIGH')}
              </button>
            </div>

            <div class="menu-setting-row">
              <div class="menu-setting-info">
                <div class="menu-setting-name">🌐 HDRI Sky &amp; Lighting</div>
                <div class="menu-setting-desc">Equirectangular HDR sky panorama &amp; synced IBL reflections</div>
              </div>
              <button class="btn btn-primary" id="btnSettingHDRI">
                ${this.settings.hdriPreset === 'day'
                  ? '☀️ CLEAR DAY'
                  : (this.settings.hdriPreset === 'golden' ? '🌅 GOLDEN HOUR' : '🌤️ OVERCAST')}
              </button>
            </div>

            <div class="menu-setting-row">
              <div class="menu-setting-info">
                <div class="menu-setting-name">🌤️ Dynamic Shadows</div>
                <div class="menu-setting-desc">Real-time directional sun shadows across the city</div>
              </div>
              <button class="btn ${this.settings.shadowsEnabled ? 'btn-primary' : ''}" id="btnSettingShadows">
                ${this.settings.shadowsEnabled ? '✨ HIGH (ON)' : '⚡ FAST (OFF)'}
              </button>
            </div>

            <div class="menu-setting-row">
              <div class="menu-setting-info">
                <div class="menu-setting-name">🌗 Ambient Occlusion</div>
                <div class="menu-setting-desc">Real-time GTAO contact shadows under cars, curbs &amp; corners</div>
              </div>
              <button class="btn ${this.settings.ambientOcclusionEnabled ? 'btn-primary' : ''}" id="btnSettingAO">
                ${this.settings.ambientOcclusionEnabled ? '✨ GTAO (ON)' : '⚡ OFF'}
              </button>
            </div>

            <div class="menu-setting-row">
              <div class="menu-setting-info">
                <div class="menu-setting-name">🎞️ Procedural Grain</div>
                <div class="menu-setting-desc">Cinematic film grain, anti-banding dither &amp; micro surface noise</div>
              </div>
              <button class="btn ${this.settings.noiseEnabled ? 'btn-primary' : ''}" id="btnSettingNoise">
                ${this.settings.noiseEnabled ? '✨ FILM (ON)' : '🧼 CLEAN (OFF)'}
              </button>
            </div>
          </div>

          <div class="menu-controls-box">
            <div class="menu-controls-title">OPEN WORLD CONTROLS</div>
            <div class="menu-controls-grid">
              <div><span class="kbd">W A S D</span> Walk / Steer</div>
              <div><span class="kbd">Drag</span> Look 360°</div>
              <div><span class="kbd">F</span> Enter / Exit Car</div>
              <div><span class="kbd">Space</span> Jump / Handbrake</div>
              <div><span class="kbd">O</span> Doors / Hood / Trunk</div>
              <div><span class="kbd">T</span> Convertible Roof</div>
              <div><span class="kbd">L</span> Vehicle Lights</div>
              <div><span class="kbd">X</span> Repair Vehicle</div>
              <div><span class="kbd">H</span> Vehicle Horn</div>
              <div><span class="kbd">G</span> Draw / Holster Pistol</div>
              <div><span class="kbd">RMB Hold</span> Aim Pistol</div>
              <div><span class="kbd">J / LMB</span> Punch NPC</div>
              <div><span class="kbd">K</span> Kick NPC</div>
              <div><span class="kbd">V</span> Toggle TPP / FPP</div>
              <div><span class="kbd">I</span> Field Inventory</div>
              <div><span class="kbd">Esc</span> Game Menu</div>
            </div>
          </div>

          <div class="menu-settings-actions">
            <button class="btn btn-primary btn-large" id="btnSettingsDone" style="width:100%; justify-content:center;">
              ${this.isPausedMode ? '← BACK TO GAME MENU' : '← BACK TO MAIN MENU'}
            </button>
          </div>
        </div>

        <div class="menu-city-badge">
          <span class="menu-live-dot"></span>
          LIVE CITY VIEW • RUE DE LA BOULANGERIE
        </div>
      </div>
    `;

    const goBack = () => {
      this.activeScreen = 'main';
      this.render();
    };

    this.el.querySelector('#btnSettingsBack')?.addEventListener('click', goBack);
    this.el.querySelector('#btnSettingsDone')?.addEventListener('click', goBack);

    this.el.querySelector('#btnSettingAudio')?.addEventListener('click', () => {
      if (this.onToggleSound) {
        this.settings.isMuted = this.onToggleSound();
        this.render();
      }
    });

    this.el.querySelector('#btnSettingCamera')?.addEventListener('click', () => {
      const next: 'tpp' | 'fpp' = this.settings.viewMode === 'tpp' ? 'fpp' : 'tpp';
      this.settings.viewMode = next;
      if (this.onChangeViewMode) this.onChangeViewMode(next);
      this.render();
    });

    this.el.querySelector('#btnSettingQuality')?.addEventListener('click', () => {
      if (this.onCycleGraphicsQuality) {
        this.settings.graphicsQuality = this.onCycleGraphicsQuality();
        this.settings.ambientOcclusionEnabled = this.settings.graphicsQuality !== 'fast';
        this.settings.noiseEnabled = this.settings.graphicsQuality !== 'fast';
        this.render();
      }
    });

    this.el.querySelector('#btnSettingHDRI')?.addEventListener('click', () => {
      if (this.onCycleHDRIPreset) {
        this.settings.hdriPreset = this.onCycleHDRIPreset();
        this.render();
      }
    });

    this.el.querySelector('#btnSettingShadows')?.addEventListener('click', () => {
      if (this.onToggleShadows) {
        this.settings.shadowsEnabled = this.onToggleShadows();
        this.render();
      }
    });

    this.el.querySelector('#btnSettingAO')?.addEventListener('click', () => {
      if (this.onToggleAmbientOcclusion) {
        this.settings.ambientOcclusionEnabled = this.onToggleAmbientOcclusion();
        this.render();
      }
    });

    this.el.querySelector('#btnSettingNoise')?.addEventListener('click', () => {
      if (this.onToggleNoise) {
        this.settings.noiseEnabled = this.onToggleNoise();
        this.render();
      }
    });
  }
}

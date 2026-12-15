import { SoundEffects } from '../audio/SoundEffects';
import { CaseManager } from '../logic/CaseManager';
import { Clue } from '../logic/types';
import { CameraViewfinder } from './CameraViewfinder';
import { CaseBriefingView } from './CaseBriefingView';
import { CityMapView } from './CityMapView';
import { DialogueBoxView } from './DialogueBoxView';
import { InventoryView } from './InventoryView';
import { MainMenuView } from './MainMenuView';
import { NotebookView } from './NotebookView';
import { ReportFormView } from './ReportFormView';
import { ScoreModalView } from './ScoreModalView';

/**
 * LAYER 3: CENTRAL UI MANAGER
 * Orchestrates HTML/CSS overlays, modals, and HUD indicators on top of the 3D canvas.
 */
export class UIManager {
  private caseManager: CaseManager;
  private sound: SoundEffects;

  // Sub-views
  public cityMapView: CityMapView;
  public briefingView: CaseBriefingView;
  public notebookView: NotebookView;
  public cameraView: CameraViewfinder;
  public dialogueView: DialogueBoxView;
  public reportView: ReportFormView;
  public scoreView: ScoreModalView;
  public inventoryView: InventoryView;
  public mainMenuView: MainMenuView;

  // DOM Elements
  private hudPrompt: HTMLElement;
  private toastEl: HTMLElement;
  private toastTimer: any = null;
  private clueCardEl: HTMLElement | null;
  private reticleEl: HTMLElement | null;
  private gunCrosshairEl: HTMLElement | null;
  private drivingHudEl: HTMLElement | null;
  private buildingTransitionEl: HTMLElement | null = null;
  private transitionTimer: any = null;
  private lastPromptVisible: boolean | null = null;
  private lastPromptHtml: string = '';
  private lastDrivingHudKey: string = '';

  public onToggleView?: () => void;
  public onTogglePistol?: () => void;
  public onOpenCameraClick?: () => void;
  public onRepairVehicle?: () => void;
  public onBeforeOpenInventory?: () => void;

  constructor(caseManager: CaseManager, sound: SoundEffects) {
    this.caseManager = caseManager;
    this.sound = sound;

    this.cityMapView = new CityMapView(caseManager);
    this.briefingView = new CaseBriefingView();
    this.notebookView = new NotebookView(caseManager);
    this.cameraView = new CameraViewfinder();
    this.dialogueView = new DialogueBoxView(caseManager);
    this.reportView = new ReportFormView(caseManager);
    this.scoreView = new ScoreModalView();
    this.inventoryView = new InventoryView(caseManager);
    this.mainMenuView = new MainMenuView();

    this.hudPrompt = document.getElementById('interact-prompt')!;
    this.toastEl = document.getElementById('toastTip')!;
    this.clueCardEl = document.getElementById('clueInspectCard');
    this.reticleEl = document.getElementById('fppReticle');
    this.gunCrosshairEl = document.getElementById('gunCrosshair');
    this.drivingHudEl = document.getElementById('drivingHud');

    this.createBuildingTransitionOverlay();
    this.bindHUDControls();
  }

  private createBuildingTransitionOverlay() {
    if (typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.id = 'buildingTransitionOverlay';
    el.className = 'building-transition-overlay';
    el.innerHTML = `<div class="building-transition-pill" id="buildingTransitionText"></div>`;
    document.body.appendChild(el);
    this.buildingTransitionEl = el;
  }

  /**
   * Non-blocking doorway vignette & status pill when streaming a building interior in/out.
   */
  public showBuildingTransition(buildingName: string, entering: boolean) {
    if (!this.buildingTransitionEl) return;
    const textEl = document.getElementById('buildingTransitionText');
    if (textEl) {
      textEl.textContent = entering
        ? `🚪 Entering ${buildingName} • Interior Loaded`
        : `🌤️ Exiting ${buildingName}`;
    }
    this.buildingTransitionEl.classList.remove('active');
    void this.buildingTransitionEl.offsetWidth;
    this.buildingTransitionEl.classList.add('active');
    clearTimeout(this.transitionTimer);
    this.transitionTimer = setTimeout(() => {
      this.buildingTransitionEl?.classList.remove('active');
    }, 850);
  }

  private bindHUDControls() {
    // Toggle Pistol Equip (G)
    document.getElementById('btnTogglePistol')?.addEventListener('click', () => {
      if (this.onTogglePistol) this.onTogglePistol();
    });

    // Toggle Camera Perspective (TPP Free vs FPP World)
    document.getElementById('btnToggleView')?.addEventListener('click', () => {
      if (this.onToggleView) this.onToggleView();
    });

    // Open Field Inventory Button
    document.getElementById('btnOpenInventory')?.addEventListener('click', () => {
      this.sound.playPageFlip();
      this.onBeforeOpenInventory?.();
      this.inventoryView.toggle();
    });

    this.inventoryView.onOpenCamera = () => {
      if (this.onOpenCameraClick) this.onOpenCameraClick();
      else this.cameraView.open();
    };
    this.inventoryView.onOpenNotebook = () => {
      this.sound.playPageFlip();
      this.notebookView.show();
    };
    this.inventoryView.onOpenCityMap = () => {
      this.sound.playPageFlip();
      this.cityMapView.show();
    };
    this.inventoryView.onOpenReport = () => {
      this.reportView.show();
    };
    this.inventoryView.onToggleView = () => {
      if (this.onToggleView) this.onToggleView();
    };
    this.inventoryView.onToggleSound = () => {
      this.sound.setMuted(!this.sound.muted);
      return this.sound.muted;
    };
    this.inventoryView.onRepairVehicle = () => {
      if (this.onRepairVehicle) this.onRepairVehicle();
    };
  }

  public setViewModeLabel(mode: 'tpp' | 'fpp') {
    const labelEl = document.getElementById('viewModeLabel');
    if (labelEl) {
      labelEl.textContent = mode === 'fpp' ? 'FPP VIEW' : 'TPP FREE';
    }
    this.inventoryView.setContext({ viewMode: mode });
  }

  public setFppReticleVisible(visible: boolean) {
    if (!this.reticleEl) return;
    if (visible && !this.isAnyModalOpen()) {
      this.reticleEl.classList.add('visible');
    } else {
      this.reticleEl.classList.remove('visible');
    }
  }

  public setPistolHUD(equipped: boolean, ammo: number, magSize: number, reloading: boolean) {
    const btn = document.getElementById('btnTogglePistol');
    const label = document.getElementById('pistolHudLabel');
    if (label) {
      if (!equipped) {
        label.textContent = 'PISTOL [G]';
      } else if (reloading) {
        label.textContent = 'RELOADING...';
      } else {
        label.textContent = `9MM ${ammo}/${magSize}`;
      }
    }
    if (btn) {
      btn.style.background = equipped ? '#FCA5A5' : '#E2E8F0';
    }
    if (this.gunCrosshairEl) {
      this.gunCrosshairEl.classList.toggle('visible', equipped && !this.isAnyModalOpen());
    }
  }

  public showClueCard(clue: Clue, onOpenCamera: (c: Clue) => void) {
    if (!this.clueCardEl) return;
    this.clueCardEl.innerHTML = `
      <div class="clue-card-top">
        <span class="clue-cat-pill">${clue.category.replace('_', ' ')}</span>
        <button class="clue-card-close" id="btnCloseClueCard" title="Close (ESC)">✕</button>
      </div>
      <div class="clue-card-title">🔍 ${clue.name}</div>
      <p class="clue-card-desc">${clue.description}</p>
      <div class="clue-card-note">📋 ${clue.inspectorNote}</div>
      <div class="clue-card-actions">
        <span style="font-size:11px; font-weight:900; color:${clue.photographed ? '#059669' : '#B45309'};">
          ${clue.photographed ? '✓ Photo Logged' : (clue.requiresPhoto ? '📷 Photo Required' : 'ℹ Optional Photo')}
        </span>
        ${!clue.photographed ? `<button class="btn btn-camera" id="btnQuickSnapClue" style="padding:5px 10px; font-size:11px;">📷 Snap Photo [C]</button>` : ''}
      </div>
    `;
    this.clueCardEl.classList.add('open');

    this.clueCardEl.querySelector('#btnCloseClueCard')?.addEventListener('click', () => this.hideClueCard());
    this.clueCardEl.querySelector('#btnQuickSnapClue')?.addEventListener('click', () => {
      this.hideClueCard();
      onOpenCamera(clue);
    });
  }

  public hideClueCard() {
    this.clueCardEl?.classList.remove('open');
  }

  public updateDrivingHUD(carName: string | null, speedKmh: number, damagePct: number = 0) {
    if (!this.drivingHudEl) return;
    if (!carName) {
      if (this.lastDrivingHudKey !== '') {
        this.lastDrivingHudKey = '';
        this.drivingHudEl.classList.remove('active');
      }
      return;
    }
    const dmg = Math.round(damagePct);
    const hudKey = `${carName}|${speedKmh}|${dmg}`;
    if (this.lastDrivingHudKey === hudKey) return;
    this.lastDrivingHudKey = hudKey;

    const dmgColor = dmg >= 50 ? '#EF4444' : (dmg >= 20 ? '#F59E0B' : '#22C55E');
    this.drivingHudEl.classList.add('active');
    this.drivingHudEl.innerHTML = `
      <div class="driving-hud-top">
        <span class="driving-car-name">🚗 ${carName}</span>
        <span style="font-size:11px; font-weight:800; color:${dmgColor}; margin:0 8px;">DMG ${dmg}%</span>
        <span class="driving-speed">${speedKmh} <small style="font-size:11px; color:#94A3B8;">km/h</small></span>
      </div>
      <div class="driving-hints">[W/S] Drive &nbsp;•&nbsp; [A/D] Steer &nbsp;•&nbsp; [Space] Brake &nbsp;•&nbsp; [O] Doors &nbsp;•&nbsp; [X] Repair &nbsp;•&nbsp; [H] Horn &nbsp;•&nbsp; [F] Exit</div>
    `;
  }

  public updateHUD() {
    const currentCase = this.caseManager.getCurrentCase();
    const discovered = this.caseManager.getDiscoveredClues().length;
    const totalClues = currentCase.clues.length;

    const invBadge = document.getElementById('invBadge');
    if (invBadge) invBadge.textContent = `${discovered}/${totalClues}`;

    if (this.inventoryView.isOpen) {
      this.inventoryView.render();
    }
  }

  public showPrompt(visible: boolean, textHtml: string = '') {
    if (!this.hudPrompt) return;
    if (visible) {
      if (this.lastPromptVisible === true && this.lastPromptHtml === textHtml) return;
      this.lastPromptVisible = true;
      this.lastPromptHtml = textHtml;
      this.hudPrompt.innerHTML = textHtml;
      this.hudPrompt.style.display = 'block';
    } else {
      if (this.lastPromptVisible === false) return;
      this.lastPromptVisible = false;
      this.lastPromptHtml = '';
      this.hudPrompt.style.display = 'none';
    }
  }

  public showToast(msg: string) {
    if (!this.toastEl) return;
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl.classList.remove('show');
    }, 2800);
  }

  public hideLoadingScreen() {
    const overlay = document.getElementById('loading-overlay');
    if (overlay) overlay.classList.add('hidden');
  }

  public setHudVisible(visible: boolean) {
    const topHud = document.querySelector('.ui-top');
    if (topHud) {
      topHud.classList.toggle('hud-hidden', !visible);
    }
    if (this.toastEl) {
      this.toastEl.classList.toggle('hud-hidden', !visible);
    }
    if (!visible) {
      this.showPrompt(false);
      this.hideClueCard();
      this.setFppReticleVisible(false);
    }
  }

  public isAnyModalOpen(): boolean {
    return (
      this.mainMenuView.isOpen ||
      this.inventoryView.isOpen ||
      this.cityMapView.isOpen ||
      this.notebookView.isOpen ||
      this.cameraView.isOpen ||
      this.dialogueView.isOpen ||
      this.reportView.isOpen
    );
  }
}


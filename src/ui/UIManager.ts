import { SoundEffects } from '../audio/SoundEffects';
import { CaseManager } from '../logic/CaseManager';
import { Clue } from '../logic/types';
import { CameraViewfinder } from './CameraViewfinder';
import { CaseBriefingView } from './CaseBriefingView';
import { CityMapView } from './CityMapView';
import { DealershipView } from './DealershipView';
import { DialogueBoxView } from './DialogueBoxView';
import { InventoryView } from './InventoryView';
import { MainMenuView } from './MainMenuView';
import { MultiplayerView } from './MultiplayerView';
import { NotebookView } from './NotebookView';
import { ReportFormView } from './ReportFormView';
import { ScoreModalView } from './ScoreModalView';

/**
 * LAYER 3: CENTRAL UI MANAGER
 * Orchestrates HTML/CSS overlays, modals, and HUD indicators on top of the 3D canvas.
 */
export interface DrivingHudMeta {
  bodyType?: string;
  maxSpeedKmh?: number;
  signedSpeedKmh?: number;
  doorsOpen?: boolean;
  roofOpen?: boolean;
  hasRoofToggle?: boolean;
  isDrifting?: boolean;
  lightsOn?: boolean;
}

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
  public multiplayerView: MultiplayerView;
  public dealershipView: DealershipView;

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
  private lastDrivingDialMax: number = 0;
  private lastDrivingCarName: string = '';
  private drivingNeedleEl: SVGElement | null = null;
  private drivingSpeedArcEl: SVGElement | null = null;
  private drivingArcLen: number = 0;
  private loadingTipTimer: number | null = null;
  private loadingHideTimer: number | null = null;
  private loadingTipIndex: number = 0;
  private readonly loadingTips: string[] = [
    'Press F near any parked car or bike to drive across the city and mountain roads.',
    'Jump near cars, low walls, fences, or balconies with Space to climb and vault over them.',
    'Hold Shift to sprint, press Z or Ctrl to crouch, and tap B to dodge roll.',
    'Press M anytime to open the city map and explore stations, tunnels, and Corner Bite cafe.',
    'Open Online Co-op from the main menu to host or join a 2-player session with a room code.',
    'Press 1, 2, or 3 to play quick character emotes while exploring town.',
    'Press Esc to open Settings and tweak HDRI lighting, shadows, AO, or graphics quality.'
  ];
  private drivingDigitSpeedEl: HTMLElement | null = null;
  private drivingGearEl: HTMLElement | null = null;
  private drivingDmgTextEl: HTMLElement | null = null;
  private drivingDmgBarEl: HTMLElement | null = null;
  private drivingLedDoorEl: HTMLElement | null = null;
  private drivingLedLightsEl: HTMLElement | null = null;
  private drivingLedRoofEl: HTMLElement | null = null;
  private drivingLedSlipEl: HTMLElement | null = null;
  private drivingLedWarnEl: HTMLElement | null = null;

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
    this.multiplayerView = new MultiplayerView();
    this.dealershipView = new DealershipView();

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

  public setPistolHUD(equipped: boolean, ammo: number, magSize: number, reloading: boolean, aiming: boolean = false) {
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
    this.setCrosshairState(equipped && aiming && !this.isAnyModalOpen(), 0);
  }

  public setCrosshairState(visible: boolean, spreadPx: number = 0) {
    if (!this.gunCrosshairEl) return;
    this.gunCrosshairEl.classList.toggle('visible', visible && !this.isAnyModalOpen());
    if (visible) {
      this.gunCrosshairEl.style.setProperty('--spread', `${spreadPx.toFixed(1)}px`);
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

  private buildDrivingDialSVG(dialMax: number): { svg: string; arcLen: number } {
    const startDeg = -115;
    const endDeg = 115;
    const sweepDeg = endDeg - startDeg;
    const polar = (r: number, deg: number): [number, number] => {
      const rad = ((deg - 90) * Math.PI) / 180;
      return [100 + r * Math.cos(rad), 100 + r * Math.sin(rad)];
    };
    const describeArc = (r: number, a0: number, a1: number): string => {
      const [sx, sy] = polar(r, a0);
      const [ex, ey] = polar(r, a1);
      const large = a1 - a0 > 180 ? 1 : 0;
      return `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
    };

    const redlineStartVal = dialMax > 140 ? 130 : 100;
    const redlineStartDeg = startDeg + (redlineStartVal / dialMax) * sweepDeg;
    const minorStep = 5;
    const majorStep = 20;
    const medStep = 10;

    let ticks = '';
    for (let v = 0; v <= dialMax; v += minorStep) {
      const deg = startDeg + (v / dialMax) * sweepDeg;
      const isMajor = v % majorStep === 0;
      const isMed = !isMajor && v % medStep === 0;
      const isRed = v >= redlineStartVal;
      const rOuter = 82;
      const rInner = isMajor ? 72 : isMed ? 75.5 : 78;
      const [x1, y1] = polar(rOuter, deg);
      const [x2, y2] = polar(rInner, deg);
      const stroke = isRed ? '#EF4444' : isMajor ? '#F8FAFC' : '#64748B';
      const sw = isMajor ? 2.4 : isMed ? 1.5 : 1.0;
      ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
      if (isMajor) {
        const [lx, ly] = polar(60, deg);
        ticks += `<text x="${lx.toFixed(1)}" y="${(ly + 3.6).toFixed(1)}" text-anchor="middle" font-size="9.8" font-weight="900" fill="${isRed ? '#FCA5A5' : '#E2E8F0'}" font-family="Nunito, system-ui, sans-serif">${v}</text>`;
      }
    }

    const rTrack = 86;
    const arcLen = rTrack * ((sweepDeg * Math.PI) / 180);
    const trackPath = describeArc(rTrack, startDeg, endDeg);
    const redPath = describeArc(82, redlineStartDeg, endDeg);

    const svg = `
      <svg class="speedo-svg" viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <radialGradient id="speedoFaceGrad" cx="50%" cy="42%" r="58%">
            <stop offset="0%" stop-color="#172234"/>
            <stop offset="68%" stop-color="#0B1220"/>
            <stop offset="100%" stop-color="#04070E"/>
          </radialGradient>
          <linearGradient id="speedoBezelGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#CBD5E1"/>
            <stop offset="28%" stop-color="#475569"/>
            <stop offset="55%" stop-color="#1E293B"/>
            <stop offset="82%" stop-color="#64748B"/>
            <stop offset="100%" stop-color="#E2E8F0"/>
          </linearGradient>
          <linearGradient id="speedoGlassGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="rgba(255,255,255,0.18)"/>
            <stop offset="45%" stop-color="rgba(255,255,255,0.02)"/>
            <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
          </linearGradient>
          <filter id="speedoNeedleGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="0" stdDeviation="2.2" flood-color="#EF4444" flood-opacity="0.85"/>
          </filter>
        </defs>
        <circle cx="100" cy="100" r="97" fill="url(#speedoBezelGrad)"/>
        <circle cx="100" cy="100" r="92" fill="#05080F"/>
        <circle cx="100" cy="100" r="90" fill="url(#speedoFaceGrad)"/>
        <path d="${trackPath}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="3.2" stroke-linecap="round"/>
        <path class="speedo-progress-arc" d="${trackPath}" fill="none" stroke="#38BDF8" stroke-width="3.2" stroke-linecap="round"
          stroke-dasharray="${arcLen.toFixed(2)}" stroke-dashoffset="${arcLen.toFixed(2)}"/>
        <path d="${redPath}" fill="none" stroke="rgba(239,68,68,0.55)" stroke-width="5" stroke-linecap="butt"/>
        ${ticks}
        <g class="speedo-needle" filter="url(#speedoNeedleGlow)" style="transform: rotate(-115deg);">
          <polygon points="98.2,113 101.8,113 100.6,28 99.4,28" fill="#EF4444"/>
          <polygon points="99.3,113 100.7,113 100.2,31 99.8,31" fill="#FCA5A5"/>
        </g>
        <circle cx="100" cy="100" r="9.5" fill="#1E293B" stroke="#94A3B8" stroke-width="1.8"/>
        <circle cx="100" cy="100" r="4.2" fill="#EF4444"/>
        <ellipse cx="100" cy="54" rx="68" ry="38" fill="url(#speedoGlassGrad)" pointer-events="none"/>
      </svg>
    `;
    return { svg, arcLen };
  }

  private getVehicleBadgeMeta(carName: string, bodyType?: string): { icon: string; label: string } {
    switch (bodyType) {
      case 'sportbike': return { icon: '🏍️', label: 'BIKE' };
      case 'motorcycle': return { icon: '🏍️', label: 'MOTO' };
      case 'suv': return { icon: '🚙', label: 'SUV' };
      case 'endeavour': return { icon: '🚙', label: '4×4' };
      case 'hatchback': return { icon: '🚗', label: 'HATCH' };
      case 'mini': return { icon: '🚗', label: 'CABRIO' };
      case 'nsx': return { icon: '🏎️', label: 'NSX NA1' };
      case 'sedan': return { icon: '🚗', label: 'SEDAN' };
      default: {
        const lower = carName.toLowerCase();
        if (lower.includes('bike') || lower.includes('moto')) return { icon: '🏍️', label: 'MOTO' };
        if (lower.includes('suv') || lower.includes('endeavour')) return { icon: '🚙', label: 'SUV' };
        return { icon: '🚗', label: 'AUTO' };
      }
    }
  }

  private computeGearLabel(signedSpeedKmh: number, maxSpeedKmh: number, isMoto: boolean): string {
    if (signedSpeedKmh < -0.8) return 'R';
    if (Math.abs(signedSpeedKmh) < 1.2) return 'N';
    const ratio = Math.min(1, Math.abs(signedSpeedKmh) / Math.max(40, maxSpeedKmh));
    const maxGears = isMoto ? 6 : 5;
    const gear = Math.min(maxGears, Math.max(1, Math.ceil(ratio * maxGears)));
    return isMoto ? String(gear) : `D${gear}`;
  }

  public updateDrivingHUD(
    carName: string | null,
    speedKmh: number,
    damagePct: number = 0,
    meta?: DrivingHudMeta
  ) {
    if (!this.drivingHudEl) return;
    if (!carName) {
      if (this.lastDrivingHudKey !== '') {
        this.lastDrivingHudKey = '';
        this.lastDrivingCarName = '';
        this.drivingHudEl.classList.remove('active');
      }
      return;
    }

    const absSpeed = Math.max(0, Math.round(speedKmh));
    const signedSpeed = meta?.signedSpeedKmh ?? absSpeed;
    const maxSpeedKmh = meta?.maxSpeedKmh ?? 100;
    const dialMax = maxSpeedKmh > 105 ? 160 : 120;
    const dmg = Math.max(0, Math.min(100, Math.round(damagePct)));
    const doorsOpen = Boolean(meta?.doorsOpen);
    const roofOpen = Boolean(meta?.roofOpen);
    const hasRoof = Boolean(meta?.hasRoofToggle);
    const isDrifting = Boolean(meta?.isDrifting);
    const lightsOn = Boolean(meta?.lightsOn);
    const isMoto = meta?.bodyType === 'motorcycle' || meta?.bodyType === 'sportbike';
    const gear = this.computeGearLabel(signedSpeed, maxSpeedKmh, isMoto);

    const hudKey = `${carName}|${dialMax}|${absSpeed}|${gear}|${dmg}|${doorsOpen ? 1 : 0}|${roofOpen ? 1 : 0}|${isDrifting ? 1 : 0}|${lightsOn ? 1 : 0}`;
    if (this.lastDrivingHudKey === hudKey) return;
    this.lastDrivingHudKey = hudKey;

    if (this.lastDrivingCarName !== carName || this.lastDrivingDialMax !== dialMax) {
      this.lastDrivingCarName = carName;
      this.lastDrivingDialMax = dialMax;
      const { svg, arcLen } = this.buildDrivingDialSVG(dialMax);
      this.drivingArcLen = arcLen;
      const badge = this.getVehicleBadgeMeta(carName, meta?.bodyType);
      this.drivingHudEl.innerHTML = `
        <div class="speedo-gauge">
          ${svg}
          <div class="speedo-top-info">
            <span class="speedo-class">${badge.label}</span>
            <span class="speedo-unit">km/h</span>
            <div class="speedo-leds">
              <span class="speedo-led led-lights" title="Headlights [L]">LIT</span>
              ${isMoto ? '' : '<span class="speedo-led led-door" title="Doors Open">DOOR</span>'}
              ${hasRoof ? '<span class="speedo-led led-roof" title="Roof Open">TOP</span>' : ''}
              <span class="speedo-led led-slip" title="Drift / Tire Slip">SLIP</span>
              <span class="speedo-led led-warn" title="Damage Warning">!</span>
            </div>
          </div>
          <div class="speedo-lcd">
            <div class="speedo-lcd-speed-row">
              <span class="speedo-gear">N</span>
              <span class="speedo-digital-speed">0</span>
            </div>
            <div class="speedo-lcd-dmg-row">
              <span class="speedo-dmg-text">DMG 0%</span>
              <div class="speedo-dmg-track"><div class="speedo-dmg-bar"></div></div>
            </div>
          </div>
        </div>
        <div class="speedo-nameplate">
          <span class="speedo-name-icon">${badge.icon}</span>
          <span class="speedo-name-text">${carName}</span>
        </div>
      `;
      this.drivingNeedleEl = this.drivingHudEl.querySelector('.speedo-needle');
      this.drivingSpeedArcEl = this.drivingHudEl.querySelector('.speedo-progress-arc');
      this.drivingDigitSpeedEl = this.drivingHudEl.querySelector('.speedo-digital-speed');
      this.drivingGearEl = this.drivingHudEl.querySelector('.speedo-gear');
      this.drivingDmgTextEl = this.drivingHudEl.querySelector('.speedo-dmg-text');
      this.drivingDmgBarEl = this.drivingHudEl.querySelector('.speedo-dmg-bar');
      this.drivingLedDoorEl = this.drivingHudEl.querySelector('.led-door');
      this.drivingLedLightsEl = this.drivingHudEl.querySelector('.led-lights');
      this.drivingLedRoofEl = this.drivingHudEl.querySelector('.led-roof');
      this.drivingLedSlipEl = this.drivingHudEl.querySelector('.led-slip');
      this.drivingLedWarnEl = this.drivingHudEl.querySelector('.led-warn');
    }

    this.drivingHudEl.classList.add('active');

    const ratio = Math.max(0, Math.min(1, absSpeed / dialMax));
    const needleDeg = -115 + ratio * 230;
    if (this.drivingNeedleEl) {
      this.drivingNeedleEl.style.transform = `rotate(${needleDeg.toFixed(1)}deg)`;
    }
    if (this.drivingSpeedArcEl) {
      const offset = this.drivingArcLen * (1 - ratio);
      this.drivingSpeedArcEl.setAttribute('stroke-dashoffset', offset.toFixed(2));
      this.drivingSpeedArcEl.setAttribute(
        'stroke',
        ratio >= 0.83 ? '#EF4444' : ratio >= 0.62 ? '#F59E0B' : '#38BDF8'
      );
    }
    if (this.drivingDigitSpeedEl) {
      this.drivingDigitSpeedEl.textContent = String(absSpeed);
    }
    if (this.drivingGearEl) {
      this.drivingGearEl.textContent = gear;
      this.drivingGearEl.classList.toggle('is-reverse', gear === 'R');
      this.drivingGearEl.classList.toggle('is-neutral', gear === 'N');
    }

    const dmgColor = dmg >= 50 ? '#EF4444' : dmg >= 20 ? '#F59E0B' : '#22C55E';
    if (this.drivingDmgTextEl) {
      this.drivingDmgTextEl.textContent = `DMG ${dmg}%`;
      this.drivingDmgTextEl.style.color = dmgColor;
    }
    if (this.drivingDmgBarEl) {
      this.drivingDmgBarEl.style.width = `${Math.max(4, 100 - dmg)}%`;
      this.drivingDmgBarEl.style.background = dmgColor;
    }
    if (this.drivingLedDoorEl) {
      this.drivingLedDoorEl.classList.toggle('is-on-amber', doorsOpen);
    }
    if (this.drivingLedLightsEl) {
      this.drivingLedLightsEl.classList.toggle('is-on-green', lightsOn);
    }
    if (this.drivingLedRoofEl) {
      this.drivingLedRoofEl.classList.toggle('is-on-cyan', roofOpen);
    }
    if (this.drivingLedSlipEl) {
      this.drivingLedSlipEl.classList.toggle('is-on-amber', isDrifting);
    }
    if (this.drivingLedWarnEl) {
      this.drivingLedWarnEl.classList.toggle('is-on-red', dmg >= 50);
      this.drivingLedWarnEl.classList.toggle('is-on-amber', dmg >= 20 && dmg < 50);
    }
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

  private sleepOverlayEl: HTMLDivElement | null = null;

  public setSleepOverlay(active: boolean) {
    if (!this.sleepOverlayEl) {
      const el = document.createElement('div');
      el.id = 'house-sleep-overlay';
      el.style.cssText =
        'position:fixed;inset:0;pointer-events:none;z-index:18;opacity:0;' +
        'transition:opacity 1.1s ease;display:flex;align-items:center;justify-content:center;' +
        'background:radial-gradient(circle at center, rgba(15,23,42,0.28) 0%, rgba(2,6,23,0.82) 100%);' +
        'color:#e2e8f0;font-family:inherit;font-size:1.1rem;letter-spacing:0.18em;text-transform:uppercase;' +
        'text-shadow:0 2px 12px rgba(0,0,0,0.85);';
      el.innerHTML = '<div style="margin-top:26vh;opacity:0.88;">Z z z &nbsp;•&nbsp; Resting</div>';
      document.body.appendChild(el);
      this.sleepOverlayEl = el;
    }
    this.sleepOverlayEl.style.opacity = active ? '1' : '0';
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

  public startLoadingTips() {
    if (this.loadingTipTimer !== null) return;
    const tipEl = document.getElementById('loadingTipText');
    if (!tipEl) return;
    tipEl.textContent = this.loadingTips[this.loadingTipIndex];
    this.loadingTipTimer = window.setInterval(() => {
      this.loadingTipIndex = (this.loadingTipIndex + 1) % this.loadingTips.length;
      tipEl.style.opacity = '0';
      window.setTimeout(() => {
        tipEl.textContent = this.loadingTips[this.loadingTipIndex];
        tipEl.style.opacity = '1';
      }, 180);
    }, 3200);
  }

  public setLoadingProgress(percent: number, stage?: string) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    const barEl = document.getElementById('loadingProgressBar');
    const pctEl = document.getElementById('loadingPercentLabel');
    const stageEl = document.getElementById('loadingStageLabel');
    if (barEl) barEl.style.width = `${clamped}%`;
    if (pctEl) pctEl.textContent = `${String(clamped).padStart(2, '0')}%`;
    if (stageEl && stage) stageEl.textContent = stage;
  }

  public hideLoadingScreen() {
    const overlay = document.getElementById('loading-overlay');
    if (this.loadingTipTimer !== null) {
      window.clearInterval(this.loadingTipTimer);
      this.loadingTipTimer = null;
    }
    this.setLoadingProgress(100, 'Open world ready!');
    if (!overlay) return;
    if (this.loadingHideTimer !== null) {
      window.clearTimeout(this.loadingHideTimer);
    }
    // Brief hold at 100% then smooth fade-out and display:none to eliminate hidden animation overhead
    this.loadingHideTimer = window.setTimeout(() => {
      overlay.classList.add('hidden');
      this.loadingHideTimer = window.setTimeout(() => {
        overlay.style.display = 'none';
        this.loadingHideTimer = null;
      }, 480);
    }, 260);
  }

  public setHudVisible(visible: boolean) {
    const topHud = document.querySelector('.ui-top');
    if (topHud) {
      topHud.classList.toggle('hud-hidden', !visible);
    }
    if (this.toastEl) {
      this.toastEl.classList.toggle('hud-hidden', !visible);
    }
    this.multiplayerView.setHudVisible(visible);
    if (!visible) {
      this.showPrompt(false);
      this.hideClueCard();
      this.setFppReticleVisible(false);
    }
  }

  public isAnyModalOpen(): boolean {
    return (
      this.mainMenuView.isOpen ||
      this.multiplayerView.isOpen ||
      this.inventoryView.isOpen ||
      this.cityMapView.isOpen ||
      this.notebookView.isOpen ||
      this.cameraView.isOpen ||
      this.dialogueView.isOpen ||
      this.reportView.isOpen ||
      this.dealershipView.isOpen
    );
  }
}


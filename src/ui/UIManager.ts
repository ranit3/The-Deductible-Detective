import { SoundEffects } from '../audio/SoundEffects';
import { CaseManager } from '../logic/CaseManager';
import { Clue } from '../logic/types';
import { CameraViewfinder } from './CameraViewfinder';
import { CaseBriefingView } from './CaseBriefingView';
import { CityMapView } from './CityMapView';
import { DialogueBoxView } from './DialogueBoxView';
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

  // DOM Elements
  private hudPrompt: HTMLElement;
  private toastEl: HTMLElement;
  private toastTimer: any = null;
  private checklistEl: HTMLElement | null;
  private clueCardEl: HTMLElement | null;
  private reticleEl: HTMLElement | null;
  private drivingHudEl: HTMLElement | null;

  public onToggleView?: () => void;
  public onOpenCameraClick?: () => void;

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

    this.hudPrompt = document.getElementById('interact-prompt')!;
    this.toastEl = document.getElementById('toastTip')!;
    this.checklistEl = document.getElementById('objectiveChecklist');
    this.clueCardEl = document.getElementById('clueInspectCard');
    this.reticleEl = document.getElementById('fppReticle');
    this.drivingHudEl = document.getElementById('drivingHud');

    this.bindHUDControls();
  }

  private bindHUDControls() {
    // Toggle Camera Perspective (Auto FPP vs 2.5D Cutaway)
    document.getElementById('btnToggleView')?.addEventListener('click', () => {
      if (this.onToggleView) this.onToggleView();
    });

    // Open City Map Button
    document.getElementById('btnOpenCityMap')?.addEventListener('click', () => {
      this.sound.playPageFlip();
      this.cityMapView.toggle();
    });

    // Open Notebook Button
    document.getElementById('btnOpenNotebook')?.addEventListener('click', () => {
      this.sound.playPageFlip();
      this.notebookView.toggle();
    });

    // Open Camera Button
    document.getElementById('btnOpenCamera')?.addEventListener('click', () => {
      if (this.onOpenCameraClick) this.onOpenCameraClick();
      else this.cameraView.open();
    });

    // File Report Button
    document.getElementById('btnFileReport')?.addEventListener('click', () => {
      this.reportView.show();
    });

    // Sound Toggle
    document.getElementById('btnSound')?.addEventListener('click', () => {
      this.sound.muted = !this.sound.muted;
      const icon = document.getElementById('soundIcon');
      if (icon) icon.textContent = this.sound.muted ? '🔇' : '🔊';
    });
  }

  public setViewModeLabel(mode: 'auto' | 'tpp_cutaway') {
    const labelEl = document.getElementById('viewModeLabel');
    if (labelEl) {
      labelEl.textContent = mode === 'auto' ? 'AUTO FPP' : '2.5D CUTAWAY';
    }
  }

  public setFppReticleVisible(visible: boolean) {
    if (!this.reticleEl) return;
    if (visible && !this.isAnyModalOpen()) {
      this.reticleEl.classList.add('visible');
    } else {
      this.reticleEl.classList.remove('visible');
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

  public updateDrivingHUD(carName: string | null, speedKmh: number) {
    if (!this.drivingHudEl) return;
    if (!carName) {
      this.drivingHudEl.classList.remove('active');
      return;
    }
    this.drivingHudEl.classList.add('active');
    this.drivingHudEl.innerHTML = `
      <div class="driving-hud-top">
        <span class="driving-car-name">🚗 ${carName}</span>
        <span class="driving-speed">${speedKmh} <small style="font-size:11px; color:#94A3B8;">km/h</small></span>
      </div>
      <div class="driving-hints">[W/S] Drive &nbsp;•&nbsp; [A/D] Steer &nbsp;•&nbsp; [Space] Brake &nbsp;•&nbsp; [H] Horn &nbsp;•&nbsp; [F] Exit</div>
    `;
  }

  public updateHUD() {
    const currentCase = this.caseManager.getCurrentCase();
    const discovered = this.caseManager.getDiscoveredClues().length;
    const totalClues = currentCase.clues.length;
    const requiredPhotos = currentCase.clues.filter(c => c.requiresPhoto).length;
    const capturedRequired = currentCase.clues.filter(c => c.requiresPhoto && c.photographed).length;
    const photos = this.caseManager.getPhotographedClueIds().length;
    const isVerdictDone = this.caseManager.getPhase() === 'evaluation_verdict';

    const caseNumEl = document.getElementById('hudCaseNum');
    const caseTitleEl = document.getElementById('hudCaseTitle');
    const cluesValEl = document.getElementById('hudCluesVal');
    const photosValEl = document.getElementById('hudPhotosVal');

    if (caseNumEl) caseNumEl.textContent = currentCase.caseNumber;
    if (caseTitleEl) caseTitleEl.textContent = currentCase.title;
    if (cluesValEl) cluesValEl.textContent = `${discovered} / ${totalClues}`;
    if (photosValEl) photosValEl.textContent = `${photos}`;

    if (this.checklistEl) {
      const allCluesDone = discovered >= totalClues;
      const allPhotosDone = capturedRequired >= requiredPhotos;
      const canFile = discovered >= 2;
      this.checklistEl.innerHTML = `
        <div class="checklist-header">
          <span>📋 Case Checklist</span>
          <span>${Math.round(((discovered / Math.max(1, totalClues)) * 50) + ((capturedRequired / Math.max(1, requiredPhotos)) * 50))}%</span>
        </div>
        <div class="checklist-step ${allCluesDone ? 'done' : ''}">
          <span class="check-box">${allCluesDone ? '✅' : '⬜'}</span>
          <span>Inspect Clues (${discovered}/${totalClues}) <small>[Click / E]</small></span>
        </div>
        <div class="checklist-step ${allPhotosDone ? 'done' : ''}">
          <span class="check-box">${allPhotosDone ? '✅' : '⬜'}</span>
          <span>Snap Photos (${capturedRequired}/${requiredPhotos}) <small>[C]</small></span>
        </div>
        <div class="checklist-step">
          <span class="check-box">💬</span>
          <span>Question ${currentCase.claimantName.split(' ')[0]} <small>[E outside]</small></span>
        </div>
        <div class="checklist-step ${isVerdictDone ? 'done' : (canFile ? 'ready' : '')}">
          <span class="check-box">${isVerdictDone ? '✅' : '⚖️'}</span>
          <span>File Audit Report <small>[R]</small></span>
        </div>
      `;
    }
  }

  public showPrompt(visible: boolean, textHtml: string = '') {
    if (!this.hudPrompt) return;
    if (visible) {
      this.hudPrompt.innerHTML = textHtml;
      this.hudPrompt.style.display = 'block';
    } else {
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

  public isAnyModalOpen(): boolean {
    return (
      this.cityMapView.isOpen ||
      this.notebookView.isOpen ||
      this.cameraView.isOpen ||
      this.dialogueView.isOpen ||
      this.reportView.isOpen
    );
  }
}


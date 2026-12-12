import { CaseManager } from '../logic/CaseManager';

export interface InventoryContext {
  viewMode: 'tpp' | 'fpp';
  isMuted: boolean;
  vehicleName: string | null;
  vehicleDamagePct: number;
  vehicleCanRepair: boolean;
}

/**
 * LAYER 3: DETECTIVE FIELD INVENTORY & EQUIPMENT SATCHEL
 * Houses the Evidence Camera, Investigation Notebook, City Map, Audit Report,
 * View Mode Switch, Audio Toggle, Case Checklist, and Vehicle Repair actions
 * so the main 3D viewport remains clean and uncluttered.
 */
export class InventoryView {
  private el: HTMLElement;
  private caseManager: CaseManager;
  private context: InventoryContext = {
    viewMode: 'tpp',
    isMuted: false,
    vehicleName: null,
    vehicleDamagePct: 0,
    vehicleCanRepair: false
  };
  public isOpen: boolean = false;

  public onOpenCamera?: () => void;
  public onOpenNotebook?: () => void;
  public onOpenCityMap?: () => void;
  public onOpenReport?: () => void;
  public onToggleView?: () => void;
  public onToggleSound?: () => boolean;
  public onRepairVehicle?: () => void;
  public onClose?: () => void;

  constructor(caseManager: CaseManager) {
    this.caseManager = caseManager;
    this.el = document.createElement('div');
    this.el.id = 'inventoryModal';
    this.el.className = 'modal-backdrop';
    document.body.appendChild(this.el);

    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.hide();
    });
  }

  public setContext(partial: Partial<InventoryContext>) {
    this.context = { ...this.context, ...partial };
    if (this.isOpen) this.render();
  }

  public show() {
    this.isOpen = true;
    this.render();
    this.el.classList.add('open');
  }

  public hide() {
    this.isOpen = false;
    this.el.classList.remove('open');
    if (this.onClose) this.onClose();
  }

  public toggle() {
    if (this.isOpen) this.hide();
    else this.show();
  }

  public render() {
    const currentCase = this.caseManager.getCurrentCase();
    const discovered = this.caseManager.getDiscoveredClues();
    const totalClues = currentCase.clues.length;
    const requiredPhotos = currentCase.clues.filter(c => c.requiresPhoto).length;
    const capturedRequired = currentCase.clues.filter(c => c.requiresPhoto && c.photographed).length;
    const photosCount = this.caseManager.getPhotographedClueIds().length;
    const isVerdictDone = this.caseManager.getPhase() === 'evaluation_verdict';
    const progressPct = Math.round(
      (discovered.length / Math.max(1, totalClues)) * 50 +
      (capturedRequired / Math.max(1, requiredPhotos)) * 50
    );

    const allCluesDone = discovered.length >= totalClues;
    const allPhotosDone = capturedRequired >= requiredPhotos;
    const canFile = discovered.length >= 2;

    this.el.innerHTML = `
      <div class="inventory-card">
        <div class="inventory-header">
          <div class="inventory-title-group">
            <span class="inventory-icon">🎒</span>
            <div>
              <div class="inventory-title">FIELD INVENTORY & EQUIPMENT</div>
              <div class="inventory-sub">${currentCase.caseNumber} • ${currentCase.title}</div>
            </div>
          </div>
          <button class="btn-close" id="btnCloseInventory" title="Close Inventory (I / ESC)">✕</button>
        </div>

        <div class="inventory-stats-row">
          <div class="inv-stat-pill">
            <span class="inv-stat-label">CLUES FOUND</span>
            <span class="inv-stat-val">${discovered.length} / ${totalClues}</span>
          </div>
          <div class="inv-stat-pill">
            <span class="inv-stat-label">PHOTOS</span>
            <span class="inv-stat-val">${photosCount}</span>
          </div>
          <div class="inv-stat-pill">
            <span class="inv-stat-label">AUDIT PROGRESS</span>
            <span class="inv-stat-val">${progressPct}%</span>
          </div>
        </div>

        <div class="inventory-section-title">INVESTIGATION EQUIPMENT</div>
        <div class="inventory-tools-grid">
          <button class="inv-tool-slot tool-camera" id="invBtnCamera">
            <span class="inv-tool-emoji">📷</span>
            <span class="inv-tool-name">Evidence Camera</span>
            <span class="inv-tool-key"><span class="kbd">C</span> Snap Photos</span>
          </button>

          <button class="inv-tool-slot tool-notebook" id="invBtnNotebook">
            <span class="inv-tool-emoji">📓</span>
            <span class="inv-tool-name">Case Notebook</span>
            <span class="inv-tool-key"><span class="kbd">N</span> ${discovered.length} Clues Logged</span>
          </button>

          <button class="inv-tool-slot tool-map" id="invBtnMap">
            <span class="inv-tool-emoji">🗺️</span>
            <span class="inv-tool-name">City Dispatch Map</span>
            <span class="inv-tool-key"><span class="kbd">M</span> Switch Scene</span>
          </button>

          <button class="inv-tool-slot tool-report" id="invBtnReport">
            <span class="inv-tool-emoji">⚖️</span>
            <span class="inv-tool-name">File Audit Report</span>
            <span class="inv-tool-key"><span class="kbd">R</span> Submit Verdict</span>
          </button>
        </div>

        <div class="inventory-section-title">FIELD SETTINGS & VEHICLE SERVICE</div>
        <div class="inventory-actions-row">
          <button class="btn" id="invBtnView" style="background:#FDE68A; color:#0F172A;">
            <span>👁️</span> View: ${this.context.viewMode === 'fpp' ? 'FPP WORLD' : 'TPP FREE'} <span class="kbd">V</span>
          </button>
          <button class="btn" id="invBtnSound">
            <span>${this.context.isMuted ? '🔇' : '🔊'}</span> Sound: ${this.context.isMuted ? 'MUTED' : 'ON'}
          </button>
          ${this.context.vehicleName ? `
            <button class="btn" id="invBtnRepair" style="background:${this.context.vehicleCanRepair ? '#BBF7D0' : '#E2E8F0'}; color:#0F172A;">
              <span>🔧</span> ${this.context.vehicleCanRepair ? `Repair ${this.context.vehicleName} (${Math.round(this.context.vehicleDamagePct)}%)` : `${this.context.vehicleName} Intact`} <span class="kbd">X</span>
            </button>
          ` : ''}
        </div>

        <div class="inventory-checklist-box">
          <div class="inventory-section-title" style="margin-bottom:6px;">CASE CHECKLIST • ${currentCase.propertyAddress}</div>
          <div class="checklist-step ${allCluesDone ? 'done' : ''}">
            <span class="check-box">${allCluesDone ? '✅' : '⬜'}</span>
            <span>Inspect Physical Clues (${discovered.length}/${totalClues}) <small>[Click / E]</small></span>
          </div>
          <div class="checklist-step ${allPhotosDone ? 'done' : ''}">
            <span class="check-box">${allPhotosDone ? '✅' : '⬜'}</span>
            <span>Capture Required Photos (${capturedRequired}/${requiredPhotos}) <small>[C]</small></span>
          </div>
          <div class="checklist-step">
            <span class="check-box">💬</span>
            <span>Question ${currentCase.claimantName} <small>[E near claimant]</small></span>
          </div>
          <div class="checklist-step ${isVerdictDone ? 'done' : (canFile ? 'ready' : '')}">
            <span class="check-box">${isVerdictDone ? '✅' : '⚖️'}</span>
            <span>File Final Audit Report <small>[R]</small></span>
          </div>
        </div>

        <div class="inventory-controls-footer">
          <span><span class="kbd">WASD</span> Move / Drive</span>
          <span><span class="kbd">Drag</span> Look 360°</span>
          <span><span class="kbd">F</span> Drive</span>
          <span><span class="kbd">O</span> Doors / Hood / Trunk</span>
          <span><span class="kbd">X</span> Repair Car</span>
          <span><span class="kbd">I</span> / <span class="kbd">Tab</span> Inventory</span>
        </div>
      </div>
    `;

    this.el.querySelector('#btnCloseInventory')?.addEventListener('click', () => this.hide());

    this.el.querySelector('#invBtnCamera')?.addEventListener('click', () => {
      this.hide();
      this.onOpenCamera?.();
    });
    this.el.querySelector('#invBtnNotebook')?.addEventListener('click', () => {
      this.hide();
      this.onOpenNotebook?.();
    });
    this.el.querySelector('#invBtnMap')?.addEventListener('click', () => {
      this.hide();
      this.onOpenCityMap?.();
    });
    this.el.querySelector('#invBtnReport')?.addEventListener('click', () => {
      this.hide();
      this.onOpenReport?.();
    });
    this.el.querySelector('#invBtnView')?.addEventListener('click', () => {
      this.onToggleView?.();
      this.render();
    });
    this.el.querySelector('#invBtnSound')?.addEventListener('click', () => {
      if (this.onToggleSound) {
        this.context.isMuted = this.onToggleSound();
        this.render();
      }
    });
    this.el.querySelector('#invBtnRepair')?.addEventListener('click', () => {
      this.onRepairVehicle?.();
      this.render();
    });
  }
}

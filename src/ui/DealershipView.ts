import { DEALERSHIP_CATALOG, DealershipVehicleSpec } from '../scene/CarDealership';

/**
 * LAYER 3: AUTO GALLERY DEALERSHIP CATALOG MODAL
 * Opens at the showroom reception desk via [E] to browse vehicles and click BUY & DRIVE.
 */
export class DealershipView {
  public isOpen = false;
  public onBuyVehicle?: (spec: DealershipVehicleSpec) => void;
  public onClose?: () => void;

  private rootEl: HTMLDivElement | null = null;
  private gridEl: HTMLDivElement | null = null;
  private activeCategory: 'all' | DealershipVehicleSpec['category'] = 'all';

  constructor() {
    if (typeof document === 'undefined') return;
    this.createDOM();
    window.addEventListener('keydown', (e) => {
      if (this.isOpen && e.code === 'Escape') {
        this.close();
      }
    });
  }

  private createDOM(): void {
    const style = document.createElement('style');
    style.textContent = `
      #dealership-modal {
        position: fixed; inset: 0; z-index: 60; display: none;
        align-items: center; justify-content: center;
        background: rgba(2, 6, 23, 0.72); backdrop-filter: blur(8px);
        font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #f1f5f9;
      }
      #dealership-modal.open { display: flex; }
      .dlr-panel {
        width: min(860px, 92vw); max-height: 86vh; overflow-y: auto;
        background: linear-gradient(160deg, rgba(15,23,42,0.97), rgba(10,16,30,0.98));
        border: 1px solid rgba(56,189,248,0.32); border-radius: 16px;
        padding: 24px 26px; box-shadow: 0 24px 60px rgba(0,0,0,0.65);
      }
      .dlr-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 16px; }
      .dlr-title { font-size: 1.45rem; font-weight: 800; letter-spacing: 0.04em; color: #f8fafc; margin: 0; }
      .dlr-sub { font-size: 0.85rem; color: #94a3b8; margin-top: 4px; }
      .dlr-close {
        background: rgba(51,65,85,0.6); color: #e2e8f0; border: 1px solid rgba(148,163,184,0.28);
        border-radius: 10px; width: 36px; height: 36px; font-size: 1.2rem; cursor: pointer;
      }
      .dlr-close:hover { background: rgba(239,68,68,0.35); }
      .dlr-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
      .dlr-tab {
        padding: 6px 14px; border-radius: 999px; font-size: 0.78rem; font-weight: 700;
        text-transform: uppercase; letter-spacing: 0.06em; cursor: pointer;
        border: 1px solid rgba(148,163,184,0.25); background: rgba(30,41,59,0.65); color: #cbd5e1;
      }
      .dlr-tab.active { background: #0ea5e9; border-color: #38bdf8; color: #082f49; }
      .dlr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(245px, 1fr)); gap: 14px; }
      .dlr-card {
        background: rgba(30,41,59,0.62); border: 1px solid rgba(148,163,184,0.18);
        border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 8px;
        transition: border-color 0.16s, transform 0.16s;
      }
      .dlr-card:hover { border-color: rgba(56,189,248,0.55); transform: translateY(-2px); }
      .dlr-swatch { height: 6px; border-radius: 99px; width: 100%; }
      .dlr-name { font-size: 1.02rem; font-weight: 700; color: #f8fafc; }
      .dlr-tagline { font-size: 0.80rem; color: #cbd5e1; line-height: 1.35; }
      .dlr-meta { font-size: 0.75rem; color: #94a3b8; }
      .dlr-footer { display: flex; justify-content: space-between; align-items: center; margin-top: auto; padding-top: 8px; }
      .dlr-price { font-size: 1.05rem; font-weight: 800; color: #38bdf8; }
      .dlr-buy {
        padding: 8px 14px; border: none; border-radius: 8px; font-weight: 800; font-size: 0.78rem;
        letter-spacing: 0.04em; cursor: pointer; background: linear-gradient(135deg, #0ea5e9, #22c55e);
        color: #020617;
      }
      .dlr-buy:hover { filter: brightness(1.1); }
    `;
    document.head.appendChild(style);

    const root = document.createElement('div');
    root.id = 'dealership-modal';
    root.innerHTML = `
      <div class="dlr-panel">
        <div class="dlr-header">
          <div>
            <h2 class="dlr-title">AUTO GALLERY SHOWROOM</h2>
            <div class="dlr-sub">Select a vehicle to purchase — you'll spawn right outside on South Bay Drive ready to drive.</div>
          </div>
          <button class="dlr-close" id="dlrCloseBtn" title="Close (ESC)">×</button>
        </div>
        <div class="dlr-tabs" id="dlrTabs"></div>
        <div class="dlr-grid" id="dlrGrid"></div>
      </div>
    `;
    document.body.appendChild(root);
    this.rootEl = root;
    this.gridEl = root.querySelector('#dlrGrid');

    root.querySelector('#dlrCloseBtn')?.addEventListener('click', () => this.close());
    root.addEventListener('click', (e) => {
      if (e.target === root) this.close();
    });

    const tabsEl = root.querySelector('#dlrTabs');
    if (tabsEl) {
      const categories: Array<{ id: 'all' | DealershipVehicleSpec['category']; label: string }> = [
        { id: 'all', label: 'All Vehicles' },
        { id: 'supercar', label: 'Supercars' },
        { id: 'suv', label: 'SUVs' },
        { id: 'sedan', label: 'Sedans' },
        { id: 'compact', label: 'Compacts' },
        { id: 'bike', label: 'Bikes' }
      ];
      categories.forEach((cat) => {
        const btn = document.createElement('button');
        btn.className = `dlr-tab${cat.id === 'all' ? ' active' : ''}`;
        btn.textContent = cat.label;
        btn.addEventListener('click', () => {
          this.activeCategory = cat.id;
          tabsEl.querySelectorAll('.dlr-tab').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.renderGrid();
        });
        tabsEl.appendChild(btn);
      });
    }

    this.renderGrid();
  }

  private renderGrid(): void {
    if (!this.gridEl) return;
    this.gridEl.innerHTML = '';
    const list = this.activeCategory === 'all'
      ? DEALERSHIP_CATALOG
      : DEALERSHIP_CATALOG.filter((v) => v.category === this.activeCategory);

    list.forEach((spec) => {
      const card = document.createElement('div');
      card.className = 'dlr-card';
      card.innerHTML = `
        <div class="dlr-swatch" style="background:${spec.colorHex};"></div>
        <div class="dlr-name">${spec.name}</div>
        <div class="dlr-tagline">${spec.tagline}</div>
        <div class="dlr-meta">Top Speed: <strong>${spec.topSpeedKmh} km/h</strong></div>
        <div class="dlr-meta">${spec.features}</div>
        <div class="dlr-footer">
          <div class="dlr-price">$${spec.price.toLocaleString()}</div>
          <button class="dlr-buy">BUY &amp; DRIVE</button>
        </div>
      `;
      card.querySelector('.dlr-buy')?.addEventListener('click', () => {
        this.close();
        this.onBuyVehicle?.(spec);
      });
      this.gridEl!.appendChild(card);
    });
  }

  public open(): void {
    if (!this.rootEl) return;
    this.isOpen = true;
    this.renderGrid();
    this.rootEl.classList.add('open');
  }

  public close(): void {
    if (!this.rootEl) return;
    this.isOpen = false;
    this.rootEl.classList.remove('open');
    this.onClose?.();
  }
}

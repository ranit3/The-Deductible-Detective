import * as THREE from 'three';
import type { CellManager } from './CellManager';
import { CELL_SIZE, CellState } from './WorldCell';

const STATE_COLORS: Record<CellState, number> = {
  active: 0x22c55e,   // Green
  visible: 0x38bdf8,  // Cyan
  proxy: 0xf59e0b,    // Amber
  unloaded: 0x64748b  // Slate
};

const STATE_CSS: Record<CellState, string> = {
  active: '#22c55e',
  visible: '#38bdf8',
  proxy: '#f59e0b',
  unloaded: '#94a3b8'
};

/**
 * PHASE P1: TOGGLEABLE [F3] WORLD CELL DEBUG OVERLAY
 * Draws 64 m world grid + each registered cell's footprint colour-coded by streaming state,
 * plus a compact corner readout with draw calls, geometries, textures, and cell states.
 * Zero runtime cost when toggled off.
 */
export class CellDebugOverlay {
  private readonly group: THREE.Group;
  private readonly cellBoxes = new Map<string, { line: THREE.LineLoop; mat: THREE.LineBasicMaterial }>();
  private readonly hudEl: HTMLDivElement | null;
  private readonly lookAheadMarker: THREE.Mesh;
  private lastHudRefresh = 0;
  public visible = false;

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();
    this.group.name = 'CellDebugOverlay';
    this.group.visible = false;

    // 64 m macro grid covering the city + mountain biome
    const gridHelper = new THREE.GridHelper(CELL_SIZE * 8, 8, 0x94a3b8, 0x475569);
    gridHelper.position.set(CELL_SIZE, 0.28, 0);
    const gridMats = Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material];
    for (const m of gridMats) {
      m.transparent = true;
      m.opacity = 0.45;
      m.depthWrite = false;
    }
    this.group.add(gridHelper);

    // Look-ahead focus marker (shows where fast driving pre-loads cells)
    this.lookAheadMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.35, 20),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide, depthTest: false })
    );
    this.lookAheadMarker.rotation.x = -Math.PI / 2;
    this.lookAheadMarker.position.y = 0.35;
    this.lookAheadMarker.renderOrder = 30;
    this.group.add(this.lookAheadMarker);

    scene.add(this.group);

    if (typeof document !== 'undefined') {
      const el = document.createElement('div');
      el.id = 'cellDebugOverlayHud';
      el.style.cssText =
        'position:fixed;bottom:14px;left:14px;z-index:1100;display:none;' +
        'background:rgba(15,23,42,0.88);backdrop-filter:blur(6px);color:#f8fafc;' +
        'border:2px solid rgba(148,163,184,0.45);border-radius:12px;padding:10px 12px;' +
        'font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;line-height:1.45;' +
        'min-width:255px;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,0.35);';
      document.body.appendChild(el);
      this.hudEl = el;
    } else {
      this.hudEl = null;
    }
  }

  public toggle(): boolean {
    this.visible = !this.visible;
    this.group.visible = this.visible;
    if (this.hudEl) {
      this.hudEl.style.display = this.visible ? 'block' : 'none';
    }
    this.lastHudRefresh = 0;
    return this.visible;
  }

  public update(
    nowMs: number,
    manager: CellManager,
    renderer: THREE.WebGLRenderer,
    hashStats?: { count: number; buckets: number; lastQueryHits: number },
    npcStats?: { live: number; total: number; records: number; maxAgents: number }
  ): void {
    if (!this.visible) return;

    const entries = manager.getDebugEntries();
    for (const e of entries) {
      let box = this.cellBoxes.get(e.id);
      if (!box) {
        const b = e.bounds;
        const y = 0.42;
        const pts = [
          new THREE.Vector3(b.minX, y, b.minZ),
          new THREE.Vector3(b.maxX, y, b.minZ),
          new THREE.Vector3(b.maxX, y, b.maxZ),
          new THREE.Vector3(b.minX, y, b.maxZ)
        ];
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const mat = new THREE.LineBasicMaterial({ color: STATE_COLORS[e.state], depthTest: false });
        const line = new THREE.LineLoop(geo, mat);
        line.renderOrder = 29;
        this.group.add(line);
        box = { line, mat };
        this.cellBoxes.set(e.id, box);
      } else {
        box.mat.color.setHex(STATE_COLORS[e.state]);
      }
    }

    const stats = manager.getStats();
    this.lookAheadMarker.position.set(stats.lookAheadX, 0.40, stats.lookAheadZ);

    // Refresh DOM text at ~6 Hz to avoid layout thrashing
    if (!this.hudEl || nowMs - this.lastHudRefresh < 160) return;
    this.lastHudRefresh = nowMs;

    const info = renderer.info;
    const rows = entries
      .map((e) => {
        const col = STATE_CSS[e.state];
        const distStr = Number.isFinite(e.dist) ? `${e.dist.toFixed(0)}m` : '—';
        return (
          `<div style="display:flex;justify-content:space-between;gap:10px;">` +
          `<span style="color:#e2e8f0;">${e.label}</span>` +
          `<span><span style="color:${col};font-weight:700;">${e.state.toUpperCase()}</span>` +
          ` <span style="color:#94a3b8;">${distStr}</span></span></div>`
        );
      })
      .join('');

    const colLine = hashStats
      ? ` | Col:${hashStats.lastQueryHits}/${hashStats.count}`
      : '';
    const npcLine = npcStats
      ? ` | NPC:${npcStats.live}/${npcStats.total} (Rec:${npcStats.records})`
      : '';
    const ac = manager.assets.getStats();
    this.hudEl.innerHTML =
      `<div style="font-weight:800;color:#fde047;margin-bottom:4px;">` +
      `WORLD CELLS [F3] &nbsp;•&nbsp; ${CELL_SIZE}m grid</div>` +
      `<div style="color:#cbd5e1;margin-bottom:3px;">` +
      `A:${stats.active} V:${stats.visible} P:${stats.proxy} U:${stats.unloaded} | ` +
      `Q:${stats.queuedLoads} W:${stats.warmCells} E:${stats.evictions}</div>` +
      `<div style="color:#cbd5e1;margin-bottom:3px;">` +
      `Draw:${info.render.calls} Tri:${Math.round(info.render.triangles / 1000)}k${colLine}</div>` +
      `<div style="color:#94a3b8;margin-bottom:6px;border-bottom:1px solid #334155;padding-bottom:4px;">` +
      `Mem G:${info.memory.geometries} T:${info.memory.textures} | AC:${ac.materials}m/${ac.textures}t${npcLine}</div>` +
      rows;
  }

  public dispose(): void {
    for (const box of this.cellBoxes.values()) {
      box.line.geometry.dispose();
      box.mat.dispose();
    }
    this.cellBoxes.clear();
    this.hudEl?.remove();
    this.group.parent?.remove(this.group);
  }
}

import * as THREE from 'three';

/**
 * Drop-in stand-in for THREE.PointLight used by interiors, camp fire, etc.
 * It is NOT a real GPU light: a fixed-size LightPool borrows a handful of real
 * PointLights and moves them onto the nearest active virtual lights.
 *
 * Why: toggling `PointLight.visible` changes the scene light count, which forces
 * three.js to recompile EVERY lit material's shader the moment the player crosses an
 * interior streaming boundary (a multi-hundred-ms hitch). A constant real-light count
 * removes those hitches entirely and also cuts per-pixel lighting cost.
 */
export class VirtualPointLight extends THREE.Object3D {
  public readonly isVirtualPointLight = true;
  public color: THREE.Color;
  public intensity: number;
  public distance: number;
  public decay: number;

  public static readonly registry: VirtualPointLight[] = [];

  constructor(color: THREE.ColorRepresentation = 0xffffff, intensity: number = 1, distance: number = 0, decay: number = 2) {
    super();
    this.color = new THREE.Color(color);
    this.intensity = intensity;
    this.distance = distance;
    this.decay = decay;
    VirtualPointLight.registry.push(this);
  }
}

const _wp = new THREE.Vector3();

export class LightPool {
  private readonly slots: THREE.PointLight[] = [];
  private readonly assigned: Array<VirtualPointLight | null> = [];
  private timer = 0;
  private readonly interval = 0.1; // re-evaluate 10x/second
  private readonly candidates: Array<{ light: VirtualPointLight; score: number }> = [];

  constructor(scene: THREE.Scene, size: number = 4) {
    for (let i = 0; i < size; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 2);
      l.visible = true; // ALWAYS visible => constant light count => no shader recompiles
      l.castShadow = false;
      scene.add(l);
      this.slots.push(l);
      this.assigned.push(null);
    }
  }

  public update(delta: number, focus: THREE.Vector3): void {
    this.timer -= delta;
    const reg = VirtualPointLight.registry;

    // Cheap per-frame sync for already assigned lights (flicker, intensity changes)
    for (let i = 0; i < this.slots.length; i++) {
      const v = this.assigned[i];
      if (!v) continue;
      this.applyTo(this.slots[i], v);
    }
    if (this.timer > 0) return;
    this.timer = this.interval;

    this.candidates.length = 0;
    for (let i = 0; i < reg.length; i++) {
      const v = reg[i];
      if (!v.visible || v.intensity <= 0.001) continue;
      v.getWorldPosition(_wp);
      const d = _wp.distanceTo(focus);
      const reach = (v.distance > 0 ? v.distance : 12) + 6;
      if (d > reach) continue;
      this.candidates.push({ light: v, score: d });
    }
    this.candidates.sort((a, b) => a.score - b.score);
    const winners = this.candidates.slice(0, this.slots.length);

    // Keep sticky slots for winners that already own one (prevents popping)
    const used = new Array(this.slots.length).fill(false);
    const placed = new Set<VirtualPointLight>();
    for (let s = 0; s < this.slots.length; s++) {
      const cur = this.assigned[s];
      if (cur && winners.some((w) => w.light === cur)) {
        used[s] = true;
        placed.add(cur);
      }
    }
    for (const w of winners) {
      if (placed.has(w.light)) continue;
      const s = used.indexOf(false);
      if (s < 0) break;
      used[s] = true;
      this.assigned[s] = w.light;
      placed.add(w.light);
    }
    for (let s = 0; s < this.slots.length; s++) {
      if (!used[s]) {
        this.assigned[s] = null;
        this.slots[s].intensity = 0;
      } else {
        this.applyTo(this.slots[s], this.assigned[s]!);
      }
    }
  }

  private applyTo(slot: THREE.PointLight, v: VirtualPointLight): void {
    v.getWorldPosition(_wp);
    slot.position.copy(_wp);
    slot.color.copy(v.color);
    slot.distance = v.distance;
    slot.decay = v.decay;
    slot.intensity = v.visible ? v.intensity : 0;
  }
}

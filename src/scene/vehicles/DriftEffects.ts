import * as THREE from 'three';
import { DrivableCar } from '../DrivableCar';

interface SmokeParticle {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
  color: THREE.Color;
}

const MAX_SKID_MARKS = 520;
const MAX_SMOKE_PUFFS = 150;

/**
 * Shared GPU-instanced drift visual effects pool (2 draw calls total for all vehicles):
 *  - Persistent fading asphalt/gravel tire skid marks
 *  - Billowing white tire smoke (asphalt) & warm dusty plumes (offroad gravel)
 * Safely no-ops texture generation in headless Node test environments.
 */
export class DriftEffects {
  private skidMesh: THREE.InstancedMesh;
  private skidCursor = 0;
  private skidCount = 0;
  private smokeMesh: THREE.InstancedMesh;
  private smokeCursor = 0;
  private smokePool: SmokeParticle[] = [];
  private smokeSpawnAccum = new WeakMap<DrivableCar, number>();
  private lastRearPos = new WeakMap<DrivableCar, { lx: number; lz: number; rx: number; rz: number; valid: boolean }>();

  private readonly _mat = new THREE.Matrix4();
  private readonly _pos = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _scale = new THREE.Vector3();
  private readonly _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _color = new THREE.Color();
  private readonly _asphaltSmoke = new THREE.Color(0xdbe2ea);
  private readonly _gravelDust = new THREE.Color(0xc2a882);
  private readonly _skidAsphalt = new THREE.Color(0x111827);
  private readonly _skidGravel = new THREE.Color(0x4b3d2d);
  private readonly _hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(scene: THREE.Scene) {
    // 1. Pooled Tire Skid Marks (single InstancedMesh)
    const skidGeo = new THREE.PlaneGeometry(1, 1);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    const skidTex = this.createSkidTexture();
    if (skidTex) skidMat.map = skidTex;

    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, MAX_SKID_MARKS);
    this.skidMesh.name = 'driftSkidMarksPool';
    this.skidMesh.frustumCulled = false;
    this.skidMesh.renderOrder = 1;
    for (let i = 0; i < MAX_SKID_MARKS; i++) {
      this.skidMesh.setMatrixAt(i, this._hiddenMatrix);
      this.skidMesh.setColorAt(i, this._skidAsphalt);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    if (this.skidMesh.instanceColor) this.skidMesh.instanceColor.needsUpdate = true;
    scene.add(this.skidMesh);

    // 2. Pooled Tire Smoke / Gravel Dust Puffs (single InstancedMesh)
    const smokeGeo = new THREE.IcosahedronGeometry(0.32, 1);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_SMOKE_PUFFS);
    this.smokeMesh.name = 'driftSmokePool';
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.castShadow = false;
    this.smokeMesh.receiveShadow = false;
    for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
      this.smokeMesh.setMatrixAt(i, this._hiddenMatrix);
      this.smokeMesh.setColorAt(i, this._asphaltSmoke);
      this.smokePool.push({
        active: false,
        age: 0,
        life: 0.7,
        x: 0, y: -20, z: 0,
        vx: 0, vy: 0, vz: 0,
        startScale: 0.4,
        endScale: 1.8,
        color: this._asphaltSmoke.clone()
      });
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    scene.add(this.smokeMesh);
  }

  private createSkidTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, 64, 16);
    const grad = ctx.createLinearGradient(0, 0, 64, 0);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.32, 'rgba(255,255,255,0.65)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    grad.addColorStop(0.68, 'rgba(255,255,255,0.65)');
    grad.addColorStop(0.82, 'rgba(255,255,255,0.92)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 16);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  private addSkidSegment(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    y: number,
    width: number,
    isOffroad: boolean
  ): boolean {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.08 || len > 3.0) return false;

    const midX = 0.5 * (x0 + x1);
    const midZ = 0.5 * (z0 + z1);
    const yaw = Math.atan2(dx, dz);

    this._pos.set(midX, y + 0.018, midZ);
    this._euler.set(0, yaw, 0, 'YXZ');
    this._quat.setFromEuler(this._euler);
    this._scale.set(width, 1, len * 1.14);
    this._mat.compose(this._pos, this._quat, this._scale);

    const idx = this.skidCursor;
    this.skidCursor = (this.skidCursor + 1) % MAX_SKID_MARKS;
    if (this.skidCount < MAX_SKID_MARKS) this.skidCount++;

    this.skidMesh.setMatrixAt(idx, this._mat);
    this._color.copy(isOffroad ? this._skidGravel : this._skidAsphalt);
    this.skidMesh.setColorAt(idx, this._color);
    return true;
  }

  private spawnSmoke(
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    intensity: number,
    isOffroad: boolean
  ) {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE_PUFFS;
    p.active = true;
    p.age = 0;
    p.life = (isOffroad ? 0.55 : 0.72) + Math.random() * 0.35;
    p.x = x + (Math.random() - 0.5) * 0.16;
    p.y = y + 0.14;
    p.z = z + (Math.random() - 0.5) * 0.16;
    p.vx = vx * 0.12 + (Math.random() - 0.5) * 0.9;
    p.vy = 0.55 + intensity * 0.95 + Math.random() * 0.45;
    p.vz = vz * 0.12 + (Math.random() - 0.5) * 0.9;
    p.startScale = 0.45 + intensity * 0.35;
    p.endScale = 1.65 + intensity * 1.85;
    p.color.copy(isOffroad ? this._gravelDust : this._asphaltSmoke);
  }

  public clear() {
    for (let i = 0; i < MAX_SKID_MARKS; i++) {
      this.skidMesh.setMatrixAt(i, this._hiddenMatrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    this.skidCursor = 0;
    this.skidCount = 0;
    for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
      this.smokePool[i].active = false;
      this.smokeMesh.setMatrixAt(i, this._hiddenMatrix);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
  }

  public update(delta: number, cars: DrivableCar[]) {
    const dt = Math.min(delta, 0.05);
    let skidDirty = false;
    let smokeDirty = false;

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const shouldMark = (car.driftIntensity > 0.22 || car.brakingHard) && !car.isRolledOver && Math.abs(car.speed) > 4.5;
      const prev = this.lastRearPos.get(car);

      if (!shouldMark) {
        if (prev) prev.valid = false;
        this.smokeSpawnAccum.set(car, 0);
        continue;
      }

      const isMoto = car.isTwoWheeler();
      const isOffroad = car.onGroundSurface === 'offroad';
      const c = Math.cos(car.heading);
      const s = Math.sin(car.heading);
      const halfWB = car.wheelBase * 0.5;
      const tw = isMoto ? 0 : car.trackHalfWidth;

      // Rear wheel contact points in world space
      const rlX = car.position.x - tw * c - halfWB * s;
      const rlZ = car.position.z + tw * s - halfWB * c;
      const rrX = car.position.x + tw * c - halfWB * s;
      const rrZ = car.position.z - tw * s - halfWB * c;

      const markWidth = isMoto ? 0.14 : (car.bodyType === 'suv' || car.bodyType === 'endeavour' ? 0.25 : 0.21);
      if (prev && prev.valid) {
        if (this.addSkidSegment(prev.lx, prev.lz, rlX, rlZ, car.position.y, markWidth, isOffroad)) {
          skidDirty = true;
        }
        if (!isMoto && this.addSkidSegment(prev.rx, prev.rz, rrX, rrZ, car.position.y, markWidth, isOffroad)) {
          skidDirty = true;
        }
      }

      if (prev) {
        prev.lx = rlX;
        prev.lz = rlZ;
        prev.rx = rrX;
        prev.rz = rrZ;
        prev.valid = true;
      } else {
        this.lastRearPos.set(car, { lx: rlX, lz: rlZ, rx: rrX, rz: rrZ, valid: true });
      }

      // Billowing smoke/dust rate scales cleanly with drift intensity
      const intensity = Math.max(car.driftIntensity, car.brakingHard ? 0.55 : 0);
      const accum = (this.smokeSpawnAccum.get(car) || 0) + dt * (10 + intensity * 26);
      if (accum >= 1.0) {
        const spawns = Math.min(3, Math.floor(accum));
        this.smokeSpawnAccum.set(car, accum - spawns);
        const worldVx = s * car.speed + c * car.lateralSpeed;
        const worldVz = c * car.speed - s * car.lateralSpeed;
        for (let k = 0; k < spawns; k++) {
          this.spawnSmoke(rlX, car.position.y, rlZ, worldVx, worldVz, intensity, isOffroad);
          if (!isMoto) {
            this.spawnSmoke(rrX, car.position.y, rrZ, worldVx, worldVz, intensity, isOffroad);
          }
        }
      } else {
        this.smokeSpawnAccum.set(car, accum);
      }
    }

    // Animate active smoke particles (rise, drift, expand, then recycle)
    for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      smokeDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.smokeMesh.setMatrixAt(i, this._hiddenMatrix);
        continue;
      }
      const u = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= Math.max(0, 1 - 1.8 * dt);
      p.vz *= Math.max(0, 1 - 1.8 * dt);
      p.vy *= Math.max(0, 1 - 0.8 * dt);

      const scale = p.startScale + (p.endScale - p.startScale) * Math.pow(u, 0.72);
      const fadeShrink = u > 0.65 ? 1 - ((u - 0.65) / 0.35) * 0.75 : 1;
      const finalScale = scale * fadeShrink;

      this._pos.set(p.x, p.y, p.z);
      this._euler.set(p.age * 1.4 + i, p.age * 0.9, 0);
      this._quat.setFromEuler(this._euler);
      this._scale.set(finalScale, finalScale * 0.72, finalScale);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.smokeMesh.setMatrixAt(i, this._mat);
      this.smokeMesh.setColorAt(i, p.color);
    }

    if (skidDirty) {
      this.skidMesh.instanceMatrix.needsUpdate = true;
      if (this.skidMesh.instanceColor) this.skidMesh.instanceColor.needsUpdate = true;
    }
    if (smokeDirty) {
      this.smokeMesh.instanceMatrix.needsUpdate = true;
      if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    }
  }
}

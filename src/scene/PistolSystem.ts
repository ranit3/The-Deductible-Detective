import * as THREE from 'three';
import { DrivableCar } from './DrivableCar';
import { WalkingNPC, WalkingNPCManager } from './WalkingNPCs';
import type { BreakableFenceManager } from './BreakableFence';

interface ActiveTracer {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface ActiveParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  floorY: number;
}

interface BloodDecal {
  mesh: THREE.Mesh;
  life: number;
}

export interface ShotResult {
  fired: boolean;
  hitKind: 'none' | 'npc' | 'vehicle' | 'world';
  npcHit?: WalkingNPC;
  npcKilled?: boolean;
  vehicleHit?: DrivableCar;
  hitPoint?: THREE.Vector3;
}

/**
 * LAYER 2: PISTOL BALLISTICS, MUZZLE FLASH, TRACERS, BLOOD & IMPACT PHYSICS
 */
export class PistolSystem {
  private scene: THREE.Scene;
  private raycaster: THREE.Raycaster = new THREE.Raycaster();
  private tracers: ActiveTracer[] = [];
  private particles: ActiveParticle[] = [];
  private bloodDecals: BloodDecal[] = [];

  private muzzleFlashGroup: THREE.Group;
  private muzzleLight: THREE.PointLight;
  private muzzleFlashTimer: number = 0;

  public readonly magSize: number = 12;
  public ammo: number = 12;
  public isReloading: boolean = false;
  private reloadTimer: number = 0;
  private cooldownTimer: number = 0;

  private readonly _ndcCenter = new THREE.Vector2(0, 0);
  private readonly _hitNormal = new THREE.Vector3(0, 1, 0);
  private readonly _tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 6);
  private readonly _sparkGeo = new THREE.BoxGeometry(0.04, 0.04, 0.04);
  private readonly _bloodGeo = new THREE.SphereGeometry(0.036, 6, 6);
  private readonly _dustGeo = new THREE.SphereGeometry(0.065, 6, 6);
  private readonly _decalGeo = new THREE.CircleGeometry(0.32, 12);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.raycaster.far = 120;

    this.muzzleFlashGroup = new THREE.Group();
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xFEF08A,
      transparent: true,
      opacity: 0.92,
      depthWrite: false
    });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 6), flashMat);
    cone.rotation.x = Math.PI / 2;
    this.muzzleFlashGroup.add(cone);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xFFFFFF })
    );
    this.muzzleFlashGroup.add(core);
    this.muzzleFlashGroup.visible = false;
    this.scene.add(this.muzzleFlashGroup);

    this.muzzleLight = new THREE.PointLight(0xFBBF24, 0, 7.5);
    this.scene.add(this.muzzleLight);
  }

  public canFire(): boolean {
    return !this.isReloading && this.cooldownTimer <= 0 && this.ammo > 0;
  }

  public startReload(): boolean {
    if (this.isReloading || this.ammo >= this.magSize) return false;
    this.isReloading = true;
    this.reloadTimer = 1.1;
    return true;
  }

  public fire(
    camera: THREE.Camera,
    muzzleWorldPos: THREE.Vector3,
    walkingNPCs: WalkingNPCManager,
    cars: DrivableCar[],
    groundHeightFn: (x: number, z: number, y?: number) => number,
    fences?: BreakableFenceManager
  ): ShotResult {
    if (!this.canFire()) {
      return { fired: false, hitKind: 'none' };
    }

    this.ammo--;
    this.cooldownTimer = 0.20;
    if (this.ammo <= 0) {
      this.startReload();
    }

    // Muzzle flash at barrel tip (oriented along actual shot trajectory below)
    this.muzzleFlashGroup.position.copy(muzzleWorldPos);
    this.muzzleFlashGroup.visible = true;
    this.muzzleLight.position.copy(muzzleWorldPos);
    this.muzzleLight.intensity = 4.5;
    this.muzzleFlashTimer = 0.055;

    // Ballistic raycast through screen center
    this.raycaster.setFromCamera(this._ndcCenter, camera);

    const hits = this.raycaster.intersectObjects(this.scene.children, true);
    let endPoint: THREE.Vector3;
    let result: ShotResult = { fired: true, hitKind: 'none' };

    const validHit = hits.find(h => !this.shouldIgnoreHit(h.object));
    if (validHit) {
      const hit = validHit;
      endPoint = hit.point.clone();
      const normal = hit.face
        ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
        : new THREE.Vector3(0, 1, 0);

      // 1. Check if a Walking NPC was hit
      const npcId = this.findNpcId(hit.object);
      if (npcId) {
        const npc = walkingNPCs.getNpcById(npcId);
        if (npc && !npc.isDowned) {
          const dmgRes = npc.applyShotDamage(34);
          this.spawnBloodBurst(endPoint, normal);
          const floorY = groundHeightFn(npc.position.x, npc.position.z, npc.position.y);
          this.spawnBloodDecal(endPoint.x, floorY + 0.015, endPoint.z);
          result = {
            fired: true,
            hitKind: 'npc',
            npcHit: npc,
            npcKilled: dmgRes.killed,
            hitPoint: endPoint
          };
        } else if (npc && npc.isDowned) {
          npc.applyDownedImpulse(this.raycaster.ray.direction.x, this.raycaster.ray.direction.z, 2.2, false);
          this.spawnBloodBurst(endPoint, normal);
          result = {
            fired: true,
            hitKind: 'npc',
            npcHit: npc,
            npcKilled: false,
            hitPoint: endPoint
          };
        }
      } else {
        // 2. Check if a DrivableCar was hit
        const car = this.findCar(hit.object, cars);
        if (car) {
          this.applyVehicleShotImpact(car, endPoint, this.raycaster.ray.direction);
          this.spawnSparks(endPoint, normal, 10);
          result = {
            fired: true,
            hitKind: 'vehicle',
            vehicleHit: car,
            hitPoint: endPoint
          };
        } else {
          // 2b. Check if a fragile wooden fence was hit
          const fenceId = this.findFenceId(hit.object);
          if (fenceId && fences) {
            fences.applyBulletHit(fenceId, endPoint, this.raycaster.ray.direction);
            this.spawnDustPuff(endPoint, normal, 7);
            result = {
              fired: true,
              hitKind: 'world',
              hitPoint: endPoint
            };
          } else {
            // 3. Environment / Building / Ground hit
            this.spawnSparks(endPoint, normal, 5);
            this.spawnDustPuff(endPoint, normal, 4);
            result = {
              fired: true,
              hitKind: 'world',
              hitPoint: endPoint
            };
          }
        }
      }
    } else {
      endPoint = this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, 90);
    }

    this.muzzleFlashGroup.lookAt(endPoint);
    this.spawnTracer(muzzleWorldPos, endPoint);
    return result;
  }

  private shouldIgnoreHit(obj: THREE.Object3D | null): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur === this.muzzleFlashGroup || cur.userData?.ignoreBullet) return true;
      cur = cur.parent;
    }
    return false;
  }

  private findFenceId(obj: THREE.Object3D | null): string | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.userData && cur.userData.breakableFenceId) {
        return cur.userData.breakableFenceId as string;
      }
      cur = cur.parent;
    }
    return null;
  }

  private findNpcId(obj: THREE.Object3D | null): string | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.userData && cur.userData.walkingNpcId) {
        return cur.userData.walkingNpcId as string;
      }
      cur = cur.parent;
    }
    return null;
  }

  private findCar(obj: THREE.Object3D | null, cars: DrivableCar[]): DrivableCar | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      for (let i = 0; i < cars.length; i++) {
        if (cars[i].group === cur) return cars[i];
      }
      cur = cur.parent;
    }
    return null;
  }

  private applyVehicleShotImpact(car: DrivableCar, hitPoint: THREE.Vector3, rayDir: THREE.Vector3) {
    // Rock the car's suspension & apply body damage
    const localHit = hitPoint.clone().sub(car.position);
    localHit.applyAxisAngle(new THREE.Vector3(0, 1, 0), -car.heading);

    car.damage = Math.min(100, car.damage + 6);
    const dirDot = rayDir.x * Math.cos(car.heading) - rayDir.z * Math.sin(car.heading);
    if ('suspRollVel' in car && typeof (car as any).suspRollVel === 'number') {
      (car as any).suspRollVel += (dirDot >= 0 ? 1 : -1) * 0.45;
      (car as any).suspPitchVel += (localHit.z >= 0 ? -1 : 1) * 0.35;
    }

    // Crack glass if hit near cabin height
    if (localHit.y > 0.95) {
      if (localHit.z > 0.4) car.damageGlassZone('front', 5.0);
      else if (localHit.z < -0.5) car.damageGlassZone('rear', 5.0);
      else if (localHit.x < 0) car.damageGlassZone('left', 5.0);
      else car.damageGlassZone('right', 5.0);
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3) {
    const dist = start.distanceTo(end);
    if (dist < 0.15) return;
    const mat = new THREE.MeshBasicMaterial({
      color: 0xFEF08A,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this._tracerGeo, mat);
    mesh.scale.set(1, dist, 1);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      end.clone().sub(start).normalize()
    );
    this.scene.add(mesh);
    this.tracers.push({ mesh, life: 0.085, maxLife: 0.085 });
  }

  private spawnBloodBurst(point: THREE.Vector3, normal: THREE.Vector3) {
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0x991B1B : 0xDC2626,
        roughness: 0.35
      });
      const mesh = new THREE.Mesh(this._bloodGeo, mat);
      mesh.position.copy(point);
      const scale = 0.6 + Math.random() * 0.9;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        vx: normal.x * 1.8 + (Math.random() - 0.5) * 3.6,
        vy: 1.2 + Math.random() * 2.4,
        vz: normal.z * 1.8 + (Math.random() - 0.5) * 3.6,
        life: 0.55 + Math.random() * 0.25,
        maxLife: 0.8,
        gravity: -15.0,
        floorY: 0.11
      });
    }
  }

  private spawnBloodDecal(x: number, y: number, z: number) {
    if (this.bloodDecals.length >= 24) {
      const oldest = this.bloodDecals.shift();
      if (oldest) {
        this.scene.remove(oldest.mesh);
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }
    const mat = new THREE.MeshBasicMaterial({
      color: 0x7F1D1D,
      transparent: true,
      opacity: 0.85,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this._decalGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.6 + Math.random() * 0.7);
    this.scene.add(mesh);
    this.bloodDecals.push({ mesh, life: 25.0 });
  }

  private spawnSparks(point: THREE.Vector3, normal: THREE.Vector3, count: number) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xFBBF24 : 0xF97316,
        transparent: true,
        opacity: 1
      });
      const mesh = new THREE.Mesh(this._sparkGeo, mat);
      mesh.position.copy(point);
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        vx: normal.x * 2.5 + (Math.random() - 0.5) * 4.5,
        vy: normal.y * 2.2 + 1.0 + Math.random() * 2.5,
        vz: normal.z * 2.5 + (Math.random() - 0.5) * 4.5,
        life: 0.25 + Math.random() * 0.15,
        maxLife: 0.4,
        gravity: -14.0,
        floorY: 0.05
      });
    }
  }

  private spawnDustPuff(point: THREE.Vector3, normal: THREE.Vector3, count: number) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xCBD5E1,
        transparent: true,
        opacity: 0.65,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this._dustGeo, mat);
      mesh.position.copy(point);
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        vx: normal.x * 0.9 + (Math.random() - 0.5) * 1.4,
        vy: 0.6 + Math.random() * 1.0,
        vz: normal.z * 0.9 + (Math.random() - 0.5) * 1.4,
        life: 0.35 + Math.random() * 0.15,
        maxLife: 0.5,
        gravity: -1.5,
        floorY: 0.05
      });
    }
  }

  public update(dt: number, onReloadComplete?: () => void) {
    if (this.cooldownTimer > 0) {
      this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);
    }

    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this.ammo = this.magSize;
        if (onReloadComplete) onReloadComplete();
      }
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlashGroup.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        (t.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = t.life / t.maxLife;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(p.floorY, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const mat = p.mesh.material as THREE.Material & { opacity?: number };
      if ('opacity' in mat && mat.transparent) {
        mat.opacity = Math.max(0, p.life / p.maxLife);
      }
    }

    for (let i = this.bloodDecals.length - 1; i >= 0; i--) {
      const d = this.bloodDecals[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        (d.mesh.material as THREE.Material).dispose();
        this.bloodDecals.splice(i, 1);
      } else if (d.life < 4.0) {
        (d.mesh.material as THREE.MeshBasicMaterial).opacity = (d.life / 4.0) * 0.85;
      }
    }
  }
}

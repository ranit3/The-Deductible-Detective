import * as THREE from 'three';
import { BoundingBox2D } from './PlayerCharacter';
import { DrivableCar } from './DrivableCar';

interface DebrisPiece {
  mesh: THREE.Mesh;
  velX: number;
  velY: number;
  velZ: number;
  rotVelX: number;
  rotVelY: number;
  rotVelZ: number;
  floorY: number;
  bounced: boolean;
  restTimer: number;
  life: number;
  maxLife: number;
  fadeOut: boolean;
}

export interface BreakableFenceSection {
  id: string;
  group: THREE.Group;
  collider: BoundingBox2D;
  center: THREE.Vector3;
  halfX: number;
  halfZ: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  woodColor: number;
  breakSpeedMps: number;
  shakeTimer: number;
  basePos: THREE.Vector3;
  baseRotZ: number;
}

/**
 * LAYER 2: FRAGILE DESTRUCTIBLE WOODEN FENCES
 * Shatters into tumbling wooden planks, pickets, and flying splinters when:
 *  - Struck by bullets (chip damage + local picket break on 1st shot, full collapse on 2nd)
 *  - Crashed into by any moving vehicle (~8 km/h+ fragile wood threshold)
 * Disables section collision immediately on break so players and cars pass straight through.
 */
export class BreakableFenceManager {
  private readonly scene: THREE.Scene;
  public readonly sections: BreakableFenceSection[] = [];
  public onFenceBroken: ((fenceId: string, dirX: number, dirZ: number) => void) | null = null;
  private readonly debris: DebrisPiece[] = [];
  private readonly chipGeo = new THREE.BoxGeometry(0.11, 0.025, 0.028);
  private idCounter = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /**
   * Registers a fence Group as fragile destructible wood and tags all child meshes for bullet raycasts.
   */
  public registerFence(opts: {
    group: THREE.Group;
    collider: BoundingBox2D;
    woodColor?: number;
    maxHp?: number;
    breakSpeedMps?: number;
  }): BreakableFenceSection {
    const id = `fence_${this.idCounter++}`;
    const c = opts.collider;
    const cx = 0.5 * (c.minX + c.maxX);
    const cz = 0.5 * (c.minZ + c.maxZ);
    const halfX = Math.max(0.2, 0.5 * (c.maxX - c.minX));
    const halfZ = Math.max(0.2, 0.5 * (c.maxZ - c.minZ));

    const section: BreakableFenceSection = {
      id,
      group: opts.group,
      collider: opts.collider,
      center: new THREE.Vector3(cx, opts.group.position.y + 0.45, cz),
      halfX,
      halfZ,
      hp: opts.maxHp ?? 2,
      maxHp: opts.maxHp ?? 2,
      broken: false,
      woodColor: opts.woodColor ?? 0xf1ece3,
      breakSpeedMps: opts.breakSpeedMps ?? 2.2, // ~8 km/h fragile wood crash threshold
      shakeTimer: 0,
      basePos: opts.group.position.clone(),
      baseRotZ: opts.group.rotation.z
    };

    opts.group.userData.breakableFenceId = id;
    opts.group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.userData.breakableFenceId = id;
      }
    });

    this.sections.push(section);
    return section;
  }

  /**
   * Handles a bullet impact on a fence section.
   * Shot 1 chips splinters and blasts off nearest wooden slats; Shot 2 shatters the entire fence section!
   */
  public applyBulletHit(
    fenceId: string,
    hitPoint: THREE.Vector3,
    rayDir: THREE.Vector3
  ): { shattered: boolean; woodColor: number } | null {
    const sec = this.sections.find((s) => s.id === fenceId);
    if (!sec || sec.broken) return null;

    sec.hp -= 1;
    this.spawnSplinters(hitPoint, rayDir, sec.woodColor, sec.hp <= 0 ? 16 : 9, 4.8);

    if (sec.hp > 0) {
      // Visually shake panel & knock loose the closest picket slat(s) right at the bullet point
      sec.shakeTimer = 0.22;
      this.ejectNearestSlats(sec, hitPoint, rayDir, 2, 4.2);
      return { shattered: false, woodColor: sec.woodColor };
    }

    this.shatterSection(sec, rayDir.x, rayDir.z, 5.2, hitPoint);
    return { shattered: true, woodColor: sec.woodColor };
  }

  /**
   * Checks moving vehicle impacts & updates tumbling plank/splinter debris physics.
   */
  public update(delta: number, cars: DrivableCar[]): void {
    const dt = Math.min(0.05, Math.max(0.001, delta));

    // 1. Check fence sections against moving vehicles & decay hit-shake wobble
    for (let i = 0; i < this.sections.length; i++) {
      const sec = this.sections[i];
      if (sec.broken) continue;

      if (sec.shakeTimer > 0) {
        sec.shakeTimer = Math.max(0, sec.shakeTimer - dt);
        const amp = (sec.shakeTimer / 0.22) * 0.08;
        sec.group.rotation.z = sec.baseRotZ + Math.sin(sec.shakeTimer * 48) * amp;
        sec.group.position.x = sec.basePos.x + Math.sin(sec.shakeTimer * 56) * amp * 0.25;
        if (sec.shakeTimer === 0) {
          sec.group.rotation.z = sec.baseRotZ;
          sec.group.position.copy(sec.basePos);
        }
      }

      for (let c = 0; c < cars.length; c++) {
        const car = cars[c];
        const vx = Math.sin(car.heading) * car.speed + car.impactVelX;
        const vz = Math.cos(car.heading) * car.speed + car.impactVelZ;
        const totSpd = Math.hypot(vx, vz);
        if (totSpd < sec.breakSpeedMps) continue;

        const reach = Math.max(car.halfWidth, car.halfLength) + Math.max(sec.halfX, sec.halfZ) + 0.15;
        const dx = sec.center.x - car.position.x;
        const dz = sec.center.z - car.position.z;
        if (dx * dx + dz * dz > reach * reach) continue;

        // OBB check against fence footprint
        const fwdX = Math.sin(car.heading);
        const fwdZ = Math.cos(car.heading);
        const rightX = Math.cos(car.heading);
        const rightZ = -Math.sin(car.heading);
        const lx = dx * rightX + dz * rightZ;
        const lz = dx * fwdX + dz * fwdZ;
        const padX = car.halfWidth + Math.min(sec.halfX, sec.halfZ) + 0.12;
        const padZ = car.halfLength + Math.min(sec.halfX, sec.halfZ) + 0.12;
        if (Math.abs(lx) > padX && Math.abs(lz) > padZ) continue;
        // Also ensure car overlaps fence AABB along world axes
        if (
          car.position.x + car.halfLength < sec.collider.minX ||
          car.position.x - car.halfLength > sec.collider.maxX ||
          car.position.z + car.halfLength < sec.collider.minZ ||
          car.position.z - car.halfLength > sec.collider.maxZ
        ) {
          continue;
        }

        const inv = 1 / (totSpd || 1);
        const nx = vx * inv;
        const nz = vz * inv;
        this.shatterSection(sec, nx, nz, Math.min(11.5, Math.max(4.5, totSpd * 0.85)), car.position);

        // Soft wood gives way easily with minor slowdown & light cosmetic bump
        if (Math.abs(car.speed) > 0.2) car.speed *= 0.92;
        car.applyImpactDamage(0.9, sec.center.x, sec.center.z, 0.45);
        break;
      }
    }

    // 2. Simulate tumbling wooden planks & splinters
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const p = this.debris[i];
      p.life += dt;

      const onFloor = p.mesh.position.y <= p.floorY + 0.01 && Math.abs(p.velY) < 0.05;
      if (!onFloor || Math.hypot(p.velX, p.velZ) > 0.08) {
        p.mesh.position.x += p.velX * dt;
        p.mesh.position.z += p.velZ * dt;
        p.velY -= 14.5 * dt;
        p.mesh.position.y += p.velY * dt;

        p.mesh.rotation.x += p.rotVelX * dt;
        p.mesh.rotation.y += p.rotVelY * dt;
        p.mesh.rotation.z += p.rotVelZ * dt;

        if (p.mesh.position.y <= p.floorY) {
          p.mesh.position.y = p.floorY;
          if (!p.bounced && p.velY < -1.2) {
            p.bounced = true;
            p.velY = -p.velY * 0.28;
            p.velX *= 0.58;
            p.velZ *= 0.58;
            p.rotVelX *= 0.5;
            p.rotVelY *= 0.5;
            p.rotVelZ *= 0.5;
          } else {
            p.velY = 0;
            const drag = Math.exp(-6.2 * dt);
            p.velX *= drag;
            p.velZ *= drag;
            p.rotVelX *= drag;
            p.rotVelY *= drag;
            p.rotVelZ *= drag;
          }
        }
      } else {
        p.restTimer += dt;
      }

      if (p.life >= p.maxLife || p.restTimer >= (p.fadeOut ? 8.5 : 1.5)) {
        const shrink = p.fadeOut ? Math.max(0, 1 - (p.restTimer - 8.5) / 1.2) : Math.max(0, 1 - p.life / p.maxLife);
        if (shrink <= 0.02 || p.life >= p.maxLife + 1.2) {
          this.scene.remove(p.mesh);
          this.debris.splice(i, 1);
        } else if (p.fadeOut) {
          p.mesh.scale.setScalar(shrink);
        }
      }
    }
  }

  private shatterSection(
    sec: BreakableFenceSection,
    dirX: number,
    dirZ: number,
    force: number,
    origin: THREE.Vector3,
    emitCallback: boolean = true
  ): void {
    sec.broken = true;
    sec.collider.minY = -999;
    sec.collider.maxY = -998;
    if (emitCallback && this.onFenceBroken) {
      this.onFenceBroken(sec.id, dirX, dirZ);
    }

    const meshes: THREE.Mesh[] = [];
    sec.group.updateWorldMatrix(true, true);
    sec.group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && child.visible) {
        meshes.push(child as THREE.Mesh);
      }
    });

    const wPos = new THREE.Vector3();
    const wQuat = new THREE.Quaternion();
    const wScale = new THREE.Vector3();

    for (const m of meshes) {
      m.matrixWorld.decompose(wPos, wQuat, wScale);
      const piece = new THREE.Mesh(m.geometry, m.material);
      piece.position.copy(wPos);
      piece.quaternion.copy(wQuat);
      piece.scale.copy(wScale);
      piece.castShadow = false;
      piece.userData.ignoreBullet = true;
      this.scene.add(piece);

      const spread = (Math.random() - 0.5) * 2.8;
      const pushX = dirX * force * (0.65 + Math.random() * 0.55) + (-dirZ * spread);
      const pushZ = dirZ * force * (0.65 + Math.random() * 0.55) + (dirX * spread);

      this.debris.push({
        mesh: piece,
        velX: pushX + (wPos.x - origin.x) * 0.6,
        velY: 1.6 + Math.random() * 3.1,
        velZ: pushZ + (wPos.z - origin.z) * 0.6,
        rotVelX: (Math.random() - 0.5) * 11,
        rotVelY: (Math.random() - 0.5) * 9,
        rotVelZ: (Math.random() - 0.5) * 11,
        floorY: 0.04,
        bounced: false,
        restTimer: 0,
        life: 0,
        maxLife: 11.0,
        fadeOut: true
      });
    }

    // Burst of flying wood splinters at fence center
    const impactDir = new THREE.Vector3(dirX, 0.25, dirZ).normalize();
    this.spawnSplinters(sec.center, impactDir, sec.woodColor, 18, Math.max(4.0, force * 0.85));

    // Hide intact fence group completely
    sec.group.visible = false;
  }

  public getBrokenFenceIds(): string[] {
    return this.sections.filter((s) => s.broken).map((s) => s.id);
  }

  /**
   * Mirrors a remote player's fence shatter without triggering duplicate callbacks.
   */
  public breakById(fenceId: string, dirX: number = 0, dirZ: number = 1): boolean {
    const sec = this.sections.find((s) => s.id === fenceId);
    if (!sec || sec.broken) return false;
    this.shatterSection(sec, dirX, dirZ, 4.8, sec.center, false);
    return true;
  }

  private ejectNearestSlats(
    sec: BreakableFenceSection,
    hitPoint: THREE.Vector3,
    rayDir: THREE.Vector3,
    count: number,
    force: number
  ): void {
    sec.group.updateWorldMatrix(true, true);
    const candidates: Array<{ mesh: THREE.Mesh; distSq: number; pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }> = [];
    sec.group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && child.visible) {
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        child.matrixWorld.decompose(pos, quat, scale);
        candidates.push({ mesh: child as THREE.Mesh, distSq: pos.distanceToSquared(hitPoint), pos, quat, scale });
      }
    });
    candidates.sort((a, b) => a.distSq - b.distSq);

    const take = Math.min(count, candidates.length);
    for (let i = 0; i < take; i++) {
      const c = candidates[i];
      c.mesh.visible = false;
      const piece = new THREE.Mesh(c.mesh.geometry, c.mesh.material);
      piece.position.copy(c.pos);
      piece.quaternion.copy(c.quat);
      piece.scale.copy(c.scale);
      piece.userData.ignoreBullet = true;
      this.scene.add(piece);

      this.debris.push({
        mesh: piece,
        velX: rayDir.x * force + (Math.random() - 0.5) * 2.2,
        velY: 1.4 + Math.random() * 2.2,
        velZ: rayDir.z * force + (Math.random() - 0.5) * 2.2,
        rotVelX: (Math.random() - 0.5) * 12,
        rotVelY: (Math.random() - 0.5) * 9,
        rotVelZ: (Math.random() - 0.5) * 12,
        floorY: 0.04,
        bounced: false,
        restTimer: 0,
        life: 0,
        maxLife: 10.0,
        fadeOut: true
      });
    }
  }

  private spawnSplinters(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    woodColor: number,
    count: number,
    speed: number
  ): void {
    const rawWoodMat = new THREE.MeshStandardMaterial({ color: 0xb08968, roughness: 0.92 });
    const paintedWoodMat = new THREE.MeshStandardMaterial({ color: woodColor, roughness: 0.78 });

    for (let i = 0; i < count; i++) {
      const chip = new THREE.Mesh(this.chipGeo, i % 2 === 0 ? paintedWoodMat : rawWoodMat);
      chip.position.copy(origin);
      chip.scale.set(0.6 + Math.random() * 1.1, 0.7 + Math.random() * 0.8, 0.6 + Math.random() * 0.8);
      chip.userData.ignoreBullet = true;
      this.scene.add(chip);

      this.debris.push({
        mesh: chip,
        velX: dir.x * speed * (0.4 + Math.random() * 0.7) + (Math.random() - 0.5) * 3.8,
        velY: 1.2 + Math.random() * 2.8,
        velZ: dir.z * speed * (0.4 + Math.random() * 0.7) + (Math.random() - 0.5) * 3.8,
        rotVelX: (Math.random() - 0.5) * 18,
        rotVelY: (Math.random() - 0.5) * 16,
        rotVelZ: (Math.random() - 0.5) * 18,
        floorY: 0.025,
        bounced: false,
        restTimer: 0,
        life: 0,
        maxLife: 2.2 + Math.random() * 1.4,
        fadeOut: false
      });
    }
  }
}

import * as THREE from 'three';
import { BoundingBox2D } from './PlayerCharacter';

export interface FootpathNode {
  id: string;
  x: number;
  z: number;
  neighbors: string[];
}

/**
 * Connected 16-node city footpath & crosswalk graph mapped to the exact
 * raised sidewalk centerlines of the 4 internal blocks in TownEnvironment:
 *  - NW Block: x in [-26.2,  9.4], z in [-2.7, 20.2]
 *  - NE Block: x in [ 22.0, 30.2], z in [-2.7, 20.2]
 *  - SW Block: x in [-26.2,  9.4], z in [-24.2, -10.3]
 *  - SE Block: x in [ 22.0, 30.2], z in [-24.2, -10.3]
 * Edges connect block corners along sidewalks and across streets via crosswalks.
 */
export const CITY_FOOTPATH_NODES: Record<string, FootpathNode> = {
  // NW Block
  NW_SW: { id: 'NW_SW', x: -26.2, z: -2.7, neighbors: ['NW_SE', 'NW_NW', 'SW_NW'] },
  NW_SE: { id: 'NW_SE', x: 9.4, z: -2.7, neighbors: ['NW_SW', 'NW_NE', 'NE_SW', 'SW_NE'] },
  NW_NE: { id: 'NW_NE', x: 9.4, z: 20.2, neighbors: ['NW_SE', 'NW_NW', 'NE_NW'] },
  NW_NW: { id: 'NW_NW', x: -26.2, z: 20.2, neighbors: ['NW_NE', 'NW_SW'] },

  // NE Block
  NE_SW: { id: 'NE_SW', x: 22.0, z: -2.7, neighbors: ['NE_SE', 'NE_NW', 'NW_SE', 'SE_NW'] },
  NE_SE: { id: 'NE_SE', x: 30.2, z: -2.7, neighbors: ['NE_SW', 'NE_NE', 'SE_NE'] },
  NE_NE: { id: 'NE_NE', x: 30.2, z: 20.2, neighbors: ['NE_SE', 'NE_NW'] },
  NE_NW: { id: 'NE_NW', x: 22.0, z: 20.2, neighbors: ['NE_NE', 'NE_SW', 'NW_NE'] },

  // SW Block
  SW_NW: { id: 'SW_NW', x: -26.2, z: -10.3, neighbors: ['SW_NE', 'SW_SW', 'NW_SW'] },
  SW_NE: { id: 'SW_NE', x: 9.4, z: -10.3, neighbors: ['SW_NW', 'SW_SE', 'NW_SE', 'SE_NW'] },
  SW_SE: { id: 'SW_SE', x: 9.4, z: -24.2, neighbors: ['SW_NE', 'SW_SW', 'SE_SW'] },
  SW_SW: { id: 'SW_SW', x: -26.2, z: -24.2, neighbors: ['SW_SE', 'SW_NW'] },

  // SE Block
  SE_NW: { id: 'SE_NW', x: 22.0, z: -10.3, neighbors: ['SE_NE', 'SE_SW', 'NE_SW', 'SW_NE'] },
  SE_NE: { id: 'SE_NE', x: 30.2, z: -10.3, neighbors: ['SE_NW', 'SE_SE', 'NE_SE'] },
  SE_SE: { id: 'SE_SE', x: 30.2, z: -24.2, neighbors: ['SE_NE', 'SE_SW'] },
  SE_SW: { id: 'SE_SW', x: 22.0, z: -24.2, neighbors: ['SE_SE', 'SE_NW', 'SW_SE'] }
};

// Fix NW_SE / SW_NE crosswalk link (NW_SE connects to SW_NE, not SW_SE)
CITY_FOOTPATH_NODES.NW_SE.neighbors = ['NW_SW', 'NW_NE', 'NE_SW', 'SW_NE'];

export interface WalkingNPCConfig {
  id: string;
  name: string;
  archetype: 'commuter' | 'courier' | 'stroller';
  walkSpeed: number;
  startNodeId: string;
  laneOffset: number;
  palette: {
    skin: number;
    hair: number;
    top: number;
    topAccent: number;
    pants: number;
    shoes: number;
    accessory: number;
  };
}

interface NPCRig {
  root: THREE.Group;
  torsoPivot: THREE.Group;
  headGroup: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftShinPivot: THREE.Group;
  rightShinPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftForearmPivot: THREE.Group;
  rightForearmPivot: THREE.Group;
}

/**
 * LAYER 2: SOLID ARTICULATED WALKING CITY PEDESTRIAN NPC
 * Navigates the connected city footpath & crosswalk graph with randomized
 * route choices, solid collision boundaries, and natural stride animation.
 */
export interface ObstacleInfo {
  x: number;
  z: number;
  radius: number;
  kind: 'player' | 'car' | 'npc';
  speed?: number;
  vx?: number;
  vz?: number;
  heading?: number;
  halfWidth?: number;
  halfLength?: number;
}

export type NPCInjuryState = 'none' | 'bruised' | 'limping' | 'knocked_out';
type NPCHitStyle = 'forward_tumble' | 'side_spin' | 'hood_flip' | 'stumble_back';

export class WalkingNPC {
  public readonly config: WalkingNPCConfig;
  public readonly group: THREE.Group;
  public readonly position: THREE.Vector3;
  public radius: number = 0.28;
  public height: number = 1.65;
  public readonly maxHealth: number = 100;
  public health: number = 100;
  public isDowned: boolean = false;
  public injuryState: NPCInjuryState = 'none';
  public hitStyle: NPCHitStyle = 'forward_tumble';
  public isLimping: boolean = false;

  private rig: NPCRig;
  private healthBarGroup: THREE.Group;
  private healthFillMesh: THREE.Mesh;
  private healthFillMat: THREE.MeshBasicMaterial;
  private currentNodeId: string;
  private previousNodeId: string | null = null;
  private targetNodeId: string;
  private pauseTimer: number = 0;
  private blockedTimer: number = 0;
  private hitFlinchTimer: number = 0;
  private panicTimer: number = 0;
  private stunnedTimer: number = 0;
  private getUpProgress: number = 1;
  private fallProgress: number = 0;
  private fallDir: number = -1;
  private knockVelX: number = 0;
  private knockVelY: number = 0;
  private knockVelZ: number = 0;
  private tumblePitch: number = 0;
  private tumbleRoll: number = 0;
  private tumblePitchVel: number = 0;
  private tumbleRollVel: number = 0;
  private tumbleYawVel: number = 0;
  private airborneBounced: boolean = false;
  private injuredLegSide: -1 | 1 = 1;
  private dodgeTimer: number = 0;
  private dodgeDirX: number = 0;
  private dodgeDirZ: number = 0;
  private lookGlanceTarget: number = 0;
  private lookGlanceTimer: number = 1.5;
  private ragdollPoseSeed: number = Math.random();
  private avoidSide: number = 1;

  private walkCycle: number = Math.random() * Math.PI * 2;
  private idleCycle: number = Math.random() * Math.PI * 2;
  private targetQuat: THREE.Quaternion = new THREE.Quaternion();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly _dir = new THREE.Vector3();
  private readonly _origin = new THREE.Vector3(0, 0, 0);
  private readonly _mat = new THREE.Matrix4();
  private readonly _collider: BoundingBox2D = {
    minX: 0,
    maxX: 0,
    minZ: 0,
    maxZ: 0,
    minY: 0,
    maxY: 1.65
  };

  constructor(scene: THREE.Scene, config: WalkingNPCConfig) {
    this.config = config;
    this.group = new THREE.Group();

    const startNode = CITY_FOOTPATH_NODES[config.startNodeId];
    this.currentNodeId = startNode.id;
    this.targetNodeId = this.pickNextNode(startNode.id, null);

    this.position = new THREE.Vector3(startNode.x, 0.10, startNode.z);
    this.group.position.copy(this.position);

    this.rig = this.buildArticulatedHuman(config);
    this.group.add(this.rig.root);

    // Tag all meshes so ballistics raycasting can identify this NPC
    this.rig.root.traverse((obj) => {
      obj.userData.walkingNpcId = config.id;
    });

    // Floating health bar (hidden while at 100% health)
    this.healthBarGroup = new THREE.Group();
    this.healthBarGroup.position.set(0, 1.82, 0);
    this.healthBarGroup.visible = false;
    const bgMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.075),
      new THREE.MeshBasicMaterial({ color: 0x0F172A, side: THREE.DoubleSide })
    );
    this.healthBarGroup.add(bgMesh);
    this.healthFillMat = new THREE.MeshBasicMaterial({ color: 0x22C55E, side: THREE.DoubleSide });
    this.healthFillMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.048), this.healthFillMat);
    this.healthFillMesh.position.z = 0.004;
    this.healthBarGroup.add(this.healthFillMesh);
    this.group.add(this.healthBarGroup);

    const next = CITY_FOOTPATH_NODES[this.targetNodeId];
    const dx = next.x - startNode.x;
    const dz = next.z - startNode.z;
    if (dx * dx + dz * dz > 0.001) {
      const yaw = Math.atan2(dx, dz);
      this.group.rotation.y = yaw;
      this.targetQuat.copy(this.group.quaternion);
    }

    scene.add(this.group);
  }

  /**
   * Returns a live world-space bounding box so the player and other actors
   * treat this NPC as a solid physical object.
   */
  public getCollider(): BoundingBox2D {
    this._collider.minX = this.position.x - this.radius;
    this._collider.maxX = this.position.x + this.radius;
    this._collider.minZ = this.position.z - this.radius;
    this._collider.maxZ = this.position.z + this.radius;
    this._collider.minY = this.position.y;
    this._collider.maxY = this.position.y + this.height;
    return this._collider;
  }

  public getCurrentRouteNodes(): { current: string; target: string } {
    return { current: this.currentNodeId, target: this.targetNodeId };
  }

  private updateHealthBarVisual() {
    const ratio = this.health / this.maxHealth;
    this.healthFillMesh.scale.x = Math.max(0.01, ratio);
    this.healthFillMesh.position.x = -0.26 * (1 - ratio);
    if (ratio > 0.5) this.healthFillMat.color.setHex(0x22C55E);
    else if (ratio > 0.25) this.healthFillMat.color.setHex(0xF59E0B);
    else this.healthFillMat.color.setHex(0xEF4444);
  }

  public applyShotDamage(amount: number): { hit: boolean; killed: boolean; remainingHealth: number } {
    if (this.isDowned) {
      return { hit: false, killed: false, remainingHealth: 0 };
    }
    this.health = Math.max(0, this.health - amount);
    this.hitFlinchTimer = 0.28;
    this.pauseTimer = 0;
    this.updateHealthBarVisual();

    if (this.health <= 0) {
      this.isDowned = true;
      this.injuryState = 'knocked_out';
      this.hitStyle = Math.random() < 0.5 ? 'stumble_back' : 'side_spin';
      this.fallProgress = 0;
      this.fallDir = -1;
      this.tumblePitch = 0;
      this.tumbleRoll = 0;
      this.tumblePitchVel = -3.8;
      this.tumbleRollVel = (Math.random() - 0.5) * 2.2;
      this.tumbleYawVel = 0;
      this.radius = 0;
      this.height = 0.22;
      this.healthBarGroup.visible = false;
      return { hit: true, killed: true, remainingHealth: 0 };
    }

    if (this.health <= 55) {
      this.isLimping = true;
      this.injuryState = 'limping';
    } else if (this.injuryState === 'none') {
      this.injuryState = 'bruised';
    }
    this.healthBarGroup.visible = true;
    this.panicTimer = 6.0;
    this.redirectFromObstruction();
    return { hit: true, killed: false, remainingHealth: this.health };
  }

  /**
   * Realistic speed- & impact-graded vehicle-to-pedestrian physics:
   *  - Glancing / low speed (< 4.4 m/s): stumble/bruise + fearful limping flee
   *  - Medium speed (4.4..8.5 m/s): randomized spin/tumble knockdown + ground bounce + stun + get-up limp
   *  - High speed (>= 8.5 m/s): dramatic hood-flip / corkscrew launch + bounce + sprawled KO
   */
  public applyVehicleHit(dirX: number, dirZ: number, carSpeed: number) {
    if (this.isDowned && this.injuryState === 'knocked_out') return;
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    const r = Math.random();
    this.ragdollPoseSeed = r;
    this.injuredLegSide = r < 0.5 ? -1 : 1;
    this.airborneBounced = false;
    this.pauseTimer = 0;

    // Low-speed glancing bump: dramatic stagger + bruises/limp without full ragdoll KO
    if (carSpeed < 4.4 && this.health > 28) {
      const dmg = Math.round(14 + carSpeed * 3.5);
      this.health = Math.max(1, this.health - dmg);
      this.updateHealthBarVisual();
      this.healthBarGroup.visible = true;
      this.hitStyle = 'stumble_back';
      this.injuryState = this.health <= 60 ? 'limping' : 'bruised';
      this.isLimping = this.injuryState === 'limping';
      this.hitFlinchTimer = 0.42;
      this.panicTimer = 7.0;
      this.knockVelX = nx * (2.6 + carSpeed * 0.45);
      this.knockVelZ = nz * (2.6 + carSpeed * 0.45);
      this.knockVelY = 0.9;
      this.redirectFromObstruction();
      return;
    }

    // Medium or high-speed impact: full physics knockdown with randomized tumble style!
    const isHeavy = carSpeed >= 8.5;
    const dmg = isHeavy
      ? Math.min(100, 78 + (carSpeed - 8.5) * 4.5)
      : Math.min(92, 34 + (carSpeed - 4.4) * 11.5);
    this.health = Math.max(0, this.health - dmg);
    this.updateHealthBarVisual();

    const styleRoll = Math.random();
    if (isHeavy) {
      this.hitStyle = styleRoll < 0.42 ? 'hood_flip' : styleRoll < 0.74 ? 'side_spin' : 'forward_tumble';
    } else {
      this.hitStyle = styleRoll < 0.52 ? 'side_spin' : 'forward_tumble';
    }

    this.isDowned = true;
    this.fallProgress = 0;
    this.getUpProgress = 0;
    this.radius = 0;
    this.height = 0.22;

    if (this.health <= 0 || isHeavy) {
      this.health = isHeavy && this.health <= 15 ? 0 : this.health;
      this.injuryState = 'knocked_out';
      this.stunnedTimer = Infinity;
      this.healthBarGroup.visible = false;
    } else {
      this.injuryState = 'limping';
      this.isLimping = true;
      this.stunnedTimer = 1.8 + Math.random() * 1.4;
      this.healthBarGroup.visible = true;
    }

    const launchSpeed = Math.min(15.0, Math.max(3.4, carSpeed * (0.78 + Math.random() * 0.24)));
    const sideJitter = (Math.random() - 0.5) * 0.35;
    const lx = nx - nz * sideJitter;
    const lz = nz + nx * sideJitter;
    const lLen = Math.hypot(lx, lz) || 1;
    this.knockVelX = (lx / lLen) * launchSpeed;
    this.knockVelZ = (lz / lLen) * launchSpeed;
    this.knockVelY = isHeavy
      ? Math.min(6.0, 2.8 + carSpeed * 0.24 + Math.random() * 0.8)
      : Math.min(3.6, 1.4 + carSpeed * 0.20 + Math.random() * 0.4);

    // Orient torso with randomized tumble velocities
    const yaw = Math.atan2(nx, nz);
    this.group.rotation.y = yaw;
    this.targetQuat.copy(this.group.quaternion);
    this.fallDir = this.hitStyle === 'side_spin' && Math.random() < 0.4 ? -1 : 1;
    this.tumblePitch = 0;
    this.tumbleRoll = 0;

    if (this.hitStyle === 'hood_flip') {
      this.tumblePitchVel = 7.5 + Math.random() * 3.5; // Dramatic head-over-heels flip!
      this.tumbleRollVel = (Math.random() - 0.5) * 4.5;
      this.tumbleYawVel = (Math.random() - 0.5) * 2.8;
    } else if (this.hitStyle === 'side_spin') {
      const spinSign = Math.random() < 0.5 ? -1 : 1;
      this.tumblePitchVel = 2.6 + Math.random() * 1.8;
      this.tumbleRollVel = spinSign * (5.2 + Math.random() * 3.0);
      this.tumbleYawVel = spinSign * (3.2 + Math.random() * 2.2);
    } else {
      this.tumblePitchVel = 4.4 + Math.random() * 2.2;
      this.tumbleRollVel = (Math.random() - 0.5) * 2.0;
      this.tumbleYawVel = (Math.random() - 0.5) * 1.6;
    }
  }

  private pickNextNode(fromId: string, prevId: string | null): string {
    const node = CITY_FOOTPATH_NODES[fromId];
    const candidates = node.neighbors.filter(id => id !== prevId);
    const pool = candidates.length > 0 ? candidates : node.neighbors;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private buildArticulatedHuman(cfg: WalkingNPCConfig): NPCRig {
    const root = new THREE.Group();
    const p = cfg.palette;

    const matTop = new THREE.MeshStandardMaterial({ color: p.top, roughness: 0.72, metalness: 0.04 });
    const matTopAccent = new THREE.MeshStandardMaterial({ color: p.topAccent, roughness: 0.68 });
    const matSkin = new THREE.MeshStandardMaterial({ color: p.skin, roughness: 0.58 });
    const matHair = new THREE.MeshStandardMaterial({ color: p.hair, roughness: 0.85 });
    const matPants = new THREE.MeshStandardMaterial({ color: p.pants, roughness: 0.82 });
    const matShoes = new THREE.MeshStandardMaterial({ color: p.shoes, roughness: 0.42, metalness: 0.1 });
    const matAcc = new THREE.MeshStandardMaterial({ color: p.accessory, roughness: 0.55 });
    const matEye = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.3 });

    // 1. Torso (Lathe elliptical human chest/waist, pivots at y = 0.74m)
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.74, 0);

    const torsoProfile = [
      new THREE.Vector2(0.0, -0.18),
      new THREE.Vector2(0.155, -0.18),
      new THREE.Vector2(0.142, -0.02),
      new THREE.Vector2(0.160, 0.15),
      new THREE.Vector2(0.172, 0.30),
      new THREE.Vector2(0.090, 0.36),
      new THREE.Vector2(0.0, 0.36)
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoProfile, 14);
    torsoGeo.scale(1.0, 1.0, 0.62);
    const torsoMesh = new THREE.Mesh(torsoGeo, matTop);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoPivot.add(torsoMesh);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.08, 12), matTopAccent);
    collar.scale.set(1.0, 1.0, 0.66);
    collar.position.set(0, 0.31, 0.01);
    torsoPivot.add(collar);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.148, 0.04, 14), matShoes);
    belt.scale.set(1.0, 1.0, 0.64);
    belt.position.set(0, -0.02, 0);
    torsoPivot.add(belt);

    if (cfg.archetype === 'courier') {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.12), matAcc);
      pack.position.set(0, 0.12, -0.15);
      pack.castShadow = true;
      torsoPivot.add(pack);
    } else if (cfg.archetype === 'commuter') {
      const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.15, 0.03), matTopAccent);
      shirt.position.set(0, 0.25, 0.095);
      torsoPivot.add(shirt);
    }

    // 2. Head & Face
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.42, 0);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.052, 0.08, 10), matSkin);
    neck.position.y = -0.02;
    headGroup.add(neck);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 14), matSkin);
    headMesh.scale.set(0.92, 1.08, 0.96);
    headMesh.position.y = 0.075;
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.110, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      cfg.archetype === 'courier' ? matAcc : matHair
    );
    hairTop.scale.set(0.95, 1.04, 0.98);
    hairTop.position.set(0, 0.088, -0.008);
    headGroup.add(hairTop);

    if (cfg.archetype === 'courier') {
      const visor = new THREE.Mesh(
        new THREE.CylinderGeometry(0.095, 0.105, 0.015, 12, 1, false, -Math.PI * 0.45, Math.PI * 0.9),
        matAcc
      );
      visor.position.set(0, 0.115, 0.065);
      visor.rotation.x = 0.18;
      headGroup.add(visor);
    } else if (cfg.archetype === 'stroller') {
      const flatCap = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.112, 0.045, 14), matTopAccent);
      flatCap.scale.set(0.96, 1.0, 1.12);
      flatCap.position.set(0, 0.165, 0.01);
      headGroup.add(flatCap);
    } else {
      const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.07), matHair);
      hairBack.position.set(0, 0.055, -0.072);
      headGroup.add(hairBack);
    }

    [-0.088, 0.088].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 8), matSkin);
      ear.scale.set(0.45, 0.9, 0.65);
      ear.position.set(ex, 0.065, 0);
      headGroup.add(ear);
    });

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.032, 6), matSkin);
    nose.rotation.x = Math.PI * 0.36;
    nose.position.set(0, 0.062, 0.100);
    headGroup.add(nose);

    [-0.034, 0.034].forEach((gx) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), matEye);
      eye.position.set(gx, 0.08, 0.092);
      headGroup.add(eye);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.007, 0.01), matHair);
      brow.position.set(gx, 0.10, 0.095);
      headGroup.add(brow);
    });

    torsoPivot.add(headGroup);

    // 3. Jointed Arms
    const buildArm = (side: -1 | 1): { shoulder: THREE.Group; forearm: THREE.Group } => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.185, 0.30, 0);

      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.040, 0.17, 6, 10), matTop);
      upperArm.position.y = -0.10;
      upperArm.castShadow = true;
      shoulder.add(upperArm);

      const forearm = new THREE.Group();
      forearm.position.set(0, -0.21, 0);

      const lowerArm = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.034, 0.16, 6, 10),
        cfg.archetype === 'courier' ? matSkin : matTop
      );
      lowerArm.position.y = -0.09;
      lowerArm.castShadow = true;
      forearm.add(lowerArm);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), matSkin);
      hand.position.set(0, -0.20, 0);
      forearm.add(hand);

      shoulder.add(forearm);
      return { shoulder, forearm };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);

    if (cfg.archetype === 'commuter') {
      const briefcase = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.18, 0.24), matAcc);
      briefcase.position.set(0.03, -0.27, 0);
      briefcase.castShadow = true;
      rightArm.forearm.add(briefcase);
    } else if (cfg.archetype === 'stroller') {
      const caneShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.010, 0.72, 8), matAcc);
      caneShaft.position.set(0.01, -0.50, 0.04);
      caneShaft.rotation.x = 0.08;
      rightArm.forearm.add(caneShaft);
    }

    torsoPivot.add(leftArm.shoulder);
    torsoPivot.add(rightArm.shoulder);
    root.add(torsoPivot);

    // 4. Jointed Legs
    const buildLeg = (xOffset: number): { hip: THREE.Group; shin: THREE.Group } => {
      const hip = new THREE.Group();
      hip.position.set(xOffset, 0.66, 0);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.22, 6, 10), matPants);
      thigh.position.y = -0.14;
      thigh.castShadow = true;
      hip.add(thigh);

      const shin = new THREE.Group();
      shin.position.set(0, -0.31, 0);

      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.22, 6, 10), matPants);
      calf.position.y = -0.14;
      calf.castShadow = true;
      shin.add(calf);

      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.040, 0.09, 6, 10), matShoes);
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(0, -0.305, 0.034);
      shoe.castShadow = true;
      shin.add(shoe);

      hip.add(shin);
      return { hip, shin };
    };

    const leftLeg = buildLeg(-0.085);
    const rightLeg = buildLeg(0.085);
    root.add(leftLeg.hip);
    root.add(rightLeg.hip);

    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.24, 14),
      new THREE.MeshBasicMaterial({ color: 0x0F172A, transparent: true, opacity: 0.24, depthWrite: false })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.012;
    root.add(shadowDisc);

    return {
      root,
      torsoPivot,
      headGroup,
      leftLegPivot: leftLeg.hip,
      rightLegPivot: rightLeg.hip,
      leftShinPivot: leftLeg.shin,
      rightShinPivot: rightLeg.shin,
      leftArmPivot: leftArm.shoulder,
      rightArmPivot: rightArm.shoulder,
      leftForearmPivot: leftArm.forearm,
      rightForearmPivot: rightArm.forearm
    };
  }

  private resolveStaticColliders(staticColliders?: BoundingBox2D[]) {
    if (!staticColliders) return;
    const r = this.radius;
    for (let i = 0; i < staticColliders.length; i++) {
      const b = staticColliders[i];
      if (b.minY !== undefined && this.position.y + this.height < b.minY) continue;
      if (b.maxY !== undefined && this.position.y > b.maxY) continue;

      const closestX = Math.max(b.minX, Math.min(this.position.x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(this.position.z, b.maxZ));
      const dx = this.position.x - closestX;
      const dz = this.position.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < r * r) {
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const push = r - dist;
          this.position.x += (dx / dist) * push;
          this.position.z += (dz / dist) * push;
        } else {
          // Inside AABB fallback: push out along shallowest axis
          const penLeft = Math.abs(this.position.x - b.minX);
          const penRight = Math.abs(b.maxX - this.position.x);
          const penBack = Math.abs(this.position.z - b.minZ);
          const penFront = Math.abs(b.maxZ - this.position.z);
          const m = Math.min(penLeft, penRight, penBack, penFront);
          if (m === penLeft) this.position.x = b.minX - r;
          else if (m === penRight) this.position.x = b.maxX + r;
          else if (m === penBack) this.position.z = b.minZ - r;
          else this.position.z = b.maxZ + r;
        }
      }
    }
  }

  private redirectFromObstruction() {
    // Turn back along the footpath or pick an alternate neighbor from currentNodeId
    const alt = this.pickNextNode(this.currentNodeId, this.targetNodeId);
    const oldCurrent = this.currentNodeId;
    this.currentNodeId = this.targetNodeId;
    this.targetNodeId = oldCurrent;
    this.previousNodeId = alt;
    this.blockedTimer = 0;
  }

  public update(
    dt: number,
    groundHeightFn?: (x: number, z: number, currentY?: number) => number,
    obstacles?: ObstacleInfo[],
    staticColliders?: BoundingBox2D[],
    cameraPos?: THREE.Vector3
  ) {
    if (this.isDowned) {
      this.fallProgress = Math.min(1, this.fallProgress + dt * 4.2);
      const t = 1 - Math.pow(1 - this.fallProgress, 2);
      const groundY = groundHeightFn ? groundHeightFn(this.position.x, this.position.z, this.position.y) : this.position.y;
      const inMotion =
        Math.abs(this.knockVelX) > 0.08 ||
        Math.abs(this.knockVelZ) > 0.08 ||
        Math.abs(this.knockVelY) > 0.08 ||
        this.position.y > groundY + 0.015;

      if (inMotion) {
        this.position.x += this.knockVelX * dt;
        this.position.z += this.knockVelZ * dt;
        this.knockVelY -= 15.0 * dt;
        this.position.y += this.knockVelY * dt;

        // Airborne ragdoll tumble rotation
        if (this.position.y > groundY + 0.04) {
          this.tumblePitch += this.tumblePitchVel * dt;
          this.tumbleRoll += this.tumbleRollVel * dt;
          this.group.rotation.y += this.tumbleYawVel * dt;
        }

        if (this.position.y <= groundY) {
          this.position.y = groundY;
          if (!this.airborneBounced && this.knockVelY < -2.4) {
            // Crisp single bounce off asphalt
            this.airborneBounced = true;
            this.knockVelY = -this.knockVelY * 0.26;
            this.knockVelX *= 0.68;
            this.knockVelZ *= 0.68;
            this.tumblePitchVel *= 0.35;
            this.tumbleRollVel *= 0.35;
            this.tumbleYawVel *= 0.30;
          } else {
            this.knockVelY = 0;
            const friction = Math.exp(-6.8 * dt);
            this.knockVelX *= friction;
            this.knockVelZ *= friction;
            const rotDamp = Math.exp(-8.5 * dt);
            this.tumblePitchVel *= rotDamp;
            this.tumbleRollVel *= rotDamp;
            this.tumbleYawVel *= rotDamp;
          }
        }
        this.resolveStaticColliders(staticColliders);

        // Randomized limb flail while tumbling through air/skidding
        const flail = Math.sin(this.fallProgress * 18.0 + this.ragdollPoseSeed * 6.0) * 0.45;
        this.rig.leftArmPivot.rotation.set(0.7 + flail, 0, -0.85 - Math.abs(flail) * 0.4);
        this.rig.rightArmPivot.rotation.set(-0.5 - flail, 0, 0.85 + Math.abs(flail) * 0.4);
        this.rig.leftLegPivot.rotation.set(0.35 - flail * 0.6, 0, -0.2);
        this.rig.rightLegPivot.rotation.set(-0.25 + flail * 0.6, 0, 0.2);
        this.rig.leftShinPivot.rotation.x = Math.max(0, 0.45 + flail * 0.5);
        this.rig.rightShinPivot.rotation.x = Math.max(0, 0.35 - flail * 0.5);
      } else {
        this.position.y = groundY;
        this.knockVelX = 0;
        this.knockVelZ = 0;
        this.knockVelY = 0;

        // If stunned (still alive after medium hit), count down and stand back up limping!
        if (this.injuryState !== 'knocked_out' && Number.isFinite(this.stunnedTimer)) {
          this.stunnedTimer -= dt;
          if (this.stunnedTimer <= 0) {
            this.isDowned = false;
            this.getUpProgress = 0;
            this.radius = 0.28;
            this.height = 1.65;
            this.panicTimer = 9.0;
            this.redirectFromObstruction();
            this.group.position.copy(this.position);
            return;
          }
        }
      }

      // Smoothly settle body flat onto randomized ground pose (face-down, face-up, or side sprawl)
      const restPitch = this.fallDir * Math.PI * 0.48;
      const restRoll = (this.ragdollPoseSeed - 0.5) * 0.55;
      const settleRate = inMotion ? Math.min(1, 3.0 * dt) : Math.min(1, 9.0 * dt);
      if (inMotion && this.position.y > groundY + 0.08) {
        this.rig.root.rotation.set(this.tumblePitch, 0, this.tumbleRoll);
      } else {
        this.tumblePitch += (restPitch - this.tumblePitch) * settleRate;
        this.tumbleRoll += (restRoll - this.tumbleRoll) * settleRate;
        this.rig.root.rotation.set(this.tumblePitch, 0, this.tumbleRoll);
      }
      this.rig.root.position.y = 0.14 * t;
      if (this.healthBarGroup.visible && cameraPos) {
        this.healthBarGroup.lookAt(cameraPos);
      }
      this.group.position.copy(this.position);
      return;
    }

    if (this.healthBarGroup.visible && cameraPos) {
      this.healthBarGroup.lookAt(cameraPos);
    }

    // Smooth recovery push-up animation after surviving a medium car knockdown
    if (this.getUpProgress < 1) {
      this.getUpProgress = Math.min(1, this.getUpProgress + dt * 1.45);
      const u = 1 - this.getUpProgress;
      this.rig.root.rotation.x = this.fallDir * Math.PI * 0.46 * u * u;
      this.rig.root.rotation.z *= (1 - dt * 6);
      this.rig.root.position.y = 0.14 * u;
      this.rig.torsoPivot.rotation.x = 0.55 * Math.sin(this.getUpProgress * Math.PI);
      this.rig.leftArmPivot.rotation.set(-0.7 * u, 0, -0.35 * u);
      this.rig.rightArmPivot.rotation.set(-0.7 * u, 0, 0.35 * u);
      if (groundHeightFn) {
        this.position.y = groundHeightFn(this.position.x, this.position.z, this.position.y);
      }
      this.group.position.copy(this.position);
      return;
    }

    if (this.hitFlinchTimer > 0) {
      this.hitFlinchTimer = Math.max(0, this.hitFlinchTimer - dt);
      // Apply low-speed stagger slide during glancing car bump
      if (Math.abs(this.knockVelX) > 0.02 || Math.abs(this.knockVelZ) > 0.02) {
        this.position.x += this.knockVelX * dt;
        this.position.z += this.knockVelZ * dt;
        const fric = Math.exp(-5.8 * dt);
        this.knockVelX *= fric;
        this.knockVelZ *= fric;
        this.resolveStaticColliders(staticColliders);
      }
      const flinch = Math.sin((this.hitFlinchTimer / 0.42) * Math.PI);
      const sideSign = this.injuredLegSide;
      this.rig.torsoPivot.rotation.set(-0.42 * flinch, 0.22 * flinch * sideSign, 0.18 * flinch * sideSign);
      this.rig.headGroup.rotation.set(-0.34 * flinch, -0.20 * flinch * sideSign, 0);
      this.rig.leftArmPivot.rotation.set(-0.75 * flinch, 0, -0.45 * flinch);
      this.rig.rightArmPivot.rotation.set(-0.75 * flinch, 0, 0.45 * flinch);
      if (groundHeightFn) {
        this.position.y = groundHeightFn(this.position.x, this.position.z, this.position.y);
      }
      this.group.position.copy(this.position);
      return;
    }

    // Active oncoming-vehicle dodge/dive reflex!
    if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      const dodgeSpeed = 3.6;
      this.position.x += this.dodgeDirX * dodgeSpeed * dt;
      this.position.z += this.dodgeDirZ * dodgeSpeed * dt;
      this.resolveStaticColliders(staticColliders);
      const dArc = Math.sin((this.dodgeTimer / 0.52) * Math.PI);
      this.rig.torsoPivot.rotation.set(0.28 * dArc, 0, 0.35 * dArc * this.avoidSide);
      this.rig.leftArmPivot.rotation.set(-1.1 * dArc, 0, -0.4 * dArc);
      this.rig.rightArmPivot.rotation.set(-0.9 * dArc, 0, 0.4 * dArc);
      if (groundHeightFn) {
        this.position.y = groundHeightFn(this.position.x, this.position.z, this.position.y);
      }
      this.group.position.copy(this.position);
      return;
    }

    if (this.panicTimer > 0) {
      this.panicTimer = Math.max(0, this.panicTimer - dt);
    }

    if (this.pauseTimer > 0) {
      this.pauseTimer -= dt;
    }

    const fromNode = CITY_FOOTPATH_NODES[this.currentNodeId];
    const targetNode = CITY_FOOTPATH_NODES[this.targetNodeId];

    // Compute lateral sidewalk lane offset perpendicular to current edge
    const edgeDx = targetNode.x - fromNode.x;
    const edgeDz = targetNode.z - fromNode.z;
    const edgeLen = Math.hypot(edgeDx, edgeDz) || 1;
    const edgeDirX = edgeDx / edgeLen;
    const edgeDirZ = edgeDz / edgeLen;
    const perpX = -edgeDirZ;
    const perpZ = edgeDirX;

    const goalX = targetNode.x + perpX * this.config.laneOffset;
    const goalZ = targetNode.z + perpZ * this.config.laneOffset;

    const dx = goalX - this.position.x;
    const dz = goalZ - this.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.45) {
      const arrivedId = this.targetNodeId;
      this.previousNodeId = this.currentNodeId;
      this.currentNodeId = arrivedId;
      this.targetNodeId = this.pickNextNode(arrivedId, this.previousNodeId);
      this.blockedTimer = 0;
      if (Math.random() < 0.25) {
        this.pauseTimer = 0.5 + Math.random() * 1.1;
      }
    }

    // Recompute edge-guided target (projects onto footpath segment + lookahead so NPC always returns to route)
    const activeFrom = CITY_FOOTPATH_NODES[this.currentNodeId];
    const activeTo = CITY_FOOTPATH_NODES[this.targetNodeId];
    const aDx = activeTo.x - activeFrom.x;
    const aDz = activeTo.z - activeFrom.z;
    const aLen = Math.hypot(aDx, aDz) || 1;
    const aDirX = aDx / aLen;
    const aDirZ = aDz / aLen;
    const aPerpX = -aDirZ;
    const aPerpZ = aDirX;

    // Progress along current footpath segment
    const relX = this.position.x - activeFrom.x;
    const relZ = this.position.z - activeFrom.z;
    const along = Math.max(0, Math.min(aLen, relX * aDirX + relZ * aDirZ));
    const lookAhead = Math.min(aLen, along + 2.4);
    const guideX = activeFrom.x + aDirX * lookAhead + aPerpX * this.config.laneOffset;
    const guideZ = activeFrom.z + aDirZ * lookAhead + aPerpZ * this.config.laneOffset;

    let steerX = guideX - this.position.x;
    let steerZ = guideZ - this.position.z;
    const steerLen = Math.hypot(steerX, steerZ);
    if (steerLen > 0.001) {
      steerX /= steerLen;
      steerZ /= steerLen;
    }

    let isPaused = this.pauseTimer > 0;
    let hardBlocked = false;
    let avoidWeight = 0;

    if (!isPaused && steerLen > 0.001 && obstacles) {
      for (let i = 0; i < obstacles.length; i++) {
        const ob = obstacles[i];
        const ox = ob.x - this.position.x;
        const oz = ob.z - this.position.z;
        const distSq = ox * ox + oz * oz;
        const minSep = ob.radius + this.radius;

        // Check accurate vehicle OBB overlap when heading/dims provided; knock down NPC on moving vehicle hit!
        if (ob.kind === 'car') {
          let hitVehicle = false;
          let pushNx = 0;
          let pushNz = 0;
          let pen = 0;

          if (ob.heading !== undefined && ob.halfWidth !== undefined && ob.halfLength !== undefined) {
            const cH = Math.cos(ob.heading);
            const sH = Math.sin(ob.heading);
            const rx = this.position.x - ob.x;
            const rz = this.position.z - ob.z;
            const localX = rx * cH - rz * sH;
            const localZ = rx * sH + rz * cH;
            const padW = ob.halfWidth + this.radius;
            const padL = ob.halfLength + this.radius;
            if (Math.abs(localX) < padW && Math.abs(localZ) < padL) {
              hitVehicle = true;
              const overlapX = padW - Math.abs(localX);
              const overlapZ = padL - Math.abs(localZ);
              if (overlapX < overlapZ) {
                const sgn = localX >= 0 ? 1 : -1;
                pushNx = cH * sgn;
                pushNz = -sH * sgn;
                pen = overlapX;
              } else {
                const sgn = localZ >= 0 ? 1 : -1;
                pushNx = sH * sgn;
                pushNz = cH * sgn;
                pen = overlapZ;
              }
            }
          } else if (distSq < minSep * minSep && distSq > 0.00001) {
            const d = Math.sqrt(distSq);
            hitVehicle = true;
            pushNx = -ox / d;
            pushNz = -oz / d;
            pen = minSep - d;
          }

          if (hitVehicle) {
            const vMag = ob.speed ?? 0;
            this.position.x += pushNx * (pen + 0.04);
            this.position.z += pushNz * (pen + 0.04);
            if (vMag >= 1.8) {
              const vx = ob.vx ?? pushNx * vMag;
              const vz = ob.vz ?? pushNz * vMag;
              const hitDirX = vx * 0.72 + pushNx * Math.max(1.0, vMag * 0.35);
              const hitDirZ = vz * 0.72 + pushNz * Math.max(1.0, vMag * 0.35);
              this.applyVehicleHit(hitDirX, hitDirZ, vMag);
              return;
            }
          }

          // Panic sidestep dodge reflex if a fast vehicle is bearing down close ahead!
          const approachSpeed = ob.speed ?? 0;
          if (!hitVehicle && approachSpeed >= 4.5 && this.dodgeTimer <= 0 && distSq < 6.0 * 6.0) {
            const vx = ob.vx ?? 0;
            const vz = ob.vz ?? 0;
            const toNpcX = this.position.x - ob.x;
            const toNpcZ = this.position.z - ob.z;
            const vNorm = approachSpeed || 1;
            const forwardDot = (toNpcX * vx + toNpcZ * vz) / vNorm;
            const lateralDist = Math.abs(toNpcX * (-vz / vNorm) + toNpcZ * (vx / vNorm));
            if (forwardDot > 0 && forwardDot < 5.5 && lateralDist < 1.85) {
              const sideSign = (toNpcX * (-vz) + toNpcZ * vx) >= 0 ? 1 : -1;
              this.avoidSide = sideSign;
              this.dodgeDirX = (-vz / vNorm) * sideSign;
              this.dodgeDirZ = (vx / vNorm) * sideSign;
              this.dodgeTimer = 0.52;
              this.panicTimer = Math.max(this.panicTimer, 5.0);
              return;
            }
          }
        }

        // Yield/sidestep if obstacle is directly in our forward path
        const proj = ox * steerX + oz * steerZ;
        const avoidRange = ob.radius + (ob.kind === 'car' ? 2.2 : 1.5);
        if (proj > -0.15 && proj < avoidRange) {
          const perpSq = Math.max(0, distSq - proj * proj);
          const clearRadius = ob.radius + this.radius + 0.35;
          if (perpSq < clearRadius * clearRadius) {
            // Choose sidestep side away from the obstacle center
            const cross = steerX * oz - steerZ * ox;
            this.avoidSide = cross >= 0 ? -1 : 1;
            avoidWeight = Math.max(avoidWeight, 1.0 - proj / avoidRange);

            // If very close directly in front, pause & accumulate blocked timer
            if (proj > 0 && proj < ob.radius + this.radius + 0.32 && perpSq < (ob.radius + 0.25) * (ob.radius + 0.25)) {
              hardBlocked = true;
            }
          }
        }
      }
    }

    // Also steer smoothly around nearby static props (trees, lampposts, traffic poles) on sidewalks
    if (!isPaused && !hardBlocked && steerLen > 0.001 && staticColliders) {
      for (let i = 0; i < staticColliders.length; i++) {
        const b = staticColliders[i];
        if (b.minY !== undefined && this.position.y + this.height < b.minY) continue;
        if (b.maxY !== undefined && this.position.y > b.maxY) continue;
        const bw = (b.maxX - b.minX) * 0.5;
        const bd = (b.maxZ - b.minZ) * 0.5;
        const bRadius = Math.max(bw, bd);
        // Only steer around small sidewalk obstacles (trees, poles, hydrants), not whole building blocks
        if (bRadius > 1.8) continue;

        const cx = (b.minX + b.maxX) * 0.5;
        const cz = (b.minZ + b.maxZ) * 0.5;
        const ox = cx - this.position.x;
        const oz = cz - this.position.z;
        const distSq = ox * ox + oz * oz;
        const avoidRange = bRadius + 1.4;
        if (distSq > avoidRange * avoidRange) continue;

        const proj = ox * steerX + oz * steerZ;
        if (proj > -0.1 && proj < avoidRange) {
          const perpSq = Math.max(0, distSq - proj * proj);
          const clearRadius = bRadius + this.radius + 0.25;
          if (perpSq < clearRadius * clearRadius) {
            const cross = steerX * oz - steerZ * ox;
            this.avoidSide = cross >= 0 ? -1 : 1;
            avoidWeight = Math.max(avoidWeight, Math.min(1.0, (1.0 - proj / avoidRange) * 1.25));
          }
        }
      }
    }

    if (hardBlocked) {
      this.blockedTimer += dt;
      if (this.blockedTimer > 1.2) {
        this.redirectFromObstruction();
      }
    } else {
      this.blockedTimer = Math.max(0, this.blockedTimer - dt * 2.0);
    }

    if (!isPaused && !hardBlocked && steerLen > 0.001) {
      // Blend forward route vector with sidestep vector if avoiding an obstruction
      let moveX = steerX;
      let moveZ = steerZ;
      if (avoidWeight > 0.05) {
        const sideX = -steerZ * this.avoidSide;
        const sideZ = steerX * this.avoidSide;
        const blend = Math.min(0.85, avoidWeight * 1.15);
        moveX = steerX * (1 - blend * 0.45) + sideX * blend;
        moveZ = steerZ * (1 - blend * 0.45) + sideZ * blend;
        const mLen = Math.hypot(moveX, moveZ) || 1;
        moveX /= mLen;
        moveZ /= mLen;
      }

      const prevX = this.position.x;
      const prevZ = this.position.z;
      const activeSpeed = this.isLimping
        ? this.config.walkSpeed * (this.panicTimer > 0 ? 0.92 : 0.65)
        : this.panicTimer > 0
          ? this.config.walkSpeed * 1.65
          : this.config.walkSpeed;
      const step = activeSpeed * dt;
      this.position.x += moveX * step;
      this.position.z += moveZ * step;

      this.resolveStaticColliders(staticColliders);

      // If static collider blocked forward progress, redirect onto an alternate footpath route
      const actualMoved = Math.hypot(this.position.x - prevX, this.position.z - prevZ);
      if (actualMoved < step * 0.2) {
        this.blockedTimer += dt * 1.5;
        if (this.blockedTimer > 0.9) {
          this.redirectFromObstruction();
        }
      }

      this._dir.set(moveX, 0, moveZ);
      this._mat.lookAt(this._dir, this._origin, this.upAxis);
      this.targetQuat.setFromRotationMatrix(this._mat);
      this.group.quaternion.slerp(this.targetQuat, Math.min(1, 8.0 * dt));

      const speedRatio = Math.min(1, activeSpeed / 3.6);
      const freq = this.isLimping ? 4.8 + speedRatio * 1.4 : 6.5 + speedRatio * 2.7;
      this.walkCycle += freq * dt;
      const amp = 0.32 + speedRatio * 0.24;
      const swing = Math.sin(this.walkCycle) * amp;

      if (this.isLimping) {
        // Asymmetric injured limping gait: shortened injured leg + leaning torso + protective arm
        const lFactor = this.injuredLegSide < 0 ? 0.42 : 1.08;
        const rFactor = this.injuredLegSide > 0 ? 0.42 : 1.08;
        this.rig.leftLegPivot.rotation.set(swing * lFactor, 0, 0);
        this.rig.rightLegPivot.rotation.set(-swing * rFactor, 0, 0);
        this.rig.leftShinPivot.rotation.x = Math.max(0.08, Math.sin(this.walkCycle - 0.85) * 0.38 * lFactor + 0.22);
        this.rig.rightShinPivot.rotation.x = Math.max(0.08, Math.sin(-this.walkCycle - 0.85) * 0.38 * rFactor + 0.22);
        this.rig.leftArmPivot.rotation.set(swing * 0.35, 0, -0.18);
        this.rig.rightArmPivot.rotation.set(-0.52, 0, 0.22); // clutching ribs/hip
        this.rig.rightForearmPivot.rotation.x = -1.05;
        this.rig.leftForearmPivot.rotation.x = -0.32;
        const limpDip = Math.max(0, Math.sin(this.walkCycle * (this.injuredLegSide > 0 ? -1 : 1))) * 0.06;
        this.rig.torsoPivot.rotation.set(0.14, Math.cos(this.walkCycle) * 0.05, 0.12 * this.injuredLegSide);
        this.rig.torsoPivot.position.y = 0.72 - limpDip;
        this.rig.headGroup.rotation.set(0.08, -Math.cos(this.walkCycle) * 0.04, -0.06 * this.injuredLegSide);
      } else {
        this.rig.leftLegPivot.rotation.set(swing, 0, 0);
        this.rig.rightLegPivot.rotation.set(-swing, 0, 0);
        this.rig.leftShinPivot.rotation.x = Math.max(0.05, Math.sin(this.walkCycle - 0.85) * 0.50 + 0.22);
        this.rig.rightShinPivot.rotation.x = Math.max(0.05, Math.sin(-this.walkCycle - 0.85) * 0.50 + 0.22);

        this.rig.rightArmPivot.rotation.set(-swing * 0.8, 0, 0);
        this.rig.leftArmPivot.rotation.set(swing * 0.8, 0, 0);
        this.rig.rightForearmPivot.rotation.x = -0.22 - Math.max(0, swing) * 0.28;
        this.rig.leftForearmPivot.rotation.x = -0.22 - Math.max(0, -swing) * 0.28;

        this.rig.torsoPivot.rotation.set(0.04 + speedRatio * 0.06, Math.cos(this.walkCycle) * 0.035, 0);
        this.rig.torsoPivot.position.y = 0.74 + Math.abs(Math.sin(this.walkCycle)) * 0.022;
        this.rig.headGroup.rotation.set(-0.03, -Math.cos(this.walkCycle) * 0.025, 0);
      }
    } else {
      this.idleCycle += dt;
      this.lookGlanceTimer -= dt;
      if (this.lookGlanceTimer <= 0) {
        this.lookGlanceTimer = 1.6 + Math.random() * 2.2;
        this.lookGlanceTarget = (Math.random() - 0.5) * 0.65;
      }
      const rest = Math.min(1, 10 * dt);
      const breath = Math.sin(this.idleCycle * 2.2) * 0.012;
      this.rig.headGroup.rotation.y += (this.lookGlanceTarget - this.rig.headGroup.rotation.y) * Math.min(1, 3.0 * dt);
      this.rig.leftLegPivot.rotation.x *= (1 - rest);
      this.rig.rightLegPivot.rotation.x *= (1 - rest);
      this.rig.leftShinPivot.rotation.x *= (1 - rest);
      this.rig.rightShinPivot.rotation.x *= (1 - rest);
      this.rig.leftArmPivot.rotation.x *= (1 - rest);
      this.rig.rightArmPivot.rotation.x *= (1 - rest);
      this.rig.torsoPivot.position.y = 0.74 + breath;
      this.resolveStaticColliders(staticColliders);
    }

    if (groundHeightFn) {
      this.position.y = groundHeightFn(this.position.x, this.position.z, this.position.y);
    }
    this.group.position.copy(this.position);
  }
}

/**
 * Manages 3 solid walking city pedestrians navigating the mapped footpath graph.
 */
export class WalkingNPCManager {
  public readonly npcs: WalkingNPC[] = [];
  private readonly _obstacles: ObstacleInfo[] = [];

  constructor(scene: THREE.Scene) {
    const configs: WalkingNPCConfig[] = [
      {
        id: 'npc_commuter_claire',
        name: 'Claire Moreau',
        archetype: 'commuter',
        walkSpeed: 1.55,
        startNodeId: 'NW_SW',
        laneOffset: 0.22,
        palette: {
          skin: 0xE5B48A,
          hair: 0x3B2314,
          top: 0x1E3A8A,
          topAccent: 0xF8FAFC,
          pants: 0x1E293B,
          shoes: 0x171717,
          accessory: 0x78350F
        }
      },
      {
        id: 'npc_courier_leo',
        name: 'Leo Vance',
        archetype: 'courier',
        walkSpeed: 2.15,
        startNodeId: 'SW_NE',
        laneOffset: -0.22,
        palette: {
          skin: 0xC68B59,
          hair: 0x1C1917,
          top: 0x0D9488,
          topAccent: 0x115E59,
          pants: 0x334155,
          shoes: 0xE2E8F0,
          accessory: 0xF59E0B
        }
      },
      {
        id: 'npc_stroller_arthur',
        name: 'Arthur Pendelton',
        archetype: 'stroller',
        walkSpeed: 1.15,
        startNodeId: 'NE_SW',
        laneOffset: 0.18,
        palette: {
          skin: 0xF1C7A5,
          hair: 0xCBD5E1,
          top: 0x4D7C0F,
          topAccent: 0x78350F,
          pants: 0x78716C,
          shoes: 0x451A03,
          accessory: 0x5C3317
        }
      }
    ];

    for (const cfg of configs) {
      this.npcs.push(new WalkingNPC(scene, cfg));
    }
  }

  public appendColliders(out: BoundingBox2D[]) {
    for (let i = 0; i < this.npcs.length; i++) {
      if (!this.npcs[i].isDowned) {
        out.push(this.npcs[i].getCollider());
      }
    }
  }

  public getNpcById(id: string): WalkingNPC | undefined {
    return this.npcs.find(n => n.config.id === id);
  }

  public update(
    dt: number,
    groundHeightFn?: (x: number, z: number, currentY?: number) => number,
    playerPos?: THREE.Vector3,
    cars?: Array<{
      position: THREE.Vector3;
      speed?: number;
      heading?: number;
      halfWidth?: number;
      halfLength?: number;
      impactVelX?: number;
      impactVelZ?: number;
    }>,
    staticColliders?: BoundingBox2D[],
    cameraPos?: THREE.Vector3
  ) {
    for (let i = 0; i < this.npcs.length; i++) {
      const self = this.npcs[i];
      this._obstacles.length = 0;
      if (playerPos) {
        this._obstacles.push({ x: playerPos.x, z: playerPos.z, radius: 0.36, kind: 'player' });
      }
      if (cars) {
        for (let c = 0; c < cars.length; c++) {
          const car = cars[c];
          const heading = car.heading;
          const fwdSpeed = car.speed ?? 0;
          const vx = heading !== undefined ? Math.sin(heading) * fwdSpeed + (car.impactVelX ?? 0) : (car.impactVelX ?? 0);
          const vz = heading !== undefined ? Math.cos(heading) * fwdSpeed + (car.impactVelZ ?? 0) : (car.impactVelZ ?? 0);
          const totalSpeed = Math.hypot(vx, vz);
          const obRadius = (car.halfWidth !== undefined && car.halfLength !== undefined)
            ? Math.hypot(car.halfWidth, car.halfLength)
            : 2.3;
          this._obstacles.push({
            x: car.position.x,
            z: car.position.z,
            radius: obRadius,
            kind: 'car',
            speed: totalSpeed,
            vx,
            vz,
            heading: car.heading,
            halfWidth: car.halfWidth,
            halfLength: car.halfLength
          });
        }
      }
      for (let j = 0; j < this.npcs.length; j++) {
        if (i === j || this.npcs[j].isDowned) continue;
        const other = this.npcs[j];
        this._obstacles.push({ x: other.position.x, z: other.position.z, radius: other.radius, kind: 'npc' });
      }

      self.update(dt, groundHeightFn, this._obstacles, staticColliders, cameraPos);
    }
  }
}

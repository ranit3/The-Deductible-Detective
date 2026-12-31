import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BoundingBox2D } from './PlayerCharacter';
import { Textures } from './Textures';
import {
  NpcNetTuple,
  decodeNpcTuple,
  encodeNpcTuple
} from '../logic/multiplayerTypes';
import {
  createBeveledPackGeo,
  createContouredShoeGeo,
  createSculptedHairGeo,
  createSculptedHeadGeo,
  createSculptedLimbGeo,
  createTailoredTorsoGeo
} from './ProceduralModels';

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
  NW_SE: { id: 'NW_SE', x: 9.1, z: -2.4, neighbors: ['NW_SW', 'NW_NE', 'NE_SW', 'SW_NE'] },
  NW_NE: { id: 'NW_NE', x: 9.4, z: 20.2, neighbors: ['NW_SE', 'NW_NW', 'NE_NW'] },
  NW_NW: { id: 'NW_NW', x: -26.2, z: 20.2, neighbors: ['NW_NE', 'NW_SW'] },

  // NE Block
  NE_SW: { id: 'NE_SW', x: 22.3, z: -2.4, neighbors: ['NE_SE', 'NE_NW', 'NW_SE', 'SE_NW'] },
  NE_SE: { id: 'NE_SE', x: 30.2, z: -2.7, neighbors: ['NE_SW', 'NE_NE', 'SE_NE'] },
  NE_NE: { id: 'NE_NE', x: 30.2, z: 20.2, neighbors: ['NE_SE', 'NE_NW'] },
  NE_NW: { id: 'NE_NW', x: 22.0, z: 20.2, neighbors: ['NE_NE', 'NE_SW', 'NW_NE'] },

  // SW Block
  SW_NW: { id: 'SW_NW', x: -26.2, z: -10.3, neighbors: ['SW_NE', 'SW_SW', 'NW_SW'] },
  SW_NE: { id: 'SW_NE', x: 9.1, z: -10.6, neighbors: ['SW_NW', 'SW_SE', 'NW_SE', 'SE_NW'] },
  SW_SE: { id: 'SW_SE', x: 9.4, z: -24.2, neighbors: ['SW_NE', 'SW_SW', 'SE_SW'] },
  SW_SW: { id: 'SW_SW', x: -26.2, z: -24.2, neighbors: ['SW_SE', 'SW_NW'] },

  // SE Block
  SE_NW: { id: 'SE_NW', x: 22.3, z: -10.6, neighbors: ['SE_NE', 'SE_SW', 'NE_SW', 'SW_NE'] },
  SE_NE: { id: 'SE_NE', x: 30.2, z: -10.3, neighbors: ['SE_NW', 'SE_SE', 'NE_SE'] },
  SE_SE: { id: 'SE_SE', x: 30.2, z: -24.2, neighbors: ['SE_NE', 'SE_SW'] },
  SE_SW: { id: 'SE_SW', x: 22.0, z: -24.2, neighbors: ['SE_SE', 'SE_NW', 'SW_SE'] }
};

// Fix NW_SE / SW_NE crosswalk link (NW_SE connects to SW_NE, not SW_SE)
CITY_FOOTPATH_NODES.NW_SE.neighbors = ['NW_SW', 'NW_NE', 'NE_SW', 'SW_NE'];

export type NPCPersonality = 'flee' | 'fight' | 'cautious';

export interface NPCTintOverrides {
  top?: number;
  bottom?: number;
  shoes?: number;
  hair?: number;
  skin?: number;
}

export interface WalkingNPCConfig {
  id: string;
  name: string;
  archetype: 'commuter' | 'courier' | 'stroller';
  personality?: NPCPersonality;
  walkSpeed: number;
  startNodeId: string;
  laneOffset: number;
  /** Optional rigged GLB variant path (falls back seamlessly to procedural rig if absent). */
  modelPath?: string;
  /** Optional height multiplier so shared base rigs look visually varied. */
  heightScale?: number;
  /** Optional per-NPC PBR diffuse tint multipliers (keeps NPCs diverse without cloning huge textures). */
  tintOverrides?: NPCTintOverrides;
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

  private static glbCache = new Map<string, Promise<any>>();
  private rig: NPCRig;
  private glbModel: THREE.Object3D | null = null;
  private glbMixer: THREE.AnimationMixer | null = null;
  private glbActions: Record<string, THREE.AnimationAction> = {};
  private glbCurrentAction: string = 'Idle';
  private glbWalkRefSpeed: number = 1.65;
  private glbAnimAccum: number = 0;
  private glbShadowMeshes: THREE.Mesh[] = [];
  private glbShadowsOn: boolean = true;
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
  private downedFlailTimer: number = 0;
  private downedRehitCooldown: number = 0;
  private readonly _jointWorldPos = new THREE.Vector3();
  private avoidSide: number = 1;
  private avoidLockTimer: number = 0;
  private steerSmoothX: number = 0;
  private steerSmoothZ: number = 0;
  private stuckEscapeTimer: number = 0;
  private stuckEscapeDirX: number = 0;
  private stuckEscapeDirZ: number = 0;
  private progressCheckTimer: number = 0;
  private lastProgressX: number = 0;
  private lastProgressZ: number = 0;
  public isFightingBack: boolean = false;
  public meleeAnimType: 'none' | 'punch' | 'kick' = 'none';
  private meleeAnimTimer: number = 0;
  private attackCooldown: number = 0.6;
  private hitsTaken: number = 0;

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

    // Asynchronously attach rigged GLB variant if configured (falls back cleanly to procedural rig)
    if (config.modelPath) {
      this.tryAttachGLBVariant(config.modelPath);
    }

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
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    if (this.isDowned && this.injuryState === 'knocked_out') {
      this.applyDownedImpulse(nx, nz, carSpeed, carSpeed > 4.5);
      return;
    }
    const r = Math.random();
    this.ragdollPoseSeed = r;
    this.injuredLegSide = r < 0.5 ? -1 : 1;
    this.airborneBounced = false;
    this.pauseTimer = 0;

    // GTA-style speed-scaled health & impact reaction:
    //   8 - 18 km/h (2.2..5.0 m/s): real hit -> stagger/bruise/limp, 18..34 HP dmg
    //  18 - 38 km/h (5.0..10.5 m/s): hard knockdown -> randomized tumble + bounce, 42..78 HP dmg, get back up limping if alive
    //  >= 38 km/h  (>= 10.5 m/s): brutal fatal KO -> hood-flip / corkscrew launch, 100 HP dmg
    if (carSpeed < 5.0 && this.health > 34) {
      const dmg = Math.round(18 + (carSpeed - 2.2) * 5.7);
      this.health = Math.max(1, this.health - dmg);
      this.updateHealthBarVisual();
      this.healthBarGroup.visible = true;
      this.hitStyle = 'stumble_back';
      this.injuryState = this.health <= 60 ? 'limping' : 'bruised';
      this.isLimping = this.injuryState === 'limping';
      this.hitFlinchTimer = 0.48;
      this.panicTimer = 7.5;
      this.knockVelX = nx * (2.8 + carSpeed * 0.50);
      this.knockVelZ = nz * (2.8 + carSpeed * 0.50);
      this.knockVelY = 0.95;
      this.redirectFromObstruction();
      return;
    }

    // Medium or high-speed impact: full physics knockdown with randomized tumble style!
    const isHeavy = carSpeed >= 10.5;
    const dmg = isHeavy
      ? 100
      : Math.round(Math.min(92, 42 + (carSpeed - 5.0) * 6.5));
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

    const launchSpeed = Math.min(8.5, Math.max(2.6, carSpeed * (0.52 + Math.random() * 0.12)));
    const sideJitter = (Math.random() - 0.5) * 0.28;
    const lx = nx - nz * sideJitter;
    const lz = nz + nx * sideJitter;
    const lLen = Math.hypot(lx, lz) || 1;
    this.knockVelX = (lx / lLen) * launchSpeed;
    this.knockVelZ = (lz / lLen) * launchSpeed;
    this.knockVelY = isHeavy
      ? Math.min(3.4, 1.55 + carSpeed * 0.13 + Math.random() * 0.35)
      : Math.min(2.3, 1.05 + carSpeed * 0.11 + Math.random() * 0.25);

    // Orient torso with physically clamped tumble velocities (no helicopter spinning)
    const yaw = Math.atan2(nx, nz);
    this.group.rotation.y = yaw;
    this.targetQuat.copy(this.group.quaternion);
    this.fallDir = this.hitStyle === 'side_spin' && Math.random() < 0.4 ? -1 : 1;
    this.tumblePitch = 0;
    this.tumbleRoll = 0;
    this.rig.root.rotation.order = 'YXZ';

    if (this.hitStyle === 'hood_flip') {
      this.tumblePitchVel = 3.6 + Math.random() * 0.8;
      this.tumbleRollVel = (Math.random() - 0.5) * 1.8;
      this.tumbleYawVel = (Math.random() - 0.5) * 1.4;
    } else if (this.hitStyle === 'side_spin') {
      const spinSign = Math.random() < 0.5 ? -1 : 1;
      this.tumblePitchVel = 1.8 + Math.random() * 0.9;
      this.tumbleRollVel = spinSign * (2.5 + Math.random() * 0.9);
      this.tumbleYawVel = spinSign * (1.5 + Math.random() * 0.7);
    } else {
      this.tumblePitchVel = 2.6 + Math.random() * 1.0;
      this.tumbleRollVel = (Math.random() - 0.5) * 1.2;
      this.tumbleYawVel = (Math.random() - 0.5) * 1.0;
    }
  }

  private tryAttachGLBVariant(modelPath: string): void {
    if (typeof window === 'undefined' || !window.location || !window.location.origin) return;
    let p = WalkingNPC.glbCache.get(modelPath);
    if (!p) {
      const loader = new GLTFLoader();
      p = new Promise<any>((resolve, reject) => {
        loader.load(modelPath, resolve, undefined, reject);
      });
      WalkingNPC.glbCache.set(modelPath, p);
    }
    p.then((gltf: any) => {
      if (!gltf?.scene) return;
      const cloned = SkeletonUtils.clone(gltf.scene);
      const scale = this.config.heightScale ?? 1.0;
      cloned.scale.setScalar(scale);
      cloned.rotation.y = 0;

      const tints = this.config.tintOverrides;
      this.glbShadowMeshes.length = 0;
      cloned.traverse((obj: any) => {
        obj.userData.walkingNpcId = this.config.id;
        if (!obj.isMesh) return;
        const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const oName = String(obj.name || '').toLowerCase();
        const isTinyFeature = oName.includes('eye') || oName.includes('lash') || oName.includes('teeth') || oName.includes('tongue') || oName.includes('mouth');
        obj.castShadow = !isTinyFeature;
        obj.receiveShadow = !isTinyFeature;
        if (!isTinyFeature) {
          this.glbShadowMeshes.push(obj);
        }
        const clonedMats = srcMats.map((src: any) => {
          if (!src) return src;
          const m = src.clone();
          const mName = String(m.name || '').toLowerCase();
          const key = `${oName} ${mName}`;
          m.metalness = Math.min(m.metalness ?? 0.0, 0.15);
          m.roughness = Math.max(m.roughness ?? 0.68, 0.44);
          if (m.map) m.color.setHex(0xFFFFFF);
          if (key.includes('hair') || key.includes('eyelash') || key.includes('eyelassh')) {
            m.side = THREE.DoubleSide;
            if (m.alphaMap || m.transparent || m.map) {
              m.alphaTest = key.includes('eyelash') || key.includes('eyelassh') ? 0.55 : 0.35;
              m.transparent = false;
              m.depthWrite = true;
            }
          }
          // Apply subtle per-NPC clothing/hair/skin tint multipliers (check mesh name first so shared atlases still tint cleanly!)
          if (tints) {
            const isTop = oName.includes('top') || oName.includes('shirt') || oName.includes('sweater') || oName.includes('collar') || oName.includes('coat') || oName.includes('jacket') || oName.includes('suit');
            const isBottom = oName.includes('bottom') || oName.includes('pant') || oName.includes('jean') || oName.includes('short') || oName.includes('trouser');
            const isShoe = oName.includes('shoe') || oName.includes('boot');
            const isHair = oName.includes('hair') || mName.includes('hair');
            if (tints.top !== undefined && (isTop || (!isBottom && !isShoe && !isHair && (mName.includes('top') || mName.includes('shirt'))))) {
              m.color.multiply(new THREE.Color(tints.top));
            } else if (tints.bottom !== undefined && (isBottom || (!isTop && !isShoe && !isHair && (mName.includes('bottom') || mName.includes('pant'))))) {
              m.color.multiply(new THREE.Color(tints.bottom));
            } else if (tints.shoes !== undefined && (isShoe || mName.includes('shoe'))) {
              m.color.multiply(new THREE.Color(tints.shoes));
            } else if (tints.hair !== undefined && isHair) {
              m.color.multiply(new THREE.Color(tints.hair));
            } else if (tints.skin !== undefined && oName.includes('body') && !isHair) {
              m.color.multiply(new THREE.Color(tints.skin));
            }
          }
          return m;
        });
        obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
      });

      // Keep rig.root transforms/tumbles/knockdowns intact; hide procedural body meshes inside it
      this.rig.torsoPivot.visible = false;
      this.rig.leftLegPivot.visible = false;
      this.rig.rightLegPivot.visible = false;
      this.rig.root.add(cloned);
      this.glbModel = cloned;

      if (gltf.animations && gltf.animations.length > 0) {
        this.glbMixer = new THREE.AnimationMixer(cloned);
        const anims: THREE.AnimationClip[] = gltf.animations;
        const findClip = (patterns: string[]) =>
          anims.find(c => patterns.some(pat => c.name.toLowerCase().includes(pat)));
        const idleClip =
          anims.find(c => c.name.toLowerCase() === 'idle') ||
          anims.find(c => {
            const n = c.name.toLowerCase();
            return n.includes('idle') && !n.includes('sit') && !n.includes('pistol');
          }) ||
          findClip(['stand', 'wait']) ||
          anims[0];
        const walkClip = findClip(['walk', 'stride']) || idleClip;
        const runClip = findClip(['run', 'sprint', 'jog']) || walkClip;
        this.glbActions = {
          Idle: this.glbMixer.clipAction(idleClip),
          Walk: this.glbMixer.clipAction(walkClip),
          Run: this.glbMixer.clipAction(runClip)
        };
        for (const k in this.glbActions) {
          const act = this.glbActions[k];
          act.enabled = true;
          act.setEffectiveWeight(k === 'Idle' ? 1 : 0);
          act.play();
        }
        this.glbCurrentAction = 'Idle';
      }
    }).catch(() => {
      // Silently stay on procedural rig when optional NPC GLB file isn't provided yet
    });
  }

  private playGlbAction(name: 'Idle' | 'Walk' | 'Run', speed?: number): void {
    if (!this.glbMixer || !this.glbActions[name]) return;
    if (name === 'Walk' && speed !== undefined) {
      this.glbActions.Walk.setEffectiveTimeScale(Math.max(0.55, Math.min(1.6, speed / this.glbWalkRefSpeed)));
    } else if (name === 'Run' && speed !== undefined) {
      this.glbActions.Run.setEffectiveTimeScale(Math.max(0.7, Math.min(1.45, speed / 3.6)));
    }
    if (this.glbCurrentAction === name) return;
    const prev = this.glbActions[this.glbCurrentAction];
    const next = this.glbActions[name];
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.time = Math.random() * 0.4;
    if (prev) prev.crossFadeTo(next, 0.22, true);
    this.glbCurrentAction = name;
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

    const texFabric = Textures.createFabricTexture(3, 3);
    const texDenim = Textures.createDenimTexture(3, 3);
    const texLeather = Textures.createLeatherTexture(2, 2);
    const texHair = Textures.createHairTexture(3, 2);

    const matTop = Textures.buildPBRMaterial({ color: p.top, roughness: 0.72, metalness: 0.04 }, texFabric, { normalStrength: 1.5, minRough: 0.70, maxRough: 0.94 });
    const matTopAccent = Textures.buildPBRMaterial({ color: p.topAccent, roughness: 0.68 }, texFabric, { normalStrength: 1.3, minRough: 0.64, maxRough: 0.90 });
    const matSkin = new THREE.MeshStandardMaterial({ color: p.skin, roughness: 0.58 });
    const matHair = Textures.buildPBRMaterial({ color: p.hair, roughness: 0.85 }, texHair, { normalStrength: 1.5, minRough: 0.68, maxRough: 0.92 });
    const matPants = Textures.buildPBRMaterial({ color: p.pants, roughness: 0.82 }, texDenim, { normalStrength: 1.6, minRough: 0.76, maxRough: 0.96 });
    const matShoes = Textures.buildPBRMaterial({ color: p.shoes, roughness: 0.42, metalness: 0.1 }, texLeather, { normalStrength: 1.5, minRough: 0.36, maxRough: 0.62 });
    const matAcc = Textures.buildPBRMaterial({ color: p.accessory, roughness: 0.55 }, texLeather, { normalStrength: 1.5, minRough: 0.46, maxRough: 0.74 });
    const matEye = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.3 });

    // 1. Torso (Multi-station parametric lofted human torso with anatomical shoulders/chest/waist, pivots at y = 0.74m)
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.74, 0);

    const torsoGeo = createTailoredTorsoGeo();
    const torsoMesh = new THREE.Mesh(torsoGeo, matTop);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    torsoPivot.add(torsoMesh);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.132, 0.075, 12), matTopAccent);
    collar.scale.set(1.0, 1.0, 0.66);
    collar.position.set(0, 0.315, 0.008);
    torsoPivot.add(collar);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.140, 0.142, 0.042, 14), matShoes);
    belt.scale.set(1.0, 1.0, 0.65);
    belt.position.set(0, -0.055, 0);
    torsoPivot.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.030, 0.016), matAcc);
    buckle.position.set(0, -0.055, 0.095);
    torsoPivot.add(buckle);

    if (cfg.archetype === 'courier') {
      const pack = new THREE.Mesh(createBeveledPackGeo(0.24, 0.30, 0.11, 0.04), matAcc);
      pack.position.set(0, 0.12, -0.15);
      pack.castShadow = true;
      torsoPivot.add(pack);
    } else if (cfg.archetype === 'commuter') {
      const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.16, 0.024), matTopAccent);
      shirt.position.set(0, 0.25, 0.098);
      torsoPivot.add(shirt);
    }

    // 2. Sculpted Anatomical Head & Layered Hair
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.42, 0);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.052, 0.08, 10), matSkin);
    neck.position.y = -0.02;
    headGroup.add(neck);

    const headMesh = new THREE.Mesh(createSculptedHeadGeo(), matSkin);
    headMesh.position.y = 0.075;
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    const hairTop = new THREE.Mesh(
      createSculptedHairGeo(),
      cfg.archetype === 'courier' ? matAcc : matHair
    );
    hairTop.position.set(0, 0.086, -0.004);
    hairTop.castShadow = true;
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
      const flatCap = new THREE.Mesh(new THREE.CylinderGeometry(0.104, 0.112, 0.042, 14), matTopAccent);
      flatCap.scale.set(0.95, 1.0, 1.14);
      flatCap.position.set(0, 0.165, 0.01);
      headGroup.add(flatCap);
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

    // 3. Jointed Arms (with deltoid shoulder caps & elbow spheres for seamless soft-body bends)
    const buildArm = (side: -1 | 1): { shoulder: THREE.Group; forearm: THREE.Group } => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.185, 0.30, 0);

      const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.049, 10, 8), matTop);
      deltoid.scale.set(1.05, 1.08, 0.96);
      deltoid.castShadow = true;
      shoulder.add(deltoid);

      const upperArm = new THREE.Mesh(createSculptedLimbGeo(0.044, 0.042, 0.035, 0.22), matTop);
      upperArm.position.y = -0.105;
      upperArm.castShadow = true;
      shoulder.add(upperArm);

      const forearm = new THREE.Group();
      forearm.position.set(0, -0.21, 0);

      const elbowCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 9, 7),
        cfg.archetype === 'courier' ? matSkin : matTop
      );
      elbowCap.castShadow = true;
      forearm.add(elbowCap);

      const lowerArm = new THREE.Mesh(
        createSculptedLimbGeo(0.036, 0.034, 0.025, 0.20),
        cfg.archetype === 'courier' ? matSkin : matTop
      );
      lowerArm.position.y = -0.095;
      lowerArm.castShadow = true;
      forearm.add(lowerArm);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), matSkin);
      hand.scale.set(0.92, 1.15, 0.72);
      hand.position.set(0, -0.20, 0);
      forearm.add(hand);

      shoulder.add(forearm);
      return { shoulder, forearm };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);

    if (cfg.archetype === 'commuter') {
      const briefcase = new THREE.Mesh(createBeveledPackGeo(0.045, 0.17, 0.23, 0.018), matAcc);
      briefcase.position.set(0.03, -0.27, 0);
      briefcase.castShadow = true;
      rightArm.forearm.add(briefcase);

      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 10, Math.PI), matShoes);
      handle.rotation.y = Math.PI / 2;
      handle.position.set(0.03, -0.185, 0);
      rightArm.forearm.add(handle);
    } else if (cfg.archetype === 'stroller') {
      const caneShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.010, 0.72, 8), matAcc);
      caneShaft.position.set(0.01, -0.50, 0.04);
      caneShaft.rotation.x = 0.08;
      rightArm.forearm.add(caneShaft);

      const caneHook = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.010, 6, 10, Math.PI), matAcc);
      caneHook.rotation.y = Math.PI / 2;
      caneHook.position.set(0.01, -0.145, 0.01);
      rightArm.forearm.add(caneHook);
    }

    torsoPivot.add(leftArm.shoulder);
    torsoPivot.add(rightArm.shoulder);
    root.add(torsoPivot);

    // 4. Jointed Legs (with hip caps & rounded knee spheres for realistic bent ragdoll poses)
    const buildLeg = (xOffset: number): { hip: THREE.Group; shin: THREE.Group } => {
      const hip = new THREE.Group();
      hip.position.set(xOffset, 0.66, 0);

      const hipCap = new THREE.Mesh(new THREE.SphereGeometry(0.060, 10, 8), matPants);
      hipCap.castShadow = true;
      hip.add(hipCap);

      const thigh = new THREE.Mesh(createSculptedLimbGeo(0.062, 0.058, 0.048, 0.30), matPants);
      thigh.position.y = -0.145;
      thigh.castShadow = true;
      hip.add(thigh);

      const shin = new THREE.Group();
      shin.position.set(0, -0.31, 0);

      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.048, 9, 7), matPants);
      kneeCap.castShadow = true;
      shin.add(kneeCap);

      const calf = new THREE.Mesh(createSculptedLimbGeo(0.049, 0.048, 0.036, 0.29), matPants);
      calf.position.y = -0.14;
      calf.castShadow = true;
      shin.add(calf);

      const shoe = new THREE.Mesh(createContouredShoeGeo(), matShoes);
      shoe.position.set(0, -0.305, 0.012);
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
    // Prefer switching to a truly different corner/route rather than bouncing back onto the same obstacle
    const oldCurrent = this.currentNodeId;
    const oldTarget = this.targetNodeId;
    this.currentNodeId = oldTarget;
    const alt = this.pickNextNode(this.currentNodeId, oldTarget);
    this.targetNodeId = alt !== oldCurrent ? alt : oldCurrent;
    this.previousNodeId = oldTarget;
    this.blockedTimer = 0;
    this.avoidLockTimer = 0;
    this.progressCheckTimer = 0;
  }

  /**
   * 9-ray context-steering evaluator: picks the clearest open walking direction around
   * poles, streetlights, trees, hydrants, parked cars, and pedestrians while favoring
   * forward route progress and maintaining hysteresis (`avoidSide`) so NPCs never oscillate.
   */
  private computeSmartSteerDir(
    goalDirX: number,
    goalDirZ: number,
    obstacles?: ObstacleInfo[],
    staticColliders?: BoundingBox2D[]
  ): { x: number; z: number; blocked: boolean; avoiding: boolean } {
    const angles = [0, 0.38, -0.38, 0.78, -0.78, 1.22, -1.22, 1.66, -1.66];
    const probeDist = 2.05;
    let bestScore = -Infinity;
    let bestX = goalDirX;
    let bestZ = goalDirZ;
    let centerClear = true;
    let chosenAngle = 0;

    for (let aIdx = 0; aIdx < angles.length; aIdx++) {
      const ang = angles[aIdx];
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const rx = goalDirX * cs - goalDirZ * sn;
      const rz = goalDirX * sn + goalDirZ * cs;

      let clearance = probeDist;

      // Evaluate clearance against nearby static colliders (poles, streetlights, trees, walls)
      if (staticColliders) {
        for (let i = 0; i < staticColliders.length; i++) {
          const b = staticColliders[i];
          if (b.minY !== undefined && this.position.y + this.height < b.minY) continue;
          if (b.maxY !== undefined && this.position.y > b.maxY) continue;
          const pad = this.radius + 0.14;
          const cx = (b.minX + b.maxX) * 0.5;
          const cz = (b.minZ + b.maxZ) * 0.5;
          const reach = Math.hypot((b.maxX - b.minX) * 0.5, (b.maxZ - b.minZ) * 0.5) + probeDist + pad;
          const dx = cx - this.position.x;
          const dz = cz - this.position.z;
          if (dx * dx + dz * dz > reach * reach) continue;

          // Sample 3 distances along the candidate feeler ray against expanded AABB
          for (const t of [0.55, 1.15, 1.85]) {
            const px = this.position.x + rx * t;
            const pz = this.position.z + rz * t;
            if (px > b.minX - pad && px < b.maxX + pad && pz > b.minZ - pad && pz < b.maxZ + pad) {
              if (t < clearance) clearance = t;
              break;
            }
          }
        }
      }

      // Evaluate clearance against other pedestrians & slow/parked vehicles (do NOT dodge fast moving cars)
      if (obstacles) {
        for (let i = 0; i < obstacles.length; i++) {
          const ob = obstacles[i];
          if (ob.kind === 'car' && (ob.speed ?? 0) >= 2.2) continue;
          const ox = ob.x - this.position.x;
          const oz = ob.z - this.position.z;
          const distSq = ox * ox + oz * oz;
          const maxR = ob.radius + this.radius + probeDist;
          if (distSq > maxR * maxR) continue;
          const proj = ox * rx + oz * rz;
          if (proj < 0 || proj > probeDist) continue;
          const perpSq = Math.max(0, distSq - proj * proj);
          const sep = ob.radius + this.radius + 0.24;
          if (perpSq < sep * sep && proj < clearance) {
            clearance = Math.max(0.15, proj);
          }
        }
      }

      if (aIdx === 0 && clearance < 1.35) {
        centerClear = false;
      }

      // Score: strongly prefer open clearance + forward alignment + locked side hysteresis
      const goalAlign = Math.cos(ang);
      const sideBias =
        this.avoidLockTimer > 0 && ang !== 0
          ? (Math.sign(ang) === this.avoidSide ? 0.28 : -0.18)
          : 0;
      const dangerPenalty = clearance < 0.72 ? -3.5 : (clearance < 1.3 ? -0.9 : 0);
      const score = clearance * 1.45 + goalAlign * 1.35 + sideBias + dangerPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestX = rx;
        bestZ = rz;
        chosenAngle = ang;
      }
    }

    if (!centerClear && chosenAngle !== 0 && this.avoidLockTimer <= 0) {
      this.avoidSide = Math.sign(chosenAngle) || 1;
      this.avoidLockTimer = 0.90;
    }

    return {
      x: bestX,
      z: bestZ,
      blocked: bestScore < -1.5,
      avoiding: !centerClear || Math.abs(chosenAngle) > 0.2
    };
  }

  /**
   * Melee punch / kick hit against an NPC with injury progression, knockback,
   * chance to knock down on kicks, and personality-driven fight-back / flee response!
   */
  /**
   * Re-hit ragdoll impulse for already downed/KO'd bodies:
   * Launches, tumbles, flips, flails limbs, and scrambles the settled ground pose
   * so cars, kicks, punches, and gunshots physically move bodies instead of leaving them frozen.
   */
  public applyDownedImpulse(dirX: number, dirZ: number, strength: number, flipBody: boolean = false) {
    if (!this.isDowned) return;
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    const clamped = Math.max(0.8, Math.min(10, strength));

    this.airborneBounced = false;
    this.downedFlailTimer = Math.min(0.65, 0.28 + clamped * 0.045);
    this.ragdollPoseSeed = Math.random();
    if (flipBody && Math.random() < 0.55) {
      this.fallDir = -this.fallDir;
    }

    // Clamp velocities instead of stacking unboundedly so passing cars give one crisp shove/roll
    const horiz = Math.min(5.2, 1.1 + clamped * 0.44);
    this.knockVelX = nx * horiz + (Math.random() - 0.5) * 0.7;
    this.knockVelZ = nz * horiz + (Math.random() - 0.5) * 0.7;
    this.knockVelY = Math.min(1.9, 0.55 + clamped * 0.14);

    const pSign = Math.random() < 0.5 ? 1 : -1;
    this.tumblePitchVel = Math.max(-3.6, Math.min(3.6, pSign * (1.2 + clamped * 0.22)));
    this.tumbleRollVel = Math.max(-3.0, Math.min(3.0, (Math.random() - 0.5) * (1.8 + clamped * 0.24)));
    this.tumbleYawVel = Math.max(-2.0, Math.min(2.0, (Math.random() - 0.5) * (1.2 + clamped * 0.16)));
    this.downedRehitCooldown = 0.65;
  }

  /**
   * Computes lowest world-space anatomical point on the articulated rig and
   * lifts rig.root so NO head, torso, shoulder, elbow, hand, hip, or knee ever sinks below groundY.
   */
  private clampRigAboveGround(groundY: number) {
    this.group.updateMatrixWorld(true);
    let minY = Infinity;
    const check = (obj: THREE.Object3D, padRadius: number) => {
      obj.getWorldPosition(this._jointWorldPos);
      const y = this._jointWorldPos.y - padRadius;
      if (y < minY) minY = y;
    };
    check(this.rig.torsoPivot, 0.14);
    check(this.rig.headGroup, 0.12);
    check(this.rig.leftArmPivot, 0.055);
    check(this.rig.rightArmPivot, 0.055);
    check(this.rig.leftForearmPivot, 0.048);
    check(this.rig.rightForearmPivot, 0.048);
    check(this.rig.leftLegPivot, 0.068);
    check(this.rig.rightLegPivot, 0.068);
    check(this.rig.leftShinPivot, 0.058);
    check(this.rig.rightShinPivot, 0.058);

    const targetMinY = groundY + 0.015;
    if (Number.isFinite(minY)) {
      if (minY < targetMinY) {
        this.rig.root.position.y += targetMinY - minY;
      } else if (this.position.y <= groundY + 0.015 && this.knockVelY <= 0 && minY > targetMinY + 0.04) {
        // Keep resting bodies flush with the asphalt instead of hovering
        this.rig.root.position.y = Math.max(0, this.rig.root.position.y - (minY - targetMinY));
      }
    }
  }

  public applyMeleeHit(
    dirX: number,
    dirZ: number,
    kind: 'punch' | 'kick'
  ): { hit: boolean; killed: boolean; knockedDown: boolean; retaliating: boolean; remainingHealth: number } {
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    const isKick = kind === 'kick';
    if (this.isDowned && this.injuryState === 'knocked_out') {
      this.applyDownedImpulse(nx, nz, isKick ? 5.2 : 2.6, isKick);
      return { hit: true, killed: false, knockedDown: false, retaliating: false, remainingHealth: 0 };
    }
    const dmg = isKick ? Math.round(26 + Math.random() * 10) : Math.round(15 + Math.random() * 8);
    this.health = Math.max(0, this.health - dmg);
    this.hitsTaken++;
    this.pauseTimer = 0;
    this.updateHealthBarVisual();

    const personality = this.config.personality ?? 'flee';
    if (this.health <= 0) {
      this.isDowned = true;
      this.isFightingBack = false;
      this.injuryState = 'knocked_out';
      this.hitStyle = isKick ? 'forward_tumble' : 'stumble_back';
      this.fallProgress = 0;
      this.fallDir = isKick ? 1 : -1;
      this.tumblePitch = 0;
      this.tumbleRoll = 0;
      this.tumblePitchVel = isKick ? 5.2 : -4.0;
      this.tumbleRollVel = (Math.random() - 0.5) * 3.0;
      this.tumbleYawVel = (Math.random() - 0.5) * 2.0;
      this.knockVelX = nx * (isKick ? 4.8 : 2.2);
      this.knockVelZ = nz * (isKick ? 4.8 : 2.2);
      this.knockVelY = isKick ? 2.1 : 0.8;
      this.radius = 0;
      this.height = 0.22;
      this.healthBarGroup.visible = false;
      return { hit: true, killed: true, knockedDown: true, retaliating: false, remainingHealth: 0 };
    }

    this.healthBarGroup.visible = true;
    this.injuredLegSide = Math.random() < 0.5 ? -1 : 1;
    if (this.health <= 55) {
      this.isLimping = true;
      this.injuryState = 'limping';
    } else if (this.injuryState === 'none') {
      this.injuryState = 'bruised';
    }

    // Decide whether NPC reverts back (fights) or flees in panic
    if (personality === 'fight') {
      this.isFightingBack = true;
    } else if (personality === 'cautious') {
      this.isFightingBack = this.health >= 30 && this.hitsTaken >= 1;
    } else {
      this.isFightingBack = false;
      this.panicTimer = 9.0;
      this.redirectFromObstruction();
    }

    // Kicks have a high chance to knock NPC down briefly before they push back up!
    if (isKick && (Math.random() < 0.65 || this.health <= 45)) {
      this.isDowned = true;
      this.fallProgress = 0;
      this.getUpProgress = 0;
      this.hitStyle = 'forward_tumble';
      this.fallDir = 1;
      this.tumblePitch = 0;
      this.tumbleRoll = 0;
      this.tumblePitchVel = 4.6;
      this.tumbleRollVel = (Math.random() - 0.5) * 2.2;
      this.knockVelX = nx * 4.5;
      this.knockVelZ = nz * 4.5;
      this.knockVelY = 1.9;
      this.stunnedTimer = 1.3 + Math.random() * 0.9;
      this.radius = 0;
      this.height = 0.22;
      return { hit: true, killed: false, knockedDown: true, retaliating: this.isFightingBack, remainingHealth: this.health };
    }

    this.hitFlinchTimer = isKick ? 0.42 : 0.30;
    this.knockVelX = nx * (isKick ? 3.2 : 1.7);
    this.knockVelZ = nz * (isKick ? 3.2 : 1.7);
    this.knockVelY = 0;
    return { hit: true, killed: false, knockedDown: false, retaliating: this.isFightingBack, remainingHealth: this.health };
  }

  public update(
    dt: number,
    groundHeightFn?: (x: number, z: number, currentY?: number) => number,
    obstacles?: ObstacleInfo[],
    staticColliders?: BoundingBox2D[],
    cameraPos?: THREE.Vector3,
    playerTargetPos?: THREE.Vector3,
    onAttackPlayer?: (npc: WalkingNPC, kind: 'punch' | 'kick', dirX: number, dirZ: number) => void
  ) {
    if (this.isDowned) {
      if (this.downedRehitCooldown > 0) this.downedRehitCooldown = Math.max(0, this.downedRehitCooldown - dt);
      if (this.downedFlailTimer > 0) this.downedFlailTimer = Math.max(0, this.downedFlailTimer - dt);
      this.fallProgress = Math.min(1, this.fallProgress + dt * 4.2);
      const t = 1 - Math.pow(1 - this.fallProgress, 2);
      const groundY = groundHeightFn ? groundHeightFn(this.position.x, this.position.z, this.position.y) : this.position.y;
      const inMotion =
        this.downedFlailTimer > 0.05 ||
        Math.abs(this.knockVelX) > 0.08 ||
        Math.abs(this.knockVelZ) > 0.08 ||
        Math.abs(this.knockVelY) > 0.08 ||
        this.position.y > groundY + 0.015;

      if (inMotion) {
        this.position.x += this.knockVelX * dt;
        this.position.z += this.knockVelZ * dt;
        this.knockVelY -= 15.0 * dt;
        this.position.y += this.knockVelY * dt;

        // Airborne ragdoll tumble rotation with realistic air drag & velocity clamps
        this.rig.root.rotation.order = 'YXZ';
        const airDamp = Math.exp(-1.8 * dt);
        const linAirDrag = Math.exp(-0.75 * dt);
        this.tumblePitchVel = Math.max(-4.4, Math.min(4.4, this.tumblePitchVel * airDamp));
        this.tumbleRollVel = Math.max(-3.4, Math.min(3.4, this.tumbleRollVel * airDamp));
        this.tumbleYawVel = Math.max(-2.2, Math.min(2.2, this.tumbleYawVel * airDamp));
        if (this.position.y > groundY + 0.04) {
          this.knockVelX *= linAirDrag;
          this.knockVelZ *= linAirDrag;
          this.tumblePitch += this.tumblePitchVel * dt;
          this.tumbleRoll += this.tumbleRollVel * dt;
          this.group.rotation.y += this.tumbleYawVel * dt;
        }

        if (this.position.y <= groundY) {
          this.position.y = groundY;
          if (!this.airborneBounced && this.knockVelY < -2.2) {
            // Crisp single bounce off asphalt
            this.airborneBounced = true;
            this.knockVelY = Math.min(1.6, -this.knockVelY * 0.24);
            this.knockVelX *= 0.62;
            this.knockVelZ *= 0.62;
            this.tumblePitchVel *= 0.30;
            this.tumbleRollVel *= 0.30;
            this.tumbleYawVel *= 0.25;
          } else {
            this.knockVelY = 0;
            const friction = Math.exp(-7.8 * dt);
            this.knockVelX *= friction;
            this.knockVelZ *= friction;
            const rotDamp = Math.exp(-10.5 * dt);
            this.tumblePitchVel *= rotDamp;
            this.tumbleRollVel *= rotDamp;
            this.tumbleYawVel *= rotDamp;
          }
        }
        this.resolveStaticColliders(staticColliders);

        // Smooth natural limb flail (moderate speed, zero frantic jitter)
        const flail = Math.sin(this.fallProgress * 9.5 + this.ragdollPoseSeed * 6.0) * 0.28;
        this.rig.leftArmPivot.rotation.set(-0.35 + flail, 0, -0.55 - Math.abs(flail) * 0.25);
        this.rig.rightArmPivot.rotation.set(-0.20 - flail, 0, 0.55 + Math.abs(flail) * 0.25);
        this.rig.leftForearmPivot.rotation.x = -0.65 - Math.abs(flail) * 0.35;
        this.rig.rightForearmPivot.rotation.x = -0.55 - Math.abs(flail) * 0.35;
        this.rig.leftLegPivot.rotation.set(0.22 - flail * 0.45, 0, -0.16);
        this.rig.rightLegPivot.rotation.set(-0.18 + flail * 0.45, 0, 0.16);
        this.rig.leftShinPivot.rotation.x = Math.max(0.15, 0.45 + flail * 0.4);
        this.rig.rightShinPivot.rotation.x = Math.max(0.15, 0.38 - flail * 0.4);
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

      // Real drive-over physics: cars roll OVER downed bodies (no hard sideways wall push-out!).
      // The vehicle's suspension climbs smoothly via WalkingNPCManager.getDownedBodyBumpHeight().
      let isUnderVehicle = false;
      if (obstacles) {
        for (let i = 0; i < obstacles.length; i++) {
          const ob = obstacles[i];
          if (ob.kind !== 'car') continue;
          const hw = (ob.halfWidth ?? 1.0) + 0.12;
          const hl = (ob.halfLength ?? 2.2) + 0.16;
          const h = ob.heading ?? 0;
          const fwdX = Math.sin(h);
          const fwdZ = Math.cos(h);
          const rightX = Math.cos(h);
          const rightZ = -Math.sin(h);
          const dx = this.position.x - ob.x;
          const dz = this.position.z - ob.z;
          const localX = dx * rightX + dz * rightZ;
          const localZ = dx * fwdX + dz * fwdZ;

          if (Math.abs(localX) < hw && Math.abs(localZ) < hl) {
            isUnderVehicle = true;
            const spd = ob.speed ?? 0;

            // Stunned (still alive) NPC gets knocked out when run over by a moving car!
            if (this.injuryState !== 'knocked_out' && spd >= 2.2) {
              this.health = 0;
              this.injuryState = 'knocked_out';
              this.stunnedTimer = Infinity;
              this.healthBarGroup.visible = false;
            }

            // Subtle tire-drag/twist as the wheels roll over the body (never launches/pushes away like a box)
            if (spd > 0.6 && this.downedRehitCooldown <= 0) {
              const vx = ob.vx ?? 0;
              const vz = ob.vz ?? 0;
              const vLen = Math.hypot(vx, vz) || 1;
              const dragAmt = Math.min(1.6, 0.35 + spd * 0.12);
              this.knockVelX = (vx / vLen) * dragAmt;
              this.knockVelZ = (vz / vLen) * dragAmt;
              this.tumbleRollVel = (Math.random() - 0.5) * 1.4;
              this.tumbleYawVel = (Math.random() - 0.5) * 1.1;
              this.ragdollPoseSeed = Math.random();
              this.downedFlailTimer = 0.28;
              this.downedRehitCooldown = 0.45;
            }
            break;
          }
        }
      }

      // Soft-body flattening under rolling tires/chassis, smoothly rebounding once the car passes clear
      const targetScaleY = isUnderVehicle ? 0.58 : 1.0;
      const scaleRate = Math.min(1, (isUnderVehicle ? 14.0 : 6.0) * dt);
      this.rig.root.scale.y += (targetScaleY - this.rig.root.scale.y) * scaleRate;

      // Smoothly settle body flat onto randomized ground pose (face-down, face-up, or side sprawl)
      const restPitch = this.fallDir * Math.PI * 0.48;
      const restRoll = (this.ragdollPoseSeed - 0.5) * 0.52;
      const settleRate = inMotion ? Math.min(1, 3.0 * dt) : Math.min(1, 9.0 * dt);
      if (inMotion && this.position.y > groundY + 0.08) {
        this.rig.root.rotation.set(this.tumblePitch, 0, this.tumbleRoll);
      } else {
        this.tumblePitch += (restPitch - this.tumblePitch) * settleRate;
        this.tumbleRoll += (restRoll - this.tumbleRoll) * settleRate;
        this.rig.root.rotation.set(this.tumblePitch, 0, this.tumbleRoll);

        // Soft-body relaxed limb settling + gentle breathing/writhing if stunned (still alive)
        const alive = this.injuryState !== 'knocked_out';
        const breath = alive ? Math.sin(this.idleCycle * 4.2 + this.ragdollPoseSeed * 6.0) : 0;
        const twitch = alive ? Math.sin(this.idleCycle * 7.5 + this.ragdollPoseSeed * 11.0) * 0.06 : 0;
        this.idleCycle += dt;

        const pose = this.ragdollPoseSeed < 0.33 ? 0 : this.ragdollPoseSeed < 0.66 ? 1 : 2;
        const limbBlend = Math.min(1, dt * 6.5);
        const lerpRot = (cur: number, tgt: number) => cur + (tgt - cur) * limbBlend;

        let lArmX = -0.35, lArmZ = -0.45, lForeX = -0.95;
        let rArmX = -0.15, rArmZ = 0.55, rForeX = -0.55;
        let lLegX = -0.30, lLegZ = -0.18, lShinX = 0.62;
        let rLegX = 0.08, rLegZ = 0.14, rShinX = 0.22;
        let torsoY = 0.12, headY = 0.45, headX = 0.12;

        if (pose === 0) {
          // Side/recovery sprawl: one arm bent across chest, one knee drawn up
          lArmX = -0.65; lArmZ = -0.28; lForeX = -1.25;
          rArmX = 0.20; rArmZ = 0.48; rForeX = -0.50;
          lLegX = -0.52; lLegZ = -0.22; lShinX = 0.88;
          rLegX = 0.05; rLegZ = 0.12; rShinX = 0.18;
          torsoY = 0.18; headY = 0.52; headX = 0.18;
        } else if (pose === 1) {
          // Face-down collapse: elbows bent forward/out, relaxed splayed knees
          lArmX = -0.95; lArmZ = -0.38; lForeX = -1.05;
          rArmX = -0.45; rArmZ = 0.42; rForeX = -0.82;
          lLegX = -0.12; lLegZ = -0.20; lShinX = 0.32;
          rLegX = -0.24; rLegZ = 0.22; rShinX = 0.48;
          torsoY = -0.12; headY = -0.58; headX = -0.12;
        } else {
          // Face-up limp rest: arms bent loosely at elbows, parted relaxed legs
          lArmX = -0.18; lArmZ = -0.42; lForeX = -0.68;
          rArmX = -0.32; rArmZ = 0.36; rForeX = -0.88;
          lLegX = -0.22; lLegZ = -0.24; lShinX = 0.36;
          rLegX = -0.14; rLegZ = 0.20; rShinX = 0.26;
          torsoY = 0.08; headY = 0.36; headX = 0.08;
        }

        this.rig.leftArmPivot.rotation.x = lerpRot(this.rig.leftArmPivot.rotation.x, lArmX + twitch);
        this.rig.leftArmPivot.rotation.z = lerpRot(this.rig.leftArmPivot.rotation.z, lArmZ);
        this.rig.leftForearmPivot.rotation.x = lerpRot(this.rig.leftForearmPivot.rotation.x, lForeX - twitch * 0.8);

        this.rig.rightArmPivot.rotation.x = lerpRot(this.rig.rightArmPivot.rotation.x, rArmX - twitch * 0.7);
        this.rig.rightArmPivot.rotation.z = lerpRot(this.rig.rightArmPivot.rotation.z, rArmZ);
        this.rig.rightForearmPivot.rotation.x = lerpRot(this.rig.rightForearmPivot.rotation.x, rForeX + twitch);

        this.rig.leftLegPivot.rotation.x = lerpRot(this.rig.leftLegPivot.rotation.x, lLegX);
        this.rig.leftLegPivot.rotation.z = lerpRot(this.rig.leftLegPivot.rotation.z, lLegZ);
        this.rig.leftShinPivot.rotation.x = lerpRot(this.rig.leftShinPivot.rotation.x, lShinX);

        this.rig.rightLegPivot.rotation.x = lerpRot(this.rig.rightLegPivot.rotation.x, rLegX);
        this.rig.rightLegPivot.rotation.z = lerpRot(this.rig.rightLegPivot.rotation.z, rLegZ);
        this.rig.rightShinPivot.rotation.x = lerpRot(this.rig.rightShinPivot.rotation.x, rShinX);

        this.rig.torsoPivot.rotation.y = lerpRot(this.rig.torsoPivot.rotation.y, torsoY);
        this.rig.torsoPivot.rotation.x = lerpRot(this.rig.torsoPivot.rotation.x, alive ? breath * 0.035 : 0);
        this.rig.torsoPivot.scale.set(
          1 + (alive ? breath * 0.025 : 0),
          1,
          1 + (alive ? breath * 0.045 : 0)
        );
        this.rig.headGroup.rotation.y = lerpRot(this.rig.headGroup.rotation.y, headY + twitch * 1.4);
        this.rig.headGroup.rotation.x = lerpRot(this.rig.headGroup.rotation.x, headX);
      }
      this.rig.root.position.y = isUnderVehicle ? 0.06 : 0.22 * t;
      this.group.position.copy(this.position);
      if (!isUnderVehicle) {
        this.clampRigAboveGround(groundY);
      }
      if (this.healthBarGroup.visible && cameraPos) {
        this.healthBarGroup.lookAt(cameraPos);
      }
      return;
    }

    if (this.healthBarGroup.visible && cameraPos) {
      this.healthBarGroup.lookAt(cameraPos);
    }

    // Smooth recovery push-up animation after surviving a medium car knockdown
    if (this.getUpProgress < 1) {
      this.getUpProgress = Math.min(1, this.getUpProgress + dt * 1.45);
      const u = 1 - this.getUpProgress;
      this.rig.root.scale.set(1, 1, 1);
      this.rig.torsoPivot.scale.set(1, 1, 1);
      this.rig.root.rotation.x = this.fallDir * Math.PI * 0.46 * u * u;
      this.rig.root.rotation.z *= (1 - dt * 6);
      this.rig.root.position.y = 0.14 * u;
      this.rig.torsoPivot.rotation.x = 0.55 * Math.sin(this.getUpProgress * Math.PI);
      this.rig.torsoPivot.rotation.y *= (1 - dt * 5);
      this.rig.headGroup.rotation.y *= (1 - dt * 5);
      this.rig.headGroup.rotation.x *= (1 - dt * 5);
      this.rig.leftArmPivot.rotation.set(-0.7 * u, 0, -0.35 * u);
      this.rig.rightArmPivot.rotation.set(-0.7 * u, 0, 0.35 * u);
      this.rig.leftForearmPivot.rotation.x = -0.6 * u;
      this.rig.rightForearmPivot.rotation.x = -0.6 * u;
      this.rig.leftShinPivot.rotation.x = 0.75 * Math.sin(this.getUpProgress * Math.PI) * u;
      this.rig.rightShinPivot.rotation.x = 0.55 * Math.sin(this.getUpProgress * Math.PI) * u;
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

    // Aggressive NPC fight-back / retaliate combat AI (chases player & throws animated punches/kicks!)
    if (this.isFightingBack && playerTargetPos) {
      const toPX = playerTargetPos.x - this.position.x;
      const toPZ = playerTargetPos.z - this.position.z;
      const distP = Math.hypot(toPX, toPZ);
      if (distP > 20.0) {
        this.isFightingBack = false;
      } else {
        const dirX = toPX / (distP || 1);
        const dirZ = toPZ / (distP || 1);
        this._dir.set(dirX, 0, dirZ);
        this._mat.lookAt(this._dir, this._origin, this.upAxis);
        this.targetQuat.setFromRotationMatrix(this._mat);
        this.group.quaternion.slerp(this.targetQuat, Math.min(1, 10.0 * dt));

        this.attackCooldown = Math.max(0, this.attackCooldown - dt);
        if (this.meleeAnimTimer > 0) {
          this.meleeAnimTimer = Math.max(0, this.meleeAnimTimer - dt);
          const mp = 1 - this.meleeAnimTimer / 0.32;
          const snap = Math.sin(mp * Math.PI);
          if (this.meleeAnimType === 'kick') {
            this.rig.torsoPivot.rotation.set(-0.26 * snap, -0.18 * snap, 0);
            this.rig.rightLegPivot.rotation.set(-1.28 * snap, 0, 0.1);
            this.rig.leftArmPivot.rotation.set(-0.5 * snap, 0, -0.5 * snap);
            this.rig.rightArmPivot.rotation.set(0.35 * snap, 0, 0.5 * snap);
          } else {
            this.rig.torsoPivot.rotation.set(0.14 * snap, -0.38 * snap, 0);
            this.rig.rightArmPivot.rotation.set(-1.45 * snap, -0.15 * snap, 0.08 * snap);
            this.rig.rightForearmPivot.rotation.set(-0.12 * snap, 0, 0);
            this.rig.leftArmPivot.rotation.set(-0.85 * snap, 0.25 * snap, -0.18 * snap);
            this.rig.leftForearmPivot.rotation.set(-1.35 * snap, 0, 0);
          }
          if (this.meleeAnimTimer <= 0) this.meleeAnimType = 'none';
        } else if (distP > 1.25) {
          // Close the gap to the player at brisk jog (slower if injured & limping)
          const chaseSpeed = this.isLimping ? 2.1 : 3.25;
          this.position.x += dirX * chaseSpeed * dt;
          this.position.z += dirZ * chaseSpeed * dt;
          this.resolveStaticColliders(staticColliders);
          this.walkCycle += 9.0 * dt;
          const swing = Math.sin(this.walkCycle) * 0.48;
          this.rig.leftLegPivot.rotation.set(swing, 0, 0);
          this.rig.rightLegPivot.rotation.set(-swing, 0, 0);
          this.rig.leftArmPivot.rotation.set(-0.75 - swing * 0.25, 0.2, -0.2);
          this.rig.rightArmPivot.rotation.set(-0.75 + swing * 0.25, -0.2, 0.2);
          this.rig.leftForearmPivot.rotation.set(-1.25, 0, 0);
          this.rig.rightForearmPivot.rotation.set(-1.25, 0, 0);
          this.rig.torsoPivot.rotation.set(0.14, Math.cos(this.walkCycle) * 0.05, 0);
        } else if (this.attackCooldown <= 0) {
          const kind: 'punch' | 'kick' = Math.random() < 0.34 ? 'kick' : 'punch';
          this.meleeAnimType = kind;
          this.meleeAnimTimer = 0.32;
          this.attackCooldown = 1.15 + Math.random() * 0.65;
          onAttackPlayer?.(this, kind, dirX, dirZ);
        }
        if (groundHeightFn) {
          this.position.y = groundHeightFn(this.position.x, this.position.z, this.position.y);
        }
        this.group.position.copy(this.position);
        return;
      }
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
    const arrivalDist = this.avoidLockTimer > 0 ? 1.35 : 0.85;

    if (dist < arrivalDist) {
      const arrivedId = this.targetNodeId;
      this.previousNodeId = this.currentNodeId;
      this.currentNodeId = arrivedId;
      this.targetNodeId = this.pickNextNode(arrivedId, this.previousNodeId);
      this.blockedTimer = 0;
      this.avoidLockTimer = 0;
      this.progressCheckTimer = 0;
      if (Math.random() < 0.22) {
        this.pauseTimer = 0.45 + Math.random() * 0.95;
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
    if (this.avoidLockTimer > 0) this.avoidLockTimer = Math.max(0, this.avoidLockTimer - dt);
    if (this.stuckEscapeTimer > 0) this.stuckEscapeTimer = Math.max(0, this.stuckEscapeTimer - dt);

    // Accurate vehicle OBB collision / knock-down + close pedestrian hard-block check
    if (!isPaused && steerLen > 0.001 && obstacles) {
      for (let i = 0; i < obstacles.length; i++) {
        const ob = obstacles[i];
        const ox = ob.x - this.position.x;
        const oz = ob.z - this.position.z;
        const distSq = ox * ox + oz * oz;
        const minSep = ob.radius + this.radius;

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
            if (vMag >= 2.2) {
              const vx = ob.vx ?? pushNx * vMag;
              const vz = ob.vz ?? pushNz * vMag;
              const hitDirX = vx * 0.72 + pushNx * Math.max(1.0, vMag * 0.35);
              const hitDirZ = vz * 0.72 + pushNz * Math.max(1.0, vMag * 0.35);
              this.applyVehicleHit(hitDirX, hitDirZ, vMag);
              return;
            }
          }
          continue;
        }

        // Only hold position if player stands dead-center right in front (< 0.85m)
        const proj = ox * steerX + oz * steerZ;
        if (ob.kind === 'player' && proj > 0 && proj < ob.radius + this.radius + 0.32) {
          const perpSq = Math.max(0, distSq - proj * proj);
          if (perpSq < (ob.radius + 0.24) * (ob.radius + 0.24)) {
            hardBlocked = true;
            avoidWeight = 1.0;
          }
        }
      }
    }

    if (hardBlocked) {
      this.blockedTimer += dt;
      if (this.blockedTimer > 0.95) {
        this.redirectFromObstruction();
      }
    } else {
      this.blockedTimer = Math.max(0, this.blockedTimer - dt * 2.0);
    }

    if (!isPaused && !hardBlocked && steerLen > 0.001) {
      // 9-ray context steering smoothly threads around poles, streetlights, trees, parked cars & people!
      let targetMoveX = steerX;
      let targetMoveZ = steerZ;
      if (this.stuckEscapeTimer > 0) {
        targetMoveX = this.stuckEscapeDirX;
        targetMoveZ = this.stuckEscapeDirZ;
      } else {
        const smart = this.computeSmartSteerDir(steerX, steerZ, obstacles, staticColliders);
        targetMoveX = smart.x;
        targetMoveZ = smart.z;
        if (smart.avoiding) avoidWeight = 0.6;
        if (smart.blocked) {
          this.blockedTimer += dt * 1.6;
        }
      }

      // Exponential steering smoothing prevents robotic snapping or left-right jitter
      if (Math.hypot(this.steerSmoothX, this.steerSmoothZ) < 0.01) {
        this.steerSmoothX = targetMoveX;
        this.steerSmoothZ = targetMoveZ;
      } else {
        const sRate = Math.min(1.0, (avoidWeight > 0 ? 11.0 : 7.5) * dt);
        this.steerSmoothX += (targetMoveX - this.steerSmoothX) * sRate;
        this.steerSmoothZ += (targetMoveZ - this.steerSmoothZ) * sRate;
      }
      const smLen = Math.hypot(this.steerSmoothX, this.steerSmoothZ) || 1;
      const moveX = this.steerSmoothX / smLen;
      const moveZ = this.steerSmoothZ / smLen;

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

      // Immediate tangential slide + progress monitor guarantees zero permanent pole/corner sticking
      const actualMoved = Math.hypot(this.position.x - prevX, this.position.z - prevZ);
      if (actualMoved < step * 0.25) {
        this.blockedTimer += dt * 2.0;
        if (this.stuckEscapeTimer <= 0) {
          this.avoidSide = -this.avoidSide;
          this.avoidLockTimer = 1.0;
          this.stuckEscapeDirX = -steerZ * this.avoidSide;
          this.stuckEscapeDirZ = steerX * this.avoidSide;
          this.stuckEscapeTimer = 0.50;
        }
        if (this.blockedTimer > 0.85) {
          this.redirectFromObstruction();
        }
      }

      this.progressCheckTimer += dt;
      if (this.progressCheckTimer >= 0.70) {
        const netMoved = Math.hypot(this.position.x - this.lastProgressX, this.position.z - this.lastProgressZ);
        this.lastProgressX = this.position.x;
        this.lastProgressZ = this.position.z;
        this.progressCheckTimer = 0;
        if (netMoved < 0.32 && !hardBlocked) {
          this.avoidSide = -this.avoidSide;
          this.avoidLockTimer = 1.1;
          this.stuckEscapeDirX = -steerZ * this.avoidSide;
          this.stuckEscapeDirZ = steerX * this.avoidSide;
          this.stuckEscapeTimer = 0.65;
          this.steerSmoothX = this.stuckEscapeDirX;
          this.steerSmoothZ = this.stuckEscapeDirZ;
        }
      }

      this._dir.set(moveX, 0, moveZ);
      this._mat.lookAt(this._dir, this._origin, this.upAxis);
      this.targetQuat.setFromRotationMatrix(this._mat);
      this.group.quaternion.slerp(this.targetQuat, Math.min(1, 8.0 * dt));

      if (this.glbMixer) {
        this.playGlbAction(activeSpeed > 2.35 ? 'Run' : 'Walk', activeSpeed);
        const camDistSq = cameraPos
          ? (this.position.x - cameraPos.x) ** 2 + (this.position.z - cameraPos.z) ** 2
          : 0;
        const shouldCast = camDistSq <= 24 * 24;
        if (shouldCast !== this.glbShadowsOn) {
          this.glbShadowsOn = shouldCast;
          for (let s = 0; s < this.glbShadowMeshes.length; s++) {
            this.glbShadowMeshes[s].castShadow = shouldCast;
          }
        }
        // Distance-based skinning LOD: full rate <=18m, ~20Hz at 18-34m, ~10Hz beyond 34m
        this.glbAnimAccum += dt;
        const minStep = camDistSq > 34 * 34 ? 0.10 : (camDistSq > 18 * 18 ? 0.05 : 0);
        if (this.glbAnimAccum >= minStep) {
          this.glbMixer.update(this.glbAnimAccum);
          this.glbAnimAccum = 0;
        }
      }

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
      if (this.glbMixer) {
        this.playGlbAction('Idle');
        const camDistSq = cameraPos
          ? (this.position.x - cameraPos.x) ** 2 + (this.position.z - cameraPos.z) ** 2
          : 0;
        const shouldCast = camDistSq <= 24 * 24;
        if (shouldCast !== this.glbShadowsOn) {
          this.glbShadowsOn = shouldCast;
          for (let s = 0; s < this.glbShadowMeshes.length; s++) {
            this.glbShadowMeshes[s].castShadow = shouldCast;
          }
        }
        this.glbAnimAccum += dt;
        const minStep = camDistSq > 30 * 30 ? 0.12 : (camDistSq > 16 * 16 ? 0.06 : 0.025);
        if (this.glbAnimAccum >= minStep) {
          this.glbMixer.update(this.glbAnimAccum);
          this.glbAnimAccum = 0;
        }
      }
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
  private readonly _cullSphere = new THREE.Sphere();
  public liveAgentRadius: number = 58;
  public sleepAgentRadius: number = 70;
  public activeAgentCount: number = 0;
  private remoteTargets = new Map<string, { x: number; z: number; yaw: number; isDowned: boolean; isFighting: boolean }>();
  public isRemoteControlled: boolean = false;

  constructor(scene: THREE.Scene) {
    const configs: WalkingNPCConfig[] = [
      {
        id: 'npc_commuter_claire',
        name: 'Claire Moreau',
        archetype: 'commuter',
        personality: 'flee',
        walkSpeed: 1.55,
        startNodeId: 'NW_SW',
        laneOffset: 0.22,
        modelPath: '/models/npcs/kate.glb',
        heightScale: 0.98,
        tintOverrides: { top: 0x8EB6E8, bottom: 0x64748B, hair: 0x7A543B, shoes: 0x475569 },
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
        personality: 'fight',
        walkSpeed: 2.15,
        startNodeId: 'SW_NE',
        laneOffset: -0.22,
        modelPath: '/models/npcs/james.glb',
        heightScale: 1.01,
        tintOverrides: { top: 0x8CE0D6, bottom: 0x7C90A4 },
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
        personality: 'cautious',
        walkSpeed: 1.15,
        startNodeId: 'NE_SW',
        laneOffset: 0.18,
        modelPath: '/models/npcs/leonard.glb',
        heightScale: 0.99,
        tintOverrides: { top: 0xA8C686, bottom: 0xB6ABA0, hair: 0xD8DDE3, shoes: 0x7A5536 },
        palette: {
          skin: 0xF1C7A5,
          hair: 0xCBD5E1,
          top: 0x4D7C0F,
          topAccent: 0x78350F,
          pants: 0x78716C,
          shoes: 0x451A03,
          accessory: 0x5C3317
        }
      },
      {
        id: 'npc_runner_sofia',
        name: 'Sofia Lindqvist',
        archetype: 'courier',
        personality: 'fight',
        walkSpeed: 2.45,
        startNodeId: 'NW_NE',
        laneOffset: 0.20,
        modelPath: '/models/npcs/kate.glb',
        heightScale: 1.02,
        tintOverrides: { top: 0xF294A8, bottom: 0x73829A, hair: 0xB86A35, shoes: 0xE2E8F0 },
        palette: {
          skin: 0xF0C9A9,
          hair: 0xB45309,
          top: 0xE11D48,
          topAccent: 0xFFE4E6,
          pants: 0x1E293B,
          shoes: 0xF8FAFC,
          accessory: 0x334155
        }
      },
      {
        id: 'npc_mechanic_marcus',
        name: 'Marcus Bell',
        archetype: 'commuter',
        personality: 'fight',
        walkSpeed: 1.48,
        startNodeId: 'SW_SW',
        laneOffset: 0.16,
        modelPath: '/models/npcs/james.glb',
        heightScale: 1.06,
        tintOverrides: { top: 0x7B8CA6, bottom: 0x5C6B7E, skin: 0xB89172 },
        palette: {
          skin: 0x8D5524,
          hair: 0x111827,
          top: 0x1E293B,
          topAccent: 0x38BDF8,
          pants: 0x0F172A,
          shoes: 0x3F2712,
          accessory: 0x64748B
        }
      },
      {
        id: 'npc_artist_elena',
        name: 'Elena Rostova',
        archetype: 'commuter',
        personality: 'flee',
        walkSpeed: 1.38,
        startNodeId: 'SE_NW',
        laneOffset: -0.18,
        modelPath: '/models/npcs/kate.glb',
        heightScale: 0.95,
        tintOverrides: { top: 0xF5C97A, bottom: 0x8C8278, hair: 0x4A3728, shoes: 0x92623D },
        palette: {
          skin: 0xF3D2B8,
          hair: 0x292524,
          top: 0xD97706,
          topAccent: 0xFEF3C7,
          pants: 0x3F3F46,
          shoes: 0x7C2D12,
          accessory: 0x991B1B
        }
      },
      {
        id: 'npc_skater_devon',
        name: 'Devon Brooks',
        archetype: 'courier',
        personality: 'cautious',
        walkSpeed: 1.95,
        startNodeId: 'SE_SE',
        laneOffset: 0.22,
        modelPath: '/models/npcs/leonard.glb',
        heightScale: 1.04,
        tintOverrides: { top: 0x8A98E8, bottom: 0x5B6478, hair: 0x3A3532, skin: 0xC99F7E },
        palette: {
          skin: 0xA8704A,
          hair: 0x1C1917,
          top: 0x4F46E5,
          topAccent: 0xE0E7FF,
          pants: 0x475569,
          shoes: 0x0F172A,
          accessory: 0xF97316
        }
      },
      {
        id: 'npc_shopkeeper_mei',
        name: 'Mei-Ling Zhou',
        archetype: 'stroller',
        personality: 'flee',
        walkSpeed: 1.28,
        startNodeId: 'NE_NW',
        laneOffset: -0.20,
        modelPath: '/models/npcs/kate.glb',
        heightScale: 0.93,
        tintOverrides: { top: 0xD6829A, bottom: 0x526074, hair: 0x26262C, shoes: 0x6B4B34 },
        palette: {
          skin: 0xEAD0B3,
          hair: 0x18181B,
          top: 0x9F1239,
          topAccent: 0xFDE68A,
          pants: 0x1E293B,
          shoes: 0x451A03,
          accessory: 0xCA8A04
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

  /**
   * Returns a smooth rounded bump height (0..0.18 m) over any downed NPC body so
   * vehicle wheels/suspension physically climb up, jolt, and roll over bodies on the road.
   */
  public getDownedBodyBumpHeight(x: number, z: number): number {
    let maxBump = 0;
    const bumpRadius = 0.68;
    const bumpRadiusSq = bumpRadius * bumpRadius;
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (!npc.isDowned) continue;
      const dx = x - npc.position.x;
      const dz = z - npc.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq >= bumpRadiusSq) continue;
      const dist = Math.sqrt(dSq);
      const u = dist / bumpRadius; // 0 at torso center -> 1 at outer edge
      const h = 0.18 * (0.5 + 0.5 * Math.cos(u * Math.PI));
      if (h > maxBump) maxBump = h;
    }
    return maxBump;
  }

  public getNpcById(id: string): WalkingNPC | undefined {
    return this.npcs.find(n => n.config.id === id);
  }

  public onNpcMeleeHit: ((npc: WalkingNPC, kind: 'punch' | 'kick', dirX: number, dirZ: number) => void) | null = null;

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
    cameraPos?: THREE.Vector3,
    colliderQuery?: (x: number, z: number, radius: number) => BoundingBox2D[],
    frustum?: THREE.Frustum,
    occlusionCuller?: { isEntityOccluded(pos: THREE.Vector3, radius: number, height: number): boolean }
  ) {
    let liveCount = 0;
    const focusX = playerPos?.x ?? cameraPos?.x;
    const focusZ = playerPos?.z ?? cameraPos?.z;
    const useDistanceSleep = focusX !== undefined && focusZ !== undefined;
    const sleepSq = this.sleepAgentRadius * this.sleepAgentRadius;
    const wakeSq = this.liveAgentRadius * this.liveAgentRadius;

    for (let i = 0; i < this.npcs.length; i++) {
      const self = this.npcs[i];

      // Phase P5: Guest interpolates host-authoritative NPC transforms smoothly instead of running separate AI
      if (this.isRemoteControlled) {
        const tgt = this.remoteTargets.get(self.config.id);
        if (tgt) {
          const lerpT = Math.min(1, dt * 10);
          self.position.x += (tgt.x - self.position.x) * lerpT;
          self.position.z += (tgt.z - self.position.z) * lerpT;
          if (groundHeightFn) {
            self.position.y = groundHeightFn(self.position.x, self.position.z, self.position.y);
          }
          self.group.position.copy(self.position);
          let dy = tgt.yaw - self.group.rotation.y;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          self.group.rotation.y += dy * lerpT;
          self.isDowned = tgt.isDowned;
          self.isFightingBack = tgt.isFighting;
          self.group.visible = true;
          liveCount++;
        }
        continue;
      }

      // Phase P4: Collapse far non-combatant NPCs into cheap visibility-culled state (zero feeler rays/rig anims)
      if (useDistanceSleep && !self.isFightingBack && !self.isDowned) {
        const dx = self.position.x - focusX;
        const dz = self.position.z - focusZ;
        const dSq = dx * dx + dz * dz;
        const limitSq = self.group.visible ? sleepSq : wakeSq;
        if (dSq > limitSq) {
          self.group.visible = false;
          continue;
        }
        // Lightweight camera-frustum cull: skip off-camera NPC AI/rig animation beyond close interaction radius
        if (frustum && dSq > 14 * 14) {
          this._cullSphere.set(self.position, 2.2);
          if (!frustum.intersectsSphere(this._cullSphere)) {
            self.group.visible = false;
            continue;
          }
        }
        // Conservative building-wall occlusion cull: skip NPCs hidden behind opaque buildings (>10m away)
        if (occlusionCuller && dSq > 10 * 10 && occlusionCuller.isEntityOccluded(self.position, 0.45, 1.85)) {
          self.group.visible = false;
          continue;
        }
        self.group.visible = true;
      } else if (!self.group.visible) {
        self.group.visible = true;
      }
      liveCount++;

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

      const npcCols = colliderQuery
        ? colliderQuery(self.position.x, self.position.z, 4.5)
        : staticColliders;
      self.update(dt, groundHeightFn, this._obstacles, npcCols, cameraPos, playerPos, this.onNpcMeleeHit ?? undefined);
    }
    this.activeAgentCount = liveCount;
  }

  /**
   * Phase P5 (Host): Returns compact quantized tuples ONLY for NPCs within `radius` metres of the guest.
   */
  public getNpcNetTuples(nearX: number, nearZ: number, radius: number = 128): NpcNetTuple[] {
    const out: NpcNetTuple[] = [];
    const rSq = radius * radius;
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      const dx = npc.position.x - nearX;
      const dz = npc.position.z - nearZ;
      if (dx * dx + dz * dz > rSq) continue;
      out.push(
        encodeNpcTuple(
          npc.config.id,
          npc.position.x,
          npc.position.z,
          npc.group.rotation.y,
          npc.isDowned,
          npc.isFightingBack
        )
      );
    }
    return out;
  }

  /**
   * Phase P5 (Guest): Queues decoded host-authoritative NPC targets for smooth interpolation.
   */
  public applyRemoteNpcSync(entries: NpcNetTuple[]): void {
    this.isRemoteControlled = true;
    for (let i = 0; i < entries.length; i++) {
      const d = decodeNpcTuple(entries[i]);
      this.remoteTargets.set(d.id, d);
    }
  }

  public setRemoteControlled(enabled: boolean): void {
    this.isRemoteControlled = enabled;
    if (!enabled) {
      this.remoteTargets.clear();
    }
  }
}

import * as THREE from 'three';
import { BoundingBox2D } from './PlayerCharacter';
import { WORLD_BOUNDS } from './MountainOffroad';
import { Textures } from './Textures';

export type CarBodyType = 'sedan' | 'suv' | 'endeavour' | 'hatchback' | 'motorcycle' | 'sportbike';
export type GlassZone = 'front' | 'rear' | 'left' | 'right';
export type GlassState = 0 | 1 | 2; // 0 = intact, 1 = cracked, 2 = broken/shattered
export type HeadlightSide = 'left' | 'right';
export type LampState = 0 | 1 | 2; // 0 = intact, 1 = cracked/dimmed, 2 = smashed/dead

interface CornerLampSlot {
  mesh: THREE.Mesh | null;
  mat: THREE.MeshStandardMaterial | null;
  bezel: THREE.Object3D | null;
  bezelBasePos: THREE.Vector3;
  bezelBaseRot: THREE.Euler;
  blinker: THREE.Mesh | null;
  blinkerMat: THREE.MeshStandardMaterial | null;
  damage: number;
  state: LampState;
}

export interface CarSpecs {
  mass: number;
  wheelRadius: number;
  wheelBase: number;
  trackHalfWidth: number;
  halfWidth: number;
  halfLength: number;
  collisionRadius: number;
  height: number;
  exitOffset: number;
  maxForwardSpeed: number;
  maxReverseSpeed: number;
  acceleration: number;
  reverseAccel: number;
  brakeDecel: number;
  rollingDrag: number;
  aeroDrag: number;
  maxSteerAngle: number;
  maxLatAccel: number;
  steerRate: number;
  steerReturnRate: number;
  springK: number;
  damperC: number;
  pitchK: number;
  pitchC: number;
  rollK: number;
  rollC: number;
}

export const CAR_SPECS: Record<CarBodyType, CarSpecs> = {
  sedan: {
    mass: 1450,
    wheelRadius: 0.34,
    wheelBase: 2.44,
    trackHalfWidth: 0.92,
    halfWidth: 0.93,
    halfLength: 2.08,
    collisionRadius: 1.05,
    height: 2.0,
    exitOffset: 1.75,
    maxForwardSpeed: 22.0,
    maxReverseSpeed: -5.5,
    acceleration: 10.6,
    reverseAccel: 5.8,
    brakeDecel: 15.5,
    rollingDrag: 0.55,
    aeroDrag: 0.0056,
    maxSteerAngle: 0.52,
    maxLatAccel: 9.5,
    steerRate: 1.55,
    steerReturnRate: 2.7,
    springK: 145.0,
    damperC: 16.0,
    pitchK: 115.0,
    pitchC: 14.0,
    rollK: 125.0,
    rollC: 14.5
  },
  suv: {
    mass: 2150,
    wheelRadius: 0.41,
    wheelBase: 2.68,
    trackHalfWidth: 0.98,
    halfWidth: 1.00,
    halfLength: 2.20,
    collisionRadius: 1.12,
    height: 2.25,
    exitOffset: 1.88,
    maxForwardSpeed: 24.5,
    maxReverseSpeed: -5.4,
    acceleration: 11.4,
    reverseAccel: 5.8,
    brakeDecel: 16.5,
    rollingDrag: 0.56,
    aeroDrag: 0.0056,
    maxSteerAngle: 0.52,
    maxLatAccel: 10.6,
    steerRate: 1.65,
    steerReturnRate: 3.0,
    springK: 148.0,
    damperC: 16.8,
    pitchK: 122.0,
    pitchC: 15.2,
    rollK: 132.0,
    rollC: 16.0
  },
  endeavour: {
    mass: 2580,
    wheelRadius: 0.44,
    wheelBase: 2.96,
    trackHalfWidth: 1.05,
    halfWidth: 1.07,
    halfLength: 2.48,
    collisionRadius: 1.24,
    height: 2.38,
    exitOffset: 1.98,
    maxForwardSpeed: 25.5,
    maxReverseSpeed: -5.6,
    acceleration: 11.8,
    reverseAccel: 6.0,
    brakeDecel: 17.0,
    rollingDrag: 0.58,
    aeroDrag: 0.0058,
    maxSteerAngle: 0.50,
    maxLatAccel: 10.4,
    steerRate: 1.60,
    steerReturnRate: 2.9,
    springK: 158.0,
    damperC: 18.0,
    pitchK: 128.0,
    pitchC: 16.0,
    rollK: 145.0,
    rollC: 17.5
  },
  hatchback: {
    mass: 1050,
    wheelRadius: 0.30,
    wheelBase: 1.96,
    trackHalfWidth: 0.82,
    halfWidth: 0.81,
    halfLength: 1.61,
    collisionRadius: 0.90,
    height: 1.85,
    exitOffset: 1.55,
    maxForwardSpeed: 20.0,
    maxReverseSpeed: -5.5,
    acceleration: 11.2,
    reverseAccel: 6.0,
    brakeDecel: 16.5,
    rollingDrag: 0.50,
    aeroDrag: 0.0068,
    maxSteerAngle: 0.58,
    maxLatAccel: 9.8,
    steerRate: 1.75,
    steerReturnRate: 2.9,
    springK: 165.0,
    damperC: 17.5,
    pitchK: 130.0,
    pitchC: 15.0,
    rollK: 140.0,
    rollC: 15.5
  },
  motorcycle: {
    mass: 215,
    wheelRadius: 0.31,
    wheelBase: 1.44,
    trackHalfWidth: 0.0, // Single-track inline front & rear wheels
    halfWidth: 0.38,
    halfLength: 1.06,
    collisionRadius: 0.48,
    height: 1.24,
    exitOffset: 0.98,
    maxForwardSpeed: 27.0,
    maxReverseSpeed: -2.4,
    acceleration: 13.8,
    reverseAccel: 3.6,
    brakeDecel: 17.5,
    rollingDrag: 0.42,
    aeroDrag: 0.0050,
    maxSteerAngle: 0.60,
    maxLatAccel: 10.5,
    steerRate: 1.90,
    steerReturnRate: 3.2,
    springK: 135.0,
    damperC: 12.5,
    pitchK: 95.0,
    pitchC: 11.5,
    rollK: 110.0,
    rollC: 13.0
  },
  sportbike: {
    mass: 238,
    wheelRadius: 0.31,
    wheelBase: 1.45,
    trackHalfWidth: 0.0, // Single-track inline front & rear wheels
    halfWidth: 0.37,
    halfLength: 1.05,
    collisionRadius: 0.48,
    height: 1.18,
    exitOffset: 0.98,
    maxForwardSpeed: 37.5,
    maxReverseSpeed: -2.2,
    acceleration: 18.8,
    reverseAccel: 3.4,
    brakeDecel: 20.5,
    rollingDrag: 0.40,
    aeroDrag: 0.0038,
    maxSteerAngle: 0.54,
    maxLatAccel: 12.6,
    steerRate: 2.05,
    steerReturnRate: 3.5,
    springK: 155.0,
    damperC: 14.5,
    pitchK: 112.0,
    pitchC: 13.0,
    rollK: 128.0,
    rollC: 14.2
  }
};

export interface CarConfig {
  id: string;
  name: string;
  bodyType?: CarBodyType;
  model: THREE.Group;
  position: [number, number, number];
  heading: number; // Radians: 0 faces +Z, Math.PI faces -Z, Math.PI/2 faces +X
}

/**
 * LAYER 2: DRIVABLE TOWN VEHICLE WITH 4-CORNER SPRING-DAMPER SUSPENSION
 * Implements:
 *  - Independent 4-wheel terrain contact sampling (FL, FR, RL, RR)
 *  - Hooke's Law spring + viscous damper ODE for vertical heave, pitch, and body roll
 *  - Weight transfer squat on acceleration, nose-dive on braking, outward roll in corners
 *  - Independent wheel hub vertical travel over speed bumps and curbs
 *  - Ackermann steering & AABB collision sliding
 */
export class DrivableCar {
  public id: string;
  public name: string;
  public bodyType: CarBodyType;
  public group: THREE.Group;
  public position: THREE.Vector3;
  public heading: number;
  public speed: number = 0; // m/s signed along forward direction
  public steerAngle: number = 0;
  public isOccupied: boolean = false;

  // Exposed suspension, crash impulse & damage state for telemetry & testing
  public suspPitch: number = 0;
  public suspRoll: number = 0;
  public heaveVel: number = 0;
  public impactVelX: number = 0;
  public impactVelZ: number = 0;
  public impactAngVel: number = 0;
  public damage: number = 0; // 0..100 overall structural damage %
  public zoneDamage = { front: 0, rear: 0, left: 0, right: 0 }; // 0..1 normalized per zone
  public glassState: Record<GlassZone, GlassState> = { front: 0, rear: 0, left: 0, right: 0 };
  private glassHitCooldown: Record<GlassZone, number> = { front: 0, rear: 0, left: 0, right: 0 };
  public headlightState: Record<HeadlightSide, LampState> = { left: 0, right: 0 };
  public taillightDamage: Record<HeadlightSide, number> = { left: 0, right: 0 };
  public onCrash: ((intensity: number, damageAdded: number, otherCar?: DrivableCar) => void) | null = null;
  public onGlassDamage: ((zone: GlassZone, state: GlassState) => void) | null = null;
  public onHeadlightDamage: ((side: HeadlightSide, state: 1 | 2) => void) | null = null;
  private crashSfxCooldown: number = 0;
  private smokePhase: number = 0;
  private shatterTimer: number = 0;
  private shatterOrigin = { x: 0, y: 1.1, z: 0 };

  public doorsOpen: boolean = false;
  public doorFLOpen: boolean = false;
  public doorFROpen: boolean = false;
  public doorFLAngle: number = 0;
  public doorFRAngle: number = 0;
  public hoodOpen: boolean = false;
  public trunkOpen: boolean = false;
  public hoodAngle: number = 0;
  public trunkAngle: number = 0;
  private autoCloseTimerFL: number = 0;

  // Tuned driving parameters (per vehicle class)
  public readonly mass: number;
  public readonly invMass: number;
  public readonly invInertia: number;
  public readonly boundRadius: number;
  public readonly maxForwardSpeed: number;
  public readonly maxReverseSpeed: number;
  public readonly acceleration: number;
  public readonly reverseAccel: number;
  public readonly brakeDecel: number;
  public readonly rollingDrag: number;
  public readonly aeroDrag: number;
  public readonly maxSteerAngle: number;
  public readonly maxLatAccel: number;
  public readonly steerRate: number;
  public readonly steerReturnRate: number;

  // Progressive pedal & yaw dynamics state
  private throttleInput: number = 0;
  private brakeInput: number = 0;
  private yawVel: number = 0;

  // Spring-damper suspension & chassis geometry constants
  private readonly springK: number;
  private readonly damperC: number;
  private readonly pitchK: number;
  private readonly pitchC: number;
  private readonly rollK: number;
  private readonly rollC: number;

  private pitchVel: number = 0;
  private rollVel: number = 0;
  private prevSpeed: number = 0;
  public isFallen: boolean = false;
  private abandonedInMotion: boolean = false;
  private isBeingPickedUp: boolean = false;
  private fallSide: number = -1;

  private readonly wheelRadius: number;
  private readonly wheelBase: number;
  private readonly trackHalfWidth: number;
  public readonly halfWidth: number;
  public readonly halfLength: number;
  private readonly collisionRadius: number;
  private readonly height: number;
  public readonly exitOffset: number;
  private wheels: THREE.Object3D[] = [];
  private wheelHubs: {
    FL: THREE.Object3D | null;
    FR: THREE.Object3D | null;
    RL: THREE.Object3D | null;
    RR: THREE.Object3D | null;
  } = { FL: null, FR: null, RL: null, RR: null };
  private steerFL: THREE.Object3D | null = null;
  private steerFR: THREE.Object3D | null = null;
  private forkSlider: THREE.Object3D | null = null;
  private swingarmPivot: THREE.Object3D | null = null;
  private kickstandPivot: THREE.Object3D | null = null;
  private shockSpring: THREE.Object3D | null = null;
  private carBody: THREE.Object3D | null = null;
  private doorFLPivot: THREE.Object3D | null = null;
  private doorFRPivot: THREE.Object3D | null = null;
  private hoodPivot: THREE.Object3D | null = null;
  private trunkPivot: THREE.Object3D | null = null;
  private frontClipMesh: THREE.Object3D | null = null;
  private rearClipMesh: THREE.Object3D | null = null;
  private frontBumperMesh: THREE.Object3D | null = null;
  private rearBumperMesh: THREE.Object3D | null = null;
  private frontBumperBasePos = { y: 0, z: 0 };
  private rearBumperBasePos = { y: 0, z: 0 };
  private headlights: Record<HeadlightSide, CornerLampSlot> = {
    left: {
      mesh: null, mat: null, bezel: null,
      bezelBasePos: new THREE.Vector3(), bezelBaseRot: new THREE.Euler(),
      blinker: null, blinkerMat: null, damage: 0, state: 0
    },
    right: {
      mesh: null, mat: null, bezel: null,
      bezelBasePos: new THREE.Vector3(), bezelBaseRot: new THREE.Euler(),
      blinker: null, blinkerMat: null, damage: 0, state: 0
    }
  };
  private taillights: Record<HeadlightSide, { mesh: THREE.Mesh | null; mat: THREE.MeshStandardMaterial | null }> = {
    left: { mesh: null, mat: null },
    right: { mesh: null, mat: null }
  };
  private smokeGroup: THREE.Object3D | null = null;
  private smokePuffs: THREE.Object3D[] = [];
  private glassMeshes: Record<GlassZone, THREE.Mesh | null> = { front: null, rear: null, left: null, right: null };
  private glassShards: Record<GlassZone, THREE.Object3D | null> = { front: null, rear: null, left: null, right: null };
  private shatterGroup: THREE.Object3D | null = null;
  private shatterShards: THREE.Object3D[] = [];
  private shadowCasters: THREE.Mesh[] = [];
  private shadowsEnabled: boolean = true;
  private settledIdleFrames: number = 0;

  // Reusable zero-allocation SAT scratch result
  private readonly satHit = { mtvX: 0, mtvZ: 0, nx: 0, nz: 0, overlap: 0 };

  private keys = { w: false, s: false, a: false, d: false, space: false };

  constructor(config: CarConfig) {
    this.id = config.id;
    this.name = config.name;
    this.bodyType = config.bodyType ?? 'sedan';
    const specs = CAR_SPECS[this.bodyType];
    this.mass = specs.mass;
    this.invMass = 1 / specs.mass;
    const wFull = specs.halfWidth * 2;
    const lFull = specs.halfLength * 2;
    this.invInertia = 12 / (specs.mass * (wFull * wFull + lFull * lFull));
    this.boundRadius = Math.hypot(specs.halfWidth, specs.halfLength);
    this.wheelRadius = specs.wheelRadius;
    this.wheelBase = specs.wheelBase;
    this.trackHalfWidth = specs.trackHalfWidth;
    this.halfWidth = specs.halfWidth;
    this.halfLength = specs.halfLength;
    this.collisionRadius = specs.collisionRadius;
    this.height = specs.height;
    this.exitOffset = specs.exitOffset;
    this.maxForwardSpeed = specs.maxForwardSpeed;
    this.maxReverseSpeed = specs.maxReverseSpeed;
    this.acceleration = specs.acceleration;
    this.reverseAccel = specs.reverseAccel;
    this.brakeDecel = specs.brakeDecel;
    this.rollingDrag = specs.rollingDrag;
    this.aeroDrag = specs.aeroDrag;
    this.maxSteerAngle = specs.maxSteerAngle;
    this.maxLatAccel = specs.maxLatAccel;
    this.steerRate = specs.steerRate;
    this.steerReturnRate = specs.steerReturnRate;
    this.springK = specs.springK;
    this.damperC = specs.damperC;
    this.pitchK = specs.pitchK;
    this.pitchC = specs.pitchC;
    this.rollK = specs.rollK;
    this.rollC = specs.rollC;

    this.group = config.model;
    this.position = new THREE.Vector3(...config.position);
    this.heading = config.heading;

    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
    this.group.userData = { carId: this.id, carName: this.name, bodyType: this.bodyType };

    // Locate articulated suspension, steering, door, hood, trunk & damageable parts created by ModelLoader
    this.group.traverse((child) => {
      if (child.name === 'carBody') this.carBody = child;
      else if (child.name === 'doorFL') this.doorFLPivot = child;
      else if (child.name === 'doorFR') this.doorFRPivot = child;
      else if (child.name === 'hoodPivot') this.hoodPivot = child;
      else if (child.name === 'trunkPivot') this.trunkPivot = child;
      else if (child.name === 'frontClip') this.frontClipMesh = child;
      else if (child.name === 'rearClip') this.rearClipMesh = child;
      else if (child.name === 'frontBumper') {
        this.frontBumperMesh = child;
        this.frontBumperBasePos = { y: child.position.y, z: child.position.z };
      } else if (child.name === 'rearBumper') {
        this.rearBumperMesh = child;
        this.rearBumperBasePos = { y: child.position.y, z: child.position.z };
      } else if (child.name === 'smokeGroup') {
        this.smokeGroup = child;
      } else if (child.name.startsWith('smokePuff_')) {
        this.smokePuffs.push(child);
      } else if (child.name === 'shatterGroup') {
        this.shatterGroup = child;
      } else if (child.name.startsWith('shatterShard_')) {
        this.shatterShards.push(child);
      } else if (child.name === 'windshieldGlass') {
        this.glassMeshes.front = child as THREE.Mesh;
      } else if (child.name === 'rearGlass') {
        this.glassMeshes.rear = child as THREE.Mesh;
      } else if (child.name === 'doorFLGlass') {
        this.glassMeshes.left = child as THREE.Mesh;
      } else if (child.name === 'doorFRGlass') {
        this.glassMeshes.right = child as THREE.Mesh;
      } else if (child.name === 'windshieldShards') {
        this.glassShards.front = child;
      } else if (child.name === 'rearShards') {
        this.glassShards.rear = child;
      } else if (child.name === 'doorFLShards') {
        this.glassShards.left = child;
      } else if (child.name === 'doorFRShards') {
        this.glassShards.right = child;
      } else if (child.name === 'steerFL') this.steerFL = child;
      else if (child.name === 'steerFR') this.steerFR = child;
      else if (child.name === 'forkSlider') this.forkSlider = child;
      else if (child.name === 'swingarmPivot') this.swingarmPivot = child;
      else if (child.name === 'kickstandPivot') this.kickstandPivot = child;
      else if (child.name === 'shockSpring') this.shockSpring = child;
      else if (child.name === 'wheelHubFL') this.wheelHubs.FL = child;
      else if (child.name === 'wheelHubFR') this.wheelHubs.FR = child;
      else if (child.name === 'wheelHubRL') this.wheelHubs.RL = child;
      else if (child.name === 'wheelHubRR') this.wheelHubs.RR = child;
      else if (child.name.startsWith('wheel')) this.wheels.push(child);
      else if (child.name.startsWith('headlight_') && (child as THREE.Mesh).isMesh) {
        const side: HeadlightSide = child.position.x >= 0 ? 'left' : 'right';
        const mesh = child as THREE.Mesh;
        this.headlights[side].mesh = mesh;
        this.headlights[side].mat = mesh.material as THREE.MeshStandardMaterial;
      } else if (child.name.startsWith('headlightBezel_')) {
        const side: HeadlightSide = child.position.x >= 0 ? 'left' : 'right';
        this.headlights[side].bezel = child;
        this.headlights[side].bezelBasePos.copy(child.position);
        this.headlights[side].bezelBaseRot.copy(child.rotation);
      } else if (child.name.startsWith('headlightBlinker_') && (child as THREE.Mesh).isMesh) {
        const side: HeadlightSide = child.position.x >= 0 ? 'left' : 'right';
        const mesh = child as THREE.Mesh;
        this.headlights[side].blinker = mesh;
        this.headlights[side].blinkerMat = mesh.material as THREE.MeshStandardMaterial;
      } else if (child.name.startsWith('taillight') && (child as THREE.Mesh).isMesh) {
        const side: HeadlightSide = child.position.x >= 0 ? 'left' : 'right';
        const mesh = child as THREE.Mesh;
        this.taillights[side] = {
          mesh,
          mat: mesh.material as THREE.MeshStandardMaterial
        };
      }
      if ((child as THREE.Mesh).isMesh && child.castShadow) {
        this.shadowCasters.push(child as THREE.Mesh);
      }
    });

    this.bindInput();

    if (this.isTwoWheeler() && this.kickstandPivot) {
      this.kickstandPivot.rotation.set(0.32, 0, 0.38);
    }
  }

  public setShadowsEnabled(enabled: boolean): void {
    if (this.shadowsEnabled === enabled) return;
    this.shadowsEnabled = enabled;
    for (let i = 0; i < this.shadowCasters.length; i++) {
      this.shadowCasters[i].castShadow = enabled;
    }
  }

  public isTwoWheeler(): boolean {
    return this.bodyType === 'motorcycle' || this.bodyType === 'sportbike';
  }

  private bindInput() {
    if (typeof window === 'undefined') return;

    window.addEventListener('keydown', (e) => {
      if (!this.isOccupied) return;
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': this.keys.w = true; break;
        case 'KeyS': case 'ArrowDown': this.keys.s = true; break;
        case 'KeyA': case 'ArrowLeft': this.keys.a = true; break;
        case 'KeyD': case 'ArrowRight': this.keys.d = true; break;
        case 'Space': this.keys.space = true; break;
      }
    });

    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': this.keys.w = false; break;
        case 'KeyS': case 'ArrowDown': this.keys.s = false; break;
        case 'KeyA': case 'ArrowLeft': this.keys.a = false; break;
        case 'KeyD': case 'ArrowRight': this.keys.d = false; break;
        case 'Space': this.keys.space = false; break;
      }
    });
  }

  public setOccupied(occupied: boolean, skipDoorPulse: boolean = false) {
    this.settledIdleFrames = 0;
    const wasOccupied = this.isOccupied;
    this.isOccupied = occupied;
    if (occupied) {
      this.abandonedInMotion = false;
      this.isFallen = false;
      this.isBeingPickedUp = false;
    } else {
      this.keys = { w: false, s: false, a: false, d: false, space: false };
      if (this.isTwoWheeler() && Math.abs(this.speed) >= 1.2) {
        // Jumped off a moving bike: kickstand stays up, bike coasts then tips over
        this.abandonedInMotion = true;
        this.isFallen = false;
        this.fallSide = Math.abs(this.suspRoll) > 0.05
          ? Math.sign(this.suspRoll)
          : (Math.abs(this.steerAngle) > 0.03 ? -Math.sign(this.steerAngle) : -1);
      } else {
        this.abandonedInMotion = false;
        this.isFallen = false;
      }
    }
    if (!skipDoorPulse && occupied !== wasOccupied && !this.doorsOpen) {
      this.pulseDriverDoor(occupied ? 0.65 : 1.05);
    }
  }

  public getFallSide(): number {
    return this.fallSide;
  }

  public beginPickup(): void {
    this.settledIdleFrames = 0;
    this.isBeingPickedUp = true;
    this.rollVel = 0;
  }

  public setPickupRoll(t: number): void {
    const clamped = Math.max(0, Math.min(1, t));
    // Smooth ease-in-out lift from fallen angle (1.28 rad) back to upright (0)
    const eased = clamped < 0.5 ? 2 * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
    this.suspRoll = this.fallSide * 1.28 * (1 - eased);
    this.rollVel = 0;
    if (this.carBody) {
      this.carBody.rotation.z = this.suspRoll;
      this.carBody.position.y = Math.max(0, (Math.abs(Math.sin(this.suspRoll)) - 0.12) * 0.26);
    }
  }

  public finishPickup(occupy: boolean = true): void {
    this.isBeingPickedUp = false;
    this.isFallen = false;
    this.abandonedInMotion = false;
    this.rollVel = 0;
    this.suspRoll = 0;
    if (this.carBody) {
      this.carBody.position.y = 0;
    }
    if (occupy) {
      this.setOccupied(true);
    }
  }

  public setDoorsOpen(open: boolean) {
    this.settledIdleFrames = 0;
    this.doorsOpen = open;
    this.doorFLOpen = open;
    this.doorFROpen = open;
    this.autoCloseTimerFL = 0;
  }

  public toggleDoors(): boolean {
    const next = !this.doorsOpen;
    this.setDoorsOpen(next);
    return next;
  }

  public setHoodOpen(open: boolean) {
    this.settledIdleFrames = 0;
    this.hoodOpen = open;
  }

  public toggleHood(): boolean {
    this.settledIdleFrames = 0;
    this.hoodOpen = !this.hoodOpen;
    return this.hoodOpen;
  }

  public setTrunkOpen(open: boolean) {
    this.settledIdleFrames = 0;
    this.trunkOpen = open;
  }

  public toggleTrunk(): boolean {
    this.settledIdleFrames = 0;
    this.trunkOpen = !this.trunkOpen;
    return this.trunkOpen;
  }

  /**
   * Exact 2D distance from a world point (wx, wz) to this vehicle's oriented bounding box surface.
   */
  public getDistanceToPoint(wx: number, wz: number): number {
    const dx = wx - this.position.x;
    const dz = wz - this.position.z;
    const c = Math.cos(this.heading);
    const s = Math.sin(this.heading);
    const localX = dx * c - dz * s;
    const localZ = dx * s + dz * c;
    const outX = Math.max(0, Math.abs(localX) - this.halfWidth);
    const outZ = Math.max(0, Math.abs(localZ) - this.halfLength);
    return Math.hypot(outX, outZ);
  }

  /**
   * Determines which car compartment the player is standing next to: front hood, rear trunk/tailgate, or side doors.
   */
  public getNearbyInteractZone(wx: number, wz: number): 'hood' | 'trunk' | 'doors' {
    const dx = wx - this.position.x;
    const dz = wz - this.position.z;
    const c = Math.cos(this.heading);
    const s = Math.sin(this.heading);
    const localX = dx * c - dz * s;
    const localZ = dx * s + dz * c;
    if (localZ > this.halfLength * 0.65 && Math.abs(localX) < this.halfWidth * 1.45) {
      return 'hood';
    }
    if (localZ < -this.halfLength * 0.65 && Math.abs(localX) < this.halfWidth * 1.45) {
      return 'trunk';
    }
    return 'doors';
  }

  public toggleZoneAt(wx: number, wz: number): { zone: 'hood' | 'trunk' | 'doors'; opened: boolean } {
    const zone = this.getNearbyInteractZone(wx, wz);
    if (zone === 'hood') return { zone, opened: this.toggleHood() };
    if (zone === 'trunk') return { zone, opened: this.toggleTrunk() };
    return { zone, opened: this.toggleDoors() };
  }

  public pulseDriverDoor(durationSec: number = 0.8) {
    if (this.doorsOpen) return;
    this.doorFLOpen = true;
    this.autoCloseTimerFL = durationSec;
  }

  public setInputs(w: boolean, s: boolean, a: boolean, d: boolean, space: boolean = false) {
    this.settledIdleFrames = 0;
    this.keys = { w, s, a, d, space };
  }

  public getForwardDirection(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)).normalize();
  }

  public getExitPosition(): THREE.Vector3 {
    const left = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));
    return this.position.clone().addScaledVector(left, this.exitOffset);
  }

  public getCollider(): BoundingBox2D {
    const absCos = Math.abs(Math.cos(this.heading));
    const absSin = Math.abs(Math.sin(this.heading));
    const halfW = absCos * this.halfWidth + absSin * this.halfLength;
    const halfD = absSin * this.halfWidth + absCos * this.halfLength;
    return {
      minX: this.position.x - halfW,
      maxX: this.position.x + halfW,
      minZ: this.position.z - halfD,
      maxZ: this.position.z + halfD,
      maxY: this.height
    };
  }

  public getSpeedKmh(): number {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  public getMaxForwardSpeedKmh(): number {
    return Math.round(this.maxForwardSpeed * 3.6);
  }

  public isThrottlePressed(): boolean {
    return this.isOccupied && (this.keys.w || this.keys.s);
  }

  /**
   * Projects local car coordinates (lx, lz) into world (x, z)
   */
  private localToWorldXZ(lx: number, lz: number): [number, number] {
    const c = Math.cos(this.heading);
    const s = Math.sin(this.heading);
    return [
      this.position.x + lx * c + lz * s,
      this.position.z - lx * s + lz * c
    ];
  }

  /**
   * Zero-allocation 2D SAT intersection between this car's OBB and target OBB.
   * Populates `this.satHit` and returns true on overlap, or false if separated.
   */
  private testOBBOverlap(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    rBx: number,
    rBz: number,
    fBx: number,
    fBz: number,
    hwB: number,
    hlB: number
  ): boolean {
    const sinA = Math.sin(this.heading);
    const cosA = Math.cos(this.heading);
    const fAx = sinA, fAz = cosA;
    const rAx = cosA, rAz = -sinA;
    const hwA = this.halfWidth;
    const hlA = this.halfLength;

    const dx = ax - bx;
    const dz = az - bz;

    let minOverlap = Infinity;
    let bestNx = 0;
    let bestNz = 0;

    // Unrolled 4-axis SAT test (zero array allocations)
    for (let a = 0; a < 4; a++) {
      let ux = 0, uz = 0;
      if (a === 0) { ux = rAx; uz = rAz; }
      else if (a === 1) { ux = fAx; uz = fAz; }
      else if (a === 2) { ux = rBx; uz = rBz; }
      else { ux = fBx; uz = fBz; }

      const dist = Math.abs(dx * ux + dz * uz);
      const projA =
        hwA * Math.abs(rAx * ux + rAz * uz) +
        hlA * Math.abs(fAx * ux + fAz * uz);
      const projB =
        hwB * Math.abs(rBx * ux + rBz * uz) +
        hlB * Math.abs(fBx * ux + fBz * uz);

      const overlap = projA + projB - dist;
      if (overlap <= 0) return false;

      if (overlap < minOverlap) {
        minOverlap = overlap;
        const sign = dx * ux + dz * uz >= 0 ? 1 : -1;
        bestNx = ux * sign;
        bestNz = uz * sign;
      }
    }

    this.satHit.mtvX = bestNx * minOverlap;
    this.satHit.mtvZ = bestNz * minOverlap;
    this.satHit.nx = bestNx;
    this.satHit.nz = bestNz;
    this.satHit.overlap = minOverlap;
    return true;
  }

  /**
   * Applies directional structural damage (0..100) and updates crumple/lights/smoke visuals.
   */
  public applyImpactDamage(impactSpeed: number, worldHitX: number, worldHitZ: number, massScale: number = 1.0): number {
    this.settledIdleFrames = 0;
    if (impactSpeed <= 1.5) return 0;
    const rawDmg = Math.min(48, (impactSpeed - 1.5) * 3.2 * massScale);
    if (rawDmg <= 0.2) return 0;

    const prevDmg = this.damage;
    this.damage = Math.min(100, this.damage + rawDmg);

    // Project hit vector into local car coordinates to identify crumple zone
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    const rx = worldHitX - this.position.x;
    const rz = worldHitZ - this.position.z;
    const localX = rx * cosH - rz * sinH; // +left (driver), -right (passenger)
    const localZ = rx * sinH + rz * cosH; // +front, -rear

    const normF = localZ / this.halfLength;
    const normS = localX / this.halfWidth;
    const zoneInc = rawDmg / 55;

    let hitZone: GlassZone;
    if (Math.abs(normF) >= Math.abs(normS)) {
      if (normF >= 0) {
        this.zoneDamage.front = Math.min(1, this.zoneDamage.front + zoneInc);
        hitZone = 'front';
      } else {
        this.zoneDamage.rear = Math.min(1, this.zoneDamage.rear + zoneInc);
        hitZone = 'rear';
      }
    } else {
      if (normS >= 0) {
        this.zoneDamage.left = Math.min(1, this.zoneDamage.left + zoneInc);
        hitZone = 'left';
      } else {
        this.zoneDamage.right = Math.min(1, this.zoneDamage.right + zoneInc);
        hitZone = 'right';
      }
    }

    this.damageGlassZone(hitZone, impactSpeed * massScale);
    this.damageCornerLamps(normF, normS, rawDmg);
    this.updateVisualDamage();
    return this.damage - prevDmg;
  }

  /**
   * Damages front headlights (or rear taillights) matching the exact collision corner:
   *  - +X side (`normS > 0.22`) damages only Left (driver-side) lamp
   *  - -X side (`normS < -0.22`) damages only Right (passenger-side) lamp
   *  - Centered hit (`|normS| <= 0.22`) damages both front (or rear) lamps
   */
  private damageCornerLamps(normF: number, normS: number, rawDmg: number) {
    const cornerInc = Math.max(0.28, rawDmg / 28);
    if (normF > 0.22) {
      if (normS > 0.22) {
        this.applyHeadlightHit('left', cornerInc);
      } else if (normS < -0.22) {
        this.applyHeadlightHit('right', cornerInc);
      } else {
        this.applyHeadlightHit('left', cornerInc * 0.85);
        this.applyHeadlightHit('right', cornerInc * 0.85);
      }
    } else if (normF < -0.22) {
      const rearInc = cornerInc * 0.9;
      if (normS > 0.22) {
        this.taillightDamage.left = Math.min(1, this.taillightDamage.left + rearInc);
      } else if (normS < -0.22) {
        this.taillightDamage.right = Math.min(1, this.taillightDamage.right + rearInc);
      } else {
        this.taillightDamage.left = Math.min(1, this.taillightDamage.left + rearInc * 0.85);
        this.taillightDamage.right = Math.min(1, this.taillightDamage.right + rearInc * 0.85);
      }
    }
  }

  private applyHeadlightHit(side: HeadlightSide, amount: number) {
    const slot = this.headlights[side];
    const prevState = slot.state;
    slot.damage = Math.min(1, slot.damage + amount);
    if (slot.damage >= 0.62) {
      slot.state = 2;
    } else if (slot.damage >= 0.22 && slot.state < 1) {
      slot.state = 1;
    }
    this.headlightState[side] = slot.state;
    if (slot.state !== prevState && (slot.state === 1 || slot.state === 2) && this.onHeadlightDamage) {
      this.onHeadlightDamage(side, slot.state);
    }
  }

  public hasDamage(): boolean {
    return (
      this.damage > 0.5 ||
      this.glassState.front > 0 ||
      this.glassState.rear > 0 ||
      this.glassState.left > 0 ||
      this.glassState.right > 0 ||
      this.headlightState.left > 0 ||
      this.headlightState.right > 0
    );
  }

  /**
   * Fully restores chassis crumple, bumpers, headlights/taillights, cracked/shattered glass, and engine smoke.
   */
  public repair(): boolean {
    this.settledIdleFrames = 0;
    if (!this.hasDamage()) return false;

    this.damage = 0;
    this.zoneDamage.front = 0;
    this.zoneDamage.rear = 0;
    this.zoneDamage.left = 0;
    this.zoneDamage.right = 0;
    this.glassHitCooldown.front = 0;
    this.glassHitCooldown.rear = 0;
    this.glassHitCooldown.left = 0;
    this.glassHitCooldown.right = 0;

    if (this.frontClipMesh) {
      this.frontClipMesh.scale.x = 1;
      this.frontClipMesh.position.z = 0;
      this.frontClipMesh.rotation.z = 0;
    }
    if (this.rearClipMesh) {
      this.rearClipMesh.scale.x = 1;
      this.rearClipMesh.position.z = 0;
      this.rearClipMesh.rotation.z = 0;
    }
    if (this.frontBumperMesh) {
      this.frontBumperMesh.position.y = this.frontBumperBasePos.y;
      this.frontBumperMesh.position.z = this.frontBumperBasePos.z;
      this.frontBumperMesh.rotation.z = 0;
    }
    if (this.rearBumperMesh) {
      this.rearBumperMesh.position.y = this.rearBumperBasePos.y;
      this.rearBumperMesh.position.z = this.rearBumperBasePos.z;
      this.rearBumperMesh.rotation.z = 0;
    }

    (['left', 'right'] as HeadlightSide[]).forEach(side => {
      const slot = this.headlights[side];
      slot.damage = 0;
      slot.state = 0;
      this.headlightState[side] = 0;
      if (slot.mat) {
        slot.mat.map = null;
        slot.mat.color.setHex(0xFEF9C3);
        slot.mat.emissive.setHex(0xFEF08A);
        slot.mat.emissiveIntensity = 0.85;
        slot.mat.roughness = 0.15;
        slot.mat.needsUpdate = true;
      }
      if (slot.bezel) {
        slot.bezel.position.copy(slot.bezelBasePos);
        slot.bezel.rotation.copy(slot.bezelBaseRot);
      }
      if (slot.blinkerMat) {
        slot.blinkerMat.color.setHex(0xF59E0B);
        slot.blinkerMat.emissiveIntensity = 0.35;
        slot.blinkerMat.needsUpdate = true;
      }
      this.taillightDamage[side] = 0;
      const tailMat = this.taillights[side].mat;
      if (tailMat) {
        tailMat.color.setHex(0xDC2626);
        tailMat.emissiveIntensity = 0.25;
        tailMat.needsUpdate = true;
      }
    });

    const zones: GlassZone[] = ['front', 'rear', 'left', 'right'];
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      this.glassState[z] = 0;
      const mesh = this.glassMeshes[z];
      if (mesh) {
        mesh.visible = true;
        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        if (mat) {
          mat.map = null;
          mat.color.setHex(0x1E293B);
          mat.opacity = 0.66;
          mat.roughness = 0.06;
          mat.needsUpdate = true;
        }
      }
      const shards = this.glassShards[z];
      if (shards) shards.visible = false;
    }

    if (this.smokeGroup) this.smokeGroup.visible = false;
    if (this.shatterGroup) this.shatterGroup.visible = false;
    this.shatterTimer = 0;
    this.updateVisualDamage();
    return true;
  }

  /**
   * Two-stage progressive glass damage:
   *  - 1st qualifying hit (>= 2.6 m/s) -> Cracked (spiderweb glass texture)
   *  - 2nd qualifying hit on same cracked zone (after 0.22s cooldown) -> Broken/Shattered (glass disappears, jagged corner shards + burst particles)
   */
  public damageGlassZone(zone: GlassZone, impactPower: number = 5.0): GlassState {
    const current = this.glassState[zone];
    if (current === 2 || this.glassHitCooldown[zone] > 0) return current;

    if (current === 0 && impactPower >= 2.6) {
      this.glassState[zone] = 1;
      this.glassHitCooldown[zone] = 0.22;
      const mesh = this.glassMeshes[zone];
      if (mesh && mesh.material) {
        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        const crackedTex = Textures.createCrackedGlassTexture();
        if (crackedTex) mat.map = crackedTex;
        mat.color.setHex(0xCBD5E1);
        mat.opacity = 0.86;
        mat.roughness = 0.36;
        mat.needsUpdate = true;
      }
      if (this.onGlassDamage) this.onGlassDamage(zone, 1);
      return 1;
    }

    if (current === 1 && impactPower >= 2.2) {
      this.glassState[zone] = 2;
      this.glassHitCooldown[zone] = 0.22;
      const mesh = this.glassMeshes[zone];
      if (mesh) mesh.visible = false;
      const shards = this.glassShards[zone];
      if (shards) shards.visible = true;

      // Trigger pooled shatter burst around the broken window
      if (this.shatterGroup) {
        const yBase = (this.bodyType === 'suv' || this.bodyType === 'endeavour') ? 1.40 : 1.08;
        this.shatterOrigin = {
          x: zone === 'left' ? this.halfWidth * 0.78 : (zone === 'right' ? -this.halfWidth * 0.78 : 0),
          y: yBase,
          z: zone === 'front' ? this.halfLength * 0.38 : (zone === 'rear' ? -this.halfLength * 0.55 : 0.15)
        };
        this.shatterGroup.position.set(this.shatterOrigin.x, this.shatterOrigin.y, this.shatterOrigin.z);
        this.shatterGroup.visible = true;
        this.shatterTimer = 0.85;
      }

      if (this.onGlassDamage) this.onGlassDamage(zone, 2);
      return 2;
    }

    return current;
  }

  private updateVisualDamage() {
    const df = this.zoneDamage.front;
    const dr = this.zoneDamage.rear;

    if (this.frontClipMesh) {
      this.frontClipMesh.scale.x = 1 - 0.11 * df;
      this.frontClipMesh.position.z = -0.08 * df;
      this.frontClipMesh.rotation.z = 0.045 * df;
    }
    if (this.frontBumperMesh) {
      this.frontBumperMesh.position.z = this.frontBumperBasePos.z - 0.14 * df;
      this.frontBumperMesh.position.y = this.frontBumperBasePos.y - 0.07 * df;
      this.frontBumperMesh.rotation.z = df > 0.2 ? 0.095 * df : 0;
    }
    if (this.rearClipMesh) {
      this.rearClipMesh.scale.x = 1 - 0.11 * dr;
      this.rearClipMesh.position.z = 0.08 * dr;
      this.rearClipMesh.rotation.z = -0.04 * dr;
    }
    if (this.rearBumperMesh) {
      this.rearBumperMesh.position.z = this.rearBumperBasePos.z + 0.14 * dr;
      this.rearBumperMesh.position.y = this.rearBumperBasePos.y - 0.07 * dr;
      this.rearBumperMesh.rotation.z = dr > 0.2 ? -0.095 * dr : 0;
    }

    // Per-corner cracked & smashed headlight visuals at exact collided side
    (['left', 'right'] as HeadlightSide[]).forEach(side => {
      const slot = this.headlights[side];
      const sign = side === 'left' ? 1 : -1;
      if (slot.mat) {
        if (slot.state === 2) {
          const crackedTex = Textures.createCrackedGlassTexture();
          if (crackedTex) slot.mat.map = crackedTex;
          slot.mat.color.setHex(0x1E293B);
          slot.mat.emissive.setHex(0x111827);
          slot.mat.emissiveIntensity = 0;
          slot.mat.roughness = 0.85;
          slot.mat.needsUpdate = true;
        } else if (slot.state === 1) {
          const crackedTex = Textures.createCrackedGlassTexture();
          if (crackedTex) slot.mat.map = crackedTex;
          slot.mat.color.setHex(0xCBD5E1);
          slot.mat.emissive.setHex(0xFDE68A);
          slot.mat.emissiveIntensity = 0.24;
          slot.mat.roughness = 0.45;
          slot.mat.needsUpdate = true;
        }
      }
      if (slot.bezel) {
        if (slot.state === 2) {
          slot.bezel.position.set(
            slot.bezelBasePos.x,
            slot.bezelBasePos.y - 0.02,
            slot.bezelBasePos.z - 0.04
          );
          slot.bezel.rotation.set(
            slot.bezelBaseRot.x,
            slot.bezelBaseRot.y,
            slot.bezelBaseRot.z + sign * 0.22
          );
        } else if (slot.state === 1) {
          slot.bezel.position.set(
            slot.bezelBasePos.x,
            slot.bezelBasePos.y - 0.008,
            slot.bezelBasePos.z - 0.015
          );
          slot.bezel.rotation.set(
            slot.bezelBaseRot.x,
            slot.bezelBaseRot.y,
            slot.bezelBaseRot.z + sign * 0.08
          );
        }
      }
      if (slot.blinkerMat && slot.state === 2) {
        slot.blinkerMat.color.setHex(0x334155);
        slot.blinkerMat.emissiveIntensity = 0.02;
        slot.blinkerMat.needsUpdate = true;
      }
    });

    // Engine smoke turns on at >= 45% structural damage
    if (this.smokeGroup) {
      this.smokeGroup.visible = this.damage >= 45;
    }
  }

  public update(
    delta: number,
    colliders: BoundingBox2D[] = [],
    getGroundHeight?: (x: number, z: number, currentY?: number) => number,
    otherCars: DrivableCar[] = [],
    isOffroadSurface?: (x: number, z: number) => boolean
  ) {
    const dt = Math.min(delta, 0.05);
    const isMoto = this.isTwoWheeler();

    // Fast sleep path for completely settled, unoccupied parked vehicles (avoids 4-corner terrain sampling every frame)
    const isAtRest =
      !this.isOccupied &&
      Math.abs(this.speed) < 0.002 &&
      Math.abs(this.impactVelX) < 0.002 &&
      Math.abs(this.impactVelZ) < 0.002 &&
      Math.abs(this.impactAngVel) < 0.002 &&
      Math.abs(this.heaveVel) < 0.002 &&
      Math.abs(this.pitchVel) < 0.002 &&
      Math.abs(this.rollVel) < 0.002 &&
      Math.abs(this.throttleInput) < 0.01 &&
      Math.abs(this.brakeInput) < 0.01 &&
      (!this.abandonedInMotion || (this.isFallen && !this.isBeingPickedUp && Math.abs(this.suspRoll - this.fallSide * 1.28) < 0.03 && Math.abs(this.rollVel) < 0.02)) &&
      this.autoCloseTimerFL <= 0 &&
      !this.smokeGroup?.visible &&
      !this.shatterGroup?.visible;
    if (isAtRest) {
      if (this.settledIdleFrames > 30) {
        if (this.crashSfxCooldown > 0) this.crashSfxCooldown = Math.max(0, this.crashSfxCooldown - dt);
        return;
      }
      this.settledIdleFrames++;
    } else {
      this.settledIdleFrames = 0;
    }

    if (this.crashSfxCooldown > 0) this.crashSfxCooldown = Math.max(0, this.crashSfxCooldown - dt);
    if (this.glassHitCooldown.front > 0) this.glassHitCooldown.front = Math.max(0, this.glassHitCooldown.front - dt);
    if (this.glassHitCooldown.rear > 0) this.glassHitCooldown.rear = Math.max(0, this.glassHitCooldown.rear - dt);
    if (this.glassHitCooldown.left > 0) this.glassHitCooldown.left = Math.max(0, this.glassHitCooldown.left - dt);
    if (this.glassHitCooldown.right > 0) this.glassHitCooldown.right = Math.max(0, this.glassHitCooldown.right - dt);
    const isBrakingOrReversing = this.isOccupied && (this.keys.space || this.keys.s || (this.keys.w && this.speed < -0.25));
    this.prevSpeed = this.speed;

    // Damage gently reduces top engine speed (still >= 62% so player never gets soft-locked)
    const effectiveMaxFwd = this.maxForwardSpeed * (1 - 0.38 * (this.damage * 0.01));

    // 1. Progressive Throttle, Torque Curve, Braking, Coasting & Aerodynamic Drag
    const wantThrottle = this.isOccupied && this.keys.w && !this.keys.space && this.speed >= -0.25 ? 1 : 0;
    const wantBrake = this.isOccupied && (this.keys.space || (this.keys.s && this.speed > 0.25) || (this.keys.w && this.speed < -0.25)) ? 1 : 0;
    const wantReverse = this.isOccupied && this.keys.s && !this.keys.space && this.speed <= 0.25 ? 1 : 0;

    this.throttleInput += (wantThrottle - this.throttleInput) * Math.min(1.0, (wantThrottle > 0 ? 12.0 : 10.0) * dt);
    this.brakeInput += (wantBrake - this.brakeInput) * Math.min(1.0, (wantBrake > 0 ? 9.5 : 10.0) * dt);
    if (wantThrottle > 0 && !this.keys.space) {
      this.brakeInput = 0;
    }

    if (this.throttleInput > 0.01 && this.speed >= -0.25) {
      const speedNorm = Math.max(0, Math.min(1.0, this.speed / Math.max(1, effectiveMaxFwd)));
      // Smooth clutch launch at very low speed, strong mid-range torque, tapering toward top speed
      const launchBlend = 0.82 + 0.18 * Math.min(1.0, Math.max(0, this.speed) / 2.0);
      const torqueCurve = Math.max(0.16, 1.0 - 0.68 * Math.pow(speedNorm, 1.35));
      const driveAccel = this.acceleration * launchBlend * torqueCurve * this.throttleInput;
      this.speed = Math.min(effectiveMaxFwd, this.speed + driveAccel * dt);
    }

    if (this.brakeInput > 0.01) {
      const handbrakeBoost = this.keys.space ? 1.15 : 1.0;
      const stopStep = this.brakeDecel * handbrakeBoost * this.brakeInput * dt;
      if (Math.abs(this.speed) <= stopStep) {
        this.speed = 0;
      } else {
        this.speed -= Math.sign(this.speed) * stopStep;
      }
    } else if (wantReverse > 0) {
      this.speed = Math.max(this.maxReverseSpeed, this.speed - this.reverseAccel * dt);
    }

    // Aerodynamic drag (~v^2) + rolling/engine-braking resistance
    const absSpeedPreDrag = Math.abs(this.speed);
    const aero = this.aeroDrag * absSpeedPreDrag * absSpeedPreDrag;
    const isCoasting = !this.isOccupied || (!this.keys.w && !this.keys.s && !this.keys.space);
    const mechDrag = isCoasting
      ? (this.isOccupied ? this.rollingDrag * 1.45 : this.rollingDrag * 2.4)
      : this.rollingDrag * 0.25;
    const totalDrag = (aero + mechDrag) * dt;
    if (!wantThrottle && !wantReverse && absSpeedPreDrag <= totalDrag) {
      this.speed = 0;
    } else if (absSpeedPreDrag > 0.001) {
      this.speed -= Math.sign(this.speed) * Math.min(absSpeedPreDrag, totalDrag);
    }

    // 2. Speed-Sensitive Progressive Steering (A: +steerAngle Left, D: -steerAngle Right)
    const absSpeed = Math.abs(this.speed);
    let steerInput = this.isOccupied ? ((this.keys.a ? 1 : 0) - (this.keys.d ? 1 : 0)) : 0;
    if (isMoto && !this.isOccupied && this.abandonedInMotion && !this.isFallen) {
      // Unstable front fork wobble/drift as an abandoned moving bike loses gyroscopic balance
      const instability = Math.max(0, Math.min(1, 1.0 - absSpeed / 6.5));
      steerInput = -this.fallSide * 0.24 * instability;
    }
    const gripSteerLimit = Math.atan((this.maxLatAccel * this.wheelBase) / (absSpeed * absSpeed + 2.2));
    const effectiveMaxSteer = Math.min(this.maxSteerAngle, gripSteerLimit);
    const targetSteer = steerInput * effectiveMaxSteer;

    const speedNormSteer = Math.min(1.0, absSpeed / Math.max(1, this.maxForwardSpeed));
    const isReturning = steerInput === 0 || Math.sign(steerInput) !== Math.sign(this.steerAngle);
    const activeSteerRate = isReturning
      ? this.steerReturnRate
      : this.steerRate * (1.0 - 0.52 * speedNormSteer);
    const maxSteerDelta = activeSteerRate * dt;
    const steerDiff = targetSteer - this.steerAngle;
    if (Math.abs(steerDiff) <= maxSteerDelta) {
      this.steerAngle = targetSteer;
    } else {
      this.steerAngle += Math.sign(steerDiff) * maxSteerDelta;
    }

    // 2b. Smooth Ackermann / Bicycle Yaw Dynamics + Crash Angular Spin
    let targetYawRate = 0;
    if (absSpeed > 0.12) {
      const handbrakeSlip = !isMoto && this.keys.space && absSpeed > 3.5 ? 1.32 : 1.0;
      const fallenYawDamp = isMoto && this.isFallen ? Math.max(0.15, 1.0 - Math.abs(this.suspRoll) / 1.45) : 1.0;
      targetYawRate = (this.speed / this.wheelBase) * Math.tan(this.steerAngle) * handbrakeSlip * fallenYawDamp;
    }
    const yawResp = isMoto ? 7.5 : 9.0;
    this.yawVel += (targetYawRate - this.yawVel) * Math.min(1.0, yawResp * dt);
    const yawRate = this.yawVel;
    this.heading += yawRate * dt;
    if (Math.abs(this.impactAngVel) > 0.005) {
      this.heading += this.impactAngVel * dt;
      const angDecel = 7.2 * dt;
      if (Math.abs(this.impactAngVel) <= angDecel) this.impactAngVel = 0;
      else this.impactAngVel -= Math.sign(this.impactAngVel) * angDecel;
    } else {
      this.impactAngVel = 0;
    }

    // 3. Integrate XZ Movement (Drive + Crash Drag-Away Slide) & Resolve Collisions
    const impactSpeedSq = this.impactVelX * this.impactVelX + this.impactVelZ * this.impactVelZ;
    const isMoving = Math.abs(this.speed) > 0.01 || impactSpeedSq > 0.0004 || Math.abs(this.impactAngVel) > 0.01;

    if (isMoving) {
      const fwdX = Math.sin(this.heading);
      const fwdZ = Math.cos(this.heading);
      let nextX = this.position.x + (fwdX * this.speed + this.impactVelX) * dt;
      let nextZ = this.position.z + (fwdZ * this.speed + this.impactVelZ) * dt;

      // Asphalt tire scrub friction decays crash slide/drag velocity realistically
      if (impactSpeedSq > 0.0004) {
        const impactMag = Math.sqrt(impactSpeedSq);
        const slideDecel = 7.8 * dt;
        if (impactMag <= slideDecel) {
          this.impactVelX = 0;
          this.impactVelZ = 0;
        } else {
          const scale = (impactMag - slideDecel) / impactMag;
          this.impactVelX *= scale;
          this.impactVelZ *= scale;
        }
      } else {
        this.impactVelX = 0;
        this.impactVelZ = 0;
      }

      // 3a. Static Town & Building Colliders (Broad-phase circle cull -> Exact 2D OBB SAT)
      for (let i = 0; i < colliders.length; i++) {
        const b = colliders[i];
        if (b.minY !== undefined && this.position.y + this.height < b.minY) continue;
        if (b.maxY !== undefined && this.position.y + 0.25 >= b.maxY) continue;

        const bx = 0.5 * (b.minX + b.maxX);
        const bz = 0.5 * (b.minZ + b.maxZ);
        const hwB = 0.5 * (b.maxX - b.minX);
        const hlB = 0.5 * (b.maxZ - b.minZ);
        const maxDist = this.boundRadius + Math.hypot(hwB, hlB);
        const cdx = nextX - bx;
        const cdz = nextZ - bz;
        if (cdx * cdx + cdz * cdz > maxDist * maxDist) continue;

        if (!this.testOBBOverlap(nextX, nextZ, bx, bz, 1, 0, 0, 1, hwB, hlB)) continue;

        const nx = this.satHit.nx;
        const nz = this.satHit.nz;
        nextX += this.satHit.mtvX;
        nextZ += this.satHit.mtvZ;

        const totalVx = fwdX * this.speed + this.impactVelX;
        const totalVz = fwdZ * this.speed + this.impactVelZ;
        const velIntoNormal = totalVx * nx + totalVz * nz;
        if (velIntoNormal < -0.1) {
          const alignment = Math.abs(fwdX * nx + fwdZ * nz);
          const impactPower = -velIntoNormal;

          if (alignment > 0.6) {
            this.speed *= 0.24;
          } else {
            this.speed *= Math.max(0.68, 1.0 - 0.32 * alignment);
          }

          // Cancel inward slide component with minor bounce
          const vnImp = this.impactVelX * nx + this.impactVelZ * nz;
          if (vnImp < 0) {
            this.impactVelX -= 1.2 * vnImp * nx;
            this.impactVelZ -= 1.2 * vnImp * nz;
          }

          if (impactPower > 1.6) {
            // Find true contact point using deepest-penetrating OBB corners against static AABB (averages flat hits)
            const preX = nextX - this.satHit.mtvX;
            const preZ = nextZ - this.satHit.mtvZ;
            let bestPen = -Infinity;
            let sumHitX = Math.max(b.minX, Math.min(b.maxX, preX));
            let sumHitZ = Math.max(b.minZ, Math.min(b.maxZ, preZ));
            let hitCount = 0;
            for (let cs = 0; cs < 4; cs++) {
              const lx = cs % 2 === 0 ? -this.halfWidth : this.halfWidth;
              const lz = cs < 2 ? this.halfLength : -this.halfLength;
              const wx = preX + lx * fwdZ + lz * fwdX;
              const wz = preZ - lx * fwdX + lz * fwdZ;
              const penX = hwB - Math.abs(wx - bx);
              const penZ = hlB - Math.abs(wz - bz);
              if (penX >= -0.02 && penZ >= -0.02) {
                const pen = Math.min(penX, penZ);
                if (pen > bestPen + 0.04) {
                  bestPen = pen;
                  sumHitX = wx + this.satHit.mtvX;
                  sumHitZ = wz + this.satHit.mtvZ;
                  hitCount = 1;
                } else if (pen >= bestPen - 0.04) {
                  sumHitX += wx + this.satHit.mtvX;
                  sumHitZ += wz + this.satHit.mtvZ;
                  hitCount++;
                }
              }
            }
            const hitX = hitCount > 0 ? sumHitX / hitCount : sumHitX;
            const hitZ = hitCount > 0 ? sumHitZ / hitCount : sumHitZ;
            const dmgAdded = this.applyImpactDamage(impactPower, hitX, hitZ, 1.0);
            const intensity = Math.min(1, impactPower / 15.0);
            this.pitchVel += (fwdX * nx + fwdZ * nz) * intensity * 1.4;
            this.rollVel += (fwdX * nz - fwdZ * nx) * intensity * 1.4;
            if (isMoto && !this.isOccupied && this.abandonedInMotion) {
              this.isFallen = true;
            }
            if (this.crashSfxCooldown <= 0 && this.onCrash) {
              this.crashSfxCooldown = 0.18;
              this.onCrash(intensity, dmgAdded);
            }
          }
        }
      }

      // 3b. Vehicle-vs-Vehicle IRL Crash Impulse, Torque Spin & Drag-Away
      for (let i = 0; i < otherCars.length; i++) {
        const other = otherCars[i];
        if (other === this) continue;

        const maxDist = this.boundRadius + other.boundRadius;
        const cdx = nextX - other.position.x;
        const cdz = nextZ - other.position.z;
        if (cdx * cdx + cdz * cdz > maxDist * maxDist) continue;

        const sO = Math.sin(other.heading);
        const cO = Math.cos(other.heading);
        if (!this.testOBBOverlap(nextX, nextZ, other.position.x, other.position.z, cO, -sO, sO, cO, other.halfWidth, other.halfLength)) {
          continue;
        }

        const nx = this.satHit.nx;
        const nz = this.satHit.nz;
        const invSum = this.invMass + other.invMass;
        const wA = this.invMass / invSum;
        const wB = other.invMass / invSum;

        // Mass-weighted positional separation (heavier SUV pushes lighter hatchback further)
        nextX += this.satHit.mtvX * wA;
        nextZ += this.satHit.mtvZ * wA;
        other.position.x = Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, other.position.x - this.satHit.mtvX * wB));
        other.position.z = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, other.position.z - this.satHit.mtvZ * wB));

        // Exact closest-point midpoint between both OBBs for accurate angular spin leverage
        const dABx = other.position.x - nextX;
        const dABz = other.position.z - nextZ;
        const rAx0 = Math.max(-this.halfWidth, Math.min(this.halfWidth, dABx * fwdZ - dABz * fwdX));
        const rAz0 = Math.max(-this.halfLength, Math.min(this.halfLength, dABx * fwdX + dABz * fwdZ));
        const cpAx = nextX + rAx0 * fwdZ + rAz0 * fwdX;
        const cpAz = nextZ - rAx0 * fwdX + rAz0 * fwdZ;

        const rBx0 = Math.max(-other.halfWidth, Math.min(other.halfWidth, -dABx * cO + dABz * sO));
        const rBz0 = Math.max(-other.halfLength, Math.min(other.halfLength, -dABx * sO - dABz * cO));
        const cpBx = other.position.x + rBx0 * cO + rBz0 * sO;
        const cpBz = other.position.z - rBx0 * sO + rBz0 * cO;

        const contactX = 0.5 * (cpAx + cpBx);
        const contactZ = 0.5 * (cpAz + cpBz);

        const rAx = contactX - nextX;
        const rAz = contactZ - nextZ;
        const rBx = contactX - other.position.x;
        const rBz = contactZ - other.position.z;

        const vAx = fwdX * this.speed + this.impactVelX - this.impactAngVel * rAz;
        const vAz = fwdZ * this.speed + this.impactVelZ + this.impactAngVel * rAx;
        const vBx = sO * other.speed + other.impactVelX - other.impactAngVel * rBz;
        const vBz = cO * other.speed + other.impactVelZ + other.impactAngVel * rBx;

        const relVn = (vAx - vBx) * nx + (vAz - vBz) * nz;
        if (relVn < -0.15) {
          const rCrossNA = rAx * nz - rAz * nx;
          const rCrossNB = rBx * nz - rBz * nx;
          const denom =
            this.invMass +
            other.invMass +
            rCrossNA * rCrossNA * this.invInertia +
            rCrossNB * rCrossNB * other.invInertia;

          const restitution = 0.25;
          const j = -(1 + restitution) * relVn / denom;

          // Linear impulse split: partial forward wheel roll + lateral/world drag-away slide
          const dvAx = j * this.invMass * nx;
          const dvAz = j * this.invMass * nz;
          const dvAFwd = dvAx * fwdX + dvAz * fwdZ;
          this.speed += dvAFwd * 0.65;
          this.impactVelX += dvAx - fwdX * dvAFwd * 0.65;
          this.impactVelZ += dvAz - fwdZ * dvAFwd * 0.65;
          this.impactAngVel = Math.max(-5.5, Math.min(5.5, this.impactAngVel + (rCrossNA * j) * this.invInertia));

          const dvBx = -j * other.invMass * nx;
          const dvBz = -j * other.invMass * nz;
          const dvBFwd = dvBx * sO + dvBz * cO;
          other.speed += dvBFwd * 0.55;
          other.impactVelX += dvBx - sO * dvBFwd * 0.55;
          other.impactVelZ += dvBz - cO * dvBFwd * 0.55;
          other.impactAngVel = Math.max(-5.5, Math.min(5.5, other.impactAngVel - (rCrossNB * j) * other.invInertia));

          // Suspension jolt proportional to collision power
          const impactPower = -relVn;
          const intensity = Math.min(1, impactPower / 14.0);
          this.pitchVel += (fwdX * nx + fwdZ * nz) * intensity * 1.6;
          this.rollVel += (fwdX * nz - fwdZ * nx) * intensity * 1.6;
          this.heaveVel += intensity * 0.9;

          other.pitchVel -= (sO * nx + cO * nz) * intensity * 1.6;
          other.rollVel -= (sO * nz - cO * nx) * intensity * 1.6;
          other.heaveVel += intensity * 0.9;

          // Apply structural damage scaled by relative mass
          const scaleA = (2.0 * other.mass) / (this.mass + other.mass);
          const scaleB = (2.0 * this.mass) / (this.mass + other.mass);
          const dmgA = this.applyImpactDamage(impactPower, contactX, contactZ, scaleA);
          other.applyImpactDamage(impactPower, contactX, contactZ, scaleB);
          if (isMoto && !this.isOccupied && this.abandonedInMotion) {
            this.isFallen = true;
          }

          if (this.crashSfxCooldown <= 0 && this.onCrash && impactPower > 1.5) {
            this.crashSfxCooldown = 0.18;
            this.onCrash(intensity, dmgA, other);
          }
        }
      }

      // Expanded world bounds (City Road Network + Pinecrest Mountain & Offroad Ridge)
      this.position.x = Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, nextX));
      this.position.z = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, nextZ));
    }

    // 4. Independent 4-Corner Terrain Sampling & Spring-Damper Suspension ODE
    const sampleCorner = (lx: number, lz: number): number => {
      if (!getGroundHeight) return 0.03;
      const [wx, wz] = this.localToWorldXZ(lx, lz);
      return getGroundHeight(wx, wz, this.position.y);
    };

    const halfWB = this.wheelBase * 0.5;
    const tw = this.trackHalfWidth;
    const hFL = sampleCorner(isMoto ? 0 : -tw, halfWB);
    const hFR = isMoto ? hFL : sampleCorner(tw, halfWB);
    const hRL = sampleCorner(isMoto ? 0 : -tw, -halfWB);
    const hRR = isMoto ? hRL : sampleCorner(tw, -halfWB);

    const avgGroundY = 0.25 * (hFL + hFR + hRL + hRR);
    const frontAvgH = 0.5 * (hFL + hFR);
    const rearAvgH = 0.5 * (hRL + hRR);
    const negXAvgH = 0.5 * (hFL + hRL);
    const posXAvgH = 0.5 * (hFR + hRR);

    // Longitudinal & lateral G-load transfer
    const longAccel = dt > 0.0001 ? (this.speed - this.prevSpeed) / dt : 0;
    const latAccel = this.speed * yawRate;

    const terrainPitch = Math.atan2(rearAvgH - frontAvgH, this.wheelBase);
    const weightTransferPitch = -longAccel * (isMoto ? 0.0072 : 0.0038); // Pronounced fork dive on moto braking
    const targetPitch = Math.max(-0.50, Math.min(0.50, terrainPitch + weightTransferPitch));

    let terrainRoll = 0;
    let cornerRoll = 0;
    if (isMoto) {
      if (!this.isOccupied && this.abandonedInMotion) {
        if (!this.isFallen) {
          // Engine braking + air resistance slows riderless bike so it coasts ~10-18m before tipping
          const coastEngineBrake = 2.2 * dt;
          this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), coastEngineBrake);
          if (Math.abs(this.speed) < 4.5) {
            this.isFallen = true;
          }
        }
        if (this.isFallen) {
          cornerRoll = this.fallSide * 1.28; // ~73° tipped onto its side on the ground
          // Chassis/handlebar scraping friction slows the sliding fallen bike to a stop
          const scrapeDrag = 7.5 * dt;
          this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), scrapeDrag);
        } else {
          // Slight gyroscopic wobble before tipping over
          const instability = Math.max(0, Math.min(1, 1.0 - Math.abs(this.speed) / 6.5));
          cornerRoll = this.fallSide * 0.22 * instability + Math.sin(this.position.x + this.position.z) * 0.04 * instability;
        }
      } else if (!this.isOccupied && Math.abs(this.speed) < 0.25) {
        // Motorcycles lean INTO turns (counter-lean) and rest gently on their left kickstand when parked
        cornerRoll = -0.105; // ~6° kickstand lean to rider's left (+X)
      } else {
        cornerRoll = Math.max(-0.46, Math.min(0.46, -latAccel * 0.036));
      }
    } else {
      terrainRoll = Math.atan2(posXAvgH - negXAvgH, tw * 2);
      cornerRoll = latAccel * ((this.bodyType === 'suv' || this.bodyType === 'endeavour') ? 0.0046 : 0.0042); // Controlled anti-roll lean in corners
    }
    const maxRollLimit = (isMoto && this.isFallen) ? 1.45 : 0.50;
    const targetRoll = Math.max(-maxRollLimit, Math.min(maxRollLimit, terrainRoll + cornerRoll));

    // Gentle slope gravity effect & realistic offroad gravel/trail suspension chatter
    const isSuvClass = this.bodyType === 'suv' || this.bodyType === 'endeavour';
    const offroad = isOffroadSurface ? isOffroadSurface(this.position.x, this.position.z) : false;
    if (offroad && Math.abs(this.speed) > 1.2) {
      const speedNorm = Math.min(1.0, Math.abs(this.speed) / 14.0);
      const chatterAmp = isSuvClass ? 0.22 : 0.45;
      const chatter = Math.sin(this.position.x * 3.1 + this.position.z * 2.7) * chatterAmp * speedNorm;
      this.heaveVel += chatter * dt * 8.0;
      this.rollVel += Math.cos(this.position.x * 2.3 - this.position.z * 3.4) * (chatterAmp * 0.8) * speedNorm * dt * 6.0;
      // Extra gravel rolling resistance compared to paved asphalt (SUVs retain more momentum)
      const gravelDrag = isSuvClass ? 0.50 : 1.15;
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), gravelDrag * dt);
    }

    if (Math.abs(terrainPitch) > 0.04) {
      // terrainPitch < 0 means front is higher (uphill); sin(terrainPitch) < 0 pushes speed negative
      const gradeAssist = isSuvClass ? 2.4 : 3.2;
      this.speed += Math.sin(terrainPitch) * gradeAssist * dt;
      if (Math.abs(terrainPitch) > 0.46 || Math.abs(terrainRoll) > 0.48) {
        this.speed *= Math.max(0.75, 1.0 - 2.5 * dt);
      }
    }

    // Sub-step spring-damper integration (2 substeps for crisp high-stiffness stability)
    const subSteps = 2;
    const subDt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      const heaveForce = this.springK * (avgGroundY - this.position.y) - this.damperC * this.heaveVel;
      this.heaveVel += heaveForce * subDt;
      this.position.y += this.heaveVel * subDt;

      const pitchForce = this.pitchK * (targetPitch - this.suspPitch) - this.pitchC * this.pitchVel;
      this.pitchVel += pitchForce * subDt;
      this.suspPitch += this.pitchVel * subDt;

      if (isMoto && this.isBeingPickedUp) {
        // Driven directly by setPickupRoll() during human pickup animation
      } else if (isMoto && this.isFallen) {
        // Hard-body gravity tip-over onto pavement (accelerates under gravity, crisp ground impact)
        this.rollVel += this.fallSide * 15.5 * Math.max(0.28, Math.abs(Math.sin(this.suspRoll)) + 0.25) * subDt;
        this.suspRoll += this.rollVel * subDt;
        const hardLimit = 1.28;
        if (Math.abs(this.suspRoll) >= hardLimit) {
          this.suspRoll = this.fallSide * hardLimit;
          if (Math.abs(this.rollVel) > 0.9) {
            this.rollVel = -this.rollVel * 0.22;
            this.heaveVel -= 0.9;
          } else {
            this.rollVel = 0;
          }
        }
      } else {
        const rollForce = this.rollK * (targetRoll - this.suspRoll) - this.rollC * this.rollVel;
        this.rollVel += rollForce * subDt;
        this.suspRoll += this.rollVel * subDt;
      }
    }

    // Clamp chassis floor clearance so underbody never bottoms through pavement
    if (this.position.y < avgGroundY - 0.08) {
      this.position.y = avgGroundY - 0.08;
      if (this.heaveVel < 0) this.heaveVel *= -0.25;
    }

    // 5. Update Visual Chassis, Independent Wheel Travel & Steering
    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;

    if (this.carBody) {
      this.carBody.rotation.x = this.suspPitch;
      this.carBody.rotation.z = this.suspRoll;
      // Lift fallen motorcycle chassis so tires, footpegs, and handlebars rest ON the ground rather than clipping beneath it
      this.carBody.position.y = isMoto
        ? Math.max(0, (Math.abs(Math.sin(this.suspRoll)) - 0.12) * 0.26)
        : 0;
    }

    // Keep each tire planted on its own local elevation while body bounces on springs
    if (isMoto) {
      // Telescopic 25°-raked inverted front fork compression + pivoting rear aluminum swingarm + helical mono-shock
      const frontTravel = Math.max(-0.14, Math.min(0.16, hFL - this.position.y + this.suspPitch * 0.24));
      const rearTravel = Math.max(-0.14, Math.min(0.16, hRL - this.position.y - this.suspPitch * 0.22));
      if (this.forkSlider) {
        this.forkSlider.position.y = -0.608 + frontTravel / 0.906; // cos(0.44 rad) = 0.906
      }
      if (this.swingarmPivot) {
        this.swingarmPivot.rotation.x = rearTravel / 0.58;
      }
      if (this.shockSpring) {
        this.shockSpring.scale.y = Math.max(0.70, Math.min(1.22, 1.0 - rearTravel * 1.45));
      }
      if (this.kickstandPivot) {
        const standDeployed = !this.isOccupied && !this.abandonedInMotion && !this.isFallen && Math.abs(this.speed) < 0.25;
        // Deployed: angled down & left onto pavement; Retracted: folded up & back flush against frame
        const standTargetX = standDeployed ? 0.32 : 1.48;
        const standTargetZ = standDeployed ? 0.38 : -0.04;
        this.kickstandPivot.rotation.x += (standTargetX - this.kickstandPivot.rotation.x) * Math.min(1.0, 12.0 * dt);
        this.kickstandPivot.rotation.z += (standTargetZ - this.kickstandPivot.rotation.z) * Math.min(1.0, 12.0 * dt);
      }
    } else {
      const setWheelTravel = (hub: THREE.Object3D | null, cornerH: number) => {
        if (!hub) return;
        const travelOffset = Math.max(-0.18, Math.min(0.22, cornerH - this.position.y));
        hub.position.y = this.wheelRadius + travelOffset;
      };
      setWheelTravel(this.wheelHubs.FL, hFL);
      setWheelTravel(this.wheelHubs.FR, hFR);
      setWheelTravel(this.wheelHubs.RL, hRL);
      setWheelTravel(this.wheelHubs.RR, hRR);
    }

    if (this.steerFL) this.steerFL.rotation.y = this.steerAngle;
    if (this.steerFR) this.steerFR.rotation.y = this.steerAngle;

    const wheelSpinDelta = (this.speed * dt) / this.wheelRadius;
    for (let i = 0; i < this.wheels.length; i++) {
      this.wheels[i].rotation.x += wheelSpinDelta;
    }

    (['left', 'right'] as HeadlightSide[]).forEach(side => {
      const tailMat = this.taillights[side].mat;
      if (!tailMat) return;
      if (this.taillightDamage[side] >= 0.55) {
        tailMat.emissiveIntensity = 0.03;
      } else {
        tailMat.emissiveIntensity = isBrakingOrReversing ? 1.8 : 0.25;
      }
    });

    // 6. Animate Hinged Front Doors (Boarding pulse + manual toggle + side-crash warp)
    if (this.autoCloseTimerFL > 0) {
      this.autoCloseTimerFL -= dt;
      if (this.autoCloseTimerFL <= 0 || (this.isOccupied && Math.abs(this.speed) > 1.5)) {
        this.autoCloseTimerFL = 0;
        if (!this.doorsOpen) this.doorFLOpen = false;
      }
    }

    const maxDoorAngle = 1.05; // ~60 degrees open
    const warpFL = this.zoneDamage.left > 0.35 ? (this.zoneDamage.left - 0.35) * 0.32 : 0;
    const warpFR = this.zoneDamage.right > 0.35 ? (this.zoneDamage.right - 0.35) * 0.32 : 0;
    const targetFL = this.doorFLOpen ? maxDoorAngle : warpFL;
    const targetFR = this.doorFROpen ? maxDoorAngle : warpFR;
    const doorLerp = Math.min(1.0, 10.0 * dt);
    this.doorFLAngle += (targetFL - this.doorFLAngle) * doorLerp;
    this.doorFRAngle += (targetFR - this.doorFRAngle) * doorLerp;

    if (this.doorFLPivot) this.doorFLPivot.rotation.y = -this.doorFLAngle;
    if (this.doorFRPivot) this.doorFRPivot.rotation.y = this.doorFRAngle;

    // 6b. Animate Hinged Front Hood & Rear Trunk / Tailgate
    const hoodPop = this.zoneDamage.front > 0.55 ? 0.16 : 0;
    const targetHood = this.hoodOpen ? 0.88 : hoodPop;
    const maxTrunkAngle = this.bodyType === 'sedan' ? 1.05 : 1.26;
    const targetTrunk = this.trunkOpen ? maxTrunkAngle : 0;
    this.hoodAngle += (targetHood - this.hoodAngle) * doorLerp;
    this.trunkAngle += (targetTrunk - this.trunkAngle) * doorLerp;

    if (this.hoodPivot) this.hoodPivot.rotation.x = -this.hoodAngle;
    if (this.trunkPivot) this.trunkPivot.rotation.x = this.trunkAngle;

    // 7. Pooled Engine-Bay Smoke Animation (Zero allocations; inactive when damage < 45%)
    if (this.smokeGroup && this.smokeGroup.visible) {
      this.smokePhase += dt * (1.4 + this.damage * 0.012);
      const count = this.smokePuffs.length;
      for (let i = 0; i < count; i++) {
        const puff = this.smokePuffs[i];
        const t = (this.smokePhase + i / count) % 1;
        puff.position.set(
          Math.sin((this.smokePhase + i) * 3.1) * 0.14 * t,
          t * 1.15,
          -t * (0.25 + Math.abs(this.speed) * 0.08)
        );
        const s = 0.45 + t * 1.35;
        puff.scale.set(s, s, s);
      }
    }

    // 8. Pooled Glass Shatter Burst Animation (Zero allocations; hides after 0.85s)
    if (this.shatterGroup && this.shatterGroup.visible) {
      this.shatterTimer -= dt;
      if (this.shatterTimer <= 0) {
        this.shatterGroup.visible = false;
      } else {
        const elapsed = 0.85 - this.shatterTimer;
        const count = this.shatterShards.length;
        for (let i = 0; i < count; i++) {
          const shard = this.shatterShards[i];
          const angle = (i / count) * Math.PI * 2 + 0.4;
          const speed = 1.4 + (i % 3) * 0.55;
          shard.position.set(
            Math.cos(angle) * speed * elapsed,
            0.35 * elapsed - 4.2 * elapsed * elapsed,
            Math.sin(angle) * speed * elapsed
          );
          shard.rotation.set(elapsed * 8 + i, elapsed * 6, elapsed * 5);
        }
      }
    }
  }
}

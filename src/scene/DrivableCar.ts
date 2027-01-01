import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BoundingBox2D } from './PlayerCharacter';
import { WORLD_BOUNDS } from './MountainOffroad';
import { Textures } from './Textures';
import { batchStaticMeshes } from './StaticBatcher';
import { createHeadlightBeamMaterial } from './vehicles/HeadlightBeamShader';
import type { VehicleNetState } from '../logic/multiplayerTypes';
import { SnapshotBuffer } from '../network/SnapshotBuffer';

export type CarBodyType = 'sedan' | 'suv' | 'endeavour' | 'hatchback' | 'mini' | 'nsx' | 'motorcycle' | 'sportbike';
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
  maxBumpTravel: number;
  maxDroopTravel: number;
  maxBodyHeave: number;
  rollGain: number;
  maxBodyRoll: number;
  maxBodyPitch: number;
}

export const CAR_SPECS: Record<CarBodyType, CarSpecs> = {
  sedan: {
    mass: 1520,
    wheelRadius: 0.304,
    wheelBase: 2.69,
    trackHalfWidth: 0.735,
    halfWidth: 0.94,
    halfLength: 2.30,
    collisionRadius: 1.12,
    height: 1.85,
    exitOffset: 1.78,
    maxForwardSpeed: 22.0,
    maxReverseSpeed: -5.5,
    acceleration: 10.6,
    reverseAccel: 5.8,
    brakeDecel: 15.5,
    rollingDrag: 0.55,
    aeroDrag: 0.0056,
    maxSteerAngle: 0.68,
    maxLatAccel: 10.8,
    steerRate: 2.25,
    steerReturnRate: 3.6,
    springK: 145.0,
    damperC: 16.0,
    pitchK: 115.0,
    pitchC: 14.0,
    rollK: 125.0,
    rollC: 14.5,
    maxBumpTravel: 0.048,
    maxDroopTravel: 0.075,
    maxBodyHeave: 0.045,
    rollGain: 0.0072,
    maxBodyRoll: 0.080,
    maxBodyPitch: 0.055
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
    maxSteerAngle: 0.66,
    maxLatAccel: 11.8,
    steerRate: 2.30,
    steerReturnRate: 3.7,
    springK: 148.0,
    damperC: 16.8,
    pitchK: 122.0,
    pitchC: 15.2,
    rollK: 132.0,
    rollC: 16.0,
    maxBumpTravel: 0.085,
    maxDroopTravel: 0.115,
    maxBodyHeave: 0.072,
    rollGain: 0.0112,
    maxBodyRoll: 0.130,
    maxBodyPitch: 0.075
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
    maxSteerAngle: 0.64,
    maxLatAccel: 11.6,
    steerRate: 2.20,
    steerReturnRate: 3.6,
    springK: 158.0,
    damperC: 18.0,
    pitchK: 128.0,
    pitchC: 16.0,
    rollK: 145.0,
    rollC: 17.5,
    maxBumpTravel: 0.105,
    maxDroopTravel: 0.135,
    maxBodyHeave: 0.085,
    rollGain: 0.0126,
    maxBodyRoll: 0.145,
    maxBodyPitch: 0.082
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
    maxSteerAngle: 0.72,
    maxLatAccel: 11.2,
    steerRate: 2.45,
    steerReturnRate: 3.8,
    springK: 165.0,
    damperC: 17.5,
    pitchK: 130.0,
    pitchC: 15.0,
    rollK: 140.0,
    rollC: 15.5,
    maxBumpTravel: 0.040,
    maxDroopTravel: 0.065,
    maxBodyHeave: 0.038,
    rollGain: 0.0066,
    maxBodyRoll: 0.072,
    maxBodyPitch: 0.052
  },
  mini: {
    mass: 1210,
    wheelRadius: 0.34,
    wheelBase: 2.36,
    trackHalfWidth: 0.80,
    halfWidth: 0.88,
    halfLength: 1.90,
    collisionRadius: 1.02,
    height: 1.44,
    exitOffset: 1.56,
    maxForwardSpeed: 24.5,
    maxReverseSpeed: -6.5,
    acceleration: 12.6,
    reverseAccel: 6.4,
    brakeDecel: 18.0,
    rollingDrag: 0.48,
    aeroDrag: 0.0058,
    maxSteerAngle: 0.72,
    maxLatAccel: 12.2,
    steerRate: 2.65,
    steerReturnRate: 4.0,
    springK: 175.0,
    damperC: 18.5,
    pitchK: 138.0,
    pitchC: 15.8,
    rollK: 152.0,
    rollC: 16.5,
    maxBumpTravel: 0.032,
    maxDroopTravel: 0.055,
    maxBodyHeave: 0.030,
    rollGain: 0.0046,
    maxBodyRoll: 0.050,
    maxBodyPitch: 0.042
  },
  nsx: {
    mass: 1370,
    wheelRadius: 0.34,
    wheelBase: 2.56,
    trackHalfWidth: 0.91,
    halfWidth: 0.94,
    halfLength: 2.33,
    collisionRadius: 1.09,
    height: 1.28,
    exitOffset: 1.72,
    maxForwardSpeed: 32.5, // ~117 km/h mid-engine supercar top speed
    maxReverseSpeed: -6.8,
    acceleration: 14.4,
    reverseAccel: 6.5,
    brakeDecel: 19.8,
    rollingDrag: 0.44,
    aeroDrag: 0.0042,
    maxSteerAngle: 0.64,
    maxLatAccel: 13.0,
    steerRate: 2.60,
    steerReturnRate: 4.1,
    springK: 185.0,
    damperC: 19.2,
    pitchK: 150.0,
    pitchC: 17.0,
    rollK: 168.0,
    rollC: 18.0,
    maxBumpTravel: 0.022,
    maxDroopTravel: 0.045,
    maxBodyHeave: 0.020,
    rollGain: 0.0028,
    maxBodyRoll: 0.032,
    maxBodyPitch: 0.030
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
    maxSteerAngle: 0.76,
    maxLatAccel: 12.2,
    steerRate: 2.75,
    steerReturnRate: 4.2,
    springK: 135.0,
    damperC: 12.5,
    pitchK: 95.0,
    pitchC: 11.5,
    rollK: 110.0,
    rollC: 13.0,
    maxBumpTravel: 0.14,
    maxDroopTravel: 0.14,
    maxBodyHeave: 0.10,
    rollGain: 0.036,
    maxBodyRoll: 0.46,
    maxBodyPitch: 0.22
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
    maxSteerAngle: 0.70,
    maxLatAccel: 13.8,
    steerRate: 2.90,
    steerReturnRate: 4.4,
    springK: 155.0,
    damperC: 14.5,
    pitchK: 112.0,
    pitchC: 13.0,
    rollK: 128.0,
    rollC: 14.2,
    maxBumpTravel: 0.12,
    maxDroopTravel: 0.12,
    maxBodyHeave: 0.08,
    rollGain: 0.036,
    maxBodyRoll: 0.48,
    maxBodyPitch: 0.20
  }
};

export interface CarConfig {
  id: string;
  name: string;
  bodyType?: CarBodyType;
  model: THREE.Group;
  position: [number, number, number];
  heading: number; // Radians: 0 faces +Z, Math.PI faces -Z, Math.PI/2 faces +X
  isDisplayLocked?: boolean;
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
  public lateralSpeed: number = 0; // m/s signed sideways drift velocity (+right/local +X)
  public slipAngle: number = 0; // radians between velocity vector and heading
  public isDrifting: boolean = false;
  public driftIntensity: number = 0; // 0..1 normalized smoke/skid/audio intensity
  public brakingHard: boolean = false;
  public onGroundSurface: 'asphalt' | 'offroad' = 'asphalt';
  public steerAngle: number = 0;
  public isOccupied: boolean = false;
  public isRemoteOccupied: boolean = false;
  public isDisplayLocked: boolean = false;
  private remoteTargetState: VehicleNetState | null = null;
  private readonly remoteBuffer = new SnapshotBuffer({ renderDelayMs: 100, maxExtrapMs: 250 });

  // Exposed suspension, crash impulse & damage state for telemetry & testing
  public suspPitch: number = 0;
  public suspRoll: number = 0;
  public heaveVel: number = 0;
  private terrainFrame: THREE.Group | null = null;
  private terrainPitchSmooth: number = 0;
  private terrainRollSmooth: number = 0;
  private bodySuspPitch: number = 0;
  private bodySuspRoll: number = 0;
  private bodyHeaveOffset: number = 0;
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
  public roofOpen: boolean = false;
  public engineHatchOpen: boolean = false;
  public headlightsOn: boolean = false;
  public headlightPopProgress: number = 0;
  public hoodAngle: number = 0;
  public trunkAngle: number = 0;
  public engineHatchAngle: number = 0;
  private roofOpenProgress: number = 0;
  private roofBaseZ: number = 0;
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
  private readonly maxBumpTravel: number;
  private readonly maxDroopTravel: number;
  private readonly maxBodyHeave: number;
  private readonly rollGain: number;
  private readonly maxBodyRoll: number;
  private readonly maxBodyPitch: number;

  private pitchVel: number = 0;
  private rollVel: number = 0;
  public crashRoll: number = 0;
  private crashRollVel: number = 0;
  private crashPitch: number = 0;
  private crashPitchVel: number = 0;
  public isRolledOver: boolean = false;
  private prevSpeed: number = 0;
  public isFallen: boolean = false;
  private abandonedInMotion: boolean = false;
  private isBeingPickedUp: boolean = false;
  private fallSide: number = -1;

  private readonly wheelRadius: number;
  public readonly wheelBase: number;
  public readonly trackHalfWidth: number;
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
  private doorRLPivot: THREE.Object3D | null = null;
  private doorRRPivot: THREE.Object3D | null = null;
  private doorRLAngle: number = 0;
  private doorRRAngle: number = 0;
  private hoodPivot: THREE.Object3D | null = null;
  private trunkPivot: THREE.Object3D | null = null;
  private engineHatchPivot: THREE.Object3D | null = null;
  private engineHatchStruts: { mesh: THREE.Object3D; baseLocal: THREE.Vector3; attachHatch: THREE.Vector3 }[] = [];
  private roofPivot: THREE.Object3D | null = null;
  private roofCanopy: THREE.Object3D | null = null;
  private roofRearGreenhouse: THREE.Object3D | null = null;
  private roofFoldedStack: THREE.Object3D | null = null;
  private doorWindowDrops: THREE.Object3D[] = [];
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
  private popupHeadlights: { obj: THREE.Object3D; baseRotX: number; liftAngle: number }[] = [];
  private headlightBeams: THREE.Mesh[] = [];
  private static ambientBeamVisibility: number = 0.0;
  private static sharedBeamMat: THREE.ShaderMaterial | null = null;

  public static setAmbientBeamVisibility(visibility: number): void {
    DrivableCar.ambientBeamVisibility = Math.max(0, Math.min(1, visibility));
    if (DrivableCar.sharedBeamMat) {
      DrivableCar.sharedBeamMat.uniforms.uVisibility.value = DrivableCar.ambientBeamVisibility;
    }
  }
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
    this.isDisplayLocked = Boolean(config.isDisplayLocked);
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
    this.maxBumpTravel = specs.maxBumpTravel;
    this.maxDroopTravel = specs.maxDroopTravel;
    this.maxBodyHeave = specs.maxBodyHeave;
    this.rollGain = specs.rollGain;
    this.maxBodyRoll = specs.maxBodyRoll;
    this.maxBodyPitch = specs.maxBodyPitch;

    this.group = config.model;
    this.position = new THREE.Vector3(...config.position);
    this.heading = config.heading;

    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
    this.group.userData = { carId: this.id, carName: this.name, bodyType: this.bodyType };

    this.bindModelParts(this.group);

    // Wrap 4-wheeler chassis + wheel hubs inside a terrain-aligned frame so wheels
    // stay centered in their wheel arches on steep mountain slopes while carBody rolls/pitches independently.
    if (!this.isTwoWheeler()) {
      const frame = new THREE.Group();
      frame.name = 'terrainFrame';
      const existingChildren = [...this.group.children];
      for (let i = 0; i < existingChildren.length; i++) {
        frame.add(existingChildren[i]);
      }
      this.group.add(frame);
      this.terrainFrame = frame;
    }

    this.bindInput();
    this.buildHeadlightBeams();
    this.syncHeadlightMaterials();

    if (this.isTwoWheeler() && this.kickstandPivot) {
      this.kickstandPivot.rotation.set(0.32, 0, 0.38);
    }
    if (this.bodyType === 'sedan') {
      this.tryAttachCustomSedanGLB();
    } else if (this.bodyType === 'nsx') {
      this.tryAttachCustomNSXGLB();
    } else if (this.bodyType === 'hatchback') {
      this.tryAttachCustomCivicGLB();
    } else if (this.bodyType === 'mini') {
      this.tryAttachCustomMiniGLB();
    } else if (this.bodyType === 'suv') {
      this.tryAttachCustomPorscheGLB();
    } else if (this.bodyType === 'sportbike') {
      this.tryAttachCustomH2RGLB();
    }
  }

  private static sedanGlbPromise: Promise<THREE.Group> | null = null;
  private static nsxGlbPromise: Promise<THREE.Group> | null = null;
  private static civicGlbPromise: Promise<THREE.Group> | null = null;
  private static miniGlbPromise: Promise<THREE.Group> | null = null;
  private static porscheGlbPromise: Promise<THREE.Group> | null = null;
  private static h2rGlbPromise: Promise<THREE.Group> | null = null;

  private bindModelParts(root: THREE.Object3D): void {
    this.carBody = null;
    this.doorFLPivot = null;
    this.doorFRPivot = null;
    this.doorRLPivot = null;
    this.doorRRPivot = null;
    this.hoodPivot = null;
    this.trunkPivot = null;
    this.engineHatchPivot = null;
    this.engineHatchStruts.length = 0;
    this.roofPivot = null;
    this.roofCanopy = null;
    this.roofRearGreenhouse = null;
    this.roofFoldedStack = null;
    this.doorWindowDrops.length = 0;
    this.frontClipMesh = null;
    this.rearClipMesh = null;
    this.frontBumperMesh = null;
    this.rearBumperMesh = null;
    this.smokeGroup = null;
    this.smokePuffs.length = 0;
    this.shatterGroup = null;
    this.shatterShards.length = 0;
    this.glassMeshes.front = null;
    this.glassMeshes.rear = null;
    this.glassMeshes.left = null;
    this.glassMeshes.right = null;
    this.glassShards.front = null;
    this.glassShards.rear = null;
    this.glassShards.left = null;
    this.glassShards.right = null;
    this.steerFL = null;
    this.steerFR = null;
    this.forkSlider = null;
    this.swingarmPivot = null;
    this.kickstandPivot = null;
    this.shockSpring = null;
    this.wheelHubs.FL = null;
    this.wheelHubs.FR = null;
    this.wheelHubs.RL = null;
    this.wheelHubs.RR = null;
    this.wheels.length = 0;
    this.popupHeadlights.length = 0;
    this.headlights.left.mesh = null;
    this.headlights.left.mat = null;
    this.headlights.right.mesh = null;
    this.headlights.right.mat = null;
    this.taillights.left = { mesh: null, mat: null };
    this.taillights.right = { mesh: null, mat: null };
    this.shadowCasters.length = 0;

    // Locate articulated suspension, steering, door, hood, trunk & damageable parts
    root.traverse((child) => {
      if (child.name === 'carBody') this.carBody = child;
      else if (child.name === 'doorFL') this.doorFLPivot = child;
      else if (child.name === 'doorFR') this.doorFRPivot = child;
      else if (child.name === 'doorRL') this.doorRLPivot = child;
      else if (child.name === 'doorRR') this.doorRRPivot = child;
      else if (child.name === 'hoodPivot') this.hoodPivot = child;
      else if (child.name === 'trunkPivot') this.trunkPivot = child;
      else if (child.name === 'engineHatchPivot') this.engineHatchPivot = child;
      else if (child.name.startsWith('engineHatchStrut_')) {
        const b = child.userData?.baseLocal;
        const a = child.userData?.attachHatch;
        const baseLocal = b ? new THREE.Vector3(b.x, b.y, b.z) : child.position.clone();
        const attachHatch = a ? new THREE.Vector3(a.x, a.y, a.z) : new THREE.Vector3(baseLocal.x, 0.05, -0.58);
        this.engineHatchStruts.push({ mesh: child, baseLocal, attachHatch });
      }
      else if (child.name === 'roofPivot') {
        this.roofPivot = child;
        this.roofBaseZ = child.position.z;
      } else if (child.name === 'roofCanopy') {
        this.roofCanopy = child;
      } else if (child.name === 'roofRearGreenhouse') {
        this.roofRearGreenhouse = child;
      } else if (child.name === 'roofFoldedStack') {
        this.roofFoldedStack = child;
      } else if (child.name === 'doorWindowDrop') {
        this.doorWindowDrops.push(child);
      }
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
      else if (child.name.startsWith('popupHeadlight_')) {
        const lift = typeof child.userData?.popupLiftAngle === 'number' ? child.userData.popupLiftAngle : 0.72;
        this.popupHeadlights.push({ obj: child, baseRotX: child.rotation.x, liftAngle: lift });
      } else if (child.name.startsWith('headlight_') && (child as THREE.Mesh).isMesh) {
        const side = this.getLampSide(child);
        const mesh = child as THREE.Mesh;
        this.headlights[side].mesh = mesh;
        this.headlights[side].mat = mesh.material as THREE.MeshStandardMaterial;
      } else if (child.name.startsWith('headlightBezel_')) {
        const side = this.getLampSide(child);
        this.headlights[side].bezel = child;
        this.headlights[side].bezelBasePos.copy(child.position);
        this.headlights[side].bezelBaseRot.copy(child.rotation);
      } else if (child.name.startsWith('headlightBlinker_') && (child as THREE.Mesh).isMesh) {
        const side = this.getLampSide(child);
        const mesh = child as THREE.Mesh;
        this.headlights[side].blinker = mesh;
        this.headlights[side].blinkerMat = mesh.material as THREE.MeshStandardMaterial;
      } else if (child.name.startsWith('taillight') && (child as THREE.Mesh).isMesh) {
        const side = this.getLampSide(child);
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
  }

  private tryAttachCustomNSXGLB(): void {
    if (typeof window === 'undefined' || !window.location || !window.location.origin) return;
    if (!DrivableCar.nsxGlbPromise) {
      const loader = new GLTFLoader();
      DrivableCar.nsxGlbPromise = new Promise<THREE.Group>((resolve, reject) => {
        loader.load('/models/cars/honda_nsx.glb', (gltf) => resolve(gltf.scene), undefined, reject);
      });
    }
    const isWhiteVariant =
      this.id.toLowerCase().includes('white') || this.name.toLowerCase().includes('white');
    DrivableCar.nsxGlbPromise
      .then((src) => {
        const clone = src.clone(true);
        clone.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const clonedMats = srcMats.map((sm) => {
            if (!sm) return sm;
            const m = sm.clone() as THREE.MeshStandardMaterial;
            const mn = String(m.name || '').toLowerCase();
            const isGlass = mn.includes('glass');
            if (mn === 'nsx_paint') {
              if (isWhiteVariant) {
                m.color.setHex(0xeceae2);
                m.metalness = 0.14;
                m.roughness = 0.20;
              } else {
                // Iconic Formula Red clearcoat
                m.color.setHex(0xc8141b);
                m.metalness = 0.22;
                m.roughness = 0.18;
              }
              m.envMapIntensity = 1.45;
            } else if (mn === 'nsx_roof') {
              m.envMapIntensity = 1.50;
            } else if (isGlass) {
              m.transparent = true;
              m.opacity = mn.includes('rear') ? 0.44 : 0.36;
              m.depthWrite = false;
              m.side = THREE.DoubleSide;
              m.roughness = 0.06;
              m.metalness = 0.22;
              m.envMapIntensity = 1.55;
            } else if (mn === 'nsx_rim' || mn === 'nsx_exhaust' || mn === 'nsx_headhousing') {
              m.envMapIntensity = 1.45;
            } else if (mn === 'nsx_headlightlens') {
              m.emissive.setHex(0xfff4dc);
              m.emissiveIntensity = 0;
            } else if (mn === 'nsx_taillight') {
              m.emissive.setHex(0xd91216);
              m.emissiveIntensity = 0.12;
            }
            return m;
          });
          mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
          const isGlassMesh = clonedMats.some((m) => String((m as THREE.Material)?.name || '').toLowerCase().includes('glass'));
          mesh.castShadow = !isGlassMesh;
          mesh.receiveShadow = !isGlassMesh;
        });

        const host = this.terrainFrame || this.group;
        while (host.children.length > 0) {
          host.remove(host.children[0]);
        }
        host.add(clone);
        this.batchStaticCarBody(clone);
        this.headlightBeams.length = 0;
        this.bindModelParts(host);
        this.buildHeadlightBeams();
        this.syncHeadlightMaterials();
        this.setShadowsEnabled(this.shadowsEnabled);
        // Preserve live lighting/pop-up state if swapped after startup
        if (this.popupHeadlights.length > 0) {
          for (let i = 0; i < this.popupHeadlights.length; i++) {
            const slot = this.popupHeadlights[i];
            slot.obj.rotation.x = slot.baseRotX - slot.liftAngle * this.headlightPopProgress;
          }
        }
      })
      .catch(() => {
        // Keep procedural NSX fallback if GLB fails to load
      });
  }

  /**
   * Merges static same-material meshes inside a GLB car's `carBody` to slash draw calls
   * without touching doors, hood, trunk, engine hatch, wheels, steering, headlights, or glass.
   */
  private batchStaticCarBody(root: THREE.Object3D): void {
    const carBody = root.getObjectByName('carBody');
    if (!carBody) return;
    const excludes: THREE.Object3D[] = [];
    carBody.traverse((o) => {
      const n = o.name;
      if (
        n === 'doorFL' ||
        n === 'doorFR' ||
        n === 'doorRL' ||
        n === 'doorRR' ||
        n === 'hoodPivot' ||
        n === 'trunkPivot' ||
        n === 'frontBumper' ||
        n === 'rearBumper' ||
        n === 'smokeGroup' ||
        n === 'shatterGroup' ||
        n === 'engineHatchPivot' ||
        n === 'roofPivot' ||
        n.startsWith('engineHatchStrut_') ||
        n.startsWith('headlight') ||
        n.startsWith('taillight') ||
        n.startsWith('popupHeadlight') ||
        n.startsWith('windshield') ||
        n.startsWith('rearGlass') ||
        n.startsWith('rearShards') ||
        n.startsWith('wheel') ||
        n.startsWith('steer') ||
        n.startsWith('glass') ||
        n.startsWith('license')
      ) {
        excludes.push(o);
      }
    });
    batchStaticMeshes(carBody, {
      excludeObjects: excludes,
      namePrefix: `CarBody_${this.bodyType}`
    });
  }

  /**
   * Builds pooled engine-bay smoke puffs, shattered-glass burst particles, and jagged window corner shards
   * so GLB vehicles (starting with the Mercedes W210 executive sedan) have complete progressive damage visuals.
   */
  private attachGlbDamageEffects(carBody: THREE.Object3D, opts: { smokeZ: number; smokeY: number; glassY: number; halfW: number; frontZ: number; rearZ: number }): void {
    const smokeGroup = new THREE.Group();
    smokeGroup.name = 'smokeGroup';
    smokeGroup.position.set(0, opts.smokeY, opts.smokeZ);
    smokeGroup.visible = false;
    const puffGeo = new THREE.SphereGeometry(0.16, 7, 6);
    const puffMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 1.0,
      metalness: 0.0,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });
    for (let i = 0; i < 6; i++) {
      const puff = new THREE.Mesh(puffGeo, puffMat);
      puff.name = `smokePuff_${i}`;
      smokeGroup.add(puff);
    }
    carBody.add(smokeGroup);

    const shardGeo = new THREE.TetrahedronGeometry(0.042, 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.82
    });
    const shatterGroup = new THREE.Group();
    shatterGroup.name = 'shatterGroup';
    shatterGroup.visible = false;
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Mesh(shardGeo, shardMat);
      s.name = `shatterShard_${i}`;
      shatterGroup.add(s);
    }
    carBody.add(shatterGroup);

    const makeCornerShards = (name: string, parent: THREE.Object3D, positions: [number, number, number][]) => {
      const g = new THREE.Group();
      g.name = name;
      g.visible = false;
      for (let i = 0; i < positions.length; i++) {
        const m = new THREE.Mesh(shardGeo, shardMat);
        const p = positions[i];
        m.position.set(p[0], p[1], p[2]);
        m.scale.set(1.2, 0.9, 1.0);
        m.rotation.set(i * 0.9, i * 1.3, i * 0.5);
        g.add(m);
      }
      parent.add(g);
    };

    makeCornerShards('windshieldShards', carBody, [
      [-0.56, opts.glassY - 0.10, opts.frontZ],
      [0.56, opts.glassY - 0.10, opts.frontZ],
      [-0.48, opts.glassY + 0.18, opts.frontZ - 0.36],
      [0.48, opts.glassY + 0.18, opts.frontZ - 0.36]
    ]);
    makeCornerShards('rearShards', carBody, [
      [-0.52, opts.glassY - 0.06, opts.rearZ],
      [0.52, opts.glassY - 0.06, opts.rearZ],
      [-0.45, opts.glassY + 0.16, opts.rearZ + 0.32],
      [0.45, opts.glassY + 0.16, opts.rearZ + 0.32]
    ]);
    const doorFL = carBody.getObjectByName('doorFL');
    if (doorFL) {
      makeCornerShards('doorFLShards', doorFL, [
        [-0.08, 0.44, -0.18],
        [-0.10, 0.44, -0.82],
        [-0.14, 0.68, -0.52]
      ]);
    }
    const doorFR = carBody.getObjectByName('doorFR');
    if (doorFR) {
      makeCornerShards('doorFRShards', doorFR, [
        [0.08, 0.44, -0.18],
        [0.10, 0.44, -0.82],
        [0.14, 0.68, -0.52]
      ]);
    }
  }

  private tryAttachCustomSedanGLB(): void {
    if (typeof window === 'undefined' || !window.location || !window.location.origin) return;
    if (!DrivableCar.sedanGlbPromise) {
      const loader = new GLTFLoader();
      DrivableCar.sedanGlbPromise = new Promise<THREE.Group>((resolve, reject) => {
        loader.load('/models/cars/executive_sedan.glb', (gltf) => resolve(gltf.scene), undefined, reject);
      });
    }
    const idL = `${this.id} ${this.name}`.toLowerCase();
    // Classic Mercedes-Benz W210 E-Class factory metallic finishes mapped onto existing sedan slots
    const paintHex =
      idL.includes('inspector') || idL.includes('navy') || idL.includes('cruiser')
        ? 0x1e3357 // Obsidian Midnight Navy Metallic
        : idL.includes('pierre') || idL.includes('driveway') || idL.includes('sport') || idL.includes('red')
          ? 0x981f28 // Almandine Red Metallic
          : idL.includes('amber') || idL.includes('cream') || idL.includes('town') || idL.includes('gold')
            ? 0xc4ab7c // Champagne Desert Gold Metallic
            : 0xcbd2da; // Brilliant Silver Metallic

    DrivableCar.sedanGlbPromise
      .then((src) => {
        const clone = src.clone(true);
        clone.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const clonedMats = srcMats.map((sm) => {
            if (!sm) return sm;
            const m = sm.clone() as THREE.MeshStandardMaterial;
            const mn = String(m.name || '').toLowerCase();
            if (mn === 'sedan_paint') {
              m.color.setHex(paintHex);
              m.metalness = paintHex === 0xcbd2da ? 0.52 : 0.34;
              m.roughness = 0.16;
              m.envMapIntensity = 1.55;
            } else if (mn === 'sedan_chrome' || mn === 'sedan_rim' || mn === 'sedan_rotor') {
              m.envMapIntensity = 1.55;
            } else if (mn.startsWith('sedan_glass_')) {
              m.transparent = true;
              m.opacity = mn.includes('rear') ? 0.44 : 0.38;
              m.depthWrite = false;
              m.side = THREE.DoubleSide;
              m.roughness = 0.06;
              m.metalness = 0.18;
              m.envMapIntensity = 1.5;
            } else if (mn.startsWith('sedan_headlight_')) {
              m.transparent = true;
              m.opacity = 0.78;
              m.emissive.setHex(0xfff4dc);
              m.emissiveIntensity = 0;
              m.roughness = 0.06;
              m.envMapIntensity = 1.55;
            } else if (mn.startsWith('sedan_taillight_')) {
              m.emissive.setHex(0xd91216);
              m.emissiveIntensity = 0.16;
              m.envMapIntensity = 1.3;
            } else if (mn === 'sedan_caliper') {
              m.envMapIntensity = 1.35;
            } else if (mn === 'sedan_tire') {
              m.roughness = 0.84;
              m.metalness = 0.0;
            }
            return m;
          });
          mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
          const isGlassMesh = clonedMats.some((m) => {
            const mn = String((m as THREE.Material)?.name || '').toLowerCase();
            return mn.startsWith('sedan_glass_') || mn.startsWith('sedan_headlight_');
          });
          mesh.castShadow = !isGlassMesh;
          mesh.receiveShadow = !isGlassMesh;
        });

        const host = this.terrainFrame || this.group;
        while (host.children.length > 0) {
          host.remove(host.children[0]);
        }
        host.add(clone);
        const carBody = clone.getObjectByName('carBody');
        if (carBody) {
          this.attachGlbDamageEffects(carBody, {
            smokeZ: 1.52,
            smokeY: 0.76,
            glassY: 1.06,
            halfW: 0.76,
            frontZ: 0.92,
            rearZ: -1.68
          });
        }
        this.batchStaticCarBody(clone);
        this.headlightBeams.length = 0;
        this.bindModelParts(host);
        this.buildHeadlightBeams();
        this.syncHeadlightMaterials();
        this.updateVisualDamage();
        this.setShadowsEnabled(this.shadowsEnabled);
      })
      .catch(() => {
        // Keep procedural sedan fallback if GLB fails to load
      });
  }

  private tryAttachCustomCivicGLB(): void {
    if (typeof window === 'undefined' || !window.location || !window.location.origin) return;
    if (!DrivableCar.civicGlbPromise) {
      const loader = new GLTFLoader();
      DrivableCar.civicGlbPromise = new Promise<THREE.Group>((resolve, reject) => {
        loader.load('/models/cars/civic_ek9.glb', (gltf) => resolve(gltf.scene), undefined, reject);
      });
    }
    const idL = `${this.id} ${this.name}`.toLowerCase();
    // Classic EK9 Type R factory finishes mapped cleanly onto existing hatchback variants
    const paintTint =
      idL.includes('yellow') || idL.includes('sunburst') || idL.includes('pocket')
        ? 0xf5cc2e // Sunlight Yellow EK9
        : idL.includes('coral') || idL.includes('oakridge')
          ? 0xdf3a3e // Milano Red EK9
          : 0xf4f4f0; // Championship White EK9

    DrivableCar.civicGlbPromise
      .then((src) => {
        const clone = src.clone(true);
        clone.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const clonedMats = srcMats.map((sm) => {
            if (!sm) return sm;
            const m = sm.clone() as THREE.MeshStandardMaterial;
            const mn = String(m.name || '').toLowerCase();
            if (mn.includes('body_mat')) {
              m.color.setHex(paintTint);
              m.metalness = 0.14;
              m.roughness = 0.18;
              m.envMapIntensity = 1.4;
            } else if (mn.includes('glass_02') || mn.includes('civic_taillight')) {
              m.emissive.setHex(0xd91216);
              m.emissiveIntensity = 0.16;
              m.envMapIntensity = 1.3;
            } else if (mn.includes('civic_headlight')) {
              m.transparent = true;
              m.opacity = 0.85;
              m.emissive.setHex(0xfff4dc);
              m.emissiveIntensity = 0;
              m.roughness = 0.08;
              m.envMapIntensity = 1.5;
            } else if (mn.includes('glass_mat')) {
              m.transparent = true;
              m.opacity = 0.28;
              m.depthWrite = false;
              m.side = THREE.DoubleSide;
              m.roughness = 0.06;
              m.metalness = 0.16;
              m.envMapIntensity = 1.5;
            } else if (mn.includes('silver_mat') || mn.includes('mirror_mat')) {
              m.envMapIntensity = 1.45;
            }
            return m;
          });
          mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
          const isGlassMesh = clonedMats.some((m) => String((m as THREE.Material)?.name || '').toLowerCase().includes('glass_mat'));
          mesh.castShadow = !isGlassMesh;
          mesh.receiveShadow = !isGlassMesh;
        });

        const host = this.terrainFrame || this.group;
        while (host.children.length > 0) {
          host.remove(host.children[0]);
        }
        host.add(clone);
        this.batchStaticCarBody(clone);
        this.headlightBeams.length = 0;
        this.bindModelParts(host);
        this.buildHeadlightBeams();
        this.syncHeadlightMaterials();
        this.setShadowsEnabled(this.shadowsEnabled);
      })
      .catch(() => {
        // Keep procedural hatchback fallback if GLB fails to load
      });
  }

  private tryAttachCustomMiniGLB(): void {
    if (typeof window === 'undefined' || !window.location || !window.location.origin) return;
    if (!DrivableCar.miniGlbPromise) {
      const loader = new GLTFLoader();
      DrivableCar.miniGlbPromise = new Promise<THREE.Group>((resolve, reject) => {
        loader.load('/models/cars/mini_cooper.glb', (gltf) => resolve(gltf.scene), undefined, reject);
      });
    }
    const idL = `${this.id} ${this.name}`.toLowerCase();
    const isSunny = idL.includes('sunny') || idL.includes('yellow');
    const bodyHex = isSunny ? 0xeab308 : 0x3b6e50; // Sunny Yellow vs British Racing Sage Green
    const roofHex = isSunny ? 0x16181d : 0xeeede8; // Contrast gloss black vs crisp white roof & mirror caps

    DrivableCar.miniGlbPromise
      .then((src) => {
        const clone = src.clone(true);
        clone.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const clonedMats = srcMats.map((sm) => {
            if (!sm) return sm;
            const m = sm.clone() as THREE.MeshStandardMaterial;
            const mn = String(m.name || '').toLowerCase();
            if (mn === 'kuzov_main_color') {
              m.color.setHex(bodyHex);
              m.metalness = isSunny ? 0.18 : 0.28;
              m.roughness = 0.18;
              m.envMapIntensity = 1.45;
            } else if (mn === 'kuzov_potolok' || mn === 'mirrors_color') {
              m.color.setHex(roofHex);
              m.metalness = isSunny ? 0.22 : 0.08;
              m.roughness = 0.16;
              m.envMapIntensity = 1.45;
            } else if (mn === 'panarama') {
              m.transparent = true;
              m.opacity = 0.72;
              m.depthWrite = false;
              m.side = THREE.DoubleSide;
              m.envMapIntensity = 1.5;
            } else if (mn.includes('glass_windows')) {
              m.transparent = true;
              m.opacity = 0.34;
              m.depthWrite = false;
              m.side = THREE.DoubleSide;
              m.roughness = 0.06;
              m.metalness = 0.18;
              m.envMapIntensity = 1.5;
            } else if (mn.includes('mini_headlight')) {
              m.transparent = true;
              m.opacity = 0.80;
              m.emissive.setHex(0xfff4dc);
              m.emissiveIntensity = 0;
              m.roughness = 0.06;
              m.envMapIntensity = 1.5;
            } else if (mn.includes('mini_taillight') || mn.includes('glass_backlights')) {
              m.emissive.setHex(0xd91216);
              m.emissiveIntensity = 0.18;
              m.envMapIntensity = 1.3;
            } else if (mn.includes('back_lights_emissive')) {
              m.emissive.setHex(0xef2323);
              m.emissiveIntensity = 0.45;
            } else if (mn.includes('koleso_mat_base') || mn.includes('koles_mat_spec') || mn.includes('tormoz')) {
              m.envMapIntensity = 1.45;
            }
            return m;
          });
          mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
          const isGlassMesh = clonedMats.some((m) => {
            const mn = String((m as THREE.Material)?.name || '').toLowerCase();
            return mn.includes('glass_windows') || mn.includes('panarama');
          });
          mesh.castShadow = !isGlassMesh;
          mesh.receiveShadow = !isGlassMesh;
        });

        const host = this.terrainFrame || this.group;
        while (host.children.length > 0) {
          host.remove(host.children[0]);
        }
        host.add(clone);
        this.batchStaticCarBody(clone);
        this.headlightBeams.length = 0;
        this.bindModelParts(host);
        this.buildHeadlightBeams();
        this.syncHeadlightMaterials();
        this.setShadowsEnabled(this.shadowsEnabled);
        if (this.roofPivot) {
          this.roofBaseZ = this.roofPivot.position.z;
        }
      })
      .catch(() => {
        // Keep procedural Mini Cooper fallback if GLB fails to load
      });
  }

  private tryAttachCustomPorscheGLB(): void {
    if (typeof window === 'undefined' || !window.location || !window.location.origin) return;
    if (!DrivableCar.porscheGlbPromise) {
      const loader = new GLTFLoader();
      DrivableCar.porscheGlbPromise = new Promise<THREE.Group>((resolve, reject) => {
        loader.load('/models/cars/porsche_930.glb', (gltf) => resolve(gltf.scene), undefined, reject);
      });
    }
    const idL = `${this.id} ${this.name}`.toLowerCase();
    // Classic 1975 Porsche 911 (930) Turbo factory finishes replacing the normal SUV slots
    const paintHex =
      idL.includes('urban') || idL.includes('pearl') || idL.includes('white')
        ? 0xefece4 // Grand Prix White
        : idL.includes('dockside') || idL.includes('charcoal') || idL.includes('patrol')
          ? 0x5a616b // Slate / Gunmetal Metallic
          : idL.includes('ridge') || idL.includes('pinecrest')
            ? 0xc61a1e // Guards Red
            : 0x1f4a36; // Oak Green Metallic

    DrivableCar.porscheGlbPromise
      .then((src) => {
        const clone = src.clone(true);
        clone.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const clonedMats = srcMats.map((sm) => {
            if (!sm) return sm;
            const m = sm.clone() as THREE.MeshStandardMaterial;
            const mn = String(m.name || '').toLowerCase();
            if (mn === 'coat' || mn === 'paint') {
              m.color.setHex(paintHex);
              m.metalness = paintHex === 0xefece4 ? 0.14 : 0.26;
              m.roughness = 0.15;
              m.envMapIntensity = 1.5;
            } else if (mn === 'glass') {
              m.transparent = true;
              m.opacity = 0.36;
              m.depthWrite = false;
              m.side = THREE.DoubleSide;
              m.roughness = 0.06;
              m.metalness = 0.20;
              m.envMapIntensity = 1.5;
            } else if (mn.includes('porsche_headlight')) {
              m.transparent = true;
              m.opacity = 0.78;
              m.emissive.setHex(0xfff4dc);
              m.emissiveIntensity = 0;
              m.roughness = 0.06;
              m.envMapIntensity = 1.5;
            } else if (mn.includes('porsche_taillight')) {
              m.emissive.setHex(0xd91216);
              m.emissiveIntensity = 0.16;
              m.envMapIntensity = 1.3;
            } else if (mn.includes('930_chromes') || mn.includes('930_rim')) {
              m.envMapIntensity = 1.48;
            }
            return m;
          });
          mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
          const isGlassMesh = clonedMats.some((m) => String((m as THREE.Material)?.name || '').toLowerCase() === 'glass');
          mesh.castShadow = !isGlassMesh;
          mesh.receiveShadow = !isGlassMesh;
        });

        const host = this.terrainFrame || this.group;
        while (host.children.length > 0) {
          host.remove(host.children[0]);
        }
        host.add(clone);
        this.batchStaticCarBody(clone);
        this.headlightBeams.length = 0;
        this.bindModelParts(host);
        this.buildHeadlightBeams();
        this.syncHeadlightMaterials();
        this.setShadowsEnabled(this.shadowsEnabled);
      })
      .catch(() => {
        // Keep procedural fallback if GLB fails to load
      });
  }

  private tryAttachCustomH2RGLB(): void {
    if (typeof window === 'undefined' || !window.location || !window.location.origin) return;
    if (!DrivableCar.h2rGlbPromise) {
      const loader = new GLTFLoader();
      DrivableCar.h2rGlbPromise = new Promise<THREE.Group>((resolve, reject) => {
        loader.load('/models/cars/kawasaki_h2r.glb', (gltf) => resolve(gltf.scene), undefined, reject);
      });
    }
    DrivableCar.h2rGlbPromise
      .then((src) => {
        const clone = src.clone(true);
        clone.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const clonedMats = srcMats.map((sm) => {
            if (!sm) return sm;
            const m = sm.clone() as THREE.MeshStandardMaterial;
            const mn = String(m.name || '').toLowerCase();
            if (mn === 'vt_liu.001') {
              m.envMapIntensity = 1.6;
            } else if (mn === 'vt_liu.006') {
              m.envMapIntensity = 1.4;
            } else if (mn === 'vt_liu.002' || mn === 'vt_liu') {
              m.envMapIntensity = 1.5;
            } else if (mn === 'vt_liu.015') {
              m.transparent = true;
              m.opacity = 0.42;
              m.depthWrite = false;
              m.side = THREE.DoubleSide;
              m.envMapIntensity = 1.5;
            }
            return m;
          });
          mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
          const isGlassMesh = clonedMats.some((m) => String((m as THREE.Material)?.name || '').toLowerCase() === 'vt_liu.015');
          mesh.castShadow = !isGlassMesh;
          mesh.receiveShadow = !isGlassMesh;
        });

        while (this.group.children.length > 0) {
          this.group.remove(this.group.children[0]);
        }
        this.group.add(clone);
        this.headlightBeams.length = 0;
        this.bindModelParts(this.group);
        this.setShadowsEnabled(this.shadowsEnabled);
      })
      .catch(() => {
        // Keep procedural H2R fallback if GLB fails to load
      });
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

  private getLampSide(obj: THREE.Object3D): HeadlightSide {
    let x = 0;
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== this.group) {
      x += cur.position.x;
      cur = cur.parent;
    }
    if (Math.abs(x) < 1e-4 && (obj as THREE.Mesh).isMesh) {
      const g = (obj as THREE.Mesh).geometry;
      if (g) {
        if (!g.boundingBox) g.computeBoundingBox();
        if (g.boundingBox) x += 0.5 * (g.boundingBox.min.x + g.boundingBox.max.x);
      }
    }
    return x >= 0 ? 'left' : 'right';
  }

  private buildHeadlightBeams() {
    if (!DrivableCar.sharedBeamMat) {
      DrivableCar.sharedBeamMat = createHeadlightBeamMaterial({
        color: 0xfef3c7,
        maxOpacity: 0.15,
        edgePower: 2.7,
        falloffPower: 2.3
      });
      DrivableCar.sharedBeamMat.uniforms.uVisibility.value = DrivableCar.ambientBeamVisibility;
    }
    const beamMat = DrivableCar.sharedBeamMat;
    const beamLen = 4.8;
    const beamGeo = new THREE.ConeGeometry(0.62, beamLen, 18, 1, true);
    beamGeo.translate(0, -beamLen * 0.5, 0);
    beamGeo.rotateX(-Math.PI / 2);

    const sides: HeadlightSide[] = this.isTwoWheeler() ? ['left'] : ['left', 'right'];
    sides.forEach((side) => {
      const slot = this.headlights[side];
      if (!slot.mesh) return;
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.name = `headlightBeam_${side}`;
      beam.visible = false;
      beam.position.set(0, 0, 0.04);
      if (slot.mesh.geometry && slot.mesh.position.lengthSq() < 1e-4) {
        slot.mesh.geometry.computeBoundingBox();
        const bb = slot.mesh.geometry.boundingBox;
        if (bb) {
          beam.position.set(
            0.5 * (bb.min.x + bb.max.x),
            0.5 * (bb.min.y + bb.max.y),
            bb.max.z + 0.02
          );
        }
      }
      beam.rotation.x = 0.09;
      if (this.popupHeadlights.length > 0) {
        // Compensate for the popped-up pod's upward pitch so low-beams aim slightly down onto the road!
        const popNetTilt = this.popupHeadlights[0].baseRotX - this.popupHeadlights[0].liftAngle;
        beam.position.set(0, -0.005, 0.03);
        beam.rotation.x = -popNetTilt + 0.12;
      }
      slot.mesh.add(beam);
      this.headlightBeams.push(beam);
    });
  }

  private syncAllHeadlightBeamsForVisibility() {
    const hasPopup = this.popupHeadlights.length > 0;
    const beamActive = this.headlightsOn && (!hasPopup || this.headlightPopProgress > 0.55);
    (['left', 'right'] as HeadlightSide[]).forEach((side, idx) => {
      const beam = this.headlightBeams[idx];
      if (beam) {
        beam.visible = beamActive && this.headlights[side].state < 2 && DrivableCar.ambientBeamVisibility > 0.004;
      }
    });
  }

  public syncHeadlightVisibility(): void {
    this.syncAllHeadlightBeamsForVisibility();
  }

  public hasPopupHeadlights(): boolean {
    return this.popupHeadlights.length > 0;
  }

  public setHeadlightsOn(on: boolean) {
    this.settledIdleFrames = 0;
    this.headlightsOn = on;
    this.syncHeadlightMaterials();
  }

  public toggleHeadlights(): boolean {
    this.setHeadlightsOn(!this.headlightsOn);
    return this.headlightsOn;
  }

  private syncHeadlightMaterials() {
    const hasPopup = this.popupHeadlights.length > 0;
    const popupGlow = hasPopup ? Math.max(0, Math.min(1, (this.headlightPopProgress - 0.35) / 0.55)) : 1;
    const beamActive = this.headlightsOn && (!hasPopup || this.headlightPopProgress > 0.55);

    (['left', 'right'] as HeadlightSide[]).forEach((side, idx) => {
      const slot = this.headlights[side];
      if (slot.mat) {
        if (slot.state === 2) {
          slot.mat.emissiveIntensity = 0;
        } else if (slot.state === 1) {
          slot.mat.emissiveIntensity = this.headlightsOn ? 0.38 * popupGlow : 0.04;
        } else if (this.headlightsOn) {
          slot.mat.color.setHex(0xFEFCE8);
          slot.mat.emissive.setHex(0xFEF08A);
          slot.mat.emissiveIntensity = 2.0 * popupGlow;
        } else {
          slot.mat.color.setHex(0xE2E8F0);
          slot.mat.emissive.setHex(0xFEF08A);
          slot.mat.emissiveIntensity = 0.08;
        }
      }
      const beam = this.headlightBeams[idx];
      if (beam) {
        // In clear daylight (ambientBeamVisibility === 0) hide volumetric rays completely;
        // only the illuminated glass lens indicates ON vs OFF!
        beam.visible = beamActive && slot.state < 2 && DrivableCar.ambientBeamVisibility > 0.004;
      }
    });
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

  public hasOpenableRoof(): boolean {
    return this.roofPivot !== null;
  }

  public hasEngineHatch(): boolean {
    return this.engineHatchPivot !== null;
  }

  public setEngineHatchOpen(open: boolean) {
    if (!this.engineHatchPivot) return;
    this.settledIdleFrames = 0;
    this.engineHatchOpen = open;
  }

  public toggleEngineHatch(): boolean {
    if (!this.engineHatchPivot) return false;
    this.settledIdleFrames = 0;
    this.engineHatchOpen = !this.engineHatchOpen;
    return this.engineHatchOpen;
  }

  public setRoofOpen(open: boolean) {
    if (!this.roofPivot) return;
    this.settledIdleFrames = 0;
    this.roofOpen = open;
  }

  public toggleRoof(): boolean {
    if (!this.roofPivot) return false;
    this.settledIdleFrames = 0;
    this.roofOpen = !this.roofOpen;
    return this.roofOpen;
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
   * Determines which car compartment the player is standing next to: front hood, rear engine glass hatch (mid-engine), rear trunk/tailgate, or side doors.
   */
  public getNearbyInteractZone(wx: number, wz: number): 'hood' | 'trunk' | 'engineHatch' | 'doors' {
    const dx = wx - this.position.x;
    const dz = wz - this.position.z;
    const c = Math.cos(this.heading);
    const s = Math.sin(this.heading);
    const localX = dx * c - dz * s;
    const localZ = dx * s + dz * c;
    if (localZ > this.halfLength * 0.58 && Math.abs(localX) < this.halfWidth * 1.45) {
      return 'hood';
    }
    if (localZ < -this.halfLength * 0.65 && Math.abs(localX) < this.halfWidth * 1.45) {
      return 'trunk';
    }
    if (this.engineHatchPivot && localZ >= -this.halfLength * 0.65 && localZ < -0.32 && Math.abs(localX) < this.halfWidth * 1.6) {
      return 'engineHatch';
    }
    return 'doors';
  }

  public toggleZoneAt(wx: number, wz: number): { zone: 'hood' | 'trunk' | 'engineHatch' | 'doors'; opened: boolean } {
    const zone = this.getNearbyInteractZone(wx, wz);
    if (zone === 'hood') return { zone, opened: this.toggleHood() };
    if (zone === 'trunk') return { zone, opened: this.toggleTrunk() };
    if (zone === 'engineHatch') return { zone, opened: this.toggleEngineHatch() };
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
    const cosH = Math.cos(this.heading);
    const sinH = Math.sin(this.heading);
    const absCos = Math.abs(cosH);
    const absSin = Math.abs(sinH);
    const halfW = absCos * this.halfWidth + absSin * this.halfLength;
    const halfD = absSin * this.halfWidth + absCos * this.halfLength;
    return {
      minX: this.position.x - halfW,
      maxX: this.position.x + halfW,
      minZ: this.position.z - halfD,
      maxZ: this.position.z + halfD,
      maxY: this.height,
      obb: {
        cx: this.position.x,
        cz: this.position.z,
        halfW: this.halfWidth,
        halfL: this.halfLength,
        cosH,
        sinH
      }
    };
  }

  /**
   * Returns exact walkable top surface height (hood / roof / trunk) in world space
   * so the player can climb up onto parked/slow cars and walk across them like GTA.
   * Returns null for motorcycles, rolled-over cars, fast-moving cars, or points outside the body.
   */
  public getWalkableTopHeight(x: number, z: number): number | null {
    if (this.bodyType === 'motorcycle' || this.bodyType === 'sportbike') return null;
    if (this.isRolledOver || Math.abs(this.speed) >= 3.5) return null;

    const dx = x - this.position.x;
    const dz = z - this.position.z;
    const cosH = Math.cos(this.heading);
    const sinH = Math.sin(this.heading);
    // Transform world delta into car local space (+Z forward, +X right)
    const lx = dx * cosH - dz * sinH;
    const lz = dx * sinH + dz * cosH;

    if (Math.abs(lx) > this.halfWidth + 0.06 || Math.abs(lz) > this.halfLength + 0.06) {
      return null;
    }

    const baseY = this.position.y;
    let hoodH = 0.92;
    let roofH = 1.44;
    let trunkH = 1.04;
    let hoodStartZ = this.halfLength * 0.34;
    let trunkEndZ = -this.halfLength * 0.56;

    if (this.bodyType === 'suv') {
      hoodH = 1.18; roofH = 1.76; trunkH = 1.74;
      hoodStartZ = this.halfLength * 0.42; trunkEndZ = -this.halfLength * 0.85;
    } else if (this.bodyType === 'endeavour') {
      hoodH = 1.26; roofH = 1.88; trunkH = 1.84;
      hoodStartZ = this.halfLength * 0.40; trunkEndZ = -this.halfLength * 0.88;
    } else if (this.bodyType === 'hatchback') {
      hoodH = 0.96; roofH = 1.48; trunkH = 1.44;
      hoodStartZ = this.halfLength * 0.38; trunkEndZ = -this.halfLength * 0.82;
    } else if (this.bodyType === 'mini') {
      hoodH = 0.90; roofH = 1.42; trunkH = 1.38;
      hoodStartZ = this.halfLength * 0.36; trunkEndZ = -this.halfLength * 0.82;
    } else if (this.bodyType === 'nsx') {
      hoodH = 0.74; roofH = 1.18; trunkH = 0.88;
      hoodStartZ = this.halfLength * 0.30; trunkEndZ = -this.halfLength * 0.48;
    }

    let localTop = roofH;
    if (lz > hoodStartZ) {
      const t = Math.min(1, (lz - hoodStartZ) / Math.max(0.25, this.halfLength - hoodStartZ));
      localTop = roofH + (hoodH - roofH) * Math.min(1, t * 2.2);
    } else if (lz < trunkEndZ) {
      const t = Math.min(1, (trunkEndZ - lz) / Math.max(0.25, this.halfLength + trunkEndZ));
      localTop = roofH + (trunkH - roofH) * Math.min(1, t * 2.2);
    }
    return baseY + localTop;
  }

  /**
   * Subtle suspension dip when the player climbs or lands on the car roof/hood.
   */
  public applyRoofWeight(strength: number = 1.0): void {
    this.heaveVel -= 0.14 * strength;
    this.pitchVel += (Math.random() - 0.5) * 0.04 * strength;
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
    const hadRoll = Math.abs(this.crashRoll) > 0.01 || this.isRolledOver;
    this.crashRoll = 0;
    this.crashRollVel = 0;
    this.crashPitch = 0;
    this.crashPitchVel = 0;
    this.isRolledOver = false;
    this.lateralSpeed = 0;
    this.slipAngle = 0;
    this.isDrifting = false;
    this.driftIntensity = 0;
    this.brakingHard = false;
    if (this.terrainFrame) {
      this.terrainFrame.rotation.z = this.terrainRollSmooth;
      this.terrainFrame.rotation.x = this.terrainPitchSmooth;
      this.terrainFrame.position.y = 0;
    }
    if (!this.hasDamage() && !hadRoll) return false;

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
        slot.mat.color.setHex(this.headlightsOn ? 0xFEFCE8 : 0xE2E8F0);
        slot.mat.emissive.setHex(0xFEF08A);
        slot.mat.emissiveIntensity = this.headlightsOn ? 2.0 : 0.08;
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
          slot.mat.emissiveIntensity = this.headlightsOn ? 0.38 : 0.03;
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
      Math.abs(this.lateralSpeed) < 0.005 &&
      Math.abs(this.impactVelX) < 0.002 &&
      Math.abs(this.impactVelZ) < 0.002 &&
      Math.abs(this.impactAngVel) < 0.002 &&
      Math.abs(this.heaveVel) < 0.002 &&
      Math.abs(this.pitchVel) < 0.002 &&
      Math.abs(this.rollVel) < 0.002 &&
      Math.abs(this.crashRollVel) < 0.002 &&
      Math.abs(this.crashPitchVel) < 0.002 &&
      Math.abs(this.throttleInput) < 0.01 &&
      Math.abs(this.brakeInput) < 0.01 &&
      (!this.abandonedInMotion || (this.isFallen && !this.isBeingPickedUp && Math.abs(this.suspRoll - this.fallSide * 1.28) < 0.03 && Math.abs(this.rollVel) < 0.02)) &&
      (!this.isFallen || this.isBeingPickedUp || (Math.abs(this.suspRoll - this.fallSide * 1.28) < 0.03 && Math.abs(this.rollVel) < 0.02)) &&
      this.autoCloseTimerFL <= 0 &&
      Math.abs(this.doorFLAngle - (this.doorFLOpen ? 0.92 : 0)) < 0.01 &&
      Math.abs(this.doorFRAngle - (this.doorFROpen ? 0.92 : 0)) < 0.01 &&
      Math.abs(this.hoodAngle - (this.hoodOpen ? 0.72 : 0)) < 0.01 &&
      Math.abs(this.trunkAngle - (this.trunkOpen ? 0.78 : 0)) < 0.01 &&
      Math.abs(this.roofOpenProgress - (this.roofOpen ? 1 : 0)) < 0.005 &&
      Math.abs(this.headlightPopProgress - (this.headlightsOn ? 1 : 0)) < 0.005 &&
      Math.abs(this.engineHatchAngle - (this.engineHatchOpen ? 0.88 : 0)) < 0.005 &&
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

    // Locked dealership display cars stay planted firmly on their pedestals (zero driving/rolling),
    // while doors, hoods, trunks, engine hatches & panoramic roofs remain 100% interactive.
    if (this.isDisplayLocked) {
      this.isOccupied = false;
      this.speed = 0;
      this.lateralSpeed = 0;
      this.impactVelX = 0;
      this.impactVelZ = 0;
      this.impactAngVel = 0;
    }

    // 1. Progressive Throttle, Torque Curve, Braking, Coasting & Aerodynamic Drag
    const canDrive = !this.isDisplayLocked && this.isOccupied && !this.isRolledOver && !this.isFallen;
    const wantThrottle = canDrive && this.keys.w && !this.keys.space && this.speed >= -0.25 ? 1 : 0;
    const wantBrake = this.isOccupied && !this.isFallen && (this.keys.space || (this.keys.s && this.speed > 0.25) || (this.keys.w && this.speed < -0.25)) ? 1 : 0;
    const wantReverse = canDrive && this.keys.s && !this.keys.space && this.speed <= 0.25 ? 1 : 0;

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
    const offroadNow = isOffroadSurface ? isOffroadSurface(this.position.x, this.position.z) : false;
    this.onGroundSurface = offroadNow ? 'offroad' : 'asphalt';
    const surfaceGripMult = offroadNow ? 0.78 : 1.0;

    let steerInput = canDrive ? ((this.keys.a ? 1 : 0) - (this.keys.d ? 1 : 0)) : 0;
    if (isMoto && !this.isOccupied && this.abandonedInMotion && !this.isFallen) {
      // Unstable front fork wobble/drift as an abandoned moving bike loses gyroscopic balance
      const instability = Math.max(0, Math.min(1, 1.0 - absSpeed / 6.5));
      steerInput = -this.fallSide * 0.24 * instability;
    }
    // Realistic tighter steering authority for city corners & U-turns while keeping high-speed stability
    const driftSteerBonus = !isMoto && this.isDrifting ? 1.24 : 1.0;
    const turnGripLat = this.maxLatAccel * (isMoto ? 1.62 : 1.45);
    const gripSteerLimit = Math.atan((turnGripLat * surfaceGripMult * driftSteerBonus * this.wheelBase) / (absSpeed * absSpeed + 1.8));
    const effectiveMaxSteer = Math.min(this.maxSteerAngle, gripSteerLimit);
    const targetSteer = steerInput * effectiveMaxSteer;

    const speedNormSteer = Math.min(1.0, absSpeed / Math.max(1, this.maxForwardSpeed));
    const isReturning = steerInput === 0 || Math.sign(steerInput) !== Math.sign(this.steerAngle);
    const activeSteerRate = isReturning
      ? this.steerReturnRate * (this.isDrifting ? 1.3 : 1.0)
      : this.steerRate * (1.0 - 0.36 * speedNormSteer);
    const maxSteerDelta = activeSteerRate * dt;
    const steerDiff = targetSteer - this.steerAngle;
    if (Math.abs(steerDiff) <= maxSteerDelta) {
      this.steerAngle = targetSteer;
    } else {
      this.steerAngle += Math.sign(steerDiff) * maxSteerDelta;
    }

    // 2b. Arcade-Sim Bicycle Yaw + Real Lateral Slip / Drift Physics
    const handbrakeActive = !isMoto && canDrive && this.keys.space;
    const hardServiceBrake = canDrive && !this.keys.space && this.keys.s && this.speed > 11.5;
    this.brakingHard = canDrive && !this.isRolledOver && (
      (this.keys.space && absSpeed > 7.0) ||
      (this.keys.s && this.speed > 11.5)
    );

    let targetYawRate = 0;
    if (absSpeed > 0.12) {
      const handbrakeSlip = handbrakeActive && absSpeed > 7.0
        ? (Math.abs(steerInput) > 0.05 ? 1.52 : 1.08)
        : (hardServiceBrake && Math.abs(steerInput) > 0.05 ? 1.18 : 1.0);
      const fallenYawDamp = isMoto && this.isFallen ? Math.max(0.15, 1.0 - Math.abs(this.suspRoll) / 1.45) : 1.0;
      targetYawRate = (this.speed / this.wheelBase) * Math.tan(this.steerAngle) * handbrakeSlip * fallenYawDamp;
    }
    const yawResp = isMoto ? 10.2 : (handbrakeActive ? 12.2 : (this.isDrifting ? 8.2 : 11.8));
    this.yawVel += (targetYawRate - this.yawVel) * Math.min(1.0, yawResp * dt);

    // Gentle drift angular stability assist so cars hold rewarding slides without uncontrollable spinouts
    if (!isMoto && Math.abs(this.lateralSpeed) > 2.0 && Math.abs(steerInput) < 0.1 && !handbrakeActive) {
      this.yawVel *= Math.max(0, 1 - 3.8 * dt);
    }

    const yawRate = this.yawVel;
    const dHeading = yawRate * dt;
    this.heading += dHeading;

    // Exact rigid-body velocity rotation into the new heading frame (produces authentic outward tail swing!)
    if (Math.abs(dHeading) > 1e-6) {
      const cosD = Math.cos(dHeading);
      const sinD = Math.sin(dHeading);
      const newFwd = this.speed * cosD + this.lateralSpeed * sinD;
      const newLat = -this.speed * sinD + this.lateralSpeed * cosD;
      this.speed = newFwd;
      this.lateralSpeed = newLat;
    }

    if (Math.abs(this.impactAngVel) > 0.005) {
      const dImp = this.impactAngVel * dt;
      this.heading += dImp;
      const cosI = Math.cos(dImp);
      const sinI = Math.sin(dImp);
      const nFwd = this.speed * cosI + this.lateralSpeed * sinI;
      const nLat = -this.speed * sinI + this.lateralSpeed * cosI;
      this.speed = nFwd;
      this.lateralSpeed = nLat;
      const angDecel = 7.2 * dt;
      if (Math.abs(this.impactAngVel) <= angDecel) this.impactAngVel = 0;
      else this.impactAngVel -= Math.sign(this.impactAngVel) * angDecel;
    } else {
      this.impactAngVel = 0;
    }

    // Dynamic tire lateral grip: planted on everyday turns; breaks loose ONLY at high speed or immediate hard braking
    const highSpeedDriftFloor = Math.max(12.5, this.maxForwardSpeed * 0.64);
    const rawLatAccel = Math.abs(this.speed * yawRate);
    const slipThreshold = this.maxLatAccel * surfaceGripMult * (isMoto ? 1.05 : 0.90);
    const overLimit = rawLatAccel > slipThreshold && absSpeed > highSpeedDriftFloor;
    let latGrip = 20.0 * surfaceGripMult;
    if (handbrakeActive && absSpeed > 7.0) {
      latGrip = Math.abs(steerInput) > 0.05 ? 2.25 : 4.6;
    } else if (hardServiceBrake && Math.abs(steerInput) > 0.05) {
      latGrip = 3.5;
    } else if (overLimit) {
      const excess = Math.min(1.0, (rawLatAccel - slipThreshold) / Math.max(2.0, this.maxLatAccel * 0.40));
      latGrip = Math.max(3.4, 11.5 * surfaceGripMult - excess * 7.2);
    } else if (absSpeed < 2.5) {
      latGrip = 24.0;
    }

    // Extra subtle kick when initiating a handbrake turn at speed so powerslides feel snappy
    if (!isMoto && handbrakeActive && absSpeed > 7.0 && Math.abs(steerInput) > 0.05) {
      const kickDir = -Math.sign(steerInput);
      this.lateralSpeed += kickDir * 3.6 * dt;
    }

    // Exponential damping (unconditionally stable) + safe clamp so slides never blow up
    this.lateralSpeed *= Math.exp(-latGrip * dt);
    if (Math.abs(this.lateralSpeed) < 0.015) this.lateralSpeed = 0;
    else this.lateralSpeed = Math.max(-12.0, Math.min(12.0, this.lateralSpeed));

    // Authentic tire scrub speed drag during sideways slides (gentle enough to sustain stylish drifts!)
    this.slipAngle = absSpeed > 0.5 ? Math.atan2(this.lateralSpeed, Math.max(1.0, absSpeed)) : 0;
    const absSlip = Math.abs(this.slipAngle);
    if (absSlip > 0.18 && absSpeed > 5.0) {
      const scrubDrag = Math.min(5.5, absSlip * (handbrakeActive ? 3.8 : 2.1)) * dt;
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), scrubDrag);
    }

    // Normalize drift intensity (0..1) for skid marks, billowing smoke, tire screech audio & HUD LED
    const latSlipRatio = absSpeed > 7.0 ? Math.max(0, (Math.abs(this.lateralSpeed) - 2.1) / 4.0) : 0;
    const overLimitRatio = overLimit ? Math.min(1.0, (rawLatAccel - slipThreshold) / 3.2) : 0;
    const brakeLockRatio = this.brakingHard
      ? Math.min(1.0, Math.max(0, (absSpeed - 6.5) / 9.5)) * (handbrakeActive ? 1.0 : 0.72)
      : 0;
    const targetDriftIntensity = Math.min(1.0, Math.max(latSlipRatio, overLimitRatio * 0.85, brakeLockRatio));
    const intensityRate = targetDriftIntensity > this.driftIntensity ? 14.0 : 7.5;
    this.driftIntensity += (targetDriftIntensity - this.driftIntensity) * Math.min(1.0, intensityRate * dt);
    if (this.driftIntensity < 0.03) this.driftIntensity = 0;
    this.isDrifting = absSpeed > 7.0 && (Math.abs(this.lateralSpeed) > 2.2 || (overLimit && Math.abs(steerInput) > 0.05));

    // 3. Integrate XZ Movement (Forward + Lateral Drift + Crash Drag-Away Slide) & Resolve Collisions
    const impactSpeedSq = this.impactVelX * this.impactVelX + this.impactVelZ * this.impactVelZ;
    const isMoving = Math.abs(this.speed) > 0.01 || Math.abs(this.lateralSpeed) > 0.01 || impactSpeedSq > 0.0004 || Math.abs(this.impactAngVel) > 0.01;

    if (isMoving) {
      const fwdX = Math.sin(this.heading);
      const fwdZ = Math.cos(this.heading);
      const rightX = Math.cos(this.heading);
      const rightZ = -Math.sin(this.heading);
      let nextX = this.position.x + (fwdX * this.speed + rightX * this.lateralSpeed + this.impactVelX) * dt;
      let nextZ = this.position.z + (fwdZ * this.speed + rightZ * this.lateralSpeed + this.impactVelZ) * dt;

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
            if (isMoto && (impactPower > 8.5 || (!this.isOccupied && this.abandonedInMotion && impactPower > 2.2))) {
              const sideAlign = fwdX * nz - fwdZ * nx;
              this.fallSide = Math.abs(sideAlign) > 0.08 ? Math.sign(sideAlign) : (this.fallSide || -1);
              this.isFallen = true;
              this.abandonedInMotion = true;
              this.settledIdleFrames = 0;
              this.rollVel += this.fallSide * Math.min(7.5, 2.5 + impactPower * 0.45);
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

          // Speed-gated impact lift & rollover physics:
          // Low-speed impacts (< 6.0 m/s) keep vehicles upright with damage only;
          // Medium/high-speed impacts lift partially or roll the vehicle based on speed, mass & side leverage.
          const impactPower = -relVn;
          const intensity = Math.min(1, impactPower / 14.0);
          const scaleA = (2.0 * other.mass) / (this.mass + other.mass);
          const scaleB = (2.0 * this.mass) / (this.mass + other.mass);

          if (impactPower >= 6.0) {
            const liftFactor = Math.min(2.0, (impactPower - 6.0) / 5.5);
            const applyImpactKick = (
              car: DrivableCar,
              cFwdX: number,
              cFwdZ: number,
              dirSign: number,
              massScale: number
            ) => {
              if (car.isTwoWheeler()) return;
              const sideAlign = cFwdX * nz - cFwdZ * nx;
              const fwdAlign = cFwdX * nx + cFwdZ * nz;
              const sideMag = Math.abs(sideAlign);
              const rollDir = sideMag > 0.12 ? Math.sign(sideAlign) * dirSign : (dirSign >= 0 ? 1 : -1);
              car.heaveVel += liftFactor * (1.85 + sideMag * 0.9) * massScale;
              car.crashRollVel += rollDir * liftFactor * (2.6 + sideMag * 4.2) * massScale;
              car.crashPitchVel += fwdAlign * dirSign * liftFactor * 1.9 * massScale;
            };

            applyImpactKick(this, fwdX, fwdZ, 1, scaleA);
            applyImpactKick(other, sO, cO, -1, scaleB);
          }

          // Knock over two-wheelers realistically when struck by a car or heavy vehicle impact
          const knockBikeOver = (
            bike: DrivableCar,
            bFwdX: number,
            bFwdZ: number,
            dirSign: number,
            force: number
          ) => {
            if (!bike.isTwoWheeler() || bike.isBeingPickedUp) return;
            const threshold = bike.isOccupied ? 7.5 : 3.2;
            const sideAlign = bFwdX * nz - bFwdZ * nx;
            const tipDir = Math.abs(sideAlign) > 0.08
              ? Math.sign(sideAlign) * dirSign
              : (bike.fallSide || -1);
            if (force < threshold) {
              // Mild bump: give a physical wobble/push without knocking the rider down
              if (force > 1.0) {
                bike.rollVel += tipDir * Math.min(2.6, force * 0.38);
              }
              return;
            }
            // Tip the bike AWAY from the hitting vehicle along its local lateral axis
            bike.fallSide = tipDir >= 0 ? 1 : -1;
            bike.isFallen = true;
            bike.abandonedInMotion = true;
            bike.settledIdleFrames = 0;
            bike.rollVel += bike.fallSide * Math.min(8.5, 3.0 + force * 0.55);
            bike.heaveVel += Math.min(2.2, Math.max(0, force - 1.5) * 0.14);
          };
          knockBikeOver(this, fwdX, fwdZ, 1, impactPower * Math.min(1.6, scaleA));
          knockBikeOver(other, sO, cO, -1, impactPower * Math.min(1.6, scaleB));

          // Apply structural damage scaled by relative mass
          const dmgA = this.applyImpactDamage(impactPower, contactX, contactZ, scaleA);
          other.applyImpactDamage(impactPower, contactX, contactZ, scaleB);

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

    // Longitudinal & lateral G-load transfer (includes sideways drift chassis roll!)
    const longAccel = dt > 0.0001 ? (this.speed - this.prevSpeed) / dt : 0;
    const latAccel = this.speed * yawRate + this.lateralSpeed * 1.4;

    const terrainPitch = Math.atan2(rearAvgH - frontAvgH, this.wheelBase);
    const weightTransferPitch = -longAccel * (isMoto ? 0.0072 : 0.0046); // Squat on accel, dive on braking
    const targetBodyPitch = Math.max(-0.18, Math.min(0.18, weightTransferPitch));
    const targetPitch = Math.max(-0.55, Math.min(0.55, terrainPitch + weightTransferPitch));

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
      cornerRoll = Math.max(-this.maxBodyRoll, Math.min(this.maxBodyRoll, latAccel * this.rollGain));
    }
    const maxRollLimit = (isMoto && this.isFallen) ? 1.45 : 0.55;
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

    // Sub-step spring-damper integration (2 substeps for crisp stability + true airborne gravity)
    const subSteps = 2;
    const subDt = dt / subSteps;
    const isAirborne = this.position.y > avgGroundY + 0.045;
    for (let s = 0; s < subSteps; s++) {
      if (this.position.y <= avgGroundY + 0.045) {
        // Unilateral ground spring support (pushes up / damps contact, never glues car down in mid-air)
        const heaveForce = this.springK * (avgGroundY - this.position.y) - this.damperC * this.heaveVel;
        this.heaveVel += heaveForce * subDt;
      } else {
        // Free-fall gravity when wheels leave the ground over crests/bumps
        this.heaveVel -= 13.5 * subDt;
      }
      this.position.y += this.heaveVel * subDt;

      if (isMoto) {
        const pitchForce = this.pitchK * (targetPitch - this.suspPitch) - this.pitchC * this.pitchVel;
        this.pitchVel += pitchForce * subDt;
        this.suspPitch += this.pitchVel * subDt;

        if (this.isBeingPickedUp) {
          // Driven directly by setPickupRoll() during human pickup animation
        } else if (this.isFallen) {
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
      } else {
        // 4-wheeler: terrain slope tilts terrainFrame; body pitch/roll springs drive carBody independently
        const slopeRate = isAirborne ? 1.8 : 11.0;
        const clampedTerrainPitch = Math.max(-0.55, Math.min(0.55, terrainPitch));
        const clampedTerrainRoll = Math.max(-0.55, Math.min(0.55, terrainRoll));
        this.terrainPitchSmooth += (clampedTerrainPitch - this.terrainPitchSmooth) * Math.min(1, slopeRate * subDt);
        this.terrainRollSmooth += (clampedTerrainRoll - this.terrainRollSmooth) * Math.min(1, slopeRate * subDt);

        const bodyPitchGoal = isAirborne ? 0 : targetBodyPitch;
        const bodyRollGoal = isAirborne ? 0 : cornerRoll;

        const pitchForce = (this.pitchK * 0.72) * (bodyPitchGoal - this.bodySuspPitch) - (this.pitchC * 0.85) * this.pitchVel;
        this.pitchVel += pitchForce * subDt;
        this.bodySuspPitch += this.pitchVel * subDt;
        if (this.bodySuspPitch > this.maxBodyPitch) {
          this.bodySuspPitch = this.maxBodyPitch;
          if (this.pitchVel > 0) this.pitchVel = 0;
        } else if (this.bodySuspPitch < -this.maxBodyPitch) {
          this.bodySuspPitch = -this.maxBodyPitch;
          if (this.pitchVel < 0) this.pitchVel = 0;
        }

        const rollForce = (this.rollK * 0.62) * (bodyRollGoal - this.bodySuspRoll) - (this.rollC * 0.80) * this.rollVel;
        this.rollVel += rollForce * subDt;
        this.bodySuspRoll += this.rollVel * subDt;
        if (this.bodySuspRoll > this.maxBodyRoll) {
          this.bodySuspRoll = this.maxBodyRoll;
          if (this.rollVel > 0) this.rollVel = 0;
        } else if (this.bodySuspRoll < -this.maxBodyRoll) {
          this.bodySuspRoll = -this.maxBodyRoll;
          if (this.rollVel < 0) this.rollVel = 0;
        }

        this.suspPitch = this.terrainPitchSmooth + this.bodySuspPitch;
        this.suspRoll = this.terrainRollSmooth + this.bodySuspRoll;

        // Impact lift & rollover angular integration (returns upright below tipping angle, rolls over past 0.68 rad)
        const pitchRestore = -55.0 * this.crashPitch - 9.0 * this.crashPitchVel;
        this.crashPitchVel += pitchRestore * subDt;
        this.crashPitch += this.crashPitchVel * subDt;

        const absRoll = Math.abs(this.crashRoll);
        if (absRoll < 0.68) {
          const uprightTorque = -42.0 * this.crashRoll - 7.5 * this.crashRollVel;
          this.crashRollVel += uprightTorque * subDt;
          this.crashRoll += this.crashRollVel * subDt;
        } else {
          const sign = Math.sign(this.crashRoll) || 1;
          // Tip onto side (±PI/2) or roof (±PI) depending on angular momentum past 2.25 rad
          const restAngle = absRoll > 2.25 ? sign * Math.PI : sign * (Math.PI * 0.5);
          const tipTorque = 24.0 * (restAngle - this.crashRoll) - 4.2 * this.crashRollVel;
          this.crashRollVel += tipTorque * subDt;
          this.crashRoll += this.crashRollVel * subDt;
          if (Math.abs(this.crashRoll) > Math.PI) {
            this.crashRoll = sign * Math.PI;
            this.crashRollVel = -this.crashRollVel * 0.2;
          }
          if (Math.abs(this.crashRoll - restAngle) < 0.04 && Math.abs(this.crashRollVel) < 0.15) {
            this.crashRoll = restAngle;
            this.crashRollVel = 0;
          }
        }
        this.isRolledOver = Math.abs(this.crashRoll) > 0.75;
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

    if (this.terrainFrame && !isMoto) {
      this.terrainFrame.rotation.x = this.terrainPitchSmooth + this.crashPitch;
      this.terrainFrame.rotation.z = this.terrainRollSmooth + this.crashRoll;
      const rollLiftY =
        Math.abs(Math.sin(this.crashRoll)) * (this.halfWidth * 0.72) +
        Math.max(0, -Math.cos(this.crashRoll)) * (this.halfWidth * 1.15);
      this.terrainFrame.position.y = rollLiftY;
    }

    if (this.carBody) {
      if (isMoto) {
        this.carBody.rotation.x = this.suspPitch;
        this.carBody.rotation.z = this.suspRoll;
        this.carBody.position.y = Math.max(0, (Math.abs(Math.sin(this.suspRoll)) - 0.12) * 0.26);
      } else {
        this.carBody.rotation.x = this.bodySuspPitch;
        this.carBody.rotation.z = this.bodySuspRoll;
        const targetHeave = Math.max(-this.maxBodyHeave, Math.min(this.maxBodyHeave, (avgGroundY - this.position.y) * 0.55));
        this.bodyHeaveOffset += (targetHeave - this.bodyHeaveOffset) * Math.min(1, 14.0 * dt);
        this.carBody.position.y = this.bodyHeaveOffset;
      }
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
      const sinTP = Math.sin(this.terrainPitchSmooth);
      const sinTR = Math.sin(this.terrainRollSmooth);
      const sinBP = Math.sin(this.bodySuspPitch);
      const sinBR = Math.sin(this.bodySuspRoll);
      const bodyDrop = Math.max(0, -this.bodyHeaveOffset);
      const setWheelTravel = (hub: THREE.Object3D | null, cornerH: number, lx: number, lz: number) => {
        if (!hub) return;
        const planeH = this.position.y - lz * sinTP + lx * sinTR;
        // Subtract fender drop from body roll/pitch/heave so tires stay cleanly inside wheel arches
        const fenderDropAtCorner = bodyDrop + Math.max(0, -lx * sinBR + lz * sinBP);
        const effMaxBump = Math.max(-0.02, this.maxBumpTravel - fenderDropAtCorner);
        const travelOffset = Math.max(-this.maxDroopTravel, Math.min(effMaxBump, cornerH - planeH));
        hub.position.y = this.wheelRadius + travelOffset;
      };
      setWheelTravel(this.wheelHubs.FL, hFL, -tw, halfWB);
      setWheelTravel(this.wheelHubs.FR, hFR, tw, halfWB);
      setWheelTravel(this.wheelHubs.RL, hRL, -tw, -halfWB);
      setWheelTravel(this.wheelHubs.RR, hRR, tw, -halfWB);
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
        const runningGlow = this.headlightsOn ? 0.65 : 0.14;
        tailMat.emissiveIntensity = isBrakingOrReversing ? 1.95 : runningGlow;
      }
    });

    // 5b. Animate Pop-Up Headlights (Honda NSX) & sync headlight lens/beam glow
    if (this.popupHeadlights.length > 0) {
      const targetPop = this.headlightsOn ? 1 : 0;
      const prevPop = this.headlightPopProgress;
      this.headlightPopProgress += (targetPop - this.headlightPopProgress) * Math.min(1.0, 7.5 * dt);
      if (Math.abs(targetPop - this.headlightPopProgress) < 0.002) {
        this.headlightPopProgress = targetPop;
      }
      const p = this.headlightPopProgress;
      for (let i = 0; i < this.popupHeadlights.length; i++) {
        const slot = this.popupHeadlights[i];
        slot.obj.rotation.x = slot.baseRotX - slot.liftAngle * p;
      }
      if (Math.abs(this.headlightPopProgress - prevPop) > 0.0005) {
        this.syncHeadlightMaterials();
      }
    }

    // 6. Animate Hinged Front Doors (Boarding pulse + manual toggle + side-crash warp)
    if (this.autoCloseTimerFL > 0) {
      this.autoCloseTimerFL -= dt;
      if (this.autoCloseTimerFL <= 0 || (this.isOccupied && Math.abs(this.speed) > 1.5)) {
        this.autoCloseTimerFL = 0;
        if (!this.doorsOpen) this.doorFLOpen = false;
      }
    }

    const maxDoorAngle = 1.05; // ~60 degrees open
    const maxRearDoorAngle = 0.94; // ~54 degrees open for 4-door sedans
    const warpFL = this.zoneDamage.left > 0.35 ? (this.zoneDamage.left - 0.35) * 0.32 : 0;
    const warpFR = this.zoneDamage.right > 0.35 ? (this.zoneDamage.right - 0.35) * 0.32 : 0;
    const targetFL = this.doorFLOpen ? maxDoorAngle : warpFL;
    const targetFR = this.doorFROpen ? maxDoorAngle : warpFR;
    const targetRL = this.doorsOpen ? maxRearDoorAngle : warpFL * 0.6;
    const targetRR = this.doorsOpen ? maxRearDoorAngle : warpFR * 0.6;
    const doorLerp = Math.min(1.0, 10.0 * dt);
    this.doorFLAngle += (targetFL - this.doorFLAngle) * doorLerp;
    this.doorFRAngle += (targetFR - this.doorFRAngle) * doorLerp;
    this.doorRLAngle += (targetRL - this.doorRLAngle) * doorLerp;
    this.doorRRAngle += (targetRR - this.doorRRAngle) * doorLerp;

    if (this.doorFLPivot) this.doorFLPivot.rotation.y = -this.doorFLAngle;
    if (this.doorFRPivot) this.doorFRPivot.rotation.y = this.doorFRAngle;
    if (this.doorRLPivot) this.doorRLPivot.rotation.y = -this.doorRLAngle;
    if (this.doorRRPivot) this.doorRRPivot.rotation.y = this.doorRRAngle;

    // 6b. Animate Hinged Front Hood & Rear Trunk / Tailgate
    const hoodPop = this.zoneDamage.front > 0.55 ? 0.16 : 0;
    const targetHood = this.hoodOpen ? 0.88 : hoodPop;
    const maxTrunkAngle = this.bodyType === 'sedan' ? 1.05 : 1.26;
    const targetTrunk = this.trunkOpen ? maxTrunkAngle : 0;
    this.hoodAngle += (targetHood - this.hoodAngle) * doorLerp;
    this.trunkAngle += (targetTrunk - this.trunkAngle) * doorLerp;

    if (this.hoodPivot) this.hoodPivot.rotation.x = -this.hoodAngle;
    if (this.trunkPivot) this.trunkPivot.rotation.x = this.trunkAngle;

    // 6b2. Animate Openable Rear Glass Engine Hatch + Telescoping Gas Struts (Honda NSX mid-engine)
    if (this.engineHatchPivot) {
      const targetHatch = this.engineHatchOpen ? 0.88 : 0;
      this.engineHatchAngle += (targetHatch - this.engineHatchAngle) * doorLerp;
      this.engineHatchPivot.rotation.x = this.engineHatchAngle;
      const showStruts = this.engineHatchAngle > 0.04;
      for (let i = 0; i < this.engineHatchStruts.length; i++) {
        const s = this.engineHatchStruts[i];
        s.mesh.visible = showStruts;
        if (showStruts) {
          const hx = s.attachHatch.x;
          const hy = s.attachHatch.y;
          const hz = s.attachHatch.z;
          const cA = Math.cos(this.engineHatchAngle);
          const sA = Math.sin(this.engineHatchAngle);
          const tipX = this.engineHatchPivot.position.x + hx;
          const tipY = this.engineHatchPivot.position.y + hy * cA - hz * sA;
          const tipZ = this.engineHatchPivot.position.z + hy * sA + hz * cA;
          const dx = tipX - s.baseLocal.x;
          const dy = tipY - s.baseLocal.y;
          const dz = tipZ - s.baseLocal.z;
          const len = Math.max(0.02, Math.hypot(dx, dy, dz));
          s.mesh.position.set(
            (s.baseLocal.x + tipX) * 0.5,
            (s.baseLocal.y + tipY) * 0.5,
            (s.baseLocal.z + tipZ) * 0.5
          );
          s.mesh.scale.set(1, len, 1);
          const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
          s.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        }
      }
    }

    // 6c. Animate Sliding/Folding Convertible & Panoramic Roof (when equipped)
    if (this.roofPivot) {
      const targetRoof = this.roofOpen ? 1 : 0;
      this.roofOpenProgress += (targetRoof - this.roofOpenProgress) * Math.min(1.0, 6.5 * dt);
      const p = this.roofOpenProgress;
      this.roofPivot.position.z = this.roofBaseZ - 0.62 * p;
      this.roofPivot.rotation.x = -0.10 * p;

      if (this.roofCanopy) {
        const closeFactor = Math.max(0.001, 1 - Math.min(1, p * 1.25));
        this.roofCanopy.scale.set(1 - 0.08 * p, closeFactor, closeFactor);
        this.roofCanopy.position.y = -0.46 * p;
        this.roofCanopy.visible = p < 0.82;
      }
      if (this.roofRearGreenhouse) {
        const rearClose = Math.max(0.001, 1 - Math.min(1, p * 1.35));
        this.roofRearGreenhouse.scale.set(1, rearClose, 1);
        this.roofRearGreenhouse.visible = p < 0.75;
      }
      if (this.roofFoldedStack) {
        const stackT = Math.max(0, Math.min(1, (p - 0.25) / 0.75));
        this.roofFoldedStack.visible = stackT > 0.02;
        this.roofFoldedStack.scale.set(1, 0.25 + 0.75 * stackT, 0.4 + 0.6 * stackT);
        this.roofFoldedStack.position.y = 0.74 + 0.12 * stackT;
      }
      for (let i = 0; i < this.doorWindowDrops.length; i++) {
        this.doorWindowDrops[i].scale.y = Math.max(0.02, 1 - p);
        this.doorWindowDrops[i].position.y = -0.03 * p;
        this.doorWindowDrops[i].visible = p < 0.92;
      }
    }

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

  /**
   * Serializes this vehicle's transform and interactive state for 2-player online sync.
   */
  public getNetworkState(): VehicleNetState {
    return {
      id: this.id,
      x: this.position.x,
      y: this.position.y,
      z: this.position.z,
      heading: this.heading,
      speed: this.speed,
      steerAngle: this.steerAngle,
      suspPitch: this.suspPitch,
      suspRoll: this.suspRoll,
      crashRoll: this.crashRoll,
      crashPitch: this.crashPitch,
      damage: this.damage,
      headlightsOn: this.headlightsOn,
      doorsOpen: this.doorsOpen,
      doorFLOpen: this.doorFLOpen,
      doorFROpen: this.doorFROpen,
      hoodOpen: this.hoodOpen,
      trunkOpen: this.trunkOpen,
      roofOpen: this.roofOpen,
      engineHatchOpen: this.engineHatchOpen,
      isFallen: this.isFallen
    };
  }

  /**
   * Queues a remote player's authoritative vehicle state (applied smoothly in updateRemote).
   */
  public setRemoteNetworkState(state: VehicleNetState, occupied: boolean): void {
    this.remoteTargetState = state;
    this.isRemoteOccupied = occupied;
    if (!occupied) {
      this.remoteBuffer.clear();
      this.position.set(state.x, state.y, state.z);
      this.heading = state.heading;
      this.speed = 0;
      this.lateralSpeed = 0;
      this.steerAngle = state.steerAngle;
      this.suspPitch = state.suspPitch;
      this.suspRoll = state.suspRoll;
      this.crashRoll = state.crashRoll;
      this.crashPitch = state.crashPitch;
      this.isFallen = state.isFallen;
      this.group.position.copy(this.position);
      this.group.rotation.y = this.heading;
      this.remoteTargetState = null;
    } else {
      this.remoteBuffer.push({
        tMs: performance.now(),
        x: state.x,
        y: state.y,
        z: state.z,
        heading: state.heading,
        speed: state.speed
      });
    }
    this.syncRemoteToggles(state);
  }

  private syncRemoteToggles(state: VehicleNetState): void {
    if (this.headlightsOn !== state.headlightsOn) {
      this.setHeadlightsOn(state.headlightsOn);
    }
    this.doorsOpen = state.doorsOpen;
    this.doorFLOpen = state.doorFLOpen;
    this.doorFROpen = state.doorFROpen;
    this.hoodOpen = state.hoodOpen;
    this.trunkOpen = state.trunkOpen;
    this.roofOpen = state.roofOpen;
    this.engineHatchOpen = state.engineHatchOpen;
    if (state.damage > this.damage + 0.5 || state.damage === 0) {
      this.damage = state.damage;
      if (this.smokeGroup) {
        this.smokeGroup.visible = this.damage >= 45;
      }
    }
  }

  /**
   * Smoothly interpolates a vehicle driven by the remote online partner.
   */
  public updateRemote(dt: number): void {
    const s = this.remoteTargetState;
    if (!s) return;
    const t = Math.min(1, dt * 14);
    const sampled = this.remoteBuffer.sample(performance.now());
    if (sampled) {
      this.position.set(sampled.x, sampled.y, sampled.z);
      this.heading = sampled.heading;
      this.speed = sampled.speed;
    } else {
      this.position.x += (s.x - this.position.x) * t;
      this.position.y += (s.y - this.position.y) * t;
      this.position.z += (s.z - this.position.z) * t;
      let dh = s.heading - this.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      this.heading += dh * t;
      this.speed += (s.speed - this.speed) * t;
    }
    this.steerAngle += (s.steerAngle - this.steerAngle) * t;
    this.suspPitch += (s.suspPitch - this.suspPitch) * t;
    this.suspRoll += (s.suspRoll - this.suspRoll) * t;
    this.crashRoll += (s.crashRoll - this.crashRoll) * t;
    this.crashPitch += (s.crashPitch - this.crashPitch) * t;
    this.isFallen = s.isFallen;

    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
    if (this.terrainFrame) {
      this.terrainFrame.rotation.x = this.suspPitch + this.crashPitch;
      this.terrainFrame.rotation.z = this.suspRoll + this.crashRoll;
    }
    // Spin wheels proportionally to synced speed
    const wheelDelta = (this.speed / Math.max(0.1, this.wheelRadius)) * dt;
    for (let i = 0; i < this.wheels.length; i++) {
      this.wheels[i].rotation.x += wheelDelta;
    }
    if (this.steerFL) this.steerFL.rotation.y = this.steerAngle;
    if (this.steerFR) this.steerFR.rotation.y = this.steerAngle;

    // Smooth door / hood / trunk / hatch / popup light animation
    const doorLerp = Math.min(1.0, 10.0 * dt);
    this.doorFLAngle += ((this.doorFLOpen ? 1.05 : 0) - this.doorFLAngle) * doorLerp;
    this.doorFRAngle += ((this.doorFROpen ? 1.05 : 0) - this.doorFRAngle) * doorLerp;
    this.doorRLAngle += ((this.doorsOpen ? 0.94 : 0) - this.doorRLAngle) * doorLerp;
    this.doorRRAngle += ((this.doorsOpen ? 0.94 : 0) - this.doorRRAngle) * doorLerp;
    if (this.doorFLPivot) this.doorFLPivot.rotation.y = -this.doorFLAngle;
    if (this.doorFRPivot) this.doorFRPivot.rotation.y = this.doorFRAngle;
    if (this.doorRLPivot) this.doorRLPivot.rotation.y = -this.doorRLAngle;
    if (this.doorRRPivot) this.doorRRPivot.rotation.y = this.doorRRAngle;

    this.hoodAngle += ((this.hoodOpen ? 0.88 : 0) - this.hoodAngle) * doorLerp;
    this.trunkAngle += ((this.trunkOpen ? (this.bodyType === 'sedan' ? 1.05 : 1.26) : 0) - this.trunkAngle) * doorLerp;
    if (this.hoodPivot) this.hoodPivot.rotation.x = -this.hoodAngle;
    if (this.trunkPivot) this.trunkPivot.rotation.x = this.trunkAngle;

    if (this.engineHatchPivot) {
      this.engineHatchAngle += ((this.engineHatchOpen ? 0.88 : 0) - this.engineHatchAngle) * doorLerp;
      this.engineHatchPivot.rotation.x = this.engineHatchAngle;
    }

    if (this.popupHeadlights.length > 0) {
      const targetPop = this.headlightsOn ? 1 : 0;
      this.headlightPopProgress += (targetPop - this.headlightPopProgress) * Math.min(1.0, 7.5 * dt);
      for (let i = 0; i < this.popupHeadlights.length; i++) {
        const slot = this.popupHeadlights[i];
        slot.obj.rotation.x = slot.baseRotX - slot.liftAngle * this.headlightPopProgress;
      }
      this.syncHeadlightMaterials();
    }
  }
}

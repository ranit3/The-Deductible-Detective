import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Clue } from '../logic/types';
import { ClueMarkers } from './ClueMarkers';
import { Environment } from './Environment';
import { DEALERSHIP_CATALOG, type DealershipVehicleSpec } from './CarDealership';
import type { HouseInteractTarget, HouseSeat } from './HawthorneHouse';
import { NPCClaimant } from './NPCClaimant';
import { PlayerCharacter, BoundingBox2D } from './PlayerCharacter';
import { RemotePlayer } from './RemotePlayer';
import { InteractionRaycaster, RaycastHitInfo } from './InteractionRaycaster';
import { DecorativePhysics } from './DecorativePhysics';
import { DrivableCar, GlassZone, GlassState, HeadlightSide } from './DrivableCar';
import { OcclusionCuller } from './OcclusionCuller';
import { WalkingNPCManager } from './WalkingNPCs';
import { PistolSystem, ShotResult } from './PistolSystem';
import { DriftEffects } from './vehicles/DriftEffects';
import { createProceduralNoisePipeline, ProceduralNoisePipeline } from './ProceduralNoisePass';
import { VolumetricLighting } from './VolumetricLighting';
import { HDRIPreset, HDRISky } from './HDRISky';
import { getAmbientBeamVisibility } from './vehicles/HeadlightBeamShader';
import { LightPool } from './LightPool';
import { CellDebugOverlay } from './world/CellDebugOverlay';
import type { TrainBoardInfo, TrainRidePose } from './world/CommuterTrain';
import {
  worldCoordToCell,
  type DealershipSpawnNetPayload,
  type PlayerNetState,
  type VehicleNetState,
  type WorldSnapshotPayload
} from '../logic/multiplayerTypes';

export type CameraViewMode = 'tpp' | 'fpp';
export type GraphicsQuality = 'fast' | 'balanced' | 'high';

/**
 * LAYER 2: 3D SCENE MANAGER
 * STEP 3: GTA-Style Free-Orbit TPP & World-Wide FPP Camera
 * STEP 4: Raycasted Hover & Click Interaction System
 * STEP 8: Decorative Rapier3D Physics Flavor
 */
export class SceneManager {
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public renderer: THREE.WebGLRenderer;
  public orbitControls: OrbitControls;

  public environment: Environment;
  public sky: HDRISky;
  public volumetricLighting: VolumetricLighting;
  public player: PlayerCharacter;
  public remotePlayer: RemotePlayer;
  public isRemotePlayerConnected: boolean = false;
  public onNetStateTick: ((state: PlayerNetState, vehicle: VehicleNetState | null) => void) | null = null;
  public onLocalFenceBroken: ((fenceId: string, dirX: number, dirZ: number) => void) | null = null;
  private purchasedCarRecords: DealershipSpawnNetPayload[] = [];
  private lastLocalPlayerPos = new THREE.Vector3(0, 0.1, -2.5);
  private lastLocalSpeed = 0;
  public claimantNPC: NPCClaimant;
  public walkingNPCs: WalkingNPCManager;
  public pistolSystem: PistolSystem;
  public driftEffects: DriftEffects;
  public clueMarkers: ClueMarkers;
  public raycaster: InteractionRaycaster;
  public physics: DecorativePhysics;

  private isRunning: boolean = true;
  private lastTime: number = performance.now();
  private lightPool: LightPool | null = null;
  private cellDebugOverlay: CellDebugOverlay | null = null;
  private readonly onDebugKeyBound = (e: KeyboardEvent) => {
    if (e.code === 'F3') {
      e.preventDefault();
      this.cellDebugOverlay?.toggle();
    }
  };
  private frameTimeAvg: number = 16.7;
  private frameSampleCount: number = 0;
  private qualityCooldown: number = 4.5;
  public autoQualityEnabled: boolean = true;
  public onAutoQualityChange: ((preset: GraphicsQuality, avgFps: number) => void) | null = null;

  // Dynamic Camera Mode: 'tpp' (GTA-style 360° free-orbit) or 'fpp' (First-Person anywhere in world)
  public isFPP: boolean = false;
  public cameraModePreference: CameraViewMode = 'tpp';
  public fppYaw: number = Math.PI;
  public fppPitch: number = -0.05;
  private isDraggingFPP: boolean = false;
  public isPointerLocked: boolean = false;
  public canLockPointer: () => boolean = () => true;
  private lastPointerPos = { x: 0, y: 0 };
  private lastCarHeading: number = 0;
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly _camTargetGoal = new THREE.Vector3();
  private readonly _camPrevTarget = new THREE.Vector3();
  private readonly _camDeltaTarget = new THREE.Vector3();
  private readonly _camOffset = new THREE.Vector3();
  private readonly _spherical = new THREE.Spherical();
  private readonly _fppEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _lookDir = new THREE.Vector3();
  private readonly _frustum = new THREE.Frustum();
  private readonly _projScreenMatrix = new THREE.Matrix4();
  private readonly _cullSphere = new THREE.Sphere();
  public readonly occlusionCuller = new OcclusionCuller();
  public onModeChange?: (isFPP: boolean) => void;

  private activeClues: Clue[] = [];
  private dustPoints: THREE.Points | null = null;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private bounceLight!: THREE.DirectionalLight;
  private sunOffset = new THREE.Vector3(38, 28, -22);
  private noisePipeline: ProceduralNoisePipeline | null = null;
  public graphicsQuality: GraphicsQuality = 'balanced';
  public ambientOcclusionEnabled: boolean = true;
  public proceduralNoiseEnabled: boolean = true;
  public bloomEnabled: boolean = true;
  private readonly onResizeBound = this.onResize.bind(this);
  private combinedPlayerColliders: BoundingBox2D[] = [];
  private currentBuildingZone: 'bakery' | 'garage' | 'house' | 'dealership' | null = null;

  public isInsideMissionBuilding(): boolean {
    return this.currentBuildingZone === 'bakery';
  }
  private centerRaycaster = new THREE.Raycaster();
  private readonly animateBound = this.animate.bind(this);
  private readonly groundHeightFn = (x: number, z: number, currentY?: number) => {
    let h = this.environment.getGroundHeight(x, z, currentY);
    const cars = this.environment.town?.cars;
    if (cars && currentY !== undefined) {
      for (let i = 0; i < cars.length; i++) {
        const car = cars[i];
        const dx = x - car.position.x;
        const dz = z - car.position.z;
        if (dx * dx + dz * dz > 16) continue;
        const topY = car.getWalkableTopHeight(x, z);
        // Only treat car hood/roof as floor when player is climbing onto or standing above it!
        if (topY !== null && currentY >= topY - 0.42 && topY > h) {
          h = topY;
        }
      }
    }
    return h;
  };
  private readonly colliderQueryFn = (x: number, z: number, radius: number) => this.environment.queryColliders(x, z, radius);
  private readonly carGroundHeightFn = (x: number, z: number, currentY?: number) =>
    this.environment.getGroundHeight(x, z, currentY) + this.walkingNPCs.getDownedBodyBumpHeight(x, z);
  private readonly offroadFn = (x: number, z: number) => this.environment.isOffroadSurface(x, z);
  public activeCar: DrivableCar | null = null;
  public activeHelicopter: import('./vehicles/Helicopter').Helicopter | null = null;
  private pickingUpBike: DrivableCar | null = null;
  private bikePickupTimer: number = 0;
  private readonly bikePickupStandPos = new THREE.Vector3();
  private bikePickupLookHeading: number = 0;
  private mountingBike: DrivableCar | null = null;
  private bikeMountTimer: number = 0;
  private dismountingBike: DrivableCar | null = null;
  private bikeDismountTimer: number = 0;
  private readonly bikeDismountBailPos = new THREE.Vector3();
  private bikeDismountBailHeading: number = 0;
  private bikeDismountIsBail: boolean = false;
  private enteringCar: DrivableCar | null = null;
  private carEnterTimer: number = 0;
  private exitingCar: DrivableCar | null = null;
  private carExitTimer: number = 0;
  public isCameraViewfinderActive: () => boolean = () => false;
  public isMenuCameraActive: boolean = false;
  private menuCameraTime: number = 0;

  // Callbacks for spatial game events
  public onNearClue: ((clue: Clue | null) => void) | null = null;
  public onNearNPC: ((isNear: boolean, npcName: string) => void) | null = null;
  public onNearCar: ((car: DrivableCar | null) => void) | null = null;
  public onNearHouseAction: ((target: HouseInteractTarget | null, activeSeat: HouseSeat | null) => void) | null = null;
  public onNearDealershipDesk: ((isNear: boolean) => void) | null = null;
  public onNearVendingMachine: ((isNear: boolean) => void) | null = null;
  public onNearTowerElevator: ((dir: 'to_roof' | 'to_lobby' | null) => void) | null = null;
  public onNearHelicopter: ((isNear: boolean, heliName: string) => void) | null = null;
  public onHeliUpdate: ((heli: import('./vehicles/Helicopter').Helicopter | null) => void) | null = null;
  public onNearTrain: ((info: TrainBoardInfo | null, isAboard: boolean, pose: TrainRidePose | null) => void) | null = null;
  public isRidingTrain: boolean = false;
  private lastTrainHeading: number = 0;
  private vendingDrinkTimeout: number | null = null;
  public activeHouseSeat: HouseSeat | null = null;
  public onDrivingUpdate: ((car: DrivableCar | null, speedKmh: number) => void) | null = null;
  public onCarCrash: ((car: DrivableCar, intensity: number, damageAdded: number, otherCar?: DrivableCar) => void) | null = null;
  public onCarGlassDamage: ((car: DrivableCar, zone: GlassZone, state: GlassState) => void) | null = null;
  public onCarHeadlightDamage: ((car: DrivableCar, side: HeadlightSide, state: 1 | 2) => void) | null = null;
  public onClueHovered: ((hit: RaycastHitInfo | null, screenX: number, screenY: number) => void) | null = null;
  public onClueClicked: ((clueId: string, hit: RaycastHitInfo) => void) | null = null;
  public onCameraAimUpdate: ((clue: Clue | null) => void) | null = null;
  public onBuildingTransition: ((buildingName: string, entering: boolean) => void) | null = null;
  public onShotFired: ((result: ShotResult) => void) | null = null;
  public onMeleeAction: ((kind: 'punch' | 'kick', hitNpcName: string | null, knockedDown: boolean, killed: boolean, retaliating: boolean) => void) | null = null;
  public onPlayerHitByNpc: ((npcName: string, kind: 'punch' | 'kick') => void) | null = null;
  public onPistolReloaded: (() => void) | null = null;
  public onAimStateChange: ((aiming: boolean, spreadPx: number) => void) | null = null;
  public isAimingPistol: boolean = false;
  private aimCamBlend: number = 0;
  private aimSkyPitchOffset: number = 0;
  private preAimOrbitDist: number | null = null;
  private crosshairSpread: number = 0;
  private lastReportedAimState: boolean = false;
  private lastReportedSpread: number = -1;
  private readonly baseFov: number = 50;
  private readonly _camRight = new THREE.Vector3();
  private readonly _muzzlePos = new THREE.Vector3();
  private shotClickStart = { x: 0, y: 0, active: false };

  constructor(
    container: HTMLElement,
    onReady?: () => void,
    onProgress?: (percent: number, stage: string) => void
  ) {
    onProgress?.(16, 'Setting up WebGL renderer & post-processing…');
    // 1. Scene & HDRI Sky (skybox + IBL environment reflections bound once renderer is ready)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcbe9fc); // Horizon-matched fallback before HDRI init
    this.scene.fog = new THREE.FogExp2(0xcbe9fc, 0.0036);
    this.volumetricLighting = new VolumetricLighting(this.scene);

    // 2. GTA-Style Third-Person Free Camera (starts behind detective facing bakery)
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 700);
    this.camera.position.set(0, 5.2, -9.2);

    // 3. Renderer (capped pixelRatio 1.0 for smooth 60 FPS + PCFShadowMap + HDR sky reflections)
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.0));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    // 3b. HDR-Safe Post-Processing: ACES OutputPass + Procedural Noise / Film Grain
    this.noisePipeline = createProceduralNoisePipeline(this.renderer, this.scene, this.camera);

    // 4. OrbitControls: Full 360° GTA-style free look (drag stays at user's chosen angle)
    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    // Aim slightly above the detective's 1.40m head so the character sits cleanly in the lower-center third (GTA framing)
    this.orbitControls.target.set(0, 2.08, -2.5);
    this.orbitControls.enablePan = false;
    this.orbitControls.enableRotate = true;
    this.orbitControls.enableZoom = true;
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.rotateSpeed = 0.8;
    this.orbitControls.minPolarAngle = 0.14;
    // Allow tilting below horizontal to look & aim high above the character's head
    this.orbitControls.maxPolarAngle = Math.PI * 0.78;
    this.orbitControls.minDistance = 2.6;
    this.orbitControls.maxDistance = 32;
    this.orbitControls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE
    };
    this.orbitControls.update();

    // 5. Lighting & Equirectangular HDRI Sky + PMREM IBL Reflections
    onProgress?.(28, 'Generating HDRI sky & atmosphere…');
    this.setupLights();
    this.sky = new HDRISky(this.scene, this.renderer, 'day');
    this.applyHDRILighting('day');

    // 6. Scene Components (Graybox House, Player, NPC, Clue Markers)
    onProgress?.(44, 'Streaming city streets, rail tunnels & terrain…');
    this.environment = new Environment(this.scene);
    // Register solid opaque building shells as conservative occlusion-culling walls
    // (Skip glazed buildings like Auto Gallery & Apex Garage so cars remain visible through glass)
    this.occlusionCuller.addOccluder({ id: 'bakery', minX: -5.0, maxX: 5.0, minY: 0.0, maxY: 3.1, minZ: 1.0, maxZ: 9.0 });
    const hbOcc = this.environment.town?.house?.bounds;
    if (hbOcc) {
      this.occlusionCuller.addOccluder({
        id: 'hawthorne_main',
        minX: hbOcc.minX,
        maxX: hbOcc.maxX,
        minY: 0.0,
        maxY: 5.5,
        minZ: hbOcc.minZ,
        maxZ: hbOcc.maxZ
      });
      this.occlusionCuller.addOccluder({
        id: 'hawthorne_garage',
        minX: hbOcc.garageMinX,
        maxX: hbOcc.garageMaxX,
        minY: 0.0,
        maxY: 3.0,
        minZ: hbOcc.garageMinZ,
        maxZ: hbOcc.garageMaxZ
      });
    }
    this.cellDebugOverlay = new CellDebugOverlay(this.scene);
    window.addEventListener('keydown', this.onDebugKeyBound);
    this.environment.town?.cars.forEach(car => {
      car.onCrash = (intensity, dmgAdded, otherCar) => {
        if (this.onCarCrash) this.onCarCrash(car, intensity, dmgAdded, otherCar);
      };
      car.onGlassDamage = (zone, state) => {
        if (this.onCarGlassDamage) this.onCarGlassDamage(car, zone, state);
      };
      car.onHeadlightDamage = (side, state) => {
        if (this.onCarHeadlightDamage) this.onCarHeadlightDamage(car, side, state);
      };
    });
    onProgress?.(68, 'Spawning vehicles, pedestrians & world props…');
    this.claimantNPC = new NPCClaimant(this.scene);
    this.walkingNPCs = new WalkingNPCManager(this.scene);
    this.walkingNPCs.onNpcMeleeHit = (npc, kind, dirX, dirZ) => {
      if (this.activeCar || this.isMenuCameraActive) return;
      this.player.applyIncomingHit(dirX, dirZ, kind === 'kick' ? 2.4 : 1.5);
      this.onPlayerHitByNpc?.(npc.config.name, kind);
    };
    this.pistolSystem = new PistolSystem(this.scene);
    this.driftEffects = new DriftEffects(this.scene);
    this.clueMarkers = new ClueMarkers(this.scene);
    this.lightPool = new LightPool(this.scene, 4);
    onProgress?.(82, 'Preparing character rig & parkour physics…');
    this.player = new PlayerCharacter(this.scene, () => {
      onProgress?.(92, 'Pre-warming shaders & GPU buffers…');
      this.prewarmScene();
      onProgress?.(100, 'Open world ready!');
      onReady?.();
    });
    this.player.group.userData.ignoreBullet = true;
    this.remotePlayer = new RemotePlayer(this.scene, 'Partner');
    this.lastLocalPlayerPos.copy(this.player.position);
    if (this.environment.town?.fences) {
      this.environment.town.fences.onFenceBroken = (fenceId, dirX, dirZ) => {
        this.onLocalFenceBroken?.(fenceId, dirX, dirZ);
      };
    }

    // 7. Raycasted Hover & Click Interaction System
    this.raycaster = new InteractionRaycaster(this.camera, this.renderer.domElement);
    this.updateRaycasterTargets();
    this.raycaster.onHoverChange = (hit, x, y) => {
      if (this.onClueHovered) this.onClueHovered(hit, x, y);
    };
    this.raycaster.onInteract = (clueId, hit) => {
      if (this.onClueClicked) this.onClueClicked(clueId, hit);
    };

    // 8. Decorative Rapier Physics Flavor (Step 8)
    this.physics = new DecorativePhysics(this.scene);

    // 9. Event Handlers
    window.addEventListener('resize', this.onResizeBound);
    this.bindFPPEvents();
    this.bindPistolClickEvents();

    // 10. Start Loop
    requestAnimationFrame(this.animateBound);
  }

  /**
   * Switches between Clear Day, Golden Hour, and Overcast HDRI sky + IBL reflections.
   */
  public setHDRIPreset(preset: HDRIPreset): HDRIPreset {
    this.applyHDRILighting(preset);
    return this.sky.currentPreset;
  }

  public getHDRIPreset(): HDRIPreset {
    return this.sky.currentPreset;
  }

  private applyHDRILighting(preset: HDRIPreset) {
    const cfg = this.sky.applyPreset(preset);
    this.sunOffset.copy(cfg.sunPosition);
    if (this.sunLight) {
      this.sunLight.color.setHex(cfg.sunColor);
      this.sunLight.intensity = cfg.sunIntensity;
    }
    if (this.hemiLight) {
      this.hemiLight.color.setHex(cfg.hemiSkyColor);
      this.hemiLight.groundColor.setHex(cfg.hemiGroundColor);
      this.hemiLight.intensity = cfg.hemiIntensity;
    }
    if (this.bounceLight) {
      this.bounceLight.color.setHex(cfg.bounceColor);
      this.bounceLight.intensity = cfg.bounceIntensity;
    }
    this.volumetricLighting.setSunConfig(cfg.sunPosition, cfg.sunColor, preset);
    this.noisePipeline?.setColorGradePreset(preset);
    const beamVis = getAmbientBeamVisibility(preset);
    DrivableCar.setAmbientBeamVisibility(beamVis);
    this.environment?.town?.cars?.forEach((c) => c.syncHeadlightVisibility());
    this.environment?.train?.setAmbientBeamVisibility(beamVis);
  }

  private setupLights() {
    // 1. Subtle Hemisphere Backup (PMREM Image-Based Lighting drives primary sky & ground ambient!)
    this.hemiLight = new THREE.HemisphereLight(0xD2E4F5, 0x756C5F, 0.42);
    this.scene.add(this.hemiLight);

    // 2. Warm Key Sunlight with Crisp 1024px Texel-Snapped Shadows
    this.sunLight = new THREE.DirectionalLight(0xFFE9C2, 2.65);
    this.sunLight.position.set(38, 28, -22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 0.5;
    this.sunLight.shadow.camera.far = 115;
    this.sunLight.shadow.camera.left = -28;
    this.sunLight.shadow.camera.right = 28;
    this.sunLight.shadow.camera.top = 28;
    this.sunLight.shadow.camera.bottom = -28;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 3. Soft Shadow-Side Bounce Fill (kept subtle so warm-vs-cool contrast & metallic reflections pop)
    this.bounceLight = new THREE.DirectionalLight(0xB5CAE0, 0.26);
    this.bounceLight.position.set(-18, 22, 20);
    this.scene.add(this.bounceLight);

    // 4. Atmospheric Floating Soot / Dust Motes inside Incident Room
    this.setupAtmosphereParticles();
  }

  private setupAtmosphereParticles() {
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 9.0;
      positions[i * 3 + 1] = 0.3 + Math.random() * 2.4;
      positions[i * 3 + 2] = 1.4 + Math.random() * 7.2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xFDE68A,
      size: 0.045,
      transparent: true,
      opacity: 0.45,
      depthWrite: false
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.scene.add(this.dustPoints);
  }

  public setupCaseScene(claimantName: string, clues: Clue[]) {
    this.activeClues = clues;
    // Position Claimant NPC near porch entrance
    this.claimantNPC.setup(claimantName, { x: 1.8, y: 0, z: -1.8 });
    this.clueMarkers.setClues(clues);
    this.updateRaycasterTargets();
  }

  /**
   * Switches camera perspective anywhere in the world between:
   *  - 'tpp': GTA-style 360° free-orbit Third-Person (with room cutaway when inside buildings)
   *  - 'fpp': First-Person eye-level / driver-seat view anywhere in the world
   */
  public toggleCameraMode(): CameraViewMode {
    const next: CameraViewMode = this.cameraModePreference === 'tpp' ? 'fpp' : 'tpp';
    this.setCameraMode(next);
    return next;
  }

  public setCameraMode(mode: CameraViewMode) {
    if (this.cameraModePreference === mode && this.isFPP === (mode === 'fpp')) return;
    this.cameraModePreference = mode;

    if (mode === 'fpp') {
      // Seed FPP look direction seamlessly from current camera forward
      this.camera.getWorldDirection(this._lookDir);
      this.fppYaw = Math.atan2(-this._lookDir.x, -this._lookDir.z);
      this.fppPitch = Math.max(-1.1, Math.min(1.1, Math.asin(Math.max(-1, Math.min(1, this._lookDir.y)))));
      this.isFPP = true;
      this.orbitControls.enabled = false;
      this.isDraggingFPP = false;
      if (!this.activeCar) {
        this.player.setFirstPerson(true);
      } else if (this.activeCar.isTwoWheeler()) {
        this.player.group.visible = false;
      }
      this.environment.setCutaway(false);
      if (this.onModeChange) this.onModeChange(true);
    } else {
      // Restore TPP orbit behind current FPP look direction
      this.isFPP = false;
      this.isDraggingFPP = false;
      if (!this.activeCar) {
        this.player.setFirstPerson(false);
      } else if (this.activeCar.isTwoWheeler()) {
        this.player.setFirstPerson(false);
        this.player.group.visible = true;
      }
      this.orbitControls.enabled = true;

      const fx = -Math.sin(this.fppYaw);
      const fz = -Math.cos(this.fppYaw);
      if (this.activeCar) {
        this.orbitControls.target.set(this.activeCar.position.x, this.activeCar.position.y + 1.1, this.activeCar.position.z);
        this.camera.position.set(
          this.activeCar.position.x - fx * 7.8,
          this.activeCar.position.y + 4.0,
          this.activeCar.position.z - fz * 7.8
        );
      } else {
        this.orbitControls.target.set(this.player.position.x, this.player.position.y + 1.35, this.player.position.z);
        this.camera.position.set(
          this.player.position.x - fx * 6.8,
          this.player.position.y + 4.2,
          this.player.position.z - fz * 6.8
        );
      }
      this.orbitControls.update();
      if (this.onModeChange) this.onModeChange(false);
    }
  }

  /**
   * Toggles the detective's 9mm semi-auto pistol (disabled while driving).
   */
  public togglePistol(): boolean {
    if (this.activeCar) {
      this.setAimingPistol(false);
      this.player.setPistolEquipped(false);
      return false;
    }
    const next = !this.player.isPistolEquipped;
    if (!next) this.setAimingPistol(false);
    this.player.setPistolEquipped(next);
    return next;
  }

  public setAimingPistol(aiming: boolean) {
    const allowed = aiming && this.player.isPistolEquipped && !this.activeCar && !this.isMenuCameraActive;
    if (this.isAimingPistol === allowed) return;
    this.isAimingPistol = allowed;
    this.player.setAiming(allowed);
    if (allowed) {
      this.preAimOrbitDist = this.camera.position.distanceTo(this.orbitControls.target);
    } else {
      this.aimSkyPitchOffset = 0;
    }
    this.emitAimState();
  }

  private emitAimState() {
    if (!this.onAimStateChange) return;
    const roundedSpread = Math.round(this.crosshairSpread * 2) / 2;
    if (this.lastReportedAimState !== this.isAimingPistol || this.lastReportedSpread !== roundedSpread) {
      this.lastReportedAimState = this.isAimingPistol;
      this.lastReportedSpread = roundedSpread;
      this.onAimStateChange(this.isAimingPistol, roundedSpread);
    }
  }

  /**
   * Fires a round along the camera center crosshair if pistol is equipped and ready.
   */
  public firePistol(): ShotResult {
    if (!this.player.isPistolEquipped || this.activeCar || this.isMenuCameraActive) {
      return { fired: false, hitKind: 'none' };
    }

    this.player.triggerHipFireStance(0.45);
    if (!this.isFPP) {
      // Snap arm/gun orientation to the exact current camera aim before reading muzzle tip
      this.player.applyPistolAimPose(this.camera, 0);
    }

    if (this.isFPP || !this.player.getPistolMuzzleWorldPosition(this._muzzlePos)) {
      // FPP muzzle origin just below-right of eye camera
      this.camera.getWorldDirection(this._lookDir);
      this._camOffset.crossVectors(this._lookDir, this.upAxis).normalize();
      this._muzzlePos
        .copy(this.camera.position)
        .addScaledVector(this._lookDir, 0.55)
        .addScaledVector(this._camOffset, 0.18);
      this._muzzlePos.y -= 0.14;
    }

    const cars = this.environment.town?.cars || [];
    const result = this.pistolSystem.fire(
      this.camera,
      this._muzzlePos,
      this.walkingNPCs,
      cars,
      this.groundHeightFn,
      this.environment.town?.fences
    );

    if (result.fired) {
      if (!this.isFPP && result.hitPoint) {
        this.player.applyPistolAimPose(this.camera, 0, result.hitPoint);
      }
      this.player.triggerPistolRecoil();
      this.crosshairSpread = Math.min(12, this.crosshairSpread + 5.5);
      this.emitAimState();
      if (this.onShotFired) this.onShotFired(result);
    }
    return result;
  }

  public performMeleeAttack(kind: 'punch' | 'kick'): boolean {
    if (this.player.isPistolEquipped || this.activeCar || this.isMenuCameraActive) return false;
    const triggered = kind === 'kick' ? this.player.triggerKick() : Boolean(this.player.triggerPunch());
    if (!triggered) return false;

    const fwd = this.player.getForwardDirection();
    const reach = kind === 'kick' ? 2.15 : 1.85;
    let bestNpc: ReturnType<WalkingNPCManager['getNpcById']> = undefined;
    let bestDist = reach;

    for (let i = 0; i < this.walkingNPCs.npcs.length; i++) {
      const npc = this.walkingNPCs.npcs[i];
      const dx = npc.position.x - this.player.position.x;
      const dz = npc.position.z - this.player.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > reach || dist < 0.01) continue;
      const dot = (dx * fwd.x + dz * fwd.z) / dist;
      if (dot > 0.15 && dist < bestDist) {
        bestDist = dist;
        bestNpc = npc;
      }
    }

    if (bestNpc) {
      const dx = bestNpc.position.x - this.player.position.x;
      const dz = bestNpc.position.z - this.player.position.z;
      const res = bestNpc.applyMeleeHit(dx, dz, kind);
      this.onMeleeAction?.(kind, res.hit ? bestNpc.config.name : null, res.knockedDown, res.killed, res.retaliating);
    } else {
      this.onMeleeAction?.(kind, null, false, false, false);
    }
    return true;
  }

  private bindPistolClickEvents() {
    // Use mousedown/mouseup instead of pointerdown/pointerup: per the W3C Pointer Events
    // spec, pressing a second button (LMB shoot) while holding another (RMB aim) does NOT
    // fire pointerdown/pointerup for the second button on the same mouse pointer.
    this.renderer.domElement.addEventListener('mousedown', (e: MouseEvent) => {
      if (e.button === 2 && !this.isMenuCameraActive) {
        if (this.player.isPistolEquipped && !this.activeCar && this.canLockPointer()) {
          this.setAimingPistol(true);
        }
        return;
      }
      if (e.button === 0 && !this.isMenuCameraActive) {
        if (this.isPointerLocked || this.isAimingPistol) {
          if (this.player.isPistolEquipped && !this.activeCar) {
            this.firePistol();
          } else if (!this.activeCar && !this.isMenuCameraActive) {
            this.performMeleeAttack('punch');
          }
          return;
        }
        if (this.canLockPointer()) {
          try {
            this.renderer.domElement.requestPointerLock?.();
          } catch {
            // Ignore pointer lock rejection in restricted environments
          }
        }
        if (!this.activeCar) {
          this.shotClickStart = { x: e.clientX, y: e.clientY, active: true };
        }
      }
    });
    window.addEventListener('mouseup', (e: MouseEvent) => {
      if (e.button === 2 && this.isAimingPistol) {
        this.setAimingPistol(false);
      }
      if (e.button === 0 && this.shotClickStart.active) {
        this.shotClickStart.active = false;
        const dist = Math.hypot(e.clientX - this.shotClickStart.x, e.clientY - this.shotClickStart.y);
        if (dist < 6 && !this.activeCar && !this.isMenuCameraActive) {
          if (this.player.isPistolEquipped) {
            this.firePistol();
          } else {
            this.performMeleeAttack('punch');
          }
        }
      }
    });
    window.addEventListener('pointercancel', () => {
      if (this.isAimingPistol) this.setAimingPistol(false);
    });
    window.addEventListener('blur', () => {
      if (this.isAimingPistol) this.setAimingPistol(false);
    });
  }

  public releasePointerLock() {
    if (typeof document !== 'undefined' && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.isPointerLocked = false;
  }

  /**
   * Enables or disables the slow-moving panoramic city camera for the main menu.
   */
  public setMenuCameraActive(active: boolean) {
    this.isMenuCameraActive = active;
    if (active) {
      this.setAimingPistol(false);
      this.releasePointerLock();
      this.orbitControls.enabled = false;
      this.isDraggingFPP = false;
      this.environment.setCutaway(false);
      this.player.group.visible = true;
    } else {
      this.resetOrbitBehindPlayer(0);
      this.setCameraMode(this.cameraModePreference);
      this.orbitControls.enabled = !this.isFPP && !this.isPointerLocked;
    }
  }

  /**
   * Toggles dynamic directional shadows at runtime (used by Settings).
   */
  public setShadowsEnabled(enabled: boolean): boolean {
    this.renderer.shadowMap.enabled = enabled;
    this.sunLight.castShadow = enabled;
    return this.renderer.shadowMap.enabled;
  }

  /**
   * Switches overall graphics preset (FAST bypasses post-processing for maximum 60 FPS).
   */
  public setGraphicsQuality(preset: GraphicsQuality): GraphicsQuality {
    this.graphicsQuality = preset;
    if (preset === 'fast') {
      this.setAmbientOcclusionEnabled(false);
      this.setProceduralNoiseEnabled(false);
      this.setBloomEnabled(false);
      this.volumetricLighting.setEnabled(false);
      this.setPlanarReflectionsEnabled(false);
      if (this.noisePipeline) {
        this.noisePipeline.noisePass.uniforms.uGradingEnabled.value = 0.0;
      }
    } else if (preset === 'balanced') {
      this.setAmbientOcclusionEnabled(true);
      this.setProceduralNoiseEnabled(true);
      this.setBloomEnabled(true, 0.36);
      this.volumetricLighting.setEnabled(true);
      this.setPlanarReflectionsEnabled(false);
      if (this.noisePipeline) {
        this.noisePipeline.noisePass.uniforms.uGradingEnabled.value = 1.0;
        this.noisePipeline.gtaoPass.applyQuality('balanced');
      }
    } else {
      this.setAmbientOcclusionEnabled(true);
      this.setProceduralNoiseEnabled(true);
      this.setBloomEnabled(true, 0.5);
      this.volumetricLighting.setEnabled(true);
      this.setPlanarReflectionsEnabled(true);
      if (this.noisePipeline) {
        this.noisePipeline.noisePass.uniforms.uGradingEnabled.value = 1.0;
        this.noisePipeline.gtaoPass.applyQuality('high');
      }
    }
    return this.graphicsQuality;
  }

  /**
   * Toggles real-time planar reflections on Pinecrest Pond and Auto Gallery showroom floor.
   */
  public setPlanarReflectionsEnabled(enabled: boolean): void {
    this.environment.mountain.planarReflectionsEnabled = enabled;
    this.environment.town?.dealership?.setReflectionsEnabled(enabled);
  }

  /**
   * Toggles half-resolution Ground-Truth Ambient Occlusion (GTAO) at runtime (used by Settings).
   */
  public setAmbientOcclusionEnabled(enabled: boolean): boolean {
    this.ambientOcclusionEnabled = enabled;
    if (this.noisePipeline) {
      this.noisePipeline.gtaoPass.enabled = enabled;
    }
    return this.ambientOcclusionEnabled;
  }

  /**
   * Adjusts GTAO contact shadow blend intensity (0.0 = off, ~0.72 = default balanced daytime AO).
   */
  public setAmbientOcclusionIntensity(intensity: number) {
    if (this.noisePipeline) {
      this.noisePipeline.gtaoPass.blendIntensity = Math.max(0, Math.min(1.5, intensity));
    }
  }

  /**
   * Toggles the screen-space procedural noise / film grain pass at runtime (used by Settings).
   */
  public setProceduralNoiseEnabled(enabled: boolean): boolean {
    this.proceduralNoiseEnabled = enabled;
    if (this.noisePipeline) {
      this.noisePipeline.noisePass.uniforms.uEnabled.value = enabled ? 1.0 : 0.0;
    }
    return this.proceduralNoiseEnabled;
  }

  /**
   * Adjusts procedural film grain strength (0.0 = clean, ~0.044 = default cinematic grain).
   */
  public setProceduralNoiseStrength(strength: number) {
    if (this.noisePipeline) {
      this.noisePipeline.noisePass.uniforms.uStrength.value = Math.max(0, Math.min(0.2, strength));
    }
  }

  /**
   * One-time warm-up (runs under the loading screen): force every streamed-out group visible,
   * disable frustum culling and render a single frame so ALL shader programs compile and ALL
   * textures/geometry upload to the GPU now instead of as hitches when crossing chunk boundaries.
   */
  private prewarmScene(): void {
    // Apply calibrated PMREM Image-Based Lighting intensity across every loaded world/car/character material
    // (required for Three.js 0.160.0 where scene.environmentIntensity is ignored).
    this.sky.applyEnvIntensity();
    const beamVis = getAmbientBeamVisibility(this.sky.currentPreset);
    DrivableCar.setAmbientBeamVisibility(beamVis);
    this.environment.town?.cars?.forEach((c) => c.syncHeadlightVisibility());
    this.environment.train?.setAmbientBeamVisibility(beamVis);
    const saved: Array<{ o: THREE.Object3D; v: boolean; f: boolean }> = [];
    try {
      this.scene.traverse((o) => {
        saved.push({ o, v: o.visible, f: o.frustumCulled });
        o.visible = true;
        o.frustumCulled = false;
      });
      this.renderer.compile(this.scene, this.camera);
      this.renderer.render(this.scene, this.camera);
    } catch (err) {
      console.warn('Scene prewarm skipped:', err);
    } finally {
      for (let i = 0; i < saved.length; i++) {
        saved[i].o.visible = saved[i].v;
        saved[i].o.frustumCulled = saved[i].f;
      }
    }
  }

  /**
   * Adaptive quality governor: if sustained FPS is poor, step Graphics Quality down automatically.
   */
  private runQualityGovernor(delta: number): void {
    if (!this.autoQualityEnabled || this.isMenuCameraActive) return;
    const ms = Math.min(100, delta * 1000);
    this.frameTimeAvg += (ms - this.frameTimeAvg) * 0.04;
    this.frameSampleCount++;
    this.qualityCooldown -= delta;
    if (this.qualityCooldown > 0 || this.frameSampleCount < 90) return;
    if (this.frameTimeAvg > 30 && this.graphicsQuality !== 'fast') {
      const next: GraphicsQuality = this.graphicsQuality === 'high' ? 'balanced' : 'fast';
      const fps = 1000 / this.frameTimeAvg;
      this.setGraphicsQuality(next);
      this.qualityCooldown = 8.0;
      this.frameSampleCount = 0;
      this.frameTimeAvg = 16.7;
      this.onAutoQualityChange?.(next, fps);
    }
  }

  /**
   * Toggles HDR emissive bloom (lamps, head/tail-lights, signals, neon) at runtime.
   */
  public setBloomEnabled(enabled: boolean, strength?: number): boolean {
    this.bloomEnabled = enabled;
    if (this.noisePipeline) {
      this.noisePipeline.bloomPass.enabled = enabled;
      if (strength !== undefined) this.noisePipeline.bloomPass.strength = strength;
    }
    return this.bloomEnabled;
  }

  private updateCameraFrustum(): void {
    this.camera.updateMatrixWorld();
    this._projScreenMatrix.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    );
    this._frustum.setFromProjectionMatrix(this._projScreenMatrix);
  }

  private renderFrame(timeSec: number = performance.now() * 0.001) {
    if (this.noisePipeline && (this.ambientOcclusionEnabled || this.proceduralNoiseEnabled || this.bloomEnabled)) {
      this.noisePipeline.noisePass.uniforms.uTime.value = timeSec;
      this.noisePipeline.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /**
   * Positions the orbit camera behind a given world point and heading (e.g. after case dispatch).
   */
  public resetOrbitBehindPlayer(heading: number = 0) {
    if (this.isFPP) {
      this.fppYaw = Math.atan2(-Math.sin(heading), -Math.cos(heading));
      this.fppPitch = -0.05;
      return;
    }
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    this.orbitControls.target.set(this.player.position.x, this.player.position.y + 1.35, this.player.position.z);
    this.camera.position.set(
      this.player.position.x - fx * 6.8,
      this.player.position.y + 5.1,
      this.player.position.z - fz * 6.8
    );
    this.orbitControls.update();
  }

  /**
   * Raycasts and projects screen center (0, 0) to identify any clue framed in the camera viewfinder.
   */
  public findClueInViewfinder(): Clue | null {
    if (!this.activeClues.length) return null;

    // 1. Direct raycast from camera center reticle
    this.centerRaycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const targets: THREE.Object3D[] = [
      ...this.environment.getInteractiveObjects(),
      ...this.clueMarkers.getInteractiveObjects()
    ];
    const hits = this.centerRaycaster.intersectObjects(targets, true);
    for (const h of hits) {
      if (h.distance > 12) continue;
      let curr: THREE.Object3D | null = h.object;
      while (curr) {
        if (curr.userData?.clueId) {
          const match = this.activeClues.find(c => c.id === curr!.userData.clueId);
          if (match) return match;
        }
        curr = curr.parent;
      }
    }

    // 2. Fallback: find closest clue projecting near the center focus ring
    let best: Clue | null = null;
    let bestScore = Infinity;
    const proj = new THREE.Vector3();
    for (const clue of this.activeClues) {
      proj.set(clue.scenePosition.x, clue.scenePosition.y + 0.25, clue.scenePosition.z);
      const worldDist = proj.distanceTo(this.camera.position);
      if (worldDist > 12) continue;
      proj.project(this.camera);
      if (proj.z >= 1) continue; // Behind camera
      const ndcDist = Math.hypot(proj.x, proj.y);
      if (ndcDist < 0.36 && ndcDist < bestScore) {
        bestScore = ndcDist;
        best = clue;
      }
    }
    return best;
  }

  public updateRaycasterTargets() {
    if (!this.raycaster) return;
    const targets: THREE.Object3D[] = [
      ...this.environment.getInteractiveObjects(),
      ...this.clueMarkers.getInteractiveObjects()
    ];
    this.raycaster.setTargets(targets);
  }

  public captureViewportSnapshot(): string {
    this.renderFrame();
    return this.renderer.domElement.toDataURL('image/jpeg', 0.85);
  }

  private onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.noisePipeline?.resize(window.innerWidth, window.innerHeight, this.renderer.getPixelRatio());
  }

  /**
   * Finds the nearest drivable vehicle within interaction distance (1.6m from car body surface).
   */
  public findNearestCar(maxSurfaceDist: number = 1.6): DrivableCar | null {
    const cars = this.environment.town?.cars || [];
    let best: DrivableCar | null = null;
    let minDist = maxSurfaceDist;
    for (const car of cars) {
      const d = car.getDistanceToPoint(this.player.position.x, this.player.position.z);
      if (d < minDist) {
        minDist = d;
        best = car;
      }
    }
    return best;
  }

  private getFourWheelerStyle(car: DrivableCar): 'sedan' | 'suv' | 'endeavour' | 'hatchback' {
    if (car.bodyType === 'suv' || car.bodyType === 'endeavour' || car.bodyType === 'hatchback') {
      return car.bodyType;
    }
    return 'sedan';
  }

  /**
   * Enters the nearest drivable car or exits the currently occupied car onto the driver's side.
   */
  public toggleEnterExitCar(): { action: 'entered' | 'exited' | 'locked' | 'none'; car: DrivableCar | null } {
    if (this.pickingUpBike || this.mountingBike || this.dismountingBike || this.enteringCar || this.exitingCar) {
      return { action: 'none', car: null };
    }
    if (this.activeCar) {
      const car = this.activeCar;
      const isMoto = car.isTwoWheeler();
      const isBail = isMoto && Math.abs(car.speed) >= 1.2;
      car.setOccupied(false, !isMoto);
      this.player.setMotorcycleRidePose(false);
      this.activeCar = null;

      if (isMoto) {
        this.dismountingBike = car;
        this.bikeDismountTimer = 0;
        this.bikeDismountIsBail = isBail;
        this.bikeDismountBailPos.copy(car.position);
        this.bikeDismountBailHeading = car.heading;
        this.isFPP = false;
        this.player.setFirstPerson(false);
        this.player.group.visible = true;
        this.orbitControls.enabled = true;
        this.player.setBikeMountPose(
          true,
          1.0,
          this.bikeDismountBailPos,
          this.bikeDismountBailHeading,
          car.bodyType === 'sportbike' ? 'sportbike' : 'scrambler'
        );
        if (this.onDrivingUpdate) this.onDrivingUpdate(null, 0);
        return { action: 'exited', car };
      }

      car.pulseDriverDoor(1.12);
      this.exitingCar = car;
      this.carExitTimer = 0;
      this.isFPP = false;
      this.player.setFirstPerson(false);
      this.player.group.visible = true;
      this.orbitControls.enabled = true;
      this.player.setCarEnterPose(
        true,
        1.0,
        car.position,
        car.heading,
        this.getFourWheelerStyle(car),
        car.exitOffset
      );
      if (this.onDrivingUpdate) this.onDrivingUpdate(null, 0);
      return { action: 'exited', car };
    }

    const nearCar = this.findNearestCar();
    if (!nearCar) {
      return { action: 'none', car: null };
    }
    if (nearCar.isDisplayLocked || nearCar.isRemoteOccupied) {
      return { action: 'locked', car: nearCar };
    }
    if (this.activeHouseSeat) {
      this.activeHouseSeat = null;
      this.player.exitHousePose();
    }

    if (nearCar.isTwoWheeler() && nearCar.isFallen) {
      // Play human crouch-and-lift pickup animation before mounting the fallen motorcycle
      this.pickingUpBike = nearCar;
      this.bikePickupTimer = 0;
      nearCar.beginPickup();
      const sideX = -nearCar.getFallSide() * 0.88;
      const cosH = Math.cos(nearCar.heading);
      const sinH = Math.sin(nearCar.heading);
      const standX = nearCar.position.x + sideX * cosH;
      const standZ = nearCar.position.z - sideX * sinH;
      const groundY = this.environment.getGroundHeight(standX, standZ, 0);
      this.bikePickupStandPos.set(standX, groundY, standZ);
      this.bikePickupLookHeading = Math.atan2(nearCar.position.x - standX, nearCar.position.z - standZ);
      this.isFPP = false;
      this.player.setFirstPerson(false);
      this.player.group.visible = true;
      this.player.setBikePickupPose(true, 0, this.bikePickupStandPos, this.bikePickupLookHeading);
      return { action: 'entered', car: nearCar };
    }

    if (nearCar.isTwoWheeler()) {
      // Play leg-swing mount animation for upright/parked motorcycles
      this.mountingBike = nearCar;
      this.bikeMountTimer = 0;
      this.isFPP = false;
      this.player.setFirstPerson(false);
      this.player.group.visible = true;
      this.orbitControls.enabled = true;
      this.player.setBikeMountPose(
        true,
        0,
        nearCar.position,
        nearCar.heading,
        nearCar.bodyType === 'sportbike' ? 'sportbike' : 'scrambler'
      );
      return { action: 'entered', car: nearCar };
    }

    // Play open-door step-and-duck enter animation for 4-wheelers
    this.enteringCar = nearCar;
    this.carEnterTimer = 0;
    nearCar.pulseDriverDoor(1.30);
    this.isFPP = false;
    this.player.setFirstPerson(false);
    this.player.group.visible = true;
    this.orbitControls.enabled = true;
    this.player.setCarEnterPose(
      true,
      0,
      nearCar.position,
      nearCar.heading,
      this.getFourWheelerStyle(nearCar),
      nearCar.exitOffset
    );
    return { action: 'entered', car: nearCar };
  }

  private animate(now: number) {
    if (!this.isRunning) return;
    requestAnimationFrame(this.animateBound);

    const delta = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;

    const cars = this.environment.town?.cars || [];

    // Menu Flyover Mode: silky-smooth low-overhead panoramic city orbit
    if (this.isMenuCameraActive) {
      // Clamp frame spike delta so shader compilation/GC never causes camera jump-stutter
      const smoothDt = Math.min(delta, 0.033);
      this.menuCameraTime += smoothDt;
      const t = this.menuCameraTime * 0.065;
      const camX = Math.sin(t) * 29 + Math.cos(t * 0.5) * 4;
      const camZ = -6 + Math.cos(t) * 24;
      const camY = 10.5 + Math.sin(t * 0.8) * 2.2;
      const lookX = Math.sin(t * 0.6) * 5;
      const lookZ = -6 + Math.cos(t * 0.4) * 3;

      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(lookX, 2.2, lookZ);
      this.updateCameraFrustum();
      this.occlusionCuller.beginFrame(this.camera.position);

      // Only update moving cars on menu & distance+frustum+occlusion cull car shadows/visibility
      const shadowCulledSq = 28 * 28;
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (Math.abs(c.speed) > 0.05 || Math.abs(c.lateralSpeed) > 0.05 || c.damage > 0) {
          c.update(
            smoothDt,
            this.environment.queryColliders(c.position.x, c.position.z, 6.5),
            this.carGroundHeightFn,
            cars,
            this.offroadFn
          );
        }
        const occluded = !c.isDisplayLocked && this.occlusionCuller.isEntityOccluded(c.position, Math.max(c.halfWidth, c.halfLength), 1.9);
        if (!c.isDisplayLocked) c.group.visible = !occluded;
        if (occluded) {
          c.setShadowsEnabled(false);
          continue;
        }
        const dx = c.position.x - lookX;
        const dz = c.position.z - lookZ;
        const inShadowRange = dx * dx + dz * dz <= shadowCulledSq;
        if (inShadowRange) {
          this._cullSphere.set(c.position, 4.2);
          c.setShadowsEnabled(this._frustum.intersectsSphere(this._cullSphere));
        } else {
          c.setShadowsEnabled(false);
        }
      }

      this._camTargetGoal.set(0, 0, -6);
      this.lightPool?.update(smoothDt, this._camTargetGoal);
      // Pass camera position, frustum & occlusion culler so hidden NPCs skip AI/rig animation during flyover
      this.walkingNPCs.update(
        smoothDt,
        this.groundHeightFn,
        undefined,
        cars,
        this.environment.colliders,
        this.camera.position,
        this.colliderQueryFn,
        this._frustum,
        this.occlusionCuller
      );
      this.environment.update(now * 0.001, smoothDt, this._camTargetGoal, this._frustum);

      this.sunLight.target.position.set(0, 0, -6);
      this.sunLight.position.copy(this.sunOffset).add(this.sunLight.target.position);
      this.sunLight.target.updateMatrixWorld();

      this.renderFrame(now * 0.001);
      return;
    }

    // 1. Update Drivable Vehicles in Town (sleep stationary/unoccupied vehicles far outside interaction range)
    const preFocus = this.activeCar ? this.activeCar.position : this.player.position;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const dx = c.position.x - preFocus.x;
      const dz = c.position.z - preFocus.z;
      const distSq = dx * dx + dz * dz;
      const needsUpdate =
        c === this.activeCar ||
        c.isOccupied ||
        Math.abs(c.speed) > 0.05 ||
        Math.abs(c.lateralSpeed) > 0.05 ||
        distSq <= 46 * 46;
      if (needsUpdate) {
        if (c.isRemoteOccupied && c !== this.activeCar) {
          c.updateRemote(delta);
        } else {
          c.update(
            delta,
            this.environment.queryColliders(c.position.x, c.position.z, 6.5),
            this.carGroundHeightFn,
            cars,
            this.offroadFn
          );
        }
      }
      // Hide very distant non-driven city cars outside visual range (display cars remain managed by dealership)
      if (!c.isDisplayLocked && c !== this.activeCar) {
        c.group.visible = distSq <= 125 * 125;
      }
    }
    this.driftEffects.update(delta, cars);

    // 2. Update active helicopter (always spins down / blinks beacons even when parked)
    const heli = this.environment.helicopter;
    if (heli) {
      heli.update(delta, this.groundHeightFn, [this.environment.harborTower.helipad]);
      this.onHeliUpdate?.(heli.isOccupied || heli.rotorRpm > 0.02 ? heli : null);
    }

    // 2b. Update Player Locomotion, Helicopter Flight, Bike Pickup Sequence, OR Sync Position to Driven Car/Motorcycle
    if (this.activeHelicopter) {
      this.player.group.visible = false;
      this.player.position.copy(this.activeHelicopter.position);
      this.player.setPosition(this.activeHelicopter.position.x, this.activeHelicopter.position.y, this.activeHelicopter.position.z);
      if (this.onNearCar) this.onNearCar(null);
      this.onNearTrain?.(null, false, null);
      this.onNearTowerElevator?.(null);
      this.onNearHelicopter?.(false, '');
    } else if (this.pickingUpBike) {
      this.bikePickupTimer += delta;
      const duration = 0.95;
      const progress = Math.min(1, this.bikePickupTimer / duration);
      const liftT = Math.max(0, Math.min(1, (progress - 0.30) / 0.58));
      this.pickingUpBike.setPickupRoll(liftT);
      this.player.group.visible = true;
      this.player.setBikePickupPose(true, progress, this.bikePickupStandPos, this.bikePickupLookHeading);
      if (this.onNearCar) this.onNearCar(null);

      if (progress >= 1) {
        const bike = this.pickingUpBike;
        this.pickingUpBike = null;
        this.player.setBikePickupPose(false);
        bike.finishPickup(false);
        // Chain smoothly into the leg-swing mount animation
        this.mountingBike = bike;
        this.bikeMountTimer = 0;
        this.player.setBikeMountPose(
          true,
          0,
          bike.position,
          bike.heading,
          bike.bodyType === 'sportbike' ? 'sportbike' : 'scrambler'
        );
      }
    } else if (this.mountingBike) {
      this.bikeMountTimer += delta;
      const bike = this.mountingBike;
      const progress = Math.min(1, this.bikeMountTimer / 0.52);
      this.player.group.visible = true;
      this.player.setBikeMountPose(
        true,
        progress,
        bike.position,
        bike.heading,
        bike.bodyType === 'sportbike' ? 'sportbike' : 'scrambler'
      );
      if (this.onNearCar) this.onNearCar(null);

      if (progress >= 1) {
        this.mountingBike = null;
        this.player.setBikeMountPose(false);
        bike.setOccupied(true);
        this.activeCar = bike;
        this.lastCarHeading = bike.heading;
        if (this.cameraModePreference === 'fpp') {
          this.isFPP = true;
          this.orbitControls.enabled = false;
          this.fppYaw = Math.atan2(-Math.sin(bike.heading), -Math.cos(bike.heading));
          this.fppPitch = -0.04;
        } else {
          this.isFPP = false;
          this.orbitControls.enabled = true;
        }
        this.player.group.visible = !this.isFPP;
        this.player.setMotorcycleRidePose(
          true,
          bike.position,
          bike.heading,
          bike.suspPitch,
          bike.suspRoll,
          bike.steerAngle,
          bike.group,
          bike.bodyType === 'sportbike' ? 'sportbike' : 'scrambler'
        );
      }
    } else if (this.dismountingBike) {
      this.bikeDismountTimer += delta;
      const bike = this.dismountingBike;
      const duration = this.bikeDismountIsBail ? 0.28 : 0.48;
      const progress = Math.min(1, this.bikeDismountTimer / duration);
      const refPos = this.bikeDismountIsBail ? this.bikeDismountBailPos : bike.position;
      const refHeading = this.bikeDismountIsBail ? this.bikeDismountBailHeading : bike.heading;
      this.player.group.visible = true;
      this.player.setBikeMountPose(
        true,
        1 - progress,
        refPos,
        refHeading,
        bike.bodyType === 'sportbike' ? 'sportbike' : 'scrambler'
      );

      if (progress >= 1) {
        this.dismountingBike = null;
        this.player.setBikeMountPose(false);
        const standPos = this.player.position.clone();
        standPos.y = this.environment.getGroundHeight(standPos.x, standPos.z, 0);
        this.player.setPosition(standPos.x, standPos.y, standPos.z);
        if (this.cameraModePreference === 'fpp') {
          this.isFPP = true;
          this.player.setFirstPerson(true);
          this.orbitControls.enabled = false;
        } else {
          this.isFPP = false;
          this.player.setFirstPerson(false);
          this.orbitControls.enabled = true;
        }
      }
    } else if (this.enteringCar) {
      this.carEnterTimer += delta;
      const car = this.enteringCar;
      const progress = Math.min(1, this.carEnterTimer / 1.18);
      this.player.group.visible = true;
      this.player.setCarEnterPose(
        true,
        progress,
        car.position,
        car.heading,
        this.getFourWheelerStyle(car),
        car.exitOffset
      );
      if (this.onNearCar) this.onNearCar(null);

      if (progress >= 1) {
        this.enteringCar = null;
        this.player.setCarEnterPose(false);
        car.setOccupied(true, true);
        this.activeCar = car;
        this.lastCarHeading = car.heading;
        this.player.group.visible = false;
        if (this.cameraModePreference === 'fpp') {
          this.isFPP = true;
          this.orbitControls.enabled = false;
          this.fppYaw = Math.atan2(-Math.sin(car.heading), -Math.cos(car.heading));
          this.fppPitch = -0.04;
        } else {
          this.isFPP = false;
          this.orbitControls.enabled = true;
        }
      }
    } else if (this.exitingCar) {
      this.carExitTimer += delta;
      const car = this.exitingCar;
      const progress = Math.min(1, this.carExitTimer / 1.05);
      this.player.group.visible = true;
      this.player.setCarEnterPose(
        true,
        1 - progress,
        car.position,
        car.heading,
        this.getFourWheelerStyle(car),
        car.exitOffset
      );

      if (progress >= 1) {
        this.exitingCar = null;
        this.player.setCarEnterPose(false);
        const standPos = this.player.position.clone();
        standPos.y = this.environment.getGroundHeight(standPos.x, standPos.z, 0);
        this.player.setPosition(standPos.x, standPos.y, standPos.z);
        if (this.cameraModePreference === 'fpp') {
          this.isFPP = true;
          this.player.setFirstPerson(true);
          this.orbitControls.enabled = false;
        } else {
          this.isFPP = false;
          this.player.setFirstPerson(false);
          this.orbitControls.enabled = true;
        }
      }
    } else if (this.activeCar) {
      if (this.activeCar.isTwoWheeler() && this.activeCar.isFallen) {
        // Automatically eject rider when a motorcycle crashes/falls — must pick it up ([E]) to ride again
        const fallenBike = this.activeCar;
        const side = fallenBike.getFallSide() || -1;
        const rightX = Math.cos(fallenBike.heading);
        const rightZ = -Math.sin(fallenBike.heading);
        const ejectX = fallenBike.position.x + rightX * (-side) * 0.95;
        const ejectZ = fallenBike.position.z + rightZ * (-side) * 0.95;
        const ejectY = this.environment.getGroundHeight(ejectX, ejectZ, fallenBike.position.y);

        fallenBike.setOccupied(false, false);
        this.player.setMotorcycleRidePose(false);
        this.player.setPosition(ejectX, ejectY, ejectZ);
        this.player.group.visible = true;
        this.activeCar = null;
        this.isFPP = false;
        this.player.setFirstPerson(false);
        this.orbitControls.enabled = true;
        if (this.onDrivingUpdate) this.onDrivingUpdate(null, 0);
        if (this.onNearCar) this.onNearCar(this.findNearestCar());
      } else if (this.activeCar.isTwoWheeler()) {
        this.player.group.visible = !this.isFPP;
        this.player.setMotorcycleRidePose(
          true,
          this.activeCar.position,
          this.activeCar.heading,
          this.activeCar.suspPitch,
          this.activeCar.suspRoll,
          this.activeCar.steerAngle,
          this.activeCar.group,
          this.activeCar.bodyType === 'sportbike' ? 'sportbike' : 'scrambler'
        );
        if (this.onNearCar) this.onNearCar(null);
        if (this.onDrivingUpdate) this.onDrivingUpdate(this.activeCar, this.activeCar.getSpeedKmh());
      } else {
        this.player.position.copy(this.activeCar.position);
        if (this.onNearCar) this.onNearCar(null);
        if (this.onDrivingUpdate) this.onDrivingUpdate(this.activeCar, this.activeCar.getSpeedKmh());
      }
    } else {
      // Reuse pre-allocated collider buffer filled via O(1) 8 m SpatialHash (Phase P2)
      this.combinedPlayerColliders.length = 0;
      const onTowerRoof = this.player.position.y >= this.environment.harborTower.roofY - 3.5;
      if (!onTowerRoof) {
        this.environment.appendNearbyColliders(
          this.player.position.x,
          this.player.position.z,
          5.0,
          this.combinedPlayerColliders
        );
      }
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        const dx = c.position.x - this.player.position.x;
        const dz = c.position.z - this.player.position.z;
        if (dx * dx + dz * dz <= 32 * 32) {
          // Skip pushing player sideways off a car they're already standing/walking on top of!
          const topY = c.getWalkableTopHeight(this.player.position.x, this.player.position.z);
          if (topY !== null && this.player.position.y >= topY - 0.35) {
            continue;
          }
          this.combinedPlayerColliders.push(c.getCollider());
        }
      }
      this.walkingNPCs.appendColliders(this.combinedPlayerColliders);
      if (this.isRidingTrain) {
        const pose = this.environment.train.getRidePose();
        const coachFloorY = pose.position.y - 0.54;
        this.player.updateMovingSeatAnchor(pose.position, pose.heading, coachFloorY);
        this.player.updateHousePose(delta);
        if (this.onNearCar) this.onNearCar(null);
        this.onNearTrain?.(null, true, pose);
      } else if (this.activeHouseSeat) {
        this.player.updateHousePose(delta);
        if (this.onNearCar) this.onNearCar(null);
        this.onNearTrain?.(null, false, null);
      } else {
        this.player.update(delta, this.camera, this.combinedPlayerColliders, true, this.groundHeightFn, cars);
        if (this.player.position.y >= this.environment.harborTower.roofY - 3.5) {
          this.environment.harborTower.clampPlayerToRoof(this.player.position);
          this.player.group.position.x = this.player.position.x;
          this.player.group.position.z = this.player.position.z;
        }
        if (this.environment.train.pushOutPlayer(this.player.position)) {
          this.player.group.position.x = this.player.position.x;
          this.player.group.position.z = this.player.position.z;
        }
        if (this.onNearCar) this.onNearCar(this.findNearestCar());
        if (this.onNearTowerElevator) {
          const ht = this.environment.harborTower;
          const elevDir = !this.activeHouseSeat && ht.isNearLobbyDoor(this.player.position)
            ? 'to_roof'
            : (!this.activeHouseSeat && ht.isNearRoofDoor(this.player.position) ? 'to_lobby' : null);
          this.onNearTowerElevator(elevDir);
        }
        if (this.onNearHelicopter) {
          const h = this.environment.helicopter;
          const distH = h && !this.activeHouseSeat
            ? Math.hypot(this.player.position.x - h.position.x, this.player.position.z - h.position.z)
            : 999;
          const nearH = Boolean(h && distH < 5.8 && Math.abs(this.player.position.y - h.position.y) < 3.5);
          this.onNearHelicopter(nearH, nearH ? h.name : '');
        }
        if (this.onNearTrain) {
          const info = this.environment.train.getBoardingInfo(this.player.position);
          this.onNearTrain(info, false, null);
        }
      }
      if (this.onNearHouseAction) {
        const houseTarget = this.activeHouseSeat
          ? null
          : this.findNearestSeatOrDoor(this.player.position);
        this.onNearHouseAction(houseTarget, this.activeHouseSeat);
      }
      if (this.onNearDealershipDesk) {
        const ddx = this.player.position.x - (-5.0);
        const ddz = this.player.position.z - (-57.3);
        const nearDesk = !this.activeHouseSeat && (ddx * ddx + ddz * ddz <= 22 * 22) &&
          Boolean(this.environment.town?.dealership?.isNearReceptionDesk(this.player.position));
        this.onNearDealershipDesk(nearDesk);
      }
      if (this.onNearVendingMachine) {
        const cafe = this.environment.town?.cafe;
        const nearVend = Boolean(
          cafe &&
          !this.activeHouseSeat &&
          !this.player.isDrinking &&
          !cafe.isVendingBusy() &&
          cafe.isNearVendingMachine(this.player.position)
        );
        this.onNearVendingMachine(nearVend);
      }
    }

    if (this.activeCar && this.onNearHouseAction) {
      this.onNearHouseAction(null, null);
    }
    if (this.activeCar && this.onNearDealershipDesk) {
      this.onNearDealershipDesk(false);
    }
    if (this.activeCar && this.onNearVendingMachine) {
      this.onNearVendingMachine(false);
    }
    if (this.activeCar && this.onNearTrain) {
      this.onNearTrain(null, false, null);
    }
    if (this.activeCar && this.onNearTowerElevator) {
      this.onNearTowerElevator(null);
    }
    if (this.activeCar && this.onNearHelicopter) {
      this.onNearHelicopter(false, '');
    }

    // 3. Dynamic Adaptive Camera & Spatial Chunk/Interior Streaming
    this.updateDynamicCamera(delta);
    this.updateCameraFrustum();
    this.occlusionCuller.beginFrame(this.camera.position);
    const focusPos = this.activeHelicopter
      ? this.activeHelicopter.position
      : (this.activeCar ? this.activeCar.position : this.player.position);
    this.environment.update(now * 0.001, delta, focusPos, this._frustum);
    this.volumetricLighting.update(now * 0.001, focusPos, this.camera.position);
    this.lightPool?.update(delta, focusPos);
    const ns = this.environment.npcScheduler.getStats();
    this.cellDebugOverlay?.update(
      now,
      this.environment.cellManager,
      this.renderer,
      this.environment.colliderHash.getStats(),
      {
        live: this.walkingNPCs.activeAgentCount,
        total: this.walkingNPCs.npcs.length,
        records: ns.totalRecords,
        maxAgents: ns.maxLiveAgents
      }
    );
    this.runQualityGovernor(delta);

    // Distance + frustum + conservative occlusion culling for vehicle visibility & shadows
    // Cap dynamic car shadow-casters to closest 4 visible cars within 20m to avoid shadow-pass spikes
    let carShadowCount = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c === this.activeCar) {
        c.group.visible = true;
        c.setShadowsEnabled(true);
        carShadowCount++;
        continue;
      }
      const dx = c.position.x - focusPos.x;
      const dz = c.position.z - focusPos.z;
      const dSq = dx * dx + dz * dz;
      const occluded = !c.isDisplayLocked && dSq > 10 * 10 &&
        this.occlusionCuller.isEntityOccluded(c.position, Math.max(c.halfWidth, c.halfLength), 1.9);
      if (!c.isDisplayLocked) {
        c.group.visible = dSq <= 95 * 95 && !occluded;
      }
      if (occluded || carShadowCount >= 4 || dSq > 20 * 20) {
        c.setShadowsEnabled(false);
      } else {
        this._cullSphere.set(c.position, 4.2);
        const vis = dSq <= 10 * 10 || this._frustum.intersectsSphere(this._cullSphere);
        c.setShadowsEnabled(vis);
        if (vis) carShadowCount++;
      }
    }

    const bakeryActive = this.environment.interiorGroup.visible;

    // Detect building doorway threshold transitions for smooth interior loading overlay
    const inBakeryDoor =
      focusPos.x > -4.9 && focusPos.x < 4.9 &&
      focusPos.z > 1.0 && focusPos.z < 9.0 &&
      focusPos.y < 2.2;
    const gb = this.environment.town?.garage?.bounds;
    const inGarageDoor = Boolean(
      gb &&
      focusPos.x > gb.minX + 0.1 && focusPos.x < gb.maxX - 0.1 &&
      focusPos.z > gb.minZ + 0.1 && focusPos.z < gb.maxZ &&
      focusPos.y < 2.5
    );
    const hb = this.environment.town?.house?.bounds;
    const inHouseDoor = Boolean(
      hb && (
        (focusPos.x > hb.minX + 0.1 && focusPos.x < hb.maxX - 0.1 &&
          focusPos.z > hb.minZ + 0.1 && focusPos.z < hb.maxZ - 0.05 &&
          focusPos.y < 5.7) ||
        (focusPos.x > hb.garageMinX + 0.1 && focusPos.x < hb.garageMaxX - 0.05 &&
          focusPos.z > hb.garageMinZ + 0.1 && focusPos.z < hb.garageMaxZ - 0.05 &&
          focusPos.y < 3.0)
      )
    );
    const db = this.environment.town?.dealership?.bounds;
    const inDealershipDoor = Boolean(
      db &&
      focusPos.x > db.minX + 0.1 && focusPos.x < db.maxX - 0.1 &&
      focusPos.z > db.minZ + 0.1 && focusPos.z < db.maxZ &&
      focusPos.y < 3.5
    );
    const nextZone: 'bakery' | 'garage' | 'house' | 'dealership' | null = inBakeryDoor
      ? 'bakery'
      : (inGarageDoor ? 'garage' : (inHouseDoor ? 'house' : (inDealershipDoor ? 'dealership' : null)));
    this.player.setInvestigationToolsActive(!this.activeCar && nextZone === 'bakery');
    if (nextZone !== this.currentBuildingZone) {
      const zoneLabel = (z: 'bakery' | 'garage' | 'house' | 'dealership') =>
        z === 'bakery'
          ? 'Le Croissant Doré Bakery'
          : (z === 'garage'
            ? 'Apex Auto Garage'
            : (z === 'dealership' ? 'Auto Gallery Dealership' : 'Hawthorne Residence'));
      if (nextZone !== null && this.onBuildingTransition) {
        this.onBuildingTransition(zoneLabel(nextZone), true);
      } else if (this.currentBuildingZone !== null && this.onBuildingTransition) {
        this.onBuildingTransition(zoneLabel(this.currentBuildingZone), false);
      }
      this.currentBuildingZone = nextZone;
    }

    // Keep directional shadow frustum centered near active player/car (texel-snapped to prevent shimmer)
    const texel = 56 / 1024;
    const sx = Math.round(focusPos.x / texel) * texel;
    const sz = Math.round(focusPos.z / texel) * texel;
    this.sunLight.target.position.set(sx, focusPos.y, sz);
    this.sunLight.position.set(sx + this.sunOffset.x, focusPos.y + this.sunOffset.y, sz + this.sunOffset.z);
    this.sunLight.target.updateMatrixWorld();

    // 4. Update Clue Markers & Proximity Detection (only when near bakery & on foot)
    const nearbyClue = (!this.activeCar && bakeryActive)
      ? this.clueMarkers.update(now * 0.001, this.player.position)
      : null;
    if (this.onNearClue) {
      this.onNearClue(nearbyClue);
    }

    // 5. Update NPC Claimant Proximity (only near bakery) & Walking City Pedestrians (only in town)
    const isNearNPC = (!this.activeCar && bakeryActive)
      ? this.claimantNPC.update(now * 0.001, this.player.position)
      : false;
    if (this.onNearNPC) {
      this.onNearNPC(isNearNPC, this.claimantNPC.name);
    }
    if (focusPos.x < 95) {
      this.walkingNPCs.update(
        delta,
        this.groundHeightFn,
        this.activeCar ? undefined : this.player.position,
        cars,
        this.environment.colliders,
        this.camera.position,
        this.colliderQueryFn,
        this._frustum,
        this.occlusionCuller
      );
    }
    this.pistolSystem.update(delta, this.onPistolReloaded ?? undefined);

    // 6. Update Decorative Rapier Physics only when near town/bakery core
    if (focusPos.x < 38 && focusPos.z > -20 && focusPos.z < 30) {
      this.physics.update(delta, this.player.position);
    }

    // 6b. Drift atmospheric dust motes gently (only when Bakery interior is streamed in)
    if (this.dustPoints) {
      this.dustPoints.visible = bakeryActive;
      if (bakeryActive) {
        this.dustPoints.rotation.y = now * 0.00004;
        this.dustPoints.position.y = Math.sin(now * 0.001) * 0.08;
      }
    }

    // 6c. Notify Camera Viewfinder aim target ONLY when viewfinder is open (avoids 60Hz raycasts)
    if (this.onCameraAimUpdate && this.isCameraViewfinderActive()) {
      this.onCameraAimUpdate(this.findClueInViewfinder());
    }

    // 6d. Update remote 2-player partner avatar & emit throttled local state
    const frameDist = Math.hypot(
      this.player.position.x - this.lastLocalPlayerPos.x,
      this.player.position.z - this.lastLocalPlayerPos.z
    );
    this.lastLocalSpeed = delta > 0.0001 ? frameDist / delta : 0;
    this.lastLocalPlayerPos.copy(this.player.position);
    this.remotePlayer.update(delta, this.isRemotePlayerConnected);
    if (this.isRemotePlayerConnected && this.onNetStateTick) {
      this.onNetStateTick(this.getLocalPlayerNetState(), this.getActiveVehicleNetState());
    }

    // 7. Render
    this.renderFrame(now * 0.001);
  }

  /**
   * Boards or exits the Silverpine Express commuter train using [E] when stopped at a station.
   */
  public toggleTrainBoarding(): { kind: 'boarded' | 'exited' | 'moving'; stationName: string; nextStationName?: string } | null {
    if (this.activeCar || this.activeHouseSeat) return null;
    const train = this.environment.train;
    if (this.isRidingTrain) {
      const exited = train.tryExit();
      if (!exited) {
        const pose = train.getRidePose();
        return { kind: 'moving', stationName: pose.nextStationName };
      }
      this.isRidingTrain = false;
      this.player.exitHousePose(exited.position);
      this.player.isGrounded = true;
      this.player.verticalVelocity = 0;
      this.onNearTrain?.(null, false, null);
      return { kind: 'exited', stationName: exited.stationName };
    }

    const info = train.getBoardingInfo(this.player.position);
    if (!info) return null;
    const pose = train.board();
    if (!pose) return null;
    this.isRidingTrain = true;
    this.lastTrainHeading = pose.heading;
    this.fppYaw = pose.heading;
    const coachFloorY = pose.position.y - 0.54;
    this.player.enterHousePose('sit', pose.position, pose.heading, coachFloorY, 0.44);
    // Ease TPP camera out slightly so the whole 3-car sculpted train frames gloriously around curves
    if (!this.isFPP) {
      this._camOffset.set(-Math.sin(pose.heading) * 14.5, 6.2, -Math.cos(pose.heading) * 14.5);
      this.orbitControls.target.copy(pose.position).add(new THREE.Vector3(0, 0.8, 0));
      this.camera.position.copy(this.orbitControls.target).add(this._camOffset);
    }
    this.onNearTrain?.(null, true, pose);
    return { kind: 'boarded', stationName: info.stationName, nextStationName: info.nextStationName };
  }

  /**
   * Dispenses a chilled soda from the Corner Bite vending machine and plays the character drink animation.
   */
  public triggerVendingMachine(onDrinkFinished?: (flavorName: string) => void): { name: string; color: number } | null {
    if (this.activeCar || this.activeHouseSeat || this.player.isDrinking) return null;
    const cafe = this.environment.town?.cafe;
    if (!cafe || !cafe.isNearVendingMachine(this.player.position)) return null;
    const flavor = cafe.dispenseDrink();
    if (!flavor) return null;

    if (this.vendingDrinkTimeout !== null) {
      window.clearTimeout(this.vendingDrinkTimeout);
    }
    // Wait briefly for the can to tumble through the push-flap chute, then raise & drink it!
    this.vendingDrinkTimeout = window.setTimeout(() => {
      this.vendingDrinkTimeout = null;
      if (!this.activeCar && !this.activeHouseSeat) {
        this.player.startDrinkCan(flavor.color, () => onDrinkFinished?.(flavor.name));
      }
    }, 520);
    return flavor;
  }

  /**
   * Takes the Harbor Tower elevator between the ground lobby and the rooftop helipad deck.
   */
  public useTowerElevator(): 'to_roof' | 'to_lobby' | null {
    if (this.activeCar || this.activeHelicopter || this.activeHouseSeat || this.isRidingTrain) return null;
    const ht = this.environment.harborTower;
    if (ht.isNearLobbyDoor(this.player.position)) {
      const rp = ht.roofDoorPos;
      this.player.setPosition(rp.x - 1.2, ht.roofY, rp.z);
      this.player.group.rotation.y = -Math.PI * 0.5;
      this.player.isGrounded = true;
      this.player.verticalVelocity = 0;
      if (!this.isFPP) {
        this.orbitControls.target.set(rp.x - 3.5, ht.roofY + 1.4, rp.z);
        this.camera.position.set(rp.x + 5.5, ht.roofY + 5.2, rp.z + 9.5);
      }
      return 'to_roof';
    }
    if (ht.isNearRoofDoor(this.player.position)) {
      const lp = ht.lobbyDoorPos;
      this.player.setPosition(lp.x, 0.14, lp.z + 1.4);
      this.player.group.rotation.y = 0;
      this.player.isGrounded = true;
      this.player.verticalVelocity = 0;
      if (!this.isFPP) {
        this.orbitControls.target.set(lp.x, 1.3, lp.z + 1.4);
        this.camera.position.set(lp.x, 4.4, lp.z + 9.0);
      }
      return 'to_lobby';
    }
    return null;
  }

  /**
   * Boards or exits the Harbor Executive Bell-206 helicopter using [F].
   */
  public toggleEnterExitHelicopter(): { action: 'entered' | 'exited' | 'airborne' | 'none'; name: string } {
    const h = this.environment.helicopter;
    if (!h) return { action: 'none', name: '' };
    if (this.activeHelicopter) {
      if (!h.canExitSafely()) {
        return { action: 'airborne', name: h.name };
      }
      const exitPos = h.getExitPosition();
      const gy = this.environment.getGroundHeight(exitPos.x, exitPos.z, h.position.y);
      exitPos.y = gy;
      h.setOccupied(false);
      this.activeHelicopter = null;
      this.player.setPosition(exitPos.x, exitPos.y, exitPos.z);
      this.player.group.visible = true;
      this.player.isGrounded = true;
      this.player.verticalVelocity = 0;
      this.orbitControls.enabled = !this.isFPP;
      this.player.setFirstPerson(this.isFPP);
      if (!this.isFPP) {
        this.orbitControls.target.set(exitPos.x, exitPos.y + 1.2, exitPos.z);
        this.camera.position.set(exitPos.x + 6.5, exitPos.y + 3.8, exitPos.z + 7.5);
      }
      return { action: 'exited', name: h.name };
    }
    if (this.activeCar || this.activeHouseSeat || this.isRidingTrain) {
      return { action: 'none', name: '' };
    }
    const dist = Math.hypot(this.player.position.x - h.position.x, this.player.position.z - h.position.z);
    if (dist < 5.8 && Math.abs(this.player.position.y - h.position.y) < 3.5) {
      h.setOccupied(true);
      this.activeHelicopter = h;
      this.player.setPistolEquipped(false);
      this.player.group.visible = false;
      this.isFPP = false;
      this.player.setFirstPerson(false);
      this.orbitControls.enabled = false;
      return { action: 'entered', name: h.name };
    }
    return { action: 'none', name: '' };
  }

  private findNearestSeatOrDoor(pos: THREE.Vector3): HouseInteractTarget | null {
    const hx = pos.x - (-11.3);
    const hz = pos.z - (-17.8);
    if (hx * hx + hz * hz <= 18 * 18) {
      const h = this.environment.town?.house?.findNearestInteractable(pos) ?? null;
      if (h) return h;
    }
    const cx = pos.x - (-21.8);
    const cz = pos.z - (-17.2);
    if (cx * cx + cz * cz <= 14 * 14) {
      const c = this.environment.town?.cafe?.findNearestInteractable(pos) ?? null;
      if (c) return c;
    }
    return null;
  }

  /**
   * Executes the nearest Hawthorne Residence or Corner Bite Cafe door toggle, sit, sleep, or stand/wake action via [E].
   */
  public triggerHouseInteraction(): { kind: 'door' | 'sit' | 'sleep' | 'stand' | 'wake'; label: string; isOpen?: boolean } | null {
    if (this.activeCar) return null;

    if (this.activeHouseSeat) {
      const prev = this.activeHouseSeat;
      this.activeHouseSeat = null;
      this.player.exitHousePose(prev.exitPos);
      if (this.onNearHouseAction) {
        this.onNearHouseAction(
          this.findNearestSeatOrDoor(this.player.position),
          null
        );
      }
      return { kind: prev.kind === 'sleep' ? 'wake' : 'stand', label: prev.label };
    }

    const house = this.environment.town?.house;
    const target = this.findNearestSeatOrDoor(this.player.position);
    if (!target) return null;

    if (target.type === 'door') {
      if (!house) return null;
      const res = house.toggleDoor(target.id);
      if (!res) return null;
      if (this.onNearHouseAction) {
        this.onNearHouseAction({ ...target, isOpen: res.isOpen }, null);
      }
      return { kind: 'door', label: res.label, isOpen: res.isOpen };
    }

    this.activeHouseSeat = target.seat;
    this.player.enterHousePose(
      target.seat.kind,
      target.seat.pos,
      target.seat.yaw,
      target.seat.floorY,
      target.seat.seatHeight
    );
    if (this.isFPP) {
      this.fppYaw = target.seat.yaw + Math.PI;
      this.fppPitch = target.seat.kind === 'sleep' ? 0.55 : -0.05;
    }
    if (this.onNearHouseAction) {
      this.onNearHouseAction(null, target.seat);
    }
    return { kind: target.type, label: target.label };
  }

  /**
   * Purchases a vehicle from the Auto Gallery reception desk, spawns it unlocked on South Bay Drive,
   * and places the player immediately inside driving it!
   */
  public buyAndSpawnDealershipCar(spec: DealershipVehicleSpec): DrivableCar | null {
    const dealer = this.environment.town?.dealership;
    if (!dealer) return null;

    if (this.activeHouseSeat) {
      this.activeHouseSeat = null;
      this.player.exitHousePose();
    }
    this.enteringCar = null;
    this.exitingCar = null;
    this.mountingBike = null;
    this.dismountingBike = null;

    const car = dealer.spawnPurchasedVehicle(spec);
    this.environment.town.cars.push(car);
    this.purchasedCarRecords.push({ carId: car.id, specId: spec.id });

    const isMoto = car.isTwoWheeler();
    car.setOccupied(true, !isMoto);
    this.activeCar = car;
    this.lastCarHeading = car.heading;
    this.player.position.copy(car.position);
    this.player.setPistolEquipped(false);

    if (this.cameraModePreference === 'fpp') {
      this.isFPP = true;
      this.fppYaw = car.heading + Math.PI;
      this.fppPitch = -0.04;
      this.player.setFirstPerson(true);
      this.player.group.visible = false;
      this.orbitControls.enabled = false;
    } else {
      this.isFPP = false;
      this.player.setFirstPerson(false);
      this.player.group.visible = isMoto;
      this.orbitControls.enabled = true;
      // Place chase camera cleanly behind the newly spawned vehicle facing East down South Bay Drive
      this.orbitControls.target.set(car.position.x, car.position.y + 1.35, car.position.z);
      this.camera.position.set(car.position.x - 8.2, car.position.y + 3.4, car.position.z);
      this.camera.lookAt(this.orbitControls.target);
    }

    if (this.onNearCar) this.onNearCar(null);
    if (this.onNearDealershipDesk) this.onNearDealershipDesk(false);
    if (this.onDrivingUpdate) this.onDrivingUpdate(car, 0);
    return car;
  }

  public isHouseSleeping(): boolean {
    return this.activeHouseSeat?.kind === 'sleep';
  }

  private bindFPPEvents() {
    this.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      this.isPointerLocked = document.pointerLockElement === this.renderer.domElement;
      this.orbitControls.enabled = !this.isFPP && !this.isPointerLocked && !this.isMenuCameraActive;
    });

    this.renderer.domElement.addEventListener('pointerdown', (e: PointerEvent) => {
      if (this.isFPP && !this.isPointerLocked) {
        this.isDraggingFPP = true;
        this.lastPointerPos = { x: e.clientX, y: e.clientY };
      }
    });

    window.addEventListener('pointermove', (e: PointerEvent) => {
      if (this.isMenuCameraActive) return;

      if (this.isPointerLocked) {
        if (!this.canLockPointer()) {
          this.releasePointerLock();
          return;
        }
        const dx = e.movementX || 0;
        const dy = e.movementY || 0;
        const sens = 0.0024;
        if (this.isFPP) {
          this.fppYaw -= dx * sens;
          this.fppPitch = Math.max(-1.25, Math.min(1.42, this.fppPitch - dy * sens));
        } else {
          this._camOffset.copy(this.camera.position).sub(this.orbitControls.target);
          this._spherical.setFromVector3(this._camOffset);
          this._spherical.theta -= dx * sens;
          const phiDelta = -dy * 0.0022;
          const nextPhi = this._spherical.phi + phiDelta;
          const phiMin = 0.16;
          const phiMax = Math.PI * 0.78;
          if (this.isAimingPistol && phiDelta > 0 && (nextPhi > phiMax || this.aimSkyPitchOffset > 0.001)) {
            this._spherical.phi = Math.min(phiMax, nextPhi);
            this.aimSkyPitchOffset = Math.min(0.95, Math.max(0, this.aimSkyPitchOffset + phiDelta * 1.15));
          } else if (phiDelta < 0 && this.aimSkyPitchOffset > 0.001) {
            const drain = Math.min(this.aimSkyPitchOffset, -phiDelta * 1.15);
            this.aimSkyPitchOffset -= drain;
            const rem = phiDelta + drain / 1.15;
            this._spherical.phi = Math.max(phiMin, Math.min(phiMax, this._spherical.phi + rem));
          } else {
            this._spherical.phi = Math.max(phiMin, Math.min(phiMax, nextPhi));
          }
          this._camOffset.setFromSpherical(this._spherical);
          this.camera.position.copy(this.orbitControls.target).add(this._camOffset);
          this.camera.lookAt(this.orbitControls.target);
        }
        return;
      }

      if (this.isFPP && this.isDraggingFPP) {
        const dx = e.clientX - this.lastPointerPos.x;
        const dy = e.clientY - this.lastPointerPos.y;
        this.lastPointerPos = { x: e.clientX, y: e.clientY };

        const sensitivity = 0.0035;
        this.fppYaw -= dx * sensitivity;
        this.fppPitch = Math.max(-1.25, Math.min(1.42, this.fppPitch - dy * sensitivity));
      }
    });

    this.renderer.domElement.addEventListener('wheel', (e: WheelEvent) => {
      if (this.isPointerLocked && !this.isFPP && !this.isMenuCameraActive) {
        this._camOffset.copy(this.camera.position).sub(this.orbitControls.target);
        this._spherical.setFromVector3(this._camOffset);
        this._spherical.radius = Math.max(2.6, Math.min(32, this._spherical.radius + e.deltaY * 0.004));
        this._camOffset.setFromSpherical(this._spherical);
        this.camera.position.copy(this.orbitControls.target).add(this._camOffset);
        this.camera.lookAt(this.orbitControls.target);
      }
    }, { passive: true });

    window.addEventListener('pointerup', () => {
      this.isDraggingFPP = false;
    });

    window.addEventListener('pointercancel', () => {
      this.isDraggingFPP = false;
    });

    window.addEventListener('blur', () => {
      this.isDraggingFPP = false;
    });

    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (this.isFPP) {
        if (e.code === 'ArrowLeft') this.fppYaw += 0.08;
        if (e.code === 'ArrowRight') this.fppYaw -= 0.08;
        if (e.code === 'ArrowUp') this.fppPitch = Math.min(1.42, this.fppPitch + 0.06);
        if (e.code === 'ArrowDown') this.fppPitch = Math.max(-1.25, this.fppPitch - 0.06);
      }
    });
  }

  /**
   * Updates GTA-style persistent free-orbit TPP camera or world-wide FPP camera
   * both on foot and inside vehicles. Never snaps back after user mouse-drag.
   */
  private updateDynamicCamera(delta: number) {
    // Smooth trailing GTA-style chase camera while piloting the helicopter
    if (this.activeHelicopter) {
      const { camPos, target } = this.activeHelicopter.getChaseCameraPose();
      const k = 1 - Math.exp(-5.8 * Math.min(delta, 0.05));
      this.camera.position.lerp(camPos, k);
      this.orbitControls.target.lerp(target, k * 1.25);
      this.camera.lookAt(this.orbitControls.target);
      return;
    }

    const isInsideRoom =
      !this.activeCar &&
      this.player.position.z > 0.8 &&
      Math.abs(this.player.position.x) < 5.0 &&
      this.player.position.y < 2.0;

    // In TPP inside the bakery or modern glass garage, auto-enable wall/roof cutaway so interior stays visible
    this.environment.setCutaway(isInsideRoom && this.cameraModePreference === 'tpp');
    const gb = this.environment.town?.garage?.bounds;
    const isInsideGarage =
      Boolean(gb) &&
      !this.activeCar &&
      this.player.position.x > gb!.minX &&
      this.player.position.x < gb!.maxX &&
      this.player.position.z > gb!.minZ &&
      this.player.position.z < gb!.maxZ &&
      this.player.position.y < 2.5;
    this.environment.town?.garage?.setCutaway(isInsideGarage && this.cameraModePreference === 'tpp');

    const hb = this.environment.town?.house?.bounds;
    const isInsideMainHouse =
      Boolean(hb) &&
      !this.activeCar &&
      this.player.position.x > hb!.minX &&
      this.player.position.x < hb!.maxX &&
      this.player.position.z > hb!.minZ &&
      this.player.position.z < hb!.maxZ &&
      this.player.position.y < 5.7;
    const isInsideHouseGarage =
      Boolean(hb) &&
      !this.activeCar &&
      this.player.position.x > hb!.garageMinX &&
      this.player.position.x < hb!.garageMaxX &&
      this.player.position.z > hb!.garageMinZ &&
      this.player.position.z < hb!.garageMaxZ &&
      this.player.position.y < 3.0;
    if (isInsideMainHouse && this.cameraModePreference === 'tpp') {
      this.environment.town?.house?.setCutaway(this.player.position.y >= 2.25 ? 'floor2' : 'floor1');
    } else if (isInsideHouseGarage && this.cameraModePreference === 'tpp') {
      this.environment.town?.house?.setCutaway('garage');
    } else {
      this.environment.town?.house?.setCutaway('none');
    }

    const db = this.environment.town?.dealership?.bounds;
    const isInsideDealership =
      Boolean(db) &&
      !this.activeCar &&
      this.player.position.x > db!.minX &&
      this.player.position.x < db!.maxX &&
      this.player.position.z > db!.minZ &&
      this.player.position.z < db!.maxZ &&
      this.player.position.y < 3.5;
    this.environment.town?.dealership?.setCutaway(isInsideDealership && this.cameraModePreference === 'tpp');

    // Smoothly blend GTA ADS camera zoom & recoil crosshair spread
    if (this.isAimingPistol && (!this.player.isPistolEquipped || this.activeCar || this.isMenuCameraActive || !this.canLockPointer())) {
      this.setAimingPistol(false);
    }
    const aimBlendRate = this.isAimingPistol ? 12.0 : 8.5;
    this.aimCamBlend += ((this.isAimingPistol ? 1 : 0) - this.aimCamBlend) * Math.min(1.0, aimBlendRate * delta);
    if (!this.isAimingPistol && this.aimCamBlend < 0.005) {
      this.aimCamBlend = 0;
      this.preAimOrbitDist = null;
    }
    this.crosshairSpread = Math.max(0, this.crosshairSpread - delta * 22.0);
    if (this.isAimingPistol) this.emitAimState();

    const driveFovBoost = this.activeCar
      ? Math.min(7.5, (Math.abs(this.activeCar.speed) / Math.max(1, this.activeCar.maxForwardSpeed)) * 4.5 + this.activeCar.driftIntensity * 3.0)
      : 0;
    const targetFov = this.baseFov + driveFovBoost - (this.isFPP ? 10 : 12) * this.aimCamBlend;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.isFPP) {
      // --- FIRST-PERSON PERSPECTIVE (FPP) ANYWHERE IN THE WORLD ---
      if (this.activeCar) {
        const car = this.activeCar;
        let dHeading = car.heading - this.lastCarHeading;
        while (dHeading > Math.PI) dHeading -= Math.PI * 2;
        while (dHeading < -Math.PI) dHeading += Math.PI * 2;
        this.fppYaw += dHeading;
        this.lastCarHeading = car.heading;

        // Driver-seat / Rider-helmet eye position in local vehicle coordinates
        const isMoto = car.isTwoWheeler();
        const headX = isMoto ? 0 : (car.bodyType === 'hatchback' ? 0.27 : 0.32);
        const headY = car.bodyType === 'sportbike' ? 1.28 : (isMoto ? 1.38 : (car.bodyType === 'nsx' ? 0.96 : (car.bodyType === 'endeavour' ? 1.56 : (car.bodyType === 'suv' ? 1.46 : 1.18))));
        const headZ = car.bodyType === 'sportbike' ? -0.06 : (isMoto ? -0.14 : 0.08);
        const c = Math.cos(car.heading);
        const s = Math.sin(car.heading);
        this.camera.position.set(
          car.position.x + headX * c + headZ * s,
          car.position.y + headY,
          car.position.z - headX * s + headZ * c
        );
      } else if (this.isRidingTrain) {
        const pose = this.environment.train.getRidePose();
        let dH = pose.heading - this.lastTrainHeading;
        while (dH > Math.PI) dH -= Math.PI * 2;
        while (dH < -Math.PI) dH += Math.PI * 2;
        this.fppYaw += dH;
        this.lastTrainHeading = pose.heading;
        // Window-seat eye height inside the illuminated lounge coach
        this.camera.position.set(
          pose.position.x,
          pose.position.y + 0.58,
          pose.position.z
        );
      } else if (this.activeHouseSeat) {
        const s = this.activeHouseSeat;
        const eyeY = s.kind === 'sleep' ? s.seatHeight + 0.24 : s.seatHeight + 0.62;
        this.camera.position.set(
          this.player.position.x,
          s.floorY + eyeY,
          this.player.position.z
        );
      } else {
        const eyeHeight = 1.44;
        this.camera.position.set(
          this.player.position.x,
          this.player.position.y + eyeHeight,
          this.player.position.z
        );
      }

      this._fppEuler.set(this.fppPitch, this.fppYaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(this._fppEuler);
      return;
    }

    // --- GTA-STYLE THIRD-PERSON FREE-ORBIT CAMERA (TPP) ---
    if (this.isRidingTrain) {
      const pose = this.environment.train.getRidePose();
      this._camTargetGoal.copy(pose.position).add(new THREE.Vector3(0, 0.75, 0));
      this._camPrevTarget.copy(this.orbitControls.target);
      this.orbitControls.target.x = this._camTargetGoal.x;
      this.orbitControls.target.z = this._camTargetGoal.z;
      this.orbitControls.target.y += (this._camTargetGoal.y - this.orbitControls.target.y) * Math.min(1.0, 10.0 * delta);
      this._camDeltaTarget.copy(this.orbitControls.target).sub(this._camPrevTarget);
      this.camera.position.add(this._camDeltaTarget);

      let dH = pose.heading - this.lastTrainHeading;
      while (dH > Math.PI) dH -= Math.PI * 2;
      while (dH < -Math.PI) dH += Math.PI * 2;
      if (Math.abs(dH) > 1e-5) {
        this._camOffset.copy(this.camera.position).sub(this.orbitControls.target);
        this._camOffset.applyAxisAngle(this.upAxis, dH);
        this.camera.position.copy(this.orbitControls.target).add(this._camOffset);
      }
      this.lastTrainHeading = pose.heading;
      this.orbitControls.update();
      return;
    }

    if (this.activeCar) {
      const car = this.activeCar;
      const carDist = this.camera.position.distanceTo(this.orbitControls.target);
      const carTargetYOffset = Math.min(2.4, Math.max(1.38, 1.15 + carDist * 0.045));
      this._camTargetGoal.set(car.position.x, car.position.y + carTargetYOffset, car.position.z);
      this._camPrevTarget.copy(this.orbitControls.target);
      // Rigidly lock the chase-camera target to the car (no lerp) so the camera never trails behind
      // at speed (a 14/s lerp lagged ~1.8 m at 90 km/h and felt like dragging). Only the vertical
      // offset is eased, to keep suspension bounce smooth.
      this.orbitControls.target.x = this._camTargetGoal.x;
      this.orbitControls.target.z = this._camTargetGoal.z;
      this.orbitControls.target.y += (this._camTargetGoal.y - this.orbitControls.target.y) * Math.min(1.0, 10.0 * delta);
      this._camDeltaTarget.copy(this.orbitControls.target).sub(this._camPrevTarget);
      this.camera.position.add(this._camDeltaTarget);

      // Preserve user's chosen relative orbit angle as the car steers around corners
      let dHeading = car.heading - this.lastCarHeading;
      while (dHeading > Math.PI) dHeading -= Math.PI * 2;
      while (dHeading < -Math.PI) dHeading += Math.PI * 2;
      if (Math.abs(dHeading) > 1e-5) {
        this._camOffset.copy(this.camera.position).sub(this.orbitControls.target);
        this._camOffset.applyAxisAngle(this.upAxis, dHeading);
        this.camera.position.copy(this.orbitControls.target).add(this._camOffset);
      }
      this.lastCarHeading = car.heading;
      if (this.isPointerLocked) {
        this.camera.lookAt(this.orbitControls.target);
      } else {
        this.orbitControls.update();
      }
      return;
    }

    // On foot: keep the orbit target slightly above the detective's head scaled by zoom distance
    // so the character consistently sits in the lower-center third of the screen (GTA-style framing),
    // and smoothly shift into an over-the-right-shoulder ADS view when holding Right-Click.
    const camDist = this.camera.position.distanceTo(this.orbitControls.target);
    const footTargetYOffset = Math.min(2.55, Math.max(1.62, 1.42 + camDist * 0.085));
    const skyLift = this.aimCamBlend * Math.tan(Math.min(0.85, this.aimSkyPitchOffset)) * Math.max(2.6, camDist);

    // Compute camera-right axis for over-the-right-shoulder ADS framing
    this.camera.getWorldDirection(this._lookDir);
    this._lookDir.y = 0;
    if (this._lookDir.lengthSq() < 1e-4) this._lookDir.set(0, 0, 1);
    else this._lookDir.normalize();
    this._camRight.crossVectors(this._lookDir, this.upAxis).normalize();

    const shoulderShift = 0.56 * this.aimCamBlend;
    this._camTargetGoal.set(
      this.player.position.x + this._camRight.x * shoulderShift,
      this.player.position.y + footTargetYOffset + skyLift,
      this.player.position.z + this._camRight.z * shoulderShift
    );
    this._camPrevTarget.copy(this.orbitControls.target);
    // Rigidly lock horizontal chase-camera target to the player (matches car chase camera) so uneven
    // frame deltas never cause character micro-jitter when viewed from behind while running.
    // Smooth only Y for jumps/curbs and subtle shoulder shift transitions.
    this.orbitControls.target.x = this._camTargetGoal.x;
    this.orbitControls.target.z = this._camTargetGoal.z;
    this.orbitControls.target.y += (this._camTargetGoal.y - this.orbitControls.target.y) * Math.min(1.0, 10.0 * delta);
    this._camDeltaTarget.copy(this.orbitControls.target).sub(this._camPrevTarget);
    this.camera.position.add(this._camDeltaTarget);

    // Smoothly tighten follow distance while aiming over-the-shoulder, restore on release
    if (this.aimCamBlend > 0.005) {
      this._camOffset.copy(this.camera.position).sub(this.orbitControls.target);
      const curR = this._camOffset.length();
      const desiredR = this.isAimingPistol
        ? Math.min(3.5, this.preAimOrbitDist ?? curR)
        : (this.preAimOrbitDist ?? curR);
      if (Math.abs(desiredR - curR) > 0.02 && curR > 0.01) {
        const nextR = curR + (desiredR - curR) * Math.min(1.0, 10.0 * delta);
        this._camOffset.multiplyScalar(nextR / curR);
        this.camera.position.copy(this.orbitControls.target).add(this._camOffset);
      }
    }

    // Prevent camera from dipping below the ground when aiming high upward above the head
    const camGroundY = this.groundHeightFn(this.camera.position.x, this.camera.position.z, this.player.position.y);
    const minCamY = camGroundY + 0.30;
    if (this.camera.position.y < minCamY) {
      const overflow = minCamY - this.camera.position.y;
      this.camera.position.y = minCamY;
      if (this.isAimingPistol && overflow > 0.02) {
        this.aimSkyPitchOffset = Math.min(0.95, this.aimSkyPitchOffset + overflow * 0.12);
      }
    }

    if (this.isPointerLocked) {
      this.camera.lookAt(this.orbitControls.target);
    } else {
      this.orbitControls.update();
    }
  }

  public setRemotePlayerConnected(connected: boolean, name?: string): void {
    this.isRemotePlayerConnected = connected;
    if (name) this.remotePlayer.setDisplayName(name);
    if (!connected) {
      this.remotePlayer.setVisible(false);
      this.walkingNPCs.setRemoteControlled(false);
      // Release any cars the partner was driving so they become locally usable again
      const cars = this.environment.town?.cars || [];
      for (const c of cars) {
        if (c.isRemoteOccupied) {
          c.isRemoteOccupied = false;
        }
      }
    }
  }

  public getLocalPlayerNetState(): PlayerNetState {
    return {
      x: this.player.position.x,
      y: this.player.position.y,
      z: this.player.position.z,
      cellX: worldCoordToCell(this.player.position.x),
      cellZ: worldCoordToCell(this.player.position.z),
      yaw: this.player.group.rotation.y,
      speed: this.activeCar ? Math.abs(this.activeCar.speed) : this.lastLocalSpeed,
      isGrounded: this.player.isGrounded,
      isRunning: this.lastLocalSpeed > 4.4,
      isPistolEquipped: this.player.isPistolEquipped,
      isAiming: this.isAimingPistol,
      housePoseMode: this.player.housePoseMode,
      meleeType: this.player.meleeType,
      activeCarId: this.activeCar ? this.activeCar.id : null,
      activeCarBodyType: this.activeCar ? this.activeCar.bodyType : null
    };
  }

  public getActiveVehicleNetState(): VehicleNetState | null {
    return this.activeCar ? this.activeCar.getNetworkState() : null;
  }

  public applyRemotePlayerState(state: PlayerNetState, vehicle?: VehicleNetState | null): void {
    this.remotePlayer.applyNetworkState(state);
    if (vehicle) {
      const car = this.findCarById(vehicle.id);
      if (car && car !== this.activeCar) {
        car.setRemoteNetworkState(vehicle, state.activeCarId === vehicle.id);
      }
    }
    // Clear remote occupation on any car the partner just exited
    const cars = this.environment.town?.cars || [];
    for (const c of cars) {
      if (c.isRemoteOccupied && c.id !== state.activeCarId) {
        c.isRemoteOccupied = false;
      }
    }
  }

  public applyRemoteVehicleRelease(vehicle: VehicleNetState): void {
    const car = this.findCarById(vehicle.id);
    if (car && car !== this.activeCar) {
      car.setRemoteNetworkState(vehicle, false);
    }
  }

  public findCarById(carId: string): DrivableCar | null {
    const cars = this.environment.town?.cars || [];
    return cars.find((c) => c.id === carId) ?? null;
  }

  public spawnPurchasedVehicleRemote(carId: string, specId: string): DrivableCar | null {
    if (this.findCarById(carId)) return null;
    const dealer = this.environment.town?.dealership;
    const spec = DEALERSHIP_CATALOG.find((s) => s.id === specId);
    if (!dealer || !spec) return null;
    const car = dealer.spawnPurchasedVehicle(spec, carId);
    car.onCrash = (intensity, dmgAdded, otherCar) => {
      if (this.onCarCrash) this.onCarCrash(car, intensity, dmgAdded, otherCar);
    };
    car.onGlassDamage = (zone, state) => {
      if (this.onCarGlassDamage) this.onCarGlassDamage(car, zone, state);
    };
    car.onHeadlightDamage = (side, state) => {
      if (this.onCarHeadlightDamage) this.onCarHeadlightDamage(car, side, state);
    };
    this.environment.town.cars.push(car);
    this.purchasedCarRecords.push({ carId: car.id, specId: spec.id });
    return car;
  }

  public getWorldSnapshot(): WorldSnapshotPayload {
    return {
      openDoorIds: this.environment.town?.house?.getOpenDoorIds() ?? [],
      brokenFenceIds: this.environment.town?.fences?.getBrokenFenceIds() ?? [],
      purchasedCars: this.purchasedCarRecords.slice(-12)
    };
  }

  public applyWorldSnapshot(snapshot: WorldSnapshotPayload): void {
    const house = this.environment.town?.house;
    if (house) {
      for (const doorId of snapshot.openDoorIds) {
        house.setDoorState(doorId, true);
      }
    }
    const fences = this.environment.town?.fences;
    if (fences) {
      for (const fenceId of snapshot.brokenFenceIds) {
        fences.breakById(fenceId);
      }
    }
    for (const p of snapshot.purchasedCars) {
      this.spawnPurchasedVehicleRemote(p.carId, p.specId);
    }
  }

  public dispose() {
    this.isRunning = false;
    window.removeEventListener('keydown', this.onDebugKeyBound);
    this.cellDebugOverlay?.dispose();
    this.environment.cellManager.dispose();
    this.remotePlayer.dispose();
    this.volumetricLighting.dispose();
    this.noisePipeline?.dispose();
    this.noisePipeline = null;
    window.removeEventListener('resize', this.onResizeBound);
  }
}

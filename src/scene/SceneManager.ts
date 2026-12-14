import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Clue } from '../logic/types';
import { ClueMarkers } from './ClueMarkers';
import { Environment } from './Environment';
import { NPCClaimant } from './NPCClaimant';
import { PlayerCharacter, BoundingBox2D } from './PlayerCharacter';
import { InteractionRaycaster, RaycastHitInfo } from './InteractionRaycaster';
import { DecorativePhysics } from './DecorativePhysics';
import { DrivableCar, GlassZone, GlassState, HeadlightSide } from './DrivableCar';
import { SkyAndClouds } from './SkyAndClouds';

export type CameraViewMode = 'tpp' | 'fpp';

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
  public sky: SkyAndClouds;
  public player: PlayerCharacter;
  public claimantNPC: NPCClaimant;
  public clueMarkers: ClueMarkers;
  public raycaster: InteractionRaycaster;
  public physics: DecorativePhysics;

  private isRunning: boolean = true;
  private lastTime: number = performance.now();

  // Dynamic Camera Mode: 'tpp' (GTA-style 360° free-orbit) or 'fpp' (First-Person anywhere in world)
  public isFPP: boolean = false;
  public cameraModePreference: CameraViewMode = 'tpp';
  public fppYaw: number = Math.PI;
  public fppPitch: number = -0.05;
  private isDraggingFPP: boolean = false;
  private lastPointerPos = { x: 0, y: 0 };
  private lastCarHeading: number = 0;
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly _camTargetGoal = new THREE.Vector3();
  private readonly _camPrevTarget = new THREE.Vector3();
  private readonly _camDeltaTarget = new THREE.Vector3();
  private readonly _camOffset = new THREE.Vector3();
  private readonly _fppEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _lookDir = new THREE.Vector3();
  public onModeChange?: (isFPP: boolean) => void;

  private activeClues: Clue[] = [];
  private dustPoints: THREE.Points | null = null;
  private sunLight!: THREE.DirectionalLight;
  private combinedPlayerColliders: BoundingBox2D[] = [];
  private currentBuildingZone: 'bakery' | 'garage' | null = null;
  private centerRaycaster = new THREE.Raycaster();
  private readonly animateBound = this.animate.bind(this);
  private readonly groundHeightFn = (x: number, z: number, currentY?: number) => this.environment.getGroundHeight(x, z, currentY);
  private readonly offroadFn = (x: number, z: number) => this.environment.isOffroadSurface(x, z);
  public activeCar: DrivableCar | null = null;
  public isCameraViewfinderActive: () => boolean = () => false;

  // Callbacks for spatial game events
  public onNearClue: ((clue: Clue | null) => void) | null = null;
  public onNearNPC: ((isNear: boolean, npcName: string) => void) | null = null;
  public onNearCar: ((car: DrivableCar | null) => void) | null = null;
  public onDrivingUpdate: ((car: DrivableCar | null, speedKmh: number) => void) | null = null;
  public onCarCrash: ((car: DrivableCar, intensity: number, damageAdded: number, otherCar?: DrivableCar) => void) | null = null;
  public onCarGlassDamage: ((car: DrivableCar, zone: GlassZone, state: GlassState) => void) | null = null;
  public onCarHeadlightDamage: ((car: DrivableCar, side: HeadlightSide, state: 1 | 2) => void) | null = null;
  public onClueHovered: ((hit: RaycastHitInfo | null, screenX: number, screenY: number) => void) | null = null;
  public onClueClicked: ((clueId: string, hit: RaycastHitInfo) => void) | null = null;
  public onCameraAimUpdate: ((clue: Clue | null) => void) | null = null;
  public onBuildingTransition: ((buildingName: string, entering: boolean) => void) | null = null;

  constructor(container: HTMLElement, onReady?: () => void) {
    // 1. Scene & Sky
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcbe9fc); // Horizon-matched fallback
    this.scene.fog = new THREE.FogExp2(0xcbe9fc, 0.0038);
    this.sky = new SkyAndClouds(this.scene, new THREE.Vector3(22, 42, -18), 0xcbe9fc);

    // 2. GTA-Style Third-Person Free Camera (starts behind detective facing bakery)
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 700);
    this.camera.position.set(0, 5.2, -9.2);

    // 3. Renderer (capped pixelRatio 1.25 + PCFShadowMap + HDR sky reflections; fast swapchain flip)
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    // 4. OrbitControls: Full 360° GTA-style free look (drag stays at user's chosen angle)
    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.target.set(0, 1.35, -2.5);
    this.orbitControls.enablePan = false;
    this.orbitControls.enableRotate = true;
    this.orbitControls.enableZoom = true;
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.rotateSpeed = 0.8;
    this.orbitControls.minPolarAngle = 0.14;
    this.orbitControls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.orbitControls.minDistance = 2.6;
    this.orbitControls.maxDistance = 32;
    this.orbitControls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE
    };
    this.orbitControls.update();

    // 5. Lighting & Procedural Outdoor IBL Reflections
    this.setupEnvironmentReflections();
    this.setupLights();

    // 6. Scene Components (Graybox House, Player, NPC, Clue Markers)
    this.environment = new Environment(this.scene);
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
    this.claimantNPC = new NPCClaimant(this.scene);
    this.clueMarkers = new ClueMarkers(this.scene);
    this.player = new PlayerCharacter(this.scene, onReady);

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
    window.addEventListener('resize', this.onResize.bind(this));
    this.bindFPPEvents();

    // 10. Start Loop
    requestAnimationFrame(this.animateBound);
  }

  /**
   * Generates a crisp outdoor sky/sun/ground PMREM environment map so clearcoat paint,
   * windshields, chrome exhausts, rims, and metallic parts show real reflections up close.
   */
  private setupEnvironmentReflections() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    const sunDir = new THREE.Vector3(22, 42, -18).normalize();
    const domeGeo = new THREE.SphereGeometry(40, 32, 24);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      toneMapped: false,
      uniforms: {
        uSunDir: { value: sunDir }
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;

          // Sky dome gradient (horizon -> mid-sky -> zenith)
          vec3 horizon = vec3(0.86, 0.94, 1.00);
          vec3 midSky  = vec3(0.42, 0.72, 0.96);
          vec3 zenith  = vec3(0.18, 0.44, 0.78);
          vec3 skyCol  = mix(horizon, midSky, smoothstep(0.0, 0.30, max(h, 0.0)));
          skyCol       = mix(skyCol, zenith, smoothstep(0.25, 0.88, max(h, 0.0)));

          // Soft cloud bands for clearcoat/glass reflection breakup
          float cloudBand = smoothstep(0.12, 0.55, h) * (1.0 - smoothstep(0.65, 0.95, h));
          float cloudMask = smoothstep(0.15, 0.85, sin(d.x * 5.2 + d.z * 3.1) * 0.5 + 0.5)
                          * smoothstep(0.20, 0.80, cos(d.z * 4.7 - d.x * 2.4) * 0.5 + 0.5);
          skyCol = mix(skyCol, vec3(1.25, 1.28, 1.32), cloudBand * cloudMask * 0.65);

          // Ground hemisphere (horizon sidewalk/grass -> asphalt road bounce)
          vec3 groundHorizon = vec3(0.46, 0.52, 0.50);
          vec3 asphaltBounce = vec3(0.22, 0.25, 0.30);
          vec3 groundCol = mix(groundHorizon, asphaltBounce, smoothstep(0.0, -0.55, h));

          vec3 col = mix(groundCol, skyCol, smoothstep(-0.04, 0.06, h));

          // Bright solar specular hotspot + warm Mie halo for glossy paint & chrome glints
          float sunCos = max(dot(d, uSunDir), 0.0);
          col += vec3(1.1, 0.96, 0.78) * pow(sunCos, 16.0) * 0.85;
          col += vec3(5.5, 5.0, 4.1) * smoothstep(0.9965, 0.9994, sunCos);

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });

    const envDome = new THREE.Mesh(domeGeo, domeMat);
    envScene.add(envDome);

    const envRT = pmrem.fromScene(envScene, 0.02);
    this.scene.environment = envRT.texture;

    domeGeo.dispose();
    domeMat.dispose();
    pmrem.dispose();
  }

  private setupLights() {
    // 1. Hemisphere Light (Bright Sky & Pavement Bounce so shaded sides stay legible)
    const hemiLight = new THREE.HemisphereLight(0xEAF5FF, 0x8290A3, 1.12);
    this.scene.add(hemiLight);

    // 2. Warm Key Sunlight with Crisp 1024px Texel-Snapped Shadows
    this.sunLight = new THREE.DirectionalLight(0xFFF9E6, 1.55);
    this.sunLight.position.set(22, 42, -18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 0.5;
    this.sunLight.shadow.camera.far = 105;
    this.sunLight.shadow.camera.left = -26;
    this.sunLight.shadow.camera.right = 26;
    this.sunLight.shadow.camera.top = 26;
    this.sunLight.shadow.camera.bottom = -26;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 3. Sky-Side Fill Light (illuminates shadow-facing sides of vehicles & rider)
    const bounceLight = new THREE.DirectionalLight(0xCCE6FF, 0.78);
    bounceLight.position.set(-18, 22, 20);
    this.scene.add(bounceLight);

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
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/jpeg', 0.85);
  }

  private onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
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

  /**
   * Enters the nearest drivable car or exits the currently occupied car onto the driver's side.
   */
  public toggleEnterExitCar(): { action: 'entered' | 'exited' | 'none'; car: DrivableCar | null } {
    if (this.activeCar) {
      const car = this.activeCar;
      car.setOccupied(false);
      this.player.setMotorcycleRidePose(false);
      const exitPos = car.getExitPosition();
      const groundY = this.environment.getGroundHeight(exitPos.x, exitPos.z, 0);
      this.player.setPosition(exitPos.x, groundY, exitPos.z);
      this.player.group.visible = true;
      this.activeCar = null;
      if (this.cameraModePreference === 'fpp') {
        this.isFPP = true;
        this.player.setFirstPerson(true);
        this.orbitControls.enabled = false;
      } else {
        this.isFPP = false;
        this.player.setFirstPerson(false);
        this.orbitControls.enabled = true;
        this.orbitControls.target.set(this.player.position.x, this.player.position.y + 1.35, this.player.position.z);
        this.orbitControls.update();
      }
      if (this.onDrivingUpdate) this.onDrivingUpdate(null, 0);
      return { action: 'exited', car };
    }

    const nearCar = this.findNearestCar();
    if (!nearCar) {
      return { action: 'none', car: null };
    }

    this.activeCar = nearCar;
    this.lastCarHeading = nearCar.heading;
    nearCar.setOccupied(true);
    this.player.setFirstPerson(false);
    const isMoto = nearCar.isTwoWheeler();
    this.player.group.visible = isMoto && this.cameraModePreference !== 'fpp';
    if (isMoto) {
      this.player.setMotorcycleRidePose(
        true,
        nearCar.position,
        nearCar.heading,
        nearCar.suspPitch,
        nearCar.suspRoll,
        nearCar.steerAngle,
        nearCar.group,
        nearCar.bodyType === 'sportbike' ? 'sportbike' : 'scrambler'
      );
    }

    if (this.cameraModePreference === 'fpp') {
      this.isFPP = true;
      this.orbitControls.enabled = false;
      this.fppYaw = Math.atan2(-Math.sin(nearCar.heading), -Math.cos(nearCar.heading));
      this.fppPitch = -0.04;
    } else {
      this.isFPP = false;
      this.orbitControls.enabled = true;
      const fx = Math.sin(nearCar.heading);
      const fz = Math.cos(nearCar.heading);
      this.orbitControls.target.set(nearCar.position.x, nearCar.position.y + 1.1, nearCar.position.z);
      this.camera.position.set(
        nearCar.position.x - fx * 8.0,
        nearCar.position.y + 4.2,
        nearCar.position.z - fz * 8.0
      );
      this.orbitControls.update();
    }

    if (this.onDrivingUpdate) this.onDrivingUpdate(nearCar, nearCar.getSpeedKmh());
    return { action: 'entered', car: nearCar };
  }

  private animate(now: number) {
    if (!this.isRunning) return;
    requestAnimationFrame(this.animateBound);

    const delta = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;

    const cars = this.environment.town?.cars || [];

    // 1. Update Drivable Vehicles in Town (zero per-frame array/closure allocation)
    for (let i = 0; i < cars.length; i++) {
      cars[i].update(delta, this.environment.colliders, this.groundHeightFn, cars, this.offroadFn);
    }

    // 2. Update Player Locomotion OR Sync Position to Driven Car/Motorcycle
    if (this.activeCar) {
      if (this.activeCar.isTwoWheeler()) {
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
      } else {
        this.player.position.copy(this.activeCar.position);
      }
      if (this.onNearCar) this.onNearCar(null);
      if (this.onDrivingUpdate) this.onDrivingUpdate(this.activeCar, this.activeCar.getSpeedKmh());
    } else {
      // Reuse pre-allocated collider buffer (zero per-frame array/object allocation)
      this.combinedPlayerColliders.length = 0;
      const staticCols = this.environment.colliders;
      for (let i = 0; i < staticCols.length; i++) {
        this.combinedPlayerColliders.push(staticCols[i]);
      }
      for (let i = 0; i < cars.length; i++) {
        this.combinedPlayerColliders.push(cars[i].getCollider());
      }
      this.player.update(delta, this.camera, this.combinedPlayerColliders, true, this.groundHeightFn);
      if (this.onNearCar) this.onNearCar(this.findNearestCar());
    }

    // 3. Dynamic Adaptive Camera & Spatial Chunk/Interior Streaming
    this.updateDynamicCamera(delta);
    const focusPos = this.activeCar ? this.activeCar.position : this.player.position;
    this.environment.update(now * 0.001, delta, focusPos);
    this.sky.update(now * 0.001, this.camera.position);

    // Distance-cull vehicle shadow casting outside the active shadow frustum
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const dx = c.position.x - focusPos.x;
      const dz = c.position.z - focusPos.z;
      c.setShadowsEnabled(c === this.activeCar || (dx * dx + dz * dz) <= 36 * 36);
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
    const nextZone: 'bakery' | 'garage' | null = inBakeryDoor ? 'bakery' : (inGarageDoor ? 'garage' : null);
    if (nextZone !== this.currentBuildingZone) {
      if (nextZone !== null && this.onBuildingTransition) {
        this.onBuildingTransition(nextZone === 'bakery' ? 'Le Croissant Doré Bakery' : 'Apex Auto Garage', true);
      } else if (this.currentBuildingZone !== null && this.onBuildingTransition) {
        this.onBuildingTransition(
          this.currentBuildingZone === 'bakery' ? 'Le Croissant Doré Bakery' : 'Apex Auto Garage',
          false
        );
      }
      this.currentBuildingZone = nextZone;
    }

    // Keep directional shadow frustum centered near active player/car (texel-snapped to prevent shimmer)
    const texel = 52 / 1024;
    const sx = Math.round(focusPos.x / texel) * texel;
    const sz = Math.round(focusPos.z / texel) * texel;
    this.sunLight.target.position.set(sx, focusPos.y, sz);
    this.sunLight.position.set(sx + 24, focusPos.y + 44, sz - 18);
    this.sunLight.target.updateMatrixWorld();

    // 4. Update Clue Markers & Proximity Detection (disabled while inside car)
    const nearbyClue = this.activeCar ? null : this.clueMarkers.update(now * 0.001, this.player.position);
    if (this.onNearClue) {
      this.onNearClue(nearbyClue);
    }

    // 5. Update NPC Claimant Proximity
    const isNearNPC = this.activeCar ? false : this.claimantNPC.update(now * 0.001, this.player.position);
    if (this.onNearNPC) {
      this.onNearNPC(isNearNPC, this.claimantNPC.name);
    }

    // 6. Update Decorative Rapier Physics (Step 8)
    this.physics.update(delta, this.player.position);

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

    // 7. Render
    this.renderer.render(this.scene, this.camera);
  }

  private bindFPPEvents() {
    this.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

    this.renderer.domElement.addEventListener('pointerdown', (e: PointerEvent) => {
      if (this.isFPP) {
        this.isDraggingFPP = true;
        this.lastPointerPos = { x: e.clientX, y: e.clientY };
      }
    });

    window.addEventListener('pointermove', (e: PointerEvent) => {
      if (this.isFPP && this.isDraggingFPP) {
        const dx = e.clientX - this.lastPointerPos.x;
        const dy = e.clientY - this.lastPointerPos.y;
        this.lastPointerPos = { x: e.clientX, y: e.clientY };

        const sensitivity = 0.0035;
        this.fppYaw -= dx * sensitivity;
        this.fppPitch = Math.max(-1.25, Math.min(1.25, this.fppPitch - dy * sensitivity));
      }
    });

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
        if (e.code === 'ArrowUp') this.fppPitch = Math.min(1.25, this.fppPitch + 0.06);
        if (e.code === 'ArrowDown') this.fppPitch = Math.max(-1.25, this.fppPitch - 0.06);
      }
    });
  }

  /**
   * Updates GTA-style persistent free-orbit TPP camera or world-wide FPP camera
   * both on foot and inside vehicles. Never snaps back after user mouse-drag.
   */
  private updateDynamicCamera(delta: number) {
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
        const headY = car.bodyType === 'sportbike' ? 1.28 : (isMoto ? 1.38 : (car.bodyType === 'suv' ? 1.46 : 1.18));
        const headZ = car.bodyType === 'sportbike' ? -0.06 : (isMoto ? -0.14 : 0.08);
        const c = Math.cos(car.heading);
        const s = Math.sin(car.heading);
        this.camera.position.set(
          car.position.x + headX * c + headZ * s,
          car.position.y + headY,
          car.position.z - headX * s + headZ * c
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
    if (this.activeCar) {
      const car = this.activeCar;
      this._camTargetGoal.set(car.position.x, car.position.y + 1.1, car.position.z);
      this._camPrevTarget.copy(this.orbitControls.target);
      this.orbitControls.target.lerp(this._camTargetGoal, Math.min(1.0, 14.0 * delta));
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
      this.orbitControls.update();
      return;
    }

    // On foot: translate orbit target & camera together so user's dragged angle persists 360°
    this._camTargetGoal.set(
      this.player.position.x,
      this.player.position.y + 1.35,
      this.player.position.z
    );
    this._camPrevTarget.copy(this.orbitControls.target);
    this.orbitControls.target.lerp(this._camTargetGoal, Math.min(1.0, 12.0 * delta));
    this._camDeltaTarget.copy(this.orbitControls.target).sub(this._camPrevTarget);
    this.camera.position.add(this._camDeltaTarget);
    this.orbitControls.update();
  }

  public dispose() {
    this.isRunning = false;
    this.sky.dispose();
    window.removeEventListener('resize', this.onResize.bind(this));
  }
}

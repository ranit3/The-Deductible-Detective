import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Clue } from '../logic/types';
import { ClueMarkers } from './ClueMarkers';
import { Environment } from './Environment';
import { NPCClaimant } from './NPCClaimant';
import { PlayerCharacter } from './PlayerCharacter';
import { InteractionRaycaster, RaycastHitInfo } from './InteractionRaycaster';
import { DecorativePhysics } from './DecorativePhysics';
import { DrivableCar } from './DrivableCar';

/**
 * LAYER 2: 3D SCENE MANAGER
 * STEP 3: Fixed / Angled 2.5D Camera & Graybox House Environment
 * STEP 4: Raycasted Hover & Click Interaction System
 * STEP 8: Decorative Rapier3D Physics Flavor
 */
export class SceneManager {
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public renderer: THREE.WebGLRenderer;
  public orbitControls: OrbitControls;

  public environment: Environment;
  public player: PlayerCharacter;
  public claimantNPC: NPCClaimant;
  public clueMarkers: ClueMarkers;
  public raycaster: InteractionRaycaster;
  public physics: DecorativePhysics;

  private isRunning: boolean = true;
  private lastTime: number = performance.now();

  // Dynamic Camera Mode: 'auto' (FPP inside room, TPP outside) or 'tpp_cutaway' (2.5D top-down with roof cutaway)
  public isFPP: boolean = false;
  public cameraModePreference: 'auto' | 'tpp_cutaway' = 'auto';
  public fppYaw: number = Math.PI;
  public fppPitch: number = -0.05;
  private isDraggingFPP: boolean = false;
  private lastPointerPos = { x: 0, y: 0 };
  public onModeChange?: (isFPP: boolean) => void;

  private activeClues: Clue[] = [];
  private dustPoints: THREE.Points | null = null;
  private centerRaycaster = new THREE.Raycaster();
  public activeCar: DrivableCar | null = null;

  // Callbacks for spatial game events
  public onNearClue: ((clue: Clue | null) => void) | null = null;
  public onNearNPC: ((isNear: boolean, npcName: string) => void) | null = null;
  public onNearCar: ((car: DrivableCar | null) => void) | null = null;
  public onDrivingUpdate: ((car: DrivableCar | null, speedKmh: number) => void) | null = null;
  public onClueHovered: ((hit: RaycastHitInfo | null, screenX: number, screenY: number) => void) | null = null;
  public onClueClicked: ((clueId: string, hit: RaycastHitInfo) => void) | null = null;
  public onCameraAimUpdate: ((clue: Clue | null) => void) | null = null;

  constructor(container: HTMLElement, onReady?: () => void) {
    // 1. Scene & Sky
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xBAE6FD); // Crisp daytime pastel sky
    this.scene.fog = new THREE.FogExp2(0xBAE6FD, 0.008);

    // 2. Angled 2.5D Camera (Pitch ~48°, comfortable top-down view into graybox room)
    this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 200);
    this.camera.position.set(0, 10.5, -9.5);

    // 3. Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // 4. OrbitControls with smooth target tracking
    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.target.set(0, 1.2, -2.5);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.orbitControls.minDistance = 3.5;
    this.orbitControls.maxDistance = 40;
    this.orbitControls.update();

    // 5. Lighting
    this.setupLights();

    // 6. Scene Components (Graybox House, Player, NPC, Clue Markers)
    this.environment = new Environment(this.scene);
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
    requestAnimationFrame(this.animate.bind(this));
  }

  private setupLights() {
    // 1. Hemisphere Light (Soft Sky & Ground Bounce)
    const hemiLight = new THREE.HemisphereLight(0xF0F9FF, 0x94A3B8, 0.85);
    this.scene.add(hemiLight);

    // 2. Warm Key Sunlight with Soft PCF Shadows across full road network
    const dirLight = new THREE.DirectionalLight(0xFFFBEB, 1.45);
    dirLight.position.set(22, 42, -18);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 115;
    dirLight.shadow.camera.left = -45;
    dirLight.shadow.camera.right = 45;
    dirLight.shadow.camera.top = 45;
    dirLight.shadow.camera.bottom = -45;
    dirLight.shadow.radius = 2.0;
    dirLight.shadow.bias = -0.0004;
    this.scene.add(dirLight);

    // 3. Sky Bounce Fill Light
    const bounceLight = new THREE.DirectionalLight(0xBAE6FD, 0.45);
    bounceLight.position.set(-14, 18, 16);
    this.scene.add(bounceLight);

    // 4. Warm Interior Inspection Lamp for Room Examination
    const interiorLight = new THREE.PointLight(0xFFFBEB, 0.95, 14, 1.8);
    interiorLight.position.set(0, 2.8, 5.0);
    this.scene.add(interiorLight);

    // 5. Atmospheric Floating Soot / Dust Motes inside Incident Room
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
   * Toggles camera inspection perspective between Auto (FPP inside room) and 2.5D Cutaway Overhead.
   */
  public toggleCameraMode(): 'auto' | 'tpp_cutaway' {
    this.cameraModePreference = this.cameraModePreference === 'auto' ? 'tpp_cutaway' : 'auto';
    return this.cameraModePreference;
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
   * Finds the nearest drivable vehicle within boarding distance (3.2m) of the detective.
   */
  public findNearestCar(maxDist: number = 3.2): DrivableCar | null {
    const cars = this.environment.town?.cars || [];
    let best: DrivableCar | null = null;
    let minDist = maxDist;
    for (const car of cars) {
      const d = Math.hypot(car.position.x - this.player.position.x, car.position.z - this.player.position.z);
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
      const exitPos = car.getExitPosition();
      const groundY = this.environment.getGroundHeight(exitPos.x, exitPos.z, 0);
      this.player.setPosition(exitPos.x, groundY, exitPos.z);
      this.player.group.visible = true;
      this.activeCar = null;
      this.orbitControls.enabled = true;
      if (this.onDrivingUpdate) this.onDrivingUpdate(null, 0);
      return { action: 'exited', car };
    }

    const nearCar = this.findNearestCar(3.2);
    if (!nearCar) {
      return { action: 'none', car: null };
    }

    this.activeCar = nearCar;
    nearCar.setOccupied(true);
    this.isFPP = false;
    this.player.setFirstPerson(false);
    this.player.group.visible = false;
    this.orbitControls.enabled = true;
    if (this.onModeChange) this.onModeChange(false);
    if (this.onDrivingUpdate) this.onDrivingUpdate(nearCar, nearCar.getSpeedKmh());
    return { action: 'entered', car: nearCar };
  }

  private animate(now: number) {
    if (!this.isRunning) return;
    requestAnimationFrame(this.animate.bind(this));

    const delta = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;

    const groundHeightFn = (x: number, z: number, currentY?: number) => this.environment.getGroundHeight(x, z, currentY);
    const cars = this.environment.town?.cars || [];

    // 1. Update Drivable Vehicles in Town
    for (const car of cars) {
      const otherCarColliders = cars.filter(c => c !== car).map(c => c.getCollider());
      car.update(delta, [...this.environment.colliders, ...otherCarColliders], groundHeightFn);
    }

    // 2. Update Player Locomotion OR Sync Position to Driven Car
    if (this.activeCar) {
      this.player.position.copy(this.activeCar.position);
      if (this.onNearCar) this.onNearCar(null);
      if (this.onDrivingUpdate) this.onDrivingUpdate(this.activeCar, this.activeCar.getSpeedKmh());
    } else {
      const parkedCarColliders = cars.map(c => c.getCollider());
      this.player.update(delta, this.camera, [...this.environment.colliders, ...parkedCarColliders], true, groundHeightFn);
      if (this.onNearCar) this.onNearCar(this.findNearestCar(3.2));
    }

    // 3. Dynamic Adaptive Camera (Driving Chase Cam vs FPP Room vs 2.5D Exterior)
    this.updateDynamicCamera(delta);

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

    // 6b. Drift atmospheric dust motes gently
    if (this.dustPoints) {
      this.dustPoints.rotation.y = now * 0.00004;
      this.dustPoints.position.y = Math.sin(now * 0.001) * 0.08;
    }

    // 6c. Notify Camera Viewfinder aim target if subscribed
    if (this.onCameraAimUpdate) {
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
   * Dynamically transitions camera between:
   *  - First-Person Perspective (FPP) when inside ground floor room & cameraModePreference === 'auto'
   *  - 2.5D Cutaway Overhead when inside room & cameraModePreference === 'tpp_cutaway' (reveals roof & front wall cutaway)
   *  - Third-Person Perspective (TPP) when outside on street/porch/stairs/rooftop
   */
  private updateDynamicCamera(delta: number) {
    // --- VEHICLE CHASE CAMERA MODE ---
    if (this.activeCar) {
      const fwd = this.activeCar.getForwardDirection();
      const targetCamPos = this.activeCar.position
        .clone()
        .addScaledVector(fwd, -8.2)
        .add(new THREE.Vector3(0, 5.2, 0));
      const targetLookAt = this.activeCar.position
        .clone()
        .addScaledVector(fwd, 2.5)
        .add(new THREE.Vector3(0, 1.0, 0));

      this.camera.position.lerp(targetCamPos, Math.min(1.0, 5.5 * delta));
      this.orbitControls.target.lerp(targetLookAt, Math.min(1.0, 8.5 * delta));
      this.orbitControls.update();
      return;
    }

    const isInsideRoom = this.player.position.z > 0.8 && Math.abs(this.player.position.x) < 5.0 && this.player.position.y < 2.0;
    const shouldBeFPP = isInsideRoom && this.cameraModePreference === 'auto';

    // Enable roof/front-wall cutaway whenever inspecting inside in 2.5D mode
    this.environment.setCutaway(isInsideRoom && this.cameraModePreference === 'tpp_cutaway');

    // Check FPP/TPP Mode Transition
    if (shouldBeFPP && !this.isFPP) {
      // Transition to Interior Room (FPP)
      this.isFPP = true;
      this.player.setFirstPerson(true);
      this.orbitControls.enabled = false;
      this.fppYaw = Math.PI; // Face forward (+Z) into the room
      this.fppPitch = -0.05;
      if (this.onModeChange) this.onModeChange(true);
    } else if (!shouldBeFPP && this.isFPP) {
      // Transition to Exterior / Cutaway (TPP)
      this.isFPP = false;
      this.player.setFirstPerson(false);
      this.orbitControls.enabled = true;
      this.orbitControls.target.set(this.player.position.x, this.player.position.y + 1.2, this.player.position.z);
      if (this.onModeChange) this.onModeChange(false);
    }

    if (this.isFPP) {
      // --- FIRST-PERSON PERSPECTIVE (FPP) ---
      // Position camera directly at detective's eye height (1.62m)
      const eyeHeight = 1.62;
      this.camera.position.set(
        this.player.position.x,
        this.player.position.y + eyeHeight,
        this.player.position.z
      );

      // Camera rotation controlled by yaw (horizontal) and pitch (vertical look)
      const euler = new THREE.Euler(this.fppPitch, this.fppYaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(euler);
    } else {
      // --- THIRD-PERSON PERSPECTIVE (TPP) ---
      // Angled 2.5D view looking at the porch, building facade, and claimant
      const idealOffset = new THREE.Vector3(0, 8.6, -7.6);
      const targetLookAt = new THREE.Vector3(
        this.player.position.x,
        this.player.position.y + 1.2,
        this.player.position.z
      );

      const targetCamPos = this.player.position.clone().add(idealOffset);

      // Smoothly interpolate camera position and orbit target
      const camLerp = Math.min(1.0, 4.5 * delta);
      const targetLerp = Math.min(1.0, 7.5 * delta);

      this.camera.position.lerp(targetCamPos, camLerp);
      this.orbitControls.target.lerp(targetLookAt, targetLerp);
      this.orbitControls.update();
    }
  }

  public dispose() {
    this.isRunning = false;
    window.removeEventListener('resize', this.onResize.bind(this));
  }
}

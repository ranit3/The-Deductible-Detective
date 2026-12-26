import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WORLD_BOUNDS } from './MountainOffroad';
import { Textures } from './Textures';

export interface BoundingBox2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
}

/**
 * LAYER 2: STEP 3 - PLAYER CHARACTER (LOSS ADJUSTER / DETECTIVE)
 * Realistic 1:1 human-proportioned (~1.60m tall) procedural detective with:
 *  - Sculpted tapered trench coat, contoured head/jaw/ears, pinched fedora, jointed knees & elbows
 *  - Smooth ground/air acceleration & deceleration inertia, slope-aware mountain hiking, landing squash
 *  - Articulated motorcycle riding pose (bent knees on footpegs, bent elbows on handlebars)
 *  - Drop-in custom GLB support & screen-relative GTA orbit locomotion
 */
export class PlayerCharacter {
  public group: THREE.Group;
  private proceduralRoot: THREE.Group;
  private model: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Record<string, THREE.AnimationAction> = {};
  private currentAction: string = 'Idle';

  // Articulated procedural skeleton pivots
  private torsoPivot: THREE.Group | null = null;
  private headGroup: THREE.Group | null = null;
  private leftLegPivot: THREE.Group | null = null;
  private rightLegPivot: THREE.Group | null = null;
  private leftShinPivot: THREE.Group | null = null;
  private rightShinPivot: THREE.Group | null = null;
  private leftAnklePivot: THREE.Group | null = null;
  private rightAnklePivot: THREE.Group | null = null;
  private coatFlapL: THREE.Group | null = null;
  private coatFlapR: THREE.Group | null = null;
  private rightArmPivot: THREE.Group | null = null;
  private leftArmPivot: THREE.Group | null = null;
  private rightForearmPivot: THREE.Group | null = null;
  private leftForearmPivot: THREE.Group | null = null;
  private leftHandMesh: THREE.Mesh | null = null;
  private rightHandMesh: THREE.Mesh | null = null;
  private clipboardGroup: THREE.Group | null = null;
  private magnifierGroup: THREE.Group | null = null;
  private pistolGroup: THREE.Group | null = null;
  private pistolSlideMesh: THREE.Mesh | null = null;
  private pistolMuzzleAnchor: THREE.Object3D | null = null;
  public isPistolEquipped: boolean = false;
  public isAiming: boolean = false;
  public isInMissionBuilding: boolean = false;
  private pistolRecoil: number = 0;
  private pistolAimPitch: number = 0;
  private pistolAimYaw: number = 0;
  private aimBlend: number = 0;
  private hipFireHoldTimer: number = 0;
  private aimSwayTime: number = 0;
  private readonly _aimWorldDir = new THREE.Vector3();
  private readonly _aimTargetWorld = new THREE.Vector3();
  private readonly _aimLocalDir = new THREE.Vector3();
  private readonly _aimShoulderPos = new THREE.Vector3();
  private readonly _aimInvQuat = new THREE.Quaternion();
  private gripAnchorCache = new WeakMap<THREE.Object3D, { negX: THREE.Object3D | null; posX: THREE.Object3D | null }>();
  private shadowDisc: THREE.Mesh | null = null;
  private walkCycle: number = 0;
  private idleCycle: number = 0;
  private landingSquat: number = 0;
  private squatVel: number = 0;
  private turnRoll: number = 0;
  private accelPitch: number = 0;
  private prevHorizSpeed: number = 0;
  private prevBodyYaw: number = 0;
  private currentSlopeTan: number = 0;
  private coyoteTimer: number = 0;
  private jumpBufferTimer: number = 0;
  private coatPitch: number = 0;
  private coatPitchVel: number = 0;
  private coatSway: number = 0;
  private coatSwayVel: number = 0;
  private headLagY: number = 0;
  private headLagVelY: number = 0;
  private isRidingMoto: boolean = false;
  public meleeType: 'none' | 'punch_left' | 'punch_right' | 'punch_hook' | 'kick' = 'none';
  private meleeTimer: number = 0;
  private meleeDuration: number = 0.38;
  private meleeComboStep: number = 0;
  private fightGuardTimer: number = 0;
  private hitRecoilTimer: number = 0;
  private hitRecoilX: number = 0;
  private hitRecoilZ: number = 0;
  public housePoseMode: 'none' | 'sit' | 'sleep' = 'none';
  private housePoseBlend: number = 0;
  private housePoseTime: number = 0;
  private housePoseSeatHeight: number = 0.44;
  private housePoseFloorY: number = 0.16;
  private housePosePos = new THREE.Vector3();
  private housePoseYaw: number = 0;

  // Position starts on porch in front of the bakery door (y: 0.10, z: -2.5)
  public position: THREE.Vector3 = new THREE.Vector3(0, 0.10, -2.5);
  private velX: number = 0;
  private velZ: number = 0;
  private targetRotation: THREE.Quaternion = new THREE.Quaternion();
  private upVector: THREE.Vector3 = new THREE.Vector3(0, 1, 0);
  private readonly _prevPos = new THREE.Vector3();
  private readonly _camForward = new THREE.Vector3();
  private readonly _camRight = new THREE.Vector3();
  private readonly _moveDir = new THREE.Vector3();

  public walkSpeed: number = 3.6;
  public runSpeed: number = 6.8;

  // Jump and vertical elevation physics
  public verticalVelocity: number = 0;
  public isGrounded: boolean = true;
  public jumpForce: number = 5.4;
  public gravity: number = -18.0;

  private keys = { w: false, s: false, a: false, d: false, shift: false, space: false };
  private ignoreArrows: boolean = false;
  public isReady: boolean = false;

  constructor(scene: THREE.Scene, onLoaded?: () => void) {
    this.group = new THREE.Group();
    this.group.position.copy(this.position);
    scene.add(this.group);

    // 1. Build Detailed Human-Proportioned Detective Character (~1.60m tall)
    this.proceduralRoot = this.buildProceduralDetective();
    this.group.add(this.proceduralRoot);

    // 2. Input handling
    this.bindInput();

    // 3. Asynchronously load custom/bundled GLTF model if available
    this.loadModel(onLoaded);
  }

  /**
   * Builds a finely proportioned (~1.48m tall, ~0.46m shoulder width) modern street-noir
   * Detective character with a sculpted tailored dark wool field jacket over a heather
   * crew tee, slim-fit indigo trousers, modern two-tone sneakers, seamless rounded shoulder/
   * elbow/knee joints, layered swept-back espresso hair, sculpted hands, and expressive face.
   */
  private buildProceduralDetective(): THREE.Group {
    const root = new THREE.Group();

    const texFabric = Textures.createFabricTexture(3, 3);
    const texDenim = Textures.createDenimTexture(3, 3);
    const texLeather = Textures.createLeatherTexture(2, 2);
    const texHair = Textures.createHairTexture(3, 2);
    const texMetal = Textures.createBrushedMetalTexture(2, 2);
    const texSoleBump = Textures.createAutoTrimBumpTexture(4, 4);

    const matJacket = Textures.buildPBRMaterial({ color: 0x33475F, roughness: 0.76, metalness: 0.05 }, texFabric, { normalStrength: 1.5, minRough: 0.72, maxRough: 0.94 });
    const matJacketDark = Textures.buildPBRMaterial({ color: 0x1E2C3D, roughness: 0.80, metalness: 0.06 }, texFabric, { normalStrength: 1.5, minRough: 0.76, maxRough: 0.96 });
    const matAccent = Textures.buildPBRMaterial({ color: 0xBE123C, roughness: 0.54, metalness: 0.08 }, texFabric, { normalStrength: 1.2, minRough: 0.50, maxRough: 0.78 });
    const matTee = Textures.buildPBRMaterial({ color: 0xE8ECF1, roughness: 0.84, metalness: 0.02 }, texFabric, { normalStrength: 1.3, minRough: 0.78, maxRough: 0.96 });
    const matJeans = Textures.buildPBRMaterial({ color: 0x2B3E59, roughness: 0.86, metalness: 0.03 }, texDenim, { normalStrength: 1.7, minRough: 0.78, maxRough: 0.98 });
    const matLeather = Textures.buildPBRMaterial({ color: 0x111827, roughness: 0.42, metalness: 0.14 }, texLeather, { normalStrength: 1.6, minRough: 0.36, maxRough: 0.62 });
    const matSneakerUpper = Textures.buildPBRMaterial({ color: 0x26303D, roughness: 0.62, metalness: 0.06 }, texLeather, { normalStrength: 1.4, minRough: 0.54, maxRough: 0.82 });
    const matSoleWhite = Textures.buildPBRMaterial({ color: 0xF1F5F9, roughness: 0.52, metalness: 0.02 }, texSoleBump, { useAlbedo: false, normalStrength: 1.0, minRough: 0.48, maxRough: 0.72 });
    const matSoleDark = Textures.buildPBRMaterial({ color: 0x0F172A, roughness: 0.75 }, texSoleBump, { useAlbedo: false, normalStrength: 1.4, minRough: 0.68, maxRough: 0.90 });
    const matSkin = new THREE.MeshStandardMaterial({ color: 0xDEB089, roughness: 0.56, metalness: 0.02 });
    const matHair = Textures.buildPBRMaterial({ color: 0x221916, roughness: 0.82, metalness: 0.04 }, texHair, { normalStrength: 1.5, minRough: 0.68, maxRough: 0.92 });
    const matMetal = Textures.buildPBRMaterial({ color: 0x94A3B8, roughness: 0.25, metalness: 0.85 }, texMetal, { normalStrength: 0.9, minRough: 0.18, maxRough: 0.38 });
    const matGlasses = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.22, metalness: 0.68 });
    const matBrass = Textures.buildPBRMaterial({ color: 0xD97706, roughness: 0.28, metalness: 0.82 }, texMetal, { normalStrength: 0.9, minRough: 0.20, maxRough: 0.42 });
    const matSclera = new THREE.MeshStandardMaterial({ color: 0xF8FAFC, roughness: 0.25 });
    const matIris = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.18 });
    const matMouth = new THREE.MeshStandardMaterial({ color: 0xA46952, roughness: 0.72 });

    // Sculpted Pelvis / Hip Bridge (connects jacket hem cleanly to upper thighs)
    const pelvis = new THREE.Mesh(
      new THREE.CylinderGeometry(0.128, 0.122, 0.14, 14),
      matJeans
    );
    pelvis.scale.set(1.06, 1.0, 0.70);
    pelvis.position.set(0, 0.67, 0);
    pelvis.castShadow = true;
    root.add(pelvis);

    // --- 1. Sculpted Athletic Torso & Modern Open Field Jacket (Pivots at waist y = 0.72m) ---
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.72, 0);

    // Inner fitted crew-neck tee core (athletic tapered chest-to-waist)
    const teeProfile = [
      new THREE.Vector2(0.0, -0.04),
      new THREE.Vector2(0.122, -0.04),
      new THREE.Vector2(0.126, 0.08),
      new THREE.Vector2(0.144, 0.24),
      new THREE.Vector2(0.136, 0.34),
      new THREE.Vector2(0.068, 0.38),
      new THREE.Vector2(0.0, 0.38)
    ];
    const teeGeo = new THREE.LatheGeometry(teeProfile, 16);
    teeGeo.scale(1.02, 1.0, 0.64);
    const teeMesh = new THREE.Mesh(teeGeo, matTee);
    teeMesh.castShadow = true;
    teeMesh.receiveShadow = true;
    this.torsoPivot.add(teeMesh);

    // Seamless open wrap-around tailored field jacket shell (LatheGeometry with front chest V-opening, zero floating slabs!)
    const jacketProfile = [
      new THREE.Vector2(0.144, -0.155), // Tailored lower hem
      new THREE.Vector2(0.138, -0.02),  // Trim waist cinch
      new THREE.Vector2(0.148, 0.12),   // Mid ribs
      new THREE.Vector2(0.160, 0.27),   // Broad athletic chest
      new THREE.Vector2(0.144, 0.345),  // Rounded shoulder slope
      new THREE.Vector2(0.086, 0.368)   // Neck collar seam
    ];
    const jacketShellGeo = new THREE.LatheGeometry(jacketProfile, 22, 0.29, Math.PI * 2 - 0.58);
    jacketShellGeo.scale(1.03, 1.0, 0.67);
    const jacketShellMat = matJacket.clone();
    jacketShellMat.side = THREE.DoubleSide;
    const jacketShell = new THREE.Mesh(jacketShellGeo, jacketShellMat);
    jacketShell.castShadow = true;
    jacketShell.receiveShadow = false;
    this.torsoPivot.add(jacketShell);

    // Subtle dark inner jacket zipper plackets & tailored hip pocket welts hugging the front curve
    ([-1, 1] as const).forEach((side) => {
      const zipTrim = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.50, 0.014), matJacketDark);
      zipTrim.position.set(side * 0.044, 0.095, 0.090);
      zipTrim.rotation.y = side * -0.26;
      zipTrim.rotation.z = side * -0.02;
      this.torsoPivot!.add(zipTrim);

      const metalZip = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.48, 0.016), matMetal);
      metalZip.position.set(side * 0.039, 0.095, 0.091);
      metalZip.rotation.y = side * -0.26;
      metalZip.rotation.z = side * -0.02;
      this.torsoPivot!.add(metalZip);

      // Tailored angled hip pocket welt sitting flush against the jacket flank
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.015, 0.012), matJacketDark);
      pocket.position.set(side * 0.098, -0.035, 0.078);
      pocket.rotation.z = side * 0.20;
      pocket.rotation.y = side * -0.62;
      this.torsoPivot!.add(pocket);
    });

    // Crimson chest welt pocket square accent on left breast (+X side)
    const chestPocket = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.011, 0.011), matJacketDark);
    chestPocket.position.set(0.094, 0.215, 0.088);
    chestPocket.rotation.y = -0.58;
    this.torsoPivot.add(chestPocket);
    const pocketSquare = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.013, 0.008), matAccent);
    pocketSquare.position.set(0.093, 0.228, 0.090);
    pocketSquare.rotation.z = -0.10;
    pocketSquare.rotation.y = -0.58;
    this.torsoPivot.add(pocketSquare);

    // Tailored front lapels, brass zipper pull, shoulder epaulettes & rivets
    ([-1, 1] as const).forEach((side) => {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.145, 0.014), matJacketDark);
      lapel.position.set(side * 0.064, 0.275, 0.094);
      lapel.rotation.set(-0.08, side * -0.34, side * 0.24);
      this.torsoPivot!.add(lapel);

      const epaulette = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.013, 0.042), matJacketDark);
      epaulette.position.set(side * 0.132, 0.348, -0.002);
      epaulette.rotation.z = side * -0.22;
      this.torsoPivot!.add(epaulette);

      const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.008, 8), matBrass);
      rivet.position.set(side * 0.105, 0.357, -0.002);
      this.torsoPivot!.add(rivet);
    });
    const zipPull = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.022, 0.008), matBrass);
    zipPull.position.set(0.039, 0.285, 0.098);
    this.torsoPivot.add(zipPull);

    // Detailed Rear Field Jacket Architecture (back yoke seam, waist cinch tab, buttons & center vent)
    const backYoke = new THREE.Mesh(new THREE.BoxGeometry(0.245, 0.014, 0.014), matJacketDark);
    backYoke.position.set(0, 0.258, -0.104);
    this.torsoPivot.add(backYoke);
    const backWaistTab = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.024, 0.014), matJacketDark);
    backWaistTab.position.set(0, -0.008, -0.094);
    this.torsoPivot.add(backWaistTab);
    ([-0.068, 0.068] as const).forEach((bx) => {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.010, 8), matBrass);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(bx, -0.008, -0.103);
      this.torsoPivot!.add(btn);
    });

    // Dynamic Hinged Rear/Side Jacket Tails (simulated with 2nd-order damped spring physics!)
    const buildCoatFlap = (sideSign: -1 | 1): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(sideSign * 0.072, -0.030, -0.088);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.128, 0.165, 0.018), matJacket);
      panel.position.set(0, -0.082, -0.006);
      panel.rotation.y = sideSign * 0.18;
      panel.castShadow = true;
      pivot.add(panel);
      const hemTrim = new THREE.Mesh(new THREE.BoxGeometry(0.130, 0.014, 0.020), matJacketDark);
      hemTrim.position.set(0, -0.158, -0.006);
      hemTrim.rotation.y = sideSign * 0.18;
      pivot.add(hemTrim);
      return pivot;
    };
    this.coatFlapL = buildCoatFlap(-1);
    this.coatFlapR = buildCoatFlap(1);
    this.torsoPivot.add(this.coatFlapL, this.coatFlapR);

    // Belt loops & rear jeans patch pocket details on pelvis bridge
    ([-0.095, -0.042, 0.042, 0.095] as const).forEach((lx) => {
      const loopF = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.046, 0.010), matJeans);
      loopF.position.set(lx, -0.018, 0.082);
      this.torsoPivot!.add(loopF);
    });
    ([-0.068, 0.068] as const).forEach((px) => {
      const pocketR = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.078, 0.012), matJacketDark);
      pocketR.position.set(px, 0.642, -0.082);
      pocketR.rotation.y = px < 0 ? 0.18 : -0.18;
      root.add(pocketR);
    });

    // Structured turned-up collar wrapping smoothly around sides & back of neck
    const collarMat = matJacketDark.clone();
    collarMat.side = THREE.DoubleSide;
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.094, 0.058, 18, 1, true, 0.55, Math.PI * 2 - 1.10),
      collarMat
    );
    collar.scale.set(1.0, 1.0, 0.86);
    collar.position.set(0, 0.376, -0.006);
    collar.castShadow = true;
    this.torsoPivot.add(collar);

    // Crew-neck tee neckline ring
    const teeNeck = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.009, 6, 16), matTee);
    teeNeck.rotation.x = Math.PI * 0.52;
    teeNeck.position.set(0, 0.352, 0.010);
    this.torsoPivot.add(teeNeck);

    // Fitted dark leather belt + brushed silver buckle at waist
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.130, 0.130, 0.036, 16), matLeather);
    belt.scale.set(1.02, 1.0, 0.66);
    belt.position.set(0, -0.018, 0.002);
    this.torsoPivot.add(belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.032, 0.014), matMetal);
    buckle.position.set(0, -0.018, 0.088);
    this.torsoPivot.add(buckle);

    // --- 2. Sculpted Head, Expressive Face, Layered Hair & Sleek Half-Rim Glasses ---
    const headGroup = new THREE.Group();
    this.headGroup = headGroup;
    headGroup.position.set(0, 0.425, 0.005);

    // Tapered natural neck with subtle forward tilt (no thick stiff cylinder!)
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.047, 0.088, 14), matSkin);
    neck.position.set(0, -0.012, -0.004);
    neck.rotation.x = 0.07;
    headGroup.add(neck);

    // Single smooth sculpted organic human head (LatheGeometry: zero jaw/chin seams!)
    const headProfile = [
      new THREE.Vector2(0.0, 0.0),      // Chin center bottom
      new THREE.Vector2(0.042, 0.009),  // Clean chin taper
      new THREE.Vector2(0.066, 0.038),  // Lower jawline
      new THREE.Vector2(0.080, 0.080),  // Cheekbones
      new THREE.Vector2(0.083, 0.124),  // Temples / forehead
      new THREE.Vector2(0.072, 0.162),  // Upper forehead curve
      new THREE.Vector2(0.042, 0.184),  // Upper crown
      new THREE.Vector2(0.0, 0.190)     // Crown apex
    ];
    const headGeo = new THREE.LatheGeometry(headProfile, 22);
    headGeo.scale(0.95, 1.0, 1.02);
    const headMesh = new THREE.Mesh(headGeo, matSkin);
    headMesh.position.set(0, 0.006, 0.004);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    // Ears
    ([-0.080, 0.080] as const).forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), matSkin);
      ear.scale.set(0.42, 0.90, 0.65);
      ear.position.set(ex, 0.082, -0.004);
      headGroup.add(ear);
    });

    // Sculpted nose (clean smooth bridge + rounded tip)
    const noseBridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.022, 4, 8), matSkin);
    noseBridge.position.set(0, 0.076, 0.086);
    noseBridge.rotation.x = -0.22;
    headGroup.add(noseBridge);
    const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 8, 8), matSkin);
    noseTip.scale.set(1.08, 0.78, 0.95);
    noseTip.position.set(0, 0.062, 0.095);
    headGroup.add(noseTip);

    // Subtle natural mouth
    const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(0.0045, 0.024, 4, 6), matMouth);
    mouth.rotation.z = Math.PI / 2;
    mouth.position.set(0, 0.036, 0.076);
    headGroup.add(mouth);

    // Expressive eyes (sclera + warm iris + catchlight) & clean arched brows
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0xBAE6FD,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.22
    });
    const glassesBridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.0045, 0.005), matGlasses);
    glassesBridge.position.set(0, 0.093, 0.094);
    headGroup.add(glassesBridge);

    ([-1, 1] as const).forEach((s) => {
      const gx = s * 0.029;
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), matSclera);
      sclera.scale.set(1.12, 0.80, 0.50);
      sclera.position.set(gx, 0.091, 0.079);
      headGroup.add(sclera);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0068, 8, 8), matIris);
      iris.position.set(gx, 0.091, 0.0845);
      headGroup.add(iris);

      // Tiny specular eye catchlight dot makes the character look alive close-up
      const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.0020, 6, 6), matSclera);
      catchlight.position.set(gx + 0.0022, 0.0934, 0.0898);
      headGroup.add(catchlight);

      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0042, 0.022, 4, 6), matHair);
      brow.position.set(gx, 0.112, 0.082);
      brow.rotation.z = Math.PI / 2 + s * -0.09;
      headGroup.add(brow);

      // Sleek rectangular half-rim charcoal frames + thin temple arms
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.0045, 0.005), matGlasses);
      topBar.position.set(gx, 0.101, 0.093);
      headGroup.add(topBar);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.0028, 0.0045), matGlasses);
      botBar.position.set(gx, 0.082, 0.093);
      headGroup.add(botBar);
      const outerRim = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.020, 0.0045), matGlasses);
      outerRim.position.set(gx + s * 0.0155, 0.0915, 0.093);
      headGroup.add(outerRim);
      const templeArm = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.0035, 0.090), matGlasses);
      templeArm.position.set(gx + s * 0.030, 0.094, 0.048);
      templeArm.rotation.y = s * -0.26;
      headGroup.add(templeArm);

      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.029, 0.017), lensMat);
      lens.position.set(gx, 0.0915, 0.092);
      headGroup.add(lens);
    });

    // Thick, stylish swept-back dark espresso hair (clean high hairline above brows, zero clipping!)
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.092, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54),
      matHair
    );
    hairCap.scale.set(0.98, 0.96, 1.07);
    hairCap.position.set(0, 0.128, -0.008);
    hairCap.rotation.x = -0.08;
    hairCap.castShadow = true;
    headGroup.add(hairCap);

    // Smooth back-of-head hair shell wrapping symmetrically from left ear -> back of head -> right ear
    // (In Three.js SphereGeometry: phi=PI is +X, phi=1.5*PI is -Z back, phi=2*PI is -X)
    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.089, 20, 14, Math.PI * 0.96, Math.PI * 1.08, Math.PI * 0.22, Math.PI * 0.56),
      matHair
    );
    hairBack.scale.set(0.98, 1.04, 1.06);
    hairBack.position.set(0, 0.106, -0.016);
    headGroup.add(hairBack);

    // Sleek modern swept-back top wave + layered volume strands (natural, never helmet-like)
    const hairWave = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 10), matHair);
    hairWave.scale.set(1.12, 0.42, 1.18);
    hairWave.position.set(0.002, 0.172, 0.012);
    hairWave.rotation.set(-0.10, 0.06, -0.04);
    hairWave.castShadow = true;
    headGroup.add(hairWave);

    [-0.036, 0.0, 0.034].forEach((hx, idx) => {
      const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.068, 4, 8), matHair);
      lock.rotation.set(Math.PI * 0.46, idx === 1 ? -0.08 : 0.10 * (idx === 0 ? -1 : 1), 0);
      lock.position.set(hx, 0.180 + (idx === 1 ? 0.006 : 0), 0.018);
      headGroup.add(lock);
    });

    // Neat tapered sideburns seamlessly joining hairCap & hairBack behind temples
    ([-0.078, 0.078] as const).forEach((sx) => {
      const sideburn = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.046, 0.030), matHair);
      sideburn.position.set(sx, 0.098, 0.002);
      headGroup.add(sideburn);
    });

    this.torsoPivot.add(headGroup);

    // Helper: sculpted human hand (palm + thumb + curled finger wedge)
    const buildHand = (sideSign: -1 | 1): THREE.Mesh => {
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.062, 0.026), matSkin);
      palm.castShadow = true;
      const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.038, 0.020), matSkin);
      fingers.position.set(0, -0.040, 0.008);
      fingers.rotation.x = 0.28;
      palm.add(fingers);
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.024, 4, 6), matSkin);
      thumb.position.set(-sideSign * 0.024, -0.006, 0.014);
      thumb.rotation.set(0.35, 0, sideSign * 0.45);
      palm.add(thumb);
      return palm;
    };

    // --- 3. Seamless Jointed Arms (Deltoid cap -> tapered sleeve -> rounded elbow -> cuff -> sculpted hand) ---
    const buildArm = (sideSign: -1 | 1): { arm: THREE.Group; forearm: THREE.Group; hand: THREE.Mesh } => {
      const arm = new THREE.Group();
      arm.rotation.order = 'YXZ';
      arm.position.set(sideSign * 0.172, 0.295, -0.004);

      const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.053, 12, 10), matJacket);
      deltoid.scale.set(1.02, 1.08, 0.96);
      deltoid.castShadow = true;
      arm.add(deltoid);

      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.041, 0.205, 12), matJacket);
      upper.position.y = -0.105;
      upper.castShadow = true;
      arm.add(upper);

      const forearm = new THREE.Group();
      forearm.position.set(0, -0.205, 0);

      // Seamless elbow sphere prevents pinched marionette dent when bending
      const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.041, 10, 8), matJacket);
      elbowCap.castShadow = true;
      forearm.add(elbowCap);

      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.031, 0.175, 12), matJacket);
      lower.position.y = -0.088;
      lower.castShadow = true;
      forearm.add(lower);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.029, 0.028, 12), matJacketDark);
      cuff.position.y = -0.175;
      forearm.add(cuff);

      // Brushed silver wristwatch on left wrist
      if (sideSign === -1) {
        const watchBand = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.005, 6, 12), matLeather);
        watchBand.rotation.x = Math.PI / 2;
        watchBand.position.y = -0.194;
        forearm.add(watchBand);
        const watchFace = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 10), matMetal);
        watchFace.rotation.z = Math.PI / 2;
        watchFace.position.set(-0.026, -0.194, 0.004);
        forearm.add(watchFace);
      }

      const hand = buildHand(sideSign);
      hand.position.set(0, -0.215, 0);
      forearm.add(hand);

      arm.add(forearm);
      return { arm, forearm, hand };
    };

    const leftArm = buildArm(-1);
    this.leftArmPivot = leftArm.arm;
    this.leftForearmPivot = leftArm.forearm;
    this.leftHandMesh = leftArm.hand;

    // Slim Forensic Case Clipboard (shown only inside the mission building)
    const clipGroup = new THREE.Group();
    clipGroup.name = 'clipboardGroup';
    clipGroup.visible = false;
    this.clipboardGroup = clipGroup;
    const clipBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.145, 0.20, 0.014),
      new THREE.MeshStandardMaterial({ color: 0xB45309, roughness: 0.45 })
    );
    clipBoard.castShadow = true;
    clipGroup.add(clipBoard);
    const clipPaper = new THREE.Mesh(
      new THREE.BoxGeometry(0.122, 0.168, 0.018),
      new THREE.MeshBasicMaterial({ color: 0xF8FAFC })
    );
    clipGroup.add(clipPaper);
    const clipClamp = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.022, 0.024), matMetal);
    clipClamp.position.set(0, 0.090, 0.008);
    clipGroup.add(clipClamp);
    clipGroup.position.set(-0.015, -0.205, 0.095);
    clipGroup.rotation.set(-0.45, 0.28, 0);
    this.leftForearmPivot.add(clipGroup);
    this.torsoPivot.add(this.leftArmPivot);

    const rightArm = buildArm(1);
    this.rightArmPivot = rightArm.arm;
    this.rightForearmPivot = rightArm.forearm;
    this.rightHandMesh = rightArm.hand;

    // Brass Magnifying Glass (shown only inside the mission building)
    const magGroup = new THREE.Group();
    magGroup.name = 'magnifierGroup';
    magGroup.visible = false;
    this.magnifierGroup = magGroup;
    const magHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.010, 0.10, 8), matLeather);
    magHandle.rotation.x = Math.PI / 2;
    magHandle.position.set(0, -0.215, 0.05);
    magGroup.add(magHandle);
    const magRim = new THREE.Mesh(new THREE.TorusGeometry(0.040, 0.007, 8, 16), matBrass);
    magRim.position.set(0, -0.215, 0.125);
    magGroup.add(magRim);
    const magLens = new THREE.Mesh(new THREE.CircleGeometry(0.036, 14), lensMat);
    magLens.position.set(0, -0.215, 0.125);
    magGroup.add(magLens);
    this.rightForearmPivot.add(magGroup);

    // Detailed Detective Semi-Auto 9mm Pistol (toggled via [G])
    this.pistolGroup = this.buildPistolMesh();
    this.pistolGroup.position.set(0, -0.215, 0.02);
    this.pistolGroup.rotation.set(Math.PI * 0.5, 0, 0);
    this.pistolGroup.visible = false;
    this.rightForearmPivot.add(this.pistolGroup);
    this.torsoPivot.add(this.rightArmPivot);

    root.add(this.torsoPivot);

    // --- 4. Seamless Jointed Legs (Hip cap -> tapered jeans -> knee cap -> calf -> articulated ankle -> sneakers) ---
    const buildLeg = (xOffset: number, toeOut: number): { hip: THREE.Group; shin: THREE.Group; ankle: THREE.Group } => {
      const hip = new THREE.Group();
      hip.position.set(xOffset, 0.65, 0);
      hip.rotation.y = toeOut;

      const hipCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), matJeans);
      hipCap.castShadow = true;
      hip.add(hipCap);

      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.054, 0.30, 14), matJeans);
      thigh.position.y = -0.155;
      thigh.castShadow = true;
      hip.add(thigh);

      const shin = new THREE.Group();
      shin.position.set(0, -0.31, 0);

      // Rounded knee cap prevents pinched wooden-toy notch when bending knee
      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.054, 12, 10), matJeans);
      kneeCap.castShadow = true;
      shin.add(kneeCap);

      const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.042, 0.275, 14), matJeans);
      calf.position.y = -0.14;
      calf.castShadow = true;
      shin.add(calf);

      // Turned-up jean hem cuff above shoe collar
      const jeanCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.026, 12), matJacketDark);
      jeanCuff.position.y = -0.270;
      shin.add(jeanCuff);

      // Articulated Ankle Pivot for true heel-strike / flat-foot / toe-off roll physics
      const ankle = new THREE.Group();
      ankle.position.set(0, -0.305, 0);

      // Modern two-tone low-top sneaker (charcoal upper + crisp laces + side stripe + heel pull + white midsole)
      const shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, 0, 0.026);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.048, 0.145), matSneakerUpper);
      upper.position.set(0, 0.008, 0);
      upper.castShadow = true;
      shoeGroup.add(upper);
      const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.039, 10, 8), matSneakerUpper);
      toeCap.scale.set(1.0, 0.62, 1.05);
      toeCap.position.set(0, 0.002, 0.070);
      shoeGroup.add(toeCap);
      const heelTab = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.026, 0.014), matAccent);
      heelTab.position.set(0, 0.024, -0.072);
      shoeGroup.add(heelTab);
      [-0.040, 0.040].forEach((sx) => {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.010, 0.095), matSoleWhite);
        stripe.position.set(sx, 0.005, 0.006);
        stripe.rotation.x = 0.08;
        shoeGroup.add(stripe);
      });
      [0.015, 0.032, 0.049].forEach((lz) => {
        const lace = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.006, 0.007), matSoleWhite);
        lace.position.set(0, 0.033, lz);
        shoeGroup.add(lace);
      });
      const midsole = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.022, 0.180), matSoleWhite);
      midsole.position.set(0, -0.022, 0.015);
      midsole.castShadow = true;
      shoeGroup.add(midsole);
      const outsole = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.010, 0.182), matSoleDark);
      outsole.position.set(0, -0.035, 0.015);
      shoeGroup.add(outsole);

      ankle.add(shoeGroup);
      shin.add(ankle);

      hip.add(shin);
      return { hip, shin, ankle };
    };

    const leftLeg = buildLeg(-0.088, -0.08);
    this.leftLegPivot = leftLeg.hip;
    this.leftShinPivot = leftLeg.shin;
    this.leftAnklePivot = leftLeg.ankle;
    root.add(this.leftLegPivot);

    const rightLeg = buildLeg(0.088, 0.08);
    this.rightLegPivot = rightLeg.hip;
    this.rightShinPivot = rightLeg.shin;
    this.rightAnklePivot = rightLeg.ankle;
    root.add(this.rightLegPivot);

    // Contact Ground Shadow Disc
    this.shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.24, 18),
      new THREE.MeshBasicMaterial({ color: 0x0F172A, transparent: true, opacity: 0.28, depthWrite: false })
    );
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.012;
    root.add(this.shadowDisc);

    return root;
  }

  public jump() {
    this.jumpBufferTimer = 0.12;
    if (this.isGrounded || this.coyoteTimer > 0) {
      this.executeJump();
    }
  }

  private executeJump() {
    this.verticalVelocity = this.jumpForce;
    this.isGrounded = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    // Slight upward launch push compresses coat flaps down and lags head slightly
    this.squatVel = Math.min(this.squatVel, -0.55);
    this.coatPitchVel += 2.8;
    this.headLagVelY -= 0.18;
  }

  private bindInput() {
    window.addEventListener('keydown', (e) => {
      switch (e.code) {
        case 'KeyW': this.keys.w = true; break;
        case 'KeyS': this.keys.s = true; break;
        case 'KeyA': this.keys.a = true; break;
        case 'KeyD': this.keys.d = true; break;
        case 'ArrowUp': if (!this.ignoreArrows) this.keys.w = true; break;
        case 'ArrowDown': if (!this.ignoreArrows) this.keys.s = true; break;
        case 'ArrowLeft': if (!this.ignoreArrows) this.keys.a = true; break;
        case 'ArrowRight': if (!this.ignoreArrows) this.keys.d = true; break;
        case 'ShiftLeft': case 'ShiftRight': this.keys.shift = true; break;
        case 'Space':
          if (!this.keys.space) {
            this.jump();
          }
          this.keys.space = true;
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'KeyW': this.keys.w = false; break;
        case 'KeyS': this.keys.s = false; break;
        case 'KeyA': this.keys.a = false; break;
        case 'KeyD': this.keys.d = false; break;
        case 'ArrowUp': this.keys.w = false; break;
        case 'ArrowDown': this.keys.s = false; break;
        case 'ArrowLeft': this.keys.a = false; break;
        case 'ArrowRight': this.keys.d = false; break;
        case 'ShiftLeft': case 'ShiftRight': this.keys.shift = false; break;
        case 'Space': this.keys.space = false; break;
      }
    });
  }

  private loadModel(onLoaded?: () => void) {
    if (typeof window === 'undefined' || !window.location || !window.location.origin) {
      this.isReady = true;
      if (onLoaded) onLoaded();
      return;
    }

    const loader = new GLTFLoader();

    const onModelReady = (gltf: any) => {
      this.model = gltf.scene;
      this.group.add(this.model!);
      this.model!.rotation.y = Math.PI;
      this.proceduralRoot.visible = false;

      this.model!.traverse((obj: any) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.material) {
            obj.material.metalness = Math.min(obj.material.metalness ?? 0.1, 0.25);
            obj.material.roughness = Math.max(obj.material.roughness ?? 0.6, 0.5);
            if (obj.material.map) {
              obj.material.color.setHex(0xFFFFFF);
            }
          }
        }
      });

      let leftHandBone: any = null;
      let headBone: any = null;
      this.model!.traverse((child: any) => {
        if (child.isBone) {
          const name = child.name.toLowerCase();
          if (name.includes('lefthand') || (name.includes('hand') && name.includes('l'))) leftHandBone = child;
          if (name.includes('head')) headBone = child;
        }
      });

      const clipGroup = new THREE.Group();
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.22, 0.02),
        new THREE.MeshStandardMaterial({ color: 0xD97706, roughness: 0.4 })
      );
      clipGroup.add(board);
      const paper = new THREE.Mesh(
        new THREE.BoxGeometry(0.13, 0.18, 0.025),
        new THREE.MeshBasicMaterial({ color: 0xFFFFFF })
      );
      clipGroup.add(paper);
      clipGroup.position.set(0.08, 0.03, 0.10);
      clipGroup.rotation.set(0, Math.PI / 2, 0);

      if (leftHandBone) {
        leftHandBone.add(clipGroup);
      } else {
        this.group.add(clipGroup);
      }

      const glasses = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.04, 0.12),
        new THREE.MeshBasicMaterial({ color: 0x1E293B })
      );
      glasses.position.set(0, 0.10, 0.12);
      if (headBone) headBone.add(glasses);

      if (gltf.animations && gltf.animations.length > 0) {
        this.mixer = new THREE.AnimationMixer(this.model!);
        const anims: THREE.AnimationClip[] = gltf.animations;
        const nonTpose = anims.filter(c => !c.name.toLowerCase().includes('tpose') && !c.name.toLowerCase().includes('t-pose'));
        const findClip = (patterns: string[]): THREE.AnimationClip | undefined =>
          nonTpose.find(c => patterns.some(p => c.name.toLowerCase().includes(p.toLowerCase())));

        const idleClip = findClip(['idle', 'stand', 'wait']) || anims[0];
        const walkClip = findClip(['walk', 'stride', 'move']) || anims[3] || nonTpose[0] || anims[0];
        const runClip = findClip(['run', 'sprint', 'jog']) || anims[1] || nonTpose[0] || anims[0];

        this.actions = {
          Idle: this.mixer.clipAction(idleClip),
          Walk: this.mixer.clipAction(walkClip),
          Run: this.mixer.clipAction(runClip)
        };

        for (const key in this.actions) {
          const action = this.actions[key];
          action.enabled = true;
          action.setEffectiveTimeScale(1);
          action.setEffectiveWeight(key === 'Idle' ? 1 : 0);
          action.play();
        }
        this.currentAction = 'Idle';
      }

      this.isReady = true;
      if (onLoaded) onLoaded();
    };

    const tryLoadPaths = ['models/detective.glb', '/models/detective.glb'];
    const tryNext = (index: number) => {
      if (index >= tryLoadPaths.length) {
        this.isReady = true;
        if (onLoaded) onLoaded();
        return;
      }
      loader.load(tryLoadPaths[index], onModelReady, undefined, () => tryNext(index + 1));
    };

    tryNext(0);
  }

  public playAction(name: string, duration: number = 0.25) {
    if (this.currentAction === name || !this.actions[name]) return;
    const prev = this.actions[this.currentAction];
    const next = this.actions[name];

    next.enabled = true;
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.time = 0;

    if (prev) {
      prev.crossFadeTo(next, duration, true);
    } else {
      next.fadeIn(duration);
    }
    this.currentAction = name;
  }

  public update(
    delta: number,
    camera: THREE.Camera,
    colliders: BoundingBox2D[] = [],
    canMove: boolean = true,
    getGroundHeight?: (x: number, z: number, currentY?: number) => number
  ): THREE.Vector3 {
    const dt = Math.min(delta, 0.1);
    this._prevPos.copy(this.position);
    this.idleCycle += dt;

    if (canMove) {
      // 1. Screen-Relative Locomotion Vectors
      camera.getWorldDirection(this._camForward);
      this._camForward.y = 0;
      this._camForward.normalize();

      this._camRight.crossVectors(this._camForward, this.upVector).normalize();

      const inputZ = (this.keys.w ? 1 : 0) - (this.keys.s ? 1 : 0);
      const inputX = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
      const hasInput = inputX !== 0 || inputZ !== 0;

      let targetSpeed = 0;
      let moveDirX = 0;
      let moveDirZ = 0;

      if (hasInput) {
        this._moveDir
          .set(0, 0, 0)
          .addScaledVector(this._camForward, inputZ)
          .addScaledVector(this._camRight, inputX)
          .normalize();
        moveDirX = this._moveDir.x;
        moveDirZ = this._moveDir.z;
        targetSpeed = this.keys.shift ? this.runSpeed : this.walkSpeed;

        // Slope-aware hiking speed & posture adaptation on stairs and mountain terrain
        if (getGroundHeight && this.isGrounded) {
          const hHere = getGroundHeight(this.position.x, this.position.z, this.position.y);
          const hAhead = getGroundHeight(this.position.x + moveDirX * 0.6, this.position.z + moveDirZ * 0.6, this.position.y);
          const rawSlope = (hAhead - hHere) / 0.6;
          this.currentSlopeTan += (Math.max(-0.85, Math.min(0.85, rawSlope)) - this.currentSlopeTan) * Math.min(1.0, 12.0 * dt);
          if (this.currentSlopeTan > 0.20) {
            targetSpeed *= Math.max(0.45, 1.0 - (this.currentSlopeTan - 0.20) * 0.72);
          } else if (this.currentSlopeTan < -0.35) {
            // Slight controlled downhill footing speed adjustment
            targetSpeed *= Math.max(0.75, 1.0 + (this.currentSlopeTan + 0.35) * 0.35);
          }
        }
      } else {
        this.currentSlopeTan *= Math.max(0, 1.0 - 8.0 * dt);
      }

      // 2. Differentiated Momentum, Foot-Brake Deceleration & Air-Control Physics
      const prevSpeed = Math.hypot(this.velX, this.velZ);
      const targetVx = moveDirX * targetSpeed;
      const targetVz = moveDirZ * targetSpeed;
      const dotTurn = (hasInput && prevSpeed > 0.5)
        ? ((this.velX * moveDirX + this.velZ * moveDirZ) / prevSpeed)
        : 1.0;
      let accel = 11.0; // subtle air steering control
      if (this.isGrounded) {
        if (!hasInput) {
          accel = 19.0; // planted foot-braking deceleration
        } else if (dotTurn < -0.25) {
          accel = 28.0; // crisp high-traction cut / reversal
        } else {
          accel = 32.0; // punchy athletic acceleration
        }
      }
      const blend = Math.min(1.0, accel * dt);
      this.velX += (targetVx - this.velX) * blend;
      this.velZ += (targetVz - this.velZ) * blend;

      if (!hasInput && Math.hypot(this.velX, this.velZ) < 0.05) {
        this.velX = 0;
        this.velZ = 0;
      }

      const horizSpeed = Math.hypot(this.velX, this.velZ);
      const isMoving = horizSpeed > 0.15;
      const targetAction = isMoving ? (this.keys.shift && horizSpeed > this.walkSpeed * 1.15 ? 'Run' : 'Walk') : 'Idle';
      this.playAction(targetAction);

      if (horizSpeed > 0.001) {
        let nextX = this.position.x + this.velX * dt;
        let nextZ = this.position.z + this.velZ * dt;

        // Tighter anatomical human radius (0.26m) matches slim 0.36m shoulders for doorways & tight spaces
        const radius = 0.26;
        for (const b of colliders) {
          if (b.minY !== undefined && this.position.y < b.minY) continue;
          if (b.maxY !== undefined && this.position.y > b.maxY) continue;

          const minX = b.minX - radius;
          const maxX = b.maxX + radius;
          const minZ = b.minZ - radius;
          const maxZ = b.maxZ + radius;

          if (nextX > minX && nextX < maxX && nextZ > minZ && nextZ < maxZ) {
            const dL = nextX - minX, dR = maxX - nextX;
            const dB = nextZ - minZ, dT = maxZ - nextZ;
            const minD = Math.min(dL, dR, dB, dT);

            if (minD === dL) { nextX = minX; this.velX = Math.min(0, this.velX); }
            else if (minD === dR) { nextX = maxX; this.velX = Math.max(0, this.velX); }
            else if (minD === dB) { nextZ = minZ; this.velZ = Math.min(0, this.velZ); }
            else { nextZ = maxZ; this.velZ = Math.max(0, this.velZ); }
          }
        }

        this.position.x = Math.max(WORLD_BOUNDS.minX - 1, Math.min(WORLD_BOUNDS.maxX + 1, nextX));
        this.position.z = Math.max(WORLD_BOUNDS.minZ - 1, Math.min(WORLD_BOUNDS.maxZ + 1, nextZ));

        if (this.isPistolEquipped) {
          // Turn body smoothly to face the camera's horizontal aim direction (strafe-aiming when moving OR standing still)
          const aimBodyYaw = Math.atan2(this._camForward.x, this._camForward.z);
          this.targetRotation.setFromAxisAngle(this.upVector, aimBodyYaw);
          this.group.quaternion.slerp(this.targetRotation, Math.min(1.0, 22.0 * dt));
        } else if (hasInput) {
          const targetAngle = Math.atan2(moveDirX, moveDirZ);
          this.targetRotation.setFromAxisAngle(this.upVector, targetAngle);
          this.group.quaternion.slerp(this.targetRotation, Math.min(1.0, 16.0 * dt));
        }
      } else if (this.isActiveAiming()) {
        // When standing still and actively aiming (RMB hold or hip-fire burst), rotate smoothly toward camera aim
        const aimBodyYaw = Math.atan2(this._camForward.x, this._camForward.z);
        this.targetRotation.setFromAxisAngle(this.upVector, aimBodyYaw);
        this.group.quaternion.slerp(this.targetRotation, Math.min(1.0, 22.0 * dt));
      }

      // 3. Vertical Jump, Coyote Time, Jump Buffer, Variable Height & Spring-Damper Landing Suspension
      const wasGrounded = this.isGrounded;
      const prevVertVel = this.verticalVelocity;
      const groundY = getGroundHeight ? getGroundHeight(this.position.x, this.position.z, this.position.y) : 0.10;

      // Update coyote grace timer & buffered jump timer
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      if (wasGrounded) {
        this.coyoteTimer = 0.11;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }

      // Variable jump height: releasing Space early pulls the arc down slightly for tighter short hops
      const effGravity = (this.verticalVelocity > 0 && !this.keys.space)
        ? this.gravity * 1.55
        : this.gravity;
      this.verticalVelocity += effGravity * dt;
      let nextY = this.position.y + this.verticalVelocity * dt;

      // Smooth grounded step-up absorption over curbs & stair risers (<= 0.24m)
      const stepDelta = groundY - this.position.y;
      if (wasGrounded && this.verticalVelocity <= 0 && stepDelta > 0 && stepDelta <= 0.24) {
        nextY = groundY;
        this.verticalVelocity = 0;
        this.isGrounded = true;
        // Brief knee compression absorbs the curb/step riser smoothly
        this.squatVel += stepDelta * 3.8;
      } else if (nextY <= groundY) {
        nextY = groundY;
        if (!wasGrounded && prevVertVel < -1.8) {
          const impact = Math.min(1.0, Math.abs(prevVertVel) / 11.5);
          this.squatVel += 1.9 * impact;
          this.coatPitchVel += 4.2 * impact;
          this.headLagVelY += 0.28 * impact;
        }
        this.verticalVelocity = 0;
        this.isGrounded = true;
        // Fire buffered jump immediately on touchdown!
        if (this.jumpBufferTimer > 0) {
          this.executeJump();
        }
      } else {
        this.isGrounded = false;
      }
      this.position.y = nextY;

      // Critically damped spring-damper vertical body suspension (zero snappy linear reset!)
      const squatK = 145.0;
      const squatDamp = 16.5;
      const squatForce = -squatK * this.landingSquat - squatDamp * this.squatVel;
      this.squatVel += squatForce * dt;
      this.landingSquat += this.squatVel * dt;
      this.landingSquat = Math.max(-0.04, Math.min(0.18, this.landingSquat));

      // Subtle vertical head inertia lag spring
      const headForce = -130.0 * this.headLagY - 15.0 * this.headLagVelY;
      this.headLagVelY += headForce * dt;
      this.headLagY = Math.max(-0.032, Math.min(0.032, this.headLagY + this.headLagVelY * dt));

      // 4. Organic Human Animation & Secondary Physics (Contrapposto Idle, Turn Bank, Accel Lean, Fluid Stride)
      if (this.proceduralRoot.visible && !this.isRidingMoto) {
        const speedRatio = Math.min(1.0, horizSpeed / this.runSpeed);
        const curBodyYaw = Math.atan2(
          2 * (this.group.quaternion.w * this.group.quaternion.y + this.group.quaternion.x * this.group.quaternion.z),
          1 - 2 * (this.group.quaternion.y * this.group.quaternion.y + this.group.quaternion.x * this.group.quaternion.x)
        );
        let dYaw = curBodyYaw - this.prevBodyYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        this.prevBodyYaw = curBodyYaw;
        const yawVel = dt > 0.001 ? Math.max(-8, Math.min(8, dYaw / dt)) : 0;
        const horizAccel = dt > 0.001 ? (horizSpeed - this.prevHorizSpeed) / dt : 0;
        this.prevHorizSpeed = horizSpeed;

        // Bank into turns when jogging/sprinting & pitch subtly on acceleration/braking
        const targetTurnRoll = isMoving && this.isGrounded
          ? Math.max(-0.14, Math.min(0.14, yawVel * 0.024 * speedRatio))
          : 0;
        const targetAccelPitch = this.isGrounded
          ? Math.max(-0.10, Math.min(0.12, horizAccel * 0.008))
          : 0;
        this.turnRoll += (targetTurnRoll - this.turnRoll) * Math.min(1.0, 10.0 * dt);
        this.accelPitch += (targetAccelPitch - this.accelPitch) * Math.min(1.0, 9.0 * dt);

        this.proceduralRoot.position.y = -this.landingSquat;
        this.proceduralRoot.rotation.z = this.turnRoll * 0.45;

        if (!this.isGrounded) {
          // Athletic airborne jump tuck with dynamic arm balance
          const airBlend = Math.min(1.0, 10.0 * dt);
          const rising = this.verticalVelocity > 0;
          if (this.torsoPivot) {
            this.torsoPivot.rotation.set((rising ? 0.14 : 0.22), 0, 0);
            this.torsoPivot.position.y = 0.72;
          }
          if (this.leftLegPivot) this.leftLegPivot.rotation.x += ((rising ? -0.52 : -0.36) - this.leftLegPivot.rotation.x) * airBlend;
          if (this.rightLegPivot) this.rightLegPivot.rotation.x += ((rising ? -0.18 : -0.44) - this.rightLegPivot.rotation.x) * airBlend;
          if (this.leftShinPivot) this.leftShinPivot.rotation.x += ((rising ? 0.78 : 0.52) - this.leftShinPivot.rotation.x) * airBlend;
          if (this.rightShinPivot) this.rightShinPivot.rotation.x += ((rising ? 0.42 : 0.72) - this.rightShinPivot.rotation.x) * airBlend;
          // Natural airborne toe-point on ankles
          if (this.leftAnklePivot) this.leftAnklePivot.rotation.x += ((rising ? 0.34 : -0.10) - this.leftAnklePivot.rotation.x) * airBlend;
          if (this.rightAnklePivot) this.rightAnklePivot.rotation.x += ((rising ? 0.28 : -0.14) - this.rightAnklePivot.rotation.x) * airBlend;
          if (this.rightArmPivot) {
            this.rightArmPivot.rotation.x += (0.38 - this.rightArmPivot.rotation.x) * airBlend;
            this.rightArmPivot.rotation.z += (0.28 - this.rightArmPivot.rotation.z) * airBlend;
          }
          if (this.leftArmPivot) {
            this.leftArmPivot.rotation.x += (-0.42 - this.leftArmPivot.rotation.x) * airBlend;
            this.leftArmPivot.rotation.z += (-0.28 - this.leftArmPivot.rotation.z) * airBlend;
          }
          if (this.rightForearmPivot) this.rightForearmPivot.rotation.x += (-0.55 - this.rightForearmPivot.rotation.x) * airBlend;
          if (this.leftForearmPivot) this.leftForearmPivot.rotation.x += (-0.55 - this.leftForearmPivot.rotation.x) * airBlend;
          if (this.headGroup) this.headGroup.rotation.set(rising ? -0.10 : 0.08, 0, 0);
          this.proceduralRoot.position.x *= (1 - airBlend);
        } else if (isMoving) {
          const isSprinting = this.keys.shift || speedRatio > 0.72;
          const slopeUp = Math.max(0, this.currentSlopeTan);
          const slopeDown = Math.max(0, -this.currentSlopeTan);
          const freq = (isSprinting ? 13.8 : 9.4) * (1.0 - slopeUp * 0.16);
          this.walkCycle += freq * dt;
          const amp = (0.34 + speedRatio * 0.40) * (1.0 + slopeUp * 0.18 - slopeDown * 0.12);
          const swing = Math.sin(this.walkCycle) * amp;
          const bob = Math.abs(Math.sin(this.walkCycle)) * (isSprinting ? 0.042 : 0.026) * (1.0 + slopeUp * 0.22);
          const hipSway = Math.cos(this.walkCycle) * (isSprinting ? 0.016 : 0.012);
          const torsoTwist = Math.cos(this.walkCycle) * (isSprinting ? 0.14 : 0.08);

          this.proceduralRoot.position.x += (hipSway - this.proceduralRoot.position.x) * Math.min(1.0, 12.0 * dt);

          // Hip stride + slope-adapted knee lift + realistic heel-strike / recovery bend
          if (this.leftLegPivot) this.leftLegPivot.rotation.set(swing - slopeUp * 0.22, -0.06, -0.02);
          if (this.rightLegPivot) this.rightLegPivot.rotation.set(-swing - slopeUp * 0.22, 0.06, 0.02);
          if (this.leftShinPivot) {
            this.leftShinPivot.rotation.x = Math.max(0.05, Math.sin(this.walkCycle - 0.90) * (isSprinting ? 0.78 : 0.56) + (isSprinting ? 0.36 : 0.24) + slopeUp * 0.28);
          }
          if (this.rightShinPivot) {
            this.rightShinPivot.rotation.x = Math.max(0.05, Math.sin(-this.walkCycle - 0.90) * (isSprinting ? 0.78 : 0.56) + (isSprinting ? 0.36 : 0.24) + slopeUp * 0.28);
          }
          // Articulated ankle roll: toes lift on heel-strike & push off on rear toe-off
          if (this.leftAnklePivot) {
            this.leftAnklePivot.rotation.x = Math.sin(this.walkCycle + 0.65) * (isSprinting ? 0.36 : 0.24);
          }
          if (this.rightAnklePivot) {
            this.rightAnklePivot.rotation.x = Math.sin(-this.walkCycle + 0.65) * (isSprinting ? 0.36 : 0.24);
          }

          // Natural relaxed arm swing with slight outward shoulder clearance (never scraping torso)
          const armSwingAmp = isSprinting ? 1.05 : 0.85;
          const baseElbow = isSprinting ? -0.78 : -0.26;
          if (this.rightArmPivot) {
            this.rightArmPivot.rotation.set(-swing * armSwingAmp, 0, 0.09 + speedRatio * 0.05);
          }
          if (this.rightForearmPivot) {
            this.rightForearmPivot.rotation.x = baseElbow - Math.max(0, swing) * 0.36;
          }
          if (this.isInMissionBuilding) {
            if (this.leftArmPivot) this.leftArmPivot.rotation.set(swing * 0.32 - 0.18, 0, -0.09);
            if (this.leftForearmPivot) this.leftForearmPivot.rotation.x = -0.52;
          } else {
            if (this.leftArmPivot) {
              this.leftArmPivot.rotation.set(swing * armSwingAmp, 0, -0.09 - speedRatio * 0.05);
            }
            if (this.leftForearmPivot) {
              this.leftForearmPivot.rotation.x = baseElbow - Math.max(0, -swing) * 0.36;
            }
          }

          // Counter-rotating torso + slope lean + dynamic forward lean + spring squat + stride bob
          if (this.torsoPivot) {
            this.torsoPivot.rotation.set(
              0.04 + speedRatio * 0.16 + this.accelPitch + this.currentSlopeTan * 0.26,
              torsoTwist,
              this.turnRoll * 0.75 + Math.cos(this.walkCycle) * 0.025
            );
            this.torsoPivot.position.y = 0.72 + bob - this.landingSquat;
          }
          // Counter-stabilized head gaze with vertical inertia lag
          if (this.headGroup) {
            this.headGroup.position.y = 0.425 + this.headLagY;
            this.headGroup.rotation.set(
              -0.05 - speedRatio * 0.08 - this.currentSlopeTan * 0.14,
              -torsoTwist * 0.72,
              -this.turnRoll * 0.45
            );
          }
        } else {
          // Relaxed natural contrapposto idle (shifts weight between legs, soft elbows, breathing, glances)
          const rest = Math.min(1.0, 8.5 * dt);
          const breath = Math.sin(this.idleCycle * 1.85);
          const shift = Math.sin(this.idleCycle * 0.42); // Slow organic weight transfer
          const glance = Math.sin(this.idleCycle * 0.55) * Math.max(0, Math.sin(this.idleCycle * 0.21));
          const leftSoft = Math.max(0, shift);
          const rightSoft = Math.max(0, -shift);

          this.proceduralRoot.position.x += (shift * 0.018 - this.proceduralRoot.position.x) * rest;

          // Asymmetric relaxed stance: slight outward angle + soft resting bend on unloaded knee
          if (this.leftLegPivot) {
            this.leftLegPivot.rotation.x += ((-0.07 * leftSoft) - this.leftLegPivot.rotation.x) * rest;
            this.leftLegPivot.rotation.y += (-0.11 - this.leftLegPivot.rotation.y) * rest;
            this.leftLegPivot.rotation.z += ((-0.045 - 0.015 * shift) - this.leftLegPivot.rotation.z) * rest;
          }
          if (this.rightLegPivot) {
            this.rightLegPivot.rotation.x += ((-0.07 * rightSoft) - this.rightLegPivot.rotation.x) * rest;
            this.rightLegPivot.rotation.y += (0.11 - this.rightLegPivot.rotation.y) * rest;
            this.rightLegPivot.rotation.z += ((0.045 - 0.015 * shift) - this.rightLegPivot.rotation.z) * rest;
          }
          if (this.leftShinPivot) {
            this.leftShinPivot.rotation.x += ((0.04 + 0.14 * leftSoft) - this.leftShinPivot.rotation.x) * rest;
          }
          if (this.rightShinPivot) {
            this.rightShinPivot.rotation.x += ((0.04 + 0.14 * rightSoft) - this.rightShinPivot.rotation.x) * rest;
          }
          if (this.leftAnklePivot) {
            this.leftAnklePivot.rotation.x += (0 - this.leftAnklePivot.rotation.x) * rest;
          }
          if (this.rightAnklePivot) {
            this.rightAnklePivot.rotation.x += (0 - this.rightAnklePivot.rotation.x) * rest;
          }

          // Relaxed natural arms hanging slightly away from hips with gentle elbow bend (NOT soldier-stiff!)
          const armBreath = breath * 0.025;
          if (this.rightArmPivot) {
            this.rightArmPivot.rotation.x += ((-0.05 + armBreath) - this.rightArmPivot.rotation.x) * rest;
            this.rightArmPivot.rotation.z += ((0.11 + 0.015 * breath) - this.rightArmPivot.rotation.z) * rest;
          }
          if (this.rightForearmPivot) {
            this.rightForearmPivot.rotation.x += ((-0.22 - armBreath * 0.8) - this.rightForearmPivot.rotation.x) * rest;
          }
          if (this.leftArmPivot) {
            const targetLArmX = this.isInMissionBuilding ? -0.14 + armBreath : -0.05 - armBreath * 0.6;
            this.leftArmPivot.rotation.x += (targetLArmX - this.leftArmPivot.rotation.x) * rest;
            this.leftArmPivot.rotation.z += ((-0.11 - 0.015 * breath) - this.leftArmPivot.rotation.z) * rest;
          }
          const leftIdleBend = this.isInMissionBuilding ? -0.44 : -0.22 + armBreath * 0.5;
          if (this.leftForearmPivot) {
            this.leftForearmPivot.rotation.x += (leftIdleBend - this.leftForearmPivot.rotation.x) * rest;
          }

          // Natural torso breathing, slight shoulder counter-tilt & relaxed posture
          if (this.torsoPivot) {
            this.torsoPivot.rotation.x += ((0.02 + breath * 0.014 + this.accelPitch) - this.torsoPivot.rotation.x) * rest;
            this.torsoPivot.rotation.y += ((shift * 0.045) - this.torsoPivot.rotation.y) * rest;
            this.torsoPivot.rotation.z += ((-shift * 0.028) - this.torsoPivot.rotation.z) * rest;
            this.torsoPivot.position.y = 0.72 + breath * 0.011 - this.landingSquat;
          }
          // Subtle attentive street scan head glance + landing inertia lag
          if (this.headGroup) {
            this.headGroup.position.y = 0.425 + this.headLagY;
            this.headGroup.rotation.x += ((breath * 0.018 - 0.01) - this.headGroup.rotation.x) * rest;
            this.headGroup.rotation.y += ((glance * 0.28 - shift * 0.03) - this.headGroup.rotation.y) * rest;
            this.headGroup.rotation.z += ((shift * 0.02) - this.headGroup.rotation.z) * rest;
          }
        }

        // 2nd-order damped spring cloth physics on rear/side jacket tails (speed billow + turn whip + jump lift)
        const targetCoatPitch =
          Math.min(0.46, speedRatio * 0.34 + (isMoving ? Math.abs(Math.sin(this.walkCycle)) * 0.07 : 0)) +
          (!this.isGrounded ? Math.max(-0.18, Math.min(0.42, -this.verticalVelocity * 0.065)) : 0) +
          Math.max(0, -this.accelPitch * 1.4);
        const targetCoatSway = Math.max(-0.28, Math.min(0.28, -this.turnRoll * 1.55));
        const cK = 56.0;
        const cDamp = 9.5;
        this.coatPitchVel += ((targetCoatPitch - this.coatPitch) * cK - this.coatPitchVel * cDamp) * dt;
        this.coatPitch = Math.max(-0.15, Math.min(0.75, this.coatPitch + this.coatPitchVel * dt));
        this.coatSwayVel += ((targetCoatSway - this.coatSway) * cK - this.coatSwayVel * cDamp) * dt;
        this.coatSway = Math.max(-0.32, Math.min(0.32, this.coatSway + this.coatSwayVel * dt));
        if (this.coatFlapL) {
          this.coatFlapL.rotation.set(this.coatPitch, 0, this.coatSway - (isMoving ? Math.sin(this.walkCycle) * 0.04 * speedRatio : 0));
        }
        if (this.coatFlapR) {
          this.coatFlapR.rotation.set(this.coatPitch, 0, this.coatSway + (isMoving ? Math.sin(this.walkCycle) * 0.04 * speedRatio : 0));
        }

        if (this.isPistolEquipped) {
          this.aimSwayTime += dt;
          this.pistolRecoil = Math.max(0, this.pistolRecoil - dt * 8.5);
          this.hipFireHoldTimer = Math.max(0, this.hipFireHoldTimer - dt);
          this.applyPistolAimPose(camera, dt, undefined, isMoving);
        } else if (this.meleeTimer > 0) {
          this.applyMeleePose(dt);
        } else if (this.fightGuardTimer > 0) {
          this.fightGuardTimer = Math.max(0, this.fightGuardTimer - dt);
          const g = Math.min(1, this.fightGuardTimer * 3.0);
          const bob = Math.sin(this.idleCycle * 4.5) * 0.03 * g;
          if (this.torsoPivot) {
            this.torsoPivot.rotation.set(0.09 * g, -0.26 * g, 0, 'YXZ');
            this.torsoPivot.position.y = 0.72 - 0.02 * g + bob * 0.25;
          }
          if (this.headGroup) {
            this.headGroup.rotation.set(-0.06 * g, 0.22 * g, 0, 'YXZ');
          }
          // High tight boxer's guard: elbows tucked to ribs, fists up by cheekbones (no tray-carrying T-Rex arms!)
          if (this.leftArmPivot) {
            this.leftArmPivot.rotation.order = 'YXZ';
            this.leftArmPivot.rotation.set((-0.48 + bob) * g, 0.28 * g, -0.18 * g);
          }
          if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(-1.78 * g, 0.22 * g, 0);
          if (this.rightArmPivot) {
            this.rightArmPivot.rotation.order = 'YXZ';
            this.rightArmPivot.rotation.set((-0.56 - bob) * g, -0.32 * g, 0.20 * g);
          }
          if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(-1.86 * g, -0.24 * g, 0);
        }
        if (this.hitRecoilTimer > 0) {
          this.hitRecoilTimer = Math.max(0, this.hitRecoilTimer - dt);
          const rec = Math.sin((this.hitRecoilTimer / 0.26) * Math.PI);
          if (this.torsoPivot) this.torsoPivot.rotation.x -= 0.34 * rec;
          if (this.headGroup) this.headGroup.rotation.x -= 0.24 * rec;
          this.position.x += this.hitRecoilX * dt * rec;
          this.position.z += this.hitRecoilZ * dt * rec;
        }

        if (this.shadowDisc) {
          this.shadowDisc.visible = true;
          const groundGap = Math.max(0, this.position.y - groundY);
          const sScale = Math.max(0.55, 1.0 - groundGap * 0.22);
          this.shadowDisc.scale.set(sScale, sScale, 1);
          this.shadowDisc.position.y = 0.012 - groundGap;
          const sm = this.shadowDisc.material as THREE.MeshBasicMaterial;
          sm.opacity = Math.max(0.08, 0.28 - groundGap * 0.09);
        }
      }
    } else {
      this.playAction('Idle');
    }

    this.group.position.copy(this.position);

    if (this.mixer) {
      this.mixer.update(delta);
    }

    return this.position.clone().sub(this._prevPos);
  }

  public getForwardDirection(): THREE.Vector3 {
    return new THREE.Vector3(0, 0, 1).applyQuaternion(this.group.quaternion);
  }

  public setPosition(x: number, y: number, z: number) {
    this.position.set(x, y, z);
    this.velX = 0;
    this.velZ = 0;
    this.group.position.copy(this.position);
    if (this.shadowDisc) {
      this.shadowDisc.position.y = 0.012;
      this.shadowDisc.scale.set(1, 1, 1);
    }
  }

  /**
   * Solves analytic 2-bone arm IK in torsoPivot local space so the hand lands directly on targetGripLocal.
   */
  private solveTwoBoneArmIK(
    armPivot: THREE.Group,
    forearmPivot: THREE.Group,
    targetGripLocal: THREE.Vector3,
    elbowOutSign: number
  ) {
    const upperLen = 0.205;
    const lowerLen = 0.215;
    const shoulder = armPivot.position;
    const toTarget = new THREE.Vector3().subVectors(targetGripLocal, shoulder);
    const rawDist = toTarget.length();
    if (rawDist < 1e-4) return;

    const u = toTarget.clone().divideScalar(rawDist);
    const maxReach = upperLen + lowerLen - 0.003;
    const minReach = Math.abs(upperLen - lowerLen) + 0.02;
    const d = Math.max(minReach, Math.min(maxReach, rawDist));

    const cosAlpha = Math.max(
      -1,
      Math.min(1, (upperLen * upperLen + d * d - lowerLen * lowerLen) / (2 * upperLen * d))
    );
    const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

    const cosBeta = Math.max(
      -1,
      Math.min(1, (upperLen * upperLen + lowerLen * lowerLen - d * d) / (2 * upperLen * lowerLen))
    );
    const elbowBend = Math.PI - Math.acos(cosBeta); // >= 0, negative X rotation bends -Y forearm toward +Z

    // Pole vector pushes elbow naturally outward, slightly downward and backward
    const pole = new THREE.Vector3(elbowOutSign * 0.55, -0.55, -0.62).normalize();
    const bendDir = pole.clone().addScaledVector(u, -pole.dot(u));
    if (bendDir.lengthSq() < 1e-6) {
      bendDir.set(elbowOutSign, -1, 0);
    }
    bendDir.normalize();

    const upperDir = u.clone().multiplyScalar(cosAlpha).addScaledVector(bendDir, sinAlpha).normalize();
    const clampedTarget = shoulder.clone().addScaledVector(u, d);
    const elbowPos = shoulder.clone().addScaledVector(upperDir, upperLen);
    const lowerDir = new THREE.Vector3().subVectors(clampedTarget, elbowPos).normalize();

    // Build orthonormal basis for armPivot: -Y aligns with upperDir, +Z lies in bend plane toward lowerDir
    const localY = upperDir.clone().negate();
    const localZ = lowerDir.clone().addScaledVector(upperDir, -lowerDir.dot(upperDir));
    if (localZ.lengthSq() < 1e-6) {
      localZ.copy(bendDir).negate();
    } else {
      localZ.normalize();
    }
    const localX = new THREE.Vector3().crossVectors(localY, localZ).normalize();
    localZ.crossVectors(localX, localY).normalize();

    const rotMat = new THREE.Matrix4().makeBasis(localX, localY, localZ);
    armPivot.quaternion.setFromRotationMatrix(rotMat);
    forearmPivot.rotation.set(-elbowBend, 0, 0);
  }

  /**
   * Two-handed crouch-and-heave animation for picking up a fallen motorcycle off the ground.
   */
  public setBikePickupPose(
    active: boolean,
    progress: number = 0,
    standPos?: THREE.Vector3,
    lookHeading: number = 0
  ) {
    if (!active || !standPos) {
      this.proceduralRoot.position.set(0, 0, 0);
      this.proceduralRoot.rotation.set(0, 0, 0);
      if (this.torsoPivot) this.torsoPivot.rotation.set(0, 0, 0);
      if (this.headGroup) this.headGroup.rotation.set(0, 0, 0);
      if (this.leftLegPivot) this.leftLegPivot.rotation.set(0, 0, 0);
      if (this.rightLegPivot) this.rightLegPivot.rotation.set(0, 0, 0);
      if (this.leftShinPivot) this.leftShinPivot.rotation.set(0, 0, 0);
      if (this.rightShinPivot) this.rightShinPivot.rotation.set(0, 0, 0);
      if (this.leftArmPivot) this.leftArmPivot.rotation.set(0, 0, 0);
      if (this.rightArmPivot) this.rightArmPivot.rotation.set(0, 0, 0);
      if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(0, 0, 0);
      if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(0, 0, 0);
      this.syncInvestigationPropsVisibility();
      return;
    }

    const p = Math.max(0, Math.min(1, progress));
    this.position.copy(standPos);
    this.velX = 0;
    this.velZ = 0;
    this.group.position.copy(standPos);
    this.group.rotation.set(0, lookHeading, 0);
    if (this.clipboardGroup) this.clipboardGroup.visible = false;
    if (this.magnifierGroup) this.magnifierGroup.visible = false;

    // 0.0..0.30: crouch & reach down; 0.30..0.88: heave upright; 0.88..1.0: settle
    let crouch = 0;
    let armReach = 0;
    let elbowBend = 0;
    if (p < 0.30) {
      const t = p / 0.30;
      crouch = t * t * (3 - 2 * t);
      armReach = crouch;
      elbowBend = 0.35 * crouch;
    } else if (p < 0.88) {
      const t = (p - 0.30) / 0.58;
      const eased = t * t * (3 - 2 * t);
      crouch = 1 - eased;
      armReach = 1 - 0.55 * eased;
      elbowBend = 0.35 + 0.55 * Math.sin(t * Math.PI);
    } else {
      const t = (p - 0.88) / 0.12;
      armReach = 0.45 * (1 - t);
      elbowBend = 0.35 * (1 - t);
    }

    this.proceduralRoot.position.set(0, -0.26 * crouch, 0);
    if (this.torsoPivot) this.torsoPivot.rotation.set(0.76 * crouch, 0, 0, 'YXZ');
    if (this.headGroup) this.headGroup.rotation.set(-0.42 * crouch, 0, 0, 'YXZ');
    if (this.leftLegPivot) this.leftLegPivot.rotation.set(-0.82 * crouch, 0, -0.10 * crouch);
    if (this.rightLegPivot) this.rightLegPivot.rotation.set(-0.82 * crouch, 0, 0.10 * crouch);
    if (this.leftShinPivot) this.leftShinPivot.rotation.set(1.22 * crouch, 0, 0);
    if (this.rightShinPivot) this.rightShinPivot.rotation.set(1.22 * crouch, 0, 0);
    if (this.leftArmPivot) this.leftArmPivot.rotation.set(-1.18 * armReach, 0.12 * armReach, 0);
    if (this.rightArmPivot) this.rightArmPivot.rotation.set(-1.18 * armReach, -0.12 * armReach, 0);
    if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(-elbowBend, 0, 0);
    if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(-elbowBend, 0, 0);
  }

  /**
   * Leg-swing mount/dismount animation (progress 0 = standing on left side, 1 = seated astride bike).
   * Play 0 -> 1 to mount, and 1 -> 0 to dismount smoothly.
   */
  public setBikeMountPose(
    active: boolean,
    progress: number = 0,
    bikePos?: THREE.Vector3,
    heading: number = 0,
    rideStyle: 'scrambler' | 'sportbike' = 'scrambler'
  ) {
    if (!active || !bikePos) {
      this.proceduralRoot.position.set(0, 0, 0);
      this.proceduralRoot.rotation.set(0, 0, 0);
      if (this.torsoPivot) this.torsoPivot.rotation.set(0, 0, 0);
      if (this.headGroup) this.headGroup.rotation.set(0, 0, 0);
      if (this.leftLegPivot) this.leftLegPivot.rotation.set(0, 0, 0);
      if (this.rightLegPivot) this.rightLegPivot.rotation.set(0, 0, 0);
      if (this.leftShinPivot) this.leftShinPivot.rotation.set(0, 0, 0);
      if (this.rightShinPivot) this.rightShinPivot.rotation.set(0, 0, 0);
      if (this.leftArmPivot) this.leftArmPivot.rotation.set(0, 0, 0);
      if (this.rightArmPivot) this.rightArmPivot.rotation.set(0, 0, 0);
      if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(0, 0, 0);
      if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(0, 0, 0);
      this.syncInvestigationPropsVisibility();
      if (this.shadowDisc) this.shadowDisc.visible = true;
      return;
    }

    const p = Math.max(0, Math.min(1, progress));
    const isSport = rideStyle === 'sportbike';
    const seatT = p * p * (3 - 2 * p);
    const swingT = Math.max(0, Math.min(1, (p - 0.12) / 0.76));
    const swingArc = Math.sin(swingT * Math.PI);

    // Slide laterally from left side of bike (+0.74m) onto saddle center (0m)
    const localX = 0.74 * (1 - seatT);
    const localZ = -0.14 + (isSport ? 0.03 : 0) * seatT;
    const cosH = Math.cos(heading);
    const sinH = Math.sin(heading);
    const wx = bikePos.x + localX * cosH + localZ * sinH;
    const wz = bikePos.z - localX * sinH + localZ * cosH;
    const wy = bikePos.y;

    this.position.set(wx, wy, wz);
    this.velX = 0;
    this.velZ = 0;
    this.group.position.set(wx, wy, wz);
    // Rotate from facing bike (-1.15 rad) to facing forward along heading
    this.group.rotation.set(0, heading - 1.15 * (1 - seatT), 0, 'YXZ');

    this.proceduralRoot.position.set(0, 0.16 * swingArc + 0.14 * seatT, 0);
    this.proceduralRoot.rotation.set(0, 0, 0);
    if (this.shadowDisc) this.shadowDisc.visible = seatT < 0.5;
    if (this.clipboardGroup) this.clipboardGroup.visible = false;
    if (this.magnifierGroup) this.magnifierGroup.visible = false;

    const targetTorsoPitch = isSport ? 0.72 : 0.50;
    const thighPitch = isSport ? -0.96 : -0.84;
    const shinBend = isSport ? 1.52 : 1.30;

    if (this.torsoPivot) this.torsoPivot.rotation.set(targetTorsoPitch * seatT + 0.18 * swingArc, 0, 0, 'YXZ');
    if (this.headGroup) this.headGroup.rotation.set(-targetTorsoPitch * 0.78 * seatT, 0, 0, 'YXZ');

    // Left leg stays planted on ground early then tucks onto left peg
    if (this.leftLegPivot) this.leftLegPivot.rotation.set(thighPitch * seatT, 0, -0.25 * seatT);
    if (this.leftShinPivot) this.leftShinPivot.rotation.set(shinBend * seatT, 0, 0);

    // Right leg swings high out & over the rear saddle
    if (this.rightLegPivot) {
      this.rightLegPivot.rotation.set(
        thighPitch * seatT - 0.65 * swingArc,
        0,
        0.25 * seatT + 0.92 * swingArc
      );
    }
    if (this.rightShinPivot) {
      this.rightShinPivot.rotation.set(shinBend * seatT + 1.15 * swingArc, 0, 0);
    }

    // Hands reach onto grips
    const armReach = Math.min(1, p * 1.35);
    if (this.leftArmPivot) this.leftArmPivot.rotation.set(-0.98 * armReach, 0.10 * armReach, 0);
    if (this.rightArmPivot) this.rightArmPivot.rotation.set(-0.98 * armReach, -0.10 * armReach, 0);
    if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(-0.35 * armReach, 0, 0);
    if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(-0.35 * armReach, 0, 0);
  }

  /**
   * Four-wheeler enter/exit animation (progress 0 = standing outside open driver door, 1 = seated in driver seat).
   * Play 0 -> 1 to enter, and 1 -> 0 to exit smoothly.
   */
  public setCarEnterPose(
    active: boolean,
    progress: number = 0,
    carPos?: THREE.Vector3,
    heading: number = 0,
    bodyType: 'sedan' | 'suv' | 'endeavour' | 'hatchback' = 'sedan',
    exitOffset: number = 1.75
  ) {
    if (!active || !carPos) {
      this.proceduralRoot.position.set(0, 0, 0);
      this.proceduralRoot.rotation.set(0, 0, 0);
      if (this.torsoPivot) this.torsoPivot.rotation.set(0, 0, 0);
      if (this.headGroup) this.headGroup.rotation.set(0, 0, 0);
      if (this.leftLegPivot) this.leftLegPivot.rotation.set(0, 0, 0);
      if (this.rightLegPivot) this.rightLegPivot.rotation.set(0, 0, 0);
      if (this.leftShinPivot) this.leftShinPivot.rotation.set(0, 0, 0);
      if (this.rightShinPivot) this.rightShinPivot.rotation.set(0, 0, 0);
      if (this.leftArmPivot) this.leftArmPivot.rotation.set(0, 0, 0);
      if (this.rightArmPivot) this.rightArmPivot.rotation.set(0, 0, 0);
      if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(0, 0, 0);
      if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(0, 0, 0);
      this.syncInvestigationPropsVisibility();
      if (this.shadowDisc) this.shadowDisc.visible = true;
      return;
    }

    const p = Math.max(0, Math.min(1, progress));
    // Wait briefly at doorway (0..0.18) while door swings open, then step/duck smoothly into cabin (0.18..0.88), then settle (0.88..1.0)
    const moveT = Math.max(0, Math.min(1, (p - 0.16) / 0.72));
    const seatT = moveT * moveT * (3 - 2 * moveT);
    const duckT = Math.max(0, Math.min(1, (p - 0.22) / 0.56));
    const duckArc = Math.sin(duckT * Math.PI);
    const stepT = Math.max(0, Math.min(1, (p - 0.18) / 0.45));
    const stepArc = Math.sin(stepT * Math.PI);

    // Body-specific driver seat coordinates matching vehicle builders
    let seatX = 0.32;
    let seatZ = 0.06;
    let seatRootY = -0.20;
    if (bodyType === 'hatchback') {
      seatX = 0.27;
      seatZ = -0.08;
      seatRootY = -0.22;
    } else if (bodyType === 'suv') {
      seatX = 0.35;
      seatZ = 0.12;
      seatRootY = 0.02;
    } else if (bodyType === 'endeavour') {
      seatX = 0.37;
      seatZ = 0.10;
      seatRootY = 0.10;
    }

    const standX = Math.max(1.28, exitOffset * 0.86);
    const standZ = seatZ - 0.14;
    const localX = standX + (seatX - standX) * seatT;
    const localZ = standZ + (seatZ - standZ) * seatT;

    const cosH = Math.cos(heading);
    const sinH = Math.sin(heading);
    const wx = carPos.x + localX * cosH + localZ * sinH;
    const wz = carPos.z - localX * sinH + localZ * cosH;
    const wy = carPos.y;

    this.position.set(wx, wy, wz);
    this.velX = 0;
    this.velZ = 0;
    this.group.position.set(wx, wy, wz);
    // Face into the open driver doorway (-1.35 rad) and smoothly turn forward along vehicle heading
    this.group.rotation.set(0, heading - 1.35 * (1 - seatT), 0, 'YXZ');

    // Duck & lower pelvis into seat cushion height
    const rootY = seatRootY * seatT - 0.08 * duckArc + 0.06 * stepArc * (1 - seatT);
    this.proceduralRoot.position.set(0, rootY, 0);
    this.proceduralRoot.rotation.set(0, 0, 0);
    if (this.shadowDisc) this.shadowDisc.visible = seatT < 0.45;
    if (this.clipboardGroup) this.clipboardGroup.visible = false;
    if (this.magnifierGroup) this.magnifierGroup.visible = false;

    // Torso & head duck under roof frame mid-entry, then recline slightly against seatback
    const torsoPitch = -0.14 * seatT + 0.46 * duckArc;
    const headPitch = 0.06 * seatT + 0.24 * duckArc;
    if (this.torsoPivot) this.torsoPivot.rotation.set(torsoPitch, 0, 0, 'YXZ');
    if (this.headGroup) this.headGroup.rotation.set(headPitch, 0, 0, 'YXZ');

    // Right leg (inner) steps over sill first; both legs bend into seated driving posture
    const thighSeated = -1.35;
    const shinSeated = 1.25;
    if (this.rightLegPivot) {
      this.rightLegPivot.rotation.set(thighSeated * seatT - 0.55 * stepArc, 0, 0.06 * seatT);
    }
    if (this.rightShinPivot) {
      this.rightShinPivot.rotation.set(shinSeated * seatT + 0.65 * stepArc, 0, 0);
    }

    const leftLegT = Math.max(0, Math.min(1, (seatT - 0.14) / 0.86));
    const leftSmooth = leftLegT * leftLegT * (3 - 2 * leftLegT);
    if (this.leftLegPivot) {
      this.leftLegPivot.rotation.set(thighSeated * leftSmooth, 0, -0.06 * leftSmooth);
    }
    if (this.leftShinPivot) {
      this.leftShinPivot.rotation.set(shinSeated * leftSmooth, 0, 0);
    }

    // Arms reach toward steering wheel once seated
    const wheelReach = Math.max(0, Math.min(1, (p - 0.55) / 0.40));
    const armPitch = -0.82 * wheelReach - 0.25 * duckArc;
    if (this.leftArmPivot) this.leftArmPivot.rotation.set(armPitch, 0.12 * wheelReach, 0);
    if (this.rightArmPivot) this.rightArmPivot.rotation.set(armPitch, -0.12 * wheelReach, 0);
    if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(-0.45 * wheelReach, 0, 0);
    if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(-0.45 * wheelReach, 0, 0);
  }

  /**
   * Starts or updates a smooth interactive house Sit or Sleep pose on furniture/bed.
   */
  public enterHousePose(
    mode: 'sit' | 'sleep',
    pos: THREE.Vector3,
    yaw: number,
    floorY: number,
    seatHeight: number
  ): void {
    this.housePoseMode = mode;
    this.housePoseBlend = 0;
    this.housePoseTime = 0;
    this.housePoseSeatHeight = seatHeight;
    this.housePoseFloorY = floorY;
    this.housePosePos.copy(pos);
    this.housePoseYaw = yaw;
    this.velX = 0;
    this.velZ = 0;
    this.verticalVelocity = 0;
    this.isGrounded = true;
    this.setPistolEquipped(false);
    this.playAction('Idle');
  }

  public exitHousePose(exitPos?: THREE.Vector3): void {
    this.housePoseMode = 'none';
    this.housePoseBlend = 0;
    this.proceduralRoot.position.set(0, 0, 0);
    this.proceduralRoot.rotation.set(0, 0, 0);
    if (this.torsoPivot) {
      this.torsoPivot.position.set(0, 0.72, 0);
      this.torsoPivot.rotation.set(0, 0, 0);
    }
    if (this.headGroup) this.headGroup.rotation.set(0, 0, 0);
    if (this.leftLegPivot) this.leftLegPivot.rotation.set(0, 0, 0);
    if (this.rightLegPivot) this.rightLegPivot.rotation.set(0, 0, 0);
    if (this.leftShinPivot) this.leftShinPivot.rotation.set(0, 0, 0);
    if (this.rightShinPivot) this.rightShinPivot.rotation.set(0, 0, 0);
    if (this.leftAnklePivot) this.leftAnklePivot.rotation.set(0, 0, 0);
    if (this.rightAnklePivot) this.rightAnklePivot.rotation.set(0, 0, 0);
    if (this.coatFlapL) this.coatFlapL.rotation.set(0, 0, 0);
    if (this.coatFlapR) this.coatFlapR.rotation.set(0, 0, 0);
    if (this.headGroup) this.headGroup.position.y = 0.425;
    if (this.leftArmPivot) this.leftArmPivot.rotation.set(0, 0, 0);
    if (this.rightArmPivot) this.rightArmPivot.rotation.set(0, 0, 0);
    if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(0, 0, 0);
    if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(0, 0, 0);
    if (this.shadowDisc) this.shadowDisc.visible = true;
    if (exitPos) {
      this.setPosition(exitPos.x, exitPos.y, exitPos.z);
    }
  }

  public updateHousePose(delta: number): void {
    if (this.housePoseMode === 'none') return;
    const dt = Math.min(delta, 0.05);
    this.housePoseTime += dt;
    this.housePoseBlend = Math.min(1, this.housePoseBlend + dt * 4.2);
    const t = this.housePoseBlend * this.housePoseBlend * (3 - 2 * this.housePoseBlend);

    this.position.set(this.housePosePos.x, this.housePoseFloorY, this.housePosePos.z);
    this.group.position.copy(this.position);
    this.group.rotation.set(0, this.housePoseYaw, 0, 'YXZ');
    if (this.clipboardGroup) this.clipboardGroup.visible = false;
    if (this.magnifierGroup) this.magnifierGroup.visible = false;
    if (this.shadowDisc) this.shadowDisc.visible = false;

    if (this.housePoseMode === 'sit') {
      const breath = Math.sin(this.housePoseTime * 1.9);
      const dropY = (this.housePoseSeatHeight - 0.70) * t;
      this.proceduralRoot.position.set(0, dropY, -0.06 * t);
      this.proceduralRoot.rotation.set(0, 0, 0);

      if (this.torsoPivot) {
        this.torsoPivot.position.set(0, 0.72 + breath * 0.009, 0);
        this.torsoPivot.rotation.set(-0.10 * t, 0, 0, 'YXZ');
      }
      if (this.headGroup) {
        this.headGroup.rotation.set(0.06 * t, Math.sin(this.housePoseTime * 0.65) * 0.09 * t, 0, 'YXZ');
      }
      if (this.leftLegPivot) this.leftLegPivot.rotation.set(-1.46 * t, 0.06 * t, -0.05 * t);
      if (this.rightLegPivot) this.rightLegPivot.rotation.set(-1.46 * t, -0.06 * t, 0.05 * t);
      if (this.leftShinPivot) this.leftShinPivot.rotation.set(1.42 * t, 0, 0);
      if (this.rightShinPivot) this.rightShinPivot.rotation.set(1.42 * t, 0, 0);
      if (this.leftArmPivot) this.leftArmPivot.rotation.set(-0.42 * t, 0.14 * t, -0.08 * t);
      if (this.rightArmPivot) this.rightArmPivot.rotation.set(-0.42 * t, -0.14 * t, 0.08 * t);
      if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(-0.56 * t, 0, 0);
      if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(-0.56 * t, 0, 0);
    } else {
      // Supine sleeping pose: local +Y (head) tilts back to -Z (West pillow), chest & face up toward ceiling
      const breath = Math.sin(this.housePoseTime * 1.15);
      const rootY = (this.housePoseSeatHeight + 0.10) * t;
      this.proceduralRoot.position.set(0, rootY, 0.66 * t);
      this.proceduralRoot.rotation.set((-Math.PI / 2) * t, 0, 0);

      if (this.torsoPivot) {
        this.torsoPivot.position.set(0, 0.72, -breath * 0.012);
        this.torsoPivot.rotation.set(0, 0, 0, 'YXZ');
      }
      if (this.headGroup) {
        this.headGroup.rotation.set(-0.08 * t, 0.14 * t, 0.06 * t, 'YXZ');
      }
      if (this.leftLegPivot) this.leftLegPivot.rotation.set(-0.06 * t, 0, -0.04 * t);
      if (this.rightLegPivot) this.rightLegPivot.rotation.set(-0.08 * t, 0, 0.05 * t);
      if (this.leftShinPivot) this.leftShinPivot.rotation.set(0.10 * t, 0, 0);
      if (this.rightShinPivot) this.rightShinPivot.rotation.set(0.14 * t, 0, 0);
      if (this.leftArmPivot) this.leftArmPivot.rotation.set(-0.18 * t, 0.16 * t, -0.20 * t);
      if (this.rightArmPivot) this.rightArmPivot.rotation.set(-0.14 * t, -0.18 * t, 0.18 * t);
      if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(-0.48 * t, 0, 0);
      if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(-0.34 * t, 0, 0);
    }
  }

  /**
   * Positions & poses the detective astride the motorcycle with bent knees on footpegs & hands locked onto handlebars.
   */
  public setMotorcycleRidePose(
    active: boolean,
    bikePos?: THREE.Vector3,
    heading: number = 0,
    pitch: number = 0,
    roll: number = 0,
    steerAngle: number = 0,
    bikeGroup?: THREE.Object3D,
    rideStyle: 'scrambler' | 'sportbike' = 'scrambler'
  ) {
    this.isRidingMoto = active;
    if (!active || !bikePos) {
      this.proceduralRoot.position.set(0, 0, 0);
      this.proceduralRoot.rotation.set(0, 0, 0);
      this.group.rotation.set(0, 0, 0);
      if (this.torsoPivot) this.torsoPivot.rotation.set(0, 0, 0);
      if (this.headGroup) this.headGroup.rotation.set(0, 0, 0);
      if (this.leftLegPivot) this.leftLegPivot.rotation.set(0, 0, 0);
      if (this.rightLegPivot) this.rightLegPivot.rotation.set(0, 0, 0);
      if (this.leftShinPivot) this.leftShinPivot.rotation.set(0, 0, 0);
      if (this.rightShinPivot) this.rightShinPivot.rotation.set(0, 0, 0);
      if (this.leftArmPivot) this.leftArmPivot.rotation.set(0, 0, 0);
      if (this.rightArmPivot) this.rightArmPivot.rotation.set(0, 0, 0);
      if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(0, 0, 0);
      if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(0, 0, 0);
      this.syncInvestigationPropsVisibility();
      if (this.shadowDisc) this.shadowDisc.visible = true;
      this.group.updateMatrixWorld(true);
      return;
    }

    const isSport = rideStyle === 'sportbike';
    this.position.copy(bikePos);
    this.velX = 0;
    this.velZ = 0;
    this.group.position.copy(bikePos);
    this.group.rotation.set(pitch, heading, roll, 'YXZ');

    // Seat rider cleanly on the front pocket of the saddle (sportbike tucks slightly closer to tank)
    this.proceduralRoot.position.set(0, 0.16, isSport ? -0.095 : -0.125);
    this.proceduralRoot.rotation.set(0, 0, 0);
    if (this.shadowDisc) this.shadowDisc.visible = false;
    if (this.clipboardGroup) this.clipboardGroup.visible = false;
    if (this.magnifierGroup) this.magnifierGroup.visible = false;

    // Rider torso leans forward onto bars (aggressive aerodynamic tuck on sportbike)
    const torsoPitch = (isSport ? 0.72 : 0.50) + Math.abs(steerAngle) * (isSport ? 0.36 : 0.42);
    const torsoYaw = steerAngle * 0.88;
    const torsoRoll = roll * (isSport ? 0.24 : 0.18);
    if (this.torsoPivot) this.torsoPivot.rotation.set(torsoPitch, torsoYaw, torsoRoll, 'YXZ');
    if (this.headGroup) this.headGroup.rotation.set(-torsoPitch * 0.78, steerAngle * 0.15, -torsoRoll * 0.5, 'YXZ');

    // Straddle tank with bent knees planting boots cleanly onto footpegs / sport rearsets
    const thighPitch = isSport ? -0.96 : -0.84;
    const shinBend = isSport ? 1.52 : 1.30;
    if (this.leftLegPivot) this.leftLegPivot.rotation.set(thighPitch, 0, -0.25);
    if (this.rightLegPivot) this.rightLegPivot.rotation.set(thighPitch, 0, 0.25);
    if (this.leftShinPivot) this.leftShinPivot.rotation.set(shinBend, 0, 0);
    if (this.rightShinPivot) this.rightShinPivot.rotation.set(shinBend, 0, 0);

    // Solve exact 2-bone IK so both hands stay glued to the turning handlebar grips
    if (this.torsoPivot && this.leftArmPivot && this.leftForearmPivot && this.rightArmPivot && this.rightForearmPivot) {
      this.group.updateMatrixWorld(true);

      let gripNegWorld: THREE.Vector3 | null = null;
      let gripPosWorld: THREE.Vector3 | null = null;

      if (bikeGroup) {
        let anchors = this.gripAnchorCache.get(bikeGroup);
        if (!anchors) {
          anchors = {
            negX: bikeGroup.getObjectByName('handleGripNegX') || null,
            posX: bikeGroup.getObjectByName('handleGripPosX') || null
          };
          this.gripAnchorCache.set(bikeGroup, anchors);
        }
        if (anchors.negX && anchors.posX) {
          bikeGroup.updateMatrixWorld(true);
          gripNegWorld = anchors.negX.getWorldPosition(new THREE.Vector3());
          gripPosWorld = anchors.posX.getWorldPosition(new THREE.Vector3());
        }
      }

      if (!gripNegWorld || !gripPosWorld) {
        // Analytical fallback matching ModelLoader motorcycle forkRakeGroup -> steerPivot -> grips
        const bodyQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, roll, 'XYZ'));
        const bikeQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading).multiply(bodyQuat);
        const forkOrigin = new THREE.Vector3(0, 0.86, 0.46);
        const rakeQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.44);
        const steerQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), steerAngle);
        const totalSteerQuat = rakeQuat.multiply(steerQuat);

        const toWorld = (side: number) =>
          new THREE.Vector3(side * 0.34, 0.14, -0.15)
            .applyQuaternion(totalSteerQuat)
            .add(forkOrigin)
            .applyQuaternion(bikeQuat)
            .add(bikePos);

        gripNegWorld = toWorld(-1);
        gripPosWorld = toWorld(1);
      }

      const targetNegLocal = this.torsoPivot.worldToLocal(gripNegWorld.clone());
      const targetPosLocal = this.torsoPivot.worldToLocal(gripPosWorld.clone());
      this.solveTwoBoneArmIK(this.leftArmPivot, this.leftForearmPivot, targetNegLocal, -1);
      this.solveTwoBoneArmIK(this.rightArmPivot, this.rightForearmPivot, targetPosLocal, 1);
    }
  }

  /**
   * Toggles First-Person Perspective (hides character mesh when inside room/vehicle)
   */
  public setFirstPerson(isFPP: boolean) {
    this.ignoreArrows = isFPP;
    if (isFPP) {
      this.keys.w = false; this.keys.s = false; this.keys.a = false; this.keys.d = false;
      if (this.model) this.model.visible = false;
      this.proceduralRoot.visible = false;
    } else {
      if (this.model) {
        this.model.visible = true;
        this.proceduralRoot.visible = false;
      } else {
        this.proceduralRoot.visible = true;
      }
    }
  }

  private buildPistolMesh(): THREE.Group {
    const gun = new THREE.Group();
    const pMetal = Textures.createBrushedMetalTexture(2, 2);
    const pGrip = Textures.createAutoTrimBumpTexture(5, 5);
    const matSlide = Textures.buildPBRMaterial({ color: 0x1E293B, roughness: 0.30, metalness: 0.82 }, pMetal, { normalStrength: 0.9, minRough: 0.22, maxRough: 0.44 });
    const matFrame = Textures.buildPBRMaterial({ color: 0x0F172A, roughness: 0.62, metalness: 0.25 }, pGrip, { useAlbedo: false, normalStrength: 1.2, minRough: 0.54, maxRough: 0.78 });
    const matGrip = Textures.buildPBRMaterial({ color: 0x27272A, roughness: 0.88, metalness: 0.08 }, pGrip, { useAlbedo: false, normalStrength: 1.8, minRough: 0.74, maxRough: 0.95 });
    const matBarrel = Textures.buildPBRMaterial({ color: 0x94A3B8, roughness: 0.22, metalness: 0.92 }, pMetal, { normalStrength: 0.7, minRough: 0.16, maxRough: 0.34 });
    const matSight = new THREE.MeshStandardMaterial({ color: 0x22C55E, emissive: 0x16A34A, emissiveIntensity: 0.65 });

    // Lower polymer/steel frame + dust cover
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.165), matFrame);
    frame.position.set(0, 0.022, 0.068);
    frame.castShadow = true;
    gun.add(frame);

    // Ergonomic grip (angled back) + baseplate
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.095, 0.038), matGrip);
    grip.position.set(0, -0.022, 0.008);
    grip.rotation.x = 0.24;
    grip.castShadow = true;
    gun.add(grip);

    const magPad = new THREE.Mesh(new THREE.BoxGeometry(0.029, 0.012, 0.042), matFrame);
    magPad.position.set(0, -0.068, -0.003);
    magPad.rotation.x = 0.24;
    gun.add(magPad);

    // Trigger guard + curved trigger
    const guardBottom = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.006, 0.044), matFrame);
    guardBottom.position.set(0, -0.004, 0.048);
    gun.add(guardBottom);

    const guardFront = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.026, 0.006), matFrame);
    guardFront.position.set(0, 0.008, 0.068);
    gun.add(guardFront);

    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.018, 0.008), matBarrel);
    trigger.position.set(0, 0.008, 0.044);
    trigger.rotation.x = 0.25;
    gun.add(trigger);

    // Reciprocating steel slide
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.028, 0.175), matSlide);
    slide.position.set(0, 0.046, 0.068);
    slide.castShadow = true;
    this.pistolSlideMesh = slide;
    gun.add(slide);

    // Ejection port + glowing tritium iron sights on slide
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.031, 0.009, 0.038), matBarrel);
    port.position.set(0.001, 0.009, 0.010);
    slide.add(port);

    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.007, 0.008), matSight);
    frontSight.position.set(0, 0.017, 0.078);
    slide.add(frontSight);

    const rearSight = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.007, 0.008), matSight);
    rearSight.position.set(0, 0.017, -0.076);
    slide.add(rearSight);

    // Rifled barrel protruding at muzzle
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.032, 10), matBarrel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.044, 0.162);
    gun.add(barrel);

    // Muzzle world anchor
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.044, 0.185);
    this.pistolMuzzleAnchor = muzzle;
    gun.add(muzzle);

    return gun;
  }

  public triggerPunch(): 'punch_left' | 'punch_right' | 'punch_hook' | null {
    if (this.isPistolEquipped || this.isRidingMoto || this.meleeTimer > 0.08) return null;
    const step = this.meleeComboStep % 3;
    const type: 'punch_left' | 'punch_right' | 'punch_hook' =
      step === 0 ? 'punch_left' : step === 1 ? 'punch_right' : 'punch_hook';
    this.meleeComboStep++;
    this.meleeType = type;
    this.meleeDuration = type === 'punch_hook' ? 0.42 : 0.36;
    this.meleeTimer = this.meleeDuration;
    this.fightGuardTimer = 1.6;
    return type;
  }

  public triggerKick(): boolean {
    if (this.isPistolEquipped || this.isRidingMoto || this.meleeTimer > 0.08) return false;
    this.meleeType = 'kick';
    this.meleeDuration = 0.44;
    this.meleeTimer = this.meleeDuration;
    this.fightGuardTimer = 1.6;
    return true;
  }

  public applyIncomingHit(dirX: number, dirZ: number, strength: number = 1.6) {
    const len = Math.hypot(dirX, dirZ) || 1;
    this.hitRecoilX = (dirX / len) * strength;
    this.hitRecoilZ = (dirZ / len) * strength;
    this.hitRecoilTimer = 0.26;
  }

  private applyMeleePose(dt: number) {
    this.meleeTimer = Math.max(0, this.meleeTimer - dt);
    const p = 1 - this.meleeTimer / Math.max(0.01, this.meleeDuration);

    // 3-phase boxing curve: fast coil (0..0.18) -> crisp extended punch (0.18..0.58) -> quick retract (0.58..1.0)
    let coil = 0;
    let snap = 0;
    if (p < 0.18) {
      coil = Math.sin((p / 0.18) * Math.PI * 0.5);
    } else if (p < 0.58) {
      const k = (p - 0.18) / 0.40;
      coil = Math.max(0, 1 - k * 3.0);
      snap = k < 0.35 ? Math.sin((k / 0.35) * Math.PI * 0.5) : 1.0 - (k - 0.35) * 0.12;
    } else {
      const r = (p - 0.58) / 0.42;
      snap = Math.max(0, Math.cos(r * Math.PI * 0.5));
    }

    if (this.meleeType === 'punch_right' || this.meleeType === 'punch_left' || this.meleeType === 'punch_hook') {
      const isHook = this.meleeType === 'punch_hook';
      const isRight = this.meleeType === 'punch_right';
      const s = isRight ? 1 : -1;
      const strikeArm = isRight ? this.rightArmPivot : this.leftArmPivot;
      const strikeFore = isRight ? this.rightForearmPivot : this.leftForearmPivot;
      const guardArm = isRight ? this.leftArmPivot : this.rightArmPivot;
      const guardFore = isRight ? this.leftForearmPivot : this.rightForearmPivot;

      // Athletic hip & torso torque + forward weight transfer (absolute set — zero frame accumulation!)
      if (this.torsoPivot) {
        this.torsoPivot.rotation.set(
          -0.05 * coil + 0.16 * snap,
          s * 0.36 * coil - s * (isHook ? 0.68 : 0.54) * snap,
          -s * 0.06 * snap,
          'YXZ'
        );
        this.torsoPivot.position.y = 0.72 - 0.030 * (coil * 0.6 + snap * 0.4);
      }
      if (this.headGroup) {
        this.headGroup.rotation.set(
          -0.10 * snap,
          -s * 0.24 * coil + s * 0.42 * snap,
          0,
          'YXZ'
        );
      }

      if (isHook) {
        // Wide sweeping left hook across the jaw
        if (strikeArm) {
          strikeArm.rotation.order = 'YXZ';
          strikeArm.rotation.set(-1.42 * snap - 0.22 * coil, s * (0.68 * coil - 0.48 * snap), s * (0.52 * coil + 0.24 * snap));
        }
        if (strikeFore) strikeFore.rotation.set(-1.10 * coil - 0.90 * snap, s * 0.34 * snap, 0);
      } else {
        // Crisp jab / explosive straight cross directly at eye/shoulder height
        if (strikeArm) {
          strikeArm.rotation.order = 'YXZ';
          strikeArm.rotation.set(0.28 * coil - 1.66 * snap, s * 0.18 * snap, 0);
        }
        if (strikeFore) strikeFore.rotation.set(-1.62 * coil - 0.04 * snap, 0, 0);
      }

      // Opposite hand locked tight beside jaw (real boxing guard)
      if (guardArm) {
        guardArm.rotation.order = 'YXZ';
        guardArm.rotation.set(-0.56, -s * 0.30, s * 0.18);
      }
      if (guardFore) guardFore.rotation.set(-1.82, -s * 0.22, 0);

      // Lead foot step & athletic knee dip
      if (this.leftLegPivot) this.leftLegPivot.rotation.set(-0.22 * snap + 0.08 * coil, 0, -0.06);
      if (this.rightLegPivot) this.rightLegPivot.rotation.set(0.18 * snap - 0.06 * coil, 0, 0.06);
      if (this.leftShinPivot) this.leftShinPivot.rotation.x = 0.22 * snap;
      if (this.rightShinPivot) this.rightShinPivot.rotation.x = 0.16 * (coil + snap);
    } else if (this.meleeType === 'kick') {
      if (this.torsoPivot) {
        this.torsoPivot.rotation.set(0.08 * coil - 0.32 * snap, 0.16 * coil - 0.24 * snap, 0, 'YXZ');
      }
      if (this.headGroup) {
        this.headGroup.rotation.set(0.20 * snap, 0, 0, 'YXZ');
      }
      if (this.rightLegPivot) this.rightLegPivot.rotation.set(0.28 * coil - 1.42 * snap, 0, 0.14 * snap);
      if (this.rightShinPivot) this.rightShinPivot.rotation.x = 1.15 * coil + 0.10 * snap;
      if (this.leftLegPivot) this.leftLegPivot.rotation.set(0.18 * snap, 0, -0.05);
      if (this.leftArmPivot) this.leftArmPivot.rotation.set(-0.55 * snap, 0, -0.62 * snap);
      if (this.rightArmPivot) this.rightArmPivot.rotation.set(0.42 * snap, 0, 0.58 * snap);
    }

    if (this.meleeTimer <= 0) {
      this.meleeType = 'none';
    }
  }

  public isActiveAiming(): boolean {
    return this.isPistolEquipped && (this.isAiming || this.hipFireHoldTimer > 0);
  }

  public getAimBlend(): number {
    return this.aimBlend;
  }

  public setAiming(aiming: boolean) {
    this.isAiming = this.isPistolEquipped && aiming;
  }

  public triggerHipFireStance(duration: number = 0.45) {
    if (!this.isPistolEquipped) return;
    this.hipFireHoldTimer = Math.max(this.hipFireHoldTimer, duration);
  }

  /**
   * Aligns the character's torso, head, and pistol arm smoothly between a relaxed
   * low-ready carry (default when pistol equipped) and a crisp two-handed ADS stance
   * (while holding Right-Click or during a brief hip-fire burst).
   * Supports full overhead aiming up to ~81° above horizontal.
   */
  public applyPistolAimPose(
    camera: THREE.Camera,
    dt: number = 0,
    explicitTarget?: THREE.Vector3,
    isMoving: boolean = false
  ) {
    if (!this.isPistolEquipped) return;
    if (this.pistolSlideMesh) {
      this.pistolSlideMesh.position.z = 0.068 - this.pistolRecoil * 0.036;
    }

    const wantAim = dt === 0 ? true : this.isActiveAiming();
    if (dt > 0) {
      const rate = wantAim ? 14.0 : 9.0;
      this.aimBlend += ((wantAim ? 1 : 0) - this.aimBlend) * Math.min(1.0, rate * dt);
      if (!wantAim && this.aimBlend < 0.005) this.aimBlend = 0;
    } else {
      this.aimBlend = 1.0;
    }

    const b = this.aimBlend;

    // Relaxed low-ready carry: pistol held comfortably down-forward at the hip
    if (b <= 0.005) {
      const carrySwing = isMoving ? Math.sin(this.walkCycle) * 0.22 : 0;
      if (this.rightArmPivot) {
        this.rightArmPivot.rotation.order = 'YXZ';
        const curX = this.rightArmPivot.rotation.x;
        const targetX = -0.26 - carrySwing;
        this.rightArmPivot.rotation.set(
          curX + (targetX - curX) * Math.min(1.0, 14.0 * dt),
          this.rightArmPivot.rotation.y * (1 - Math.min(1.0, 14.0 * dt)),
          0
        );
      }
      if (this.rightForearmPivot) {
        const curFX = this.rightForearmPivot.rotation.x;
        const targetFX = -0.34 - this.pistolRecoil * 0.14;
        this.rightForearmPivot.rotation.set(curFX + (targetFX - curFX) * Math.min(1.0, 14.0 * dt), 0, 0);
      }
      return;
    }

    camera.getWorldDirection(this._aimWorldDir);
    if (explicitTarget) {
      this._aimTargetWorld.copy(explicitTarget);
    } else if (this._aimWorldDir.y < -0.04) {
      // Intersect crosshair ray near ground/chest plane so TPP camera parallax aims accurately down
      const planeY = this.position.y + 0.15;
      const tPlane = (planeY - camera.position.y) / this._aimWorldDir.y;
      const t = Math.max(2.0, Math.min(32.0, tPlane));
      this._aimTargetWorld.copy(camera.position).addScaledVector(this._aimWorldDir, t);
    } else {
      // Aiming level or overhead into the sky/rooftops: project far along camera ray
      this._aimTargetWorld.copy(camera.position).addScaledVector(this._aimWorldDir, 32.0);
    }

    // Approximate right shoulder world position for parallax-free pitch/yaw
    this.group.updateMatrixWorld(true);
    if (this.rightArmPivot) {
      this.rightArmPivot.getWorldPosition(this._aimShoulderPos);
    } else {
      this._aimShoulderPos.set(this.position.x, this.position.y + 1.04, this.position.z);
    }

    // Transform desired aim vector into character-local space (+Z forward, +Y up, +X right)
    this._aimLocalDir.copy(this._aimTargetWorld).sub(this._aimShoulderPos);
    if (this._aimLocalDir.lengthSq() < 1e-4) {
      this._aimLocalDir.copy(this._aimWorldDir);
    } else {
      this._aimLocalDir.normalize();
    }
    this._aimInvQuat.copy(this.group.quaternion).invert();
    this._aimLocalDir.applyQuaternion(this._aimInvQuat);

    // Compute local horizontal yaw & vertical elevation pitch (allows high overhead aim up to +81°)
    const horizLen = Math.hypot(this._aimLocalDir.x, this._aimLocalDir.z);
    const rawPitch = Math.atan2(this._aimLocalDir.y, Math.max(0.001, horizLen));
    const targetPitch = Math.max(-1.22, Math.min(1.42, rawPitch));
    const rawYaw = Math.atan2(this._aimLocalDir.x, this._aimLocalDir.z);
    const clampedYaw = Math.max(-1.20, Math.min(1.20, rawYaw));

    // Smooth responsive tracking during continuous frames, instant snap when dt === 0 (e.g. shot fired)
    const blend = dt > 0 ? Math.min(1.0, 26.0 * dt) : 1.0;
    this.pistolAimPitch += (targetPitch - this.pistolAimPitch) * blend;
    this.pistolAimYaw += (clampedYaw - this.pistolAimYaw) * blend;

    // Subtle organic breathing micro-sway while actively aiming
    const swayAmt = dt > 0 ? (isMoving ? 0.014 : 0.007) * b : 0;
    const swayPitch = Math.sin(this.aimSwayTime * 1.9) * swayAmt;
    const swayYaw = Math.cos(this.aimSwayTime * 1.35) * swayAmt;
    const effPitch = this.pistolAimPitch + swayPitch;
    const effYaw = this.pistolAimYaw + swayYaw;

    const torsoYaw = effYaw * 0.34;
    const armYaw = effYaw - torsoYaw;

    // Lean torso back naturally when aiming overhead above head; lean slightly forward aiming low
    const sinP = Math.sin(effPitch);
    const torsoAimPitch = (sinP > 0 ? -0.32 * sinP : -0.14 * sinP) - this.pistolRecoil * 0.05;

    if (this.torsoPivot) {
      this.torsoPivot.rotation.order = 'YXZ';
      const baseTorsoX = this.torsoPivot.rotation.x;
      this.torsoPivot.rotation.y += (torsoYaw * b - this.torsoPivot.rotation.y) * blend;
      this.torsoPivot.rotation.x = baseTorsoX * (1 - b) + torsoAimPitch * b;
    }

    // Two-handed isosceles pistol stance:
    // Both arms angle inward to meet at a shared grip point near the centerline
    // so the support hand can physically reach and cup the pistol grip cleanly.
    const torsoPitchComp = this.torsoPivot ? this.torsoPivot.rotation.x : 0;
    const localAimPitch = effPitch + torsoPitchComp + this.pistolRecoil * 0.28;
    const reachDist = 0.345 - this.pistolRecoil * 0.035;

    const cosP = Math.cos(localAimPitch);
    const aimDir = new THREE.Vector3(
      Math.sin(armYaw) * cosP,
      Math.sin(localAimPitch),
      Math.cos(armYaw) * cosP
    );

    const sharedGripLocal = new THREE.Vector3(0.0, 0.288, -0.004).addScaledVector(aimDir, reachDist);

    if (this.rightArmPivot && this.rightForearmPivot) {
      const savedRX = this.rightArmPivot.rotation.x;
      const savedRY = this.rightArmPivot.rotation.y;
      const savedRZ = this.rightArmPivot.rotation.z;
      const savedRFX = this.rightForearmPivot.rotation.x;

      this.solveTwoBoneArmIK(this.rightArmPivot, this.rightForearmPivot, sharedGripLocal, 1);

      if (b < 0.999) {
        this.rightArmPivot.rotation.x = savedRX + (this.rightArmPivot.rotation.x - savedRX) * b;
        this.rightArmPivot.rotation.y = savedRY + (this.rightArmPivot.rotation.y - savedRY) * b;
        this.rightArmPivot.rotation.z = savedRZ + (this.rightArmPivot.rotation.z - savedRZ) * b;
        this.rightForearmPivot.rotation.x = savedRFX + (this.rightForearmPivot.rotation.x - savedRFX) * b;
      }
    }

    // Align pistol barrel straight along the true aim line (effYaw, effPitch)
    // compensating for the right forearm's inward isosceles angle.
    if (this.pistolGroup && this.rightForearmPivot && this.torsoPivot) {
      if (b > 0.01) {
        this.group.updateMatrixWorld(true);
        const charQuat = new THREE.Quaternion();
        this.group.getWorldQuaternion(charQuat);
        const desiredLocalQuat = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(-effPitch - this.pistolRecoil * 0.28, effYaw, 0, 'YXZ')
        );
        const desiredWorldQuat = charQuat.multiply(desiredLocalQuat);

        const forearmWorldQuat = new THREE.Quaternion();
        this.rightForearmPivot.getWorldQuaternion(forearmWorldQuat);
        const localPistolQuat = forearmWorldQuat.invert().multiply(desiredWorldQuat);
        const basePistolQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI * 0.5, 0, 0));
        this.pistolGroup.quaternion.copy(basePistolQuat).slerp(localPistolQuat, b);
      } else {
        this.pistolGroup.rotation.set(Math.PI * 0.5, 0, 0);
      }
    }

    // Glue left support hand directly underneath/onto the pistol grip using 2-bone IK
    if (this.leftArmPivot && this.leftForearmPivot && this.torsoPivot && this.pistolGroup) {
      this.group.updateMatrixWorld(true);
      const gripWorld = this.pistolGroup.getWorldPosition(this._aimTargetWorld.clone());
      gripWorld.y -= 0.018;
      const gripLocal = this.torsoPivot.worldToLocal(gripWorld);

      const savedLX = this.leftArmPivot.rotation.x;
      const savedLY = this.leftArmPivot.rotation.y;
      const savedLZ = this.leftArmPivot.rotation.z;
      const savedLFX = this.leftForearmPivot.rotation.x;

      this.solveTwoBoneArmIK(this.leftArmPivot, this.leftForearmPivot, gripLocal, -1);

      if (b < 0.999) {
        this.leftArmPivot.rotation.x = savedLX + (this.leftArmPivot.rotation.x - savedLX) * b;
        this.leftArmPivot.rotation.y = savedLY + (this.leftArmPivot.rotation.y - savedLY) * b;
        this.leftArmPivot.rotation.z = savedLZ + (this.leftArmPivot.rotation.z - savedLZ) * b;
        this.leftForearmPivot.rotation.x = savedLFX + (this.leftForearmPivot.rotation.x - savedLFX) * b;
      }
    }

    if (this.headGroup) {
      this.headGroup.rotation.order = 'YXZ';
      const targetHeadX = -effPitch * 0.72 - torsoPitchComp * 0.5;
      const targetHeadY = effYaw - torsoYaw * 0.8;
      this.headGroup.rotation.set(
        this.headGroup.rotation.x * (1 - b) + targetHeadX * b,
        this.headGroup.rotation.y * (1 - b) + targetHeadY * b,
        0
      );
    }
  }

  private syncInvestigationPropsVisibility() {
    const show = this.isInMissionBuilding && !this.isPistolEquipped;
    if (this.magnifierGroup) this.magnifierGroup.visible = show;
    if (this.clipboardGroup) this.clipboardGroup.visible = show;
  }

  public setInvestigationToolsActive(active: boolean) {
    if (this.isInMissionBuilding === active) return;
    this.isInMissionBuilding = active;
    this.syncInvestigationPropsVisibility();
  }

  public setPistolEquipped(equipped: boolean) {
    this.isPistolEquipped = equipped;
    if (!equipped) {
      this.isAiming = false;
      this.aimBlend = 0;
      this.hipFireHoldTimer = 0;
    }
    if (this.pistolGroup) this.pistolGroup.visible = equipped;
    this.syncInvestigationPropsVisibility();
    if (!equipped) {
      this.pistolRecoil = 0;
      this.pistolAimPitch = 0;
      this.pistolAimYaw = 0;
      if (this.pistolSlideMesh) this.pistolSlideMesh.position.z = 0.068;
      if (this.leftArmPivot) this.leftArmPivot.rotation.set(0, 0, 0);
      if (this.rightArmPivot) this.rightArmPivot.rotation.set(0, 0, 0);
      if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(0, 0, 0);
      if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(0, 0, 0);
      if (this.torsoPivot) this.torsoPivot.rotation.set(0, 0, 0);
    }
  }

  public triggerPistolRecoil() {
    this.pistolRecoil = 1.0;
  }

  public getPistolMuzzleWorldPosition(out: THREE.Vector3): boolean {
    if (!this.pistolMuzzleAnchor || !this.isPistolEquipped) return false;
    this.group.updateMatrixWorld(true);
    this.pistolMuzzleAnchor.getWorldPosition(out);
    return true;
  }
}

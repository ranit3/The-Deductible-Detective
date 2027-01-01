import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WORLD_BOUNDS } from './MountainOffroad';
import { Textures } from './Textures';

export interface ClimbableVehicle {
  position: THREE.Vector3;
  speed: number;
  getWalkableTopHeight(x: number, z: number): number | null;
  applyRoofWeight?(strength?: number): void;
}

export interface OrientedBox2D {
  cx: number;
  cz: number;
  halfW: number;
  halfL: number;
  cosH: number;
  sinH: number;
}

export interface BoundingBox2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  /** Optional oriented box for rotated vehicles so players hug slanted cars tightly with zero invisible rectangle. */
  obb?: OrientedBox2D;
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
  private drinkCanGroup: THREE.Group | null = null;
  private drinkCanBodyMat: THREE.MeshStandardMaterial | null = null;
  public isDrinking: boolean = false;
  private drinkTimer: number = 0;
  private readonly drinkDuration: number = 2.65;
  private drinkOnComplete: (() => void) | null = null;
  private pistolSlideMesh: THREE.Mesh | null = null;
  private pistolMuzzleAnchor: THREE.Object3D | null = null;
  private glbPistolGroup: THREE.Group | null = null;
  private glbPistolMuzzleAnchor: THREE.Object3D | null = null;
  private glbRightHandBone: THREE.Object3D | null = null;
  private readonly _glbHandQuat = new THREE.Quaternion();
  private readonly _glbDesiredQuat = new THREE.Quaternion();
  public isPistolEquipped: boolean = false;
  public isAiming: boolean = false;
  public isInMissionBuilding: boolean = false;
  private pistolRecoil: number = 0;
  private pistolAimPitch: number = 0;
  private pistolAimYaw: number = 0;
  private pistolCarryArmX: number = -0.26;
  private pistolCarryForeX: number = -0.34;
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
  private airTime: number = 0;
  private stepVisualOffset: number = 0;
  private jumpBufferTimer: number = 0;
  private coatPitch: number = 0;
  private coatPitchVel: number = 0;
  private coatSway: number = 0;
  private coatSwayVel: number = 0;
  private headLagY: number = 0;
  private headLagVelY: number = 0;
  private pelvisDrop: number = 0;
  private pelvisYaw: number = 0;
  // Continuous procedural blend weights (eliminates hard state-switch popping!)
  private moveBlend: number = 0;
  private sprintBlend: number = 0;
  private airBlend: number = 0;
  private crouchBlend: number = 0;
  private brakeBlend: number = 0;
  private strafeLocalX: number = 0;
  private strafeLocalZ: number = 1;
  private exertion: number = 0;
  private breathPhase: number = 0;
  private turnStepPhase: number = 0;
  private turnStepBlend: number = 0;
  private idleDuration: number = 0;
  private autoIdleKind: 'none' | 'watch' | 'shoulders' | 'scan' = 'none';
  private autoIdleTimer: number = 0;
  private autoIdleCooldown: number = 4.5;
  // Interactive Crouch, Dodge Roll & Expressive Emotes
  public isCrouching: boolean = false;
  public crouchSpeed: number = 2.15;
  public isRolling: boolean = false;
  private rollTimer: number = 0;
  private readonly rollDuration: number = 0.58;
  private rollCooldown: number = 0;
  private rollDirX: number = 0;
  private rollDirZ: number = 1;
  private rollIsBackstep: boolean = false;
  public activeEmote: 'none' | 'wave' | 'watch' | 'think' = 'none';
  private emoteTimer: number = 0;
  private emoteDuration: number = 0;
  // GTA-style contextual Climb / Mantle / Vault parkour state
  public isParkouring: boolean = false;
  public parkourMode: 'none' | 'mantle' | 'vault' = 'none';
  private parkourTimer: number = 0;
  private parkourDuration: number = 0.48;
  private parkourCooldown: number = 0;
  private parkourStart = new THREE.Vector3();
  private parkourApex = new THREE.Vector3();
  private parkourEnd = new THREE.Vector3();
  private parkourYaw: number = 0;
  private parkourEndGroundY: number = 0;
  private lastCollidersRef: BoundingBox2D[] = [];
  private lastGroundHeightFn?: (x: number, z: number, currentY?: number) => number;
  private lastCarsRef: ClimbableVehicle[] = [];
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
   * Detective character with:
   *  - Anatomically sculpted vertex-deformed head (jaw, cheekbones, brow ridge, eye sockets, AO shading)
   *  - Continuous swept-back sculpted hair shell with wave ridges & root-to-tip shading (no floating tubes)
   *  - Tailored open wool field jacket over heather crew tee (curved lapels, zipper, welt pockets, pen, AO folds)
   *  - Practical investigator belt rig (cognac leather belt, gold shield badge, evidence pouch, wristwatch)
   *  - Contoured pelvis/thighs/calves with selvedge denim folds & ergonomic extruded sneakers with curved laces
   *  - Seamless multi-segment hands, upper eyelids, nostrils, and sleek gunmetal half-rim glasses
   */
  private buildProceduralDetective(): THREE.Group {
    const root = new THREE.Group();

    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const smoothstep = (e0: number, e1: number, x: number) => {
      const t = clamp((x - e0) / (e1 - e0), 0, 1);
      return t * t * (3 - 2 * t);
    };
    const upgradePhysical = (
      base: THREE.MeshStandardMaterial,
      extra: THREE.MeshPhysicalMaterialParameters
    ): THREE.MeshPhysicalMaterial => {
      const mat = new THREE.MeshPhysicalMaterial({
        color: base.color.clone(),
        map: base.map,
        normalMap: base.normalMap,
        normalScale: base.normalScale.clone(),
        roughnessMap: base.roughnessMap,
        roughness: base.roughness,
        metalness: base.metalness,
        side: base.side,
        vertexColors: extra.vertexColors ?? base.vertexColors,
        ...extra
      });
      return mat;
    };

    const texJacket = Textures.createTailoredJacketTexture('#2D3F54', '#162230');
    const texJacketDark = Textures.createTailoredJacketTexture('#1A2736', '#0E1723');
    const texFabric = Textures.createFabricTexture(3, 3);
    const texTee = Textures.createKnitTeeTexture('#ECEFF4');
    const texDenim = Textures.createDetailedDenimTexture('#24364F');
    const texLeather = Textures.createLeatherTexture(2, 2);
    const texSneaker = Textures.createSneakerUpperTexture('#263240', '#9F1239');
    const texSkin = Textures.createSkinTexture('#DFAF89', true);
    const texHair = Textures.createHairTexture(4, 3);
    const texMetal = Textures.createBrushedMetalTexture(2, 2);
    const texSoleBump = Textures.createAutoTrimBumpTexture(4, 4);
    const texBadge = Textures.createDetectiveBadgeTexture();

    const matJacket = upgradePhysical(
      Textures.buildPBRMaterial({ color: 0xFFFFFF, roughness: 0.84, metalness: 0.03 }, texJacket, { normalStrength: 2.5, minRough: 0.72, maxRough: 0.96 }),
      { vertexColors: true, sheen: 0.42, sheenRoughness: 0.82, sheenColor: new THREE.Color(0x6E86A3), side: THREE.DoubleSide }
    );
    const matJacketDark = upgradePhysical(
      Textures.buildPBRMaterial({ color: 0xFFFFFF, roughness: 0.82, metalness: 0.04 }, texJacketDark, { normalStrength: 2.3, minRough: 0.70, maxRough: 0.95 }),
      { sheen: 0.34, sheenRoughness: 0.85, sheenColor: new THREE.Color(0x475A72), side: THREE.DoubleSide }
    );
    const matAccent = upgradePhysical(
      Textures.buildPBRMaterial({ color: 0x9F1239, roughness: 0.56, metalness: 0.06 }, texFabric, { normalStrength: 1.4, minRough: 0.50, maxRough: 0.78 }),
      { sheen: 0.35, sheenRoughness: 0.7 }
    );
    const matTee = upgradePhysical(
      Textures.buildPBRMaterial({ color: 0xFFFFFF, roughness: 0.90, metalness: 0.01 }, texTee, { normalStrength: 1.7, minRough: 0.82, maxRough: 0.97 }),
      { vertexColors: true, sheen: 0.28, sheenRoughness: 0.9, sheenColor: new THREE.Color(0xF8FAFC) }
    );
    const matJeans = upgradePhysical(
      Textures.buildPBRMaterial({ color: 0xFFFFFF, roughness: 0.86, metalness: 0.02 }, texDenim, { normalStrength: 2.6, minRough: 0.76, maxRough: 0.96 }),
      { vertexColors: true, sheen: 0.25, sheenRoughness: 0.92, sheenColor: new THREE.Color(0x526D8E) }
    );
    const matLeather = upgradePhysical(
      Textures.buildPBRMaterial({ color: 0x4A2B1D, roughness: 0.42, metalness: 0.08 }, texLeather, { normalStrength: 2.0, minRough: 0.32, maxRough: 0.58 }),
      { clearcoat: 0.28, clearcoatRoughness: 0.42 }
    );
    const matSneakerUpper = upgradePhysical(
      Textures.buildPBRMaterial({ color: 0xFFFFFF, roughness: 0.62, metalness: 0.04 }, texSneaker, { normalStrength: 1.9, minRough: 0.50, maxRough: 0.82 }),
      { sheen: 0.22, sheenRoughness: 0.75 }
    );
    const matSoleWhite = Textures.buildPBRMaterial({ color: 0xEFECE6, roughness: 0.58, metalness: 0.02 }, texSoleBump, { useAlbedo: false, normalStrength: 1.2, minRough: 0.48, maxRough: 0.74 });
    const matSoleDark = Textures.buildPBRMaterial({ color: 0x161D27, roughness: 0.84 }, texSoleBump, { useAlbedo: false, normalStrength: 2.0, minRough: 0.74, maxRough: 0.95 });
    const matSkin = upgradePhysical(
      Textures.buildPBRMaterial({ color: 0xFFFFFF, roughness: 0.54, metalness: 0.01 }, texSkin, { normalStrength: 0.85, minRough: 0.44, maxRough: 0.68 }),
      { sheen: 0.16, sheenRoughness: 0.68, sheenColor: new THREE.Color(0xF5BFA1) }
    );
    const matHeadSkin = upgradePhysical(
      Textures.buildPBRMaterial({ color: 0xFFFFFF, roughness: 0.54, metalness: 0.01 }, texSkin, { normalStrength: 0.85, minRough: 0.44, maxRough: 0.68 }),
      { vertexColors: true, sheen: 0.18, sheenRoughness: 0.65, sheenColor: new THREE.Color(0xF5BFA1) }
    );
    const matHair = upgradePhysical(
      Textures.buildPBRMaterial({ color: 0x291D18, roughness: 0.68, metalness: 0.06 }, texHair, { normalStrength: 2.4, minRough: 0.52, maxRough: 0.86 }),
      { vertexColors: true, sheen: 0.52, sheenRoughness: 0.54, sheenColor: new THREE.Color(0x6B4B3A) }
    );
    const matBadge = new THREE.MeshStandardMaterial({ map: texBadge ?? undefined, color: 0xFFFFFF, roughness: 0.22, metalness: 0.90, transparent: true });
    const matMetal = Textures.buildPBRMaterial({ color: 0x9FAAB8, roughness: 0.24, metalness: 0.88 }, texMetal, { normalStrength: 0.9, minRough: 0.16, maxRough: 0.36 });
    const matGlasses = new THREE.MeshPhysicalMaterial({ color: 0x1E2530, roughness: 0.20, metalness: 0.78, clearcoat: 0.45, clearcoatRoughness: 0.2 });
    const matBrass = Textures.buildPBRMaterial({ color: 0xD98B26, roughness: 0.26, metalness: 0.86 }, texMetal, { normalStrength: 0.9, minRough: 0.18, maxRough: 0.40 });
    const matSclera = new THREE.MeshPhysicalMaterial({ color: 0xF4F2EE, roughness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.12 });
    const matIris = new THREE.MeshPhysicalMaterial({ color: 0x23333D, roughness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.05 });
    const matEyelid = new THREE.MeshStandardMaterial({ color: 0x3D2B22, roughness: 0.68 });
    const matMouth = new THREE.MeshStandardMaterial({ color: 0xA86954, roughness: 0.68 });

    // --- Helper: Vertex-deformed sculpted pelvis/hips (smooth taper into thigh sockets, glute contour, AO) ---
    const pelvisGeo = new THREE.SphereGeometry(1, 24, 16);
    {
      const pos = pelvisGeo.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        let nx = pos.getX(i);
        let ny = pos.getY(i);
        let nz = pos.getZ(i);
        const rx = 0.132 * (1.0 - 0.08 * smoothstep(-0.2, -1.0, ny));
        const ry = 0.088;
        let rz = 0.092;
        if (nz < 0) rz += 0.015 * Math.sin(clamp(-nz, 0, 1) * Math.PI * 0.7) * (1 - 0.4 * Math.abs(ny));
        // Slight central lower inseam tuck so thighs separate naturally
        const inseam = (1 - smoothstep(0.0, 0.36, Math.abs(nx))) * smoothstep(-0.15, -0.95, ny);
        ny += inseam * 0.18;
        pos.setXYZ(i, nx * rx, ny * ry, nz * rz);
        const ao = 0.84 + 0.16 * smoothstep(-0.85, 0.55, ny) - inseam * 0.22;
        col[i * 3] = ao;
        col[i * 3 + 1] = ao;
        col[i * 3 + 2] = ao;
      }
      pelvisGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      pelvisGeo.computeVertexNormals();
    }
    const pelvis = new THREE.Mesh(pelvisGeo, matJeans);
    pelvis.position.set(0, 0.655, -0.004);
    pelvis.castShadow = true;
    pelvis.receiveShadow = true;
    root.add(pelvis);

    // --- 1. Sculpted Athletic Torso & Tailored Open Field Jacket (Pivots at waist y = 0.72m) ---
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.72, 0);

    // Inner fitted crew-neck tee (anatomical chest/pecs, sternum dip, lumbar curve, subtle AO shading)
    const teeGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 18, false);
    {
      const pos = teeGeo.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i); // -0.5 .. +0.5
        const vz = pos.getZ(i);
        const t = vy + 0.5;     // 0 (hem) .. 1 (collar)
        const rad = Math.hypot(vx, vz) || 1;
        const ux = vx / rad;
        const uz = vz / rad;
        const radialScale = rad; // 0 for cap centers, 1 for side wall

        // Width/depth profile along height
        const waistW = 0.122 + 0.025 * smoothstep(0.18, 0.68, t) - 0.008 * Math.exp(-Math.pow((t - 0.28) / 0.14, 2));
        const neckPinch = smoothstep(0.84, 1.0, t);
        let halfW = waistW * (1 - 0.50 * neckPinch);
        let halfD = (0.078 + 0.017 * smoothstep(0.22, 0.70, t)) * (1 - 0.42 * neckPinch);

        // Subtle pectoral fullness & slight sternum valley
        const pecZone = smoothstep(0.42, 0.72, t) * (1 - smoothstep(0.76, 0.94, t)) * Math.max(0, uz);
        const pecCurve = Math.sin(clamp(Math.abs(ux) * 1.45, 0, Math.PI));
        const sternumDip = Math.exp(-Math.pow(ux / 0.20, 2)) * 0.0055 * pecZone;
        const backArch = Math.exp(-Math.pow((t - 0.28) / 0.22, 2)) * 0.010 * Math.max(0, -uz);
        const zOff = (pecZone * (0.007 + 0.008 * pecCurve) - sternumDip) + backArch;

        const y = -0.04 + t * 0.42;
        pos.setXYZ(i, ux * halfW * radialScale, y, uz * halfD * radialScale + zOff * radialScale);

        // Subtle shadow inside jacket opening & under collar
        const sideAO = 1.0 - 0.16 * smoothstep(0.35, 0.95, Math.abs(ux));
        const topAO = 1.0 - 0.10 * smoothstep(0.82, 1.0, t);
        const botAO = 0.88 + 0.12 * smoothstep(0.0, 0.22, t);
        const c = clamp(sideAO * topAO * botAO, 0.72, 1.0);
        col[i * 3] = c;
        col[i * 3 + 1] = c;
        col[i * 3 + 2] = c * 1.01;
      }
      teeGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      teeGeo.computeVertexNormals();
    }
    const teeMesh = new THREE.Mesh(teeGeo, matTee);
    teeMesh.castShadow = true;
    teeMesh.receiveShadow = true;
    this.torsoPivot.add(teeMesh);

    // Sculpted Open Wrap-Around Tailored Field Jacket Shell (with shoulder slope, waist cinch, cloth creases & AO!)
    const jOpenHalf = 0.31; // front V-opening half angle around +Z
    const jacketGeo = new THREE.CylinderGeometry(1, 1, 1, 36, 22, true, jOpenHalf, Math.PI * 2 - jOpenHalf * 2);
    const jacketPointOnSurface = (angle: number, t: number, radialPad = 0): THREE.Vector3 => {
      const ux = Math.sin(angle);
      const uz = Math.cos(angle);
      // Tailored athletic silhouette: slight hem flare -> trim waist -> broad chest -> soft shoulder slope -> neck
      const hemFlare = 0.011 * Math.pow(1 - smoothstep(0.0, 0.28, t), 1.4);
      const waistCinch = -0.008 * Math.exp(-Math.pow((t - 0.34) / 0.16, 2));
      const chestBroad = 0.024 * smoothstep(0.34, 0.78, t);
      const shoulderSlope = smoothstep(0.86, 1.0, t);
      const halfW = (0.146 + hemFlare + waistCinch + chestBroad) * (1 - 0.44 * shoulderSlope) + radialPad;
      const halfD = (0.098 + hemFlare * 0.65 + waistCinch * 0.55 + chestBroad * 0.55) * (1 - 0.32 * shoulderSlope) + radialPad;

      // Subtle drape pleats at waist/flanks + scapula fullness in upper back
      const fold =
        Math.sin(angle * 7.0 + t * 4.5) * 0.0022 * (1 - smoothstep(0.55, 0.92, t)) +
        Math.sin(t * 20.0 + Math.abs(ux) * 3.0) * 0.0014 * Math.exp(-Math.pow((t - 0.32) / 0.18, 2));
      const backScapula = Math.exp(-Math.pow((t - 0.72) / 0.16, 2)) * 0.008 * Math.max(0, -uz) * Math.sin(clamp(Math.abs(ux) * 1.9, 0, Math.PI));
      const lumbar = Math.exp(-Math.pow((t - 0.30) / 0.20, 2)) * 0.010 * Math.max(0, -uz);

      // Gentle V-opening widening slightly toward collar for natural open-jacket drape
      const vSpread = smoothstep(0.52, 0.96, t) * 0.010;
      const x = ux * (halfW + fold) + (ux >= 0 ? vSpread : -vSpread) * (Math.abs(uz) > 0.5 ? 0.5 : 0);
      const z = uz * (halfD + fold) - backScapula + lumbar;
      const y = -0.162 + t * 0.532;
      return new THREE.Vector3(x, y, z);
    };
    {
      const pos = jacketGeo.attributes.position as THREE.BufferAttribute;
      const uv = jacketGeo.attributes.uv as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const u = uv.getX(i); // 0..1 across open arc
        const t = uv.getY(i); // 0 (hem) .. 1 (collar)
        const angle = jOpenHalf + u * (Math.PI * 2 - jOpenHalf * 2);
        const p = jacketPointOnSurface(angle, t, 0);
        pos.setXYZ(i, p.x, p.y, p.z);

        // Ambient occlusion at waist crease, hem, under-collar, and subtle sunlit top shoulders
        const hemAO = 0.86 + 0.14 * smoothstep(0.0, 0.14, t);
        const waistAO = 1.0 - 0.10 * Math.exp(-Math.pow((t - 0.32) / 0.12, 2));
        const collarAO = 1.0 - 0.12 * smoothstep(0.88, 1.0, t);
        const shoulderLift = 1.0 + 0.09 * smoothstep(0.68, 0.92, t) * Math.abs(Math.sin(angle));
        const edgeAO = 0.88 + 0.12 * smoothstep(0.0, 0.12, Math.min(u, 1 - u));
        const c = clamp(hemAO * waistAO * collarAO * shoulderLift * edgeAO, 0.68, 1.08);
        col[i * 3] = c;
        col[i * 3 + 1] = c;
        col[i * 3 + 2] = c * 1.02;
      }
      jacketGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      jacketGeo.computeVertexNormals();
    }
    const jacketShell = new THREE.Mesh(jacketGeo, matJacket);
    jacketShell.castShadow = true;
    jacketShell.receiveShadow = true;
    this.torsoPivot.add(jacketShell);

    // Rolled thick front zipper facings, metal zipper teeth, curved hem binding & notched lapels hugging the jacket!
    const buildCurveTrim = (points: THREE.Vector3[], radius: number, mat: THREE.Material, segs = 18) => {
      const m = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segs, radius, 7, false),
        mat
      );
      m.castShadow = true;
      this.torsoPivot!.add(m);
    };

    // Hem binding tube hugging lower jacket curve
    const hemPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 24; k++) {
      const a = jOpenHalf + (k / 24) * (Math.PI * 2 - jOpenHalf * 2);
      hemPts.push(jacketPointOnSurface(a, 0.015, 0.002));
    }
    buildCurveTrim(hemPts, 0.0085, matJacketDark, 28);

    // Curved front facing/zipper rails & folded notched lapels on left/right chest
    ([-1, 1] as const).forEach((side) => {
      const edgeAngle = side > 0 ? jOpenHalf : Math.PI * 2 - jOpenHalf;
      const facingPts: THREE.Vector3[] = [];
      const zipPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 10; k++) {
        const t = 0.02 + (k / 10) * 0.90;
        facingPts.push(jacketPointOnSurface(edgeAngle, t, 0.003));
        zipPts.push(jacketPointOnSurface(edgeAngle + side * 0.03, t, 0.007));
      }
      buildCurveTrim(facingPts, 0.009, matJacketDark, 14);
      buildCurveTrim(zipPts, 0.0032, matMetal, 14);

      // Folded lapel curve sweeping outward from chest up into collar
      const lapelPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 8; k++) {
        const s = k / 8;
        const a = edgeAngle + side * (0.04 + 0.34 * Math.sin(s * Math.PI * 0.85));
        const t = 0.62 + s * 0.34;
        lapelPts.push(jacketPointOnSurface(a, t, 0.011));
      }
      buildCurveTrim(lapelPts, 0.0125, matJacketDark, 12);

      // Contoured hip flap pocket hugging lower jacket flank
      const pktPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 5; k++) {
        const s = k / 5;
        const a = side > 0 ? 0.56 + s * 0.42 : Math.PI * 2 - (0.56 + s * 0.42);
        const t = 0.24 - s * 0.03;
        pktPts.push(jacketPointOnSurface(a, t, 0.006));
      }
      buildCurveTrim(pktPts, 0.010, matJacketDark, 8);

      // Contoured shoulder epaulette hugging trapezius slope
      const epPts: THREE.Vector3[] = [];
      for (let k = 0; k <= 4; k++) {
        const s = k / 4;
        epPts.push(jacketPointOnSurface(side > 0 ? Math.PI * 0.5 : Math.PI * 1.5, 0.84 + s * 0.13, 0.005));
      }
      buildCurveTrim(epPts, 0.012, matJacketDark, 6);
      const rivetPos = jacketPointOnSurface(side > 0 ? Math.PI * 0.5 : Math.PI * 1.5, 0.955, 0.015);
      const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.008, 8), matBrass);
      rivet.position.copy(rivetPos);
      rivet.rotation.z = side * -0.45;
      this.torsoPivot!.add(rivet);
    });

    // Brass zipper pull tab
    const zipPullPos = jacketPointOnSurface(jOpenHalf + 0.03, 0.78, 0.013);
    const zipPull = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.020, 0.008), matBrass);
    zipPull.position.copy(zipPullPos);
    this.torsoPivot.add(zipPull);

    // Left breast welt pocket + folded crimson pocket square + clipped silver field pen!
    const cpPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 4; k++) {
      cpPts.push(jacketPointOnSurface(0.55 + (k / 4) * 0.34, 0.70, 0.006));
    }
    buildCurveTrim(cpPts, 0.007, matJacketDark, 6);
    const psPos = jacketPointOnSurface(0.68, 0.722, 0.010);
    const pocketSquare = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.014, 0.007), matAccent);
    pocketSquare.position.copy(psPos);
    pocketSquare.rotation.set(-0.08, -0.58, -0.10);
    this.torsoPivot.add(pocketSquare);
    const penPos = jacketPointOnSurface(0.84, 0.728, 0.013);
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0028, 0.044, 6), matMetal);
    pen.position.copy(penPos);
    pen.rotation.set(-0.18, -0.65, -0.08);
    this.torsoPivot.add(pen);

    // Curved rear yoke seam, waist cinch tab with brass snaps & center vent
    const yokePts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) {
      const a = Math.PI * 0.62 + (k / 12) * (Math.PI * 0.76);
      yokePts.push(jacketPointOnSurface(a, 0.76, 0.004));
    }
    buildCurveTrim(yokePts, 0.006, matJacketDark, 14);
    const waistTabPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 10; k++) {
      const a = Math.PI * 0.76 + (k / 10) * (Math.PI * 0.48);
      waistTabPts.push(jacketPointOnSurface(a, 0.30, 0.005));
    }
    buildCurveTrim(waistTabPts, 0.010, matJacketDark, 12);
    ([Math.PI * 0.79, Math.PI * 1.21] as const).forEach((ba) => {
      const bp = jacketPointOnSurface(ba, 0.30, 0.013);
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.009, 8), matBrass);
      btn.rotation.x = Math.PI / 2;
      btn.position.copy(bp);
      this.torsoPivot!.add(btn);
    });
    const ventPts = [
      jacketPointOnSurface(Math.PI, 0.02, 0.004),
      jacketPointOnSurface(Math.PI, 0.28, 0.004)
    ];
    buildCurveTrim(ventPts, 0.0055, matJacketDark, 4);

    this.coatFlapL = null;
    this.coatFlapR = null;

    // Structured turned-up collar wrapping smoothly around sides & back of neck
    const collarGeo = new THREE.CylinderGeometry(0.080, 0.095, 0.062, 22, 2, true, 0.52, Math.PI * 2 - 1.04);
    collarGeo.scale(1.0, 1.0, 0.88);
    const collar = new THREE.Mesh(collarGeo, matJacketDark);
    collar.position.set(0, 0.378, -0.006);
    collar.castShadow = true;
    this.torsoPivot.add(collar);

    // Helper: ensures geometries sharing a vertex-colored PBR material render at true albedo (never black!)
    const fillWhiteCol = (geo: THREE.BufferGeometry) => {
      if (geo.attributes.color) return geo;
      const n = geo.attributes.position.count;
      const arr = new Float32Array(n * 3);
      arr.fill(1.0);
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return geo;
    };

    // Crew-neck tee neckline ring
    const teeNeck = new THREE.Mesh(fillWhiteCol(new THREE.TorusGeometry(0.060, 0.0085, 8, 20)), matTee);
    teeNeck.rotation.x = Math.PI * 0.52;
    teeNeck.position.set(0, 0.354, 0.009);
    this.torsoPivot.add(teeNeck);

    // Rich cognac leather belt + brushed steel buckle + belt loops
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.130, 0.130, 0.036, 20), matLeather);
    belt.scale.set(1.02, 1.0, 0.67);
    belt.position.set(0, -0.020, 0.002);
    this.torsoPivot.add(belt);
    const buckleFrame = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.036, 0.014), matMetal);
    buckleFrame.position.set(0, -0.020, 0.089);
    const buckleInner = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 0.016), matLeather);
    buckleInner.position.set(0, -0.020, 0.089);
    const bucklePin = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.004, 0.018), matMetal);
    bucklePin.position.set(0.005, -0.020, 0.090);
    this.torsoPivot.add(buckleFrame, buckleInner, bucklePin);

    ([-0.095, -0.042, 0.042, 0.095] as const).forEach((lx) => {
      const loopF = new THREE.Mesh(fillWhiteCol(new THREE.BoxGeometry(0.010, 0.046, 0.010)), matJeans);
      loopF.position.set(lx, -0.020, 0.084);
      this.torsoPivot!.add(loopF);
    });

    // Practical Investigator Gear: Gold Shield Badge (left hip) + Compact Leather Field Pouch (right hip)
    const badgeBack = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.042, 0.009), matLeather);
    badgeBack.position.set(-0.088, -0.035, 0.072);
    badgeBack.rotation.y = 0.65;
    const badgeFace = new THREE.Mesh(new THREE.PlaneGeometry(0.034, 0.038), matBadge);
    badgeFace.position.set(-0.092, -0.035, 0.077);
    badgeFace.rotation.y = 0.65;
    this.torsoPivot.add(badgeBack, badgeFace);

    const pouchGroup = new THREE.Group();
    const pouchBody = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.076, 0.032), matLeather);
    const pouchFlap = new THREE.Mesh(new THREE.BoxGeometry(0.070, 0.032, 0.036), matLeather);
    pouchFlap.position.set(0, 0.024, 0.002);
    const pouchSnap = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.008, 8), matBrass);
    pouchSnap.rotation.x = Math.PI / 2;
    pouchSnap.position.set(0, 0.012, 0.021);
    pouchGroup.add(pouchBody, pouchFlap, pouchSnap);
    pouchGroup.position.set(0.118, -0.048, 0.038);
    pouchGroup.rotation.y = -1.18;
    pouchGroup.castShadow = true;
    this.torsoPivot.add(pouchGroup);

    // Rear jeans patch pockets on pelvis bridge
    ([-0.064, 0.064] as const).forEach((px) => {
      const pocketR = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.074, 0.012), matJacketDark);
      pocketR.position.set(px, 0.635, -0.088);
      pocketR.rotation.y = px < 0 ? 0.22 : -0.22;
      root.add(pocketR);
    });

    // --- 2. Anatomically Sculpted Head, Continuous Swept Hair, Eyelids & Half-Rim Glasses ---
    const headGroup = new THREE.Group();
    this.headGroup = headGroup;
    headGroup.position.set(0, 0.425, 0.005);

    // Natural tapered neck with subtle sternocleidomastoid tilt
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.048, 0.092, 16), matSkin);
    neck.position.set(0, -0.012, -0.005);
    neck.rotation.x = 0.08;
    neck.castShadow = true;
    headGroup.add(neck);

    // Vertex-deformed asymmetric organic human head (jaw, chin, cheekbones, brow ridge, eye sockets, occiput!)
    const headGeo = new THREE.SphereGeometry(1, 32, 24);
    {
      const pos = headGeo.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const nx = pos.getX(i);
        const ny = pos.getY(i);
        const nz = pos.getZ(i);
        const absX = Math.abs(nx);

        let rx = 0.079;
        let ry = 0.101;
        let rz = 0.092;

        // Tapered jawline -> defined chin bottom
        const jawT = smoothstep(0.08, -0.96, ny);
        rx *= 1.0 - 0.34 * Math.pow(jawT, 1.35);
        // Subtle masculine jaw angle corner
        const jawCorner = Math.exp(-Math.pow((ny + 0.45) / 0.20, 2)) * smoothstep(0.45, 0.85, absX) * (1 - smoothstep(0.25, -0.35, nz));
        rx += jawCorner * 0.008;

        // Occipital skull fullness behind ears & clean nape taper
        const occiput = smoothstep(0.1, -0.85, nz) * smoothstep(-0.35, 0.35, ny) * (1 - smoothstep(0.6, 0.96, ny));
        const napeTaper = smoothstep(-0.35, -0.98, ny) * smoothstep(0.0, -0.75, nz);
        rz += occiput * 0.012 - napeTaper * 0.018;

        // Face contours (front side nz > 0)
        const faceMask = smoothstep(0.18, 0.65, nz);
        const chinPush = smoothstep(-0.55, -0.88, ny) * (1 - smoothstep(0.15, 0.55, absX)) * faceMask * 0.010;
        const browRidge = Math.exp(-Math.pow((ny - 0.22) / 0.12, 2)) * (1 - smoothstep(0.35, 0.85, absX)) * faceMask * 0.0065;
        const eyeSocket = Math.exp(-Math.pow((ny - 0.02) / 0.13, 2)) * Math.exp(-Math.pow((absX - 0.34) / 0.18, 2)) * faceMask * -0.009;
        const cheekFull = Math.exp(-Math.pow((ny + 0.16) / 0.16, 2)) * Math.exp(-Math.pow((absX - 0.50) / 0.22, 2)) * faceMask * 0.0065;
        const cheekHollow = Math.exp(-Math.pow((ny + 0.44) / 0.16, 2)) * smoothstep(0.25, 0.72, absX) * faceMask * -0.005;
        const templeFlat = Math.exp(-Math.pow((ny - 0.30) / 0.22, 2)) * smoothstep(0.65, 0.95, absX) * -0.003;

        const x = nx * (rx + cheekHollow * 0.6 + templeFlat);
        const y = ny * ry + 0.101;
        const z = nz * rz + chinPush + browRidge + eyeSocket + cheekFull;
        pos.setXYZ(i, x, y, z);

        // Warm subsurface tint + soft AO under jaw, in eye sockets, and around temples/hairline
        const underJawAO = 1.0 - 0.18 * smoothstep(-0.55, -0.96, ny);
        const socketAO = 1.0 - 0.16 * Math.exp(-Math.pow((ny - 0.02) / 0.13, 2)) * Math.exp(-Math.pow((absX - 0.34) / 0.18, 2)) * faceMask;
        const warmth = cheekFull * 12.0;
        col[i * 3] = clamp((underJawAO * socketAO) + warmth * 0.05, 0.72, 1.04);
        col[i * 3 + 1] = clamp((underJawAO * socketAO) - warmth * 0.02, 0.70, 1.0);
        col[i * 3 + 2] = clamp((underJawAO * socketAO) - warmth * 0.04, 0.68, 0.98);
      }
      headGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      headGeo.computeVertexNormals();
    }
    const headMesh = new THREE.Mesh(headGeo, matHeadSkin);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    headGroup.add(headMesh);

    // Sculpted Ears (subtle helix rim + lobe)
    ([-1, 1] as const).forEach((s) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), matSkin);
      ear.scale.set(0.42, 0.92, 0.65);
      ear.position.set(s * 0.079, 0.095, -0.008);
      ear.rotation.y = s * -0.18;
      headGroup.add(ear);
    });

    // Sculpted Nose (bridge + rounded tip + subtle nostril wings)
    const noseBridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.028, 4, 8), matSkin);
    noseBridge.position.set(0, 0.088, 0.089);
    noseBridge.rotation.x = -0.24;
    headGroup.add(noseBridge);
    const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 10, 8), matSkin);
    noseTip.scale.set(1.06, 0.76, 0.96);
    noseTip.position.set(0, 0.072, 0.099);
    headGroup.add(noseTip);
    ([-0.007, 0.007] as const).forEach((nx) => {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 6), matSkin);
      wing.position.set(nx, 0.071, 0.094);
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 6, 6), matEyelid);
      nostril.position.set(nx * 0.75, 0.067, 0.095);
      headGroup.add(wing, nostril);
    });

    // Subtle contoured lips / mouth
    const upperLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0038, 0.024, 4, 6), matMouth);
    upperLip.rotation.z = Math.PI / 2;
    upperLip.position.set(0, 0.044, 0.084);
    const lowerLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0042, 0.020, 4, 6), matMouth);
    lowerLip.rotation.z = Math.PI / 2;
    lowerLip.position.set(0, 0.039, 0.083);
    headGroup.add(upperLip, lowerLip);

    // Expressive eyes (sclera + iris + catchlight + upper eyelid lashline) & arched brows
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: 0xBAE6FD,
      roughness: 0.05,
      metalness: 0.12,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.18
    });
    const glassesBridge = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.0042, 0.005), matGlasses);
    glassesBridge.position.set(0, 0.104, 0.097);
    headGroup.add(glassesBridge);

    ([-1, 1] as const).forEach((s) => {
      const gx = s * 0.027;
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 12, 10), matSclera);
      sclera.scale.set(1.12, 0.78, 0.52);
      sclera.position.set(gx, 0.102, 0.080);
      headGroup.add(sclera);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0064, 10, 8), matIris);
      iris.position.set(gx, 0.102, 0.085);
      headGroup.add(iris);

      const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.0020, 6, 6), matSclera);
      catchlight.position.set(gx + 0.0022, 0.1044, 0.0902);
      headGroup.add(catchlight);

      // Subtle upper eyelid/lashline arc so gaze reads calm & focused instead of wide-eyed
      const eyelid = new THREE.Mesh(new THREE.TorusGeometry(0.0125, 0.0022, 6, 12, Math.PI * 0.92), matEyelid);
      eyelid.position.set(gx, 0.102, 0.083);
      eyelid.rotation.z = Math.PI * 0.04;
      eyelid.scale.set(1.06, 0.76, 1.0);
      headGroup.add(eyelid);

      const brow = new THREE.Mesh(fillWhiteCol(new THREE.CapsuleGeometry(0.0038, 0.022, 4, 6)), matHair);
      brow.position.set(gx, 0.123, 0.084);
      brow.rotation.z = Math.PI / 2 + s * -0.10;
      headGroup.add(brow);

      // Sleek half-rim gunmetal frames + nose pad + thin temple arm hugging ear
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.0040, 0.0048), matGlasses);
      topBar.position.set(gx, 0.111, 0.096);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.0024, 0.0042), matGlasses);
      botBar.position.set(gx, 0.093, 0.096);
      const outerRim = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.019, 0.0042), matGlasses);
      outerRim.position.set(gx + s * 0.0145, 0.102, 0.096);
      const nosePad = new THREE.Mesh(new THREE.SphereGeometry(0.0026, 6, 6), matMetal);
      nosePad.position.set(gx - s * 0.0125, 0.099, 0.091);
      const templeArm = new THREE.Mesh(new THREE.BoxGeometry(0.0026, 0.0032, 0.092), matGlasses);
      templeArm.position.set(gx + s * 0.029, 0.105, 0.050);
      templeArm.rotation.y = s * -0.26;
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.027, 0.016), lensMat);
      lens.position.set(gx, 0.102, 0.095);
      headGroup.add(topBar, botBar, outerRim, nosePad, templeArm, lens);
    });

    // Continuous Sculpted Swept-Back Hair Shell (conforms tightly to skull with wave ridges & root-to-tip shading!)
    const hairGeo = new THREE.SphereGeometry(1, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.72);
    {
      const pos = hairGeo.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const nx = pos.getX(i);
        const ny = pos.getY(i);
        const nz = pos.getZ(i);
        const absX = Math.abs(nx);

        // Exact sculpted hairline height around circumference
        const frontMask = smoothstep(0.15, 0.78, nz);
        const sideMask = smoothstep(0.45, 0.92, absX) * (1 - smoothstep(0.55, 0.92, nz));
        const backMask = smoothstep(-0.10, -0.78, nz);
        // High clean hairline across forehead + slight natural temple recess, lower wrap at nape
        const frontLine = 0.36 + 0.06 * smoothstep(0.15, 0.60, absX);
        const sideLine = 0.02 - 0.12 * smoothstep(0.05, -0.20, nz); // slight sideburn dip
        const backLine = -0.34;
        const hairlineY = Math.min(
          frontMask > 0.01 ? frontLine : 1.0,
          sideMask > 0.01 ? sideLine * sideMask + 0.35 * (1 - sideMask) : 1.0,
          backMask > 0.01 ? backLine * backMask + 0.05 * (1 - backMask) : 1.0
        );

        // Smooth coverage weight (0 = tucked cleanly inside skull, 1 = full swept volume)
        const cov = smoothstep(hairlineY - 0.06, hairlineY + 0.16, ny);
        const topVol = smoothstep(0.18, 0.88, ny) * (0.55 + 0.45 * smoothstep(-0.55, 0.45, nz));
        // Swept-back wave crest angled slightly right-to-left for modern natural asymmetry
        const quiffLift = smoothstep(-0.25, 0.68, nz) * smoothstep(0.32, 0.92, ny) * (1 - smoothstep(0.35, 0.88, absX)) * 0.014;
        const waveRidge = (Math.cos(nx * 24.0 + nz * 5.0 - 0.4) * 0.5 + 0.5) * 0.0068 * topVol;
        const shellPad = cov > 0.001 ? 0.004 + cov * (0.008 + topVol * 0.011) + quiffLift + waveRidge : -0.004;

        // Base skull coords matched identically to headGeo (so zero gap & zero floating edges!)
        const rx = 0.079 + shellPad;
        const ry = 0.101 + shellPad * 0.95;
        const rz = 0.092 + (nz < 0 ? 0.012 * smoothstep(0.1, -0.85, nz) * smoothstep(-0.35, 0.35, ny) : 0) + shellPad;
        pos.setXYZ(i, nx * rx, ny * ry + 0.102, nz * rz - 0.004);

        // Root-to-tip shading: darker at roots/partings/nape, warm sunlit sheen along swept wave crests!
        const crestLit = 0.78 + 0.34 * (waveRidge / 0.0068) * topVol + 0.10 * smoothstep(0.3, 0.9, ny);
        const napeDark = 0.84 + 0.16 * smoothstep(-0.35, 0.30, ny);
        const c = clamp(crestLit * napeDark, 0.66, 1.18);
        col[i * 3] = c * 1.03;
        col[i * 3 + 1] = c * 0.98;
        col[i * 3 + 2] = c * 0.92;
      }
      hairGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      hairGeo.computeVertexNormals();
    }
    const hairMesh = new THREE.Mesh(hairGeo, matHair);
    hairMesh.castShadow = true;
    headGroup.add(hairMesh);

    this.torsoPivot.add(headGroup);

    // Helper: sculpted anatomical multi-finger hand (contoured metacarpal palm + 4 tapered curled fingers + thumb!)
    const buildHand = (sideSign: -1 | 1): THREE.Mesh => {
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), matSkin);
      palm.scale.set(0.88, 1.24, 0.56);
      palm.castShadow = true;

      const fSpecs: Array<[number, number, number, number]> = [
        [-0.014, 0.032, 0.0052, 0.28],
        [-0.0045, 0.038, 0.0055, 0.24],
        [0.005, 0.035, 0.0053, 0.27],
        [0.014, 0.027, 0.0045, 0.32]
      ];
      for (const [fx, fLen, fRad, curl] of fSpecs) {
        const finger = new THREE.Mesh(new THREE.CapsuleGeometry(fRad, fLen, 3, 6), matSkin);
        finger.position.set(fx * sideSign, -0.023 - fLen * 0.42, 0.005);
        finger.rotation.x = curl;
        palm.add(finger);
      }

      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0072, 0.022, 4, 6), matSkin);
      thumb.position.set(-sideSign * 0.023, -0.004, 0.013);
      thumb.rotation.set(0.40, 0, sideSign * 0.48);
      palm.add(thumb);
      return palm;
    };

    // --- 3. Sculpted Anatomical Arms (continuous shoulder cap, bicep/forearm sleeve folds, cuffed wrist & wristwatch) ---
    const upperArmGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.040, -0.205),
      new THREE.Vector2(0.044, -0.172), // subtle elbow crease fold
      new THREE.Vector2(0.042, -0.145),
      new THREE.Vector2(0.049, -0.095), // bicep / tricep fullness
      new THREE.Vector2(0.052, -0.035),
      new THREE.Vector2(0.047, 0.005)
    ], 18);
    upperArmGeo.scale(0.96, 1.0, 1.06);
    fillWhiteCol(upperArmGeo);

    const forearmGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.029, -0.178),
      new THREE.Vector2(0.033, -0.132),
      new THREE.Vector2(0.040, -0.072),
      new THREE.Vector2(0.042, -0.024),
      new THREE.Vector2(0.039, 0.008)
    ], 18);
    forearmGeo.scale(0.96, 1.0, 1.05);
    fillWhiteCol(forearmGeo);

    const buildArm = (sideSign: -1 | 1): { arm: THREE.Group; forearm: THREE.Group; hand: THREE.Mesh } => {
      const arm = new THREE.Group();
      arm.rotation.order = 'YXZ';
      arm.position.set(sideSign * 0.172, 0.295, -0.004);

      const deltoid = new THREE.Mesh(fillWhiteCol(new THREE.SphereGeometry(0.053, 16, 12)), matJacket);
      deltoid.scale.set(1.02, 1.10, 0.96);
      deltoid.castShadow = true;
      arm.add(deltoid);

      const upper = new THREE.Mesh(upperArmGeo, matJacket);
      upper.castShadow = true;
      arm.add(upper);

      const forearm = new THREE.Group();
      forearm.position.set(0, -0.205, 0);

      const elbowCap = new THREE.Mesh(fillWhiteCol(new THREE.SphereGeometry(0.042, 14, 10)), matJacket);
      elbowCap.castShadow = true;
      forearm.add(elbowCap);

      // Subtle contoured suede elbow patch hugging rear elbow curve
      const elbowPatch = new THREE.Mesh(new THREE.SphereGeometry(0.031, 10, 8), matJacketDark);
      elbowPatch.scale.set(0.90, 1.28, 0.34);
      elbowPatch.position.set(0, -0.022, -0.031);
      forearm.add(elbowPatch);

      const lower = new THREE.Mesh(forearmGeo, matJacket);
      lower.castShadow = true;
      forearm.add(lower);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.030, 0.028, 16), matJacketDark);
      cuff.position.y = -0.170;
      const cuffBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.008, 8), matBrass);
      cuffBtn.rotation.z = Math.PI / 2;
      cuffBtn.position.set(sideSign * 0.032, -0.168, -0.008);
      const innerCuff = new THREE.Mesh(fillWhiteCol(new THREE.CylinderGeometry(0.027, 0.026, 0.015, 14)), matTee);
      innerCuff.position.y = -0.186;
      forearm.add(cuff, cuffBtn, innerCuff);

      // Cognac leather wristwatch with brushed steel bezel on left wrist
      if (sideSign === -1) {
        const watchBand = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.0052, 6, 14), matLeather);
        watchBand.rotation.x = Math.PI / 2;
        watchBand.position.y = -0.194;
        const watchFace = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.008, 14), matMetal);
        watchFace.rotation.z = Math.PI / 2;
        watchFace.position.set(-0.026, -0.194, 0.004);
        const watchDial = new THREE.Mesh(new THREE.CircleGeometry(0.010, 12), matGlasses);
        watchDial.rotation.y = -Math.PI / 2;
        watchDial.position.set(-0.0305, -0.194, 0.004);
        forearm.add(watchBand, watchFace, watchDial);
      }

      const hand = buildHand(sideSign);
      hand.position.set(0, -0.214, 0);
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

    // Detailed 3D Soda Can Prop (shown when buying & drinking from Corner Bite vending machine)
    const canGroup = new THREE.Group();
    const canBodyMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.22, metalness: 0.54 });
    const canMetalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.20, metalness: 0.88 });
    const canStripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.15 });
    const canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.118, 12), canBodyMat);
    const canStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.0326, 0.0326, 0.024, 12), canStripeMat);
    canStripe.position.y = 0.01;
    const canTop = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.015, 12), canMetalMat);
    canTop.position.y = 0.066;
    const canBot = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.014, 12), canMetalMat);
    canBot.position.y = -0.066;
    const pullTab = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0022, 6, 10), canMetalMat);
    pullTab.rotation.x = Math.PI / 2;
    pullTab.position.set(0.006, 0.075, 0.005);
    canGroup.add(canBody, canStripe, canTop, canBot, pullTab);
    canGroup.position.set(0.01, -0.225, 0.045);
    canGroup.rotation.set(Math.PI * 0.5, 0, 0);
    canGroup.visible = false;
    this.rightForearmPivot.add(canGroup);
    this.drinkCanGroup = canGroup;
    this.drinkCanBodyMat = canBodyMat;

    this.torsoPivot.add(this.rightArmPivot);

    root.add(this.torsoPivot);

    // --- 4. Sculpted Anatomical Legs (denim crease rings + contoured ExtrudeGeometry ergonomic sneakers!) ---
    const thighGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.051, -0.31),
      new THREE.Vector2(0.056, -0.255), // subtle knee-break fold
      new THREE.Vector2(0.058, -0.21),
      new THREE.Vector2(0.066, -0.12),
      new THREE.Vector2(0.070, -0.04),
      new THREE.Vector2(0.066, 0.01)
    ], 18);
    thighGeo.scale(0.95, 1.0, 1.06);

    const calfGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.039, -0.275),
      new THREE.Vector2(0.044, -0.242), // slight denim stack fold above cuff
      new THREE.Vector2(0.043, -0.205),
      new THREE.Vector2(0.053, -0.115),
      new THREE.Vector2(0.055, -0.055),
      new THREE.Vector2(0.052, 0.006)
    ], 18);
    calfGeo.scale(0.94, 1.0, 1.08);

    fillWhiteCol(thighGeo);
    fillWhiteCol(calfGeo);

    // Aerodynamic low-top sneaker side silhouette extruded cleanly (upper + contoured midsole + lugged outsole!)
    const sneakerShape = new THREE.Shape();
    sneakerShape.moveTo(-0.075, -0.014);
    sneakerShape.lineTo(0.088, -0.014);
    sneakerShape.quadraticCurveTo(0.104, -0.006, 0.095, 0.010);
    sneakerShape.quadraticCurveTo(0.058, 0.022, 0.025, 0.044);
    sneakerShape.lineTo(0.005, 0.048);
    sneakerShape.quadraticCurveTo(-0.025, 0.028, -0.056, 0.034);
    sneakerShape.quadraticCurveTo(-0.076, 0.038, -0.078, 0.012);
    sneakerShape.closePath();
    const sneakerUpperGeo = new THREE.ExtrudeGeometry(sneakerShape, {
      depth: 0.068,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.005,
      bevelSegments: 2
    });
    sneakerUpperGeo.translate(0, 0, -0.034);
    sneakerUpperGeo.rotateY(-Math.PI / 2);

    // Contoured ergonomic midsole (replaces sharp rectangular BoxGeometry brick!)
    const midsoleShape = new THREE.Shape();
    midsoleShape.moveTo(-0.079, -0.032);
    midsoleShape.lineTo(0.074, -0.032);
    midsoleShape.quadraticCurveTo(0.100, -0.030, 0.105, -0.016); // curved toe spring!
    midsoleShape.lineTo(0.102, -0.010);
    midsoleShape.lineTo(-0.080, -0.010);
    midsoleShape.quadraticCurveTo(-0.086, -0.022, -0.079, -0.032);
    midsoleShape.closePath();
    const midsoleGeo = new THREE.ExtrudeGeometry(midsoleShape, {
      depth: 0.072,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.003,
      bevelSegments: 2
    });
    midsoleGeo.translate(0, 0, -0.036);
    midsoleGeo.rotateY(-Math.PI / 2);

    // Contoured rubber outsole tread hugging midsole bottom
    const outsoleShape = new THREE.Shape();
    outsoleShape.moveTo(-0.079, -0.041);
    outsoleShape.lineTo(0.072, -0.041);
    outsoleShape.quadraticCurveTo(0.098, -0.039, 0.104, -0.024);
    outsoleShape.lineTo(0.099, -0.020);
    outsoleShape.quadraticCurveTo(0.076, -0.031, 0.068, -0.031);
    outsoleShape.lineTo(-0.078, -0.031);
    outsoleShape.closePath();
    const outsoleGeo = new THREE.ExtrudeGeometry(outsoleShape, {
      depth: 0.072,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.002,
      bevelSegments: 1
    });
    outsoleGeo.translate(0, 0, -0.036);
    outsoleGeo.rotateY(-Math.PI / 2);

    const buildLeg = (xOffset: number, toeOut: number): { hip: THREE.Group; shin: THREE.Group; ankle: THREE.Group } => {
      const hip = new THREE.Group();
      hip.position.set(xOffset, 0.65, 0);
      hip.rotation.y = toeOut;

      const hipCapGeo = new THREE.SphereGeometry(0.068, 16, 12);
      fillWhiteCol(hipCapGeo);
      const hipCap = new THREE.Mesh(hipCapGeo, matJeans);
      hipCap.castShadow = true;
      hip.add(hipCap);

      const thigh = new THREE.Mesh(thighGeo, matJeans);
      thigh.castShadow = true;
      hip.add(thigh);

      const shin = new THREE.Group();
      shin.position.set(0, -0.31, 0);

      const kneeCapGeo = new THREE.SphereGeometry(0.054, 16, 12);
      fillWhiteCol(kneeCapGeo);
      const kneeCap = new THREE.Mesh(kneeCapGeo, matJeans);
      kneeCap.castShadow = true;
      shin.add(kneeCap);

      const calf = new THREE.Mesh(calfGeo, matJeans);
      calf.castShadow = true;
      shin.add(calf);

      // Turned-up selvedge jean cuff + contrast amber stitch ring
      const jeanCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.046, 0.026, 16), matJacketDark);
      jeanCuff.position.y = -0.270;
      const cuffStitch = new THREE.Mesh(new THREE.TorusGeometry(0.0465, 0.0025, 4, 18), matBrass);
      cuffStitch.rotation.x = Math.PI / 2;
      cuffStitch.position.y = -0.262;
      shin.add(jeanCuff, cuffStitch);

      // Articulated Ankle Pivot for true heel-strike / flat-foot / toe-off roll physics
      const ankle = new THREE.Group();
      ankle.position.set(0, -0.305, 0);

      // Sculpted aerodynamic two-tone low-top sneaker with contoured soles & arched TubeGeometry laces
      const shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, 0, 0.026);
      const upper = new THREE.Mesh(sneakerUpperGeo, matSneakerUpper);
      upper.castShadow = true;
      const heelTab = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.028, 0.014), matAccent);
      heelTab.position.set(0, 0.026, -0.072);
      shoeGroup.add(upper, heelTab);

      [-0.042, 0.042].forEach((sx) => {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.010, 0.095), matSoleWhite);
        stripe.position.set(sx, 0.008, 0.008);
        stripe.rotation.x = 0.14;
        shoeGroup.add(stripe);
      });

      // Arched cord shoelaces conforming across the vamp slope
      [0.014, 0.028, 0.042, 0.056].forEach((lz, li) => {
        const ly = 0.040 - li * 0.0045;
        const laceCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.022, ly - 0.004, lz),
          new THREE.Vector3(0, ly + 0.004, lz + 0.002),
          new THREE.Vector3(0.022, ly - 0.004, lz)
        ]);
        shoeGroup.add(new THREE.Mesh(new THREE.TubeGeometry(laceCurve, 6, 0.0028, 5, false), matSoleWhite));
      });

      const midsole = new THREE.Mesh(midsoleGeo, matSoleWhite);
      midsole.castShadow = true;
      const outsole = new THREE.Mesh(outsoleGeo, matSoleDark);
      shoeGroup.add(midsole, outsole);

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
    if (this.isParkouring || this.isRidingMoto || this.housePoseMode !== 'none') return;
    // Try contextual GTA vault (fence/railing/balcony) or mantle (car/short wall/ledge) first!
    if (this.tryParkour(this.lastCollidersRef, this.lastGroundHeightFn, this.lastCarsRef)) {
      return;
    }
    this.jumpBufferTimer = 0.12;
    if (this.isGrounded || this.coyoteTimer > 0) {
      this.executeJump();
    }
  }

  /**
   * GTA-style contextual Parkour Detector:
   *  - Priority 1: Climb / Mantle up onto reachable parked/slow cars (hood, trunk, roof!)
   *  - Priority 2: Vault smoothly over thin fences, porch railings & 2nd-floor balcony railings
   *  - Priority 3: Mantle / Climb up onto short solid walls & ledges (0.45 m .. 2.20 m)
   */
  public tryParkour(
    colliders: BoundingBox2D[] = this.lastCollidersRef,
    getGroundHeight?: (x: number, z: number, currentY?: number) => number,
    cars: ClimbableVehicle[] = this.lastCarsRef
  ): boolean {
    if (this.isParkouring || this.parkourCooldown > 0 || this.isRidingMoto || this.housePoseMode !== 'none' || this.isRolling) {
      return false;
    }

    // Use input direction if moving, otherwise character's facing forward direction
    const fwd = this.getForwardDirection();
    let dirX = fwd.x;
    let dirZ = fwd.z;
    const speed = Math.hypot(this.velX, this.velZ);
    if (speed > 0.35) {
      dirX = this.velX / speed;
      dirZ = this.velZ / speed;
    }
    const dirLen = Math.hypot(dirX, dirZ) || 1;
    dirX /= dirLen;
    dirZ /= dirLen;
    const px = this.position.x;
    const py = this.position.y;
    const pz = this.position.z;
    const yaw = Math.atan2(dirX, dirZ);

    // 1. Check reachable parked/slow cars first (hood / side / roof mantle!)
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (Math.abs(car.speed) >= 3.5) continue;
      const dxC = car.position.x - px;
      const dzC = car.position.z - pz;
      if (dxC * dxC + dzC * dzC > 5.0 * 5.0) continue;

      for (const dist of [0.55, 0.85, 1.15]) {
        const tx = px + dirX * dist;
        const tz = pz + dirZ * dist;
        const topY = car.getWalkableTopHeight(tx, tz);
        if (topY === null) continue;
        const rise = topY - py;
        if (rise >= 0.35 && rise <= 2.25) {
          this.startParkour('mantle', px, py, pz, tx + dirX * 0.22, topY, tz + dirZ * 0.22, yaw, 0.50);
          car.applyRoofWeight?.(1.1);
          return true;
        }
      }
    }

    // 2. Check nearby thin fences / railings (Vault!) and short solid walls / ledges (Mantle!)
    let bestVault: { box: BoundingBox2D; hitX: number; hitZ: number; topY: number; landX: number; landZ: number; landY: number; dist: number } | null = null;
    let bestMantle: { box: BoundingBox2D; hitX: number; hitZ: number; topY: number; landX: number; landZ: number; dist: number } | null = null;

    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (b.maxY === undefined) continue;
      if (b.minY !== undefined && py < b.minY - 0.15) continue;
      const rise = b.maxY - py;
      if (rise < 0.42 || rise > 2.22) continue;

      // Probe along facing ray for first intersection with expanded obstacle box
      for (const dist of [0.35, 0.60, 0.88, 1.12]) {
        const hx = px + dirX * dist;
        const hz = pz + dirZ * dist;
        if (hx < b.minX - 0.14 || hx > b.maxX + 0.14 || hz < b.minZ - 0.14 || hz > b.maxZ + 0.14) continue;

        // Measure obstacle thickness strictly along our approach axis
        const boxW = b.maxX - b.minX;
        const boxD = b.maxZ - b.minZ;
        const thickness = Math.abs(dirX) >= Math.abs(dirZ) ? boxW : boxD;

        if (thickness <= 0.68 && rise <= 1.68) {
          // Thin fence / porch railing / 2nd-floor balcony railing -> GTA Vault!
          const farSpan = thickness + 0.72;
          const lx = hx + dirX * farSpan;
          const lz = hz + dirZ * farSpan;
          // Ensure landing spot isn't blocked inside another solid tall wall
          let blocked = false;
          for (let j = 0; j < colliders.length; j++) {
            if (j === i) continue;
            const o = colliders[j];
            if (o.minY !== undefined && py < o.minY) continue;
            if (o.maxY !== undefined && o.maxY < py + 0.8) continue;
            if (lx > o.minX - 0.22 && lx < o.maxX + 0.22 && lz > o.minZ - 0.22 && lz < o.maxZ + 0.22) {
              blocked = true;
              break;
            }
          }
          if (!blocked && (!bestVault || dist < bestVault.dist)) {
            const landY = getGroundHeight ? getGroundHeight(lx, lz, b.maxY + 0.1) : py;
            bestVault = { box: b, hitX: hx, hitZ: hz, topY: b.maxY, landX: lx, landZ: lz, landY, dist };
          }
        } else if (thickness > 0.68 && rise <= 2.22) {
          // Wide solid short wall / retaining ledge -> GTA Climb-Up Mantle!
          // Skip full-height car collider boxes (cars are handled precisely in step 1 above!)
          let isCarApprox = false;
          for (let k = 0; k < cars.length; k++) {
            const c = cars[k];
            if (Math.abs(hx - c.position.x) < 2.6 && Math.abs(hz - c.position.z) < 2.6) {
              isCarApprox = true;
              break;
            }
          }
          if (isCarApprox) break;
          const lx = hx + dirX * 0.48;
          const lz = hz + dirZ * 0.48;
          if (!bestMantle || dist < bestMantle.dist) {
            bestMantle = { box: b, hitX: hx, hitZ: hz, topY: b.maxY, landX: lx, landZ: lz, dist };
          }
        }
        break;
      }
    }

    if (bestVault) {
      // Clear railing smoothly (clamp drop if vaulting off a 2nd-floor balcony!)
      this.startParkour(
        'vault',
        px, py, pz,
        bestVault.landX, bestVault.landY, bestVault.landZ,
        yaw,
        Math.min(0.56, 0.42 + Math.max(0, bestVault.topY - py) * 0.08),
        Math.max(bestVault.topY + 0.24, Math.max(py, bestVault.landY) + 0.35)
      );
      return true;
    }

    if (bestMantle) {
      this.startParkour(
        'mantle',
        px, py, pz,
        bestMantle.landX, bestMantle.topY, bestMantle.landZ,
        yaw,
        0.46 + Math.max(0, bestMantle.topY - py) * 0.08
      );
      return true;
    }

    return false;
  }

  private startParkour(
    mode: 'mantle' | 'vault',
    sx: number, sy: number, sz: number,
    ex: number, ey: number, ez: number,
    yaw: number,
    duration: number,
    apexOverrideY?: number
  ): void {
    this.isParkouring = true;
    this.parkourMode = mode;
    this.parkourDuration = Math.max(0.36, Math.min(0.68, duration));
    this.parkourTimer = this.parkourDuration;
    this.parkourStart.set(sx, sy, sz);
    this.parkourEnd.set(ex, ey, ez);
    this.parkourEndGroundY = ey;
    const apexY = apexOverrideY ?? (Math.max(sy, ey) + 0.28);
    this.parkourApex.set(
      (sx + ex) * 0.5,
      apexY,
      (sz + ez) * 0.5
    );
    this.parkourYaw = yaw;
    this.velX = 0;
    this.velZ = 0;
    this.verticalVelocity = 0;
    this.isGrounded = false;
    this.isCrouching = false;
    this.isRolling = false;
    this.activeEmote = 'none';
    this.emoteTimer = 0;
    this.coatPitchVel += mode === 'vault' ? 4.5 : 3.2;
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
        case 'KeyZ':
        case 'ControlLeft':
          if (!e.repeat) this.toggleCrouch();
          break;
        case 'KeyB':
          if (!e.repeat) this.triggerDodgeRoll();
          break;
        case 'Digit1':
          if (!e.repeat) this.triggerEmote('wave');
          break;
        case 'Digit2':
          if (!e.repeat) this.triggerEmote('watch');
          break;
        case 'Digit3':
          if (!e.repeat) this.triggerEmote('think');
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
      // Mixamo GLBs exported via Blender (+Y up) face +Z forward, matching PlayerCharacter.getForwardDirection()
      this.model!.rotation.y = 0;
      this.proceduralRoot.visible = false;

      this.model!.traverse((obj: any) => {
        if (obj.isMesh) {
          const oName = String(obj.name || '').toLowerCase();
          const isTinyFeature = oName.includes('eye') || oName.includes('lash') || oName.includes('teeth') || oName.includes('tongue') || oName.includes('mouth');
          obj.castShadow = !isTinyFeature;
          obj.receiveShadow = !isTinyFeature;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat) continue;
            const mName = String(mat.name || obj.name || '').toLowerCase();
            mat.metalness = Math.min(mat.metalness ?? 0.0, 0.15);
            mat.roughness = Math.max(mat.roughness ?? 0.65, 0.42);
            if (mat.map) {
              mat.color.setHex(0xFFFFFF);
            }
            if (mName.includes('hair') || mName.includes('eyelash')) {
              mat.side = THREE.DoubleSide;
              if (mat.alphaMap || mat.transparent || mat.map) {
                mat.alphaTest = mName.includes('eyelash') ? 0.55 : 0.35;
                mat.transparent = false;
                mat.depthWrite = true;
              }
            }
          }
        }
      });

      if (gltf.animations && gltf.animations.length > 0) {
        this.mixer = new THREE.AnimationMixer(this.model!);
        const anims: THREE.AnimationClip[] = gltf.animations;
        const nonTpose = anims.filter(c => !c.name.toLowerCase().includes('tpose') && !c.name.toLowerCase().includes('t-pose'));
        const findClip = (patterns: string[]): THREE.AnimationClip | undefined =>
          nonTpose.find(c => patterns.some(p => c.name.toLowerCase().includes(p.toLowerCase())));

        const idleClip =
          nonTpose.find(c => c.name.toLowerCase() === 'idle') ||
          nonTpose.find(c => {
            const n = c.name.toLowerCase();
            return n.includes('idle') && !n.includes('sit') && !n.includes('pistol') && !n.includes('climb');
          }) ||
          findClip(['stand', 'wait']) ||
          anims[0];
        const walkClip = findClip(['walk', 'stride', 'move']) || anims[3] || nonTpose[0] || anims[0];
        const runClip = findClip(['run', 'sprint', 'jog']) || anims[1] || nonTpose[0] || anims[0];
        const jumpClip = findClip(['jump']);
        const pistolIdleClip = findClip(['pistolidle', 'pistol']);
        const sitIdleClip = findClip(['sitidle', 'sitting', 'sit']);
        const enterCarClip = findClip(['entercar', 'enter_car']);
        const driveIdleClip = findClip(['driveidle', 'drive_idle']);
        const climbClip = findClip(['climb', 'freehang', 'mantle', 'vault']);

        this.actions = {
          Idle: this.mixer.clipAction(idleClip),
          Walk: this.mixer.clipAction(walkClip),
          Run: this.mixer.clipAction(runClip)
        };
        if (jumpClip) {
          const act = this.mixer.clipAction(jumpClip);
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
          this.actions.Jump = act;
        }
        if (pistolIdleClip) {
          this.actions.PistolIdle = this.mixer.clipAction(pistolIdleClip);
        }
        if (sitIdleClip) {
          this.actions.SitIdle = this.mixer.clipAction(sitIdleClip);
        }
        if (enterCarClip) {
          const act = this.mixer.clipAction(enterCarClip);
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
          this.actions.EnterCar = act;
        }
        if (driveIdleClip) {
          this.actions.DriveIdle = this.mixer.clipAction(driveIdleClip);
        }
        if (climbClip) {
          const act = this.mixer.clipAction(climbClip);
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
          this.actions.Climb = act;
        }

        for (const key in this.actions) {
          const action = this.actions[key];
          action.enabled = true;
          action.setEffectiveTimeScale(1);
          action.setEffectiveWeight(key === 'Idle' ? 1 : 0);
          action.play();
        }
        this.currentAction = 'Idle';
      }

      // Attach a properly world-scaled pistol prop to the GLB right hand bone (hidden until [G] equipped!)
      let rightHandBone: THREE.Object3D | null = null;
      this.model!.traverse((child: any) => {
        if (!rightHandBone && child.isBone) {
          const n = String(child.name || '').toLowerCase();
          if (
            n.includes('righthand') &&
            !n.includes('index') &&
            !n.includes('middle') &&
            !n.includes('ring') &&
            !n.includes('pinky') &&
            !n.includes('thumb')
          ) {
            rightHandBone = child;
          }
        }
      });
      if (rightHandBone) {
        this.glbRightHandBone = rightHandBone;
        this.model!.updateMatrixWorld(true);
        const ws = new THREE.Vector3();
        (rightHandBone as THREE.Object3D).getWorldScale(ws);
        const invS = ws.x > 0.0001 ? 1.0 / ws.x : 1.0;
        const pWrap = new THREE.Group();
        pWrap.scale.setScalar(invS * 0.92);
        // Computed from Remy PistolIdle palm center between RightHand & LeftHand
        pWrap.position.set(0.040 * invS, 0.072 * invS, 0.036 * invS);
        const prevSlide = this.pistolSlideMesh;
        const prevMuzzle = this.pistolMuzzleAnchor;
        const gPistol = this.buildPistolMesh();
        this.pistolSlideMesh = prevSlide;
        this.pistolMuzzleAnchor = prevMuzzle;
        const muzzle = new THREE.Object3D();
        muzzle.position.set(0, 0.032, 0.145);
        gPistol.add(muzzle);
        this.glbPistolMuzzleAnchor = muzzle;
        pWrap.add(gPistol);
        pWrap.visible = this.isPistolEquipped;
        this.glbPistolGroup = pWrap;
        (rightHandBone as THREE.Object3D).add(pWrap);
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
    next.setEffectiveWeight(1);
    if (name === 'Jump') {
      next.reset();
      const d = next.getClip().duration || 1.0;
      next.time = d * 0.24; // Skip slow ground anticipation crouch so jump launches immediately
      next.setEffectiveTimeScale(1.9);
    } else if (name === 'Climb') {
      next.reset();
      next.setEffectiveTimeScale(0); // Driven directly by exact parkour arc progress p in [0, 1]
    } else {
      next.setEffectiveTimeScale(1);
      next.time = 0;
    }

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
    getGroundHeight?: (x: number, z: number, currentY?: number) => number,
    cars: ClimbableVehicle[] = []
  ): THREE.Vector3 {
    const dt = Math.min(delta, 0.1);
    this._prevPos.copy(this.position);
    this.idleCycle += dt;
    this.lastCollidersRef = colliders;
    this.lastGroundHeightFn = getGroundHeight;
    this.lastCarsRef = cars;
    this.parkourCooldown = Math.max(0, this.parkourCooldown - dt);

    // Active GTA Vault / Mantle Animation Update
    if (this.isParkouring) {
      const pkActionName = this.parkourMode === 'mantle' && this.actions.Climb ? 'Climb' : (this.actions.Jump ? 'Jump' : 'Idle');
      this.playAction(pkActionName, 0.08);
      this.parkourTimer = Math.max(0, this.parkourTimer - dt);
      const p = 1 - this.parkourTimer / Math.max(0.01, this.parkourDuration);
      const ease = p * p * (3 - 2 * p);

      // Phase-lock the GLB animation directly onto the real ledge/car/fence Bezier arc!
      // (Skips the slow mid-air dangling intro on Freehang Climb so hands land on the edge, knee drives up, and feet finish standing!)
      const pkAct = this.actions[pkActionName];
      if (pkAct && this.model && this.model.visible) {
        const clipDur = pkAct.getClip().duration || 1.0;
        pkAct.setEffectiveTimeScale(0);
        if (pkActionName === 'Climb') {
          pkAct.time = clipDur * (0.22 + ease * 0.73); // 22% pull-up -> 56% knee-plant -> 95% upright stand
        } else if (pkActionName === 'Jump') {
          pkAct.time = clipDur * (0.28 + ease * 0.54); // 28% launch tuck -> 55% rail clear -> 82% feet planted
        }
      }

      // Quadratic Bezier arc from start -> apex over ledge/rail -> end landing surface!
      const oneMinus = 1 - ease;
      const bx = oneMinus * oneMinus * this.parkourStart.x + 2 * oneMinus * ease * this.parkourApex.x + ease * ease * this.parkourEnd.x;
      const by = oneMinus * oneMinus * this.parkourStart.y + 2 * oneMinus * ease * this.parkourApex.y + ease * ease * this.parkourEnd.y;
      const bz = oneMinus * oneMinus * this.parkourStart.z + 2 * oneMinus * ease * this.parkourApex.z + ease * ease * this.parkourEnd.z;

      this.position.set(bx, by, bz);
      this.group.position.copy(this.position);
      this.targetRotation.setFromAxisAngle(this.upVector, this.parkourYaw);
      this.group.quaternion.slerp(this.targetRotation, Math.min(1.0, 20.0 * dt));

      if (this.proceduralRoot.visible) {
        const arc = Math.sin(p * Math.PI);
        if (this.parkourMode === 'vault') {
          // Crisp one-handed GTA fence/railing vault: legs sweep sideways cleanly over the rail!
          this.proceduralRoot.position.set(0, 0.08 * arc, 0);
          this.proceduralRoot.rotation.set(0.28 * arc, 0, -0.44 * arc);
          if (this.torsoPivot) {
            this.torsoPivot.position.y = 0.72;
            this.torsoPivot.rotation.set(0.42 * arc, -0.26 * arc, 0.22 * arc);
          }
          if (this.headGroup) this.headGroup.rotation.set(-0.26 * arc, 0.14 * arc, 0);
          if (this.leftLegPivot) this.leftLegPivot.rotation.set(-1.12 * arc, 0, -0.48 * arc);
          if (this.rightLegPivot) this.rightLegPivot.rotation.set(-0.78 * arc, 0, -0.62 * arc);
          if (this.leftShinPivot) this.leftShinPivot.rotation.x = 1.38 * arc;
          if (this.rightShinPivot) this.rightShinPivot.rotation.x = 1.12 * arc;
          if (this.leftArmPivot) this.leftArmPivot.rotation.set(-1.25 * arc, 0, -0.18 * arc);
          if (this.rightArmPivot) this.rightArmPivot.rotation.set(0.42 * arc, 0, 0.45 * arc);
          if (this.leftForearmPivot) this.leftForearmPivot.rotation.x = -0.25 * arc;
          if (this.rightForearmPivot) this.rightForearmPivot.rotation.x = -0.65 * arc;
        } else {
          // Athletic 3-phase GTA Mantle / Climb-Up onto Car Hood/Roof or Short Wall:
          // 0..0.32 grab & tuck -> 0.32..0.72 heave chest & drive lead knee -> 0.72..1.0 stand up!
          const grab = p < 0.35 ? Math.sin((p / 0.35) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.35) / 0.45);
          const heave = p > 0.25 ? Math.sin(Math.min(1, (p - 0.25) / 0.55) * Math.PI) : 0;
          this.proceduralRoot.position.set(0, -0.10 * grab, 0);
          this.proceduralRoot.rotation.set(0, 0, 0);
          if (this.torsoPivot) {
            this.torsoPivot.position.y = 0.72 - 0.04 * grab;
            this.torsoPivot.rotation.set(0.48 * heave + 0.22 * grab, 0, 0);
          }
          if (this.headGroup) this.headGroup.rotation.set(-0.34 * (heave + grab * 0.6), 0, 0);
          if (this.leftLegPivot) this.leftLegPivot.rotation.set(-1.18 * heave - 0.38 * grab, 0, -0.10);
          if (this.rightLegPivot) this.rightLegPivot.rotation.set(-0.38 * heave - 0.22 * grab, 0, 0.10);
          if (this.leftShinPivot) this.leftShinPivot.rotation.x = 1.48 * heave + 0.68 * grab;
          if (this.rightShinPivot) this.rightShinPivot.rotation.x = 0.72 * heave + 0.58 * grab;
          if (this.leftArmPivot) this.leftArmPivot.rotation.set(-1.95 * grab - 0.85 * heave, 0, -0.18);
          if (this.rightArmPivot) this.rightArmPivot.rotation.set(-1.95 * grab - 0.85 * heave, 0, 0.18);
          if (this.leftForearmPivot) this.leftForearmPivot.rotation.x = -0.35 * grab - 0.75 * heave;
          if (this.rightForearmPivot) this.rightForearmPivot.rotation.x = -0.35 * grab - 0.75 * heave;
        }
        // Billow coat flaps during parkour!
        if (this.coatFlapL) this.coatFlapL.rotation.set(0.38 * arc, 0, -0.16 * arc);
        if (this.coatFlapR) this.coatFlapR.rotation.set(0.38 * arc, 0, 0.16 * arc);
      }

      if (this.parkourTimer <= 0) {
        this.isParkouring = false;
        this.parkourMode = 'none';
        this.parkourCooldown = 0.22;
        this.proceduralRoot.rotation.set(0, 0, 0);
        // Check actual landing ground height right under player
        const finalG = getGroundHeight ? getGroundHeight(this.position.x, this.position.z, this.position.y) : this.parkourEndGroundY;
        if (this.position.y <= finalG + 0.18) {
          this.position.y = finalG;
          this.isGrounded = true;
          this.verticalVelocity = 0;
          this.squatVel += 1.25;
          // Immediately snap/blend back to Idle/Walk/Run so no hanging pose lingers on top of the car!
          const moveAfter = this.keys.w || this.keys.s || this.keys.a || this.keys.d;
          this.playAction(moveAfter ? (this.keys.shift ? 'Run' : 'Walk') : 'Idle', 0.12);
        } else {
          // Vaulted off a 2nd-floor balcony or high ledge -> continue falling smoothly!
          this.isGrounded = false;
          this.verticalVelocity = -0.8;
          if (this.actions.Jump) this.playAction('Jump', 0.10);
        }
        this.group.position.copy(this.position);
      }
      if (this.mixer) this.mixer.update(delta);
      return this.position.clone().sub(this._prevPos);
    }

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
        if (this.isCrouching) {
          targetSpeed = this.crouchSpeed;
        } else {
          targetSpeed = this.keys.shift ? this.runSpeed : this.walkSpeed;
        }
        // Moving cancels any standing emote smoothly
        if (this.activeEmote !== 'none') {
          this.activeEmote = 'none';
          this.emoteTimer = 0;
        }
        if (this.keys.shift && !this.isCrouching) {
          this.autoIdleKind = 'none';
        }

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

      // Tick dodge roll cooldown & override horizontal velocity during roll/backstep evade
      this.rollCooldown = Math.max(0, this.rollCooldown - dt);
      if (this.isRolling) {
        this.rollTimer = Math.max(0, this.rollTimer - dt);
        const rp = 1 - this.rollTimer / this.rollDuration;
        const rollSpeed = this.rollIsBackstep
          ? 4.4 * Math.max(0, Math.sin(rp * Math.PI))
          : 7.4 * (1 - rp * 0.48);
        this.velX = this.rollDirX * rollSpeed;
        this.velZ = this.rollDirZ * rollSpeed;
        if (this.rollTimer <= 0) {
          this.isRolling = false;
          this.squatVel += 0.95;
          this.coatPitchVel += 2.6;
          if (this.proceduralRoot) this.proceduralRoot.rotation.x = 0;
        }
      } else {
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
      }

      const horizSpeed = Math.hypot(this.velX, this.velZ);
      const isMoving = horizSpeed > 0.15;
      const isTrulyAirborne = !this.isGrounded && (this.verticalVelocity > 0.5 || this.airTime > 0.14);
      let targetAction = 'Idle';
      if (isTrulyAirborne && this.actions.Jump) {
        targetAction = 'Jump';
      } else if (isMoving) {
        targetAction = this.keys.shift && horizSpeed > this.walkSpeed * 1.15 ? 'Run' : 'Walk';
      } else if (this.isPistolEquipped && this.actions.PistolIdle) {
        targetAction = 'PistolIdle';
      }
      this.playAction(targetAction, targetAction === 'Jump' ? 0.12 : 0.22);

      if (horizSpeed > 0.001) {
        let nextX = this.position.x + this.velX * dt;
        let nextZ = this.position.z + this.velZ * dt;

        // Tighter anatomical human radius (0.26m) matches slim 0.36m shoulders for doorways & tight spaces
        const radius = 0.26;
        for (const b of colliders) {
          if (b.minY !== undefined && this.position.y < b.minY) continue;
          if (b.maxY !== undefined && this.position.y > b.maxY) continue;

          if (b.obb) {
            // Exact circle-vs-rotated-OBB collision (eliminates invisible corner rectangles on slanted cars!)
            const { cx, cz, halfW, halfL, cosH, sinH } = b.obb;
            const dx = nextX - cx;
            const dz = nextZ - cz;
            const lx = dx * cosH - dz * sinH;
            const lz = dx * sinH + dz * cosH;

            // Closest point on the rotated car body rectangle to the player circle center
            const clx = Math.max(-halfW, Math.min(halfW, lx));
            const clz = Math.max(-halfL, Math.min(halfL, lz));
            let ex = lx - clx;
            let ez = lz - clz;
            const distSq = ex * ex + ez * ez;

            if (distSq < radius * radius) {
              let nlx = 0;
              let nlz = 0;
              let push = 0;
              if (distSq > 1e-8) {
                const dist = Math.sqrt(distSq);
                nlx = ex / dist;
                nlz = ez / dist;
                push = radius - dist;
              } else {
                // Player center is inside the box: push out along nearest local face
                const penX = halfW - Math.abs(lx);
                const penZ = halfL - Math.abs(lz);
                if (penX < penZ) {
                  nlx = lx >= 0 ? 1 : -1;
                  push = penX + radius;
                } else {
                  nlz = lz >= 0 ? 1 : -1;
                  push = penZ + radius;
                }
              }
              // Rotate outward normal back to world space & remove only inward velocity for smooth sliding
              const nwx = nlx * cosH + nlz * sinH;
              const nwz = -nlx * sinH + nlz * cosH;
              nextX += nwx * push;
              nextZ += nwz * push;
              const vn = this.velX * nwx + this.velZ * nwz;
              if (vn < 0) {
                this.velX -= vn * nwx;
                this.velZ -= vn * nwz;
              }
            }
            continue;
          }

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

        if (this.isActiveAiming()) {
          // Turn body smoothly to face the camera's horizontal aim direction ONLY while actively aiming / firing
          const aimBodyYaw = Math.atan2(this._camForward.x, this._camForward.z);
          this.targetRotation.setFromAxisAngle(this.upVector, aimBodyYaw);
          this.group.quaternion.slerp(this.targetRotation, Math.min(1.0, 22.0 * dt));
        } else if (hasInput) {
          // GTA-style free locomotion: turn the character smoothly to face W/A/S/D movement direction
          const targetAngle = Math.atan2(moveDirX, moveDirZ);
          this.targetRotation.setFromAxisAngle(this.upVector, targetAngle);
          this.group.quaternion.slerp(this.targetRotation, Math.min(1.0, 22.0 * dt));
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

      // Smooth grounded step-UP *and* step-DOWN across footpath curbs (0.07 m), speed bumps (0.06 m),
      // and stair risers (0.18 m) so small elevation changes never trigger an aggressive fall/Jump clip or squat slam!
      const stepDelta = groundY - this.position.y;
      if (wasGrounded && this.verticalVelocity <= 0 && stepDelta > 0 && stepDelta <= 0.24) {
        nextY = groundY;
        this.verticalVelocity = 0;
        this.isGrounded = true;
        this.airTime = 0;
        this.stepVisualOffset = Math.max(-0.24, Math.min(0.24, this.stepVisualOffset - stepDelta));
        if (stepDelta > 0.12) {
          // Very mild knee absorption only for full stair-height risers (curbs & bumps stay completely calm)
          this.squatVel += (stepDelta - 0.10) * 1.15;
        }
      } else if (wasGrounded && this.verticalVelocity <= 0 && stepDelta < 0 && stepDelta >= -0.28) {
        nextY = groundY;
        this.verticalVelocity = 0;
        this.isGrounded = true;
        this.airTime = 0;
        // Glide visual Y down smoothly instead of snapping or playing an aggressive drop/Jump animation!
        this.stepVisualOffset = Math.max(-0.28, Math.min(0.28, this.stepVisualOffset - stepDelta));
        if (stepDelta < -0.18) {
          this.squatVel += Math.abs(stepDelta) * 0.55;
        }
      } else if (nextY <= groundY) {
        nextY = groundY;
        if (!wasGrounded && prevVertVel < -3.2) {
          const impact = Math.min(1.0, (Math.abs(prevVertVel) - 2.0) / 10.5);
          this.squatVel += 1.45 * impact;
          this.coatPitchVel += 3.2 * impact;
          this.headLagVelY += 0.20 * impact;
        }
        this.verticalVelocity = 0;
        this.isGrounded = true;
        this.airTime = 0;
        // Fire buffered jump immediately on touchdown!
        if (this.jumpBufferTimer > 0) {
          this.executeJump();
        }
      } else {
        this.isGrounded = false;
        this.airTime += dt;
        // Mid-air auto-grab onto reachable car roof, short wall, or fence while holding movement!
        if (hasInput && this.verticalVelocity > -2.8 && this.parkourCooldown <= 0) {
          this.tryParkour(colliders, getGroundHeight, cars);
        }
      }
      this.position.y = nextY;
      // Exponentially decay curb/bump visual glide offset (FPS-independent, zero bounce)
      this.stepVisualOffset *= Math.exp(-18.0 * dt);
      if (Math.abs(this.stepVisualOffset) < 0.0005) this.stepVisualOffset = 0;

      // Unconditionally stable analytical critically-damped spring-damper for vertical body suspension
      // (Zero ringing, overshoot, or explosion even at 10-20 FPS in High Graphics!)
      {
        const omega = 12.0;
        const exp = Math.exp(-omega * dt);
        const c = this.squatVel + omega * this.landingSquat;
        this.landingSquat = Math.max(-0.02, Math.min(0.14, (this.landingSquat + c * dt) * exp));
        this.squatVel = (this.squatVel - omega * c * dt) * exp;
        if (Math.abs(this.landingSquat) < 0.0005 && Math.abs(this.squatVel) < 0.005) {
          this.landingSquat = 0;
          this.squatVel = 0;
        }
      }

      // Unconditionally stable analytical critically-damped spring for vertical head inertia lag
      {
        const omega = 11.5;
        const exp = Math.exp(-omega * dt);
        const c = this.headLagVelY + omega * this.headLagY;
        this.headLagY = Math.max(-0.025, Math.min(0.025, (this.headLagY + c * dt) * exp));
        this.headLagVelY = (this.headLagVelY - omega * c * dt) * exp;
        if (Math.abs(this.headLagY) < 0.0005 && Math.abs(this.headLagVelY) < 0.005) {
          this.headLagY = 0;
          this.headLagVelY = 0;
        }
      }

      // 4. Organic Biomechanical Procedural Animation Engine (Zero Linear Snapping!)
      //    Smoothly blends Idle ↔ Walk ↔ Sprint ↔ Strafe/Backpedal ↔ Crouch ↔ Airborne ↔ Roll ↔ Emotes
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

        // Track sprint exertion gently so recovery is quick and subtle (no multi-second post-stop bounce!)
        const activelySprinting = this.isGrounded && isMoving && this.keys.shift && !this.isCrouching && speedRatio > 0.65;
        if (activelySprinting) {
          this.exertion = Math.min(1.0, this.exertion + dt * 0.42);
        } else {
          this.exertion = Math.max(0.0, this.exertion - dt * 0.55);
        }

        // Only use directional strafe / backpedal when actively aiming a weapon.
        // During normal GTA-style locomotion, the character turns to face the movement direction
        // and drives a pure forward stride with zero sideways leg-flapping or reverse moonwalking.
        const activelyAiming = this.isActiveAiming();
        if (activelyAiming && horizSpeed > 0.12) {
          const bodySin = Math.sin(curBodyYaw);
          const bodyCos = Math.cos(curBodyYaw);
          const vnX = this.velX / horizSpeed;
          const vnZ = this.velZ / horizSpeed;
          const locZ = vnX * bodySin + vnZ * bodyCos;
          const locX = vnX * bodyCos - vnZ * bodySin;
          const dirRate = Math.min(1.0, 12.0 * dt);
          this.strafeLocalZ += (locZ - this.strafeLocalZ) * dirRate;
          this.strafeLocalX += (locX - this.strafeLocalX) * dirRate;
        } else {
          const settleRate = Math.min(1.0, 14.0 * dt);
          this.strafeLocalZ += (1.0 - this.strafeLocalZ) * settleRate;
          this.strafeLocalX += (0.0 - this.strafeLocalX) * settleRate;
        }

        // Continuous smooth state blend weights (no hard pops between idle/walk/run/crouch/air!)
        const targetMove = isMoving ? Math.min(1.0, Math.max(0.25, horizSpeed / this.walkSpeed)) : 0;
        const targetSprint = (!this.isCrouching && isMoving && (this.keys.shift || speedRatio > 0.68))
          ? Math.min(1.0, Math.max(0, (speedRatio - 0.35) / 0.55))
          : 0;
        const targetAir = (!this.isGrounded && (this.verticalVelocity > 0.5 || this.airTime > 0.14)) ? 1 : 0;
        const targetCrouch = (this.isCrouching && this.isGrounded && !this.isRolling) ? 1 : 0;
        const targetBrake = (this.isGrounded && horizAccel < -5.5 && horizSpeed > 0.8)
          ? Math.min(1.0, (-horizAccel - 5.5) / 14.0)
          : 0;

        this.moveBlend += (targetMove - this.moveBlend) * Math.min(1.0, (isMoving ? 11.5 : 8.5) * dt);
        this.sprintBlend += (targetSprint - this.sprintBlend) * Math.min(1.0, 8.0 * dt);
        this.airBlend += (targetAir - this.airBlend) * Math.min(1.0, (this.isGrounded ? 13.0 : 11.0) * dt);
        this.crouchBlend += (targetCrouch - this.crouchBlend) * Math.min(1.0, 10.5 * dt);
        this.brakeBlend += (targetBrake - this.brakeBlend) * Math.min(1.0, 12.0 * dt);

        // Turn-in-place micro-stepping when rotating on the spot (e.g. aiming or rapid pivot)
        const targetTurnStep = (!isMoving && this.isGrounded && Math.abs(yawVel) > 1.05) ? 1.0 : 0.0;
        this.turnStepBlend += (targetTurnStep - this.turnStepBlend) * Math.min(1.0, 10.0 * dt);
        if (this.turnStepBlend > 0.02) {
          this.turnStepPhase += Math.sign(yawVel || 1) * Math.min(14.0, Math.abs(yawVel) * 3.8 + 4.5) * dt;
        }

        // Bank into turns when moving & pitch dynamically on acceleration / hard-stop braking
        const targetTurnRoll = isMoving && this.isGrounded
          ? Math.max(-0.16, Math.min(0.16, yawVel * 0.028 * speedRatio))
          : 0;
        const targetAccelPitch = this.isGrounded
          ? Math.max(-0.14, Math.min(0.16, horizAccel * 0.011 - this.brakeBlend * 0.14))
          : 0;
        this.turnRoll += (targetTurnRoll - this.turnRoll) * Math.min(1.0, 10.5 * dt);
        this.accelPitch += (targetAccelPitch - this.accelPitch) * Math.min(1.0, 9.5 * dt);

        // Advance expressive idle variation clock when standing peacefully
        if (!isMoving && this.isGrounded && !this.isPistolEquipped && this.meleeTimer <= 0 && !this.isRolling && this.activeEmote === 'none') {
          this.idleDuration += dt;
          if (this.autoIdleKind !== 'none') {
            this.autoIdleTimer -= dt;
            if (this.autoIdleTimer <= 0) {
              this.autoIdleKind = 'none';
              this.autoIdleCooldown = 5.0 + Math.random() * 4.5;
            }
          } else if (this.idleDuration > 3.2) {
            this.autoIdleCooldown -= dt;
            if (this.autoIdleCooldown <= 0) {
              const r = (this.idleCycle * 7.31) % 3;
              this.autoIdleKind = r < 1 ? 'watch' : r < 2 ? 'shoulders' : 'scan';
              this.autoIdleTimer = this.autoIdleKind === 'watch' ? 2.6 : 2.2;
            }
          }
        } else {
          this.idleDuration = 0;
          this.autoIdleKind = 'none';
        }

        // Advance interactive emote timer
        if (this.activeEmote !== 'none') {
          this.emoteTimer = Math.max(0, this.emoteTimer - dt);
          if (this.emoteTimer <= 0) this.activeEmote = 'none';
        }

        // Advance stride phase (only reverse when backpedaling while actively aiming!)
        const slopeUp = Math.max(0, this.currentSlopeTan);
        const slopeDown = Math.max(0, -this.currentSlopeTan);
        const strideDir = (activelyAiming && this.strafeLocalZ < -0.22) ? -1 : 1;
        const baseFreq = THREE.MathUtils.lerp(9.6, 14.2, this.sprintBlend) * THREE.MathUtils.lerp(1.0, 0.78, this.crouchBlend);
        const effFreq = baseFreq * (1.0 - slopeUp * 0.16) * Math.max(0.45, Math.min(1.15, horizSpeed / (this.walkSpeed * 0.85)));
        if (this.moveBlend > 0.04 && this.isGrounded) {
          this.walkCycle += effFreq * strideDir * dt;
        }

        const mb = this.moveBlend;
        const sb = this.sprintBlend;
        const cb = this.crouchBlend;
        const ab = this.airBlend;
        const br = this.brakeBlend;
        const wc = this.walkCycle;
        const strafeAbs = activelyAiming ? Math.min(1.0, Math.abs(this.strafeLocalX)) : 0.0;
        const forwardMag = activelyAiming ? Math.max(0.55, 1.0 - strafeAbs * 0.40) : 1.0;

        // --- A. IDLE LAYER (Integrated-phase calm breathing + contrapposto shift + subtle glance) ---
        const breathRate = 1.65 + this.exertion * 0.85;
        const breathAmp = 1.0 + this.exertion * 0.40;
        this.breathPhase += breathRate * dt;
        const breath = Math.sin(this.breathPhase) * breathAmp;
        const shift = Math.sin(this.idleCycle * 0.44);
        const glance = Math.sin(this.idleCycle * 0.58) * Math.max(0, Math.sin(this.idleCycle * 0.23));
        const leftSoft = Math.max(0, shift);
        const rightSoft = Math.max(0, -shift);

        let rootX = shift * 0.014 * (1 - mb);
        let rootY = -this.landingSquat;
        let rootRotX = 0;
        let rootRotZ = this.turnRoll * 0.42;

        // Idle joint baseline (subtle breathing keeps torso firmly planted on pelvis after stopping!)
        let torsoX = 0.02 + breath * 0.006;
        let torsoY = shift * 0.045;
        let torsoZ = -shift * 0.024;
        let torsoPosY = 0.72 + breath * 0.0032;
        let headX = breath * 0.008 - 0.01;
        let headY = glance * 0.28 - shift * 0.03;
        let headZ = shift * 0.02;

        let lLegX = -0.07 * leftSoft;
        let lLegY = -0.11;
        let lLegZ = -0.045 - 0.015 * shift;
        let rLegX = -0.07 * rightSoft;
        let rLegY = 0.11;
        let rLegZ = 0.045 - 0.015 * shift;
        let lShinX = 0.04 + 0.14 * leftSoft;
        let rShinX = 0.04 + 0.14 * rightSoft;
        let lAnkX = 0;
        let rAnkX = 0;

        let lArmX = this.isInMissionBuilding ? -0.14 + breath * 0.025 : -0.05 - breath * 0.015;
        let lArmY = 0;
        let lArmZ = -0.11 - 0.015 * breath;
        let lForeX = this.isInMissionBuilding ? -0.44 : -0.22 + breath * 0.014;

        let rArmX = -0.05 + breath * 0.025;
        let rArmY = 0;
        let rArmZ = 0.11 + 0.015 * breath;
        let rForeX = -0.22 - breath * 0.020;

        // --- B. ORGANIC BIOMECHANICAL LOCOMOTION (Asymmetric Gait Curve, 3D Arm Arcs, Counter-Twist, Micro-Life) ---
        if (mb > 0.001) {
          // Asymmetric human gait phase warp: faster forward swing (~38%) & grounded weight-bearing stance (~62%)
          const wcWarped = wc - 0.19 * Math.sin(wc);
          const sW = Math.sin(wcWarped);
          const cW = Math.cos(wcWarped);
          const amp = (0.38 + 0.44 * sb) * (1.0 + slopeUp * 0.18 - slopeDown * 0.10) * THREE.MathUtils.lerp(1.0, 0.72, cb);
          const stride = sW * amp * forwardMag;

          // Double-frequency vertical weight-transfer curve (heel-strike dip -> mid-stance rise -> toe-off push!)
          const gaitDrop = -0.5 * (1.0 - Math.cos(2.0 * wcWarped));
          const fig8Bob = (0.55 + gaitDrop * 0.55) * THREE.MathUtils.lerp(0.014, 0.026, sb) * (1.0 + slopeUp * 0.18);
          const fig8Sway = Math.sin(wcWarped + 0.35) * THREE.MathUtils.lerp(0.018, 0.028, sb);
          const targetPelvisDrop = Math.sin(wcWarped + 0.22) * THREE.MathUtils.lerp(0.048, 0.072, sb) * forwardMag;
          const targetPelvisYaw = -Math.cos(wcWarped) * THREE.MathUtils.lerp(0.11, 0.19, sb) * forwardMag;
          const pRate = 1.0 - Math.exp(-13.0 * dt);
          this.pelvisDrop += (targetPelvisDrop - this.pelvisDrop) * pRate;
          this.pelvisYaw += (targetPelvisYaw - this.pelvisYaw) * pRate;

          // Non-repeating subtle organic drift so no two strides look robotically identical
          const microLife = Math.sin(this.idleCycle * 2.17) * 0.012 + Math.sin(this.idleCycle * 3.71) * 0.006;

          // Asymmetric knee flexion: heel-strike cushion dip + snappy swing-through clearance + subtle toe-off bend
          const lSwingPhase = Math.sin(wcWarped - 0.92);
          const rSwingPhase = Math.sin(-wcWarped - 0.92);
          const lSwingLift = Math.max(0, lSwingPhase) * Math.max(0, lSwingPhase) * THREE.MathUtils.lerp(0.68, 1.05, sb);
          const lContactDip = Math.max(0, Math.sin(wcWarped + 1.42)) * THREE.MathUtils.lerp(0.16, 0.26, sb);
          const rSwingLift = Math.max(0, rSwingPhase) * Math.max(0, rSwingPhase) * THREE.MathUtils.lerp(0.68, 1.05, sb);
          const rContactDip = Math.max(0, Math.sin(-wcWarped + 1.42)) * THREE.MathUtils.lerp(0.16, 0.26, sb);

          // 3-phase ankle roll (dorsiflex heel-strike -> flat load -> springy plantarflex push-off!)
          const lAnkGait = (Math.sin(wcWarped + 0.62) * 0.28 + Math.sin(wcWarped * 2.0 - 0.3) * 0.10) * THREE.MathUtils.lerp(0.90, 1.40, sb) * strideDir;
          const rAnkGait = (Math.sin(-wcWarped + 0.62) * 0.28 + Math.sin(-wcWarped * 2.0 - 0.3) * 0.10) * THREE.MathUtils.lerp(0.90, 1.40, sb) * strideDir;

          // Tactical hip-angle offset when strafe-aiming (no crab-like sideways leg flapping!)
          const strafePelvisYaw = activelyAiming
            ? -this.strafeLocalX * 0.48
            : 0;

          // 3D curved human arm arcs: arms pull naturally inward across torso on forward swing
          // with slight natural L/R asymmetry & delayed forearm whip (never flat parallel robot paddles!)
          const armAmpL = THREE.MathUtils.lerp(0.76, 1.02, sb) * forwardMag;
          const armAmpR = armAmpL * 1.06; // Subtle natural dominant-side looseness
          const lArmSwing = Math.sin(wcWarped + 0.16) * armAmpL;
          const rArmSwing = -Math.sin(wcWarped + 0.12) * armAmpR;
          const lCrossBody = Math.max(0, -lArmSwing) * THREE.MathUtils.lerp(0.14, 0.24, sb);
          const rCrossBody = Math.max(0, -rArmSwing) * THREE.MathUtils.lerp(0.14, 0.24, sb);
          const lForeLag = 0.5 + 0.5 * Math.sin(wcWarped - 0.62);
          const rForeLag = 0.5 + 0.5 * Math.sin(-wcWarped - 0.58);
          const baseElbow = THREE.MathUtils.lerp(-0.26, -0.82, sb);

          // Anticipation forward lean on sprint start / acceleration
          const startLean = Math.max(0, Math.min(0.12, horizAccel * 0.015));

          // Smoothly blend Locomotion onto Idle baseline (head stabilizes against torso twist!)
          rootX = THREE.MathUtils.lerp(rootX, fig8Sway, mb);
          torsoPosY = THREE.MathUtils.lerp(torsoPosY, 0.72 + fig8Bob, mb);
          torsoX = THREE.MathUtils.lerp(torsoX, 0.055 + sb * 0.18 + startLean + this.accelPitch + this.currentSlopeTan * 0.26 + (strideDir < 0 ? -0.10 : 0) + microLife * 0.5, mb);
          torsoY = THREE.MathUtils.lerp(torsoY, -this.pelvisYaw * 1.28 - strafePelvisYaw * 0.72, mb);
          torsoZ = THREE.MathUtils.lerp(torsoZ, this.turnRoll * 0.85 - this.pelvisDrop * 0.92 + microLife, mb);
          headX = THREE.MathUtils.lerp(headX, -0.055 - sb * 0.10 - startLean * 0.55 - this.currentSlopeTan * 0.14 - microLife * 0.6, mb);
          headY = THREE.MathUtils.lerp(headY, this.pelvisYaw * 0.94 + strafePelvisYaw * 0.72 + microLife * 1.8, mb);
          headZ = THREE.MathUtils.lerp(headZ, -this.turnRoll * 0.48 + this.pelvisDrop * 0.38, mb);

          lLegX = THREE.MathUtils.lerp(lLegX, stride - slopeUp * 0.22 - br * 0.28, mb);
          rLegX = THREE.MathUtils.lerp(rLegX, -stride - slopeUp * 0.22 + br * 0.24, mb);
          lLegY = THREE.MathUtils.lerp(lLegY, -0.04 + this.pelvisYaw * 0.38 + strafePelvisYaw, mb);
          rLegY = THREE.MathUtils.lerp(rLegY, 0.04 + this.pelvisYaw * 0.38 + strafePelvisYaw, mb);
          lLegZ = THREE.MathUtils.lerp(lLegZ, -0.028 - this.pelvisDrop * 0.25, mb);
          rLegZ = THREE.MathUtils.lerp(rLegZ, 0.028 - this.pelvisDrop * 0.25, mb);

          lShinX = THREE.MathUtils.lerp(lShinX, 0.06 + lSwingLift + lContactDip + slopeUp * 0.28 + br * 0.34, mb);
          rShinX = THREE.MathUtils.lerp(rShinX, 0.06 + rSwingLift + rContactDip + slopeUp * 0.28 + br * 0.22, mb);
          lAnkX = THREE.MathUtils.lerp(lAnkX, lAnkGait, mb);
          rAnkX = THREE.MathUtils.lerp(rAnkX, rAnkGait, mb);

          rArmX = THREE.MathUtils.lerp(rArmX, rArmSwing + br * 0.36, mb);
          rArmY = THREE.MathUtils.lerp(rArmY, -rCrossBody * 1.35 + this.pelvisYaw * 0.28, mb);
          rArmZ = THREE.MathUtils.lerp(rArmZ, 0.11 + sb * 0.05 - rCrossBody + br * 0.22, mb);
          rForeX = THREE.MathUtils.lerp(rForeX, baseElbow - rForeLag * rForeLag * 0.42, mb);

          if (this.isInMissionBuilding) {
            lArmX = THREE.MathUtils.lerp(lArmX, lArmSwing * 0.28 - 0.18, mb);
            lForeX = THREE.MathUtils.lerp(lForeX, -0.52, mb);
          } else {
            lArmX = THREE.MathUtils.lerp(lArmX, lArmSwing - br * 0.32, mb);
            lArmY = THREE.MathUtils.lerp(lArmY, lCrossBody * 1.35 + this.pelvisYaw * 0.28, mb);
            lArmZ = THREE.MathUtils.lerp(lArmZ, -0.11 - sb * 0.05 + lCrossBody - br * 0.22, mb);
            lForeX = THREE.MathUtils.lerp(lForeX, baseElbow - lForeLag * lForeLag * 0.42, mb);
          }
        }

        // --- C. TURN-IN-PLACE MICRO-STEPPING (stops ice-skating spin!) ---
        if (this.turnStepBlend > 0.01) {
          const ts = this.turnStepBlend;
          const liftL = Math.max(0, Math.sin(this.turnStepPhase)) * ts;
          const liftR = Math.max(0, -Math.sin(this.turnStepPhase)) * ts;
          lLegX -= liftL * 0.26;
          lShinX += liftL * 0.42;
          rLegX -= liftR * 0.26;
          rShinX += liftR * 0.42;
          torsoPosY += Math.max(liftL, liftR) * 0.014;
        }

        // --- D. CROUCH / STEALTH LAYER (Z / Left Ctrl toggle) ---
        if (cb > 0.001) {
          const crouchWalk = Math.sin(wc) * 0.42 * mb;
          rootY -= 0.18 * cb;
          torsoX = THREE.MathUtils.lerp(torsoX, 0.34 + mb * 0.10, cb);
          headX = THREE.MathUtils.lerp(headX, -0.28, cb);
          lLegX = THREE.MathUtils.lerp(lLegX, -0.68 + crouchWalk, cb);
          rLegX = THREE.MathUtils.lerp(rLegX, -0.68 - crouchWalk, cb);
          lShinX = THREE.MathUtils.lerp(lShinX, 1.18 + Math.max(0, -crouchWalk) * 0.35, cb);
          rShinX = THREE.MathUtils.lerp(rShinX, 1.18 + Math.max(0, crouchWalk) * 0.35, cb);
          lAnkX = THREE.MathUtils.lerp(lAnkX, -0.45, cb);
          rAnkX = THREE.MathUtils.lerp(rAnkX, -0.45, cb);
          if (!this.isPistolEquipped) {
            lArmX = THREE.MathUtils.lerp(lArmX, -0.24 - crouchWalk * 0.45, cb);
            rArmX = THREE.MathUtils.lerp(rArmX, -0.24 + crouchWalk * 0.45, cb);
            lArmZ = THREE.MathUtils.lerp(lArmZ, -0.22, cb);
            rArmZ = THREE.MathUtils.lerp(rArmZ, 0.22, cb);
            lForeX = THREE.MathUtils.lerp(lForeX, -0.82, cb);
            rForeX = THREE.MathUtils.lerp(rForeX, -0.82, cb);
          }
        }

        // --- E. EXPRESSIVE EMOTES & AUTOMATIC IDLE VARIETY (1=Wave, 2=Check Watch, 3=Think) ---
        const gestureKind = this.activeEmote !== 'none' ? this.activeEmote : (this.autoIdleKind === 'watch' ? 'watch' : 'none');
        if (gestureKind !== 'none' && !this.isPistolEquipped && this.meleeTimer <= 0 && !this.isRolling && this.isGrounded && mb < 0.15) {
          const total = this.activeEmote !== 'none' ? this.emoteDuration : 2.6;
          const rem = this.activeEmote !== 'none' ? this.emoteTimer : this.autoIdleTimer;
          const ep = 1 - rem / Math.max(0.01, total);
          const env = Math.sin(Math.min(1, ep / 0.18) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - ep) / 0.22) * Math.PI * 0.5);
          if (gestureKind === 'wave') {
            const waveOsc = Math.sin(ep * Math.PI * 7.0);
            rArmX = THREE.MathUtils.lerp(rArmX, -2.35, env);
            rArmZ = THREE.MathUtils.lerp(rArmZ, 0.45 + waveOsc * 0.26, env);
            rForeX = THREE.MathUtils.lerp(rForeX, -0.45 + waveOsc * 0.18, env);
            torsoZ = THREE.MathUtils.lerp(torsoZ, -0.06, env);
            headZ = THREE.MathUtils.lerp(headZ, 0.12, env);
            headY = THREE.MathUtils.lerp(headY, 0.08, env);
          } else if (gestureKind === 'watch') {
            lArmX = THREE.MathUtils.lerp(lArmX, -1.05, env);
            lArmY = THREE.MathUtils.lerp(lArmY, 0.42, env);
            lArmZ = THREE.MathUtils.lerp(lArmZ, -0.22, env);
            lForeX = THREE.MathUtils.lerp(lForeX, -1.35, env);
            headX = THREE.MathUtils.lerp(headX, 0.36, env);
            headY = THREE.MathUtils.lerp(headY, -0.22, env);
            torsoX = THREE.MathUtils.lerp(torsoX, 0.09, env);
          } else if (gestureKind === 'think') {
            rArmX = THREE.MathUtils.lerp(rArmX, -1.18, env);
            rArmY = THREE.MathUtils.lerp(rArmY, -0.35, env);
            rArmZ = THREE.MathUtils.lerp(rArmZ, 0.08, env);
            rForeX = THREE.MathUtils.lerp(rForeX, -1.72, env);
            lArmX = THREE.MathUtils.lerp(lArmX, -0.45, env);
            lForeX = THREE.MathUtils.lerp(lForeX, -1.25, env);
            headX = THREE.MathUtils.lerp(headX, 0.10 + Math.sin(ep * Math.PI * 2) * 0.06, env);
            headZ = THREE.MathUtils.lerp(headZ, -0.14, env);
            torsoY = THREE.MathUtils.lerp(torsoY, 0.08, env);
          }
        } else if (this.autoIdleKind === 'shoulders' && mb < 0.15 && !this.isPistolEquipped) {
          const ep = 1 - this.autoIdleTimer / 2.2;
          const roll = Math.sin(ep * Math.PI * 2) * Math.sin(ep * Math.PI);
          torsoPosY += Math.abs(roll) * 0.015;
          torsoZ += roll * 0.04;
          headY += Math.sin(ep * Math.PI * 3) * 0.18;
        } else if (this.autoIdleKind === 'scan' && mb < 0.15 && !this.isPistolEquipped) {
          const ep = 1 - this.autoIdleTimer / 2.2;
          headY += Math.sin(ep * Math.PI * 2) * 0.42;
          torsoY += Math.sin(ep * Math.PI * 2) * 0.14;
        }

        // --- F. AIRBORNE JUMP ARC LAYER (Rising Tuck -> Apex Float -> Falling Reach!) ---
        if (ab > 0.001) {
          const rising = THREE.MathUtils.clamp((this.verticalVelocity + 1.5) / 5.5, 0, 1);
          const airTorsoX = THREE.MathUtils.lerp(0.24, 0.12, rising);
          torsoX = THREE.MathUtils.lerp(torsoX, airTorsoX, ab);
          headX = THREE.MathUtils.lerp(headX, THREE.MathUtils.lerp(0.10, -0.12, rising), ab);
          lLegX = THREE.MathUtils.lerp(lLegX, THREE.MathUtils.lerp(-0.34, -0.58, rising), ab);
          rLegX = THREE.MathUtils.lerp(rLegX, THREE.MathUtils.lerp(-0.48, -0.16, rising), ab);
          lShinX = THREE.MathUtils.lerp(lShinX, THREE.MathUtils.lerp(0.46, 0.88, rising), ab);
          rShinX = THREE.MathUtils.lerp(rShinX, THREE.MathUtils.lerp(0.76, 0.36, rising), ab);
          lAnkX = THREE.MathUtils.lerp(lAnkX, THREE.MathUtils.lerp(-0.14, 0.34, rising), ab);
          rAnkX = THREE.MathUtils.lerp(rAnkX, THREE.MathUtils.lerp(-0.18, 0.28, rising), ab);
          rArmX = THREE.MathUtils.lerp(rArmX, THREE.MathUtils.lerp(-0.15, 0.42, rising), ab);
          rArmZ = THREE.MathUtils.lerp(rArmZ, 0.34, ab);
          lArmX = THREE.MathUtils.lerp(lArmX, THREE.MathUtils.lerp(-0.55, -0.45, rising), ab);
          lArmZ = THREE.MathUtils.lerp(lArmZ, -0.34, ab);
          rForeX = THREE.MathUtils.lerp(rForeX, -0.58, ab);
          lForeX = THREE.MathUtils.lerp(lForeX, -0.58, ab);
        }

        // --- G. DODGE ROLL / BACKSTEP EVADE LAYER ([B]) ---
        if (this.isRolling) {
          const rp = 1 - this.rollTimer / this.rollDuration;
          if (this.rollIsBackstep) {
            const arc = Math.sin(rp * Math.PI);
            rootY -= 0.14 * arc;
            torsoX = -0.28 * arc;
            headX = 0.22 * arc;
            lLegX = -0.52 * arc;
            rLegX = 0.22 * arc;
            lShinX = 0.65 * arc;
            rShinX = 0.35 * arc;
            lArmX = -0.75 * arc;
            rArmX = -0.75 * arc;
            lForeX = -1.25 * arc;
            rForeX = -1.25 * arc;
            rootRotX = 0;
          } else {
            // Smooth 360° tucked forward shoulder roll!
            const tuck = Math.sin(rp * Math.PI);
            rootRotX = rp * Math.PI * 2;
            rootY = -0.18 * tuck;
            torsoX = 0.55 * tuck;
            headX = 0.42 * tuck;
            lLegX = -1.15 * tuck;
            rLegX = -1.15 * tuck;
            lShinX = 1.65 * tuck;
            rShinX = 1.65 * tuck;
            lArmX = -0.95 * tuck;
            rArmX = -0.95 * tuck;
            lForeX = -1.35 * tuck;
            rForeX = -1.35 * tuck;
          }
        }

        // FPS-independent exponential pose smoothing eliminates robotic hard snaps between states
        // (Idle ↔ Walk ↔ Sprint ↔ Turn-Step ↔ Crouch ↔ Jump ↔ Emote) at every framerate (5–240 FPS)!
        const jAlpha = this.isRolling ? 1.0 : (1.0 - Math.exp(-16.0 * dt));
        const jFast = this.isRolling ? 1.0 : (1.0 - Math.exp(-22.0 * dt));
        const lerpAng = (cur: number, target: number, a: number) => cur + (target - cur) * a;

        const squatKnee = Math.max(0, this.landingSquat) * 2.4;
        this.proceduralRoot.position.set(
          lerpAng(this.proceduralRoot.position.x, rootX, jAlpha),
          lerpAng(this.proceduralRoot.position.y, rootY - this.landingSquat * 0.15, jFast),
          0
        );
        this.proceduralRoot.rotation.set(
          this.isRolling ? rootRotX : lerpAng(this.proceduralRoot.rotation.x, rootRotX, jFast),
          0,
          lerpAng(this.proceduralRoot.rotation.z, rootRotZ, jAlpha)
        );
        if (this.torsoPivot) {
          this.torsoPivot.rotation.set(
            lerpAng(this.torsoPivot.rotation.x, torsoX, jAlpha),
            lerpAng(this.torsoPivot.rotation.y, torsoY, jAlpha),
            lerpAng(this.torsoPivot.rotation.z, torsoZ, jAlpha)
          );
          this.torsoPivot.position.y = lerpAng(this.torsoPivot.position.y, torsoPosY, jFast);
        }
        if (this.headGroup) {
          this.headGroup.position.y = 0.425 + this.headLagY;
          this.headGroup.rotation.set(
            lerpAng(this.headGroup.rotation.x, headX, jAlpha),
            lerpAng(this.headGroup.rotation.y, headY, jAlpha),
            lerpAng(this.headGroup.rotation.z, headZ, jAlpha)
          );
        }
        if (this.leftLegPivot) {
          this.leftLegPivot.rotation.set(
            lerpAng(this.leftLegPivot.rotation.x, lLegX - squatKnee * 0.55, jFast),
            lerpAng(this.leftLegPivot.rotation.y, lLegY, jAlpha),
            lerpAng(this.leftLegPivot.rotation.z, lLegZ, jAlpha)
          );
        }
        if (this.rightLegPivot) {
          this.rightLegPivot.rotation.set(
            lerpAng(this.rightLegPivot.rotation.x, rLegX - squatKnee * 0.55, jFast),
            lerpAng(this.rightLegPivot.rotation.y, rLegY, jAlpha),
            lerpAng(this.rightLegPivot.rotation.z, rLegZ, jAlpha)
          );
        }
        if (this.leftShinPivot) this.leftShinPivot.rotation.x = lerpAng(this.leftShinPivot.rotation.x, lShinX + squatKnee, jFast);
        if (this.rightShinPivot) this.rightShinPivot.rotation.x = lerpAng(this.rightShinPivot.rotation.x, rShinX + squatKnee, jFast);
        if (this.leftAnklePivot) this.leftAnklePivot.rotation.x = lerpAng(this.leftAnklePivot.rotation.x, lAnkX, jFast);
        if (this.rightAnklePivot) this.rightAnklePivot.rotation.x = lerpAng(this.rightAnklePivot.rotation.x, rAnkX, jFast);
        if (this.leftArmPivot) {
          this.leftArmPivot.rotation.set(
            lerpAng(this.leftArmPivot.rotation.x, lArmX, jAlpha),
            lerpAng(this.leftArmPivot.rotation.y, lArmY, jAlpha),
            lerpAng(this.leftArmPivot.rotation.z, lArmZ, jAlpha)
          );
        }
        if (this.leftForearmPivot) this.leftForearmPivot.rotation.x = lerpAng(this.leftForearmPivot.rotation.x, lForeX, jAlpha);
        // When pistol is equipped, let applyPistolAimPose smoothly own the right arm (zero arm-fighting jitter!)
        if (!this.isPistolEquipped) {
          if (this.rightArmPivot) {
            this.rightArmPivot.rotation.set(
              lerpAng(this.rightArmPivot.rotation.x, rArmX, jAlpha),
              lerpAng(this.rightArmPivot.rotation.y, rArmY, jAlpha),
              lerpAng(this.rightArmPivot.rotation.z, rArmZ, jAlpha)
            );
          }
          if (this.rightForearmPivot) this.rightForearmPivot.rotation.x = lerpAng(this.rightForearmPivot.rotation.x, rForeX, jAlpha);
        }

        // 2nd-order damped spring cloth physics on rear/side jacket tails (speed billow + turn whip + jump lift + roll flare)
        const targetCoatPitch =
          Math.min(0.48, speedRatio * 0.36 + mb * Math.abs(Math.sin(wc)) * 0.08 + (this.isRolling ? 0.38 : 0)) +
          (!this.isGrounded ? Math.max(-0.18, Math.min(0.42, -this.verticalVelocity * 0.065)) : 0) +
          Math.max(0, -this.accelPitch * 1.6);
        const targetCoatSway = Math.max(-0.30, Math.min(0.30, -this.turnRoll * 1.65));
        // Analytical critically-damped springs for cloth motion (stable at any FPS, zero high-graphics wobble)
        const cOmega = 7.5;
        const cExp = Math.exp(-cOmega * dt);
        const dp = this.coatPitch - targetCoatPitch;
        const cp = this.coatPitchVel + cOmega * dp;
        this.coatPitch = Math.max(-0.15, Math.min(0.80, targetCoatPitch + (dp + cp * dt) * cExp));
        this.coatPitchVel = (this.coatPitchVel - cOmega * cp * dt) * cExp;
        const ds = this.coatSway - targetCoatSway;
        const cs = this.coatSwayVel + cOmega * ds;
        this.coatSway = Math.max(-0.34, Math.min(0.34, targetCoatSway + (ds + cs * dt) * cExp));
        this.coatSwayVel = (this.coatSwayVel - cOmega * cs * dt) * cExp;
        if (this.coatFlapL) {
          this.coatFlapL.rotation.set(this.coatPitch, 0, this.coatSway - mb * Math.sin(wc) * 0.05 * speedRatio);
        }
        if (this.coatFlapR) {
          this.coatFlapR.rotation.set(this.coatPitch, 0, this.coatSway + mb * Math.sin(wc) * 0.05 * speedRatio);
        }

        if (this.isDrinking && !this.isPistolEquipped && this.meleeTimer <= 0) {
          this.drinkTimer = Math.max(0, this.drinkTimer - dt);
          const p = 1 - this.drinkTimer / this.drinkDuration; // 0 -> 1
          // Smooth 3-phase raise -> double sip/gulp -> lower & satisfied nod
          let raise = 0;
          let sipTilt = 0;
          if (p < 0.20) {
            raise = Math.sin((p / 0.20) * Math.PI * 0.5);
          } else if (p < 0.78) {
            raise = 1.0;
            const sipP = (p - 0.20) / 0.58; // two distinct sips
            const sip1 = sipP < 0.45 ? Math.sin((sipP / 0.45) * Math.PI) : 0;
            const sip2 = sipP > 0.52 ? Math.sin(((sipP - 0.52) / 0.48) * Math.PI) : 0;
            sipTilt = Math.max(sip1, sip2);
          } else {
            raise = Math.cos(((p - 0.78) / 0.22) * Math.PI * 0.5);
          }
          const nod = p > 0.80 && p < 0.96 ? Math.sin(((p - 0.80) / 0.16) * Math.PI) * 0.14 : 0;

          if (this.rightArmPivot) {
            this.rightArmPivot.rotation.order = 'YXZ';
            this.rightArmPivot.rotation.set(
              (-0.92 - sipTilt * 0.24) * raise,
              -0.36 * raise,
              (0.18 - sipTilt * 0.08) * raise
            );
          }
          if (this.rightForearmPivot) {
            this.rightForearmPivot.rotation.set((-1.55 - sipTilt * 0.28) * raise, -0.18 * raise, 0);
          }
          if (this.drinkCanGroup) {
            this.drinkCanGroup.visible = true;
            this.drinkCanGroup.rotation.set(Math.PI * 0.5 - sipTilt * 0.65, 0, 0);
          }
          if (this.headGroup) {
            this.headGroup.rotation.x += (-0.36 * sipTilt - 0.08 * raise + nod);
            this.headGroup.rotation.y += (-0.08 * raise);
          }
          if (this.torsoPivot) {
            this.torsoPivot.rotation.x -= 0.08 * sipTilt;
          }
          // Relaxed opposite arm balance while sipping
          if (this.leftArmPivot) this.leftArmPivot.rotation.z -= 0.08 * raise;

          if (this.drinkTimer <= 0) {
            this.isDrinking = false;
            this.exertion = 0;
            if (this.drinkCanGroup) {
              this.drinkCanGroup.visible = false;
              this.drinkCanGroup.rotation.set(Math.PI * 0.5, 0, 0);
            }
            const cb = this.drinkOnComplete;
            this.drinkOnComplete = null;
            cb?.();
          }
        } else if (this.isPistolEquipped) {
          if (this.isDrinking) this.cancelDrinkCan();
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
    this.group.position.y += this.stepVisualOffset;

    if (this.mixer) {
      this.mixer.update(delta);
    }

    // Keep GLB pistol barrel aligned strictly forward (+Z) and upright (+Y) along character line of sight
    if (this.model && this.model.visible && this.glbPistolGroup && this.glbRightHandBone && this.isPistolEquipped) {
      this.model.updateMatrixWorld(true);
      this.glbRightHandBone.getWorldQuaternion(this._glbHandQuat);
      this._glbDesiredQuat.copy(this.group.quaternion);
      this.glbPistolGroup.quaternion.copy(this._glbHandQuat.invert().multiply(this._glbDesiredQuat));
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
      if (this.model) {
        this.model.position.set(0, 0, 0);
        this.model.rotation.set(0, 0, 0);
      }
      if (this.mixer && this.actions.EnterCar && this.currentAction === 'EnterCar') {
        const idleAct = this.actions.Idle;
        for (const key in this.actions) {
          const act = this.actions[key];
          act.setEffectiveTimeScale(1);
          act.setEffectiveWeight(key === 'Idle' ? 1 : 0);
        }
        if (idleAct) {
          idleAct.enabled = true;
          idleAct.time = 0;
        }
        this.currentAction = 'Idle';
        this.mixer.update(0);
      }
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
    let seatModelY = -0.02;
    if (bodyType === 'hatchback') {
      seatX = 0.27;
      seatZ = -0.08;
      seatRootY = -0.22;
      seatModelY = -0.05;
    } else if (bodyType === 'suv') {
      seatX = 0.35;
      seatZ = 0.12;
      seatRootY = 0.02;
      seatModelY = 0.08;
    } else if (bodyType === 'endeavour') {
      seatX = 0.37;
      seatZ = 0.10;
      seatRootY = 0.10;
      seatModelY = 0.16;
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

    // Drive Mixamo EnterCar clip deterministically by progress p (works smoothly forward for enter AND reverse for exit!)
    if (this.model && this.mixer && this.actions.EnterCar) {
      const enterAct = this.actions.EnterCar;
      if (this.currentAction !== 'EnterCar') {
        for (const key in this.actions) {
          this.actions[key].setEffectiveWeight(key === 'EnterCar' ? 1 : 0);
        }
        enterAct.enabled = true;
        enterAct.setEffectiveTimeScale(0);
        this.currentAction = 'EnterCar';
      }
      const clipDur = enterAct.getClip().duration || 1.16;
      const animT = Math.max(0, Math.min(1, p));
      enterAct.time = animT * clipDur;
      this.mixer.update(0);
      this.model.position.set(0, seatModelY * seatT, 0);
      this.model.rotation.set(0, 0, 0);
    }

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
    this.playAction(mode === 'sit' && this.actions.SitIdle ? 'SitIdle' : 'Idle', 0.20);
  }

  public exitHousePose(exitPos?: THREE.Vector3): void {
    this.housePoseMode = 'none';
    this.housePoseBlend = 0;
    this.proceduralRoot.position.set(0, 0, 0);
    this.proceduralRoot.rotation.set(0, 0, 0);
    if (this.model) {
      this.model.position.set(0, 0, 0);
      this.model.rotation.set(0, 0, 0);
    }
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

  /**
   * Updates the world anchor of an active seated pose (e.g. riding the moving Silverpine Express train).
   */
  public updateMovingSeatAnchor(pos: THREE.Vector3, yaw: number, floorY: number): void {
    this.housePosePos.copy(pos);
    this.housePoseYaw = yaw;
    this.housePoseFloorY = floorY;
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
      if (this.mixer) this.mixer.update(dt);
      const breath = Math.sin(this.housePoseTime * 1.9);
      // Lift GLB character so SitIdle thigh underside (local y ≈ 0.34m) rests flush ON TOP of any seat surface!
      if (this.model) {
        this.model.position.set(0, (this.housePoseSeatHeight - 0.34) * t, 0);
        this.model.rotation.set(0, 0, 0);
      }
      // Hip joint sits at local y=0.65; thigh underside sits ~0.075m below hip (local y=0.575)
      // Align thigh underside flush ON TOP of the seat surface instead of sinking through it.
      const dropY = (this.housePoseSeatHeight - 0.575) * t;
      this.proceduralRoot.position.set(0, dropY, -0.04 * t);
      this.proceduralRoot.rotation.set(0, 0, 0);

      if (this.torsoPivot) {
        this.torsoPivot.position.set(0, 0.72 + breath * 0.009, 0);
        this.torsoPivot.rotation.set(-0.08 * t, 0, 0, 'YXZ');
      }
      if (this.headGroup) {
        this.headGroup.rotation.set(0.05 * t, Math.sin(this.housePoseTime * 0.65) * 0.09 * t, 0, 'YXZ');
      }
      if (this.leftLegPivot) this.leftLegPivot.rotation.set(-1.48 * t, 0.06 * t, -0.05 * t);
      if (this.rightLegPivot) this.rightLegPivot.rotation.set(-1.48 * t, -0.06 * t, 0.05 * t);
      if (this.leftShinPivot) this.leftShinPivot.rotation.set(1.46 * t, 0, 0);
      if (this.rightShinPivot) this.rightShinPivot.rotation.set(1.46 * t, 0, 0);
      if (this.leftArmPivot) this.leftArmPivot.rotation.set(-0.42 * t, 0.14 * t, -0.08 * t);
      if (this.rightArmPivot) this.rightArmPivot.rotation.set(-0.42 * t, -0.14 * t, 0.08 * t);
      if (this.leftForearmPivot) this.leftForearmPivot.rotation.set(-0.56 * t, 0, 0);
      if (this.rightForearmPivot) this.rightForearmPivot.rotation.set(-0.56 * t, 0, 0);
      // Lift coat flaps backward/outward so they drape naturally over the seat instead of piercing it
      if (this.coatFlapL) this.coatFlapL.rotation.set(0.55 * t, 0, -0.12 * t);
      if (this.coatFlapR) this.coatFlapR.rotation.set(0.55 * t, 0, 0.12 * t);
    } else {
      // Supine sleeping pose: local +Y (head) tilts back to -Z (West pillow), chest & face up toward ceiling
      const breath = Math.sin(this.housePoseTime * 1.15);
      const rootY = (this.housePoseSeatHeight + 0.10) * t;
      if (this.model) {
        this.model.position.set(0, (this.housePoseSeatHeight + 0.12) * t, 0.66 * t);
        this.model.rotation.set((-Math.PI / 2) * t, 0, 0);
      }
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
    if (this.torsoPivot) this.torsoPivot.position.set(0, 0.72, 0);
    if (this.headGroup) this.headGroup.position.set(0, 0.425, 0.005);
    if (this.leftAnklePivot) this.leftAnklePivot.rotation.set(0, 0, 0);
    if (this.rightAnklePivot) this.rightAnklePivot.rotation.set(0, 0, 0);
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

  /**
   * Starts a 2.65s procedural soda-can drinking animation (raise -> double sip -> lower & refresh).
   */
  public startDrinkCan(colorHex: number, onComplete?: () => void): boolean {
    if (this.isRidingMoto || this.housePoseMode !== 'none' || this.isRolling || this.isParkouring) {
      return false;
    }
    if (this.isPistolEquipped) {
      this.setPistolEquipped(false);
    }
    this.activeEmote = 'none';
    this.emoteTimer = 0;
    this.isCrouching = false;
    this.isDrinking = true;
    this.drinkTimer = this.drinkDuration;
    this.drinkOnComplete = onComplete ?? null;
    if (this.drinkCanBodyMat) this.drinkCanBodyMat.color.setHex(colorHex);
    if (this.drinkCanGroup) {
      this.drinkCanGroup.visible = true;
      this.drinkCanGroup.rotation.set(Math.PI * 0.5, 0, 0);
    }
    return true;
  }

  public cancelDrinkCan(): void {
    this.isDrinking = false;
    this.drinkTimer = 0;
    this.drinkOnComplete = null;
    if (this.drinkCanGroup) {
      this.drinkCanGroup.visible = false;
      this.drinkCanGroup.rotation.set(Math.PI * 0.5, 0, 0);
    }
  }

  public toggleCrouch(): boolean {
    if (this.isRidingMoto || this.housePoseMode !== 'none') return this.isCrouching;
    this.isCrouching = !this.isCrouching;
    if (this.isCrouching) {
      this.activeEmote = 'none';
      this.emoteTimer = 0;
    }
    return this.isCrouching;
  }

  public triggerDodgeRoll(): boolean {
    if (!this.isGrounded || this.isRidingMoto || this.housePoseMode !== 'none' || this.isRolling || this.rollCooldown > 0) {
      return false;
    }
    const speed = Math.hypot(this.velX, this.velZ);
    if (speed > 0.5) {
      this.rollDirX = this.velX / speed;
      this.rollDirZ = this.velZ / speed;
      this.rollIsBackstep = false;
    } else {
      const fwd = this.getForwardDirection();
      this.rollDirX = -fwd.x;
      this.rollDirZ = -fwd.z;
      this.rollIsBackstep = true;
    }
    this.isRolling = true;
    this.rollTimer = this.rollDuration;
    this.rollCooldown = 0.95;
    this.activeEmote = 'none';
    this.emoteTimer = 0;
    this.coatPitchVel += 4.2;
    return true;
  }

  public triggerEmote(kind: 'wave' | 'watch' | 'think'): boolean {
    if (this.isRidingMoto || this.housePoseMode !== 'none' || this.isPistolEquipped || this.isRolling) {
      return false;
    }
    this.activeEmote = kind;
    this.emoteDuration = kind === 'wave' ? 2.1 : kind === 'watch' ? 2.2 : 2.6;
    this.emoteTimer = this.emoteDuration;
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

    // Relaxed low-ready carry: pistol held steadily at the hip using persistent smoothed state (zero jitter!)
    if (b <= 0.005) {
      const carrySwing = isMoving ? Math.sin(this.walkCycle) * 0.14 : 0;
      const targetX = -0.26 - carrySwing;
      const targetFX = -0.34 - this.pistolRecoil * 0.14;
      const smooth = dt > 0 ? Math.min(1.0, 10.0 * dt) : 1.0;
      this.pistolCarryArmX += (targetX - this.pistolCarryArmX) * smooth;
      this.pistolCarryForeX += (targetFX - this.pistolCarryForeX) * smooth;
      if (this.rightArmPivot) {
        this.rightArmPivot.rotation.order = 'YXZ';
        this.rightArmPivot.rotation.set(this.pistolCarryArmX, 0, 0.06);
      }
      if (this.rightForearmPivot) {
        this.rightForearmPivot.rotation.set(this.pistolCarryForeX, 0, 0);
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

    // Gentle, rock-steady breathing sway while aiming (eliminates hand/gun tremor!)
    const swayAmt = dt > 0 ? (isMoving ? 0.005 : 0.0025) * b : 0;
    const swayPitch = Math.sin(this.aimSwayTime * 1.45) * swayAmt;
    const swayYaw = Math.cos(this.aimSwayTime * 1.05) * swayAmt;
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
    // Steady head gaze along aim direction (cancels idle/walk head wag while holding ADS)
    if (this.headGroup) {
      this.headGroup.rotation.y = this.headGroup.rotation.y * (1 - b) + (effYaw * 0.55) * b;
      this.headGroup.rotation.x = this.headGroup.rotation.x * (1 - b) + (-effPitch * 0.45) * b;
      this.headGroup.rotation.z *= (1 - b);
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
    if (this.glbPistolGroup) this.glbPistolGroup.visible = equipped;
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
    if (!this.isPistolEquipped) return false;
    if (this.model && this.model.visible && this.glbPistolMuzzleAnchor) {
      this.group.updateMatrixWorld(true);
      this.glbPistolMuzzleAnchor.getWorldPosition(out);
      return true;
    }
    if (!this.pistolMuzzleAnchor) return false;
    this.group.updateMatrixWorld(true);
    this.pistolMuzzleAnchor.getWorldPosition(out);
    return true;
  }
}

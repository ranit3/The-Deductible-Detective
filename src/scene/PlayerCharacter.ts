import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WORLD_BOUNDS } from './MountainOffroad';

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
  private pistolRecoil: number = 0;
  private gripAnchorCache = new WeakMap<THREE.Object3D, { negX: THREE.Object3D | null; posX: THREE.Object3D | null }>();
  private shadowDisc: THREE.Mesh | null = null;
  private walkCycle: number = 0;
  private idleCycle: number = 0;
  private landingSquat: number = 0;
  private isRidingMoto: boolean = false;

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
   * Builds a finely proportioned (~1.60m tall, 0.36m shoulder width) Detective character
   * with sculpted Lathe/Shape tailoring, natural skin tone, articulated knees & elbows,
   * tailored trench coat lapels, pinched fedora, leather satchel, and forensic gear.
   */
  private buildProceduralDetective(): THREE.Group {
    const root = new THREE.Group();

    const matCoat = new THREE.MeshStandardMaterial({ color: 0x9A5B2C, roughness: 0.72, metalness: 0.04 });
    const matCoatTrim = new THREE.MeshStandardMaterial({ color: 0x6E3B18, roughness: 0.68 });
    const matHat = new THREE.MeshStandardMaterial({ color: 0x5C3317, roughness: 0.75 });
    const matHatRibbon = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.5 });
    const matSkin = new THREE.MeshStandardMaterial({ color: 0xE5B48A, roughness: 0.58 });
    const matHair = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.85 });
    const matShirt = new THREE.MeshStandardMaterial({ color: 0xF8FAFC, roughness: 0.65 });
    const matTie = new THREE.MeshStandardMaterial({ color: 0xB91C1C, roughness: 0.55 });
    const matPants = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.82 });
    const matShoes = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.38, metalness: 0.12 });
    const matGlasses = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.2, metalness: 0.65 });
    const matBrass = new THREE.MeshStandardMaterial({ color: 0xD97706, roughness: 0.28, metalness: 0.8 });

    // --- 1. Sculpted Torso & Tailored Trench Coat (Pivots at waist y = 0.74m) ---
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.74, 0);

    // Tapered chest/waist trench coat body (Lathe elliptical cross-section)
    const coatProfile = [
      new THREE.Vector2(0.0, -0.22),
      new THREE.Vector2(0.175, -0.22), // Coat hem flare
      new THREE.Vector2(0.150, -0.04), // Belt waist cinch
      new THREE.Vector2(0.165, 0.14),  // Ribcage
      new THREE.Vector2(0.178, 0.30),  // Broad tailored shoulders
      new THREE.Vector2(0.095, 0.36),  // Collar neck opening
      new THREE.Vector2(0.0, 0.36)
    ];
    const coatGeo = new THREE.LatheGeometry(coatProfile, 16);
    coatGeo.scale(1.0, 1.0, 0.62); // Human torso depth-to-width ratio
    const coatMesh = new THREE.Mesh(coatGeo, matCoat);
    coatMesh.castShadow = true;
    coatMesh.receiveShadow = true;
    this.torsoPivot.add(coatMesh);

    // Shoulder pads / storm flap yoke
    const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.172, 0.10, 14), matCoatTrim);
    yoke.scale.set(1.04, 1.0, 0.66);
    yoke.position.set(0, 0.27, 0);
    yoke.castShadow = true;
    this.torsoPivot.add(yoke);

    // Crisp Shirt V-Insert, Collar & Crimson Tie
    const shirtInsert = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.16, 0.03), matShirt);
    shirtInsert.position.set(0, 0.26, 0.095);
    this.torsoPivot.add(shirtInsert);

    const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.028, 0.19, 6), matTie);
    tie.scale.set(1.0, 1.0, 0.35);
    tie.position.set(0, 0.19, 0.108);
    this.torsoPivot.add(tie);

    // Tailored Trench Lapels & Double-Breasted Buttons
    [-1, 1].forEach((side) => {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.22, 0.024), matCoatTrim);
      lapel.position.set(side * 0.07, 0.21, 0.102);
      lapel.rotation.z = side * 0.18;
      this.torsoPivot!.add(lapel);

      for (let b = 0; b < 2; b++) {
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.012, 8), matCoatTrim);
        btn.rotation.x = Math.PI / 2;
        btn.position.set(side * 0.048, 0.06 + b * 0.075, 0.108);
        this.torsoPivot!.add(btn);
      }
    });

    // Leather Trench Waist Belt & Brass Buckle
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.156, 0.156, 0.045, 16), matCoatTrim);
    belt.scale.set(1.0, 1.0, 0.64);
    belt.position.set(0, -0.02, 0);
    this.torsoPivot.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.052, 0.022), matBrass);
    buckle.position.set(0, -0.02, 0.102);
    this.torsoPivot.add(buckle);

    // Crossbody Leather Satchel Strap
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.012, 6, 20), matHat);
    strap.scale.set(0.85, 1.45, 0.72);
    strap.rotation.set(0.1, 0.25, 0.58);
    strap.position.set(0, 0.12, 0);
    this.torsoPivot.add(strap);

    // --- 2. Sculpted Head, Facial Features, Glasses & Pinched Fedora ---
    const headGroup = new THREE.Group();
    this.headGroup = headGroup;
    headGroup.position.set(0, 0.42, 0);

    // Neck cylinder
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.08, 10), matSkin);
    neck.position.y = -0.03;
    headGroup.add(neck);

    // Rounded organic cranium + tapered jaw
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.098, 16, 14), matSkin);
    cranium.scale.set(0.92, 1.08, 0.98);
    cranium.position.y = 0.07;
    cranium.castShadow = true;
    headGroup.add(cranium);

    const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.054, 0.075, 12), matSkin);
    jaw.scale.set(0.9, 1.0, 0.96);
    jaw.position.set(0, 0.02, 0.012);
    headGroup.add(jaw);

    // Hair around temples & nape
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.099, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), matHair);
    hairBack.scale.set(0.94, 1.02, 1.02);
    hairBack.position.set(0, 0.085, -0.012);
    hairBack.rotation.x = -0.25;
    headGroup.add(hairBack);

    // Ears
    [-0.088, 0.088].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), matSkin);
      ear.scale.set(0.45, 0.9, 0.65);
      ear.position.set(ex, 0.065, 0);
      headGroup.add(ear);
    });

    // Sculpted Nose
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.036, 6), matSkin);
    nose.rotation.x = Math.PI * 0.36;
    nose.position.set(0, 0.062, 0.102);
    headGroup.add(nose);

    // Eyes, Eyebrows & Thin Wire-Frame Detective Spectacles
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x93C5FD,
      roughness: 0.1,
      metalness: 0.25,
      transparent: true,
      opacity: 0.65
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.008, 0.01), matGlasses);
    bridge.position.set(0, 0.082, 0.104);
    headGroup.add(bridge);

    [-0.034, 0.034].forEach((gx) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), matGlasses);
      eye.position.set(gx, 0.08, 0.092);
      headGroup.add(eye);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.008, 0.01), matHair);
      brow.position.set(gx, 0.102, 0.095);
      headGroup.add(brow);

      const frameRing = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.003, 6, 14), matGlasses);
      frameRing.position.set(gx, 0.082, 0.103);
      headGroup.add(frameRing);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.017, 12), lensMat);
      lens.position.set(gx, 0.082, 0.104);
      headGroup.add(lens);
    });

    // Proportional Pinched-Crown Fedora Hat
    const hatGroup = new THREE.Group();
    hatGroup.position.set(0, 0.145, 0);
    hatGroup.rotation.x = -0.07;

    // Curved fedora brim (Lathe profile with gentle upturned back & dipped front)
    const brimPts = [
      new THREE.Vector2(0.088, 0.0),
      new THREE.Vector2(0.145, -0.006),
      new THREE.Vector2(0.182, 0.004)
    ];
    const brimGeo = new THREE.LatheGeometry(brimPts, 22);
    const brim = new THREE.Mesh(brimGeo, matHat);
    brim.scale.set(0.92, 1.0, 1.08);
    brim.castShadow = true;
    hatGroup.add(brim);

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.096, 0.095, 16), matHat);
    crown.scale.set(0.92, 1.0, 1.08);
    crown.position.y = 0.048;
    crown.castShadow = true;
    hatGroup.add(crown);

    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.097, 0.098, 0.022, 16), matHatRibbon);
    ribbon.scale.set(0.92, 1.0, 1.08);
    ribbon.position.y = 0.016;
    hatGroup.add(ribbon);

    headGroup.add(hatGroup);
    this.torsoPivot.add(headGroup);

    // --- 3. Jointed Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand + Gear) ---
    // Left Arm + Slim Forensic Clipboard
    this.leftArmPivot = new THREE.Group();
    this.leftArmPivot.position.set(-0.19, 0.30, 0);

    const lUpperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.17, 6, 10), matCoat);
    lUpperArm.position.y = -0.10;
    lUpperArm.castShadow = true;
    this.leftArmPivot.add(lUpperArm);

    this.leftForearmPivot = new THREE.Group();
    this.leftForearmPivot.position.set(0, -0.21, 0);
    const lForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.16, 6, 10), matCoat);
    lForearm.position.y = -0.09;
    lForearm.castShadow = true;
    this.leftForearmPivot.add(lForearm);

    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), matSkin);
    lHand.position.set(0, -0.20, 0);
    this.leftHandMesh = lHand;
    this.leftForearmPivot.add(lHand);

    // Slim Forensic Case Clipboard
    const clipGroup = new THREE.Group();
    this.clipboardGroup = clipGroup;
    const clipBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.21, 0.016),
      new THREE.MeshStandardMaterial({ color: 0xD97706, roughness: 0.45 })
    );
    clipBoard.castShadow = true;
    clipGroup.add(clipBoard);
    const clipPaper = new THREE.Mesh(
      new THREE.BoxGeometry(0.125, 0.175, 0.02),
      new THREE.MeshBasicMaterial({ color: 0xF8FAFC })
    );
    clipGroup.add(clipPaper);
    const clipClamp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.024, 0.028), matGlasses);
    clipClamp.position.set(0, 0.095, 0.008);
    clipGroup.add(clipClamp);
    clipGroup.position.set(-0.015, -0.20, 0.10);
    clipGroup.rotation.set(-0.45, 0.28, 0);
    this.leftForearmPivot.add(clipGroup);

    this.leftArmPivot.add(this.leftForearmPivot);
    this.torsoPivot.add(this.leftArmPivot);

    // Right Arm + Brass Magnifying Glass
    this.rightArmPivot = new THREE.Group();
    this.rightArmPivot.position.set(0.19, 0.30, 0);

    const rUpperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.17, 6, 10), matCoat);
    rUpperArm.position.y = -0.10;
    rUpperArm.castShadow = true;
    this.rightArmPivot.add(rUpperArm);

    this.rightForearmPivot = new THREE.Group();
    this.rightForearmPivot.position.set(0, -0.21, 0);
    const rForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.16, 6, 10), matCoat);
    rForearm.position.y = -0.09;
    rForearm.castShadow = true;
    this.rightForearmPivot.add(rForearm);

    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), matSkin);
    rHand.position.set(0, -0.20, 0);
    this.rightHandMesh = rHand;
    this.rightForearmPivot.add(rHand);

    const magGroup = new THREE.Group();
    this.magnifierGroup = magGroup;
    const magHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.10, 8), matHat);
    magHandle.rotation.x = Math.PI / 2;
    magHandle.position.set(0, -0.21, 0.05);
    magGroup.add(magHandle);
    const magRim = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 8, 16), matBrass);
    magRim.position.set(0, -0.21, 0.13);
    magGroup.add(magRim);
    const magLens = new THREE.Mesh(new THREE.CircleGeometry(0.038, 14), lensMat);
    magLens.position.set(0, -0.21, 0.13);
    magGroup.add(magLens);
    this.rightForearmPivot.add(magGroup);

    // Detailed Detective Semi-Auto 9mm Pistol (toggled via [G])
    this.pistolGroup = this.buildPistolMesh();
    this.pistolGroup.position.set(0, -0.21, 0.02);
    this.pistolGroup.rotation.set(Math.PI * 0.5, 0, 0);
    this.pistolGroup.visible = false;
    this.rightForearmPivot.add(this.pistolGroup);

    this.rightArmPivot.add(this.rightForearmPivot);
    this.torsoPivot.add(this.rightArmPivot);

    root.add(this.torsoPivot);

    // --- 4. Jointed Legs (Hip -> Thigh -> Knee -> Shin -> Oxford Leather Shoes) ---
    const buildLeg = (xOffset: number): { hip: THREE.Group; shin: THREE.Group } => {
      const hip = new THREE.Group();
      hip.position.set(xOffset, 0.66, 0);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.22, 6, 10), matPants);
      thigh.position.y = -0.14;
      thigh.castShadow = true;
      hip.add(thigh);

      const shin = new THREE.Group();
      shin.position.set(0, -0.31, 0);

      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.22, 6, 10), matPants);
      calf.position.y = -0.14;
      calf.castShadow = true;
      shin.add(calf);

      // Detailed Oxford Shoe with Sole & Toe Cap
      const shoeBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.095, 6, 10), matShoes);
      shoeBody.rotation.x = Math.PI / 2;
      shoeBody.position.set(0, -0.305, 0.035);
      shoeBody.castShadow = true;
      shin.add(shoeBody);

      const shoeHeel = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.025, 0.055), matCoatTrim);
      shoeHeel.position.set(0, -0.338, -0.005);
      shin.add(shoeHeel);

      hip.add(shin);
      return { hip, shin };
    };

    const leftLeg = buildLeg(-0.088);
    this.leftLegPivot = leftLeg.hip;
    this.leftShinPivot = leftLeg.shin;
    root.add(this.leftLegPivot);

    const rightLeg = buildLeg(0.088);
    this.rightLegPivot = rightLeg.hip;
    this.rightShinPivot = rightLeg.shin;
    root.add(this.rightLegPivot);

    // Contact Ground Shadow Disc
    this.shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.26, 16),
      new THREE.MeshBasicMaterial({ color: 0x0F172A, transparent: true, opacity: 0.26, depthWrite: false })
    );
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.012;
    root.add(this.shadowDisc);

    return root;
  }

  public jump() {
    if (this.isGrounded) {
      this.verticalVelocity = this.jumpForce;
      this.isGrounded = false;
    }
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
          if (!this.keys.space && this.isGrounded) {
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

        // Slope-aware hiking speed adjustment on steep mountain terrain
        if (getGroundHeight && this.isGrounded) {
          const hHere = getGroundHeight(this.position.x, this.position.z, this.position.y);
          const hAhead = getGroundHeight(this.position.x + moveDirX * 0.6, this.position.z + moveDirZ * 0.6, this.position.y);
          const slopeTan = (hAhead - hHere) / 0.6;
          if (slopeTan > 0.25) {
            targetSpeed *= Math.max(0.45, 1.0 - (slopeTan - 0.25) * 0.75);
          }
        }
      }

      // 2. Smooth Horizontal Momentum / Friction Physics (fast crisp response, zero sudden teleportation)
      const accel = this.isGrounded ? 36.0 : 14.0;
      const targetVx = moveDirX * targetSpeed;
      const targetVz = moveDirZ * targetSpeed;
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

        if (hasInput) {
          const targetAngle = Math.atan2(moveDirX, moveDirZ);
          this.targetRotation.setFromAxisAngle(this.upVector, targetAngle);
          this.group.quaternion.slerp(this.targetRotation, Math.min(1.0, 16.0 * dt));
        }
      }

      // 3. Vertical Jump, Gravity & Landing Cushion Physics
      const wasGrounded = this.isGrounded;
      const prevVertVel = this.verticalVelocity;
      const groundY = getGroundHeight ? getGroundHeight(this.position.x, this.position.z, this.position.y) : 0.10;

      this.verticalVelocity += this.gravity * dt;
      let nextY = this.position.y + this.verticalVelocity * dt;

      if (nextY <= groundY) {
        nextY = groundY;
        if (!wasGrounded && prevVertVel < -2.5) {
          this.landingSquat = Math.min(0.14, Math.abs(prevVertVel) * 0.014);
        }
        this.verticalVelocity = 0;
        this.isGrounded = true;
      } else {
        this.isGrounded = false;
      }
      this.position.y = nextY;
      this.landingSquat = Math.max(0, this.landingSquat - dt * 0.75);

      // 4. Articulated Procedural Animation (Knees, Elbows, Breathing, Sprint Lean & Jump Tuck)
      if (this.proceduralRoot.visible && !this.isRidingMoto) {
        this.proceduralRoot.position.y = -this.landingSquat;
        const speedRatio = Math.min(1.0, horizSpeed / this.runSpeed);

        if (!this.isGrounded) {
          if (this.torsoPivot) this.torsoPivot.rotation.set(0.12, 0, 0);
          if (this.leftLegPivot) this.leftLegPivot.rotation.set(-0.45, 0, 0);
          if (this.rightLegPivot) this.rightLegPivot.rotation.set(-0.25, 0, 0);
          if (this.leftShinPivot) this.leftShinPivot.rotation.x = 0.65;
          if (this.rightShinPivot) this.rightShinPivot.rotation.x = 0.45;
          if (this.rightArmPivot) this.rightArmPivot.rotation.x = 0.45;
          if (this.leftArmPivot) this.leftArmPivot.rotation.x = -0.35;
          if (this.rightForearmPivot) this.rightForearmPivot.rotation.x = -0.5;
          if (this.leftForearmPivot) this.leftForearmPivot.rotation.x = -0.5;
        } else if (isMoving) {
          const freq = this.keys.shift ? 13.5 : 9.2;
          this.walkCycle += freq * dt;
          const amp = 0.35 + speedRatio * 0.35;
          const swing = Math.sin(this.walkCycle) * amp;

          // Hip stride + natural knee bend on trailing/recovery phase
          if (this.leftLegPivot) this.leftLegPivot.rotation.set(swing, 0, 0);
          if (this.rightLegPivot) this.rightLegPivot.rotation.set(-swing, 0, 0);
          if (this.leftShinPivot) this.leftShinPivot.rotation.x = Math.max(0.06, Math.sin(this.walkCycle - 0.85) * 0.58 + 0.25);
          if (this.rightShinPivot) this.rightShinPivot.rotation.x = Math.max(0.06, Math.sin(-this.walkCycle - 0.85) * 0.58 + 0.25);

          // Arm counter-swing + forearm bend + clipboard carry steadiness
          if (this.rightArmPivot) this.rightArmPivot.rotation.set(-swing * 0.9, 0, 0);
          if (this.rightForearmPivot) this.rightForearmPivot.rotation.x = -0.25 - Math.max(0, swing) * 0.35;
          if (this.leftArmPivot) this.leftArmPivot.rotation.set(swing * 0.35 - 0.15, 0, 0);
          if (this.leftForearmPivot) this.leftForearmPivot.rotation.x = -0.48;

          // Subtle torso forward lean + stride bob
          if (this.torsoPivot) {
            this.torsoPivot.rotation.set(0.05 + speedRatio * 0.12, Math.cos(this.walkCycle) * 0.04, 0);
            this.torsoPivot.position.y = 0.74 + Math.abs(Math.sin(this.walkCycle)) * 0.025 - this.landingSquat;
          }
          if (this.headGroup) {
            this.headGroup.rotation.set(-0.04, -Math.cos(this.walkCycle) * 0.03, 0);
          }
        } else {
          // Smooth return to alert idle breathing pose
          const rest = Math.min(1.0, 11.0 * dt);
          const breath = Math.sin(this.idleCycle * 2.1) * 0.015;
          if (this.leftLegPivot) {
            this.leftLegPivot.rotation.x *= (1 - rest);
            this.leftLegPivot.rotation.z *= (1 - rest);
          }
          if (this.rightLegPivot) {
            this.rightLegPivot.rotation.x *= (1 - rest);
            this.rightLegPivot.rotation.z *= (1 - rest);
          }
          if (this.leftShinPivot) this.leftShinPivot.rotation.x *= (1 - rest);
          if (this.rightShinPivot) this.rightShinPivot.rotation.x *= (1 - rest);
          if (this.rightArmPivot) this.rightArmPivot.rotation.x *= (1 - rest);
          if (this.leftArmPivot) this.leftArmPivot.rotation.x *= (1 - rest);
          if (this.rightForearmPivot) this.rightForearmPivot.rotation.x += (-0.12 - this.rightForearmPivot.rotation.x) * rest;
          if (this.leftForearmPivot) this.leftForearmPivot.rotation.x += (-0.28 - this.leftForearmPivot.rotation.x) * rest;
          if (this.torsoPivot) {
            this.torsoPivot.rotation.x *= (1 - rest);
            this.torsoPivot.rotation.y *= (1 - rest);
            this.torsoPivot.position.y = 0.74 + breath - this.landingSquat;
          }
          if (this.headGroup) {
            this.headGroup.rotation.set(breath * 0.6, Math.sin(this.idleCycle * 0.7) * 0.06, 0);
          }
        }

        if (this.isPistolEquipped) {
          this.pistolRecoil = Math.max(0, this.pistolRecoil - dt * 7.5);
          if (this.pistolSlideMesh) {
            this.pistolSlideMesh.position.z = 0.068 - this.pistolRecoil * 0.032;
          }
          if (this.rightArmPivot) {
            this.rightArmPivot.rotation.set(-1.38 - this.pistolRecoil * 0.28, -0.06, 0);
          }
          if (this.rightForearmPivot) {
            this.rightForearmPivot.rotation.x = -0.14 - this.pistolRecoil * 0.22;
          }
        }

        if (this.shadowDisc) {
          this.shadowDisc.visible = this.isGrounded;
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
    const upperLen = 0.21;
    const lowerLen = 0.20;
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
      if (this.clipboardGroup) this.clipboardGroup.visible = true;
      if (this.magnifierGroup) this.magnifierGroup.visible = true;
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
      if (this.clipboardGroup) this.clipboardGroup.visible = true;
      if (this.magnifierGroup) this.magnifierGroup.visible = true;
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
      if (this.clipboardGroup) this.clipboardGroup.visible = true;
      if (this.magnifierGroup) this.magnifierGroup.visible = true;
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
      if (this.clipboardGroup) this.clipboardGroup.visible = true;
      if (this.magnifierGroup) this.magnifierGroup.visible = true;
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
    this.proceduralRoot.position.set(0, 0.14, isSport ? -0.11 : -0.14);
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
    const matSlide = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.30, metalness: 0.82 });
    const matFrame = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.62, metalness: 0.25 });
    const matGrip = new THREE.MeshStandardMaterial({ color: 0x27272A, roughness: 0.88, metalness: 0.08 });
    const matBarrel = new THREE.MeshStandardMaterial({ color: 0x94A3B8, roughness: 0.22, metalness: 0.92 });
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

  public setPistolEquipped(equipped: boolean) {
    this.isPistolEquipped = equipped;
    if (this.pistolGroup) this.pistolGroup.visible = equipped;
    if (this.magnifierGroup) this.magnifierGroup.visible = !equipped;
    if (!equipped) {
      this.pistolRecoil = 0;
      if (this.pistolSlideMesh) this.pistolSlideMesh.position.z = 0.068;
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

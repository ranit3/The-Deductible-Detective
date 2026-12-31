import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * LAYER 2: 3D NPC CLAIMANT / WITNESS (COMPLAINT FILER)
 * Stylized low-poly character representation (KayKit / Quaternius aesthetic),
 * dynamic procedural breathing, head-tracking, conversational gesturing,
 * and seamless drop-in support for custom Mixamo / Quaternius rigged GLBs.
 */
export class NPCClaimant {
  public group: THREE.Group;
  private proceduralRoot: THREE.Group;
  private model: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Record<string, THREE.AnimationAction> = {};

  // Procedural body parts for lifelike animation
  private headPivot: THREE.Group = new THREE.Group();
  private leftArmPivot: THREE.Group = new THREE.Group();
  private rightArmPivot: THREE.Group = new THREE.Group();
  private leftForearmPivot: THREE.Group = new THREE.Group();
  private rightForearmPivot: THREE.Group = new THREE.Group();
  private chestGroup: THREE.Group = new THREE.Group();
  private bodyTiltGroup: THREE.Group = new THREE.Group();

  private speechBubbleGroup: THREE.Group;
  private lastUpdateTime: number = -1;
  public position: THREE.Vector3 = new THREE.Vector3();
  public interactRadius: number = 2.8;
  public name: string = '';

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();
    scene.add(this.group);

    // 1. Build Stylized Humanoid Claimant Character (Immediate visual presence, no crude shapes)
    this.proceduralRoot = this.buildProceduralClaimant();
    this.group.add(this.proceduralRoot);

    // 2. Stylized 3D Speech Bubble Beacon
    this.speechBubbleGroup = this.buildSpeechBubble();
    this.group.add(this.speechBubbleGroup);

    // 3. Check for custom drop-in GLTF character (e.g. claimant.glb)
    this.loadCustomModel();
  }

  /**
   * Builds a realistic, articulated Master French Baker / Claimant (Pierre Laurent):
   *  - Seamless LatheGeometry double-breasted chef jacket with buttons & burgundy neckerchief
   *  - Contoured canvas waist apron with pocket, tucked striped kitchen towel & wooden pen
   *  - Smooth sculpted head, ears, nose, expressive eyes, curled handlebar mustache & pleated toque hat
   *  - Articulated CapsuleGeometry arms (rolled sleeves) & legs with rounded leather work boots
   */
  private buildProceduralClaimant(): THREE.Group {
    const root = new THREE.Group();
    this.bodyTiltGroup = new THREE.Group();
    root.add(this.bodyTiltGroup);

    // Rich, grounded realistic palette (no cartoon Lego yellow!)
    const matSkin = new THREE.MeshStandardMaterial({ color: 0xE3B08A, roughness: 0.56, metalness: 0.02 });
    const matJacket = new THREE.MeshStandardMaterial({ color: 0xF5F1E6, roughness: 0.72 });
    const matApron = new THREE.MeshStandardMaterial({ color: 0xE7E5E0, roughness: 0.80 });
    const matApronTrim = new THREE.MeshStandardMaterial({ color: 0xB8B4AC, roughness: 0.78 });
    const matNeckerchief = new THREE.MeshStandardMaterial({ color: 0x991B1B, roughness: 0.62 });
    const matHat = new THREE.MeshStandardMaterial({ color: 0xFAF8F5, roughness: 0.65 });
    const matHair = new THREE.MeshStandardMaterial({ color: 0x4A2E1B, roughness: 0.82 });
    const matButtons = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.35, metalness: 0.25 });
    const matPants = new THREE.MeshStandardMaterial({ color: 0x262D38, roughness: 0.82 });
    const matLeather = new THREE.MeshStandardMaterial({ color: 0x4A2711, roughness: 0.48, metalness: 0.06 });
    const matSoles = new THREE.MeshStandardMaterial({ color: 0x1A1D24, roughness: 0.88 });
    const matTowel = new THREE.MeshStandardMaterial({ color: 0x2563EB, roughness: 0.82 });
    const matWood = new THREE.MeshStandardMaterial({ color: 0xB47B44, roughness: 0.68 });
    const matEyeDark = new THREE.MeshStandardMaterial({ color: 0x171A21, roughness: 0.25 });
    const matEyeWhite = new THREE.MeshStandardMaterial({ color: 0xF8FAFC, roughness: 0.3 });
    const matBrass = new THREE.MeshStandardMaterial({ color: 0xD4A843, roughness: 0.28, metalness: 0.85 });

    // Soft grounded contact shadow disc
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.28, 18),
      new THREE.MeshBasicMaterial({ color: 0x0F172A, transparent: true, opacity: 0.26, depthWrite: false })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.01;
    root.add(shadowDisc);

    // --- 1. Sculpted Double-Breasted Chef Jacket & Contoured Apron ---
    this.chestGroup = new THREE.Group();
    this.chestGroup.position.y = 0.90;

    // Seamless warm-bellied baker torso profile (LatheGeometry)
    const torsoProfile = [
      new THREE.Vector2(0.0, -0.22),
      new THREE.Vector2(0.175, -0.22),
      new THREE.Vector2(0.188, -0.08), // Slight jolly baker waist fullness
      new THREE.Vector2(0.176, 0.08),
      new THREE.Vector2(0.186, 0.24),  // Natural chest/shoulders
      new THREE.Vector2(0.155, 0.33),
      new THREE.Vector2(0.088, 0.36),
      new THREE.Vector2(0.0, 0.36)
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoProfile, 18);
    torsoGeo.scale(1.04, 1.0, 0.72);
    const torsoMesh = new THREE.Mesh(torsoGeo, matJacket);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.chestGroup.add(torsoMesh);

    // Mandarin chef collar & folded burgundy neckerchief
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.118, 0.068, 14), matJacket);
    collar.scale.set(1.0, 1.0, 0.80);
    collar.position.set(0, 0.34, 0.008);
    this.chestGroup.add(collar);

    const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.022, 8, 16), matNeckerchief);
    scarfRing.rotation.x = Math.PI / 2 - 0.12;
    scarfRing.position.set(0, 0.315, 0.015);
    this.chestGroup.add(scarfRing);

    const scarfTail = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.12, 6), matNeckerchief);
    scarfTail.rotation.x = Math.PI;
    scarfTail.position.set(0.015, 0.255, 0.115);
    this.chestGroup.add(scarfTail);

    // Double-breasted chef button columns visible cleanly above apron bib
    [-0.052, 0.048].forEach((bx) => {
      [0.235, 0.185].forEach((by) => {
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.010, 8, 6), matButtons);
        btn.position.set(bx, by, 0.134);
        this.chestGroup.add(btn);
      });
    });

    // Contoured front apron bib & lower wrap skirt (matches torso curvature smoothly, zero z-fighting)
    const bibGeo = new THREE.CylinderGeometry(0.186, 0.195, 0.34, 16, 1, true, -Math.PI * 0.28, Math.PI * 0.56);
    bibGeo.scale(1.06, 1.0, 0.80);
    const apronBib = new THREE.Mesh(bibGeo, matApron);
    apronBib.position.set(0, -0.02, 0.012);
    apronBib.castShadow = true;
    this.chestGroup.add(apronBib);

    const skirtGeo = new THREE.CylinderGeometry(0.192, 0.214, 0.44, 18, 1, false, -Math.PI * 0.38, Math.PI * 0.76);
    skirtGeo.scale(1.06, 1.0, 0.78);
    const apronSkirt = new THREE.Mesh(skirtGeo, matApron);
    apronSkirt.position.set(0, -0.34, 0.008);
    apronSkirt.castShadow = true;
    this.chestGroup.add(apronSkirt);

    // Apron waist tie band + stitched pocket + folded blue kitchen towel + tucked wooden pen
    const apronBand = new THREE.Mesh(new THREE.TorusGeometry(0.186, 0.016, 8, 18), matApronTrim);
    apronBand.rotation.x = Math.PI / 2;
    apronBand.scale.set(1.05, 0.75, 1.0);
    apronBand.position.set(0, -0.14, 0.0);
    this.chestGroup.add(apronBand);

    const apronPocket = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.115, 0.016), matApronTrim);
    apronPocket.position.set(0, -0.24, 0.166);
    this.chestGroup.add(apronPocket);

    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.10, 6), matWood);
    pen.position.set(0.05, -0.175, 0.168);
    pen.rotation.z = -0.14;
    this.chestGroup.add(pen);

    const towel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.22, 10), matTowel);
    towel.scale.set(1.1, 1.0, 0.55);
    towel.position.set(-0.155, -0.24, 0.115);
    towel.rotation.z = 0.20;
    this.chestGroup.add(towel);

    // Belt buckle hint right above waist tie
    const tieKnot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), matApronTrim);
    tieKnot.position.set(0, -0.14, -0.142);
    this.chestGroup.add(tieKnot);

    // Rounded shoulder deltoid caps so arms connect organically
    [-0.195, 0.195].forEach((sx) => {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), matJacket);
      cap.position.set(sx, 0.265, 0);
      this.chestGroup.add(cap);
    });

    this.bodyTiltGroup.add(this.chestGroup);

    // --- 2. Smooth Sculpted Head, Expressive Face, Handlebar Mustache & Pleated Toque Hat ---
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 1.33, 0.008);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.066, 0.10, 12), matSkin);
    neck.position.y = -0.02;
    this.headPivot.add(neck);

    const headProfile = [
      new THREE.Vector2(0.0, -0.02),
      new THREE.Vector2(0.068, -0.01),
      new THREE.Vector2(0.098, 0.04),
      new THREE.Vector2(0.110, 0.12),
      new THREE.Vector2(0.102, 0.20),
      new THREE.Vector2(0.065, 0.245),
      new THREE.Vector2(0.0, 0.255)
    ];
    const headMesh = new THREE.Mesh(new THREE.LatheGeometry(headProfile, 18), matSkin);
    headMesh.scale.set(0.96, 1.0, 1.02);
    headMesh.castShadow = true;
    this.headPivot.add(headMesh);

    // Ears
    [-0.104, 0.104].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.023, 8, 8), matSkin);
      ear.scale.set(0.48, 0.92, 0.72);
      ear.position.set(ex, 0.11, -0.01);
      this.headPivot.add(ear);
    });

    // Side & back dark brown hair tucked cleanly under the toque band
    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.112, 16, 12, Math.PI * 0.52, Math.PI * 0.96, Math.PI * 0.30, Math.PI * 0.48),
      matHair
    );
    hairBack.position.set(0, 0.125, -0.016);
    this.headPivot.add(hairBack);

    // Expressive rounded eyes with whites, pupils, catchlights & worried eyebrows
    [-0.036, 0.036].forEach((ex) => {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), matEyeWhite);
      sclera.scale.set(1.0, 0.9, 0.6);
      sclera.position.set(ex, 0.132, 0.102);
      this.headPivot.add(sclera);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 8), matEyeDark);
      pupil.position.set(ex, 0.132, 0.110);
      this.headPivot.add(pupil);

      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.028, 4, 6), matHair);
      brow.rotation.z = Math.PI / 2 + (ex > 0 ? 0.18 : -0.18); // Slightly worried pleading brows
      brow.position.set(ex, 0.162, 0.104);
      this.headPivot.add(brow);
    });

    // Sculpted rounded nose
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.020, 10, 8), matSkin);
    nose.scale.set(0.88, 1.08, 1.15);
    nose.position.set(0, 0.102, 0.118);
    this.headPivot.add(nose);

    // Classic curled French handlebar mustache!
    [-1, 1].forEach((side) => {
      const stacheCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.072, 0.116),
        new THREE.Vector3(side * 0.036, 0.070, 0.114),
        new THREE.Vector3(side * 0.068, 0.080, 0.102)
      ]);
      const stache = new THREE.Mesh(new THREE.TubeGeometry(stacheCurve, 10, 0.013, 6, false), matHair);
      this.headPivot.add(stache);
    });

    // Tall pleated French Baker's Toque Hat (seated snugly on head with soft top puffs)
    const hatGroup = new THREE.Group();
    hatGroup.position.set(0, 0.170, -0.008);
    hatGroup.rotation.set(-0.04, 0, 0.055); // Charming jaunty Parisian tilt!

    const toqueProfile = [
      new THREE.Vector2(0.103, 0.0),
      new THREE.Vector2(0.108, 0.062),
      new THREE.Vector2(0.102, 0.088), // Fitted band crease
      new THREE.Vector2(0.146, 0.142), // Billowing crown
      new THREE.Vector2(0.162, 0.212),
      new THREE.Vector2(0.132, 0.270),
      new THREE.Vector2(0.0, 0.290)
    ];
    const toqueGeo = new THREE.LatheGeometry(toqueProfile, 22);
    const toqueMesh = new THREE.Mesh(toqueGeo, matHat);
    toqueMesh.castShadow = true;
    hatGroup.add(toqueMesh);

    // Subtle puff lobes around top rim for classic pleated chef silhouette
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), matHat);
      puff.scale.set(1.0, 0.72, 1.0);
      puff.position.set(Math.cos(ang) * 0.082, 0.245, Math.sin(ang) * 0.082);
      puff.castShadow = true;
      hatGroup.add(puff);
    }

    this.headPivot.add(hatGroup);
    this.bodyTiltGroup.add(this.headPivot);

    // --- 3. Articulated Arms with Rolled-Up Chef Sleeves & Rounded Hands ---
    const buildBakerArm = (side: -1 | 1): { shoulder: THREE.Group; forearm: THREE.Group } => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.205, 1.16, 0);

      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.165, 6, 10), matJacket);
      upperArm.position.y = -0.10;
      upperArm.castShadow = true;
      shoulder.add(upperArm);

      // Rolled white sleeve cuff at elbow
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.013, 6, 12), matApron);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -0.19;
      shoulder.add(cuff);

      const forearm = new THREE.Group();
      forearm.position.set(0, -0.21, 0);

      const lowerArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.037, 0.155, 6, 10), matSkin);
      lowerArm.position.y = -0.095;
      lowerArm.castShadow = true;
      forearm.add(lowerArm);

      if (side < 0) {
        const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.018, 12), matBrass);
        watch.position.y = -0.165;
        forearm.add(watch);
      }

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.039, 10, 8), matSkin);
      hand.scale.set(0.92, 1.12, 0.72);
      hand.position.set(0, -0.205, 0.008);
      forearm.add(hand);

      shoulder.add(forearm);
      return { shoulder, forearm };
    };

    const leftArm = buildBakerArm(-1);
    const rightArm = buildBakerArm(1);
    this.leftArmPivot = leftArm.shoulder;
    this.leftForearmPivot = leftArm.forearm;
    this.rightArmPivot = rightArm.shoulder;
    this.rightForearmPivot = rightArm.forearm;

    // Relaxed natural baker stance (left arm resting near waist, right ready to gesture)
    this.leftArmPivot.rotation.set(-0.08, 0, -0.22);
    this.leftForearmPivot.rotation.set(-0.62, 0, 0.25);
    this.rightArmPivot.rotation.set(-0.14, 0, 0.18);
    this.rightForearmPivot.rotation.set(-0.42, 0, -0.15);

    this.bodyTiltGroup.add(this.leftArmPivot);
    this.bodyTiltGroup.add(this.rightArmPivot);

    // --- 4. Articulated Trousers & Rounded Leather Work Boots ---
    [-0.105, 0.105].forEach((lx) => {
      const legGroup = new THREE.Group();
      legGroup.position.set(lx, 0.66, 0);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.20, 6, 12), matPants);
      thigh.position.y = -0.14;
      thigh.castShadow = true;
      legGroup.add(thigh);

      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.22, 6, 12), matPants);
      shin.position.y = -0.41;
      shin.castShadow = true;
      legGroup.add(shin);

      const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.050, 0.10, 6, 12), matLeather);
      boot.rotation.x = Math.PI / 2;
      boot.scale.set(1.0, 1.0, 0.88);
      boot.position.set(0, -0.59, 0.036);
      boot.castShadow = true;
      legGroup.add(boot);

      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.024, 0.185), matSoles);
      sole.position.set(0, -0.642, 0.034);
      legGroup.add(sole);

      this.bodyTiltGroup.add(legGroup);
    });

    return root;
  }

  /**
   * Stylized 3D Speech Bubble Beacon with floating animation.
   */
  private buildSpeechBubble(): THREE.Group {
    const group = new THREE.Group();
    group.position.y = 2.45;

    // Bubble Background (Cyan pill)
    const bubbleMat = new THREE.MeshStandardMaterial({
      color: 0x38BDF8,
      roughness: 0.3,
      metalness: 0.1
    });
    const bubbleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 16), bubbleMat);
    bubbleBody.rotation.x = Math.PI / 2;
    group.add(bubbleBody);

    // Bubble tail pointing down to claimant
    const tailGeo = new THREE.ConeGeometry(0.09, 0.14, 4);
    const tail = new THREE.Mesh(tailGeo, bubbleMat);
    tail.position.set(0, -0.16, 0);
    tail.rotation.z = Math.PI;
    group.add(tail);

    // White Ellipsis Dots ("...")
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF });
    [-0.10, 0, 0.10].forEach(dx => {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), dotMat);
      dot.position.set(dx, 0, 0.07);
      group.add(dot);
    });

    return group;
  }

  /**
   * Tries to load custom drop-in GLB character (e.g. claimant.glb or npc.glb).
   */
  private loadCustomModel() {
    // If running in headless/node test environment without a browser origin, retain procedural claimant
    if (typeof window === 'undefined' || !window.location || !window.location.origin) {
      return;
    }

    const loader = new GLTFLoader();
    const tryPaths = [
      'models/claimant.glb',
      '/models/claimant.glb',
      'models/npc.glb',
      '/models/npc.glb'
    ];

    const tryNext = (index: number) => {
      if (index >= tryPaths.length) return; // Keep procedural claimant

      loader.load(
        tryPaths[index],
        (gltf) => {
          this.model = gltf.scene;
          this.group.add(this.model);
          // Mixamo GLBs exported via Blender (+Y up) face +Z forward
          this.model.rotation.y = 0;

          // Hide procedural claimant when GLTF model is provided
          this.proceduralRoot.visible = false;

          // Preserve PBR textures & configure crisp cutout alpha on Hair/Eyelashes
          this.model.traverse((obj: any) => {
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
                mat.roughness = Math.max(mat.roughness ?? 0.65, 0.44);
                if (mat.map) mat.color.setHex(0xFFFFFF);
                if (mName.includes('hair') || mName.includes('eyelash') || mName.includes('eyeleash')) {
                  mat.side = THREE.DoubleSide;
                  if (mat.alphaMap || mat.transparent || mat.map) {
                    mat.alphaTest = mName.includes('eyelash') || mName.includes('eyeleash') ? 0.55 : 0.35;
                    mat.transparent = false;
                    mat.depthWrite = true;
                  }
                }
              }
            }
          });

          // Animation clips
          if (gltf.animations && gltf.animations.length > 0) {
            this.mixer = new THREE.AnimationMixer(this.model);
            const anims = gltf.animations;
            const findClip = (patterns: string[]) =>
              anims.find(c => patterns.some(p => c.name.toLowerCase().includes(p.toLowerCase())));

            const idleClip =
              anims.find(c => c.name.toLowerCase() === 'idle') ||
              anims.find(c => {
                const n = c.name.toLowerCase();
                return n.includes('idle') && !n.includes('sit') && !n.includes('pistol');
              }) ||
              findClip(['talk', 'stand', 'wait']) ||
              anims[0];
            const action = this.mixer.clipAction(idleClip);
            action.play();
          }
        },
        undefined,
        () => tryNext(index + 1)
      );
    };

    tryNext(0);
  }

  public setup(name: string, pos: { x: number; y: number; z: number }) {
    this.name = name;
    this.position.set(pos.x, pos.y, pos.z);
    this.group.position.copy(this.position);
  }

  public update(time: number, playerPos: THREE.Vector3): boolean {
    // 1. Animate Speech Beacon (Float & Rotate cleanly above new proportional toque hat)
    this.speechBubbleGroup.rotation.y = time * 1.5;
    this.speechBubbleGroup.position.y = 2.08 + Math.sin(time * 3.0) * 0.07;

    // 2. Proximity Check with Player
    const dist = Math.hypot(this.position.x - playerPos.x, this.position.z - playerPos.z);
    const isNear = dist <= this.interactRadius;

    // 3. Lifelike Expressive Baker Animation
    if (this.proceduralRoot.visible) {
      // Natural idle breathing & subtle contrapposto weight shift
      this.chestGroup.position.y = 0.90 + Math.sin(time * 2.2) * 0.012;
      this.bodyTiltGroup.rotation.z = Math.sin(time * 1.1) * 0.018;

      if (isNear) {
        // Turn smoothly toward player
        const dx = playerPos.x - this.position.x;
        const dz = playerPos.z - this.position.z;
        this.group.rotation.y = Math.atan2(dx, dz);

        // Concerned Parisian nodding & expressive two-handed gesturing
        this.headPivot.rotation.x = Math.sin(time * 2.8) * 0.065;
        this.headPivot.rotation.y = Math.sin(time * 1.4) * 0.08;
        this.headPivot.rotation.z = Math.sin(time * 2.0) * 0.035;

        this.rightArmPivot.rotation.set(-0.42 + Math.sin(time * 3.5) * 0.22, 0.08, 0.24 + Math.cos(time * 2.5) * 0.09);
        this.rightForearmPivot.rotation.set(-0.78 + Math.sin(time * 3.8) * 0.24, 0, -0.18);

        this.leftArmPivot.rotation.set(-0.22 + Math.sin(time * 2.6 + 1.0) * 0.14, 0, -0.24);
        this.leftForearmPivot.rotation.set(-0.72 + Math.cos(time * 2.8) * 0.18, 0, 0.22);

        this.speechBubbleGroup.scale.set(1.15, 1.15, 1.15);
      } else {
        // Relaxed waiting stance with gentle head glances down the street
        this.headPivot.rotation.x = Math.sin(time * 1.5) * 0.025;
        this.headPivot.rotation.y = Math.sin(time * 0.65) * 0.22;
        this.headPivot.rotation.z = 0;

        this.rightArmPivot.rotation.set(-0.14 + Math.sin(time * 1.4) * 0.03, 0, 0.18);
        this.rightForearmPivot.rotation.set(-0.42, 0, -0.15);
        this.leftArmPivot.rotation.set(-0.08, 0, -0.22);
        this.leftForearmPivot.rotation.set(-0.62, 0, 0.25);

        this.speechBubbleGroup.scale.set(1.0, 1.0, 1.0);
      }
    }

    if (this.mixer) {
      const dt = this.lastUpdateTime >= 0 ? Math.min(0.05, Math.max(0.001, time - this.lastUpdateTime)) : 0.016;
      this.lastUpdateTime = time;
      this.mixer.update(dt);
      if (isNear) {
        const dx = playerPos.x - this.position.x;
        const dz = playerPos.z - this.position.z;
        this.group.rotation.y = Math.atan2(dx, dz);
        this.speechBubbleGroup.scale.set(1.15, 1.15, 1.15);
      } else {
        this.speechBubbleGroup.scale.set(1.0, 1.0, 1.0);
      }
    }

    return isNear;
  }
}

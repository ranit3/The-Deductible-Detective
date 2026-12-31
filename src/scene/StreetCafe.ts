import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { HouseInteractTarget, HouseSeat } from './HawthorneHouse';
import { BoundingBox2D } from './PlayerCharacter';
import { batchStaticMeshes } from './StaticBatcher';
import { Textures } from './Textures';

/**
 * CORNER BITE — ARTISAN STREET FOOD CAFE & PATIO (PLOT 01)
 *
 * Built strictly inside PLOT 01 (x in [-24.8, -18.8], z in [-22.5, -12.0]) directly west of
 * Hawthorne House, with flush patio apron extending neatly to the city sidewalks.
 *
 * Serves:
 *  - Smash Burgers (detailed 3D layered buns, patties, melted cheese, lettuce, tomato)
 *  - Wood-Fired Pizza (glowing brick pizza oven dome + pizzas on wooden peels + stacked boxes)
 *  - Street Tacos (folded golden shells in steel racks with fresh toppings & lime wedges)
 *  - Iced Drinks & Shakes (frosted cups with dome lids/straws + glass beverage cooler)
 */
export class StreetCafe {
  private readonly scene: THREE.Scene;
  public readonly group: THREE.Group = new THREE.Group();
  public readonly detailGroup: THREE.Group = new THREE.Group();
  public readonly colliders: BoundingBox2D[] = [];
  public readonly seats: HouseSeat[] = [];
  private cookGroup: THREE.Group | null = null;
  private cookHead: THREE.Group | null = null;
  private cookTorso: THREE.Group | null = null;
  private cookRightArm: THREE.Group | null = null;
  private cookRightForearm: THREE.Group | null = null;
  private cookLeftArm: THREE.Group | null = null;
  private cookSpatula: THREE.Group | null = null;
  private cookPatty: THREE.Mesh | null = null;
  private cookGlbMixer: THREE.AnimationMixer | null = null;
  private cookGlbLastTime: number = -1;
  private cookSteamPuffs: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number; speed: number }> = [];
  // Vending machine animated state
  private vendFlapPivot: THREE.Group | null = null;
  private vendDropCan: THREE.Group | null = null;
  private vendDropCanBodyMat: THREE.MeshStandardMaterial | null = null;
  private vendStatusLedMat: THREE.MeshStandardMaterial | null = null;
  private vendDispenseTimer: number = 0;
  private readonly vendDispenseDuration: number = 0.85;
  private vendFlavorIndex: number = 0;
  private readonly vendPos = new THREE.Vector3(-22.15, 0.10, -22.28);
  private readonly vendFlavors: Array<{ name: string; color: number }> = [
    { name: 'Cherry Cola', color: 0xef4444 },
    { name: 'Electric Citrus', color: 0x38bdf8 },
    { name: 'Lime Fizz', color: 0x22c55e },
    { name: 'Orange Splash', color: 0xf97316 },
    { name: 'Berry Pop', color: 0xec4899 },
    { name: 'Golden Ginger', color: 0xfbbf24 }
  ];
  private readonly walkableSurfaces: Array<{
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    topY: number;
  }> = [];

  public readonly bounds = {
    lotMinX: -25.1,
    lotMaxX: -18.5,
    lotMinZ: -22.9,
    lotMaxZ: -11.4,
    // Kiosk / pavilion footprint (sits neatly along East/South side leaving wide patio!)
    kioskMinX: -22.7,
    kioskMaxX: -19.0,
    kioskMinZ: -22.0,
    kioskMaxZ: -16.1
  };

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.group.name = 'CornerBiteStreetCafe';
    this.group.add(this.detailGroup);
    this.buildCafe();
    this.scene.add(this.group);
  }

  /**
   * Returns exact patio / deck / prop-top elevation when walking onto or jumping over Corner Bite.
   */
  public getGroundHeight(x: number, z: number, currentY?: number): number | null {
    // Allow standing cleanly on top of climbed tables, chairs, stools, planters & counters
    if (currentY !== undefined) {
      let bestTop: number | null = null;
      for (let i = 0; i < this.walkableSurfaces.length; i++) {
        const s = this.walkableSurfaces[i];
        if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
          if (currentY >= s.topY - 0.35 && (bestTop === null || s.topY > bestTop)) {
            bestTop = s.topY;
          }
        }
      }
      if (bestTop !== null) return bestTop;
    }
    // Raised cedar dining deck (front/Main Street patio)
    if (x >= -24.7 && x <= -19.1 && z >= -15.9 && z <= -12.3) {
      return 0.16;
    }
    // Flush cobblestone patio apron covering the lot
    if (x >= this.bounds.lotMinX && x <= this.bounds.lotMaxX && z >= this.bounds.lotMinZ && z <= this.bounds.lotMaxZ) {
      return 0.10;
    }
    return null;
  }

  private addSolidProp(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    maxY: number,
    minY: number = 0.0,
    walkableTop: boolean = true
  ): void {
    this.colliders.push({ minX, maxX, minZ, maxZ, minY, maxY });
    if (walkableTop) {
      this.walkableSurfaces.push({ minX, maxX, minZ, maxZ, topY: maxY });
    }
  }

  public setDetailVisible(visible: boolean): void {
    this.detailGroup.visible = visible;
  }

  /**
   * Returns the nearest interactive Corner Bite seat (bar stool or patio chair/table).
   */
  public findNearestInteractable(pos: THREE.Vector3): HouseInteractTarget | null {
    let best: HouseSeat | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < this.seats.length; i++) {
      const s = this.seats[i];
      if (Math.abs(pos.y - s.floorY) > 1.2) continue;
      const dx = pos.x - s.pos.x;
      const dz = pos.z - s.pos.z;
      const dSq = dx * dx + dz * dz;
      const maxR = s.interactRadius;
      if (dSq <= maxR * maxR && dSq < bestDistSq) {
        bestDistSq = dSq;
        best = s;
      }
    }
    if (!best) return null;
    return { type: 'sit', id: best.id, label: best.label, seat: best };
  }

  /**
   * Returns true when the player is standing in front of the Corner Bite soda vending machine.
   */
  public isNearVendingMachine(pos: THREE.Vector3): boolean {
    if (Math.abs(pos.y - 0.10) > 1.2) return false;
    const dx = pos.x - this.vendPos.x;
    const dz = pos.z - (this.vendPos.z - 0.65);
    return dx * dx + dz * dz <= 1.85 * 1.85;
  }

  public isVendingBusy(): boolean {
    return this.vendDispenseTimer > 0;
  }

  /**
   * Dispenses the next chilled soda flavor with chute flap + tumbling can animation.
   */
  public dispenseDrink(): { name: string; color: number } | null {
    if (this.vendDispenseTimer > 0) return null;
    const flavor = this.vendFlavors[this.vendFlavorIndex % this.vendFlavors.length];
    this.vendFlavorIndex++;
    this.vendDispenseTimer = this.vendDispenseDuration;
    if (this.vendDropCan && this.vendDropCanBodyMat) {
      this.vendDropCanBodyMat.color.setHex(flavor.color);
      this.vendDropCan.visible = true;
    }
    return flavor;
  }

  /**
   * Animates the cafe cook (breathing, window glances, spatula patty-flip), steam wisps & vending dispense.
   */
  public update(elapsedSeconds: number, delta: number = 0.016): void {
    if (!this.detailGroup.visible) return;
    const t = elapsedSeconds;
    const dt = Math.min(0.05, Math.max(0, delta));

    // Animate vending machine dispense flap, tumbling soda can & green ready/dispense LED
    if (this.vendDispenseTimer > 0) {
      this.vendDispenseTimer = Math.max(0, this.vendDispenseTimer - dt);
      const p = 1 - this.vendDispenseTimer / this.vendDispenseDuration; // 0 -> 1
      if (this.vendStatusLedMat) {
        const blink = Math.sin(p * Math.PI * 8) > 0;
        this.vendStatusLedMat.emissive.setHex(blink ? 0x4ade80 : 0x166534);
        this.vendStatusLedMat.emissiveIntensity = blink ? 2.6 : 0.6;
      }
      if (this.vendFlapPivot) {
        const flapOpen = p < 0.7 ? Math.sin(Math.min(1, p / 0.38) * Math.PI) : 0;
        this.vendFlapPivot.rotation.x = flapOpen * 0.95;
      }
      if (this.vendDropCan) {
        if (p < 0.28) {
          const dropT = p / 0.28;
          this.vendDropCan.position.set(-22.24, 0.78 - dropT * dropT * 0.44, -22.58);
          this.vendDropCan.rotation.set(dropT * Math.PI * 1.4, 0, Math.PI * 0.5);
        } else if (p < 0.85) {
          const restT = (p - 0.28) / 0.57;
          const bounce = Math.abs(Math.sin(restT * Math.PI * 2.0)) * (1 - restT) * 0.07;
          this.vendDropCan.position.set(-22.24, 0.34 + bounce, -22.64 - Math.min(1, restT * 2.4) * 0.08);
          this.vendDropCan.rotation.set(Math.PI * 0.5 * (1 - Math.min(1, restT * 2.2)), 0, Math.PI * 0.5 * (1 - Math.min(1, restT * 2.2)));
        } else {
          this.vendDropCan.visible = false;
        }
      }
      if (this.vendDispenseTimer <= 0) {
        if (this.vendFlapPivot) this.vendFlapPivot.rotation.x = 0;
        if (this.vendDropCan) this.vendDropCan.visible = false;
        if (this.vendStatusLedMat) {
          this.vendStatusLedMat.emissive.setHex(0x22c55e);
          this.vendStatusLedMat.emissiveIntensity = 1.4;
        }
      }
    }

    if (this.cookGlbMixer) {
      const dt = this.cookGlbLastTime < 0 ? 0.016 : Math.min(0.05, Math.max(0.001, t - this.cookGlbLastTime));
      this.cookGlbLastTime = t;
      this.cookGlbMixer.update(dt);
    }

    if (this.cookTorso && !this.cookGlbMixer) {
      const breath = Math.sin(t * 2.1);
      this.cookTorso.position.y = 0.72 + breath * 0.012;
      this.cookTorso.rotation.y = Math.sin(t * 0.65) * 0.14;
      this.cookTorso.rotation.z = Math.sin(t * 0.48) * 0.03;
    }

    if (this.cookHead) {
      // Alternates glancing between West counter customers, North window & subtle friendly nod
      const glance = Math.sin(t * 0.42) * 0.42;
      const nod = Math.pow(Math.max(0, Math.sin(t * 1.15)), 8) * 0.12;
      this.cookHead.rotation.set(0.03 + nod, glance, Math.sin(t * 0.55) * 0.04, 'YXZ');
    }

    if (this.cookRightArm && this.cookRightForearm) {
      // Periodic spatula flip cycle every ~4.5 seconds
      const cycle = t % 4.5;
      const flipPhase = cycle > 2.6 && cycle < 3.55 ? (cycle - 2.6) / 0.95 : 0;
      const flipWave = Math.sin(flipPhase * Math.PI);

      this.cookRightArm.rotation.x = -0.52 - Math.sin(t * 1.3) * 0.06 - flipWave * 0.34;
      this.cookRightArm.rotation.z = -0.14;
      this.cookRightForearm.rotation.x = -0.58 - flipWave * 0.42;
      if (this.cookSpatula) {
        this.cookSpatula.rotation.z = flipWave * 0.65;
      }
      if (this.cookPatty) {
        // Patty hops gently off the spatula blade and lands back during flip
        this.cookPatty.position.y = 0.024 + flipWave * 0.22;
        this.cookPatty.rotation.x = flipWave * Math.PI;
      }
    }

    if (this.cookLeftArm) {
      this.cookLeftArm.rotation.x = -0.18 + Math.sin(t * 0.9 + 1.2) * 0.08;
      this.cookLeftArm.rotation.z = 0.10 + Math.sin(t * 0.6) * 0.04;
    }

    for (let i = 0; i < this.cookSteamPuffs.length; i++) {
      const p = this.cookSteamPuffs[i];
      const u = (t * p.speed + p.phase) % 1;
      p.mesh.position.set(
        p.baseX + Math.sin(t * 1.4 + p.phase * 6.0) * 0.06 * u,
        p.baseY + u * 0.55,
        p.baseZ + Math.cos(t * 1.1 + p.phase * 5.0) * 0.05 * u
      );
      const s = 0.55 + u * 1.35;
      p.mesh.scale.setScalar(s);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.34;
    }
  }

  /**
   * Builds a richly sculpted, procedurally textured street-food chef inside the Corner Bite kiosk.
   */
  private buildChef(cx: number, floorY: number, cz: number, steelMat: THREE.Material): void {
    const cook = new THREE.Group();
    cook.name = 'CornerBiteCook';
    cook.position.set(cx, floorY, cz);
    cook.rotation.y = -Math.PI / 2; // Facing West toward counter & bar-stool customers

    const skinMat = Textures.buildPBRMaterial(
      { color: 0xffffff, roughness: 0.64 },
      Textures.createSkinTexture('#D8A47C', true),
      { normalStrength: 0.6, minRough: 0.52, maxRough: 0.78 }
    );
    const jacketMat = Textures.buildPBRMaterial(
      { color: 0xf8fafc, roughness: 0.78 },
      Textures.createKnitTeeTexture('#F8FAFC'),
      { normalStrength: 0.7, minRough: 0.68, maxRough: 0.90 }
    );
    const pantsMat = Textures.buildPBRMaterial(
      { color: 0xffffff, roughness: 0.84 },
      Textures.createDetailedDenimTexture('#1F2937'),
      { normalStrength: 0.9, minRough: 0.74, maxRough: 0.94 }
    );
    const apronMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.82 });
    const apronDarkMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.85 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x2c1b12, roughness: 0.72 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.62 });
    const soleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.75 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.30, metalness: 0.85 });
    const towelMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.9 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x9a6434, roughness: 0.72 });
    const pattyMat = new THREE.MeshStandardMaterial({ color: 0x4b2b1d, roughness: 0.85 });

    // Sculpted LatheGeometry helper for smooth anatomical legs & arms
    const legGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.048, -0.58),
      new THREE.Vector2(0.056, -0.34),
      new THREE.Vector2(0.066, -0.26),
      new THREE.Vector2(0.072, -0.10),
      new THREE.Vector2(0.080, 0.0)
    ], 12);
    const upperArmGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.044, -0.22),
      new THREE.Vector2(0.050, -0.12),
      new THREE.Vector2(0.058, 0.0)
    ], 12);
    const forearmGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.030, -0.23),
      new THREE.Vector2(0.037, -0.12),
      new THREE.Vector2(0.044, 0.0)
    ], 10);

    // Legs & slip-resistant kitchen shoes
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.105, 0.68, 0);
      const limb = new THREE.Mesh(legGeo, pantsMat);
      limb.castShadow = true;
      leg.add(limb);

      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.068, 0.215), shoeMat);
      shoe.position.set(0, -0.625, 0.04);
      shoe.castShadow = true;
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.022, 0.225), soleMat);
      sole.position.set(0, -0.665, 0.04);
      leg.add(shoe, sole);
      cook.add(leg);
    }

    // Torso pivot (chef jacket, double buttons, crimson bistro apron, belt & towel)
    const torso = new THREE.Group();
    torso.position.set(0, 0.72, 0);
    this.cookTorso = torso;
    cook.add(torso);

    // Waist / pelvis
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.165, 0.15, 14), pantsMat);
    pelvis.scale.set(1.08, 1.0, 0.80);
    pelvis.position.set(0, 0.02, 0);
    torso.add(pelvis);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.176, 0.176, 0.04, 14), trimMat);
    belt.scale.set(1.08, 1.0, 0.81);
    belt.position.set(0, 0.075, 0);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.036, 0.016), brassMat);
    buckle.position.set(0, 0.075, 0.145);
    torso.add(belt, buckle);

    // Double-breasted white chef jacket sculpted torso
    const jacketGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.165, 0.08),
      new THREE.Vector2(0.178, 0.24),
      new THREE.Vector2(0.198, 0.42),
      new THREE.Vector2(0.172, 0.50),
      new THREE.Vector2(0.095, 0.54)
    ], 16);
    const jacket = new THREE.Mesh(jacketGeo, jacketMat);
    jacket.scale.set(1.10, 1.0, 0.78);
    jacket.castShadow = true;
    jacket.receiveShadow = true;
    torso.add(jacket);

    // Mandarin collar with dark charcoal piping
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.096, 0.055, 14), jacketMat);
    collar.position.set(0, 0.54, 0);
    const collarTrim = new THREE.Mesh(new THREE.TorusGeometry(0.090, 0.008, 6, 16), trimMat);
    collarTrim.rotation.x = Math.PI / 2;
    collarTrim.position.set(0, 0.562, 0);
    torso.add(collar, collarTrim);

    // Red neckerchief tucked at collar
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.016, 8, 14), apronMat);
    scarf.rotation.x = Math.PI / 2 + 0.15;
    scarf.position.set(0, 0.515, 0.012);
    const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.09, 0.012), apronMat);
    scarfTail.position.set(0.015, 0.46, 0.132);
    scarfTail.rotation.z = -0.22;
    torso.add(scarf, scarfTail);

    // Double row of 6 dark chef coat buttons + vertical flap line
    for (const bx of [-0.046, 0.046]) {
      for (const by of [0.27, 0.35, 0.43]) {
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), trimMat);
        btn.position.set(bx, by, 0.148);
        btn.scale.z = 0.5;
        torso.add(btn);
      }
    }

    // Crimson bib apron (front panel, waist ties, brass grommets, pocket + towel & tasting spoon!)
    const apronBib = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.24, 0.016), apronMat);
    apronBib.position.set(0, 0.23, 0.148);
    const apronSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.018), apronMat);
    apronSkirt.position.set(0, -0.09, 0.152);
    apronSkirt.castShadow = true;
    const apronBand = new THREE.Mesh(new THREE.CylinderGeometry(0.184, 0.184, 0.036, 14), apronDarkMat);
    apronBand.scale.set(1.10, 1.0, 0.84);
    apronBand.position.set(0, 0.11, 0);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 0.014), apronDarkMat);
    pocket.position.set(-0.045, 0.01, 0.165);
    const towel = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.15, 0.022), towelMat);
    towel.position.set(0.11, 0.02, 0.166);
    towel.rotation.z = 0.14;
    const spoonHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.006, 0.18, 6), woodMat);
    spoonHandle.position.set(-0.075, 0.07, 0.172);
    spoonHandle.rotation.z = 0.18;
    const apronStrapL = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.22, 0.012), apronDarkMat);
    apronStrapL.position.set(-0.09, 0.41, 0.122);
    apronStrapL.rotation.x = -0.35;
    const apronStrapR = apronStrapL.clone();
    apronStrapR.position.x = 0.09;
    torso.add(apronBib, apronSkirt, apronBand, pocket, towel, spoonHandle, apronStrapL, apronStrapR);

    // Head, sculpted face, mustache, ears, hair & tall pleated white chef toque!
    const head = new THREE.Group();
    head.position.set(0, 0.65, 0.005);
    this.cookHead = head;
    torso.add(head);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.10, 10), skinMat);
    neck.position.set(0, -0.09, 0);
    head.add(neck);

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.126, 18, 16), skinMat);
    cranium.scale.set(0.95, 1.04, 0.96);
    cranium.castShadow = true;
    head.add(cranium);

    // Ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), skinMat);
      ear.scale.set(0.55, 1.0, 0.72);
      ear.position.set(side * 0.12, -0.005, -0.005);
      head.add(ear);
    }

    // Hair sides/back peeking under toque
    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.128, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hairBack.rotation.x = -0.35;
    hairBack.position.set(0, 0.02, -0.015);
    head.add(hairBack);

    // Expressive eyebrows, eyes with specular catchlight, nose, warm smile & chef mustache
    for (const side of [-1, 1]) {
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 8), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }));
      sclera.position.set(side * 0.044, 0.018, 0.108);
      sclera.scale.z = 0.6;
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.010, 8, 8), new THREE.MeshBasicMaterial({ color: 0x1e293b }));
      iris.position.set(side * 0.044, 0.018, 0.118);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.010, 0.014), hairMat);
      brow.position.set(side * 0.044, 0.044, 0.110);
      brow.rotation.z = side * -0.08;
      head.add(sclera, iris, brow);

      // Curled handlebar mustache halves
      const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.036, 4, 8), hairMat);
      stache.rotation.z = Math.PI / 2 + side * -0.22;
      stache.position.set(side * 0.026, -0.034, 0.112);
      head.add(stache);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.020, 8, 8), skinMat);
    nose.scale.set(0.88, 1.0, 1.25);
    nose.position.set(0, -0.008, 0.122);
    head.add(nose);

    // Classic pleated tall white chef toque (headband + puffy crown)
    const toqueBand = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.122, 0.095, 16), jacketMat);
    toqueBand.position.set(0, 0.11, -0.004);
    toqueBand.castShadow = true;
    const toqueStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.127, 0.018, 16), apronMat);
    toqueStripe.position.set(0, 0.072, -0.004);
    const toqueCrown = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.118, 0.15),
      new THREE.Vector2(0.158, 0.21),
      new THREE.Vector2(0.168, 0.28),
      new THREE.Vector2(0.132, 0.34),
      new THREE.Vector2(0.04, 0.36),
      new THREE.Vector2(0.0, 0.36)
    ], 14), jacketMat);
    toqueCrown.position.set(0, 0, -0.006);
    toqueCrown.castShadow = true;
    head.add(toqueBand, toqueStripe, toqueCrown);

    // Articulated arms (rolled-up white chef sleeves + muscular forearms + hands)
    const buildArm = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.225, 0.44, 0.0);
      const sleeve = new THREE.Mesh(upperArmGeo, jacketMat);
      sleeve.castShadow = true;
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.012, 6, 12), jacketMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.set(0, -0.20, 0);
      const forearm = new THREE.Group();
      forearm.position.set(0, -0.21, 0);
      const skinArm = new THREE.Mesh(forearmGeo, skinMat);
      skinArm.castShadow = true;
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.068, 0.036), skinMat);
      hand.position.set(0, -0.24, 0.01);
      forearm.add(skinArm, hand);
      shoulder.add(sleeve, cuff, forearm);
      if (side === -1) {
        // Small thermometer / pen pocket on left upper sleeve
        const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.09, 6), apronMat);
        pen.position.set(-0.048, -0.09, 0.018);
        shoulder.add(pen);
      }
      return { shoulder, forearm, hand };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    this.cookLeftArm = leftArm.shoulder;
    this.cookRightArm = rightArm.shoulder;
    this.cookRightForearm = rightArm.forearm;
    torso.add(leftArm.shoulder, rightArm.shoulder);

    // Stainless steel burger spatula + sizzling smash patty in right hand!
    const spatula = new THREE.Group();
    spatula.position.set(0, -0.245, 0.028);
    spatula.rotation.x = Math.PI / 2;
    const spHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.14, 8), woodMat);
    spHandle.position.set(0, 0.04, 0);
    const spShaft = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.14, 0.006), steelMat);
    spShaft.position.set(0, 0.16, 0);
    const spBlade = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.115, 0.006), steelMat);
    spBlade.position.set(0, 0.25, 0.008);
    spBlade.rotation.x = 0.22;
    const patty = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.022, 10), pattyMat);
    patty.position.set(0, 0.024, 0.008);
    patty.rotation.x = Math.PI / 2;
    spBlade.add(patty);
    spatula.add(spHandle, spShaft, spBlade);
    rightArm.forearm.add(spatula);
    this.cookSpatula = spatula;
    this.cookPatty = patty;

    this.cookGroup = cook;
    this.detailGroup.add(cook);

    // Replace procedural cook with the optimized chef GLB (with pleated toque hat!) in browser
    this.tryAttachChefGLB(cook);
  }

  private tryAttachChefGLB(cookGroup: THREE.Group): void {
    if (typeof window === 'undefined' || !window.location || !window.location.origin) return;
    const loader = new GLTFLoader();
    loader.load(
      '/models/claimant.glb',
      (gltf) => {
        if (!gltf?.scene) return;
        const chef = SkeletonUtils.clone(gltf.scene);
        chef.rotation.y = 0; // GLB faces +Z; cookGroup is rotated -PI/2 to face West counter
        chef.traverse((obj: any) => {
          if (!obj.isMesh) return;
          const oName = String(obj.name || '').toLowerCase();
          const isTinyFeature =
            oName.includes('eye') || oName.includes('lash') || oName.includes('teeth') || oName.includes('tongue') || oName.includes('mouth');
          obj.castShadow = !isTinyFeature;
          obj.receiveShadow = !isTinyFeature;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const clonedMats = mats.map((src: any) => {
            if (!src) return src;
            const m = src.clone();
            const mName = String(m.name || '').toLowerCase();
            m.metalness = Math.min(m.metalness ?? 0.0, 0.15);
            m.roughness = Math.max(m.roughness ?? 0.68, 0.44);
            if (m.map) m.color.setHex(0xffffff);
            if (mName.includes('hair') || mName.includes('eyelash') || oName.includes('hair') || oName.includes('eyelash')) {
              m.side = THREE.DoubleSide;
              if (m.alphaMap || m.transparent || m.map) {
                m.alphaTest = (mName.includes('eyelash') || oName.includes('eyelash')) ? 0.55 : 0.35;
                m.transparent = false;
                m.depthWrite = true;
              }
            }
            return m;
          });
          obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
        });

        // Hide procedural body children cleanly, then attach realistic chef GLB
        for (const ch of cookGroup.children) {
          ch.visible = false;
        }
        this.cookTorso = null;
        this.cookHead = null;
        this.cookRightArm = null;
        this.cookRightForearm = null;
        this.cookLeftArm = null;
        this.cookSpatula = null;
        this.cookPatty = null;
        cookGroup.add(chef);

        if (gltf.animations && gltf.animations.length > 0) {
          this.cookGlbMixer = new THREE.AnimationMixer(chef);
          const anims: THREE.AnimationClip[] = gltf.animations;
          const idleClip =
            anims.find((c) => c.name.toLowerCase() === 'idle') ||
            anims.find((c) => {
              const n = c.name.toLowerCase();
              return n.includes('idle') && !n.includes('sit') && !n.includes('pistol');
            }) ||
            anims[0];
          const act = this.cookGlbMixer.clipAction(idleClip);
          act.enabled = true;
          act.setEffectiveWeight(1);
          act.play();
        }
      },
      undefined,
      () => {
        // Keep procedural cook fallback if GLB fails to load
      }
    );
  }

  private buildCafe(): void {
    // --- Procedural PBR Materials ---
    const cobbleMat = Textures.buildPBRMaterial(
      { color: 0xd9cfc4, roughness: 0.86, metalness: 0.02 },
      Textures.createCobbleTexture(5, 8),
      { normalStrength: 2.3, minRough: 0.70, maxRough: 0.96 }
    );
    const limestoneMat = Textures.buildPBRMaterial(
      { color: 0xe6dfd2, roughness: 0.78, metalness: 0.02 },
      Textures.createGraniteRockTexture(4, 2),
      { normalStrength: 1.6, minRough: 0.64, maxRough: 0.90 }
    );
    const deckWoodMat = Textures.buildPBRMaterial(
      { color: 0xb98552, roughness: 0.80, metalness: 0.02 },
      Textures.createWoodPlankTexture('#8D5A30', 4, 3),
      { normalStrength: 2.0, minRough: 0.64, maxRough: 0.92 }
    );
    const butcherBlockMat = Textures.buildPBRMaterial(
      { color: 0xd4a373, roughness: 0.66, metalness: 0.02 },
      Textures.createWoodPlankTexture('#B67C46', 2, 1),
      { normalStrength: 1.4, minRough: 0.48, maxRough: 0.78 }
    );
    const brickMat = Textures.buildPBRMaterial(
      { color: 0xffffff, roughness: 0.86, metalness: 0.02 },
      Textures.createBrickTexture('#9F3A2A', '#E2DBD0', 3, 2),
      { normalStrength: 2.3, minRough: 0.70, maxRough: 0.96 }
    );
    const claddingMat = Textures.buildPBRMaterial(
      { color: 0xdbe4ee, roughness: 0.56, metalness: 0.34 },
      Textures.createModernCladdingTexture(3, 2),
      { normalStrength: 1.4, minRough: 0.34, maxRough: 0.72 }
    );
    const roofMat = Textures.buildPBRMaterial(
      { color: 0xffffff, roughness: 0.58, metalness: 0.35 },
      Textures.createRoofShingleTexture('#1E293B', 4, 3),
      { normalStrength: 2.0, minRough: 0.42, maxRough: 0.82 }
    );
    const awningMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createAwningStripeTexture('#DC2626', '#FFFBEB', 5, 1) ?? undefined,
      roughness: 0.58,
      side: THREE.DoubleSide
    });
    const awningAltMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createAwningStripeTexture('#0F766E', '#FEF3C7', 4, 1) ?? undefined,
      roughness: 0.58,
      side: THREE.DoubleSide
    });
    const steelMat = Textures.buildPBRMaterial(
      { color: 0xcbd5e1, roughness: 0.34, metalness: 0.84 },
      Textures.createBrushedMetalTexture(2, 2),
      { normalStrength: 1.0, minRough: 0.22, maxRough: 0.48 }
    );
    const darkIronMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.76 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.28, metalness: 0.88 });
    const creamWallMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.80 });
    const warmBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xfbbf24,
      emissiveIntensity: 1.85,
      roughness: 0.18
    });
    const ovenGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffa94d,
      emissive: 0xf97316,
      emissiveIntensity: 2.2,
      roughness: 0.25
    });
    const shrubMat = Textures.buildPBRMaterial(
      { color: 0x2f855a, roughness: 0.86 },
      Textures.createFoliageTexture(2, 2),
      { normalStrength: 1.7, minRough: 0.68, maxRough: 0.94 }
    );

    const floorY = 0.10;
    const deckY = 0.16;

    // =========================================================================
    // 1. FLUSH PATIO PAVING, CURBS & RAISED CEDAR DINING DECK
    // =========================================================================
    const lotW = this.bounds.lotMaxX - this.bounds.lotMinX; // 6.6 m
    const lotD = this.bounds.lotMaxZ - this.bounds.lotMinZ; // 11.5 m
    const lotCX = (this.bounds.lotMinX + this.bounds.lotMaxX) * 0.5;
    const lotCZ = (this.bounds.lotMinZ + this.bounds.lotMaxZ) * 0.5;

    const patioSlab = new THREE.Mesh(new THREE.BoxGeometry(lotW, 0.22, lotD), cobbleMat);
    patioSlab.position.set(lotCX, -0.01, lotCZ); // top exact y = 0.10 m
    patioSlab.receiveShadow = true;
    this.group.add(patioSlab);

    // Subtle limestone perimeter edging along north/south/east edges (flush at y = 0.11)
    const curbN = new THREE.Mesh(new THREE.BoxGeometry(lotW + 0.08, 0.12, 0.18), limestoneMat);
    curbN.position.set(lotCX, 0.05, this.bounds.lotMaxZ);
    const curbS = curbN.clone();
    curbS.position.z = this.bounds.lotMinZ;
    const curbE = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, lotD + 0.08), limestoneMat);
    curbE.position.set(this.bounds.lotMaxX, 0.05, lotCZ);
    this.group.add(curbN, curbS, curbE);

    // Raised warm cedar dining terrace on the Main Street half (z in [-15.9, -12.3])
    const timberDeck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.08, 3.6), deckWoodMat);
    timberDeck.position.set(-21.9, 0.12, -14.1); // top exact y = 0.16 m
    timberDeck.receiveShadow = true;
    this.group.add(timberDeck);

    // Slatted wood privacy fence along the East boundary (separates from Hawthorne House garage)
    for (let z = -22.2; z <= -12.4; z += 1.96) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.55, 0.11), darkIronMat);
      post.position.set(-18.72, floorY + 0.775, z);
      post.castShadow = true;
      this.group.add(post);
    }
    for (const py of [0.42, 0.74, 1.06, 1.38]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 9.9), deckWoodMat);
      slat.position.set(-18.72, floorY + py, -17.3);
      slat.castShadow = true;
      this.group.add(slat);
    }

    // =========================================================================
    // 2. HERO FOOD KIOSK / CAFE PAVILION (x in [-22.7, -19.0], z in [-22.0, -16.1])
    // =========================================================================
    const kx = -20.85;
    const kz = -19.05;
    const kw = 3.70;
    const kd = 5.90;
    const kh = 3.05;

    // Concrete foundation pad under pavilion (y: 0.10 .. 0.18)
    const kPad = new THREE.Mesh(new THREE.BoxGeometry(kw + 0.16, 0.08, kd + 0.16), limestoneMat);
    kPad.position.set(kx, floorY + 0.04, kz);
    kPad.receiveShadow = true;
    this.group.add(kPad);

    const kFloorY = floorY + 0.08; // 0.18 m

    // Solid East back wall (brick lower + cream upper inside + dark cladding outside)
    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, kh, kd), brickMat);
    eastWall.position.set(kx + kw * 0.5 - 0.12, kFloorY + kh * 0.5, kz);
    eastWall.castShadow = true;
    eastWall.receiveShadow = true;
    this.group.add(eastWall);

    // Solid South wall (Harbor Pkwy side) with menu display & service door
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(kw, kh, 0.24), brickMat);
    southWall.position.set(kx, kFloorY + kh * 0.5, kz - kd * 0.5 + 0.12);
    southWall.castShadow = true;
    southWall.receiveShadow = true;
    this.group.add(southWall);

    // Lower wainscot half-walls enclosing the West (-X) and North (+Z, Main Street) order counters!
    const counterH = 1.02;
    const westHalf = new THREE.Mesh(new THREE.BoxGeometry(0.24, counterH, kd - 0.2), brickMat);
    westHalf.position.set(kx - kw * 0.5 + 0.12, kFloorY + counterH * 0.5, kz);
    westHalf.castShadow = true;
    westHalf.receiveShadow = true;
    this.group.add(westHalf);

    const northHalf = new THREE.Mesh(new THREE.BoxGeometry(kw - 0.2, counterH, 0.24), brickMat);
    northHalf.position.set(kx, kFloorY + counterH * 0.5, kz + kd * 0.5 - 0.12);
    northHalf.castShadow = true;
    northHalf.receiveShadow = true;
    this.group.add(northHalf);

    // Stainless kickplates along both customer-facing lower walls
    const westKick = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, kd - 0.16), steelMat);
    westKick.position.set(kx - kw * 0.5 - 0.01, kFloorY + 0.09, kz);
    const northKick = new THREE.Mesh(new THREE.BoxGeometry(kw - 0.16, 0.18, 0.04), steelMat);
    northKick.position.set(kx, kFloorY + 0.09, kz + kd * 0.5 + 0.01);
    this.group.add(westKick, northKick);

    // Wide butcher-block wood serving counters (with overhang for bar stools + seamless NW corner fill!)
    const westCounter = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, kd + 0.04), butcherBlockMat);
    westCounter.position.set(kx - kw * 0.5 - 0.08, kFloorY + counterH + 0.04, kz);
    westCounter.castShadow = true;
    westCounter.receiveShadow = true;
    const northCounter = new THREE.Mesh(new THREE.BoxGeometry(kw + 0.12, 0.08, 0.72), butcherBlockMat);
    northCounter.position.set(kx, kFloorY + counterH + 0.04, kz + kd * 0.5 + 0.08);
    northCounter.castShadow = true;
    northCounter.receiveShadow = true;
    const cornerCounter = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.46), butcherBlockMat);
    cornerCounter.position.set(kx - kw * 0.5 - 0.23, kFloorY + counterH + 0.04, kz + kd * 0.5 + 0.21);
    cornerCounter.castShadow = true;
    cornerCounter.receiveShadow = true;
    // Under-counter apron skirt sealing the overhanging lip cleanly into the wainscot walls
    const westApron = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, kd - 0.06), darkIronMat);
    westApron.position.set(kx - kw * 0.5 - 0.10, kFloorY + counterH - 0.05, kz);
    const northApron = new THREE.Mesh(new THREE.BoxGeometry(kw - 0.06, 0.10, 0.22), darkIronMat);
    northApron.position.set(kx, kFloorY + counterH - 0.05, kz + kd * 0.5 + 0.10);
    this.group.add(westCounter, northCounter, cornerCounter, westApron, northApron);

    // Corner steel structural columns supporting roof overhang
    for (const [cx, cz] of [
      [kx - kw * 0.5 + 0.12, kz + kd * 0.5 - 0.12],
      [kx - kw * 0.5 + 0.12, kz - kd * 0.5 + 0.12],
      [kx - kw * 0.5 + 0.12, kz - 0.25],
      [kx + kw * 0.5 - 0.12, kz + kd * 0.5 - 0.12]
    ]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.20, kh, 0.20), darkIronMat);
      col.position.set(cx, kFloorY + kh * 0.5, cz);
      col.castShadow = true;
      this.group.add(col);
    }

    // Upper dark-metal fascia band & overhanging sloped shed roof
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(kw + 0.42, 0.56, kd + 0.42), claddingMat);
    fascia.position.set(kx, kFloorY + kh + 0.22, kz);
    fascia.castShadow = true;
    this.group.add(fascia);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(kw + 0.85, 0.18, kd + 0.85), roofMat);
    roof.position.set(kx - 0.08, kFloorY + kh + 0.51, kz);
    roof.rotation.z = 0.055; // Subtle architectural shed slope draining west, seated flush on fascia
    roof.castShadow = true;
    roof.receiveShadow = true;
    this.group.add(roof);

    // Under-eave wood soffit + warm recessed ceiling bulbs inside kitchen
    const soffit = new THREE.Mesh(new THREE.BoxGeometry(kw - 0.2, 0.06, kd - 0.2), deckWoodMat);
    soffit.position.set(kx, kFloorY + kh - 0.04, kz);
    this.group.add(soffit);
    for (const lz of [-1.7, 0.0, 1.7]) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), warmBulbMat);
      bulb.position.set(kx - 0.4, kFloorY + kh - 0.14, kz + lz);
      this.group.add(bulb);
    }

    // Striped red & cream awning over the West (-X) order window
    const westAwning = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, kd - 0.15), awningMat);
    westAwning.position.set(kx - kw * 0.5 - 0.62, kFloorY + 2.48, kz);
    westAwning.rotation.z = 0.34;
    westAwning.castShadow = true;
    this.group.add(westAwning);

    // Front Main Street (+Z) striped teal & cream café awning
    const northAwning = new THREE.Mesh(new THREE.BoxGeometry(kw - 0.15, 0.06, 1.28), awningAltMat);
    northAwning.position.set(kx, kFloorY + 2.48, kz + kd * 0.5 + 0.54);
    northAwning.rotation.x = 0.34;
    northAwning.castShadow = true;
    this.group.add(northAwning);

    // =========================================================================
    // 3. VIBRANT ROOFTOP MARQUEE SIGN & ILLUSTRATED CHALK MENU BOARD
    // =========================================================================
    const marqueeTex = Textures.createCafeMarqueeTexture();
    const marqueeMat = new THREE.MeshStandardMaterial({
      map: marqueeTex ?? undefined,
      emissive: new THREE.Color(0x2a1410),
      emissiveIntensity: 0.42,
      roughness: 0.34
    });

    // Double-sided bold rooftop marquee facing West End Ave & East
    const signFrameW = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.18, 4.4), darkIronMat);
    signFrameW.position.set(kx - kw * 0.5 + 0.18, kFloorY + kh + 1.15, kz);
    signFrameW.castShadow = true;
    this.group.add(signFrameW);
    for (const side of [-1, 1]) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.06), marqueeMat);
      face.position.set(kx - kw * 0.5 + 0.18 + side * 0.13, kFloorY + kh + 1.15, kz);
      face.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.group.add(face);
    }

    // Front Main Street marquee facing drivers/players arriving at the front!
    const signFront = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.92, 0.20), darkIronMat);
    signFront.position.set(kx, kFloorY + kh + 1.08, kz + kd * 0.5 - 0.12);
    this.group.add(signFront);
    const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(3.26, 0.80), marqueeMat);
    frontFace.position.set(kx, kFloorY + kh + 1.08, kz + kd * 0.5 - 0.01);
    this.group.add(frontFace);

    // Detailed menu chalkboard mounted inside the kitchen on the East wall (clearly visible through window!)
    const menuTex = Textures.createCafeMenuBoardTexture();
    const menuMat = new THREE.MeshStandardMaterial({
      map: menuTex ?? undefined,
      emissive: new THREE.Color(0x1f2937),
      emissiveIntensity: 0.35,
      roughness: 0.45
    });
    const menuBack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.48, 2.08), darkIronMat);
    menuBack.position.set(kx + kw * 0.5 - 0.28, kFloorY + 2.02, kz + 0.3);
    const menuFace = new THREE.Mesh(new THREE.PlaneGeometry(1.94, 1.34), menuMat);
    menuFace.position.set(kx + kw * 0.5 - 0.33, kFloorY + 2.02, kz + 0.3);
    menuFace.rotation.y = -Math.PI / 2;
    this.group.add(menuBack, menuFace);

    // Exterior menu board on South wall facing Harbor Pkwy (shifted East so vending machine never blocks it!)
    const southMenu = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.3), menuMat);
    southMenu.position.set(kx + 0.45, kFloorY + 2.02, kz - kd * 0.5 - 0.02);
    southMenu.rotation.y = Math.PI;
    this.group.add(southMenu);

    // =========================================================================
    // 4. VISIBLE KITCHEN INTERIOR: PIZZA OVEN, GRILL, HOOD, FRIDGE & REGISTER
    // =========================================================================
    const backCounter = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.92, kd - 0.6), steelMat);
    backCounter.position.set(kx + kw * 0.5 - 0.72, kFloorY + 0.46, kz);
    this.detailGroup.add(backCounter);

    // Glowing Brick Wood-Fire Pizza Oven Dome (back-south corner!)
    const ovenBase = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.96, 1.18), brickMat);
    ovenBase.position.set(kx + kw * 0.5 - 0.80, kFloorY + 0.48, kz - 1.95);
    const ovenDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
      brickMat
    );
    ovenDome.position.set(kx + kw * 0.5 - 0.80, kFloorY + 0.96, kz - 1.95);
    const ovenMouth = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.46), ovenGlowMat);
    ovenMouth.position.set(kx + kw * 0.5 - 1.32, kFloorY + 1.12, kz - 1.95);
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.85, 10), darkIronMat);
    chimney.position.set(kx + kw * 0.5 - 0.78, kFloorY + 2.38, kz - 1.95);
    this.detailGroup.add(ovenBase, ovenDome, ovenMouth, chimney);

    // Flat-top Burger Grill & Stainless Vent Hood
    const grill = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.20, 1.35), darkIronMat);
    grill.position.set(kx + kw * 0.5 - 0.74, kFloorY + 1.02, kz + 0.35);
    const ventHood = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 1.65), steelMat);
    ventHood.position.set(kx + kw * 0.5 - 0.72, kFloorY + 2.66, kz + 0.35);
    this.detailGroup.add(grill, ventHood);

    // Glass-front Chilled Drinks Cooler stocked with colorful cans/bottles (back-north corner!)
    const cooler = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.88, 1.12), creamWallMat);
    cooler.position.set(kx + kw * 0.5 - 0.64, kFloorY + 0.94, kz + 2.05);
    const coolerDoor = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.56, 0.94), darkIronMat);
    coolerDoor.position.set(kx + kw * 0.5 - 1.04, kFloorY + 0.98, kz + 2.05);
    this.detailGroup.add(cooler, coolerDoor);
    const drinkColors = [0xef4444, 0x3b82f6, 0x22c55e, 0xf97316, 0xeab308, 0xec4899];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        const can = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.045, 0.16, 8),
          new THREE.MeshStandardMaterial({ color: drinkColors[(r * 4 + c) % drinkColors.length], roughness: 0.35, metalness: 0.35 })
        );
        can.position.set(
          kx + kw * 0.5 - 1.09,
          kFloorY + 0.58 + r * 0.42,
          kz + 1.72 + c * 0.22
        );
        this.detailGroup.add(can);
      }
    }

    // Modern POS Cash Register + Stacked Pizza Boxes on front counter
    const regBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.38), darkIronMat);
    regBase.position.set(kx - kw * 0.5 + 0.06, kFloorY + counterH + 0.15, kz + 1.65);
    const regScreen = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.26), darkIronMat);
    regScreen.position.set(kx - kw * 0.5 + 0.04, kFloorY + counterH + 0.32, kz + 1.65);
    regScreen.rotation.z = -0.25;
    this.detailGroup.add(regBase, regScreen);

    for (let b = 0; b < 3; b++) {
      const pBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.055, 0.42),
        new THREE.MeshStandardMaterial({ color: 0xe7d3b7, roughness: 0.88 })
      );
      pBox.position.set(kx + 0.95, kFloorY + counterH + 0.11 + b * 0.058, kz + kd * 0.5 + 0.06);
      pBox.rotation.y = (b - 1) * 0.10;
      this.detailGroup.add(pBox);
    }

    // =========================================================================
    // 5. 3D MINIATURE FOOD & DRINK DISPLAYS (Burgers, Pizza, Tacos, Iced Drinks!)
    // =========================================================================
    const addBurger = (bx: number, by: number, bz: number, scale = 1.0) => {
      const bg = new THREE.Group();
      bg.position.set(bx, by, bz);
      bg.scale.setScalar(scale);
      const bunMat = new THREE.MeshStandardMaterial({ color: 0xd99442, roughness: 0.72 });
      const pattyMat = new THREE.MeshStandardMaterial({ color: 0x4b2b1d, roughness: 0.85 });
      const cheeseMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
      const lettuceMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.75 });
      const tomMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.55 });
      const trayMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.78 });

      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.22), trayMat);
      tray.position.y = 0.01;
      const botBun = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.08, 0.035, 10), bunMat);
      botBun.position.y = 0.038;
      const patty = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.032, 10), pattyMat);
      patty.position.y = 0.07;
      const cheese = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.012, 0.15), cheeseMat);
      cheese.position.y = 0.092;
      cheese.rotation.y = 0.35;
      const lettuce = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.090, 0.016, 10), lettuceMat);
      lettuce.position.y = 0.105;
      const tomato = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.015, 10), tomMat);
      tomato.position.y = 0.118;
      const topBun = new THREE.Mesh(new THREE.SphereGeometry(0.086, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), bunMat);
      topBun.position.y = 0.122;
      bg.add(tray, botBun, patty, cheese, lettuce, tomato, topBun);
      this.detailGroup.add(bg);
    };

    const addPizza = (px: number, py: number, pz: number, scale = 1.0) => {
      const pg = new THREE.Group();
      pg.position.set(px, py, pz);
      pg.scale.setScalar(scale);
      const peelMat = new THREE.MeshStandardMaterial({ color: 0xa47148, roughness: 0.78 });
      const crustMat = new THREE.MeshStandardMaterial({ color: 0xd99b4e, roughness: 0.80 });
      const cheeseMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.52 });
      const pepMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.62 });

      const board = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 14), peelMat);
      board.position.y = 0.01;
      const crust = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.20, 0.032, 14), crustMat);
      crust.position.y = 0.032;
      const cheese = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.014, 14), cheeseMat);
      cheese.position.y = 0.050;
      pg.add(board, crust, cheese);
      for (const [ox, oz] of [[0, 0], [0.09, 0.05], [-0.08, 0.06], [0.06, -0.09], [-0.09, -0.06], [0, 0.11]]) {
        const pep = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 8), pepMat);
        pep.position.set(ox, 0.060, oz);
        pg.add(pep);
      }
      this.detailGroup.add(pg);
    };

    const addTacoRack = (tx: number, ty: number, tz: number, rotY = 0) => {
      const tg = new THREE.Group();
      tg.position.set(tx, ty, tz);
      tg.rotation.y = rotY;
      const shellMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.78 });
      const meatMat = new THREE.MeshStandardMaterial({ color: 0x6b3f24, roughness: 0.85 });
      const salsaMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.7 });
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.16), steelMat);
      stand.position.y = 0.012;
      tg.add(stand);
      for (const ox of [-0.09, 0, 0.09]) {
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.032, 10, 1, false, 0, Math.PI), shellMat);
        shell.rotation.z = Math.PI / 2;
        shell.rotation.y = Math.PI / 2;
        shell.position.set(ox, 0.06, 0);
        const meat = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.038, 0.10), meatMat);
        meat.position.set(ox, 0.068, 0);
        const veg = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.022, 0.095), salsaMat);
        veg.position.set(ox, 0.092, 0);
        tg.add(shell, meat, veg);
      }
      this.detailGroup.add(tg);
    };

    const addDrink = (dx: number, dy: number, dz: number, color: number) => {
      const dg = new THREE.Group();
      dg.position.set(dx, dy, dz);
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.050, 0.038, 0.155, 10),
        new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.1 })
      );
      cup.position.y = 0.078;
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.053, 0.018, 10), creamWallMat);
      lid.position.y = 0.162;
      const straw = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 0.12, 6),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
      );
      straw.position.set(0.015, 0.21, 0);
      straw.rotation.z = -0.18;
      dg.add(cup, lid, straw);
      this.detailGroup.add(dg);
    };

    // Showcase freshly plated Burgers, Pizza, Tacos & Drinks along the West & North counters!
    const cTopY = kFloorY + counterH + 0.08;
    addBurger(kx - kw * 0.5 - 0.10, cTopY, kz + 0.45, 1.15);
    addPizza(kx - kw * 0.5 - 0.08, cTopY, kz - 0.65, 1.0);
    addTacoRack(kx - kw * 0.5 - 0.10, cTopY, kz - 1.55, Math.PI / 2);
    addDrink(kx - kw * 0.5 - 0.22, cTopY, kz + 0.85, 0x38bdf8);
    addDrink(kx - kw * 0.5 + 0.02, cTopY, kz + 0.92, 0xf97316);
    addBurger(kx - 0.65, cTopY, kz + kd * 0.5 + 0.08, 1.05);
    addDrink(kx - 0.25, cTopY, kz + kd * 0.5 + 0.16, 0xef4444);

    // =========================================================================
    // 6. WEST COUNTER BAR STOOLS (3 chrome + wood stools along West End Ave side)
    // =========================================================================
    for (const sz of [-1.8, -0.3, 1.2]) {
      const sx = kx - kw * 0.5 - 0.82;
      const szW = kz + sz;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.66, 8), steelMat);
      pole.position.set(sx, floorY + 0.33, szW);
      const footBase = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 0.04, 12), darkIronMat);
      footBase.position.set(sx, floorY + 0.02, szW);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.014, 6, 12), steelMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(sx, floorY + 0.24, szW);
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.19, 0.06, 12), butcherBlockMat);
      seat.position.set(sx, floorY + 0.68, szW);
      seat.castShadow = true;
      this.detailGroup.add(pole, footBase, ring, seat);
    }

    // =========================================================================
    // 7. COZY FRONT PATIO TABLES, CHAIRS, UMBRELLAS, STRING LIGHTS & A-FRAME
    // =========================================================================
    const addPatioTable = (tx: number, tz: number, umbrellaMat: THREE.Material, variant: 'burger' | 'pizza') => {
      const tg = new THREE.Group();
      tg.position.set(tx, deckY, tz);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.30, 0.06, 12), darkIronMat);
      base.position.y = 0.03;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.72, 8), darkIronMat);
      leg.position.y = 0.38;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.055, 16), butcherBlockMat);
      top.position.y = 0.76;
      top.castShadow = true;
      top.receiveShadow = true;
      tg.add(base, leg, top);

      // Market umbrella rising from center
      const uPole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 2.25, 8), butcherBlockMat);
      uPole.position.y = 1.88;
      const uCanopy = new THREE.Mesh(new THREE.ConeGeometry(1.18, 0.42, 8), umbrellaMat);
      uCanopy.position.y = 2.86;
      uCanopy.castShadow = true;
      tg.add(uPole, uCanopy);

      // Two opposing café chairs
      for (const side of [-1, 1]) {
        const cg = new THREE.Group();
        cg.position.set(side * 0.78, 0, 0);
        cg.rotation.y = side > 0 ? Math.PI : 0;
        const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.42), butcherBlockMat);
        cSeat.position.y = 0.45;
        const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.42), butcherBlockMat);
        cBack.position.set(-0.18, 0.68, 0);
        for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
          const cLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 6), darkIronMat);
          cLeg.position.set(lx, 0.22, lz);
          cg.add(cLeg);
        }
        cg.add(cSeat, cBack);
        tg.add(cg);
      }

      this.group.add(tg);

      // Plated food & iced drinks on tabletop!
      const tblTopY = deckY + 0.79;
      if (variant === 'burger') {
        addBurger(tx - 0.18, tblTopY, tz - 0.10, 1.0);
        addTacoRack(tx + 0.16, tblTopY, tz + 0.14, 0.35);
        addDrink(tx + 0.24, tblTopY, tz - 0.20, 0x38bdf8);
        addDrink(tx - 0.26, tblTopY, tz + 0.22, 0xef4444);
      } else {
        addPizza(tx, tblTopY, tz, 1.0);
        addDrink(tx - 0.34, tblTopY, tz + 0.18, 0xf97316);
        addDrink(tx + 0.34, tblTopY, tz - 0.16, 0x22c55e);
      }
    };

    addPatioTable(-23.15, -14.1, awningMat, 'burger');
    addPatioTable(-20.45, -14.1, awningAltMat, 'pizza');

    // Overhead warm bistro string lights running from cafe front roof to twin corner timber posts!
    for (const px of [-24.55, -19.25]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.85, 8), darkIronMat);
      post.position.set(px, deckY + 1.42, -12.45);
      post.castShadow = true;
      this.group.add(post);
    }
    const stringStarts: Array<[THREE.Vector3, THREE.Vector3]> = [
      [new THREE.Vector3(-22.6, kFloorY + kh + 0.1, kz + kd * 0.5), new THREE.Vector3(-24.55, deckY + 2.82, -12.45)],
      [new THREE.Vector3(-19.1, kFloorY + kh + 0.1, kz + kd * 0.5), new THREE.Vector3(-19.25, deckY + 2.82, -12.45)],
      [new THREE.Vector3(-24.55, deckY + 2.82, -12.45), new THREE.Vector3(-19.25, deckY + 2.82, -12.45)]
    ];
    for (const [a, b] of stringStarts) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const p = new THREE.Vector3().lerpVectors(a, b, t);
        p.y -= Math.sin(t * Math.PI) * 0.24; // gentle catenary sag!
        pts.push(p);
        if (i > 0 && i < 8) {
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.052, 7, 6), warmBulbMat);
          bulb.position.set(p.x, p.y - 0.06, p.z);
          this.detailGroup.add(bulb);
        }
      }
      const wire = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.012, 4, false),
        darkIronMat
      );
      this.detailGroup.add(wire);
    }

    // Sidewalk A-Frame chalkboard sign near front entry (per-side pivoted panels seal front/back faces cleanly)
    const aTex = Textures.createCafeAFrameTexture();
    const aMat = new THREE.MeshStandardMaterial({ map: aTex ?? undefined, roughness: 0.55 });
    const aGroup = new THREE.Group();
    aGroup.position.set(-24.15, floorY, -11.95);
    aGroup.rotation.y = 0.28;
    for (const side of [-1, 1]) {
      const leaf = new THREE.Group();
      leaf.position.set(0, 0.42, side * 0.14);
      leaf.rotation.x = side * -0.18;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.86, 0.045), darkIronMat);
      panel.castShadow = true;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.78), aMat);
      face.position.set(0, 0, side * 0.025);
      if (side < 0) face.rotation.y = Math.PI;
      leaf.add(panel, face);
      aGroup.add(leaf);
    }
    this.detailGroup.add(aGroup);

    // Corner stone planter boxes with lush shrubs & tiny flower pops
    const flowerColors = [0xf43f5e, 0xfbbf24, 0x38bdf8, 0xfb923c];
    for (const [px, pz] of [[-24.4, -22.25], [-19.4, -22.25], [-24.4, -12.65]]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.46, 0.82), limestoneMat);
      box.position.set(px, floorY + 0.23, pz);
      box.castShadow = true;
      box.receiveShadow = true;
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 1), shrubMat);
      bush.position.set(px, floorY + 0.64, pz);
      bush.scale.set(1.05, 0.78, 1.05);
      this.group.add(box, bush);
      for (let f = 0; f < 3; f++) {
        const fl = new THREE.Mesh(
          new THREE.SphereGeometry(0.055, 6, 5),
          new THREE.MeshStandardMaterial({ color: flowerColors[f % flowerColors.length], roughness: 0.6 })
        );
        fl.position.set(px + (f - 1) * 0.18, floorY + 0.84, pz + ((f % 2) * 0.16 - 0.08));
        this.detailGroup.add(fl);
      }
    }

    // Stainless trash/recycling bin near Main Street patio corner
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.18, 0.76, 12), steelMat);
    bin.position.set(-19.25, floorY + 0.38, -11.95);
    const binLid = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.08, 12), darkIronMat);
    binLid.position.set(-19.25, floorY + 0.78, -11.95);
    this.detailGroup.add(bin, binLid);

    // Detailed retro-modern interactive soda vending machine (South wall, clears menu board!)
    const vx = this.vendPos.x;
    const vz = this.vendPos.z;
    const vendBodyMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.34, metalness: 0.36 });
    const vend = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.72, 0.58), vendBodyMat);
    vend.position.set(vx, floorY + 0.90, vz);
    vend.castShadow = true;
    vend.receiveShadow = true;
    // 4 rubber leveling feet seated flush on cobblestones
    for (const [fx, fz] of [[-0.34, -0.22], [0.34, -0.22], [-0.34, 0.22], [0.34, 0.22]]) {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.05, 8), darkIronMat);
      foot.position.set(vx + fx, floorY + 0.025, vz + fz);
      this.detailGroup.add(foot);
    }
    // Side stainless corner trim rails & louver vents
    for (const side of [-1, 1]) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.72, 0.04), steelMat);
      trim.position.set(vx + side * 0.415, floorY + 0.90, vz - 0.29);
      this.detailGroup.add(trim);
    }
    // Illuminated "COLD DRINKS • $2" header marquee
    const vendHeaderTex = Textures.createVendingHeaderTexture();
    const vendHeaderBack = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.24, 0.04), darkIronMat);
    vendHeaderBack.position.set(vx, floorY + 1.60, vz - 0.295);
    const vendHeaderFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.20),
      new THREE.MeshStandardMaterial({
        map: vendHeaderTex ?? undefined,
        emissive: new THREE.Color(0x7f1d1d),
        emissiveIntensity: 0.45,
        roughness: 0.25
      })
    );
    vendHeaderFace.position.set(vx, floorY + 1.60, vz - 0.318);
    vendHeaderFace.rotation.y = Math.PI;

    // Recessed chilled display bay (left side)
    const vendFrame = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.96, 0.05), darkIronMat);
    vendFrame.position.set(vx - 0.09, floorY + 0.98, vz - 0.29);
    const vendBack = new THREE.Mesh(
      new THREE.BoxGeometry(0.50, 0.90, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x1e3a5f, emissiveIntensity: 0.72, roughness: 0.38 })
    );
    vendBack.position.set(vx - 0.09, floorY + 0.98, vz - 0.305);
    const vendGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.50, 0.90),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.16, roughness: 0.08, metalness: 0.25, depthWrite: false })
    );
    vendGlass.position.set(vx - 0.09, floorY + 0.98, vz - 0.338);
    vendGlass.rotation.y = Math.PI;

    // Right-side coin / keypad / status LED control panel
    const ctrlPanel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.92, 0.05), darkIronMat);
    ctrlPanel.position.set(vx + 0.28, floorY + 0.98, vz - 0.29);
    const statusLedMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 1.4,
      roughness: 0.2
    });
    const statusLed = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.032, 0.02), statusLedMat);
    statusLed.position.set(vx + 0.28, floorY + 1.32, vz - 0.318);
    this.vendStatusLedMat = statusLedMat;
    const billSlot = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.045, 0.025), steelMat);
    billSlot.position.set(vx + 0.28, floorY + 1.18, vz - 0.318);
    const coinSlot = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.025), brassMat);
    coinSlot.position.set(vx + 0.28, floorY + 1.07, vz - 0.318);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 2; c++) {
        const keyBtn = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.02), steelMat);
        keyBtn.position.set(vx + 0.255 + c * 0.05, floorY + 0.94 - r * 0.058, vz - 0.318);
        this.detailGroup.add(keyBtn);
      }
    }

    // Bottom recessed dispense chute + hinged PUSH flap
    const chuteRecess = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.26, 0.14), new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.9 }));
    chuteRecess.position.set(vx - 0.09, floorY + 0.28, vz - 0.26);
    const chuteLip = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.03, 0.10), steelMat);
    chuteLip.position.set(vx - 0.09, floorY + 0.16, vz - 0.32);
    const flapPivot = new THREE.Group();
    flapPivot.position.set(vx - 0.09, floorY + 0.39, vz - 0.32);
    const flapMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.50, 0.21, 0.022),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.52, roughness: 0.18, metalness: 0.45 })
    );
    flapMesh.position.set(0, -0.105, 0);
    const flapHandle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.024, 0.03), darkIronMat);
    flapHandle.position.set(0, -0.15, -0.012);
    flapPivot.add(flapMesh, flapHandle);
    this.vendFlapPivot = flapPivot;

    // Animated dropped soda can (tumbles out of dispense chute when [E] is pressed)
    const dropCan = new THREE.Group();
    dropCan.visible = false;
    const dropBodyMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.24, metalness: 0.52 });
    const dropBody = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.125, 12), dropBodyMat);
    const dropTop = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.035, 0.016, 12), steelMat);
    dropTop.position.y = 0.068;
    const dropBot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.030, 0.014, 12), steelMat);
    dropBot.position.y = -0.068;
    dropCan.add(dropBody, dropTop, dropBot);
    dropCan.position.set(vx - 0.09, floorY + 0.65, vz - 0.30);
    this.vendDropCan = dropCan;
    this.vendDropCanBodyMat = dropBodyMat;

    this.detailGroup.add(
      vend, vendHeaderBack, vendHeaderFace, vendFrame, vendBack, vendGlass,
      ctrlPanel, statusLed, billSlot, coinSlot,
      chuteRecess, chuteLip, flapPivot, dropCan
    );

    const vendColors = [0xef4444, 0x38bdf8, 0x4ade80, 0xfbbf24, 0xf97316, 0xec4899];
    for (let r = 0; r < 3; r++) {
      const shelfY = floorY + 0.72 + r * 0.28;
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.02, 0.05), steelMat);
      shelf.position.set(vx - 0.09, shelfY - 0.072, vz - 0.315);
      this.detailGroup.add(shelf);
      for (let c = 0; c < 4; c++) {
        const canX = vx - 0.25 + c * 0.108;
        const can = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.032, 0.12, 10),
          new THREE.MeshStandardMaterial({ color: vendColors[(r * 4 + c) % vendColors.length], roughness: 0.26, metalness: 0.45 })
        );
        can.position.set(canX, shelfY, vz - 0.315);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.032, 0.012, 10), steelMat);
        rim.position.set(canX, shelfY + 0.064, vz - 0.315);
        this.detailGroup.add(can, rim);
      }
    }

    // =========================================================================
    // 8. COMPLETE GROUND-ANCHORED COLLIDERS (zero walk-through, zero edge gaps!)
    //    All props use minY = 0.0 so players approaching from sidewalk/patio never slip under.
    // =========================================================================
    // Main solid kiosk pavilion (walls, roof & service window)
    this.addSolidProp(
      this.bounds.kioskMinX - 0.04,
      this.bounds.kioskMaxX + 0.04,
      this.bounds.kioskMinZ - 0.04,
      this.bounds.kioskMaxZ + 0.04,
      kFloorY + kh + 0.62,
      0.0,
      false
    );
    // Overhanging L-shaped butcher-block serving counters (seals full 0.36m west & 0.34m north lip + NW corner)
    this.addSolidProp(kx - kw * 0.5 - 0.46, kx - kw * 0.5 + 0.30, kz - kd * 0.5 - 0.02, kz + kd * 0.5 + 0.44, cTopY, 0.0, true);
    this.addSolidProp(kx - kw * 0.5 - 0.46, kx + kw * 0.5 + 0.06, kz + kd * 0.5 - 0.28, kz + kd * 0.5 + 0.44, cTopY, 0.0, true);

    // East privacy fence (meets kiosk/counter edge cleanly with no pass-through gap)
    this.addSolidProp(-18.96, -18.58, -22.35, -12.30, floorY + 1.60, 0.0, false);

    // 3 West counter chrome + wood bar stools
    for (const sz of [-1.8, -0.3, 1.2]) {
      const sx = kx - kw * 0.5 - 0.82;
      const szW = kz + sz;
      this.addSolidProp(sx - 0.22, sx + 0.22, szW - 0.22, szW + 0.22, floorY + 0.72, 0.0, true);
    }

    // 2 Patio tables, opposing chairs & umbrella center poles
    for (const [tx, tz] of [[-23.15, -14.1], [-20.45, -14.1]] as Array<[number, number]>) {
      // Tabletop (climbable!)
      this.addSolidProp(tx - 0.56, tx + 0.56, tz - 0.56, tz + 0.56, deckY + 0.79, 0.0, true);
      // Central umbrella pole rising above tabletop
      this.addSolidProp(tx - 0.06, tx + 0.06, tz - 0.06, tz + 0.06, deckY + 2.95, deckY + 0.78, false);
      // Opposing chairs (climbable seats!)
      for (const side of [-1, 1]) {
        const cx = tx + side * 0.78;
        this.addSolidProp(cx - 0.22, cx + 0.22, tz - 0.22, tz + 0.22, deckY + 0.48, 0.0, true);
      }
    }

    // Twin patio string-light corner posts
    for (const px of [-24.55, -19.25]) {
      this.addSolidProp(px - 0.10, px + 0.10, -12.55, -12.35, deckY + 2.86, 0.0, false);
    }

    // Sidewalk A-frame chalkboard sign
    this.addSolidProp(-24.48, -23.82, -12.24, -11.66, floorY + 0.86, 0.0, false);

    // 3 Corner stone planter boxes with shrubs
    for (const [px, pz] of [[-24.4, -22.25], [-19.4, -22.25], [-24.4, -12.65]] as Array<[number, number]>) {
      this.addSolidProp(px - 0.43, px + 0.43, pz - 0.43, pz + 0.43, floorY + 0.84, 0.0, true);
    }

    // Stainless trash / recycling bin
    this.addSolidProp(-19.48, -19.02, -12.18, -11.72, floorY + 0.82, 0.0, true);

    // Vintage red outdoor soda vending fridge
    this.addSolidProp(-22.60, -21.70, -22.64, -21.96, floorY + 1.78, 0.0, true);

    // =========================================================================
    // 9. INTERACTABLE CAFE SEATS (3 Bar Stools + 4 Patio Table Chairs!)
    //    Reuses the exact HouseSeat / [E] Sit / [E] Stand Up system.
    // =========================================================================
    const stoolDefs: Array<[number, string]> = [
      [-1.8, 'West Counter Stool 1'],
      [-0.3, 'West Counter Stool 2'],
      [1.2, 'West Counter Stool 3']
    ];
    stoolDefs.forEach(([sz, label], idx) => {
      const sx = kx - kw * 0.5 - 0.82;
      const szW = kz + sz;
      this.seats.push({
        id: `cafe_stool_${idx + 1}`,
        label,
        kind: 'sit',
        pos: new THREE.Vector3(sx, floorY, szW),
        exitPos: new THREE.Vector3(sx - 0.62, floorY, szW),
        yaw: Math.PI / 2, // Faces East (+X) toward counter & cook
        floorY,
        seatHeight: 0.71, // Exact top surface of wooden bar stool seat (0.68 + 0.03)
        interactRadius: 1.25
      });
    });

    const tableSeatDefs: Array<[number, number, string]> = [
      [-23.15, -14.1, 'Patio Table 1'],
      [-20.45, -14.1, 'Patio Table 2']
    ];
    tableSeatDefs.forEach(([tx, tz, tblName], tIdx) => {
      this.seats.push(
        {
          id: `cafe_table_${tIdx + 1}_west`,
          label: `${tblName} Seat`,
          kind: 'sit',
          pos: new THREE.Vector3(tx - 0.78, deckY, tz),
          exitPos: new THREE.Vector3(tx - 0.78, deckY, tz + 0.85),
          yaw: Math.PI / 2, // Faces East toward table
          floorY: deckY,
          seatHeight: 0.475, // Exact top surface of wooden patio chair seat (0.45 + 0.025)
          interactRadius: 1.18
        },
        {
          id: `cafe_table_${tIdx + 1}_east`,
          label: `${tblName} Seat`,
          kind: 'sit',
          pos: new THREE.Vector3(tx + 0.78, deckY, tz),
          exitPos: new THREE.Vector3(tx + 0.78, deckY, tz + 0.85),
          yaw: -Math.PI / 2, // Faces West toward table
          floorY: deckY,
          seatHeight: 0.475, // Exact top surface of wooden patio chair seat (0.45 + 0.025)
          interactRadius: 1.18
        }
      );
    });

    // =========================================================================
    // 10. CAFE CHEF & AMBIENT GRILL / PIZZA OVEN STEAM WISPS
    // =========================================================================
    this.buildChef(-21.25, kFloorY, -18.85, steelMat);

    const steamPositions: Array<[number, number, number, number]> = [
      [kx + kw * 0.5 - 0.74, kFloorY + 1.22, kz + 0.35, 0.36],
      [kx + kw * 0.5 - 0.74, kFloorY + 1.24, kz + 0.12, 0.32],
      [kx + kw * 0.5 - 1.30, kFloorY + 1.28, kz - 1.95, 0.28]
    ];
    steamPositions.forEach(([sx, sy, sz, speed], idx) => {
      for (let p = 0; p < 2; p++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 7, 6),
          new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.25, depthWrite: false })
        );
        puff.position.set(sx, sy, sz);
        this.detailGroup.add(puff);
        this.cookSteamPuffs.push({
          mesh: puff,
          baseX: sx,
          baseY: sy,
          baseZ: sz,
          phase: (idx * 0.31 + p * 0.5) % 1,
          speed
        });
      }
    });

    // Batch static cafe architecture & props (preserving animated cook, steam wisps & vending dispense parts)
    const steamSet = this.cookSteamPuffs.map((p) => p.mesh);
    const dynamicVend: Array<THREE.Object3D | null> = [this.vendFlapPivot, this.vendDropCan];
    batchStaticMeshes(this.detailGroup, {
      excludeObjects: [this.cookGroup, ...steamSet, ...dynamicVend],
      excludeMaterials: this.vendStatusLedMat ? [this.vendStatusLedMat] : undefined,
      namePrefix: 'BatchedCafeDetail'
    });
    batchStaticMeshes(this.group, {
      excludeObjects: [this.detailGroup],
      namePrefix: 'BatchedCafeShell'
    });
  }
}

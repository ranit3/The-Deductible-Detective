import * as THREE from 'three';
import { BoundingBox2D } from './PlayerCharacter';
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
   * Returns exact patio / deck elevation when walking onto the Corner Bite lot.
   */
  public getGroundHeight(x: number, z: number): number | null {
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

  public setDetailVisible(visible: boolean): void {
    this.detailGroup.visible = visible;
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

    // Subtle limestone perimeter edging along west/north/south edges (flush at y = 0.11)
    const curbN = new THREE.Mesh(new THREE.BoxGeometry(lotW + 0.08, 0.12, 0.18), limestoneMat);
    curbN.position.set(lotCX, 0.05, this.bounds.lotMaxZ);
    const curbS = curbN.clone();
    curbS.position.z = this.bounds.lotMinZ;
    this.group.add(curbN, curbS);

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

    // Wide butcher-block wood serving counters (with overhang for bar stools!)
    const westCounter = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, kd + 0.04), butcherBlockMat);
    westCounter.position.set(kx - kw * 0.5 - 0.08, kFloorY + counterH + 0.04, kz);
    westCounter.castShadow = true;
    westCounter.receiveShadow = true;
    const northCounter = new THREE.Mesh(new THREE.BoxGeometry(kw + 0.12, 0.08, 0.72), butcherBlockMat);
    northCounter.position.set(kx, kFloorY + counterH + 0.04, kz + kd * 0.5 + 0.08);
    northCounter.castShadow = true;
    northCounter.receiveShadow = true;
    this.group.add(westCounter, northCounter);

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

    const roof = new THREE.Mesh(new THREE.BoxGeometry(kw + 0.85, 0.16, kd + 0.85), roofMat);
    roof.position.set(kx - 0.08, kFloorY + kh + 0.58, kz);
    roof.rotation.z = 0.055; // Subtle architectural shed slope draining west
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

    // Exterior menu board on South wall facing Harbor Pkwy!
    const southMenu = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.3), menuMat);
    southMenu.position.set(kx - 0.5, kFloorY + 1.85, kz - kd * 0.5 - 0.02);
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

    // Sidewalk A-Frame chalkboard sign near front entry!
    const aTex = Textures.createCafeAFrameTexture();
    const aMat = new THREE.MeshStandardMaterial({ map: aTex ?? undefined, roughness: 0.55 });
    const aGroup = new THREE.Group();
    aGroup.position.set(-24.15, floorY, -11.95);
    aGroup.rotation.y = 0.28;
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.86, 0.04), darkIronMat);
      panel.position.set(0, 0.42, side * 0.14);
      panel.rotation.x = side * -0.18;
      panel.castShadow = true;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.50, 0.78), aMat);
      face.position.set(0, 0.42, side * 0.165);
      face.rotation.x = side * -0.18;
      if (side < 0) face.rotation.y = Math.PI;
      aGroup.add(panel, face);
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

    // Vintage red outdoor soda vending fridge tucked against South wall
    const vend = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 1.68, 0.56),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.36, metalness: 0.35 })
    );
    vend.position.set(-22.15, floorY + 0.84, -22.28);
    vend.castShadow = true;
    const vendGlow = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.05, 0.04), brassMat);
    vendGlow.position.set(-22.15, floorY + 0.98, -22.58);
    this.detailGroup.add(vend, vendGlow);

    // Register compact colliders ONLY around the solid kiosk box & patio corner posts (aisles stay walkable!)
    this.colliders.push(
      {
        minX: this.bounds.kioskMinX - 0.1,
        maxX: this.bounds.kioskMaxX + 0.1,
        minZ: this.bounds.kioskMinZ - 0.1,
        maxZ: this.bounds.kioskMaxZ + 0.1,
        minY: floorY,
        maxY: kFloorY + kh + 0.6
      },
      // East privacy fence
      { minX: -18.85, maxX: -18.58, minZ: -22.3, maxZ: -12.3, minY: floorY, maxY: floorY + 1.6 }
    );
  }
}

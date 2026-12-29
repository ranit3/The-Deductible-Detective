import * as THREE from 'three';
import { VirtualPointLight } from './LightPool';
import { BoundingBox2D } from './PlayerCharacter';
import { batchSceneAddedMeshes, batchStaticMeshes } from './StaticBatcher';
import { Textures } from './Textures';

/**
 * LAYER 2: MODERN GLASS & STEEL AUTO GARAGE ("APEX AUTO GARAGE")
 *
 * Located on PLOT 03 directly across Main Street from the Case 1 Bakery:
 * - Footprint: x in [-3.0, +8.6], z in [-22.4, -12.0], facing North toward Main Street (z = -6.5)
 * - Floor-to-ceiling tinted architectural glass curtain walls with dark anodized mullions
 * - 5.0m wide drive-in service bay (x in [-2.6, +2.4]) with rolled-up glazed sectional door
 * - Cantilevered modern steel canopy, backlit signboard, glazed roof skylight atrium & solar array
 * - Detailed interior workshop: 2-post hydraulic car lift, rolling tool chest, tire rack, workbench & lounge
 * - Dynamic cutaway support for unobstructed TPP interior inspection
 */
export class ModernCarGarage {
  private readonly scene: THREE.Scene;
  public readonly colliders: BoundingBox2D[] = [];
  public readonly roofGroup: THREE.Group = new THREE.Group();
  public readonly interiorGroup: THREE.Group = new THREE.Group();
  private bayLight: VirtualPointLight | null = null;
  private northGlassMat!: THREE.MeshStandardMaterial;

  // Building footprint constants
  public readonly bounds = {
    minX: -3.0,
    maxX: 8.6,
    minZ: -22.4,
    maxZ: -12.0,
    forecourtMaxZ: -9.5,
    bayOpenMinX: -2.6,
    bayOpenMaxX: 2.4
  };

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.scene.add(this.roofGroup);
    this.scene.add(this.interiorGroup);
    this.buildGarage();
  }

  /**
   * Streams detailed interior workshop equipment and bay lighting on/off based on player proximity.
   */
  public setInteriorLoaded(loaded: boolean): void {
    if (this.interiorGroup.visible !== loaded) {
      this.interiorGroup.visible = loaded;
    }
    if (this.bayLight) {
      this.bayLight.visible = loaded;
      this.bayLight.intensity = loaded ? 1.4 : 0;
    }
  }

  /**
   * Returns floor/forecourt/ramp elevation when inside the garage footprint or driveway apron, or null otherwise.
   */
  public getGroundHeight(x: number, z: number): number | null {
    if (x < this.bounds.minX || x > this.bounds.maxX) return null;

    // Smooth driveway curb ramp from Main Street (z = -9.5, y = 0.03m) up to forecourt (z = -10.3, y = 0.10m)
    if (z <= -9.5 && z > -10.3 && x >= -2.9 && x <= 3.0) {
      const t = (-9.5 - z) / 0.8;
      return 0.03 + t * 0.07;
    }

    // Garage interior epoxy floor & paved forecourt apron
    if (z >= this.bounds.minZ && z <= -10.3) {
      return 0.10;
    }

    return null;
  }

  /**
   * Fades the North glass facade & hides the roof/skylight when walking inside in TPP mode.
   */
  public setCutaway(isCutaway: boolean): void {
    if (this.northGlassMat) {
      this.northGlassMat.opacity = isCutaway ? 0.12 : 0.34;
    }
    this.roofGroup.visible = !isCutaway;
  }

  private buildGarage(): void {
    const sceneExtStart = this.scene.children.length;
    const h = 3.85; // Modern tall workshop ceiling height
    const floorY = 0.10;

    // --- Materials ---
    const epoxyFloorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createEpoxyGarageFloorTexture(3, 3),
      roughness: 0.38,
      metalness: 0.12
    });
    const concreteForecourtMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createSidewalkTexture(4, 2),
      roughness: 0.72
    });
    const claddingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createModernCladdingTexture(3, 2),
      roughness: 0.55,
      metalness: 0.35
    });
    const lightConcreteMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.65,
      metalness: 0.08
    });
    const mullionMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.28,
      metalness: 0.82
    });
    const brushedSteelMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.25,
      metalness: 0.85
    });

    // Tinted low-iron architectural glass (fast MeshStandardMaterial avoids heavy clearcoat physical shader)
    this.northGlassMat = new THREE.MeshStandardMaterial({
      color: 0xbfe6ff,
      roughness: 0.08,
      metalness: 0.28,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const sideGlassMat = this.northGlassMat.clone();
    sideGlassMat.opacity = 0.32;

    const yellowStripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    const whiteLineMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });

    // --- 1. Foundation, Forecourt Apron & Epoxy Interior Slab ---
    const w = this.bounds.maxX - this.bounds.minX; // 11.6m
    const d = this.bounds.maxZ - this.bounds.minZ; // 10.4m
    const cx = 0.5 * (this.bounds.minX + this.bounds.maxX); // 2.8
    const cz = 0.5 * (this.bounds.minZ + this.bounds.maxZ); // -17.2

    const interiorFloor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), epoxyFloorMat);
    interiorFloor.position.set(cx, 0.03, cz);
    interiorFloor.receiveShadow = true;
    this.scene.add(interiorFloor);

    // Concrete forecourt apron joining sidewalk (z = -12.0 to -10.3)
    const forecourt = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 2.0), concreteForecourtMat);
    forecourt.position.set(cx, 0.04, -11.0);
    forecourt.receiveShadow = true;
    this.scene.add(forecourt);

    // Sloped curb driveway ramp connecting Main Street (-9.5) to forecourt (-10.3)
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.08, 0.9), concreteForecourtMat);
    ramp.position.set(0.05, 0.025, -9.9);
    ramp.rotation.x = 0.085;
    ramp.receiveShadow = true;
    this.scene.add(ramp);

    // Painted Bay Markings on Epoxy Floor (Bay 1: Drive-In Open Bay at x = -0.1, Bay 2: Lift Bay at x = 5.5)
    [-2.1, 1.9].forEach((bx) => {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.008, 7.6), yellowStripeMat);
      stripe.position.set(bx, floorY + 0.004, -17.0);
      this.scene.add(stripe);
    });
    const bay1BackLine = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.008, 0.10), yellowStripeMat);
    bay1BackLine.position.set(-0.1, floorY + 0.004, -20.8);
    this.scene.add(bay1BackLine);

    // Entry arrows on forecourt & bay threshold
    const arrowShaft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.008, 1.2), whiteLineMat);
    arrowShaft.position.set(-0.1, floorY + 0.005, -13.1);
    this.scene.add(arrowShaft);

    // Rubber wheel-stop block at rear of drive-in bay
    const wheelStop = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.11, 0.22), yellowStripeMat);
    wheelStop.position.set(-0.1, floorY + 0.055, -20.4);
    wheelStop.castShadow = true;
    this.scene.add(wheelStop);

    // --- 2. South Rear Wall (z = -22.25) ---
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.28), claddingMat);
    southWall.position.set(cx, floorY + h * 0.5, this.bounds.minZ + 0.14);
    southWall.castShadow = true;
    southWall.receiveShadow = true;
    this.scene.add(southWall);
    this.colliders.push({
      minX: this.bounds.minX - 0.1,
      maxX: this.bounds.maxX + 0.1,
      minZ: this.bounds.minZ - 0.1,
      maxZ: this.bounds.minZ + 0.35,
      maxY: 3.6
    });

    // --- 3. West Wall with Clerestory Glass Ribbon Window (x = -2.86) ---
    const westLower = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.35, d), lightConcreteMat);
    westLower.position.set(this.bounds.minX + 0.14, floorY + 1.175, cz);
    westLower.castShadow = true;
    westLower.receiveShadow = true;
    this.scene.add(westLower);

    const westHeader = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.40, d), claddingMat);
    westHeader.position.set(this.bounds.minX + 0.14, floorY + 3.65, cz);
    westHeader.castShadow = true;
    this.scene.add(westHeader);

    const westClerestory = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.10, d - 0.8), sideGlassMat);
    westClerestory.position.set(this.bounds.minX + 0.14, floorY + 2.90, cz);
    this.scene.add(westClerestory);

    [-21.8, -18.8, -15.6, -12.4].forEach((mz) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.12, 0.10), mullionMat);
      m.position.set(this.bounds.minX + 0.14, floorY + 2.90, mz);
      this.scene.add(m);
    });
    this.colliders.push({
      minX: this.bounds.minX - 0.1,
      maxX: this.bounds.minX + 0.35,
      minZ: this.bounds.minZ,
      maxZ: this.bounds.maxZ,
      maxY: 3.6
    });

    // --- 4. East Wall: Full Floor-to-Ceiling Curtain-Wall Glass Showroom Facade (x = +8.48) ---
    const eastKneeWall = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, d), claddingMat);
    eastKneeWall.position.set(this.bounds.maxX - 0.13, floorY + 0.18, cz);
    eastKneeWall.castShadow = true;
    eastKneeWall.receiveShadow = true;
    this.scene.add(eastKneeWall);

    const eastTopBeam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, d), mullionMat);
    eastTopBeam.position.set(this.bounds.maxX - 0.13, floorY + h - 0.14, cz);
    eastTopBeam.castShadow = true;
    this.scene.add(eastTopBeam);

    const eastGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, h - 0.64, d - 0.5), sideGlassMat);
    eastGlass.position.set(this.bounds.maxX - 0.13, floorY + 0.36 + (h - 0.64) * 0.5, cz);
    this.scene.add(eastGlass);

    // Vertical structural steel mullions along East glass wall
    for (let mz = -22.2; mz <= -12.1; mz += 2.5) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.18, h, 0.14), mullionMat);
      mullion.position.set(this.bounds.maxX - 0.13, floorY + h * 0.5, mz);
      mullion.castShadow = true;
      this.scene.add(mullion);
    }
    // Horizontal transom bar
    const eastTransom = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, d - 0.2), mullionMat);
    eastTransom.position.set(this.bounds.maxX - 0.13, floorY + 2.75, cz);
    this.scene.add(eastTransom);

    this.colliders.push({
      minX: this.bounds.maxX - 0.32,
      maxX: this.bounds.maxX + 0.1,
      minZ: this.bounds.minZ,
      maxZ: this.bounds.maxZ,
      maxY: 3.6
    });

    // --- 5. North Front Facade (z = -12.14): Open 5.0m Drive-In Glass Bay + Showroom Glass Curtain Wall ---
    const frontZ = this.bounds.maxZ - 0.14;

    // West corner structural pier (x = -3.0 .. -2.6)
    const nwPier = new THREE.Mesh(new THREE.BoxGeometry(0.45, h, 0.34), claddingMat);
    nwPier.position.set(-2.78, floorY + h * 0.5, frontZ);
    nwPier.castShadow = true;
    this.scene.add(nwPier);
    this.colliders.push({ minX: -3.05, maxX: -2.55, minZ: frontZ - 0.22, maxZ: frontZ + 0.22, maxY: 3.6 });

    // Header lintel above Drive-In Bay (x = -2.6 .. +2.4, y = 3.25 .. 3.85)
    const bayHeader = new THREE.Mesh(new THREE.BoxGeometry(5.05, 0.65, 0.34), claddingMat);
    bayHeader.position.set(-0.1, floorY + 3.525, frontZ);
    bayHeader.castShadow = true;
    this.scene.add(bayHeader);

    // Rolled-up Glass-Pane Sectional Garage Door tucked under header ceiling (visible from inside & out!)
    for (let s = 0; s < 3; s++) {
      const panelFrame = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.08, 0.68), mullionMat);
      panelFrame.position.set(-0.1, floorY + 3.25, -12.6 - s * 0.78);
      this.scene.add(panelFrame);
      const panelGlass = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.04, 0.56), this.northGlassMat);
      panelGlass.position.set(-0.1, floorY + 3.25, -12.6 - s * 0.78);
      this.scene.add(panelGlass);
    }

    // Center dividing steel column between Drive-In Bay and Glass Showroom (x = +2.4 .. +2.85)
    const midPier = new THREE.Mesh(new THREE.BoxGeometry(0.45, h, 0.34), claddingMat);
    midPier.position.set(2.62, floorY + h * 0.5, frontZ);
    midPier.castShadow = true;
    this.scene.add(midPier);
    this.colliders.push({ minX: 2.38, maxX: 2.86, minZ: frontZ - 0.22, maxZ: frontZ + 0.22, maxY: 3.6 });

    // Glass Showroom Entrance Door (x = +2.85 .. +4.15, swung ajar inward so player can walk in!)
    const entryDoorGroup = new THREE.Group();
    entryDoorGroup.position.set(2.86, floorY, frontZ);
    entryDoorGroup.rotation.y = -0.95; // Swung inward into showroom
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.55, 0.08), mullionMat);
    doorFrame.position.set(0.58, 1.275, 0);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.98, 2.35, 0.04), this.northGlassMat);
    doorGlass.position.set(0.58, 1.275, 0);
    const doorHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.65, 8), brushedSteelMat);
    doorHandle.position.set(0.98, 1.15, 0.06);
    entryDoorGroup.add(doorFrame, doorGlass, doorHandle);
    this.scene.add(entryDoorGroup);

    // Transom glass above entry door
    const doorTransom = new THREE.Mesh(new THREE.BoxGeometry(1.30, 1.15, 0.06), this.northGlassMat);
    doorTransom.position.set(3.50, floorY + 3.18, frontZ);
    this.scene.add(doorTransom);

    // Front Glass Curtain Wall (x = +4.15 .. +8.45, floor-to-ceiling architectural glass!)
    const frontGlassW = 4.30;
    const frontGlassCX = 6.30;
    const frontGlassPanel = new THREE.Mesh(new THREE.BoxGeometry(frontGlassW, h - 0.42, 0.06), this.northGlassMat);
    frontGlassPanel.position.set(frontGlassCX, floorY + 0.22 + (h - 0.42) * 0.5, frontZ);
    this.scene.add(frontGlassPanel);

    const frontGlassKnee = new THREE.Mesh(new THREE.BoxGeometry(frontGlassW, 0.22, 0.24), claddingMat);
    frontGlassKnee.position.set(frontGlassCX, floorY + 0.11, frontZ);
    this.scene.add(frontGlassKnee);

    [4.15, 5.58, 7.02, 8.45].forEach((mx) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, 0.18), mullionMat);
      m.position.set(mx, floorY + h * 0.5, frontZ);
      m.castShadow = true;
      this.scene.add(m);
    });
    const frontTransomBar = new THREE.Mesh(new THREE.BoxGeometry(frontGlassW + 1.3, 0.10, 0.16), mullionMat);
    frontTransomBar.position.set(5.65, floorY + 2.60, frontZ);
    this.scene.add(frontTransomBar);

    this.colliders.push({ minX: 4.10, maxX: 8.65, minZ: frontZ - 0.22, maxZ: frontZ + 0.22, maxY: 3.6 });

    // --- 6. Modern Cantilevered Roof, Glazed Skylight Atrium, Solar Array & Illuminated Signage (roofGroup) ---
    const roofY = floorY + h; // 3.95m
    const skylightMinX = 0.5;
    const skylightMaxX = 5.1;
    const skylightMinZ = -19.0;
    const skylightMaxZ = -15.4;

    // Perimeter roof deck slabs leaving a true 4.6m x 3.6m central glass skylight opening!
    const addRoofSlab = (x1: number, x2: number, z1: number, z2: number) => {
      const sw = x2 - x1;
      const sd = z2 - z1;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.22, sd), claddingMat);
      mesh.position.set(0.5 * (x1 + x2), roofY + 0.11, 0.5 * (z1 + z2));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.roofGroup.add(mesh);
    };
    addRoofSlab(this.bounds.minX - 0.2, this.bounds.maxX + 0.2, this.bounds.minZ - 0.2, skylightMinZ);
    addRoofSlab(this.bounds.minX - 0.2, this.bounds.maxX + 0.2, skylightMaxZ, this.bounds.maxZ + 1.85); // Includes 1.85m cantilevered front canopy!
    addRoofSlab(this.bounds.minX - 0.2, skylightMinX, skylightMinZ, skylightMaxZ);
    addRoofSlab(skylightMaxX, this.bounds.maxX + 0.2, skylightMinZ, skylightMaxZ);

    // Glazed Skylight Atrium Dome/Panels over opening
    const skyGlass = new THREE.Mesh(
      new THREE.BoxGeometry(skylightMaxX - skylightMinX, 0.06, skylightMaxZ - skylightMinZ),
      this.northGlassMat
    );
    skyGlass.position.set(0.5 * (skylightMinX + skylightMaxX), roofY + 0.24, 0.5 * (skylightMinZ + skylightMaxZ));
    this.roofGroup.add(skyGlass);

    for (let sx = skylightMinX; sx <= skylightMaxX + 0.05; sx += (skylightMaxX - skylightMinX) / 3) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, skylightMaxZ - skylightMinZ), mullionMat);
      bar.position.set(sx, roofY + 0.24, 0.5 * (skylightMinZ + skylightMaxZ));
      this.roofGroup.add(bar);
    }

    // Modern Illuminated Canopy Sign ("APEX AUTO GARAGE") facing Main Street
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createStorefrontSignTexture('APEX AUTO GARAGE', 'GLASS BAY • DIAGNOSTICS & REPAIR', '#0F172A', '#38BDF8'),
      roughness: 0.35
    });
    const fasciaSign = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.72, 0.14), signMat);
    fasciaSign.position.set(cx, roofY + 0.28, this.bounds.maxZ + 1.88);
    fasciaSign.castShadow = true;
    this.roofGroup.add(fasciaSign);

    // Subtle glowing cyan LED accent strip along underside of front canopy
    const ledStripMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.35,
      roughness: 0.2
    });
    const canopyLed = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.05, 0.08), ledStripMat);
    canopyLed.position.set(cx, roofY - 0.01, this.bounds.maxZ + 1.65);
    this.roofGroup.add(canopyLed);

    // Rooftop Solar Panel Array (angled toward South sun)
    const solarMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.18, metalness: 0.7 });
    for (let i = 0; i < 3; i++) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 1.3), solarMat);
      panel.position.set(-0.5 + i * 2.6, roofY + 0.42, -20.6);
      panel.rotation.x = 0.24;
      panel.castShadow = true;
      this.roofGroup.add(panel);
    }

    // Interior Linear LED Shop Light Bars & Point Lights
    const shopLedMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xe0f2fe,
      emissiveIntensity: 1.4
    });
    [-0.1, 5.5].forEach((lx) => {
      const lightBar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 4.6), shopLedMat);
      lightBar.position.set(lx, roofY - 0.08, -17.2);
      this.roofGroup.add(lightBar);
    });
    const bayLight = new VirtualPointLight(0xf0f9ff, 1.4, 14, 1.6);
    bayLight.position.set(2.8, roofY - 0.35, -17.0);
    this.bayLight = bayLight;
    this.interiorGroup.add(bayLight);

    // --- 7. Interior Garage Workshop Equipment (2-Post Lift, Tool Chest, Tire Rack, Lounge) ---
    this.buildWorkshopEquipment(floorY, mullionMat, brushedSteelMat);

    // Batch static garage roof, workshop interior & exterior meshes
    batchStaticMeshes(this.roofGroup, { excludeMaterials: [this.northGlassMat], namePrefix: 'BatchedGarageRoof' });
    batchStaticMeshes(this.interiorGroup, { excludeMaterials: [this.northGlassMat], namePrefix: 'BatchedGarageInt' });
    batchSceneAddedMeshes(this.scene, sceneExtStart, {
      excludeObjects: [this.roofGroup, this.interiorGroup],
      excludeMaterials: [this.northGlassMat],
      namePrefix: 'BatchedGarageExt'
    });
  }

  private buildWorkshopEquipment(
    floorY: number,
    steelDarkMat: THREE.MeshStandardMaterial,
    chromeMat: THREE.MeshStandardMaterial
  ): void {
    const liftBlueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4, metalness: 0.55 });
    const toolRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.45 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });

    // A. 2-Post Hydraulic Car Lift in East Showcase/Service Bay (x = 5.5, z = -17.8)
    const liftX = 5.5;
    const liftZ = -17.8;
    [-1.45, 1.45].forEach((dx) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.35, 0.28), liftBlueMat);
      col.position.set(liftX + dx, floorY + 1.675, liftZ);
      col.castShadow = true;
      this.interiorGroup.add(col);

      const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.52), steelDarkMat);
      basePlate.position.set(liftX + dx, floorY + 0.025, liftZ);
      this.interiorGroup.add(basePlate);

      // Asymmetric lift arms pointing inward
      [-0.65, 0.65].forEach((az) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.09, 0.12), steelDarkMat);
        arm.position.set(liftX + dx - Math.sign(dx) * 0.42, floorY + 0.24, liftZ + az);
        arm.rotation.y = Math.sign(dx) * (az > 0 ? 0.32 : -0.32);
        arm.castShadow = true;
        this.interiorGroup.add(arm);

        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.05, 12), rubberMat);
        pad.position.set(liftX + dx - Math.sign(dx) * 0.82, floorY + 0.29, liftZ + az * 1.18);
        this.interiorGroup.add(pad);
      });

      this.colliders.push({
        minX: liftX + dx - 0.28,
        maxX: liftX + dx + 0.28,
        minZ: liftZ - 0.35,
        maxZ: liftZ + 0.35,
        maxY: 3.4
      });
    });

    // Overhead hydraulic equalizer crossbeam
    const liftCross = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.16, 0.22), liftBlueMat);
    liftCross.position.set(liftX, floorY + 3.32, liftZ);
    liftCross.castShadow = true;
    this.interiorGroup.add(liftCross);

    // B. Rolling Red Steel Mechanic Tool Cabinet (x = 7.6, z = -20.6)
    const chestGroup = new THREE.Group();
    chestGroup.position.set(7.55, floorY, -20.8);
    const chestBody = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.96, 0.62), toolRedMat);
    chestBody.position.y = 0.54;
    chestBody.castShadow = true;
    chestGroup.add(chestBody);
    const topTray = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.05, 0.65), chromeMat);
    topTray.position.y = 1.04;
    chestGroup.add(topTray);
    for (let dIdx = 0; dIdx < 4; dIdx++) {
      const pull = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.03, 0.04), chromeMat);
      pull.position.set(0, 0.28 + dIdx * 0.21, 0.32);
      chestGroup.add(pull);
    }
    this.interiorGroup.add(chestGroup);
    this.colliders.push({ minX: 6.75, maxX: 8.35, minZ: -21.2, maxZ: -20.4, maxY: 1.2 });

    // C. Wall-Mounted Tire & Alloy Rim Display Rack (x = 7.75, z = -15.0)
    const rackFrame = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.55, 2.2), steelDarkMat);
    rackFrame.position.set(7.95, floorY + 0.78, -15.0);
    rackFrame.castShadow = true;
    this.interiorGroup.add(rackFrame);
    for (let t = 0; t < 4; t++) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 16), rubberMat);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(7.85, floorY + 1.25, -15.7 + t * 0.45);
      tire.castShadow = true;
      this.interiorGroup.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.25, 12), chromeMat);
      rim.rotation.z = Math.PI / 2;
      rim.position.copy(tire.position);
      this.interiorGroup.add(rim);
    }
    this.colliders.push({ minX: 7.55, maxX: 8.35, minZ: -16.2, maxZ: -13.8, maxY: 1.6 });

    // D. Diagnostic Workbench & Air Compressor along South Wall (x = 2.6, z = -21.5)
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.88, 0.75), steelDarkMat);
    bench.position.set(2.6, floorY + 0.44, -21.55);
    bench.castShadow = true;
    this.interiorGroup.add(bench);
    const monitor = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.42, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.7 })
    );
    monitor.position.set(2.5, floorY + 1.15, -21.6);
    this.interiorGroup.add(monitor);
    this.colliders.push({ minX: 1.45, maxX: 3.75, minZ: -22.0, maxZ: -21.1, maxY: 1.5 });

    // Upright Blue Air Compressor Tank (x = -2.25, z = -21.3)
    const compTank = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.15, 14), liftBlueMat);
    compTank.position.set(-2.25, floorY + 0.65, -21.35);
    compTank.castShadow = true;
    this.interiorGroup.add(compTank);
    this.colliders.push({ minX: -2.65, maxX: -1.85, minZ: -21.75, maxZ: -20.95, maxY: 1.5 });

    // E. Modern Showroom Customer Lounge Table & Bench near North-East Glass Corner
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.04, 20), this.northGlassMat);
    tableTop.position.set(6.5, floorY + 0.52, -13.3);
    this.interiorGroup.add(tableTop);
    const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.24, 0.50, 12), chromeMat);
    tableLeg.position.set(6.5, floorY + 0.25, -13.3);
    this.interiorGroup.add(tableLeg);
    this.colliders.push({ minX: 5.95, maxX: 7.05, minZ: -13.85, maxZ: -12.75, maxY: 0.8 });
  }
}

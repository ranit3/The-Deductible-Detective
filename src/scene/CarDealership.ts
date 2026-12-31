import * as THREE from 'three';
import { VirtualPointLight } from './LightPool';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { BoundingBox2D } from './PlayerCharacter';
import { Textures } from './Textures';
import { ModelLoader } from './ModelLoader';
import { DrivableCar, CarBodyType } from './DrivableCar';

export interface DealershipVehicleSpec {
  id: string;
  name: string;
  category: 'supercar' | 'suv' | 'sedan' | 'compact' | 'bike';
  modelKey: string;
  bodyType: CarBodyType;
  price: number;
  topSpeedKmh: number;
  colorHex: string;
  features: string;
  tagline: string;
}

export const DEALERSHIP_CATALOG: DealershipVehicleSpec[] = [
  {
    id: 'nsx_red',
    name: '1991 Honda NSX (NA1)',
    category: 'supercar',
    modelKey: 'car_nsx_red',
    bodyType: 'nsx',
    price: 98500,
    topSpeedKmh: 117,
    colorHex: '#DC2626',
    features: 'Doors • Frunk • Engine Glass • Pop-Up Lights',
    tagline: 'Iconic mid-engine V6 flagship with glass hatch.'
  },
  {
    id: 'endeavour_red',
    name: 'Endeavour 4x4 SUV',
    category: 'suv',
    modelKey: 'car_endeavour_red',
    bodyType: 'endeavour',
    price: 62000,
    topSpeedKmh: 96,
    colorHex: '#B91C1C',
    features: 'Doors • Hood • Tailgate • Off-Road 4x4',
    tagline: 'High-clearance luxury SUV built for mountain ridges.'
  },
  {
    id: 'sedan_silver',
    name: 'Silver Executive Sedan',
    category: 'sedan',
    modelKey: 'car_sedan_silver',
    bodyType: 'sedan',
    price: 38900,
    topSpeedKmh: 92,
    colorHex: '#94A3B8',
    features: 'Doors • Hood • Trunk • Balanced Handling',
    tagline: 'Smooth everyday cruiser with refined cabin finish.'
  },
  {
    id: 'mini_sage',
    name: 'British Sage Mini Cooper S',
    category: 'compact',
    modelKey: 'car_mini_sage',
    bodyType: 'mini',
    price: 34500,
    topSpeedKmh: 94,
    colorHex: '#4D7C5A',
    features: 'Doors • Clamshell Hood • Panoramic Roof [T]',
    tagline: 'Nimble pocket icon with retractable panoramic roof.'
  },
  {
    id: 'hatchback_yellow',
    name: 'Sunburst Compact Hatchback',
    category: 'compact',
    modelKey: 'car_hatchback_yellow',
    bodyType: 'hatchback',
    price: 22400,
    topSpeedKmh: 84,
    colorHex: '#EAB308',
    features: 'Doors • Hood • Tailgate • Agile Turning',
    tagline: 'Easy city parking and spirited cornering.'
  },
  {
    id: 'sportbike_h2',
    name: 'Apex H2-R Sportbike',
    category: 'bike',
    modelKey: 'bike_sportbike_h2',
    bodyType: 'sportbike',
    price: 54000,
    topSpeedKmh: 135,
    colorHex: '#16A34A',
    features: 'Supercharged • Deep Lean • High-Speed Fork',
    tagline: 'Track-bred hyperbike with explosive acceleration.'
  }
];

/**
 * LAYER 2: LUXURY GLASS CAR DEALERSHIP ("AUTO GALLERY MOTORS")
 *
 * Located directly behind (South of) Apex Auto Garage across South Bay Drive:
 * - Footprint: x in [-14.0, +4.0] (18.0m wide), z in [-62.4, -52.2] (10.2m deep)
 * - Paved Display Terrace / Forecourt: x in [-15.2, +5.2], z in [-52.2, -48.6]
 * - Displays 5 flagship cars + 1 supercharged sportbike — ALL LOCKED (isDisplayLocked = true)
 *   so nobody can drive them, while doors, hoods, frunks, trunks, engine glass & roofs remain
 *   100% openable and inspectable!
 * - Dynamic cutaway support fades North glass curtain wall & hides roof in TPP mode.
 */
export class CarDealership {
  private readonly scene: THREE.Scene;
  private readonly modelLoader: ModelLoader;
  public readonly colliders: BoundingBox2D[] = [];
  public readonly displayCars: DrivableCar[] = [];
  public readonly roofGroup: THREE.Group = new THREE.Group();
  public readonly interiorGroup: THREE.Group = new THREE.Group();

  private northGlassMat!: THREE.MeshStandardMaterial;
  private showroomLightA: VirtualPointLight | null = null;
  private showroomLightB: VirtualPointLight | null = null;
  private floorReflector: Reflector | null = null;
  private reflectionsEnabled: boolean = true;
  private reflectorInRange: boolean = false;
  private turntableGroup: THREE.Group | null = null;
  private heroCar: DrivableCar | null = null;
  private purchaseCount = 0;

  public readonly deskInteractPos = new THREE.Vector3(-5.0, 0.14, -59.95);
  public readonly roadSpawnPos: [number, number, number] = [-5.0, 0.03, -44.2];
  public readonly roadSpawnHeading = Math.PI / 2; // Facing East straight down South Bay Drive

  public readonly bounds = {
    minX: -14.0,
    maxX: 4.0,
    minZ: -62.4,
    maxZ: -52.2,
    plazaMinX: -15.2,
    plazaMaxX: 5.2,
    plazaMaxZ: -48.6,
    floorY: 0.14,
    turntableX: -5.0,
    turntableZ: -56.9,
    turntableR: 2.85,
    turntableTopY: 0.28
  };

  constructor(scene: THREE.Scene, modelLoader: ModelLoader) {
    this.scene = scene;
    this.modelLoader = modelLoader;
    this.scene.add(this.roofGroup);
    this.scene.add(this.interiorGroup);
    this.buildDealership();
  }

  public setReflectionsEnabled(enabled: boolean): void {
    this.reflectionsEnabled = enabled;
    if (this.floorReflector) {
      this.floorReflector.visible = enabled && this.interiorGroup.visible && this.reflectorInRange;
    }
  }

  public updateReflectorProximity(focusPos: THREE.Vector3): void {
    const dx = focusPos.x - 0.5 * (this.bounds.minX + this.bounds.maxX);
    const dz = focusPos.z - 0.5 * (this.bounds.minZ + this.bounds.maxZ);
    this.reflectorInRange = (dx * dx + dz * dz) <= 16 * 16;
    if (this.floorReflector) {
      this.floorReflector.visible = this.reflectionsEnabled && this.interiorGroup.visible && this.reflectorInRange;
    }
  }

  public setInteriorLoaded(loaded: boolean): void {
    if (this.interiorGroup.visible !== loaded) {
      this.interiorGroup.visible = loaded;
    }
    if (this.floorReflector) {
      this.floorReflector.visible = loaded && this.reflectionsEnabled && this.reflectorInRange;
    }
    if (this.showroomLightA) {
      this.showroomLightA.visible = loaded;
      this.showroomLightA.intensity = loaded ? 2.2 : 0;
    }
    if (this.showroomLightB) {
      this.showroomLightB.visible = loaded;
      this.showroomLightB.intensity = loaded ? 2.2 : 0;
    }
  }

  /**
   * Smoothly rotates the center elevated turntable stand and the locked hero Honda NSX together.
   */
  public update(delta: number): void {
    if (!this.interiorGroup.visible) return;
    const dt = Math.min(0.05, Math.max(0.001, delta));
    const spinSpeed = 0.24; // ~26 seconds per graceful 360° showroom showcase revolution
    const step = spinSpeed * dt;
    if (this.turntableGroup) {
      this.turntableGroup.rotation.y += step;
    }
    if (this.heroCar) {
      this.heroCar.heading += step;
      this.heroCar.group.rotation.y = this.heroCar.heading;
    }
  }

  public isNearReceptionDesk(playerPos: THREE.Vector3): boolean {
    if (Math.abs(playerPos.y - this.bounds.floorY) > 1.2) return false;
    const dx = playerPos.x - this.deskInteractPos.x;
    const dz = playerPos.z - this.deskInteractPos.z;
    return (dx * dx + dz * dz) <= 2.4 * 2.4;
  }

  /**
   * Instantiates a fresh, UNLOCKED drivable vehicle out on South Bay Drive in front of the dealership.
   */
  public spawnPurchasedVehicle(spec: DealershipVehicleSpec, overrideCarId?: string): DrivableCar {
    this.purchaseCount += 1;
    const model = this.modelLoader.instantiate(spec.modelKey);
    this.scene.add(model);
    return new DrivableCar({
      id: overrideCarId || `purchased_${spec.id}_${this.purchaseCount}_${Math.floor(Math.random() * 900 + 100)}`,
      name: spec.name,
      bodyType: spec.bodyType,
      model,
      position: [...this.roadSpawnPos],
      heading: this.roadSpawnHeading,
      isDisplayLocked: false
    });
  }

  public setCutaway(isCutaway: boolean): void {
    if (this.northGlassMat) {
      this.northGlassMat.opacity = isCutaway ? 0.11 : 0.30;
    }
    this.roofGroup.visible = !isCutaway;
  }

  public getGroundHeight(x: number, z: number): number | null {
    const b = this.bounds;
    // Elevated center hero circular turntable plinth
    if (Math.hypot(x - b.turntableX, z - b.turntableZ) <= b.turntableR) {
      return b.turntableTopY;
    }
    // Small front-east sportbike display plinth
    if (Math.hypot(x - 1.5, z - (-54.4)) <= 1.25) {
      return b.floorY + 0.12;
    }
    // Main Showroom Interior Floor
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
      return b.floorY;
    }
    // Paved Display Plaza Forecourt connecting directly to South Bay Drive (z = -48.6)
    if (x >= b.plazaMinX && x <= b.plazaMaxX && z > b.maxZ && z <= b.plazaMaxZ) {
      const t = (z - b.maxZ) / (b.plazaMaxZ - b.maxZ);
      return b.floorY + (0.04 - b.floorY) * t;
    }
    return null;
  }

  private buildDealership(): void {
    const b = this.bounds;
    const w = b.maxX - b.minX; // 18.0m
    const d = b.maxZ - b.minZ; // 10.2m
    const cx = 0.5 * (b.minX + b.maxX); // -5.0
    const cz = 0.5 * (b.minZ + b.maxZ); // -57.3
    const floorY = b.floorY; // 0.14
    const h = 4.55; // Double-height luxury showroom ceiling

    // --- Architectural Materials ---
    const showroomFloorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createEpoxyGarageFloorTexture(5, 3),
      roughness: 0.22,
      metalness: 0.20,
      transparent: true,
      opacity: 0.74,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0xd8dee6,
      map: Textures.createSidewalkTexture(6, 2),
      roughness: 0.72
    });
    const whiteFacadeMat = new THREE.MeshStandardMaterial({ color: 0xe4e5e7, roughness: 0.58, metalness: 0.08 });
    const claddingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createModernCladdingTexture(5, 2),
      roughness: 0.46,
      metalness: 0.38
    });
    const mullionMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.26, metalness: 0.85 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.20, metalness: 0.88 });
    const accentWoodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createWoodPlankTexture('#6B4423', 4, 2),
      roughness: 0.52
    });
    const cyanLedMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.5,
      roughness: 0.2
    });

    this.northGlassMat = new THREE.MeshStandardMaterial({
      color: 0xdbe8f0,
      roughness: 0.08,
      metalness: 0.22,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const sideGlassMat = this.northGlassMat.clone();
    sideGlassMat.opacity = 0.20;

    // --- 1. Concrete Foundation Terrace, Showroom Tile Slab & Front Plaza (zero Z-fighting!) ---
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.5, floorY, d + 0.5),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.80 })
    );
    plinth.position.set(cx, floorY * 0.5 - 0.05, cz); // top at 0.09, strictly below floor top (0.14)
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    const floorSlab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), showroomFloorMat);
    floorSlab.position.set(cx, floorY - 0.03, cz); // top strictly at 0.14
    floorSlab.receiveShadow = true;
    this.scene.add(floorSlab);

    // Real-time 256x256 planar floor reflection (4x lower fill-rate, active ONLY within 24m!)
    const reflGeo = new THREE.PlaneGeometry(w - 0.12, d - 0.12);
    const reflector = new Reflector(reflGeo, {
      clipBias: 0.004,
      textureWidth: 256,
      textureHeight: 256,
      color: 0x7c7b79
    });
    reflector.name = 'DealershipFloorReflector';
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.set(cx, floorY - 0.002, cz);
    reflector.userData.ignoreAO = true;
    this.floorReflector = reflector;
    this.interiorGroup.add(reflector);

    // Gently sloped paved display plaza facing South Bay Drive (z = -52.2 .. -48.6)
    const plazaW = b.plazaMaxX - b.plazaMinX;
    const plazaD = b.plazaMaxZ - b.maxZ; // 3.6m
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(plazaW, 0.08, plazaD), plazaMat);
    plaza.position.set(cx, 0.05, b.maxZ + plazaD * 0.5);
    plaza.rotation.x = Math.atan2(floorY - 0.04, plazaD);
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Exterior landscaped concrete planters & sleek dealership flagpoles flanking entrance
    [-13.8, 3.8].forEach((fx) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.52, 0.72), whiteFacadeMat);
      box.position.set(fx, 0.30, -50.8);
      box.castShadow = true;
      this.scene.add(box);
      const bush = new THREE.Mesh(
        new THREE.SphereGeometry(0.46, 9, 7),
        new THREE.MeshStandardMaterial({ color: 0x2f6d31, roughness: 0.82 })
      );
      bush.scale.set(1.5, 0.68, 0.65);
      bush.position.set(fx, 0.68, -50.8);
      bush.castShadow = true;
      this.scene.add(bush);
    });
    [-14.6, -12.6, 2.6, 4.6].forEach((px, i) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 6.2, 8), chromeMat);
      pole.position.set(px, 3.1, -49.2);
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 1.35, 0.52),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0x0284c7 : 0xe11d48, roughness: 0.55 })
      );
      flag.position.set(px, 5.2, -49.45);
      this.scene.add(pole, flag);
    });

    // --- 2. South Rear Wall (Solid Architectural Accent Wall + Slatted Wood Feature Backdrop) ---
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.30), claddingMat);
    southWall.position.set(cx, floorY + h * 0.5, b.minZ + 0.15);
    southWall.castShadow = true;
    southWall.receiveShadow = true;
    this.scene.add(southWall);
    this.colliders.push({ minX: b.minX, maxX: b.maxX, minZ: b.minZ - 0.1, maxZ: b.minZ + 0.35, maxY: h });

    const woodBackdrop = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 0.08), accentWoodMat);
    woodBackdrop.position.set(cx, floorY + 1.9, b.minZ + 0.34);
    this.interiorGroup.add(woodBackdrop);
    const brandSignMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createStorefrontSignTexture('AUTO GALLERY', 'CURATED EXHIBITION • DISPLAY ONLY', '#0F172A', '#38BDF8'),
      roughness: 0.30
    });
    const backLogo = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.78, 0.08), brandSignMat);
    backLogo.position.set(cx, floorY + 2.85, b.minZ + 0.40);
    this.interiorGroup.add(backLogo);

    // --- 3. East & West Floor-to-Ceiling Glass Curtain Walls ---
    [b.minX + 0.14, b.maxX - 0.14].forEach((sx) => {
      const knee = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, d), claddingMat);
      knee.position.set(sx, floorY + 0.17, cz);
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.32, d), mullionMat);
      topBeam.position.set(sx, floorY + h - 0.16, cz);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.06, h - 0.66, d - 0.4), sideGlassMat);
      glass.position.set(sx, floorY + 0.34 + (h - 0.66) * 0.5, cz);
      this.scene.add(knee, topBeam, glass);

      for (let mz = b.minZ + 0.2; mz <= b.maxZ; mz += 2.5) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.20, h, 0.14), mullionMat);
        m.position.set(sx, floorY + h * 0.5, mz);
        m.castShadow = true;
        this.scene.add(m);
      }
      this.colliders.push({ minX: sx - 0.2, maxX: sx + 0.2, minZ: b.minZ, maxZ: b.maxZ, maxY: h });
    });

    // --- 4. North Front Glass Curtain Wall (Wide Open Double Entrance x in [-6.8, -3.2]) ---
    const frontZ = b.maxZ - 0.14;
    const addFrontGlassWing = (x1: number, x2: number) => {
      const ww = x2 - x1;
      const mx = 0.5 * (x1 + x2);
      const knee = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.28, 0.26), claddingMat);
      knee.position.set(mx, floorY + 0.14, frontZ);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(ww, h - 0.58, 0.06), this.northGlassMat);
      glass.position.set(mx, floorY + 0.28 + (h - 0.58) * 0.5, frontZ);
      this.scene.add(knee, glass);
      for (let gx = x1; gx <= x2 + 0.05; gx += ww / 3) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.20), mullionMat);
        m.position.set(gx, floorY + h * 0.5, frontZ);
        m.castShadow = true;
        this.scene.add(m);
      }
      this.colliders.push({ minX: x1, maxX: x2, minZ: frontZ - 0.2, maxZ: frontZ + 0.2, maxY: h });
    };
    addFrontGlassWing(b.minX, -6.8);
    addFrontGlassWing(-3.2, b.maxX);

    // Wide open entrance transom & sleek ajar glass double doors
    const entryTransom = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.55, 0.06), this.northGlassMat);
    entryTransom.position.set(cx, floorY + h - 0.775, frontZ);
    this.scene.add(entryTransom);
    [[-6.75, -1.08], [-3.25, 1.08]].forEach(([dx, rot]) => {
      const dGrp = new THREE.Group();
      dGrp.position.set(dx, floorY, frontZ);
      dGrp.rotation.y = rot;
      const side = dx < cx ? 1 : -1;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.85, 0.07), mullionMat);
      frame.position.set(side * 0.575, 1.425, 0);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.98, 2.65, 0.08), this.northGlassMat);
      pane.position.set(side * 0.575, 1.425, 0);
      const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.85, 8), chromeMat);
      pull.position.set(side * 0.96, 1.25, 0.06);
      dGrp.add(frame, pane, pull);
      this.scene.add(dGrp);
    });

    // --- 5. Cantilevered Luxury Fascia Roof, Glazed Skylight Atrium & Illuminated Signboard ---
    const roofY = floorY + h;
    const skMinX = -9.6;
    const skMaxX = -0.4;
    const skMinZ = -59.2;
    const skMaxZ = -54.8;
    const addRoofSlab = (x1: number, x2: number, z1: number, z2: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, 0.28, z2 - z1), whiteFacadeMat);
      m.position.set(0.5 * (x1 + x2), roofY + 0.14, 0.5 * (z1 + z2));
      m.castShadow = true;
      m.receiveShadow = true;
      this.roofGroup.add(m);
    };
    addRoofSlab(b.minX - 0.5, b.maxX + 0.5, b.minZ - 0.4, skMinZ);
    addRoofSlab(b.minX - 0.5, b.maxX + 0.5, skMaxZ, b.maxZ + 2.2); // 2.2m cantilevered glass entry canopy!
    addRoofSlab(b.minX - 0.5, skMinX, skMinZ, skMaxZ);
    addRoofSlab(skMaxX, b.maxX + 0.5, skMinZ, skMaxZ);

    const skyGlass = new THREE.Mesh(new THREE.BoxGeometry(skMaxX - skMinX, 0.06, skMaxZ - skMinZ), this.northGlassMat);
    skyGlass.position.set(cx, roofY + 0.26, 0.5 * (skMinZ + skMaxZ));
    this.roofGroup.add(skyGlass);
    for (let sx = skMinX; sx <= skMaxX + 0.1; sx += (skMaxX - skMinX) / 4) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, skMaxZ - skMinZ), mullionMat);
      bar.position.set(sx, roofY + 0.26, 0.5 * (skMinZ + skMaxZ));
      this.roofGroup.add(bar);
    }

    // Backlit Fascia Signboard facing directly toward Apex Auto Garage
    const fasciaSign = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.92, 0.16), brandSignMat);
    fasciaSign.position.set(cx, roofY + 0.36, b.maxZ + 2.24);
    this.roofGroup.add(fasciaSign);

    const canopyLed = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.06, 0.08), cyanLedMat);
    canopyLed.position.set(cx, roofY - 0.01, b.maxZ + 2.02);
    this.roofGroup.add(canopyLed);

    // Dual Showroom Interior Lighting Rigs (warm architectural gallery glow)
    this.showroomLightA = new VirtualPointLight(0xfff2dc, 2.2, 16, 1.4);
    this.showroomLightA.position.set(-9.6, roofY - 0.5, -56.4);
    this.showroomLightB = new VirtualPointLight(0xfff2dc, 2.2, 16, 1.4);
    this.showroomLightB.position.set(-0.4, roofY - 0.5, -56.4);
    this.interiorGroup.add(this.showroomLightA, this.showroomLightB);

    // --- 6. Elevated Rotating Hero Circular Turntable, Reception Desk & Customer Lounge ---
    const ttGroup = new THREE.Group();
    ttGroup.position.set(b.turntableX, floorY, b.turntableZ);
    const ttHeight = b.turntableTopY - floorY;
    const turntable = new THREE.Mesh(
      new THREE.CylinderGeometry(b.turntableR, b.turntableR + 0.12, ttHeight, 36),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.22, metalness: 0.55 })
    );
    turntable.position.y = ttHeight * 0.5;
    turntable.receiveShadow = true;
    ttGroup.add(turntable);
    // Radial brushed chrome deck seam lines so rotation is crisply visible under the NSX
    for (let s = 0; s < 4; s++) {
      const seam = new THREE.Mesh(
        new THREE.BoxGeometry(b.turntableR * 1.94, 0.006, 0.055),
        chromeMat
      );
      seam.position.y = ttHeight + 0.002;
      seam.rotation.y = (s * Math.PI) / 4;
      ttGroup.add(seam);
    }
    const ledRing = new THREE.Mesh(new THREE.TorusGeometry(b.turntableR + 0.04, 0.035, 8, 48), cyanLedMat);
    ledRing.rotation.x = Math.PI / 2;
    ledRing.position.y = ttHeight - 0.01;
    ttGroup.add(ledRing);
    this.turntableGroup = ttGroup;
    this.interiorGroup.add(ttGroup);

    // Small Hero Sportbike Plinth near front-east glass window
    const bikePlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.32, 0.12, 24),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28, metalness: 0.5 })
    );
    bikePlinth.position.set(1.5, floorY + 0.06, -54.4);
    this.interiorGroup.add(bikePlinth);

    // Modern Reception / Sales Desk (rear center behind hero turntable) — Interactive Buy Catalog Kiosk!
    const desk = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.96, 0.85), whiteFacadeMat);
    desk.position.set(cx, floorY + 0.48, -60.95);
    desk.castShadow = true;
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.06, 0.92), accentWoodMat);
    deskTop.position.set(cx, floorY + 0.98, -60.95);
    const frontSignMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createStorefrontSignTexture('SALES & ORDERS', 'PRESS [E] TO BROWSE & BUY', '#0F172A', '#38BDF8'),
      roughness: 0.30
    });
    const deskFrontSign = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.44, 0.05), frontSignMat);
    deskFrontSign.position.set(cx, floorY + 0.54, -60.50);
    // Dual glowing widescreen dealership monitors on desk
    const screenMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.95, roughness: 0.2
    });
    [-0.55, 0.55].forEach((mx) => {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.08), mullionMat);
      stand.position.set(cx + mx, floorY + 1.12, -61.06);
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.40, 0.04), mullionMat);
      mon.position.set(cx + mx, floorY + 1.32, -61.04);
      const scr = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.045), screenMat);
      scr.position.set(cx + mx, floorY + 1.32, -61.03);
      this.interiorGroup.add(stand, mon, scr);
    });
    // Ergonomic desk chair tucked behind desk
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.52), mullionMat);
    chairSeat.position.set(cx, floorY + 0.50, -61.78);
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.08), mullionMat);
    chairBack.position.set(cx, floorY + 0.84, -62.02);
    // Subtle glowing cyan interaction floor ring in front of reception desk
    const deskPad = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.68, 28),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    deskPad.rotation.x = -Math.PI / 2;
    deskPad.position.set(this.deskInteractPos.x, floorY + 0.015, this.deskInteractPos.z);
    deskPad.userData.ignoreBullet = true;
    this.interiorGroup.add(desk, deskTop, deskFrontSign, chairSeat, chairBack, deskPad);
    this.colliders.push({ minX: cx - 1.78, maxX: cx + 1.78, minZ: -61.45, maxZ: -60.45, maxY: 1.4 });

    // Customer Waiting Lounge (modern low-poly sofa + glass coffee table on West-South corner)
    const sofaMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
    const sofa = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.82), sofaMat);
    sofa.position.set(-12.5, floorY + 0.21, -60.8);
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.44, 0.18), sofaMat);
    sofaBack.position.set(-12.5, floorY + 0.52, -61.12);
    this.interiorGroup.add(sofa, sofaBack);
    this.colliders.push({ minX: -13.6, maxX: -11.4, minZ: -61.3, maxZ: -60.35, maxY: 1.0 });

    // --- 7. LOCKED SHOWROOM DISPLAY VEHICLES (Doors, Hoods, Trunks, Glass & Roofs 100% Openable!) ---
    const showroomFleet: Array<{
      id: string;
      name: string;
      modelKey: string;
      bodyType: CarBodyType;
      position: [number, number, number];
      heading: number;
      specTitle: string;
      specSub: string;
    }> = [
      {
        id: 'display_nsx_hero',
        name: '1991 Honda NSX (NA1) • Display',
        modelKey: 'car_nsx_red',
        bodyType: 'nsx',
        position: [b.turntableX, b.turntableTopY, b.turntableZ],
        heading: 0.42, // Angled heroically facing front glass doors
        specTitle: '1991 NSX NA1',
        specSub: 'V6 • DISPLAY LOCKED'
      },
      {
        id: 'display_endeavour_west',
        name: 'Endeavour 4x4 SUV • Display',
        modelKey: 'car_endeavour_red',
        bodyType: 'endeavour',
        position: [-10.9, floorY, -55.4],
        heading: 0.24,
        specTitle: 'ENDEAVOUR 4X4',
        specSub: 'SUV • DISPLAY LOCKED'
      },
      {
        id: 'display_sedan_rear_w',
        name: 'Silver Executive Sedan • Display',
        modelKey: 'car_sedan_silver',
        bodyType: 'sedan',
        position: [-10.8, floorY, -59.1],
        heading: 0.85,
        specTitle: 'EXEC SEDAN',
        specSub: 'V4 • DISPLAY LOCKED'
      },
      {
        id: 'display_mini_east',
        name: 'Mini Cooper S • Display',
        modelKey: 'car_mini_sage',
        bodyType: 'mini',
        position: [0.9, floorY, -58.8],
        heading: -0.45,
        specTitle: 'MINI COOPER S',
        specSub: 'ROOF • DISPLAY LOCKED'
      },
      {
        id: 'display_hatch_front_w',
        name: 'Sunburst Hatchback • Display',
        modelKey: 'car_hatchback_yellow',
        bodyType: 'hatchback',
        position: [-1.1, floorY, -54.0],
        heading: -0.32,
        specTitle: 'CITY HATCH',
        specSub: 'COMPACT • LOCKED'
      },
      {
        id: 'display_bike_h2',
        name: 'Apex H2-R Sportbike • Display',
        modelKey: 'bike_sportbike_h2',
        bodyType: 'sportbike',
        position: [1.5, floorY + 0.12, -54.4],
        heading: -0.62,
        specTitle: 'APEX H2-R',
        specSub: 'SUPERCHARGED • LOCKED'
      }
    ];

    showroomFleet.forEach((v) => {
      const model = this.modelLoader.instantiate(v.modelKey);
      this.scene.add(model);
      const car = new DrivableCar({
        id: v.id,
        name: v.name,
        bodyType: v.bodyType,
        model,
        position: v.position,
        heading: v.heading,
        isDisplayLocked: true
      });
      this.displayCars.push(car);
      if (v.id === 'display_nsx_hero') {
        this.heroCar = car;
      }

      // Sleek freestanding illuminated showroom spec plaque beside each display vehicle
      const standX = v.position[0] + (v.position[0] < cx ? 1.8 : -1.8);
      const standZ = v.position[2] + 1.9;
      if (standZ < b.maxZ - 0.5 && standX > b.minX + 0.6 && standX < b.maxX - 0.6) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.09, 0.92, 8), chromeMat);
        post.position.set(standX, floorY + 0.46, standZ);
        const plaqueMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: Textures.createStorefrontSignTexture(v.specTitle, v.specSub, '#0F172A', '#38BDF8'),
          roughness: 0.35
        });
        const card = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.04), plaqueMat);
        card.position.set(standX, floorY + 0.98, standZ);
        card.rotation.x = -0.35;
        this.interiorGroup.add(post, card);
      }
    });
  }
}

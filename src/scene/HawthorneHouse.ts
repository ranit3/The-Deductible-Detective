import * as THREE from 'three';
import { VirtualPointLight } from './LightPool';
import { BoundingBox2D } from './PlayerCharacter';
import { batchSceneAddedMeshes, batchStaticMeshes } from './StaticBatcher';
import { Textures } from './Textures';
import type { BreakableFenceManager } from './BreakableFence';

export interface HouseDoor {
  id: string;
  label: string;
  pivots: Array<{ obj: THREE.Object3D; closedY: number; openY: number }>;
  overheadPanels?: Array<{ obj: THREE.Object3D; closedY: number; closedZ: number; doorHeight: number; railY: number }>;
  interactPos: THREE.Vector3;
  interactRadius?: number;
  collider: BoundingBox2D;
  closedBounds: { minX: number; maxX: number; minZ: number; maxZ: number; minY?: number; maxY?: number };
  isOpen: boolean;
  progress: number; // 0 = closed, 1 = open
}

export interface HouseSeat {
  id: string;
  label: string;
  kind: 'sit' | 'sleep';
  pos: THREE.Vector3;
  exitPos: THREE.Vector3;
  yaw: number;
  floorY: number;
  seatHeight: number;
  interactRadius: number;
}

export type HouseInteractTarget =
  | { type: 'door'; id: string; label: string; isOpen: boolean }
  | { type: 'sit'; id: string; label: string; seat: HouseSeat }
  | { type: 'sleep'; id: string; label: string; seat: HouseSeat };

/**
 * LAYER 2: HIGHLY DETAILED ENTERABLE TWO-STORY RESIDENCE ("HAWTHORNE RESIDENCE")
 *
 * Located on PLOT 02 directly facing Main Street (z = -6.5), across from Le Croissant Doré Bakery
 * and directly beside Apex Auto Garage:
 * - Lot Bounds:      x in [-13.5, -4.5], z in [-22.5, -12.0] (9.0m x 10.5m)
 * - Main Building:   x in [-13.0, -5.0], z in [-21.4, -14.2] (8.0m x 7.2m)
 * - Ground Floor:    y = 0.16m  (Foyer, Fireplace Living Room, L-Kitchen + Island, Dining Nook, Walkable Stairs)
 * - Second Floor:    y = 3.14m  (Master Four-Poster Bedroom, Study Alcove, Gallery Landing, Front Balcony)
 * - Exterior:        Sage-green clapboard siding, cream trim, stacked-stone foundation & chimney,
 *                    covered wrap-style front veranda, white picket fence, garden patio,
 *                    pitched gabled slate roof with dual dormers, front cross-gable & copper gutters.
 * - Dynamic Cutaway: TPP hides roof (+ 2nd floor when downstairs) and softens North wall for unobstructed play.
 *                    FPP keeps 100% of ceilings, dormers, chandeliers, and upper floor intact.
 */
export class HawthorneHouse {
  private readonly scene: THREE.Scene;
  public readonly colliders: BoundingBox2D[] = [];
  public readonly roofGroup: THREE.Group = new THREE.Group();
  public readonly secondFloorGroup: THREE.Group = new THREE.Group();
  public readonly interior1Group: THREE.Group = new THREE.Group();
  public readonly interior2Group: THREE.Group = new THREE.Group();
  public readonly garageRoofGroup: THREE.Group = new THREE.Group();
  public readonly garageInteriorGroup: THREE.Group = new THREE.Group();

  private northWall1Mat!: THREE.MeshStandardMaterial;
  private northWall2Mat!: THREE.MeshStandardMaterial;
  private garageNorthWallMat!: THREE.MeshStandardMaterial;
  private glassMat!: THREE.MeshStandardMaterial;
  private fireGlowLight: VirtualPointLight | null = null;
  private fireFlameMesh: THREE.Mesh | null = null;
  private livingLampLight: VirtualPointLight | null = null;
  private upstairsLampLight: VirtualPointLight | null = null;
  private porchLampLight: VirtualPointLight | null = null;
  private garageShopLight: VirtualPointLight | null = null;
  private interiorLoaded = true;
  private cutawayFloor: 'none' | 'floor1' | 'floor2' | 'garage' = 'none';
  public readonly doors: HouseDoor[] = [];
  public readonly seats: HouseSeat[] = [];
  private readonly fences?: BreakableFenceManager;

  // Core architectural constants (Main House + Attached West Garage)
  public readonly bounds = {
    lotMinX: -18.2,
    lotMaxX: -4.4,
    lotMinZ: -22.5,
    lotMaxZ: -11.1,
    minX: -13.0,
    maxX: -5.0,
    minZ: -21.4,
    maxZ: -14.2,
    // Attached Craftsman Single-Wide+ Garage (West side of house)
    garageMinX: -17.8,
    garageMaxX: -13.0,
    garageMinZ: -21.4,
    garageMaxZ: -14.8,
    garageFloorY: 0.14,
    garageRoofY: 3.16,
    garageDoorMinX: -17.0,
    garageDoorMaxX: -13.8,
    drivewayMinX: -17.35,
    drivewayMaxX: -13.45,
    porchMaxZ: -12.2,
    floor1Y: 0.16,
    floor2Y: 3.14,
    roofY: 5.80,
    // Staircase along East interior wall (climbs North z=-15.0 -> South z=-19.8)
    stairMinX: -6.48,
    stairMaxX: -5.16,
    stairStartZ: -15.0,
    stairEndZ: -19.8,
    // Top Landing at South-East corner
    landMinX: -6.60,
    landMaxX: -5.16,
    landMinZ: -21.24,
    landMaxZ: -19.8,
    // Front 2nd-Floor Balcony
    balcMinX: -10.5,
    balcMaxX: -7.1,
    balcMinZ: -14.2,
    balcMaxZ: -12.55
  };

  constructor(scene: THREE.Scene, fences?: BreakableFenceManager) {
    this.scene = scene;
    this.fences = fences;
    this.scene.add(this.roofGroup);
    this.scene.add(this.secondFloorGroup);
    this.scene.add(this.interior1Group);
    this.scene.add(this.interior2Group);
    this.scene.add(this.garageRoofGroup);
    this.scene.add(this.garageInteriorGroup);
    this.buildHouse();
  }

  /**
   * Streams detailed interior furnishings and warm tungsten PointLights based on player proximity.
   */
  public setInteriorLoaded(loaded: boolean): void {
    this.interiorLoaded = loaded;
    this.interior1Group.visible = loaded;
    this.garageInteriorGroup.visible = loaded;
    this.interior2Group.visible = loaded && this.cutawayFloor !== 'floor1';
    if (this.fireGlowLight) this.fireGlowLight.visible = loaded;
    if (this.livingLampLight) {
      this.livingLampLight.visible = loaded;
      this.livingLampLight.intensity = loaded ? 1.35 : 0;
    }
    if (this.upstairsLampLight) {
      this.upstairsLampLight.visible = loaded && this.cutawayFloor !== 'floor1';
      this.upstairsLampLight.intensity = (loaded && this.cutawayFloor !== 'floor1') ? 1.25 : 0;
    }
    if (this.porchLampLight) {
      this.porchLampLight.visible = loaded;
      this.porchLampLight.intensity = loaded ? 0.9 : 0;
    }
    if (this.garageShopLight) {
      this.garageShopLight.visible = loaded;
      this.garageShopLight.intensity = loaded ? 1.35 : 0;
    }
  }

  /**
   * Subtle animated fireplace ember flicker + smooth interactive door swing animations.
   */
  public update(elapsedSeconds: number, delta: number = 0.016): void {
    // Animate all interactive doors smoothly even when standing just outside the house
    const dt = Math.min(0.05, Math.max(0.001, delta));
    for (let i = 0; i < this.doors.length; i++) {
      const door = this.doors[i];
      const target = door.isOpen ? 1 : 0;
      if (Math.abs(door.progress - target) > 0.002) {
        const step = dt * (door.overheadPanels ? 1.45 : 3.4);
        if (door.progress < target) door.progress = Math.min(target, door.progress + step);
        else door.progress = Math.max(target, door.progress - step);
        const eased = door.progress * door.progress * (3 - 2 * door.progress);
        for (const p of door.pivots) {
          p.obj.rotation.y = p.closedY + (p.openY - p.closedY) * eased;
        }
        if (door.overheadPanels) {
          // Realistic 4-section roll-up garage door gliding up vertical track and curving onto ceiling rails
          for (const sec of door.overheadPanels) {
            const travel = eased * (sec.doorHeight + 0.16);
            const verticalClear = sec.railY - sec.closedY;
            if (travel <= verticalClear) {
              sec.obj.position.y = sec.closedY + travel;
              sec.obj.position.z = sec.closedZ;
              sec.obj.rotation.x = 0;
            } else {
              const over = travel - verticalClear;
              const bendT = Math.min(1, over / 0.62);
              const bendEase = bendT * bendT * (3 - 2 * bendT);
              sec.obj.position.y = sec.railY;
              sec.obj.position.z = sec.closedZ - over;
              sec.obj.rotation.x = -bendEase * (Math.PI * 0.5);
            }
          }
        }
      }
      // Toggle dynamic collision box so closed doors block walking & open doors let player pass
      if (door.progress < 0.35) {
        door.collider.minX = door.closedBounds.minX;
        door.collider.maxX = door.closedBounds.maxX;
        door.collider.minZ = door.closedBounds.minZ;
        door.collider.maxZ = door.closedBounds.maxZ;
        door.collider.minY = door.closedBounds.minY;
        door.collider.maxY = door.closedBounds.maxY;
      } else {
        door.collider.minY = -999;
        door.collider.maxY = -998;
      }
    }

    if (!this.interiorLoaded) return;
    if (this.fireGlowLight) {
      const flicker =
        Math.sin(elapsedSeconds * 8.3) * 0.14 +
        Math.sin(elapsedSeconds * 15.7) * 0.08 +
        Math.cos(elapsedSeconds * 4.1) * 0.06;
      this.fireGlowLight.intensity = 1.65 + flicker;
    }
    if (this.fireFlameMesh) {
      const s = 1.0 + Math.sin(elapsedSeconds * 11.4) * 0.12;
      this.fireFlameMesh.scale.set(1.0 + Math.sin(elapsedSeconds * 9.2) * 0.08, s, 1.0);
    }
  }

  /**
   * Toggles a house door open or closed by ID. Returns new open state, or null if not found.
   */
  public toggleDoor(doorId: string): { isOpen: boolean; label: string } | null {
    const door = this.doors.find((d) => d.id === doorId);
    if (!door) return null;
    door.isOpen = !door.isOpen;
    return { isOpen: door.isOpen, label: door.label };
  }

  public setDoorState(doorId: string, isOpen: boolean): boolean {
    const door = this.doors.find((d) => d.id === doorId);
    if (!door) return false;
    door.isOpen = isOpen;
    return true;
  }

  public getOpenDoorIds(): string[] {
    return this.doors.filter((d) => d.isOpen).map((d) => d.id);
  }

  /**
   * Finds the closest interactive door, seat, or bed within reach of the player.
   * Respects floor level so downstairs never prompts for upstairs beds/doors.
   */
  public findNearestInteractable(playerPos: THREE.Vector3): HouseInteractTarget | null {
    let best: HouseInteractTarget | null = null;
    let bestScore = Infinity;

    for (const door of this.doors) {
      if (Math.abs(playerPos.y - door.interactPos.y) > 1.65) continue;
      const d = Math.hypot(playerPos.x - door.interactPos.x, playerPos.z - door.interactPos.z);
      const radius = door.interactRadius ?? 1.75;
      if (d <= radius && d < bestScore) {
        bestScore = d;
        best = { type: 'door', id: door.id, label: door.label, isOpen: door.isOpen };
      }
    }

    for (const seat of this.seats) {
      if (Math.abs(playerPos.y - seat.floorY) > 1.45) continue;
      const d = Math.hypot(playerPos.x - seat.pos.x, playerPos.z - seat.pos.z);
      if (d <= seat.interactRadius && d * 1.05 < bestScore) {
        bestScore = d * 1.05;
        best = {
          type: seat.kind === 'sleep' ? 'sleep' : 'sit',
          id: seat.id,
          label: seat.label,
          seat
        };
      }
    }

    return best;
  }

  /**
   * Smart multi-story cutaway for TPP camera:
   * - 'none':   full exterior two-story house & attached garage with gabled roofs & chimney
   * - 'floor1': player on ground floor -> hides roofs + 2nd floor, softens front wall
   * - 'floor2': player upstairs -> hides main roof, keeps 2nd floor visible, softens upper front wall
   * - 'garage': player inside attached garage -> hides garage roof & softens garage front wall
   */
  public setCutaway(mode: 'none' | 'floor1' | 'floor2' | 'garage'): void {
    if (this.cutawayFloor === mode) return;
    this.cutawayFloor = mode;

    this.roofGroup.visible = mode === 'none' || mode === 'garage';
    this.garageRoofGroup.visible = mode === 'none' || mode === 'floor2';
    this.secondFloorGroup.visible = mode !== 'floor1';
    this.interior2Group.visible = this.interiorLoaded && mode !== 'floor1';

    if (this.northWall1Mat) {
      const fade1 = mode === 'floor1';
      this.northWall1Mat.transparent = fade1;
      this.northWall1Mat.opacity = fade1 ? 0.16 : 1.0;
      this.northWall1Mat.depthWrite = !fade1;
    }
    if (this.northWall2Mat) {
      const fade2 = mode === 'floor2';
      this.northWall2Mat.transparent = fade2;
      this.northWall2Mat.opacity = fade2 ? 0.16 : 1.0;
      this.northWall2Mat.depthWrite = !fade2;
    }
    if (this.garageNorthWallMat) {
      const fadeG = mode === 'garage' || mode === 'floor1';
      this.garageNorthWallMat.transparent = fadeG;
      this.garageNorthWallMat.opacity = fadeG ? 0.18 : 1.0;
      this.garageNorthWallMat.depthWrite = !fadeG;
    }
    if (this.upstairsLampLight) {
      const showUp = this.interiorLoaded && mode !== 'floor1';
      this.upstairsLampLight.visible = showUp;
      this.upstairsLampLight.intensity = showUp ? 1.25 : 0;
    }
  }

  /**
   * Returns exact ground/porch/garage/driveway/stair/2nd-floor/balcony height at (x, z), or null outside lot.
   */
  public getGroundHeight(x: number, z: number, currentY?: number): number | null {
    const b = this.bounds;

    // Attached Garage Interior Concrete Floor (x in [-17.8, -13.0], z in [-21.4, -14.8])
    if (x >= b.garageMinX && x <= b.garageMaxX && z >= b.garageMinZ && z <= b.garageMaxZ) {
      return b.garageFloorY;
    }

    // Concrete Driveway Apron connecting Garage Door (z = -14.8, y = 0.14) to Sidewalk (z = -11.1, y = 0.10)
    if (x >= b.drivewayMinX && x <= b.drivewayMaxX && z > b.garageMaxZ && z <= -11.1) {
      const t = (z - b.garageMaxZ) / (-11.1 - b.garageMaxZ);
      return b.garageFloorY + (0.10 - b.garageFloorY) * t;
    }

    // Sloped Street Curb Cut Ramp connecting Sidewalk (z = -11.1, y = 0.10) to Main Street (z = -9.5, y = 0.03)
    if (x >= b.drivewayMinX && x <= b.drivewayMaxX && z > -11.1 && z <= -9.5) {
      const t = (z - (-11.1)) / 1.6;
      return 0.10 + (0.03 - 0.10) * t;
    }

    // Rear garage side door concrete step pad
    if (x >= -16.6 && x <= -15.1 && z >= -22.15 && z < b.garageMinZ) {
      return 0.08;
    }

    // Front walkway connecting sidewalk (z = -11.0) to porch steps (z = -12.2)
    if (x >= -9.85 && x <= -8.15 && z >= -11.7 && z <= -10.9) {
      return 0.10;
    }
    // Front porch intermediate step (z = -12.2 .. -11.7)
    if (x >= -10.1 && x <= -7.9 && z >= -12.2 && z < -11.7) {
      return 0.12;
    }
    // Covered Front Veranda Porch deck (z = -14.2 .. -12.2)
    if (x >= -13.1 && x <= -4.9 && z >= b.maxZ && z < b.porchMaxZ) {
      // Check if standing on the 2nd-floor balcony above the porch
      if (
        currentY !== undefined &&
        currentY >= 2.25 &&
        x >= b.balcMinX && x <= b.balcMaxX &&
        z >= b.balcMinZ && z <= b.balcMaxZ
      ) {
        return b.floor2Y;
      }
      return b.floor1Y;
    }
    // Rear flagstone patio (z = -22.4 .. -21.4)
    if (x >= -10.6 && x <= -6.2 && z >= -22.4 && z < b.minZ) {
      return 0.08;
    }

    // Main House Interior Footprint
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
      // 1. Interior Hardwood Staircase (climbs continuously from z=-15.0 [0.16] -> z=-19.8 [3.14])
      if (x >= b.stairMinX - 0.08 && x <= b.stairMaxX && z >= b.stairEndZ && z <= b.stairStartZ + 0.15) {
        // If player is clearly underneath walking into the rear nook, keep on ground floor unless climbing
        if (currentY !== undefined && z < -18.2 && currentY < 1.15) {
          return b.floor1Y;
        }
        const t = Math.max(0, Math.min(1, (b.stairStartZ - z) / (b.stairStartZ - b.stairEndZ)));
        return b.floor1Y + t * (b.floor2Y - b.floor1Y);
      }

      // 2. Second Floor & Top Landing when elevated (y >= 2.15m)
      if (currentY !== undefined && currentY >= 2.15) {
        // Keep stairwell opening un-floored except right near the landing edge
        const inStairHole = x > b.stairMinX && x < b.stairMaxX && z > b.stairEndZ && z < b.stairStartZ + 0.25;
        if (!inStairHole) {
          return b.floor2Y;
        }
      }

      return b.floor1Y;
    }

    return null;
  }

  private buildHouse(): void {
    const sceneExtStart = this.scene.children.length;
    const b = this.bounds;
    const w = b.maxX - b.minX; // 8.0m
    const d = b.maxZ - b.minZ; // 7.2m
    const cx = 0.5 * (b.minX + b.maxX); // -9.0
    const cz = 0.5 * (b.minZ + b.maxZ); // -17.8
    const f1 = b.floor1Y; // 0.16
    const f2 = b.floor2Y; // 3.14
    const h1 = f2 - f1;   // 2.98
    const h2 = b.roofY - f2; // 2.66

    // --- Shared Procedural Materials ---
    const sidingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createClapboardTexture('#4A6455', 3, 2),
      roughness: 0.78
    });
    const sidingTallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createClapboardTexture('#4A6455', 2, 2),
      roughness: 0.78
    });
    this.northWall1Mat = sidingMat.clone();
    this.northWall2Mat = sidingMat.clone();
    this.garageNorthWallMat = sidingMat.clone();

    const creamTrimMat = new THREE.MeshStandardMaterial({ color: 0xf5efe6, roughness: 0.62 });
    const wainscotMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createWainscotWallTexture('#F6F0E6', '#E4DBCC', 3, 1),
      roughness: 0.80
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createStackedStoneTexture(3, 1),
      roughness: 0.88
    });
    const chimneyStoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createStackedStoneTexture(1, 5),
      roughness: 0.88
    });
    const oakFloorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createWoodPlankTexture('#8C633E', 4, 4),
      roughness: 0.58
    });
    const porchWoodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createWoodPlankTexture('#6B4F3A', 5, 2),
      roughness: 0.72
    });
    const kitchenTileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createKitchenTile(3, 2),
      roughness: 0.52
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createWoodPlankTexture('#462E1C', 2, 1),
      roughness: 0.55
    });
    const roofShingleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createRoofShingleTexture('#2C3642', 6, 4),
      roughness: 0.82
    });
    const shutterMat = new THREE.MeshStandardMaterial({ color: 0x1e2d3b, roughness: 0.65 });
    const doorWoodMat = new THREE.MeshStandardMaterial({ color: 0x6b1e23, roughness: 0.45 }); // Classic oxblood red front door
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a84e, roughness: 0.25, metalness: 0.85 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xb45c3c, roughness: 0.35, metalness: 0.75 });
    const flagstoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createCobbleTexture(2, 2),
      roughness: 0.85
    });
    const lawnMat = new THREE.MeshStandardMaterial({
      color: 0xeaf6d4,
      map: Textures.createGrassTexture(5, 4),
      bumpMap: Textures.createGrassBumpTexture(5, 4),
      bumpScale: 0.06,
      roughness: 0.90
    });
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x2f5d2f, roughness: 0.88 });
    this.glassMat = new THREE.MeshStandardMaterial({
      color: 0xd8eefc,
      roughness: 0.08,
      metalness: 0.22,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide
    });

    // --- 1. Unified Lot Lawn Pad (Main House + Attached Garage), Stacked-Stone Foundation & Yard ---
    const lotGrass = new THREE.Mesh(new THREE.BoxGeometry(13.8, 0.06, 11.4), lawnMat);
    lotGrass.position.set(-11.3, 0.01, -16.8);
    lotGrass.receiveShadow = true;
    this.scene.add(lotGrass);

    // Stacked-stone foundation plinth (sits cleanly below hardwood floor top to prevent Z-fighting)
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(w + 0.26, f1, d + 0.26), stoneMat);
    foundation.position.set(cx, (f1 * 0.5) - 0.05, cz);
    foundation.receiveShadow = true;
    foundation.castShadow = true;
    this.scene.add(foundation);

    // Ground Floor Hardwood Slab (top surface at y = 0.16)
    const floor1Slab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.08, d - 0.08), oakFloorMat);
    floor1Slab.position.set(cx, f1 - 0.04, cz);
    floor1Slab.receiveShadow = true;
    this.scene.add(floor1Slab);

    // Kitchen Floor Tile Inlay (South-West corner x in [-12.82, -9.2], z in [-21.22, -18.5])
    const kTile = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.012, 2.72), kitchenTileMat);
    kTile.position.set(-11.01, f1 + 0.004, -19.86);
    kTile.receiveShadow = true;
    this.scene.add(kTile);

    // Front Porch Deck, Stone Skirt, Steps & Flagstone Walk joining Main Street Sidewalk
    this.buildFrontPorchAndYard(
      f1, stoneMat, porchWoodMat, creamTrimMat, brassMat, flagstoneMat, hedgeMat, doorWoodMat
    );

    // Rear Flagstone Garden Patio, Privacy Hedge & Planters
    this.buildRearPatio(flagstoneMat, hedgeMat, darkWoodMat);

    // --- 2. Ground Floor Exterior Walls, Bay Window, Doorways & Exterior Trim ---
    this.buildGroundFloorShell(
      f1, h1, h2, w, sidingMat, sidingTallMat, wainscotMat, creamTrimMat, shutterMat, doorWoodMat, brassMat, stoneMat, chimneyStoneMat
    );

    // --- 3. Interior Ground Floor Rooms (Foyer, Fireplace Living Room, L-Kitchen, Dining Nook) ---
    this.buildGroundFloorInterior(f1, darkWoodMat, creamTrimMat, brassMat, stoneMat, oakFloorMat);

    // --- 4. Grand Walkable Interior Staircase (East Wall, climbs z=-15.0 -> z=-19.8) ---
    this.buildInteriorStaircase(f1, f2, darkWoodMat, creamTrimMat);

    // --- 5. Second Floor Slab (with Stairwell Cutout), Walls, Balcony & French Door ---
    this.buildSecondFloorStructure(f2, h2, oakFloorMat, creamTrimMat, sidingMat, wainscotMat, shutterMat, brassMat, porchWoodMat);

    // --- 6. Second Floor Furnishings (Master Four-Poster Bedroom, Study Alcove, Balcony Lounge) ---
    this.buildSecondFloorInterior(f2, darkWoodMat, creamTrimMat, brassMat);

    // --- 7. Pitched Gabled Slate Roof, Front Cross-Gable, Dormers, Chimney & Copper Gutters ---
    this.buildRoofAndChimney(b.roofY, roofShingleMat, creamTrimMat, sidingMat, chimneyStoneMat, copperMat, shutterMat);

    // --- 8. Attached Craftsman West Garage, Driveway, Overhead Carriage Door & Workshop Interior ---
    this.buildAttachedGarage(
      sidingMat, creamTrimMat, stoneMat, roofShingleMat, shutterMat, brassMat, copperMat, darkWoodMat, hedgeMat
    );

    // Batch static meshes across house & garage groups (preserving doors, fireplace flame & cutaway north walls)
    const dynamicObjs: THREE.Object3D[] = [];
    if (this.fireFlameMesh) dynamicObjs.push(this.fireFlameMesh);
    for (const d of this.doors) {
      for (const p of d.pivots) dynamicObjs.push(p.obj);
      if (d.overheadPanels) {
        for (const op of d.overheadPanels) dynamicObjs.push(op.obj);
      }
    }
    const cutawayMats = [this.northWall1Mat, this.northWall2Mat, this.garageNorthWallMat];
    const batchOpts = (prefix: string) => ({
      excludeObjects: dynamicObjs,
      excludeMaterials: cutawayMats,
      namePrefix: prefix
    });
    batchStaticMeshes(this.roofGroup, batchOpts('BatchedHouseRoof'));
    batchStaticMeshes(this.secondFloorGroup, batchOpts('BatchedHouseF2'));
    batchStaticMeshes(this.interior1Group, batchOpts('BatchedHouseInt1'));
    batchStaticMeshes(this.interior2Group, batchOpts('BatchedHouseInt2'));
    batchStaticMeshes(this.garageRoofGroup, batchOpts('BatchedHGasRoof'));
    batchStaticMeshes(this.garageInteriorGroup, batchOpts('BatchedHGasInt'));
    batchSceneAddedMeshes(this.scene, sceneExtStart, {
      excludeObjects: [
        this.roofGroup,
        this.secondFloorGroup,
        this.interior1Group,
        this.interior2Group,
        this.garageRoofGroup,
        this.garageInteriorGroup,
        ...dynamicObjs
      ],
      excludeMaterials: cutawayMats,
      namePrefix: 'BatchedHouseExt'
    });
  }

  private buildFrontPorchAndYard(
    f1: number,
    stoneMat: THREE.MeshStandardMaterial,
    porchWoodMat: THREE.MeshStandardMaterial,
    creamTrimMat: THREE.MeshStandardMaterial,
    brassMat: THREE.MeshStandardMaterial,
    flagstoneMat: THREE.MeshStandardMaterial,
    hedgeMat: THREE.MeshStandardMaterial,
    _doorWoodMat: THREE.MeshStandardMaterial
  ): void {
    const b = this.bounds;
    const pw = 8.2;
    const pd = 2.0; // z in [-14.2, -12.2]
    const pcx = -9.0;
    const pcz = -13.2;

    // Porch masonry base & wood plank deck
    const porchBase = new THREE.Mesh(new THREE.BoxGeometry(pw, f1 - 0.04, pd), stoneMat);
    porchBase.position.set(pcx, (f1 - 0.04) * 0.5, pcz);
    porchBase.receiveShadow = true;
    porchBase.castShadow = true;
    this.scene.add(porchBase);

    const porchDeck = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.06, 0.05, pd + 0.06), porchWoodMat);
    porchDeck.position.set(pcx, f1 - 0.025, pcz);
    porchDeck.receiveShadow = true;
    this.scene.add(porchDeck);

    // Front Porch Step (centered at x = -9.0, z = -12.2..-11.7)
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.09, 0.52), stoneMat);
    step.position.set(pcx, 0.045, -11.95);
    step.castShadow = true;
    step.receiveShadow = true;
    this.scene.add(step);

    // Flagstone garden walkway connecting porch step straight to Main Street sidewalk (z = -11.0)
    const walk = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.06, 0.95), flagstoneMat);
    walk.position.set(pcx, 0.04, -11.35);
    walk.receiveShadow = true;
    this.scene.add(walk);

    // Coir welcome mat in front of front door
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.025, 0.58),
      new THREE.MeshStandardMaterial({ color: 0x9a6b3e, roughness: 0.95 })
    );
    matMesh.position.set(pcx, f1 + 0.012, -13.78);
    this.scene.add(matMesh);

    // Craftsman Porch Columns (4 columns seated on tapered stacked-stone plinth piers)
    const colXs = [-12.92, -10.50, -7.50, -5.08];
    const porchRoofY = 3.04;
    colXs.forEach((cx) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.92, 0.38), stoneMat);
      pier.position.set(cx, f1 + 0.46, -12.38);
      pier.castShadow = true;
      pier.receiveShadow = true;
      this.scene.add(pier);

      const pierCap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.07, 0.44), creamTrimMat);
      pierCap.position.set(cx, f1 + 0.955, -12.38);
      this.scene.add(pierCap);

      const postH = porchRoofY - (f1 + 0.99);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.20, postH, 0.20), creamTrimMat);
      post.position.set(cx, f1 + 0.99 + postH * 0.5, -12.38);
      post.castShadow = true;
      this.scene.add(post);

      this.colliders.push({
        minX: cx - 0.20, maxX: cx + 0.20, minZ: -12.58, maxZ: -12.18, maxY: 3.1
      });
    });

    // Porch Balustrades (Left wing -12.92..-10.50 and Right wing -7.50..-5.08, leaving center entry wide open!)
    const addRailSpan = (x1: number, x2: number, z: number) => {
      const len = x2 - x1;
      const mid = 0.5 * (x1 + x2);
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.09), creamTrimMat);
      topRail.position.set(mid, f1 + 0.88, z);
      topRail.castShadow = true;
      this.scene.add(topRail);

      const botRail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.08), creamTrimMat);
      botRail.position.set(mid, f1 + 0.16, z);
      this.scene.add(botRail);

      const count = Math.floor(len / 0.24);
      for (let i = 1; i < count; i++) {
        const bx = x1 + (i / count) * len;
        const bal = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.70, 0.04), creamTrimMat);
        bal.position.set(bx, f1 + 0.52, z);
        this.scene.add(bal);
      }
      this.colliders.push({ minX: x1, maxX: x2, minZ: z - 0.12, maxZ: z + 0.12, maxY: 1.4 });
    };
    addRailSpan(-12.75, -10.68, -12.38);
    addRailSpan(-7.32, -5.25, -12.38);

    // Side return railings (East & West porch ends)
    [-12.92, -5.08].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 1.75), creamTrimMat);
      rail.position.set(rx, f1 + 0.88, -13.3);
      this.scene.add(rail);
      for (let z = -14.0; z <= -12.6; z += 0.28) {
        const bal = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.72, 0.04), creamTrimMat);
        bal.position.set(rx, f1 + 0.52, z);
        this.scene.add(bal);
      }
      this.colliders.push({ minX: rx - 0.1, maxX: rx + 0.1, minZ: -14.2, maxZ: -12.38, maxY: 1.4 });
    });

    // Porch Roof Fascia Header & Veranda Ceiling (acts as base under 2nd-floor balcony)
    const porchBeam = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.3, 0.22, pd + 0.25), creamTrimMat);
    porchBeam.position.set(pcx, porchRoofY + 0.02, pcz + 0.05);
    porchBeam.castShadow = true;
    porchBeam.receiveShadow = true;
    this.secondFloorGroup.add(porchBeam);

    // Fluted porch overhang roof wings outside the center balcony
    const wingRoofMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createRoofShingleTexture('#2C3642', 3, 2),
      roughness: 0.82
    });
    [[-11.82, 2.65], [-6.18, 2.65]].forEach(([wx, ww]) => {
      const slope = new THREE.Mesh(new THREE.BoxGeometry(ww, 0.12, pd + 0.45), wingRoofMat);
      slope.position.set(wx, porchRoofY + 0.32, pcz + 0.08);
      slope.rotation.x = 0.22;
      slope.castShadow = true;
      slope.receiveShadow = true;
      this.secondFloorGroup.add(slope);
    });

    // Warm Brass Carriage Lanterns flanking the Front Door
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4, emissive: 0xf59e0b, emissiveIntensity: 1.4, roughness: 0.2
    });
    [-10.05, -7.95].forEach((lx) => {
      const mount = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.20, 0.06), brassMat);
      mount.position.set(lx, f1 + 1.85, b.maxZ + 0.05);
      this.scene.add(mount);
      const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.16), bulbMat);
      lantern.position.set(lx, f1 + 1.80, b.maxZ + 0.16);
      this.scene.add(lantern);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.10, 4), brassMat);
      cap.position.set(lx, f1 + 1.98, b.maxZ + 0.16);
      cap.rotation.y = Math.PI / 4;
      this.scene.add(cap);
    });
    this.porchLampLight = new VirtualPointLight(0xffcf87, 0.9, 8.0, 1.8);
    this.porchLampLight.position.set(pcx, f1 + 2.2, -13.2);
    this.scene.add(this.porchLampLight);

    // Classic Wooden Porch Adirondack Chair (East Porch Wing)
    this.addArmchair(this.scene, -6.25, f1, -13.35, 0.35, 0x3b5c49, 0x6b4f3a);
    this.seats.push({
      id: 'seat_porch_chair',
      label: 'Porch Chair',
      kind: 'sit',
      pos: new THREE.Vector3(-6.25, f1, -13.35),
      exitPos: new THREE.Vector3(-6.95, f1, -13.35),
      yaw: 0.35,
      floorY: f1,
      seatHeight: 0.40,
      interactRadius: 1.35
    });

    // Flanking Terracotta Potted Ferns at Porch Entrance
    this.addPottedPlant(this.scene, -10.22, f1, -12.78, 0.72);
    this.addPottedPlant(this.scene, -7.78, f1, -12.78, 0.72);

    // Low White Picket Fence framing Front Yard (z = -11.98) — fragile destructible wood!
    const addFenceRun = (x1: number, x2: number) => {
      const len = x2 - x1;
      const mid = 0.5 * (x1 + x2);
      const fenceGrp = new THREE.Group();
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.04), creamTrimMat);
      r1.position.set(mid, 0.24, -11.98);
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.04), creamTrimMat);
      r2.position.set(mid, 0.52, -11.98);
      fenceGrp.add(r1, r2);
      for (let x = x1; x <= x2 + 0.01; x += 0.22) {
        const picket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.66, 0.03), creamTrimMat);
        picket.position.set(x, 0.34, -11.98);
        picket.castShadow = true;
        fenceGrp.add(picket);
      }
      this.scene.add(fenceGrp);
      const fenceCol: BoundingBox2D = { minX: x1 - 0.05, maxX: x2 + 0.05, minZ: -12.12, maxZ: -11.84, maxY: 0.9 };
      this.colliders.push(fenceCol);
      this.fences?.registerFence({
        group: fenceGrp,
        collider: fenceCol,
        woodColor: 0xf5efe6,
        maxHp: 2,
        breakSpeedMps: 2.0
      });
      // Corner garden bush behind fence
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 7), hedgeMat);
      bush.scale.set(1.25, 0.78, 0.75);
      bush.position.set(mid, 0.32, -12.16);
      bush.castShadow = true;
      this.scene.add(bush);
    };
    addFenceRun(-13.35, -10.45);
    addFenceRun(-7.55, -4.65);

    // Brass Curbside Mailbox beside walkway
    const mbPost = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.92, 0.10), creamTrimMat);
    mbPost.position.set(-7.68, 0.46, -11.42);
    mbPost.castShadow = true;
    this.scene.add(mbPost);
    const mbBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.22, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.6 })
    );
    mbBox.position.set(-7.68, 0.96, -11.42);
    mbBox.castShadow = true;
    this.scene.add(mbBox);
    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.14, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 })
    );
    flag.position.set(-7.55, 1.00, -11.35);
    this.scene.add(flag);

    // Address Plaque "42" mounted cleanly beside front door
    const plaqueMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createStorefrontSignTexture('42 HAWTHORNE', 'RESIDENCE', '#1E293B', '#FDE68A'),
      roughness: 0.4
    });
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.24, 0.04), plaqueMat);
    plaque.position.set(-10.12, f1 + 1.48, b.maxZ + 0.04);
    this.scene.add(plaque);
  }

  private buildRearPatio(
    flagstoneMat: THREE.MeshStandardMaterial,
    hedgeMat: THREE.MeshStandardMaterial,
    darkWoodMat: THREE.MeshStandardMaterial
  ): void {
    const patio = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.08, 1.05), flagstoneMat);
    patio.position.set(-8.4, 0.04, -21.92);
    patio.receiveShadow = true;
    this.scene.add(patio);

    // Rear trimmed cedar hedge framing back garden
    [-11.8, -5.8].forEach((hx) => {
      const h = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.92, 0.55), hedgeMat);
      h.position.set(hx, 0.46, -22.2);
      h.castShadow = true;
      h.receiveShadow = true;
      this.scene.add(h);
      this.colliders.push({ minX: hx - 1.35, maxX: hx + 1.35, minZ: -22.5, maxZ: -21.9, maxY: 1.2 });
    });

    // Raised wooden flower planter boxes with blooming geraniums
    const bloomColors = [0xe11d48, 0xf472b6, 0xfbbf24, 0xfb7185];
    [-10.2, -6.6].forEach((px, idx) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 0.38), darkWoodMat);
      box.position.set(px, 0.17, -21.68);
      box.castShadow = true;
      this.scene.add(box);
      for (let i = 0; i < 4; i++) {
        const bush = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 7, 6),
          new THREE.MeshStandardMaterial({ color: bloomColors[(i + idx) % bloomColors.length], roughness: 0.7 })
        );
        bush.position.set(px - 0.32 + i * 0.21, 0.39, -21.68);
        this.scene.add(bush);
      }
    });
  }

  private buildGroundFloorShell(
    f1: number,
    h1: number,
    h2: number,
    w: number,
    sidingMat: THREE.MeshStandardMaterial,
    _sidingTallMat: THREE.MeshStandardMaterial,
    wainscotMat: THREE.MeshStandardMaterial,
    creamTrimMat: THREE.MeshStandardMaterial,
    shutterMat: THREE.MeshStandardMaterial,
    doorWoodMat: THREE.MeshStandardMaterial,
    brassMat: THREE.MeshStandardMaterial,
    stoneMat: THREE.MeshStandardMaterial,
    chimneyStoneMat: THREE.MeshStandardMaterial
  ): void {
    const b = this.bounds;
    const t = 0.22; // wall thickness

    // Helper: create solid dual-face wall segment (exterior siding + interior cream wainscot)
    const addDualWallX = (
      x1: number, x2: number, zCenter: number, yBot: number, height: number,
      extMat: THREE.MeshStandardMaterial, extSignZ: number, target: THREE.Object3D, addCol: boolean
    ) => {
      const len = x2 - x1;
      const midX = 0.5 * (x1 + x2);
      const midY = yBot + height * 0.5;
      const ext = new THREE.Mesh(new THREE.BoxGeometry(len, height, t * 0.55), extMat);
      ext.position.set(midX, midY, zCenter + extSignZ * (t * 0.22));
      ext.castShadow = true;
      ext.receiveShadow = true;
      target.add(ext);

      const int = new THREE.Mesh(new THREE.BoxGeometry(len, height, t * 0.45), extMat === this.northWall1Mat ? this.northWall1Mat : wainscotMat);
      int.position.set(midX, midY, zCenter - extSignZ * (t * 0.26));
      int.receiveShadow = true;
      target.add(int);

      if (addCol) {
        this.colliders.push({ minX: x1, maxX: x2, minZ: zCenter - 0.16, maxZ: zCenter + 0.16, maxY: yBot + height - 0.1 });
      }
    };

    const addDualWallZ = (
      xCenter: number, z1: number, z2: number, yBot: number, height: number,
      extMat: THREE.MeshStandardMaterial, extSignX: number, target: THREE.Object3D, addCol: boolean
    ) => {
      const len = z2 - z1;
      const midZ = 0.5 * (z1 + z2);
      const midY = yBot + height * 0.5;
      const ext = new THREE.Mesh(new THREE.BoxGeometry(t * 0.55, height, len), extMat);
      ext.position.set(xCenter + extSignX * (t * 0.22), midY, midZ);
      ext.castShadow = true;
      ext.receiveShadow = true;
      target.add(ext);

      const int = new THREE.Mesh(new THREE.BoxGeometry(t * 0.45, height, len), wainscotMat);
      int.position.set(xCenter - extSignX * (t * 0.26), midY, midZ);
      int.receiveShadow = true;
      target.add(int);

      if (addCol) {
        this.colliders.push({ minX: xCenter - 0.16, maxX: xCenter + 0.16, minZ: z1, maxZ: z2, maxY: yBot + height - 0.1 });
      }
    };

    // --- A. NORTH FRONT WALL (z = -14.2) with Front Door [-9.75, -8.25], Bay Window [-12.2, -10.4], East Window [-7.2, -5.6] ---
    const nz = b.maxZ - 0.11;
    addDualWallX(-13.0, -12.2, nz, f1, h1, this.northWall1Mat, 1, this.scene, true);
    addDualWallX(-10.4, -9.75, nz, f1, h1, this.northWall1Mat, 1, this.scene, true);
    addDualWallX(-8.25, -7.2, nz, f1, h1, this.northWall1Mat, 1, this.scene, true);
    addDualWallX(-5.6, -5.0, nz, f1, h1, this.northWall1Mat, 1, this.scene, true);

    // Front Door header & grand paneled oxblood door (swung ajar 55° inward!)
    addDualWallX(-9.75, -8.25, nz, f1 + 2.32, h1 - 2.32, this.northWall1Mat, 1, this.scene, false);
    this.addEntryDoorTrim(-9.0, f1, nz + 0.12, 1.50, 2.32, creamTrimMat);

    // Hinged Front Door Slab (hinge at x = -9.68, swung inward so player strolls straight through!)
    const fDoorPivot = new THREE.Group();
    fDoorPivot.position.set(-9.68, f1, nz - 0.02);
    fDoorPivot.rotation.y = 0;
    const fDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.06, 2.26, 0.07), doorWoodMat);
    fDoorLeaf.position.set(0.53, 1.13, 0);
    fDoorLeaf.castShadow = true;
    const fDoorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.08), this.glassMat);
    fDoorGlass.position.set(0.53, 1.58, 0);
    const fDoorKnob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), brassMat);
    fDoorKnob.position.set(0.94, 1.05, 0.06);
    const fDoorKnocker = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 14), brassMat);
    fDoorKnocker.position.set(0.53, 1.12, 0.05);
    fDoorPivot.add(fDoorLeaf, fDoorGlass, fDoorKnob, fDoorKnocker);
    this.scene.add(fDoorPivot);
    const frontDoorCol: BoundingBox2D = { minX: -9.75, maxX: -8.25, minZ: nz - 0.16, maxZ: nz + 0.16, maxY: f1 + 2.4 };
    this.colliders.push(frontDoorCol);
    this.doors.push({
      id: 'door_front',
      label: 'Front Door',
      pivots: [{ obj: fDoorPivot, closedY: 0, openY: -1.18 }],
      interactPos: new THREE.Vector3(-9.0, f1, nz),
      collider: frontDoorCol,
      closedBounds: { minX: -9.75, maxX: -8.25, minZ: nz - 0.16, maxZ: nz + 0.16, maxY: f1 + 2.4 },
      isOpen: false,
      progress: 0
    });

    // Front Door Sidelight transom frame (right side glass strip filling 1.5m opening gracefully)
    const sideLight = new THREE.Mesh(new THREE.BoxGeometry(0.34, 2.24, 0.05), this.glassMat);
    sideLight.position.set(-8.42, f1 + 1.12, nz);
    this.scene.add(sideLight);

    // Bay Window (Living Room North-West, x in [-12.2, -10.4])
    addDualWallX(-12.2, -10.4, nz, f1, 0.68, this.northWall1Mat, 1, this.scene, true);
    addDualWallX(-12.2, -10.4, nz, f1 + 2.28, h1 - 2.28, this.northWall1Mat, 1, this.scene, false);
    this.addFramedWindowX(-11.3, f1 + 0.68, nz, 1.80, 1.60, creamTrimMat, shutterMat, true);

    // Front East Window (x in [-7.2, -5.6])
    addDualWallX(-7.2, -5.6, nz, f1, 0.86, this.northWall1Mat, 1, this.scene, true);
    addDualWallX(-7.2, -5.6, nz, f1 + 2.24, h1 - 2.24, this.northWall1Mat, 1, this.scene, false);
    this.addFramedWindowX(-6.4, f1 + 0.86, nz, 1.60, 1.38, creamTrimMat, shutterMat, true);

    // --- B. SOUTH REAR WALL (z = -21.4) with Back Door [-8.75, -7.45], Kitchen Window [-11.8, -10.0], Dining Window [-6.8, -5.6] ---
    const sz = b.minZ + 0.11;
    addDualWallX(-13.0, -11.8, sz, f1, h1, sidingMat, -1, this.scene, true);
    addDualWallX(-10.0, -8.75, sz, f1, h1, sidingMat, -1, this.scene, true);
    addDualWallX(-7.45, -6.8, sz, f1, h1, sidingMat, -1, this.scene, true);
    addDualWallX(-5.6, -5.0, sz, f1, h1, sidingMat, -1, this.scene, true);

    // Back Garden Door (swung ajar inward!)
    addDualWallX(-8.75, -7.45, sz, f1 + 2.24, h1 - 2.24, sidingMat, -1, this.scene, false);
    this.addEntryDoorTrim(-8.1, f1, sz - 0.12, 1.30, 2.24, creamTrimMat);
    const bDoorPivot = new THREE.Group();
    bDoorPivot.position.set(-8.68, f1, sz + 0.02);
    bDoorPivot.rotation.y = 0;
    const bDoor = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.18, 0.06), creamTrimMat);
    bDoor.position.set(0.59, 1.09, 0);
    const bDoorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.15, 0.07), this.glassMat);
    bDoorGlass.position.set(0.59, 1.48, 0);
    const bKnob = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), brassMat);
    bKnob.position.set(1.06, 1.02, 0.05);
    bDoorPivot.add(bDoor, bDoorGlass, bKnob);
    this.scene.add(bDoorPivot);
    const backDoorCol: BoundingBox2D = { minX: -8.75, maxX: -7.45, minZ: sz - 0.16, maxZ: sz + 0.16, maxY: f1 + 2.3 };
    this.colliders.push(backDoorCol);
    this.doors.push({
      id: 'door_back',
      label: 'Back Garden Door',
      pivots: [{ obj: bDoorPivot, closedY: 0, openY: 1.05 }],
      interactPos: new THREE.Vector3(-8.1, f1, sz),
      collider: backDoorCol,
      closedBounds: { minX: -8.75, maxX: -7.45, minZ: sz - 0.16, maxZ: sz + 0.16, maxY: f1 + 2.3 },
      isOpen: false,
      progress: 0
    });

    // Kitchen & Dining Rear Windows
    addDualWallX(-11.8, -10.0, sz, f1, 0.98, sidingMat, -1, this.scene, true);
    addDualWallX(-11.8, -10.0, sz, f1 + 2.24, h1 - 2.24, sidingMat, -1, this.scene, false);
    this.addFramedWindowX(-10.9, f1 + 0.98, sz, 1.80, 1.26, creamTrimMat, shutterMat, false);

    addDualWallX(-6.8, -5.6, sz, f1, 0.92, sidingMat, -1, this.scene, true);
    addDualWallX(-6.8, -5.6, sz, f1 + 2.24, h1 - 2.24, sidingMat, -1, this.scene, false);
    this.addFramedWindowX(-6.2, f1 + 0.92, sz, 1.20, 1.32, creamTrimMat, shutterMat, false);

    // --- C. WEST SHARED WALL (x = -13.0) connecting Main House to Attached Garage ---
    // Interior connecting door opening at z in [-18.6, -17.5], y in [f1, f1 + 2.18]
    const wx = b.minX + 0.11;
    addDualWallZ(wx, -21.4, -18.6, f1, h1, sidingMat, -1, this.scene, true);
    addDualWallZ(wx, -17.5, -14.2, f1, h1, sidingMat, -1, this.scene, true);
    addDualWallZ(wx, -18.6, -17.5, f1 + 2.18, h1 - 2.18, sidingMat, -1, this.scene, false);

    // Trim & interactive fire-rated Interior Garage Connecting Door (CLOSED by default!)
    const igCasingL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.18, 0.08), creamTrimMat);
    igCasingL.position.set(wx, f1 + 1.09, -18.6);
    const igCasingR = igCasingL.clone();
    igCasingR.position.z = -17.5;
    const igHeader = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 1.24), creamTrimMat);
    igHeader.position.set(wx, f1 + 2.24, -18.05);
    this.scene.add(igCasingL, igCasingR, igHeader);

    const gConnPivot = new THREE.Group();
    gConnPivot.position.set(wx - 0.04, f1, -18.58);
    gConnPivot.rotation.y = 0;
    const gConnLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.14, 1.04), creamTrimMat);
    gConnLeaf.position.set(0, 1.07, 0.52);
    gConnLeaf.castShadow = true;
    const gConnKnobL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), brassMat);
    gConnKnobL.position.set(0.06, 0.98, 0.92);
    const gConnKnobR = gConnKnobL.clone();
    gConnKnobR.position.x = -0.06;
    gConnPivot.add(gConnLeaf, gConnKnobL, gConnKnobR);
    this.scene.add(gConnPivot);

    const gConnCol: BoundingBox2D = { minX: wx - 0.18, maxX: wx + 0.18, minZ: -18.6, maxZ: -17.5, maxY: f1 + 2.3 };
    this.colliders.push(gConnCol);
    this.doors.push({
      id: 'door_garage_interior',
      label: 'Garage Interior Door',
      pivots: [{ obj: gConnPivot, closedY: 0, openY: Math.PI * 0.56 }], // Swings neatly into attached garage
      interactPos: new THREE.Vector3(wx, f1, -18.05),
      interactRadius: 1.65,
      collider: gConnCol,
      closedBounds: { minX: wx - 0.18, maxX: wx + 0.18, minZ: -18.6, maxZ: -17.5, maxY: f1 + 2.3 },
      isOpen: false,
      progress: 0
    });

    // Shallow Flush Stacked-Stone Chimney Breast Pilaster inside Attached Garage (leaves full bay width!)
    const chimBase = new THREE.Mesh(new THREE.BoxGeometry(0.28, h1 + f1, 1.56), chimneyStoneMat);
    chimBase.position.set(b.minX - 0.12, (h1 + f1) * 0.5, -16.1);
    chimBase.castShadow = true;
    chimBase.receiveShadow = true;
    this.scene.add(chimBase);
    this.colliders.push({ minX: b.minX - 0.28, maxX: b.minX + 0.05, minZ: -16.92, maxZ: -15.28, maxY: 6.0 });

    // --- D. EAST WALL (x = -5.0) with Stairwell Tall Window [-18.9, -17.1] ---
    const ex = b.maxX - 0.11;
    addDualWallZ(ex, -21.4, -18.8, f1, h1, sidingMat, 1, this.scene, true);
    addDualWallZ(ex, -17.2, -14.2, f1, h1, sidingMat, 1, this.scene, true);
    addDualWallZ(ex, -18.8, -17.2, f1, 0.90, sidingMat, 1, this.scene, true);
    addDualWallZ(ex, -18.8, -17.2, f1 + 2.30, h1 - 2.30, sidingMat, 1, this.scene, false);
    this.addFramedWindowZ(ex, f1 + 0.90, -18.0, 1.60, 1.40, creamTrimMat, shutterMat);

    // Classic Corner Cream Pilaster Trim Boards
    [[b.minX, b.minZ], [b.maxX, b.minZ], [b.minX, b.maxZ], [b.maxX, b.maxZ]].forEach(([px, pz]) => {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.28, h1 + h2 + 0.08, 0.28), creamTrimMat);
      pilaster.position.set(px, f1 + (h1 + h2) * 0.5, pz);
      pilaster.castShadow = true;
      this.scene.add(pilaster);
    });

    // Subtle stone wainscot accent skirt on front porch wall
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.36, 0.08), stoneMat);
    skirt.position.set(-9.0, f1 + 0.18, b.maxZ + 0.04);
    this.scene.add(skirt);
  }

  private buildGroundFloorInterior(
    f1: number,
    darkWoodMat: THREE.MeshStandardMaterial,
    creamTrimMat: THREE.MeshStandardMaterial,
    brassMat: THREE.MeshStandardMaterial,
    stoneMat: THREE.MeshStandardMaterial,
    oakFloorMat: THREE.MeshStandardMaterial
  ): void {
    const g = this.interior1Group;

    // --- 1. LIVING ROOM (West-North Zone) ---
    // Stacked-stone wood-burning fireplace on West wall (x = -12.55, z = -16.1)
    const fpGroup = new THREE.Group();
    fpGroup.position.set(-12.56, f1, -16.1);
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.12, 1.85), stoneMat);
    hearth.position.set(0.18, 0.06, 0);
    hearth.receiveShadow = true;
    fpGroup.add(hearth);
    const fpBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.42, 1.56), stoneMat);
    fpBack.position.set(0, 0.72, 0);
    fpBack.castShadow = true;
    fpGroup.add(fpBack);
    const firebox = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.72, 0.86),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.95 })
    );
    firebox.position.set(0.14, 0.44, 0);
    fpGroup.add(firebox);
    // Glowing logs & animated ember flame
    const logMat = new THREE.MeshStandardMaterial({ color: 0x3f2414, roughness: 0.9 });
    [-0.14, 0.14].forEach((lz, i) => {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.56, 7), logMat);
      log.rotation.x = Math.PI / 2;
      log.rotation.z = i === 0 ? 0.25 : -0.22;
      log.position.set(0.16, 0.18, lz);
      fpGroup.add(log);
    });
    this.fireFlameMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.36, 7),
      new THREE.MeshStandardMaterial({
        color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.9, roughness: 0.3, transparent: true, opacity: 0.9
      })
    );
    this.fireFlameMesh.position.set(0.17, 0.34, 0);
    fpGroup.add(this.fireFlameMesh);

    const mantel = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 1.88), darkWoodMat);
    mantel.position.set(0.06, 1.48, 0);
    mantel.castShadow = true;
    fpGroup.add(mantel);

    // Antique mantle clock & candlesticks
    const clock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.24), darkWoodMat);
    clock.position.set(0.14, 1.66, 0);
    const clockFace = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 0.02, 14),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 })
    );
    clockFace.rotation.z = Math.PI / 2;
    clockFace.position.set(0.22, 1.66, 0);
    fpGroup.add(clock, clockFace);
    [-0.64, 0.64].forEach((cz) => {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.055, 0.24, 10), brassMat);
      stick.position.set(0.14, 1.66, cz);
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), creamTrimMat);
      candle.position.set(0.14, 1.85, cz);
      fpGroup.add(stick, candle);
    });
    g.add(fpGroup);
    this.colliders.push({ minX: -12.9, maxX: -12.1, minZ: -17.0, maxZ: -15.2, maxY: 2.2 });

    // Framed Landscape Painting hanging above fireplace mantel
    this.addPaintingZ(g, -12.74, f1 + 2.15, -16.1, 1.24, 0.86, 'meadow', brassMat, 1);

    // Fireplace warm orange flickering light
    this.fireGlowLight = new VirtualPointLight(0xff9442, 1.65, 8.5, 1.6);
    this.fireGlowLight.position.set(-11.8, f1 + 0.72, -16.1);
    g.add(this.fireGlowLight);

    // Ornate Burgundy Persian Area Rug under seating group
    const rugTex = Textures.createPersianRugTexture('#7F1D1D', '#D97706');
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(2.55, 0.02, 2.95),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: rugTex, roughness: 0.94 })
    );
    rug.position.set(-11.0, f1 + 0.012, -16.1);
    rug.receiveShadow = true;
    g.add(rug);

    // Tufted Navy Velvet 3-Seat Sofa facing the fireplace (centered x = -10.35, z = -16.1)
    this.addSofa(g, -10.32, f1, -16.1, -Math.PI / 2, 0x1e3a5f, darkWoodMat);
    this.colliders.push({ minX: -10.78, maxX: -9.88, minZ: -17.22, maxZ: -14.98, maxY: 1.5 });
    [
      { id: 'seat_sofa_l', label: 'Living Room Sofa', z: -16.65 },
      { id: 'seat_sofa_c', label: 'Living Room Sofa', z: -16.10 },
      { id: 'seat_sofa_r', label: 'Living Room Sofa', z: -15.55 }
    ].forEach((s) => {
      this.seats.push({
        id: s.id,
        label: s.label,
        kind: 'sit',
        pos: new THREE.Vector3(-10.38, f1, s.z),
        exitPos: new THREE.Vector3(-9.48, f1, s.z),
        yaw: -Math.PI / 2,
        floorY: f1,
        seatHeight: 0.42,
        interactRadius: 1.45
      });
    });

    // Oak Coffee Table with Art Book, Brass Tray & Ceramic Teapot
    const ct = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.07, 1.22), darkWoodMat);
    ct.position.set(-11.42, f1 + 0.44, -16.1);
    ct.castShadow = true;
    ct.receiveShadow = true;
    g.add(ct);
    [[-0.25, -0.50], [0.25, -0.50], [-0.25, 0.50], [0.25, 0.50]].forEach(([dx, dz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.06), darkWoodMat);
      leg.position.set(-11.42 + dx, f1 + 0.21, -16.1 + dz);
      g.add(leg);
    });
    const book = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.04, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.65 })
    );
    book.position.set(-11.42, f1 + 0.495, -16.32);
    book.rotation.y = 0.22;
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.02, 16), brassMat);
    tray.position.set(-11.42, f1 + 0.485, -15.86);
    const teapot = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.3 })
    );
    teapot.position.set(-11.42, f1 + 0.57, -15.86);
    g.add(book, tray, teapot);
    this.colliders.push({ minX: -11.78, maxX: -11.06, minZ: -16.74, maxZ: -15.46, maxY: 1.2 });

    // Bay Window Built-in Cushioned Seat (North-West window)
    const seatBase = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.48, 0.54), creamTrimMat);
    seatBase.position.set(-11.3, f1 + 0.24, -14.62);
    const cushion = new THREE.Mesh(
      new THREE.BoxGeometry(1.80, 0.09, 0.50),
      new THREE.MeshStandardMaterial({ color: 0x3b6e5c, roughness: 0.85 })
    );
    cushion.position.set(-11.3, f1 + 0.525, -14.62);
    g.add(seatBase, cushion);
    this.colliders.push({ minX: -12.25, maxX: -10.35, minZ: -14.92, maxZ: -14.32, maxY: 1.2 });

    // Brass Floor Reading Lamp & Corner Potted Fiddle-Leaf Tree
    this.addFloorLamp(g, -10.18, f1, -14.68, brassMat);
    this.addPottedPlant(g, -12.42, f1, -14.68, 0.96);

    // Tall Built-in Bookshelf placed neatly against the Foyer Stair Wall (keeps West garage doorway clear!)
    this.addBookshelf(g, -6.78, f1, -17.15, -Math.PI / 2, darkWoodMat);
    this.colliders.push({ minX: -7.02, maxX: -6.54, minZ: -17.8, maxZ: -16.5, maxY: 2.4 });

    // --- 2. FOYER (Entry Area inside Front Door) ---
    const runner = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.02, 2.35),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: Textures.createPersianRugTexture('#1E3A5F', '#D97706'), roughness: 0.95 })
    );
    runner.position.set(-8.95, f1 + 0.012, -15.65);
    runner.receiveShadow = true;
    g.add(runner);

    // Wooden Coat Rack beside front door (x = -7.65, z = -14.62)
    const rackPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.72, 8), darkWoodMat);
    rackPole.position.set(-7.62, f1 + 0.86, -14.62);
    const rackBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.08, 12), darkWoodMat);
    rackBase.position.set(-7.62, f1 + 0.04, -14.62);
    const hat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.19, 0.11, 10),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 })
    );
    hat.position.set(-7.52, f1 + 1.66, -14.62);
    hat.rotation.z = -0.35;
    g.add(rackPole, rackBase, hat);

    // Living Room Ambient Warm Ceiling Light & Brass Chandelier Base
    this.livingLampLight = new VirtualPointLight(0xffe4b5, 1.35, 12.0, 1.5);
    this.livingLampLight.position.set(-9.5, f1 + 2.58, -16.8);
    g.add(this.livingLampLight);

    // --- 3. KITCHEN (South-West Corner: L-Counter, Range Stove, Sink, Retro Fridge, Breakfast Island) ---
    const graniteMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28, metalness: 0.25 });
    const cabinetMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd1, roughness: 0.58 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.82 });

    // South counter run (x in [-12.75, -9.2], z = -20.88)
    const counterS = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.88, 0.68), cabinetMat);
    counterS.position.set(-10.97, f1 + 0.44, -20.88);
    counterS.castShadow = true;
    counterS.receiveShadow = true;
    g.add(counterS);
    const topS = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.06, 0.74), graniteMat);
    topS.position.set(-10.97, f1 + 0.91, -20.88);
    topS.receiveShadow = true;
    g.add(topS);
    this.colliders.push({ minX: -12.82, maxX: -9.15, minZ: -21.30, maxZ: -20.48, maxY: 1.6 });

    // Upper Shaker Wall Cabinets flanking kitchen window
    [-12.22, -9.62].forEach((ux) => {
      const upCab = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.78, 0.36), cabinetMat);
      upCab.position.set(ux, f1 + 2.04, -21.02);
      upCab.castShadow = true;
      g.add(upCab);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), brassMat);
      knob.position.set(ux, f1 + 1.76, -20.82);
      g.add(knob);
    });

    // Recessed Stainless Sink & Curved Gooseneck Faucet (x = -10.85, z = -20.86)
    const sinkBasin = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.46), steelMat);
    sinkBasin.position.set(-10.85, f1 + 0.93, -20.86);
    const faucet = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.015, 6, 12, Math.PI), steelMat);
    faucet.position.set(-10.85, f1 + 1.07, -21.05);
    faucet.rotation.y = Math.PI / 2;
    g.add(sinkBasin, faucet);

    // 4-Burner Vintage Range Stove, Skillet, Kettle & Range Hood (x = -11.95, z = -20.88)
    const stove = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.90, 0.72), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.6 }));
    stove.position.set(-11.95, f1 + 0.45, -20.86);
    g.add(stove);
    const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), brassMat);
    kettle.position.set(-11.78, f1 + 1.00, -20.78);
    const skillet = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.04, 12), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.7 }));
    skillet.position.set(-12.12, f1 + 0.95, -20.92);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.24, 0.56), steelMat);
    hood.position.set(-11.95, f1 + 1.88, -20.92);
    g.add(kettle, skillet, hood);

    // Retro Cream Refrigerator (against West wall at x = -12.42, z = -19.25)
    const fridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 1.86, 0.78),
      new THREE.MeshStandardMaterial({ color: 0xecfdf5, roughness: 0.28, metalness: 0.18 })
    );
    fridge.position.set(-12.42, f1 + 0.93, -19.25);
    fridge.castShadow = true;
    const fHandle1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.36, 0.04), steelMat);
    fHandle1.position.set(-12.04, f1 + 1.48, -19.00);
    const fHandle2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.48, 0.04), steelMat);
    fHandle2.position.set(-12.04, f1 + 0.92, -19.00);
    g.add(fridge, fHandle1, fHandle2);
    this.colliders.push({ minX: -12.82, maxX: -11.98, minZ: -19.70, maxZ: -18.80, maxY: 2.2 });

    // Wooden Kitchen Island with 2 Barstools & Fruit Bowl (x = -10.55, z = -19.35)
    const islBase = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.84, 0.76), cabinetMat);
    islBase.position.set(-10.55, f1 + 0.42, -19.35);
    islBase.castShadow = true;
    const islTop = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.07, 0.92), oakFloorMat);
    islTop.position.set(-10.55, f1 + 0.875, -19.35);
    islTop.receiveShadow = true;
    g.add(islBase, islTop);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.11, 0.08, 12), creamTrimMat);
    bowl.position.set(-10.55, f1 + 0.95, -19.35);
    g.add(bowl);
    [[-0.06, 0xef4444], [0.06, 0xf97316], [0, 0x84cc16]].forEach(([dx, col]) => {
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 }));
      fruit.position.set(-10.55 + dx, f1 + 1.00, -19.35);
      g.add(fruit);
    });
    [-10.92, -10.18].forEach((sx, idx) => {
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.05, 12), darkWoodMat);
      stool.position.set(sx, f1 + 0.62, -18.78);
      const sLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.09, 0.60, 8), darkWoodMat);
      sLeg.position.set(sx, f1 + 0.30, -18.78);
      g.add(stool, sLeg);
      this.seats.push({
        id: `seat_stool_${idx}`,
        label: 'Kitchen Barstool',
        kind: 'sit',
        pos: new THREE.Vector3(sx, f1, -18.78),
        exitPos: new THREE.Vector3(sx, f1, -18.18),
        yaw: Math.PI,
        floorY: f1,
        seatHeight: 0.60,
        interactRadius: 1.15
      });
    });
    this.colliders.push({ minX: -11.38, maxX: -9.72, minZ: -19.82, maxZ: -18.62, maxY: 1.5 });

    // --- 4. SUNLIT DINING NOOK (South-East Alcove beside Rear Window) ---
    const dTable = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.07, 18), darkWoodMat);
    dTable.position.set(-6.32, f1 + 0.74, -20.25);
    dTable.castShadow = true;
    dTable.receiveShadow = true;
    const dPed = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.34, 0.72, 12), darkWoodMat);
    dPed.position.set(-6.32, f1 + 0.36, -20.25);
    const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.22, 10), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.25 }));
    vase.position.set(-6.32, f1 + 0.89, -20.25);
    g.add(dTable, dPed, vase);
    [
      { dx: 0, dz: -0.78, ry: 0, ex: -7.45, ez: -20.85 },
      { dx: -0.78, dz: 0, ry: Math.PI / 2, ex: -7.65, ez: -20.25 },
      { dx: 0.78, dz: 0, ry: -Math.PI / 2, ex: -5.45, ez: -19.25 }
    ].forEach(({ dx, dz, ry, ex, ez }, idx) => {
      this.addDiningChair(g, -6.32 + dx, f1, -20.25 + dz, ry, darkWoodMat);
      this.seats.push({
        id: `seat_dining_${idx}`,
        label: 'Dining Chair',
        kind: 'sit',
        pos: new THREE.Vector3(-6.32 + dx, f1, -20.25 + dz),
        exitPos: new THREE.Vector3(ex, f1, ez),
        yaw: ry,
        floorY: f1,
        seatHeight: 0.44,
        interactRadius: 1.15
      });
    });
    this.colliders.push({ minX: -7.05, maxX: -5.58, minZ: -20.98, maxZ: -19.52, maxY: 1.4 });
  }

  private buildInteriorStaircase(
    f1: number,
    f2: number,
    darkWoodMat: THREE.MeshStandardMaterial,
    creamTrimMat: THREE.MeshStandardMaterial
  ): void {
    const b = this.bounds;
    const numSteps = 15;
    const run = b.stairStartZ - b.stairEndZ; // 4.8m
    const rise = f2 - f1; // 2.98m
    const stepW = b.stairMaxX - b.stairMinX; // 1.32m
    const stepCX = 0.5 * (b.stairMinX + b.stairMaxX);
    const stepD = run / numSteps;
    const stepH = rise / numSteps;

    // 15 solid oak treads + painted white risers
    for (let i = 0; i < numSteps; i++) {
      const sy = f1 + (i + 1) * stepH;
      const sz = b.stairStartZ - (i + 0.5) * stepD;
      const tread = new THREE.Mesh(new THREE.BoxGeometry(stepW, 0.05, stepD + 0.05), darkWoodMat);
      tread.position.set(stepCX, sy - 0.025, sz);
      tread.castShadow = true;
      tread.receiveShadow = true;
      this.scene.add(tread);

      const riser = new THREE.Mesh(new THREE.BoxGeometry(stepW - 0.02, stepH, 0.03), creamTrimMat);
      riser.position.set(stepCX, sy - stepH * 0.5, sz + stepD * 0.5);
      this.scene.add(riser);
    }

    // Sloped Outer Stringer & Oak Handrail along West side of staircase (x = b.stairMinX)
    const angle = Math.atan2(rise, run);
    const length = Math.hypot(run, rise);
    const midY = 0.5 * (f1 + f2);
    const midZ = 0.5 * (b.stairStartZ + b.stairEndZ);

    const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, length), creamTrimMat);
    stringer.position.set(b.stairMinX, midY, midZ);
    stringer.rotation.x = angle;
    stringer.castShadow = true;
    this.scene.add(stringer);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, length), darkWoodMat);
    rail.position.set(b.stairMinX, midY + 0.88, midZ);
    rail.rotation.x = angle;
    rail.castShadow = true;
    this.scene.add(rail);

    // Carved Newel Posts at bottom & top of stairs
    [[b.stairMinX, f1, b.stairStartZ], [b.stairMinX, f2, b.stairEndZ]].forEach(([px, py, pz]) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), creamTrimMat);
      post.position.set(px, py + 0.525, pz);
      post.castShadow = true;
      this.scene.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), darkWoodMat);
      cap.position.set(px, py + 1.08, pz);
      this.scene.add(cap);
    });

    // Vertical white balusters along stair slope
    for (let i = 1; i < numSteps; i += 2) {
      const bz = b.stairStartZ - i * stepD;
      const by = f1 + i * stepH;
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.88, 0.04), creamTrimMat);
      bal.position.set(b.stairMinX, by + 0.44, bz);
      this.scene.add(bal);
    }

    // Side guard collider keeping player cleanly inside stair run & off ground-floor stair side
    this.colliders.push({
      minX: b.stairMinX - 0.12, maxX: b.stairMinX + 0.08, minZ: b.stairEndZ, maxZ: b.stairStartZ, minY: 0, maxY: 4.5
    });
  }

  private buildSecondFloorStructure(
    f2: number,
    h2: number,
    oakFloorMat: THREE.MeshStandardMaterial,
    creamTrimMat: THREE.MeshStandardMaterial,
    sidingMat: THREE.MeshStandardMaterial,
    wainscotMat: THREE.MeshStandardMaterial,
    shutterMat: THREE.MeshStandardMaterial,
    brassMat: THREE.MeshStandardMaterial,
    porchWoodMat: THREE.MeshStandardMaterial
  ): void {
    const b = this.bounds;
    const g = this.secondFloorGroup;
    const t = 0.22;

    // 1. Second-Floor Structural Slabs with clean open Stairwell Cutout!
    const addSlab = (x1: number, x2: number, z1: number, z2: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, 0.18, z2 - z1), oakFloorMat);
      mesh.position.set(0.5 * (x1 + x2), f2 - 0.09, 0.5 * (z1 + z2));
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      g.add(mesh);
    };
    addSlab(b.minX, b.stairMinX, b.minZ, b.maxZ);     // Main west rooms + hallway
    addSlab(b.stairMinX, b.maxX, b.minZ, b.stairEndZ); // Top landing behind stairwell
    addSlab(b.stairMinX, b.maxX, b.stairStartZ, b.maxZ); // Narrow north header edge

    // Upper Stairwell Safety Gallery Railing along West & North edges of stairwell hole
    const galleryRailW = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, b.stairStartZ - b.stairEndZ), creamTrimMat);
    galleryRailW.position.set(b.stairMinX, f2 + 0.88, 0.5 * (b.stairStartZ + b.stairEndZ));
    g.add(galleryRailW);
    for (let rz = b.stairEndZ + 0.2; rz <= b.stairStartZ; rz += 0.36) {
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.86, 0.04), creamTrimMat);
      bal.position.set(b.stairMinX, f2 + 0.43, rz);
      g.add(bal);
    }

    // 2. Second Floor Exterior Walls
    const addWallX = (x1: number, x2: number, zC: number, yBot: number, hh: number, extMat: THREE.MeshStandardMaterial, extSignZ: number, col: boolean) => {
      const ext = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, hh, t * 0.55), extMat);
      ext.position.set(0.5 * (x1 + x2), yBot + hh * 0.5, zC + extSignZ * (t * 0.22));
      ext.castShadow = true;
      ext.receiveShadow = true;
      g.add(ext);
      const int = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, hh, t * 0.45), extMat === this.northWall2Mat ? this.northWall2Mat : wainscotMat);
      int.position.set(0.5 * (x1 + x2), yBot + hh * 0.5, zC - extSignZ * (t * 0.26));
      int.receiveShadow = true;
      g.add(int);
      if (col) this.colliders.push({ minX: x1, maxX: x2, minZ: zC - 0.16, maxZ: zC + 0.16, minY: 2.25, maxY: 6.2 });
    };
    const addWallZ = (xC: number, z1: number, z2: number, yBot: number, hh: number, extSignX: number, col: boolean) => {
      const ext = new THREE.Mesh(new THREE.BoxGeometry(t * 0.55, hh, z2 - z1), sidingMat);
      ext.position.set(xC + extSignX * (t * 0.22), yBot + hh * 0.5, 0.5 * (z1 + z2));
      ext.castShadow = true;
      ext.receiveShadow = true;
      g.add(ext);
      const int = new THREE.Mesh(new THREE.BoxGeometry(t * 0.45, hh, z2 - z1), wainscotMat);
      int.position.set(xC - extSignX * (t * 0.26), yBot + hh * 0.5, 0.5 * (z1 + z2));
      int.receiveShadow = true;
      g.add(int);
      if (col) this.colliders.push({ minX: xC - 0.16, maxX: xC + 0.16, minZ: z1, maxZ: z2, minY: 2.25, maxY: 6.2 });
    };

    // North Front Wall (with French Balcony Door [-8.65, -7.35] & Master Bedroom Window [-12.0, -10.5])
    const nz = b.maxZ - 0.11;
    addWallX(-13.0, -12.0, nz, f2, h2, this.northWall2Mat, 1, true);
    addWallX(-10.5, -8.65, nz, f2, h2, this.northWall2Mat, 1, true);
    addWallX(-7.35, -5.0, nz, f2, h2, this.northWall2Mat, 1, true);
    addWallX(-8.65, -7.35, nz, f2 + 2.18, h2 - 2.18, this.northWall2Mat, 1, false);
    addWallX(-12.0, -10.5, nz, f2, 0.80, this.northWall2Mat, 1, true);
    addWallX(-12.0, -10.5, nz, f2 + 2.12, h2 - 2.12, this.northWall2Mat, 1, false);
    this.addFramedWindowX(-11.25, f2 + 0.80, nz, 1.50, 1.32, creamTrimMat, shutterMat, true, g);

    // Open double French Doors onto Front Balcony
    const frenchPivots: Array<{ obj: THREE.Object3D; closedY: number; openY: number }> = [];
    [[-8.62, -0.95], [-7.38, 0.95]].forEach(([dx, rot]) => {
      const fPivot = new THREE.Group();
      fPivot.position.set(dx, f2, nz - 0.02);
      fPivot.rotation.y = 0;
      const side = dx < -8 ? 1 : -1;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.12, 0.06), creamTrimMat);
      frame.position.set(side * 0.31, 1.06, 0);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.76, 0.07), this.glassMat);
      pane.position.set(side * 0.31, 1.12, 0);
      const handle = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), brassMat);
      handle.position.set(side * 0.54, 0.98, 0.05);
      fPivot.add(frame, pane, handle);
      g.add(fPivot);
      frenchPivots.push({ obj: fPivot, closedY: 0, openY: rot > 0 ? 1.18 : -1.18 });
    });
    const balcDoorCol: BoundingBox2D = { minX: -8.65, maxX: -7.35, minZ: nz - 0.16, maxZ: nz + 0.16, minY: 2.25, maxY: 5.5 };
    this.colliders.push(balcDoorCol);
    this.doors.push({
      id: 'door_balcony',
      label: 'Balcony French Doors',
      pivots: frenchPivots,
      interactPos: new THREE.Vector3(-8.0, f2, nz),
      collider: balcDoorCol,
      closedBounds: { minX: -8.65, maxX: -7.35, minZ: nz - 0.16, maxZ: nz + 0.16, minY: 2.25, maxY: 5.5 },
      isOpen: false,
      progress: 0
    });

    // South, West & East Walls (with Bedroom/Hall windows)
    const sz = b.minZ + 0.11;
    addWallX(-13.0, -11.4, sz, f2, h2, sidingMat, -1, true);
    addWallX(-9.8, -6.9, sz, f2, h2, sidingMat, -1, true);
    addWallX(-5.7, -5.0, sz, f2, h2, sidingMat, -1, true);
    addWallX(-11.4, -9.8, sz, f2, 0.82, sidingMat, -1, true);
    addWallX(-11.4, -9.8, sz, f2 + 2.12, h2 - 2.12, sidingMat, -1, false);
    this.addFramedWindowX(-10.6, f2 + 0.82, sz, 1.60, 1.30, creamTrimMat, shutterMat, false, g);
    addWallX(-6.9, -5.7, sz, f2, 0.82, sidingMat, -1, true);
    addWallX(-6.9, -5.7, sz, f2 + 2.12, h2 - 2.12, sidingMat, -1, false);
    this.addFramedWindowX(-6.3, f2 + 0.82, sz, 1.20, 1.30, creamTrimMat, shutterMat, false, g);

    addWallZ(b.minX + 0.11, -21.4, -14.2, f2, h2, -1, true);
    addWallZ(b.maxX - 0.11, -21.4, -18.8, f2, h2, 1, true);
    addWallZ(b.maxX - 0.11, -17.2, -14.2, f2, h2, 1, true);
    addWallZ(b.maxX - 0.11, -18.8, -17.2, f2, 0.80, 1, true);
    addWallZ(b.maxX - 0.11, -18.8, -17.2, f2 + 2.12, h2 - 2.12, 1, false);
    this.addFramedWindowZ(b.maxX - 0.11, f2 + 0.80, -18.0, 1.60, 1.32, creamTrimMat, shutterMat, g);

    // Interior Partition Wall separating Master Bedroom (x < -9.2) from Upper Hallway/Study (with wide 1.7m doorway!)
    const partX = -9.2;
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, h2, 2.75), wainscotMat);
    p1.position.set(partX, f2 + h2 * 0.5, -20.02);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, h2, 2.45), wainscotMat);
    p2.position.set(partX, f2 + h2 * 0.5, -15.42);
    const pHead = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.54, 1.72), creamTrimMat);
    pHead.position.set(partX, f2 + h2 - 0.27, -17.55);
    g.add(p1, p2, pHead);
    this.colliders.push({ minX: partX - 0.12, maxX: partX + 0.12, minZ: -21.4, maxZ: -18.62, minY: 2.25, maxY: 6.2 });
    this.colliders.push({ minX: partX - 0.12, maxX: partX + 0.12, minZ: -16.68, maxZ: -14.2, minY: 2.25, maxY: 6.2 });

    // --- 3. Front Second-Floor Covered Balcony (x in [-10.5, -7.1], z in [-14.2, -12.55]) ---
    const balcDeck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 1.65), porchWoodMat);
    balcDeck.position.set(-8.8, f2 - 0.05, -13.375);
    balcDeck.castShadow = true;
    balcDeck.receiveShadow = true;
    g.add(balcDeck);

    // Balcony white railings + safety colliders (minY: 2.25 so they never block downstairs!)
    const frontRail = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.07, 0.09), creamTrimMat);
    frontRail.position.set(-8.8, f2 + 0.90, b.balcMaxZ);
    g.add(frontRail);
    for (let bx = b.balcMinX + 0.1; bx <= b.balcMaxX; bx += 0.24) {
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.88, 0.04), creamTrimMat);
      bal.position.set(bx, f2 + 0.44, b.balcMaxZ);
      g.add(bal);
    }
    this.colliders.push({ minX: b.balcMinX, maxX: b.balcMaxX, minZ: b.balcMaxZ - 0.12, maxZ: b.balcMaxZ + 0.12, minY: 2.25, maxY: 4.5 });

    [b.balcMinX, b.balcMaxX].forEach((sideX) => {
      const sRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 1.65), creamTrimMat);
      sRail.position.set(sideX, f2 + 0.90, -13.375);
      g.add(sRail);
      for (let bz = -14.1; bz <= -12.65; bz += 0.26) {
        const bal = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.88, 0.04), creamTrimMat);
        bal.position.set(sideX, f2 + 0.44, bz);
        g.add(bal);
      }
      this.colliders.push({ minX: sideX - 0.12, maxX: sideX + 0.12, minZ: b.balcMinZ, maxZ: b.balcMaxZ, minY: 2.25, maxY: 4.5 });
      // Balcony roof support column
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.16, h2 - 0.1, 0.16), creamTrimMat);
      col.position.set(sideX, f2 + (h2 - 0.1) * 0.5, b.balcMaxZ + 0.06);
      col.castShadow = true;
      g.add(col);
    });
  }

  private buildSecondFloorInterior(
    f2: number,
    darkWoodMat: THREE.MeshStandardMaterial,
    creamTrimMat: THREE.MeshStandardMaterial,
    brassMat: THREE.MeshStandardMaterial
  ): void {
    const g = this.interior2Group;

    // Warm upstairs ceiling lamp
    this.upstairsLampLight = new VirtualPointLight(0xffe8c2, 1.25, 11.0, 1.5);
    this.upstairsLampLight.position.set(-9.8, f2 + 2.25, -17.6);
    g.add(this.upstairsLampLight);

    // --- 1. MASTER BEDROOM (West Suite) ---
    // Plush rug under queen bed
    const bRug = new THREE.Mesh(
      new THREE.BoxGeometry(2.65, 0.02, 2.75),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: Textures.createPersianRugTexture('#3F5C4E', '#E7D8B1'), roughness: 0.96 })
    );
    bRug.position.set(-11.2, f2 + 0.012, -17.8);
    g.add(bRug);

    // Four-Poster Oak Queen Bed against West wall
    const bedGroup = new THREE.Group();
    bedGroup.position.set(-11.65, f2, -17.8);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.34, 1.68), darkWoodMat);
    frame.position.y = 0.24;
    frame.castShadow = true;
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.24, 1.54), new THREE.MeshStandardMaterial({ color: 0xf8f5ef, roughness: 0.85 }));
    mattress.position.y = 0.50;
    const duvet = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.27, 1.58), new THREE.MeshStandardMaterial({ color: 0x526d5a, roughness: 0.9 }));
    duvet.position.set(0.30, 0.52, 0);
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.28, 1.72), darkWoodMat);
    headboard.position.set(-1.02, 0.64, 0);
    bedGroup.add(frame, mattress, duvet, headboard);
    [[-1.0, -0.82], [-1.0, 0.82], [1.0, -0.82], [1.0, 0.82]].forEach(([px, pz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.05, 8), darkWoodMat);
      post.position.set(px, 1.025, pz);
      post.castShadow = true;
      bedGroup.add(post);
    });
    [-0.36, 0.36].forEach((pz) => {
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.58), creamTrimMat);
      pillow.position.set(-0.68, 0.68, pz);
      pillow.rotation.z = 0.20;
      bedGroup.add(pillow);
    });
    g.add(bedGroup);
    this.colliders.push({ minX: -12.75, maxX: -10.55, minZ: -18.7, maxZ: -16.9, minY: 2.25, maxY: 4.5 });
    this.seats.push(
      {
        id: 'sleep_bed_north',
        label: 'Four-Poster Bed',
        kind: 'sleep',
        pos: new THREE.Vector3(-11.55, f2, -17.42),
        exitPos: new THREE.Vector3(-11.2, f2, -16.45),
        yaw: Math.PI / 2, // head at West pillow (-12.33), feet extending East
        floorY: f2,
        seatHeight: 0.64,
        interactRadius: 1.85
      },
      {
        id: 'sleep_bed_south',
        label: 'Four-Poster Bed',
        kind: 'sleep',
        pos: new THREE.Vector3(-11.55, f2, -18.18),
        exitPos: new THREE.Vector3(-11.2, f2, -19.15),
        yaw: Math.PI / 2,
        floorY: f2,
        seatHeight: 0.64,
        interactRadius: 1.85
      }
    );

    // Matching Nightstands & Brass Bedside Lamps
    [-16.65, -18.95].forEach((nz) => {
      const ns = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.54, 0.44), darkWoodMat);
      ns.position.set(-12.46, f2 + 0.27, nz);
      ns.castShadow = true;
      const lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.20, 10), brassMat);
      lBase.position.set(-12.46, f2 + 0.64, nz);
      const lShade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.10, 0.16, 0.20, 12),
        new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 0.75, roughness: 0.6 })
      );
      lShade.position.set(-12.46, f2 + 0.84, nz);
      g.add(ns, lBase, lShade);
    });

    // Tall Wardrobe Armoire (South-West bedroom wall)
    const armoire = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.96, 0.58), darkWoodMat);
    armoire.position.set(-11.8, f2 + 0.98, -20.88);
    armoire.castShadow = true;
    const armDoorLine = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.78, 0.04), creamTrimMat);
    armDoorLine.position.set(-11.8, f2 + 0.98, -20.58);
    g.add(armoire, armDoorLine);
    this.colliders.push({ minX: -12.55, maxX: -11.05, minZ: -21.22, maxZ: -20.52, minY: 2.25, maxY: 4.5 });

    // Bedroom Dresser & Vanity Mirror (North wall near window)
    const dresser = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.82, 0.48), darkWoodMat);
    dresser.position.set(-11.2, f2 + 0.41, -14.62);
    dresser.castShadow = true;
    const mirror = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.72, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.08, metalness: 0.9 })
    );
    mirror.position.set(-11.2, f2 + 1.28, -14.44);
    g.add(dresser, mirror);
    this.colliders.push({ minX: -11.82, maxX: -10.58, minZ: -14.92, maxZ: -14.34, minY: 2.25, maxY: 4.0 });

    // Cozy Armchair & Framed Botanical Prints
    this.addArmchair(g, -9.98, f2, -15.22, -2.2, 0x9a3412, darkWoodMat);
    this.seats.push({
      id: 'seat_bedroom_chair',
      label: 'Bedroom Armchair',
      kind: 'sit',
      pos: new THREE.Vector3(-9.98, f2, -15.22),
      exitPos: new THREE.Vector3(-10.18, f2, -15.98),
      yaw: -2.2,
      floorY: f2,
      seatHeight: 0.40,
      interactRadius: 1.35
    });
    this.addPaintingZ(g, -9.31, f2 + 1.56, -19.8, 0.86, 0.68, 'botanical', brassMat, -1);

    // --- 2. UPPER STUDY & HALLWAY ---
    // Vintage Writing Desk, Banker's Lamp, Brass Globe & Chair
    const desk = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.76, 1.38), darkWoodMat);
    desk.position.set(-8.62, f2 + 0.38, -19.8);
    desk.castShadow = true;
    const greenLamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.14, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x15803d, emissive: 0x16a34a, emissiveIntensity: 0.55, roughness: 0.2 })
    );
    greenLamp.position.set(-8.72, f2 + 0.88, -20.15);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4 }));
    globe.position.set(-8.62, f2 + 0.92, -19.42);
    g.add(desk, greenLamp, globe);
    this.addDiningChair(g, -7.96, f2, -19.8, -Math.PI / 2, darkWoodMat);
    this.seats.push({
      id: 'seat_study_chair',
      label: 'Study Desk Chair',
      kind: 'sit',
      pos: new THREE.Vector3(-7.96, f2, -19.8),
      exitPos: new THREE.Vector3(-7.32, f2, -19.8),
      yaw: -Math.PI / 2,
      floorY: f2,
      seatHeight: 0.44,
      interactRadius: 1.25
    });
    this.colliders.push({ minX: -9.02, maxX: -8.22, minZ: -20.52, maxZ: -19.08, minY: 2.25, maxY: 4.0 });

    // Coastal Painting over hallway & tall plant
    this.addPaintingZ(g, -9.08, f2 + 1.58, -15.4, 0.92, 0.68, 'coast', brassMat, 1);
    this.addPottedPlant(g, -6.92, f2, -14.78, 0.76);

    // --- 3. FRONT BALCONY BISTRO SET ---
    const bTable = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 14), brassMat);
    bTable.position.set(-8.8, f2 + 0.62, -13.15);
    const bLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.12, 0.60, 8), darkWoodMat);
    bLeg.position.set(-8.8, f2 + 0.30, -13.15);
    g.add(bTable, bLeg);
    this.addDiningChair(g, -9.45, f2, -13.15, Math.PI / 2, darkWoodMat);
    this.addDiningChair(g, -8.15, f2, -13.15, -Math.PI / 2, darkWoodMat);
    this.seats.push(
      {
        id: 'seat_balcony_l',
        label: 'Balcony Chair',
        kind: 'sit',
        pos: new THREE.Vector3(-9.45, f2, -13.15),
        exitPos: new THREE.Vector3(-8.8, f2, -13.85),
        yaw: Math.PI / 2,
        floorY: f2,
        seatHeight: 0.44,
        interactRadius: 1.15
      },
      {
        id: 'seat_balcony_r',
        label: 'Balcony Chair',
        kind: 'sit',
        pos: new THREE.Vector3(-8.15, f2, -13.15),
        exitPos: new THREE.Vector3(-8.8, f2, -13.85),
        yaw: -Math.PI / 2,
        floorY: f2,
        seatHeight: 0.44,
        interactRadius: 1.15
      }
    );
  }

  private buildRoofAndChimney(
    roofY: number,
    roofShingleMat: THREE.MeshStandardMaterial,
    creamTrimMat: THREE.MeshStandardMaterial,
    sidingMat: THREE.MeshStandardMaterial,
    chimneyStoneMat: THREE.MeshStandardMaterial,
    copperMat: THREE.MeshStandardMaterial,
    shutterMat: THREE.MeshStandardMaterial
  ): void {
    const b = this.bounds;
    const rg = this.roofGroup;
    const cz = 0.5 * (b.minZ + b.maxZ); // -17.8
    const halfD = 4.10; // overhanging eaves
    const rise = 2.55;
    const roofW = 8.92;
    const slopeLen = Math.hypot(halfD, rise);
    const pitch = Math.atan2(rise, halfD);

    // 1. Interior flat ceiling slab (keeps FPP feeling fully enclosed & cozy!)
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(7.92, 0.08, 7.12), creamTrimMat);
    ceiling.position.set(-9.0, roofY - 0.02, cz);
    rg.add(ceiling);

    // 2. Main Gabled Roof Slopes (North facing Main St + South facing Rear Garden)
    const northSlope = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.18, slopeLen), roofShingleMat);
    northSlope.position.set(-9.0, roofY + rise * 0.5, cz + halfD * 0.5);
    northSlope.rotation.x = pitch;
    northSlope.castShadow = true;
    northSlope.receiveShadow = true;
    rg.add(northSlope);

    const southSlope = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.18, slopeLen), roofShingleMat);
    southSlope.position.set(-9.0, roofY + rise * 0.5, cz - halfD * 0.5);
    southSlope.rotation.x = -pitch;
    southSlope.castShadow = true;
    southSlope.receiveShadow = true;
    rg.add(southSlope);

    // Ridge beam cap
    const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(roofW + 0.06, 0.14, 0.22), creamTrimMat);
    ridgeCap.position.set(-9.0, roofY + rise + 0.04, cz);
    rg.add(ridgeCap);

    // Triangular Gable End Walls (West & East)
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-3.62, 0);
    gableShape.lineTo(3.62, 0);
    gableShape.lineTo(0, rise - 0.12);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.22, bevelEnabled: false });
    gableGeo.rotateY(Math.PI / 2);

    const westGable = new THREE.Mesh(gableGeo, sidingMat);
    westGable.position.set(b.minX, roofY, cz);
    westGable.castShadow = true;
    rg.add(westGable);

    const eastGable = new THREE.Mesh(gableGeo, sidingMat);
    eastGable.position.set(b.maxX - 0.22, roofY, cz);
    eastGable.castShadow = true;
    rg.add(eastGable);

    // 3. Front Cross-Gable Balcony Roof Canopy projecting over Main Street Balcony
    const balcRoofW = 3.85;
    const balcRoofMidZ = -13.38;
    const balcRoofY = roofY + 0.02;
    const cgSlopeL = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.14, 2.35), roofShingleMat);
    cgSlopeL.position.set(-9.72, balcRoofY + 0.42, balcRoofMidZ);
    cgSlopeL.rotation.z = 0.42;
    cgSlopeL.castShadow = true;
    const cgSlopeR = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.14, 2.35), roofShingleMat);
    cgSlopeR.position.set(-7.88, balcRoofY + 0.42, balcRoofMidZ);
    cgSlopeR.rotation.z = -0.42;
    cgSlopeR.castShadow = true;
    rg.add(cgSlopeL, cgSlopeR);
    // Triangular pediment infill
    const pedShape = new THREE.Shape();
    pedShape.moveTo(-balcRoofW * 0.47, 0);
    pedShape.lineTo(balcRoofW * 0.47, 0);
    pedShape.lineTo(0, 0.85);
    pedShape.closePath();
    const pedMesh = new THREE.Mesh(
      new THREE.ExtrudeGeometry(pedShape, { depth: 0.16, bevelEnabled: false }),
      creamTrimMat
    );
    pedMesh.position.set(-8.8, balcRoofY - 0.02, -12.64);
    rg.add(pedMesh);

    // 4. Dual Classic Pitched Front Dormer Windows
    [-11.35, -6.35].forEach((dx) => {
      const dormer = new THREE.Group();
      dormer.position.set(dx, roofY + 0.92, -15.48);
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.05, 1.15), creamTrimMat);
      body.castShadow = true;
      const winGlass = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.72, 0.06),
        new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xd97706, emissiveIntensity: 0.35, roughness: 0.25 })
      );
      winGlass.position.set(0, 0.02, 0.57);
      const dRoofL = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.09, 1.32), roofShingleMat);
      dRoofL.position.set(-0.34, 0.72, 0.04);
      dRoofL.rotation.z = 0.48;
      const dRoofR = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.09, 1.32), roofShingleMat);
      dRoofR.position.set(0.34, 0.72, 0.04);
      dRoofR.rotation.z = -0.48;
      const mullH = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.04, 0.08), shutterMat);
      mullH.position.set(0, 0.02, 0.58);
      dormer.add(body, winGlass, dRoofL, dRoofR, mullH);
      rg.add(dormer);
    });

    // 5. Tall Stacked-Stone Chimney Stack rising flush from shared West wall through roof + flue pots
    const chimMid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 2.86, 1.48), chimneyStoneMat);
    chimMid.position.set(b.minX - 0.14, 3.14 + 1.43, -16.1);
    chimMid.castShadow = true;
    this.secondFloorGroup.add(chimMid);

    const chimTop = new THREE.Mesh(new THREE.BoxGeometry(0.48, 3.25, 1.18), chimneyStoneMat);
    chimTop.position.set(b.minX - 0.14, roofY + 1.45, -16.1);
    chimTop.castShadow = true;
    rg.add(chimTop);
    const chimCap = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.12, 1.34), creamTrimMat);
    chimCap.position.set(b.minX - 0.14, roofY + 3.12, -16.1);
    rg.add(chimCap);
    [-16.36, -15.84].forEach((pz) => {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.34, 10), copperMat);
      pot.position.set(b.minX - 0.14, roofY + 3.35, pz);
      rg.add(pot);
    });

    // 6. Copper Rain Gutters & Vertical Downspouts
    [-13.72, -21.88].forEach((gz) => {
      const gutter = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.10, 0.12), copperMat);
      gutter.position.set(-9.0, roofY - 0.04, gz);
      rg.add(gutter);
    });
    [[-4.94, -14.12], [-4.94, -21.48]].forEach(([dx, dz]) => {
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, roofY - 0.12, 8), copperMat);
      spout.position.set(dx, roofY * 0.5, dz);
      this.scene.add(spout);
    });
  }

  /**
   * Attached Craftsman Single-Wide+ Garage (West side of Hawthorne Residence):
   *  - Footprint: x in [-17.8, -13.0] (4.8m wide), z in [-21.4, -14.8] (6.6m deep)
   *  - Sloped concrete driveway & Main Street curb cut ramp (x in [-17.35, -13.45], z in [-14.8, -9.5])
   *  - Interactive [E] 4-section roll-up overhead carriage garage door (CLOSED by default)
   *  - Interactive [E] backyard side service door (CLOSED by default)
   *  - Detailed workshop interior: workbench, pegboard, red tool chest, storage racks, spare wheels, ladder
   */
  private buildAttachedGarage(
    sidingMat: THREE.MeshStandardMaterial,
    creamTrimMat: THREE.MeshStandardMaterial,
    stoneMat: THREE.MeshStandardMaterial,
    roofShingleMat: THREE.MeshStandardMaterial,
    shutterMat: THREE.MeshStandardMaterial,
    brassMat: THREE.MeshStandardMaterial,
    copperMat: THREE.MeshStandardMaterial,
    darkWoodMat: THREE.MeshStandardMaterial,
    hedgeMat: THREE.MeshStandardMaterial
  ): void {
    const b = this.bounds;
    const gMinX = b.garageMinX; // -17.8
    const gMaxX = b.garageMaxX; // -13.0
    const gMinZ = b.garageMinZ; // -21.4
    const gMaxZ = b.garageMaxZ; // -14.8
    const gw = gMaxX - gMinX;   // 4.8m
    const gd = gMaxZ - gMinZ;   // 6.6m
    const gcx = 0.5 * (gMinX + gMaxX); // -15.4
    const gcz = 0.5 * (gMinZ + gMaxZ); // -18.1
    const fy = b.garageFloorY;  // 0.14m
    const gh = b.garageRoofY - fy; // 3.02m
    const wallT = 0.22;

    const epoxyFloorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createEpoxyGarageFloorTexture(2, 3),
      roughness: 0.48,
      metalness: 0.08
    });
    const concreteDriveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createSidewalkTexture(3, 3),
      roughness: 0.78
    });
    const drywallMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.86 });
    const steelDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.75 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.85 });
    const toolRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.42 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.88 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });

    // --- 1. Concrete Foundation, Epoxy Interior Slab & Sloped Main Street Driveway ---
    // Foundation top sits at fy - 0.04 (0.10m), strictly below epoxy floor top (0.14m) to eliminate Z-fighting
    const gSlab = new THREE.Mesh(new THREE.BoxGeometry(gw + 0.16, fy, gd + 0.16), stoneMat);
    gSlab.position.set(gcx, (fy * 0.5) - 0.04, gcz);
    gSlab.receiveShadow = true;
    gSlab.castShadow = true;
    this.scene.add(gSlab);

    const gFloor = new THREE.Mesh(new THREE.BoxGeometry(gw - 0.08, 0.06, gd - 0.08), epoxyFloorMat);
    gFloor.position.set(gcx, fy - 0.03, gcz);
    gFloor.receiveShadow = true;
    this.scene.add(gFloor);

    // Concrete Driveway Apron (z = -14.8 .. -11.1, gentle slope from 0.14m down to 0.10m sidewalk)
    const driveW = b.drivewayMaxX - b.drivewayMinX; // 3.9m
    const driveD = -11.1 - gMaxZ; // 3.7m
    const driveApron = new THREE.Mesh(new THREE.BoxGeometry(driveW, 0.08, driveD), concreteDriveMat);
    driveApron.position.set(gcx, 0.08, gMaxZ + driveD * 0.5);
    driveApron.rotation.x = Math.atan2(fy - 0.10, driveD);
    driveApron.receiveShadow = true;
    this.scene.add(driveApron);

    // Stone driveway side curb edging strips
    [b.drivewayMinX - 0.07, b.drivewayMaxX + 0.07].forEach((ex) => {
      const edging = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, driveD), stoneMat);
      edging.position.set(ex, 0.07, gMaxZ + driveD * 0.5);
      edging.castShadow = true;
      edging.receiveShadow = true;
      this.scene.add(edging);
    });

    // Curb Cut Slope Ramp joining Sidewalk (z = -11.1, y = 0.10) down to Main Street (z = -9.5, y = 0.03)
    const curbRamp = new THREE.Mesh(new THREE.BoxGeometry(driveW, 0.08, 1.65), concreteDriveMat);
    curbRamp.position.set(gcx, 0.025, -10.3);
    curbRamp.rotation.x = Math.atan2(0.10 - 0.03, 1.6);
    curbRamp.receiveShadow = true;
    this.scene.add(curbRamp);

    // Painted subtle parking bay lines & yellow wheel-stop inside garage
    [-16.45, -14.35].forEach((lx) => {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.008, 4.9), yellowMat);
      line.position.set(lx, fy + 0.009, -17.95);
      this.garageInteriorGroup.add(line);
    });
    const wheelStop = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.10, 0.18), yellowMat);
    wheelStop.position.set(gcx, fy + 0.05, -20.05);
    wheelStop.castShadow = true;
    this.garageInteriorGroup.add(wheelStop);

    // --- 2. Exterior & Interior Garage Walls ---
    const addGWallX = (x1: number, x2: number, zC: number, yBot: number, hh: number, extMat: THREE.MeshStandardMaterial, extSignZ: number, col: boolean) => {
      const ext = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, hh, wallT * 0.55), extMat);
      ext.position.set(0.5 * (x1 + x2), yBot + hh * 0.5, zC + extSignZ * (wallT * 0.22));
      ext.castShadow = true;
      ext.receiveShadow = true;
      this.scene.add(ext);
      const int = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, hh, wallT * 0.45), extMat === this.garageNorthWallMat ? this.garageNorthWallMat : drywallMat);
      int.position.set(0.5 * (x1 + x2), yBot + hh * 0.5, zC - extSignZ * (wallT * 0.26));
      int.receiveShadow = true;
      this.scene.add(int);
      if (col) this.colliders.push({ minX: x1, maxX: x2, minZ: zC - 0.16, maxZ: zC + 0.16, maxY: yBot + hh });
    };
    const addGWallZ = (xC: number, z1: number, z2: number, yBot: number, hh: number, col: boolean) => {
      const ext = new THREE.Mesh(new THREE.BoxGeometry(wallT * 0.55, hh, z2 - z1), sidingMat);
      ext.position.set(xC - wallT * 0.22, yBot + hh * 0.5, 0.5 * (z1 + z2));
      ext.castShadow = true;
      ext.receiveShadow = true;
      this.scene.add(ext);
      const int = new THREE.Mesh(new THREE.BoxGeometry(wallT * 0.45, hh, z2 - z1), drywallMat);
      int.position.set(xC + wallT * 0.26, yBot + hh * 0.5, 0.5 * (z1 + z2));
      int.receiveShadow = true;
      this.scene.add(int);
      if (col) this.colliders.push({ minX: xC - 0.16, maxX: xC + 0.16, minZ: z1, maxZ: z2, maxY: yBot + hh });
    };

    // North Front Garage Wall (z = -14.8) with 3.2m x 2.38m Carriage Door Opening [-17.0, -13.8]
    const gnz = gMaxZ - wallT * 0.5;
    addGWallX(gMinX, b.garageDoorMinX, gnz, fy, gh, this.garageNorthWallMat, 1, true);
    addGWallX(b.garageDoorMaxX, gMaxX, gnz, fy, gh, this.garageNorthWallMat, 1, true);
    addGWallX(b.garageDoorMinX, b.garageDoorMaxX, gnz, fy + 2.38, gh - 2.38, this.garageNorthWallMat, 1, false);

    // Cream casing frame around overhead garage door
    [b.garageDoorMinX - 0.04, b.garageDoorMaxX + 0.04].forEach((tx) => {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.42, 0.26), creamTrimMat);
      jamb.position.set(tx, fy + 1.21, gnz + 0.03);
      this.scene.add(jamb);
    });
    const lintelTrim = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.16, 0.28), creamTrimMat);
    lintelTrim.position.set(gcx, fy + 2.46, gnz + 0.04);
    lintelTrim.castShadow = true;
    this.scene.add(lintelTrim);

    // --- 3. Interactive 4-Section Overhead Carriage Garage Door (CLOSED by default!) ---
    const doorW = b.garageDoorMaxX - b.garageDoorMinX; // 3.2m
    const doorH = 2.38;
    const numSections = 4;
    const secH = doorH / numSections;
    const overheadPanels: Array<{ obj: THREE.Object3D; closedY: number; closedZ: number; doorHeight: number; railY: number }> = [];
    const railY = fy + 2.66;

    for (let s = 0; s < numSections; s++) {
      const secGrp = new THREE.Group();
      const closedY = fy + (s + 0.5) * secH;
      secGrp.position.set(gcx, closedY, gnz + 0.02);

      // Cream raised-panel insulated section
      const body = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.06, secH - 0.02, 0.07), creamTrimMat);
      body.castShadow = true;
      body.receiveShadow = true;
      secGrp.add(body);

      if (s === numSections - 1) {
        // Top section: 4 arched/recessed carriage transom window panes
        [-1.08, -0.36, 0.36, 1.08].forEach((px) => {
          const wFrame = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.32, 0.08), shutterMat);
          wFrame.position.set(px, 0.02, 0);
          const pane = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.09), this.glassMat);
          pane.position.set(px, 0.02, 0);
          secGrp.add(wFrame, pane);
        });
      } else {
        // Recessed Craftsman panel bevels
        [-0.95, 0, 0.95].forEach((px) => {
          const panel = new THREE.Mesh(
            new THREE.BoxGeometry(0.76, secH - 0.16, 0.08),
            new THREE.MeshStandardMaterial({ color: 0xe6dfd2, roughness: 0.65 })
          );
          panel.position.set(px, 0, 0.005);
          secGrp.add(panel);
        });
        // Decorative wrought-iron carriage strap hinges & pull handles
        if (s === 0 || s === 2) {
          [-1.38, 1.38].forEach((hx) => {
            const strap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.09), steelDarkMat);
            strap.position.set(hx, 0, 0.01);
            secGrp.add(strap);
          });
        }
        if (s === 1) {
          [-0.22, 0.22].forEach((hx) => {
            const handle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.09), steelDarkMat);
            handle.position.set(hx, -0.05, 0.02);
            secGrp.add(handle);
          });
        }
      }

      this.scene.add(secGrp);
      overheadPanels.push({ obj: secGrp, closedY, closedZ: gnz + 0.02, doorHeight: doorH, railY });
    }

    // Steel overhead garage door tracks & ceiling chain opener
    [b.garageDoorMinX + 0.06, b.garageDoorMaxX - 0.06].forEach((tx) => {
      const vTrack = new THREE.Mesh(new THREE.BoxGeometry(0.05, doorH + 0.25, 0.05), chromeMat);
      vTrack.position.set(tx, fy + (doorH + 0.25) * 0.5, gnz - 0.08);
      this.scene.add(vTrack);
      const hTrack = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 2.95), chromeMat);
      hTrack.position.set(tx, railY, gnz - 1.56);
      this.garageRoofGroup.add(hTrack);
    });
    const openerRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 3.2), steelDarkMat);
    openerRail.position.set(gcx, railY + 0.12, gnz - 1.65);
    const openerBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.34), steelDarkMat);
    openerBox.position.set(gcx, railY + 0.10, gnz - 3.15);
    this.garageRoofGroup.add(openerRail, openerBox);

    const overheadCol: BoundingBox2D = {
      minX: b.garageDoorMinX, maxX: b.garageDoorMaxX, minZ: gnz - 0.18, maxZ: gnz + 0.18, maxY: fy + doorH
    };
    this.colliders.push(overheadCol);
    this.doors.push({
      id: 'door_garage_overhead',
      label: 'Garage Overhead Door',
      pivots: [],
      overheadPanels,
      interactPos: new THREE.Vector3(gcx, fy, gnz + 0.25),
      interactRadius: 2.65,
      collider: overheadCol,
      closedBounds: {
        minX: b.garageDoorMinX, maxX: b.garageDoorMaxX, minZ: gnz - 0.18, maxZ: gnz + 0.18, maxY: fy + doorH
      },
      isOpen: false,
      progress: 0
    });

    // South Rear Garage Wall (z = -21.4) with interactive Backyard Service Door [-16.4, -15.3]
    const gsz = gMinZ + wallT * 0.5;
    addGWallX(gMinX, -16.4, gsz, fy, gh, sidingMat, -1, true);
    addGWallX(-15.3, gMaxX, gsz, fy, gh, sidingMat, -1, true);
    addGWallX(-16.4, -15.3, gsz, fy + 2.18, gh - 2.18, sidingMat, -1, false);
    this.addEntryDoorTrim(-15.85, fy, gsz - 0.12, 1.10, 2.18, creamTrimMat);

    const gBackPivot = new THREE.Group();
    gBackPivot.position.set(-16.36, fy, gsz + 0.02);
    gBackPivot.rotation.y = 0;
    const gBackLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.04, 2.12, 0.06), creamTrimMat);
    gBackLeaf.position.set(0.52, 1.06, 0);
    gBackLeaf.castShadow = true;
    const gBackGlass = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.58, 0.07), this.glassMat);
    gBackGlass.position.set(0.52, 1.56, 0);
    const gBackKnob = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), brassMat);
    gBackKnob.position.set(0.92, 0.98, -0.05);
    gBackPivot.add(gBackLeaf, gBackGlass, gBackKnob);
    this.scene.add(gBackPivot);

    const gBackCol: BoundingBox2D = { minX: -16.4, maxX: -15.3, minZ: gsz - 0.16, maxZ: gsz + 0.16, maxY: fy + 2.25 };
    this.colliders.push(gBackCol);
    this.doors.push({
      id: 'door_garage_back',
      label: 'Garage Side Door',
      pivots: [{ obj: gBackPivot, closedY: 0, openY: 1.12 }],
      interactPos: new THREE.Vector3(-15.85, fy, gsz),
      collider: gBackCol,
      closedBounds: { minX: -16.4, maxX: -15.3, minZ: gsz - 0.16, maxZ: gsz + 0.16, maxY: fy + 2.25 },
      isOpen: false,
      progress: 0
    });

    // Concrete rear stoop step pad outside garage backyard door
    const rearStep = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.72), concreteDriveMat);
    rearStep.position.set(-15.85, 0.04, gMinZ - 0.36);
    rearStep.receiveShadow = true;
    this.scene.add(rearStep);

    // West Exterior Garage Wall (x = -17.8) with 2 shuttered workshop windows
    const gwx = gMinX + wallT * 0.5;
    addGWallZ(gwx, gMinZ, -20.0, fy, gh, true);
    addGWallZ(gwx, -18.8, -17.4, fy, gh, true);
    addGWallZ(gwx, -16.2, gMaxZ, fy, gh, true);
    [-19.4, -16.8].forEach((wz) => {
      addGWallZ(gwx, wz - 0.60, wz + 0.60, fy, 1.05, true);
      addGWallZ(gwx, wz - 0.60, wz + 0.60, fy + 2.18, gh - 2.18, false);
      this.addFramedWindowZ(gwx, fy + 1.05, wz, 1.20, 1.13, creamTrimMat, shutterMat, this.scene);
    });

    // Corner cream pilasters & stone wainscot skirt on garage exterior
    [[gMinX, gMinZ], [gMinX, gMaxZ]].forEach(([px, pz]) => {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.26, gh + 0.08, 0.26), creamTrimMat);
      pil.position.set(px, fy + gh * 0.5, pz);
      pil.castShadow = true;
      this.scene.add(pil);
    });
    const gSkirtW = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, gd), stoneMat);
    gSkirtW.position.set(gMinX - 0.02, fy + 0.21, gcz);
    this.scene.add(gSkirtW);

    // --- 4. Pitched Slate Gabled Roof, Flashing, Gutter & Downspout (garageRoofGroup) ---
    const rY = b.garageRoofY;
    const gHalfD = 3.68;
    const gRise = 1.28;
    const gRoofW = gw + 0.52;
    const gSlopeLen = Math.hypot(gHalfD, gRise);
    const gPitch = Math.atan2(gRise, gHalfD);

    const gCeil = new THREE.Mesh(new THREE.BoxGeometry(gw - 0.08, 0.08, gd - 0.08), drywallMat);
    gCeil.position.set(gcx, rY - 0.02, gcz);
    this.garageRoofGroup.add(gCeil);

    const gNorthSlope = new THREE.Mesh(new THREE.BoxGeometry(gRoofW, 0.16, gSlopeLen), roofShingleMat);
    gNorthSlope.position.set(gcx - 0.16, rY + gRise * 0.5, gcz + gHalfD * 0.5);
    gNorthSlope.rotation.x = gPitch;
    gNorthSlope.castShadow = true;
    gNorthSlope.receiveShadow = true;
    this.garageRoofGroup.add(gNorthSlope);

    const gSouthSlope = new THREE.Mesh(new THREE.BoxGeometry(gRoofW, 0.16, gSlopeLen), roofShingleMat);
    gSouthSlope.position.set(gcx - 0.16, rY + gRise * 0.5, gcz - gHalfD * 0.5);
    gSouthSlope.rotation.x = -gPitch;
    gSouthSlope.castShadow = true;
    gSouthSlope.receiveShadow = true;
    this.garageRoofGroup.add(gSouthSlope);

    const gRidge = new THREE.Mesh(new THREE.BoxGeometry(gRoofW + 0.04, 0.12, 0.18), creamTrimMat);
    gRidge.position.set(gcx - 0.16, rY + gRise + 0.04, gcz);
    this.garageRoofGroup.add(gRidge);

    // West triangular gable siding wall
    const gGableShape = new THREE.Shape();
    gGableShape.moveTo(-gd * 0.5, 0);
    gGableShape.lineTo(gd * 0.5, 0);
    gGableShape.lineTo(0, gRise - 0.08);
    gGableShape.closePath();
    const gGableGeo = new THREE.ExtrudeGeometry(gGableShape, { depth: 0.22, bevelEnabled: false });
    gGableGeo.rotateY(Math.PI / 2);
    const gWestGable = new THREE.Mesh(gGableGeo, sidingMat);
    gWestGable.position.set(gMinX, rY, gcz);
    gWestGable.castShadow = true;
    this.garageRoofGroup.add(gWestGable);

    // Copper step flashing seam where garage roof meets main house wall + gutters + downspout
    const flashing = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.16, gd + 0.4), copperMat);
    flashing.position.set(gMaxX - 0.02, rY + gRise * 0.5 + 0.05, gcz);
    this.garageRoofGroup.add(flashing);
    [gMaxZ + 0.42, gMinZ - 0.42].forEach((gz) => {
      const gutter = new THREE.Mesh(new THREE.BoxGeometry(gRoofW, 0.09, 0.10), copperMat);
      gutter.position.set(gcx - 0.16, rY - 0.04, gz);
      this.garageRoofGroup.add(gutter);
    });
    const gSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, rY - 0.10, 8), copperMat);
    gSpout.position.set(gMinX - 0.05, rY * 0.5, gMaxZ + 0.05);
    this.scene.add(gSpout);

    // --- 5. Exterior Garage Lanterns, Hose Reel, Bin Enclosure & East Property Hedge ---
    const lanternGlow = new THREE.MeshStandardMaterial({
      color: 0xfff3c4, emissive: 0xf59e0b, emissiveIntensity: 1.35, roughness: 0.2
    });
    [-17.38, -13.42].forEach((lx) => {
      const lBody = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.24, 0.15), lanternGlow);
      lBody.position.set(lx, fy + 1.88, gMaxZ + 0.13);
      const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.09, 4), brassMat);
      lCap.position.set(lx, fy + 2.04, gMaxZ + 0.13);
      lCap.rotation.y = Math.PI / 4;
      this.scene.add(lBody, lCap);
    });

    // Coiled green garden hose reel beside West corner of garage
    const hose = new THREE.Mesh(
      new THREE.TorusGeometry(0.20, 0.055, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 })
    );
    hose.rotation.y = Math.PI / 2;
    hose.position.set(gMinX - 0.06, fy + 0.85, -15.4);
    this.scene.add(hose);

    // Neat wooden recycling/trash bin enclosure tucked along West side wall (fragile wood!)
    const binGroup = new THREE.Group();
    const binFence = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.92, 1.55), darkWoodMat);
    binFence.position.set(gMinX - 0.36, 0.46, -20.5);
    binFence.castShadow = true;
    binGroup.add(binFence);
    const binGreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.78, 0.48),
      new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.6 })
    );
    binGreen.position.set(gMinX - 0.36, 0.39, -20.18);
    const binBlue = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.78, 0.48),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.6 })
    );
    binBlue.position.set(gMinX - 0.36, 0.39, -20.82);
    this.scene.add(binGroup, binGreen, binBlue);
    const binCol: BoundingBox2D = { minX: gMinX - 0.74, maxX: gMinX, minZ: -21.3, maxZ: -19.7, maxY: 1.2 };
    this.colliders.push(binCol);
    this.fences?.registerFence({
      group: binGroup,
      collider: binCol,
      woodColor: 0x6b4f3a,
      maxHp: 2,
      breakSpeedMps: 2.2
    });

    // Clean trimmed privacy hedge separating Hawthorne Residence lot from Apex Auto Garage (x = -4.15)
    const borderHedge = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.15, 7.6), hedgeMat);
    borderHedge.position.set(-4.15, 0.58, -17.9);
    borderHedge.castShadow = true;
    borderHedge.receiveShadow = true;
    this.scene.add(borderHedge);
    this.colliders.push({ minX: -4.5, maxX: -3.8, minZ: -21.7, maxZ: -14.1, maxY: 1.4 });

    // --- 6. Detailed Garage Workshop Interior (garageInteriorGroup) ---
    const ig = this.garageInteriorGroup;

    // Linear LED shop light bar + warm workshop PointLight
    const ledBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.05, 3.2),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe0f2fe, emissiveIntensity: 1.45 })
    );
    ledBar.position.set(gcx, rY - 0.09, gcz);
    this.garageRoofGroup.add(ledBar);
    this.garageShopLight = new VirtualPointLight(0xf0f9ff, 1.35, 11.0, 1.6);
    this.garageShopLight.position.set(gcx, rY - 0.35, gcz);
    ig.add(this.garageShopLight);

    // Mudroom doormat right inside connecting door to house
    const mudMat = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.02, 0.95),
      new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.95 })
    );
    mudMat.position.set(-13.52, fy + 0.01, -18.05);
    ig.add(mudMat);

    // South-East Workbench with butcher-block wood top, pegboard & bench vise (x in [-15.1, -13.2], z = -20.85)
    const wbBase = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.84, 0.68), steelDarkMat);
    wbBase.position.set(-14.15, fy + 0.42, -20.86);
    wbBase.castShadow = true;
    const wbTop = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.06, 0.74), darkWoodMat);
    wbTop.position.set(-14.15, fy + 0.87, -20.86);
    wbTop.receiveShadow = true;
    const pegboard = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 0.78, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xc2a37d, roughness: 0.85 })
    );
    pegboard.position.set(-14.15, fy + 1.48, -21.18);
    // Decorative tool silhouettes & vise on workbench
    const vise = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.14), new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4, metalness: 0.6 }));
    vise.position.set(-14.82, fy + 0.98, -20.72);
    [-14.55, -14.25, -13.95, -13.65].forEach((tx, i) => {
      const tool = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28 + (i % 2) * 0.12, 0.03), chromeMat);
      tool.position.set(tx, fy + 1.46, -21.14);
      ig.add(tool);
    });
    ig.add(wbBase, wbTop, pegboard, vise);
    this.colliders.push({ minX: -15.1, maxX: -13.2, minZ: -21.28, maxZ: -20.48, maxY: 1.5 });

    // Rolling Red Steel Mechanic Tool Chest (East corner beside Workbench)
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.94, 0.48), toolRedMat);
    chest.position.set(-13.48, fy + 0.47, -19.65);
    chest.castShadow = true;
    for (let d = 0; d < 4; d++) {
      const pull = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.36), chromeMat);
      pull.position.set(-13.83, fy + 0.26 + d * 0.19, -19.65);
      ig.add(pull);
    }
    ig.add(chest);
    this.colliders.push({ minX: -13.85, maxX: -13.10, minZ: -19.95, maxZ: -19.35, maxY: 1.2 });

    // Heavy-Duty Metal Storage Rack along West Wall (x = -17.32, z = -18.2)
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.72, 1.95), steelDarkMat);
    rack.position.set(-17.32, fy + 0.86, -18.2);
    rack.castShadow = true;
    ig.add(rack);
    // Cardboard storage boxes, oil jugs & paint cans on shelves
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xb08968, roughness: 0.9 });
    [[-18.65, 1.02], [-18.0, 1.02], [-17.55, 1.48]].forEach(([bz, by]) => {
      const carton = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.48), boxMat);
      carton.position.set(-17.30, fy + by, bz);
      ig.add(carton);
    });
    const oilJug = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.14), new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 }));
    oilJug.position.set(-17.28, fy + 1.42, -18.45);
    ig.add(oilJug);
    this.colliders.push({ minX: -17.65, maxX: -17.0, minZ: -19.2, maxZ: -17.2, maxY: 1.9 });

    // Stacked Spare Tires in South-West Garage Corner
    for (let t = 0; t < 2; t++) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14), rubberMat);
      tire.position.set(-17.24, fy + 0.11 + t * 0.23, -20.82);
      tire.castShadow = true;
      ig.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.23, 10), chromeMat);
      rim.position.copy(tire.position);
      ig.add(rim);
    }

    // Aluminum Step Ladder leaning against East Wall North of Door
    const ladder = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.65, 0.46), chromeMat);
    ladder.position.set(-13.26, fy + 0.80, -15.32);
    ladder.rotation.z = 0.12;
    ig.add(ladder);
  }

  // --- Reusable High-Detail Architectural & Furniture Builders ---

  private addEntryDoorTrim(x: number, yBot: number, z: number, width: number, height: number, trimMat: THREE.MeshStandardMaterial): void {
    const casingL = new THREE.Mesh(new THREE.BoxGeometry(0.12, height, 0.08), trimMat);
    casingL.position.set(x - width * 0.5 - 0.04, yBot + height * 0.5, z);
    const casingR = casingL.clone();
    casingR.position.x = x + width * 0.5 + 0.04;
    const header = new THREE.Mesh(new THREE.BoxGeometry(width + 0.34, 0.18, 0.14), trimMat);
    header.position.set(x, yBot + height + 0.09, z);
    this.scene.add(casingL, casingR, header);
  }

  private addFramedWindowX(
    x: number, yBot: number, z: number, w: number, h: number,
    trimMat: THREE.MeshStandardMaterial, shutterMat: THREE.MeshStandardMaterial, flowerBox: boolean,
    target: THREE.Object3D = this.scene
  ): void {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w - 0.10, h - 0.10, 0.05), this.glassMat);
    pane.position.set(x, yBot + h * 0.5, z);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.08, 0.28), trimMat);
    sill.position.set(x, yBot, z);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.20, 0.10, 0.26), trimMat);
    top.position.set(x, yBot + h, z);
    const mV = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, 0.08), trimMat);
    mV.position.set(x, yBot + h * 0.5, z);
    const mH = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, 0.08), trimMat);
    mH.position.set(x, yBot + h * 0.5, z);
    target.add(pane, sill, top, mV, mH);

    // Classic louvered exterior shutters
    const extOffZ = z > -17.8 ? 0.13 : -0.13;
    [-w * 0.5 - 0.20, w * 0.5 + 0.20].forEach((dx) => {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.32, h, 0.04), shutterMat);
      sh.position.set(x + dx, yBot + h * 0.5, z + extOffZ);
      target.add(sh);
    });

    if (flowerBox) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, 0.18, 0.20), trimMat);
      box.position.set(x, yBot - 0.08, z + extOffZ + 0.06);
      target.add(box);
      const colors = [0xe11d48, 0xfbbf24, 0xf472b6, 0x22c55e];
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(
          new THREE.SphereGeometry(0.085, 6, 5),
          new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.7 })
        );
        b.position.set(x - w * 0.30 + i * (w * 0.20), yBot + 0.05, z + extOffZ + 0.08);
        target.add(b);
      }
    }
  }

  private addFramedWindowZ(
    x: number, yBot: number, z: number, d: number, h: number,
    trimMat: THREE.MeshStandardMaterial, shutterMat: THREE.MeshStandardMaterial,
    target: THREE.Object3D = this.scene
  ): void {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.05, h - 0.10, d - 0.10), this.glassMat);
    pane.position.set(x, yBot + h * 0.5, z);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, d + 0.20), trimMat);
    sill.position.set(x, yBot, z);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.10, d + 0.18), trimMat);
    top.position.set(x, yBot + h, z);
    const mV = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.04), trimMat);
    mV.position.set(x, yBot + h * 0.5, z);
    const mH = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, d), trimMat);
    mH.position.set(x, yBot + h * 0.5, z);
    target.add(pane, sill, top, mV, mH);

    const extOffX = x > -9.0 ? 0.13 : -0.13;
    [-d * 0.5 - 0.18, d * 0.5 + 0.18].forEach((dz) => {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, 0.28), shutterMat);
      sh.position.set(x + extOffX, yBot + h * 0.5, z + dz);
      target.add(sh);
    });
  }

  private addSofa(target: THREE.Group, x: number, y: number, z: number, rotY: number, fabricHex: number, woodMat: THREE.MeshStandardMaterial): void {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;
    const fMat = new THREE.MeshStandardMaterial({ color: fabricHex, roughness: 0.88 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.36, 0.86), fMat);
    base.position.y = 0.22;
    base.castShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.62, 0.22), fMat);
    back.position.set(0, 0.56, -0.32);
    back.castShadow = true;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.44, 0.84), fMat);
    armL.position.set(-0.98, 0.42, 0);
    const armR = armL.clone();
    armR.position.x = 0.98;
    grp.add(base, back, armL, armR);
    // Throw pillows
    [[-0.72, 0xfbbf24], [0.72, 0xe2e8f0]].forEach(([px, col]) => {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.30, 0.12), new THREE.MeshStandardMaterial({ color: col, roughness: 0.8 }));
      pil.position.set(px, 0.56, -0.14);
      pil.rotation.z = px < 0 ? 0.22 : -0.22;
      grp.add(pil);
    });
    // Tapered wooden legs
    [[-0.95, -0.35], [0.95, -0.35], [-0.95, 0.35], [0.95, 0.35]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.10, 6), woodMat);
      leg.position.set(lx, 0.05, lz);
      grp.add(leg);
    });
    target.add(grp);
  }

  private addArmchair(target: THREE.Object3D, x: number, y: number, z: number, rotY: number, fabricHex: number, woodHex: number | THREE.MeshStandardMaterial): void {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;
    const fMat = new THREE.MeshStandardMaterial({ color: fabricHex, roughness: 0.86 });
    const wMat = typeof woodHex === 'number' ? new THREE.MeshStandardMaterial({ color: woodHex, roughness: 0.65 }) : woodHex;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.28, 0.68), fMat);
    seat.position.y = 0.28;
    seat.castShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.54, 0.16), fMat);
    back.position.set(0, 0.62, -0.26);
    back.rotation.x = -0.12;
    [-0.36, 0.36].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 0.64), wMat);
      arm.position.set(ax, 0.48, 0);
      grp.add(arm);
    });
    [[-0.30, -0.26], [0.30, -0.26], [-0.30, 0.26], [0.30, 0.26]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.06), wMat);
      leg.position.set(lx, 0.12, lz);
      grp.add(leg);
    });
    grp.add(seat, back);
    target.add(grp);
  }

  private addDiningChair(target: THREE.Group, x: number, y: number, z: number, rotY: number, woodMat: THREE.MeshStandardMaterial): void {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.44), woodMat);
    seat.position.y = 0.44;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.04), woodMat);
    back.position.set(0, 0.69, -0.20);
    [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.04), woodMat);
      leg.position.set(lx, 0.22, lz);
      grp.add(leg);
    });
    grp.add(seat, back);
    target.add(grp);
  }

  private addBookshelf(target: THREE.Group, x: number, y: number, z: number, rotY: number, woodMat: THREE.MeshStandardMaterial): void {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.04, 0.36), woodMat);
    frame.position.y = 1.02;
    frame.castShadow = true;
    grp.add(frame);
    const bookColors = [0x991b1b, 0x1e3a8a, 0x166534, 0xb45309, 0x581c87, 0x0f766e, 0xe2e8f0];
    for (let row = 0; row < 4; row++) {
      const sy = 0.34 + row * 0.42;
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.04, 0.38), woodMat);
      shelf.position.set(0, sy, 0.02);
      grp.add(shelf);
      for (let bIdx = 0; bIdx < 8; bIdx++) {
        const bh = 0.22 + ((row * 3 + bIdx * 5) % 4) * 0.03;
        const book = new THREE.Mesh(
          new THREE.BoxGeometry(0.09, bh, 0.26),
          new THREE.MeshStandardMaterial({ color: bookColors[(row * 3 + bIdx) % bookColors.length], roughness: 0.72 })
        );
        book.position.set(-0.42 + bIdx * 0.12, sy + 0.02 + bh * 0.5, 0.06);
        grp.add(book);
      }
    }
    target.add(grp);
  }

  private addFloorLamp(target: THREE.Group, x: number, y: number, z: number, brassMat: THREE.MeshStandardMaterial): void {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.05, 12), brassMat);
    base.position.set(x, y + 0.025, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.56, 8), brassMat);
    pole.position.set(x, y + 0.80, z);
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.24, 0.30, 14),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfbbf24, emissiveIntensity: 0.55, roughness: 0.7 })
    );
    shade.position.set(x, y + 1.56, z);
    target.add(base, pole, shade);
  }

  private addPottedPlant(target: THREE.Object3D, x: number, y: number, z: number, scale: number): void {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.scale.setScalar(scale);
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.20, 0.14, 0.34, 12),
      new THREE.MeshStandardMaterial({ color: 0xb45c3c, roughness: 0.8 })
    );
    pot.position.y = 0.17;
    pot.castShadow = true;
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.04, 0.65, 6),
      new THREE.MeshStandardMaterial({ color: 0x452b18, roughness: 0.9 })
    );
    stem.position.y = 0.54;
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6d31, roughness: 0.72 });
    [[0, 0.96, 0, 0.26], [0.16, 0.78, 0.10, 0.18], [-0.15, 0.82, -0.10, 0.19], [0.06, 0.80, -0.16, 0.16]].forEach(([lx, ly, lz, lr]) => {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(lr, 8, 7), leafMat);
      leaf.position.set(lx, ly, lz);
      leaf.castShadow = true;
      grp.add(leaf);
    });
    grp.add(pot, stem);
    target.add(grp);
  }

  private addPaintingZ(
    target: THREE.Group, x: number, y: number, z: number, w: number, h: number,
    variant: 'meadow' | 'coast' | 'botanical', frameMat: THREE.MeshStandardMaterial, dirX: number
  ): void {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.05, h + 0.10, w + 0.10), frameMat);
    frame.position.set(x, y, z);
    const canvas = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, h, w),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: Textures.createPaintingTexture(variant), roughness: 0.55 })
    );
    canvas.position.set(x + dirX * 0.02, y, z);
    target.add(frame, canvas);
  }
}

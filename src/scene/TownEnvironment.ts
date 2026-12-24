import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ModelLoader } from './ModelLoader';
import { BoundingBox2D } from './PlayerCharacter';
import { Textures } from './Textures';
import { DrivableCar, CarBodyType } from './DrivableCar';
import { ModernCarGarage } from './ModernCarGarage';

export interface SpeedBumpZone {
  cx: number;
  cz: number;
  axis: 'x' | 'z'; // 'x' = oriented across X-running road (car drives along X), 'z' = across Z-running road
  halfWidth: number;
  length: number;
  height: number;
}

/**
 * LAYER 2: COMPLETE TOWN ROADWAY NETWORK & DEVELOPMENT PLOTS
 * Design Order Step 1: Complete Roads First!
 *  - Connected 3x3 town street grid & perimeter ring loop:
 *      East-West: Oakridge Blvd (z = +24), Main Street / Rue de la Boulangerie (z = -6.5), Harbor Pkwy (z = -28)
 *      North-South: West End Ave (x = -30), Blvd de l'Étoile (x = +14), Dockside Ave (x = +34)
 *  - 9 intersections with zebra crosswalks, stop bars, and overhead traffic signals
 *  - 5 speed bumps for testing the 4-corner spring-damper car suspension
 *  - Clean curbed vacant building plots ready to design houses 1 by 1
 */
export class TownEnvironment {
  private scene: THREE.Scene;
  private modelLoader: ModelLoader;
  public colliders: BoundingBox2D[] = [];
  public cars: DrivableCar[] = [];
  public garage!: ModernCarGarage;
  public readonly cityDetailGroup: THREE.Group = new THREE.Group();
  public speedBumps: SpeedBumpZone[] = [
    { cx: -15.5, cz: -6.5, axis: 'x', halfWidth: 0.48, length: 5.4, height: 0.085 },
    { cx: 5.0, cz: -6.5, axis: 'x', halfWidth: 0.48, length: 5.4, height: 0.085 },
    { cx: -8.0, cz: 27.0, axis: 'x', halfWidth: 0.48, length: 11.2, height: 0.085 },
    { cx: 15.7, cz: 8.5, axis: 'z', halfWidth: 0.48, length: 10.2, height: 0.085 },
    { cx: 15.7, cz: -17.5, axis: 'z', halfWidth: 0.48, length: 10.2, height: 0.085 }
  ];

  // City block & road layout constants (shared between mesh generation & ground height queries)
  private readonly blockCornerRadius = 2.4;
  private readonly sidewalkWidth = 1.6;
  private readonly outerCurveRadius = 9.0;
  private readonly internalBlocks: Array<{ x1: number; x2: number; z1: number; z2: number }> = [
    { x1: -27.0, x2: 10.2, z1: -3.5, z2: 21.0 },   // NW Block (Case 1 Bakery + North Lots)
    { x1: 21.2, x2: 31.0, z1: -3.5, z2: 21.0 },    // NE Block
    { x1: -27.0, x2: 10.2, z1: -25.0, z2: -9.5 },  // SW Block (Modern Car Garage + South Lots)
    { x1: 21.2, x2: 31.0, z1: -25.0, z2: -9.5 }    // SE Block
  ];

  constructor(scene: THREE.Scene, modelLoader: ModelLoader) {
    this.scene = scene;
    this.modelLoader = modelLoader;
    this.buildTown();
  }

  private buildTown() {
    this.scene.add(this.cityDetailGroup);
    this.buildLandscape();
    this.buildRoadNetwork();
    this.buildSpeedBumps();
    this.buildZonedBuildingLots();
    this.garage = new ModernCarGarage(this.scene);
    this.colliders.push(...this.garage.colliders);
    this.buildCase1SiteDetails();
    this.buildStreetFurniture();
  }

  /**
   * Culls secondary city furniture/plots when player drives far into the mountain biome.
   */
  public setNearCity(nearCity: boolean): void {
    if (this.cityDetailGroup.visible !== nearCity) {
      this.cityDetailGroup.visible = nearCity;
    }
  }

  private buildLandscape() {
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: Textures.createGrassTexture(28, 26),
      roughness: 0.92,
      metalness: 0.02
    });

    const townGround = new THREE.Mesh(new THREE.BoxGeometry(109, 0.4, 105), grassMat);
    townGround.position.set(-1, -0.22, -2);
    townGround.receiveShadow = true;
    this.scene.add(townGround);
  }

  /**
   * Returns exact road (0.03m) or raised sidewalk (0.10m) elevation at (x, z),
   * or null if (x, z) lies on grass/plots outside the road & sidewalk network.
   */
  public getGroundHeight(x: number, z: number): number | null {
    const r = this.blockCornerRadius;
    const sw = this.sidewalkWidth;

    // 1. Check 4 internal city blocks (with rounded R=2.4m corners & corner asphalt fillets)
    for (const b of this.internalBlocks) {
      if (x >= b.x1 && x <= b.x2 && z >= b.z1 && z <= b.z2) {
        const dx = Math.max(b.x1 + r - x, 0, x - (b.x2 - r));
        const dz = Math.max(b.z1 + r - z, 0, z - (b.z2 - r));
        if (dx > 0 && dz > 0) {
          const dist = Math.hypot(dx, dz);
          if (dist > r) return 0.03; // Rounded corner asphalt fillet
          if (dist >= r - sw) return 0.10; // Curved corner sidewalk
          return null;
        }
        if (x <= b.x1 + sw || x >= b.x2 - sw || z <= b.z1 + sw || z >= b.z2 - sw) {
          return 0.10;
        }
        return null;
      }
    }

    // 2. Outer curved corner bends (NW, SW, SE) & NE Oakridge taper
    const outerR = this.outerCurveRadius;
    const outerSidewalkR = outerR + sw;

    if (x >= -34.6 && x <= -24.0 && z >= 24.0 && z <= 34.6) {
      const d = Math.hypot(x - (-24.0), z - 24.0);
      if (d <= outerR) return 0.03;
      if (d <= outerSidewalkR) return 0.10;
      return null;
    }
    if (x >= -34.6 && x <= -24.0 && z >= -38.6 && z <= -28.0) {
      const d = Math.hypot(x - (-24.0), z - (-28.0));
      if (d <= outerR) return 0.03;
      if (d <= outerSidewalkR) return 0.10;
      return null;
    }
    if (x >= 28.0 && x <= 38.6 && z >= -38.6 && z <= -28.0) {
      const d = Math.hypot(x - 28.0, z - (-28.0));
      if (d <= outerR) return 0.03;
      if (d <= outerSidewalkR) return 0.10;
      return null;
    }
    if (x >= 31.0 && x <= 37.0 && z >= 21.0 && z <= 34.6) {
      const t = (x - 31.0) / 6.0;
      const northEdge = 33.0 - 6.0 * (0.5 - 0.5 * Math.cos(Math.PI * t));
      if (z <= northEdge) return 0.03;
      if (z <= northEdge + sw) return 0.10;
      return null;
    }

    // 3. Straight 4-lane & 2-lane road corridors
    const onOakridge = x >= -24.0 && x <= 31.0 && z >= 21.0 && z <= 33.0;
    const onMainSt = x >= -33.0 && x <= 37.0 && z >= -9.5 && z <= -3.5;
    const onHarbor = x >= -24.0 && x <= 28.0 && z >= -37.0 && z <= -25.0;
    const onWestEnd = x >= -33.0 && x <= -27.0 && z >= -28.0 && z <= 24.0;
    const onEtoile = x >= 10.2 && x <= 21.2 && z >= -37.0 && z <= 33.0;
    const onDockside = x >= 31.0 && x <= 37.0 && z >= -28.0 && z <= 24.0;
    if (onOakridge || onMainSt || onHarbor || onWestEnd || onEtoile || onDockside) {
      return 0.03;
    }

    // 4. Straight outer perimeter sidewalks
    const onOuterN = x >= -24.0 && x <= 31.0 && z >= 33.0 && z <= 34.6;
    const onOuterS = x >= -24.0 && x <= 28.0 && z >= -38.6 && z <= -37.0;
    const onOuterW = x >= -34.6 && x <= -33.0 && z >= -28.0 && z <= 24.0;
    const onOuterE = x >= 37.0 && x <= 38.6 && z >= -28.0 && z <= 21.0;
    if (onOuterN || onOuterS || onOuterW || onOuterE) {
      return 0.10;
    }

    return null;
  }

  /**
   * STEP 1: CONNECTED CITY ROADWAY NETWORK WITH 4-LANE BOULEVARDS & CURVED CORNERS
   *  - 4-Lane Boulevards: Oakridge Blvd (12m), Harbor Pkwy (12m), Blvd de l'Étoile (11m)
   *  - 2-Lane Streets: Main Street (6m), West End Ave (6m), Dockside Ave (6m)
   *  - Rounded corners (R=2.4m) on all internal city blocks & sweeping R=9.0m outer bends
   */
  private buildRoadNetwork() {
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: Textures.createAsphaltTexture(18, 3),
      roughness: 0.88
    });
    const roadVertMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: Textures.createAsphaltTexture(3, 18),
      roughness: 0.88
    });
    const roadExtrudeMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: Textures.createAsphaltTexture(0.25, 0.25),
      roughness: 0.88
    });
    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: Textures.createSidewalkTexture(0.35, 0.35),
      roughness: 0.78
    });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x94A3B8, roughness: 0.72 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xF8FAFC, roughness: 0.45 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xFBBF24, roughness: 0.45 });

    const extrudeFlat = (shape: THREE.Shape, height: number, curveSegments: number = 14): THREE.BufferGeometry => {
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: false,
        curveSegments
      });
      geo.rotateX(-Math.PI / 2);
      return geo;
    };

    // Helper: create a rounded-rectangle Shape in (x, -z) space
    const makeRoundedRectShape = (x1: number, x2: number, z1: number, z2: number, r: number): THREE.Shape => {
      const s = new THREE.Shape();
      // In shape coords: sx = worldX, sy = -worldZ
      // Note: world z1 (south) -> sy = -z1 (top in 2D), world z2 (north) -> sy = -z2 (bottom in 2D)
      const syBottom = -z2;
      const syTop = -z1;
      s.moveTo(x1 + r, syBottom);
      s.lineTo(x2 - r, syBottom);
      s.absarc(x2 - r, syBottom + r, r, -Math.PI / 2, 0, false);
      s.lineTo(x2, syTop - r);
      s.absarc(x2 - r, syTop - r, r, 0, Math.PI / 2, false);
      s.lineTo(x1 + r, syTop);
      s.absarc(x1 + r, syTop - r, r, Math.PI / 2, Math.PI, false);
      s.lineTo(x1, syBottom + r);
      s.absarc(x1 + r, syBottom + r, r, Math.PI, Math.PI * 1.5, false);
      return s;
    };

    const yellowLineGeos: THREE.BufferGeometry[] = [];
    const whiteStripeGeos: THREE.BufferGeometry[] = [];
    const pushBox = (
      list: THREE.BufferGeometry[],
      w: number, h: number, d: number,
      x: number, y: number, z: number,
      rotY: number = 0
    ) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (rotY !== 0) g.rotateY(rotY);
      g.translate(x, y, z);
      list.push(g);
    };

    // --- 1. EAST-WEST ROADS (Oakridge 4-lane, Main St 2-lane, Harbor Pkwy 4-lane) ---
    // Oakridge Blvd (4-lane, z in [21, 33], x in [-24, 31])
    const oakridgeMesh = new THREE.Mesh(new THREE.BoxGeometry(55.0, 0.06, 12.0), roadMat);
    oakridgeMesh.position.set(3.5, 0.03, 27.0);
    oakridgeMesh.receiveShadow = true;
    this.scene.add(oakridgeMesh);

    // Harbor Pkwy (4-lane, z in [-37, -25], x in [-24, 28])
    const harborMesh = new THREE.Mesh(new THREE.BoxGeometry(52.0, 0.06, 12.0), roadMat);
    harborMesh.position.set(2.0, 0.03, -31.0);
    harborMesh.receiveShadow = true;
    this.scene.add(harborMesh);

    // Main Street / Rue de la Boulangerie (2-lane, z in [-9.5, -3.5], x in [-33, 37])
    const mainStMesh = new THREE.Mesh(new THREE.BoxGeometry(70.0, 0.06, 6.0), roadMat);
    mainStMesh.position.set(2.0, 0.03, -6.5);
    mainStMesh.receiveShadow = true;
    this.scene.add(mainStMesh);

    // --- 2. NORTH-SOUTH AVENUES (West End 2-lane, Blvd de l'Étoile 4-lane, Dockside 2-lane) ---
    const westEndMesh = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.06, 52.0), roadVertMat);
    westEndMesh.position.set(-30.0, 0.032, -2.0);
    westEndMesh.receiveShadow = true;
    this.scene.add(westEndMesh);

    const etoileMesh = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.06, 70.0), roadVertMat);
    etoileMesh.position.set(15.7, 0.032, -2.0);
    etoileMesh.receiveShadow = true;
    this.scene.add(etoileMesh);

    const docksideMesh = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.06, 52.0), roadVertMat);
    docksideMesh.position.set(34.0, 0.032, -2.0);
    docksideMesh.receiveShadow = true;
    this.scene.add(docksideMesh);

    // --- 3. SWEPT CURVED OUTER CORNERS & NE TAPER + CORNER ASPHALT FILLETS ---
    // Helper to build a sweeping 90-degree outer road bend
    const buildOuterCornerAsphalt = (
      cx: number, cz: number, rOuter: number,
      startAngle: number, endAngle: number,
      innerCornerX: number, innerCornerZ: number
    ) => {
      const s = new THREE.Shape();
      // Convert world (cx, cz) -> shape (cx, -cz); note Y flip negates angles
      const sy = -cz;
      s.moveTo(innerCornerX, -innerCornerZ);
      s.absarc(cx, sy, rOuter, startAngle, endAngle, false);
      s.closePath();
      const mesh = new THREE.Mesh(extrudeFlat(s, 0.06, 18), roadExtrudeMat);
      mesh.position.y = 0.001;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };

    // NW Outer Bend: center (-24, 24), arc from (-33, 24) to (-24, 33) -> in shape (x, -z): (-24, -24), angle PI to 1.5*PI
    buildOuterCornerAsphalt(-24.0, 24.0, this.outerCurveRadius, Math.PI, Math.PI * 1.5, -24.0, 21.0);
    // SW Outer Bend: center (-24, -28), arc from (-24, -37) to (-33, -28) -> in shape: (-24, 28), angle 0.5*PI to PI
    buildOuterCornerAsphalt(-24.0, -28.0, this.outerCurveRadius, Math.PI * 0.5, Math.PI, -24.0, -25.0);
    // SE Outer Bend: center (28, -28), arc from (37, -28) to (28, -37) -> in shape: (28, 28), angle 0 to 0.5*PI
    buildOuterCornerAsphalt(28.0, -28.0, this.outerCurveRadius, 0, Math.PI * 0.5, 28.0, -25.0);

    // NE Oakridge Curved Taper (x in [31, 37], z from [21..33] down to [21..27])
    const neTaperShape = new THREE.Shape();
    neTaperShape.moveTo(31.0, -21.0);
    neTaperShape.lineTo(37.0, -21.0);
    neTaperShape.lineTo(37.0, -27.0);
    for (let i = 1; i <= 12; i++) {
      const t = 1 - i / 12;
      const x = 31.0 + t * 6.0;
      const zNorth = 33.0 - 6.0 * (0.5 - 0.5 * Math.cos(Math.PI * t));
      neTaperShape.lineTo(x, -zNorth);
    }
    neTaperShape.closePath();
    const neTaperMesh = new THREE.Mesh(extrudeFlat(neTaperShape, 0.06, 12), roadExtrudeMat);
    neTaperMesh.position.y = 0.001;
    neTaperMesh.receiveShadow = true;
    this.scene.add(neTaperMesh);

    // Asphalt corner fillets under the 4 rounded corners of every internal city block
    const r = this.blockCornerRadius;
    this.internalBlocks.forEach(b => {
      const corners: Array<[number, number]> = [
        [b.x1 + r / 2, b.z1 + r / 2],
        [b.x2 - r / 2, b.z1 + r / 2],
        [b.x1 + r / 2, b.z2 - r / 2],
        [b.x2 - r / 2, b.z2 - r / 2]
      ];
      corners.forEach(([fx, fz]) => {
        const fillet = new THREE.Mesh(new THREE.BoxGeometry(r, 0.056, r), roadExtrudeMat);
        fillet.position.set(fx, 0.028, fz);
        fillet.receiveShadow = true;
        this.scene.add(fillet);
      });
    });

    // --- 4. LANE MARKINGS (4-LANE DOUBLE YELLOW + DASHED WHITE, 2-LANE DASHED YELLOW) ---
    // Oakridge Blvd (4-lane, z=27): double yellow centerline + dashed white lane dividers at z=24 & z=30
    const addDoubleYellowEW = (xStart: number, xEnd: number, zCenter: number, skipXs: Array<[number, number]>) => {
      for (let x = xStart; x < xEnd; x += 1.5) {
        const segMid = x + 0.75;
        if (skipXs.some(([a, b]) => segMid >= a && segMid <= b)) continue;
        pushBox(yellowLineGeos, 1.52, 0.008, 0.12, segMid, 0.063, zCenter - 0.14);
        pushBox(yellowLineGeos, 1.52, 0.008, 0.12, segMid, 0.063, zCenter + 0.14);
      }
    };
    const addDashedWhiteEW = (xStart: number, xEnd: number, zLane: number, skipXs: Array<[number, number]>) => {
      for (let x = xStart; x <= xEnd; x += 3.0) {
        if (skipXs.some(([a, b]) => x >= a && x <= b)) continue;
        pushBox(whiteStripeGeos, 1.4, 0.008, 0.12, x, 0.063, zLane);
      }
    };

    const etoileSkip: Array<[number, number]> = [[8.5, 22.9]];
    addDoubleYellowEW(-23.5, 30.5, 27.0, etoileSkip);
    addDashedWhiteEW(-22.5, 29.5, 24.0, etoileSkip);
    addDashedWhiteEW(-22.5, 29.5, 30.0, etoileSkip);

    addDoubleYellowEW(-23.5, 27.5, -31.0, etoileSkip);
    addDashedWhiteEW(-22.5, 26.5, -28.0, etoileSkip);
    addDashedWhiteEW(-22.5, 26.5, -34.0, etoileSkip);

    // Main Street (2-lane, z=-6.5): dashed yellow centerline
    for (let x = -25.0; x <= 29.0; x += 3.0) {
      if (x >= 8.5 && x <= 22.9) continue;
      pushBox(yellowLineGeos, 1.5, 0.008, 0.16, x, 0.063, -6.5);
    }

    // Blvd de l'Étoile (4-lane, x=15.7): double yellow centerline + dashed white lane dividers at x=12.95 & x=18.45
    const ewSkips: Array<[number, number]> = [[-11.0, -2.0], [19.5, 33.5], [-37.5, -23.5]];
    for (let z = -23.0; z <= 19.0; z += 1.5) {
      const segMid = z + 0.75;
      if (ewSkips.some(([a, b]) => segMid >= a && segMid <= b)) continue;
      pushBox(yellowLineGeos, 0.12, 0.008, 1.52, 15.7 - 0.14, 0.064, segMid);
      pushBox(yellowLineGeos, 0.12, 0.008, 1.52, 15.7 + 0.14, 0.064, segMid);
    }
    for (let z = -22.5; z <= 18.5; z += 3.0) {
      if (ewSkips.some(([a, b]) => z >= a && z <= b)) continue;
      pushBox(whiteStripeGeos, 0.12, 0.008, 1.4, 12.95, 0.064, z);
      pushBox(whiteStripeGeos, 0.12, 0.008, 1.4, 18.45, 0.064, z);
    }

    // West End Ave (x=-30) & Dockside Ave (x=34) (2-lane): dashed yellow centerlines
    [-30.0, 34.0].forEach(rx => {
      for (let z = -23.0; z <= 19.0; z += 3.0) {
        if (Math.abs(z - (-6.5)) < 4.5) continue;
        pushBox(yellowLineGeos, 0.16, 0.008, 1.5, rx, 0.064, z);
      }
    });

    // Curved dashed yellow centerlines around NW, SW, SE outer bends
    const addCurvedCenterDashes = (cx: number, cz: number, arcR: number, aStart: number, aEnd: number) => {
      const steps = 4;
      for (let i = 0; i < steps; i++) {
        const a = aStart + ((i + 0.5) / steps) * (aEnd - aStart);
        const px = cx + Math.cos(a) * arcR;
        const pz = cz + Math.sin(a) * arcR;
        pushBox(yellowLineGeos, 1.3, 0.008, 0.16, px, 0.064, pz, -a + Math.PI / 2);
      }
    };
    addCurvedCenterDashes(-24.0, 24.0, 6.0, Math.PI / 2, Math.PI);        // NW bend
    addCurvedCenterDashes(-24.0, -28.0, 6.0, Math.PI, Math.PI * 1.5);   // SW bend
    addCurvedCenterDashes(28.0, -28.0, 6.0, Math.PI * 1.5, Math.PI * 2); // SE bend

    // --- 5. CROSSWALKS AT INTERSECTIONS (Scaled to 2-lane & 4-lane widths) ---
    const addCrosswalk = (cx: number, cz: number, horizontal: boolean, spanHalf: number) => {
      for (let s = -spanHalf; s <= spanHalf; s += 0.85) {
        pushBox(
          whiteStripeGeos,
          horizontal ? 0.42 : 1.5,
          0.01,
          horizontal ? 1.5 : 0.42,
          horizontal ? cx + s : cx,
          0.066,
          horizontal ? cz : cz + s
        );
      }
    };

    const intersections: Array<{ ix: number; iz: number; wX: number; wZ: number }> = [
      { ix: -30.0, iz: 27.0, wX: 6.0, wZ: 12.0 },
      { ix: 15.7, iz: 27.0, wX: 11.0, wZ: 12.0 },
      { ix: 34.0, iz: 24.0, wX: 6.0, wZ: 6.0 },
      { ix: -30.0, iz: -6.5, wX: 6.0, wZ: 6.0 },
      { ix: 15.7, iz: -6.5, wX: 11.0, wZ: 6.0 },
      { ix: 34.0, iz: -6.5, wX: 6.0, wZ: 6.0 },
      { ix: -30.0, iz: -31.0, wX: 6.0, wZ: 12.0 },
      { ix: 15.7, iz: -31.0, wX: 11.0, wZ: 12.0 },
      { ix: 34.0, iz: -31.0, wX: 6.0, wZ: 12.0 }
    ];

    intersections.forEach(({ ix, iz, wX, wZ }) => {
      const halfX = wX / 2 - 0.8;
      const halfZ = wZ / 2 - 0.8;
      if (iz < 24.0) addCrosswalk(ix, iz + wZ / 2 + 1.0, true, halfX);
      if (iz > -28.0) addCrosswalk(ix, iz - wZ / 2 - 1.0, true, halfX);
      if (ix > -28.0) addCrosswalk(ix - wX / 2 - 1.0, iz, false, halfZ);
      if (ix < 32.0) addCrosswalk(ix + wX / 2 + 1.0, iz, false, halfZ);
    });

    const mergedYellow = mergeGeometries(yellowLineGeos, false);
    if (mergedYellow) {
      this.scene.add(new THREE.Mesh(mergedYellow, yellowMat));
    }
    yellowLineGeos.forEach(g => g.dispose());

    const mergedWhite = mergeGeometries(whiteStripeGeos, false);
    if (mergedWhite) {
      this.scene.add(new THREE.Mesh(mergedWhite, whiteMat));
    }
    whiteStripeGeos.forEach(g => g.dispose());

    // --- 6. ROUNDED INTERNAL BLOCK SIDEWALKS & STONE CURBS (R=2.4m CORNERS) ---
    const sw = this.sidewalkWidth;
    this.internalBlocks.forEach(b => {
      const outerShape = makeRoundedRectShape(b.x1, b.x2, b.z1, b.z2, r);
      const innerHole = makeRoundedRectShape(b.x1 + sw, b.x2 - sw, b.z1 + sw, b.z2 - sw, Math.max(0.4, r - sw));
      outerShape.holes.push(innerHole);

      const walkMesh = new THREE.Mesh(extrudeFlat(outerShape, 0.10, 14), sidewalkMat);
      walkMesh.receiveShadow = true;
      this.scene.add(walkMesh);

      // Matching rounded stone curb ring (0.14m wide, 0.11m tall)
      const curbShape = makeRoundedRectShape(b.x1, b.x2, b.z1, b.z2, r);
      const curbHole = makeRoundedRectShape(b.x1 + 0.14, b.x2 - 0.14, b.z1 + 0.14, b.z2 - 0.14, Math.max(0.4, r - 0.14));
      curbShape.holes.push(curbHole);
      const curbMesh = new THREE.Mesh(extrudeFlat(curbShape, 0.11, 14), curbMat);
      curbMesh.receiveShadow = true;
      this.scene.add(curbMesh);
    });

    // --- 7. OUTER PERIMETER SIDEWALKS & SWEPT CURVED CORNERS ---
    const addStraightOuterWalk = (w: number, d: number, cx: number, cz: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.10, d), sidewalkMat);
      m.position.set(cx, 0.05, cz);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    addStraightOuterWalk(55.0, sw, 3.5, 33.8);   // North outer (along 4-lane Oakridge)
    addStraightOuterWalk(52.0, sw, 2.0, -37.8);  // South outer (along 4-lane Harbor)
    addStraightOuterWalk(sw, 52.0, -33.8, -2.0); // West outer (along West End Ave)
    addStraightOuterWalk(sw, 49.0, 37.8, -3.5);  // East outer south of Oakridge exit

    const addCurvedOuterWalk = (cx: number, cz: number, rIn: number, rOut: number, aStart: number, aEnd: number) => {
      const s = new THREE.Shape();
      const sy = -cz;
      s.absarc(cx, sy, rOut, aStart, aEnd, false);
      s.absarc(cx, sy, rIn, aEnd, aStart, true);
      s.closePath();
      const mesh = new THREE.Mesh(extrudeFlat(s, 0.10, 18), sidewalkMat);
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      // Curved outer curb
      const cs = new THREE.Shape();
      cs.absarc(cx, sy, rIn + 0.14, aStart, aEnd, false);
      cs.absarc(cx, sy, rIn, aEnd, aStart, true);
      cs.closePath();
      this.scene.add(new THREE.Mesh(extrudeFlat(cs, 0.11, 18), curbMat));
    };
    const oR = this.outerCurveRadius;
    addCurvedOuterWalk(-24.0, 24.0, oR, oR + sw, Math.PI, Math.PI * 1.5);        // NW outer curve
    addCurvedOuterWalk(-24.0, -28.0, oR, oR + sw, Math.PI * 0.5, Math.PI);      // SW outer curve
    addCurvedOuterWalk(28.0, -28.0, oR, oR + sw, 0, Math.PI * 0.5);             // SE outer curve

    // NE Taper Outer Sidewalk (from (31, 33..34.6) curving smoothly to (37, 27..28.6))
    const neWalkShape = new THREE.Shape();
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = 31.0 + t * 6.0;
      const zNorth = 33.0 - 6.0 * (0.5 - 0.5 * Math.cos(Math.PI * t));
      if (i === 0) neWalkShape.moveTo(x, -zNorth);
      else neWalkShape.lineTo(x, -zNorth);
    }
    for (let i = 12; i >= 0; i--) {
      const t = i / 12;
      const x = 31.0 + t * 6.0;
      const zNorth = 33.0 - 6.0 * (0.5 - 0.5 * Math.cos(Math.PI * t)) + sw;
      neWalkShape.lineTo(x, -zNorth);
    }
    neWalkShape.closePath();
    const neWalkMesh = new THREE.Mesh(extrudeFlat(neWalkShape, 0.10, 12), sidewalkMat);
    neWalkMesh.receiveShadow = true;
    this.scene.add(neWalkMesh);

    // Oakridge Blvd East Asphalt Apron extending smoothly to Mountain Trailhead (x = 37 -> 47)
    const eastExitMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: Textures.createAsphaltTexture(3, 3),
      roughness: 0.88
    });
    const eastExitRoad = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.06, 6.0), eastExitMat);
    eastExitRoad.position.set(42.0, 0.03, 24.0);
    eastExitRoad.receiveShadow = true;
    this.scene.add(eastExitRoad);
  }

  /**
   * 3D Asphalt Speed Bumps with Yellow Chevron Stripes (Tests Car 4-Corner Suspension!)
   */
  private buildSpeedBumps() {
    const bumpMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.8 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xFACC15, roughness: 0.5 });

    this.speedBumps.forEach((sb, idx) => {
      const grp = new THREE.Group();
      grp.name = `speedBump_${idx}`;
      grp.position.set(sb.cx, 0.03, sb.cz);
      // Canonical bump spans X (across Z-running roads); rotate 90° around Y for X-running roads
      grp.rotation.y = sb.axis === 'x' ? Math.PI / 2 : 0;

      // CylinderGeometry axis is Y (length), half-arc (0..PI) bulges in +X (halfWidth).
      // Scale local X to exact bump height, then rotate +90° around Z so +X -> +Y (up) and Y -> -X (span).
      const bumpGeo = new THREE.CylinderGeometry(sb.halfWidth, sb.halfWidth, sb.length, 14, 1, false, 0, Math.PI);
      const bump = new THREE.Mesh(bumpGeo, bumpMat);
      bump.scale.set(sb.height / sb.halfWidth, 1, 1);
      bump.rotation.z = Math.PI / 2;
      bump.castShadow = true;
      bump.receiveShadow = true;
      grp.add(bump);

      // Yellow visibility warning bars running cleanly across the bump crest
      const halfSpan = sb.length * 0.42;
      for (let i = -halfSpan; i <= halfSpan; i += 1.05) {
        const mark = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.015, sb.halfWidth * 0.9),
          stripeMat
        );
        mark.position.set(i, sb.height - 0.002, 0);
        grp.add(mark);
      }

      this.scene.add(grp);
    });
  }

  /**
   * Vacant Zoned Building Plots (Curbed & Marked Ready to Design Houses 1 by 1)
   */
  private buildZonedBuildingLots() {
    const padMat = new THREE.MeshStandardMaterial({ color: 0x65A30D, roughness: 0.92 });
    const borderMat = new THREE.MeshStandardMaterial({ color: 0x94A3B8, roughness: 0.7 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0xF59E0B, roughness: 0.5 });

    const zonedLots: Array<{ label: string; x1: number; x2: number; z1: number; z2: number }> = [
      // South Block along Main Street (PLOT 03 developed as Modern Glass Car Garage)
      { label: 'PLOT 01', x1: -24.5, x2: -15.5, z1: -22.5, z2: -12.0 },
      { label: 'PLOT 02', x1: -13.5, x2: -4.5, z1: -22.5, z2: -12.0 },
      // East of Case 1 along Main Street
      { label: 'PLOT 04', x1: 6.0, x2: 9.2, z1: 1.0, z2: 9.0 },
      // North Block facing Oakridge Blvd
      { label: 'PLOT 05', x1: -24.5, x2: -12.0, z1: 11.5, z2: 19.0 },
      { label: 'PLOT 06', x1: -9.0, x2: 8.5, z1: 11.5, z2: 19.0 },
      // NE & SE City Blocks (east of 4-lane Blvd de l'Étoile)
      { label: 'PLOT 07', x1: 23.0, x2: 29.2, z1: -1.5, z2: 18.5 },
      { label: 'PLOT 08', x1: 23.0, x2: 29.2, z1: -22.5, z2: -12.0 }
    ];

    zonedLots.forEach(lot => {
      const w = lot.x2 - lot.x1;
      const d = lot.z2 - lot.z1;
      const cx = (lot.x1 + lot.x2) / 2;
      const cz = (lot.z1 + lot.z2) / 2;

      const pad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), padMat);
      pad.position.set(cx, 0.02, cz);
      pad.receiveShadow = true;
      this.scene.add(pad);

      // Subtle low stone lot edge outline
      const curbN = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.12), borderMat);
      curbN.position.set(cx, 0.04, lot.z2);
      this.scene.add(curbN);
      const curbS = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.12), borderMat);
      curbS.position.set(cx, 0.04, lot.z1);
      this.scene.add(curbS);

      // Corner surveyor stakes
      [[lot.x1, lot.z1], [lot.x2, lot.z1], [lot.x1, lot.z2], [lot.x2, lot.z2]].forEach(([sx, sz]) => {
        const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 6), postMat);
        stake.position.set(sx, 0.22, sz);
        this.scene.add(stake);
      });
    });
  }

  /**
   * Case 1 Bakery Front Driveway, Porch Walkway & Property Fences (keeps Case 1 playable)
   */
  private buildCase1SiteDetails() {
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: Textures.createAsphaltTexture(2, 2),
      roughness: 0.85
    });
    const stonePathMat = new THREE.MeshStandardMaterial({ color: 0x94A3B8, roughness: 0.75 });

    // Driveway Apron connecting Main Street (z = -3.5) to Case 1 Garage/Lot (-10.2)
    const driveway = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.06, 5.4), asphaltMat);
    driveway.position.set(-10.2, 0.04, -0.8);
    driveway.receiveShadow = true;
    this.scene.add(driveway);

    // Walkway connecting Sidewalk to Bakery Porch
    const walkToPorch = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 1.8), stonePathMat);
    walkToPorch.position.set(0, 0.05, -2.2);
    walkToPorch.receiveShadow = true;
    this.scene.add(walkToPorch);

    // White Picket Fence behind Case 1 Bakery
    [-3.2, 3.2].forEach(fx => {
      const fence = this.modelLoader.instantiate('fence_picket', {
        position: [fx, 0, 9.8],
        castShadow: true
      });
      this.scene.add(fence);
    });
    this.colliders.push({ minX: -5.2, maxX: -1.2, minZ: 9.6, maxZ: 10.0 });
    this.colliders.push({ minX: 1.2, maxX: 5.2, minZ: 9.6, maxZ: 10.0 });
  }

  /**
   * Traffic Signals, Streetlights, Street Signs, Road Loop Trees & Varied Drivable Vehicles (Sedans, SUVs, Hatchbacks)
   */
  private buildStreetFurniture() {
    // 1. 4-Way Traffic Signal Gantries at Central Crossroad (15.7, -6.5)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.4, metalness: 0.8 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.5 });
    const redGlow = new THREE.MeshStandardMaterial({ color: 0xEF4444, emissive: 0xDC2626, emissiveIntensity: 1.1 });
    const greenGlow = new THREE.MeshStandardMaterial({ color: 0x22C55E, emissive: 0x16A34A, emissiveIntensity: 1.2 });

    [
      { x: 9.2, z: -2.5, rotY: 0, isGreen: true },
      { x: 22.2, z: -10.5, rotY: Math.PI, isGreen: true },
      { x: 22.2, z: -2.5, rotY: -Math.PI / 2, isGreen: false },
      { x: 9.2, z: -10.5, rotY: Math.PI / 2, isGreen: false }
    ].forEach(sig => {
      const g = new THREE.Group();
      g.position.set(sig.x, 0.10, sig.z);
      g.rotation.y = sig.rotY;

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.13, 4.6, 8), poleMat);
      pole.position.y = 2.3;
      pole.castShadow = true;
      g.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.12), poleMat);
      arm.position.set(1.6, 4.5, 0);
      g.add(arm);

      const box = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.85, 0.30), housingMat);
      box.position.set(2.9, 4.15, 0);
      g.add(box);

      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.10, 8, 8),
        sig.isGreen ? greenGlow : redGlow
      );
      lamp.position.set(2.9, sig.isGreen ? 3.92 : 4.38, 0.14);
      g.add(lamp);

      this.cityDetailGroup.add(g);
      this.colliders.push({ minX: sig.x - 0.3, maxX: sig.x + 0.3, minZ: sig.z - 0.3, maxZ: sig.z + 0.3 });
    });

    // 2. Streetlights Along All Main Avenues
    const lampPositions: Array<[number, number, number]> = [
      [-22.0, 0, -2.5], [-12.5, 0, -2.5], [-2.8, 0, -2.5], [6.8, 0, -2.5],
      [-18.0, 0, -10.2], [8.8, 0, -10.2],
      [-22.0, 0, 20.2], [2.0, 0, 20.2], [25.0, 0, 20.2],
      [9.4, 0, 8.0], [9.4, 0, -18.0], [29.8, 0, 8.0]
    ];

    lampPositions.forEach(lp => {
      const lamp = this.modelLoader.instantiate('streetlight', { position: lp, castShadow: false });
      this.cityDetailGroup.add(lamp);
      this.colliders.push({ minX: lp[0] - 0.25, maxX: lp[0] + 0.25, minZ: lp[2] - 0.25, maxZ: lp[2] + 0.25 });
    });

    // 3. Boulevard Trees along Road Medians & Sidewalk Corners
    const treePositions: Array<{ type: 'oak' | 'pine'; pos: [number, number, number]; scale?: number }> = [
      { type: 'oak', pos: [-25.5, 0, -2.4], scale: 1.05 },
      { type: 'oak', pos: [8.0, 0, -2.4], scale: 1.0 },
      { type: 'oak', pos: [-25.5, 0, -10.4], scale: 1.1 },
      { type: 'oak', pos: [24.5, 0, 20.0], scale: 1.15 },
      { type: 'pine', pos: [-35.2, 0, 12.0], scale: 1.3 },
      { type: 'pine', pos: [-35.2, 0, -16.0], scale: 1.25 },
      { type: 'pine', pos: [39.2, 0, 10.0], scale: 1.35 },
      { type: 'oak', pos: [39.2, 0, -16.0], scale: 1.2 }
    ];
    treePositions.forEach(t => {
      const tree = this.modelLoader.instantiate(t.type === 'oak' ? 'tree_oak' : 'tree_pine', {
        position: t.pos,
        scale: t.scale ?? 1.0,
        castShadow: true
      });
      this.cityDetailGroup.add(tree);
      this.colliders.push({ minX: t.pos[0] - 0.45, maxX: t.pos[0] + 0.45, minZ: t.pos[2] - 0.45, maxZ: t.pos[2] + 0.45 });
    });

    // 4. Fire Hydrant & Mailbox near Bakery
    this.cityDetailGroup.add(this.modelLoader.instantiate('fire_hydrant', { position: [9.4, 0.10, -2.8], castShadow: false }));
    this.cityDetailGroup.add(this.modelLoader.instantiate('mailbox', { position: [2.2, 0.10, -2.6], castShadow: false }));

    // 5. Drivable Vehicles Across the Road Network (Sedans, SUVs & Small Hatchbacks)
    const vehicleFleet: Array<{
      id: string;
      name: string;
      modelKey: string;
      bodyType: CarBodyType;
      position: [number, number, number];
      heading: number;
    }> = [
      // Sedans
      {
        id: 'car_bureau_cruiser',
        name: 'Claims Bureau Inspector Cruiser (Sedan)',
        modelKey: 'car_sedan_navy',
        bodyType: 'sedan',
        position: [-4.2, 0.03, -4.8],
        heading: Math.PI / 2 // Facing East along Main Street toward speed bumps & crossroad
      },
      {
        id: 'car_driveway_sedan',
        name: "Pierre's Sport Sedan",
        modelKey: 'car_sedan',
        bodyType: 'sedan',
        position: [-10.2, 0.07, -0.6],
        heading: Math.PI
      },
      {
        id: 'car_avenue_coupe',
        name: 'Amber Town Sedan',
        modelKey: 'car_sedan_cream',
        bodyType: 'sedan',
        position: [19.6, 0.03, -13.2],
        heading: 0
      },
      {
        id: 'car_harbor_sedan',
        name: 'Silver Executive Sedan',
        modelKey: 'car_sedan_silver',
        bodyType: 'sedan',
        position: [2.0, 0.03, -32.5],
        heading: Math.PI / 2
      },
      // SUVs
      {
        id: 'car_urban_suv',
        name: 'Pearl Urban Crossover SUV',
        modelKey: 'car_suv_white',
        bodyType: 'suv',
        position: [17.1, 0.03, 2.0],
        heading: 0
      },
      {
        id: 'car_trail_suv',
        name: 'Highland Trail 4x4 SUV',
        modelKey: 'car_suv_green',
        bodyType: 'suv',
        position: [-21.5, 0.03, -8.2],
        heading: -Math.PI / 2
      },
      {
        id: 'car_dockside_suv',
        name: 'Dockside Patrol 4x4 SUV',
        modelKey: 'car_suv_charcoal',
        bodyType: 'suv',
        position: [32.6, 0.03, -16.5],
        heading: Math.PI
      },
      {
        id: 'car_ridge_ranger_suv',
        name: 'Pinecrest Trailhead 4x4 SUV',
        modelKey: 'car_suv_green',
        bodyType: 'suv',
        position: [41.5, 0.03, 22.3],
        heading: Math.PI / 2 // Parked at Oakridge East Trailhead facing Mountain Bridge & Ridge
      },
      {
        id: 'car_endeavour_red',
        name: 'Sunset Red Endeavour 4x4 SUV',
        modelKey: 'car_endeavour_red',
        bodyType: 'endeavour',
        position: [2.0, 0.03, 22.4],
        heading: Math.PI / 2 // Parked along Oakridge Blvd
      },
      {
        id: 'car_endeavour_black',
        name: 'Obsidian Sport Endeavour 4x4 SUV',
        modelKey: 'car_endeavour_black',
        bodyType: 'endeavour',
        position: [-28.4, 0.03, 8.5],
        heading: 0 // Parked along West End Ave
      },
      // Small Hatchbacks
      {
        id: 'car_bakery_hatch',
        name: 'Mint City Hatchback',
        modelKey: 'car_hatchback_mint',
        bodyType: 'hatchback',
        position: [-0.8, 0.03, -8.2],
        heading: -Math.PI / 2
      },
      {
        id: 'car_pocket_hatch',
        name: 'Sunburst Pocket Hatchback',
        modelKey: 'car_hatchback_yellow',
        bodyType: 'hatchback',
        position: [11.6, 0.03, 15.2],
        heading: Math.PI
      },
      {
        id: 'car_oakridge_hatch',
        name: 'Coral Compact Hatchback',
        modelKey: 'car_hatchback_coral',
        bodyType: 'hatchback',
        position: [-16.0, 0.03, 22.4],
        heading: Math.PI / 2
      },
      // Mini Cooper S (Openable Panoramic Sunroof)
      {
        id: 'car_mini_sunny',
        name: 'Sunny Yellow Mini Cooper S',
        modelKey: 'car_mini_sunny',
        bodyType: 'mini',
        position: [4.5, 0.03, -8.2],
        heading: -Math.PI / 2
      },
      {
        id: 'car_mini_sage',
        name: 'British Sage Mini Cooper S',
        modelKey: 'car_mini_sage',
        bodyType: 'mini',
        position: [11.8, 0.03, -15.5],
        heading: Math.PI
      },
      // Classic 1st-Gen Mid-Engine Supercar (1991 Honda NSX NA1)
      {
        id: 'car_nsx_red',
        name: '1991 Honda NSX (NA1)',
        modelKey: 'car_nsx_red',
        bodyType: 'nsx',
        position: [-7.2, 0.03, -8.2],
        heading: -Math.PI / 2
      },
      // Motorcycles (Proportioned 1:1 with Detective & Vehicles)
      {
        id: 'bike_garage_scrambler',
        name: 'Apex Twin-800 Street Scrambler',
        modelKey: 'bike_scrambler_crimson',
        bodyType: 'motorcycle',
        position: [4.6, 0.10, -10.9],
        heading: -Math.PI / 2 // Parked cleanly on the Modern Glass Car Garage forecourt
      },
      {
        id: 'bike_garage_h2',
        name: 'Apex H2-R Supercharged Sportbike',
        modelKey: 'bike_sportbike_h2',
        bodyType: 'sportbike',
        position: [7.0, 0.10, -10.9],
        heading: -Math.PI * 0.72 // Angled heroically on the Modern Glass Car Garage showcase apron
      },
      {
        id: 'bike_trail_scrambler',
        name: 'Pinecrest Dual-Sport 800 Moto',
        modelKey: 'bike_scrambler_slate',
        bodyType: 'motorcycle',
        position: [43.5, 0.04, 25.8],
        heading: Math.PI / 2 // Parked at the Mountain Trailhead ready for offroad climbs
      }
    ];

    vehicleFleet.forEach((v) => {
      const carModel = this.modelLoader.instantiate(v.modelKey);
      this.scene.add(carModel);
      this.cars.push(new DrivableCar({
        id: v.id,
        name: v.name,
        bodyType: v.bodyType,
        model: carModel,
        position: v.position,
        heading: v.heading
      }));
    });
  }
}

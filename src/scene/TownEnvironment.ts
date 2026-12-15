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
    { cx: -8.0, cz: 24.0, axis: 'x', halfWidth: 0.48, length: 5.4, height: 0.085 },
    { cx: 14.0, cz: 8.5, axis: 'z', halfWidth: 0.48, length: 5.4, height: 0.085 },
    { cx: 14.0, cz: -17.5, axis: 'z', halfWidth: 0.48, length: 5.4, height: 0.085 }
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
   * STEP 1: COMPLETE CONNECTED CITY ROADWAY GRID
   * Roadway widths: 6.0m (2 lanes), Sidewalks: 1.6m around every city block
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
    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: Textures.createSidewalkTexture(16, 1),
      roughness: 0.78
    });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x94A3B8, roughness: 0.72 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xF8FAFC, roughness: 0.45 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xFBBF24, roughness: 0.45 });

    const yellowDashGeos: THREE.BufferGeometry[] = [];
    const whiteStripeGeos: THREE.BufferGeometry[] = [];
    const pushBox = (list: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      list.push(g);
    };

    // --- 1. THREE EAST-WEST ROADS (x from -33.0 to +37.0, length 70m, width 6m) ---
    const ewZList = [24.0, -6.5, -28.0];
    ewZList.forEach(rz => {
      const road = new THREE.Mesh(new THREE.BoxGeometry(70.0, 0.06, 6.0), roadMat);
      road.position.set(2.0, 0.03, rz);
      road.receiveShadow = true;
      this.scene.add(road);

      // Dashed yellow centerlines skipping intersection boxes (-30, 14, 34)
      for (let x = -25.0; x <= 29.0; x += 3.0) {
        if (Math.abs(x - 14.0) < 4.5) continue;
        pushBox(yellowDashGeos, 1.5, 0.008, 0.16, x, 0.062, rz);
      }
    });

    // --- 2. THREE NORTH-SOUTH AVENUES (z from -31.0 to +27.0, length 58m, width 6m) ---
    const nsXList = [-30.0, 14.0, 34.0];
    nsXList.forEach(rx => {
      const road = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.06, 58.0), roadVertMat);
      road.position.set(rx, 0.032, -2.0);
      road.receiveShadow = true;
      this.scene.add(road);

      // Dashed yellow centerlines skipping E-W intersection boxes (-28, -6.5, 24)
      for (let z = -23.0; z <= 19.0; z += 3.0) {
        if (Math.abs(z - (-6.5)) < 4.5) continue;
        pushBox(yellowDashGeos, 0.16, 0.008, 1.5, rx, 0.064, z);
      }
    });

    // --- 3. CROSSWALKS & STOP BARS AT INTERSECTIONS ---
    const intersections: Array<[number, number]> = [
      [-30.0, 24.0], [14.0, 24.0], [34.0, 24.0],
      [-30.0, -6.5], [14.0, -6.5], [34.0, -6.5],
      [-30.0, -28.0], [14.0, -28.0], [34.0, -28.0]
    ];

    const addCrosswalk = (cx: number, cz: number, horizontal: boolean) => {
      for (let s = -2.0; s <= 2.0; s += 0.8) {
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

    intersections.forEach(([ix, iz]) => {
      if (iz < 24.0) addCrosswalk(ix, iz + 4.0, true);
      if (iz > -28.0) addCrosswalk(ix, iz - 4.0, true);
      if (ix > -30.0) addCrosswalk(ix - 4.0, iz, false);
      if (ix < 34.0) addCrosswalk(ix + 4.0, iz, false);
    });

    const mergedYellow = mergeGeometries(yellowDashGeos, false);
    if (mergedYellow) {
      this.scene.add(new THREE.Mesh(mergedYellow, yellowMat));
    }
    yellowDashGeos.forEach(g => g.dispose());

    const mergedWhite = mergeGeometries(whiteStripeGeos, false);
    if (mergedWhite) {
      this.scene.add(new THREE.Mesh(mergedWhite, whiteMat));
    }
    whiteStripeGeos.forEach(g => g.dispose());

    // --- 4. RAISED BLOCK SIDEWALKS & STONE CURBS (y = 0.10m) ---
    // Helper builds a clean rectangular sidewalk collar around a city block [x1..x2, z1..z2]
    const buildBlockSidewalk = (x1: number, x2: number, z1: number, z2: number) => {
      const w = x2 - x1;
      const d = z2 - z1;
      const cx = (x1 + x2) / 2;
      const cz = (z1 + z2) / 2;
      const sw = 1.6;

      // South sidewalk edge
      const swS = new THREE.Mesh(new THREE.BoxGeometry(w, 0.10, sw), sidewalkMat);
      swS.position.set(cx, 0.05, z1 + sw / 2);
      swS.receiveShadow = true;
      this.scene.add(swS);

      // North sidewalk edge
      const swN = new THREE.Mesh(new THREE.BoxGeometry(w, 0.10, sw), sidewalkMat);
      swN.position.set(cx, 0.05, z2 - sw / 2);
      swN.receiveShadow = true;
      this.scene.add(swN);

      // West sidewalk edge
      const swW = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.10, d - sw * 2), sidewalkMat);
      swW.position.set(x1 + sw / 2, 0.05, cz);
      swW.receiveShadow = true;
      this.scene.add(swW);

      // East sidewalk edge
      const swE = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.10, d - sw * 2), sidewalkMat);
      swE.position.set(x2 - sw / 2, 0.05, cz);
      swE.receiveShadow = true;
      this.scene.add(swE);

      // Subtle Curb trim lines
      const cS = new THREE.Mesh(new THREE.BoxGeometry(w, 0.11, 0.14), curbMat);
      cS.position.set(cx, 0.055, z1 + 0.07);
      this.scene.add(cS);
      const cN = new THREE.Mesh(new THREE.BoxGeometry(w, 0.11, 0.14), curbMat);
      cN.position.set(cx, 0.055, z2 - 0.07);
      this.scene.add(cN);
    };

    // Build sidewalks around all 4 internal city blocks:
    buildBlockSidewalk(-27.0, 11.0, -3.5, 21.0);   // NW Block (Case 1 Bakery + North Lots)
    buildBlockSidewalk(17.0, 31.0, -3.5, 21.0);    // NE Block
    buildBlockSidewalk(-27.0, 11.0, -25.0, -9.5);  // SW Block (Across Main St)
    buildBlockSidewalk(17.0, 31.0, -25.0, -9.5);   // SE Block

    // Outer Perimeter Road Sidewalks (outside loop)
    const outerN = new THREE.Mesh(new THREE.BoxGeometry(73.0, 0.10, 1.6), sidewalkMat);
    outerN.position.set(2.0, 0.05, 27.8);
    outerN.receiveShadow = true;
    this.scene.add(outerN);

    const outerS = new THREE.Mesh(new THREE.BoxGeometry(73.0, 0.10, 1.6), sidewalkMat);
    outerS.position.set(2.0, 0.05, -31.8);
    outerS.receiveShadow = true;
    this.scene.add(outerS);

    const outerW = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.10, 61.2), sidewalkMat);
    outerW.position.set(-33.8, 0.05, -2.0);
    outerW.receiveShadow = true;
    this.scene.add(outerW);

    // Split East outer sidewalk around Oakridge Blvd exit (z in [21.0, 27.0]) so road connects cleanly to Mountain Pass
    const outerESouth = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.10, 53.6), sidewalkMat);
    outerESouth.position.set(37.8, 0.05, -5.8);
    outerESouth.receiveShadow = true;
    this.scene.add(outerESouth);

    const outerENorth = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.10, 1.6), sidewalkMat);
    outerENorth.position.set(37.8, 0.05, 27.8);
    outerENorth.receiveShadow = true;
    this.scene.add(outerENorth);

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
      for (let i = -2.0; i <= 2.0; i += 1.0) {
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
      // NE & SE City Blocks
      { label: 'PLOT 07', x1: 19.0, x2: 29.0, z1: -1.5, z2: 18.5 },
      { label: 'PLOT 08', x1: 19.0, x2: 29.0, z1: -22.5, z2: -12.0 }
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
    // 1. 4-Way Traffic Signal Gantries at Central Crossroad (14, -6.5)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.4, metalness: 0.8 });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.5 });
    const redGlow = new THREE.MeshStandardMaterial({ color: 0xEF4444, emissive: 0xDC2626, emissiveIntensity: 1.1 });
    const greenGlow = new THREE.MeshStandardMaterial({ color: 0x22C55E, emissive: 0x16A34A, emissiveIntensity: 1.2 });

    [
      { x: 10.2, z: -2.7, rotY: 0, isGreen: true },
      { x: 17.8, z: -10.3, rotY: Math.PI, isGreen: true },
      { x: 17.8, z: -2.7, rotY: -Math.PI / 2, isGreen: false },
      { x: 10.2, z: -10.3, rotY: Math.PI / 2, isGreen: false }
    ].forEach(sig => {
      const g = new THREE.Group();
      g.position.set(sig.x, 0.10, sig.z);
      g.rotation.y = sig.rotY;

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.13, 4.6, 8), poleMat);
      pole.position.y = 2.3;
      pole.castShadow = true;
      g.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 0.12), poleMat);
      arm.position.set(1.3, 4.5, 0);
      g.add(arm);

      const box = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.85, 0.30), housingMat);
      box.position.set(2.3, 4.15, 0);
      g.add(box);

      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.10, 8, 8),
        sig.isGreen ? greenGlow : redGlow
      );
      lamp.position.set(2.3, sig.isGreen ? 3.92 : 4.38, 0.14);
      g.add(lamp);

      this.cityDetailGroup.add(g);
      this.colliders.push({ minX: sig.x - 0.3, maxX: sig.x + 0.3, minZ: sig.z - 0.3, maxZ: sig.z + 0.3 });
    });

    // 2. Streetlights Along All Main Avenues
    const lampPositions: Array<[number, number, number]> = [
      [-22.0, 0, -2.5], [-12.5, 0, -2.5], [-2.8, 0, -2.5], [6.8, 0, -2.5],
      [-18.0, 0, -10.2], [9.2, 0, -10.2],
      [-22.0, 0, 20.2], [2.0, 0, 20.2], [24.0, 0, 20.2],
      [10.2, 0, 8.0], [10.2, 0, -18.0], [29.8, 0, 8.0]
    ];

    lampPositions.forEach(lp => {
      const lamp = this.modelLoader.instantiate('streetlight', { position: lp, castShadow: false });
      this.cityDetailGroup.add(lamp);
      this.colliders.push({ minX: lp[0] - 0.25, maxX: lp[0] + 0.25, minZ: lp[2] - 0.25, maxZ: lp[2] + 0.25 });
    });

    // 3. Boulevard Trees along Road Medians & Sidewalk Corners
    const treePositions: Array<{ type: 'oak' | 'pine'; pos: [number, number, number]; scale?: number }> = [
      { type: 'oak', pos: [-25.5, 0, -2.4], scale: 1.05 },
      { type: 'oak', pos: [8.5, 0, -2.4], scale: 1.0 },
      { type: 'oak', pos: [-25.5, 0, -10.4], scale: 1.1 },
      { type: 'oak', pos: [20.5, 0, 20.0], scale: 1.15 },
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
    this.cityDetailGroup.add(this.modelLoader.instantiate('fire_hydrant', { position: [10.2, 0.10, -2.8], castShadow: false }));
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
        position: [15.4, 0.03, -13.2],
        heading: 0
      },
      {
        id: 'car_harbor_sedan',
        name: 'Silver Executive Sedan',
        modelKey: 'car_sedan_silver',
        bodyType: 'sedan',
        position: [2.0, 0.03, -26.4],
        heading: Math.PI / 2
      },
      // SUVs
      {
        id: 'car_urban_suv',
        name: 'Pearl Urban Crossover SUV',
        modelKey: 'car_suv_white',
        bodyType: 'suv',
        position: [15.4, 0.03, 1.8],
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
        position: [12.6, 0.03, 15.2],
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

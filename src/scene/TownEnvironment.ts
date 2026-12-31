import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ModelLoader } from './ModelLoader';
import { batchStaticMeshes } from './StaticBatcher';
import { BoundingBox2D } from './PlayerCharacter';
import { Textures } from './Textures';
import { DrivableCar, CarBodyType } from './DrivableCar';
import { ModernCarGarage } from './ModernCarGarage';
import { HawthorneHouse } from './HawthorneHouse';
import { CarDealership } from './CarDealership';
import { StreetCafe } from './StreetCafe';
import { ExpandedRoads } from './ExpandedRoads';
import { GreenwayStrips } from './GreenwayStrips';
import { BreakableFenceManager } from './BreakableFence';

export interface SpeedBumpZone {
  cx: number;
  cz: number;
  axis: 'x' | 'z'; // 'x' = oriented across X-running road (car drives along X), 'z' = across Z-running road
  halfWidth: number;
  length: number;
  height: number;
}

export interface BreakablePole {
  kind: 'streetlight' | 'traffic_light';
  mesh: THREE.Object3D;
  collider: BoundingBox2D;
  lampBulb?: THREE.Mesh;
  x: number;
  z: number;
  baseY: number;
  breakSpeedMps: number;
  broken: boolean;
  despawned: boolean;
  velX: number;
  velY: number;
  velZ: number;
  rotAxis: THREE.Vector3;
  fallAngle: number;
  fallSpeed: number;
  groundTimer: number;
  despawnDelay: number;
  bounced: boolean;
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
  public breakablePoles: BreakablePole[] = [];
  public garage!: ModernCarGarage;
  public house!: HawthorneHouse;
  public dealership!: CarDealership;
  public cafe!: StreetCafe;
  public expandedRoads!: ExpandedRoads;
  public greenways!: GreenwayStrips;
  public readonly fences: BreakableFenceManager;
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
    this.fences = new BreakableFenceManager(this.scene);
    this.buildTown();
  }

  private buildTown() {
    this.scene.add(this.cityDetailGroup);
    this.buildLandscape();
    this.buildRoadNetwork();
    this.expandedRoads = new ExpandedRoads(this.scene);
    this.colliders.push(...this.expandedRoads.colliders);
    this.buildSpeedBumps();
    this.buildZonedBuildingLots();
    this.garage = new ModernCarGarage(this.scene);
    this.colliders.push(...this.garage.colliders);
    this.house = new HawthorneHouse(this.scene, this.fences);
    this.colliders.push(...this.house.colliders);
    this.dealership = new CarDealership(this.scene, this.modelLoader);
    this.colliders.push(...this.dealership.colliders);
    this.cafe = new StreetCafe(this.scene);
    this.colliders.push(...this.cafe.colliders);
    this.greenways = new GreenwayStrips(this.scene);
    this.colliders.push(...this.greenways.colliders);
    this.buildCase1SiteDetails();
    this.buildStreetFurniture();
    this.cars.push(...this.dealership.displayCars);
    this.buildGrassTufts();

    // Batch static city detail meshes (trees, props, signage) while keeping breakable poles independent
    batchStaticMeshes(this.cityDetailGroup, {
      excludeObjects: this.breakablePoles.map((p) => p.mesh),
      namePrefix: 'BatchedCityDetail'
    });
  }

  /**
   * Culls secondary city furniture/plots when player drives far into the mountain biome.
   */
  public setNearCity(nearCity: boolean): void {
    if (this.cityDetailGroup.visible !== nearCity) {
      this.cityDetailGroup.visible = nearCity;
    }
  }

  /**
   * Updates GTA-style breakable streetlights (~20 km/h) and traffic signals (~40 km/h):
   * detects high-speed car impacts, snaps the pole free, tumbles/slides it across the road,
   * and smoothly sinks & despawns it after a few seconds on the ground.
   */
  public update(delta: number): void {
    const dt = Math.min(0.05, Math.max(0.001, delta));
    const qStep = new THREE.Quaternion();
    this.fences.update(dt, this.cars);

    for (let i = 0; i < this.breakablePoles.length; i++) {
      const pole = this.breakablePoles[i];
      if (pole.despawned) continue;

      if (!pole.broken) {
        // Check proximity to any moving car above this pole's break speed
        for (let c = 0; c < this.cars.length; c++) {
          const car = this.cars[c];
          const spd = Math.abs(car.speed);
          const totSpd = Math.hypot(
            Math.sin(car.heading) * car.speed + car.impactVelX,
            Math.cos(car.heading) * car.speed + car.impactVelZ
          );
          if (totSpd < pole.breakSpeedMps) continue;

          const dx = pole.x - car.position.x;
          const dz = pole.z - car.position.z;
          const reach = Math.max(car.halfWidth, car.halfLength) + 0.55;
          if (dx * dx + dz * dz > reach * reach) continue;

          // Accurate OBB check so only actual hits snap the post
          const fwdX = Math.sin(car.heading);
          const fwdZ = Math.cos(car.heading);
          const rightX = Math.cos(car.heading);
          const rightZ = -Math.sin(car.heading);
          const lx = dx * rightX + dz * rightZ;
          const lz = dx * fwdX + dz * fwdZ;
          if (Math.abs(lx) > car.halfWidth + 0.42 || Math.abs(lz) > car.halfLength + 0.42) continue;

          // Snap the pole free!
          pole.broken = true;
          pole.collider.minY = -999;
          pole.collider.maxY = -998;
          if (pole.lampBulb) {
            pole.lampBulb.visible = false;
          }

          const vx = fwdX * car.speed + car.impactVelX;
          const vz = fwdZ * car.speed + car.impactVelZ;
          const vLen = Math.hypot(vx, vz) || 1;
          const nx = vx / vLen;
          const nz = vz / vLen;

          const isTraffic = pole.kind === 'traffic_light';
          const launch = Math.min(isTraffic ? 8.5 : 11.0, totSpd * (isTraffic ? 0.55 : 0.72));
          pole.velX = nx * launch + (Math.random() - 0.5) * 1.4;
          pole.velZ = nz * launch + (Math.random() - 0.5) * 1.4;
          pole.velY = Math.min(4.2, (isTraffic ? 1.6 : 2.2) + totSpd * 0.12);
          // Rotation axis perpendicular to hit direction so the post falls AWAY from the car
          pole.rotAxis.set(nz, 0, -nx).normalize();
          pole.fallSpeed = (isTraffic ? 4.4 : 6.2) + totSpd * 0.18;

          // Apply realistic car resistance (streetlights snap easily, traffic lights hit harder)
          if (spd > 0.1) {
            car.speed *= isTraffic ? 0.78 : 0.90;
          }
          car.applyImpactDamage(isTraffic ? 6.5 : 2.5, pole.x, pole.z, 1.0);
          break;
        }
        continue;
      }

      // Simulate broken pole flying/toppling across the asphalt
      const onGround = pole.mesh.position.y <= pole.baseY + 0.14 && pole.velY <= 0;
      if (!onGround || Math.abs(pole.velX) > 0.08 || Math.abs(pole.velZ) > 0.08 || pole.fallAngle < Math.PI * 0.49) {
        pole.mesh.position.x += pole.velX * dt;
        pole.mesh.position.z += pole.velZ * dt;
        pole.velY -= 14.5 * dt;
        pole.mesh.position.y += pole.velY * dt;

        if (pole.mesh.position.y <= pole.baseY + 0.10) {
          pole.mesh.position.y = pole.baseY + 0.10;
          if (!pole.bounced && pole.velY < -2.0) {
            pole.bounced = true;
            pole.velY = -pole.velY * 0.25;
            pole.velX *= 0.62;
            pole.velZ *= 0.62;
          } else {
            pole.velY = 0;
            const drag = Math.exp(-5.8 * dt);
            pole.velX *= drag;
            pole.velZ *= drag;
          }
        }

        if (pole.fallAngle < Math.PI * 0.5) {
          const step = Math.min(Math.PI * 0.5 - pole.fallAngle, pole.fallSpeed * dt);
          qStep.setFromAxisAngle(pole.rotAxis, step);
          pole.mesh.quaternion.premultiply(qStep);
          pole.fallAngle += step;
          pole.fallSpeed *= Math.exp(-1.2 * dt);
        }
      } else {
        pole.groundTimer += dt;
        if (pole.groundTimer >= pole.despawnDelay) {
          const sinkT = (pole.groundTimer - pole.despawnDelay) / 1.2;
          if (sinkT >= 1.0) {
            pole.mesh.visible = false;
            pole.despawned = true;
          } else {
            pole.mesh.position.y = pole.baseY + 0.10 - sinkT * 0.48;
            pole.mesh.scale.setScalar(1.0 - sinkT * 0.25);
          }
        }
      }
    }
  }

  private buildLandscape() {
    const grassMat = Textures.buildPBRMaterial(
      { color: 0xFFFFFF, roughness: 0.93, metalness: 0.01 },
      Textures.createGrassTexture(40, 36),
      { heightSource: Textures.createGrassBumpTexture(40, 36), normalStrength: 1.9, minRough: 0.80, maxRough: 0.98 }
    );

    // Expanded city meadow slab spanning the Westside road loop, Westside Central station, Auto Gallery Central & full western rail corridor
    // while trimming cleanly behind Silverpine River's curved south bank.
    const shape = new THREE.Shape();
    shape.moveTo(-142.0, -94.0);
    shape.lineTo(53.5, -94.0);
    shape.lineTo(53.5, 29.0);
    // Smooth curve following inner bank of Silverpine River (leaves Oakridge exit x<=52, z<=28.5 supported)
    shape.quadraticCurveTo(51.5, 37.5, 42.5, 44.0);
    shape.quadraticCurveTo(35.0, 48.2, 24.0, 49.0);
    shape.lineTo(-142.0, 49.0);
    shape.closePath();

    const groundGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false });
    groundGeo.rotateX(Math.PI / 2);
    groundGeo.translate(0, -0.02, 0);

    // Consistent world-space UV density across the expanded meadow (zero stretching or seam)
    const posAttr = groundGeo.getAttribute('position') as THREE.BufferAttribute;
    const uvAttr = groundGeo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      uvAttr.setXY(i, (vx + 142.0) / 195.5, (vz + 94.0) / 143.0);
    }
    uvAttr.needsUpdate = true;
    groundGeo.computeVertexNormals();

    const townGround = new THREE.Mesh(groundGeo, grassMat);
    townGround.name = 'TownGroundMeadow';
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

    // 3. Straight 4-lane & 2-lane road corridors (including 3x3 corner fill pockets behind outer bends)
    const onOakridge = x >= -27.0 && x <= 31.0 && z >= 21.0 && z <= 33.0;
    const onMainSt = x >= -33.0 && x <= 37.0 && z >= -9.5 && z <= -3.5;
    const onHarbor = x >= -27.0 && x <= 31.0 && z >= -37.0 && z <= -25.0;
    const onWestEnd = x >= -33.0 && x <= -27.0 && z >= -28.0 && z <= 24.0;
    const onEtoile = x >= 10.2 && x <= 21.2 && z >= -37.0 && z <= 33.0;
    const onDockside = x >= 31.0 && x <= 37.0 && z >= -28.0 && z <= 24.0;
    if (onOakridge || onMainSt || onHarbor || onWestEnd || onEtoile || onDockside) {
      return 0.03;
    }

    // 4. Straight outer perimeter sidewalks (open gaps wherever avenues connect to outer ring roads!)
    const onOuterN = x >= -24.0 && x <= 19.0 && z >= 33.0 && z <= 34.6;
    const onOuterS = ((x >= -24.0 && x <= 10.2) || (x >= 21.2 && x <= 28.0)) && z >= -38.6 && z <= -37.0;
    const onOuterW = x >= -34.6 && x <= -33.0 && ((z >= -28.0 && z <= -9.5) || (z >= -3.5 && z <= 24.0));
    const onOuterE = x >= 37.0 && x <= 38.6 && ((z >= -28.0 && z <= -9.5) || (z >= -3.5 && z <= 21.0));
    if (onOuterN || onOuterS || onOuterW || onOuterE) {
      return 0.10;
    }

    // 5. Expanded asymmetric curved roads & roundabouts
    if (this.expandedRoads) {
      const expH = this.expandedRoads.getGroundHeight(x, z);
      if (expH !== null) return expH;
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
    const roadMat = Textures.buildPBRMaterial(
      { color: 0xFFFFFF, roughness: 0.88 },
      Textures.createAsphaltTexture(18, 3),
      { normalStrength: 2.3, minRough: 0.74, maxRough: 0.96 }
    );
    const roadVertMat = Textures.buildPBRMaterial(
      { color: 0xFFFFFF, roughness: 0.88 },
      Textures.createAsphaltTexture(3, 18),
      { normalStrength: 2.3, minRough: 0.74, maxRough: 0.96 }
    );
    const roadExtrudeMat = Textures.buildPBRMaterial(
      { color: 0xFFFFFF, roughness: 0.88 },
      Textures.createAsphaltTexture(0.25, 0.25),
      { normalStrength: 2.3, minRough: 0.74, maxRough: 0.96 }
    );
    const sidewalkMat = Textures.buildPBRMaterial(
      { color: 0xFFFFFF, roughness: 0.78 },
      Textures.createSidewalkTexture(0.35, 0.35),
      { normalStrength: 1.9, minRough: 0.68, maxRough: 0.92 }
    );
    const curbMat = Textures.buildPBRMaterial(
      { color: 0x94A3B8, roughness: 0.72 },
      Textures.createGraniteRockTexture(2, 2),
      { normalStrength: 2.0, minRough: 0.68, maxRough: 0.92 }
    );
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
    // Fill the FULL corner quadrant up to the internal block corner so ZERO green triangles peek under crosswalks!
    const buildCornerMesh = (shape: THREE.Shape) => {
      const mesh = new THREE.Mesh(extrudeFlat(shape, 0.06, 20), roadExtrudeMat);
      mesh.position.y = 0.001;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };

    // NW Outer Bend: world (-24,21)->(-27,21)->(-27,24)->(-33,24) -> arc around (-24,24) R=9 -> (-24,33) -> close
    {
      const s = new THREE.Shape();
      s.moveTo(-24.0, -21.0);
      s.lineTo(-27.0, -21.0);
      s.lineTo(-27.0, -24.0);
      s.lineTo(-33.0, -24.0);
      s.absarc(-24.0, -24.0, this.outerCurveRadius, Math.PI, Math.PI * 1.5, false);
      s.closePath();
      buildCornerMesh(s);
    }
    // SW Outer Bend: clean non-self-intersecting extruded cap matching NW & SE (strictly inside R=9.0 outer curb)
    {
      const s = new THREE.Shape();
      s.moveTo(-24.0, 25.0);
      s.lineTo(-27.0, 25.0);
      s.lineTo(-27.0, 28.0);
      s.lineTo(-33.0, 28.0);
      s.absarc(-24.0, 28.0, this.outerCurveRadius, Math.PI, Math.PI * 0.5, true);
      s.closePath();
      buildCornerMesh(s);
      // Trim solid filler strictly inside outer curb arc (at x=-27, outer curb sits at z=-36.48)
      const swFiller = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.06, 11.4), roadMat);
      swFiller.position.set(-25.5, 0.0305, -30.7);
      swFiller.receiveShadow = true;
      this.scene.add(swFiller);
    }
    // SE Outer Bend: world (31,-25)->(31,-28)->(37,-28) -> arc around (28,-28) R=9 -> (28,-37)->(28,-25) -> close
    {
      const s = new THREE.Shape();
      s.moveTo(31.0, 25.0);
      s.lineTo(31.0, 28.0);
      s.absarc(28.0, 28.0, this.outerCurveRadius, 0, Math.PI * 0.5, false);
      s.lineTo(28.0, 25.0);
      s.closePath();
      buildCornerMesh(s);
    }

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
      // Only paint crosswalks across open road legs (never onto outer sidewalks or inside roundabout mouths!)
      if (iz < 24.0) addCrosswalk(ix, iz + wZ / 2 + 1.0, true, halfX);
      if (iz > -28.0) addCrosswalk(ix, iz - wZ / 2 - 1.0, true, halfX);
      if (ix > -28.0) addCrosswalk(ix - wX / 2 - 1.0, iz, false, halfZ);
      if (ix < 32.0) addCrosswalk(ix + wX / 2 + 1.0, iz, false, halfZ);
    });
    // Crisp crosswalk across Blvd de l'Étoile just north of South Harbor Roundabout entrance
    addCrosswalk(15.7, -36.2, true, 4.7);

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
    // North outer sidewalk (leaves gap at x in [19.0, 31.0] where North Ridge Pkwy merges into Oakridge Blvd)
    addStraightOuterWalk(43.0, sw, -2.5, 33.8);
    // South outer sidewalk (leaves clean 11 m road gap at x in [10.2, 21.2] for Blvd de l'Étoile -> South Harbor Roundabout!)
    addStraightOuterWalk(34.2, sw, -6.9, -37.8);
    addStraightOuterWalk(6.8, sw, 24.6, -37.8);
    // West outer sidewalk (leaves clean 6 m road gap at z in [-9.5, -3.5] for Main Street -> Westside Station Ave!)
    addStraightOuterWalk(sw, 18.5, -33.8, -18.75);
    addStraightOuterWalk(sw, 27.5, -33.8, 10.25);
    // East outer sidewalk (leaves clean 6 m road gap at z in [-9.5, -3.5] for Main Street -> East Riverside Curve!)
    addStraightOuterWalk(sw, 18.5, 37.8, -18.75);
    addStraightOuterWalk(sw, 24.5, 37.8, 8.75);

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
    const eastExitMat = Textures.buildPBRMaterial(
      { color: 0xFFFFFF, roughness: 0.88 },
      Textures.createAsphaltTexture(3, 3),
      { normalStrength: 2.3, minRough: 0.74, maxRough: 0.96 }
    );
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
    const borderMat = new THREE.MeshStandardMaterial({ color: 0x94A3B8, roughness: 0.78 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0xF59E0B, roughness: 0.5 });

    const zonedLots: Array<{ label: string; x1: number; x2: number; z1: number; z2: number }> = [
      // South Block along Main Street (PLOT 01: Corner Bite Cafe, PLOT 02: Hawthorne Residence, PLOT 03: Apex Auto Garage)
      // East of Case 1 along Main Street (inset inside East sidewalk at x = 8.6)
      { label: 'PLOT 04', x1: 5.8, x2: 8.2, z1: 1.0, z2: 9.0 },
      // North Block facing Oakridge Blvd (aligned with 1.6m sidewalk setback)
      { label: 'PLOT 05', x1: -24.8, x2: -12.0, z1: 11.5, z2: 19.0 },
      { label: 'PLOT 06', x1: -9.6, x2: 8.0, z1: 11.5, z2: 19.0 },
      // NE & SE City Blocks (east of 4-lane Blvd de l'Étoile, clean sidewalk setbacks)
      { label: 'PLOT 07', x1: 23.2, x2: 29.0, z1: -1.2, z2: 18.8 },
      { label: 'PLOT 08', x1: 23.2, x2: 29.0, z1: -22.8, z2: -11.7 }
    ];

    zonedLots.forEach(lot => {
      const w = lot.x2 - lot.x1;
      const d = lot.z2 - lot.z1;
      const cx = (lot.x1 + lot.x2) / 2;
      const cz = (lot.z1 + lot.z2) / 2;

      const rx = Math.max(1.5, Math.round(w / 3.2));
      const ry = Math.max(1.5, Math.round(d / 3.2));
      const lotGrassMat = Textures.buildPBRMaterial(
        { color: 0xe6f2cf, roughness: 0.94 },
        Textures.createGrassTexture(rx, ry),
        { heightSource: Textures.createGrassBumpTexture(rx, ry), normalStrength: 1.8, minRough: 0.80, maxRough: 0.98 }
      );
      const pad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), lotGrassMat);
      pad.position.set(cx, 0.02, cz);
      pad.receiveShadow = true;
      this.scene.add(pad);

      // Clean full-perimeter stone lot edging
      const curbN = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.12), borderMat);
      curbN.position.set(cx, 0.04, lot.z2);
      const curbS = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.12), borderMat);
      curbS.position.set(cx, 0.04, lot.z1);
      const curbW = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, d), borderMat);
      curbW.position.set(lot.x1, 0.04, cz);
      const curbE = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, d), borderMat);
      curbE.position.set(lot.x2, 0.04, cz);
      this.scene.add(curbN, curbS, curbW, curbE);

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
    const asphaltMat = Textures.buildPBRMaterial(
      { color: 0xFFFFFF, roughness: 0.85 },
      Textures.createAsphaltTexture(2, 2),
      { normalStrength: 2.3, minRough: 0.74, maxRough: 0.96 }
    );
    const stonePathMat = Textures.buildPBRMaterial(
      { color: 0x94A3B8, roughness: 0.75 },
      Textures.createGraniteRockTexture(2, 2),
      { normalStrength: 2.2, minRough: 0.68, maxRough: 0.94 }
    );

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

    // White Picket Fence behind Case 1 Bakery (fragile destructible wood!)
    [
      { fx: -3.2, minX: -5.2, maxX: -1.2 },
      { fx: 3.2, minX: 1.2, maxX: 5.2 }
    ].forEach(({ fx, minX, maxX }) => {
      const fence = this.modelLoader.instantiate('fence_picket', {
        position: [fx, 0, 9.8],
        castShadow: true
      }) as THREE.Group;
      this.scene.add(fence);
      const col: BoundingBox2D = { minX, maxX, minZ: 9.6, maxZ: 10.0, maxY: 1.2 };
      this.colliders.push(col);
      this.fences.registerFence({
        group: fence,
        collider: col,
        woodColor: 0xf1f5f9,
        maxHp: 2,
        breakSpeedMps: 2.2
      });
    });
  }

  /**
   * Traffic Signals, Streetlights, Street Signs, Road Loop Trees & Varied Drivable Vehicles (Sedans, SUVs, Hatchbacks)
   */
  private buildStreetFurniture() {
    // 1. 4-Way Combo Traffic Signal + Integrated Street-Light Extender Poles at Central Crossroad (15.7, -6.5)
    //    Mounted strictly ON the rounded concrete sidewalk corners (never in asphalt traffic lanes!).
    const poleMat = Textures.buildPBRMaterial(
      { color: 0x1E293B, roughness: 0.4, metalness: 0.8 },
      Textures.createBrushedMetalTexture(2, 2),
      { normalStrength: 1.1, minRough: 0.30, maxRough: 0.56 }
    );
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.5 });
    const redGlow = new THREE.MeshStandardMaterial({ color: 0xEF4444, emissive: 0xDC2626, emissiveIntensity: 2.4 });
    const amberDim = new THREE.MeshStandardMaterial({ color: 0x78350F, roughness: 0.35 });
    const greenGlow = new THREE.MeshStandardMaterial({ color: 0x22C55E, emissive: 0x16A34A, emissiveIntensity: 2.4 });
    const lampDim = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.4 });
    const streetLensMat = new THREE.MeshStandardMaterial({
      color: 0xFFFBEB,
      emissive: 0xFDE68A,
      emissiveIntensity: 1.9,
      roughness: 0.20
    });

    // Placed strictly ON the R=2.4m rounded sidewalk corners (verified getGroundHeight === 0.10 sidewalk!)
    // Pinwheel rotY aims each mast arm OVER the intersection lane & lenses toward oncoming traffic;
    // positive lampYaw aims the lower street-light extender diagonally over the crosswalk/corner.
    [
      { x: 9.20, z: -2.55, rotY: 0, isGreen: true, lampYaw: 0.68 },               // NW (Bakery corner) -> arm +X, lenses +Z
      { x: 22.20, z: -10.45, rotY: Math.PI, isGreen: true, lampYaw: 0.68 },      // SE corner -> arm -X, lenses -Z
      { x: 22.20, z: -2.55, rotY: Math.PI / 2, isGreen: false, lampYaw: 0.68 },  // NE corner -> arm -Z, lenses +X
      { x: 9.20, z: -10.45, rotY: -Math.PI / 2, isGreen: false, lampYaw: 0.68 }  // SW (Apex Garage corner) -> arm +Z, lenses -X
    ].forEach(sig => {
      const g = new THREE.Group();
      g.position.set(sig.x, 0.10, sig.z);
      g.rotation.y = sig.rotY;

      // Cast-iron octagonal base plinth seated flush on sidewalk corner
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.26, 0.36, 8), poleMat);
      base.position.y = 0.18;
      base.castShadow = true;
      g.add(base);

      // Tapered main steel mast
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.135, 4.95, 10), poleMat);
      pole.position.y = 2.48;
      pole.castShadow = true;
      g.add(pole);

      // Decorative collar rings
      const lowerCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.09, 10), housingMat);
      lowerCollar.position.y = 1.15;
      const midCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.12, 10), housingMat);
      midCollar.position.y = 3.38;
      g.add(lowerCollar, midCollar);

      // Upper Traffic Signal Mast Arm (extends 3.9m cleanly out over the lane) + diagonal gusset strut
      const arm = new THREE.Mesh(new THREE.BoxGeometry(3.95, 0.13, 0.13), poleMat);
      arm.position.set(1.90, 4.72, 0);
      arm.castShadow = true;
      g.add(arm);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.06, 0.06), poleMat);
      brace.position.set(0.36, 4.44, 0);
      brace.rotation.z = 0.68;
      g.add(brace);

      // Detailed 3-lens signal head with glare visors & glowing active lens
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.96, 0.32), housingMat);
      box.position.set(3.45, 4.30, 0);
      box.castShadow = true;
      g.add(box);
      const redLens = new THREE.Mesh(new THREE.SphereGeometry(0.10, 8, 8), sig.isGreen ? lampDim : redGlow);
      redLens.position.set(3.45, 4.58, 0.15);
      const ambLens = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), amberDim);
      ambLens.position.set(3.45, 4.30, 0.15);
      const grnLens = new THREE.Mesh(new THREE.SphereGeometry(0.10, 8, 8), sig.isGreen ? greenGlow : lampDim);
      grnLens.position.set(3.45, 4.02, 0.15);
      for (const ly of [4.58, 4.30, 4.02]) {
        const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 8, 1, true, 0, Math.PI), housingMat);
        visor.rotation.set(Math.PI / 2, Math.PI, 0);
        visor.position.set(3.45, ly, 0.21);
        g.add(visor);
      }
      g.add(redLens, ambLens, grnLens);

      // Lower Integrated Street-Light Extender Arm (same pole, slightly below signal arm at y=3.38m!)
      const extGroup = new THREE.Group();
      extGroup.position.set(0, 3.38, 0);
      extGroup.rotation.y = sig.lampYaw;
      const extArm = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 0.08), poleMat);
      extArm.position.set(0.69, 0.16, 0);
      extArm.rotation.z = 0.22;
      const extStrut = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.045, 0.045), poleMat);
      extStrut.position.set(0.24, -0.02, 0);
      extStrut.rotation.z = 0.62;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.10, 0.26), housingMat);
      head.position.set(1.36, 0.30, 0);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.18), streetLensMat);
      lens.position.set(1.36, 0.24, 0);
      extGroup.add(extArm, extStrut, head, lens);
      g.add(extGroup);

      this.cityDetailGroup.add(g);
      const sigCol: BoundingBox2D = { minX: sig.x - 0.28, maxX: sig.x + 0.28, minZ: sig.z - 0.28, maxZ: sig.z + 0.28, minY: 0, maxY: 5.0 };
      this.colliders.push(sigCol);
      this.breakablePoles.push({
        kind: 'traffic_light',
        mesh: g,
        collider: sigCol,
        lampBulb: sig.isGreen ? grnLens : redLens,
        x: sig.x,
        z: sig.z,
        baseY: 0.10,
        breakSpeedMps: 10.5, // ~38-40 km/h sturdy traffic light break threshold
        broken: false,
        despawned: false,
        velX: 0,
        velY: 0,
        velZ: 0,
        rotAxis: new THREE.Vector3(1, 0, 0),
        fallAngle: 0,
        fallSpeed: 0,
        groundTimer: 0,
        despawnDelay: 8.5,
        bounced: false
      });
    });

    // 2. Streetlights Along Mid-Block Avenues (no redundant corner posts next to combo traffic signals!)
    const lampPositions: Array<[number, number, number]> = [
      [-22.0, 0, -2.5], [-12.5, 0, -2.5], [-2.8, 0, -2.5],
      [-18.0, 0, -10.2],
      [-22.0, 0, 20.2], [2.0, 0, 20.2], [25.0, 0, 20.2],
      [9.4, 0, 8.0], [9.4, 0, -18.0], [29.8, 0, 8.0]
    ];

    lampPositions.forEach(lp => {
      const lamp = this.modelLoader.instantiate('streetlight', { position: lp, castShadow: false });
      this.cityDetailGroup.add(lamp);
      const lampCol: BoundingBox2D = { minX: lp[0] - 0.25, maxX: lp[0] + 0.25, minZ: lp[2] - 0.25, maxZ: lp[2] + 0.25, minY: 0, maxY: 4.5 };
      this.colliders.push(lampCol);
      this.breakablePoles.push({
        kind: 'streetlight',
        mesh: lamp,
        collider: lampCol,
        x: lp[0],
        z: lp[2],
        baseY: lp[1],
        breakSpeedMps: 5.2, // ~19-20 km/h fragile street lamp break threshold
        broken: false,
        despawned: false,
        velX: 0,
        velY: 0,
        velZ: 0,
        rotAxis: new THREE.Vector3(1, 0, 0),
        fallAngle: 0,
        fallSpeed: 0,
        groundTimer: 0,
        despawnDelay: 7.5,
        bounced: false
      });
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
        // Classic 1975 Porsche 911 (930) Turbo Fleet (replaces normal SUVs; Endeavour stays as 4x4 SUV!)
        {
          id: 'car_urban_suv',
          name: '1975 Porsche 911 Turbo (Grand Prix White)',
          modelKey: 'car_suv_white',
          bodyType: 'suv',
          position: [17.1, 0.03, 2.0],
          heading: 0
        },
        {
          id: 'car_trail_suv',
          name: '1975 Porsche 911 Turbo (Oak Green)',
          modelKey: 'car_suv_green',
          bodyType: 'suv',
          position: [-21.5, 0.03, -8.2],
          heading: -Math.PI / 2
        },
        {
          id: 'car_dockside_suv',
          name: '1975 Porsche 911 Turbo (Gunmetal)',
          modelKey: 'car_suv_charcoal',
          bodyType: 'suv',
          position: [32.6, 0.03, -16.5],
          heading: Math.PI
        },
        {
          id: 'car_ridge_ranger_suv',
          name: '1975 Porsche 911 Turbo (Guards Red)',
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
        // Classic 1st-Gen Mid-Engine Supercar (1991 Honda NSX NA1) — parked inside Hawthorne Residence attached garage
        {
          id: 'car_nsx_red',
          name: '1991 Honda NSX (NA1)',
          modelKey: 'car_nsx_red',
          bodyType: 'nsx',
          position: [-15.4, 0.14, -17.55],
          heading: 0 // Facing North straight out the overhead carriage garage door onto Main Street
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

  /**
   * Single-draw-call InstancedMesh of ankle-high 3D grass blade tufts along sidewalk edges,
   * vacant building plots, and empty outer meadow margins for crisp tactile ground depth.
   */
  private buildGrassTufts() {
    // Build a crossed 2-card tapered grass clump geometry
    const blade1 = new THREE.PlaneGeometry(0.42, 0.22);
    blade1.translate(0, 0.10, 0);
    const blade2 = blade1.clone();
    blade2.rotateY(Math.PI / 2);
    const blade3 = blade1.clone();
    blade3.rotateY(Math.PI / 4);
    const tuftGeo = mergeGeometries([blade1, blade2, blade3], false);
    blade1.dispose();
    blade2.dispose();
    blade3.dispose();
    if (!tuftGeo) return;

    // Create delicate alpha-cutout grass blade texture safely (works headless without DOM)
    let bladeTex: THREE.CanvasTexture | null = null;
    if (typeof document !== 'undefined') {
      const cvs = document.createElement('canvas');
      cvs.width = 64;
      cvs.height = 64;
      const ctx = cvs.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, 64, 64);
        const cols = ['#3A6B1A', '#4D8020', '#63962E', '#7AA83B', '#2F5616'];
        for (let i = 0; i < 9; i++) {
          const bx = 8 + i * 6 + ((i % 3) - 1) * 2;
          const tipX = bx + ((i % 5) - 2) * 3.5;
          const tipY = 8 + ((i * 7) % 18);
          ctx.fillStyle = cols[i % cols.length];
          ctx.beginPath();
          ctx.moveTo(bx - 3, 64);
          ctx.quadraticCurveTo((bx + tipX) * 0.5, 36, tipX, tipY);
          ctx.quadraticCurveTo((bx + tipX) * 0.5 + 2, 38, bx + 3, 64);
          ctx.closePath();
          ctx.fill();
        }
        bladeTex = new THREE.CanvasTexture(cvs);
        bladeTex.colorSpace = THREE.SRGBColorSpace;
        bladeTex.needsUpdate = true;
      }
    }

    const tuftMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bladeTex,
      alphaTest: bladeTex ? 0.35 : 0,
      roughness: 0.90,
      side: THREE.DoubleSide
    });

    const placements: Array<{ x: number; y: number; z: number; s: number; r: number; tint: number }> = [];
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const tints = [0xd9ecbe, 0xc8e29e, 0xe8f2c8, 0xbcd88e, 0xe2e8b0];

    const addCluster = (x: number, y: number, z: number, scaleMin = 0.72, scaleMax = 1.28) => {
      placements.push({
        x, y, z,
        s: scaleMin + rand() * (scaleMax - scaleMin),
        r: rand() * Math.PI,
        tint: tints[Math.floor(rand() * tints.length)]
      });
    };

    // 1. Vacant building plot grass tufts
    const lots: Array<[number, number, number, number, number]> = [
      [-24.6, -19.0, -22.2, -12.3, 28], // PLOT 01
      [6.0, 8.0, 1.3, 8.7, 12],         // PLOT 04
      [-24.5, -12.3, 11.8, 18.7, 36],   // PLOT 05
      [-9.3, 7.7, 11.8, 18.7, 42],      // PLOT 06
      [23.5, 28.7, -0.9, 18.5, 38],     // PLOT 07
      [23.5, 28.7, -22.5, -12.0, 26]    // PLOT 08
    ];
    for (const [x1, x2, z1, z2, count] of lots) {
      for (let i = 0; i < count; i++) {
        addCluster(x1 + rand() * (x2 - x1), 0.035, z1 + rand() * (z2 - z1), 0.75, 1.38);
      }
    }

    // 2. Natural sidewalk edge tufts along inner block seams (skip driveways)
    const edges: Array<{ x1: number; x2: number; z1: number; z2: number; n: number }> = [
      { x1: -25.2, x2: -18.2, z1: -11.35, z2: -11.12, n: 18 }, // SW block Main St sidewalk edge (west of garage drive)
      { x1: -25.2, x2: -18.6, z1: -23.35, z2: -23.05, n: 16 }, // SW block Harbor sidewalk edge
      { x1: -25.2, x2: 8.2, z1: 19.1, z2: 19.35, n: 44 },      // NW block Oakridge sidewalk edge
      { x1: -25.2, x2: -12.5, z1: -1.85, z2: -1.62, n: 22 },   // NW block Main St west of bakery
      { x1: 23.0, x2: 29.2, z1: 19.05, z2: 19.32, n: 16 },     // NE block Oakridge edge
      { x1: 23.0, x2: 29.2, z1: -23.35, z2: -23.05, n: 16 },   // SE block Harbor edge
      { x1: -24.0, x2: 30.0, z1: 34.7, z2: 36.2, n: 48 },      // North outer sidewalk verge
      { x1: -24.0, x2: 27.0, z1: -40.2, z2: -38.7, n: 44 },    // South outer sidewalk verge
      { x1: -36.5, x2: -34.7, z1: -26.0, z2: 22.0, n: 36 },    // West outer sidewalk verge
      { x1: 38.7, x2: 40.8, z1: -26.0, z2: 18.0, n: 32 }       // East outer sidewalk verge
    ];
    for (const e of edges) {
      for (let i = 0; i < e.n; i++) {
        addCluster(e.x1 + rand() * (e.x2 - e.x1), 0.01, e.z1 + rand() * (e.z2 - e.z1), 0.62, 1.15);
      }
    }

    // 3. Soft grass tufts peeking near Hawthorne Residence picket fences
    for (let x = -13.3; x <= -10.5; x += 0.68) addCluster(x, 0.03, -11.72 - rand() * 0.18, 0.55, 0.90);
    for (let x = -7.4; x <= -4.7; x += 0.68) addCluster(x, 0.03, -11.72 - rand() * 0.18, 0.55, 0.90);

    // Split city grass tufts into 2x2 spatial chunks with explicit bounding spheres for frustum culling
    const grassQuads: Array<typeof placements> = [[], [], [], []];
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const q = (p.x >= 0 ? 1 : 0) + (p.z >= 0 ? 2 : 0);
      grassQuads[q].push(p);
    }
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    grassQuads.forEach((qList) => {
      if (qList.length === 0) return;
      const inst = new THREE.InstancedMesh(tuftGeo, tuftMat, qList.length);
      for (let i = 0; i < qList.length; i++) {
        const p = qList[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.r, 0);
        dummy.scale.set(p.s, p.s * (0.85 + rand() * 0.35), p.s);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        color.setHex(p.tint);
        inst.setColorAt(i, color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingBox();
      inst.computeBoundingSphere();
      inst.receiveShadow = true;
      inst.castShadow = false;
      inst.userData.ignoreBullet = true;
      this.cityDetailGroup.add(inst);
    });
  }
}

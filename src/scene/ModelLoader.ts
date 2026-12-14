import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Textures } from './Textures';

export interface ModelInstanceOptions {
  position?: THREE.Vector3 | [number, number, number];
  rotation?: THREE.Euler | [number, number, number];
  scale?: number | THREE.Vector3 | [number, number, number];
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/**
 * LAYER 2: MODEL LOADER & KENNEY CITY KIT ASSET MANAGER
 * Provides:
 *  - High-performance cached GLTF/GLB asset loading
 *  - Drop-in support for Kenney City Kits:
 *      * City Kit (Roads)      -> /models/kenney/roads/...
 *      * City Kit (Suburban)   -> /models/kenney/suburban/...
 *      * City Kit (Commercial) -> /models/kenney/commercial/...
 *  - High-quality procedural fallbacks: if external .glb assets are not yet downloaded,
 *    rich Kenney-proportioned low-poly 3D models render instantly without blackouts or crashes.
 */
export class ModelLoader {
  private static instance: ModelLoader | null = null;
  private loader: GLTFLoader;
  private cache: Map<string, THREE.Group> = new Map();
  private loadingPromises: Map<string, Promise<THREE.Group>> = new Map();

  // Shared stylized textured material palette (Kenney aesthetic + procedural canvas PBR)
  private palette = {
    asphalt: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createAsphaltTexture(2, 2), roughness: 0.88 }),
    curb: new THREE.MeshStandardMaterial({ color: 0x94A3B8, roughness: 0.72 }),
    sidewalk: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createSidewalkTexture(4, 1), roughness: 0.78 }),
    roadMarkingWhite: new THREE.MeshStandardMaterial({ color: 0xF8FAFC, roughness: 0.5 }),
    roadMarkingYellow: new THREE.MeshStandardMaterial({ color: 0xFBBF24, roughness: 0.5 }),
    grass: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createGrassTexture(8, 8), roughness: 0.92 }),
    woodFence: new THREE.MeshStandardMaterial({ color: 0xF8FAFC, map: Textures.createWoodPlankTexture('#F1F5F9', 2, 1), roughness: 0.7 }),
    woodTrim: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createWoodPlankTexture('#78350F', 1, 1), roughness: 0.65 }),
    brickRed: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createBrickTexture('#991B1B', '#D6D3D1', 3, 3), roughness: 0.82 }),
    wallSage: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createClapboardTexture('#4E6E58', 3, 2), roughness: 0.75 }),
    wallCream: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createClapboardTexture('#FEF3C7', 3, 2), roughness: 0.72 }),
    wallBlue: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createClapboardTexture('#1E3A8A', 3, 2), roughness: 0.75 }),
    wallWhite: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createClapboardTexture('#F8FAFC', 2, 2), roughness: 0.72 }),
    roofRed: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createRoofShingleTexture('#991B1B', 4, 3), roughness: 0.72 }),
    roofSlate: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createRoofShingleTexture('#1E293B', 4, 3), roughness: 0.68 }),
    roofBrown: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createRoofShingleTexture('#5C3A21', 4, 3), roughness: 0.72 }),
    awningBlue: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createAwningStripeTexture('#2563EB', '#F8FAFC', 4, 1), roughness: 0.55 }),
    awningRed: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createAwningStripeTexture('#B91C1C', '#FEF3C7', 4, 1), roughness: 0.55 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x7DD3FC, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.72 }),
    warmWindowGlow: new THREE.MeshStandardMaterial({ color: 0xFEF08A, emissive: 0xF59E0B, emissiveIntensity: 0.35, roughness: 0.2 }),
    doorBrown: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createWoodPlankTexture('#78350F', 1, 2), roughness: 0.6 }),
    metalIron: new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.4, metalness: 0.75 }),
    metalChrome: new THREE.MeshStandardMaterial({ color: 0xE2E8F0, roughness: 0.2, metalness: 0.85 }),
    treeTrunk: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createWoodPlankTexture('#5C3A21', 1, 2), roughness: 0.85 }),
    treeLeaves1: new THREE.MeshStandardMaterial({ color: 0x15803D, roughness: 0.78 }),
    treeLeaves2: new THREE.MeshStandardMaterial({ color: 0x22C55E, roughness: 0.75 }),
    treeLeavesPine: new THREE.MeshStandardMaterial({ color: 0x14532D, roughness: 0.8 }),
    hydrantRed: new THREE.MeshStandardMaterial({ color: 0xDC2626, roughness: 0.38, metalness: 0.25 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xF59E0B, roughness: 0.3, metalness: 0.8 }),
    carBodyRed: new THREE.MeshStandardMaterial({ color: 0xDC2626, roughness: 0.25, metalness: 0.45 }),
    carTire: new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: Textures.createTireTreadTexture(), roughness: 0.82, metalness: 0.05 }),
    lampGlow: new THREE.MeshStandardMaterial({ color: 0xFEF08A, emissive: 0xFDE047, emissiveIntensity: 1.5 })
  };

  public constructor() {
    this.loader = new GLTFLoader();
  }

  public static getInstance(): ModelLoader {
    if (!ModelLoader.instance) {
      ModelLoader.instance = new ModelLoader();
    }
    return ModelLoader.instance;
  }

  /**
   * Loads a GLTF/GLB model from URL or disk path with caching.
   * If not found, falls back cleanly to the procedural version.
   */
  public async load(url: string, key?: string): Promise<THREE.Group> {
    const cacheKey = key || url;
    if (this.cache.has(cacheKey)) {
      return this.cloneModel(this.cache.get(cacheKey)!);
    }

    if (this.loadingPromises.has(cacheKey)) {
      const result = await this.loadingPromises.get(cacheKey)!;
      return this.cloneModel(result);
    }

    const loadPromise = new Promise<THREE.Group>((resolve) => {
      // Guard against running in headless node tests
      if (typeof window === 'undefined' || !window.location) {
        const fallback = this.getProceduralModel(cacheKey);
        this.cache.set(cacheKey, fallback);
        resolve(fallback);
        return;
      }

      this.loader.load(
        url,
        (gltf) => {
          const model = gltf.scene;
          model.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });
          this.cache.set(cacheKey, model);
          resolve(model);
        },
        undefined,
        () => {
          // Fallback on missing external asset
          const fallback = this.getProceduralModel(cacheKey);
          this.cache.set(cacheKey, fallback);
          resolve(fallback);
        }
      );
    });

    this.loadingPromises.set(cacheKey, loadPromise);
    const loaded = await loadPromise;
    this.loadingPromises.delete(cacheKey);
    return this.cloneModel(loaded);
  }

  /**
   * Synchronously obtains an instance (cloned from cache or freshly generated procedurally).
   */
  public instantiate(key: string, options: ModelInstanceOptions = {}): THREE.Group {
    let source = this.cache.get(key);
    if (!source) {
      source = this.getProceduralModel(key);
      this.cache.set(key, source);
    }

    const instance = this.cloneModel(source);

    if (options.position) {
      if (Array.isArray(options.position)) {
        instance.position.set(...options.position);
      } else {
        instance.position.copy(options.position);
      }
    }

    if (options.rotation) {
      if (Array.isArray(options.rotation)) {
        instance.rotation.set(...options.rotation);
      } else {
        instance.rotation.copy(options.rotation);
      }
    }

    if (options.scale !== undefined) {
      if (typeof options.scale === 'number') {
        instance.scale.setScalar(options.scale);
      } else if (Array.isArray(options.scale)) {
        instance.scale.set(...options.scale);
      } else {
        instance.scale.copy(options.scale);
      }
    }

    if (options.castShadow !== undefined || options.receiveShadow !== undefined) {
      instance.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          if (options.castShadow !== undefined) child.castShadow = options.castShadow;
          if (options.receiveShadow !== undefined) child.receiveShadow = options.receiveShadow;
        }
      });
    }

    return instance;
  }

  /**
   * Deep clones a 3D hierarchy, preserving materials and geometry.
   */
  public cloneModel(source: THREE.Group): THREE.Group {
    const clone = source.clone(true);
    clone.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) {
        const mesh = node as THREE.Mesh;
        // Only clone materials on meshes whose color/emissive/map are mutated per instance (lamps & damageable glass)
        const name = mesh.name;
        const needsUniqueMat =
          name.startsWith('headlight_') ||
          name.startsWith('headlightBlinker_') ||
          name.startsWith('taillight') ||
          name === 'windshieldGlass' ||
          name === 'rearGlass' ||
          name === 'doorFLGlass' ||
          name === 'doorFRGlass';
        if (needsUniqueMat) {
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map(m => m.clone());
          } else if (mesh.material) {
            mesh.material = mesh.material.clone();
          }
        }
      }
    });
    return clone;
  }

  // =========================================================================
  // PROCEDURAL KENNEY-STYLE ASSET GENERATORS
  // Matches exact aesthetic and modular sizing of Kenney City Kits
  // =========================================================================

  private getProceduralModel(key: string): THREE.Group {
    switch (key) {
      case 'road_straight':
        return this.createRoadStraight();
      case 'road_crossroad':
        return this.createRoadCrossroad();
      case 'road_bend':
        return this.createRoadBend();
      case 'suburban_house_green':
        return this.createSuburbanHouse('green');
      case 'suburban_house_cream':
        return this.createSuburbanHouse('cream');
      case 'commercial_shop_cafe':
        return this.createCommercialShop('cafe');
      case 'commercial_shop_bookstore':
        return this.createCommercialShop('bookstore');
      case 'garage_single':
        return this.createGarage();
      case 'fence_picket':
        return this.createFencePicket();
      case 'tree_oak':
        return this.createTree('oak');
      case 'tree_pine':
        return this.createTree('pine');
      case 'streetlight':
        return this.createStreetlight();
      case 'fire_hydrant':
        return this.createFireHydrant();
      case 'park_bench':
        return this.createParkBench();
      case 'car_sedan':
        return this.createCarSedan('red');
      case 'car_sedan_navy':
        return this.createCarSedan('navy');
      case 'car_sedan_cream':
        return this.createCarSedan('cream');
      case 'car_sedan_silver':
        return this.createCarSedan('silver');
      case 'car_suv_green':
        return this.createCarSUV('green');
      case 'car_suv_white':
        return this.createCarSUV('white');
      case 'car_suv_charcoal':
        return this.createCarSUV('charcoal');
      case 'car_hatchback_mint':
        return this.createCarHatchback('mint');
      case 'car_hatchback_yellow':
        return this.createCarHatchback('yellow');
      case 'car_hatchback_coral':
        return this.createCarHatchback('coral');
      case 'bike_scrambler_crimson':
        return this.createMotorcycle('crimson');
      case 'bike_scrambler_slate':
        return this.createMotorcycle('slate');
      case 'bike_sportbike_h2':
        return this.createSportbikeH2();
      case 'mailbox':
        return this.createMailbox();
      default:
        // Default box fallback
        const grp = new THREE.Group();
        const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.palette.curb);
        box.castShadow = true;
        grp.add(box);
        return grp;
    }
  }

  /**
   * Modular Straight Road (6m wide, 10m long)
   * Includes 2 asphalt lanes, sidewalks on both sides, stone curbs, dashed centerline
   */
  private createRoadStraight(): THREE.Group {
    const root = new THREE.Group();

    // Road asphalt bed
    const road = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.08, 10.0), this.palette.asphalt);
    road.position.y = 0.04;
    road.receiveShadow = true;
    root.add(road);

    // Dashed white centerline
    for (let z = -4.0; z <= 4.0; z += 2.5) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.01, 1.2), this.palette.roadMarkingWhite);
      dash.position.set(0, 0.085, z);
      root.add(dash);
    }

    // Curbs & Sidewalks (left & right)
    [-3.8, 3.8].forEach(x => {
      // Sidewalk slab (1.6m wide)
      const walk = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.16, 10.0), this.palette.sidewalk);
      walk.position.set(x, 0.08, 0);
      walk.receiveShadow = true;
      root.add(walk);

      // Stone curb trim
      const curbX = x < 0 ? x + 0.85 : x - 0.85;
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.18, 10.0), this.palette.curb);
      curb.position.set(curbX, 0.09, 0);
      curb.receiveShadow = true;
      root.add(curb);
    });

    return root;
  }

  /**
   * 4-Way Crossroad Intersection (6m x 6m intersection with zebra pedestrian crossings)
   */
  private createRoadCrossroad(): THREE.Group {
    const root = new THREE.Group();

    // Intersection asphalt square (10m x 10m)
    const junction = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.08, 10.0), this.palette.asphalt);
    junction.position.y = 0.04;
    junction.receiveShadow = true;
    root.add(junction);

    // Zebra crosswalk stripes along the 4 entrances
    const addZebra = (cx: number, cz: number, isHorizontal: boolean) => {
      for (let i = -1.8; i <= 1.8; i += 0.8) {
        const stripe = new THREE.Mesh(
          isHorizontal ? new THREE.BoxGeometry(0.45, 0.01, 1.6) : new THREE.BoxGeometry(1.6, 0.01, 0.45),
          this.palette.roadMarkingWhite
        );
        stripe.position.set(
          isHorizontal ? cx + i : cx,
          0.085,
          isHorizontal ? cz : cz + i
        );
        root.add(stripe);
      }
    };

    addZebra(0, -3.8, true);  // South approach
    addZebra(0, 3.8, true);   // North approach
    addZebra(-3.8, 0, false); // West approach
    addZebra(3.8, 0, false);  // East approach

    // 4 Corner Sidewalk Curb Blocks
    [
      [-4.0, -4.0],
      [4.0, -4.0],
      [-4.0, 4.0],
      [4.0, 4.0]
    ].forEach(([cx, cz]) => {
      const cornerWalk = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 1.8), this.palette.sidewalk);
      cornerWalk.position.set(cx, 0.08, cz);
      cornerWalk.receiveShadow = true;
      root.add(cornerWalk);
    });

    return root;
  }

  /**
   * 90-Degree Road Bend / Curve
   */
  private createRoadBend(): THREE.Group {
    const root = new THREE.Group();

    // Asphalt quadrant base
    const bed = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.08, 10.0), this.palette.asphalt);
    bed.position.set(0, 0.04, 0);
    bed.receiveShadow = true;
    root.add(bed);

    // Curved center stripe markers
    const centerRadius = 4.2;
    for (let a = 0; a <= Math.PI / 2; a += Math.PI / 10) {
      const rx = -5.0 + Math.cos(a) * centerRadius;
      const rz = -5.0 + Math.sin(a) * centerRadius;
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.01, 0.7), this.palette.roadMarkingWhite);
      mark.position.set(rx, 0.085, rz);
      mark.rotation.y = -a + Math.PI / 4;
      root.add(mark);
    }

    // Outer and Inner corner sidewalks
    const outerWalk = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 10.0), this.palette.sidewalk);
    outerWalk.position.set(4.1, 0.08, 0);
    root.add(outerWalk);

    const innerWalk = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, 1.8), this.palette.sidewalk);
    innerWalk.position.set(-4.1, 0.08, -4.1);
    root.add(innerWalk);

    return root;
  }

  /**
   * Helper: Builds an extruded triangular gabled prism roof with overhanging eaves
   */
  private buildGabledRoof(width: number, depth: number, ridgeHeight: number, roofMat: THREE.Material, gableWallMat: THREE.Material): THREE.Group {
    const grp = new THREE.Group();
    const halfW = width / 2;

    // Gable wall prism matching building wall material
    const wallShape = new THREE.Shape();
    wallShape.moveTo(-halfW + 0.15, 0);
    wallShape.lineTo(halfW - 0.15, 0);
    wallShape.lineTo(0, ridgeHeight - 0.12);
    wallShape.closePath();

    const wallPrism = new THREE.Mesh(
      new THREE.ExtrudeGeometry(wallShape, { depth: depth - 0.3, bevelEnabled: false }),
      gableWallMat
    );
    wallPrism.position.set(0, 0, -(depth - 0.3) / 2);
    wallPrism.castShadow = true;
    grp.add(wallPrism);

    // Overhanging pitched roof slabs (Left & Right slopes)
    const slopeLen = Math.sqrt(halfW * halfW + ridgeHeight * ridgeHeight) + 0.45;
    const slopeAngle = Math.atan2(ridgeHeight, halfW);

    const leftSlope = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.18, depth + 0.6), roofMat);
    leftSlope.position.set(-halfW / 2 - 0.12, ridgeHeight / 2 + 0.04, 0);
    leftSlope.rotation.z = slopeAngle;
    leftSlope.castShadow = true;
    leftSlope.receiveShadow = true;
    grp.add(leftSlope);

    const rightSlope = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.18, depth + 0.6), roofMat);
    rightSlope.position.set(halfW / 2 + 0.12, ridgeHeight / 2 + 0.04, 0);
    rightSlope.rotation.z = -slopeAngle;
    rightSlope.castShadow = true;
    rightSlope.receiveShadow = true;
    grp.add(rightSlope);

    // Ridge beam cap
    const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.20, depth + 0.65), this.palette.woodFence);
    ridgeCap.position.set(0, ridgeHeight + 0.06, 0);
    grp.add(ridgeCap);

    return grp;
  }

  /**
   * Helper: Builds a framed window with sill, mullions, glass, and warm interior backing
   */
  private buildFramedWindow(w: number, h: number, withShutters: boolean = false): THREE.Group {
    const grp = new THREE.Group();

    // Outer white frame
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.08), this.palette.woodFence);
    grp.add(frame);

    // Warm glowing glass pane
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.10), this.palette.warmWindowGlow);
    grp.add(pane);

    // Cross mullions
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.12), this.palette.woodFence);
    grp.add(vBar);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.12), this.palette.woodFence);
    grp.add(hBar);

    // Stone window sill
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.28, 0.08, 0.20), this.palette.curb);
    sill.position.set(0, -h / 2 - 0.08, 0.06);
    grp.add(sill);

    if (withShutters) {
      [-w / 2 - 0.22, w / 2 + 0.22].forEach(sx => {
        const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.26, h + 0.08, 0.06), this.palette.woodTrim);
        shutter.position.set(sx, 0, 0.02);
        shutter.castShadow = true;
        grp.add(shutter);
      });
    }

    return grp;
  }

  /**
   * Suburban House (Charming low-poly exterior shell with gabled pitched roof, porch steps, dormer, chimney)
   */
  private createSuburbanHouse(variant: 'green' | 'cream'): THREE.Group {
    const root = new THREE.Group();
    const wallMat = variant === 'green' ? this.palette.wallSage : this.palette.wallCream;
    const roofMat = variant === 'green' ? this.palette.roofRed : this.palette.roofSlate;

    // Foundation Base
    const base = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.4, 6.2), this.palette.curb);
    base.position.y = 0.2;
    base.castShadow = true;
    base.receiveShadow = true;
    root.add(base);

    // Main 2-Story House Body (Width 6.8m, Height 4.2m, Depth 5.8m)
    const body = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.2, 5.8), wallMat);
    body.position.y = 0.4 + 2.1;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    // Horizontal Cornice Trim Belt
    const belt = new THREE.Mesh(new THREE.BoxGeometry(6.95, 0.14, 5.95), this.palette.woodFence);
    belt.position.y = 2.65;
    root.add(belt);

    // Extruded Pitched Gabled Roof
    const roof = this.buildGabledRoof(7.0, 6.0, 2.2, roofMat, wallMat);
    roof.position.y = 4.6;
    root.add(roof);

    // Brick Chimney with Cap
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.6, 0.75), this.palette.brickRed);
    chimney.position.set(2.0, 5.8, -1.0);
    chimney.castShadow = true;
    root.add(chimney);
    const chimCap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 0.92), this.palette.curb);
    chimCap.position.set(2.0, 7.12, -1.0);
    root.add(chimCap);

    // Front Porch & Steps (Facing +Z)
    const porch = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.30, 1.8), this.palette.woodFence);
    porch.position.set(0, 0.25, 3.8);
    porch.castShadow = true;
    porch.receiveShadow = true;
    root.add(porch);

    const step = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.15, 0.6), this.palette.curb);
    step.position.set(0, 0.08, 4.95);
    root.add(step);

    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 2.1), roofMat);
    porchRoof.position.set(0, 2.65, 3.85);
    porchRoof.rotation.x = 0.18;
    porchRoof.castShadow = true;
    root.add(porchRoof);

    // Porch posts & railing
    [-1.5, 1.5].forEach(px => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.25, 0.14), this.palette.woodFence);
      post.position.set(px, 1.48, 4.55);
      post.castShadow = true;
      root.add(post);
    });

    // Front Entrance Door with Frame & Brass Knob
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.22, 0.10), this.palette.woodFence);
    doorFrame.position.set(0, 1.48, 2.92);
    root.add(doorFrame);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.08, 0.12), this.palette.doorBrown);
    door.position.set(0, 1.44, 2.93);
    door.castShadow = true;
    root.add(door);

    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), this.palette.brass);
    knob.position.set(0.32, 1.38, 3.01);
    root.add(knob);

    // Framed Windows with Shutters
    [
      [-2.0, 1.65, true],
      [2.0, 1.65, true],
      [-1.8, 3.65, false],
      [0.0, 3.65, false],
      [1.8, 3.65, false]
    ].forEach(([wx, wy, shut]) => {
      const win = this.buildFramedWindow(0.85, 1.05, Boolean(shut));
      win.position.set(Number(wx), Number(wy), 2.92);
      root.add(win);
    });

    return root;
  }

  /**
   * Suburban Single-Car Garage (Pitched gabled roof + paneled roll-up door + side sconce)
   */
  private createGarage(): THREE.Group {
    const root = new THREE.Group();

    // Concrete Foundation
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.2, 5.8), this.palette.curb);
    base.position.y = 0.1;
    root.add(base);

    // Garage Body
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.9, 5.6), this.palette.wallWhite);
    body.position.y = 1.65;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    // Extruded Gabled Roof
    const roof = this.buildGabledRoof(4.6, 5.8, 1.45, this.palette.roofSlate, this.palette.wallWhite);
    roof.position.y = 3.1;
    root.add(roof);

    // White Roll-up Garage Door (Facing +Z)
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(3.45, 2.52, 0.10), this.palette.woodTrim);
    doorFrame.position.set(0, 1.35, 2.81);
    root.add(doorFrame);

    const garageDoor = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.38, 0.12), this.palette.woodFence);
    garageDoor.position.set(0, 1.3, 2.83);
    garageDoor.castShadow = true;
    root.add(garageDoor);

    for (let y = 0.55; y <= 2.25; y += 0.45) {
      const groove = new THREE.Mesh(new THREE.BoxGeometry(3.22, 0.03, 0.14), this.palette.curb);
      groove.position.set(0, y, 2.83);
      root.add(groove);
    }

    // Small Coach Lantern Sconce above garage door
    const sconce = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.18), this.palette.lampGlow);
    sconce.position.set(1.85, 2.45, 2.90);
    root.add(sconce);

    return root;
  }

  /**
   * Commercial Shop / Storefront (Striped fabric awning, painted signboard, warm glowing display window)
   */
  private createCommercialShop(variant: 'cafe' | 'bookstore'): THREE.Group {
    const root = new THREE.Group();
    const wallMat = variant === 'cafe' ? this.palette.wallCream : this.palette.brickRed;
    const awningMat = variant === 'cafe' ? this.palette.awningBlue : this.palette.awningRed;

    // 2-Story Commercial Building Shell
    const body = new THREE.Mesh(new THREE.BoxGeometry(6.4, 5.4, 7.0), wallMat);
    body.position.y = 2.7;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    // Stone Cornice & Parapet Cap
    const rim = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.35, 7.3), this.palette.curb);
    rim.position.y = 5.48;
    rim.castShadow = true;
    root.add(rim);

    // Storefront Display Window Frame & Warm Interior Glow
    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.2, 0.12), this.palette.woodTrim);
    frame.position.set(-0.8, 1.4, 3.52);
    root.add(frame);

    const windowGlass = new THREE.Mesh(new THREE.BoxGeometry(3.35, 1.95, 0.14), this.palette.warmWindowGlow);
    windowGlass.position.set(-0.8, 1.4, 3.53);
    root.add(windowGlass);

    // Vertical display window divider
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.95, 0.16), this.palette.woodTrim);
    mullion.position.set(-0.8, 1.4, 3.54);
    root.add(mullion);

    // Shop Entrance Door with Brass Handle
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.3, 0.10), this.palette.doorBrown);
    door.position.set(2.0, 1.15, 3.52);
    door.castShadow = true;
    root.add(door);

    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.0, 0.12), this.palette.warmWindowGlow);
    doorGlass.position.set(2.0, 1.5, 3.53);
    root.add(doorGlass);

    // Striped Canvas Awning (Sloped)
    const awning = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.08, 1.65), awningMat);
    awning.position.set(0.2, 2.75, 4.18);
    awning.rotation.x = 0.36;
    awning.castShadow = true;
    root.add(awning);

    // Painted Shop Signboard above awning
    const signTex = variant === 'cafe'
      ? Textures.createStorefrontSignTexture('CAFÉ DU COIN', 'ESPRESSO & PASTRIES', '#1E3A8A', '#FDE68A')
      : Textures.createStorefrontSignTexture('LIBRAIRIE ANCIENNE', 'RARE BOOKS & LEDGERS', '#450A0A', '#FEF3C7');
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: signTex,
      roughness: 0.45
    });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.72, 0.14), signMat);
    sign.position.set(0.2, 3.45, 3.56);
    sign.castShadow = true;
    root.add(sign);

    // Upper Floor Framed Windows
    [-1.8, 0.2, 2.0].forEach(ux => {
      const uwin = this.buildFramedWindow(0.95, 1.15, false);
      uwin.position.set(ux, 4.45, 3.52);
      root.add(uwin);
    });

    return root;
  }

  /**
   * Modular White Picket Fence Segment (4m long)
   */
  private createFencePicket(): THREE.Group {
    const root = new THREE.Group();

    // 2 Horizontal Cross Rails
    [0.35, 0.75].forEach(ry => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.06, 0.06), this.palette.woodFence);
      rail.position.set(0, ry, 0);
      rail.castShadow = true;
      root.add(rail);
    });

    // Picket Slats with Pointed Tips
    for (let x = -1.85; x <= 1.85; x += 0.38) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 0.03), this.palette.woodFence);
      slat.position.set(x, 0.52, 0);
      slat.castShadow = true;
      root.add(slat);
    }

    // End Posts
    [-2.0, 2.0].forEach(px => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.14), this.palette.woodFence);
      post.position.set(px, 0.58, 0);
      post.castShadow = true;
      root.add(post);
    });

    return root;
  }

  /**
   * Stylized Low-Poly Tree (Oak or Pine)
   */
  private createTree(type: 'oak' | 'pine'): THREE.Group {
    const root = new THREE.Group();

    if (type === 'oak') {
      // Oak Trunk
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 2.2, 8), this.palette.treeTrunk);
      trunk.position.y = 1.1;
      trunk.castShadow = true;
      root.add(trunk);

      // Tiered Polygonal Foliage (layered icosahedrons / dodecahedrons)
      const mat1 = this.palette.treeLeaves1;
      const mat2 = this.palette.treeLeaves2;

      const clump1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 0), mat1);
      clump1.position.set(0, 2.8, 0);
      clump1.castShadow = true;
      root.add(clump1);

      const clump2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), mat2);
      clump2.position.set(-0.5, 3.4, 0.4);
      clump2.castShadow = true;
      root.add(clump2);

      const clump3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), mat1);
      clump3.position.set(0.4, 3.7, -0.3);
      clump3.castShadow = true;
      root.add(clump3);
    } else {
      // Pine Trunk
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.30, 2.0, 8), this.palette.treeTrunk);
      trunk.position.y = 1.0;
      trunk.castShadow = true;
      root.add(trunk);

      // 3 Conical Foliage Tiers
      const tiers = [
        { y: 2.2, r: 1.5, h: 1.8 },
        { y: 3.2, r: 1.2, h: 1.6 },
        { y: 4.2, r: 0.8, h: 1.4 }
      ];

      tiers.forEach(t => {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 7), this.palette.treeLeavesPine);
        cone.position.y = t.y;
        cone.castShadow = true;
        root.add(cone);
      });
    }

    return root;
  }

  /**
   * Cast-Iron Streetlight with Warm Lantern Glow
   */
  private createStreetlight(): THREE.Group {
    const root = new THREE.Group();

    // Base column
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.32, 0.6, 8), this.palette.metalIron);
    base.position.y = 0.3;
    base.castShadow = true;
    root.add(base);

    // Tall Pole (height 3.8m)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.6, 8), this.palette.metalIron);
    pole.position.y = 2.1;
    pole.castShadow = true;
    root.add(pole);

    // Curved Top Arm
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 0.08), this.palette.metalIron);
    arm.position.set(0.35, 3.9, 0);
    arm.castShadow = true;
    root.add(arm);

    // Lantern Fixture
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.35, 6), this.palette.lampGlow);
    lantern.position.set(0.7, 3.75, 0);
    root.add(lantern);

    // Lantern Cap
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.18, 6), this.palette.metalIron);
    cap.position.set(0.7, 3.98, 0);
    root.add(cap);

    return root;
  }

  /**
   * Red Fire Hydrant
   */
  private createFireHydrant(): THREE.Group {
    const root = new THREE.Group();

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.65, 12), this.palette.hydrantRed);
    body.position.y = 0.325;
    body.castShadow = true;
    root.add(body);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), this.palette.hydrantRed);
    dome.position.y = 0.65;
    root.add(dome);

    // Brass Side Nozzles
    [-0.18, 0.18].forEach(nx => {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8), this.palette.brass);
      nozzle.rotation.z = Math.PI / 2;
      nozzle.position.set(nx, 0.42, 0);
      root.add(nozzle);
    });

    return root;
  }

  /**
   * Wooden Park / Sidewalk Bench
   */
  private createParkBench(): THREE.Group {
    const root = new THREE.Group();

    // 2 Cast iron legs
    [-0.7, 0.7].forEach(bx => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.45), this.palette.metalIron);
      leg.position.set(bx, 0.25, 0);
      leg.castShadow = true;
      root.add(leg);
    });

    // Wooden Slats (Seat & Back)
    for (let z = -0.16; z <= 0.16; z += 0.11) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.03, 0.08), this.palette.woodTrim);
      slat.position.set(0, 0.48, z);
      slat.castShadow = true;
      root.add(slat);
    }

    // Backrest slats
    [0.65, 0.8].forEach(by => {
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.03), this.palette.woodTrim);
      back.position.set(0, by, -0.2);
      back.castShadow = true;
      root.add(back);
    });

    return root;
  }

  private createVehicleMaterials(paintHex: number) {
    return {
      paintMat: new THREE.MeshStandardMaterial({
        color: paintHex,
        roughness: 0.18,
        metalness: 0.48,
        envMapIntensity: 1.35
      }),
      trimDarkMat: new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.7, metalness: 0.2 }),
      claddingMat: new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.85, metalness: 0.08 }),
      glassTintMat: new THREE.MeshStandardMaterial({
        color: 0x1E293B,
        roughness: 0.08,
        metalness: 0.25,
        envMapIntensity: 1.45,
        transparent: true,
        opacity: 0.66
      }),
      headlightMat: new THREE.MeshStandardMaterial({
        color: 0xFEF9C3,
        emissive: 0xFEF08A,
        emissiveIntensity: 0.85,
        roughness: 0.15
      }),
      brakeMat: new THREE.MeshStandardMaterial({
        color: 0xDC2626,
        emissive: 0xEF4444,
        emissiveIntensity: 0.25,
        roughness: 0.25
      }),
      amberMat: new THREE.MeshStandardMaterial({
        color: 0xF59E0B,
        emissive: 0xD97706,
        emissiveIntensity: 0.35,
        roughness: 0.25
      })
    };
  }

  private static smokeGeo: THREE.SphereGeometry | null = null;
  private static smokeMat: THREE.MeshStandardMaterial | null = null;
  private static shardGeo: THREE.ConeGeometry | null = null;
  private static shardMat: THREE.MeshStandardMaterial | null = null;

  private getShardAssets() {
    if (!ModelLoader.shardGeo) {
      ModelLoader.shardGeo = new THREE.ConeGeometry(0.055, 0.14, 3);
    }
    if (!ModelLoader.shardMat) {
      ModelLoader.shardMat = new THREE.MeshStandardMaterial({
        color: 0xE0F2FE,
        roughness: 0.12,
        metalness: 0.35,
        transparent: true,
        opacity: 0.78
      });
    }
    return { geo: ModelLoader.shardGeo, mat: ModelLoader.shardMat };
  }

  /**
   * Pre-built jagged broken-glass corner remnants (hidden until glass breaks).
   */
  private createCornerShards(
    name: string,
    corners: Array<{ pos: [number, number, number]; rot: [number, number, number] }>
  ): THREE.Group {
    const { geo, mat } = this.getShardAssets();
    const grp = new THREE.Group();
    grp.name = name;
    grp.visible = false;
    corners.forEach(c => {
      const s = new THREE.Mesh(geo, mat);
      s.position.set(...c.pos);
      s.rotation.set(...c.rot);
      grp.add(s);
    });
    return grp;
  }

  /**
   * Pooled burst of 10 glass shard triangles animated on window shatter (0 draw calls when idle).
   */
  private addGlassShatterPool(bodyGroup: THREE.Group) {
    const { geo, mat } = this.getShardAssets();
    const shatterGroup = new THREE.Group();
    shatterGroup.name = 'shatterGroup';
    shatterGroup.visible = false;
    for (let i = 0; i < 10; i++) {
      const shard = new THREE.Mesh(geo, mat);
      shard.name = `shatterShard_${i}`;
      shatterGroup.add(shard);
    }
    bodyGroup.add(shatterGroup);
  }

  private addWindshieldWipers(bodyGroup: THREE.Group, trimDarkMat: THREE.Material, y: number, z: number, span: number) {
    [-span * 0.28, span * 0.24].forEach(wx => {
      const wiper = new THREE.Mesh(new THREE.BoxGeometry(span * 0.42, 0.018, 0.025), trimDarkMat);
      wiper.position.set(wx, y, z);
      wiper.rotation.z = 0.08;
      wiper.rotation.y = -0.14;
      bodyGroup.add(wiper);
    });
  }

  private addVehicleSmokePool(bodyGroup: THREE.Group, y: number, z: number) {
    if (!ModelLoader.smokeGeo) {
      ModelLoader.smokeGeo = new THREE.SphereGeometry(0.16, 6, 5);
    }
    if (!ModelLoader.smokeMat) {
      ModelLoader.smokeMat = new THREE.MeshStandardMaterial({
        color: 0x64748B,
        roughness: 0.95,
        transparent: true,
        opacity: 0.55,
        depthWrite: false
      });
    }
    const smokeGroup = new THREE.Group();
    smokeGroup.name = 'smokeGroup';
    smokeGroup.position.set(0, y, z);
    smokeGroup.visible = false;

    for (let i = 0; i < 5; i++) {
      const puff = new THREE.Mesh(ModelLoader.smokeGeo, ModelLoader.smokeMat);
      puff.name = `smokePuff_${i}`;
      smokeGroup.add(puff);
    }
    bodyGroup.add(smokeGroup);
  }

  private static underShadowMat: THREE.MeshBasicMaterial | null = null;

  private addVehicleUnderShadow(root: THREE.Group, width: number, length: number) {
    if (!ModelLoader.underShadowMat) {
      ModelLoader.underShadowMat = new THREE.MeshBasicMaterial({
        color: 0x09090B,
        transparent: true,
        opacity: 0.42,
        depthWrite: false
      });
    }
    const underShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      ModelLoader.underShadowMat
    );
    underShadow.rotation.x = -Math.PI / 2;
    underShadow.position.y = 0.015;
    underShadow.castShadow = false;
    underShadow.receiveShadow = false;
    root.add(underShadow);
  }

  private addVehiclePlates(
    bodyGroup: THREE.Group,
    plateCode: string,
    frontPos: [number, number, number],
    rearPos: [number, number, number] | null
  ): THREE.MeshStandardMaterial {
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: Textures.createLicensePlateTexture(plateCode),
      roughness: 0.4
    });
    const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.03), plateMat);
    frontPlate.position.set(...frontPos);
    bodyGroup.add(frontPlate);

    if (rearPos) {
      const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.03), plateMat);
      rearPlate.position.set(...rearPos);
      bodyGroup.add(rearPlate);
    }
    return plateMat;
  }

  /**
   * Builds a recessed engine bay (engine block, cylinder head, radiator, battery, side fenders)
   * and an articulated front hood (`hoodPivot`) that hinges upward at the windshield cowl.
   */
  private buildEngineBayAndHood(
    bodyGroup: THREE.Group,
    paintMat: THREE.Material,
    trimDarkMat: THREE.Material,
    opts: {
      cowlZ: number;
      cowlY: number;
      noseZ: number;
      noseY: number;
      bayFloorY: number;
      bayWidth: number;
      hoodWidth: number;
      fenderX: number;
      fenderW: number;
    }
  ) {
    const { cowlZ, cowlY, noseZ, noseY, bayFloorY, bayWidth, hoodWidth, fenderX, fenderW } = opts;
    const hoodLen = noseZ - cowlZ;
    const slopeRad = Math.atan2(cowlY - noseY, hoodLen);
    const midY = 0.5 * (cowlY + noseY);
    const midZ = 0.5 * (cowlZ + noseZ);

    // Dark engine bay liner pan
    const bayPan = new THREE.Mesh(
      new THREE.BoxGeometry(bayWidth, 0.04, hoodLen - 0.06),
      trimDarkMat
    );
    bayPan.name = 'engineBayPan';
    bayPan.position.set(0, bayFloorY, midZ);
    bayPan.receiveShadow = true;
    bodyGroup.add(bayPan);

    // Compact engine block, alloy valve cover, oil cap, radiator & battery (strictly below closed hood)
    const engineBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.09, Math.min(0.42, hoodLen * 0.50)),
      this.palette.metalIron
    );
    engineBlock.name = 'engineBlock';
    engineBlock.position.set(0, bayFloorY + 0.06, midZ - 0.04);
    bodyGroup.add(engineBlock);

    const valveCover = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.03, Math.min(0.32, hoodLen * 0.38)),
      this.palette.metalChrome
    );
    valveCover.name = 'engineValveCover';
    valveCover.position.set(0, bayFloorY + 0.12, midZ - 0.04);
    bodyGroup.add(valveCover);

    const oilCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.018, 8),
      this.palette.brass
    );
    oilCap.name = 'engineOilCap';
    oilCap.position.set(0.09, bayFloorY + 0.144, midZ + 0.04);
    bodyGroup.add(oilCap);

    const radiator = new THREE.Mesh(
      new THREE.BoxGeometry(bayWidth * 0.72, 0.08, 0.06),
      trimDarkMat
    );
    radiator.name = 'engineRadiator';
    radiator.position.set(0, bayFloorY + 0.055, noseZ - 0.12);
    bodyGroup.add(radiator);

    const battery = new THREE.Mesh(
      new THREE.BoxGeometry(0.20, 0.09, 0.15),
      trimDarkMat
    );
    battery.name = 'engineBattery';
    battery.position.set(-bayWidth * 0.34, bayFloorY + 0.06, cowlZ + 0.20);
    bodyGroup.add(battery);

    // Left & right painted front fender rails flanking the engine bay
    const wallH = Math.max(0.14, midY - bayFloorY);
    [-fenderX, fenderX].forEach(fx => {
      const fenderRail = new THREE.Mesh(
        new THREE.BoxGeometry(fenderW, wallH, hoodLen),
        paintMat
      );
      fenderRail.position.set(fx, midY - wallH * 0.5, midZ);
      fenderRail.rotation.x = slopeRad;
      fenderRail.castShadow = true;
      bodyGroup.add(fenderRail);
    });

    // Articulated Front Hood Lid (hinged at rear cowl edge, opens upward with negative rotation.x)
    const hoodPivot = new THREE.Group();
    hoodPivot.name = 'hoodPivot';
    hoodPivot.position.set(0, cowlY, cowlZ);

    const hoodSlopeLen = Math.hypot(hoodLen, cowlY - noseY);
    const hoodPanel = new THREE.Mesh(
      new THREE.BoxGeometry(hoodWidth, 0.055, hoodSlopeLen),
      paintMat
    );
    hoodPanel.name = 'hoodPanel';
    hoodPanel.position.set(0, -(cowlY - noseY) * 0.5 - 0.02, hoodLen * 0.5);
    hoodPanel.rotation.x = slopeRad;
    hoodPanel.castShadow = true;
    hoodPanel.receiveShadow = true;
    hoodPivot.add(hoodPanel);

    // Subtle hood power bulge crest
    const hoodCrest = new THREE.Mesh(
      new THREE.BoxGeometry(hoodWidth * 0.48, 0.025, hoodSlopeLen * 0.82),
      paintMat
    );
    hoodCrest.position.set(0, -(cowlY - noseY) * 0.5 + 0.015, hoodLen * 0.5);
    hoodCrest.rotation.x = slopeRad;
    hoodPivot.add(hoodCrest);

    bodyGroup.add(hoodPivot);
  }

  /**
   * Shared 4-corner articulated wheel + coilover suspension assembly for all vehicle classes.
   */
  private buildVehicleWheelAssemblies(
    root: THREE.Group,
    bodyGroup: THREE.Group,
    trimDarkMat: THREE.Material,
    opts: {
      trackHalfWidth: number;
      halfWheelBase: number;
      tireRadius: number;
      tireWidth: number;
      spokeCount: number;
      coilColor: number;
      rimMat?: THREE.Material;
    }
  ) {
    const { trackHalfWidth, halfWheelBase, tireRadius, tireWidth, spokeCount, coilColor } = opts;
    const rimMat = opts.rimMat ?? this.palette.metalChrome;
    const coilMat = new THREE.MeshStandardMaterial({ color: coilColor, roughness: 0.4, metalness: 0.3 });
    const barrelRadius = tireRadius * 0.65;
    const spokeSpan = tireRadius * 1.06;

    const wheelSpecs: Array<{ name: string; hubName: string; steerName?: string; x: number; y: number; z: number }> = [
      { name: 'wheelRL', hubName: 'wheelHubRL', x: -trackHalfWidth, y: tireRadius, z: -halfWheelBase },
      { name: 'wheelRR', hubName: 'wheelHubRR', x: trackHalfWidth, y: tireRadius, z: -halfWheelBase },
      { name: 'wheelFL', hubName: 'wheelHubFL', steerName: 'steerFL', x: -trackHalfWidth, y: tireRadius, z: halfWheelBase },
      { name: 'wheelFR', hubName: 'wheelHubFR', steerName: 'steerFR', x: trackHalfWidth, y: tireRadius, z: halfWheelBase }
    ];

    wheelSpecs.forEach(ws => {
      const dirSign = Math.sign(ws.x);
      const strutRod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.36, 8), this.palette.metalChrome);
      strutRod.position.set(ws.x - dirSign * 0.14, ws.y + 0.22, ws.z);
      strutRod.rotation.z = dirSign * 0.16;
      bodyGroup.add(strutRod);

      const coilSpring = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.22, 10), coilMat);
      coilSpring.position.set(ws.x - dirSign * 0.14, ws.y + 0.24, ws.z);
      coilSpring.rotation.z = dirSign * 0.16;
      bodyGroup.add(coilSpring);

      const controlArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.12), trimDarkMat);
      controlArm.position.set(ws.x - dirSign * 0.22, ws.y - 0.02, ws.z);
      bodyGroup.add(controlArm);

      const hubTravelGroup = new THREE.Group();
      hubTravelGroup.name = ws.hubName;
      hubTravelGroup.position.set(ws.x, ws.y, ws.z);

      const wheelPivot = new THREE.Group();
      wheelPivot.name = ws.name;

      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(tireRadius, tireRadius, tireWidth, 20),
        this.palette.carTire
      );
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      wheelPivot.add(tire);

      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(barrelRadius, barrelRadius, tireWidth + 0.01, 16),
        trimDarkMat
      );
      barrel.rotation.z = Math.PI / 2;
      wheelPivot.add(barrel);

      for (let s = 0; s < spokeCount; s++) {
        const angle = (s / spokeCount) * Math.PI * 2;
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(tireWidth + 0.02, spokeSpan, 0.052),
          rimMat
        );
        spoke.rotation.x = angle;
        wheelPivot.add(spoke);
      }

      const centerCap = new THREE.Mesh(
        new THREE.CylinderGeometry(tireRadius * 0.23, tireRadius * 0.23, tireWidth + 0.03, 12),
        rimMat
      );
      centerCap.rotation.z = Math.PI / 2;
      wheelPivot.add(centerCap);

      // 5 chrome lug nuts around hub cap
      const lugGeo = new THREE.CylinderGeometry(0.015, 0.015, tireWidth + 0.036, 6);
      for (let l = 0; l < 5; l++) {
        const la = (l / 5) * Math.PI * 2;
        const lug = new THREE.Mesh(lugGeo, this.palette.metalChrome);
        lug.rotation.z = Math.PI / 2;
        lug.position.set(0, Math.cos(la) * tireRadius * 0.15, Math.sin(la) * tireRadius * 0.15);
        wheelPivot.add(lug);
      }

      // Stationary inner ventilated brake rotor disc & painted caliper
      const rotor = new THREE.Mesh(
        new THREE.CylinderGeometry(tireRadius * 0.52, tireRadius * 0.52, 0.035, 16),
        this.palette.metalChrome
      );
      rotor.rotation.z = Math.PI / 2;
      rotor.position.x = -dirSign * 0.03;

      const caliper = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, tireRadius * 0.28, tireRadius * 0.20),
        coilMat
      );
      caliper.position.set(-dirSign * 0.03, tireRadius * 0.14, -tireRadius * 0.34);

      if (ws.steerName) {
        const steerPivot = new THREE.Group();
        steerPivot.name = ws.steerName;
        steerPivot.add(rotor);
        steerPivot.add(caliper);
        steerPivot.add(wheelPivot);
        hubTravelGroup.add(steerPivot);
      } else {
        hubTravelGroup.add(rotor);
        hubTravelGroup.add(caliper);
        hubTravelGroup.add(wheelPivot);
      }
      root.add(hubTravelGroup);
    });
  }

  /**
   * Builds the recessed cabin floor pan, rocker sills, center console, dashboard & front seat cushions
   * so opening a hinged door reveals a hollow interior instead of a solid chassis block.
   */
  private buildCockpitTubAndSills(
    bodyGroup: THREE.Group,
    paintMat: THREE.Material,
    trimDarkMat: THREE.Material,
    opts: {
      doorFrontZ: number;
      doorRearZ: number;
      bodyWidth: number;
      sillBottomY: number;
      beltY: number;
      seatX: number;
    }
  ) {
    const { doorFrontZ, doorRearZ, bodyWidth, sillBottomY, beltY, seatX } = opts;
    const doorLen = doorFrontZ - doorRearZ;
    const midZ = 0.5 * (doorFrontZ + doorRearZ);

    // Dark carpeted floor pan
    const floorPan = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWidth - 0.08, 0.10, doorLen + 0.08),
      trimDarkMat
    );
    floorPan.position.set(0, sillBottomY + 0.05, midZ);
    floorPan.receiveShadow = true;
    bodyGroup.add(floorPan);

    // Outer painted rocker sills beneath doorways
    [-bodyWidth * 0.5 + 0.02, bodyWidth * 0.5 - 0.02].forEach(sx => {
      const sill = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.12, doorLen + 0.10),
        paintMat
      );
      sill.position.set(sx, sillBottomY + 0.06, midZ);
      sill.castShadow = true;
      bodyGroup.add(sill);
    });

    // Center console tunnel
    const consoleTunnel = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, doorLen),
      trimDarkMat
    );
    consoleTunnel.position.set(0, sillBottomY + 0.20, midZ);
    bodyGroup.add(consoleTunnel);

    // Front dashboard bulkhead + gauge cluster + infotainment screen
    const dashH = beltY - sillBottomY - 0.10;
    const dashboard = new THREE.Mesh(
      new THREE.BoxGeometry(bodyWidth - 0.18, dashH, 0.24),
      trimDarkMat
    );
    dashboard.position.set(0, sillBottomY + 0.10 + dashH * 0.5, doorFrontZ - 0.14);
    bodyGroup.add(dashboard);

    const screenMat = new THREE.MeshStandardMaterial({
      color: 0x0EA5E9,
      emissive: 0x0284C7,
      emissiveIntensity: 0.45,
      roughness: 0.2
    });
    const infotain = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.025), screenMat);
    infotain.position.set(0, beltY - 0.05, doorFrontZ - 0.27);
    bodyGroup.add(infotain);

    const gaugeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.025), screenMat);
    gaugeGlow.position.set(seatX, beltY - 0.04, doorFrontZ - 0.27);
    bodyGroup.add(gaugeGlow);

    // Front seat cushions
    [-seatX, seatX].forEach(sx => {
      const cushion = new THREE.Mesh(
        new THREE.BoxGeometry(0.40, 0.11, 0.44),
        trimDarkMat
      );
      cushion.position.set(sx, sillBottomY + 0.16, midZ - 0.08);
      bodyGroup.add(cushion);
    });
  }

  /**
   * Builds hinged driver (doorFL, +X) and passenger (doorFR, -X) doors complete with
   * inner door cards, handles, side trim, tilted window glass/frame, and wing mirrors.
   */
  private buildHingedCarDoors(
    bodyGroup: THREE.Group,
    paintMat: THREE.Material,
    trimDarkMat: THREE.Material,
    glassTintMat: THREE.Material,
    opts: {
      doorFrontZ: number;
      doorRearZ: number;
      outerX: number;
      sillTopY: number;
      beltY: number;
      roofY: number;
      roofHalfWidth: number;
      aPillarSlopeDX: number; // horizontal setback from beltline to roof at windshield top
      handleMat?: THREE.Material;
      moldingMat?: THREE.Material;
      moldingYOffset?: number;
      moldingHeight?: number;
      claddingMat?: THREE.Material;
      claddingHeight?: number;
      goldStripeMat?: THREE.Material;
      roundMirror?: boolean;
      mirrorMat?: THREE.Material;
    }
  ) {
    const {
      doorFrontZ,
      doorRearZ,
      outerX,
      sillTopY,
      beltY,
      roofY,
      roofHalfWidth,
      aPillarSlopeDX
    } = opts;
    const doorLen = doorFrontZ - doorRearZ;
    const doorH = beltY - sillTopY;
    const glassH = roofY - beltY;
    const tiltRad = Math.atan2(Math.max(0.05, outerX - roofHalfWidth), glassH);

    // Side-profile 2D shape for door window glass (x = longitudinal from 0 at front hinge to -doorLen at rear)
    const winShape = new THREE.Shape();
    winShape.moveTo(-0.04, 0);
    winShape.lineTo(-aPillarSlopeDX, glassH);
    winShape.lineTo(-doorLen + 0.04, glassH);
    winShape.lineTo(-doorLen + 0.04, 0);
    winShape.closePath();

    const winGeo = new THREE.ExtrudeGeometry(winShape, {
      depth: 0.03,
      bevelEnabled: false
    });
    winGeo.translate(0, 0, -0.015);

    const sides: Array<{ name: string; sign: number }> = [
      { name: 'doorFL', sign: 1 },  // +X Driver side
      { name: 'doorFR', sign: -1 }  // -X Passenger side
    ];

    sides.forEach(({ name, sign }) => {
      const pivot = new THREE.Group();
      pivot.name = name;
      pivot.position.set(sign * outerX, sillTopY, doorFrontZ);

      // Outer painted door shell
      const outerSkin = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, doorH, doorLen),
        paintMat
      );
      outerSkin.position.set(-sign * 0.02, doorH * 0.5, -doorLen * 0.5);
      outerSkin.castShadow = true;
      outerSkin.receiveShadow = true;
      pivot.add(outerSkin);

      // Inner dark door card & armrest
      const innerCard = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, doorH - 0.06, doorLen - 0.06),
        trimDarkMat
      );
      innerCard.position.set(-sign * 0.06, doorH * 0.5, -doorLen * 0.5);
      pivot.add(innerCard);

      const armrest = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.06, doorLen * 0.55),
        trimDarkMat
      );
      armrest.position.set(-sign * 0.09, doorH * 0.56, -doorLen * 0.52);
      pivot.add(armrest);

      // Outer door handle
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.045, 0.042, 0.16),
        opts.handleMat ?? this.palette.metalChrome
      );
      handle.position.set(sign * 0.03, doorH - 0.12, -doorLen + 0.18);
      pivot.add(handle);

      // Optional side molding / SUV lower cladding / Bureau gold stripe
      if (opts.moldingMat) {
        const molding = new THREE.Mesh(
          new THREE.BoxGeometry(0.04, opts.moldingHeight ?? 0.05, doorLen - 0.04),
          opts.moldingMat
        );
        molding.position.set(sign * 0.025, opts.moldingYOffset ?? doorH * 0.42, -doorLen * 0.5);
        pivot.add(molding);
      }
      if (opts.claddingMat) {
        const armor = new THREE.Mesh(
          new THREE.BoxGeometry(0.05, opts.claddingHeight ?? 0.22, doorLen - 0.02),
          opts.claddingMat
        );
        armor.position.set(sign * 0.02, (opts.claddingHeight ?? 0.22) * 0.5, -doorLen * 0.5);
        pivot.add(armor);
      }
      if (opts.goldStripeMat) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.045, 0.09, doorLen - 0.01),
          opts.goldStripeMat
        );
        stripe.position.set(sign * 0.025, doorH * 0.56, -doorLen * 0.5);
        pivot.add(stripe);
      }

      // Tilted Door Window Glass & Frame
      const windowHolder = new THREE.Group();
      windowHolder.position.set(-sign * 0.03, doorH - 0.01, 0);
      windowHolder.rotation.z = sign * tiltRad;

      const glassPane = new THREE.Mesh(winGeo, glassTintMat);
      glassPane.name = name === 'doorFL' ? 'doorFLGlass' : 'doorFRGlass';
      glassPane.rotation.y = -Math.PI / 2;
      windowHolder.add(glassPane);

      const doorShards = this.createCornerShards(
        name === 'doorFL' ? 'doorFLShards' : 'doorFRShards',
        [
          { pos: [0, 0.05, -0.14], rot: [0.3, 0, 0.15] },
          { pos: [0, 0.05, -doorLen + 0.14], rot: [-0.3, 0, -0.15] },
          { pos: [0, glassH - 0.07, -doorLen + 0.12], rot: [-2.4, 0, 0.15] }
        ]
      );
      windowHolder.add(doorShards);

      const topBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.045, doorLen - aPillarSlopeDX + 0.04),
        trimDarkMat
      );
      topBar.position.set(0, glassH - 0.02, -(aPillarSlopeDX + doorLen) * 0.5 + 0.02);
      windowHolder.add(topBar);

      const rearFrame = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, glassH, 0.055),
        trimDarkMat
      );
      rearFrame.position.set(0, glassH * 0.5, -doorLen + 0.04);
      windowHolder.add(rearFrame);

      pivot.add(windowHolder);

      // Wing Mirror mounted on the front corner of the door
      const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.05), trimDarkMat);
      mirrorStem.position.set(sign * 0.09, doorH + 0.04, -0.16);
      pivot.add(mirrorStem);

      const mirrorHousing = opts.roundMirror
        ? new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), opts.mirrorMat ?? paintMat)
        : new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.11), opts.mirrorMat ?? paintMat);
      mirrorHousing.position.set(sign * 0.17, doorH + 0.06, -0.18);
      mirrorHousing.castShadow = true;
      pivot.add(mirrorHousing);

      bodyGroup.add(pivot);
    });
  }

  /**
   * Sculpted Low-Poly Sport Sedan / Cruiser:
   *  - Two-stage beveled ExtrudeGeometry silhouette (recessed cockpit + openable front doors + tapered fastback cabin)
   *  - Visible interior cockpit (seats, dashboard, console, steering wheel), tinted windows, A/B/C pillars
   *  - Recessed slatted grille, chrome bezels, headlights, wrap-around brake/reverse lights, dual chrome exhaust
   *  - Side mirrors, door handles, license plates, 5-spoke deep-dish alloy wheels & flared fender arches
   */
  private createCarSedan(variant: 'red' | 'navy' | 'cream' | 'silver' = 'red'): THREE.Group {
    const root = new THREE.Group();
    const colorMap = {
      red: 0xDC2626,
      navy: 0x1E3A8A,
      cream: 0xD97706,
      silver: 0x94A3B8
    };
    const {
      paintMat,
      trimDarkMat,
      glassTintMat,
      headlightMat,
      brakeMat,
      amberMat
    } = this.createVehicleMaterials(colorMap[variant]);

    // Separate sprung chassis group so suspension squats/dives/rolls independently of the 4 wheels
    const bodyGroup = new THREE.Group();
    bodyGroup.name = 'carBody';
    root.add(bodyGroup);

    const doorFrontZ = 0.78;
    const doorRearZ = -0.16;

    // 1. Sculpted Front & Rear Lower Chassis Sections (recessed engine bay, doorway & trunk bay)
    const lowerFrontShape = new THREE.Shape();
    lowerFrontShape.moveTo(2.02, 0.24);
    lowerFrontShape.lineTo(2.10, 0.50);
    lowerFrontShape.lineTo(2.02, 0.64);
    lowerFrontShape.lineTo(1.94, 0.46);
    lowerFrontShape.lineTo(1.06, 0.46);
    lowerFrontShape.lineTo(1.02, 0.84);
    lowerFrontShape.lineTo(0.80, 0.85);
    lowerFrontShape.lineTo(0.80, 0.24);
    lowerFrontShape.lineTo(0.81, 0.24);
    lowerFrontShape.absarc(1.22, 0.30, 0.41, Math.PI, 0, true);
    lowerFrontShape.lineTo(2.02, 0.24);

    const lowerRearShape = new THREE.Shape();
    lowerRearShape.moveTo(-0.19, 0.85);
    lowerRearShape.lineTo(-1.34, 0.86);
    lowerRearShape.lineTo(-1.38, 0.56);
    lowerRearShape.lineTo(-1.94, 0.56);
    lowerRearShape.lineTo(-1.98, 0.78);
    lowerRearShape.lineTo(-2.02, 0.78);
    lowerRearShape.lineTo(-2.06, 0.42);
    lowerRearShape.lineTo(-1.98, 0.24);
    lowerRearShape.lineTo(-1.62, 0.24);
    lowerRearShape.absarc(-1.22, 0.30, 0.41, Math.PI, 0, true);
    lowerRearShape.lineTo(-0.19, 0.24);
    lowerRearShape.closePath();

    [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 1.70,
        bevelEnabled: true,
        bevelThickness: 0.07,
        bevelSize: 0.05,
        bevelSegments: 2
      });
      geo.translate(0, 0, -0.85);
      const mesh = new THREE.Mesh(geo, paintMat);
      mesh.name = idx === 0 ? 'frontClip' : 'rearClip';
      mesh.rotation.y = -Math.PI / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bodyGroup.add(mesh);
    });

    // Recessed cockpit tub, sills, console & front seat cushions
    this.buildCockpitTubAndSills(bodyGroup, paintMat, trimDarkMat, {
      doorFrontZ,
      doorRearZ,
      bodyWidth: 1.80,
      sillBottomY: 0.24,
      beltY: 0.85,
      seatX: 0.32
    });

    // 2. Dark Wheel Well Liners & Flared Fender Lips
    [-1.22, 1.22].forEach(wz => {
      const wellLiner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 1.78, 16, 1, false, 0, Math.PI),
        trimDarkMat
      );
      wellLiner.rotation.z = Math.PI / 2;
      wellLiner.position.set(0, 0.30, wz);
      bodyGroup.add(wellLiner);

      [-0.89, 0.89].forEach(wx => {
        const flare = new THREE.Mesh(
          new THREE.TorusGeometry(0.41, 0.045, 6, 14, Math.PI),
          trimDarkMat
        );
        flare.rotation.y = Math.PI / 2;
        flare.position.set(wx, 0.30, wz);
        bodyGroup.add(flare);
      });
    });

    // 3. Tapered Fastback Cabin Roof & Glass Greenhouse (Windshield + Rear Glass; Door Glass Swings with Doors)
    const cabinMat = variant === 'red'
      ? new THREE.MeshStandardMaterial({ color: 0xFEF2F2, roughness: 0.25, metalness: 0.2 })
      : paintMat;

    const windshieldShape = new THREE.Shape();
    windshieldShape.moveTo(1.06, 0.82);
    windshieldShape.lineTo(0.56, 1.32);
    windshieldShape.lineTo(0.48, 1.32);
    windshieldShape.lineTo(0.98, 0.82);
    windshieldShape.closePath();

    const rearGlassShape = new THREE.Shape();
    rearGlassShape.moveTo(-0.16, 0.82);
    rearGlassShape.lineTo(-0.16, 1.32);
    rearGlassShape.lineTo(-0.72, 1.32);
    rearGlassShape.lineTo(-1.38, 0.82);
    rearGlassShape.closePath();

    [windshieldShape, rearGlassShape].forEach((gs, idx) => {
      const geo = new THREE.ExtrudeGeometry(gs, {
        depth: 1.36,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.02,
        bevelSegments: 1
      });
      geo.translate(0, 0, -0.68);
      const mesh = new THREE.Mesh(geo, glassTintMat);
      mesh.name = idx === 0 ? 'windshieldGlass' : 'rearGlass';
      mesh.rotation.y = -Math.PI / 2;
      bodyGroup.add(mesh);
    });

    bodyGroup.add(this.createCornerShards('windshieldShards', [
      { pos: [-0.60, 0.90, 0.96], rot: [0.6, 0, -0.3] },
      { pos: [0.60, 0.90, 0.96], rot: [0.6, 0, 0.3] },
      { pos: [-0.54, 1.24, 0.62], rot: [-2.4, 0, 0.3] },
      { pos: [0.54, 1.24, 0.62], rot: [-2.4, 0, -0.3] }
    ]));
    bodyGroup.add(this.createCornerShards('rearShards', [
      { pos: [-0.58, 0.90, -1.26], rot: [-0.7, 0, -0.25] },
      { pos: [0.58, 0.90, -1.26], rot: [-0.7, 0, 0.25] },
      { pos: [-0.52, 1.24, -0.80], rot: [2.3, 0, 0.25] },
      { pos: [0.52, 1.24, -0.80], rot: [2.3, 0, -0.25] }
    ]));
    this.addWindshieldWipers(bodyGroup, trimDarkMat, 0.87, 1.03, 1.24);
    this.addGlassShatterPool(bodyGroup);

    // Interior Rearview Mirror
    const rearView = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.055, 0.03), trimDarkMat);
    rearView.position.set(0, 1.25, 0.56);
    bodyGroup.add(rearView);

    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 1.32), cabinMat);
    roofCap.name = 'roofCap';
    roofCap.position.set(0, 1.35, -0.08);
    roofCap.castShadow = true;
    bodyGroup.add(roofCap);

    [-0.69, 0.69].forEach(px => {
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.68, 0.09), cabinMat);
      aPillar.name = 'aPillar';
      aPillar.position.set(px, 1.09, 0.80);
      aPillar.rotation.x = -0.785;
      bodyGroup.add(aPillar);

      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.50, 0.12), trimDarkMat);
      bPillar.name = 'bPillar';
      bPillar.position.set(px, 1.08, -0.14);
      bodyGroup.add(bPillar);

      const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.12), cabinMat);
      cPillar.name = 'cPillar';
      cPillar.position.set(px, 1.09, -1.03);
      cPillar.rotation.x = 0.912;
      bodyGroup.add(cPillar);
    });

    // 4. Visible Cockpit Interior (Bucket Seats & Tilted Steering Wheel)
    [-0.32, 0.32].forEach(sx => {
      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.12), trimDarkMat);
      seatBack.position.set(sx, 0.95, -0.02);
      seatBack.rotation.x = -0.18;
      bodyGroup.add(seatBack);
    });
    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 6, 12), trimDarkMat);
    steeringWheel.position.set(0.32, 0.98, 0.48);
    steeringWheel.rotation.x = -0.45;
    bodyGroup.add(steeringWheel);

    // 5. Rear Side Trim & Hinged Openable Front Doors
    const goldStripeMat = variant === 'navy'
      ? new THREE.MeshStandardMaterial({ color: 0xFBBF24, roughness: 0.3, metalness: 0.65 })
      : undefined;

    [-0.91, 0.91].forEach(sx => {
      const rearMolding = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.64), this.palette.metalChrome);
      rearMolding.position.set(sx, 0.56, -0.50);
      bodyGroup.add(rearMolding);

      const rearHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.16), this.palette.metalChrome);
      rearHandle.position.set(sx, 0.74, -0.68);
      bodyGroup.add(rearHandle);

      if (goldStripeMat) {
        const rearStripe = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 1.32), goldStripeMat);
        rearStripe.position.set(sx, 0.63, -0.84);
        bodyGroup.add(rearStripe);

        const frontStripe = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 0.62), goldStripeMat);
        frontStripe.position.set(sx, 0.63, 1.12);
        bodyGroup.add(frontStripe);
      }
    });

    this.buildHingedCarDoors(bodyGroup, paintMat, trimDarkMat, glassTintMat, {
      doorFrontZ,
      doorRearZ,
      outerX: 0.90,
      sillTopY: 0.35,
      beltY: 0.85,
      roofY: 1.32,
      roofHalfWidth: 0.69,
      aPillarSlopeDX: 0.22,
      moldingMat: this.palette.metalChrome,
      moldingYOffset: 0.21,
      goldStripeMat
    });

    // 6. Front End: Slatted Radiator Grille + Emblem, Dual Headlights, Chrome Bumper, License Plate
    const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.28, 0.08), this.palette.metalChrome);
    grilleFrame.position.set(0, 0.52, 2.09);
    bodyGroup.add(grilleFrame);

    const grilleCore = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 0.10), trimDarkMat);
    grilleCore.position.set(0, 0.52, 2.09);
    bodyGroup.add(grilleCore);

    const grilleBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 12), this.palette.metalChrome);
    grilleBadge.rotation.x = Math.PI / 2;
    grilleBadge.position.set(0, 0.52, 2.14);
    bodyGroup.add(grilleBadge);

    // Side fender turn signal repeaters & driver-side fuel filler cap
    [-0.90, 0.90].forEach(sx => {
      const repeater = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.09), amberMat);
      repeater.position.set(sx, 0.66, 0.94);
      bodyGroup.add(repeater);
    });
    const fuelCap = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.14, 0.16), trimDarkMat);
    fuelCap.position.set(0.90, 0.72, -1.26);
    bodyGroup.add(fuelCap);

    [-0.68, 0.68].forEach((lx, idx) => {
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.08, 14), this.palette.metalChrome);
      bezel.name = `headlightBezel_${idx}`;
      bezel.rotation.x = Math.PI / 2;
      bezel.position.set(lx, 0.57, 2.11);
      bodyGroup.add(bezel);

      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.10, 14), headlightMat.clone());
      lamp.name = `headlight_${idx}`;
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, 0.57, 2.12);
      bodyGroup.add(lamp);

      const blinker = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.08), amberMat.clone());
      blinker.name = `headlightBlinker_${idx}`;
      blinker.position.set(lx + (lx > 0 ? 0.13 : -0.13), 0.57, 2.08);
      bodyGroup.add(blinker);
    });

    [-2.07, 2.13].forEach(bz => {
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.12, 0.12), this.palette.metalChrome);
      bumper.name = bz < 0 ? 'rearBumper' : 'frontBumper';
      bumper.position.set(0, 0.32, bz);
      bumper.castShadow = true;
      bodyGroup.add(bumper);
    });
    this.addVehicleSmokePool(bodyGroup, 0.86, 1.55);

    const plateMap = { navy: 'AGY-001', red: 'PR-084F', cream: 'CL-209B', silver: 'EX-412K' };
    this.addVehiclePlates(bodyGroup, plateMap[variant], [0, 0.34, 2.19], [0, 0.54, -2.07]);

    // 7. Rear End: Tail Lamp Housing, Brake Lights & Dual Chrome Exhaust Pipes
    const tailPanel = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.22, 0.06), trimDarkMat);
    tailPanel.position.set(0, 0.56, -2.05);
    bodyGroup.add(tailPanel);

    [-0.64, 0.64].forEach((lx, idx) => {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), brakeMat.clone());
      tl.name = `taillight_${idx}`;
      tl.position.set(lx, 0.56, -2.06);
      bodyGroup.add(tl);

      const rev = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.085), this.palette.metalChrome);
      rev.position.set(lx + (lx > 0 ? -0.10 : 0.10), 0.51, -2.06);
      bodyGroup.add(rev);
    });

    [-0.52, -0.38].forEach(ex => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 10), this.palette.metalChrome);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.22, -2.08);
      bodyGroup.add(pipe);
    });

    this.buildEngineBayAndHood(bodyGroup, paintMat, trimDarkMat, {
      cowlZ: 1.06,
      cowlY: 0.85,
      noseZ: 2.02,
      noseY: 0.67,
      bayFloorY: 0.50,
      bayWidth: 1.24,
      hoodWidth: 1.28,
      fenderX: 0.76,
      fenderW: 0.28
    });

    // Recessed Sedan Trunk Bay, Rear Quarter Rails & Hinged Trunk Lid
    const trunkFloor = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.05, 0.58), trimDarkMat);
    trunkFloor.position.set(0, 0.58, -1.66);
    bodyGroup.add(trunkFloor);

    const trunkSpare = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 14), this.palette.carTire);
    trunkSpare.position.set(-0.22, 0.64, -1.66);
    bodyGroup.add(trunkSpare);

    const trunkCase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.26), this.palette.woodTrim);
    trunkCase.position.set(0.26, 0.68, -1.66);
    bodyGroup.add(trunkCase);

    [-0.76, 0.76].forEach(qx => {
      const qRail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.64), paintMat);
      qRail.position.set(qx, 0.70, -1.66);
      qRail.rotation.x = -0.07;
      qRail.castShadow = true;
      bodyGroup.add(qRail);
    });

    const trunkPivot = new THREE.Group();
    trunkPivot.name = 'trunkPivot';
    trunkPivot.position.set(0, 0.85, -1.34);

    const trunkLid = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.055, 0.67), paintMat);
    trunkLid.position.set(0, -0.03, -0.33);
    trunkLid.rotation.x = -0.07;
    trunkLid.castShadow = true;
    trunkLid.receiveShadow = true;
    trunkPivot.add(trunkLid);

    const trunkTrim = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.035, 0.04), this.palette.metalChrome);
    trunkTrim.position.set(0, -0.05, -0.66);
    trunkPivot.add(trunkTrim);

    if (variant === 'red') {
      const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.05, 0.24), trimDarkMat);
      spoiler.position.set(0, 0.07, -0.56);
      [-0.55, 0.55].forEach(sx => {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.14), trimDarkMat);
        strut.position.set(sx, 0.0, -0.56);
        trunkPivot.add(strut);
      });
      trunkPivot.add(spoiler);
    }
    bodyGroup.add(trunkPivot);

    // 8. Variant Trim
    if (variant === 'navy') {
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.22), this.palette.metalChrome);
      barBase.position.set(0, 1.40, -0.05);
      bodyGroup.add(barBase);

      const podL = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.11, 0.20),
        new THREE.MeshStandardMaterial({ color: 0xF59E0B, emissive: 0xFBBF24, emissiveIntensity: 0.9 })
      );
      podL.position.set(-0.26, 1.46, -0.05);
      bodyGroup.add(podL);

      const podR = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.11, 0.20),
        new THREE.MeshStandardMaterial({ color: 0x0284C7, emissive: 0x38BDF8, emissiveIntensity: 0.9 })
      );
      podR.position.set(0.26, 1.46, -0.05);
      bodyGroup.add(podR);

      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, 0.85, 6), this.palette.metalChrome);
      antenna.position.set(-0.72, 1.24, -1.65);
      antenna.rotation.x = -0.15;
      bodyGroup.add(antenna);
    }

    // 9. Soft Underbody Ambient Contact Shadow
    this.addVehicleUnderShadow(root, 2.1, 4.4);

    // 10. 4 Articulated 5-Spoke Deep-Dish Alloy Wheels + Visible Coilover Struts
    this.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
      trackHalfWidth: 0.92,
      halfWheelBase: 1.22,
      tireRadius: 0.34,
      tireWidth: 0.24,
      spokeCount: 5,
      coilColor: 0xEF4444
    });

    return root;
  }

  /**
   * Sculpted Rugged SUV / Urban Crossover:
   *  - Taller 2-box upright silhouette with long cargo roof and D-pillars
   *  - Higher ground clearance, protective matte wheel-arch cladding, side running boards & skid plates
   *  - Roof rails & crossbars (plus cargo basket / LED lightbar / tailgate spare tire on trail 4x4 trims, or panoramic sunroof on urban white)
   *  - Large chunky 6-spoke wheels (r = 0.41m)
   */
  private createCarSUV(variant: 'green' | 'white' | 'charcoal' = 'green'): THREE.Group {
    const root = new THREE.Group();
    const colorMap = {
      green: 0x15803D,
      white: 0xF1F5F9,
      charcoal: 0x334155
    };
    const {
      paintMat,
      trimDarkMat,
      claddingMat,
      glassTintMat,
      headlightMat,
      brakeMat,
      amberMat
    } = this.createVehicleMaterials(colorMap[variant]);

    const bodyGroup = new THREE.Group();
    bodyGroup.name = 'carBody';
    root.add(bodyGroup);

    const doorFrontZ = 0.82;
    const doorRearZ = -0.16;

    // 1. Tall Rugged Front & Rear Lower Chassis Sections (recessed engine bay, doorway & rear cargo bay)
    const lowerFrontShape = new THREE.Shape();
    lowerFrontShape.moveTo(2.14, 0.36);
    lowerFrontShape.lineTo(2.24, 0.64);
    lowerFrontShape.lineTo(2.18, 0.96);
    lowerFrontShape.lineTo(2.10, 0.74);
    lowerFrontShape.lineTo(1.14, 0.74);
    lowerFrontShape.lineTo(1.08, 1.08);
    lowerFrontShape.lineTo(0.84, 1.08);
    lowerFrontShape.lineTo(0.84, 0.36);
    lowerFrontShape.lineTo(0.85, 0.36);
    lowerFrontShape.absarc(1.34, 0.41, 0.49, Math.PI, 0, true);
    lowerFrontShape.lineTo(2.14, 0.36);

    const lowerRearShape = new THREE.Shape();
    lowerRearShape.moveTo(-0.20, 1.08);
    lowerRearShape.lineTo(-1.32, 1.08);
    lowerRearShape.lineTo(-1.36, 0.58);
    lowerRearShape.lineTo(-2.06, 0.58);
    lowerRearShape.lineTo(-2.14, 0.56);
    lowerRearShape.lineTo(-2.06, 0.36);
    lowerRearShape.lineTo(-1.82, 0.36);
    lowerRearShape.absarc(-1.34, 0.41, 0.49, Math.PI, 0, true);
    lowerRearShape.lineTo(-0.20, 0.36);
    lowerRearShape.closePath();

    [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 1.84,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.05,
        bevelSegments: 2
      });
      geo.translate(0, 0, -0.92);
      const mesh = new THREE.Mesh(geo, paintMat);
      mesh.name = idx === 0 ? 'frontClip' : 'rearClip';
      mesh.rotation.y = -Math.PI / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bodyGroup.add(mesh);
    });

    this.buildCockpitTubAndSills(bodyGroup, paintMat, trimDarkMat, {
      doorFrontZ,
      doorRearZ,
      bodyWidth: 1.94,
      sillBottomY: 0.36,
      beltY: 1.08,
      seatX: 0.35
    });

    // 2. Heavy Wheel Well Liners, Matte Fender Flares & Side Running Boards
    [-1.34, 1.34].forEach(wz => {
      const wellLiner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.50, 0.50, 1.92, 16, 1, false, 0, Math.PI),
        trimDarkMat
      );
      wellLiner.rotation.z = Math.PI / 2;
      wellLiner.position.set(0, 0.41, wz);
      bodyGroup.add(wellLiner);

      [-0.96, 0.96].forEach(wx => {
        const flare = new THREE.Mesh(
          new THREE.TorusGeometry(0.49, 0.055, 6, 14, Math.PI),
          claddingMat
        );
        flare.rotation.y = Math.PI / 2;
        flare.position.set(wx, 0.41, wz);
        bodyGroup.add(flare);
      });
    });

    [-0.98, 0.98].forEach(sx => {
      const stepBoard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 1.62), claddingMat);
      stepBoard.position.set(sx, 0.32, 0.0);
      stepBoard.castShadow = true;
      bodyGroup.add(stepBoard);

      // Rear quarter door armor & handle
      const rearArmor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.66), claddingMat);
      rearArmor.position.set(sx - Math.sign(sx) * 0.02, 0.52, -0.52);
      bodyGroup.add(rearArmor);

      const rearHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.18), trimDarkMat);
      rearHandle.position.set(sx, 0.92, -0.74);
      bodyGroup.add(rearHandle);
    });

    // 3. Tall 2-Box SUV Greenhouse & Roofline (Windshield + Rear Glass; Front Door Glass Swings with Doors)
    const roofMat = variant === 'white'
      ? new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.22, metalness: 0.35 })
      : paintMat;

    const windshieldShape = new THREE.Shape();
    windshieldShape.moveTo(1.10, 1.06);
    windshieldShape.lineTo(0.62, 1.66);
    windshieldShape.lineTo(0.54, 1.66);
    windshieldShape.lineTo(1.02, 1.06);
    windshieldShape.closePath();

    const rearGlassShape = new THREE.Shape();
    rearGlassShape.moveTo(-0.16, 1.06);
    rearGlassShape.lineTo(-0.16, 1.66);
    rearGlassShape.lineTo(-1.76, 1.66);
    rearGlassShape.lineTo(-1.76, 1.06);
    rearGlassShape.closePath();

    [windshieldShape, rearGlassShape].forEach((gs, idx) => {
      const geo = new THREE.ExtrudeGeometry(gs, {
        depth: 1.54,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.02,
        bevelSegments: 1
      });
      geo.translate(0, 0, -0.77);
      const mesh = new THREE.Mesh(geo, glassTintMat);
      if (idx === 0) mesh.name = 'windshieldGlass';
      mesh.rotation.y = -Math.PI / 2;
      bodyGroup.add(mesh);
    });

    bodyGroup.add(this.createCornerShards('windshieldShards', [
      { pos: [-0.68, 1.15, 0.98], rot: [0.6, 0, -0.3] },
      { pos: [0.68, 1.15, 0.98], rot: [0.6, 0, 0.3] },
      { pos: [-0.62, 1.56, 0.68], rot: [-2.4, 0, 0.3] },
      { pos: [0.62, 1.56, 0.68], rot: [-2.4, 0, -0.3] }
    ]));
    this.addWindshieldWipers(bodyGroup, trimDarkMat, 1.11, 1.07, 1.42);
    this.addGlassShatterPool(bodyGroup);

    const suvRearView = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.03), trimDarkMat);
    suvRearView.position.set(0, 1.58, 0.64);
    bodyGroup.add(suvRearView);

    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.09, 2.38), roofMat);
    roofCap.name = 'roofCap';
    roofCap.position.set(0, 1.69, -0.58);
    roofCap.castShadow = true;
    bodyGroup.add(roofCap);

    // A, B, C, and D Pillars
    [-0.78, 0.78].forEach(px => {
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 0.10), roofMat);
      aPillar.name = 'aPillar';
      aPillar.position.set(px, 1.36, 0.86);
      aPillar.rotation.x = -0.675;
      bodyGroup.add(aPillar);

      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.14), trimDarkMat);
      bPillar.name = 'bPillar';
      bPillar.position.set(px, 1.36, -0.14);
      bodyGroup.add(bPillar);

      const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.14), trimDarkMat);
      cPillar.name = 'cPillar';
      cPillar.position.set(px, 1.36, -0.98);
      bodyGroup.add(cPillar);

      const dPillar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.64, 0.15), roofMat);
      dPillar.name = 'dPillar';
      dPillar.position.set(px, 1.375, -1.86);
      dPillar.rotation.x = 0.42;
      bodyGroup.add(dPillar);
    });

    // 4. Elevated SUV Cockpit Interior & Hinged Openable Doors
    [-0.35, 0.35].forEach(sx => {
      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.50, 0.14), trimDarkMat);
      seatBack.position.set(sx, 1.24, 0.06);
      seatBack.rotation.x = -0.14;
      bodyGroup.add(seatBack);
    });
    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.028, 6, 12), trimDarkMat);
    steeringWheel.position.set(0.35, 1.24, 0.56);
    steeringWheel.rotation.x = -0.42;
    bodyGroup.add(steeringWheel);

    this.buildHingedCarDoors(bodyGroup, paintMat, trimDarkMat, glassTintMat, {
      doorFrontZ,
      doorRearZ,
      outerX: 0.98,
      sillTopY: 0.47,
      beltY: 1.08,
      roofY: 1.66,
      roofHalfWidth: 0.78,
      aPillarSlopeDX: 0.20,
      handleMat: trimDarkMat,
      claddingMat,
      claddingHeight: 0.22
    });

    // 5. Roof Rails, Crossbars & Trim-Specific Roof Gear
    [-0.64, 0.64].forEach(rx => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 2.05), this.palette.metalChrome);
      rail.position.set(rx, 1.77, -0.62);
      bodyGroup.add(rail);
    });
    [-1.25, 0.05].forEach(rz => {
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.04, 0.08), trimDarkMat);
      crossbar.position.set(0, 1.79, rz);
      bodyGroup.add(crossbar);
    });

    if (variant === 'green' || variant === 'charcoal') {
      // Expedition roof cargo basket + off-road LED lightbar
      const basketFrame = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.08, 1.38), trimDarkMat);
      basketFrame.position.set(0, 1.84, -0.62);
      basketFrame.castShadow = true;
      bodyGroup.add(basketFrame);

      const lightBarHousing = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.08, 0.10), trimDarkMat);
      lightBarHousing.position.set(0, 1.81, 0.36);
      bodyGroup.add(lightBarHousing);

      const lightBarGlow = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.04), headlightMat);
      lightBarGlow.position.set(0, 1.81, 0.41);
      bodyGroup.add(lightBarGlow);
    } else if (variant === 'white') {
      // Panoramic glass sunroof (rear spoiler lip mounts on trunkPivot below)
      const sunroof = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.03, 1.25), glassTintMat);
      sunroof.position.set(0, 1.74, -0.42);
      bodyGroup.add(sunroof);
    }

    this.buildEngineBayAndHood(bodyGroup, paintMat, trimDarkMat, {
      cowlZ: 1.10,
      cowlY: 1.08,
      noseZ: 2.16,
      noseY: 0.99,
      bayFloorY: 0.78,
      bayWidth: 1.36,
      hoodWidth: 1.38,
      fenderX: 0.82,
      fenderW: 0.30
    });

    // Recessed SUV Cargo Bay & Hinged Rear Tailgate
    const cargoFloor = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.06, 0.78), trimDarkMat);
    cargoFloor.position.set(0, 0.60, -1.72);
    bodyGroup.add(cargoFloor);

    const cargoCrate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.36), this.palette.woodTrim);
    cargoCrate.position.set(-0.28, 0.77, -1.68);
    bodyGroup.add(cargoCrate);

    const cargoBag = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.20, 0.32), claddingMat);
    cargoBag.position.set(0.30, 0.73, -1.68);
    bodyGroup.add(cargoBag);

    [-0.82, 0.82].forEach(qx => {
      const qWall = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.50, 0.78), paintMat);
      qWall.position.set(qx, 0.83, -1.72);
      qWall.castShadow = true;
      bodyGroup.add(qWall);
    });

    // 6. Bold SUV Front Grille, Rectangular LED Headlights & Aluminum Skid Plate
    const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.42, 0.09), claddingMat);
    grilleFrame.position.set(0, 0.78, 2.24);
    bodyGroup.add(grilleFrame);

    for (let gx = -0.36; gx <= 0.36; gx += 0.18) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.11), this.palette.metalChrome);
      slat.position.set(gx, 0.78, 2.25);
      bodyGroup.add(slat);
    }

    [-0.74, 0.74].forEach((lx, idx) => {
      const lampHousing = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.18, 0.10), trimDarkMat);
      lampHousing.name = `headlightBezel_${idx}`;
      lampHousing.position.set(lx, 0.80, 2.22);
      bodyGroup.add(lampHousing);

      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.12), headlightMat.clone());
      lamp.name = `headlight_${idx}`;
      lamp.position.set(lx, 0.80, 2.23);
      bodyGroup.add(lamp);

      const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 10), amberMat.clone());
      fog.name = `headlightBlinker_${idx}`;
      fog.rotation.x = Math.PI / 2;
      fog.position.set(lx, 0.48, 2.25);
      bodyGroup.add(fog);
    });

    // Rugged Front & Rear Bumpers + Silver Skid Plates
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.20, 0.16), claddingMat);
    frontBumper.name = 'frontBumper';
    frontBumper.position.set(0, 0.46, 2.24);
    frontBumper.castShadow = true;
    bodyGroup.add(frontBumper);

    const frontSkid = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 0.14), this.palette.metalChrome);
    frontSkid.position.set(0, 0.36, 2.25);
    bodyGroup.add(frontSkid);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.22, 0.16), claddingMat);
    rearBumper.name = 'rearBumper';
    rearBumper.position.set(0, 0.46, -2.14);
    rearBumper.castShadow = true;
    bodyGroup.add(rearBumper);
    this.addVehicleSmokePool(bodyGroup, 1.08, 1.65);

    const rearSkid = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 0.14), this.palette.metalChrome);
    rearSkid.position.set(0, 0.36, -2.15);
    bodyGroup.add(rearSkid);

    // 7. Rear Tailgate: Vertical SUV Taillights, Optional Full-Size Spare Tire, Plates & Exhaust
    [-0.78, 0.78].forEach((lx, idx) => {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.36, 0.10), brakeMat.clone());
      tl.name = `taillight_${idx}`;
      tl.position.set(lx, 0.84, -2.14);
      bodyGroup.add(tl);
    });

    const plateMap = { green: 'TR-774G', white: 'UR-519W', charcoal: 'SV-903X' };
    const plateMat = this.addVehiclePlates(bodyGroup, plateMap[variant], [0, 0.46, 2.33], null);

    // Articulated SUV Rear Tailgate (hinged at rear roofline, swings upward & backward)
    const suvTrunkPivot = new THREE.Group();
    suvTrunkPivot.name = 'trunkPivot';
    suvTrunkPivot.position.set(0, 1.68, -1.78);

    const tailgateGlass = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.62, 0.04), glassTintMat);
    tailgateGlass.name = 'rearGlass';
    tailgateGlass.position.set(0, -0.30, -0.14);
    tailgateGlass.rotation.x = 0.45;
    suvTrunkPivot.add(tailgateGlass);

    suvTrunkPivot.add(this.createCornerShards('rearShards', [
      { pos: [-0.56, -0.52, -0.24], rot: [-0.5, 0, -0.3] },
      { pos: [0.56, -0.52, -0.24], rot: [-0.5, 0, 0.3] },
      { pos: [-0.56, -0.12, -0.06], rot: [2.2, 0, 0.3] },
      { pos: [0.56, -0.12, -0.06], rot: [2.2, 0, -0.3] }
    ]));

    const tailgatePanel = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.52, 0.08), paintMat);
    tailgatePanel.position.set(0, -0.84, -0.28);
    tailgatePanel.castShadow = true;
    suvTrunkPivot.add(tailgatePanel);

    const tailgatePlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.03), plateMat);
    tailgatePlate.position.set(variant === 'white' ? 0 : -0.44, -0.96, -0.34);
    suvTrunkPivot.add(tailgatePlate);

    if (variant === 'green' || variant === 'charcoal') {
      const spareTire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.36, 0.22, 18),
        this.palette.carTire
      );
      spareTire.rotation.x = Math.PI / 2;
      spareTire.position.set(0, -0.80, -0.44);
      spareTire.castShadow = true;
      suvTrunkPivot.add(spareTire);

      const spareHub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.20, 0.20, 0.24, 14),
        this.palette.metalChrome
      );
      spareHub.rotation.x = Math.PI / 2;
      spareHub.position.set(0, -0.80, -0.44);
      suvTrunkPivot.add(spareHub);
    } else if (variant === 'white') {
      const roofSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.07, 0.24), roofMat);
      roofSpoiler.position.set(0, 0.01, -0.08);
      suvTrunkPivot.add(roofSpoiler);
    }
    bodyGroup.add(suvTrunkPivot);

    [-0.62, 0.62].forEach(ex => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 10), this.palette.metalChrome);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.34, -2.16);
      bodyGroup.add(pipe);
    });

    // 8. Soft Underbody Contact Shadow
    this.addVehicleUnderShadow(root, 2.3, 4.7);

    // 9. 4 Chunky 6-Spoke Off-Road/SUV Wheels
    this.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
      trackHalfWidth: 0.98,
      halfWheelBase: 1.34,
      tireRadius: 0.41,
      tireWidth: 0.28,
      spokeCount: 6,
      coilColor: 0xF59E0B
    });

    return root;
  }

  /**
   * Sculpted Compact Small Hatchback / City Car:
   *  - Short stubby 2-box footprint (~3.28m long), short hood, steep rear hatch glass & tailgate
   *  - Contrast roof, rounded headlights, compact honeycomb grille, rear wiper & roof hatch lip spoiler
   *  - Nimble 4-spoke compact wheels (r = 0.30m)
   */
  private createCarHatchback(variant: 'mint' | 'yellow' | 'coral' = 'mint'): THREE.Group {
    const root = new THREE.Group();
    const colorMap = {
      mint: 0x14B8A6,
      yellow: 0xEAB308,
      coral: 0xF97316
    };
    const {
      paintMat,
      trimDarkMat,
      glassTintMat,
      headlightMat,
      brakeMat,
      amberMat
    } = this.createVehicleMaterials(colorMap[variant]);

    const bodyGroup = new THREE.Group();
    bodyGroup.name = 'carBody';
    root.add(bodyGroup);

    const doorFrontZ = 0.58;
    const doorRearZ = -0.44;

    // 1. Compact Short-Overhang Front & Rear Lower Body (recessed engine bay, doorway & boot)
    const lowerFrontShape = new THREE.Shape();
    lowerFrontShape.moveTo(1.56, 0.22);
    lowerFrontShape.lineTo(1.64, 0.44);
    lowerFrontShape.lineTo(1.56, 0.58);
    lowerFrontShape.lineTo(1.50, 0.41);
    lowerFrontShape.lineTo(0.84, 0.41);
    lowerFrontShape.lineTo(0.80, 0.79);
    lowerFrontShape.lineTo(0.61, 0.80);
    lowerFrontShape.lineTo(0.61, 0.22);
    lowerFrontShape.lineTo(0.62, 0.22);
    lowerFrontShape.absarc(0.98, 0.28, 0.36, Math.PI, 0, true);
    lowerFrontShape.lineTo(1.56, 0.22);

    const lowerRearShape = new THREE.Shape();
    lowerRearShape.moveTo(-0.48, 0.81);
    lowerRearShape.lineTo(-1.08, 0.81);
    lowerRearShape.lineTo(-1.12, 0.46);
    lowerRearShape.lineTo(-1.54, 0.46);
    lowerRearShape.lineTo(-1.58, 0.62);
    lowerRearShape.lineTo(-1.56, 0.26);
    lowerRearShape.lineTo(-1.34, 0.22);
    lowerRearShape.absarc(-0.98, 0.28, 0.36, Math.PI, 0, true);
    lowerRearShape.lineTo(-0.48, 0.22);
    lowerRearShape.closePath();

    [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 1.48,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.05,
        bevelSegments: 2
      });
      geo.translate(0, 0, -0.74);
      const mesh = new THREE.Mesh(geo, paintMat);
      mesh.name = idx === 0 ? 'frontClip' : 'rearClip';
      mesh.rotation.y = -Math.PI / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bodyGroup.add(mesh);
    });

    this.buildCockpitTubAndSills(bodyGroup, paintMat, trimDarkMat, {
      doorFrontZ,
      doorRearZ,
      bodyWidth: 1.56,
      sillBottomY: 0.22,
      beltY: 0.80,
      seatX: 0.27
    });

    // 2. Compact Wheel Well Liners & Subtle Fender Trim
    [-0.98, 0.98].forEach(wz => {
      const wellLiner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.37, 0.37, 1.56, 16, 1, false, 0, Math.PI),
        trimDarkMat
      );
      wellLiner.rotation.z = Math.PI / 2;
      wellLiner.position.set(0, 0.28, wz);
      bodyGroup.add(wellLiner);

      [-0.78, 0.78].forEach(wx => {
        const flare = new THREE.Mesh(
          new THREE.TorusGeometry(0.36, 0.038, 6, 14, Math.PI),
          trimDarkMat
        );
        flare.rotation.y = Math.PI / 2;
        flare.position.set(wx, 0.28, wz);
        bodyGroup.add(flare);
      });
    });

    // 3. Tall Bubble-Roof Hatchback Greenhouse (Windshield + Rear Hatch Glass; Door Glass Swings with Doors)
    const roofColorMap = {
      mint: 0xF8FAFC,
      yellow: 0x0F172A,
      coral: 0xFEF3C7
    };
    const roofMat = new THREE.MeshStandardMaterial({
      color: roofColorMap[variant],
      roughness: 0.24,
      metalness: 0.25
    });

    const windshieldShape = new THREE.Shape();
    windshieldShape.moveTo(0.80, 0.78);
    windshieldShape.lineTo(0.28, 1.32);
    windshieldShape.lineTo(0.20, 1.32);
    windshieldShape.lineTo(0.72, 0.78);
    windshieldShape.closePath();

    const rearGlassShape = new THREE.Shape();
    rearGlassShape.moveTo(-0.44, 0.78);
    rearGlassShape.lineTo(-0.44, 1.32);
    rearGlassShape.lineTo(-0.92, 1.32);
    rearGlassShape.lineTo(-0.94, 0.78);
    rearGlassShape.closePath();

    [windshieldShape, rearGlassShape].forEach((gs, idx) => {
      const geo = new THREE.ExtrudeGeometry(gs, {
        depth: 1.24,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.02,
        bevelSegments: 1
      });
      geo.translate(0, 0, -0.62);
      const mesh = new THREE.Mesh(geo, glassTintMat);
      if (idx === 0) mesh.name = 'windshieldGlass';
      mesh.rotation.y = -Math.PI / 2;
      bodyGroup.add(mesh);
    });

    bodyGroup.add(this.createCornerShards('windshieldShards', [
      { pos: [-0.54, 0.88, 0.72], rot: [0.6, 0, -0.3] },
      { pos: [0.54, 0.88, 0.72], rot: [0.6, 0, 0.3] },
      { pos: [-0.48, 1.22, 0.36], rot: [-2.4, 0, 0.3] },
      { pos: [0.48, 1.22, 0.36], rot: [-2.4, 0, -0.3] }
    ]));
    this.addWindshieldWipers(bodyGroup, trimDarkMat, 0.82, 0.78, 1.08);
    this.addGlassShatterPool(bodyGroup);

    const hatchRearView = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.03), trimDarkMat);
    hatchRearView.position.set(0, 1.24, 0.28);
    bodyGroup.add(hatchRearView);

    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.08, 1.24), roofMat);
    roofCap.name = 'roofCap';
    roofCap.position.set(0, 1.35, -0.32);
    roofCap.castShadow = true;
    bodyGroup.add(roofCap);

    // Compact A, B, and Steep C-Hatch Pillars
    [-0.63, 0.63].forEach(px => {
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.73, 0.08), trimDarkMat);
      aPillar.name = 'aPillar';
      aPillar.position.set(px, 1.065, 0.55);
      aPillar.rotation.x = -0.756;
      bodyGroup.add(aPillar);

      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.54, 0.11), trimDarkMat);
      bPillar.name = 'bPillar';
      bPillar.position.set(px, 1.06, -0.42);
      bodyGroup.add(bPillar);

      const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.73, 0.15), paintMat);
      cPillar.name = 'cPillar';
      cPillar.position.set(px, 1.065, -1.17);
      cPillar.rotation.x = 0.756;
      bodyGroup.add(cPillar);
    });

    // 4. Compact Interior & Hinged Openable Hatchback Doors
    [-0.27, 0.27].forEach(sx => {
      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.11), trimDarkMat);
      seatBack.position.set(sx, 0.94, -0.22);
      seatBack.rotation.x = -0.16;
      bodyGroup.add(seatBack);
    });
    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.024, 6, 12), trimDarkMat);
    steeringWheel.position.set(0.27, 0.95, 0.30);
    steeringWheel.rotation.x = -0.45;
    bodyGroup.add(steeringWheel);

    this.buildHingedCarDoors(bodyGroup, paintMat, trimDarkMat, glassTintMat, {
      doorFrontZ,
      doorRearZ,
      outerX: 0.78,
      sillTopY: 0.33,
      beltY: 0.80,
      roofY: 1.32,
      roofHalfWidth: 0.63,
      aPillarSlopeDX: 0.28,
      moldingMat: trimDarkMat,
      moldingYOffset: 0.16,
      moldingHeight: 0.05,
      roundMirror: true,
      mirrorMat: roofMat
    });

    // 5. Friendly Hatchback Front Face: Honeycomb Lower Grille, Round/Oval Headlights & Fog Lamps
    const lowerGrille = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.18, 0.08), trimDarkMat);
    lowerGrille.name = 'frontBumper';
    lowerGrille.position.set(0, 0.38, 1.63);
    bodyGroup.add(lowerGrille);

    const upperSlot = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.08), trimDarkMat);
    upperSlot.position.set(0, 0.56, 1.61);
    bodyGroup.add(upperSlot);

    [-0.55, 0.55].forEach((lx, idx) => {
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.08, 14), this.palette.metalChrome);
      bezel.name = `headlightBezel_${idx}`;
      bezel.rotation.x = Math.PI / 2;
      bezel.position.set(lx, 0.56, 1.61);
      bodyGroup.add(bezel);

      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.10, 14), headlightMat.clone());
      lamp.name = `headlight_${idx}`;
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, 0.56, 1.62);
      bodyGroup.add(lamp);

      const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 10), amberMat.clone());
      fog.name = `headlightBlinker_${idx}`;
      fog.rotation.x = Math.PI / 2;
      fog.position.set(lx + (lx > 0 ? 0.05 : -0.05), 0.37, 1.63);
      bodyGroup.add(fog);
    });

    this.buildEngineBayAndHood(bodyGroup, paintMat, trimDarkMat, {
      cowlZ: 0.82,
      cowlY: 0.80,
      noseZ: 1.54,
      noseY: 0.62,
      bayFloorY: 0.45,
      bayWidth: 1.04,
      hoodWidth: 1.08,
      fenderX: 0.66,
      fenderW: 0.24
    });

    // Recessed Hatchback Boot Floor & Quarter Walls
    const bootFloor = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.05, 0.48), trimDarkMat);
    bootFloor.position.set(0, 0.48, -1.28);
    bodyGroup.add(bootFloor);

    const bootBag = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.28), this.palette.woodTrim);
    bootBag.position.set(0.08, 0.58, -1.26);
    bodyGroup.add(bootBag);

    [-0.65, 0.65].forEach(qx => {
      const qWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.48), paintMat);
      qWall.position.set(qx, 0.64, -1.28);
      qWall.castShadow = true;
      bodyGroup.add(qWall);
    });

    // 6. Rear Hatchback Door (Hinged at rear roofline, swings upward with glass, wiper, spoiler & plate)
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.10), trimDarkMat);
    rearBumper.name = 'rearBumper';
    rearBumper.position.set(0, 0.30, -1.58);
    bodyGroup.add(rearBumper);
    this.addVehicleSmokePool(bodyGroup, 0.82, 1.18);

    const plateMap = { mint: 'CT-108M', yellow: 'PK-332Y', coral: 'EC-645B' };
    const plateMat = this.addVehiclePlates(bodyGroup, plateMap[variant], [0, 0.30, 1.68], null);

    const hatchPivot = new THREE.Group();
    hatchPivot.name = 'trunkPivot';
    hatchPivot.position.set(0, 1.35, -0.94);

    const hatchGlass = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.68, 0.04), glassTintMat);
    hatchGlass.name = 'rearGlass';
    hatchGlass.position.set(0, -0.26, -0.28);
    hatchGlass.rotation.x = 0.72;
    hatchPivot.add(hatchGlass);

    hatchPivot.add(this.createCornerShards('rearShards', [
      { pos: [-0.44, -0.44, -0.46], rot: [-0.6, 0, -0.3] },
      { pos: [0.44, -0.44, -0.46], rot: [-0.6, 0, 0.3] },
      { pos: [-0.44, -0.10, -0.14], rot: [2.2, 0, 0.3] },
      { pos: [0.44, -0.10, -0.14], rot: [2.2, 0, -0.3] }
    ]));

    const hatchLower = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.34, 0.07), paintMat);
    hatchLower.position.set(0, -0.68, -0.56);
    hatchLower.castShadow = true;
    hatchPivot.add(hatchLower);

    const hatchSpoiler = new THREE.Mesh(
      new THREE.BoxGeometry(1.26, 0.06, 0.22),
      variant === 'yellow' ? trimDarkMat : roofMat
    );
    hatchSpoiler.position.set(0, 0.01, -0.08);
    hatchSpoiler.rotation.x = 0.12;
    hatchPivot.add(hatchSpoiler);

    const rearWiper = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.03), trimDarkMat);
    rearWiper.position.set(0.08, -0.50, -0.52);
    rearWiper.rotation.z = 0.18;
    hatchPivot.add(rearWiper);

    const hatchPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.03), plateMat);
    hatchPlate.position.set(0, -0.76, -0.61);
    hatchPivot.add(hatchPlate);

    bodyGroup.add(hatchPivot);

    [-0.64, 0.64].forEach((lx, idx) => {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.30, 0.09), brakeMat.clone());
      tl.name = `taillight_${idx}`;
      tl.position.set(lx, 0.66, -1.57);
      bodyGroup.add(tl);
    });

    const singlePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.20, 10), this.palette.metalChrome);
    singlePipe.rotation.x = Math.PI / 2;
    singlePipe.position.set(-0.42, 0.22, -1.60);
    bodyGroup.add(singlePipe);

    const roofAntenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.26, 6), trimDarkMat);
    roofAntenna.position.set(0, 1.48, -0.82);
    roofAntenna.rotation.x = -0.38;
    bodyGroup.add(roofAntenna);

    // 7. Soft Underbody Contact Shadow
    this.addVehicleUnderShadow(root, 1.85, 3.5);

    // 8. 4 Compact 4-Spoke Alloy Wheels
    this.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
      trackHalfWidth: 0.82,
      halfWheelBase: 0.98,
      tireRadius: 0.30,
      tireWidth: 0.21,
      spokeCount: 4,
      coilColor: 0x38BDF8
    });

    return root;
  }

  /**
   * Sculpted Realistic 800cc Street-Scrambler / Dual-Sport Motorcycle:
   * - True-to-life 1:1 proportions with detective character (length 2.12m, wheelbase 1.44m, seat 0.79m, tire radius 0.31m)
   * - Curved Bezier-extruded teardrop fuel tank, contoured ribbed leather saddle & sculpted mudguards
   * - 3D TubeGeometry steel trellis frame, curved handlebars, swept twin exhaust headers & helical mono-shock coil
   * - Working 25° raked inverted telescopic front fork slider + pivoting rear aluminum swingarm
   * - Retractable left-side kickstand & rounded Torus/multi-spoke wheels with cross-drilled brake discs
   */
  private createMotorcycle(variant: 'crimson' | 'slate' = 'crimson'): THREE.Group {
    const root = new THREE.Group();
    const paintHex = variant === 'crimson' ? 0xB91C1C : 0x334155;
    const accentHex = variant === 'crimson' ? 0xF59E0B : 0x38BDF8;

    const paintMat = new THREE.MeshStandardMaterial({
      color: paintHex,
      roughness: 0.16,
      metalness: 0.50,
      envMapIntensity: 1.35
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x283548, roughness: 0.34, metalness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.50, metalness: 0.35 });
    const goldForkMat = new THREE.MeshStandardMaterial({ color: 0xD97706, roughness: 0.22, metalness: 0.85 });
    const exhaustMat = new THREE.MeshStandardMaterial({ color: 0xCBD5E1, roughness: 0.22, metalness: 0.88 });
    const bronzeCaseMat = new THREE.MeshStandardMaterial({ color: 0x8C6647, roughness: 0.34, metalness: 0.72 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x4A2E20, roughness: 0.72, metalness: 0.05 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.78, metalness: 0.06 });
    const coilMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.32, metalness: 0.65 });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xFEF9C3,
      emissive: 0xFEF08A,
      emissiveIntensity: 1.5,
      roughness: 0.1
    });
    const brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0xEF4444,
      emissive: 0xDC2626,
      emissiveIntensity: 0.4,
      roughness: 0.2
    });
    const blinkerMat = new THREE.MeshStandardMaterial({
      color: 0xF59E0B,
      emissive: 0xD97706,
      emissiveIntensity: 0.3,
      roughness: 0.25
    });

    const wheelRadius = 0.31;
    const halfWB = 0.72; // 1.44m wheelbase

    // Main sprung chassis group (rotates for pitch, counter-lean roll, and parked kickstand tilt)
    const bodyGroup = new THREE.Group();
    bodyGroup.name = 'carBody';
    root.add(bodyGroup);

    // --- 1. Curved Steel Trellis Perimeter Frame (TubeGeometry along 3D CatmullRomCurve3) ---
    [-0.11, 0.11].forEach((sx) => {
      const topTubeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.4, 0.82, 0.44),
        new THREE.Vector3(sx, 0.78, 0.16),
        new THREE.Vector3(sx * 1.1, 0.64, -0.14),
        new THREE.Vector3(sx * 0.9, 0.73, -0.58)
      ]);
      const topTube = new THREE.Mesh(new THREE.TubeGeometry(topTubeCurve, 18, 0.022, 8, false), frameMat);
      topTube.castShadow = true;
      bodyGroup.add(topTube);

      const lowerTubeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.4, 0.74, 0.42),
        new THREE.Vector3(sx * 1.05, 0.50, 0.26),
        new THREE.Vector3(sx, 0.33, 0.02),
        new THREE.Vector3(sx * 1.05, 0.42, -0.16),
        new THREE.Vector3(sx * 0.95, 0.68, -0.45)
      ]);
      const lowerTube = new THREE.Mesh(new THREE.TubeGeometry(lowerTubeCurve, 20, 0.02, 8, false), frameMat);
      lowerTube.castShadow = true;
      bodyGroup.add(lowerTube);
    });

    // Steering head neck tube (raked at 25°)
    const neckTube = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.24, 14), frameMat);
    neckTube.position.set(0, 0.81, 0.44);
    neckTube.rotation.x = -0.44;
    neckTube.castShadow = true;
    bodyGroup.add(neckTube);

    // --- 2. Sculpted Teardrop Fuel Tank (Bezier Shape + Smooth Extrude + Knee Recesses) ---
    const tankShape = new THREE.Shape();
    tankShape.moveTo(-0.08, 0.68);
    tankShape.bezierCurveTo(-0.04, 0.88, 0.12, 0.98, 0.30, 0.96);
    tankShape.bezierCurveTo(0.42, 0.95, 0.46, 0.84, 0.40, 0.72);
    tankShape.bezierCurveTo(0.28, 0.67, 0.08, 0.66, -0.08, 0.68);

    const tankGeo = new THREE.ExtrudeGeometry(tankShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.075,
      bevelSize: 0.065,
      bevelSegments: 5,
      curveSegments: 16
    });
    tankGeo.center();
    // Orient extruded profile so shape-X maps along +Z (forward) and depth along X
    const tankMesh = new THREE.Mesh(tankGeo, paintMat);
    tankMesh.rotation.y = -Math.PI / 2;
    tankMesh.position.set(0, 0.84, 0.16);
    tankMesh.castShadow = true;
    tankMesh.receiveShadow = true;
    bodyGroup.add(tankMesh);

    // Machined aluminum fuel filler cap & racing stripe trim
    const fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.022, 14), this.palette.metalChrome);
    fuelCap.position.set(0, 0.995, 0.20);
    fuelCap.rotation.x = 0.12;
    bodyGroup.add(fuelCap);

    // --- 3. Contoured Ribbed Leather Saddle (Curved Extrude Profile) ---
    const seatShape = new THREE.Shape();
    seatShape.moveTo(-0.62, 0.81);
    seatShape.quadraticCurveTo(-0.42, 0.80, -0.26, 0.75);
    seatShape.quadraticCurveTo(-0.08, 0.71, 0.02, 0.76);
    seatShape.lineTo(-0.02, 0.67);
    seatShape.quadraticCurveTo(-0.32, 0.66, -0.60, 0.72);
    seatShape.closePath();

    const seatGeo = new THREE.ExtrudeGeometry(seatShape, {
      depth: 0.19,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.04,
      bevelSegments: 4,
      curveSegments: 12
    });
    seatGeo.center();
    const seatMesh = new THREE.Mesh(seatGeo, leatherMat);
    seatMesh.rotation.y = -Math.PI / 2;
    seatMesh.position.set(0, 0.75, -0.28);
    seatMesh.castShadow = true;
    bodyGroup.add(seatMesh);

    // Tail cowl & LED Brake Light strip
    const tailCowl = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.10, 0.22, 12, 1, false, 0, Math.PI), paintMat);
    tailCowl.rotation.z = Math.PI / 2;
    tailCowl.rotation.y = Math.PI / 2;
    tailCowl.position.set(0, 0.75, -0.66);
    bodyGroup.add(tailCowl);

    const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.036, 0.045), brakeLightMat);
    tailLight.name = 'taillight_0';
    tailLight.position.set(0, 0.75, -0.77);
    bodyGroup.add(tailLight);

    // Rear license plate bracket / tail tidy
    const tailBracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.02), trimMat);
    tailBracket.position.set(0, 0.64, -0.82);
    tailBracket.rotation.x = 0.45;
    bodyGroup.add(tailBracket);

    // --- 4. Twin-Cylinder Finned Engine, Crankcase, Radiator & Swept Curved Exhausts ---
    const crankcase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.26, 14), bronzeCaseMat);
    crankcase.rotation.z = Math.PI / 2;
    crankcase.position.set(0, 0.42, 0.02);
    crankcase.castShadow = true;
    bodyGroup.add(crankcase);

    const clutchCover = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.29, 14), frameMat);
    clutchCover.rotation.z = Math.PI / 2;
    clutchCover.position.set(0, 0.41, -0.04);
    bodyGroup.add(clutchCover);

    // Angled twin cylinder block with stacked cooling fins
    for (let fin = 0; fin < 6; fin++) {
      const finMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.014, 0.19), exhaustMat);
      finMesh.position.set(0, 0.52 + fin * 0.026, 0.08 + fin * 0.012);
      finMesh.rotation.x = 0.24;
      finMesh.castShadow = true;
      bodyGroup.add(finMesh);
    }

    // Front aluminum radiator core behind front wheel
    const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.05), frameMat);
    radiator.position.set(0, 0.56, 0.34);
    radiator.rotation.x = -0.22;
    radiator.castShadow = true;
    bodyGroup.add(radiator);

    // Rider & Passenger Rearsets / Footpegs
    [-0.19, 0.19].forEach((px) => {
      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.10, 8), this.palette.metalChrome);
      peg.rotation.z = Math.PI / 2;
      peg.position.set(px, 0.34, -0.08);
      bodyGroup.add(peg);
    });

    // Swept Curved Stainless Exhaust Header Pipes + Angled Titanium Megaphone Muffler
    [-0.085, 0.085].forEach((ex, idx) => {
      const headerCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ex, 0.62, 0.20),
        new THREE.Vector3(ex * 1.45, 0.50, 0.31),
        new THREE.Vector3(ex * 1.35, 0.26, 0.18),
        new THREE.Vector3(ex * 1.25, 0.22, -0.14),
        new THREE.Vector3(-0.15, 0.25, -0.34)
      ]);
      const headerPipe = new THREE.Mesh(new THREE.TubeGeometry(headerCurve, 22, 0.022, 10, false), exhaustMat);
      headerPipe.castShadow = true;
      bodyGroup.add(headerPipe);

      if (idx === 0) {
        // Upswept conical megaphone muffler on left/right side (-X right side)
        const mufflerCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.15, 0.25, -0.34),
          new THREE.Vector3(-0.18, 0.34, -0.58),
          new THREE.Vector3(-0.20, 0.44, -0.80)
        ]);
        const midPipe = new THREE.Mesh(new THREE.TubeGeometry(mufflerCurve, 12, 0.028, 10, false), exhaustMat);
        bodyGroup.add(midPipe);

        const canPoints = [
          new THREE.Vector2(0.032, 0),
          new THREE.Vector2(0.056, 0.14),
          new THREE.Vector2(0.062, 0.36),
          new THREE.Vector2(0.044, 0.40)
        ];
        const mufflerCan = new THREE.Mesh(new THREE.LatheGeometry(canPoints, 14), exhaustMat);
        mufflerCan.position.set(-0.17, 0.30, -0.48);
        mufflerCan.rotation.x = -1.16;
        mufflerCan.rotation.z = 0.08;
        mufflerCan.castShadow = true;
        bodyGroup.add(mufflerCan);
      }
    });

    // --- 5. Articulated Rear Swingarm + Helical 3D Mono-Shock Coil + Rear Wheel ---
    const swingarmPivot = new THREE.Group();
    swingarmPivot.name = 'swingarmPivot';
    swingarmPivot.position.set(0, 0.40, -0.14); // Pivot behind engine gearbox
    bodyGroup.add(swingarmPivot);

    // Tapered twin-spar aluminum swingarm arms reaching back to rear axle (z = -0.58, y = -0.09)
    [-0.125, 0.125].forEach((ax) => {
      const armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ax * 0.75, 0.0, 0.0),
        new THREE.Vector3(ax, -0.04, -0.28),
        new THREE.Vector3(ax, -0.09, -0.58)
      ]);
      const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 10, 0.026, 8, false), exhaustMat);
      arm.castShadow = true;
      swingarmPivot.add(arm);
    });

    // Cross brace & curved rear tire hugger mudguard
    const swingBrace = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.08), exhaustMat);
    swingBrace.position.set(0, -0.02, -0.16);
    swingarmPivot.add(swingBrace);

    const hugger = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 0.18, 14, 1, true, Math.PI * 0.65, Math.PI * 0.48),
      trimMat
    );
    hugger.rotation.z = Math.PI / 2;
    hugger.position.set(0, -0.09, -0.58);
    swingarmPivot.add(hugger);

    // Helical 3D Mono-Shock Coil Spring between frame shock mount and swingarm linkage
    const shockGroup = new THREE.Group();
    shockGroup.name = 'shockSpring';
    shockGroup.position.set(0, 0.62, -0.22);
    shockGroup.rotation.x = 0.58;
    const shockShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 8), this.palette.metalChrome);
    shockShaft.position.y = -0.14;
    shockGroup.add(shockShaft);

    const helixPts: THREE.Vector3[] = [];
    const turns = 6;
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const a = t * turns * Math.PI * 2;
      helixPts.push(new THREE.Vector3(Math.cos(a) * 0.036, -0.04 - t * 0.20, Math.sin(a) * 0.036));
    }
    const helixGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 48, 0.0085, 6, false);
    const helixCoil = new THREE.Mesh(helixGeo, coilMat);
    shockGroup.add(helixCoil);
    bodyGroup.add(shockGroup);

    // Rear Wheel Hub mounted on swingarm axle (local 0, -0.09, -0.58 -> world 0, 0.31, -0.72)
    const rearHubGroup = new THREE.Group();
    rearHubGroup.name = 'wheelHubRL';
    rearHubGroup.position.set(0, -0.09, -0.58);
    swingarmPivot.add(rearHubGroup);

    const rearWheel = this.createMotorcycleWheelMesh(wheelRadius, 0.082, 0.16, frameMat, exhaustMat, coilMat, rubberMat);
    rearWheel.name = 'wheelRL';
    rearHubGroup.add(rearWheel);

    // Rear brake disc + sprocket
    const rearDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.016, 18), this.palette.metalChrome);
    rearDisc.rotation.z = Math.PI / 2;
    rearDisc.position.x = -0.09;
    rearHubGroup.add(rearDisc);

    const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.018, 16), frameMat);
    sprocket.rotation.z = Math.PI / 2;
    sprocket.position.x = 0.09;
    rearHubGroup.add(sprocket);

    // --- 6. Raked 25° Steering Head, Inverted Telescopic Forks, Curved Handlebars & Headlight ---
    const forkRakeGroup = new THREE.Group();
    forkRakeGroup.position.set(0, 0.86, 0.46);
    forkRakeGroup.rotation.x = -0.44; // 25° rake back
    bodyGroup.add(forkRakeGroup);

    const steerPivot = new THREE.Group();
    steerPivot.name = 'steerFL';
    forkRakeGroup.add(steerPivot);

    // Sculpted upper & lower CNC triple-clamp yokes
    [0.02, -0.16].forEach((ty) => {
      const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.028, 12), frameMat);
      clamp.scale.set(1.0, 1.0, 0.65);
      clamp.position.y = ty;
      steerPivot.add(clamp);
    });

    // Upper Gold-Anodized Inverted Fork Outer Tubes (fixed to triple clamps)
    [-0.095, 0.095].forEach((fx) => {
      const outerTube = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.38, 12), goldForkMat);
      outerTube.position.set(fx, -0.18, 0);
      outerTube.castShadow = true;
      steerPivot.add(outerTube);
    });

    // Curved Swept-Back Scrambler Handlebars + Grips + Bar-End Mirrors + Digital TFT Dash
    const barCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.37, 0.14, -0.16),
      new THREE.Vector3(-0.23, 0.14, -0.07),
      new THREE.Vector3(-0.08, 0.08, 0.01),
      new THREE.Vector3(0.08, 0.08, 0.01),
      new THREE.Vector3(0.23, 0.14, -0.07),
      new THREE.Vector3(0.37, 0.14, -0.16)
    ]);
    const barMesh = new THREE.Mesh(new THREE.TubeGeometry(barCurve, 22, 0.014, 8, false), frameMat);
    barMesh.castShadow = true;
    steerPivot.add(barMesh);

    [-1, 1].forEach((side) => {
      // Rubber handgrip
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 10), rubberMat);
      grip.rotation.z = Math.PI / 2;
      grip.rotation.y = side * -0.26;
      grip.position.set(side * 0.34, 0.14, -0.15);
      steerPivot.add(grip);

      // Exact rider hand-grip attachment target inside steerPivot
      const gripAnchor = new THREE.Object3D();
      gripAnchor.name = side < 0 ? 'handleGripNegX' : 'handleGripPosX';
      gripAnchor.position.set(side * 0.34, 0.14, -0.15);
      steerPivot.add(gripAnchor);

      // Curved bar-end mirror stalk + round mirror head
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.11, 6), frameMat);
      stalk.position.set(side * 0.37, 0.19, -0.15);
      stalk.rotation.z = side * -0.35;
      steerPivot.add(stalk);

      const mirror = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.016, 14), frameMat);
      mirror.rotation.x = Math.PI / 2;
      mirror.position.set(side * 0.39, 0.24, -0.15);
      steerPivot.add(mirror);
    });

    // Compact Digital TFT Speedometer Pod
    const dash = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.075, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x0284C7, emissive: 0x0369A1, emissiveIntensity: 0.75 })
    );
    dash.position.set(0, 0.11, 0.06);
    dash.rotation.x = -0.35;
    steerPivot.add(dash);

    // Sculpted Round LED Projector Headlight Shell & Amber Turn Signals
    const hlBucket = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 14), frameMat);
    hlBucket.scale.set(1.0, 1.0, 0.85);
    hlBucket.position.set(0, -0.05, 0.10);
    hlBucket.castShadow = true;
    steerPivot.add(hlBucket);

    const hlBezel = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.012, 10, 20), this.palette.metalChrome);
    hlBezel.name = 'headlightBezel_0';
    hlBezel.position.set(0, -0.05, 0.18);
    steerPivot.add(hlBezel);

    const hlLens = new THREE.Mesh(new THREE.CircleGeometry(0.088, 18), headlightMat);
    hlLens.name = 'headlight_0';
    hlLens.position.set(0, -0.05, 0.182);
    steerPivot.add(hlLens);

    [-0.14, 0.14].forEach((bx, idx) => {
      const sig = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), blinkerMat.clone());
      sig.name = `headlightBlinker_${idx}`;
      sig.position.set(bx, -0.08, 0.12);
      steerPivot.add(sig);
    });

    // Telescoping Lower Fork Slider (moves up/down along the 25° fork axis on bumps & braking!)
    const forkSlider = new THREE.Group();
    forkSlider.name = 'forkSlider';
    forkSlider.position.set(0, -0.608, 0); // Axle center at bottom of fork
    steerPivot.add(forkSlider);

    [-0.095, 0.095].forEach((fx) => {
      const innerStanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.34, 12), this.palette.metalChrome);
      innerStanchion.position.set(fx, 0.17, 0);
      innerStanchion.castShadow = true;
      forkSlider.add(innerStanchion);

      // Radial front brake caliper
      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.085, 0.055), coilMat);
      caliper.position.set(fx * 0.85, 0.09, -0.11);
      forkSlider.add(caliper);
    });

    // Sculpted Curved Front Mudguard (wraps snugly over upper front tire arc between fork sliders)
    const frontFender = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.145, 16, 1, true, Math.PI * 0.16, Math.PI * 0.52),
      paintMat
    );
    frontFender.rotation.z = Math.PI / 2;
    frontFender.castShadow = true;
    forkSlider.add(frontFender);

    const frontHubGroup = new THREE.Group();
    frontHubGroup.name = 'wheelHubFL';
    forkSlider.add(frontHubGroup);

    const frontWheel = this.createMotorcycleWheelMesh(wheelRadius, 0.068, 0.13, frameMat, exhaustMat, coilMat, rubberMat);
    frontWheel.name = 'wheelFL';
    frontHubGroup.add(frontWheel);

    // Front wave brake disc rotor
    const frontDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.015, 20), this.palette.metalChrome);
    frontDisc.rotation.z = Math.PI / 2;
    frontDisc.position.x = -0.078;
    frontHubGroup.add(frontDisc);

    // --- 7. Retractable Left-Side Kickstand (+X is rider's left) ---
    const kickstandPivot = new THREE.Group();
    kickstandPivot.name = 'kickstandPivot';
    kickstandPivot.position.set(0.14, 0.28, -0.08);
    // Default parked angle: deployed down and out to the left so footpad meets pavement
    kickstandPivot.rotation.set(0.32, 0, 0.38);
    const standLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.01, 0.31, 8), frameMat);
    standLeg.position.set(0, -0.15, 0);
    kickstandPivot.add(standLeg);
    const standPad = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.018, 0.06), frameMat);
    standPad.position.set(0, -0.30, 0);
    kickstandPivot.add(standPad);
    bodyGroup.add(kickstandPivot);

    // Soft Ground Contact Shadow
    this.addVehicleUnderShadow(root, 0.72, 2.05);

    // Ensure halfWB reference matches tire placement
    void halfWB;
    return root;
  }

  /**
   * Builds a sculpted Torus-profile motorcycle tire + machined 10-spoke alloy wheel rim.
   */
  private createMotorcycleWheelMesh(
    outerRadius: number,
    tubeRadius: number,
    hubWidth: number,
    rimDarkMat: THREE.Material,
    spokeMat: THREE.Material,
    accentMat: THREE.Material,
    rubberMat: THREE.Material
  ): THREE.Group {
    const wheel = new THREE.Group();
    const torusMajor = outerRadius - tubeRadius;

    // Rounded Torus tire crown (true curved motorcycle tire profile, not a flat car cylinder!)
    const tire = new THREE.Mesh(new THREE.TorusGeometry(torusMajor, tubeRadius, 16, 32), rubberMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    wheel.add(tire);

    // Machined rim barrel
    const rimRadius = outerRadius - tubeRadius * 1.45;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(rimRadius, 0.022, 10, 28),
      rimDarkMat
    );
    rim.rotation.y = Math.PI / 2;
    wheel.add(rim);

    // Thin rim accent pinstripe
    const stripe = new THREE.Mesh(
      new THREE.TorusGeometry(rimRadius + 0.012, 0.006, 6, 28),
      accentMat
    );
    stripe.rotation.y = Math.PI / 2;
    wheel.add(stripe);

    // 10 Angled Split-Spoke Alloy Spokes + Central Axle Hub
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, hubWidth, 14), rimDarkMat);
    hub.rotation.z = Math.PI / 2;
    wheel.add(hub);

    const spokeLen = rimRadius - 0.04;
    for (let s = 0; s < 10; s++) {
      const a = (s / 10) * Math.PI * 2;
      const tilt = s % 2 === 0 ? 0.14 : -0.14;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.022, spokeLen, 0.018), spokeMat);
      spoke.position.set(
        0,
        Math.cos(a + tilt) * (0.04 + spokeLen * 0.5),
        Math.sin(a + tilt) * (0.04 + spokeLen * 0.5)
      );
      spoke.rotation.x = a + tilt;
      wheel.add(spoke);
    }

    return wheel;
  }

  /**
   * Sculpted Hyper-Sportbike inspired by the Kawasaki Ninja H2 / H2R:
   * - True-to-life 1:1 proportions (length ~2.09m, wheelbase 1.45m, seat 0.82m, tire radius 0.31m)
   * - Mirror-Coat Spark Black metallic clearcoat paint, 2x2 twill carbon-fiber aero fairings & dual dihedral H2R winglets
   * - Signature Kawasaki Lime Green triangulated tubular steel trellis frame & rim pinstripes
   * - Visible Inline-4 engine, asymmetric left-side Ram-Air intake scoop, centrifugal supercharger scroll & 4-into-1 heat-blued titanium exhaust
   * - Single-sided aluminum swingarm with exposed 5-twin-spoke star rear wheel, gold Ohlins-style mono-shock & dual radial front Brembo discs
   * - Working 25° raked USD telescopic fork slider (forkSlider), swingarmPivot, clip-on grip anchors & retractable kickstand
   */
  private createSportbikeH2(): THREE.Group {
    const root = new THREE.Group();

    const carbonTex = Textures.createCarbonFiberTexture(6, 6);
    const dashTex = Textures.createSportbikeDashTexture();

    const mirrorBlackMat = new THREE.MeshStandardMaterial({
      color: 0x0D1117,
      roughness: 0.11,
      metalness: 0.84,
      envMapIntensity: 1.45
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: carbonTex ? 0xFFFFFF : 0x111827,
      map: carbonTex,
      roughness: 0.24,
      metalness: 0.28,
      envMapIntensity: 1.25
    });
    const kawasakiGreenMat = new THREE.MeshStandardMaterial({
      color: 0x44D62C,
      roughness: 0.26,
      metalness: 0.45
    });
    const darkAlloyMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.32, metalness: 0.82 });
    const gunmetalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.28, metalness: 0.85 });
    const titaniumMat = new THREE.MeshStandardMaterial({ color: 0xCBD5E1, roughness: 0.20, metalness: 0.90 });
    const heatBlueMat = new THREE.MeshStandardMaterial({ color: 0x6366F1, roughness: 0.16, metalness: 0.92 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xEAB308, roughness: 0.20, metalness: 0.88 });
    const forkOuterMat = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.18, metalness: 0.88 });
    const bronzeCaseMat = new THREE.MeshStandardMaterial({ color: 0x7C6148, roughness: 0.30, metalness: 0.78 });
    const bremboRedMat = new THREE.MeshStandardMaterial({ color: 0xDC2626, roughness: 0.24, metalness: 0.65 });
    const alcantaraMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.86, metalness: 0.04 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x141A24, roughness: 0.78, metalness: 0.06 });
    const smokedScreenMat = new THREE.MeshStandardMaterial({
      color: 0x0F172A,
      roughness: 0.08,
      metalness: 0.22,
      envMapIntensity: 1.4,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide
    });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xF8FAFC,
      emissive: 0xE0F2FE,
      emissiveIntensity: 2.5,
      roughness: 0.05
    });
    const drlMat = new THREE.MeshStandardMaterial({
      color: 0xF0F9FF,
      emissive: 0xBAE6FD,
      emissiveIntensity: 2.1,
      roughness: 0.08
    });
    const brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0xEF4444,
      emissive: 0xDC2626,
      emissiveIntensity: 0.65,
      roughness: 0.20
    });
    const blinkerMat = new THREE.MeshStandardMaterial({
      color: 0xF59E0B,
      emissive: 0xD97706,
      emissiveIntensity: 0.35,
      roughness: 0.25
    });

    const wheelRadius = 0.31;

    // Main sprung chassis group (rotates for pitch, counter-lean roll, and parked kickstand tilt)
    const bodyGroup = new THREE.Group();
    bodyGroup.name = 'carBody';
    root.add(bodyGroup);

    // Helper to connect two 3D points with a tubular steel truss member
    const addTrellisStrut = (
      parent: THREE.Object3D,
      p1: [number, number, number],
      p2: [number, number, number],
      radius: number,
      mat: THREE.Material
    ) => {
      const a = new THREE.Vector3(...p1);
      const b = new THREE.Vector3(...p2);
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      if (len < 1e-4) return;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 8), mat);
      cyl.position.addVectors(a, b).multiplyScalar(0.5);
      cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      cyl.castShadow = true;
      parent.add(cyl);
    };

    // Hollow floating wave brake rotor (exposes 5-twin-spoke alloy wheel cleanly)
    const createFloatingRotor = (outerR: number, innerR: number, thick: number): THREE.Group => {
      const rotorGrp = new THREE.Group();
      const faceShape = new THREE.Shape();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const r = outerR - 0.005 * (1 - Math.cos(a * 12));
        if (i === 0) faceShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else faceShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const hole = new THREE.Path();
      hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
      faceShape.holes.push(hole);
      const faceGeo = new THREE.ExtrudeGeometry(faceShape, { depth: thick, bevelEnabled: false, curveSegments: 24 });
      faceGeo.center();
      const faceMesh = new THREE.Mesh(faceGeo, this.palette.metalChrome);
      faceMesh.rotation.y = Math.PI / 2;
      rotorGrp.add(faceMesh);

      const hubR = 0.062;
      for (let b = 0; b < 6; b++) {
        const a = (b / 6) * Math.PI * 2;
        const armLen = innerR - hubR + 0.01;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(thick * 0.9, armLen, 0.015), darkAlloyMat);
        arm.position.set(
          0,
          Math.cos(a) * (hubR + armLen * 0.5),
          Math.sin(a) * (hubR + armLen * 0.5)
        );
        arm.rotation.x = a;
        rotorGrp.add(arm);

        const bobbin = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, thick * 1.35, 8), goldMat);
        bobbin.rotation.z = Math.PI / 2;
        bobbin.position.set(0, Math.cos(a) * innerR, Math.sin(a) * innerR);
        rotorGrp.add(bobbin);
      }
      return rotorGrp;
    };

    // --- 1. Signature Kawasaki Lime-Green Triangulated Steel Trellis Frame ---
    [-1, 1].forEach((side) => {
      const sx = side * 0.132;
      // Top main rail from steering head to swingarm hanger
      addTrellisStrut(bodyGroup, [side * 0.055, 0.87, 0.44], [sx, 0.77, 0.18], 0.017, kawasakiGreenMat);
      addTrellisStrut(bodyGroup, [sx, 0.77, 0.18], [sx * 1.04, 0.63, -0.05], 0.017, kawasakiGreenMat);
      addTrellisStrut(bodyGroup, [sx * 1.04, 0.63, -0.05], [sx, 0.48, -0.15], 0.017, kawasakiGreenMat);
      // Lower truss rail
      addTrellisStrut(bodyGroup, [side * 0.055, 0.74, 0.41], [sx * 1.05, 0.64, 0.24], 0.016, kawasakiGreenMat);
      addTrellisStrut(bodyGroup, [sx * 1.05, 0.64, 0.24], [sx * 1.05, 0.51, 0.06], 0.016, kawasakiGreenMat);
      addTrellisStrut(bodyGroup, [sx * 1.05, 0.51, 0.06], [sx, 0.42, -0.14], 0.016, kawasakiGreenMat);
      // Triangulated diagonal web struts (iconic H2 green lattice)
      addTrellisStrut(bodyGroup, [sx, 0.77, 0.18], [sx * 1.05, 0.64, 0.24], 0.012, kawasakiGreenMat);
      addTrellisStrut(bodyGroup, [sx, 0.77, 0.18], [sx * 1.05, 0.51, 0.06], 0.012, kawasakiGreenMat);
      addTrellisStrut(bodyGroup, [sx * 1.04, 0.63, -0.05], [sx * 1.05, 0.51, 0.06], 0.012, kawasakiGreenMat);
      addTrellisStrut(bodyGroup, [sx * 1.04, 0.63, -0.05], [sx, 0.42, -0.14], 0.012, kawasakiGreenMat);
      // Rear trellis tail subframe tucked cleanly under tail cowl
      addTrellisStrut(bodyGroup, [sx, 0.63, -0.05], [side * 0.095, 0.83, -0.62], 0.012, kawasakiGreenMat);
      addTrellisStrut(bodyGroup, [sx, 0.48, -0.15], [side * 0.095, 0.74, -0.46], 0.012, kawasakiGreenMat);
      addTrellisStrut(bodyGroup, [side * 0.095, 0.74, -0.46], [side * 0.095, 0.83, -0.62], 0.010, kawasakiGreenMat);

      // Machined swingarm pivot hanger bracket
      const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.22, 0.11), gunmetalMat);
      hanger.position.set(sx, 0.44, -0.145);
      hanger.castShadow = true;
      bodyGroup.add(hanger);
    });

    // Steering head neck tube (25° rake)
    const neckTube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.25, 14), darkAlloyMat);
    neckTube.position.set(0, 0.81, 0.44);
    neckTube.rotation.x = -0.44;
    neckTube.castShadow = true;
    bodyGroup.add(neckTube);

    // --- 2. Sleek Athletic H2 Fuel Tank (Low, Sculpted Knee Recesses, Clear of Rider) ---
    const tankShape = new THREE.Shape();
    tankShape.moveTo(-0.22, -0.05);
    tankShape.lineTo(-0.14, 0.02);
    tankShape.bezierCurveTo(-0.02, 0.10, 0.10, 0.12, 0.20, 0.08);
    tankShape.bezierCurveTo(0.25, 0.05, 0.26, -0.04, 0.20, -0.09);
    tankShape.lineTo(-0.04, -0.10);
    tankShape.closePath();

    const tankGeo = new THREE.ExtrudeGeometry(tankShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.042,
      bevelSize: 0.026,
      bevelSegments: 4,
      curveSegments: 16
    });
    tankGeo.center();
    const tankMesh = new THREE.Mesh(tankGeo, mirrorBlackMat);
    tankMesh.rotation.y = -Math.PI / 2;
    tankMesh.position.set(0, 0.845, 0.155);
    tankMesh.castShadow = true;
    tankMesh.receiveShadow = true;
    bodyGroup.add(tankMesh);

    const tankPad = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.016, 0.22), carbonMat);
    tankPad.position.set(0, 0.895, 0.02);
    tankPad.rotation.x = -0.46;
    bodyGroup.add(tankPad);

    const fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.040, 0.014, 14), this.palette.metalChrome);
    fuelCap.position.set(0, 0.962, 0.20);
    fuelCap.rotation.x = 0.06;
    bodyGroup.add(fuelCap);

    [-1, 1].forEach((side) => {
      const tankStripe = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.014, 0.30), kawasakiGreenMat);
      tankStripe.position.set(side * 0.132, 0.86, 0.16);
      tankStripe.rotation.x = 0.24;
      tankStripe.rotation.y = side * 0.12;
      bodyGroup.add(tankStripe);
    });

    // --- 3. Sharp Wedge Shark-Nose Upper Fairing, Swept Double-Bubble Windscreen & Menacing H2 Headlights ---
    const noseShape = new THREE.Shape();
    noseShape.moveTo(-0.18, -0.06);
    noseShape.lineTo(-0.06, 0.08);
    noseShape.lineTo(0.18, 0.01);
    noseShape.lineTo(0.22, -0.05);
    noseShape.lineTo(0.06, -0.10);
    noseShape.lineTo(-0.15, -0.10);
    noseShape.closePath();

    const noseGeo = new THREE.ExtrudeGeometry(noseShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.022,
      bevelSegments: 3
    });
    noseGeo.center();
    const noseCowl = new THREE.Mesh(noseGeo, carbonMat);
    noseCowl.rotation.y = -Math.PI / 2;
    noseCowl.position.set(0, 0.85, 0.56);
    noseCowl.castShadow = true;
    bodyGroup.add(noseCowl);

    const noseBeak = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.22, 4), mirrorBlackMat);
    noseBeak.rotation.x = Math.PI / 2;
    noseBeak.rotation.z = Math.PI / 4;
    noseBeak.scale.set(1.25, 1.0, 0.72);
    noseBeak.position.set(0, 0.83, 0.71);
    noseBeak.castShadow = true;
    bodyGroup.add(noseBeak);

    const chinSpoiler = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.018, 0.18), carbonMat);
    chinSpoiler.position.set(0, 0.745, 0.68);
    chinSpoiler.rotation.x = 0.22;
    bodyGroup.add(chinSpoiler);

    const hlRecess = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 0.07, 16), forkOuterMat);
    hlRecess.rotation.x = Math.PI / 2;
    hlRecess.position.set(0, 0.82, 0.755);
    bodyGroup.add(hlRecess);

    const hlBezel = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.011, 10, 20), this.palette.metalChrome);
    hlBezel.name = 'headlightBezel_0';
    hlBezel.position.set(0, 0.82, 0.79);
    bodyGroup.add(hlBezel);

    const hlLens = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), headlightMat);
    hlLens.scale.set(1.0, 1.0, 0.45);
    hlLens.name = 'headlight_0';
    hlLens.position.set(0, 0.82, 0.792);
    bodyGroup.add(hlLens);

    const hlGlow = new THREE.Mesh(
      new THREE.CircleGeometry(0.072, 16),
      new THREE.MeshBasicMaterial({ color: 0xE0F2FE, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
    );
    hlGlow.position.set(0, 0.82, 0.812);
    bodyGroup.add(hlGlow);

    // Twin White LED "Fang" DRL Position Strips + Fairing-Mounted Aero Mirrors & Amber Blinkers
    [-1, 1].forEach((side, idx) => {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.11, 0.30), mirrorBlackMat);
      cheek.position.set(side * 0.115, 0.84, 0.59);
      cheek.rotation.y = side * -0.26;
      cheek.rotation.x = 0.22;
      cheek.castShadow = true;
      bodyGroup.add(cheek);

      const drlBlade = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.018, 0.17), drlMat);
      drlBlade.position.set(side * 0.105, 0.845, 0.70);
      drlBlade.rotation.y = side * -0.46;
      drlBlade.rotation.x = -0.24;
      bodyGroup.add(drlBlade);

      const browGreen = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.18), kawasakiGreenMat);
      browGreen.position.set(side * 0.14, 0.81, 0.62);
      browGreen.rotation.y = side * -0.24;
      browGreen.rotation.x = 0.22;
      bodyGroup.add(browGreen);

      // Fairing-mounted aero mirror winglet stalks (fixed on upper cowl, iconic H2 profile)
      const mirrorStalk = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.015, 0.048), carbonMat);
      mirrorStalk.position.set(side * 0.20, 0.975, 0.53);
      mirrorStalk.rotation.z = side * 0.24;
      mirrorStalk.rotation.y = side * -0.24;
      mirrorStalk.castShadow = true;
      bodyGroup.add(mirrorStalk);

      const mirrorHead = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.044, 0.032), mirrorBlackMat);
      mirrorHead.position.set(side * 0.28, 1.01, 0.495);
      mirrorHead.rotation.y = side * -0.26;
      mirrorHead.castShadow = true;
      bodyGroup.add(mirrorHead);

      const sig = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.014, 0.022), blinkerMat.clone());
      sig.name = `headlightBlinker_${idx}`;
      sig.position.set(side * 0.22, 0.962, 0.555);
      sig.rotation.y = side * -0.24;
      bodyGroup.add(sig);

      // H2R-Style Dual Carbon-Fiber Aerodynamic Dihedral Winglets (upper & mid fairing)
      const upperWing = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.010, 0.088), carbonMat);
      upperWing.position.set(side * 0.205, 0.84, 0.54);
      upperWing.rotation.z = side * 0.20;
      upperWing.rotation.x = 0.16;
      upperWing.rotation.y = side * -0.24;
      upperWing.castShadow = true;
      bodyGroup.add(upperWing);

      const wingTip = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.034, 0.085), kawasakiGreenMat);
      wingTip.position.set(side * 0.265, 0.858, 0.52);
      wingTip.rotation.y = side * -0.24;
      bodyGroup.add(wingTip);

      const lowerWing = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.010, 0.095), carbonMat);
      lowerWing.position.set(side * 0.195, 0.665, 0.47);
      lowerWing.rotation.z = side * 0.15;
      lowerWing.rotation.x = 0.14;
      lowerWing.rotation.y = side * -0.18;
      lowerWing.castShadow = true;
      bodyGroup.add(lowerWing);
    });

    // Smoked Double-Bubble Aero Windscreen (swept UP and BACK from nose toward rider)
    const screenShape = new THREE.Shape();
    screenShape.moveTo(0.15, -0.09);
    screenShape.quadraticCurveTo(0.02, 0.02, -0.14, 0.10);
    screenShape.lineTo(-0.155, 0.082);
    screenShape.quadraticCurveTo(0.0, 0.0, 0.135, -0.105);
    screenShape.closePath();

    const screenGeo = new THREE.ExtrudeGeometry(screenShape, {
      depth: 0.20,
      bevelEnabled: true,
      bevelThickness: 0.010,
      bevelSize: 0.008,
      bevelSegments: 2
    });
    screenGeo.center();
    const windscreen = new THREE.Mesh(screenGeo, smokedScreenMat);
    windscreen.rotation.y = -Math.PI / 2;
    windscreen.position.set(0, 0.995, 0.50);
    bodyGroup.add(windscreen);

    // Fairing-mounted H2 Hybrid Analog Tachometer + Digital Boost Instrument Pod
    const dashHousing = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.082, 0.032), darkAlloyMat);
    dashHousing.position.set(0, 0.95, 0.49);
    dashHousing.rotation.x = -0.52;
    bodyGroup.add(dashHousing);

    const dashScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.140, 0.068),
      new THREE.MeshStandardMaterial({
        color: dashTex ? 0xFFFFFF : 0x0EA5E9,
        map: dashTex,
        emissive: 0x0284C7,
        emissiveIntensity: 0.72,
        roughness: 0.15
      })
    );
    dashScreen.position.set(0, 0.952, 0.472);
    dashScreen.rotation.y = Math.PI;
    dashScreen.rotation.x = 0.52;
    bodyGroup.add(dashScreen);

    // --- 4. Tapered Aerodynamic Side Fairing Blades, Belly Pan & Tucked Ram-Air Supercharger Duct ---
    [-1, 1].forEach((side) => {
      const sideBladeShape = new THREE.Shape();
      sideBladeShape.moveTo(-0.18, -0.14);
      sideBladeShape.lineTo(0.12, -0.16);
      sideBladeShape.lineTo(0.22, 0.10);
      sideBladeShape.lineTo(0.02, 0.16);
      sideBladeShape.lineTo(-0.10, 0.02);
      sideBladeShape.closePath();

      const bladeGeo = new THREE.ExtrudeGeometry(sideBladeShape, {
        depth: 0.018,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 2
      });
      bladeGeo.center();
      const blade = new THREE.Mesh(bladeGeo, mirrorBlackMat);
      blade.rotation.y = -Math.PI / 2;
      blade.position.set(side * 0.148, 0.555, 0.34);
      blade.rotation.x = 0.08;
      blade.rotation.z = side * -0.08;
      blade.castShadow = true;
      bodyGroup.add(blade);

      const fairingAccent = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.014, 0.25), kawasakiGreenMat);
      fairingAccent.position.set(side * 0.162, 0.62, 0.38);
      fairingAccent.rotation.x = 0.36;
      bodyGroup.add(fairingAccent);
    });

    const bellyPan = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.095, 0.56), carbonMat);
    bellyPan.position.set(0, 0.235, 0.10);
    bellyPan.rotation.x = 0.08;
    bellyPan.castShadow = true;
    bodyGroup.add(bellyPan);

    // Tucked Left-Side (+X) Asymmetric Ram-Air Supercharger Intake Scoop & Plenum Duct
    const ramAirCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.135, 0.77, 0.56),
      new THREE.Vector3(0.145, 0.72, 0.40),
      new THREE.Vector3(0.138, 0.63, 0.20),
      new THREE.Vector3(0.095, 0.56, 0.01)
    ]);
    const ramAirDuct = new THREE.Mesh(new THREE.TubeGeometry(ramAirCurve, 18, 0.024, 12, false), titaniumMat);
    ramAirDuct.castShadow = true;
    bodyGroup.add(ramAirDuct);

    const scoopRim = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 10, 18), carbonMat);
    scoopRim.position.set(0.136, 0.77, 0.575);
    scoopRim.rotation.y = -0.18;
    bodyGroup.add(scoopRim);

    const scoopMesh = new THREE.Mesh(new THREE.CircleGeometry(0.028, 14), forkOuterMat);
    scoopMesh.position.set(0.136, 0.77, 0.573);
    scoopMesh.rotation.y = -0.18;
    bodyGroup.add(scoopMesh);

    // --- 5. Inline-4 Engine, Centrifugal Supercharger Scroll & 4-into-1 Heat-Blued Titanium Exhaust ---
    const crankcase = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.125, 0.28, 16), darkAlloyMat);
    crankcase.rotation.z = Math.PI / 2;
    crankcase.position.set(0, 0.40, 0.03);
    crankcase.castShadow = true;
    bodyGroup.add(crankcase);

    // Magnesium-bronze clutch & stator side covers
    const clutchCover = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.315, 16), bronzeCaseMat);
    clutchCover.rotation.z = Math.PI / 2;
    clutchCover.position.set(0, 0.39, -0.03);
    bodyGroup.add(clutchCover);

    // Forward-tilted Inline-4 Cylinder Block & Magnesium Valve Cover
    const cylBlock = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.19, 0.16), gunmetalMat);
    cylBlock.position.set(0, 0.54, 0.14);
    cylBlock.rotation.x = 0.36;
    cylBlock.castShadow = true;
    bodyGroup.add(cylBlock);

    const valveCover = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.17), bronzeCaseMat);
    valveCover.position.set(0, 0.635, 0.175);
    valveCover.rotation.x = 0.36;
    bodyGroup.add(valveCover);

    // Centrifugal Supercharger Volute Scroll & Red Planetary Gear Cover (behind cylinders)
    const voluteScroll = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.028, 12, 20), titaniumMat);
    voluteScroll.rotation.y = Math.PI / 2;
    voluteScroll.position.set(0.075, 0.56, -0.02);
    voluteScroll.castShadow = true;
    bodyGroup.add(voluteScroll);

    const impellerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.045, 14), bremboRedMat);
    impellerHub.rotation.z = Math.PI / 2;
    impellerHub.position.set(0.095, 0.56, -0.02);
    bodyGroup.add(impellerHub);

    // Curved Multi-Pass Radiator behind front tire
    const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.045), darkAlloyMat);
    radiator.position.set(0, 0.50, 0.38);
    radiator.rotation.x = -0.32;
    radiator.castShadow = true;
    bodyGroup.add(radiator);

    // CNC Sport Rearset Footpegs (higher & further back for sport tuck)
    [-1, 1].forEach((side) => {
      const rearsetBracket = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.10, 0.12), gunmetalMat);
      rearsetBracket.position.set(side * 0.155, 0.39, -0.22);
      bodyGroup.add(rearsetBracket);

      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 8), this.palette.metalChrome);
      peg.rotation.z = Math.PI / 2;
      peg.position.set(side * 0.20, 0.38, -0.24);
      bodyGroup.add(peg);
    });

    // 4 Swept Titanium Header Pipes -> Collector -> Angular Hexagonal H2 Megaphone Muffler (-X right side)
    [-0.096, -0.032, 0.032, 0.096].forEach((hx) => {
      const headerCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(hx, 0.58, 0.23),
        new THREE.Vector3(hx * 1.15, 0.45, 0.31),
        new THREE.Vector3(hx * 0.95, 0.25, 0.22),
        new THREE.Vector3(hx * 0.45, 0.21, 0.02),
        new THREE.Vector3(-0.08, 0.22, -0.18)
      ]);
      const pipe = new THREE.Mesh(new THREE.TubeGeometry(headerCurve, 20, 0.017, 8, false), titaniumMat);
      pipe.castShadow = true;
      bodyGroup.add(pipe);
    });

    const collectorBox = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.075, 0.22), darkAlloyMat);
    collectorBox.position.set(-0.05, 0.22, -0.18);
    bodyGroup.add(collectorBox);

    const midPipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.09, 0.22, -0.26),
      new THREE.Vector3(-0.165, 0.28, -0.38),
      new THREE.Vector3(-0.185, 0.35, -0.46)
    ]);
    const midPipe = new THREE.Mesh(new THREE.TubeGeometry(midPipeCurve, 12, 0.027, 10, false), titaniumMat);
    bodyGroup.add(midPipe);

    // Angular Hexagonal Titanium Muffler Can + Carbon End Cap + Heat-Blued Outlet Ring
    const mufflerGroup = new THREE.Group();
    mufflerGroup.position.set(-0.19, 0.37, -0.48);
    mufflerGroup.rotation.x = -1.12;
    mufflerGroup.rotation.z = 0.07;

    const hexCan = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.044, 0.36, 6), titaniumMat);
    hexCan.position.y = 0.18;
    hexCan.castShadow = true;
    mufflerGroup.add(hexCan);

    const carbonHeatShield = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.08), carbonMat);
    carbonHeatShield.position.set(-0.032, 0.08, 0.01);
    mufflerGroup.add(carbonHeatShield);

    const mufflerTip = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.054, 0.06, 6), carbonMat);
    mufflerTip.position.y = 0.38;
    mufflerGroup.add(mufflerTip);

    const heatRing = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.04, 12), heatBlueMat);
    heatRing.position.y = 0.40;
    mufflerGroup.add(heatRing);
    bodyGroup.add(mufflerGroup);

    // --- 6. Sculpted Alcantara Sport Saddle + Sleek Tapered H2 Split-Wing Tail Cowl + V-Taillight ---
    const seatShape = new THREE.Shape();
    seatShape.moveTo(-0.17, -0.01);
    seatShape.quadraticCurveTo(-0.04, -0.04, 0.17, -0.02);
    seatShape.lineTo(0.17, -0.07);
    seatShape.quadraticCurveTo(-0.02, -0.08, -0.17, -0.06);
    seatShape.closePath();

    const seatGeo = new THREE.ExtrudeGeometry(seatShape, {
      depth: 0.15,
      bevelEnabled: true,
      bevelThickness: 0.034,
      bevelSize: 0.024,
      bevelSegments: 3
    });
    seatGeo.center();
    const riderSeat = new THREE.Mesh(seatGeo, alcantaraMat);
    riderSeat.rotation.y = -Math.PI / 2;
    riderSeat.position.set(0, 0.77, -0.18);
    riderSeat.castShadow = true;
    bodyGroup.add(riderSeat);

    const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.065, 0.07), alcantaraMat);
    bolster.position.set(0, 0.82, -0.34);
    bolster.rotation.x = 0.35;
    bodyGroup.add(bolster);

    // Cohesive tapered H2 tail cowl extruded from sleek side profile
    const tailShape = new THREE.Shape();
    tailShape.moveTo(-0.24, 0.06);
    tailShape.lineTo(0.24, -0.05);
    tailShape.lineTo(0.22, -0.11);
    tailShape.lineTo(-0.18, -0.02);
    tailShape.closePath();

    const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.018,
      bevelSegments: 3
    });
    tailGeo.center();
    const tailBody = new THREE.Mesh(tailGeo, mirrorBlackMat);
    tailBody.rotation.y = -Math.PI / 2;
    tailBody.position.set(0, 0.865, -0.58);
    tailBody.castShadow = true;
    bodyGroup.add(tailBody);

    const tailInsert = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.018, 0.32), carbonMat);
    tailInsert.position.set(0, 0.905, -0.58);
    tailInsert.rotation.x = -0.24;
    bodyGroup.add(tailInsert);

    [-1, 1].forEach((side, idx) => {
      const tailWing = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.036, 0.34), mirrorBlackMat);
      tailWing.position.set(side * 0.105, 0.875, -0.60);
      tailWing.rotation.x = -0.25;
      tailWing.rotation.y = side * -0.12;
      tailWing.rotation.z = side * 0.20;
      tailWing.castShadow = true;
      bodyGroup.add(tailWing);

      const tailBlade = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.018, 0.028), brakeLightMat.clone());
      tailBlade.name = `taillight_${idx}`;
      tailBlade.position.set(side * 0.048, 0.905, -0.805);
      tailBlade.rotation.z = side * 0.32;
      bodyGroup.add(tailBlade);
    });

    const tailTidy = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.016), darkAlloyMat);
    tailTidy.position.set(0, 0.77, -0.84);
    tailTidy.rotation.x = 0.48;
    bodyGroup.add(tailTidy);

    // --- 7. Single-Sided Aluminum Swingarm + Ohlins-Style Mono-Shock + Exposed 5-Twin-Spoke Rear Wheel ---
    const swingarmPivot = new THREE.Group();
    swingarmPivot.name = 'swingarmPivot';
    swingarmPivot.position.set(0, 0.40, -0.145);
    bodyGroup.add(swingarmPivot);

    // Massive sculpted single-sided arm on rider's LEFT (+X) leaving RIGHT (-X) wheel open!
    const singleArmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.06, 0.0, 0.0),
      new THREE.Vector3(0.135, -0.02, -0.22),
      new THREE.Vector3(0.145, -0.06, -0.44),
      new THREE.Vector3(0.135, -0.09, -0.58)
    ]);
    const singleArm = new THREE.Mesh(new THREE.TubeGeometry(singleArmCurve, 14, 0.042, 8, false), gunmetalMat);
    singleArm.scale.set(0.68, 1.35, 1.0);
    singleArm.castShadow = true;
    swingarmPivot.add(singleArm);

    const swingRootCross = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.065, 0.10), gunmetalMat);
    swingRootCross.position.set(0.02, -0.01, -0.05);
    swingarmPivot.add(swingRootCross);

    // Carbon-fiber rear tire hugger wrapping the FRONT-TOP arc of the rear tire cleanly
    const rearHugger = new THREE.Mesh(
      new THREE.CylinderGeometry(0.342, 0.342, 0.20, 14, 1, true, Math.PI * 0.04, Math.PI * 0.44),
      carbonMat
    );
    rearHugger.rotation.z = Math.PI / 2;
    rearHugger.position.set(0, -0.09, -0.58);
    swingarmPivot.add(rearHugger);

    // Kawasaki Lime-Green Helical Mono-Shock + Gold Nitrogen Reservoir
    const shockGroup = new THREE.Group();
    shockGroup.name = 'shockSpring';
    shockGroup.position.set(0, 0.61, -0.21);
    shockGroup.rotation.x = 0.56;
    const shockShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.27, 8), this.palette.metalChrome);
    shockShaft.position.y = -0.135;
    shockGroup.add(shockShaft);

    const piggyback = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.09, 10), goldMat);
    piggyback.position.set(0.036, -0.05, 0.02);
    shockGroup.add(piggyback);

    const helixPts: THREE.Vector3[] = [];
    const turns = 7;
    for (let i = 0; i <= 52; i++) {
      const t = i / 52;
      const a = t * turns * Math.PI * 2;
      helixPts.push(new THREE.Vector3(Math.cos(a) * 0.037, -0.035 - t * 0.195, Math.sin(a) * 0.037));
    }
    const helixCoil = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 52, 0.0085, 6, false),
      kawasakiGreenMat
    );
    shockGroup.add(helixCoil);
    bodyGroup.add(shockGroup);

    // Rear Wheel Hub mounted on single-sided axle (0, -0.09, -0.58)
    const rearHubGroup = new THREE.Group();
    rearHubGroup.name = 'wheelHubRL';
    rearHubGroup.position.set(0, -0.09, -0.58);
    swingarmPivot.add(rearHubGroup);

    // Wide 200-section sportbike rear tire + 5-twin-spoke star alloy wheel
    const rearWheel = this.createSportbikeWheelMesh(wheelRadius, 0.092, 0.18, darkAlloyMat, gunmetalMat, kawasakiGreenMat, rubberMat);
    rearWheel.name = 'wheelRL';
    rearHubGroup.add(rearWheel);

    // Exposed anodized center-lock axle nut on the open right (-X) side!
    const centerLockNut = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.025, 6), bremboRedMat);
    centerLockNut.rotation.z = Math.PI / 2;
    centerLockNut.position.x = -0.095;
    rearHubGroup.add(centerLockNut);

    // Rear hollow floating wave brake disc (right side) & Sprocket + Drive Chain (left side)
    const rearDisc = createFloatingRotor(0.132, 0.092, 0.011);
    rearDisc.position.x = -0.082;
    rearHubGroup.add(rearDisc);

    const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.016, 18), darkAlloyMat);
    sprocket.rotation.z = Math.PI / 2;
    sprocket.position.x = 0.098;
    rearHubGroup.add(sprocket);

    const chainUpper = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.56), goldMat);
    chainUpper.position.set(0.098, 0.015, -0.29);
    chainUpper.rotation.x = 0.08;
    swingarmPivot.add(chainUpper);

    // --- 8. 25° Raked Inverted USD Forks, Clip-On Handlebars, Dual Floating Discs & Star Front Wheel ---
    const forkRakeGroup = new THREE.Group();
    forkRakeGroup.position.set(0, 0.86, 0.465);
    forkRakeGroup.rotation.x = -0.44; // 25° rake
    bodyGroup.add(forkRakeGroup);

    const steerPivot = new THREE.Group();
    steerPivot.name = 'steerFL';
    forkRakeGroup.add(steerPivot);

    // CNC machined upper & lower triple clamps + gold steering damper rod
    [0.02, -0.17].forEach((ty) => {
      const clamp = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.026, 12), gunmetalMat);
      clamp.scale.set(1.0, 1.0, 0.62);
      clamp.position.y = ty;
      steerPivot.add(clamp);
    });
    const damper = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.16, 8), goldMat);
    damper.rotation.z = Math.PI / 2;
    damper.position.set(0, 0.04, -0.05);
    steerPivot.add(damper);

    // DLC-Black Inverted USD Fork Outer Tubes + Gold Top Preload Adjuster Caps
    [-0.098, 0.098].forEach((fx) => {
      const outerTube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.40, 14), forkOuterMat);
      outerTube.position.set(fx, -0.18, 0);
      outerTube.castShadow = true;
      steerPivot.add(outerTube);

      const forkCap = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.022, 12), goldMat);
      forkCap.position.set(fx, 0.028, 0);
      steerPivot.add(forkCap);
    });

    // Low Sportbike Clip-On Handlebars + Levers + Brake Fluid Cup + Exact Grip IK Anchors
    [-1, 1].forEach((side) => {
      const clipCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.032, 12), gunmetalMat);
      clipCollar.position.set(side * 0.098, -0.015, 0);
      steerPivot.add(clipCollar);

      const clipTubeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.10, -0.015, -0.01),
        new THREE.Vector3(side * 0.19, 0.025, -0.11),
        new THREE.Vector3(side * 0.28, 0.055, -0.21)
      ]);
      const clipTube = new THREE.Mesh(new THREE.TubeGeometry(clipTubeCurve, 10, 0.012, 8, false), gunmetalMat);
      steerPivot.add(clipTube);

      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.115, 10), rubberMat);
      grip.rotation.z = Math.PI / 2;
      grip.rotation.y = side * -0.52;
      grip.position.set(side * 0.255, 0.048, -0.185);
      steerPivot.add(grip);

      // Hand lever (brake on -X right, clutch on +X left)
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.008, 0.014), this.palette.metalChrome);
      lever.position.set(side * 0.24, 0.046, -0.145);
      lever.rotation.y = side * -0.45;
      steerPivot.add(lever);

      // Exact rider hand-grip IK target inside steerPivot
      const gripAnchor = new THREE.Object3D();
      gripAnchor.name = side < 0 ? 'handleGripNegX' : 'handleGripPosX';
      gripAnchor.position.set(side * 0.26, 0.05, -0.19);
      steerPivot.add(gripAnchor);
    });

    // Translucent front brake master cylinder reservoir on right clip-on (-X)
    const fluidCup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.015, 0.034, 10),
      new THREE.MeshStandardMaterial({ color: 0xFEF3C7, transparent: true, opacity: 0.78, roughness: 0.2 })
    );
    fluidCup.position.set(-0.17, 0.068, -0.10);
    steerPivot.add(fluidCup);

    // Telescoping Lower Fork Slider (maintains -0.608 rest offset for DrivableCar suspension math)
    const forkSlider = new THREE.Group();
    forkSlider.name = 'forkSlider';
    forkSlider.position.set(0, -0.608, 0);
    steerPivot.add(forkSlider);

    [-0.098, 0.098].forEach((fx) => {
      const innerStanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.34, 12), this.palette.metalChrome);
      innerStanchion.position.set(fx, 0.17, 0);
      innerStanchion.castShadow = true;
      forkSlider.add(innerStanchion);

      // Twin Red Radial Brembo Monobloc Calipers
      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.092, 0.060), bremboRedMat);
      caliper.position.set(fx * 0.86, 0.085, -0.115);
      forkSlider.add(caliper);
    });

    // Carbon-Fiber Aero Front Mudguard
    const frontFender = new THREE.Mesh(
      new THREE.CylinderGeometry(0.336, 0.336, 0.15, 16, 1, true, Math.PI * 0.14, Math.PI * 0.56),
      carbonMat
    );
    frontFender.rotation.z = Math.PI / 2;
    frontFender.castShadow = true;
    forkSlider.add(frontFender);

    const frontHubGroup = new THREE.Group();
    frontHubGroup.name = 'wheelHubFL';
    forkSlider.add(frontHubGroup);

    const frontWheel = this.createSportbikeWheelMesh(wheelRadius, 0.068, 0.14, darkAlloyMat, gunmetalMat, kawasakiGreenMat, rubberMat);
    frontWheel.name = 'wheelFL';
    frontHubGroup.add(frontWheel);

    // Dual Front Hollow Floating Wave Brake Discs (spokes shine right through)
    [-0.080, 0.080].forEach((dx) => {
      const frontDisc = createFloatingRotor(0.165, 0.118, 0.011);
      frontDisc.position.x = dx;
      frontHubGroup.add(frontDisc);
    });

    // --- 9. Retractable Left-Side Kickstand (+X is rider's left) ---
    const kickstandPivot = new THREE.Group();
    kickstandPivot.name = 'kickstandPivot';
    kickstandPivot.position.set(0.14, 0.28, -0.08);
    kickstandPivot.rotation.set(0.32, 0, 0.38);
    const standLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.009, 0.31, 8), darkAlloyMat);
    standLeg.position.set(0, -0.15, 0);
    kickstandPivot.add(standLeg);
    const standPad = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.016, 0.056), darkAlloyMat);
    standPad.position.set(0, -0.30, 0);
    kickstandPivot.add(standPad);
    bodyGroup.add(kickstandPivot);

    // Soft Ground Contact Shadow
    this.addVehicleUnderShadow(root, 0.72, 2.04);

    return root;
  }

  /**
   * Builds a Kawasaki H2-style 5-twin-spoke star alloy sportbike wheel & rounded racing tire.
   */
  private createSportbikeWheelMesh(
    outerRadius: number,
    tubeRadius: number,
    hubWidth: number,
    rimDarkMat: THREE.Material,
    spokeMat: THREE.Material,
    accentMat: THREE.Material,
    rubberMat: THREE.Material
  ): THREE.Group {
    const wheel = new THREE.Group();
    const torusMajor = outerRadius - tubeRadius;

    // Rounded high-profile racing slick tire
    const tire = new THREE.Mesh(new THREE.TorusGeometry(torusMajor, tubeRadius, 16, 32), rubberMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    wheel.add(tire);

    // Machined rim barrel + signature Kawasaki lime-green pinstripe
    const rimRadius = outerRadius - tubeRadius * 1.42;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(rimRadius, 0.022, 10, 28), rimDarkMat);
    rim.rotation.y = Math.PI / 2;
    wheel.add(rim);

    const stripe = new THREE.Mesh(new THREE.TorusGeometry(rimRadius + 0.011, 0.006, 6, 28), accentMat);
    stripe.rotation.y = Math.PI / 2;
    wheel.add(stripe);

    // Central axle hub
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, hubWidth, 16), rimDarkMat);
    hub.rotation.z = Math.PI / 2;
    wheel.add(hub);

    // 5 Twin-Spoke Star Y-Spokes (10 total blades arranged in 5 sharp Y pairs)
    const spokeLen = rimRadius - 0.042;
    for (let pair = 0; pair < 5; pair++) {
      const baseAngle = (pair / 5) * Math.PI * 2;
      [-0.17, 0.17].forEach((spread) => {
        const a = baseAngle + spread;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.020, spokeLen, 0.016), spokeMat);
        spoke.position.set(
          0,
          Math.cos(a) * (0.042 + spokeLen * 0.5),
          Math.sin(a) * (0.042 + spokeLen * 0.5)
        );
        spoke.rotation.x = a;
        wheel.add(spoke);
      });
    }

    return wheel;
  }

  /**
   * Sidewalk Mailbox (Blue postal pillar)
   */
  private createMailbox(): THREE.Group {
    const root = new THREE.Group();

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.75, 0.45), this.palette.awningBlue);
    box.position.y = 0.55;
    box.castShadow = true;
    root.add(box);

    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.45, 12), this.palette.awningBlue);
    dome.rotation.x = Math.PI / 2;
    dome.position.y = 0.925;
    root.add(dome);

    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.04, 0.02), this.palette.metalIron);
    slot.position.set(0, 0.75, 0.23);
    root.add(slot);

    return root;
  }
}

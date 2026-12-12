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
    carTire: new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.85 }),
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
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(m => m.clone());
        } else if (mesh.material) {
          mesh.material = mesh.material.clone();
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

    // Soft warm point light for street illumination
    const light = new THREE.PointLight(0xFFFBEB, 0.9, 8, 2.0);
    light.position.set(0.7, 3.6, 0);
    root.add(light);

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

  /**
   * Sculpted Low-Poly Sport Sedan / Cruiser:
   *  - Two-stage beveled ExtrudeGeometry silhouette (lower flared chassis w/ curved wheel arches + tapered fastback cabin)
   *  - Visible interior cockpit (seats, dashboard, steering wheel), tinted windows, A/B/C pillars
   *  - Recessed slatted grille, chrome bezels, headlights, wrap-around brake/reverse lights, dual chrome exhaust
   *  - Side mirrors, door handles, license plates, 5-spoke deep-dish alloy wheels & flared fender arches
   */
  private createCarSedan(variant: 'red' | 'navy' | 'cream' = 'red'): THREE.Group {
    const root = new THREE.Group();
    const colorMap = {
      red: 0xDC2626,
      navy: 0x1E3A8A,
      cream: 0xD97706
    };
    const paintMat = new THREE.MeshStandardMaterial({
      color: colorMap[variant],
      roughness: 0.22,
      metalness: 0.48
    });
    const trimDarkMat = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.7, metalness: 0.2 });
    const glassTintMat = new THREE.MeshStandardMaterial({
      color: 0x1E293B,
      roughness: 0.08,
      metalness: 0.35,
      transparent: true,
      opacity: 0.62
    });
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xFEF9C3,
      emissive: 0xFEF08A,
      emissiveIntensity: 0.85,
      roughness: 0.15
    });
    const brakeMat = new THREE.MeshStandardMaterial({
      color: 0xDC2626,
      emissive: 0xEF4444,
      emissiveIntensity: 0.25,
      roughness: 0.25
    });
    const amberMat = new THREE.MeshStandardMaterial({
      color: 0xF59E0B,
      emissive: 0xD97706,
      emissiveIntensity: 0.35,
      roughness: 0.25
    });

    // Separate sprung chassis group so suspension squats/dives/rolls independently of the 4 wheels
    const bodyGroup = new THREE.Group();
    bodyGroup.name = 'carBody';
    root.add(bodyGroup);

    // 1. Sculpted Lower Chassis Side-Profile (Extruded & Beveled, with Curved Wheel Arch Cutouts)
    // Coordinates in 2D Shape: x = longitudinal (-rear to +front), y = vertical height
    const lowerShape = new THREE.Shape();
    lowerShape.moveTo(2.02, 0.24);        // Front chin lip
    lowerShape.lineTo(2.10, 0.50);        // Front bumper face
    lowerShape.lineTo(2.04, 0.66);        // Nose / grille crest
    lowerShape.lineTo(1.12, 0.84);        // Sculpted sloping hood to cowl
    lowerShape.lineTo(-1.35, 0.86);       // Shoulder beltline along doors
    lowerShape.lineTo(-2.02, 0.80);       // Rear deck lid
    lowerShape.lineTo(-2.06, 0.42);       // Rear fascia
    lowerShape.lineTo(-1.98, 0.24);       // Rear lower valance
    lowerShape.lineTo(-1.62, 0.24);       // Rear wheel arch back edge
    lowerShape.absarc(-1.22, 0.30, 0.41, Math.PI, 0, true); // Rear wheel arch cutout
    lowerShape.lineTo(0.81, 0.24);        // Side rocker sill
    lowerShape.absarc(1.22, 0.30, 0.41, Math.PI, 0, true);  // Front wheel arch cutout
    lowerShape.lineTo(2.02, 0.24);

    const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
      depth: 1.70,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.05,
      bevelSegments: 2
    });
    lowerGeo.translate(0, 0, -0.85);
    const lowerMesh = new THREE.Mesh(lowerGeo, paintMat);
    lowerMesh.rotation.y = -Math.PI / 2; // Maps +x -> +Z forward, -z -> +X
    lowerMesh.castShadow = true;
    lowerMesh.receiveShadow = true;
    bodyGroup.add(lowerMesh);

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

    // 3. Tapered Fastback Cabin Roof & Glass Greenhouse
    // Roof frame beams + sloped pillars extruded narrower than body shoulders
    const cabinMat = variant === 'red'
      ? new THREE.MeshStandardMaterial({ color: 0xFEF2F2, roughness: 0.25, metalness: 0.2 }) // Sport white roof
      : paintMat;

    // Inner Tinted Cockpit Core
    const glassShape = new THREE.Shape();
    glassShape.moveTo(1.06, 0.82);
    glassShape.lineTo(0.56, 1.32);
    glassShape.lineTo(-0.72, 1.32);
    glassShape.lineTo(-1.38, 0.82);
    glassShape.closePath();

    const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
      depth: 1.36,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 1
    });
    glassGeo.translate(0, 0, -0.68);
    const glassMesh = new THREE.Mesh(glassGeo, glassTintMat);
    glassMesh.rotation.y = -Math.PI / 2;
    bodyGroup.add(glassMesh);

    // Sculpted Roof Cap + Pillar Trim
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 1.32), cabinMat);
    roofCap.position.set(0, 1.35, -0.08);
    roofCap.castShadow = true;
    bodyGroup.add(roofCap);

    // Left & Right A, B, C Pillars so windows look framed
    [-0.69, 0.69].forEach(px => {
      // A-pillar (front windshield post)
      const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.68, 0.09), cabinMat);
      aPillar.position.set(px, 1.07, 0.80);
      aPillar.rotation.x = 0.78;
      bodyGroup.add(aPillar);

      // B-pillar (center door post)
      const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.50, 0.12), trimDarkMat);
      bPillar.position.set(px, 1.08, -0.08);
      bodyGroup.add(bPillar);

      // C-pillar (rear fastback post)
      const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.14), cabinMat);
      cPillar.position.set(px, 1.07, -1.04);
      cPillar.rotation.x = -0.82;
      bodyGroup.add(cPillar);

      // Wing Mirrors
      const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.05), trimDarkMat);
      mirrorStem.position.set(px + (px > 0 ? 0.14 : -0.14), 0.90, 0.65);
      bodyGroup.add(mirrorStem);

      const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.11), paintMat);
      mirrorHousing.position.set(px + (px > 0 ? 0.22 : -0.22), 0.92, 0.63);
      mirrorHousing.castShadow = true;
      bodyGroup.add(mirrorHousing);
    });

    // 4. Visible Cockpit Interior (Bucket Seats, Dashboard, Tilted Steering Wheel)
    [-0.32, 0.32].forEach(sx => {
      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.12), trimDarkMat);
      seatBack.position.set(sx, 0.95, -0.22);
      seatBack.rotation.x = -0.18;
      bodyGroup.add(seatBack);
    });
    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 6, 12), trimDarkMat);
    steeringWheel.position.set(0.32, 0.98, 0.45);
    steeringWheel.rotation.x = -0.45;
    bodyGroup.add(steeringWheel);

    // 5. Side Trim Molding, Chrome Door Handles & Bureau Decals
    [-0.91, 0.91].forEach(sx => {
      const sideMolding = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 1.55), this.palette.metalChrome);
      sideMolding.position.set(sx, 0.56, 0.0);
      bodyGroup.add(sideMolding);

      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.16), this.palette.metalChrome);
      handle.position.set(sx, 0.74, -0.20);
      bodyGroup.add(handle);

      if (variant === 'navy') {
        const goldStripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.045, 0.09, 2.85),
          new THREE.MeshStandardMaterial({ color: 0xFBBF24, roughness: 0.3, metalness: 0.65 })
        );
        goldStripe.position.set(sx, 0.63, -0.05);
        bodyGroup.add(goldStripe);
      }
    });

    // 6. Front End: Slatted Radiator Grille, Dual Headlights, Chrome Bumper, License Plate
    const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.28, 0.08), this.palette.metalChrome);
    grilleFrame.position.set(0, 0.52, 2.09);
    bodyGroup.add(grilleFrame);

    const grilleCore = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 0.10), trimDarkMat);
    grilleCore.position.set(0, 0.52, 2.09);
    bodyGroup.add(grilleCore);

    // Dual Chrome-Bezel Headlights & Corner Blinkers
    [-0.68, 0.68].forEach(lx => {
      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 14), this.palette.metalChrome);
      bezel.rotation.x = Math.PI / 2;
      bezel.position.set(lx, 0.55, 2.08);
      bodyGroup.add(bezel);

      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.10, 14), headlightMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(lx, 0.55, 2.09);
      bodyGroup.add(lamp);

      const blinker = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.12, 0.08), amberMat);
      blinker.position.set(lx + (lx > 0 ? 0.16 : -0.16), 0.55, 2.06);
      bodyGroup.add(blinker);
    });

    // Front & Rear Chrome Bumpers + Black Impact Strips
    [-2.07, 2.13].forEach(bz => {
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.12, 0.12), this.palette.metalChrome);
      bumper.position.set(0, 0.32, bz);
      bumper.castShadow = true;
      bodyGroup.add(bumper);
    });

    // License Plates (Front & Rear)
    const plateCode = variant === 'navy' ? 'AGY-001' : (variant === 'red' ? 'PR-084F' : 'CL-209B');
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      map: Textures.createLicensePlateTexture(plateCode),
      roughness: 0.4
    });
    const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.03), plateMat);
    frontPlate.position.set(0, 0.34, 2.19);
    bodyGroup.add(frontPlate);

    const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.03), plateMat);
    rearPlate.position.set(0, 0.54, -2.07);
    bodyGroup.add(rearPlate);

    // 7. Rear End: Tail Lamp Housing, Brake Lights, Reverse Bar & Dual Chrome Exhaust Pipes
    const tailPanel = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.22, 0.06), trimDarkMat);
    tailPanel.position.set(0, 0.56, -2.05);
    bodyGroup.add(tailPanel);

    [-0.64, 0.64].forEach((lx, idx) => {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), brakeMat);
      tl.name = `taillight_${idx}`;
      tl.position.set(lx, 0.56, -2.06);
      bodyGroup.add(tl);
    });

    // Dual Chrome Exhaust Tips
    [-0.52, -0.38].forEach(ex => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 10), this.palette.metalChrome);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.22, -2.08);
      bodyGroup.add(pipe);
    });

    // 8. Variant Trim: Inspector Lightbar + Whip Antenna (Navy) / Sport Rear Spoiler (Red)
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

      // Rear Radio Whip Antenna
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, 0.85, 6), this.palette.metalChrome);
      antenna.position.set(-0.72, 1.24, -1.65);
      antenna.rotation.x = -0.15;
      bodyGroup.add(antenna);
    } else if (variant === 'red') {
      // Sport Rear Trunk Spoiler Wing
      const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.05, 0.24), trimDarkMat);
      spoiler.position.set(0, 0.92, -1.90);
      [-0.55, 0.55].forEach(sx => {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.14), trimDarkMat);
        strut.position.set(sx, 0.85, -1.90);
        bodyGroup.add(strut);
      });
      bodyGroup.add(spoiler);
    }

    // 9. Soft Underbody Ambient Contact Shadow
    const underShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 4.4),
      new THREE.MeshBasicMaterial({ color: 0x09090B, transparent: true, opacity: 0.42, depthWrite: false })
    );
    underShadow.rotation.x = -Math.PI / 2;
    underShadow.position.y = 0.015;
    root.add(underShadow);

    // 10. 4 Articulated 5-Spoke Deep-Dish Alloy Wheels + Visible Coilover Struts & Wishbone Arms
    const coilMat = new THREE.MeshStandardMaterial({ color: 0xEF4444, roughness: 0.4, metalness: 0.3 });
    const wheelSpecs: Array<{ name: string; hubName: string; steerName?: string; x: number; y: number; z: number }> = [
      { name: 'wheelRL', hubName: 'wheelHubRL', x: -0.92, y: 0.34, z: -1.22 },
      { name: 'wheelRR', hubName: 'wheelHubRR', x: 0.92, y: 0.34, z: -1.22 },
      { name: 'wheelFL', hubName: 'wheelHubFL', steerName: 'steerFL', x: -0.92, y: 0.34, z: 1.22 },
      { name: 'wheelFR', hubName: 'wheelHubFR', steerName: 'steerFR', x: 0.92, y: 0.34, z: 1.22 }
    ];

    wheelSpecs.forEach(ws => {
      // Visible suspension strut & lower control arm inside wheel well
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

      // Vertical suspension travel hub
      const hubTravelGroup = new THREE.Group();
      hubTravelGroup.name = ws.hubName;
      hubTravelGroup.position.set(ws.x, ws.y, ws.z);

      const wheelPivot = new THREE.Group();
      wheelPivot.name = ws.name;

      // Sculpted Wide Tire
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 20), this.palette.carTire);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      wheelPivot.add(tire);

      // Recessed Dark Inner Wheel Barrel
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.25, 16), trimDarkMat);
      barrel.rotation.z = Math.PI / 2;
      wheelPivot.add(barrel);

      // 5-Spoke Star Alloy Rim
      for (let s = 0; s < 5; s++) {
        const angle = (s / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.055), this.palette.metalChrome);
        spoke.rotation.x = angle;
        wheelPivot.add(spoke);
      }

      // Chrome Center Lug Cap
      const centerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.27, 12), this.palette.metalChrome);
      centerCap.rotation.z = Math.PI / 2;
      wheelPivot.add(centerCap);

      if (ws.steerName) {
        const steerPivot = new THREE.Group();
        steerPivot.name = ws.steerName;
        steerPivot.add(wheelPivot);
        hubTravelGroup.add(steerPivot);
      } else {
        hubTravelGroup.add(wheelPivot);
      }
      root.add(hubTravelGroup);
    });

    return root;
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

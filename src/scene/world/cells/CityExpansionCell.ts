import * as THREE from 'three';
import type { BoundingBox2D } from '../../PlayerCharacter';
import { Textures } from '../../Textures';
import {
  createInstancedPropBatch,
  createProxySilhouette,
  mergeStaticMeshesByMaterial,
  PropInstanceTransform
} from '../LODAndBatching';
import { CellContext, CellState, WorldCell, worldToCellCoord } from '../WorldCell';

interface BuildingPlot {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  wallColor: number;
  roofColor: number;
  awningColor?: number;
  rotY?: number;
}

/**
 * EXPANDED CITY DISTRICTS (Lazy P1–P7 WorldCells)
 * Uses AssetCache, InstancedMesh, mergeStaticMeshesByMaterial, SpatialHash colliders,
 * and ring-2 proxy silhouettes so expanding city size keeps draw calls & RAM nearly flat.
 */
function buildDistrictCell(opts: {
  id: string;
  label: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  buildings: BuildingPlot[];
  trees: PropInstanceTransform[];
  lamps: PropInstanceTransform[];
  walkways: Array<{ x: number; z: number; w: number; d: number }>;
  proxyColor: number;
  proxyRoof: number;
  scene?: THREE.Scene;
}): WorldCell {
  const cx = (opts.bounds.minX + opts.bounds.maxX) * 0.5;
  const cz = (opts.bounds.minZ + opts.bounds.maxZ) * 0.5;
  let root: THREE.Group | null = null;
  let activeCtx: CellContext | null = null;
  const cols: BoundingBox2D[] = [];
  const sharedKeys: string[] = [];

  const proxy = opts.scene
    ? createProxySilhouette(opts.bounds, 5.2, opts.proxyColor, opts.proxyRoof, `Proxy_${opts.id}`)
    : null;
  if (proxy && opts.scene) {
    opts.scene.add(proxy);
  }

  return {
    id: opts.id,
    label: opts.label,
    cx: worldToCellCoord(cx),
    cz: worldToCellCoord(cz),
    bounds: opts.bounds,
    activeRadius: 88,
    visibleRadius: 155,
    proxyRadius: 245,
    async load(ctx: CellContext) {
      activeCtx = ctx;
      const g = new THREE.Group();
      g.name = `District_${opts.id}`;

      const track = (k: string) => {
        if (!sharedKeys.includes(k)) sharedKeys.push(k);
        return k;
      };

      const walkMat = ctx.assets.acquireMaterial(track('city_ext_walk'), () =>
        Textures.buildPBRMaterial(
          { color: 0xdfe4ea, roughness: 0.86 },
          Textures.createSidewalkTexture(2, 2),
          { normalStrength: 1.5, minRough: 0.68, maxRough: 0.94 }
        )
      );
      const trimMat = ctx.assets.acquireMaterial(track('city_ext_trim'), () =>
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 })
      );
      const winGlowMat = ctx.assets.acquireMaterial(track('city_ext_win_glow'), () =>
        new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.72,
          roughness: 0.22
        })
      );
      const poleMat = ctx.assets.acquireMaterial(track('city_ext_pole'), () =>
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.78 })
      );
      const bulbMat = ctx.assets.acquireMaterial(track('city_ext_bulb'), () =>
        new THREE.MeshStandardMaterial({
          color: 0xfff8dc,
          emissive: 0xfbbf24,
          emissiveIntensity: 1.65,
          roughness: 0.16
        })
      );
      const trunkMat = ctx.assets.acquireMaterial(track('city_ext_trunk'), () =>
        Textures.buildPBRMaterial(
          { color: 0x6f4e37, roughness: 0.92 },
          Textures.createMountainBarkTexture(1, 2),
          { normalStrength: 2.0, minRough: 0.74, maxRough: 0.96 }
        )
      );
      const leafMat = ctx.assets.acquireMaterial(track('city_ext_leaf'), () =>
        Textures.buildPBRMaterial(
          { color: 0x3b8c52, roughness: 0.84 },
          Textures.createFoliageTexture(2, 2),
          { normalStrength: 1.5, minRough: 0.68, maxRough: 0.92 }
        )
      );

      // 1. Paved district walkways & plazas (merged into 1 draw call via static group)
      const staticGroup = new THREE.Group();
      for (const wk of opts.walkways) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(wk.w, 0.12, wk.d), walkMat);
        m.position.set(wk.x, 0.04, wk.z);
        m.receiveShadow = true;
        staticGroup.add(m);
      }

      // 2. Procedural townhouses & boutique shops
      const wallMats = new Map<number, THREE.MeshStandardMaterial>();
      const roofMats = new Map<number, THREE.MeshStandardMaterial>();
      const getWall = (hex: number) => {
        let m = wallMats.get(hex);
        if (!m) {
          m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.80, metalness: 0.04 });
          wallMats.set(hex, m);
        }
        return m;
      };
      const getRoof = (hex: number) => {
        let m = roofMats.get(hex);
        if (!m) {
          m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.72, metalness: 0.08 });
          roofMats.set(hex, m);
        }
        return m;
      };

      for (const b of opts.buildings) {
        const bg = new THREE.Group();
        bg.position.set(b.x, 0.08, b.z);
        bg.rotation.y = b.rotY ?? 0;

        // Main shell
        const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), getWall(b.wallColor));
        body.position.y = b.h * 0.5;
        body.castShadow = true;
        body.receiveShadow = true;
        bg.add(body);

        // Foundation plinth + cornice trim
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.16, 0.36, b.d + 0.16), trimMat);
        plinth.position.y = 0.18;
        bg.add(plinth);
        const cornice = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.28, 0.24, b.d + 0.28), trimMat);
        cornice.position.y = b.h;
        bg.add(cornice);

        // Pitched hip/gable cap roof
        const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.36, 0.42, b.d + 0.36), getRoof(b.roofColor));
        roof.position.y = b.h + 0.28;
        bg.add(roof);
        const roofTier = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.72, 0.65, b.d * 0.72), getRoof(b.roofColor));
        roofTier.position.y = b.h + 0.78;
        bg.add(roofTier);

        // Front & back glowing windows (2 rows for taller townhouses)
        const rows = b.h >= 5.2 ? [1.8, 3.85] : [1.8];
        for (const wy of rows) {
          for (const side of [-1, 1]) {
            const winCount = Math.max(2, Math.floor(b.w / 2.6));
            const span = b.w * 0.72;
            for (let i = 0; i < winCount; i++) {
              const wx = winCount === 1 ? 0 : -span * 0.5 + (i / (winCount - 1)) * span;
              const win = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.15, 0.08), winGlowMat);
              win.position.set(wx, wy, side * (b.d * 0.5 + 0.03));
              bg.add(win);
            }
          }
        }

        // Optional storefront awning
        if (b.awningColor !== undefined) {
          const awning = new THREE.Mesh(
            new THREE.BoxGeometry(b.w * 0.78, 0.16, 1.05),
            getRoof(b.awningColor)
          );
          awning.position.set(0, 2.55, b.d * 0.5 + 0.48);
          awning.rotation.x = 0.28;
          bg.add(awning);
        }

        staticGroup.add(bg);

        // Register compact building collider in SpatialHash
        const rot = Math.abs(Math.sin(b.rotY ?? 0));
        const hw = (b.w * 0.5) * (1 - rot) + (b.d * 0.5) * rot;
        const hd = (b.d * 0.5) * (1 - rot) + (b.w * 0.5) * rot;
        const col: BoundingBox2D = {
          minX: b.x - hw - 0.15,
          maxX: b.x + hw + 0.15,
          minZ: b.z - hd - 0.15,
          maxZ: b.z + hd + 0.15,
          maxY: b.h + 1.0
        };
        cols.push(col);
        ctx.addCollider(col);
      }

      // Merge all static building & walkway meshes by material -> dramatically slashes draw calls!
      mergeStaticMeshesByMaterial(staticGroup);
      g.add(staticGroup);

      // 3. Instanced Street Trees (2 draw calls total for ALL trees!)
      if (opts.trees.length > 0) {
        const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.2, 7);
        trunkGeo.translate(0, 1.1, 0);
        g.add(createInstancedPropBatch(trunkGeo, trunkMat, opts.trees, { name: `${opts.id}_trunks` }));

        const canopyGeo = new THREE.IcosahedronGeometry(1.38, 1);
        canopyGeo.scale(1.0, 0.88, 1.0);
        canopyGeo.translate(0, 3.05, 0);
        g.add(createInstancedPropBatch(canopyGeo, leafMat, opts.trees, { name: `${opts.id}_canopies` }));
      }

      // 4. Instanced Boulevard Lamps (2 draw calls total for ALL lamps!)
      if (opts.lamps.length > 0) {
        const poleGeo = new THREE.CylinderGeometry(0.06, 0.09, 3.9, 6);
        poleGeo.translate(0, 1.95, 0);
        g.add(createInstancedPropBatch(poleGeo, poleMat, opts.lamps, { name: `${opts.id}_poles` }));

        const bulbGeo = new THREE.SphereGeometry(0.18, 8, 6);
        bulbGeo.translate(0, 4.02, 0);
        g.add(createInstancedPropBatch(bulbGeo, bulbMat, opts.lamps, { name: `${opts.id}_bulbs` }));
      }

      g.visible = false;
      ctx.scene.add(g);
      root = g;
    },
    setState(state: CellState) {
      const showFull = state === 'active' || state === 'visible';
      if (root) root.visible = showFull;
      if (proxy) proxy.visible = state === 'proxy';
    },
    unload() {
      if (activeCtx) {
        for (const c of cols) activeCtx.removeCollider(c);
        cols.length = 0;
        if (root) {
          root.parent?.remove(root);
          activeCtx.assets.disposeObject3D(root);
          root = null;
        }
        for (const k of sharedKeys) activeCtx.assets.releaseMaterial(k);
        sharedKeys.length = 0;
      }
      if (proxy) proxy.visible = false;
      activeCtx = null;
    },
    getPersistentState() {
      return {};
    },
    applyPersistentState() {}
  };
}

/**
 * Creates the two lazy-streamed expanded city districts flanking the new rail stations:
 *  - Westside Townhouses & Promenade (between West Sunset Pkwy & western railway line)
 *  - South Harbor Station District (between Auto Gallery Dealership & coastal rail line)
 */
export function createExpandedCityCells(scene?: THREE.Scene): WorldCell[] {
  const westDistrict = buildDistrictCell({
    id: 'city_west_ext',
    label: 'Westside District',
    bounds: { minX: -88, maxX: -66, minZ: -44, maxZ: 42 },
    walkways: [
      { x: -72, z: -2, w: 6.5, d: 78 },
      { x: -78, z: -16, w: 12, d: 8 },
      { x: -78, z: 20, w: 12, d: 8 }
    ],
    buildings: [
      { x: -79, z: -32, w: 8.5, d: 7.5, h: 6.2, wallColor: 0xe8dfd1, roofColor: 0x475569, awningColor: 0x0284c7, rotY: Math.PI / 2 },
      { x: -79, z: -20, w: 7.8, d: 7.0, h: 5.4, wallColor: 0xcfdcd3, roofColor: 0x334155, rotY: Math.PI / 2 },
      { x: -79, z: -6, w: 9.0, d: 7.4, h: 6.8, wallColor: 0xe6cfd0, roofColor: 0x7c2d12, awningColor: 0xb91c1c, rotY: Math.PI / 2 },
      { x: -79, z: 8, w: 8.2, d: 7.2, h: 5.8, wallColor: 0xd9e1ec, roofColor: 0x1e3a5f, rotY: Math.PI / 2 },
      { x: -79, z: 22, w: 8.4, d: 7.2, h: 5.2, wallColor: 0xefe5c8, roofColor: 0x3f6212, awningColor: 0xd97706, rotY: Math.PI / 2 },
      { x: -79, z: 34, w: 7.6, d: 6.8, h: 4.8, wallColor: 0xdcd6e8, roofColor: 0x334155, rotY: Math.PI / 2 }
    ],
    trees: [
      { x: -70.5, y: 0, z: -34, scale: 1.05 },
      { x: -70.5, y: 0, z: -12, scale: 1.15 },
      { x: -70.5, y: 0, z: 12, scale: 1.0 },
      { x: -70.5, y: 0, z: 32, scale: 1.1 },
      { x: -86.5, y: 0, z: -22, scale: 1.2 },
      { x: -86.5, y: 0, z: 6, scale: 1.15 },
      { x: -86.5, y: 0, z: 28, scale: 1.05 }
    ],
    lamps: [
      { x: -70.0, y: 0, z: -26 },
      { x: -70.0, y: 0, z: -2 },
      { x: -70.0, y: 0, z: 20 }
    ],
    proxyColor: 0xd9d2c5,
    proxyRoof: 0x475569,
    scene
  });

  const southDistrict = buildDistrictCell({
    id: 'city_south_ext',
    label: 'South Harbor Plaza',
    bounds: { minX: -40, maxX: 46, minZ: -66, maxZ: -52 },
    walkways: [
      // Pedestrian promenade linking Auto Gallery Showroom directly to Auto Gallery Central Station
      { x: 10, z: -61.5, w: 22, d: 5.5 },
      { x: -24, z: -58.5, w: 24, d: 5.0 }
    ],
    buildings: [
      { x: -28, z: -57, w: 8.6, d: 6.8, h: 5.6, wallColor: 0xd9e1ec, roofColor: 0x0f172a, awningColor: 0x0284c7 },
      { x: -38, z: -57, w: 7.4, d: 6.6, h: 4.8, wallColor: 0xebe0cc, roofColor: 0x7c2d12, awningColor: 0xd97706 },
      { x: 30, z: -58, w: 8.4, d: 6.8, h: 5.8, wallColor: 0xcfdcd3, roofColor: 0x1e4d3b, awningColor: 0x059669 },
      { x: 40, z: -58, w: 7.6, d: 6.4, h: 5.0, wallColor: 0xe6d5c3, roofColor: 0x334155 }
    ],
    trees: [
      { x: -19, y: 0, z: -55.5, scale: 1.0 },
      { x: 8, y: 0, z: -57.0, scale: 1.05 },
      { x: 18, y: 0, z: -57.0, scale: 1.05 },
      { x: 24, y: 0, z: -56.0, scale: 1.1 },
      { x: 46, y: 0, z: -56.5, scale: 1.15 }
    ],
    lamps: [
      { x: 6, y: 0, z: -62.5 },
      { x: 16, y: 0, z: -62.5 },
      { x: -22, y: 0, z: -60.5 }
    ],
    proxyColor: 0xd1dbe8,
    proxyRoof: 0x1e293b,
    scene
  });

  return [westDistrict, southDistrict];
}

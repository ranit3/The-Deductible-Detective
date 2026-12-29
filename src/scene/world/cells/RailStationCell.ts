import * as THREE from 'three';
import type { BoundingBox2D } from '../../PlayerCharacter';
import { Textures } from '../../Textures';
import type { RailStationAnchor } from '../RailNetwork';
import { createProxySilhouette } from '../LODAndBatching';
import { CellContext, CellState, WorldCell, worldToCellCoord } from '../WorldCell';

/**
 * PHASE P1–P7 LAZY WORLD CELL: SCENIC RAILWAY STATION
 * Built strictly via the WorldCell contract:
 *  - Lazy async `load()` (never slows startup!)
 *  - Shared materials via `ctx.assets` (`AssetCache`)
 *  - Automatic collider registration/unregistration in `SpatialHash`
 *  - Ring-2 1-draw-call `createProxySilhouette()` LOD
 *  - Full GPU disposal on LRU eviction (`unload()`)
 */
export function createRailStationCell(
  anchor: RailStationAnchor,
  scene?: THREE.Scene
): WorldCell {
  const rx = -anchor.tangent.z;
  const rz = anchor.tangent.x;
  const platOffset = 4.65 * anchor.platformSide;
  const cx = anchor.trackPos.x + rx * platOffset;
  const cz = anchor.trackPos.z + rz * platOffset;
  const baseY = anchor.trackPos.y;

  // Approximate world AABB around station platform (22 m along track x 6 m deep)
  const cos = Math.abs(anchor.tangent.x);
  const sin = Math.abs(anchor.tangent.z);
  const halfX = 11.5 * cos + 3.6 * sin;
  const halfZ = 11.5 * sin + 3.6 * cos;
  const bounds = {
    minX: cx - halfX,
    maxX: cx + halfX,
    minZ: cz - halfZ,
    maxZ: cz + halfZ
  };

  let root: THREE.Group | null = null;
  let activeCtx: CellContext | null = null;
  let stationCollider: BoundingBox2D | null = null;
  const sharedKeys: string[] = [];

  const proxy = scene
    ? createProxySilhouette(bounds, 4.4, anchor.bodyColor, anchor.roofColor, `Proxy_${anchor.id}`)
    : null;
  if (proxy && scene) {
    proxy.position.y = baseY;
    scene.add(proxy);
  }

  return {
    id: anchor.id,
    label: anchor.name
      .split(' ')
      .map((w) => w[0] + w.slice(1).toLowerCase())
      .join(' '),
    cx: worldToCellCoord(cx),
    cz: worldToCellCoord(cz),
    bounds,
    activeRadius: 72,
    visibleRadius: 138,
    proxyRadius: 235,
    async load(ctx: CellContext) {
      activeCtx = ctx;
      const g = new THREE.Group();
      g.name = `Station_${anchor.id}`;
      g.position.set(cx, baseY, cz);
      g.rotation.y = anchor.heading;

      // Acquire shared materials via AssetCache so all 3 stations share GPU shaders & textures
      const trackKey = (k: string) => {
        if (!sharedKeys.includes(k)) sharedKeys.push(k);
        return k;
      };

      const stoneMat = ctx.assets.acquireMaterial(trackKey('rail_st_stone'), () =>
        Textures.buildPBRMaterial(
          { color: 0xcbd5e1, roughness: 0.84 },
          Textures.createGraniteRockTexture(4, 2),
          { normalStrength: 1.8, minRough: 0.68, maxRough: 0.94 }
        )
      );
      const ironMat = ctx.assets.acquireMaterial(trackKey('rail_st_iron'), () =>
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.78 })
      );
      const yellowLineMat = ctx.assets.acquireMaterial(trackKey('rail_st_safety'), () =>
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.62 })
      );
      const lampGlowMat = ctx.assets.acquireMaterial(trackKey('rail_st_lamp_glow'), () =>
        new THREE.MeshStandardMaterial({
          color: 0xfff7d6,
          emissive: 0xfbbf24,
          emissiveIntensity: 1.8,
          roughness: 0.18
        })
      );
      const windowGlowMat = ctx.assets.acquireMaterial(trackKey('rail_st_win_glow'), () =>
        new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0xf59e0b,
          emissiveIntensity: 1.15,
          roughness: 0.16
        })
      );
      const benchWoodMat = ctx.assets.acquireMaterial(trackKey('rail_st_wood'), () =>
        Textures.buildPBRMaterial(
          { color: 0x7c5333, roughness: 0.82 },
          Textures.createWeatheredTimberTexture(2, 1),
          { normalStrength: 1.8, minRough: 0.66, maxRough: 0.92 }
        )
      );

      // Unique per-station themed architectural materials (disposed cleanly when cell unloads)
      const bodyMat = new THREE.MeshStandardMaterial({ color: anchor.bodyColor, roughness: 0.72, metalness: 0.15 });
      const roofMat = new THREE.MeshStandardMaterial({ color: anchor.roofColor, roughness: 0.46, metalness: 0.35 });
      const accentMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(anchor.accentHex),
        emissive: new THREE.Color(anchor.accentHex),
        emissiveIntensity: 0.65,
        roughness: 0.35
      });

      // Local coordinates: Z runs along the track; local +X = (cos(h), 0, -sin(h)) = -right
      const trackSideSign = anchor.platformSide;

      // 1. Stone Platform Deck + Deep Foundation Skirt (anchors cleanly into hillside slopes)
      const foundation = new THREE.Mesh(new THREE.BoxGeometry(6.2, 5.2, 22.0), stoneMat);
      foundation.position.set(0, -1.88, 0);
      foundation.receiveShadow = true;
      g.add(foundation);

      const deckTop = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.16, 22.4), stoneMat);
      deckTop.position.set(0, 0.66, 0);
      deckTop.receiveShadow = true;
      g.add(deckTop);

      // Tactile yellow safety edge strip facing the railway track
      const safetyStrip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 22.1), yellowLineMat);
      safetyStrip.position.set(trackSideSign * 2.86, 0.75, 0);
      g.add(safetyStrip);

      // Sloped concrete ramps on both ends of the platform
      for (const endSign of [-1, 1]) {
        const ramp = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.28, 5.4), stoneMat);
        ramp.position.set(0, 0.24, endSign * 13.7);
        ramp.rotation.x = endSign * 0.135;
        ramp.receiveShadow = true;
        g.add(ramp);
      }

      // 2. Waiting Pavilion / Ticket Booth (sits on the back side of the platform)
      const backX = -trackSideSign * 1.35;
      const booth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.85, 9.2), bodyMat);
      booth.position.set(backX, 2.15, 0);
      booth.castShadow = true;
      booth.receiveShadow = true;
      g.add(booth);

      // Illuminated waiting room windows (front & back)
      for (const wz of [-2.8, 0, 2.8]) {
        const winF = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 1.85), windowGlowMat);
        winF.position.set(backX + trackSideSign * 1.62, 2.25, wz);
        g.add(winF);
        const winB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 1.85), windowGlowMat);
        winB.position.set(backX - trackSideSign * 1.62, 2.25, wz);
        g.add(winB);
      }

      // Accent cornice trim band
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.24, 21.8), roofMat);
      fascia.position.set(0.0, 4.18, 0);
      fascia.castShadow = true;
      g.add(fascia);

      const accentStrip = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.14, 21.8), accentMat);
      accentStrip.position.set(trackSideSign * 3.42, 4.18, 0);
      g.add(accentStrip);

      // Gabled / pitched canopy cap
      const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.28, 21.2), roofMat);
      ridgeCap.position.set(0, 4.44, 0);
      g.add(ridgeCap);

      // Cast-iron canopy support columns along platform
      for (const czOff of [-9.0, -4.5, 0, 4.5, 9.0]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.13, 3.45, 8), ironMat);
        col.position.set(trackSideSign * 2.15, 2.45, czOff);
        col.castShadow = true;
        g.add(col);
      }

      // 3. Large Double-Sided Crisp Station Signboard (above track-side awning)
      const signTex = Textures.createTrailSignTexture(anchor.name, anchor.subtitle, anchor.accentHex);
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: new THREE.Color(0x1f2937),
        emissiveIntensity: 0.25,
        roughness: 0.45
      });
      const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 6.2), signMat);
      signBoard.position.set(trackSideSign * 3.25, 5.0, 0);
      g.add(signBoard);

      // 4. Station Clock Post, Warm Globe Lamps, Benches & Vintage Luggage Props
      for (const lz of [-7.8, -2.2, 2.2, 7.8]) {
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), lampGlowMat);
        lamp.position.set(trackSideSign * 2.15, 3.88, lz);
        g.add(lamp);
      }

      // Wooden waiting benches
      for (const bz of [-6.8, 6.8]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.10, 2.4), benchWoodMat);
        seat.position.set(backX + trackSideSign * 0.65, 1.22, bz);
        g.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.56, 2.4), benchWoodMat);
        back.position.set(backX + trackSideSign * 0.36, 1.54, bz);
        g.add(back);
        for (const legZ of [-0.95, 0.95]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.10), ironMat);
          leg.position.set(backX + trackSideSign * 0.65, 0.96, bz + legZ);
          g.add(leg);
        }
      }

      // Standing heritage station clock
      const clockPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 2.6, 8), ironMat);
      clockPost.position.set(trackSideSign * 1.4, 2.04, 9.6);
      g.add(clockPost);
      const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 16), lampGlowMat);
      clockFace.rotation.x = Math.PI / 2;
      clockFace.position.set(trackSideSign * 1.4, 3.35, 9.6);
      g.add(clockFace);

      // Register compact ticket-booth collider in SpatialHash
      stationCollider = {
        minX: cx - (1.7 * cos + 4.7 * sin),
        maxX: cx + (1.7 * cos + 4.7 * sin),
        minZ: cz - (1.7 * sin + 4.7 * cos),
        maxZ: cz + (1.7 * sin + 4.7 * cos),
        minY: baseY + 0.5,
        maxY: baseY + 4.2
      };
      ctx.addCollider(stationCollider);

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
      if (activeCtx && stationCollider) {
        activeCtx.removeCollider(stationCollider);
        stationCollider = null;
      }
      if (root && activeCtx) {
        root.parent?.remove(root);
        activeCtx.assets.disposeObject3D(root);
        for (const key of sharedKeys) {
          activeCtx.assets.releaseMaterial(key);
        }
        sharedKeys.length = 0;
        root = null;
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

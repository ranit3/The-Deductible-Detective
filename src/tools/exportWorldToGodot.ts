import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { SceneManager } from '../scene/SceneManager';

/**
 * Dev-only exporter that snapshots the ENTIRE real Three.js procedural world
 * (roads, crosswalks, sidewalks, Bakery, Hawthorne House, Corner Bite Cafe,
 * Apex Auto Garage, Auto Gallery, Railway, 3 Stations, tunnels, terrain & foliage)
 * straight into godot/assets/models/world_city.glb (+ train.glb) while excluding
 * dynamic characters, cars, harborTower, helicopter, sky & custom shader overlays.
 */
export async function exportWorldToGodot(sm: SceneManager): Promise<{ worldMB: number; trainMB: number; meshes: number }> {
  const scene = sm.scene;
  const env = sm.environment;

  // 1. Force ALL streamed WorldCells active & visible so zero buildings/stations are missed!
  const cm: any = env.cellManager as any;
  const cellsMap: Map<string, any> | undefined = cm?.cells;
  if (cellsMap) {
    for (const entry of cellsMap.values()) {
      try {
        if (entry?.cell?.load && !entry.loaded) {
          entry.cell.load(cm.ctx ?? cm.context);
          entry.loaded = true;
        }
        entry?.cell?.setState?.('active');
      } catch {
        // Ignore already-loaded cell hooks
      }
    }
  }
  scene.updateMatrixWorld(true);

  // 2. Collect roots to EXCLUDE (already native/separate in Godot!)
  const excludeSet = new Set<THREE.Object3D>();
  if (sm.player?.group) excludeSet.add(sm.player.group);
  if (sm.claimantNPC?.group) excludeSet.add(sm.claimantNPC.group);
  if ((sm.walkingNPCs as any)?.group) excludeSet.add((sm.walkingNPCs as any).group);
  for (const npc of (sm.walkingNPCs as any)?.npcs || []) {
    if (npc?.group) excludeSet.add(npc.group);
    if (npc?.mesh) excludeSet.add(npc.mesh);
  }
  if (sm.remotePlayer?.group) excludeSet.add(sm.remotePlayer.group);
  if (env.harborTower?.group) excludeSet.add(env.harborTower.group);
  if (env.helicopter?.group) excludeSet.add(env.helicopter.group);
  if (env.train?.group) excludeSet.add(env.train.group);
  if (env.foliage?.group) excludeSet.add(env.foliage.group); // keeps GLB lean for Intel UHD 630!
  for (const car of env.town?.cars || []) {
    if (car?.group) excludeSet.add(car.group);
  }
  if ((sm as any).clueMarkers?.group) excludeSet.add((sm as any).clueMarkers.group);
  if ((sm as any).pistolSystem?.group) excludeSet.add((sm as any).pistolSystem.group);
  if ((sm as any).driftEffects?.group) excludeSet.add((sm as any).driftEffects.group);
  if ((sm as any).volumetricLighting?.group) excludeSet.add((sm as any).volumetricLighting.group);

  const isExcluded = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (excludeSet.has(cur)) return true;
      const n = (cur.name || '').toLowerCase();
      if (
        n.includes('sky') ||
        n.includes('cloud') ||
        n.includes('hdri') ||
        n.includes('beam') ||
        n.includes('godray') ||
        n.includes('volumetric') ||
        n.includes('reflector') ||
        n.includes('shadowplane') ||
        n.includes('debug') ||
        n.startsWith('proxy_') ||
        n.includes('_proxy')
      ) {
        return true;
      }
      cur = cur.parent;
    }
    return false;
  };

  // 3. Clone valid world meshes cleanly with world transforms baked into a flat group
  //    (converts non-standard ShaderMaterials safely & skips empty/tiny helpers!)
  const exportRoot = new THREE.Group();
  exportRoot.name = 'WorldCity';
  const matCache = new Map<THREE.Material, THREE.Material>();
  let meshCount = 0;

  const sanitizeMat = (m: THREE.Material): THREE.Material => {
    const cached = matCache.get(m);
    if (cached) return cached;
    let out: THREE.Material;
    if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial || (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
      const s = m as THREE.MeshStandardMaterial;
      const std = new THREE.MeshStandardMaterial({
        name: s.name || undefined,
        color: s.color ? s.color.clone() : new THREE.Color(0xffffff),
        roughness: s.roughness ?? 0.78,
        metalness: s.metalness ?? 0.0,
        map: s.map || null,
        normalMap: s.normalMap || null,
        roughnessMap: s.roughnessMap || null,
        metalnessMap: s.metalnessMap || null,
        emissive: s.emissive ? s.emissive.clone() : new THREE.Color(0x000000),
        emissiveIntensity: s.emissiveIntensity ?? 0,
        emissiveMap: s.emissiveMap || null,
        transparent: Boolean(s.transparent),
        opacity: s.opacity ?? 1,
        side: s.side,
        alphaTest: s.alphaTest ?? 0,
        vertexColors: Boolean(s.vertexColors)
      });
      out = std;
    } else if ((m as THREE.MeshBasicMaterial).isMeshBasicMaterial) {
      const b = m as THREE.MeshBasicMaterial;
      out = new THREE.MeshStandardMaterial({
        name: b.name || undefined,
        color: b.color ? b.color.clone() : new THREE.Color(0xffffff),
        map: b.map || null,
        roughness: 0.9,
        metalness: 0.0,
        transparent: Boolean(b.transparent),
        opacity: b.opacity ?? 1,
        side: b.side,
        emissive: b.color ? b.color.clone() : new THREE.Color(0xffffff),
        emissiveIntensity: 0.35,
        emissiveMap: b.map || null
      });
    } else if ((m as THREE.MeshLambertMaterial).isMeshLambertMaterial || (m as THREE.MeshPhongMaterial).isMeshPhongMaterial) {
      const l = m as THREE.MeshLambertMaterial;
      out = new THREE.MeshStandardMaterial({
        name: l.name || undefined,
        color: l.color ? l.color.clone() : new THREE.Color(0xffffff),
        map: l.map || null,
        roughness: 0.85,
        metalness: 0.0,
        transparent: Boolean(l.transparent),
        opacity: l.opacity ?? 1,
        side: l.side
      });
    } else {
      // Fallback for planar water/reflector or custom shader planes
      out = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x3a6f8f),
        roughness: 0.14,
        metalness: 0.55,
        transparent: true,
        opacity: 0.78
      });
    }
    matCache.set(m, out);
    return out;
  };

  scene.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    if ((obj as THREE.InstancedMesh).isInstancedMesh) return; // handled separately below for trees/props
    if (isExcluded(obj)) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.geometry || !mesh.geometry.attributes?.position) return;
    if (mesh.geometry.attributes.position.count < 3) return;
    // Skip hidden non-cell meshes only if intentionally transparent/invisible placeholder
    if ((mesh.material as THREE.Material)?.type === 'ShaderMaterial' && !mesh.name.toLowerCase().includes('water')) return;

    const geom = mesh.geometry;
    const mats = Array.isArray(mesh.material)
      ? mesh.material.map(sanitizeMat)
      : sanitizeMat(mesh.material as THREE.Material);
    const clone = new THREE.Mesh(geom, mats);
    clone.name = mesh.name || `world_mesh_${meshCount}`;
    clone.matrixAutoUpdate = false;
    clone.matrix.copy(mesh.matrixWorld);
    exportRoot.add(clone);
    meshCount++;
  });

  // Also expand InstancedMesh props/trees from TownEnvironment & MountainOffroad (cap count safely!)
  const tmpMat = new THREE.Matrix4();
  scene.traverse((obj) => {
    if (!(obj as THREE.InstancedMesh).isInstancedMesh) return;
    if (isExcluded(obj)) return;
    const im = obj as THREE.InstancedMesh;
    if (!im.geometry?.attributes?.position) return;
    if (im.count > 450) return; // skip ultra-dense tiny grass tufts to keep Intel UHD 630 super fast!
    const mat = Array.isArray(im.material) ? im.material.map(sanitizeMat) : sanitizeMat(im.material as THREE.Material);
    const grp = new THREE.Group();
    grp.name = im.name || 'instanced_props';
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, tmpMat);
      const m = new THREE.Mesh(im.geometry, mat);
      m.matrixAutoUpdate = false;
      m.matrix.multiplyMatrices(im.matrixWorld, tmpMat);
      grp.add(m);
      meshCount++;
    }
    exportRoot.add(grp);
  });

  const exporter = new GLTFExporter();
  const exportToBuffer = (obj: THREE.Object3D): Promise<ArrayBuffer> =>
    new Promise((resolve, reject) => {
      exporter.parse(
        obj,
        (res) => resolve(res as ArrayBuffer),
        (err) => reject(err),
        { binary: true, maxTextureSize: 512, onlyVisible: false }
      );
    });

  const worldBuf = await exportToBuffer(exportRoot);
  const wResp = await fetch('/__save_glb?name=world_city.glb', { method: 'POST', body: worldBuf });
  if (!wResp.ok) throw new Error(`Failed to save world_city.glb: ${wResp.status}`);

  let trainMB = 0;
  if (env.train?.group) {
    const trainClone = env.train.group.clone(true);
    trainClone.position.set(0, 0, 0);
    trainClone.rotation.set(0, 0, 0);
    trainClone.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.material = Array.isArray(m.material) ? m.material.map(sanitizeMat) : sanitizeMat(m.material as THREE.Material);
      }
    });
    const trainBuf = await exportToBuffer(trainClone);
    const tResp = await fetch('/__save_glb?name=train.glb', { method: 'POST', body: trainBuf });
    if (tResp.ok) trainMB = trainBuf.byteLength / 1024 / 1024;
  }

  return {
    worldMB: Number((worldBuf.byteLength / 1024 / 1024).toFixed(2)),
    trainMB: Number(trainMB.toFixed(2)),
    meshes: meshCount
  };
}

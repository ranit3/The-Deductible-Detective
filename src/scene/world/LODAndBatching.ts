import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CellBounds } from './WorldCell';

/**
 * PHASE P7: INSTANCING, STATIC MESH MERGING & RING-2 PROXY LOD HELPERS
 * Keeps draw calls flat (<= ~600 budget) as buildings, trees, and props scale up.
 */

export interface PropInstanceTransform {
  x: number;
  y: number;
  z: number;
  rotY?: number;
  scale?: number | [number, number, number];
}

/**
 * Creates a single GPU-instanced draw call for repeated static props (trees, poles, posts, crates).
 */
export function createInstancedPropBatch(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  transforms: PropInstanceTransform[],
  opts?: { name?: string; castShadow?: boolean; receiveShadow?: boolean }
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  if (opts?.name) mesh.name = opts.name;
  mesh.castShadow = opts?.castShadow ?? false;
  mesh.receiveShadow = opts?.receiveShadow ?? false;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i];
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, t.rotY ?? 0, 0);
    if (Array.isArray(t.scale)) {
      dummy.scale.set(t.scale[0], t.scale[1], t.scale[2]);
    } else {
      dummy.scale.setScalar(t.scale ?? 1);
    }
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Creates a single ultra-cheap 1-draw-call merged silhouette proxy mesh for Ring-2 (PROXY) cells.
 * Combines building footprint prism + roof cap into one BufferGeometry with vertex colours.
 */
export function createProxySilhouette(
  bounds: CellBounds,
  height: number,
  bodyColor: number,
  roofColor: number,
  name: string
): THREE.Mesh {
  const w = Math.max(0.5, bounds.maxX - bounds.minX);
  const d = Math.max(0.5, bounds.maxZ - bounds.minZ);
  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cz = (bounds.minZ + bounds.maxZ) * 0.5;

  const bodyGeo = new THREE.BoxGeometry(w, height, d).toNonIndexed();
  bodyGeo.translate(cx, height * 0.5, cz);
  const bodyCol = new THREE.Color(bodyColor);
  const bodyCount = bodyGeo.attributes.position.count;
  const bodyColors = new Float32Array(bodyCount * 3);
  for (let i = 0; i < bodyCount; i++) {
    bodyColors[i * 3] = bodyCol.r;
    bodyColors[i * 3 + 1] = bodyCol.g;
    bodyColors[i * 3 + 2] = bodyCol.b;
  }
  bodyGeo.setAttribute('color', new THREE.BufferAttribute(bodyColors, 3));

  const roofGeo = new THREE.BoxGeometry(w + 0.4, Math.min(0.9, height * 0.22), d + 0.4).toNonIndexed();
  const roofH = Math.min(0.9, height * 0.22);
  roofGeo.translate(cx, height + roofH * 0.5, cz);
  const roofCol = new THREE.Color(roofColor);
  const roofCount = roofGeo.attributes.position.count;
  const roofColors = new Float32Array(roofCount * 3);
  for (let i = 0; i < roofCount; i++) {
    roofColors[i * 3] = roofCol.r;
    roofColors[i * 3 + 1] = roofCol.g;
    roofColors[i * 3 + 2] = roofCol.b;
  }
  roofGeo.setAttribute('color', new THREE.BufferAttribute(roofColors, 3));

  const merged = mergeGeometries([bodyGeo, roofGeo], false);
  bodyGeo.dispose();
  roofGeo.dispose();
  if (!merged) {
    throw new Error(`Failed to merge proxy silhouette geometry for ${name}`);
  }
  merged.computeBoundingSphere();

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = name;
  mesh.visible = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.ignoreBullet = true;
  return mesh;
}

/**
 * Merges static non-animated child Meshes that share the exact same single Material
 * into one merged Mesh per material, returning before/after mesh counts.
 */
export function mergeStaticMeshesByMaterial(root: THREE.Group): {
  beforeMeshes: number;
  afterMeshes: number;
} {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map<THREE.Material, THREE.Mesh[]>();
  let beforeMeshes = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if (Array.isArray(mesh.material) || !mesh.geometry) return;
    if (mesh.userData?.noMerge || mesh.name) return;
    beforeMeshes++;
    let list = groups.get(mesh.material);
    if (!list) {
      list = [];
      groups.set(mesh.material, list);
    }
    list.push(mesh);
  });

  let afterMeshes = beforeMeshes;
  const relMat = new THREE.Matrix4();

  for (const [mat, meshes] of groups) {
    if (meshes.length < 2) continue;

    // Ensure compatible attribute sets (position + normal, non-indexed)
    const baked: THREE.BufferGeometry[] = [];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      relMat.multiplyMatrices(rootInv, m.matrixWorld);
      g.applyMatrix4(relMat);
      if (!g.attributes.normal) g.computeVertexNormals();
      // Keep only common position + normal + optional uv so mergeGeometries never fails on mismatched attrs
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal') {
          g.deleteAttribute(attr);
        }
      }
      baked.push(g);
    }

    const merged = mergeGeometries(baked, false);
    for (const g of baked) g.dispose();
    if (!merged) continue;

    const mergedMesh = new THREE.Mesh(merged, mat);
    mergedMesh.castShadow = meshes.some((m) => m.castShadow);
    mergedMesh.receiveShadow = meshes.some((m) => m.receiveShadow);
    root.add(mergedMesh);

    for (const m of meshes) {
      m.parent?.remove(m);
      m.geometry.dispose();
    }
    afterMeshes = afterMeshes - meshes.length + 1;
  }

  return { beforeMeshes, afterMeshes };
}

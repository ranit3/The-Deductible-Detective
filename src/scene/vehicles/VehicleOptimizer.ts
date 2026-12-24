import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SKIP_CONTAINER_NAMES = new Set([
  'smokeGroup',
  'shatterGroup',
  'windshieldShards',
  'rearShards',
  'doorFLShards',
  'doorFRShards'
]);

// Global pool so all 18 vehicles share identical static PBR material instances
// (slashes WebGL uniform/material state switches across the town).
const sharedStaticMaterials = new Map<string, THREE.Material>();

function internMaterial(sig: string, mat: THREE.Material): THREE.Material {
  if (sig.startsWith('uuid:')) return mat;
  let shared = sharedStaticMaterials.get(sig);
  if (!shared) {
    shared = mat;
    sharedStaticMaterials.set(sig, shared);
  }
  return shared;
}

function materialSignature(mat: THREE.Material): string | null {
  if (mat.transparent) return null;
  if ((mat as THREE.MeshStandardMaterial).map) return `uuid:${mat.uuid}`;
  if ((mat as THREE.MeshStandardMaterial).bumpMap) return `uuid:${mat.uuid}`;
  if ((mat as THREE.MeshStandardMaterial).normalMap) return `uuid:${mat.uuid}`;
  const m = mat as THREE.MeshStandardMaterial;
  const col = m.color ? m.color.getHexString() : 'none';
  const em = m.emissive ? m.emissive.getHexString() : 'none';
  const ei = m.emissiveIntensity ?? 0;
  const r = (Math.round((m.roughness ?? 0.5) * 20) / 20).toFixed(2);
  const met = (Math.round((m.metalness ?? 0) * 20) / 20).toFixed(2);
  const side = m.side ?? THREE.FrontSide;
  const flat = m.flatShading ? 1 : 0;
  return `std:${m.type}|${col}|${em}|${ei.toFixed(2)}|${r}|${met}|${side}|${flat}`;
}

/**
 * Recursively batches static unnamed meshes (including meshes nested inside unnamed
 * helper Groups like mirrors, door handles, grilles, quarter frames) within each
 * rigid articulated vehicle container (`carBody`, doors, hood, trunk, wheels, steer pivots).
 * Preserves every named/interactive/animated/damageable/transparent mesh verbatim.
 */
export function optimizeVehicleHierarchy(root: THREE.Group): THREE.Group {
  const rigidContainers: THREE.Object3D[] = [];
  const collectRigidContainers = (obj: THREE.Object3D) => {
    if (SKIP_CONTAINER_NAMES.has(obj.name)) return;
    rigidContainers.push(obj);
    for (let i = 0; i < obj.children.length; i++) {
      const ch = obj.children[i];
      if ((ch as THREE.Mesh).isMesh) continue;
      // Only treat NAMED child groups as separate articulated containers;
      // unnamed child groups get flattened into their nearest rigid ancestor.
      if (ch.name && ch.name.length > 0) {
        collectRigidContainers(ch);
      }
    }
  };
  collectRigidContainers(root);

  const rootInv = new THREE.Matrix4();
  const relMatrix = new THREE.Matrix4();

  for (let cIdx = 0; cIdx < rigidContainers.length; cIdx++) {
    const container = rigidContainers[cIdx];
    container.updateMatrixWorld(true);
    rootInv.copy(container.matrixWorld).invert();

    const buckets = new Map<string, {
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      meshes: THREE.Mesh[];
    }>();

    // Gather all eligible unnamed leaf meshes inside this container AND its unnamed sub-groups
    const gather = (node: THREE.Object3D) => {
      for (let i = 0; i < node.children.length; i++) {
        const ch = node.children[i];
        if ((ch as THREE.Mesh).isMesh) {
          const mesh = ch as THREE.Mesh;
          if (mesh.name && mesh.name.length > 0) continue;
          if (Array.isArray(mesh.material) || !mesh.material) continue;
          if (mesh.children && mesh.children.length > 0) continue;
          if (!mesh.geometry || !mesh.geometry.attributes?.position) continue;
          const sig = materialSignature(mesh.material);
          if (!sig) continue;

          const hasMap = Boolean((mesh.material as THREE.MeshStandardMaterial).map);
          const hasUV = hasMap && Boolean(mesh.geometry.attributes.uv);
          const hasColor = Boolean(mesh.geometry.attributes.color);
          const key = `${sig}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${hasUV ? 1 : 0}|${hasColor ? 1 : 0}`;
          let bucket = buckets.get(key);
          if (!bucket) {
            bucket = {
              mat: internMaterial(sig, mesh.material),
              castShadow: mesh.castShadow,
              receiveShadow: mesh.receiveShadow,
              meshes: []
            };
            buckets.set(key, bucket);
          }
          bucket.meshes.push(mesh);
        } else if (!ch.name || ch.name.length === 0) {
          gather(ch);
        }
      }
    };
    gather(container);

    buckets.forEach((bucket) => {
      if (bucket.meshes.length < 2) {
        // Still intern singletons to reduce material switches across vehicles
        bucket.meshes[0].material = bucket.mat;
        return;
      }

      const geos: THREE.BufferGeometry[] = [];
      for (let i = 0; i < bucket.meshes.length; i++) {
        const mesh = bucket.meshes[i];
        mesh.updateMatrixWorld(true);
        relMatrix.multiplyMatrices(rootInv, mesh.matrixWorld);

        let geo = mesh.geometry.clone();
        if (geo.index) geo = geo.toNonIndexed();
        geo.applyMatrix4(relMatrix);
        if (!geo.attributes.normal) {
          geo.computeVertexNormals();
        }
        const keep = new Set(['position', 'normal']);
        if ((bucket.mat as THREE.MeshStandardMaterial).map && geo.attributes.uv) keep.add('uv');
        if (geo.attributes.color) keep.add('color');
        for (const attrName of Object.keys(geo.attributes)) {
          if (!keep.has(attrName)) geo.deleteAttribute(attrName);
        }
        geos.push(geo);
      }

      const merged = mergeGeometries(geos, false);
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      if (!merged) return;

      for (let i = 0; i < bucket.meshes.length; i++) {
        bucket.meshes[i].parent?.remove(bucket.meshes[i]);
      }

      const mergedMesh = new THREE.Mesh(merged, bucket.mat);
      mergedMesh.castShadow = bucket.castShadow;
      mergedMesh.receiveShadow = bucket.receiveShadow;
      container.add(mergedMesh);
    });

    // Prune now-empty unnamed sub-groups
    const pruneEmpty = (node: THREE.Object3D) => {
      for (let i = node.children.length - 1; i >= 0; i--) {
        const ch = node.children[i];
        if ((ch as THREE.Mesh).isMesh) continue;
        if (ch.name && ch.name.length > 0) continue;
        pruneEmpty(ch);
        if (ch.children.length === 0) node.remove(ch);
      }
    };
    pruneEmpty(container);
  }

  return root;
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface StaticBatchOptions {
  /** Subtrees (groups or meshes) that must remain untouched (e.g., animated rigs, doors, flames). */
  excludeObjects?: Iterable<THREE.Object3D | null | undefined>;
  /** Materials whose meshes must remain untouched (e.g., dynamic cutaway walls). */
  excludeMaterials?: Iterable<THREE.Material | null | undefined>;
  /** Prefix assigned to newly created merged mesh names. */
  namePrefix?: string;
}

export interface StaticBatchResult {
  mergedSourceMeshes: number;
  createdBatches: number;
}

function getMaterialKey(mat: THREE.Material): string {
  // Fall back to UUID for custom shaders or materials with onBeforeCompile hooks
  if ((mat as THREE.ShaderMaterial).isShaderMaterial) return `uuid:${mat.uuid}`;
  if (mat.onBeforeCompile && mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
    return `uuid:${mat.uuid}`;
  }
  const m = mat as THREE.MeshStandardMaterial;
  const mapKey = (t: THREE.Texture | null | undefined) => (t ? t.uuid : '');
  const anyM = mat as unknown as {
    color?: THREE.Color;
    roughness?: number;
    metalness?: number;
    emissive?: THREE.Color;
    emissiveIntensity?: number;
    vertexColors?: boolean;
    alphaTest?: number;
    flatShading?: boolean;
  };
  return [
    mat.type,
    anyM.color ? anyM.color.getHexString() : '',
    anyM.roughness ?? '',
    anyM.metalness ?? '',
    anyM.emissive ? anyM.emissive.getHexString() : '',
    anyM.emissiveIntensity ?? '',
    mat.transparent ? 1 : 0,
    mat.opacity,
    mat.side,
    mat.depthWrite ? 1 : 0,
    mat.depthTest ? 1 : 0,
    anyM.vertexColors ? 1 : 0,
    anyM.alphaTest ?? 0,
    anyM.flatShading ? 1 : 0,
    mapKey(m.map),
    mapKey(m.normalMap),
    mapKey(m.roughnessMap),
    mapKey(m.bumpMap),
    mapKey(m.alphaMap),
    mapKey(m.emissiveMap)
  ].join('|');
}

/**
 * Safely merges static meshes inside `root` sharing the exact same material visual signature,
 * shadow flags, renderOrder, bullet-ignore flag, and vertex attribute layout.
 *
 * Cuts hundreds of tiny per-part draw calls down to a handful while preserving materials,
 * shadows, world transforms, bounding spheres (for frustum culling), and dynamic subtrees.
 */
export function batchStaticMeshes(
  root: THREE.Object3D,
  options: StaticBatchOptions = {}
): StaticBatchResult {
  return batchMeshesFromList([root], root, options);
}

/**
 * Safely merges static meshes added to `scene` from `startIndex` onwards into a single new
 * `THREE.Group` appended to `scene`, without touching earlier or excluded objects.
 */
export function batchSceneAddedMeshes(
  scene: THREE.Scene,
  startIndex: number,
  options: StaticBatchOptions = {}
): StaticBatchResult {
  const added = scene.children.slice(startIndex);
  if (added.length === 0) return { mergedSourceMeshes: 0, createdBatches: 0 };
  const target = new THREE.Group();
  target.name = `${options.namePrefix ?? 'BatchedScene'}_Group`;
  const res = batchMeshesFromList(added, target, options);
  if (res.createdBatches > 0) {
    scene.add(target);
  }
  return res;
}

function batchMeshesFromList(
  roots: THREE.Object3D[],
  targetParent: THREE.Object3D,
  options: StaticBatchOptions = {}
): StaticBatchResult {
  const excludedObjects = new Set<THREE.Object3D>();
  if (options.excludeObjects) {
    for (const o of options.excludeObjects) {
      if (o) excludedObjects.add(o);
    }
  }
  const excludedMaterials = new Set<THREE.Material>();
  if (options.excludeMaterials) {
    for (const m of options.excludeMaterials) {
      if (m) excludedMaterials.add(m);
    }
  }

  for (let r = 0; r < roots.length; r++) {
    roots[r].updateMatrixWorld(true);
  }
  targetParent.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(targetParent.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  const isExcludedSubtree = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (excludedObjects.has(cur) || cur.userData?.noBatch === true || !cur.visible) {
        return true;
      }
      if (cur === targetParent) break;
      cur = cur.parent;
    }
    return false;
  };

  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    ignoreBullet: boolean;
    meshes: THREE.Mesh[];
  }

  const buckets = new Map<string, Bucket>();

  const visit = (obj: THREE.Object3D) => {
    if (excludedObjects.has(obj) || obj.userData?.noBatch === true || !obj.visible) return;
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;

      // Never merge instanced, skinned, reflective, multi-material, or parent-with-children meshes
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) return;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
      if (mesh.children.length > 0) return;
      if (Array.isArray(mesh.material)) return;
      if (excludedMaterials.has(mesh.material)) return;
      if ((mesh as unknown as { isReflector?: boolean }).isReflector) return;
      if (isExcludedSubtree(mesh)) return;

      const geo = mesh.geometry;
      if (!geo || !geo.getAttribute('position')) return;

      const attrs = geo.attributes;
      const attrSig = [
        attrs.normal ? 'n' : '-',
        attrs.uv ? 'u' : '-',
        attrs.color ? 'c' : '-',
        attrs.uv1 ? 'u1' : '-',
        attrs.uv2 ? 'u2' : '-'
      ].join('');

      const ignoreBullet = Boolean(mesh.userData?.ignoreBullet);
      const matKey = getMaterialKey(mesh.material);
      const key = `${matKey}#${mesh.castShadow ? 1 : 0}${mesh.receiveShadow ? 1 : 0}${mesh.renderOrder}${ignoreBullet ? 1 : 0}${attrSig}`;

      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          material: mesh.material,
          castShadow: mesh.castShadow,
          receiveShadow: mesh.receiveShadow,
          renderOrder: mesh.renderOrder,
          ignoreBullet,
          meshes: []
        };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(mesh);
      return;
    }
    for (let i = 0; i < obj.children.length; i++) {
      visit(obj.children[i]);
    }
  };

  for (let r = 0; r < roots.length; r++) {
    const rt = roots[r];
    if (rt === targetParent) {
      for (let i = 0; i < rt.children.length; i++) {
        visit(rt.children[i]);
      }
    } else {
      visit(rt);
    }
  }

  let mergedSourceMeshes = 0;
  let createdBatches = 0;
  const prefix = options.namePrefix ?? 'BatchedStatic';

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    const geos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < bucket.meshes.length; i++) {
      const m = bucket.meshes[i];
      const cloned = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      relMatrix.multiplyMatrices(invRoot, m.matrixWorld);
      cloned.applyMatrix4(relMatrix);
      geos.push(cloned);
    }

    const merged = mergeGeometries(geos, false);
    for (let i = 0; i < geos.length; i++) {
      geos[i].dispose();
    }
    if (!merged) continue;

    merged.computeBoundingBox();
    merged.computeBoundingSphere();

    const batchMesh = new THREE.Mesh(merged, bucket.material);
    batchMesh.name = `${prefix}_${createdBatches}`;
    batchMesh.castShadow = bucket.castShadow;
    batchMesh.receiveShadow = bucket.receiveShadow;
    batchMesh.renderOrder = bucket.renderOrder;
    batchMesh.frustumCulled = true;
    if (bucket.ignoreBullet) {
      batchMesh.userData.ignoreBullet = true;
    }

    for (let i = 0; i < bucket.meshes.length; i++) {
      const m = bucket.meshes[i];
      m.parent?.remove(m);
    }
    targetParent.add(batchMesh);

    mergedSourceMeshes += bucket.meshes.length;
    createdBatches++;
  }

  return { mergedSourceMeshes, createdBatches };
}

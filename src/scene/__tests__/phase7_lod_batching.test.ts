import assert from 'assert';
import * as THREE from 'three';
import {
  createInstancedPropBatch,
  createProxySilhouette,
  mergeStaticMeshesByMaterial
} from '../world/LODAndBatching';

console.log('--- RUNNING PHASE P7 INSTANCING, MERGING & PROXY LOD TEST SUITE ---');

// 1. InstancedMesh batching: 50 props -> 1 draw call
const geo = new THREE.BoxGeometry(0.4, 2.0, 0.4);
const mat = new THREE.MeshBasicMaterial({ color: 0x334155 });
const transforms = Array.from({ length: 50 }, (_, i) => ({
  x: i * 2,
  y: 1,
  z: (i % 5) * 3,
  rotY: i * 0.2,
  scale: 1 + (i % 3) * 0.1
}));
const batch = createInstancedPropBatch(geo, mat, transforms, { name: 'LampPostsBatch' });
assert.strictEqual(batch.isInstancedMesh, true);
assert.strictEqual(batch.count, 50);

// 2. Static mesh merging: 20 meshes sharing 1 material -> 1 merged mesh
const group = new THREE.Group();
const sharedMat = new THREE.MeshStandardMaterial({ color: 0x64748b });
for (let i = 0; i < 20; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedMat);
  m.position.set(i * 1.5, 0.5, 0);
  group.add(m);
}
const stats = mergeStaticMeshesByMaterial(group);
assert.strictEqual(stats.beforeMeshes, 20);
assert.strictEqual(stats.afterMeshes, 1, '20 static meshes with shared material must merge into 1');
assert.strictEqual(group.children.length, 1);

// 3. Ring-2 proxy silhouette: 1 single lightweight mesh with vertex colors & hidden by default
const proxy = createProxySilhouette(
  { minX: -10, maxX: 10, minZ: -5, maxZ: 5 },
  6.0,
  0x526d5a,
  0x334155,
  'Proxy_TestHouse'
);
assert.strictEqual(proxy.isMesh, true);
assert.strictEqual(proxy.visible, false);
assert.ok(proxy.geometry.attributes.color, 'Proxy must carry vertex colours');
assert.strictEqual(proxy.userData.ignoreBullet, true);

geo.dispose();
mat.dispose();
sharedMat.dispose();
proxy.geometry.dispose();
(proxy.material as THREE.Material).dispose();

console.log(
  `✓ Instanced batch (50 -> 1), static merge (${stats.beforeMeshes} -> ${stats.afterMeshes}), ` +
  `and ring-2 proxy silhouette verified.`
);
console.log('--- ALL PHASE P7 LOD & BATCHING TESTS PASSED SUCCESSFULLY! ---');

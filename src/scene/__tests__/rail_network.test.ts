import assert from 'assert';
import * as THREE from 'three';
import { RailNetwork } from '../world/RailNetwork';
import { createRailStationCell } from '../world/cells/RailStationCell';
import { AssetCache } from '../world/AssetCache';

console.log('--- RUNNING SCENIC RAILWAY NETWORK & STATIONS TEST SUITE ---');

const scene = new THREE.Scene();
const flatGround = () => 0;
const rail = new RailNetwork(scene, flatGround);

// 1. Closed loop length & continuity
const info = rail.getDrawCallInfo();
assert.strictEqual(info.stations, 3, 'Expected exactly 3 stations (Showroom, Hillstation, Pond)');
assert.ok(info.totalLength > 550, `Expected scenic loop > 550 m, got ${info.totalLength.toFixed(1)} m`);
assert.ok(info.childMeshes <= 8, `Expected optimized <= 8 batched draw calls for whole rail loop, got ${info.childMeshes}`);

const s0 = rail.sampleAt(0);
const sEnd = rail.sampleAt(rail.totalLength);
assert.ok(s0.position.distanceTo(sEnd.position) < 0.01, 'Rail loop must close seamlessly');

// 2. Verify all 3 stations sit cleanly on target sides with non-zero clearance
const showroom = rail.stations.find((s) => s.id === 'rail_station_showroom')!;
const hill = rail.stations.find((s) => s.id === 'rail_station_hill')!;
const pond = rail.stations.find((s) => s.id === 'rail_station_pond')!;
assert.ok(showroom && hill && pond);

// Showroom station must be near Auto Gallery (x=18, z=-70, platformSide=+1 -> North/Dealership side)
assert.ok(Math.abs(showroom.trackPos.x - 18) < 4 && Math.abs(showroom.trackPos.z - (-70)) < 4);
assert.strictEqual(showroom.platformSide, 1);

// Hillstation must sit high near Eagle's Crest Overlook (x~182, y~25)
assert.ok(hill.trackPos.y > 23.5, `Expected hillstation elevated near summit, got y=${hill.trackPos.y.toFixed(2)}`);

// Pond station must sit behind Pinecrest Pond (x~6, z~92)
assert.ok(Math.abs(pond.trackPos.z - 92) < 4);

// 3. Support height returns raised deck on station platforms
const srRx = -showroom.tangent.z;
const srRz = showroom.tangent.x;
const platTestX = showroom.trackPos.x + srRx * 4.5 * showroom.platformSide;
const platTestZ = showroom.trackPos.z + srRz * 4.5 * showroom.platformSide;
const platH = rail.getSupportHeight(platTestX, platTestZ);
assert.ok(platH !== null && platH > showroom.trackPos.y + 0.65, `Expected raised platform support, got ${platH}`);

// 4. Verify lazy RailStationCell load -> proxy toggle -> collider add/remove -> GPU unload
const assets = new AssetCache();
const cols = new Set<object>();
const cell = createRailStationCell(showroom, scene);
(async () => {
  await cell.load({
    scene,
    assets,
    addCollider: (b) => cols.add(b),
    removeCollider: (b) => cols.delete(b)
  });
  assert.strictEqual(cols.size, 1, 'Station ticket-booth collider must register on load');

  const proxy = scene.getObjectByName('Proxy_rail_station_showroom');
  assert.ok(proxy, 'Proxy silhouette mesh must exist');
  cell.setState('proxy');
  assert.strictEqual(proxy.visible, true, 'Proxy must show in ring 2');
  cell.setState('active');
  assert.strictEqual(proxy.visible, false, 'Proxy must hide in active ring');

  cell.unload();
  assert.strictEqual(cols.size, 0, 'Station collider must unregister on unload');
  assert.strictEqual(assets.getStats().materials, 0, 'Shared materials must dispose when final station unloads');

  console.log(
    `✓ Rail loop verified (${info.totalLength.toFixed(0)} m, ${info.childMeshes} draw calls total, ` +
    `3 lazy stations with proxy LODs & AssetCache disposal).`
  );

  // 5. Verify ZERO buried track even over bumpy hills
  const bumpyGround = (x: number, z: number) => Math.max(0, Math.sin(x * 0.08) * 2.2 + Math.cos(z * 0.07) * 1.8);
  const hillyRail = new RailNetwork(new THREE.Scene(), bumpyGround);
  for (let d = 0; d < hillyRail.totalLength; d += 3.0) {
    const sample = hillyRail.sampleAt(d);
    const gY = bumpyGround(sample.position.x, sample.position.z);
    assert.ok(
      sample.position.y >= gY + 0.25,
      `Rail buried at d=${d.toFixed(1)} (${sample.position.x.toFixed(1)}, ${sample.position.z.toFixed(1)}): railY=${sample.position.y.toFixed(2)} < groundY=${gY.toFixed(2)}`
    );
  }
  console.log('✓ Anti-burial rail contour clamping verified across bumpy terrain.');
  console.log('--- ALL SCENIC RAILWAY TESTS PASSED SUCCESSFULLY! ---');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

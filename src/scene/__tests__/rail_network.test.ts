import assert from 'assert';
import * as THREE from 'three';
import { RailNetwork } from '../world/RailNetwork';
import { createRailStationCell } from '../world/cells/RailStationCell';
import { AssetCache } from '../world/AssetCache';
import { MountainOffroad } from '../MountainOffroad';

console.log('--- RUNNING LOW-ELEVATION SCENIC RAILWAY, TUNNEL & BRIDGE TEST SUITE ---');

// 1. Validate against REAL Pinecrest terrain (NOT just flat ground!)
const realScene = new THREE.Scene();
const mountain = new MountainOffroad(realScene);
const rail = new RailNetwork(realScene, (x, z, curY) => mountain.getGroundHeight(x, z, curY));
mountain.applyRailGradingAndTunnels(rail);

const info = rail.getDrawCallInfo();
assert.strictEqual(info.stations, 3, 'Expected exactly 3 stations (Showroom, Foothills, Pond)');
assert.ok(info.totalLength > 600, `Expected wide scenic loop > 600 m, got ${info.totalLength.toFixed(1)} m`);
assert.ok(info.tunnels >= 2, `Expected >= 2 real mountain tunnels through hills, got ${info.tunnels}`);
assert.ok(rail.maxGrade <= 0.035, `Expected realistic gentle grade <= 3.5%, got ${(rail.maxGrade * 100).toFixed(2)}%`);
assert.ok(
  rail.maxBridgeClearance <= 4.5,
  `Expected compact low-level bridges <= 4.5 m clearance (no giant viaducts!), got ${rail.maxBridgeClearance.toFixed(2)} m`
);

// Closed loop continuity
const s0 = rail.sampleAt(0);
const sEnd = rail.sampleAt(rail.totalLength);
assert.ok(s0.position.distanceTo(sEnd.position) < 0.05, 'Rail loop must close seamlessly');

// 2. Verify ALL 3 stations are FIRMLY GROUNDED (zero floating stations!)
const showroom = rail.stations.find((s) => s.id === 'rail_station_showroom')!;
const westside = rail.stations.find((s) => s.id === 'rail_station_west')!;
const pond = rail.stations.find((s) => s.id === 'rail_station_pond')!;
assert.ok(showroom && westside && pond);

for (const st of [showroom, westside, pond]) {
  const gY = mountain.getGroundHeight(st.trackPos.x, st.trackPos.z, st.trackPos.y);
  const clearance = st.trackPos.y - gY;
  assert.ok(
    clearance >= 0.15 && clearance <= 1.15,
    `Station ${st.name} must sit firmly grounded (0.15..1.15 m above terrain), got clearance=${clearance.toFixed(2)} m (railY=${st.trackPos.y.toFixed(2)}, groundY=${gY.toFixed(2)})`
  );
  console.log(
    `  Station ${st.name.padEnd(22)} railY=${st.trackPos.y.toFixed(2)}m groundY=${gY.toFixed(2)}m clearance=${clearance.toFixed(2)}m`
  );
}

// Verify all 3 stations are well spaced across the map (> 120 m straight-line apart!)
const pairs: Array<[typeof showroom, typeof showroom]> = [
  [showroom, westside],
  [showroom, pond],
  [westside, pond]
];
for (const [a, b] of pairs) {
  const dist = a.trackPos.distanceTo(b.trackPos);
  assert.ok(dist > 120, `Stations ${a.name} & ${b.name} too close: ${dist.toFixed(1)} m`);
}

// Verify Westside Central sits west of the Westside road loop facing East (+1)
assert.ok(westside.trackPos.x < -118 && Math.abs(westside.trackPos.z - (-6.5)) < 4);
assert.strictEqual(westside.platformSide, 1);

// Verify Showroom station sits beside Auto Gallery on North side (+1)
assert.ok(Math.abs(showroom.trackPos.x - 18) < 4 && Math.abs(showroom.trackPos.z - (-70)) < 4);
assert.strictEqual(showroom.platformSide, 1);

// Verify Pond station sits behind Pinecrest Pond
assert.ok(Math.abs(pond.trackPos.z - 92) < 4);

// Verify tunnel query detects interiors accurately
for (const t of rail.tunnels) {
  const mid = rail.sampleAt((t.startDist + t.endDist) * 0.5);
  assert.strictEqual(rail.isInsideTunnel(mid.position.x, mid.position.z), true, `Expected tunnel interior true for ${t.name}`);
  console.log(`  Tunnel  ${t.name.padEnd(24)} length=${(t.endDist - t.startDist).toFixed(0)}m`);
}

// Verify every open-air sample stays above ground (no buried track outside tunnels!)
for (const s of rail.getTrackSamples()) {
  if (s.inTunnel) continue;
  const gY = mountain.getGroundHeight(s.pos.x, s.pos.z, s.pos.y);
  assert.ok(
    s.pos.y >= gY - 0.12,
    `Open-air rail buried at (${s.pos.x.toFixed(1)}, ${s.pos.z.toFixed(1)}): railY=${s.pos.y.toFixed(2)} < groundY=${gY.toFixed(2)}`
  );
}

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
const cell = createRailStationCell(showroom, realScene);
(async () => {
  await cell.load({
    scene: realScene,
    assets,
    addCollider: (b) => cols.add(b),
    removeCollider: (b) => cols.delete(b)
  });
  assert.strictEqual(cols.size, 1, 'Station ticket-booth collider must register on load');

  const proxy = realScene.getObjectByName('Proxy_rail_station_showroom');
  assert.ok(proxy, 'Proxy silhouette mesh must exist');
  cell.setState('proxy');
  assert.strictEqual(proxy.visible, true, 'Proxy must show in ring 2');
  cell.setState('active');
  assert.strictEqual(proxy.visible, false, 'Proxy must hide in active ring');

  cell.unload();
  assert.strictEqual(cols.size, 0, 'Station collider must unregister on unload');
  assert.strictEqual(assets.getStats().materials, 0, 'Shared materials must dispose when final station unloads');

  console.log(
    `✓ Rail loop verified (${info.totalLength.toFixed(0)} m, ${info.tunnels} tunnels, ` +
    `maxGrade=${(rail.maxGrade * 100).toFixed(2)}%, maxBridge=${rail.maxBridgeClearance.toFixed(2)} m, ` +
    `${rail.bridgeDeckSegments} low bridge spans, ${info.childMeshes} objects).`
  );
  console.log('--- ALL LOW-ELEVATION RAILWAY & TUNNEL TESTS PASSED! ---');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

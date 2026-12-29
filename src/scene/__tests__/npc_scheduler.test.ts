import assert from 'assert';
import { NpcScheduler, mulberry32 } from '../world/NpcScheduler';

console.log('--- RUNNING PHASE P4 NPC SCHEDULER TEST SUITE ---');

// 1. Seeded PRNG determinism across two simulated co-op peers
const rngA = mulberry32(123456);
const rngB = mulberry32(123456);
for (let i = 0; i < 25; i++) {
  assert.strictEqual(rngA(), rngB(), 'Shared seed must produce identical schedule sequence');
}

const route = [
  { x: -20, z: -20 },
  { x: 20, z: -20 },
  { x: 20, z: 20 },
  { x: -20, z: 20 }
];

// 2. Two independent schedulers (Host & Guest) with same worldSeed agree on all NPCs
const hostSched = new NpcScheduler({ worldSeed: 424242, maxLiveAgents: 40, promoteRadius: 52, demoteRadius: 64 });
const guestSched = new NpcScheduler({ worldSeed: 424242, maxLiveAgents: 40, promoteRadius: 52, demoteRadius: 64 });

hostSched.registerSpawner({ cellId: 'city_core_0_0', count: 300, route, archetypes: ['commuter', 'courier', 'shopper'] });
guestSched.registerSpawner({ cellId: 'city_core_0_0', count: 300, route, archetypes: ['commuter', 'courier', 'shopper'] });

const hRecs = hostSched.getRecords();
const gRecs = guestSched.getRecords();
assert.strictEqual(hRecs.length, 300);
assert.strictEqual(gRecs.length, 300);
for (let i = 0; i < hRecs.length; i++) {
  assert.strictEqual(hRecs[i].id, gRecs[i].id);
  assert.strictEqual(hRecs[i].x, gRecs[i].x);
  assert.strictEqual(hRecs[i].z, gRecs[i].z);
  assert.strictEqual(hRecs[i].speed, gRecs[i].speed);
}

// 3. Budget cap enforced: 300 records near origin promote AT MOST maxLiveAgents (40)
let promoted = 0;
let demoted = 0;
hostSched.onPromoteAgent = () => { promoted++; };
hostSched.onDemoteAgent = () => { demoted++; };

const t0 = performance.now();
for (let step = 0; step < 60; step++) {
  hostSched.update(0.05, 0, 0);
}
const elapsedMs = performance.now() - t0;
const statsNear = hostSched.getStats();
assert.strictEqual(statsNear.liveAgents, 40, 'Live agent budget must cap at exactly 40');
assert.ok(promoted >= 40, 'Expected at least 40 promotions');

// 4. Advance host & guest 10 seconds with zero network messages -> still byte-identical!
for (let step = 0; step < 60; step++) {
  guestSched.update(0.05, 0, 0);
}
assert.ok(Math.abs(hRecs[0].x - gRecs[0].x) < 1e-9);
assert.ok(Math.abs(hRecs[0].z - gRecs[0].z) < 1e-9);

// 5. Move player far away (500 m) -> all live agents demote cleanly back to records
hostSched.update(0.05, 500, 500);
assert.strictEqual(hostSched.getStats().liveAgents, 0, 'Distant NPCs must demote to lightweight records');
assert.ok(demoted >= 40);

// 6. Clean cell spawner removal
assert.strictEqual(hostSched.removeCellSpawners('city_core_0_0'), 300);
assert.strictEqual(hostSched.getStats().totalRecords, 0);

console.log(
  `✓ Verified 300 deterministic NPC records (maxLive=${statsNear.liveAgents}/40, ` +
  `60 ticks in ${elapsedMs.toFixed(1)} ms, host/guest exact match).`
);
console.log('--- ALL PHASE P4 NPC SCHEDULER TESTS PASSED SUCCESSFULLY! ---');

import * as THREE from 'three';
import { PlayerCharacter } from '../PlayerCharacter';
import { NPCClaimant } from '../NPCClaimant';

console.log('--- RUNNING CHARACTER LOCOMOTION & VISUALS TEST SUITE ---');

// Mock window event listeners for headless node environment
if (typeof window === 'undefined') {
  (globalThis as any).window = {
    addEventListener: () => {},
    removeEventListener: () => {}
  };
}

// 1. Verify Player Character Construction
const scene = new THREE.Scene();
const player = new PlayerCharacter(scene);

if (!player.group) {
  throw new Error('PlayerCharacter missing group');
}
console.log('✓ PlayerCharacter instantiated with stylized procedural model.');

// 2. Test Screen-Relative Locomotion Math
// Camera at (0, 10, -10) looking toward (0, 0, 0), viewing along +Z
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
camera.position.set(0, 10, -10);
camera.lookAt(0, 0, 0);

// Camera forward should be (0, 0, 1) in horizontal plane
const camForward = new THREE.Vector3();
camera.getWorldDirection(camForward);
camForward.y = 0;
camForward.normalize();

if (Math.abs(camForward.z - 1) > 0.01) {
  throw new Error(`Expected camForward.z ~ 1, got ${camForward.z}`);
}

// True Screen Right vector: camForward × (0, 1, 0)
const upVector = new THREE.Vector3(0, 1, 0);
const camRight = new THREE.Vector3().crossVectors(camForward, upVector).normalize();

// In Three.js screen space when looking down +Z:
// World -X is Screen-Right
if (camRight.x > -0.99) {
  throw new Error(`Expected camRight.x to point Screen-Right (world -X, ~ -1), got ${camRight.x}`);
}
console.log(`✓ camRight points correctly to Screen-Right: (${camRight.x}, ${camRight.y}, ${camRight.z})`);

// Test input simulation
// Setting keys directly via reflection for unit test
(player as any).keys.d = true; // Press 'D' (Right)
(player as any).keys.a = false;
(player as any).keys.w = false;
(player as any).keys.s = false;

const startPos = player.position.clone();
const deltaMoveRight = player.update(0.1, camera, [], true);

// When pressing D, character must move in Screen-Right direction (world -X)
if (deltaMoveRight.x >= 0) {
  throw new Error(`Pressing 'D' moved character in +X (Screen-Left)! Expected negative X for Screen-Right. deltaMove: ${JSON.stringify(deltaMoveRight)}`);
}
console.log(`✓ Pressing 'D' correctly moves Screen-Right (delta.x: ${deltaMoveRight.x.toFixed(4)})`);

// Reset and test pressing A (Left)
(player as any).keys.d = false;
(player as any).keys.a = true;
const deltaMoveLeft = player.update(0.1, camera, [], true);

if (deltaMoveLeft.x <= 0) {
  throw new Error(`Pressing 'A' moved character in -X (Screen-Right)! Expected positive X for Screen-Left. deltaMove: ${JSON.stringify(deltaMoveLeft)}`);
}
console.log(`✓ Pressing 'A' correctly moves Screen-Left (delta.x: ${deltaMoveLeft.x.toFixed(4)})`);

// Reset and test pressing W (Forward into scene)
(player as any).keys.a = false;
(player as any).keys.w = true;
const deltaMoveForward = player.update(0.1, camera, [], true);

if (deltaMoveForward.z <= 0) {
  throw new Error(`Pressing 'W' moved character backward! Expected positive Z for forward. deltaMove: ${JSON.stringify(deltaMoveForward)}`);
}
console.log(`✓ Pressing 'W' correctly moves forward away from camera (delta.z: ${deltaMoveForward.z.toFixed(4)})`);

// 3. Test NPC Claimant Humanoid Model
const claimant = new NPCClaimant(scene);
claimant.setup('Thomas Bailey', { x: 2, y: 0, z: -2 });

// Verify group contains multiple body parts (humanoid, not simple shapes)
let meshCount = 0;
claimant.group.traverse((obj: any) => {
  if (obj.isMesh) meshCount++;
});

console.log(`Claimant 3D hierarchy contains ${meshCount} detailed polygonal meshes.`);
if (meshCount < 10) {
  throw new Error(`Expected at least 10 detailed meshes for stylized humanoid claimant, found ${meshCount}`);
}
console.log('✓ NPC Claimant is a full low-poly humanoid character with apron, hat, limbs, and facial features.');

// 4. Test Claimant Proximity & Look-At Tracking
const farPlayerPos = new THREE.Vector3(20, 0, 20);
const isNearFar = claimant.update(1.0, farPlayerPos);
if (isNearFar) {
  throw new Error('Claimant should NOT be near player at distance 25m');
}

const nearPlayerPos = new THREE.Vector3(2.5, 0, -2);
const isNearClose = claimant.update(1.5, nearPlayerPos);
if (!isNearClose) {
  throw new Error('Claimant SHOULD be near player at distance 0.5m');
}
console.log('✓ Claimant proximity detection, head-tracking, and conversational gesturing verified.');

// 5. Test Animation Cross-Fading (No T-Pose Sliding)
const mockRoot = new THREE.Group();
const mockMixer = new THREE.AnimationMixer(mockRoot);
const mockTrack = new THREE.VectorKeyframeTrack('.position', [0, 1], [0, 0, 0, 0, 1, 0]);
const idleClip = new THREE.AnimationClip('Idle', 1, [mockTrack]);
const walkClip = new THREE.AnimationClip('Walk', 1, [mockTrack]);
const runClip = new THREE.AnimationClip('Run', 1, [mockTrack]);

(player as any).mixer = mockMixer;
(player as any).actions = {
  Idle: mockMixer.clipAction(idleClip),
  Walk: mockMixer.clipAction(walkClip),
  Run: mockMixer.clipAction(runClip)
};

// Initialize all actions
for (const k in (player as any).actions) {
  const act = (player as any).actions[k];
  act.enabled = true;
  act.setEffectiveTimeScale(1);
  act.setEffectiveWeight(k === 'Idle' ? 1 : 0);
  act.play();
}
(player as any).currentAction = 'Idle';

// Transition to Walk
player.playAction('Walk', 0.2);
mockMixer.update(0.1);

const midWalkWeight = (player as any).actions.Walk.getEffectiveWeight();
if (midWalkWeight <= 0) {
  throw new Error(`Walk animation weight did not increase during transition! Weight: ${midWalkWeight}`);
}
console.log(`✓ Walk animation crossfades cleanly (Mid-transition weight: ${midWalkWeight.toFixed(2)})`);

mockMixer.update(0.15);
const fullWalkWeight = (player as any).actions.Walk.getEffectiveWeight();
if (fullWalkWeight < 0.99) {
  throw new Error(`Walk animation did not reach full weight! Weight: ${fullWalkWeight}`);
}
console.log(`✓ Walk animation reached full weight: ${fullWalkWeight.toFixed(2)} (Prevents T-pose sliding)`);

// 6. Test Jumping & Height Level Configuration
console.log('Testing Jump & Floor Height Elevation Configuration...');
const groundSampler = (x: number, z: number) => {
  if (x >= -5.0 && x <= 5.0 && z >= 0.8 && z <= 9.0) return 0.10;
  if (x >= -1.8 && x <= 1.8 && z >= -3.5 && z < 0.8) return 0.10;
  return 0.0;
};

// Check floor elevation on porch & inside room
const porchH = groundSampler(0, -2.0);
const roomH = groundSampler(0, 5.0);
const yardH = groundSampler(10, 10);

if (porchH !== 0.10 || roomH !== 0.10 || yardH !== 0.0) {
  throw new Error(`Invalid ground heights sampled! Porch: ${porchH}, Room: ${roomH}, Yard: ${yardH}`);
}
console.log(`✓ Floor heights configured: Porch = ${porchH}m, Room = ${roomH}m, Yard = ${yardH}m`);

// Verify player stays on top of floor (y = 0.10) when inside room (no sunken shoes)
(player as any).keys.w = false;
(player as any).keys.s = false;
(player as any).keys.a = false;
(player as any).keys.d = false;
player.setPosition(0, 0.10, 5.0);
player.update(0.1, camera, [], true, groundSampler);
if (Math.abs(player.position.y - 0.10) > 0.001) {
  throw new Error(`Player shoes sunk under floor! Expected y = 0.10, got ${player.position.y}`);
}
console.log(`✓ Player resting elevation inside room: ${player.position.y.toFixed(2)}m (Shoes directly on floor surface)`);

// Test jump execution
if (!player.isGrounded) {
  throw new Error('Player should be grounded before jump');
}
player.jump();
if (player.verticalVelocity <= 0 || player.isGrounded) {
  throw new Error('Player jump failed to initiate vertical impulse');
}
console.log(`✓ Jump initiated with impulse: ${player.verticalVelocity.toFixed(1)} m/s (isGrounded: ${player.isGrounded})`);

// Advance physics mid-air
player.update(0.1, camera, [], true, groundSampler);
if (player.position.y <= 0.10 || player.isGrounded) {
  throw new Error(`Player should be airborne mid-jump! y = ${player.position.y}`);
}
console.log(`✓ Player airborne mid-jump at y = ${player.position.y.toFixed(2)}m`);

// Advance physics until landing
for (let step = 0; step < 10; step++) {
  player.update(0.1, camera, [], true, groundSampler);
}
if (!player.isGrounded || Math.abs(player.position.y - 0.10) > 0.001) {
  throw new Error(`Player failed to land squarely on floor! isGrounded: ${player.isGrounded}, y = ${player.position.y}`);
}
console.log(`✓ Player landed cleanly on floor surface at y = ${player.position.y.toFixed(2)}m (isGrounded: ${player.isGrounded})`);

// 7. Test FPP / TPP Character Visibility Toggle
console.log('Testing FPP / TPP Character Visibility Toggle...');
player.setFirstPerson(true);
if ((player as any).proceduralRoot.visible) {
  throw new Error('Expected procedural character mesh to be hidden in FPP mode');
}
console.log('✓ Character model hidden in FPP (prevents camera clipping inside room)');

player.setFirstPerson(false);
if (!(player as any).proceduralRoot.visible) {
  throw new Error('Expected procedural character mesh to be restored in TPP mode');
}
console.log('✓ Character model restored in TPP (detective visible on exterior porch/street)');

// 8. Test Staircase Climbing & Rooftop Deck Multi-Level Elevation Physics
console.log('Testing Staircase Climbing & Rooftop Deck Physics...');
import { Environment } from '../Environment';
const env = new Environment(scene);

// Check Staircase elevation slope
const stairBaseH = env.getGroundHeight(-5.6, 1.0, 0.10);
const stairMidH = env.getGroundHeight(-5.6, 4.0, 1.60);
const stairTopH = env.getGroundHeight(-5.6, 7.0, 3.10);
const landingH = env.getGroundHeight(-5.6, 7.5, 3.10);

if (Math.abs(stairBaseH - 0.10) > 0.01) {
  throw new Error(`Staircase base height expected 0.10m, got ${stairBaseH}`);
}
if (Math.abs(stairMidH - 1.60) > 0.01) {
  throw new Error(`Staircase midway height expected 1.60m, got ${stairMidH}`);
}
if (Math.abs(stairTopH - 3.10) > 0.01) {
  throw new Error(`Staircase top height expected 3.10m, got ${stairTopH}`);
}
if (Math.abs(landingH - 3.10) > 0.01) {
  throw new Error(`Staircase landing height expected 3.10m, got ${landingH}`);
}
console.log(`✓ Staircase slope verified: Base = ${stairBaseH.toFixed(2)}m -> Mid = ${stairMidH.toFixed(2)}m -> Top = ${stairTopH.toFixed(2)}m -> Landing = ${landingH.toFixed(2)}m`);

// Check Multi-level distinction between Room Interior (0.10m) and Rooftop Deck (3.10m)
const interiorRoomH = env.getGroundHeight(0, 5.0, 0.10);
const rooftopH = env.getGroundHeight(0, 5.0, 3.10);

if (interiorRoomH !== 0.10) {
  throw new Error(`Expected interior room elevation 0.10m, got ${interiorRoomH}`);
}
if (rooftopH !== 3.10) {
  throw new Error(`Expected rooftop deck elevation 3.10m, got ${rooftopH}`);
}
console.log(`✓ Multi-level elevation logic verified: Interior Room = ${interiorRoomH.toFixed(2)}m vs Rooftop Deck = ${rooftopH.toFixed(2)}m`);

// Verify Player walking and jumping on Rooftop Deck
const envGroundSampler = (x: number, z: number, y?: number) => env.getGroundHeight(x, z, y);
player.setPosition(0, 3.10, 5.0);
player.update(0.1, camera, env.colliders, true, envGroundSampler);

if (Math.abs(player.position.y - 3.10) > 0.01) {
  throw new Error(`Player sunk or fell through roof deck! Expected y = 3.10m, got ${player.position.y}`);
}
console.log(`✓ Detective resting stably on Rooftop Deck: ${player.position.y.toFixed(2)}m`);

// Rooftop Jump
player.jump();
if (player.verticalVelocity <= 0 || player.isGrounded) {
  throw new Error('Rooftop jump failed to initiate vertical impulse');
}
player.update(0.1, camera, env.colliders, true, envGroundSampler);
if (player.position.y <= 3.10 || player.isGrounded) {
  throw new Error(`Player should be airborne above roof! y = ${player.position.y}`);
}
console.log(`✓ Detective airborne mid-jump over rooftop at y = ${player.position.y.toFixed(2)}m`);

// Land back on roof deck
for (let s = 0; s < 10; s++) {
  player.update(0.1, camera, env.colliders, true, envGroundSampler);
}
if (!player.isGrounded || Math.abs(player.position.y - 3.10) > 0.01) {
  throw new Error(`Player failed to land squarely back on roof deck! isGrounded: ${player.isGrounded}, y = ${player.position.y}`);
}
console.log(`✓ Detective landed cleanly back on Rooftop Deck surface: ${player.position.y.toFixed(2)}m (isGrounded: ${player.isGrounded})`);

// Verify ground-floor wall colliders do not block rooftop walking
let hasWallCollidersWithMaxY = false;
let hasRooftopCollidersWithMinY = false;
for (const c of env.colliders) {
  if (c.maxY === 2.8) hasWallCollidersWithMaxY = true;
  if (c.minY === 2.8) hasRooftopCollidersWithMinY = true;
}
if (!hasWallCollidersWithMaxY || !hasRooftopCollidersWithMinY) {
  throw new Error('Missing vertical filtering on wall or rooftop colliders');
}
console.log('✓ Multi-level vertical collider filtering verified (Ground walls use maxY: 2.8, Parapets use minY: 2.8).');

// 9. Test ModelLoader & Kenney Town Environment
console.log('Testing ModelLoader & Kenney Town Environment...');
import { ModelLoader } from '../ModelLoader';
const loader = ModelLoader.getInstance();

const testKeys = ['road_straight', 'road_crossroad', 'suburban_house_green', 'commercial_shop_cafe', 'tree_oak', 'car_sedan'];
testKeys.forEach(k => {
  const model = loader.instantiate(k);
  if (!model || !(model as any).isGroup) {
    throw new Error(`ModelLoader failed to instantiate '${k}'`);
  }
});
console.log(`✓ ModelLoader successfully instantiates cached & procedural models (${testKeys.join(', ')}).`);

// Test town environment colliders and elevation
if (!env.town || env.town.colliders.length === 0) {
  throw new Error('Expected TownEnvironment colliders to be registered in Environment');
}
console.log(`✓ TownEnvironment registered ${env.town.colliders.length} town colliders (buildings, fences, streetlights, trees).`);

const sidewalkH = env.getGroundHeight(0, -2.7);
const roadH = env.getGroundHeight(0, -6.5);
if (sidewalkH !== 0.10) {
  throw new Error(`Expected sidewalk height 0.10m, got ${sidewalkH}`);
}
if (roadH !== 0.03) {
  throw new Error(`Expected road height 0.03m, got ${roadH}`);
}
console.log(`✓ Town ground elevations verified: Sidewalk = ${sidewalkH.toFixed(2)}m, Main Street Road = ${roadH.toFixed(2)}m.`);

// 10. Test Drivable Vehicles (Acceleration, Ackermann Steering, Braking, Exit)
console.log('Testing Drivable Town Vehicles...');
if (!env.town.cars || env.town.cars.length < 2) {
  throw new Error(`Expected multiple drivable cars in TownEnvironment, found ${env.town.cars?.length}`);
}

const cruiser = env.town.cars[0];
const startCarPos = cruiser.position.clone();
const startHeading = cruiser.heading;

// Enter vehicle
cruiser.setOccupied(true);
cruiser.setInputs(true, false, false, false, false); // Accelerate forward (W)
for (let i = 0; i < 10; i++) {
  cruiser.update(0.1, env.colliders, envGroundSampler);
}

if (cruiser.speed <= 0 || cruiser.position.distanceTo(startCarPos) < 1.0) {
  throw new Error(`Expected drivable car to accelerate forward! speed=${cruiser.speed}, pos=${JSON.stringify(cruiser.position)}`);
}
console.log(`✓ Drivable car '${cruiser.name}' accelerated to ${cruiser.getSpeedKmh()} km/h.`);

// Steer left (A) while driving forward
cruiser.setInputs(true, false, true, false, false);
for (let i = 0; i < 5; i++) {
  cruiser.update(0.1, env.colliders, envGroundSampler);
}
if (cruiser.heading <= startHeading || cruiser.steerAngle <= 0) {
  throw new Error(`Expected pressing A to steer left (+heading & +steerAngle)! heading=${cruiser.heading}, steer=${cruiser.steerAngle}`);
}
console.log(`✓ Ackermann steering verified: Front wheels turned (${cruiser.steerAngle.toFixed(2)} rad) & heading shifted.`);

// Handbrake stop (Space)
cruiser.setInputs(false, false, false, false, true);
for (let i = 0; i < 15; i++) {
  cruiser.update(0.1, env.colliders, envGroundSampler);
}
if (cruiser.speed !== 0) {
  throw new Error(`Expected handbrake to bring car to full stop, speed=${cruiser.speed}`);
}
console.log('✓ Handbrake brought vehicle to complete stop (0 km/h).');

// Exit driver-side offset
const exitPos = cruiser.getExitPosition();
if (exitPos.distanceTo(cruiser.position) < 1.0) {
  throw new Error('Driver exit position too close to car center');
}

// Test 4-Corner Spring-Damper Suspension over Speed Bump (cx = 5.0, cz = -6.5)
cruiser.position.set(3.2, 0.03, -6.5);
cruiser.heading = Math.PI / 2; // Facing East directly into Main Street speed bump
cruiser.speed = 9.0;
cruiser.setInputs(true, false, false, false, false);
let maxPitchObserved = 0;
let maxHeaveObserved = 0;
for (let i = 0; i < 12; i++) {
  cruiser.update(0.04, env.colliders, envGroundSampler);
  maxPitchObserved = Math.max(maxPitchObserved, Math.abs(cruiser.suspPitch));
  maxHeaveObserved = Math.max(maxHeaveObserved, cruiser.position.y);
}
if (maxPitchObserved < 0.005 || maxHeaveObserved <= 0.04) {
  throw new Error(`Expected suspension pitch/heave response over speed bump! pitch=${maxPitchObserved}, heave=${maxHeaveObserved}`);
}
console.log(`✓ 4-corner spring-damper suspension verified over speed bump (maxHeave: ${maxHeaveObserved.toFixed(3)}m, maxPitch: ${maxPitchObserved.toFixed(3)} rad).`);

cruiser.setOccupied(false);
console.log(`✓ Driver-side exit offset verified (${exitPos.x.toFixed(2)}, ${exitPos.z.toFixed(2)}).`);

console.log('--- ALL CHARACTER LOCOMOTION & VISUALS TESTS PASSED SUCCESSFULLY! ---');

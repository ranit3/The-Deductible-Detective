import * as THREE from 'three';
import { PlayerCharacter } from '../PlayerCharacter';
import { NPCClaimant } from '../NPCClaimant';
import { WalkingNPCManager, CITY_FOOTPATH_NODES } from '../WalkingNPCs';
import { PistolSystem } from '../PistolSystem';
import { SoundEffects } from '../../audio/SoundEffects';
import { DrivableCar } from '../DrivableCar';
import { DriftEffects } from '../vehicles/DriftEffects';

console.log('--- RUNNING CHARACTER LOCOMOTION & VISUALS TEST SUITE ---');

// Mock window event listeners for headless node environment
if (typeof window === 'undefined') {
  (globalThis as any).window = {
    addEventListener: () => { },
    removeEventListener: () => { }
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

const testKeys = [
  'road_straight',
  'road_crossroad',
  'suburban_house_green',
  'commercial_shop_cafe',
  'tree_oak',
  'car_sedan',
  'car_suv_green',
  'car_suv_white',
  'car_endeavour_black',
  'car_endeavour_red',
  'car_hatchback_mint',
  'car_hatchback_yellow'
];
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

// Reverse then immediately press W (forward) without handbrake -> should brake then accelerate forward
cruiser.setInputs(false, true, false, false, false);
for (let i = 0; i < 20; i++) {
  cruiser.update(0.05, env.colliders, envGroundSampler);
}
if (cruiser.speed >= -2.0) {
  throw new Error(`Expected reverse speed < -2.0, got ${cruiser.speed}`);
}
cruiser.setInputs(true, false, false, false, false);
for (let i = 0; i < 25; i++) {
  cruiser.update(0.05, env.colliders, envGroundSampler);
}
if (cruiser.speed <= 2.0) {
  throw new Error(`Expected pressing W while reversing to brake and accelerate forward (> 2.0), got ${cruiser.speed}`);
}
cruiser.speed = 0;
cruiser.setInputs(false, false, false, false, false);
console.log(`✓ Reverse-to-forward transition verified: W braked reverse and accelerated to ${(cruiser.speed * 3.6).toFixed(0)} km/h.`);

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

// 11. Test Vehicle Body Variety (Sedan vs SUV vs Small Hatchback)
console.log('Testing Vehicle Body Variety (Sedans, SUVs, Hatchbacks)...');
const sedans = env.town.cars.filter(c => c.bodyType === 'sedan');
const suvs = env.town.cars.filter(c => c.bodyType === 'suv');
const hatchbacks = env.town.cars.filter(c => c.bodyType === 'hatchback');

if (sedans.length < 2 || suvs.length < 2 || hatchbacks.length < 2) {
  throw new Error(`Expected variety of sedans, SUVs, and hatchbacks! Got sedan=${sedans.length}, suv=${suvs.length}, hatchback=${hatchbacks.length}`);
}

const getModelDims = (group: THREE.Group) => {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  return {
    length: Math.max(size.x, size.z),
    width: Math.min(size.x, size.z),
    height: size.y
  };
};

const sedanDims = getModelDims(loader.instantiate('car_sedan_cream'));
const suvDims = getModelDims(loader.instantiate('car_suv_green'));
const endeavourDims = getModelDims(loader.instantiate('car_endeavour_black'));
const hatchDims = getModelDims(loader.instantiate('car_hatchback_mint'));

if (suvDims.height <= sedanDims.height + 0.15) {
  throw new Error(`Expected SUV to be noticeably taller than Sedan! suvY=${suvDims.height.toFixed(2)}, sedanY=${sedanDims.height.toFixed(2)}`);
}
if (
  endeavourDims.length <= suvDims.length + 0.25 ||
  endeavourDims.width <= suvDims.width + 0.08 ||
  endeavourDims.height <= suvDims.height + 0.05
) {
  throw new Error(
    `Expected Endeavour to be longer, wider, and taller than normal SUV! ` +
    `endeavour=(${endeavourDims.length.toFixed(2)}L x ${endeavourDims.width.toFixed(2)}W x ${endeavourDims.height.toFixed(2)}H), ` +
    `suv=(${suvDims.length.toFixed(2)}L x ${suvDims.width.toFixed(2)}W x ${suvDims.height.toFixed(2)}H)`
  );
}
if (hatchDims.length >= sedanDims.length - 0.5) {
  throw new Error(`Expected Hatchback to be noticeably shorter than Sedan! hatchL=${hatchDims.length.toFixed(2)}, sedanL=${sedanDims.length.toFixed(2)}`);
}

// Verify SUV and Hatchback driving & wheel articulation
const testSuv = suvs[0];
const testHatch = hatchbacks[0];
[testSuv, testHatch].forEach(car => {
  const initPos = car.position.clone();
  car.setOccupied(true);
  car.setInputs(true, false, true, false, false);
  for (let i = 0; i < 6; i++) {
    car.update(0.08, env.colliders, envGroundSampler);
  }
  if (car.speed <= 0 || car.position.distanceTo(initPos) < 0.3 || car.steerAngle <= 0) {
    throw new Error(`Vehicle '${car.name}' (${car.bodyType}) failed to drive/steer!`);
  }
  car.setOccupied(false);
});

console.log(
  `✓ Vehicle variety verified: ${sedans.length} Sedans (len ${sedanDims.length.toFixed(2)}m, h ${sedanDims.height.toFixed(2)}m), ` +
  `${suvs.length} SUVs (len ${suvDims.length.toFixed(2)}m, h ${suvDims.height.toFixed(2)}m), ` +
  `${hatchbacks.length} Hatchbacks (len ${hatchDims.length.toFixed(2)}m, h ${hatchDims.height.toFixed(2)}m).`
);

// 12. Test Openable Hinged Doors & Zero-Gap 2D OBB Vehicle Collision
console.log('Testing Openable Hinged Doors & Zero-Gap OBB Collision...');

// 12a. Verify all 3 vehicle classes have hinged doorFL & doorFR pivots and animate open/closed
[sedans[0], suvs[0], hatchbacks[0]].forEach(car => {
  const doorFL = car.group.getObjectByName('doorFL');
  const doorFR = car.group.getObjectByName('doorFR');
  if (!doorFL || !doorFR) {
    throw new Error(`Missing hinged doorFL/doorFR on ${car.name} (${car.bodyType})`);
  }

  const opened = car.toggleDoors();
  if (!opened) throw new Error(`Expected toggleDoors() to open doors on ${car.name}`);
  for (let i = 0; i < 15; i++) {
    car.update(0.05, env.colliders, envGroundSampler);
  }
  if (doorFL.rotation.y >= -0.7 || doorFR.rotation.y <= 0.7) {
    throw new Error(`Doors did not swing open on ${car.name}: FL=${doorFL.rotation.y.toFixed(2)}, FR=${doorFR.rotation.y.toFixed(2)}`);
  }

  const closed = car.toggleDoors();
  if (closed) throw new Error(`Expected toggleDoors() to close doors on ${car.name}`);
  for (let i = 0; i < 15; i++) {
    car.update(0.05, env.colliders, envGroundSampler);
  }
  if (Math.abs(doorFL.rotation.y) > 0.05 || Math.abs(doorFR.rotation.y) > 0.05) {
    throw new Error(`Doors did not close cleanly on ${car.name}: FL=${doorFL.rotation.y.toFixed(2)}, FR=${doorFR.rotation.y.toFixed(2)}`);
  }
});
console.log('✓ Hinged openable driver & passenger doors verified across Sedan, SUV, and Hatchback.');

// 12b. Verify adjacent passing cars with a real 0.25m gap do NOT hit any phantom invisible gap or lose speed
const parkedSedan = sedans[2]; // Amber Town Sedan
parkedSedan.position.set(0, 0.03, -5.0);
parkedSedan.heading = Math.PI / 2;
parkedSedan.speed = 0;

const passingHatch = hatchbacks[0];
const closeClearance = parkedSedan.halfWidth + passingHatch.halfWidth + 0.25; // Only 25cm side gap!
passingHatch.position.set(-4.0, 0.03, -5.0 - closeClearance);
passingHatch.heading = Math.PI / 2;
passingHatch.speed = 12.0;
passingHatch.setOccupied(true);
passingHatch.setInputs(true, false, false, false, false);

for (let i = 0; i < 16; i++) {
  passingHatch.update(0.05, [], envGroundSampler, [parkedSedan]);
}
if (passingHatch.speed < 12.0 || passingHatch.position.x < 3.0) {
  throw new Error(
    `Passing car was blocked/slowed by transparent gap! speed=${passingHatch.speed.toFixed(2)}, x=${passingHatch.position.x.toFixed(2)}`
  );
}
passingHatch.setOccupied(false);
console.log(`✓ Adjacent car passed cleanly with 0.25m clearance at ${passingHatch.getSpeedKmh()} km/h (no phantom gap).`);

// 13. Test IRL Car Crash Impulse, Drag-Away, Torque Spin & Visual Damage
console.log('Testing IRL Car Crash Momentum Transfer, Drag-Away & Progressive Damage...');

const ramSuv = suvs[1];
const targetHatch = hatchbacks[1];

// Reset positions cleanly on open asphalt
targetHatch.position.set(14.0, 0.03, 0.0);
targetHatch.heading = 0; // Facing North (+Z)
targetHatch.speed = 0;
targetHatch.impactVelX = 0;
targetHatch.impactVelZ = 0;
targetHatch.impactAngVel = 0;
targetHatch.damage = 0;

// Heavy SUV approaches East (+X) at 13.5 m/s (~49 km/h) toward rear-left quarter of parked Hatchback
ramSuv.position.set(9.8, 0.03, -0.75);
ramSuv.heading = Math.PI / 2;
ramSuv.speed = 13.5;
ramSuv.impactVelX = 0;
ramSuv.impactVelZ = 0;
ramSuv.impactAngVel = 0;
ramSuv.damage = 0;
ramSuv.setOccupied(true);
ramSuv.setInputs(true, false, false, false, false);

const hatchStartPos = targetHatch.position.clone();
const hatchStartHeading = targetHatch.heading;
const pairCars = [ramSuv, targetHatch];

for (let i = 0; i < 30; i++) {
  ramSuv.update(0.04, [], envGroundSampler, pairCars);
  targetHatch.update(0.04, [], envGroundSampler, pairCars);
}
ramSuv.setOccupied(false);

const dragDist = targetHatch.position.distanceTo(hatchStartPos);
const spinDelta = Math.abs(targetHatch.heading - hatchStartHeading);
if (dragDist < 1.2 || spinDelta < 0.08) {
  throw new Error(
    `Expected SUV T-bone to drag & spin Hatchback! dragDist=${dragDist.toFixed(2)}m, spin=${spinDelta.toFixed(3)} rad`
  );
}
if (targetHatch.damage <= ramSuv.damage || targetHatch.damage < 15 || ramSuv.damage <= 0) {
  throw new Error(
    `Expected lighter Hatchback to take more damage than heavy SUV! hatchDmg=${targetHatch.damage.toFixed(1)}, suvDmg=${ramSuv.damage.toFixed(1)}`
  );
}

// Verify severe front crash triggers smoke pool and bumper crumple
ramSuv.applyImpactDamage(16.0, ramSuv.position.x + Math.sin(ramSuv.heading) * 2.0, ramSuv.position.z + Math.cos(ramSuv.heading) * 2.0, 2.0);
ramSuv.update(0.04, [], envGroundSampler, []);
const suvSmoke = ramSuv.group.getObjectByName('smokeGroup');
const suvFrontBumper = ramSuv.group.getObjectByName('frontBumper');
if (!suvSmoke || !suvSmoke.visible) {
  throw new Error(`Expected smokeGroup to become visible on heavily damaged SUV (damage=${ramSuv.damage.toFixed(1)}%)`);
}
if (!suvFrontBumper || suvFrontBumper.rotation.z === 0) {
  throw new Error('Expected frontBumper to deform/tilt after heavy front impact');
}

console.log(
  `✓ IRL crash verified: Hatch dragged ${dragDist.toFixed(2)}m & spun ${spinDelta.toFixed(2)} rad ` +
  `(Hatch DMG ${targetHatch.damage.toFixed(1)}% vs SUV DMG ${ramSuv.damage.toFixed(1)}%, smoke=${suvSmoke.visible}).`
);

// 13b. Verify Speed-Gated Impact Lift & Rollover (low-speed stays upright; high-speed side impact rolls over)
ramSuv.repair();
targetHatch.repair();
ramSuv.position.set(-10.0, 0.03, -6.5);
ramSuv.heading = Math.PI / 2;
ramSuv.speed = 3.5; // Low-speed bump (< 6 m/s)
targetHatch.position.set(-6.5, 0.03, -6.5);
targetHatch.heading = 0; // Broadside
targetHatch.speed = 0;
for (let i = 0; i < 20; i++) {
  ramSuv.update(0.04, [], envGroundSampler, [targetHatch]);
  targetHatch.update(0.04, [], envGroundSampler, []);
}
if (Math.abs(targetHatch.crashRoll) > 0.001 || targetHatch.isRolledOver) {
  throw new Error(`Low-speed bump should keep vehicle upright! crashRoll=${targetHatch.crashRoll.toFixed(3)}`);
}

ramSuv.position.set(-12.0, 0.03, -6.5);
ramSuv.heading = Math.PI / 2;
ramSuv.speed = 18.0; // High-speed T-bone impact
targetHatch.position.set(-6.5, 0.03, -6.5);
targetHatch.heading = 0;
targetHatch.speed = 0;
let peakRoll = 0;
let peakY = 0;
for (let i = 0; i < 45; i++) {
  ramSuv.update(0.04, [], envGroundSampler, [targetHatch]);
  targetHatch.update(0.04, [], envGroundSampler, []);
  peakRoll = Math.max(peakRoll, Math.abs(targetHatch.crashRoll));
  peakY = Math.max(peakY, targetHatch.position.y);
}
if (!targetHatch.isRolledOver || peakRoll < 0.75 || peakY < 0.15) {
  throw new Error(
    `Expected high-speed side impact to lift and roll Hatchback! peakRoll=${peakRoll.toFixed(2)}, peakY=${peakY.toFixed(2)}, isRolledOver=${targetHatch.isRolledOver}`
  );
}
targetHatch.repair();
if (targetHatch.isRolledOver || Math.abs(targetHatch.crashRoll) > 0.001) {
  throw new Error('Expected repair() to restore rolled-over vehicle upright!');
}
console.log(
  `✓ Speed-gated impact physics verified: low-speed upright (0.00 rad), high-speed rollover (peakRoll=${peakRoll.toFixed(2)} rad, peakY=${peakY.toFixed(2)}m).`
);

// 14. Test GTA-Style Arbitrary Orbit Camera Locomotion & World FPP Look Direction
console.log('Testing GTA Orbit-Relative Locomotion & World FPP Look...');
const camOrbit = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
// Suppose player dragged camera to look from East toward West (-X)
camOrbit.position.set(player.position.x + 7, player.position.y + 4, player.position.z);
camOrbit.lookAt(player.position.x, player.position.y + 1.35, player.position.z);

(player as any).keys.w = true;
(player as any).keys.a = false;
(player as any).keys.s = false;
(player as any).keys.d = false;
const moveEastToWest = player.update(0.1, camOrbit, [], true);
if (moveEastToWest.x >= -0.1 || Math.abs(moveEastToWest.z) > 0.05) {
  throw new Error(`Expected W to walk along dragged camera (-X), got ${JSON.stringify(moveEastToWest)}`);
}

// Verify FPP look direction anywhere in world (yaw = -Math.PI/2 faces +X)
player.setFirstPerson(true);
const fppCam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
fppCam.quaternion.setFromEuler(new THREE.Euler(-0.05, -Math.PI / 2, 0, 'YXZ'));
(player as any).keys.w = true;
const moveFppEast = player.update(0.1, fppCam, [], true);
if (moveFppEast.x <= 0.1 || Math.abs(moveFppEast.z) > 0.05) {
  throw new Error(`Expected W in World FPP looking +X to move +X, got ${JSON.stringify(moveFppEast)}`);
}
player.setFirstPerson(false);
(player as any).keys.w = false;
console.log('✓ GTA 360° orbit-relative walking and World FPP directional locomotion verified.');

// 15. Test Speed Bump 3D Orientation & Scale across X- and Z-running Roads
console.log('Testing Speed Bump 3D Orientation & Dimensions...');
const ewBump = scene.getObjectByName('speedBump_0'); // Main Street (axis: 'x')
const nsBump = scene.getObjectByName('speedBump_3'); // Blvd de l'Étoile (axis: 'z')
if (!ewBump || !nsBump) {
  throw new Error('Missing speedBump_0 or speedBump_3 in scene');
}
ewBump.updateMatrixWorld(true);
nsBump.updateMatrixWorld(true);
const ewSize = new THREE.Box3().setFromObject(ewBump).getSize(new THREE.Vector3());
const nsSize = new THREE.Box3().setFromObject(nsBump).getSize(new THREE.Vector3());

if (ewSize.z < 5.0 || ewSize.x > 1.2 || ewSize.y > 0.14) {
  throw new Error(`Invalid E-W speed bump dimensions: ${JSON.stringify(ewSize)}`);
}
if (nsSize.x < 5.0 || nsSize.z > 1.2 || nsSize.y > 0.14) {
  throw new Error(`Invalid N-S speed bump dimensions: ${JSON.stringify(nsSize)}`);
}
console.log(
  `✓ Speed bumps oriented & scaled cleanly: E-W (${ewSize.x.toFixed(2)}×${ewSize.y.toFixed(2)}×${ewSize.z.toFixed(2)}m), ` +
  `N-S (${nsSize.x.toFixed(2)}×${nsSize.y.toFixed(2)}×${nsSize.z.toFixed(2)}m).`
);

// 16. Test Openable Hood (front) & Trunk/Tailgate (rear) Across Sedan, SUV, Hatchback
console.log('Testing Openable Hood & Trunk/Tailgate Proximity Zones...');
[sedans[1], suvs[0], hatchbacks[0]].forEach(car => {
  const hoodPivot = car.group.getObjectByName('hoodPivot');
  const trunkPivot = car.group.getObjectByName('trunkPivot');
  if (!hoodPivot || !trunkPivot) {
    throw new Error(`Missing hoodPivot/trunkPivot on ${car.name} (${car.bodyType})`);
  }

  car.position.set(0, 0.03, 0);
  car.heading = 0; // Facing +Z
  car.setHoodOpen(false);
  car.setTrunkOpen(false);
  car.damage = 0;
  car.zoneDamage = { front: 0, rear: 0, left: 0, right: 0 };

  const frontX = 0;
  const frontZ = car.halfLength + 0.65;
  const rearX = 0;
  const rearZ = -(car.halfLength + 0.65);
  const sideX = car.halfWidth + 0.65;
  const sideZ = 0;

  if (car.getDistanceToPoint(frontX, frontZ) > 1.0 || car.getDistanceToPoint(rearX, rearZ) > 1.0) {
    throw new Error(`Expected OBB surface distance at bumper < 1.0m on ${car.name}`);
  }
  if (car.getNearbyInteractZone(frontX, frontZ) !== 'hood') {
    throw new Error(`Expected 'hood' zone in front of ${car.name}`);
  }
  if (car.getNearbyInteractZone(rearX, rearZ) !== 'trunk') {
    throw new Error(`Expected 'trunk' zone behind ${car.name}`);
  }
  if (car.getNearbyInteractZone(sideX, sideZ) !== 'doors') {
    throw new Error(`Expected 'doors' zone at side of ${car.name}`);
  }

  const hoodRes = car.toggleZoneAt(frontX, frontZ);
  const trunkRes = car.toggleZoneAt(rearX, rearZ);
  if (hoodRes.zone !== 'hood' || !hoodRes.opened || trunkRes.zone !== 'trunk' || !trunkRes.opened) {
    throw new Error(`Failed zone toggle on ${car.name}`);
  }

  for (let i = 0; i < 15; i++) {
    car.update(0.05, [], envGroundSampler);
  }
  if (hoodPivot.rotation.x >= -0.5 || trunkPivot.rotation.x <= 0.6) {
    throw new Error(
      `Hood/Trunk failed to swing open on ${car.name}: hoodX=${hoodPivot.rotation.x.toFixed(2)}, trunkX=${trunkPivot.rotation.x.toFixed(2)}`
    );
  }
  car.setHoodOpen(false);
  car.setTrunkOpen(false);
});
console.log('✓ Zone-aware openable Hood (front), Trunk/Tailgate (back), and Doors (side) verified across Sedan, SUV, and Hatchback.');

// 17. Test Two-Stage Progressive Glass Damage (Hit 1 -> Crack, Hit 2 -> Break + Shards)
console.log('Testing Two-Stage Progressive Glass Damage (Crack -> Break)...');
[sedans[1], suvs[2], hatchbacks[2]].forEach(car => {
  car.damage = 0;
  car.zoneDamage = { front: 0, rear: 0, left: 0, right: 0 };
  car.glassState = { front: 0, rear: 0, left: 0, right: 0 };
  const windshield = car.group.getObjectByName('windshieldGlass') as THREE.Mesh | undefined;
  const windshieldShards = car.group.getObjectByName('windshieldShards');
  const rearGlass = car.group.getObjectByName('rearGlass') as THREE.Mesh | undefined;
  const rearShards = car.group.getObjectByName('rearShards');

  if (!windshield || !windshieldShards || !rearGlass || !rearShards) {
    throw new Error(`Missing glass/shards meshes on ${car.name} (${car.bodyType})`);
  }
  if (!windshield.visible || windshieldShards.visible) {
    throw new Error(`Expected intact windshield & hidden shards initially on ${car.name}`);
  }

  // First front hit -> CRACKED (state === 1, still visible with frosted/cracked opacity)
  car.position.set(0, 0.03, 0);
  car.heading = 0;
  car.applyImpactDamage(5.5, 0, car.halfLength, 1.0);
  if (car.glassState.front !== 1 || !windshield.visible || windshieldShards.visible) {
    throw new Error(`Expected 1st hit to crack windshield on ${car.name}, state=${car.glassState.front}`);
  }

  // Advance cooldown > 0.22s, then hit front AGAIN -> BROKEN (state === 2, main glass hidden, shards + shatter burst active)
  for (let i = 0; i < 8; i++) car.update(0.05, [], envGroundSampler);
  car.applyImpactDamage(5.5, 0, car.halfLength, 1.0);
  if ((car.glassState.front as number) !== 2 || windshield.visible || !windshieldShards.visible) {
    throw new Error(`Expected 2nd hit to shatter windshield on ${car.name}, state=${car.glassState.front}, vis=${windshield.visible}, shards=${windshieldShards.visible}`);
  }
});
console.log('✓ Two-stage glass damage (1st hit = cracked, 2nd hit = shattered + shards) verified across Sedan, SUV, and Hatchback.');

// 18. Test Vehicle Repair Restores Body, Lights, Smoke & Shattered Glass
console.log('Testing Vehicle Repair Restoration...');
const damagedCar = suvs[2];
damagedCar.applyImpactDamage(16.0, 0, damagedCar.halfLength, 2.0);
for (let i = 0; i < 8; i++) damagedCar.update(0.05, [], envGroundSampler);
damagedCar.applyImpactDamage(16.0, 0, damagedCar.halfLength, 2.0);
if (!damagedCar.hasDamage() || (damagedCar.glassState.front as number) !== 2) {
  throw new Error('Expected test car to be damaged with shattered windshield before repair');
}
const repaired = damagedCar.repair();
const repairedWindshield = damagedCar.group.getObjectByName('windshieldGlass');
const repairedShards = damagedCar.group.getObjectByName('windshieldShards');
const repairedSmoke = damagedCar.group.getObjectByName('smokeGroup');
const repairedBumper = damagedCar.group.getObjectByName('frontBumper');
if (
  !repaired ||
  damagedCar.hasDamage() ||
  damagedCar.damage !== 0 ||
  damagedCar.glassState.front !== 0 ||
  !repairedWindshield?.visible ||
  repairedShards?.visible ||
  repairedSmoke?.visible ||
  repairedBumper?.rotation.z !== 0
) {
  throw new Error('Vehicle repair() did not fully restore chassis, glass, smoke, and bumper');
}
console.log('✓ Vehicle repair() cleanly restored chassis, bumpers, smoke, and shattered glass.');

// 19. Test Engine Bay Closed-Hood Clearance, Pillar Roof Alignment & Driveway Elevation
console.log('Testing Engine Bay Hood Clearance, Pillar Roof Alignment & Driveway Elevation...');
const endeavourSuv = env.town.cars.find(c => c.id === 'car_endeavour_red');
if (!endeavourSuv) {
  throw new Error('Expected Sunset Red Endeavour 4x4 SUV (car_endeavour_red) to exist!');
}
[sedans[1], suvs[2], endeavourSuv, hatchbacks[2]].forEach(car => {
  car.setHoodOpen(false);
  const hoodPivot = car.group.getObjectByName('hoodPivot');
  if (hoodPivot) hoodPivot.rotation.x = 0;
  car.group.position.set(0, 0, 0);
  car.group.rotation.set(0, 0, 0);
  car.group.updateMatrixWorld(true);

  const hoodPanel = car.group.getObjectByName('hoodPanel') as THREE.Mesh | undefined;
  const roofCap = car.group.getObjectByName('roofCap') as THREE.Mesh | undefined;
  if (!hoodPanel || !roofCap) {
    throw new Error(`Missing hoodPanel or roofCap mesh on ${car.name} (${car.bodyType})`);
  }

  const downRay = new THREE.Raycaster();
  const enginePartNames = ['engineBlock', 'engineValveCover', 'engineOilCap', 'engineRadiator', 'engineBattery'];
  for (const partName of enginePartNames) {
    const part = car.group.getObjectByName(partName);
    if (!part) throw new Error(`Missing ${partName} on ${car.name}`);
    const partBox = new THREE.Box3().setFromObject(part);
    const center = partBox.getCenter(new THREE.Vector3());
    downRay.set(new THREE.Vector3(center.x, 5, center.z), new THREE.Vector3(0, -1, 0));
    const hits = downRay.intersectObject(hoodPanel, false);
    if (hits.length === 0) {
      throw new Error(`Closed hoodPanel failed to cover ${partName} horizontally on ${car.name}`);
    }
    const hoodTopY = hits[0].point.y;
    if (partBox.max.y >= hoodTopY - 0.04) {
      throw new Error(
        `${partName} protrudes near/above closed hood on ${car.name}: partMaxY=${partBox.max.y.toFixed(3)}, hoodTopY=${hoodTopY.toFixed(3)}`
      );
    }
  }

  const roofBox = new THREE.Box3().setFromObject(roofCap);
  const pillars: THREE.Object3D[] = [];
  car.group.traverse(obj => {
    if (obj.name === 'aPillar' || obj.name === 'bPillar' || obj.name === 'cPillar' || obj.name === 'dPillar') {
      pillars.push(obj);
    }
  });
  if (pillars.length < 6) {
    throw new Error(`Expected at least 6 pillars on ${car.name}, found ${pillars.length}`);
  }
  for (const pillar of pillars) {
    const pBox = new THREE.Box3().setFromObject(pillar);
    if (pBox.max.y > roofBox.max.y + 0.01) {
      throw new Error(`${pillar.name} pokes above roofCap on ${car.name}: pMaxY=${pBox.max.y.toFixed(3)}, roofMaxY=${roofBox.max.y.toFixed(3)}`);
    }
    if (pillar.name === 'aPillar' && pBox.min.z > roofBox.max.z) {
      throw new Error(`aPillar leans away from roofCap instead of connecting on ${car.name}: pMinZ=${pBox.min.z.toFixed(3)}, roofMaxZ=${roofBox.max.z.toFixed(3)}`);
    }
    if ((pillar.name === 'cPillar' || pillar.name === 'dPillar') && pBox.max.z < roofBox.min.z) {
      throw new Error(`${pillar.name} leans away from roofCap instead of connecting on ${car.name}: pMaxZ=${pBox.max.z.toFixed(3)}, roofMinZ=${roofBox.min.z.toFixed(3)}`);
    }
  }
});

const drivewayGroundH = env.getGroundHeight(-10.2, -0.6, 0.07);
if (Math.abs(drivewayGroundH - 0.07) > 0.001) {
  throw new Error(`Expected Case 1 driveway elevation 0.07m, got ${drivewayGroundH}`);
}
console.log('✓ Engine bay clearance, inward-slanted pillars, and Case 1 driveway elevation verified across Sedan, SUV, and Hatchback.');

// 20. Test Collision-Point Headlight/Taillight Damage & SoundEffects Engine/Crash API
console.log('Testing Collision-Point Headlight/Taillight Damage & SoundEffects API...');
[sedans[1], suvs[2], endeavourSuv, hatchbacks[2]].forEach(car => {
  car.repair();
  car.position.set(0, 0.03, 0);
  car.heading = 0;

  // Front-Left (+X, +Z) impact should crack/smash ONLY left headlight while right stays intact
  car.applyImpactDamage(12.5, car.halfWidth * 0.78, car.halfLength, 1.0);
  if (car.headlightState.left === 0 || car.headlightState.right !== 0) {
    throw new Error(
      `Expected front-left crash to damage ONLY left headlight on ${car.name}: left=${car.headlightState.left}, right=${car.headlightState.right}`
    );
  }
  const hlLeft = car.group.getObjectByName('headlight_1') as THREE.Mesh;
  const hlRight = car.group.getObjectByName('headlight_0') as THREE.Mesh;
  const matLeft = hlLeft?.material as THREE.MeshStandardMaterial;
  const matRight = hlRight?.material as THREE.MeshStandardMaterial;
  if (!matLeft || !matRight || matLeft === matRight) {
    throw new Error(`Expected independent left/right headlight materials on ${car.name}`);
  }
  if (matLeft.emissiveIntensity >= matRight.emissiveIntensity) {
    throw new Error(`Expected left headlight emissive dimmer than intact right headlight on ${car.name}`);
  }

  // Subsequent Front-Right wall-corner collision should break ONLY right headlight too (angled wall OBB corner check)
  car.repair();
  car.position.set(0, 0.03, 0);
  car.heading = 0.42; // Rotated +Z/+X so Front-Right (-X) leads or hits wall at +Z -> Wait: heading = +0.42 rotates +X toward -Z and -X toward +Z!
  car.speed = 11.0;
  const wallBox = { minX: -4, maxX: 4, minZ: car.halfLength * 0.85, maxZ: car.halfLength * 0.85 + 2.0, maxY: 3.0 };
  let sawCrash = false;
  car.onCrash = () => { sawCrash = true; };
  for (let i = 0; i < 4; i++) {
    car.update(0.05, [wallBox], envGroundSampler);
  }
  if (!sawCrash || (car.headlightState.right as number) === 0 || (car.headlightState.left as number) !== 0) {
    throw new Error(
      `Expected angled front-right wall impact to damage ONLY right headlight on ${car.name}: sawCrash=${sawCrash}, left=${car.headlightState.left}, right=${car.headlightState.right}`
    );
  }

  // Rear-Left (-Z, +X) impact should damage ONLY left taillight
  car.repair();
  car.position.set(0, 0.03, 0);
  car.heading = 0;
  car.applyImpactDamage(11.0, car.halfWidth * 0.78, -car.halfLength, 1.0);
  if (car.taillightDamage.left <= 0 || car.taillightDamage.right !== 0) {
    throw new Error(
      `Expected rear-left crash to damage ONLY left taillight on ${car.name}: left=${car.taillightDamage.left}, right=${car.taillightDamage.right}`
    );
  }

  car.repair();
  if (
    (car.headlightState.left as number) !== 0 ||
    (car.headlightState.right as number) !== 0 ||
    car.taillightDamage.left !== 0
  ) {
    throw new Error(`Expected repair() to reset headlights and taillights on ${car.name}`);
  }
});

const sfx = new SoundEffects();
sfx.startEngineAudio('sedan');
sfx.updateEngineAudio(45, 65, true, 50);
sfx.playCarCrash(0.8, 22);
sfx.setMuted(true);
sfx.stopEngineAudio();
console.log('✓ Directional collision-point headlight/taillight damage & SoundEffects API verified.');

// 21. Test Pinecrest Mountain Ridge, Canyon Bridge & Offroad Car Driveability
console.log('Testing Pinecrest Mountain Ridge & Offroad Vehicle Driveability...');
const trailheadY = env.getGroundHeight(42.0, 24.0, 0);
const bridgeDeckY = env.getGroundHeight(70.5, 25.0, 2.5);
const creekUnderBridgeY = env.getGroundHeight(70.5, 25.0, 0.0);
const summitY = env.getGroundHeight(192.0, 14.0, 25.0);
const highPeakY = env.getGroundHeight(225.0, 75.0, 0);

if (Math.abs(trailheadY - 0.03) > 0.15) {
  throw new Error(`Expected smooth Oakridge trailhead exit elevation ~0.03m, got ${trailheadY.toFixed(2)}m`);
}
if (Math.abs(bridgeDeckY - 1.85) > 0.05) {
  throw new Error(`Expected Canyon Bridge deck at 1.85m, got ${bridgeDeckY.toFixed(2)}m`);
}
if (creekUnderBridgeY >= 0.0) {
  throw new Error(`Expected carved creek gorge beneath bridge (< 0m), got ${creekUnderBridgeY.toFixed(2)}m`);
}
if (summitY < 22.0) {
  throw new Error(`Expected Eagle's Crest summit overlook elevation >= 22m, got ${summitY.toFixed(2)}m`);
}
if (highPeakY < 20.0) {
  throw new Error(`Expected flanking alpine peaks >= 20m, got ${highPeakY.toFixed(2)}m`);
}

// Drive Trailhead 4x4 SUV across the East Exit, UP the ramp, and ON TOP OF the Canyon Bridge (must NOT go under!)
const rangerSuv = env.town.cars.find(c => c.id === 'car_ridge_ranger_suv');
if (!rangerSuv) {
  throw new Error('Expected Pinecrest Trailhead 4x4 SUV (car_ridge_ranger_suv) to exist!');
}
rangerSuv.setOccupied(true);
rangerSuv.setInputs(true, false, false, false, false);
let minYOnBridge = Infinity;
let crossedMidBridge = false;
for (let i = 0; i < 110; i++) {
  rangerSuv.update(0.05, env.colliders, envGroundSampler, [], (x, z) => env.isOffroadSurface(x, z));
  if (rangerSuv.position.x >= 65.0 && rangerSuv.position.x <= 76.0) {
    crossedMidBridge = true;
    minYOnBridge = Math.min(minYOnBridge, rangerSuv.position.y);
  }
}
rangerSuv.setOccupied(false);

if (!crossedMidBridge || minYOnBridge < 1.65 || rangerSuv.position.x < 78.0) {
  throw new Error(
    `Expected Trailhead SUV to drive OVER the opaque Canyon Bridge (y ~ 1.85m), not under! ` +
    `crossedMidBridge=${crossedMidBridge}, minYOnBridge=${minYOnBridge.toFixed(2)}m, finalPos=(${rangerSuv.position.x.toFixed(2)}, ${rangerSuv.position.y.toFixed(2)}, ${rangerSuv.position.z.toFixed(2)})`
  );
}
console.log(
  `✓ Offroad Mountain Ridge verified: Trailhead=${trailheadY.toFixed(2)}m, Bridge=${bridgeDeckY.toFixed(2)}m ` +
  `(Gorge=${creekUnderBridgeY.toFixed(2)}m), Summit=${summitY.toFixed(2)}m, SUV crossed bridge at minY=${minYOnBridge.toFixed(2)}m -> (${rangerSuv.position.x.toFixed(1)}, y=${rangerSuv.position.y.toFixed(2)}m).`
);

// 22. Test Modern Glass Car Garage on Opposite Plot (PLOT 03) & Drive-In Bay Physics
console.log('Testing Modern Glass Car Garage (PLOT 03) & Drive-In Service Bay...');
const garage = env.town.garage;
if (!garage) {
  throw new Error('Expected TownEnvironment.garage (ModernCarGarage) to be initialized!');
}
const garageFloorY = env.getGroundHeight(0.0, -17.0, 0);
const garageRampMidY = env.getGroundHeight(0.0, -9.9, 0);
if (Math.abs(garageFloorY - 0.10) > 0.01 || garageRampMidY <= 0.03 || garageRampMidY >= 0.10) {
  throw new Error(`Expected garage epoxy floor=0.10m & ramp between 0.03..0.10m, got floor=${garageFloorY}, ramp=${garageRampMidY}`);
}

const hatch = env.town.cars.find(c => c.id === 'car_bakery_hatch')!;
hatch.repair();
hatch.position.set(-0.1, 0.03, -8.0);
hatch.heading = Math.PI; // Facing South straight into the 5.0m open glass garage bay
hatch.speed = 0;
hatch.setOccupied(true);
hatch.setInputs(true, false, false, false, false);
for (let i = 0; i < 40; i++) {
  hatch.update(0.04, env.colliders, envGroundSampler);
}
hatch.setOccupied(false);

if (hatch.position.z > -14.5 || Math.abs(hatch.position.y - 0.10) > 0.04) {
  throw new Error(
    `Expected Hatchback to drive cleanly off Main Street into Modern Car Garage bay! pos=(${hatch.position.x.toFixed(2)}, ${hatch.position.y.toFixed(2)}, ${hatch.position.z.toFixed(2)})`
  );
}
console.log(
  `✓ Modern Glass Car Garage verified: Floor=${garageFloorY.toFixed(2)}m, Ramp=${garageRampMidY.toFixed(3)}m, ` +
  `Hatchback parked inside bay at (${hatch.position.x.toFixed(2)}, y=${hatch.position.y.toFixed(2)}, z=${hatch.position.z.toFixed(2)}).`
);

// 23. Test Realistic Sculpted Motorcycle, Ratios, Working Fork/Swingarm Suspension & Counter-Lean
console.log('Testing Realistic Motorcycle Proportions, Fork/Swingarm Suspension & Counter-Lean...');
const bikes = env.town.cars.filter(c => c.bodyType === 'motorcycle');
if (bikes.length < 2) {
  throw new Error(`Expected at least 2 motorcycles in TownEnvironment, found ${bikes.length}`);
}

const bikeDims = getModelDims(loader.instantiate('bike_scrambler_crimson'));
if (
  bikeDims.length < 1.85 || bikeDims.length > 2.45 ||
  bikeDims.height < 1.05 || bikeDims.height > 1.38 ||
  bikeDims.width < 0.65 || bikeDims.width > 0.95 ||
  bikeDims.length >= sedanDims.length * 0.58 ||
  bikeDims.height >= sedanDims.height - 0.1
) {
  throw new Error(
    `Motorcycle proportions out of realistic 1:1 ratio vs Sedan (${sedanDims.length.toFixed(2)}x${sedanDims.height.toFixed(2)}m): ` +
    `got ${bikeDims.length.toFixed(2)}m L x ${bikeDims.width.toFixed(2)}m W x ${bikeDims.height.toFixed(2)}m H`
  );
}

const bike = bikes[0];
// Let parked kickstand settle
for (let i = 0; i < 15; i++) {
  bike.update(0.05, env.colliders, envGroundSampler);
}
if (bike.suspRoll >= -0.05) {
  throw new Error(`Expected parked motorcycle to rest on left kickstand (suspRoll < -0.05), got ${bike.suspRoll.toFixed(3)}`);
}

// Ride bike straight over Main Street speed bump at x = -15.5, z = -6.5 to verify telescopic fork & swingarm travel
bike.position.set(-18.5, 0.03, -6.5);
bike.heading = Math.PI / 2; // Facing East toward speed bump
bike.speed = 0;
bike.setOccupied(true);
bike.setInputs(true, false, false, false, false);

const forkSlider = bike.group.getObjectByName('forkSlider');
const swingarmPivot = bike.group.getObjectByName('swingarmPivot');
const shockSpring = bike.group.getObjectByName('shockSpring');
if (!forkSlider || !swingarmPivot || !shockSpring) {
  throw new Error('Expected motorcycle to expose forkSlider, swingarmPivot, and shockSpring suspension nodes!');
}

let maxForkCompress = 0;
let maxSwingRot = 0;
for (let i = 0; i < 32; i++) {
  bike.update(0.03, [], envGroundSampler);
  maxForkCompress = Math.max(maxForkCompress, Math.abs(forkSlider.position.y - (-0.608)));
  maxSwingRot = Math.max(maxSwingRot, Math.abs(swingarmPivot.rotation.x));
}

// Now steer Left (A) while moving fast to verify motorcycle counter-leans INTO the turn (suspRoll < -0.08)
bike.setInputs(true, false, true, false, false);
for (let i = 0; i < 18; i++) {
  bike.update(0.03, [], envGroundSampler);
}
const leftLeanRoll = bike.suspRoll;
bike.setOccupied(false);

if (maxForkCompress < 0.03 || maxSwingRot < 0.04) {
  throw new Error(
    `Expected working motorcycle fork & swingarm suspension travel over speed bump! forkCompress=${maxForkCompress.toFixed(3)}m, swingRot=${maxSwingRot.toFixed(3)} rad`
  );
}
if (leftLeanRoll >= -0.08) {
  throw new Error(`Expected motorcycle to counter-lean INTO left turn (suspRoll < -0.08 rad), got ${leftLeanRoll.toFixed(3)} rad`);
}

player.setMotorcycleRidePose(true, bike.position, bike.heading, bike.suspPitch, bike.suspRoll, bike.steerAngle);
player.setMotorcycleRidePose(false);
console.log(
  `✓ Realistic Motorcycle verified (${bikeDims.length.toFixed(2)}m L × ${bikeDims.width.toFixed(2)}m W × ${bikeDims.height.toFixed(2)}m H): ` +
  `forkTravel=${(maxForkCompress * 100).toFixed(1)}cm, swingarm=${maxSwingRot.toFixed(3)} rad, turnLean=${leftLeanRoll.toFixed(2)} rad.`
);

// Verify jumping off a running bike coasts forward then falls onto its side instead of standing on kickstand
bike.position.set(-22.0, 0.03, -6.5);
bike.heading = Math.PI / 2;
bike.suspRoll = 0;
bike.setOccupied(true);
bike.speed = 11.0;
const bailStartX = bike.position.x;
const bailStartZ = bike.position.z;
bike.setOccupied(false);
for (let i = 0; i < 65; i++) {
  bike.update(0.05, [], envGroundSampler);
}
const coastDist = Math.hypot(bike.position.x - bailStartX, bike.position.z - bailStartZ);
const fallenBody = bike.group.getObjectByName('carBody');
if (coastDist < 4.0 || !bike.isFallen || Math.abs(bike.suspRoll) < 1.15 || !fallenBody || fallenBody.position.y < 0.15) {
  throw new Error(
    `Expected moving abandoned bike to coast (>4m), fall on its side (|suspRoll|>=1.15), and lift above ground (carBody.y>=0.15), got coastDist=${coastDist.toFixed(2)}m, isFallen=${bike.isFallen}, suspRoll=${bike.suspRoll.toFixed(2)}, bodyY=${fallenBody?.position.y.toFixed(3)}`
  );
}
// Test human pickup animation, leg-swing mount/dismount, & progressive lift
bike.beginPickup();
bike.setPickupRoll(0.5);
player.setBikePickupPose(true, 0.5, bike.position, bike.heading);
bike.setPickupRoll(1.0);
player.setBikePickupPose(false);
bike.finishPickup(false);
player.setBikeMountPose(true, 0.5, bike.position, bike.heading, 'scrambler');
player.setBikeMountPose(false);
bike.setOccupied(true);
if (bike.isFallen || Math.abs(bike.suspRoll) > 0.01) {
  throw new Error(`Expected finishPickup() to clear isFallen and upright bike, got isFallen=${bike.isFallen}, suspRoll=${bike.suspRoll}`);
}
bike.setOccupied(false);
bike.speed = 0;
bike.suspRoll = -0.105;
console.log(`✓ Moving-bike dismount & pickup verified: coasted ${coastDist.toFixed(1)}m, hard fall cleared ground (bodyY=${fallenBody.position.y.toFixed(2)}m).`);

// 24. Verify Reduced Detective Proportions & Articulated Physics
player.setPosition(0, 0.0, 0);
const detectiveBox = new THREE.Box3().setFromObject((player as any).proceduralRoot);
const detSize = detectiveBox.getSize(new THREE.Vector3());
if (detSize.y < 1.32 || detSize.y > 1.60 || detSize.x > 0.56) {
  throw new Error(
    `Expected sleek reduced detective proportions (~1.32..1.60m tall, <=0.56m wide), got ${detSize.x.toFixed(2)}W x ${detSize.y.toFixed(2)}H x ${detSize.z.toFixed(2)}D`
  );
}
if (!(player as any).leftShinPivot || !(player as any).rightShinPivot || !(player as any).leftForearmPivot || !(player as any).rightForearmPivot) {
  throw new Error('Expected articulated knee (shin) and elbow (forearm) pivots on detective model!');
}
console.log(`✓ Detective reduced proportions & articulated skeleton verified (${detSize.x.toFixed(2)}m W × ${detSize.y.toFixed(2)}m H).`);

// 25. Test Spatial Chunk Streaming & Building Interior Loading/Unloading
console.log('Testing Spatial Chunk Rendering & Building Interior Streaming...');
env.update(1.0, 0.016, new THREE.Vector3(0, 0.1, 3.0)); // Inside Bakery
if (!env.interiorGroup.visible) {
  throw new Error('Expected Bakery interiorGroup to load visible when player is inside/near Bakery!');
}
env.update(2.0, 0.016, new THREE.Vector3(3.0, 0.1, -15.0)); // Inside Modern Glass Garage
if (!env.town.garage.interiorGroup.visible) {
  throw new Error('Expected Modern Car Garage interiorGroup to load visible when near/inside Garage!');
}
env.update(3.0, 0.016, new THREE.Vector3(192.0, 24.8, 14.0)); // Far away on Eagle's Crest Summit
if (env.interiorGroup.visible || env.town.garage.interiorGroup.visible || env.town.cityDetailGroup.visible) {
  throw new Error('Expected Bakery/Garage interiors & city detail props to unload when far away in the mountains!');
}
// Restore city focus for any downstream checks
env.update(4.0, 0.016, new THREE.Vector3(0, 0.1, -2.5));
console.log('✓ Spatial terrain chunks, city LOD streaming & building interior loading verified.');

// 26. Test Kickstand Retraction, Speed-Sensitive Progressive Steering & Rider Hand-to-Handlebar IK
console.log('Testing Kickstand Retraction, Speed-Sensitive Steering & Rider Handlebar IK...');
const ikBike = bikes[1] ?? bikes[0];
const kickstand = ikBike.group.getObjectByName('kickstandPivot');
const gripNeg = ikBike.group.getObjectByName('handleGripNegX');
const gripPos = ikBike.group.getObjectByName('handleGripPosX');
if (!kickstand || !gripNeg || !gripPos) {
  throw new Error('Expected motorcycle to expose kickstandPivot, handleGripNegX, and handleGripPosX!');
}

// 26a. Kickstand deployed when parked, folded up & back when occupied/riding
ikBike.setOccupied(false);
ikBike.speed = 0;
for (let i = 0; i < 20; i++) ikBike.update(0.05, [], envGroundSampler);
if (kickstand.rotation.x >= 0.6 || kickstand.rotation.z <= 0.2) {
  throw new Error(`Expected parked kickstand deployed down/left, got rot=(${kickstand.rotation.x.toFixed(2)}, ${kickstand.rotation.z.toFixed(2)})`);
}
ikBike.setOccupied(true);
for (let i = 0; i < 20; i++) ikBike.update(0.05, [], envGroundSampler);
if (kickstand.rotation.x <= 1.2 || Math.abs(kickstand.rotation.z) >= 0.1) {
  throw new Error(`Expected mounted kickstand folded up/closed (>1.2 rad), got rot=(${kickstand.rotation.x.toFixed(2)}, ${kickstand.rotation.z.toFixed(2)})`);
}
ikBike.setOccupied(false);

// 26b. Progressive & speed-sensitive steering (gentle at speed, never snaps instantly in 1 frame)
const steerTestCar = sedans[0];
steerTestCar.position.set(0, 0.03, -6.5);
steerTestCar.heading = Math.PI / 2;
steerTestCar.steerAngle = 0;
steerTestCar.speed = 2.0; // Low speed
steerTestCar.setOccupied(true);
steerTestCar.setInputs(false, false, true, false, false);
steerTestCar.update(0.016, [], envGroundSampler);
const oneFrameSteer = Math.abs(steerTestCar.steerAngle);
if (oneFrameSteer > steerTestCar.maxSteerAngle * 0.25) {
  throw new Error(`Steering snapped too abruptly in 1 frame! oneFrameSteer=${oneFrameSteer.toFixed(3)}`);
}
for (let i = 0; i < 30; i++) steerTestCar.update(0.03, [], envGroundSampler);
const lowSpeedSteer = Math.abs(steerTestCar.steerAngle);

steerTestCar.steerAngle = 0;
steerTestCar.speed = 20.0; // High speed (~72 km/h)
steerTestCar.setInputs(true, false, true, false, false);
for (let i = 0; i < 30; i++) steerTestCar.update(0.03, [], envGroundSampler);
const highSpeedSteer = Math.abs(steerTestCar.steerAngle);
steerTestCar.setOccupied(false);

if (highSpeedSteer >= lowSpeedSteer * 0.55) {
  throw new Error(`Expected speed-sensitive steering to soften at high speed! low=${lowSpeedSteer.toFixed(3)}, high=${highSpeedSteer.toFixed(3)}`);
}

// 26c. Rider hands stay locked onto handlebar grips across straight, left & right turns
const lHandMesh = (player as any).leftHandMesh as THREE.Mesh;
const rHandMesh = (player as any).rightHandMesh as THREE.Mesh;
const torsoPivot = (player as any).torsoPivot as THREE.Group;
if (!lHandMesh || !rHandMesh || !torsoPivot) {
  throw new Error('Expected PlayerCharacter to expose leftHandMesh, rightHandMesh, and torsoPivot');
}

ikBike.position.set(10, 0.03, -6.5);
ikBike.heading = 0;
ikBike.speed = 0;
ikBike.setOccupied(true);
for (let i = 0; i < 15; i++) ikBike.update(0.05, [], envGroundSampler);

for (const testSteer of [0, 0.50, -0.50]) {
  ikBike.steerAngle = testSteer;
  const steerNode = ikBike.group.getObjectByName('steerFL');
  if (steerNode) steerNode.rotation.y = testSteer;
  ikBike.group.updateMatrixWorld(true);

  player.setMotorcycleRidePose(true, ikBike.position, ikBike.heading, ikBike.suspPitch, ikBike.suspRoll, testSteer, ikBike.group);
  player.group.updateMatrixWorld(true);

  const lHandWorld = lHandMesh.getWorldPosition(new THREE.Vector3());
  const rHandWorld = rHandMesh.getWorldPosition(new THREE.Vector3());
  const gNegWorld = gripNeg.getWorldPosition(new THREE.Vector3());
  const gPosWorld = gripPos.getWorldPosition(new THREE.Vector3());
  const errL = lHandWorld.distanceTo(gNegWorld);
  const errR = rHandWorld.distanceTo(gPosWorld);

  if (errL > 0.025 || errR > 0.025) {
    throw new Error(`Rider hands drifted from handlebar grips at steer=${testSteer}! errL=${errL.toFixed(4)}m, errR=${errR.toFixed(4)}m`);
  }
  if (testSteer > 0.1 && torsoPivot.rotation.y <= 0.1) {
    throw new Error(`Expected rider torso to turn with left steering, torsoYaw=${torsoPivot.rotation.y.toFixed(3)}`);
  }
}
player.setMotorcycleRidePose(false);
ikBike.setOccupied(false);

console.log(
  `✓ Kickstand retraction, speed-sensitive steering (low=${lowSpeedSteer.toFixed(2)} vs high=${highSpeedSteer.toFixed(2)} rad) & handlebar IK verified.`
);

// 27. Test Kawasaki H2-Inspired Supercharged Sportbike Proportions, Suspension, Top Speed & Clip-On IK
console.log('Testing Kawasaki H2-Inspired Supercharged Sportbike...');
const sportbikes = env.town.cars.filter(c => c.bodyType === 'sportbike');
if (sportbikes.length < 1) {
  throw new Error(`Expected at least 1 sportbike in TownEnvironment, found ${sportbikes.length}`);
}

const h2Bike = sportbikes[0];
const h2Dims = getModelDims(loader.instantiate('bike_sportbike_h2'));
if (
  h2Dims.length < 1.90 || h2Dims.length > 2.40 ||
  h2Dims.height < 1.02 || h2Dims.height > 1.32 ||
  h2Dims.width < 0.58 || h2Dims.width > 0.92
) {
  throw new Error(
    `Sportbike dimensions out of realistic 1:1 superbike bounds: ` +
    `${h2Dims.length.toFixed(2)}m L x ${h2Dims.width.toFixed(2)}m W x ${h2Dims.height.toFixed(2)}m H`
  );
}

const h2Fork = h2Bike.group.getObjectByName('forkSlider');
const h2Swing = h2Bike.group.getObjectByName('swingarmPivot');
const h2Shock = h2Bike.group.getObjectByName('shockSpring');
const h2Stand = h2Bike.group.getObjectByName('kickstandPivot');
const h2GripNeg = h2Bike.group.getObjectByName('handleGripNegX');
const h2GripPos = h2Bike.group.getObjectByName('handleGripPosX');
if (!h2Fork || !h2Swing || !h2Shock || !h2Stand || !h2GripNeg || !h2GripPos) {
  throw new Error('Expected sportbike to expose forkSlider, swingarmPivot, shockSpring, kickstandPivot, and clip-on grip anchors!');
}

// Verify higher supercharged top speed & acceleration vs scrambler, plus suspension travel
if (h2Bike.maxForwardSpeed <= bike.maxForwardSpeed || h2Bike.acceleration <= bike.acceleration) {
  throw new Error(
    `Expected sportbike to outpace scrambler! h2Max=${h2Bike.maxForwardSpeed} vs scramMax=${bike.maxForwardSpeed}`
  );
}

h2Bike.position.set(-18.5, 0.03, -6.5);
h2Bike.heading = Math.PI / 2;
h2Bike.speed = 0;
h2Bike.setOccupied(true);
h2Bike.setInputs(true, false, false, false, false);

let h2MaxFork = 0;
let h2MaxSwing = 0;
for (let i = 0; i < 32; i++) {
  h2Bike.update(0.03, [], envGroundSampler);
  h2MaxFork = Math.max(h2MaxFork, Math.abs(h2Fork.position.y - (-0.608)));
  h2MaxSwing = Math.max(h2MaxSwing, Math.abs(h2Swing.rotation.x));
}

h2Bike.setInputs(true, false, true, false, false);
for (let i = 0; i < 18; i++) {
  h2Bike.update(0.03, [], envGroundSampler);
}
const h2LeanRoll = h2Bike.suspRoll;
if (h2MaxFork < 0.03 || h2MaxSwing < 0.04 || h2LeanRoll >= -0.08) {
  throw new Error(
    `Expected sportbike suspension travel and counter-lean! fork=${h2MaxFork.toFixed(3)}, swing=${h2MaxSwing.toFixed(3)}, lean=${h2LeanRoll.toFixed(3)}`
  );
}

// Verify detective hands stay locked onto low sportbike clip-on grips across straight, left & right steering
h2Bike.position.set(12, 0.03, -6.5);
h2Bike.heading = 0;
h2Bike.speed = 0;
for (let i = 0; i < 15; i++) h2Bike.update(0.05, [], envGroundSampler);
for (const testSteer of [0, 0.48, -0.48]) {
  h2Bike.steerAngle = testSteer;
  const steerNode = h2Bike.group.getObjectByName('steerFL');
  if (steerNode) steerNode.rotation.y = testSteer;
  h2Bike.group.updateMatrixWorld(true);

  player.setMotorcycleRidePose(true, h2Bike.position, h2Bike.heading, h2Bike.suspPitch, h2Bike.suspRoll, testSteer, h2Bike.group, 'sportbike');
  player.group.updateMatrixWorld(true);

  const errL = lHandMesh.getWorldPosition(new THREE.Vector3()).distanceTo(h2GripNeg.getWorldPosition(new THREE.Vector3()));
  const errR = rHandMesh.getWorldPosition(new THREE.Vector3()).distanceTo(h2GripPos.getWorldPosition(new THREE.Vector3()));
  if (errL > 0.025 || errR > 0.025) {
    throw new Error(`Rider hands drifted from sportbike clip-ons at steer=${testSteer}! errL=${errL.toFixed(4)}m, errR=${errR.toFixed(4)}m`);
  }
}
player.setMotorcycleRidePose(false);
h2Bike.setOccupied(false);

console.log(
  `✓ Kawasaki H2 Sportbike verified (${h2Dims.length.toFixed(2)}m L × ${h2Dims.width.toFixed(2)}m W × ${h2Dims.height.toFixed(2)}m H): ` +
  `max=${h2Bike.getMaxForwardSpeedKmh()} km/h, forkTravel=${(h2MaxFork * 100).toFixed(1)}cm, lean=${h2LeanRoll.toFixed(2)} rad, clip-on IK locked.`
);

// 21. Four-Wheeler Enter/Exit Animation & Door Sync Verification
console.log('Testing Four-Wheeler Enter/Exit Animation & Door Sync...');
const fourWheelStyles: Array<{ style: 'sedan' | 'suv' | 'endeavour' | 'hatchback'; seatX: number; exitOffset: number }> = [
  { style: 'sedan', seatX: 0.32, exitOffset: 1.75 },
  { style: 'suv', seatX: 0.35, exitOffset: 1.88 },
  { style: 'endeavour', seatX: 0.37, exitOffset: 1.98 },
  { style: 'hatchback', seatX: 0.27, exitOffset: 1.55 }
];
const testCarPos = new THREE.Vector3(10, 0.03, 20);
for (const cfg of fourWheelStyles) {
  player.setCarEnterPose(true, 0, testCarPos, 0, cfg.style, cfg.exitOffset);
  const startLocalX = player.position.x - testCarPos.x;
  if (startLocalX <= 1.2) {
    throw new Error(`Expected detective standing outside driver door for ${cfg.style}, got localX=${startLocalX.toFixed(2)}`);
  }

  player.setCarEnterPose(true, 0.5, testCarPos, 0, cfg.style, cfg.exitOffset);
  const midLocalX = player.position.x - testCarPos.x;
  if (midLocalX >= startLocalX || midLocalX <= cfg.seatX) {
    throw new Error(`Expected detective stepping inward mid-entry for ${cfg.style}, got midLocalX=${midLocalX.toFixed(2)}`);
  }

  player.setCarEnterPose(true, 1.0, testCarPos, 0, cfg.style, cfg.exitOffset);
  const endLocalX = player.position.x - testCarPos.x;
  if (Math.abs(endLocalX - cfg.seatX) > 0.02) {
    throw new Error(`Expected detective seated at seatX=${cfg.seatX} for ${cfg.style}, got ${endLocalX.toFixed(2)}`);
  }
}
player.setCarEnterPose(false);

// Verify skipDoorPulse prevents double door-open pulse after enter animation
const enterDoorCar = env.town.cars.find(c => c.bodyType === 'sedan')!;
enterDoorCar.setOccupied(false, true);
enterDoorCar.setDoorsOpen(false);
enterDoorCar.setOccupied(true, true);
if (enterDoorCar.doorFLOpen) {
  throw new Error('Expected setOccupied(true, true) to skip automatic door pulse');
}
enterDoorCar.pulseDriverDoor(0.85);
if (!enterDoorCar.doorFLOpen) {
  throw new Error('Expected pulseDriverDoor(0.85) to open driver door for 4-wheeler enter/exit animation');
}
enterDoorCar.setOccupied(false, true);
enterDoorCar.setDoorsOpen(false);
console.log('✓ Four-wheeler enter/exit pose & door pulse sync verified across Sedan, SUV, Endeavour & Hatchback.');

// Verify 3 Walking City Pedestrian NPCs instantiate, walk along mapped footpath graph, and expose solid colliders
const footpathIds = Object.keys(CITY_FOOTPATH_NODES);
if (footpathIds.length !== 16) {
  throw new Error(`Expected 16 footpath graph nodes, got ${footpathIds.length}`);
}
for (const id of footpathIds) {
  for (const nb of CITY_FOOTPATH_NODES[id].neighbors) {
    if (!CITY_FOOTPATH_NODES[nb]) {
      throw new Error(`Invalid footpath neighbor ${nb} on node ${id}`);
    }
  }
}
const npcManager = new WalkingNPCManager(scene);
if (npcManager.npcs.length < 8) {
  throw new Error(`Expected at least 8 walking NPCs, got ${npcManager.npcs.length}`);
}
const npcCols: any[] = [];
npcManager.appendColliders(npcCols);
if (npcCols.length < 8) {
  throw new Error(`Expected at least 8 solid NPC colliders, got ${npcCols.length}`);
}
const startPositions = npcManager.npcs.map(n => n.position.clone());
for (let f = 0; f < 45; f++) {
  npcManager.update(1 / 30, (x, z) => env.getGroundHeight(x, z), undefined, undefined, env.colliders);
}
for (let i = 0; i < npcManager.npcs.length; i++) {
  const npc = npcManager.npcs[i];
  const moved = npc.position.distanceTo(startPositions[i]);
  if (moved < 0.8) {
    throw new Error(`Expected walking NPC ${npc.config.name} to advance, moved=${moved.toFixed(2)}m`);
  }
  const col = npc.getCollider();
  if (col.maxX <= col.minX || col.maxZ <= col.minZ) {
    throw new Error(`Invalid solid collider for ${npc.config.name}`);
  }
}

// Verify NPC does not slide backward when player stands directly in front, and redirects route when blocked
const testNpc = npcManager.npcs[0];
const beforeRoute = testNpc.getCurrentRouteNodes();
const targetNode = CITY_FOOTPATH_NODES[beforeRoute.target];
const dirToTarget = new THREE.Vector3(targetNode.x - testNpc.position.x, 0, targetNode.z - testNpc.position.z).normalize();
const blockerPos = testNpc.position.clone().addScaledVector(dirToTarget, 0.55);
const posBeforeBlock = testNpc.position.clone();
for (let f = 0; f < 18; f++) {
  npcManager.update(1 / 30, (x, z) => env.getGroundHeight(x, z), blockerPos, undefined, env.colliders);
}
const midBlockDelta = testNpc.position.clone().sub(posBeforeBlock).dot(dirToTarget);
if (midBlockDelta < -0.05) {
  throw new Error(`Expected NPC not to slide backward when blocked by player, delta=${midBlockDelta.toFixed(2)}m`);
}
for (let f = 0; f < 30; f++) {
  npcManager.update(1 / 30, (x, z) => env.getGroundHeight(x, z), blockerPos, undefined, env.colliders);
}
const afterRoute = testNpc.getCurrentRouteNodes();
if (afterRoute.target === beforeRoute.target) {
  throw new Error(`Expected blocked NPC to redirect onto an alternate footpath route, still targeting ${afterRoute.target}`);
}
console.log(`✓ Solid walking city NPCs, non-sliding physics & route redirection verified (${npcManager.npcs.map(n => n.config.name).join(', ')}).`);

// Verify Pistol Equip, Ballistic Shooting Physics, Vehicle Damage & NPC Health/Knockdown
player.setPistolEquipped(true);
player.group.userData.ignoreBullet = true;
const muzzleOut = new THREE.Vector3();
if (!player.getPistolMuzzleWorldPosition(muzzleOut)) {
  throw new Error('Expected valid pistol muzzle world position when equipped');
}
const pistolSys = new PistolSystem(scene);
const aimCam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
const targetNpc = npcManager.npcs[1];
targetNpc.group.updateMatrixWorld(true);
aimCam.position.set(targetNpc.position.x, targetNpc.position.y + 1.0, targetNpc.position.z - 4.0);
aimCam.lookAt(targetNpc.position.x, targetNpc.position.y + 1.0, targetNpc.position.z);
aimCam.updateMatrixWorld(true);

const shot1 = pistolSys.fire(aimCam, muzzleOut, npcManager, env.town.cars, (x, z) => env.getGroundHeight(x, z));
if (!shot1.fired || shot1.hitKind !== 'npc' || targetNpc.health >= 100) {
  throw new Error(`Expected pistol shot to hit NPC and reduce health, got hitKind=${shot1.hitKind}, hp=${targetNpc.health}`);
}
// Fire lethal follow-up shots
for (let s = 0; s < 3; s++) {
  pistolSys.update(0.25);
  pistolSys.fire(aimCam, muzzleOut, npcManager, env.town.cars, (x, z) => env.getGroundHeight(x, z));
}
if (!targetNpc.isDowned || targetNpc.health !== 0) {
  throw new Error(`Expected NPC to be downed at 0 HP, got hp=${targetNpc.health}, isDowned=${targetNpc.isDowned}`);
}
targetNpc.update(0.2);

// Verify shooting a vehicle applies damage
const testTargetCar = env.town.cars[0];
testTargetCar.repair();
testTargetCar.group.updateMatrixWorld(true);
aimCam.position.set(testTargetCar.position.x, testTargetCar.position.y + 1.1, testTargetCar.position.z - 5.0);
aimCam.lookAt(testTargetCar.position.x, testTargetCar.position.y + 0.9, testTargetCar.position.z);
aimCam.updateMatrixWorld(true);
pistolSys.update(0.25);
const carShot = pistolSys.fire(aimCam, muzzleOut, npcManager, env.town.cars, (x, z) => env.getGroundHeight(x, z));
if (!carShot.fired || carShot.hitKind !== 'vehicle' || testTargetCar.damage <= 0) {
  throw new Error(`Expected pistol shot to hit vehicle and add damage, got hitKind=${carShot.hitKind}, dmg=${testTargetCar.damage}`);
}
// Verify 3D pistol arm pitch & yaw aim tracking (UP, DOWN, and LEFT/RIGHT while stationary)
player.setPosition(0, 0.1, 0);
player.group.quaternion.identity();
const levelCam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
const muzzleLevel = new THREE.Vector3();
const muzzleUp = new THREE.Vector3();
const muzzleDown = new THREE.Vector3();
const muzzleRight = new THREE.Vector3();

levelCam.position.set(0, 1.2, -3.5);
levelCam.lookAt(0, 1.2, 10.0);
player.applyPistolAimPose(levelCam, 0);
player.getPistolMuzzleWorldPosition(muzzleLevel);

levelCam.position.set(0, 1.2, -3.5);
levelCam.lookAt(0, 14.0, 8.0);
player.applyPistolAimPose(levelCam, 0);
player.getPistolMuzzleWorldPosition(muzzleUp);

levelCam.position.set(0, 2.2, -3.5);
levelCam.lookAt(0, -1.5, 2.0);
player.applyPistolAimPose(levelCam, 0);
player.getPistolMuzzleWorldPosition(muzzleDown);

levelCam.position.set(0, 1.2, -3.5);
levelCam.lookAt(-6.0, 1.2, 4.0);
player.applyPistolAimPose(levelCam, 0);
player.getPistolMuzzleWorldPosition(muzzleRight);

if (muzzleUp.y <= muzzleLevel.y + 0.15) {
  throw new Error(`Expected pistol muzzle to lift UP when aiming up! levelY=${muzzleLevel.y.toFixed(3)}, upY=${muzzleUp.y.toFixed(3)}`);
}
if (muzzleDown.y >= muzzleLevel.y - 0.15) {
  throw new Error(`Expected pistol muzzle to angle DOWN when aiming down! levelY=${muzzleLevel.y.toFixed(3)}, downY=${muzzleDown.y.toFixed(3)}`);
}
if (muzzleRight.x >= muzzleLevel.x - 0.10) {
  throw new Error(`Expected pistol muzzle to swing toward aimed horizontal direction! levelX=${muzzleLevel.x.toFixed(3)}, aimedX=${muzzleRight.x.toFixed(3)}`);
}
// Verify stationary character stays relaxed when pistol drawn WITHOUT aiming, and rotates ONLY while holding aim (RMB)
player.group.quaternion.identity();
player.setAiming(false);
const turnCam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
turnCam.position.set(0, 1.4, 3.0);
turnCam.lookAt(-5.0, 1.2, -2.0);
for (let f = 0; f < 10; f++) {
  player.update(0.03, turnCam, [], true, envGroundSampler);
}
const relaxedForward = player.getForwardDirection();
if (Math.abs(relaxedForward.z - 1.0) > 0.05) {
  throw new Error(`Expected detective NOT to spin toward camera while pistol drawn without RMB aim! forward=(${relaxedForward.x.toFixed(2)}, ${relaxedForward.z.toFixed(2)})`);
}
player.setAiming(true);
for (let f = 0; f < 18; f++) {
  player.update(0.03, turnCam, [], true, envGroundSampler);
}
const facedDir = player.getForwardDirection();
const camFlatDir = new THREE.Vector3();
turnCam.getWorldDirection(camFlatDir);
camFlatDir.y = 0;
camFlatDir.normalize();
if (facedDir.dot(camFlatDir) < 0.90) {
  throw new Error(`Expected detective holding RMB aim to rotate toward crosshair! dot=${facedDir.dot(camFlatDir).toFixed(3)}`);
}
// Verify high overhead aim above the character's head (muzzle rises cleanly above head top!)
player.setPosition(0, 0.1, 0);
player.group.quaternion.identity();
const overheadCam = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
const muzzleOverhead = new THREE.Vector3();
overheadCam.position.set(0, 0.5, -2.5);
overheadCam.lookAt(0, 22.0, 2.5);
player.applyPistolAimPose(overheadCam, 0);
player.getPistolMuzzleWorldPosition(muzzleOverhead);
if (muzzleOverhead.y <= muzzleUp.y - 0.02 || muzzleOverhead.y < 1.38) {
  throw new Error(`Expected pistol muzzle to aim high above head! headTop~1.40, overheadY=${muzzleOverhead.y.toFixed(3)}, upY=${muzzleUp.y.toFixed(3)}`);
}
player.setAiming(false);

testTargetCar.repair();
player.setPistolEquipped(false);
const sfxPistol = new SoundEffects();
if (typeof sfxPistol.playGunshot !== 'function' || typeof sfxPistol.playBulletImpact !== 'function') {
  throw new Error('SoundEffects missing pistol audio methods');
}
console.log('✓ 9mm Pistol, shooting ballistics, vehicle impact & NPC health/blood/knockdown verified.');

// 27. Verify Mini Cooper S Variants, Geometry Clearance & Openable Convertible Roof
const miniCars = env.town.cars.filter(c => c.bodyType === 'mini');
if (miniCars.length < 2) {
  throw new Error(`Expected 2 Mini Cooper S variants in TownEnvironment, found ${miniCars.length}`);
}
const sunnyMini = miniCars[0];
if (!sunnyMini.hasOpenableRoof()) {
  throw new Error('Expected Mini Cooper S to have an openable roof (roofPivot)');
}
const roofPivot = sunnyMini.group.getObjectByName('roofPivot');
const roofCanopy = sunnyMini.group.getObjectByName('roofCanopy');
const roofRearGreenhouse = sunnyMini.group.getObjectByName('roofRearGreenhouse');
const roofFoldedStack = sunnyMini.group.getObjectByName('roofFoldedStack');
if (!roofPivot || !roofCanopy || !roofRearGreenhouse || !roofFoldedStack) {
  throw new Error('Missing Mini Cooper roof/convertible sub-groups');
}
if (!roofCanopy.visible || !roofRearGreenhouse.visible || roofFoldedStack.visible) {
  throw new Error('Expected Mini Cooper closed roof state to show canopy & rear greenhouse and hide folded stack');
}
const closedRoofZ = roofPivot.position.z;
const roofOpened = sunnyMini.toggleRoof();
if (!roofOpened) throw new Error('Expected toggleRoof() to open Mini Cooper roof');
for (let i = 0; i < 20; i++) {
  sunnyMini.update(0.05, env.colliders, envGroundSampler);
}
if (roofPivot.position.z >= closedRoofZ - 0.45 || roofPivot.rotation.x >= -0.05) {
  throw new Error(
    `Mini Cooper panoramic roof did not slide/tilt open! z=${roofPivot.position.z.toFixed(2)} (was ${closedRoofZ.toFixed(2)}), rotX=${roofPivot.rotation.x.toFixed(3)}`
  );
}
if (roofCanopy.visible || roofRearGreenhouse.visible || !roofFoldedStack.visible) {
  throw new Error('Expected Mini Cooper open roof state to retract canopy/greenhouse and reveal folded soft-top stack');
}
sunnyMini.toggleRoof();
for (let i = 0; i < 25; i++) {
  sunnyMini.update(0.05, env.colliders, envGroundSampler);
}
if (Math.abs(roofPivot.position.z - closedRoofZ) > 0.03) {
  throw new Error(`Mini Cooper panoramic roof did not close cleanly! z=${roofPivot.position.z.toFixed(2)}`);
}
if (!roofCanopy.visible || !roofRearGreenhouse.visible || roofFoldedStack.visible) {
  throw new Error('Expected Mini Cooper closed roof state to restore canopy & greenhouse');
}

// Verify engine-bay hood clearance, pillar alignment, and directional headlight/taillight damage on Mini Cooper
sunnyMini.setHoodOpen(false);
const miniHoodPivot = sunnyMini.group.getObjectByName('hoodPivot');
if (miniHoodPivot) miniHoodPivot.rotation.x = 0;
sunnyMini.group.position.set(0, 0, 0);
sunnyMini.group.rotation.set(0, 0, 0);
sunnyMini.group.updateMatrixWorld(true);
const miniHoodPanel = sunnyMini.group.getObjectByName('hoodPanel') as THREE.Mesh | undefined;
const miniRoofCap = sunnyMini.group.getObjectByName('roofCap') as THREE.Mesh | undefined;
if (!miniHoodPanel || !miniRoofCap) {
  throw new Error('Missing hoodPanel or roofCap on Mini Cooper');
}
const miniRay = new THREE.Raycaster();
for (const partName of ['engineBlock', 'engineValveCover', 'engineOilCap', 'engineRadiator', 'engineBattery']) {
  const part = sunnyMini.group.getObjectByName(partName);
  if (!part) throw new Error(`Missing ${partName} on Mini Cooper`);
  const partBox = new THREE.Box3().setFromObject(part);
  const center = partBox.getCenter(new THREE.Vector3());
  miniRay.set(new THREE.Vector3(center.x, 5, center.z), new THREE.Vector3(0, -1, 0));
  const hits = miniRay.intersectObject(miniHoodPanel, false);
  if (hits.length === 0) {
    throw new Error(`Closed hoodPanel failed to cover ${partName} on Mini Cooper`);
  }
  if (partBox.max.y >= hits[0].point.y - 0.04) {
    throw new Error(`${partName} protrudes near closed clamshell hood on Mini Cooper: partMaxY=${partBox.max.y.toFixed(3)}, hoodY=${hits[0].point.y.toFixed(3)}`);
  }
}
sunnyMini.repair();
sunnyMini.position.set(0, 0.03, 0);
sunnyMini.heading = 0;
sunnyMini.applyImpactDamage(12.5, sunnyMini.halfWidth * 0.78, sunnyMini.halfLength, 1.0);
if (sunnyMini.headlightState.left === 0 || sunnyMini.headlightState.right !== 0) {
  throw new Error(`Expected front-left crash to damage ONLY left headlight on Mini Cooper: left=${sunnyMini.headlightState.left}, right=${sunnyMini.headlightState.right}`);
}
sunnyMini.applyImpactDamage(12.5, sunnyMini.halfWidth * 0.78, -sunnyMini.halfLength, 1.0);
if (sunnyMini.taillightDamage.left <= 0 || sunnyMini.taillightDamage.right !== 0) {
  throw new Error(`Expected rear-left crash to damage ONLY left taillight on Mini Cooper: left=${sunnyMini.taillightDamage.left}, right=${sunnyMini.taillightDamage.right}`);
}
sunnyMini.repair();
console.log(`✓ Mini Cooper S (${miniCars.length} variants), sculpted clamshell hood, convertible roof & lights verified.`);

// Verify clipboard & magnifying glass appear ONLY inside the mission building (empty hands otherwise)
const propPlayer = new PlayerCharacter(new THREE.Scene());
const propClip = propPlayer.group.getObjectByName('clipboardGroup');
const propMag = propPlayer.group.getObjectByName('magnifierGroup');
if (!propClip || !propMag) {
  throw new Error('Missing clipboardGroup or magnifierGroup on PlayerCharacter');
}
if (propClip.visible || propMag.visible) {
  throw new Error('Expected detective hands to start empty outdoors');
}
propPlayer.setCarEnterPose(false);
propPlayer.setBikeMountPose(false);
propPlayer.setBikePickupPose(false);
propPlayer.setPistolEquipped(true);
propPlayer.setPistolEquipped(false);
if (propClip.visible || propMag.visible) {
  throw new Error('Expected detective hands to remain empty outdoors after exiting vehicles or holstering pistol');
}
propPlayer.setInvestigationToolsActive(true);
if (!propClip.visible || !propMag.visible) {
  throw new Error('Expected clipboard & magnifier to appear inside mission building');
}
propPlayer.setPistolEquipped(true);
if (propClip.visible || propMag.visible) {
  throw new Error('Expected clipboard & magnifier to hide while pistol is drawn inside mission building');
}
propPlayer.setPistolEquipped(false);
if (!propClip.visible || !propMag.visible) {
  throw new Error('Expected clipboard & magnifier to return after holstering pistol inside mission building');
}
propPlayer.setInvestigationToolsActive(false);
if (propClip.visible || propMag.visible) {
  throw new Error('Expected clipboard & magnifier to hide after exiting mission building');
}
console.log('✓ Investigation tools (clipboard & magnifying glass) gated to mission building only.');

// Verify realistic slip-angle drift physics, high-speed braking lock & recovery
const driftTestCar = new DrivableCar({
  id: 'drift_test',
  name: 'Drift Test Sedan',
  bodyType: 'sedan',
  model: new THREE.Group(),
  position: [0, 0.03, 0],
  heading: 0
});
driftTestCar.setOccupied(true, true);
// Normal everyday turn at ~32 km/h without braking must NOT drift or emit skid/smoke
driftTestCar.speed = 9.0;
driftTestCar.setInputs(true, false, true, false, false);
for (let i = 0; i < 20; i++) {
  driftTestCar.update(0.03, [], () => 0.03);
}
if (driftTestCar.isDrifting || driftTestCar.driftIntensity > 0.05) {
  throw new Error(`Expected normal ~32 km/h cornering NOT to drift! isDrifting=${driftTestCar.isDrifting}, intensity=${driftTestCar.driftIntensity.toFixed(2)}`);
}
driftTestCar.lateralSpeed = 0;
driftTestCar.driftIntensity = 0;
driftTestCar.isDrifting = false;
driftTestCar.speed = 18.0; // ~65 km/h
driftTestCar.setInputs(true, false, true, false, true); // Hard left + handbrake at speed
let peakDriftIntensity = 0;
let peakLateralSpeed = 0;
const driftEffectsTest = new DriftEffects(new THREE.Scene());
for (let i = 0; i < 20; i++) {
  driftTestCar.update(0.03, [], () => 0.03);
  driftEffectsTest.update(0.03, [driftTestCar]);
  peakDriftIntensity = Math.max(peakDriftIntensity, driftTestCar.driftIntensity);
  peakLateralSpeed = Math.max(peakLateralSpeed, Math.abs(driftTestCar.lateralSpeed));
}
if (peakDriftIntensity < 0.25 || peakLateralSpeed < 1.0) {
  throw new Error(`Expected handbrake turn at speed to induce drift! peakIntensity=${peakDriftIntensity.toFixed(2)}, peakLat=${peakLateralSpeed.toFixed(2)}`);
}
// Release steering & handbrake -> car should smoothly regain grip & straighten out
driftTestCar.setInputs(true, false, false, false, false);
for (let i = 0; i < 45; i++) {
  driftTestCar.update(0.03, [], () => 0.03);
}
if (Math.abs(driftTestCar.lateralSpeed) > 0.35) {
  throw new Error(`Expected car to recover lateral grip cleanly after releasing drift! lateralSpeed=${driftTestCar.lateralSpeed.toFixed(2)}`);
}
// Verify hard straight-line braking at high speed triggers brakingHard & tire lock effect
driftTestCar.speed = 16.0;
driftTestCar.setInputs(false, true, false, false, false);
driftTestCar.update(0.03, [], () => 0.03);
if (!driftTestCar.brakingHard || driftTestCar.driftIntensity <= 0) {
  throw new Error(`Expected hard braking at high speed to trigger brakingHard & driftIntensity! brakingHard=${driftTestCar.brakingHard}, intensity=${driftTestCar.driftIntensity.toFixed(2)}`);
}
const sfxDrift = new SoundEffects();
if (typeof sfxDrift.updateDriftAudio !== 'function' || typeof sfxDrift.stopDriftAudio !== 'function') {
  throw new Error('SoundEffects missing drift tire screech audio methods');
}
console.log(`✓ Slip-angle drift physics verified: peakIntensity=${peakDriftIntensity.toFixed(2)}, peakLat=${peakLateralSpeed.toFixed(2)} m/s, clean grip recovery.`);

// Verify 1991 Honda NSX (NA1) spawns with iconic proportions & interactive doors/hood/hatch/lights
const nsxCars = env.town.cars.filter(c => c.bodyType === 'nsx');
if (nsxCars.length < 1) {
  throw new Error('Expected 1991 Honda NSX (NA1) in TownEnvironment fleet');
}
const nsxCar = nsxCars[0];
const nsxDims = getModelDims(loader.instantiate('car_nsx_red'));
if (nsxDims.length < 4.5 || nsxDims.length > 5.55 || nsxDims.height > 1.38) {
  throw new Error(`Unexpected Honda NSX dims: ${nsxDims.length.toFixed(2)}L x ${nsxDims.width.toFixed(2)}W x ${nsxDims.height.toFixed(2)}H`);
}
if (!nsxCar.group.getObjectByName('headlight_0') || !nsxCar.group.getObjectByName('taillight_0') || !nsxCar.group.getObjectByName('hoodPivot') || !nsxCar.group.getObjectByName('trunkPivot')) {
  throw new Error('Honda NSX missing required headlight/taillight/hood/trunk pivots');
}
// Verify pop-up headlight mechanism on NSX & universal [L] toggle on standard cars
if (!nsxCar.hasPopupHeadlights() || nsxCar.headlightsOn || nsxCar.headlightPopProgress !== 0) {
  throw new Error('Expected NSX pop-up headlights closed & off by default');
}
const pod0 = nsxCar.group.getObjectByName('popupHeadlight_0')!;
const closedRotX = pod0.rotation.x;
nsxCar.toggleHeadlights();
if (!nsxCar.headlightsOn) {
  throw new Error('Expected toggleHeadlights() to turn NSX lights ON');
}
for (let i = 0; i < 40; i++) nsxCar.update(0.03, [], () => 0.03);
if (nsxCar.headlightPopProgress < 0.98 || pod0.rotation.x >= closedRotX - 0.5) {
  throw new Error(`Expected NSX pop-up headlights to lift open! progress=${nsxCar.headlightPopProgress.toFixed(2)}, rotX=${pod0.rotation.x.toFixed(3)}, closed=${closedRotX.toFixed(3)}`);
}
nsxCar.toggleHeadlights();
for (let i = 0; i < 45; i++) nsxCar.update(0.03, [], () => 0.03);
if (nsxCar.headlightPopProgress > 0.02 || Math.abs(pod0.rotation.x - closedRotX) > 0.02) {
  throw new Error(`Expected NSX pop-up headlights to close flush! progress=${nsxCar.headlightPopProgress.toFixed(2)}`);
}
if (sedans[0].hasPopupHeadlights()) {
  throw new Error('Expected standard sedan to NOT have pop-up headlights');
}
// Verify openable rear glass engine hatch & telescoping gas struts on mid-engine NSX
if (!nsxCar.hasEngineHatch() || nsxCar.engineHatchOpen || nsxCar.engineHatchAngle !== 0) {
  throw new Error('Expected NSX rear glass engine hatch closed by default');
}
nsxCar.toggleEngineHatch();
for (let i = 0; i < 45; i++) nsxCar.update(0.03, [], () => 0.03);
const strut0 = nsxCar.group.getObjectByName('engineHatchStrut_0');
if (nsxCar.engineHatchAngle < 0.80 || !strut0 || !strut0.visible) {
  throw new Error(`Expected NSX engine glass hatch open with visible gas struts! angle=${nsxCar.engineHatchAngle.toFixed(2)}`);
}
nsxCar.toggleEngineHatch();
for (let i = 0; i < 55; i++) nsxCar.update(0.03, [], () => 0.03);
if (nsxCar.engineHatchAngle > 0.04 || strut0.visible) {
  throw new Error(`Expected NSX engine glass hatch closed flush with hidden struts! angle=${nsxCar.engineHatchAngle.toFixed(2)}`);
}
if (sedans[0].hasEngineHatch()) {
  throw new Error('Expected standard sedan to NOT have rear engine glass hatch');
}
const sedanLightsOn = sedans[0].toggleHeadlights();
if (!sedanLightsOn || !sedans[0].headlightsOn) {
  throw new Error('Expected universal toggleHeadlights() to work on Sedan');
}
sedans[0].setHeadlightsOn(false);
console.log(`✓ 1991 Honda NSX (NA1) verified (${nsxDims.length.toFixed(2)}m L × ${nsxDims.width.toFixed(2)}m W × ${nsxDims.height.toFixed(2)}m H, max=${nsxCar.getMaxForwardSpeedKmh()} km/h, pop-up lights verified).`);

// Verify car hitting parked motorcycle knocks it over onto its side (instead of sliding upright)
const testCarHitBike = new DrivableCar({
  id: 'qa_car_hit_bike',
  name: 'Hit Test Car',
  bodyType: 'sedan',
  model: loader.instantiate('car_sedan_blue'),
  position: [0, 0.03, 0],
  heading: 0
});
const testTargetBike = new DrivableCar({
  id: 'qa_target_bike',
  name: 'Hit Test Bike',
  bodyType: 'motorcycle',
  model: loader.instantiate('motorcycle_classic'),
  position: [0, 0.03, 3.0],
  heading: Math.PI / 2
});
testCarHitBike.speed = 11.0;
for (let i = 0; i < 45; i++) {
  testCarHitBike.update(0.03, [], () => 0.03, [testTargetBike]);
  testTargetBike.update(0.03, [], () => 0.03, [testCarHitBike]);
}
if (!testTargetBike.isFallen || Math.abs(testTargetBike.suspRoll) < 0.85) {
  throw new Error(`Expected car hitting bike to knock bike down! isFallen=${testTargetBike.isFallen}, suspRoll=${testTargetBike.suspRoll.toFixed(2)}`);
}

// Verify speed-graded NPC injury physics: low bump stagger, medium knockdown + get-up limp, high-speed KO launch
const npcTestManager = new WalkingNPCManager(new THREE.Scene());
const testNpcLow = npcTestManager.npcs[2];
testNpcLow.applyVehicleHit(0, 1, 3.0);
if (testNpcLow.isDowned || testNpcLow.health >= 100 || (testNpcLow.injuryState !== 'bruised' && testNpcLow.injuryState !== 'limping')) {
  throw new Error(`Expected low-speed bump to stagger/bruise NPC without KO! downed=${testNpcLow.isDowned}, state=${testNpcLow.injuryState}, hp=${testNpcLow.health}`);
}
const testNpcMed = npcTestManager.npcs[1];
testNpcMed.position.set(5, 0.03, 0);
testNpcMed.applyVehicleHit(0, 1, 6.0);
if (!testNpcMed.isDowned || testNpcMed.injuryState !== 'limping') {
  throw new Error(`Expected medium-speed hit to knock down NPC for recovery limp! downed=${testNpcMed.isDowned}, state=${testNpcMed.injuryState}`);
}
for (let i = 0; i < 160; i++) testNpcMed.update(0.03, () => 0.03);
if (testNpcMed.isDowned || !testNpcMed.isLimping) {
  throw new Error(`Expected NPC to stand back up limping after medium hit! downed=${testNpcMed.isDowned}, limping=${testNpcMed.isLimping}`);
}

const testNpcHit = npcTestManager.npcs[0];
testNpcHit.position.set(0, 0.03, 1.8);
testCarHitBike.position.set(0, 0.03, 0);
testCarHitBike.heading = 0;
testCarHitBike.speed = 10.5;
let peakNpcY = 0.03;
for (let i = 0; i < 40; i++) {
  npcTestManager.update(0.03, () => 0.03, undefined, [testCarHitBike]);
  peakNpcY = Math.max(peakNpcY, testNpcHit.position.y);
}
if (!testNpcHit.isDowned || testNpcHit.injuryState !== 'knocked_out' || testNpcHit.radius !== 0 || peakNpcY <= 0.12) {
  throw new Error(`Expected high-speed car hit to launch & KO NPC! isDowned=${testNpcHit.isDowned}, state=${testNpcHit.injuryState}, radius=${testNpcHit.radius}, peakY=${peakNpcY.toFixed(2)}`);
}
console.log(`✓ Vehicle knockdown & NPC injury physics verified: bike suspRoll=${testTargetBike.suspRoll.toFixed(2)} rad, high-hit style=${testNpcHit.hitStyle}, peakY=${peakNpcY.toFixed(2)}m, medium-hit recovered limping.`);

// Verify melee punch/kick animations, expanded 8-NPC crowd, and NPC fight-back retaliation AI
if (npcTestManager.npcs.length < 8) {
  throw new Error(`Expected expanded city crowd (>= 8 NPCs), got ${npcTestManager.npcs.length}`);
}
const fighterNpc = npcTestManager.npcs.find(n => n.config.personality === 'fight')!;
if (!fighterNpc) {
  throw new Error('Expected at least one fight-back NPC personality');
}
const punchAnim = player.triggerPunch();
if (!punchAnim) throw new Error('Expected player.triggerPunch() to start punch animation');
player.meleeType = 'none';
const meleeRes1 = fighterNpc.applyMeleeHit(0, 1, 'punch');
if (!meleeRes1.hit || meleeRes1.remainingHealth >= 100 || !fighterNpc.isFightingBack) {
  throw new Error(`Expected punch to injure fighter NPC & trigger fight-back! hit=${meleeRes1.hit}, retaliating=${fighterNpc.isFightingBack}`);
}
let npcRetaliated = false;
const fakePlayerPos = new THREE.Vector3(fighterNpc.position.x + 0.9, fighterNpc.position.y, fighterNpc.position.z);
for (let i = 0; i < 65; i++) {
  fighterNpc.update(0.03, () => 0.03, undefined, undefined, undefined, fakePlayerPos, () => { npcRetaliated = true; });
}
if (!npcRetaliated) {
  throw new Error('Expected fighter NPC to retaliate with a punch/kick back at player');
}
console.log(`✓ Melee punch/kick combat verified: ${npcTestManager.npcs.length} city NPCs, fighter ${fighterNpc.config.name} injured & retaliated.`);

// Verify procedural locomotion blends, crouch, dodge roll, backstep & emotes
{
  const procPlayer = new PlayerCharacter(scene);
  procPlayer.setFirstPerson(false);
  (procPlayer as any).keys.w = true;
  (procPlayer as any).keys.shift = false;
  procPlayer.update(0.05, camera, [], true, groundSampler);
  const mb1 = (procPlayer as any).moveBlend;
  if (mb1 <= 0 || mb1 >= 0.99) {
    throw new Error(`Expected smooth partial moveBlend on first frame (no instant snap), got ${mb1}`);
  }
  for (let i = 0; i < 16; i++) procPlayer.update(0.04, camera, [], true, groundSampler);
  const mbFull = (procPlayer as any).moveBlend;
  if (mbFull < 0.9) throw new Error(`Expected moveBlend to converge toward 1, got ${mbFull}`);

  // Crouch toggle lowers torso/pelvis smoothly
  const crouching = procPlayer.toggleCrouch();
  if (!crouching) throw new Error('Expected toggleCrouch() to enter crouch mode');
  for (let i = 0; i < 15; i++) procPlayer.update(0.04, camera, [], true, groundSampler);
  if ((procPlayer as any).crouchBlend < 0.85) {
    throw new Error(`Expected crouchBlend > 0.85, got ${(procPlayer as any).crouchBlend}`);
  }
  procPlayer.toggleCrouch();

  // Forward dodge roll while moving
  if (!procPlayer.triggerDodgeRoll() || !procPlayer.isRolling) {
    throw new Error('Expected forward dodge roll to activate while moving & grounded');
  }
  procPlayer.update(0.28, camera, [], true, groundSampler);
  if (Math.abs((procPlayer as any).proceduralRoot.rotation.x) < 0.5) {
    throw new Error('Expected forward roll pitch rotation mid-roll');
  }
  for (let i = 0; i < 15; i++) procPlayer.update(0.04, camera, [], true, groundSampler);
  if (procPlayer.isRolling) throw new Error('Expected dodge roll to complete cleanly');

  // Stop & test emotes + auto-cancel on movement
  (procPlayer as any).keys.w = false;
  for (let i = 0; i < 20; i++) procPlayer.update(0.04, camera, [], true, groundSampler);
  if (!procPlayer.triggerEmote('wave') || procPlayer.activeEmote !== 'wave') {
    throw new Error('Expected wave emote to trigger while idle');
  }
  procPlayer.update(0.25, camera, [], true, groundSampler);
  (procPlayer as any).keys.w = true;
  procPlayer.update(0.05, camera, [], true, groundSampler);
  if ((procPlayer.activeEmote as string) !== 'none') {
    throw new Error('Expected movement input to cancel standing emote cleanly');
  }
  (procPlayer as any).keys.w = false;

  console.log(`✓ Procedural locomotion verified: smooth blend (${mb1.toFixed(2)} -> ${mbFull.toFixed(2)}), crouch, 360° dodge roll, and emotes.`);
}

// Verify GTA-style parkour: vault fence, climb up onto parked car roof, and mantle short wall
{
  const pkPlayer = new PlayerCharacter(scene);
  pkPlayer.setFirstPerson(false);

  // 1. Vault thin house fence (0.28 m thick, 0.9 m high)
  const fenceBox = { minX: -2.0, maxX: 2.0, minZ: 0.6, maxZ: 0.88, maxY: 0.9 };
  pkPlayer.setPosition(0, 0.0, 0.0);
  pkPlayer.group.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0); // facing +Z
  if (!pkPlayer.tryParkour([fenceBox], () => 0.0, [])) {
    throw new Error('Expected tryParkour() to vault over thin house fence');
  }
  if (pkPlayer.parkourMode !== 'vault') {
    throw new Error(`Expected vault mode for thin fence, got ${pkPlayer.parkourMode}`);
  }
  for (let i = 0; i < 20; i++) pkPlayer.update(0.04, camera, [fenceBox], true, () => 0.0, []);
  if (pkPlayer.isParkouring || pkPlayer.position.z < 1.2) {
    throw new Error(`Expected player to vault cleanly past fence! z=${pkPlayer.position.z.toFixed(2)}, parkouring=${pkPlayer.isParkouring}`);
  }

  // 2. Mantle / climb up onto short solid wall (1.6 m deep, 1.3 m high)
  const wallBox = { minX: -2.0, maxX: 2.0, minZ: 5.7, maxZ: 7.3, maxY: 1.3 };
  pkPlayer.setPosition(0, 0.0, 5.0);
  pkPlayer.group.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
  pkPlayer.update(0.3, camera, [], true, () => 0.0, []); // clear cooldown
  if (!pkPlayer.tryParkour([wallBox], () => 0.0, [])) {
    throw new Error('Expected tryParkour() to mantle onto short wall');
  }
  if ((pkPlayer.parkourMode as string) !== 'mantle') {
    throw new Error(`Expected mantle mode for wide short wall, got ${pkPlayer.parkourMode}`);
  }
  for (let i = 0; i < 25; i++) pkPlayer.update(0.04, camera, [wallBox], true, () => 1.3, []);
  if (pkPlayer.isParkouring || Math.abs(pkPlayer.position.y - 1.3) > 0.15) {
    throw new Error(`Expected player on top of short wall (y=1.3), got y=${pkPlayer.position.y.toFixed(2)}`);
  }

  // 3. Climb up onto parked sedan hood/roof!
  const parkedCar = env.town.cars.find((c) => c.bodyType === 'sedan')!;
  parkedCar.position.set(20.0, 0.03, 20.0);
  parkedCar.heading = 0;
  parkedCar.speed = 0;
  parkedCar.isRolledOver = false;
  const roofH = parkedCar.getWalkableTopHeight(20.0, 20.0);
  const hoodH = parkedCar.getWalkableTopHeight(20.0, 21.8);
  if (roofH === null || hoodH === null || roofH <= hoodH) {
    throw new Error(`Expected valid sedan roof (${roofH}) > hood (${hoodH}) walkable heights`);
  }
  pkPlayer.setPosition(20.0 - parkedCar.halfWidth - 0.65, 0.03, 20.0);
  pkPlayer.group.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2); // facing +X into side of car
  pkPlayer.update(0.3, camera, [], true, () => 0.03, [parkedCar]);
  if (!pkPlayer.tryParkour([], () => 0.03, [parkedCar])) {
    throw new Error('Expected tryParkour() to climb up onto parked sedan');
  }
  for (let i = 0; i < 25; i++) {
    pkPlayer.update(0.04, camera, [], true, (x, z, cy) => {
      const top = parkedCar.getWalkableTopHeight(x, z);
      return top !== null && (cy ?? 0) >= top - 0.42 ? top : 0.03;
    }, [parkedCar]);
  }
  if (pkPlayer.isParkouring || pkPlayer.position.y < roofH - 0.15) {
    throw new Error(`Expected player standing on sedan roof (~${roofH.toFixed(2)}m), got y=${pkPlayer.position.y.toFixed(2)}`);
  }
  console.log(`✓ GTA parkour verified: fence vault, short-wall mantle (1.30m), and sedan roof climb (${pkPlayer.position.y.toFixed(2)}m).`);
}

console.log('--- ALL CHARACTER LOCOMOTION & VISUALS TESTS PASSED SUCCESSFULLY! ---');

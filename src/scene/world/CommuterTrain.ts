import * as THREE from 'three';
import { Textures } from '../Textures';
import { batchStaticMeshes } from '../StaticBatcher';
import { createHeadlightBeamMaterial } from '../vehicles/HeadlightBeamShader';
import type { RailNetwork, RailStationAnchor } from './RailNetwork';

export type TrainState = 'cruising' | 'braking' | 'dwelling';

export interface TrainBoardInfo {
  stationName: string;
  nextStationName: string;
  dwellRemaining: number;
  doorsOpen: boolean;
}

export interface TrainRidePose {
  position: THREE.Vector3;
  heading: number;
  coachRight: THREE.Vector3;
  coachForward: THREE.Vector3;
  speed: number;
  state: TrainState;
  currentStationName: string;
  nextStationName: string;
  dwellRemaining: number;
}

interface TrainCarRig {
  group: THREE.Group;
  frontOffset: number;
  bogieFront: THREE.Group;
  bogieRear: THREE.Group;
  wheels: THREE.Object3D[];
  doorsPos: Array<{ leftLeaf: THREE.Mesh; rightLeaf: THREE.Mesh }>;
  doorsNeg: Array<{ leftLeaf: THREE.Mesh; rightLeaf: THREE.Mesh }>;
}

/**
 * Helper to apply clean horizontal side-projection UVs to extruded carbody shells
 * so livery stripes, brushed aluminum flutes & emblems align razor-sharp along both flanks.
 */
function applyBoxSideUVs(geo: THREE.BufferGeometry, halfLen: number, yMin: number, yMax: number): void {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  const invLen = 1 / Math.max(0.01, halfLen * 2);
  const invH = 1 / Math.max(0.01, yMax - yMin);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.72) {
      uv[i * 2] = (z + halfLen) * invLen;
      uv[i * 2 + 1] = (x + 1.25) / 2.5;
    } else if (nx >= 0.35) {
      uv[i * 2] = (z + halfLen) * invLen;
      uv[i * 2 + 1] = (y - yMin) * invH;
    } else {
      uv[i * 2] = (x + 1.25) / 2.5;
      uv[i * 2 + 1] = (y - yMin) * invH;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/**
 * PROCEDURALLY MODELED & MAPPED 3-CAR ARTICULATED COMMUTER TRAIN ("SILVERPINE EXPRESS")
 *
 * Uses ExtrudeGeometry tumblehome carbody shells, swept aerodynamic cab noses, LatheGeometry
 * flanged steel wheelsets/buffers/insulators, TubeGeometry helical coil springs/pantograph/hoses,
 * accordion inter-car gangway bellows, lit contoured-seat passenger saloons, and sliding plug doors.
 *
 * Loops autonomously around RailNetwork, brakes smoothly into every station, opens platform-side
 * doors for 8 seconds, and lets the player board/exit with [E].
 */
export class CommuterTrain {
  public readonly group: THREE.Group = new THREE.Group();
  private readonly rail: RailNetwork;
  private readonly cars: TrainCarRig[] = [];
  private readonly gangways: THREE.Mesh[] = [];
  private readonly wheelRadius = 0.30;
  private readonly trackGauge = 1.435;
  private readonly railTopOffset = 0.285;
  private readonly axleY = 0.285 + 0.30; // 0.585 m above sample.position.y

  // Consist spacing along loop (front car -> center coach -> tail car)
  private readonly carOffsets = [9.8, 0.0, -9.8];

  // Loop motion & station autopilot state
  public distance: number = 0;
  public speed: number = 0;
  public state: TrainState = 'cruising';
  public dwellTimer: number = 0;
  public doorOpenAmount: number = 0;
  private wheelAngle: number = 0;
  private activeStation: RailStationAnchor | null = null;
  private nextStationIdx: number = 0;
  private sortedStations: RailStationAnchor[] = [];
  private lastStopStationId: string | null = null;
  private stopCooldown: number = 0;

  // Player riding state
  public isPlayerAboard: boolean = false;
  private ridingCarIdx: number = 1; // Center passenger lounge coach
  private seatLocalOffset = new THREE.Vector3(-0.72, 1.38, 0.45); // Left panoramic window seat
  private ridePose: TrainRidePose = {
    position: new THREE.Vector3(),
    heading: 0,
    coachRight: new THREE.Vector3(1, 0, 0),
    coachForward: new THREE.Vector3(0, 0, 1),
    speed: 0,
    state: 'cruising',
    currentStationName: '',
    nextStationName: '',
    dwellRemaining: 0
  };

  private readonly maxSpeed = 11.2; // ~40 km/h scenic express pace
  private readonly accelRate = 2.6;
  private readonly brakeRate = 3.1;
  private readonly dwellDuration = 8.0;

  // Shared procedural PBR materials
  private readonly roofMat: THREE.MeshStandardMaterial;
  private readonly metalFrameMat: THREE.MeshStandardMaterial;
  private readonly darkSteelMat: THREE.MeshStandardMaterial;
  private readonly bogieMat: THREE.MeshStandardMaterial;
  private readonly rubberMat: THREE.MeshStandardMaterial;
  private readonly glassMat: THREE.MeshPhysicalMaterial;
  private readonly wheelFaceMat: THREE.MeshStandardMaterial;
  private readonly chromeMat: THREE.MeshStandardMaterial;
  private readonly interiorFloorMat: THREE.MeshStandardMaterial;
  private readonly interiorWallMat: THREE.MeshStandardMaterial;
  private readonly seatFabricMat: THREE.MeshStandardMaterial;
  private readonly seatTrimMat: THREE.MeshStandardMaterial;
  private readonly ceilingGlowMat: THREE.MeshStandardMaterial;
  private readonly headlightMat: THREE.MeshStandardMaterial;
  private readonly tailLightMat: THREE.MeshStandardMaterial;
  private readonly ditchLightMat: THREE.MeshStandardMaterial;
  private readonly doorMat: THREE.MeshStandardMaterial;
  private readonly ledSignMat: THREE.MeshStandardMaterial;
  private readonly insulatorMat: THREE.MeshStandardMaterial;
  private readonly headlightConeMat: THREE.ShaderMaterial;
  private readonly headlightCones: THREE.Mesh[] = [];
  private ambientBeamVisibility: number = 0.0;
  private currentBeamVisibility: number = 0.0;

  public setAmbientBeamVisibility(visibility: number): void {
    this.ambientBeamVisibility = Math.max(0, Math.min(1, visibility));
  }
  private readonly pantoArmGroup = new THREE.Group();
  private readonly pantoUpperGroup = new THREE.Group();

  // Temp vectors (zero alloc inside update loop)
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _tmpMat = new THREE.Matrix4();
  private readonly _localRight = new THREE.Vector3();
  private readonly _localUp = new THREE.Vector3();
  private readonly _tmpVec = new THREE.Vector3();
  private readonly _tmpVec2 = new THREE.Vector3();

  constructor(scene: THREE.Scene, rail: RailNetwork) {
    this.rail = rail;
    this.group.name = 'SilverpineExpressTrain';

    // Build shared PBR materials
    this.roofMat = Textures.buildPBRMaterial(
      { color: 0xe2e8f0, roughness: 0.52, metalness: 0.55 },
      Textures.createTrainRoofTexture(),
      { normalStrength: 1.5, minRough: 0.36, maxRough: 0.72 }
    );
    this.metalFrameMat = Textures.buildPBRMaterial(
      { color: 0x334155, roughness: 0.38, metalness: 0.80 },
      Textures.createBrushedMetalTexture(2, 2),
      { normalStrength: 0.9, minRough: 0.28, maxRough: 0.54 }
    );
    this.darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.52,
      metalness: 0.72
    });
    this.bogieMat = new THREE.MeshStandardMaterial({
      color: 0x262c34,
      roughness: 0.64,
      metalness: 0.62
    });
    this.rubberMat = new THREE.MeshStandardMaterial({
      color: 0x181c22,
      roughness: 0.94,
      metalness: 0.04
    });
    // Use glossy clearcoat + IBL glass WITHOUT `transmission` (transmission forces Three.js
    // to re-render the ENTIRE 3D scene into a second full-res framebuffer every single frame!).
    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      roughness: 0.08,
      metalness: 0.14,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      side: THREE.DoubleSide,
      envMapIntensity: 1.65
    });
    this.wheelFaceMat = Textures.buildPBRMaterial(
      { color: 0xe2e8f0, roughness: 0.34, metalness: 0.84 },
      Textures.createTrainWheelTexture(),
      { normalStrength: 1.1, minRough: 0.24, maxRough: 0.60 }
    );
    this.chromeMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.16,
      metalness: 0.94,
      envMapIntensity: 1.6
    });
    this.interiorFloorMat = Textures.buildPBRMaterial(
      { color: 0x475569, roughness: 0.78 },
      Textures.createKitchenTile(3, 8),
      { normalStrength: 0.7, minRough: 0.62, maxRough: 0.88 }
    );
    this.interiorWallMat = new THREE.MeshStandardMaterial({
      color: 0xeef2f6,
      roughness: 0.68,
      metalness: 0.05
    });
    this.seatFabricMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.86,
      metalness: 0.04
    });
    this.seatTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.48,
      metalness: 0.20
    });
    this.ceilingGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfef3c7,
      emissiveIntensity: 1.75,
      roughness: 0.2
    });
    this.headlightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfffbeb,
      emissiveIntensity: 3.4,
      roughness: 0.1
    });
    this.tailLightMat = new THREE.MeshStandardMaterial({
      color: 0xff4d4f,
      emissive: 0xef4444,
      emissiveIntensity: 3.2,
      roughness: 0.15
    });
    this.ditchLightMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.2,
      roughness: 0.15
    });
    this.doorMat = Textures.buildPBRMaterial(
      { color: 0xf8fafc, roughness: 0.34, metalness: 0.52 },
      Textures.createTrainDoorTexture(),
      { normalStrength: 1.0, minRough: 0.22, maxRough: 0.56 }
    );
    this.ledSignMat = new THREE.MeshStandardMaterial({
      map: Textures.createTrainDestinationTexture('LOOP EXPRESS'),
      emissiveMap: Textures.createTrainDestinationTexture('LOOP EXPRESS'),
      emissive: new THREE.Color(0xfbbf24),
      emissiveIntensity: 1.5,
      roughness: 0.25
    });
    this.insulatorMat = new THREE.MeshStandardMaterial({
      color: 0x7c2d12,
      roughness: 0.28,
      metalness: 0.12
    });
    this.headlightConeMat = createHeadlightBeamMaterial({
      color: 0xfff7d6,
      maxOpacity: 0.14,
      edgePower: 2.8,
      falloffPower: 2.4
    });

    // Sort stations along loop distance so arrival order matches travel direction
    this.sortedStations = [...this.rail.stations].sort((a, b) => a.trackDistance - b.trackDistance);

    // Build 3 articulated cars (Lead Power Car, Center Lounge Coach, Rear Driving Trailer)
    this.cars.push(this.buildCar('lead', '01', 9.0, this.carOffsets[0]));
    this.cars.push(this.buildCar('coach', '02', 8.4, this.carOffsets[1]));
    this.cars.push(this.buildCar('tail', '03', 9.0, this.carOffsets[2]));

    // Build 2 ribbed accordion gangway bellows linking the 3 cars
    for (let i = 0; i < 2; i++) {
      const gw = this.buildGangwayBellows();
      this.gangways.push(gw);
      this.group.add(gw);
    }

    // Start train stopped right at Auto Gallery Central (station #0) with doors open so player sees it immediately!
    if (this.sortedStations.length > 0) {
      const st0 = this.sortedStations[0];
      this.distance = st0.trackDistance;
      this.state = 'dwelling';
      this.activeStation = st0;
      this.lastStopStationId = st0.id;
      this.dwellTimer = this.dwellDuration;
      this.doorOpenAmount = 1.0;
      this.nextStationIdx = 1 % this.sortedStations.length;
    }

    this.applyConsistTransforms(0);
    scene.add(this.group);
  }

  /**
   * Builds a single sculpted passenger car using curved tumblehome ExtrudeGeometry shells,
   * interior contoured seats, sliding plug doors, LatheGeometry flanged wheelsets,
   * TubeGeometry springs/handrails, and aerodynamic cab nose (on lead/tail cars).
   */
  private buildCar(
    role: 'lead' | 'coach' | 'tail',
    carLabel: string,
    bodyLen: number,
    frontOffset: number
  ): TrainCarRig {
    const car = new THREE.Group();
    car.name = `TrainCar_${role}_${carLabel}`;
    const halfLen = bodyLen * 0.5;
    const halfW = 1.25;

    const liveryMat = Textures.buildPBRMaterial(
      { color: 0xffffff, roughness: 0.34, metalness: 0.42 },
      Textures.createTrainLiveryTexture(carLabel),
      { normalStrength: 1.0, minRough: 0.22, maxRough: 0.58 }
    );

    // 1. Curved Tumblehome Lower Skirt & Chassis Underframe (ExtrudeGeometry cross-section)
    const lowerShape = new THREE.Shape();
    lowerShape.moveTo(-halfW + 0.14, 0.54);
    lowerShape.lineTo(halfW - 0.14, 0.54);
    lowerShape.quadraticCurveTo(halfW, 0.62, halfW, 0.86);
    lowerShape.lineTo(halfW, 1.56);
    lowerShape.lineTo(halfW - 0.10, 1.56);
    lowerShape.lineTo(halfW - 0.10, 0.82);
    lowerShape.lineTo(-halfW + 0.10, 0.82);
    lowerShape.lineTo(-halfW + 0.10, 1.56);
    lowerShape.lineTo(-halfW, 1.56);
    lowerShape.lineTo(-halfW, 0.86);
    lowerShape.quadraticCurveTo(-halfW, 0.62, -halfW + 0.14, 0.54);

    const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
      depth: bodyLen,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 2
    });
    lowerGeo.translate(0, 0, -halfLen);
    applyBoxSideUVs(lowerGeo, halfLen, 0.54, 3.42);
    const lowerShell = new THREE.Mesh(lowerGeo, liveryMat);
    lowerShell.castShadow = true;
    lowerShell.receiveShadow = true;
    car.add(lowerShell);

    // 2. Elliptical Curved Roof Crown Shell (ExtrudeGeometry — smooth commuter arch, zero box top!)
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-halfW, 2.74);
    roofShape.quadraticCurveTo(-halfW + 0.04, 3.16, -halfW + 0.34, 3.32);
    roofShape.quadraticCurveTo(0, 3.50, halfW - 0.34, 3.32);
    roofShape.quadraticCurveTo(halfW - 0.04, 3.16, halfW, 2.74);
    roofShape.lineTo(halfW - 0.09, 2.74);
    roofShape.quadraticCurveTo(halfW - 0.14, 3.08, halfW - 0.40, 3.22);
    roofShape.quadraticCurveTo(0, 3.38, -halfW + 0.40, 3.22);
    roofShape.quadraticCurveTo(-halfW + 0.14, 3.08, -halfW + 0.09, 2.74);
    roofShape.closePath();

    const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
      depth: bodyLen,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.025,
      bevelSegments: 2
    });
    roofGeo.translate(0, 0, -halfLen);
    applyBoxSideUVs(roofGeo, halfLen, 2.70, 3.50);
    const roofMesh = new THREE.Mesh(roofGeo, this.roofMat);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    car.add(roofMesh);

    // Longitudinal brushed chrome roof cantrail drip moldings
    for (const side of [-1, 1]) {
      const railCurve = new THREE.LineCurve3(
        new THREE.Vector3(side * (halfW - 0.03), 2.77, -halfLen),
        new THREE.Vector3(side * (halfW - 0.03), 2.77, halfLen)
      );
      const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 2, 0.028, 6, false), this.chromeMat);
      car.add(rail);
    }

    // 3. Structural Window Pillars + Panoramic Tinted Side Glass (leaving clear door bays!)
    const windowFrameGeo = new THREE.BoxGeometry(0.10, 1.24, 0.18);
    const pillarPositions = [-halfLen + 0.35, -2.55, -0.78, 0.78, 2.55, halfLen - 0.35];
    for (const side of [-1, 1]) {
      for (const pz of pillarPositions) {
        const pillar = new THREE.Mesh(windowFrameGeo, this.metalFrameMat);
        pillar.position.set(side * (halfW - 0.05), 2.15, pz);
        car.add(pillar);
      }
      // Large panoramic tinted glass panes spanning between pillars (outside door bays)
      const paneSpans: Array<[number, number]> = [
        [-halfLen + 0.44, -2.64],
        [-0.69, 0.69],
        [2.64, halfLen - 0.44]
      ];
      for (const [z0, z1] of paneSpans) {
        const pLen = z1 - z0;
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(pLen, 1.12), this.glassMat);
        pane.position.set(side * (halfW - 0.03), 2.15, (z0 + z1) * 0.5);
        pane.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        car.add(pane);
        // Dark anodized rubber window gasket rails top & bottom
        const gasketTop = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, pLen + 0.06), this.darkSteelMat);
        gasketTop.position.set(side * (halfW - 0.04), 2.71, (z0 + z1) * 0.5);
        const gasketBot = gasketTop.clone();
        gasketBot.position.y = 1.59;
        car.add(gasketTop, gasketBot);
      }
    }

    // 4. Sliding Double Plug Doors (both flanks — open smoothly on platform side at stations!)
    const doorsPos: Array<{ leftLeaf: THREE.Mesh; rightLeaf: THREE.Mesh }> = [];
    const doorsNeg: Array<{ leftLeaf: THREE.Mesh; rightLeaf: THREE.Mesh }> = [];
    const doorBays = role === 'coach' ? [-1.66, 1.66] : [role === 'lead' ? -1.66 : 1.66];
    for (const bz of doorBays) {
      for (const side of [-1, 1]) {
        const leafW = 0.72;
        const leafGeo = new THREE.BoxGeometry(0.065, 1.90, leafW);
        const leftLeaf = new THREE.Mesh(leafGeo, this.doorMat);
        const rightLeaf = new THREE.Mesh(leafGeo, this.doorMat);
        leftLeaf.position.set(side * (halfW - 0.015), 1.80, bz - leafW * 0.5 - 0.005);
        rightLeaf.position.set(side * (halfW - 0.015), 1.80, bz + leafW * 0.5 + 0.005);
        car.add(leftLeaf, rightLeaf);
        if (side > 0) doorsPos.push({ leftLeaf, rightLeaf });
        else doorsNeg.push({ leftLeaf, rightLeaf });
      }
    }

    // 5. Detailed Lit Passenger Interior Saloon (visible through windows & FPP window seat!)
    this.buildCarInterior(car, bodyLen, role);

    // 6. Bulkhead End Walls (at coupling ends)
    const endWallShape = new THREE.Shape();
    endWallShape.moveTo(-halfW + 0.10, 0.80);
    endWallShape.lineTo(halfW - 0.10, 0.80);
    endWallShape.lineTo(halfW - 0.10, 2.74);
    endWallShape.quadraticCurveTo(0, 3.36, -halfW + 0.10, 2.74);
    endWallShape.closePath();
    const endGeo = new THREE.ExtrudeGeometry(endWallShape, { depth: 0.14, bevelEnabled: false });
    if (role !== 'lead') {
      const frontBulk = new THREE.Mesh(endGeo, this.darkSteelMat);
      frontBulk.position.z = halfLen - 0.14;
      car.add(frontBulk);
    }
    if (role !== 'tail') {
      const rearBulk = new THREE.Mesh(endGeo, this.darkSteelMat);
      rearBulk.position.z = -halfLen;
      car.add(rearBulk);
    }

    // 7. Aerodynamic Sculpted Nose / Tail Cab + Cowcatcher + Headlights/Taillights + Coupler
    if (role === 'lead' || role === 'tail') {
      this.buildAerodynamicNose(car, halfLen, role === 'lead');
    }

    // 8. Rooftop Sculpted HVAC Shrouds + Active Diamond Pantograph (on Lead Power Car)
    this.buildRoofEquipment(car, role);

    // 9. Twin Articulated Bogies with LatheGeometry Flanged Steel Wheels & TubeGeometry Coil Springs
    const bogieZ = bodyLen * 0.31;
    const wheels: THREE.Object3D[] = [];
    const bogieFront = this.buildBogie(wheels);
    bogieFront.position.set(0, 0, bogieZ);
    const bogieRear = this.buildBogie(wheels);
    bogieRear.position.set(0, 0, -bogieZ);
    car.add(bogieFront, bogieRear);

    // 10. Underbody Battery / Traction Inverter Fairings between bogies
    const invShape = new THREE.Shape();
    invShape.moveTo(-0.98, 0.38);
    invShape.lineTo(0.98, 0.38);
    invShape.lineTo(1.06, 0.72);
    invShape.lineTo(-1.06, 0.72);
    invShape.closePath();
    const invGeo = new THREE.ExtrudeGeometry(invShape, { depth: 2.35, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 2 });
    invGeo.translate(0, 0, -1.175);
    const invBox = new THREE.Mesh(invGeo, this.bogieMat);
    car.add(invBox);

    // Batch static car parts by material signature while keeping doors, wheels, bogies & pantograph articulated!
    const dynamicParts: THREE.Object3D[] = [bogieFront, bogieRear];
    if (role === 'lead') dynamicParts.push(this.pantoArmGroup);
    for (const d of doorsPos) dynamicParts.push(d.leftLeaf, d.rightLeaf);
    for (const d of doorsNeg) dynamicParts.push(d.leftLeaf, d.rightLeaf);
    batchStaticMeshes(car, {
      excludeObjects: dynamicParts,
      namePrefix: `TrainStatic_${role}`
    });

    this.group.add(car);
    return { group: car, frontOffset, bogieFront, bogieRear, wheels, doorsPos, doorsNeg };
  }

  /**
   * Builds a sweeping aerodynamic commuter-train cab nose cone using ExtrudeGeometry
   * side contours, curved panoramic windshield, twin LED headlights/taillights,
   * glowing amber LED destination board, cowcatcher skirt & Scharfenberg coupler.
   */
  private buildAerodynamicNose(car: THREE.Group, halfLen: number, isFront: boolean): void {
    const dir = isFront ? 1 : -1;
    const nose = new THREE.Group();
    nose.position.z = dir * halfLen;
    if (!isFront) nose.rotation.y = Math.PI;

    // 1. Sleek Swept Nose Shell Profile (in YZ plane, rotated onto X width!)
    const sideProfile = new THREE.Shape();
    sideProfile.moveTo(0, 0.56);
    sideProfile.lineTo(1.55, 0.62);
    sideProfile.quadraticCurveTo(2.05, 0.85, 2.02, 1.32); // Bullet nose prow
    sideProfile.quadraticCurveTo(1.65, 2.15, 0.88, 2.98); // Raked panoramic cab windshield slope
    sideProfile.quadraticCurveTo(0.45, 3.36, 0, 3.42);    // Roof crown blend
    sideProfile.closePath();

    const noseGeo = new THREE.ExtrudeGeometry(sideProfile, {
      depth: 2.16,
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.08,
      bevelSegments: 4
    });
    // Rotate shape X->+Z, Y->Y, extrusion Z->X centered across [-1.08, +1.08]
    noseGeo.rotateY(-Math.PI / 2);
    noseGeo.translate(1.08, 0, 0);

    const noseMat = Textures.buildPBRMaterial(
      { color: 0x1e3a5f, roughness: 0.24, metalness: 0.52 },
      Textures.createBrushedMetalTexture(2, 2),
      { normalStrength: 0.5, minRough: 0.16, maxRough: 0.42 }
    );
    const noseMesh = new THREE.Mesh(noseGeo, noseMat);
    noseMesh.castShadow = true;
    noseMesh.receiveShadow = true;
    nose.add(noseMesh);

    // 2. Brushed-silver aerodynamic nose cheek accent stripe
    const trimCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.12, 1.48, 0.0),
      new THREE.Vector3(-1.05, 1.24, 1.68),
      new THREE.Vector3(0, 1.12, 2.08),
      new THREE.Vector3(1.05, 1.24, 1.68),
      new THREE.Vector3(1.12, 1.48, 0.0)
    ]);
    const trimTube = new THREE.Mesh(new THREE.TubeGeometry(trimCurve, 24, 0.048, 8, false), this.seatTrimMat);
    nose.add(trimTube);

    // 3. Curved Raked Panoramic Cab Windshield (nested cleanly into nose slope)
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.94, 1.18), this.glassMat);
    ws.position.set(0, 2.18, 1.46);
    ws.rotation.x = -0.68;
    nose.add(ws);

    // Twin articulated windshield wiper arms
    for (const wx of [-0.38, 0.34]) {
      const wiperCurve = new THREE.LineCurve3(
        new THREE.Vector3(wx, 1.74, 1.84),
        new THREE.Vector3(wx + 0.28, 2.28, 1.38)
      );
      nose.add(new THREE.Mesh(new THREE.TubeGeometry(wiperCurve, 2, 0.015, 6, false), this.darkSteelMat));
    }

    // 4. Glowing Dot-Matrix LED Destination Headsign above windshield
    const ledSign = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.24, 0.08), this.ledSignMat);
    ledSign.position.set(0, 2.86, 1.02);
    ledSign.rotation.x = -0.45;
    nose.add(ledSign);

    // 5. Lower Sculpted Snowplow / Air-Dam Cowcatcher Skirt (ExtrudeGeometry V-wedge)
    const plowShape = new THREE.Shape();
    plowShape.moveTo(-1.12, 0.34);
    plowShape.lineTo(1.12, 0.34);
    plowShape.lineTo(0.84, 0.64);
    plowShape.lineTo(-0.84, 0.64);
    plowShape.closePath();
    const plowGeo = new THREE.ExtrudeGeometry(plowShape, { depth: 0.48, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2 });
    const plow = new THREE.Mesh(plowGeo, this.darkSteelMat);
    plow.position.set(0, 0, 1.38);
    nose.add(plow);

    // 6. LatheGeometry Headlight / Taillight Chrome Bezels + Glowing Lenses + Additive Light Cones
    const bezelPts = [
      new THREE.Vector2(0.08, 0),
      new THREE.Vector2(0.145, 0.02),
      new THREE.Vector2(0.145, 0.12),
      new THREE.Vector2(0.115, 0.15),
      new THREE.Vector2(0.095, 0.10)
    ];
    const bezelGeo = new THREE.LatheGeometry(bezelPts, 16);
    bezelGeo.rotateX(Math.PI / 2);

    const lampMat = isFront ? this.headlightMat : this.tailLightMat;
    for (const lx of [-0.66, 0.66]) {
      const bezel = new THREE.Mesh(bezelGeo, this.chromeMat);
      bezel.position.set(lx, 1.28, 1.93);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.105, 16), lampMat);
      lens.position.set(lx, 1.28, 2.075);
      nose.add(bezel, lens);

      if (isFront) {
        // Physically-attenuated volumetric headlight cone (hidden in bright daylight, faint rays in dusk/tunnels!)
        const coneGeo = new THREE.ConeGeometry(1.12, 9.5, 18, 1, true);
        // Align apex (uv.y = 1) right at the lens glass, expanding forward along +Z
        coneGeo.translate(0, -4.75, 0);
        coneGeo.rotateX(-Math.PI / 2);
        const cone = new THREE.Mesh(coneGeo, this.headlightConeMat);
        cone.position.set(lx, 1.24, 2.09);
        cone.visible = false;
        nose.add(cone);
        this.headlightCones.push(cone);

        // Lower amber ditch safety light
        const ditch = new THREE.Mesh(new THREE.CircleGeometry(0.068, 12), this.ditchLightMat);
        ditch.position.set(lx * 0.72, 0.86, 2.04);
        nose.add(ditch);
      }
    }
    // Center high-mounted marker light (cyclops beam on front, red marker on tail)
    const topLamp = new THREE.Mesh(new THREE.CircleGeometry(0.085, 14), lampMat);
    topLamp.position.set(0, 3.16, 0.72);
    topLamp.rotation.x = -0.35;
    nose.add(topLamp);

    // 7. Automatic Scharfenberg Coupler & Turned Steel Side Buffers (LatheGeometry + TubeGeometry air hoses)
    const bufPts = [
      new THREE.Vector2(0.02, 0),
      new THREE.Vector2(0.075, 0.04),
      new THREE.Vector2(0.075, 0.30),
      new THREE.Vector2(0.135, 0.34),
      new THREE.Vector2(0.135, 0.40),
      new THREE.Vector2(0.02, 0.42)
    ];
    const bufGeo = new THREE.LatheGeometry(bufPts, 14);
    bufGeo.rotateX(Math.PI / 2);
    for (const bx of [-0.56, 0.56]) {
      const buf = new THREE.Mesh(bufGeo, this.darkSteelMat);
      buf.position.set(bx, 0.86, 1.88);
      nose.add(buf);
    }
    const coupler = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.46), this.bogieMat);
    coupler.position.set(0, 0.76, 2.08);
    nose.add(coupler);

    // Curved pneumatic brake hose loops (TubeGeometry)
    for (const hx of [-0.26, 0.26]) {
      const hoseCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(hx, 0.78, 1.92),
        new THREE.Vector3(hx * 1.15, 0.50, 2.12),
        new THREE.Vector3(hx * 0.5, 0.46, 2.24)
      ]);
      nose.add(new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 10, 0.024, 6, false), this.rubberMat));
    }

    car.add(nose);
  }

  /**
   * Builds visible warm-lit passenger cabin: tiled floor, contoured ergonomic ExtrudeGeometry seats,
   * glowing ceiling LED strips, stainless grab poles & overhead handhold handrails.
   */
  private buildCarInterior(car: THREE.Group, bodyLen: number, role: 'lead' | 'coach' | 'tail'): void {
    const halfLen = bodyLen * 0.5;
    // Floor deck (sits at y = 0.82 m, just 10 cm step above 0.72 m station platform!)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.30, 0.06, bodyLen - 0.16), this.interiorFloorMat);
    floor.position.y = 0.81;
    floor.receiveShadow = true;
    car.add(floor);

    // Bright upper inner bulkhead lining & ceiling diffuser strip lights
    const ceilStrip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, bodyLen - 0.6), this.ceilingGlowMat);
    ceilStrip.position.y = 3.24;
    car.add(ceilStrip);

    // Stainless vertical grab poles & overhead loop handrails (TubeGeometry)
    for (const pz of [-2.1, 0, 2.1]) {
      if (Math.abs(pz) > halfLen - 0.8) continue;
      for (const sx of [-0.36, 0.36]) {
        const poleCurve = new THREE.LineCurve3(
          new THREE.Vector3(sx, 0.84, pz),
          new THREE.Vector3(sx, 3.16, pz)
        );
        car.add(new THREE.Mesh(new THREE.TubeGeometry(poleCurve, 2, 0.022, 6, false), this.chromeMat));
      }
    }
    for (const sx of [-0.46, 0.46]) {
      const topRail = new THREE.LineCurve3(
        new THREE.Vector3(sx, 2.84, -halfLen + 0.5),
        new THREE.Vector3(sx, 2.84, halfLen - 0.5)
      );
      car.add(new THREE.Mesh(new THREE.TubeGeometry(topRail, 2, 0.02, 6, false), this.chromeMat));
    }

    // Contoured ergonomic passenger seat profile (ExtrudeGeometry)
    const seatProfile = new THREE.Shape();
    seatProfile.moveTo(0, 0);
    seatProfile.lineTo(0.46, 0);
    seatProfile.lineTo(0.46, 0.11);
    seatProfile.quadraticCurveTo(0.22, 0.12, 0.14, 0.14);
    seatProfile.lineTo(0.06, 0.68);
    seatProfile.quadraticCurveTo(0.02, 0.78, -0.04, 0.74);
    seatProfile.lineTo(0, 0);
    const seatGeo = new THREE.ExtrudeGeometry(seatProfile, {
      depth: 0.52,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 2
    });
    seatGeo.rotateY(-Math.PI / 2);
    seatGeo.translate(0.26, 0, 0);

    const rowZs = role === 'coach' ? [-3.35, -0.55, 0.45, 3.35] : [-3.25, 0.15, 3.15];
    for (const rz of rowZs) {
      for (const side of [-1, 1]) {
        const seat = new THREE.Mesh(seatGeo, this.seatFabricMat);
        seat.position.set(side * 0.78, 1.18, rz);
        seat.rotation.y = rz >= 0 ? 0 : Math.PI;
        car.add(seat);
        // Sculpted seat pedestal base
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.36, 8), this.darkSteelMat);
        ped.position.set(side * 0.78, 1.0, rz + (rz >= 0 ? 0.18 : -0.18));
        car.add(ped);
      }
    }

    // Cab control console inside lead/tail cabs
    if (role === 'lead' || role === 'tail') {
      const dir = role === 'lead' ? 1 : -1;
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.68, 0.65), this.darkSteelMat);
      desk.position.set(0, 1.18, dir * (halfLen - 0.15));
      const gaugeGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(0.46, 0.16),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      gaugeGlow.position.set(0, 1.54, dir * (halfLen - 0.48));
      gaugeGlow.rotation.x = -0.45 * dir;
      if (dir > 0) gaugeGlow.rotation.y = Math.PI;
      car.add(desk, gaugeGlow);
    }
  }

  /**
   * Sculpted aerodynamic roof HVAC fairing pods, ribbed ceramic insulators (LatheGeometry),
   * busbar wire (TubeGeometry), and articulated active diamond pantograph (lead car).
   */
  private buildRoofEquipment(car: THREE.Group, role: 'lead' | 'coach' | 'tail'): void {
    const hvacShape = new THREE.Shape();
    hvacShape.moveTo(-0.78, 0);
    hvacShape.lineTo(0.78, 0);
    hvacShape.quadraticCurveTo(0.82, 0.24, 0.56, 0.30);
    hvacShape.lineTo(-0.56, 0.30);
    hvacShape.quadraticCurveTo(-0.82, 0.24, -0.78, 0);
    const hvacGeo = new THREE.ExtrudeGeometry(hvacShape, { depth: 2.25, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.05, bevelSegments: 2 });
    hvacGeo.translate(0, 0, -1.125);

    const podOffsets = role === 'coach' ? [-2.1, 2.1] : [role === 'lead' ? 1.4 : -1.4];
    for (const pz of podOffsets) {
      const pod = new THREE.Mesh(hvacGeo, this.metalFrameMat);
      pod.position.set(0, 3.38, pz);
      pod.castShadow = true;
      car.add(pod);
      // Twin recessed cooling fan shrouds atop HVAC pod
      for (const fz of [-0.52, 0.52]) {
        const fanRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 8, 18), this.darkSteelMat);
        fanRing.rotation.x = Math.PI / 2;
        fanRing.position.set(0, 3.69, pz + fz);
        car.add(fanRing);
      }
    }

    // Active Z-arm Pantograph on Lead Power Car (stays cleanly below 4.69 m tunnel arches!)
    if (role === 'lead') {
      const pBase = new THREE.Group();
      pBase.position.set(0, 3.40, -2.55);

      // Ribbed ceramic high-voltage insulators (LatheGeometry)
      const insPts = [
        new THREE.Vector2(0.06, 0),
        new THREE.Vector2(0.07, 0.04),
        new THREE.Vector2(0.04, 0.07),
        new THREE.Vector2(0.075, 0.11),
        new THREE.Vector2(0.04, 0.15),
        new THREE.Vector2(0.075, 0.19),
        new THREE.Vector2(0.045, 0.23)
      ];
      const insGeo = new THREE.LatheGeometry(insPts, 10);
      for (const ix of [-0.46, 0.46]) {
        for (const iz of [-0.42, 0.42]) {
          const ins = new THREE.Mesh(insGeo, this.insulatorMat);
          ins.position.set(ix, 0, iz);
          pBase.add(ins);
        }
      }

      // Lower articulated tubular pantograph frame
      this.pantoArmGroup.position.set(0, 0.24, 0);
      this.pantoArmGroup.rotation.x = -0.34;
      for (const side of [-1, 1]) {
        const lowerTube = new THREE.Mesh(
          new THREE.TubeGeometry(
            new THREE.LineCurve3(new THREE.Vector3(side * 0.42, 0, -0.32), new THREE.Vector3(side * 0.18, 0.56, 0.26)),
            2, 0.026, 8, false
          ),
          this.seatTrimMat
        );
        this.pantoArmGroup.add(lowerTube);
      }

      // Upper tubular elbow + twin curved carbon collector shoes
      this.pantoUpperGroup.position.set(0, 0.56, 0.26);
      this.pantoUpperGroup.rotation.x = 0.34;
      for (const side of [-1, 1]) {
        const upTube = new THREE.Mesh(
          new THREE.TubeGeometry(
            new THREE.LineCurve3(new THREE.Vector3(side * 0.18, 0, 0), new THREE.Vector3(side * 0.52, 0.28, -0.45)),
            2, 0.022, 8, false
          ),
          this.chromeMat
        );
        this.pantoUpperGroup.add(upTube);
      }
      // Carbon collector bow strip riding cleanly below 4.69 m tunnel arches
      for (const bz of [-0.36, -0.54]) {
        const bowCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.78, 0.22, bz),
          new THREE.Vector3(-0.56, 0.30, bz),
          new THREE.Vector3(0.56, 0.30, bz),
          new THREE.Vector3(0.78, 0.22, bz)
        ]);
        this.pantoUpperGroup.add(new THREE.Mesh(new THREE.TubeGeometry(bowCurve, 14, 0.024, 8, false), this.darkSteelMat));
      }
      this.pantoArmGroup.add(this.pantoUpperGroup);
      pBase.add(this.pantoArmGroup);

      // Rooftop high-voltage busbar connecting pantograph to HVAC pod
      const busCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.32, 3.52, -2.1),
        new THREE.Vector3(0.45, 3.54, -0.4),
        new THREE.Vector3(0.32, 3.52, 0.8)
      ]);
      car.add(new THREE.Mesh(new THREE.TubeGeometry(busCurve, 12, 0.022, 6, false), this.insulatorMat));
      car.add(pBase);
    }
  }

  /**
   * Builds an articulated mechanical railway bogie using:
   *  - ExtrudeGeometry curved steel H-sideframes
   *  - LatheGeometry profiled flanged steel wheelsets (resting dead flush on rail head!)
   *  - Helical TubeGeometry primary suspension coil springs
   *  - Brake calipers & connecting axle tubes
   */
  private buildBogie(outWheels: THREE.Object3D[]): THREE.Group {
    const bogie = new THREE.Group();
    const hg = this.trackGauge * 0.5;
    const axleZ = 0.92;

    // 1. Sculpted bogie sideframe profile (ExtrudeGeometry)
    const sfShape = new THREE.Shape();
    sfShape.moveTo(-1.32, 0.50);
    sfShape.lineTo(1.32, 0.50);
    sfShape.lineTo(1.22, 0.72);
    sfShape.lineTo(0.48, 0.72);
    sfShape.quadraticCurveTo(0, 0.56, -0.48, 0.72);
    sfShape.lineTo(-1.22, 0.72);
    sfShape.closePath();
    const sfGeo = new THREE.ExtrudeGeometry(sfShape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
    sfGeo.rotateY(Math.PI / 2);
    sfGeo.translate(-0.07, 0, 0);

    for (const side of [-1, 1]) {
      const sf = new THREE.Mesh(sfGeo, this.bogieMat);
      sf.position.x = side * (hg + 0.15);
      sf.castShadow = true;
      bogie.add(sf);
    }

    // Center bolster crossbeam
    const bolster = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.20, 0.58), this.bogieMat);
    bolster.position.y = 0.64;
    bogie.add(bolster);

    // 2. Helical TubeGeometry suspension coil springs (4 corners of bogie bolster)
    const coilPts: THREE.Vector3[] = [];
    for (let t = 0; t <= 24; t++) {
      const u = t / 24;
      const a = u * Math.PI * 2 * 4.0;
      coilPts.push(new THREE.Vector3(Math.cos(a) * 0.085, u * 0.20, Math.sin(a) * 0.085));
    }
    const coilGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 24, 0.018, 6, false);
    for (const side of [-1, 1]) {
      for (const cz of [-0.18, 0.18]) {
        const spring = new THREE.Mesh(coilGeo, this.seatTrimMat);
        spring.position.set(side * (hg + 0.12), 0.54, cz);
        bogie.add(spring);
      }
    }

    // 3. Flanged Steel Wheelset Profile (LatheGeometry — exact wheelRadius = 0.30 m!)
    const r = this.wheelRadius;
    const wheelPts = [
      new THREE.Vector2(0.055, -0.065),
      new THREE.Vector2(r - 0.05, -0.06),
      new THREE.Vector2(r, -0.045),          // Tread rim outer
      new THREE.Vector2(r, 0.040),           // Tread contact surface resting on rail crown
      new THREE.Vector2(r + 0.036, 0.052),   // Inner guiding wheel flange lip!
      new THREE.Vector2(r + 0.034, 0.072),
      new THREE.Vector2(r - 0.05, 0.068),
      new THREE.Vector2(0.055, 0.065)
    ];
    const wheelGeo = new THREE.LatheGeometry(wheelPts, 22);
    wheelGeo.rotateZ(Math.PI / 2);

    const axleGeo = new THREE.CylinderGeometry(0.062, 0.062, this.trackGauge + 0.34, 10);
    axleGeo.rotateZ(Math.PI / 2);

    for (const az of [-axleZ, axleZ]) {
      const wheelset = new THREE.Group();
      wheelset.position.set(0, this.axleY, az);
      wheelset.add(new THREE.Mesh(axleGeo, this.darkSteelMat));
      for (const side of [-1, 1]) {
        const w = new THREE.Mesh(wheelGeo, this.wheelFaceMat);
        w.position.x = side * hg;
        if (side < 0) w.rotation.y = Math.PI;
        wheelset.add(w);
      }
      bogie.add(wheelset);
      outWheels.push(wheelset);
    }

    return bogie;
  }

  /**
   * Ribbed rubber accordion inter-car gangway bellows linking coupled coaches cleanly.
   */
  private buildGangwayBellows(): THREE.Mesh {
    const s = new THREE.Shape();
    s.moveTo(-0.96, 0.86);
    s.lineTo(0.96, 0.86);
    s.lineTo(0.96, 2.74);
    s.quadraticCurveTo(0, 3.24, -0.96, 2.74);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 1.05,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2
    });
    g.translate(0, 0, -0.525);
    const mesh = new THREE.Mesh(g, this.rubberMat);
    mesh.name = 'TrainGangwayBellows';
    mesh.castShadow = true;
    return mesh;
  }

  public update(delta: number): void {
    const dt = Math.min(delta, 0.05);
    this.stopCooldown = Math.max(0, this.stopCooldown - dt);

    // 1. Station Autopilot State Machine (Cruise -> Smooth Brake -> Dwell w/ Open Doors -> Depart)
    if (this.sortedStations.length > 0) {
      if (this.state === 'dwelling') {
        this.speed = 0;
        this.dwellTimer = Math.max(0, this.dwellTimer - dt);
        this.doorOpenAmount = Math.min(1.0, this.doorOpenAmount + dt * 1.45);
        if (this.dwellTimer <= 0) {
          // Close doors cleanly before pulling out of the station
          this.doorOpenAmount = Math.max(0, this.doorOpenAmount - dt * 1.8);
          this.state = 'cruising';
          this.stopCooldown = 8.0;
          this.activeStation = null;
          this.nextStationIdx = (this.nextStationIdx) % this.sortedStations.length;
        }
      } else {
        // Compute forward loop distance to upcoming station
        const nextSt = this.sortedStations[this.nextStationIdx];
        let distToNext = nextSt.trackDistance - this.distance;
        while (distToNext < 0) distToNext += this.rail.totalLength;

        const stopDist = (this.speed * this.speed) / (2 * this.brakeRate);
        if (this.stopCooldown <= 0 && distToNext <= Math.max(1.2, stopDist + 2.5)) {
          this.state = 'braking';
          const decel = distToNext > 0.35
            ? Math.max(0.8, (this.speed * this.speed) / (2 * Math.max(0.25, distToNext)))
            : this.brakeRate * 2.5;
          this.speed = Math.max(0, this.speed - decel * dt);
          if (distToNext <= 0.45 || this.speed <= 0.12) {
            this.distance = nextSt.trackDistance;
            this.speed = 0;
            this.state = 'dwelling';
            this.dwellTimer = this.dwellDuration;
            this.activeStation = nextSt;
            this.lastStopStationId = nextSt.id;
            this.nextStationIdx = (this.nextStationIdx + 1) % this.sortedStations.length;
          }
        } else {
          this.state = 'cruising';
          this.speed = Math.min(this.maxSpeed, this.speed + this.accelRate * dt);
        }

        // Smoothly close doors once departing
        this.doorOpenAmount = Math.max(0, this.doorOpenAmount - dt * 1.8);
      }
    }

    // 2. Advance train distance along closed loop & spin all 12 flanged steel wheelsets
    this.distance = (this.distance + this.speed * dt) % this.rail.totalLength;
    this.wheelAngle += (this.speed * dt) / this.wheelRadius;
    this.applyConsistTransforms(dt);
  }

  private applyConsistTransforms(dt: number): void {
    const leadPos = this.cars[0]?.group.position ?? this.ridePose.position;
    const insideTunnel = this.rail.isInsideTunnel(leadPos.x, leadPos.z);
    // Physically-scaled atmospheric beam visibility: 0 in bright daylight, faint in dusk/overcast, visible inside dark tunnels!
    const targetBeamVis = insideTunnel ? Math.max(0.78, this.ambientBeamVisibility) : this.ambientBeamVisibility;
    this.currentBeamVisibility += (targetBeamVis - this.currentBeamVisibility) * Math.min(1, (dt || 1) * 4.5);
    this.headlightConeMat.uniforms.uVisibility.value = this.currentBeamVisibility;
    const showBeams = this.currentBeamVisibility > 0.008;
    for (let c = 0; c < this.headlightCones.length; c++) {
      this.headlightCones[c].visible = showBeams;
    }
    // Tuck pantograph slightly lower when inside tunnels for extra visual realism & clearance
    const pTarget = insideTunnel ? -0.58 : -0.34;
    this.pantoArmGroup.rotation.x += (pTarget - this.pantoArmGroup.rotation.x) * Math.min(1, (dt || 1) * 6.0);
    this.pantoUpperGroup.rotation.x = -this.pantoArmGroup.rotation.x;

    // Determine which side of the train faces the active station platform.
    // Right-handed basis (_up × tangent, up, tangent) puts +localX on -RailNetwork.right,
    // so platformSide > 0 faces doorsNeg and platformSide < 0 faces doorsPos!
    const openPos = this.activeStation ? this.activeStation.platformSide < 0 : true;
    const openNeg = this.activeStation ? this.activeStation.platformSide > 0 : true;
    const doorSlide = this.doorOpenAmount * 0.64;

    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      const s = this.rail.sampleAt(this.distance + car.frontOffset);
      this._localRight.crossVectors(this._up, s.tangent).normalize();
      this._localUp.crossVectors(s.tangent, this._localRight).normalize();
      this._tmpMat.makeBasis(this._localRight, this._localUp, s.tangent);
      car.group.position.copy(s.position);
      car.group.quaternion.setFromRotationMatrix(this._tmpMat);

      // Spin all wheels smoothly on this car
      for (let w = 0; w < car.wheels.length; w++) {
        car.wheels[w].rotation.x = this.wheelAngle;
      }

      // Slide platform-side double plug doors open/closed smoothly
      for (const pair of car.doorsPos) {
        const sAmt = openPos ? doorSlide : 0;
        pair.leftLeaf.position.z = pair.leftLeaf.userData.baseZ !== undefined
          ? pair.leftLeaf.userData.baseZ - sAmt
          : ((pair.leftLeaf.userData.baseZ = pair.leftLeaf.position.z) - sAmt);
        pair.rightLeaf.position.z = pair.rightLeaf.userData.baseZ !== undefined
          ? pair.rightLeaf.userData.baseZ + sAmt
          : ((pair.rightLeaf.userData.baseZ = pair.rightLeaf.position.z) + sAmt);
      }
      for (const pair of car.doorsNeg) {
        const sAmt = openNeg ? doorSlide : 0;
        pair.leftLeaf.position.z = pair.leftLeaf.userData.baseZ !== undefined
          ? pair.leftLeaf.userData.baseZ - sAmt
          : ((pair.leftLeaf.userData.baseZ = pair.leftLeaf.position.z) - sAmt);
        pair.rightLeaf.position.z = pair.rightLeaf.userData.baseZ !== undefined
          ? pair.rightLeaf.userData.baseZ + sAmt
          : ((pair.rightLeaf.userData.baseZ = pair.rightLeaf.position.z) + sAmt);
      }

      // Record passenger ride pose from Center Coach (index 1)
      if (i === this.ridingCarIdx) {
        this.ridePose.coachRight.copy(this._localRight);
        this.ridePose.coachForward.copy(s.tangent);
        this.ridePose.heading = s.heading;
        this.ridePose.position
          .copy(s.position)
          .addScaledVector(this._localRight, this.seatLocalOffset.x)
          .addScaledVector(this._localUp, this.seatLocalOffset.y)
          .addScaledVector(s.tangent, this.seatLocalOffset.z);
        this.ridePose.speed = this.speed;
        this.ridePose.state = this.state;
        this.ridePose.currentStationName = this.activeStation?.name ?? '';
        this.ridePose.nextStationName = this.sortedStations[this.nextStationIdx]?.name ?? 'LOOP';
        this.ridePose.dwellRemaining = this.dwellTimer;
      }
    }

    // Center both articulated rubber gangway bellows midway between adjacent cars
    for (let i = 0; i < 2; i++) {
      const a = this.cars[i].group;
      const b = this.cars[i + 1].group;
      this._tmpVec.copy(a.position).add(b.position).multiplyScalar(0.5);
      this._tmpVec2.copy(a.position).sub(b.position).normalize();
      this._localRight.crossVectors(this._up, this._tmpVec2).normalize();
      this._localUp.crossVectors(this._tmpVec2, this._localRight).normalize();
      this._tmpMat.makeBasis(this._localRight, this._localUp, this._tmpVec2);
      this.gangways[i].position.copy(this._tmpVec);
      this.gangways[i].quaternion.setFromRotationMatrix(this._tmpMat);
    }

    void this.railTopOffset;
    void this.lastStopStationId;
  }

  /**
   * Returns boarding metadata when the train is stopped at a station with open doors
   * AND the player is standing nearby on the platform or beside any passenger door.
   */
  public getBoardingInfo(playerPos: THREE.Vector3): TrainBoardInfo | null {
    if (this.isPlayerAboard) return null;
    if (this.state !== 'dwelling' || !this.activeStation || this.doorOpenAmount < 0.25) return null;

    // Player must be near any of the 3 cars
    for (const car of this.cars) {
      const dx = playerPos.x - car.group.position.x;
      const dz = playerPos.z - car.group.position.z;
      const dy = Math.abs(playerPos.y - (car.group.position.y + 0.72));
      if (dx * dx + dz * dz <= 6.2 * 6.2 && dy <= 1.8) {
        return {
          stationName: this.activeStation.name,
          nextStationName: this.sortedStations[this.nextStationIdx]?.name ?? 'LOOP LINE',
          dwellRemaining: this.dwellTimer,
          doorsOpen: true
        };
      }
    }
    return null;
  }

  public board(): TrainRidePose | null {
    if (this.isPlayerAboard) return this.ridePose;
    if (this.state !== 'dwelling' || !this.activeStation) return null;
    this.isPlayerAboard = true;
    return this.ridePose;
  }

  /**
   * Steps the player safely out onto the current station's solid platform deck.
   * Returns null if the train is currently moving between stations.
   */
  public tryExit(): { position: THREE.Vector3; stationName: string } | null {
    if (!this.isPlayerAboard) return null;
    if (this.state !== 'dwelling' || !this.activeStation) return null;

    const st = this.activeStation;
    const rx = -st.tangent.z;
    const rz = st.tangent.x;
    const exitPos = new THREE.Vector3(
      st.trackPos.x + rx * st.platformSide * 2.95,
      st.trackPos.y + 0.72,
      st.trackPos.z + rz * st.platformSide * 2.95
    );
    this.isPlayerAboard = false;
    return { position: exitPos, stationName: st.name };
  }

  public getRidePose(): TrainRidePose {
    return this.ridePose;
  }

  public getConsistBounds(): { center: THREE.Vector3; radius: number } {
    return { center: this.cars[1].group.position, radius: 18 };
  }

  /**
   * Gentle push-out so on-foot players aren't clipped directly inside the moving steel nose.
   */
  public pushOutPlayer(playerPos: THREE.Vector3): boolean {
    if (this.isPlayerAboard) return false;
    const minDist = 1.65;
    let pushed = false;
    for (const car of this.cars) {
      const dx = playerPos.x - car.group.position.x;
      const dz = playerPos.z - car.group.position.z;
      const dy = Math.abs(playerPos.y - car.group.position.y);
      if (dy > 3.2) continue;
      // Only push when very close to track centerline inside car's Z span
      const distSq = dx * dx + dz * dz;
      if (distSq > 5.0 * 5.0) continue;
      const s = this.rail.sampleAt(this.distance + car.frontOffset);
      const localZ = dx * s.tangent.x + dz * s.tangent.z;
      const localX = dx * s.right.x + dz * s.right.z;
      if (Math.abs(localZ) < 4.7 && Math.abs(localX) < minDist) {
        const sign = localX >= 0 ? 1 : -1;
        const push = minDist - Math.abs(localX);
        playerPos.x += s.right.x * sign * push;
        playerPos.z += s.right.z * sign * push;
        pushed = true;
      }
    }
    return pushed;
  }
}

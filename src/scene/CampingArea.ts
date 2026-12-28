import * as THREE from 'three';
import { VirtualPointLight } from './LightPool';
import { BoundingBox2D } from './PlayerCharacter';
import { Textures } from './Textures';

export interface FootbridgeConfig {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  baseY: number;
  archHeight: number;
}

export interface PondConfig {
  x: number;
  z: number;
  rx: number;
  rz: number;
  waterY: number;
}

/**
 * LAYER 2: SILVERPINE LAKESIDE CAMPING AREA, POND DOCK & ARCHED FOOTBRIDGE
 *
 * Placed on the grassy valley pocket between North Ridge Pkwy and the Pinecrest foothills:
 *  - Arched timber footbridge crossing Silverpine River directly into the camp
 *  - Wooden fishing jetty jutting over Pinecrest Pond with pilings, bucket & fishing rod
 *  - 3 detailed pitched tents with vestibules, sleeping mats, poles & guy lines
 *  - Stone-ring campfire with animated flickering flames, rising sparks & warm point light
 *  - Picnic table, split-log benches, tripod lantern, firewood rack, cooler & trail sign
 *  - Shoreline reeds, cattails, smooth river pebbles, and floating lily pads with blossoms
 */
export class CampingArea {
  public readonly group: THREE.Group = new THREE.Group();
  public readonly colliders: BoundingBox2D[] = [];

  private readonly getGroundHeight: (x: number, z: number, currentY?: number) => number;
  private readonly bridge: FootbridgeConfig;
  private readonly pond: PondConfig;
  private readonly riverPoints: THREE.Vector3[];

  private fireFlames: THREE.Mesh[] = [];
  private fireLight: VirtualPointLight | null = null;
  private emberPoints: THREE.Points | null = null;
  private emberBaseY: Float32Array | null = null;
  private emberSeeds: Float32Array | null = null;
  private lilyPads: Array<{ mesh: THREE.Object3D; baseY: number; phase: number }> = [];
  private lanternGlowMat: THREE.MeshStandardMaterial | null = null;

  constructor(
    scene: THREE.Scene,
    getGroundHeight: (x: number, z: number, currentY?: number) => number,
    bridge: FootbridgeConfig,
    pond: PondConfig,
    riverPoints: THREE.Vector3[]
  ) {
    this.getGroundHeight = getGroundHeight;
    this.bridge = bridge;
    this.pond = pond;
    this.riverPoints = riverPoints;
    this.group.name = 'SilverpineCampingArea';

    this.buildArchedFootbridge();
    this.buildPondDock();
    this.buildCampSignAndPath();
    this.buildTents();
    this.buildCampfireAndSeating();
    this.buildCampProps();
    this.buildShorelineFloraAndLilies();

    scene.add(this.group);
  }

  /**
   * Computes exact arched footbridge deck elevation at z inside bridge span.
   */
  public static getFootbridgeDeckY(z: number, bridge: FootbridgeConfig): number {
    const t = Math.max(0, Math.min(1, (z - bridge.minZ) / (bridge.maxZ - bridge.minZ)));
    return bridge.baseY + Math.sin(t * Math.PI) * bridge.archHeight;
  }

  private buildArchedFootbridge(): void {
    const b = this.bridge;
    const bridgeGroup = new THREE.Group();
    bridgeGroup.name = 'SilverpineFootbridge';

    const timberMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createWeatheredTimberTexture(3, 1),
      roughness: 0.85
    });
    const darkWoodMat = Textures.buildPBRMaterial(
      { color: 0x6b5340, roughness: 0.9 },
      Textures.createWeatheredTimberTexture(2, 1),
      { normalStrength: 2.4, minRough: 0.66, maxRough: 0.94 }
    );
    const stoneMat = Textures.buildPBRMaterial(
      { color: 0x7a828f, roughness: 0.94 },
      Textures.createGraniteRockTexture(2, 2),
      { normalStrength: 2.5, minRough: 0.74, maxRough: 0.96 }
    );
    const ropeMat = Textures.buildPBRMaterial(
      { color: 0xd4be94, roughness: 0.95 },
      Textures.createRopeTexture(1, 6),
      { normalStrength: 2.0, minRough: 0.78, maxRough: 0.98 }
    );
    const lanternCapMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffb347,
      emissiveIntensity: 1.35,
      roughness: 0.3
    });

    const cx = 0.5 * (b.minX + b.maxX);
    const width = b.maxX - b.minX;
    const len = b.maxZ - b.minZ;
    const halfW = width * 0.5;

    // Stone bank abutments seated deep into riverbanks
    [b.minZ + 0.45, b.maxZ - 0.45].forEach((az) => {
      const abutment = new THREE.Mesh(new THREE.BoxGeometry(width + 0.9, 1.8, 1.25), stoneMat);
      abutment.position.set(cx, b.baseY - 0.92, az);
      abutment.castShadow = true;
      abutment.receiveShadow = true;
      bridgeGroup.add(abutment);
    });

    // Arched plank deck
    const plankCount = 22;
    const stepZ = len / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const pz = b.minZ + (i + 0.5) * stepZ;
      const py = CampingArea.getFootbridgeDeckY(pz, b);
      const nextY = CampingArea.getFootbridgeDeckY(pz + stepZ * 0.5, b);
      const prevY = CampingArea.getFootbridgeDeckY(pz - stepZ * 0.5, b);
      const slopeAngle = Math.atan2(nextY - prevY, stepZ);

      const plank = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, stepZ * 0.94), timberMat);
      plank.position.set(cx, py - 0.04, pz);
      plank.rotation.x = -slopeAngle;
      plank.castShadow = true;
      plank.receiveShadow = true;
      bridgeGroup.add(plank);
    }

    // Twin arched side stringer beams underneath
    [-halfW + 0.25, 0, halfW - 0.25].forEach((ox) => {
      const segs = 12;
      for (let i = 0; i < segs; i++) {
        const z0 = b.minZ + (i / segs) * len;
        const z1 = b.minZ + ((i + 1) / segs) * len;
        const y0 = CampingArea.getFootbridgeDeckY(z0, b) - 0.16;
        const y1 = CampingArea.getFootbridgeDeckY(z1, b) - 0.16;
        const segLen = Math.hypot(z1 - z0, y1 - y0);
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, segLen + 0.04), darkWoodMat);
        beam.position.set(cx + ox, 0.5 * (y0 + y1), 0.5 * (z0 + z1));
        beam.rotation.x = -Math.atan2(y1 - y0, z1 - z0);
        beam.castShadow = true;
        bridgeGroup.add(beam);
      }
    });

    // Timber posts, handrail & hanging rope guide on both sides
    const posts = 6;
    [-halfW + 0.12, halfW - 0.12].forEach((ox) => {
      const px = cx + ox;
      let prevTop: THREE.Vector3 | null = null;
      let prevMid: THREE.Vector3 | null = null;
      for (let i = 0; i <= posts; i++) {
        const pz = b.minZ + (i / posts) * len;
        const py = CampingArea.getFootbridgeDeckY(pz, b);
        const postH = (i === 0 || i === posts) ? 1.18 : 1.02;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, postH, 0.14), darkWoodMat);
        post.position.set(px, py + postH * 0.5, pz);
        post.castShadow = true;
        bridgeGroup.add(post);

        // Warm post-cap solar lantern on end posts
        if (i === 0 || i === posts) {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.08, 0.20), stoneMat);
          cap.position.set(px, py + postH + 0.13, pz);
          bridgeGroup.add(cap);
          const glow = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.13), lanternCapMat);
          glow.position.set(px, py + postH + 0.04, pz);
          bridgeGroup.add(glow);
        }

        const curTop = new THREE.Vector3(px, py + 0.94, pz);
        const curMid = new THREE.Vector3(px, py + 0.50, pz);
        if (prevTop && prevMid) {
          const dTop = curTop.clone().sub(prevTop);
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, dTop.length() + 0.04), timberMat);
          rail.position.copy(prevTop).addScaledVector(dTop, 0.5);
          rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dTop.clone().normalize());
          rail.castShadow = true;
          bridgeGroup.add(rail);

          const dMid = curMid.clone().sub(prevMid);
          const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, dMid.length() + 0.02, 6), ropeMat);
          rope.position.copy(prevMid).addScaledVector(dMid, 0.5);
          rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dMid.clone().normalize());
          bridgeGroup.add(rope);
        }
        prevTop = curTop;
        prevMid = curMid;
      }
    });

    // Side railing colliders so player walks straight over cleanly without falling off side
    this.colliders.push(
      { minX: b.minX - 0.15, maxX: b.minX + 0.22, minZ: b.minZ + 0.2, maxZ: b.maxZ - 0.2, minY: 0.2, maxY: 2.8 },
      { minX: b.maxX - 0.22, maxX: b.maxX + 0.15, minZ: b.minZ + 0.2, maxZ: b.maxZ - 0.2, minY: 0.2, maxY: 2.8 }
    );

    this.group.add(bridgeGroup);
  }

  private buildPondDock(): void {
    const dock = new THREE.Group();
    dock.name = 'PondFishingDock';

    const deckMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createWeatheredTimberTexture(2, 1),
      roughness: 0.86
    });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x4a3728, roughness: 0.92 });

    // Jut out from east bank of Pinecrest Pond toward the water center
    const bankX = this.pond.x + this.pond.rx - 0.4;
    const dockZ = this.pond.z + 0.3;
    const dockLen = 3.8;
    const dockW = 2.0;
    const deckY = this.pond.waterY + 0.34;
    const centerX = bankX - dockLen * 0.5 + 0.65;

    // Individual weathered planks
    const planks = 12;
    const stepX = dockLen / planks;
    for (let i = 0; i < planks; i++) {
      const px = (centerX - dockLen * 0.5) + (i + 0.5) * stepX;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(stepX * 0.88, 0.07, dockW), deckMat);
      plank.position.set(px, deckY - 0.035, dockZ);
      plank.castShadow = true;
      plank.receiveShadow = true;
      dock.add(plank);
    }

    // Sub-stringers
    [-dockW * 0.38, dockW * 0.38].forEach((dz) => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(dockLen, 0.14, 0.14), postMat);
      beam.position.set(centerX, deckY - 0.14, dockZ + dz);
      dock.add(beam);
    });

    // Pilings driven down into the pond bed
    const postOffsets = [
      [-dockLen * 0.44, -dockW * 0.46],
      [-dockLen * 0.44, dockW * 0.46],
      [dockLen * 0.05, -dockW * 0.46],
      [dockLen * 0.05, dockW * 0.46],
      [dockLen * 0.42, -dockW * 0.46],
      [dockLen * 0.42, dockW * 0.46]
    ];
    postOffsets.forEach(([ox, oz], idx) => {
      const isBollard = idx < 2;
      const h = isBollard ? 1.9 : 1.45;
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.10, h, 8), postMat);
      piling.position.set(centerX + ox, deckY + (isBollard ? 0.48 : 0.0) - h * 0.5 + 0.08, dockZ + oz);
      piling.castShadow = true;
      dock.add(piling);
    });

    // Angled wooden fishing rod leaning off the tip with a thin line dangling toward the water
    const rodTipX = centerX - dockLen * 0.45;
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.5 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.022, 2.1, 6), rodMat);
    rod.position.set(rodTipX - 0.55, deckY + 0.65, dockZ + 0.62);
    rod.rotation.z = 0.92;
    rod.rotation.y = 0.25;
    dock.add(rod);

    const lineMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.7 });
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(rodTipX - 1.38, deckY + 1.25, dockZ + 0.42),
      new THREE.Vector3(rodTipX - 1.42, this.pond.waterY + 0.02, dockZ + 0.42)
    ]);
    dock.add(new THREE.Line(lineGeo, lineMat));

    // Red/white bobber floating at line end
    const bobberTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 })
    );
    bobberTop.position.set(rodTipX - 1.42, this.pond.waterY + 0.02, dockZ + 0.42);
    dock.add(bobberTop);

    // Small metal tackle bucket on dock
    const bucket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.11, 0.26, 10),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 })
    );
    bucket.position.set(rodTipX + 0.25, deckY + 0.13, dockZ - 0.55);
    bucket.castShadow = true;
    dock.add(bucket);

    this.group.add(dock);
  }

  private buildCampSignAndPath(): void {
    const timberMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createWeatheredTimberTexture(2, 1),
      roughness: 0.85
    });

    // Subtle packed-earth stepping stones from footbridge north exit into clearing
    const stepStoneTex = Textures.createGraniteRockTexture(1, 1);
    const stoneMat = Textures.buildPBRMaterial(
      { color: 0xaab2bd, roughness: 0.94 },
      stepStoneTex,
      { normalStrength: 2.4, minRough: 0.72, maxRough: 0.96 }
    );
    const pathPts: Array<[number, number]> = [
      [14.0, 64.2], [14.4, 65.8], [15.2, 67.3], [16.1, 68.8], [16.9, 70.4], [17.7, 72.0]
    ];
    pathPts.forEach(([px, pz], i) => {
      const py = this.getGroundHeight(px, pz, 0.85);
      const stone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42 + (i % 2) * 0.09, 0.48, 0.07, 7),
        stoneMat
      );
      stone.position.set(px, py + 0.01, pz);
      stone.scale.set(1.2, 1.0, 0.85);
      stone.rotation.y = i * 0.8;
      stone.receiveShadow = true;
      this.group.add(stone);
    });

    // Camp welcome trail sign just north-east of the footbridge exit
    const sx = 17.6;
    const sz = 63.9;
    const sy = this.getGroundHeight(sx, sz, 0.85);
    const signGroup = new THREE.Group();
    signGroup.position.set(sx, sy, sz);
    signGroup.rotation.y = -0.35;

    [-0.65, 0.65].forEach((ox) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 1.85, 8), timberMat);
      post.position.set(ox, 0.92, 0);
      post.castShadow = true;
      signGroup.add(post);
    });

    const boardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createTrailSignTexture('SILVERPINE CAMP', 'POND & RIVER TRAIL', '#F59E0B'),
      roughness: 0.62
    });
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.56, 0.08), boardMat);
    board.position.set(0, 1.48, 0);
    board.castShadow = true;
    signGroup.add(board);

    this.group.add(signGroup);
    this.colliders.push({ minX: sx - 0.85, maxX: sx + 0.85, minZ: sz - 0.25, maxZ: sz + 0.25 });
  }

  private buildTents(): void {
    const specs = [
      { x: 24.4, z: 71.2, rotY: -2.15, fabricHex: 0xd97706, rainflyHex: 0xb45309, matHex: 0x1d4ed8 },
      { x: 25.0, z: 77.8, rotY: -2.65, fabricHex: 0x0f766e, rainflyHex: 0x115e59, matHex: 0xdc2626 },
      { x: 18.4, z: 81.6, rotY: -3.05, fabricHex: 0xb91c1c, rainflyHex: 0x991b1b, matHex: 0x15803d }
    ];

    const poleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.72 });
    const innerDarkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.95 });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
    const guyMat = new THREE.LineBasicMaterial({ color: 0xe5e7eb, transparent: true, opacity: 0.65 });

    specs.forEach((s) => {
      const y = this.getGroundHeight(s.x, s.z, 0.85);
      const tent = new THREE.Group();
      tent.position.set(s.x, y, s.z);
      tent.rotation.y = s.rotY;

      const w = 2.1;
      const len = 2.55;
      const h = 1.42;

      const tentTex = Textures.createRipstopTentTexture(3, 3);
      const fabricMat = Textures.buildPBRMaterial(
        { color: s.fabricHex, roughness: 0.82, side: THREE.DoubleSide },
        tentTex,
        { normalStrength: 1.5, minRough: 0.70, maxRough: 0.94 }
      );
      const flyMat = Textures.buildPBRMaterial(
        { color: s.rainflyHex, roughness: 0.72, side: THREE.DoubleSide },
        tentTex,
        { normalStrength: 1.5, minRough: 0.62, maxRough: 0.88 }
      );

      // Insulated groundsheet footprint
      const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.05, len + 0.08), floorMat);
      floor.position.y = 0.025;
      floor.receiveShadow = true;
      tent.add(floor);

      // Sculpted A-frame tent body using triangular prism geometry
      const triShape = new THREE.Shape();
      triShape.moveTo(-w * 0.5, 0.04);
      triShape.lineTo(w * 0.5, 0.04);
      triShape.lineTo(0, h);
      triShape.closePath();

      const bodyGeo = new THREE.ExtrudeGeometry(triShape, { depth: len, bevelEnabled: false });
      bodyGeo.translate(0, 0, -len * 0.5);
      const body = new THREE.Mesh(bodyGeo, fabricMat);
      body.castShadow = true;
      body.receiveShadow = true;
      tent.add(body);

      // Slight overhanging rainfly cap over ridge
      const flyShape = new THREE.Shape();
      flyShape.moveTo(-w * 0.56, 0.28);
      flyShape.lineTo(0, h + 0.07);
      flyShape.lineTo(w * 0.56, 0.28);
      flyShape.lineTo(w * 0.49, 0.25);
      flyShape.lineTo(0, h + 0.01);
      flyShape.lineTo(-w * 0.49, 0.25);
      flyShape.closePath();
      const flyGeo = new THREE.ExtrudeGeometry(flyShape, { depth: len + 0.24, bevelEnabled: false });
      flyGeo.translate(0, 0, -(len + 0.24) * 0.5);
      const fly = new THREE.Mesh(flyGeo, flyMat);
      fly.castShadow = true;
      tent.add(fly);

      // Dark cozy front opening flap recess
      const doorTri = new THREE.Shape();
      doorTri.moveTo(-0.46, 0.06);
      doorTri.lineTo(0.46, 0.06);
      doorTri.lineTo(0, 1.02);
      doorTri.closePath();
      const door = new THREE.Mesh(new THREE.ShapeGeometry(doorTri), innerDarkMat);
      door.position.set(0, 0, len * 0.5 + 0.01);
      tent.add(door);

      // Rolled sleeping bag visible inside doorway
      const bag = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.62, 10),
        new THREE.MeshStandardMaterial({ color: s.matHex, roughness: 0.9 })
      );
      bag.rotation.z = Math.PI / 2;
      bag.position.set(0, 0.19, len * 0.5 - 0.35);
      tent.add(bag);

      // Aluminum ridge pole & corner guy lines
      const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, len + 0.32, 6), poleMat);
      ridge.rotation.x = Math.PI / 2;
      ridge.position.set(0, h + 0.06, 0);
      tent.add(ridge);

      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        const lg = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(sx * w * 0.42, 0.52, sz * len * 0.48),
          new THREE.Vector3(sx * (w * 0.5 + 0.65), 0.02, sz * (len * 0.5 + 0.35))
        ]);
        tent.add(new THREE.Line(lg, guyMat));
      });

      this.group.add(tent);

      // Approximate collider around tent footprint
      this.colliders.push({
        minX: s.x - 1.15,
        maxX: s.x + 1.15,
        minZ: s.z - 1.15,
        maxZ: s.z + 1.15,
        minY: y - 0.3,
        maxY: y + 1.6
      });
    });
  }

  private buildCampfireAndSeating(): void {
    const fx = 19.3;
    const fz = 74.6;
    const fy = this.getGroundHeight(fx, fz, 0.85);

    const fireGroup = new THREE.Group();
    fireGroup.name = 'Campfire';
    fireGroup.position.set(fx, fy, fz);

    // Ash & scorched dirt ring
    const ash = new THREE.Mesh(
      new THREE.CylinderGeometry(0.88, 0.96, 0.04, 16),
      new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.98 })
    );
    ash.position.y = 0.02;
    ash.receiveShadow = true;
    fireGroup.add(ash);

    // Ring of 12 river cobbles
    const rockColors = [0x6b7280, 0x57534e, 0x78716c];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.16 + (i % 3) * 0.03, 0),
        Textures.buildPBRMaterial(
          { color: rockColors[i % 3], roughness: 0.92 },
          Textures.createGraniteRockTexture(1, 1),
          { normalStrength: 2.6, minRough: 0.72, maxRough: 0.96 }
        )
      );
      rock.scale.set(1.25, 0.72, 1.0);
      rock.position.set(Math.cos(a) * 0.72, 0.09, Math.sin(a) * 0.72);
      rock.rotation.y = a;
      rock.castShadow = true;
      rock.receiveShadow = true;
      fireGroup.add(rock);
    }

    // Crossed charred firewood logs in teepee arrangement
    const logMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.95 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.85, 7), logMat);
      log.position.set(Math.cos(a) * 0.16, 0.22, Math.sin(a) * 0.16);
      log.rotation.z = Math.cos(a) * 0.58;
      log.rotation.x = -Math.sin(a) * 0.58;
      log.castShadow = true;
      fireGroup.add(log);
    }

    // Glowing ember bed
    const embers = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.42, 0.08, 10),
      new THREE.MeshStandardMaterial({
        color: 0x7c2d12,
        emissive: 0xff5500,
        emissiveIntensity: 1.8,
        roughness: 0.8
      })
    );
    embers.position.y = 0.06;
    fireGroup.add(embers);

    // Multi-layer animated stylized flame tongues
    const flameSpecs = [
      { r: 0.24, h: 0.72, col: 0xff5500, opacity: 0.88, y: 0.42 },
      { r: 0.17, h: 0.62, col: 0xffaa00, opacity: 0.92, y: 0.38 },
      { r: 0.10, h: 0.44, col: 0xfff3a0, opacity: 0.96, y: 0.30 }
    ];
    flameSpecs.forEach((fs) => {
      const fMesh = new THREE.Mesh(
        new THREE.ConeGeometry(fs.r, fs.h, 7),
        new THREE.MeshBasicMaterial({
          color: fs.col,
          transparent: true,
          opacity: fs.opacity,
          depthWrite: false
        })
      );
      fMesh.position.y = fs.y;
      fMesh.userData.ignoreAO = true;
      fireGroup.add(fMesh);
      this.fireFlames.push(fMesh);
    });

    // Warm campfire point light (short distance, smooth decay)
    this.fireLight = new VirtualPointLight(0xff8c32, 2.8, 14, 1.8);
    this.fireLight.position.set(0, 0.95, 0);
    fireGroup.add(this.fireLight);

    // Rising ember sparks
    const sparkCount = 22;
    const sparkPos = new Float32Array(sparkCount * 3);
    this.emberBaseY = new Float32Array(sparkCount);
    this.emberSeeds = new Float32Array(sparkCount);
    for (let i = 0; i < sparkCount; i++) {
      const a = (i / sparkCount) * Math.PI * 2;
      const rad = 0.06 + (i % 5) * 0.05;
      sparkPos[i * 3] = Math.cos(a) * rad;
      sparkPos[i * 3 + 1] = 0.25 + (i / sparkCount) * 1.9;
      sparkPos[i * 3 + 2] = Math.sin(a) * rad;
      this.emberBaseY[i] = (i / sparkCount) * 2.1;
      this.emberSeeds[i] = i * 1.73;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    this.emberPoints = new THREE.Points(
      sparkGeo,
      new THREE.PointsMaterial({
        color: 0xffb347,
        size: 0.075,
        transparent: true,
        opacity: 0.9,
        depthWrite: false
      })
    );
    this.emberPoints.userData.ignoreAO = true;
    fireGroup.add(this.emberPoints);

    this.group.add(fireGroup);
    this.colliders.push({ minX: fx - 0.8, maxX: fx + 0.8, minZ: fz - 0.8, maxZ: fz + 0.8, minY: fy - 0.2, maxY: fy + 1.0 });

    // Split-log benches curved around the campfire
    const barkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createMountainBarkTexture(1, 2),
      roughness: 0.92
    });
    const benchSpecs = [
      { angle: -0.9, dist: 2.25 },
      { angle: 0.75, dist: 2.30 },
      { angle: 2.35, dist: 2.20 }
    ];
    benchSpecs.forEach((bs) => {
      const bx = fx + Math.cos(bs.angle) * bs.dist;
      const bz = fz + Math.sin(bs.angle) * bs.dist;
      const by = this.getGroundHeight(bx, bz, 0.85);
      const bench = new THREE.Group();
      bench.position.set(bx, by, bz);
      bench.rotation.y = -bs.angle;

      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 1.85, 9), barkMat);
      log.rotation.x = Math.PI / 2;
      log.position.y = 0.44;
      log.castShadow = true;
      log.receiveShadow = true;
      bench.add(log);

      [-0.65, 0.65].forEach((lz) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.36, 8), barkMat);
        leg.position.set(0, 0.18, lz);
        leg.castShadow = true;
        bench.add(leg);
      });

      this.group.add(bench);
    });
  }

  private buildCampProps(): void {
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: Textures.createWeatheredTimberTexture(2, 1),
      roughness: 0.85
    });

    // 1. Rustic Timber Picnic Table on south-east side of clearing
    const tx = 20.6;
    const tz = 69.2;
    const ty = this.getGroundHeight(tx, tz, 0.85);
    const table = new THREE.Group();
    table.position.set(tx, ty, tz);
    table.rotation.y = 0.35;

    const top = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.92), woodMat);
    top.position.y = 0.78;
    top.castShadow = true;
    top.receiveShadow = true;
    table.add(top);

    [-0.65, 0.65].forEach((sz) => {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.06, 0.30), woodMat);
      seat.position.set(0, 0.46, sz);
      seat.castShadow = true;
      seat.receiveShadow = true;
      table.add(seat);
    });
    [-0.76, 0.76].forEach((lx) => {
      [-0.55, 0.55].forEach((lz) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, 0.08), woodMat);
        leg.position.set(lx, 0.40, lz * 0.65);
        leg.rotation.x = lz > 0 ? 0.25 : -0.25;
        leg.castShadow = true;
        table.add(leg);
      });
    });

    // Enamel mug + small lantern on tabletop
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.042, 0.095, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
    );
    mug.position.set(-0.45, 0.865, 0.14);
    table.add(mug);

    this.group.add(table);
    this.colliders.push({ minX: tx - 1.15, maxX: tx + 1.15, minZ: tz - 0.85, maxZ: tz + 0.85, minY: ty - 0.2, maxY: ty + 1.0 });

    // 2. Red Portable Cooler beside bench
    const cx = 22.1;
    const cz = 73.1;
    const cy = this.getGroundHeight(cx, cz, 0.85);
    const cooler = new THREE.Group();
    cooler.position.set(cx, cy, cz);
    cooler.rotation.y = 0.6;
    const cBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.42, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 })
    );
    cBody.position.y = 0.21;
    cBody.castShadow = true;
    cooler.add(cBody);
    const cLid = new THREE.Mesh(
      new THREE.BoxGeometry(0.71, 0.08, 0.45),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38 })
    );
    cLid.position.y = 0.44;
    cooler.add(cLid);
    this.group.add(cooler);

    // 3. Tripod Hanging Camp Lantern near main tent
    const lx = 22.5;
    const lz = 76.2;
    const ly = this.getGroundHeight(lx, lz, 0.85);
    const tripod = new THREE.Group();
    tripod.position.set(lx, ly, lz);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 2.05, 6), poleMat);
      leg.position.set(Math.cos(a) * 0.24, 0.96, Math.sin(a) * 0.24);
      leg.rotation.z = Math.cos(a) * 0.24;
      leg.rotation.x = -Math.sin(a) * 0.24;
      leg.castShadow = true;
      tripod.add(leg);
    }
    this.lanternGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff7d6,
      emissive: 0xffb703,
      emissiveIntensity: 1.9,
      roughness: 0.2
    });
    const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.20, 10), this.lanternGlowMat);
    lanternGlass.position.y = 1.62;
    tripod.add(lanternGlass);
    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.08, 10), poleMat);
    lanternCap.position.y = 1.75;
    tripod.add(lanternCap);
    this.group.add(tripod);

    // 4. Stacked Firewood Log Rack behind camp
    const rx = 21.8;
    const rz = 79.4;
    const ry = this.getGroundHeight(rx, rz, 0.85);
    const rack = new THREE.Group();
    rack.position.set(rx, ry, rz);
    rack.rotation.y = -0.45;
    const logMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.95 });
    for (let row = 0; row < 3; row++) {
      const count = 5 - row;
      for (let i = 0; i < count; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.085, 0.72, 7), logMat);
        log.rotation.x = Math.PI / 2;
        log.position.set((i - (count - 1) * 0.5) * 0.16, 0.09 + row * 0.135, 0);
        log.castShadow = true;
        rack.add(log);
      }
    }
    this.group.add(rack);
  }

  private buildShorelineFloraAndLilies(): void {
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.88 });
    const cattailMat = new THREE.MeshStandardMaterial({ color: 0x5c3317, roughness: 0.95 });
    const padMat = new THREE.MeshStandardMaterial({ color: 0x2f6f3e, roughness: 0.65, side: THREE.DoubleSide });
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xfce7f3, roughness: 0.5 });
    const rTex = Textures.createGraniteRockTexture(1, 1);
    const rockMat = Textures.buildPBRMaterial(
      { color: 0x828994, roughness: 0.92 },
      rTex,
      { normalStrength: 2.6, minRough: 0.72, maxRough: 0.96 }
    );

    // 1. Reeds & cattails + smooth shoreline pebbles around Pinecrest Pond
    const pondClusters = 22;
    for (let i = 0; i < pondClusters; i++) {
      const a = (i / pondClusters) * Math.PI * 2 + 0.15;
      // Leave clear space for the wooden fishing dock on the east bank
      if (Math.abs(Math.sin(a)) < 0.25 && Math.cos(a) > 0.65) continue;

      const radScale = 0.98 + (i % 3) * 0.08;
      const sx = this.pond.x + Math.cos(a) * this.pond.rx * radScale;
      const sz = this.pond.z + Math.sin(a) * this.pond.rz * radScale;
      const sy = Math.max(this.pond.waterY - 0.12, this.getGroundHeight(sx, sz, this.pond.waterY));

      if (i % 2 === 0) {
        const clump = new THREE.Group();
        clump.position.set(sx, sy, sz);
        for (let k = 0; k < 5; k++) {
          const h = 0.65 + ((i * 7 + k * 3) % 5) * 0.14;
          const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, h, 5), stalkMat);
          const ox = Math.cos(k * 1.4) * 0.22;
          const oz = Math.sin(k * 1.4) * 0.22;
          stalk.position.set(ox, h * 0.5, oz);
          stalk.rotation.z = (k - 2) * 0.08;
          clump.add(stalk);

          if (k < 2) {
            const head = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.036, 0.19, 6), cattailMat);
            head.position.set(ox - Math.sin(stalk.rotation.z) * h * 0.42, h * 0.88, oz);
            head.rotation.z = stalk.rotation.z;
            clump.add(head);
          }
        }
        this.group.add(clump);
      } else {
        // Smooth rounded river pebble cluster
        const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28 + (i % 3) * 0.14, 1), rockMat);
        stone.scale.set(1.3, 0.58, 1.0);
        stone.position.set(sx, sy - 0.04, sz);
        stone.rotation.y = a;
        stone.castShadow = true;
        stone.receiveShadow = true;
        this.group.add(stone);
      }
    }

    // 2. Floating lily pads & occasional pale pink water lilies on Pinecrest Pond
    const padCoords: Array<[number, number, number, boolean]> = [
      [-2.8, -1.8, 0.42, true],
      [-2.1, -2.3, 0.30, false],
      [-3.5, -1.1, 0.34, false],
      [-1.4, 2.5, 0.40, true],
      [-0.6, 2.9, 0.28, false],
      [-2.3, 2.2, 0.32, false],
      [2.1, -2.4, 0.38, true],
      [2.8, -1.9, 0.29, false],
      [1.4, -2.8, 0.33, false]
    ];
    padCoords.forEach(([ox, oz, rad, hasFlower], idx) => {
      const padGroup = new THREE.Group();
      const padGeo = new THREE.CircleGeometry(rad, 12, 0.25, Math.PI * 1.85);
      padGeo.rotateX(-Math.PI / 2);
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.userData.ignoreAO = true;
      padGroup.add(pad);

      if (hasFlower) {
        const flower = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.10, 7), flowerMat);
        flower.rotation.x = Math.PI;
        flower.position.y = 0.055;
        padGroup.add(flower);
      }

      const baseY = this.pond.waterY + 0.015;
      padGroup.position.set(this.pond.x + ox, baseY, this.pond.z + oz);
      padGroup.rotation.y = idx * 1.3;
      this.group.add(padGroup);
      this.lilyPads.push({ mesh: padGroup, baseY, phase: idx * 0.85 });
    });

    // 3. Scattered reed clumps & smooth cobbles along Silverpine Riverbanks
    const totalPts = this.riverPoints.length;
    for (let i = 6; i < totalPts - 8; i += 6) {
      const p = this.riverPoints[i];
      const next = this.riverPoints[Math.min(totalPts - 1, i + 1)];
      const tx = next.x - p.x;
      const tz = next.z - p.z;
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;

      const side = (i % 12 === 0) ? 1 : -1;
      const offset = 4.2 + (i % 4) * 0.45;
      const rx = p.x + nx * side * offset;
      const rz = p.z + nz * side * offset;

      // Keep footbridge landings open
      if (rx > this.bridge.minX - 1.5 && rx < this.bridge.maxX + 1.5 && rz > this.bridge.minZ - 1.5 && rz < this.bridge.maxZ + 1.5) {
        continue;
      }

      const ry = this.getGroundHeight(rx, rz, 0.2);
      if (i % 18 === 0) {
        const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45 + (i % 3) * 0.18, 1), rockMat);
        stone.scale.set(1.35, 0.62, 1.05);
        stone.position.set(rx, ry - 0.08, rz);
        stone.rotation.y = i * 0.7;
        stone.castShadow = true;
        stone.receiveShadow = true;
        this.group.add(stone);
      } else {
        const tuft = new THREE.Group();
        tuft.position.set(rx, ry - 0.03, rz);
        for (let k = 0; k < 4; k++) {
          const h = 0.55 + ((i + k) % 4) * 0.15;
          const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, h, 5), stalkMat);
          stalk.position.set(Math.cos(k * 1.6) * 0.18, h * 0.5, Math.sin(k * 1.6) * 0.18);
          stalk.rotation.z = (k - 1.5) * 0.1;
          tuft.add(stalk);
        }
        this.group.add(tuft);
      }
    }
  }

  public update(elapsedSeconds: number, _delta: number, focusPos?: THREE.Vector3): void {
    // Flicker campfire flames & light naturally
    const f1 = Math.sin(elapsedSeconds * 11.3) * 0.5 + 0.5;
    const f2 = Math.sin(elapsedSeconds * 17.7 + 1.4) * 0.5 + 0.5;
    for (let i = 0; i < this.fireFlames.length; i++) {
      const mesh = this.fireFlames[i];
      const wobble = 0.88 + (i % 2 === 0 ? f1 : f2) * 0.24;
      mesh.scale.set(0.92 + f2 * 0.14, wobble, 0.92 + f1 * 0.14);
      mesh.rotation.y = elapsedSeconds * (i === 0 ? 1.8 : -2.6);
    }

    if (this.fireLight) {
      const distSq = focusPos ? (focusPos.x - 19.3) ** 2 + (focusPos.z - 74.6) ** 2 : 0;
      const near = distSq < 75 * 75;
      this.fireLight.visible = near;
      if (near) {
        this.fireLight.intensity = 2.4 + f1 * 0.9 + f2 * 0.4;
      }
    }

    if (this.lanternGlowMat) {
      this.lanternGlowMat.emissiveIntensity = 1.65 + Math.sin(elapsedSeconds * 4.2) * 0.25;
    }

    // Gentle rising spark animation
    if (this.emberPoints && this.emberBaseY && this.emberSeeds) {
      const attr = this.emberPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.emberBaseY.length; i++) {
        const phase = (this.emberBaseY[i] + elapsedSeconds * 0.85) % 2.1;
        const seed = this.emberSeeds[i];
        const driftX = Math.sin(elapsedSeconds * 2.1 + seed) * (0.08 + phase * 0.12);
        const driftZ = Math.cos(elapsedSeconds * 1.8 + seed * 1.3) * (0.08 + phase * 0.12);
        attr.setXYZ(i, driftX, 0.22 + phase, driftZ);
      }
      attr.needsUpdate = true;
    }

    // Subtle floating bob on pond lily pads
    for (let i = 0; i < this.lilyPads.length; i++) {
      const lp = this.lilyPads[i];
      lp.mesh.position.y = lp.baseY + Math.sin(elapsedSeconds * 1.4 + lp.phase) * 0.015;
    }
  }
}

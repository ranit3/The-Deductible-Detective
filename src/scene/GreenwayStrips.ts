import * as THREE from 'three';
import { BoundingBox2D } from './PlayerCharacter';
import { batchStaticMeshes } from './StaticBatcher';
import { Textures } from './Textures';

/**
 * MANICURED GREENWAY STRIPS, HARBOR CRESCENT POCKET PARK & FUTURE STALL PLOTS
 *
 * Transforms the dead bare-grass wedges separating the parallel 4-lane inner city boulevards
 * from the outer curved parkways into intentional, landscaped public green space:
 *  1. SW Harbor Crescent ("Harbor Green"):
 *     - Curved cobblestone promenade path linking the strip end-to-end
 *     - Starter children's corner (wooden double swing set + slide on a sand-mulch safety pad)
 *     - 2 curbed future stall pads (Stall Plot A & Stall Plot B) ready for expansion
 *     - Wooden park benches, warm globe park lamps, low bollards, shade trees & flowering hedges
 *  2. North Ridge median planter strip (x in [-18, 0], z = 35.0)
 *  3. East Riverside median planter strip (x = 39.2, z in [-30, -14])
 *
 * All coordinates are verified clear of every road and sidewalk lane.
 */
export class GreenwayStrips {
  public readonly group: THREE.Group = new THREE.Group();
  public readonly colliders: BoundingBox2D[] = [];
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.group.name = 'GreenwayPocketParks';
    this.build();
    batchStaticMeshes(this.group, { namePrefix: 'BatchedGreenway' });
    this.scene.add(this.group);
  }

  private addCol(cx: number, cz: number, hx: number, hz: number, maxY: number): void {
    this.colliders.push({
      minX: cx - hx,
      maxX: cx + hx,
      minZ: cz - hz,
      maxZ: cz + hz,
      minY: 0.0,
      maxY
    });
  }

  private build(): void {
    const stoneMat = Textures.buildPBRMaterial(
      { color: 0xe2ddd2, roughness: 0.80 },
      Textures.createGraniteRockTexture(2, 2),
      { normalStrength: 1.4, minRough: 0.65, maxRough: 0.92 }
    );
    const cobbleMat = Textures.buildPBRMaterial(
      { color: 0xd6cfc5, roughness: 0.84 },
      Textures.createCobbleTexture(2, 2),
      { normalStrength: 1.9, minRough: 0.68, maxRough: 0.94 }
    );
    const mulchMat = new THREE.MeshStandardMaterial({ color: 0xd6b889, roughness: 0.94 });
    const gravelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.92 });
    const woodMat = Textures.buildPBRMaterial(
      { color: 0x9a6434, roughness: 0.78 },
      Textures.createWoodPlankTexture('#8C582B', 2, 1),
      { normalStrength: 1.5, minRough: 0.60, maxRough: 0.90 }
    );
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.44, metalness: 0.72 });
    const hedgeMat = Textures.buildPBRMaterial(
      { color: 0x2f7d4d, roughness: 0.88 },
      Textures.createFoliageTexture(2, 2),
      { normalStrength: 1.6, minRough: 0.70, maxRough: 0.94 }
    );
    const leafMat = Textures.buildPBRMaterial(
      { color: 0x3b8f54, roughness: 0.86 },
      Textures.createFoliageTexture(2, 2),
      { normalStrength: 1.6, minRough: 0.68, maxRough: 0.94 }
    );
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x5c3f2b, roughness: 0.92 });
    const globeMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfde68a,
      emissiveIntensity: 1.55,
      roughness: 0.2
    });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.45 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    const tealMat = new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.48 });
    const stakeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 });

    const flowerMats = [
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.65 }),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.65 }),
      new THREE.MeshStandardMaterial({ color: 0xa855f7, roughness: 0.65 }),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.65 })
    ];

    const addBushCluster = (x: number, z: number, scale: number = 1.0, flowers: boolean = true) => {
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42 * scale, 1), hedgeMat);
      bush.position.set(x, 0.24 * scale, z);
      bush.scale.set(1.15, 0.72, 1.05);
      bush.castShadow = true;
      bush.receiveShadow = true;
      this.group.add(bush);
      if (flowers) {
        for (let f = 0; f < 3; f++) {
          const fl = new THREE.Mesh(
            new THREE.SphereGeometry(0.065 * scale, 6, 5),
            flowerMats[(Math.abs(Math.round(x * 3 + z * 5)) + f) % flowerMats.length]
          );
          fl.position.set(
            x + (f - 1) * 0.22 * scale,
            0.46 * scale,
            z + ((f % 2) * 0.18 - 0.09) * scale
          );
          this.group.add(fl);
        }
      }
    };

    const addShadeTree = (x: number, z: number, scale: number = 1.0) => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.20 * scale, 1.65 * scale, 8), barkMat);
      trunk.position.set(x, 0.82 * scale, z);
      trunk.castShadow = true;
      this.group.add(trunk);
      const canopyA = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05 * scale, 1), leafMat);
      canopyA.position.set(x, 2.25 * scale, z);
      canopyA.scale.set(1.08, 0.86, 1.05);
      canopyA.castShadow = true;
      canopyA.receiveShadow = true;
      const canopyB = new THREE.Mesh(new THREE.DodecahedronGeometry(0.76 * scale, 1), hedgeMat);
      canopyB.position.set(x + 0.42 * scale, 2.02 * scale, z - 0.30 * scale);
      canopyB.castShadow = true;
      this.group.add(canopyA, canopyB);
      this.addCol(x, z, 0.26 * scale, 0.26 * scale, 2.4 * scale);
    };

    const addParkLamp = (x: number, z: number) => {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.20, 8), ironMat);
      base.position.set(x, 0.10, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 2.35, 8), ironMat);
      pole.position.set(x, 1.28, z);
      pole.castShadow = true;
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), globeMat);
      globe.position.set(x, 2.52, z);
      this.group.add(base, pole, globe);
      this.addCol(x, z, 0.14, 0.14, 2.65);
    };

    const addBench = (x: number, z: number, rotY: number) => {
      const bg = new THREE.Group();
      bg.position.set(x, 0.0, z);
      bg.rotation.y = rotY;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.07, 0.44), woodMat);
      seat.position.y = 0.44;
      seat.castShadow = true;
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.36, 0.06), woodMat);
      back.position.set(0, 0.72, -0.20);
      back.rotation.x = -0.15;
      back.castShadow = true;
      for (const lx of [-0.56, 0.56]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.40), ironMat);
        leg.position.set(lx, 0.22, 0);
        bg.add(leg);
      }
      bg.add(seat, back);
      this.group.add(bg);
      const isEW = Math.abs(Math.cos(rotY)) > 0.7;
      this.addCol(x, z, isEW ? 0.70 : 0.26, isEW ? 0.26 : 0.70, 0.85);
    };

    const addSignboard = (x: number, z: number, rotY: number, title: string, subtitle: string) => {
      const sg = new THREE.Group();
      sg.position.set(x, 0, z);
      sg.rotation.y = rotY;
      for (const px of [-0.56, 0.56]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.32, 0.08), woodMat);
        post.position.set(px, 0.66, 0);
        post.castShadow = true;
        sg.add(post);
      }
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.48, 0.07), woodMat);
      board.position.set(0, 1.12, 0);
      board.castShadow = true;
      const tex = Textures.createParkSignTexture(title, subtitle);
      const faceMat = new THREE.MeshStandardMaterial({ map: tex ?? undefined, roughness: 0.48 });
      const front = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.40), faceMat);
      front.position.set(0, 1.12, 0.038);
      const back = front.clone();
      back.position.z = -0.038;
      back.rotation.y = Math.PI;
      sg.add(board, front, back);
      this.group.add(sg);
      this.addCol(x, z, 0.66, 0.14, 1.36);
    };

    const addStallPlot = (x1: number, x2: number, z1: number, z2: number, label: string) => {
      const w = x2 - x1;
      const d = z2 - z1;
      const cx = (x1 + x2) * 0.5;
      const cz = (z1 + z2) * 0.5;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), gravelMat);
      pad.position.set(cx, 0.025, cz);
      pad.receiveShadow = true;
      this.group.add(pad);

      // Flush stone perimeter border
      const cN = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.08, 0.12), stoneMat);
      cN.position.set(cx, 0.04, z2);
      const cS = cN.clone();
      cS.position.z = z1;
      const cW = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, d + 0.12), stoneMat);
      cW.position.set(x1, 0.04, cz);
      const cE = cW.clone();
      cE.position.x = x2;
      this.group.add(cN, cS, cW, cE);

      // Amber surveyor corner stakes marking future food/market stall footprint
      for (const [sx, sz] of [[x1, z1], [x2, z1], [x1, z2], [x2, z2]]) {
        const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.42, 6), stakeMat);
        stake.position.set(sx, 0.21, sz);
        this.group.add(stake);
      }

      // Small plot placard at back edge
      const pTex = Textures.createParkSignTexture(label, 'FUTURE STALL');
      const pMat = new THREE.MeshStandardMaterial({ map: pTex ?? undefined, roughness: 0.52 });
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.06), ironMat);
      post.position.set(cx, 0.36, z1 + 0.12);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.26, 0.04), woodMat);
      plate.position.set(cx, 0.74, z1 + 0.12);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.70, 0.22), pMat);
      face.position.set(cx, 0.74, z1 + 0.145);
      this.group.add(post, plate, face);
    };

    // =========================================================================
    // 1. SW HARBOR CRESCENT POCKET PARK & FUTURE STALLS STRIP ("HARBOR GREEN")
    //    Fills the exact bare-grass wedge between Harbor Pkwy & South Bay Drive!
    // =========================================================================
    // Winding cobblestone stepping promenade down the center of the crescent
    const pathPts: Array<[number, number]> = [
      [-37.0, -24.6], [-37.1, -26.2], [-37.1, -27.8], [-37.1, -29.4],
      [-37.0, -31.0], [-36.6, -32.6], [-35.8, -34.0], [-34.6, -35.2],
      [-33.2, -36.3], [-31.6, -37.2], [-30.0, -37.8]
    ];
    for (let i = 0; i < pathPts.length; i++) {
      const [px, pz] = pathPts[i];
      const next = pathPts[Math.min(pathPts.length - 1, i + 1)];
      const yaw = Math.atan2(next[0] - px, next[1] - pz);
      const paver = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.045, 1.55), cobbleMat);
      paver.position.set(px, 0.022, pz);
      paver.rotation.y = yaw;
      paver.receiveShadow = true;
      this.group.add(paver);
    }

    // Two curbed empty future-stall plots along the straight West End leg
    addStallPlot(-38.6, -35.6, -29.8, -27.4, 'STALL A');
    addStallPlot(-38.6, -35.6, -26.8, -24.4, 'STALL B');

    // Park entrance sign facing North along the crescent entry
    addSignboard(-37.0, -23.8, 0.0, 'HARBOR GREEN', 'PARK • FUTURE STALLS');

    // Rounded soft sand-mulch children's play pad inside the widest center of the crescent
    const playPad = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.45, 0.055, 20), mulchMat);
    playPad.position.set(-34.8, 0.028, -34.6);
    playPad.scale.set(1.22, 1.0, 0.92);
    playPad.receiveShadow = true;
    const playCurb = new THREE.Mesh(new THREE.TorusGeometry(2.40, 0.09, 6, 24), woodMat);
    playCurb.rotation.x = Math.PI / 2;
    playCurb.scale.set(1.20, 0.90, 1.0);
    playCurb.position.set(-34.8, 0.04, -34.6);
    this.group.add(playPad, playCurb);

    // Starter Children's Wooden Double Swing Set
    const swing = new THREE.Group();
    swing.position.set(-35.4, 0, -34.2);
    swing.rotation.y = -0.68;
    const sTopY = 2.15;
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.40, 8), woodMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.y = sTopY;
    topBar.castShadow = true;
    swing.add(topBar);
    for (const sx of [-1.12, 1.12]) {
      for (const sz of [-0.55, 0.55]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 2.28, 7), woodMat);
        leg.position.set(sx, sTopY * 0.5, sz * 0.52);
        leg.rotation.x = sz > 0 ? -0.26 : 0.26;
        leg.castShadow = true;
        swing.add(leg);
      }
    }
    const swingSeatMats = [redMat, blueMat];
    [-0.45, 0.45].forEach((ox, idx) => {
      for (const cx of [-0.18, 0.18]) {
        const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.56, 5), ironMat);
        chain.position.set(ox + cx, 1.37, 0);
        swing.add(chain);
      }
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.24), swingSeatMats[idx]);
      seat.position.set(ox, 0.58, 0);
      seat.castShadow = true;
      swing.add(seat);
    });
    this.group.add(swing);
    this.addCol(-35.4, -34.2, 1.05, 0.65, 2.20);

    // Compact Starter Kids' Slide (yellow chute + teal frame + climbing ladder)
    const slide = new THREE.Group();
    slide.position.set(-33.1, 0, -36.0);
    slide.rotation.y = -0.55;
    for (const [lx, lz] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.38, 0.08), tealMat);
      post.position.set(lx, 0.69, lz);
      post.castShadow = true;
      slide.add(post);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.08, 0.80), tealMat);
    deck.position.set(0, 1.12, 0);
    deck.castShadow = true;
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.80), yellowMat);
    railL.position.set(-0.36, 1.38, 0);
    const railR = railL.clone();
    railR.position.x = 0.36;
    const chute = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 1.65), yellowMat);
    chute.position.set(0, 0.62, 1.02);
    chute.rotation.x = 0.64;
    chute.castShadow = true;
    // Ladder rungs on back
    for (let r = 0; r < 4; r++) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.06), yellowMat);
      rung.position.set(0, 0.25 + r * 0.24, -0.44 - (3 - r) * 0.05);
      slide.add(rung);
    }
    slide.add(deck, railL, railR, chute);
    this.group.add(slide);
    this.addCol(-33.1, -36.0, 0.65, 0.95, 1.45);

    // Park benches & warm globe lamps along the promenade
    addBench(-37.9, -31.8, Math.PI * 0.48);
    addBench(-31.7, -37.5, -0.42);
    addParkLamp(-38.0, -29.9);
    addParkLamp(-36.2, -35.8);
    addParkLamp(-29.7, -37.9);

    // Shade tree framing the outer curve (keeps sightline to Corner Bite Cafe clear!)
    addShadeTree(-38.2, -32.8, 0.95);

    // Low decorative timber bollards along the curved grass edge facing South Bay Drive
    const bollardPts: Array<[number, number]> = [
      [-39.2, -25.4], [-39.4, -27.4], [-39.3, -29.6], [-39.0, -31.6],
      [-38.2, -33.8], [-37.1, -35.6], [-35.5, -36.8], [-33.6, -37.6],
      [-31.4, -38.3], [-29.0, -38.6]
    ];
    for (const [bx, bz] of bollardPts) {
      const boll = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.56, 7), woodMat);
      boll.position.set(bx, 0.28, bz);
      boll.castShadow = true;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.070, 0.070, 0.05, 7), ironMat);
      cap.position.set(bx, 0.56, bz);
      this.group.add(boll, cap);
    }

    // Lush flowering hedge beds framing the crescent edges
    for (const [hx, hz, hs] of [
      [-34.8, -32.2, 0.90], [-36.6, -30.5, 0.78], [-31.5, -36.3, 0.86],
      [-33.8, -34.0, 0.65], [-29.8, -38.0, 0.75], [-38.5, -24.2, 0.80]
    ] as Array<[number, number, number]>) {
      addBushCluster(hx, hz, hs, true);
    }

    // =========================================================================
    // 2. NORTH RIDGE MEDIAN PLANTER STRIP (separating Oakridge & North Ridge)
    // =========================================================================
    const nStrip = new THREE.Mesh(new THREE.BoxGeometry(19.0, 0.14, 1.15), stoneMat);
    nStrip.position.set(-9.0, 0.07, 35.0);
    nStrip.receiveShadow = true;
    this.group.add(nStrip);
    for (let x = -17.5; x <= -0.5; x += 2.8) {
      addBushCluster(x, 35.0, 0.78, true);
    }
    addParkLamp(-13.5, 35.0);
    addParkLamp(-4.5, 35.0);

    // =========================================================================
    // 3. EAST RIVERSIDE MEDIAN PLANTER STRIP (separating Dockside & Riverside)
    // =========================================================================
    const eStrip = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.14, 17.0), stoneMat);
    eStrip.position.set(39.2, 0.07, -22.0);
    eStrip.receiveShadow = true;
    this.group.add(eStrip);
    for (let z = -29.5; z <= -14.5; z += 2.5) {
      addBushCluster(39.2, z, 0.74, true);
    }
    addParkLamp(39.2, -26.0);
    addParkLamp(39.2, -18.0);
  }
}

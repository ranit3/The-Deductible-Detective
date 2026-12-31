import * as THREE from 'three';
import type { BoundingBox2D } from '../../PlayerCharacter';
import { Textures } from '../../Textures';
import { LEVEL_CROSSING_DEFS, type LevelCrossingDef, type RailNetwork } from '../RailNetwork';
import { createInstancedPropBatch, PropInstanceTransform } from '../LODAndBatching';
import { CellContext, CellState, WorldCell, worldToCellCoord } from '../WorldCell';

export type { LevelCrossingDef };

export interface ZonedEmptyPlot {
  id: string;
  label: string;
  cx: number;
  cz: number;
  width: number;
  depth: number;
  accentHex: string;
}

/**
 * EXPANDED CITY ROADWAY INFRASTRUCTURE:
 *  - ZERO placeholder box houses!
 *  - Dynamic-size curbed empty zoned development plots ready to build detailed architecture later.
 *  - 2 authentic Railroad Level Crossings (concrete rail apron, yellow hazard bars, crossbuck X-signs,
 *    glowing warning lamps, and raised striped boom gates ready for future train automation).
 */
export function createExpandedCityCells(
  _scene?: THREE.Scene,
  railNetwork?: RailNetwork
): WorldCell[] {
  const westPlots: ZonedEmptyPlot[] = [
    { id: 'LOT_W1', label: 'LOT W1 • 12×18m', cx: -85.0, cz: -19.5, width: 12.0, depth: 18.0, accentHex: '#38BDF8' },
    { id: 'LOT_W2', label: 'LOT W2 • 12×14m', cx: -85.0, cz: 7.5, width: 12.0, depth: 14.0, accentHex: '#4ADE80' },
    { id: 'LOT_W3', label: 'LOT W3 • 16×12m', cx: -106.5, cz: -20.0, width: 10.5, depth: 16.0, accentHex: '#F59E0B' },
    { id: 'LOT_W4', label: 'LOT W4 • 14×12m', cx: -106.5, cz: 8.0, width: 10.5, depth: 14.0, accentHex: '#A78BFA' }
  ];

  const southPlots: ZonedEmptyPlot[] = [
    { id: 'LOT_S1', label: 'LOT S1 • 16×10m', cx: -26.0, cz: -57.5, width: 16.0, depth: 10.0, accentHex: '#38BDF8' },
    { id: 'LOT_S2', label: 'LOT S2 • 14×11m', cx: -44.0, cz: -58.5, width: 14.0, depth: 11.0, accentHex: '#F59E0B' },
    { id: 'LOT_S3', label: 'LOT S3 • 18×9m', cx: 26.5, cz: -51.5, width: 12.0, depth: 8.0, accentHex: '#4ADE80' }
  ];

  const westCrossings: LevelCrossingDef[] = [];
  const southCrossings: LevelCrossingDef[] = LEVEL_CROSSING_DEFS.filter(c => c.id === 'crossing_south');
  const eastCrossings: LevelCrossingDef[] = LEVEL_CROSSING_DEFS.filter(c => c.id === 'crossing_east');

  return [
    buildZoningAndCrossingCell({
      id: 'city_west_ext',
      label: 'Westside Lots',
      bounds: { minX: -124, maxX: -56, minZ: -38, maxZ: 30 },
      plots: westPlots,
      crossings: westCrossings,
      trees: [
        { x: -70.0, y: 0, z: -30, scale: 1.0 },
        { x: -70.0, y: 0, z: 18, scale: 1.05 },
        { x: -102.5, y: 0, z: -34, scale: 1.1 },
        { x: -102.5, y: 0, z: 26, scale: 1.05 }
      ],
      railNetwork
    }),
    buildZoningAndCrossingCell({
      id: 'city_south_ext',
      label: 'South Harbor Lots & Crossing',
      bounds: { minX: -54, maxX: 46, minZ: -86, maxZ: -46 },
      plots: southPlots,
      crossings: southCrossings,
      trees: [
        { x: -35.0, y: 0, z: -53.5, scale: 0.95 },
        { x: 43.0, y: 0, z: -61.0, scale: 1.0 },
        { x: 43.0, y: 0, z: -79.0, scale: 1.05 }
      ],
      railNetwork
    }),
    buildZoningAndCrossingCell({
      id: 'city_east_xing',
      label: 'Oakridge Rail Crossing',
      bounds: { minX: 46, maxX: 68, minZ: 14, maxZ: 34 },
      plots: [],
      crossings: eastCrossings,
      trees: [],
      railNetwork
    })
  ];
}

function buildZoningAndCrossingCell(opts: {
  id: string;
  label: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  plots: ZonedEmptyPlot[];
  crossings: LevelCrossingDef[];
  trees: PropInstanceTransform[];
  railNetwork?: RailNetwork;
}): WorldCell {
  const cx = (opts.bounds.minX + opts.bounds.maxX) * 0.5;
  const cz = (opts.bounds.minZ + opts.bounds.maxZ) * 0.5;
  let root: THREE.Group | null = null;
  let activeCtx: CellContext | null = null;
  const cols: BoundingBox2D[] = [];
  const sharedKeys: string[] = [];

  return {
    id: opts.id,
    label: opts.label,
    cx: worldToCellCoord(cx),
    cz: worldToCellCoord(cz),
    bounds: opts.bounds,
    activeRadius: 96,
    visibleRadius: 165,
    proxyRadius: 245,
    async load(ctx: CellContext) {
      activeCtx = ctx;
      const g = new THREE.Group();
      g.name = `Zoning_${opts.id}`;

      const track = (k: string) => {
        if (!sharedKeys.includes(k)) sharedKeys.push(k);
        return k;
      };

      const curbMat = ctx.assets.acquireMaterial(track('lot_curb_mat'), () =>
        Textures.buildPBRMaterial(
          { color: 0xcbd5e1, roughness: 0.84 },
          Textures.createSidewalkTexture(3, 1),
          { normalStrength: 1.4, minRough: 0.68, maxRough: 0.94 }
        )
      );
      const turfMat = ctx.assets.acquireMaterial(track('lot_turf_mat'), () =>
        Textures.buildPBRMaterial(
          { color: 0xdbeec0, roughness: 0.94 },
          Textures.createGrassTexture(4, 4),
          { heightSource: Textures.createGrassBumpTexture(4, 4), normalStrength: 1.6, minRough: 0.80, maxRough: 0.98 }
        )
      );
      const stakeMat = ctx.assets.acquireMaterial(track('lot_stake_mat'), () =>
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 })
      );
      const deckTexMat = ctx.assets.acquireMaterial(track('rail_xing_deck_tex'), () =>
        Textures.buildPBRMaterial(
          { color: 0xe2e8f0, roughness: 0.86, metalness: 0.06 },
          Textures.createCrossingDeckTexture(1, 1),
          { normalStrength: 1.85, minRough: 0.72, maxRough: 0.96 }
        )
      );
      const rampTexMat = ctx.assets.acquireMaterial(track('rail_xing_ramp_tex'), () =>
        Textures.buildPBRMaterial(
          { color: 0xe2e8f0, roughness: 0.86, metalness: 0.04 },
          Textures.createCrossingRampTexture(1, 1),
          { normalStrength: 1.75, minRough: 0.72, maxRough: 0.95 }
        )
      );
      const apronMat = ctx.assets.acquireMaterial(track('rail_xing_apron'), () =>
        Textures.buildPBRMaterial(
          { color: 0x475569, roughness: 0.88, metalness: 0.05 },
          Textures.createSidewalkTexture(2, 2),
          { normalStrength: 1.4, minRough: 0.72, maxRough: 0.95 }
        )
      );
      const flangeMat = ctx.assets.acquireMaterial(track('rail_xing_flange'), () =>
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.94, metalness: 0.15 })
      );
      const xBuckRailMat = ctx.assets.acquireMaterial(track('rail_xing_xbuck_r'), () =>
        new THREE.MeshStandardMaterial({
          map: Textures.createCrossbuckTexture('RAILROAD'),
          roughness: 0.42
        })
      );
      const xBuckCrossMat = ctx.assets.acquireMaterial(track('rail_xing_xbuck_c'), () =>
        new THREE.MeshStandardMaterial({
          map: Textures.createCrossbuckTexture('CROSSING'),
          roughness: 0.42
        })
      );
      const whiteMat = ctx.assets.acquireMaterial(track('rail_xing_white'), () =>
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 })
      );
      const redMat = ctx.assets.acquireMaterial(track('rail_xing_red'), () =>
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
      );
      const redLampMat = ctx.assets.acquireMaterial(track('rail_xing_lamp'), () =>
        new THREE.MeshStandardMaterial({
          color: 0xff6b6b,
          emissive: 0xef4444,
          emissiveIntensity: 1.85,
          roughness: 0.2
        })
      );
      const yellowMat = ctx.assets.acquireMaterial(track('rail_xing_yellow'), () =>
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 })
      );
      const steelMat = ctx.assets.acquireMaterial(track('rail_xing_steel'), () =>
        new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.78 })
      );
      const trunkMat = ctx.assets.acquireMaterial(track('city_ext_trunk'), () =>
        Textures.buildPBRMaterial(
          { color: 0x6f4e37, roughness: 0.92 },
          Textures.createMountainBarkTexture(1, 2),
          { normalStrength: 2.0, minRough: 0.74, maxRough: 0.96 }
        )
      );
      const leafMat = ctx.assets.acquireMaterial(track('city_ext_leaf'), () =>
        Textures.buildPBRMaterial(
          { color: 0x3b8c52, roughness: 0.84 },
          Textures.createFoliageTexture(2, 2),
          { normalStrength: 1.5, minRough: 0.68, maxRough: 0.92 }
        )
      );

      // 1. Dynamic-Size Curbed EMPTY Development Plots (zero placeholder buildings!)
      for (const plot of opts.plots) {
        const pg = new THREE.Group();
        pg.position.set(plot.cx, 0.0, plot.cz);

        // Fresh manicured turf inside plot
        const turf = new THREE.Mesh(new THREE.BoxGeometry(plot.width, 0.08, plot.depth), turfMat);
        turf.position.y = 0.04;
        turf.receiveShadow = true;
        pg.add(turf);

        // Clean concrete perimeter curb frame (4 strips)
        const curbT = 0.28;
        const curbH = 0.14;
        const nCurb = new THREE.Mesh(new THREE.BoxGeometry(plot.width + curbT * 2, curbH, curbT), curbMat);
        nCurb.position.set(0, 0.07, plot.depth * 0.5);
        const sCurb = nCurb.clone();
        sCurb.position.z = -plot.depth * 0.5;
        const eCurb = new THREE.Mesh(new THREE.BoxGeometry(curbT, curbH, plot.depth), curbMat);
        eCurb.position.set(plot.width * 0.5, 0.07, 0);
        const wCurb = eCurb.clone();
        wCurb.position.x = -plot.width * 0.5;
        pg.add(nCurb, sCurb, eCurb, wCurb);

        // Amber survey corner stakes (marks plot ready for custom construction)
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const stake = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, 0.14), stakeMat);
            stake.position.set(sx * (plot.width * 0.5 - 0.12), 0.34, sz * (plot.depth * 0.5 - 0.12));
            pg.add(stake);
          }
        }

        // Small crisp "FOR DEVELOPMENT" lot placard near front edge
        const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.35, 6), steelMat);
        signPost.position.set(0, 0.68, plot.depth * 0.5 - 0.5);
        pg.add(signPost);

        const signTex = Textures.createTrailSignTexture(plot.label, 'EMPTY PLOT • READY TO BUILD', plot.accentHex);
        const signBoard = new THREE.Mesh(
          new THREE.BoxGeometry(1.85, 0.68, 0.08),
          new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.55 })
        );
        signBoard.position.set(0, 1.38, plot.depth * 0.5 - 0.5);
        pg.add(signBoard);

        g.add(pg);
      }

      // 2. Detailed Railroad Level Crossings (textured interlocking pads, flangeways, concrete curbs, RXR ramps & hoods)
      for (const xing of opts.crossings) {
        const baseY = xing.baseY ?? 0.0;
        const xingTopY = opts.railNetwork?.getLevelCrossingSurfaceHeight(xing.x, xing.z);
        const relPeakY = xingTopY !== null && xingTopY !== undefined
          ? Math.max(0.11, xingTopY - baseY - 0.09)
          : 0.41;
        const deckTopY = relPeakY + 0.09;
        const xg = new THREE.Group();
        xg.name = `LevelCrossing_${xing.id}`;
        xg.position.set(xing.x, baseY, xing.z);
        xg.rotation.y = xing.roadHeading;

        // Solid concrete foundation plinth beneath the crossing deck (deepened on sloped crossings so zero air gap!)
        const plinthBottomY = baseY > 0.01 ? -baseY - 0.35 : -0.25;
        const plinthH = deckTopY - plinthBottomY;
        const plinth = new THREE.Mesh(
          new THREE.BoxGeometry(xing.roadWidth + 0.52, plinthH, 4.72),
          curbMat
        );
        plinth.position.y = plinthBottomY + plinthH * 0.5 - 0.015;
        plinth.receiveShadow = true;
        xg.add(plinth);

        // Textured rubberized interlocking crossing deck (top flush 1 cm beneath steel rail crown!)
        const apron = new THREE.Mesh(
          new THREE.BoxGeometry(xing.roadWidth + 0.36, 0.18, 4.56),
          [apronMat, apronMat, deckTexMat, apronMat, apronMat, apronMat]
        );
        apron.position.y = relPeakY;
        apron.receiveShadow = true;
        xg.add(apron);

        // Recessed dark wheel flangeway slots nestled inside both steel rails (trackGauge = 1.435 m)
        for (const railSide of [-1, 1]) {
          const fw = new THREE.Mesh(new THREE.BoxGeometry(xing.roadWidth + 0.38, 0.025, 0.09), flangeMat);
          fw.position.set(0, deckTopY - 0.008, railSide * 0.65);
          xg.add(fw);
        }

        // Solid concrete side header curbs bordering the rubber mat & sloped ramps
        for (const sideX of [-1, 1]) {
          const deckCurb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.20, 4.76), curbMat);
          deckCurb.position.set(sideX * (xing.roadWidth * 0.5 + 0.28), relPeakY + 0.03, 0);
          deckCurb.castShadow = true;
          deckCurb.receiveShadow = true;
          xg.add(deckCurb);
        }

        // Solid sloped asphalt approach ramps (textured with double yellow line, white edges, STOP bar & RXR!)
        for (const side of [-1, 1]) {
          const rampLen = side < 0 ? (xing.westRampLen ?? 4.8) : (xing.eastRampLen ?? 4.8);
          const outerWorldY = side < 0
            ? (xing.westEndY ?? (baseY + 0.03))
            : (xing.eastEndY ?? (baseY + 0.03));
          const innerY = deckTopY;
          const outerY = outerWorldY - baseY;
          const deltaY = innerY - outerY;
          const rampHyp = Math.hypot(rampLen, deltaY);

          const ramp = new THREE.Mesh(
            new THREE.BoxGeometry(xing.roadWidth, 0.16, rampHyp),
            [apronMat, apronMat, rampTexMat, apronMat, apronMat, apronMat]
          );
          // 'YXZ' order: Rx(pitch) sets inner edge (local -Z) to innerY & outer edge (local +Z) to outerY;
          // Ry(PI) flips side=-1 cleanly so inner edge faces the track!
          ramp.rotation.order = 'YXZ';
          ramp.rotation.set(Math.atan2(deltaY, rampLen), side < 0 ? Math.PI : 0, 0);
          ramp.position.set(0, 0.5 * (innerY + outerY) - 0.08, side * (2.28 + rampLen * 0.5));
          ramp.receiveShadow = true;
          xg.add(ramp);

          // Grounded trapezoidal concrete cheek walls sealing both sides of each ramp down into the embankment
          const skirtBottomY = baseY > 0.01 ? -baseY - 0.35 : -0.18;
          const zInner = side * 2.28;
          const zOuter = side * (2.28 + rampLen);
          const zMin = Math.min(zInner, zOuter);
          const zMax = Math.max(zInner, zOuter);
          const yAtMin = side < 0 ? outerY : innerY;
          const yAtMax = side < 0 ? innerY : outerY;
          const cheekShape = new THREE.Shape();
          // Shape lies in local XY mapped to world (Z, Y) via rotation.y = -PI/2
          cheekShape.moveTo(zMin, skirtBottomY);
          cheekShape.lineTo(zMax, skirtBottomY);
          cheekShape.lineTo(zMax, yAtMax + 0.06);
          cheekShape.lineTo(zMin, yAtMin + 0.06);
          cheekShape.closePath();
          const cheekGeo = new THREE.ExtrudeGeometry(cheekShape, { depth: 0.26, bevelEnabled: false });
          cheekGeo.rotateY(-Math.PI / 2);
          cheekGeo.translate(0.13, 0, 0);
          for (const sideX of [-1, 1]) {
            const rampCurb = new THREE.Mesh(cheekGeo, curbMat);
            rampCurb.position.x = sideX * (xing.roadWidth * 0.5 + 0.14);
            rampCurb.castShadow = true;
            rampCurb.receiveShadow = true;
            xg.add(rampCurb);
          }

          // Crossbuck Gate Signal Assembly on outer road shoulder with grounded concrete pier & safety bollard
          const gx = side * (xing.roadWidth * 0.5 + 0.98);
          const gz = side * 3.55;
          const mastDistFromApron = Math.max(0, Math.abs(gz) - 2.3);
          const mastRoadY = innerY + (outerY - innerY) * Math.min(1, mastDistFromApron / rampLen);
          const mastOffsetY = baseY > 0.01 ? Math.max(0, mastRoadY - 0.12) : 0;

          const padBottomY = baseY > 0.01 ? -baseY - 0.35 : -0.04;
          const padTopY = mastOffsetY + 0.28;
          const mastBase = new THREE.Mesh(new THREE.BoxGeometry(0.66, padTopY - padBottomY, 0.66), curbMat);
          mastBase.position.set(gx, 0.5 * (padTopY + padBottomY), gz);
          mastBase.receiveShadow = true;
          xg.add(mastBase);

          const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.88, 8), yellowMat);
          bollard.position.set(gx - side * 0.36, mastOffsetY + 0.44, gz + side * 0.46);
          const bCap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 8), flangeMat);
          bCap.position.set(gx - side * 0.36, mastOffsetY + 0.82, gz + side * 0.46);
          xg.add(bollard, bCap);

          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.135, 3.85, 10), steelMat);
          mast.position.set(gx, mastOffsetY + 1.98, gz);
          mast.castShadow = true;
          xg.add(mast);

          // Classic retroreflective "RAILROAD / CROSSING" X-buck sign blades
          const xBuckA = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.24, 0.06), xBuckRailMat);
          xBuckA.position.set(gx, mastOffsetY + 3.18, gz + side * 0.15);
          xBuckA.rotation.z = Math.PI / 4;
          const xBuckB = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.24, 0.06), xBuckCrossMat);
          xBuckB.position.set(gx, mastOffsetY + 3.18, gz + side * 0.19);
          xBuckB.rotation.z = -Math.PI / 4;
          xg.add(xBuckA, xBuckB);

          // Twin red alternating signal lamps with dark glare hoods/visors!
          const crossArm = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.10, 0.10), steelMat);
          crossArm.position.set(gx, mastOffsetY + 2.38, gz + side * 0.12);
          xg.add(crossArm);
          for (const lx of [-0.38, 0.38]) {
            const backplate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 12), flangeMat);
            backplate.rotation.x = Math.PI / 2;
            backplate.position.set(gx + lx, mastOffsetY + 2.38, gz + side * 0.14);
            const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.20, 10), steelMat);
            housing.rotation.x = Math.PI / 2;
            housing.position.set(gx + lx, mastOffsetY + 2.38, gz + side * 0.19);
            const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.20, 10, 1, true, 0, Math.PI), flangeMat);
            hood.rotation.set(Math.PI / 2, Math.PI, 0);
            hood.position.set(gx + lx, mastOffsetY + 2.38, gz + side * 0.28);
            const lens = new THREE.Mesh(new THREE.CircleGeometry(0.125, 12), redLampMat);
            lens.position.set(gx + lx, mastOffsetY + 2.38, gz + side * 0.30);
            if (side < 0) lens.rotation.y = Math.PI;
            xg.add(backplate, housing, hood, lens);
          }

          // Hinged red/white striped boom gate + cast-iron counterweight arm (raised open for traffic!)
          const gatePivot = new THREE.Group();
          gatePivot.name = `CrossingGate_${xing.id}_${side > 0 ? 'A' : 'B'}`;
          gatePivot.position.set(gx, mastOffsetY + 1.18, gz);
          gatePivot.rotation.z = side * -1.35; // Raised open!
          const counterweight = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.22, 0.18), flangeMat);
          counterweight.position.set(side * 0.38, 0, 0);
          gatePivot.add(counterweight);
          const segCount = 6;
          const segLen = (xing.roadWidth * 0.56) / segCount;
          for (let s = 0; s < segCount; s++) {
            const seg = new THREE.Mesh(
              new THREE.BoxGeometry(segLen, 0.12, 0.08),
              s % 2 === 0 ? redMat : whiteMat
            );
            seg.position.set(-side * (0.25 + (s + 0.5) * segLen), 0, 0);
            gatePivot.add(seg);
          }
          xg.add(gatePivot);

          // Tiny collider ONLY for the roadside signal mast (roadway stays 100% open!)
          const wx = xing.x + gx * Math.cos(xing.roadHeading) + gz * Math.sin(xing.roadHeading);
          const wz = xing.z - gx * Math.sin(xing.roadHeading) + gz * Math.cos(xing.roadHeading);
          const mCol: BoundingBox2D = { minX: wx - 0.34, maxX: wx + 0.34, minZ: wz - 0.34, maxZ: wz + 0.34, maxY: 4.0 };
          cols.push(mCol);
          ctx.addCollider(mCol);
        }

        g.add(xg);
      }

      // 3. Instanced boulevard edge trees (clear of every road, plot, and railway!)
      if (opts.trees.length > 0) {
        const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.2, 7);
        trunkGeo.translate(0, 1.1, 0);
        g.add(createInstancedPropBatch(trunkGeo, trunkMat, opts.trees, { name: `${opts.id}_trunks` }));

        const canopyGeo = new THREE.IcosahedronGeometry(1.38, 1);
        canopyGeo.scale(1.0, 0.88, 1.0);
        canopyGeo.translate(0, 3.05, 0);
        g.add(createInstancedPropBatch(canopyGeo, leafMat, opts.trees, { name: `${opts.id}_canopies` }));
      }

      g.visible = false;
      ctx.scene.add(g);
      root = g;
    },
    setState(state: CellState) {
      if (root) root.visible = state === 'active' || state === 'visible';
    },
    unload() {
      if (activeCtx) {
        for (const c of cols) activeCtx.removeCollider(c);
        cols.length = 0;
        if (root) {
          root.parent?.remove(root);
          activeCtx.assets.disposeObject3D(root);
          root = null;
        }
        for (const k of sharedKeys) activeCtx.assets.releaseMaterial(k);
        sharedKeys.length = 0;
      }
      activeCtx = null;
    },
    getPersistentState() {
      return {};
    },
    applyPersistentState() {}
  };
}

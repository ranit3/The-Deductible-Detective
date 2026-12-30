import * as THREE from 'three';
import type { BoundingBox2D } from '../../PlayerCharacter';
import { Textures } from '../../Textures';
import type { RailStationAnchor } from '../RailNetwork';
import { createProxySilhouette } from '../LODAndBatching';
import { CellContext, CellState, WorldCell, worldToCellCoord } from '../WorldCell';

/**
 * PHASE P1–P7 LAZY WORLD CELL: HIGH-DETAIL PROCEDURAL PBR RAILWAY STATION
 *
 * Features:
 *  - Full procedural PBR materials (albedo + generated normal + roughness maps) via `Textures.buildPBRMaterial`
 *  - Distinct architectural theme per station (modern metal cladding / heritage brick / alpine clapboard)
 *  - Solid extruded concrete end ramps anchored deep into terrain (zero floating diving boards!)
 *  - Centered wide front-approach masonry staircase + cobblestone arrival apron (walks straight from road!)
 *  - Recessed mullioned windows, stone sills/lintels, double ticket door, gutters & downspouts
 *  - Pitched shingled canopy with under-eave soffit, purlins, gusset brackets & fluted columns
 *  - Crisp enamel station nameplate, illuminated departures timetable, heritage double-sided clock,
 *    slatted timber benches with iron armrests, trash bins, bollards, luggage trolley & stone planters
 *  - Zero glitchy transparent blocks; strict vertical layering eliminates z-fighting
 */
export function createRailStationCell(
  anchor: RailStationAnchor,
  scene?: THREE.Scene
): WorldCell {
  const rx = -anchor.tangent.z;
  const rz = anchor.tangent.x;
  const platOffset = 4.65 * anchor.platformSide;
  const cx = anchor.trackPos.x + rx * platOffset;
  const cz = anchor.trackPos.z + rz * platOffset;
  const baseY = anchor.trackPos.y;

  // Approximate world AABB around station platform (22.4 m along track x 6.5 m deep + front apron)
  const absTanZ = Math.abs(anchor.tangent.z);
  const absTanX = Math.abs(anchor.tangent.x);
  const halfX = 11.8 * absTanX + 5.8 * absTanZ;
  const halfZ = 11.8 * absTanZ + 5.8 * absTanX;
  const bounds = {
    minX: cx - halfX,
    maxX: cx + halfX,
    minZ: cz - halfZ,
    maxZ: cz + halfZ
  };

  let root: THREE.Group | null = null;
  let activeCtx: CellContext | null = null;
  const stationColliders: BoundingBox2D[] = [];
  const sharedKeys: string[] = [];

  const proxy = scene
    ? createProxySilhouette(bounds, 4.6, anchor.bodyColor, anchor.roofColor, `Proxy_${anchor.id}`)
    : null;
  if (proxy && scene) {
    proxy.position.y = baseY;
    scene.add(proxy);
  }

  // Helper: build a solid ground-anchored sloped concrete wedge ramp along local Z
  const buildSolidRampGeo = (width: number, runLen: number, topY: number, sinkY: number): THREE.BufferGeometry => {
    const shape = new THREE.Shape();
    // Shape X = run outward from platform (0 -> runLen); Shape Y = elevation (sinkY -> topY)
    shape.moveTo(0, sinkY);
    shape.lineTo(runLen, sinkY);
    shape.lineTo(runLen, -0.06);
    shape.lineTo(0, topY);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    // Center width across Z axis temporarily, then rotate so extrusion width lies along X and run along +Z
    geo.translate(0, 0, -width * 0.5);
    geo.rotateY(-Math.PI / 2);

    // Clean world-space planar UVs so concrete texture never stretches
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) * 0.45, pos.getZ(i) * 0.45 + pos.getY(i) * 0.35);
    }
    uv.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  };

  return {
    id: anchor.id,
    label: anchor.name
      .split(' ')
      .map((w) => w[0] + w.slice(1).toLowerCase())
      .join(' '),
    cx: worldToCellCoord(cx),
    cz: worldToCellCoord(cz),
    bounds,
    activeRadius: 78,
    visibleRadius: 148,
    proxyRadius: 245,
    async load(ctx: CellContext) {
      activeCtx = ctx;
      const g = new THREE.Group();
      g.name = `Station_${anchor.id}`;
      g.position.set(cx, baseY, cz);
      g.rotation.y = anchor.heading;

      const trackKey = (k: string) => {
        if (!sharedKeys.includes(k)) sharedKeys.push(k);
        return k;
      };

      // --- 1. Shared Procedural PBR Materials (cached & ref-counted via AssetCache) ---
      const stackedStoneMat = ctx.assets.acquireMaterial(trackKey('rail_st_stacked_stone'), () =>
        Textures.buildPBRMaterial(
          { color: 0xddd6cc, roughness: 0.88, metalness: 0.03 },
          Textures.createStackedStoneTexture(5, 2),
          { normalStrength: 2.3, minRough: 0.72, maxRough: 0.96 }
        )
      );
      const deckConcreteMat = ctx.assets.acquireMaterial(trackKey('rail_st_deck_concrete'), () =>
        Textures.buildPBRMaterial(
          { color: 0xdbe1e8, roughness: 0.84, metalness: 0.02 },
          Textures.createSidewalkTexture(6, 2),
          { normalStrength: 1.7, minRough: 0.68, maxRough: 0.94 }
        )
      );
      const rampConcreteMat = ctx.assets.acquireMaterial(trackKey('rail_st_ramp_concrete'), () =>
        Textures.buildPBRMaterial(
          { color: 0xd5dce3, roughness: 0.86, metalness: 0.02 },
          Textures.createSidewalkTexture(1, 1),
          { normalStrength: 1.8, minRough: 0.70, maxRough: 0.95 }
        )
      );
      const cobbleMat = ctx.assets.acquireMaterial(trackKey('rail_st_cobble'), () =>
        Textures.buildPBRMaterial(
          { color: 0xd6d3cd, roughness: 0.86, metalness: 0.02 },
          Textures.createCobbleTexture(4, 2),
          { normalStrength: 2.4, minRough: 0.70, maxRough: 0.96 }
        )
      );
      const limestoneTrimMat = ctx.assets.acquireMaterial(trackKey('rail_st_limestone'), () =>
        Textures.buildPBRMaterial(
          { color: 0xe6e0d4, roughness: 0.78, metalness: 0.02 },
          Textures.createGraniteRockTexture(3, 1),
          { normalStrength: 1.5, minRough: 0.64, maxRough: 0.90 }
        )
      );
      const ironMat = ctx.assets.acquireMaterial(trackKey('rail_st_iron'), () =>
        Textures.buildPBRMaterial(
          { color: 0x334155, roughness: 0.44, metalness: 0.78 },
          Textures.createBrushedMetalTexture(2, 2),
          { normalStrength: 1.1, minRough: 0.28, maxRough: 0.56 }
        )
      );
      const brassMat = ctx.assets.acquireMaterial(trackKey('rail_st_brass'), () =>
        new THREE.MeshStandardMaterial({ color: 0xd4a448, roughness: 0.30, metalness: 0.88 })
      );
      const soffitWoodMat = ctx.assets.acquireMaterial(trackKey('rail_st_soffit'), () =>
        Textures.buildPBRMaterial(
          { color: 0xb98a5f, roughness: 0.80, metalness: 0.02 },
          Textures.createWoodPlankTexture('#8C6038', 5, 2),
          { normalStrength: 1.9, minRough: 0.62, maxRough: 0.90 }
        )
      );
      const benchWoodMat = ctx.assets.acquireMaterial(trackKey('rail_st_wood'), () =>
        Textures.buildPBRMaterial(
          { color: 0xa46d3d, roughness: 0.78, metalness: 0.02 },
          Textures.createWeatheredTimberTexture(2, 1),
          { normalStrength: 2.0, minRough: 0.62, maxRough: 0.92 }
        )
      );
      const tactileMat = ctx.assets.acquireMaterial(trackKey('rail_st_tactile'), () =>
        Textures.buildPBRMaterial(
          { color: 0xffffff, roughness: 0.68, metalness: 0.02 },
          Textures.createTactilePavingTexture(1, 30),
          { normalStrength: 2.6, minRough: 0.54, maxRough: 0.82 }
        )
      );
      const lampGlowMat = ctx.assets.acquireMaterial(trackKey('rail_st_lamp_glow'), () =>
        new THREE.MeshStandardMaterial({
          color: 0xfff8dc,
          emissive: 0xfbbf24,
          emissiveIntensity: 1.65,
          roughness: 0.22
        })
      );
      const windowBackdropMat = ctx.assets.acquireMaterial(trackKey('rail_st_win_back'), () =>
        new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0xd97706,
          emissiveIntensity: 0.65,
          roughness: 0.28
        })
      );
      const shrubMat = ctx.assets.acquireMaterial(trackKey('rail_st_shrub'), () =>
        Textures.buildPBRMaterial(
          { color: 0x3b8c52, roughness: 0.86 },
          Textures.createFoliageTexture(2, 2),
          { normalStrength: 1.7, minRough: 0.68, maxRough: 0.94 }
        )
      );
      const clockDialMat = ctx.assets.acquireMaterial(trackKey('rail_st_clock_dial'), () => {
        const tex = Textures.createStationClockTexture();
        return new THREE.MeshStandardMaterial({
          map: tex ?? undefined,
          color: 0xffffff,
          emissive: 0xfff3d0,
          emissiveIntensity: 0.22,
          roughness: 0.35
        });
      });

      // --- 2. Unique Per-Station Procedural PBR Architectural Theme ---
      const isShowroom = anchor.id === 'rail_station_showroom';
      const isWestside = anchor.id === 'rail_station_west';
      const roofHex = isShowroom ? '#0369A1' : (isWestside ? '#0F766E' : '#334155');
      const bodyMat = isShowroom
        ? Textures.buildPBRMaterial(
            { color: 0xdbe4ee, roughness: 0.56, metalness: 0.36 },
            Textures.createModernCladdingTexture(3, 2),
            { normalStrength: 1.5, minRough: 0.34, maxRough: 0.72 }
          )
        : isWestside
          ? Textures.buildPBRMaterial(
              { color: 0xffffff, roughness: 0.86, metalness: 0.02 },
              Textures.createBrickTexture('#99352A', '#DDD6C9', 4, 2),
              { normalStrength: 2.3, minRough: 0.70, maxRough: 0.96 }
            )
          : Textures.buildPBRMaterial(
              { color: 0xffffff, roughness: 0.84, metalness: 0.02 },
              Textures.createClapboardTexture('#6E523A', 3, 2),
              { normalStrength: 2.0, minRough: 0.66, maxRough: 0.94 }
            );

      const roofMat = Textures.buildPBRMaterial(
        { color: 0xffffff, roughness: 0.58, metalness: isShowroom ? 0.42 : 0.16 },
        Textures.createRoofShingleTexture(roofHex, 8, 3),
        { normalStrength: 2.1, minRough: 0.44, maxRough: 0.84 }
      );
      const accentMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(anchor.accentHex),
        emissive: new THREE.Color(anchor.accentHex),
        emissiveIntensity: 0.55,
        roughness: 0.32
      });
      const doorMat = Textures.buildPBRMaterial(
        { color: 0xffffff, roughness: 0.66, metalness: 0.08 },
        Textures.createWoodPlankTexture(isShowroom ? '#1E293B' : '#4A2C1D', 1, 2),
        { normalStrength: 1.8, minRough: 0.48, maxRough: 0.80 }
      );

      // Local coordinate convention: +Z = track tangent, +X = -right, trackSideSign faces the rails!
      const trackSideSign = anchor.platformSide;
      const backSideSign = -anchor.platformSide;
      const deckTopY = 0.72;

      // =========================================================================
      // A. FLUSH GROUNDED PLATFORM DECK, MASONRY PLINTH & TACTILE EDGE
      // =========================================================================
      // Deep stacked-stone retaining wall plinth (y: -2.04 .. 0.56 — zero floating gaps on slopes!)
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(6.30, 2.60, 22.10), stackedStoneMat);
      plinth.position.set(0, -0.74, 0);
      plinth.receiveShadow = true;
      g.add(plinth);

      // Overhanging poured-concrete coping deck cap (y: 0.56 .. 0.72 — clean non-overlapping seam!)
      const deck = new THREE.Mesh(new THREE.BoxGeometry(6.54, 0.16, 22.40), deckConcreteMat);
      deck.position.set(0, 0.64, 0);
      deck.castShadow = true;
      deck.receiveShadow = true;
      g.add(deck);

      // Limestone edge coping band flush below platform deck on track & back edges
      const trackLip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 22.44), limestoneTrimMat);
      trackLip.position.set(trackSideSign * 3.24, 0.65, 0);
      g.add(trackLip);

      // Tactile blister yellow safety warning strip (proud at y = 0.72 .. 0.752 — zero z-fighting!)
      const tactileStrip = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.032, 22.20), tactileMat);
      tactileStrip.position.set(trackSideSign * 2.84, 0.736, 0);
      tactileStrip.receiveShadow = true;
      g.add(tactileStrip);

      // Dark painted safety setback line just inside tactile strip
      const setbackStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.022, 22.20), ironMat);
      setbackStrip.position.set(trackSideSign * 2.52, 0.731, 0);
      g.add(setbackStrip);

      // =========================================================================
      // B. SOLID GROUND-ANCHORED END RAMPS + SIDE CURBS & STEEL HANDRAILS
      // =========================================================================
      const rampWidth = 5.4;
      const rampRun = 5.2;
      for (const endSign of [-1, 1]) {
        const rampGeo = buildSolidRampGeo(rampWidth, rampRun, deckTopY, -1.85);
        const rampMesh = new THREE.Mesh(rampGeo, rampConcreteMat);
        rampMesh.position.set(0, 0, endSign * 11.20);
        if (endSign < 0) rampMesh.rotation.y = Math.PI;
        rampMesh.receiveShadow = true;
        rampMesh.castShadow = true;
        g.add(rampMesh);

        // Low side concrete cheek curbs + tubular steel handrails flanking each ramp
        for (const side of [-1, 1]) {
          const rxOff = side * (rampWidth * 0.5 - 0.14);
          const slopeLen = Math.hypot(rampRun, deckTopY + 0.04);
          const slopePitch = Math.atan2(deckTopY + 0.04, rampRun);

          // Angled handrail bar
          const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, slopeLen, 8), ironMat);
          rail.position.set(rxOff, deckTopY * 0.5 + 0.88, endSign * (11.20 + rampRun * 0.5));
          rail.rotation.x = Math.PI / 2 + endSign * slopePitch;
          rail.castShadow = true;
          g.add(rail);

          // Mid safety rail
          const midRail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, slopeLen, 6), ironMat);
          midRail.position.set(rxOff, deckTopY * 0.5 + 0.46, endSign * (11.20 + rampRun * 0.5));
          midRail.rotation.x = Math.PI / 2 + endSign * slopePitch;
          g.add(midRail);

          // Vertical stanchion posts anchored solidly into ramp concrete
          for (const t of [0.06, 0.5, 0.94]) {
            const pz = endSign * (11.20 + t * rampRun);
            const pyTop = deckTopY * (1 - t);
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.96, 8), ironMat);
            post.position.set(rxOff, pyTop + 0.46, pz);
            g.add(post);
          }
        }
      }

      // =========================================================================
      // C. CENTERED FRONT APPROACH STAIRCASE & COBBLESTONE ARRIVAL APRON
      //    (Directly meets the city road / plaza at z = 0!)
      // =========================================================================
      const stairW = 4.8;
      const numSteps = 4;
      const stepRun = 0.65;
      const stepRise = deckTopY / numSteps;
      for (let i = 0; i < numSteps; i++) {
        const curTop = deckTopY - (i + 1) * stepRise + stepRise; // steps down: 0.72, 0.54, 0.36, 0.18
        const h = curTop + 1.6; // sunk deeply below ground so zero floating gaps!
        const tread = new THREE.Mesh(new THREE.BoxGeometry(stepRun, h, stairW), limestoneTrimMat);
        const sx = backSideSign * (3.25 + (i + 0.5) * stepRun);
        tread.position.set(sx, curTop - h * 0.5, 0);
        tread.receiveShadow = true;
        tread.castShadow = true;
        g.add(tread);
        // Dark-slate non-slip safety nosing strip along every step leading edge
        const nosing = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, stairW - 0.04), ironMat);
        nosing.position.set(sx + backSideSign * (stepRun * 0.5 - 0.03), curTop + 0.008, 0);
        g.add(nosing);
      }

      // Solid stone cheek walls & steel handrails flanking the front staircase
      for (const sz of [-1, 1]) {
        const cheekLen = numSteps * stepRun + 0.18;
        const cheek = new THREE.Mesh(new THREE.BoxGeometry(cheekLen, deckTopY + 1.78, 0.28), stackedStoneMat);
        cheek.position.set(
          backSideSign * (3.25 + cheekLen * 0.5 - 0.08),
          (deckTopY + 0.18 - 1.6) * 0.5,
          sz * (stairW * 0.5 + 0.14)
        );
        cheek.castShadow = true;
        cheek.receiveShadow = true;
        g.add(cheek);

        // Coping cap along cheek wall
        const cheekCap = new THREE.Mesh(new THREE.BoxGeometry(cheekLen + 0.08, 0.10, 0.36), limestoneTrimMat);
        cheekCap.position.set(
          backSideSign * (3.25 + cheekLen * 0.5 - 0.08),
          deckTopY + 0.20,
          sz * (stairW * 0.5 + 0.14)
        );
        g.add(cheekCap);

        // Brass/iron stair handrail (exact vector from top step to bottom landing — zero angle ambiguity!)
        const sStart = new THREE.Vector3(
          backSideSign * (3.25 + 0.12),
          deckTopY + 0.88,
          sz * (stairW * 0.5 - 0.10)
        );
        const sEnd = new THREE.Vector3(
          backSideSign * (3.25 + numSteps * stepRun - 0.10),
          0.88,
          sz * (stairW * 0.5 - 0.10)
        );
        const sDir = new THREE.Vector3().subVectors(sEnd, sStart);
        const sRail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, sDir.length(), 8), brassMat);
        sRail.position.copy(sStart).addScaledVector(sDir, 0.5);
        sRail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sDir.normalize());
        g.add(sRail);

        for (const t of [0.1, 0.92]) {
          const px = backSideSign * (3.25 + t * numSteps * stepRun);
          const py = deckTopY * (1 - t);
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.94, 8), ironMat);
          post.position.set(px, py + 0.45, sz * (stairW * 0.5 - 0.10));
          g.add(post);
        }
      }

      // Grounded cobblestone arrival apron connecting the stairs cleanly to the road/lawn
      const apron = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.72, 10.6), cobbleMat);
      apron.position.set(backSideSign * 7.25, -0.34, 0);
      apron.receiveShadow = true;
      g.add(apron);

      // Wrought-iron perimeter guardrail along the BACK edge (leaving wide center opening for stairs!)
      for (const side of [-1, 1]) {
        const railLen = 7.4;
        const railCenterZ = side * (stairW * 0.5 + 0.3 + railLen * 0.5);
        const rxBack = backSideSign * 3.06;
        const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, railLen), ironMat);
        topBar.position.set(rxBack, deckTopY + 1.02, railCenterZ);
        const lowBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, railLen), ironMat);
        lowBar.position.set(rxBack, deckTopY + 0.52, railCenterZ);
        g.add(topBar, lowBar);
        for (let b = 0; b <= 6; b++) {
          const bz = railCenterZ - railLen * 0.5 + (b / 6) * railLen;
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.04, 0.08), ironMat);
          post.position.set(rxBack, deckTopY + 0.52, bz);
          g.add(post);
        }
      }

      // =========================================================================
      // D. DETAILED ARCHITECTURAL TICKET HOUSE (z = -6.0, leaves z = 0 stairs wide open!)
      // =========================================================================
      const bldgX = backSideSign * 0.92;
      const bldgZ = -5.8;
      const bldgW = 3.1;
      const bldgL = 6.8;
      const bldgH = 2.95;

      // Stacked-stone watertable base band wrapping bottom of building
      const watertable = new THREE.Mesh(new THREE.BoxGeometry(bldgW + 0.16, 0.72, bldgL + 0.16), stackedStoneMat);
      watertable.position.set(bldgX, deckTopY + 0.36, bldgZ);
      watertable.castShadow = true;
      watertable.receiveShadow = true;
      g.add(watertable);

      // Molded limestone watertable ledge
      const wtCap = new THREE.Mesh(new THREE.BoxGeometry(bldgW + 0.24, 0.09, bldgL + 0.24), limestoneTrimMat);
      wtCap.position.set(bldgX, deckTopY + 0.74, bldgZ);
      g.add(wtCap);

      // Main PBR-textured station house walls
      const walls = new THREE.Mesh(new THREE.BoxGeometry(bldgW, bldgH - 0.65, bldgL), bodyMat);
      walls.position.set(bldgX, deckTopY + 0.76 + (bldgH - 0.65) * 0.5, bldgZ);
      walls.castShadow = true;
      walls.receiveShadow = true;
      g.add(walls);

      // Corner limestone pilasters / quoins for sharp architectural edges
      for (const qx of [-1, 1]) {
        for (const qz of [-1, 1]) {
          const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.28, bldgH + 0.04, 0.28), limestoneTrimMat);
          pilaster.position.set(
            bldgX + qx * (bldgW * 0.5 - 0.02),
            deckTopY + bldgH * 0.5,
            bldgZ + qz * (bldgL * 0.5 - 0.02)
          );
          pilaster.castShadow = true;
          g.add(pilaster);
        }
      }

      // Recessed multi-pane mullioned windows (track-facing & road-facing sides)
      const addWindow = (wx: number, wy: number, wz: number, facingX: number) => {
        const wGroup = new THREE.Group();
        wGroup.position.set(wx, wy, wz);
        if (facingX < 0) wGroup.rotation.y = Math.PI;

        // Outer frame trim
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.38, 1.56), limestoneTrimMat);
        wGroup.add(frame);
        // Solid warm lit interior glass backing (opaque — zero transparent sorting glitches!)
        const pane = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.18, 1.34), windowBackdropMat);
        pane.position.x = 0.032;
        wGroup.add(pane);
        // Crisp cross mullions dividing window into 4 panes
        const vMul = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.22, 0.065), ironMat);
        vMul.position.x = 0.042;
        const hMul = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.065, 1.38), ironMat);
        hMul.position.set(0.042, 0.12, 0);
        wGroup.add(vMul, hMul);
        // Protruding limestone sill & header lintel
        const sill = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 1.72), limestoneTrimMat);
        sill.position.set(0.07, -0.72, 0);
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 1.72), limestoneTrimMat);
        lintel.position.set(0.05, 0.74, 0);
        wGroup.add(sill, lintel);

        g.add(wGroup);
      };

      for (const zOff of [-1.95, 1.95]) {
        addWindow(bldgX + trackSideSign * (bldgW * 0.5 + 0.01), deckTopY + 1.88, bldgZ + zOff, trackSideSign);
        addWindow(bldgX + backSideSign * (bldgW * 0.5 + 0.01), deckTopY + 1.88, bldgZ + zOff, backSideSign);
      }

      // Recessed double-panel Ticket Office Door facing the central waiting area (+Z face of booth)
      const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.56, 2.38, 0.14), limestoneTrimMat);
      doorFrame.position.set(bldgX, deckTopY + 1.19, bldgZ + bldgL * 0.5 + 0.03);
      g.add(doorFrame);
      const doorSlab = new THREE.Mesh(new THREE.BoxGeometry(1.28, 2.18, 0.10), doorMat);
      doorSlab.position.set(bldgX, deckTopY + 1.10, bldgZ + bldgL * 0.5 + 0.07);
      g.add(doorSlab);
      // Center seam & twin brass handles
      const doorSeam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.18, 0.12), ironMat);
      doorSeam.position.set(bldgX, deckTopY + 1.10, bldgZ + bldgL * 0.5 + 0.09);
      g.add(doorSeam);
      for (const hx of [-0.14, 0.14]) {
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 8), brassMat);
        handle.position.set(bldgX + hx, deckTopY + 1.06, bldgZ + bldgL * 0.5 + 0.15);
        g.add(handle);
      }
      // Illuminated transom glass strip over door
      const transom = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.36, 0.12), windowBackdropMat);
      transom.position.set(bldgX, deckTopY + 2.02, bldgZ + bldgL * 0.5 + 0.08);
      g.add(transom);

      // Architectural mid-wall trim belt & brass wall sconces flanking the ticket door
      const beltTrim = new THREE.Mesh(new THREE.BoxGeometry(bldgW + 0.12, 0.09, bldgL + 0.12), limestoneTrimMat);
      beltTrim.position.set(bldgX, deckTopY + 2.48, bldgZ);
      g.add(beltTrim);
      for (const sx of [-0.96, 0.96]) {
        const backPlate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.08), brassMat);
        backPlate.position.set(bldgX + sx, deckTopY + 1.82, bldgZ + bldgL * 0.5 + 0.07);
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 6), lampGlowMat);
        globe.position.set(bldgX + sx, deckTopY + 1.92, bldgZ + bldgL * 0.5 + 0.14);
        g.add(backPlate, globe);
      }

      // Self-service automated ticket kiosk mounted outside the ticket house wall
      const kiosk = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.56, 0.42), ironMat);
      kiosk.position.set(bldgX + trackSideSign * 0.95, deckTopY + 0.78, bldgZ + bldgL * 0.5 + 0.30);
      kiosk.castShadow = true;
      const kScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.46, 0.52),
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.75, roughness: 0.2 })
      );
      kScreen.position.set(bldgX + trackSideSign * 0.95, deckTopY + 1.05, bldgZ + bldgL * 0.5 + 0.515);
      const kHeader = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.14, 0.06), accentMat);
      kHeader.position.set(bldgX + trackSideSign * 0.95, deckTopY + 1.44, bldgZ + bldgL * 0.5 + 0.50);
      g.add(kiosk, kScreen, kHeader);

      // Ticket window lightbox plaque
      const ticketTex = Textures.createStationSignTexture('TICKETS', 'INFO • LOOP LINE', anchor.accentHex, '#111827');
      const ticketSign = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 0.44, 0.10),
        new THREE.MeshStandardMaterial({ map: ticketTex ?? undefined, roughness: 0.42 })
      );
      ticketSign.position.set(bldgX, deckTopY + 2.62, bldgZ + bldgL * 0.5 + 0.09);
      g.add(ticketSign);

      // Small ticket service shelf facing the platform tracks
      const serviceWin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 1.15), limestoneTrimMat);
      serviceWin.position.set(bldgX + trackSideSign * (bldgW * 0.5 + 0.01), deckTopY + 1.72, bldgZ);
      g.add(serviceWin);
      const serviceGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 0.96), windowBackdropMat);
      serviceGlass.position.set(bldgX + trackSideSign * (bldgW * 0.5 + 0.045), deckTopY + 1.74, bldgZ);
      g.add(serviceGlass);
      const counterSill = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 1.38), limestoneTrimMat);
      counterSill.position.set(bldgX + trackSideSign * (bldgW * 0.5 + 0.16), deckTopY + 1.18, bldgZ);
      g.add(counterSill);

      // Vertical rainwater downspouts flanking ticket house corners
      for (const dz of [-1, 1]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.62, 8), ironMat);
        pipe.position.set(bldgX + trackSideSign * (bldgW * 0.5 + 0.14), deckTopY + 1.82, bldgZ + dz * (bldgL * 0.5 + 0.06));
        g.add(pipe);
      }

      // =========================================================================
      // E. PITCHED SHINGLED CANOPY, WOOD SOFFIT, GUSSET BRACES & FLUTED COLUMNS
      // =========================================================================
      const canopyLen = 21.8;
      const canopyW = 6.7;
      const eaveY = deckTopY + 3.45;

      // Under-eave warm timber soffit ceiling
      const soffit = new THREE.Mesh(new THREE.BoxGeometry(canopyW - 0.12, 0.10, canopyLen - 0.12), soffitWoodMat);
      soffit.position.set(0, eaveY - 0.04, 0);
      g.add(soffit);

      // Pitched twin roof slopes (clean gabled silhouette!)
      const slopeHalfW = canopyW * 0.5 + 0.25;
      const slopePitch = 0.17;
      for (const side of [-1, 1]) {
        const roofPlane = new THREE.Mesh(new THREE.BoxGeometry(slopeHalfW, 0.14, canopyLen + 0.3), roofMat);
        roofPlane.position.set(side * (slopeHalfW * 0.48), eaveY + 0.34, 0);
        roofPlane.rotation.z = -side * slopePitch;
        roofPlane.castShadow = true;
        roofPlane.receiveShadow = true;
        g.add(roofPlane);
      }

      // Ridge crest beam capping the gable peak
      const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, canopyLen + 0.38), ironMat);
      ridgeBeam.position.set(0, eaveY + 0.66, 0);
      g.add(ridgeBeam);

      // Dual architectural fascia trims & subtle glowing accent pinstripe
      for (const side of [-1, 1]) {
        const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, canopyLen + 0.32), ironMat);
        fascia.position.set(side * (canopyW * 0.5 + 0.12), eaveY + 0.06, 0);
        g.add(fascia);
      }
      const accentBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.10, canopyLen + 0.24), accentMat);
      accentBar.position.set(trackSideSign * (canopyW * 0.5 + 0.21), eaveY + 0.06, 0);
      g.add(accentBar);

      // Twin roof cupola / ventilation louvers above canopy peak
      for (const vz of [-5.8, 5.8]) {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.44, 1.35), ironMat);
        vent.position.set(0, eaveY + 0.88, vz);
        vent.castShadow = true;
        g.add(vent);
        const ventCap = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.10, 1.56), roofMat);
        ventCap.position.set(0, eaveY + 1.12, vz);
        g.add(ventCap);
      }

      // Fluted cast-iron canopy support columns with stepped bases, collars & diagonal Y-braces
      const colPositions: Array<[number, number]> = [
        [trackSideSign * 2.02, -9.2],
        [trackSideSign * 2.02, -4.6],
        [trackSideSign * 2.02, 0.0],
        [trackSideSign * 2.02, 4.6],
        [trackSideSign * 2.02, 9.2],
        [backSideSign * 2.02, 4.6],
        [backSideSign * 2.02, 9.2]
      ];
      for (const [colX, colZ] of colPositions) {
        const ped = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.44), limestoneTrimMat);
        ped.position.set(colX, deckTopY + 0.18, colZ);
        g.add(ped);

        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.12, 3.05, 10), ironMat);
        shaft.position.set(colX, deckTopY + 1.88, colZ);
        shaft.castShadow = true;
        g.add(shaft);

        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.14, 10), brassMat);
        collar.position.set(colX, deckTopY + 3.24, colZ);
        g.add(collar);

        // Twin angled gusset struts springing longitudinally into roof soffit
        for (const gz of [-1, 1]) {
          const brace = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.06), ironMat);
          brace.position.set(colX, deckTopY + 3.08, colZ + gz * 0.28);
          brace.rotation.x = gz * 0.74;
          g.add(brace);
        }
      }

      // =========================================================================
      // F. HIGH-CONTRAST ENAMEL STATION SIGNBOARD, CLOCK, TIMETABLE & LIGHTING
      // =========================================================================
      const signTex = Textures.createStationSignTexture(anchor.name, anchor.subtitle, anchor.accentHex);
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex ?? undefined,
        emissive: new THREE.Color(0x0f172a),
        emissiveIntensity: 0.28,
        roughness: 0.38
      });
      const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.20, 1.38, 6.8), signMat);
      signBoard.position.set(trackSideSign * 3.26, eaveY + 0.96, 0);
      signBoard.castShadow = true;
      g.add(signBoard);
      for (const sz of [-2.4, 2.4]) {
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.85, 0.12), ironMat);
        bracket.position.set(trackSideSign * 3.16, eaveY + 0.32, sz);
        g.add(bracket);
      }

      // Road-facing welcome nameplate above the front staircase!
      const frontSign = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.05, 5.2), signMat);
      frontSign.position.set(backSideSign * 3.28, eaveY + 0.72, 0);
      g.add(frontSign);

      // Hanging lantern pendants with conical metal shades (warm glow, crisp silhouette)
      for (const lz of [-7.4, -2.3, 2.3, 7.4]) {
        const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.38, 6), ironMat);
        drop.position.set(trackSideSign * 1.15, eaveY - 0.24, lz);
        const shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.18, 12), ironMat);
        shade.position.set(trackSideSign * 1.15, eaveY - 0.44, lz);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), lampGlowMat);
        bulb.position.set(trackSideSign * 1.15, eaveY - 0.56, lz);
        g.add(drop, shade, bulb);
      }

      // Standing double-sided heritage railway clock with REAL dial texture!
      const clockX = trackSideSign * 1.18;
      const clockZ = 9.85;
      const clockBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.42), limestoneTrimMat);
      clockBase.position.set(clockX, deckTopY + 0.14, clockZ);
      const clockPost = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.095, 2.35, 10), ironMat);
      clockPost.position.set(clockX, deckTopY + 1.45, clockZ);
      const clockBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.40, 0.20, 20), ironMat);
      clockBezel.rotation.x = Math.PI / 2;
      clockBezel.position.set(clockX, deckTopY + 2.82, clockZ);
      g.add(clockBase, clockPost, clockBezel);
      for (const side of [-1, 1]) {
        const dial = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), clockDialMat);
        dial.position.set(clockX, deckTopY + 2.82, clockZ + side * 0.105);
        if (side < 0) dial.rotation.y = Math.PI;
        g.add(dial);
      }

      // Illuminated departures timetable kiosk in the waiting pavilion (+Z side)
      const ttTex = Textures.createTimetableBoardTexture(anchor.name, anchor.accentHex);
      const ttMat = new THREE.MeshStandardMaterial({
        map: ttTex ?? undefined,
        emissive: new THREE.Color(0x0f172a),
        emissiveIntensity: 0.35,
        roughness: 0.32
      });
      const ttX = backSideSign * 1.65;
      const ttZ = 5.4;
      const ttStand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.08, 1.96), ironMat);
      ttStand.position.set(ttX, deckTopY + 1.04, ttZ);
      ttStand.castShadow = true;
      g.add(ttStand);
      for (const side of [-1, 1]) {
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 1.28), ttMat);
        screen.position.set(ttX + side * 0.125, deckTopY + 1.32, ttZ);
        screen.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        g.add(screen);
      }

      // =========================================================================
      // G. SLATTED TIMBER BENCHES, TRASH BINS, BOLLARDS, LUGGAGE & PLANTERS
      // =========================================================================
      const addBench = (bx: number, bz: number) => {
        const bg = new THREE.Group();
        bg.position.set(bx, deckTopY, bz);
        // 3 slatted seat boards
        for (const s of [-0.18, 0, 0.18]) {
          const slat = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 2.35), benchWoodMat);
          slat.position.set(trackSideSign * s, 0.48, 0);
          slat.castShadow = true;
          bg.add(slat);
        }
        // 2 slatted backrest boards
        for (const b of [0.72, 0.90]) {
          const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 2.35), benchWoodMat);
          slat.position.set(backSideSign * 0.25, b, 0);
          slat.rotation.z = trackSideSign * 0.12;
          bg.add(slat);
        }
        // Cast-iron legs & curved armrests
        for (const lz of [-0.95, 0, 0.95]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.46, 0.08), ironMat);
          leg.position.set(0, 0.23, lz);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.05, 0.07), ironMat);
          arm.position.set(0, 0.68, lz);
          bg.add(leg, arm);
        }
        g.add(bg);
      };
      addBench(trackSideSign * 0.25, 2.6);
      addBench(trackSideSign * 0.25, 7.6);

      // Cylindrical steel trash bins with dome hoods
      for (const bz of [-9.4, 9.6]) {
        const binX = backSideSign * 1.45;
        const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.86, 12), ironMat);
        bin.position.set(binX, deckTopY + 0.43, bz);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), ironMat);
        cap.position.set(binX, deckTopY + 0.86, bz);
        g.add(bin, cap);
      }

      // Warm illuminated path bollards flanking the front cobblestone arrival apron
      for (const bz of [-4.2, 4.2]) {
        const bolX = backSideSign * 6.95;
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.96, 10), ironMat);
        bollard.position.set(bolX, 0.48, bz);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.16, 10), lampGlowMat);
        lens.position.set(bolX, 0.84, bz);
        g.add(bollard, lens);
      }

      // Stone corner planter boxes with multi-sphere ornamental shrubs flanking arrival apron
      for (const pz of [-4.4, 4.4]) {
        const px = backSideSign * 5.2;
        const planter = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.58, 1.15), stackedStoneMat);
        planter.position.set(px, 0.29, pz);
        planter.castShadow = true;
        planter.receiveShadow = true;
        const coping = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.09, 1.28), limestoneTrimMat);
        coping.position.set(px, 0.60, pz);
        const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 1), shrubMat);
        bush.position.set(px, 0.92, pz);
        bush.scale.set(1.1, 0.82, 1.1);
        g.add(planter, coping, bush);
        const fColors = [0xf43f5e, 0xfbbf24, 0x38bdf8, 0xfb923c];
        for (let f = 0; f < 4; f++) {
          const fl = new THREE.Mesh(
            new THREE.SphereGeometry(0.065, 6, 5),
            new THREE.MeshStandardMaterial({ color: fColors[f % fColors.length], roughness: 0.62 })
          );
          fl.position.set(
            px + ((f % 2) * 0.34 - 0.17),
            1.14 + (f > 1 ? 0.04 : -0.02),
            pz + (f < 2 ? 0.22 : -0.22)
          );
          g.add(fl);
        }
      }

      // Vintage leather suitcase duo beside the ticket house door
      const caseRed = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.46, 0.62),
        new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.62, metalness: 0.08 })
      );
      caseRed.position.set(backSideSign * 0.15, deckTopY + 0.23, -1.55);
      caseRed.rotation.y = 0.24;
      const caseTan = new THREE.Mesh(
        new THREE.BoxGeometry(0.20, 0.34, 0.48),
        new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.68, metalness: 0.06 })
      );
      caseTan.position.set(backSideSign * 0.46, deckTopY + 0.17, -1.42);
      caseTan.rotation.y = -0.32;
      g.add(caseRed, caseTan);

      // Register FULL ground-anchored solid colliders for every station wall, rail, bench, kiosk & planter
      const cosH = Math.cos(anchor.heading);
      const sinH = Math.sin(anchor.heading);
      const absCos = Math.abs(cosH);
      const absSin = Math.abs(sinH);
      const addLocalCollider = (
        lx1: number, lx2: number,
        lz1: number, lz2: number,
        minY: number, maxY: number
      ) => {
        const lcx = (lx1 + lx2) * 0.5;
        const lcz = (lz1 + lz2) * 0.5;
        const hW = Math.abs(lx2 - lx1) * 0.5;
        const hL = Math.abs(lz2 - lz1) * 0.5;
        const wx = cx + lcx * cosH + lcz * sinH;
        const wz = cz - lcx * sinH + lcz * cosH;
        const wHalfX = hW * absCos + hL * absSin;
        const wHalfZ = hW * absSin + hL * absCos;
        const box: BoundingBox2D = {
          minX: wx - wHalfX,
          maxX: wx + wHalfX,
          minZ: wz - wHalfZ,
          maxZ: wz + wHalfZ,
          minY: baseY + minY,
          maxY: baseY + maxY
        };
        stationColliders.push(box);
        ctx.addCollider(box);
      };

      // 1. Solid Ticket House building + automated ticket kiosk
      addLocalCollider(bldgX - bldgW * 0.5 - 0.1, bldgX + bldgW * 0.5 + 0.1, bldgZ - bldgL * 0.5 - 0.1, bldgZ + bldgL * 0.5 + 0.1, -0.4, 4.4);
      const kcx = bldgX + trackSideSign * 0.95;
      addLocalCollider(kcx - 0.36, kcx + 0.36, bldgZ + bldgL * 0.5 + 0.06, bldgZ + bldgL * 0.5 + 0.54, 0.0, deckTopY + 1.6);

      // 2. Front staircase stone cheek walls (blocks walking sideways through stair walls)
      for (const sz of [-1, 1]) {
        const cheekLen = numSteps * stepRun + 0.18;
        const cxLocal = backSideSign * (3.25 + cheekLen * 0.5 - 0.08);
        const czLocal = sz * (stairW * 0.5 + 0.14);
        addLocalCollider(cxLocal - cheekLen * 0.5, cxLocal + cheekLen * 0.5, czLocal - 0.18, czLocal + 0.18, -0.4, deckTopY + 1.05);
      }

      // 3. Back platform wrought-iron guardrails (left & right of staircase opening)
      for (const side of [-1, 1]) {
        const railLen = 7.4;
        const railCZ = side * (stairW * 0.5 + 0.3 + railLen * 0.5);
        const rxBack = backSideSign * 3.06;
        addLocalCollider(rxBack - 0.14, rxBack + 0.14, railCZ - railLen * 0.5, railCZ + railLen * 0.5, -0.3, deckTopY + 1.15);
      }

      // 4. End-ramp side guardrails
      for (const endSign of [-1, 1]) {
        for (const side of [-1, 1]) {
          const rxOff = side * (rampWidth * 0.5 - 0.14);
          const zStart = endSign * 11.20;
          const zEnd = endSign * (11.20 + rampRun);
          addLocalCollider(rxOff - 0.12, rxOff + 0.12, Math.min(zStart, zEnd), Math.max(zStart, zEnd), -0.3, deckTopY + 1.05);
        }
      }

      // 5. Departures timetable kiosk
      addLocalCollider(ttX - 0.22, ttX + 0.22, ttZ - 1.02, ttZ + 1.02, 0.0, deckTopY + 2.15);

      // 6. Slatted platform benches (solid seating)
      for (const bz of [2.6, 7.6]) {
        const bx = trackSideSign * 0.25;
        addLocalCollider(bx - 0.34, bx + 0.34, bz - 1.20, bz + 1.20, 0.0, deckTopY + 0.96);
      }

      // 7. Trash bins & arrival bollards
      for (const bz of [-9.4, 9.6]) {
        const binX = backSideSign * 1.45;
        addLocalCollider(binX - 0.26, binX + 0.26, bz - 0.26, bz + 0.26, 0.0, deckTopY + 1.02);
      }
      for (const bz of [-4.2, 4.2]) {
        const bolX = backSideSign * 6.95;
        addLocalCollider(bolX - 0.16, bolX + 0.16, bz - 0.16, bz + 0.16, -0.3, 1.05);
      }

      // 8. Flanking stone corner planters & vintage suitcase duo
      for (const pz of [-4.4, 4.4]) {
        const px = backSideSign * 5.2;
        addLocalCollider(px - 0.64, px + 0.64, pz - 0.64, pz + 0.64, -0.4, 1.18);
      }
      addLocalCollider(backSideSign * 0.15 - 0.30, backSideSign * 0.15 + 0.52, -1.90, -1.16, 0.0, deckTopY + 0.52);

      // 9. Platform edge retaining wall skirt beneath the deck overhang (blocks entering under platform!)
      addLocalCollider(-3.16, 3.16, -11.05, 11.05, -2.0, deckTopY - 0.22);

      g.visible = false;
      ctx.scene.add(g);
      root = g;
    },
    setState(state: CellState) {
      const showFull = state === 'active' || state === 'visible';
      if (root) root.visible = showFull;
      if (proxy) proxy.visible = state === 'proxy';
    },
    unload() {
      if (activeCtx && stationColliders.length > 0) {
        for (const box of stationColliders) {
          activeCtx.removeCollider(box);
        }
        stationColliders.length = 0;
      }
      if (root && activeCtx) {
        root.parent?.remove(root);
        activeCtx.assets.disposeObject3D(root);
        for (const key of sharedKeys) {
          activeCtx.assets.releaseMaterial(key);
        }
        sharedKeys.length = 0;
        root = null;
      }
      if (proxy) proxy.visible = false;
      activeCtx = null;
    },
    getPersistentState() {
      return {};
    },
    applyPersistentState() {}
  };
}

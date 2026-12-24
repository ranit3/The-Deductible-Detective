import * as THREE from 'three';
import { VehicleBuilderContext } from './VehicleContext';
import { Textures } from '../Textures';
import {
  createAeroMirror,
  createCurvedGlassPaneGeo,
  createFlankSkinGeo,
  createMatchedDoorSkinGeo,
  createPillarBetween,
  createSculptedHandle,
  createSculptedHoodGeo,
  createSculptedRoofGeo,
  createWheelArchFlareGeo,
  createWrapBumperGeo,
  defaultBodyBarrel
} from './VehicleSculpt';

export type HondaNSXVariant = 'red' | 'white';

/**
 * Compound-curved sweeping front windshield + flush curved A-pillars for the 1991 Honda NSX (NA1).
 * Uses the exact same parametric surface for both glass and pillars so every seam is razor-tight.
 */
function buildCurvedNSXWindshield(
  bodyGroup: THREE.Group,
  glassMat: THREE.Material,
  pillarMat: THREE.Material,
  opts: {
    zBot: number;
    yBot: number;
    hwBot: number;
    zTop: number;
    yTop: number;
    hwTop: number;
    bowY: number;
    bowZ: number;
  }
) {
  const { zBot, yBot, hwBot, zTop, yTop, hwTop, bowY, bowZ } = opts;
  const evalWS = (u: number, v: number, out: THREE.Vector3) => {
    const hw = hwBot + (hwTop - hwBot) * v;
    const x = u * hw;
    // Slight convex side-profile arch (missing before!) + horizontal wrap-around curvature
    const archY = bowY * Math.sin(v * Math.PI) * (1 - 0.25 * u * u) - 0.012 * u * u * v;
    const wrapZ = bowZ * (1 - u * u) * (0.65 + 0.35 * (1 - v));
    const y = yBot + (yTop - yBot) * (0.45 * v + 0.55 * Math.sin(v * Math.PI * 0.5)) + archY;
    const z = zBot + (zTop - zBot) * v + wrapZ;
    out.set(x, y, z);
  };

  const nu = 18;
  const nv = 12;
  const cols = nu + 1;
  const positions: number[] = [];
  const indices: number[] = [];
  const tmp = new THREE.Vector3();

  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1;
      evalWS(u, v, tmp);
      positions.push(tmp.x, tmp.y, tmp.z);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i;
      const b = j * cols + (i + 1);
      const c = (j + 1) * cols + (i + 1);
      const d = (j + 1) * cols + i;
      indices.push(a, b, d, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const ws = new THREE.Mesh(geo, glassMat);
  ws.name = 'windshieldGlass';
  bodyGroup.add(ws);

  // Curved gloss-black A-pillars following the exact outer edges of the curved windshield
  ([-1, 1] as const).forEach((side) => {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) {
      const v = k / 12;
      const p = new THREE.Vector3();
      evalWS(side, v, p);
      // Tuck slightly beneath roofCap at top edge so zero ridge pokes above the roof line
      if (v > 0.78) p.y -= 0.012 * Math.pow((v - 0.78) / 0.22, 1.4);
      p.x += side * 0.014;
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const pillar = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.036, 8, false), pillarMat);
    pillar.name = 'aPillar';
    pillar.castShadow = true;
    bodyGroup.add(pillar);
  });
}

/**
 * Seamless fighter-jet teardrop rear canopy for the 1991 Honda NSX (NA1):
 *  - Gently swept fastback rear hatch glass flowing smoothly out of the roof line (no balloon hump!)
 *  - Exact-edge lofted rear-quarter side glass filling 100% of the space from B-pillar to C-pillar
 *  - Flush curved gloss-black C-pillar fairing & beltline/roof gaskets with ZERO hollow gaps
 */
function buildCurvedNSXRearCanopy(
  bodyGroup: THREE.Group,
  rearGlassMat: THREE.Material,
  sideGlassMat: THREE.Material,
  pillarMat: THREE.Material,
  opts: {
    zRoof: number;
    yRoofCenter: number;
    yRoofEdge: number;
    halfWRoof: number;
    zDeckCenter: number;
    yDeckEdge: number;
    halfWDeck: number;
    bPillarBottomZ: number;
    bPillarTopZ: number;
    bPillarBottomX: number;
    bPillarTopX: number;
    beltY: number;
    roofY: number;
  }
) {
  const {
    zRoof,
    yRoofCenter,
    yRoofEdge,
    halfWRoof,
    zDeckCenter,
    yDeckEdge,
    halfWDeck,
    bPillarBottomZ,
    bPillarTopZ,
    bPillarBottomX,
    bPillarTopX,
    beltY,
    roofY
  } = opts;

  const evalSurf = (u: number, v: number, out: THREE.Vector3) => {
    // Sleek NSX teardrop profile: raked smoothly off the deck, flattening flush into the roof line
    const zTop = zRoof + 0.022 * u * u;
    const zBot = zDeckCenter + 0.095 * u * u;
    const yTop = yRoofEdge + (yRoofCenter - yRoofEdge) * (1 - u * u * 0.90);
    const yBot = yDeckEdge + 0.008 * (1 - u * u);

    const hwBase = halfWDeck + (halfWRoof - halfWDeck) * v;
    const hw = hwBase + 0.012 * Math.sin(v * Math.PI);
    const x = u * hw;

    // Gentle S-curve slope (matches real NA1 side silhouette — zero balloon dome!)
    const f = 0.34 * v + 0.66 * Math.sin(v * Math.PI * 0.5);
    const domeY = 0.014 * (1 - u * u) * Math.sin(v * Math.PI);
    const bowZ = -0.042 * (1 - u * u) * Math.sin(v * Math.PI);
    const z = zBot + (zTop - zBot) * v + bowZ;
    const y = yBot + (yTop - yBot) * f + domeY;
    out.set(x, y, z);
  };

  // 1. Hinged openable compound-curved rear glass engine hatch (pivots upward from roof trailing edge!)
  const hatchPivot = new THREE.Group();
  hatchPivot.name = 'engineHatchPivot';
  hatchPivot.position.set(0, yRoofCenter - 0.012, zRoof);
  bodyGroup.add(hatchPivot);

  const nu = 20;
  const nv = 16;
  const cols = nu + 1;
  const positions: number[] = [];
  const indices: number[] = [];
  const tmp = new THREE.Vector3();

  for (let j = 0; j <= nv; j++) {
    const v = j / nv;
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1;
      evalSurf(u, v, tmp);
      positions.push(
        tmp.x - hatchPivot.position.x,
        tmp.y - hatchPivot.position.y,
        tmp.z - hatchPivot.position.z
      );
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i;
      const b = j * cols + (i + 1);
      const c = (j + 1) * cols + (i + 1);
      const d = (j + 1) * cols + i;
      indices.push(a, d, b, b, d, c);
    }
  }
  const glassGeo = new THREE.BufferGeometry();
  glassGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  glassGeo.setIndex(indices);
  glassGeo.computeVertexNormals();
  const rearGlass = new THREE.Mesh(glassGeo, rearGlassMat);
  rearGlass.name = 'rearGlass';
  hatchPivot.add(rearGlass);

  // Inner curved gloss-black perimeter glass frame rails (move with the lifting hatch!)
  ([-1, 1] as const).forEach((side) => {
    const framePts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) {
      const v = k / 12;
      const p = new THREE.Vector3();
      evalSurf(side * 0.985, v, p);
      framePts.push(p.sub(hatchPivot.position));
    }
    const frameCurve = new THREE.CatmullRomCurve3(framePts);
    hatchPivot.add(new THREE.Mesh(new THREE.TubeGeometry(frameCurve, 14, 0.016, 6, false), pillarMat));
  });

  // Curved chrome hatch latch striker loop on the underside trailing edge (photo!)
  const pRearCenter = new THREE.Vector3();
  evalSurf(0, 0.04, pRearCenter);
  const latchLoop = new THREE.Mesh(
    new THREE.TorusGeometry(0.022, 0.005, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0xE2E8F0, metalness: 0.92, roughness: 0.18 })
  );
  latchLoop.position.set(
    0,
    pRearCenter.y - hatchPivot.position.y - 0.024,
    pRearCenter.z - hatchPivot.position.z
  );
  hatchPivot.add(latchLoop);

  // Twin telescoping chrome gas-strut dampers anchored from engine-bay rails to the lifting hatch frame
  const strutMat = new THREE.MeshStandardMaterial({ color: 0xCBD5E1, metalness: 0.88, roughness: 0.22 });
  ([-1, 1] as const).forEach((side, idx) => {
    const baseLocal = new THREE.Vector3(side * 0.59, beltY + 0.008, -1.22);
    const pAttach = new THREE.Vector3();
    evalSurf(side * 0.94, 0.36, pAttach);
    const attachHatch = pAttach.clone().sub(hatchPivot.position);
    attachHatch.y -= 0.018;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 1.0, 8), strutMat);
    strut.name = `engineHatchStrut_${idx}`;
    strut.position.copy(baseLocal);
    strut.scale.set(1, 0.01, 1);
    strut.visible = false;
    strut.userData.baseLocal = baseLocal;
    strut.userData.attachHatch = attachHatch;
    bodyGroup.add(strut);
  });

  // 2. Seamless flush C-pillar edge trim + solid lofted side quarter glass (ZERO hollow gap!)
  ([-1, 1] as const).forEach((side) => {
    const steps = 16;
    const rearPts: THREE.Vector3[] = [];
    const frontPts: THREE.Vector3[] = [];
    const trimPositions: number[] = [];
    const trimIndices: number[] = [];
    const qPositions: number[] = [];
    const qIndices: number[] = [];

    for (let k = 0; k <= steps; k++) {
      const v = k / steps;
      const pRear = new THREE.Vector3();
      evalSurf(side, v, pRear);
      // Slight downward tuck right at the roof eave so zero ridge ever pokes above roofCap
      if (v > 0.78) {
        pRear.y -= 0.014 * Math.pow((v - 0.78) / 0.22, 1.5);
      }
      rearPts.push(pRear);

      // Matching front edge right along the B-pillar line
      const pFront = new THREE.Vector3(
        side * (bPillarBottomX + (bPillarTopX - bPillarBottomX) * v),
        beltY + (roofY - 0.022 - beltY) * v,
        bPillarBottomZ + (bPillarTopZ - bPillarBottomZ) * v
      );
      frontPts.push(pFront);

      // Curved gloss-black C-pillar fascia strip hugging the exact glass corner (0mm gap!)
      const pOut = pRear.clone();
      pOut.x += side * 0.032;
      pOut.z += 0.022 * (1 - v * 0.35);
      pOut.y -= 0.006 * v;

      const pIn = pRear.clone();
      pIn.x -= side * 0.004;

      trimPositions.push(pIn.x, pIn.y, pIn.z, pOut.x, pOut.y, pOut.z);

      // Flush side rear-quarter glass spanning 100% from B-pillar edge straight into the black C-pillar strip!
      const pQBack = pRear.clone();
      pQBack.x += side * 0.004;
      qPositions.push(pFront.x, pFront.y, pFront.z, pQBack.x, pQBack.y, pQBack.z);

      if (k < steps) {
        const b = k * 2;
        trimIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        qIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const trimGeo = new THREE.BufferGeometry();
    trimGeo.setAttribute('position', new THREE.Float32BufferAttribute(trimPositions, 3));
    trimGeo.setIndex(trimIndices);
    trimGeo.computeVertexNormals();
    const trimMat = pillarMat.clone();
    (trimMat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    const cPillarMesh = new THREE.Mesh(trimGeo, trimMat);
    cPillarMesh.name = 'cPillar';
    cPillarMesh.castShadow = true;
    bodyGroup.add(cPillarMesh);

    const sideQuarterGeo = new THREE.BufferGeometry();
    sideQuarterGeo.setAttribute('position', new THREE.Float32BufferAttribute(qPositions, 3));
    sideQuarterGeo.setIndex(qIndices);
    sideQuarterGeo.computeVertexNormals();
    const sqMat = sideGlassMat.clone();
    (sqMat as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
    const sideQuarterGlass = new THREE.Mesh(sideQuarterGeo, sqMat);
    sideQuarterGlass.name = 'rearQuarterGlass';
    bodyGroup.add(sideQuarterGlass);

    // Subtle gloss-black lower beltline seal connecting B-pillar -> C-pillar along the quarter shoulder
    const sillPts = [
      frontPts[0].clone(),
      new THREE.Vector3(
        side * (bPillarBottomX + (halfWDeck - bPillarBottomX) * 0.52),
        beltY - 0.002,
        (bPillarBottomZ + rearPts[0].z) * 0.5
      ),
      rearPts[0].clone().setX(rearPts[0].x + side * 0.024)
    ];
    const sillCurve = new THREE.CatmullRomCurve3(sillPts);
    bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(sillCurve, 12, 0.018, 6, false), pillarMat));
  });

  // 3. Curved gloss-black rear hatch bottom & top rubber seal gaskets (move cleanly with lifting hatch!)
  ([0.0, 1.0] as const).forEach((vEdge) => {
    const gPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const u = (i / 16) * 2 - 1;
      const p = new THREE.Vector3();
      evalSurf(u, vEdge, p);
      if (vEdge === 1.0) p.y -= 0.006;
      gPts.push(p.sub(hatchPivot.position));
    }
    const gasketCurve = new THREE.CatmullRomCurve3(gPts);
    const gasket = new THREE.Mesh(
      new THREE.TubeGeometry(gasketCurve, 18, vEdge === 0.0 ? 0.020 : 0.016, 6, false),
      pillarMat
    );
    hatchPivot.add(gasket);
  });
}

/**
 * Watertight contoured fender/quarter shoulder deck strip matching the exact
 * tapered plan-view curve and beltline slope of a sculpted flank skin.
 */
function createContouredDeckStripGeo(opts: {
  zStart: number;
  zEnd: number;
  xInner: number;
  xOuterFn: (z: number) => number;
  yTopFn: (z: number) => number;
  yBottom: number;
  sideSign: 1 | -1;
  nz?: number;
  edgeDrop?: number;
}): THREE.BufferGeometry {
  const {
    zStart,
    zEnd,
    xInner,
    xOuterFn,
    yTopFn,
    yBottom,
    sideSign,
    nz = 16,
    edgeDrop = 0.014
  } = opts;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= nz; i++) {
    const z = zStart + (zEnd - zStart) * (i / nz);
    const xOut = xOuterFn(z);
    const xIn = Math.min(xInner, xOut - 0.03);
    const yTop = yTopFn(z);
    positions.push(
      sideSign * xIn, yTop, z,
      sideSign * xOut, yTop - edgeDrop, z,
      sideSign * xOut, yBottom, z,
      sideSign * xIn, yBottom, z
    );
  }

  const pushTri = (a: number, b: number, c: number) => {
    if (sideSign > 0) indices.push(a, b, c);
    else indices.push(a, c, b);
  };

  for (let i = 0; i < nz; i++) {
    const b = i * 4;
    const n = (i + 1) * 4;
    pushTri(b + 0, n + 0, b + 1);
    pushTri(b + 1, n + 0, n + 1);
    pushTri(b + 1, n + 1, b + 2);
    pushTri(n + 1, n + 2, b + 2);
    pushTri(b + 3, b + 2, n + 3);
    pushTri(b + 2, n + 2, n + 3);
    pushTri(b + 0, b + 3, n + 0);
    pushTri(b + 3, n + 3, n + 0);
  }
  pushTri(0, 1, 3);
  pushTri(1, 2, 3);
  const e = nz * 4;
  pushTri(e + 0, e + 3, e + 1);
  pushTri(e + 1, e + 3, e + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Iconic 1st-Generation 1991 Honda NSX (NA1) mid-engine sports coupe:
 *  - Long, full, muscular front bonnet curving cleanly over front wheel arches (no rat nose!)
 *  - Low teardrop fighter-jet canopy roof with steeply raked windshield & fastback glass
 *  - Deep sculpted triangular mid-engine side air intake ducts behind the coupe doors
 *  - Visible red-valve-cover transverse V6 VTEC engine bay under rear canopy glass
 *  - Full-width smoked crimson taillight bar, integrated arch rear wing & 5-spoke deep-dish alloys
 */
export function createCarHondaNSX(
  ctx: VehicleBuilderContext,
  variant: HondaNSXVariant = 'red'
): THREE.Group {
  const root = new THREE.Group();
  const baseColor = variant === 'red' ? 0xDC1B22 : 0xF1F5F9;

  const {
    paintMat,
    trimDarkMat,
    glassTintMat,
    headlightMat,
    brakeMat,
    amberMat
  } = ctx.createVehicleMaterials(baseColor);

  const glossBlackMat = new THREE.MeshStandardMaterial({
    color: 0x0A0E15,
    roughness: 0.14,
    metalness: 0.32
  });
  const tailBarMat = new THREE.MeshStandardMaterial({
    color: 0x3B0A0E,
    emissive: 0x450A0A,
    emissiveIntensity: 0.36,
    roughness: 0.14,
    metalness: 0.18
  });
  const reverseWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xF8FAFC,
    emissive: 0xE2E8F0,
    emissiveIntensity: 0.45,
    roughness: 0.14
  });
  const valveCoverRedMat = new THREE.MeshStandardMaterial({
    color: 0xC81E1E,
    roughness: 0.44,
    metalness: 0.24
  });
  const rearEngineGlassMat = new THREE.MeshStandardMaterial({
    color: 0x1E293B,
    roughness: 0.08,
    metalness: 0.22,
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide
  });
  const grilleTex = Textures.createGrilleMeshTexture(6, 3);
  const grilleCoreOpts: THREE.MeshStandardMaterialParameters = {
    color: grilleTex ? 0xFFFFFF : 0x0B0F17,
    roughness: 0.72,
    metalness: 0.25
  };
  if (grilleTex) grilleCoreOpts.map = grilleTex;
  const grilleCoreMat = new THREE.MeshStandardMaterial(grilleCoreOpts);

  const rimMat = new THREE.MeshStandardMaterial({
    color: variant === 'red' ? 0xDCE3EC : 0x334155,
    roughness: 0.18,
    metalness: 0.90
  });

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'carBody';
  root.add(bodyGroup);

  // Authentic muscular NA1 NSX proportions matching reference side & top views
  const halfWB = 1.28;
  const wheelR = 0.34;
  const sillBottomY = 0.16;
  const sillTopY = 0.20;
  const beltY = 0.78;     // Full muscular side mass (was thin 0.72)
  const noseY = 0.56;     // Thick confident supercar nose (was thin rat-nose 0.45!)
  const roofY = 1.135;    // Authentic razor-low NA1 NSX fighter-jet roofline (0.355m above beltY!)
  const doorFrontZ = 0.66;// Shifted slightly back for LONG exotic front bonnet!
  const doorRearZ = -0.30;
  const doorLen = doorFrontZ - doorRearZ;
  const doorH = beltY - sillTopY;
  const outerX = 0.90;
  const barrelBulge = 0.064;
  const roofHW = 0.61;
  const noseZ = 2.22;
  const tailExt = 0.22;          // Authentic longer NA1 rear overhang (~1.10m rear vs ~1.00m front!)
  const tailZ = -2.12 - tailExt;

  // Muscular side-profile fender top curves (crests over front & rear wheels just like photo #1!)
  const frontYTopFn = (z: number) => {
    // Full horizontal crest over front axle (z = 1.28), smooth gentle drop only near nose tip!
    if (z <= 1.22) {
      const arch = Math.sin(Math.max(0, Math.min(1, (z - 0.66) / 0.92)) * Math.PI);
      return beltY + 0.012 * arch;
    }
    const t = Math.max(0, Math.min(1, (z - 1.22) / (noseZ - 1.22)));
    return beltY + 0.008 - 0.225 * Math.pow(t, 2.05);
  };
  const frontXOutFn = (z: number) => {
    const frontHaunch = z > 0.78 && z < 1.72 ? 0.022 * Math.sin(((z - 0.78) / 0.94) * Math.PI) : 0;
    const noseTaper = z > 1.74 ? -0.14 * Math.pow((z - 1.74) / (noseZ - 1.74), 1.65) : 0;
    return outerX + defaultBodyBarrel(1.0, barrelBulge) + frontHaunch + noseTaper;
  };
  const rearYTopFn = (z: number) => {
    if (z >= -1.56) {
      const arch = Math.sin(Math.max(0, Math.min(1, (-0.30 - z) / 1.26)) * Math.PI);
      return beltY + 0.030 * arch; // Muscular crest above rear wheel!
    }
    const t = (-1.56 - z) / (Math.abs(tailZ) - 1.56);
    return beltY + 0.012 - 0.072 * Math.pow(t, 1.55);
  };
  const rearXOutFn = (z: number) => {
    const haunch = z > -1.70 && z < -0.58 ? 0.036 * Math.sin(((z + 1.70) / 1.12) * Math.PI) : 0;
    const tailTaper = z < -1.74 ? -0.11 * Math.pow((-1.74 - z) / (Math.abs(tailZ) - 1.74), 1.65) : 0;
    return outerX + defaultBodyBarrel(1.0, barrelBulge) + haunch + tailTaper;
  };

  // 1. Full-Bodied Muscular Inner Core (Front & Rear Clips)
  const lowerFrontShape = new THREE.Shape();
  lowerFrontShape.moveTo(2.14, sillBottomY);
  lowerFrontShape.quadraticCurveTo(2.26, 0.28, 2.24, 0.48);
  lowerFrontShape.quadraticCurveTo(2.18, 0.58, 1.98, 0.56);
  lowerFrontShape.lineTo(1.70, 0.54);
  lowerFrontShape.lineTo(0.92, 0.52);
  lowerFrontShape.lineTo(0.86, beltY - 0.05);
  lowerFrontShape.lineTo(doorFrontZ, beltY - 0.04);
  lowerFrontShape.lineTo(doorFrontZ, sillBottomY);
  lowerFrontShape.lineTo(0.88, sillBottomY);
  lowerFrontShape.absarc(halfWB, 0.34, wheelR + 0.048, Math.PI, 0, true);
  lowerFrontShape.lineTo(2.14, sillBottomY);

  const lowerRearShape = new THREE.Shape();
  lowerRearShape.moveTo(doorRearZ, beltY - 0.05);
  lowerRearShape.lineTo(-0.48, beltY - 0.05);
  // Recessed mid-engine C30A V6 bay cutout (keeps the entire engine bay open & unobstructed!)
  lowerRearShape.lineTo(-0.52, 0.54);
  lowerRearShape.lineTo(-1.38, 0.54);
  lowerRearShape.lineTo(-1.42, beltY - 0.05);
  lowerRearShape.lineTo(-1.46, 0.52);
  lowerRearShape.lineTo(-2.02 - tailExt, 0.52);
  lowerRearShape.quadraticCurveTo(-2.18 - tailExt, 0.50, -2.14 - tailExt, 0.30);
  lowerRearShape.lineTo(-2.02 - tailExt, sillBottomY);
  lowerRearShape.lineTo(-1.66, sillBottomY);
  lowerRearShape.absarc(-halfWB, 0.34, wheelR + 0.048, Math.PI, 0, true);
  lowerRearShape.lineTo(doorRearZ, sillBottomY);
  lowerRearShape.closePath();

  [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.48,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.036,
      bevelSegments: 3
    });
    geo.translate(0, 0, -0.74);
    const mesh = new THREE.Mesh(geo, paintMat);
    mesh.name = idx === 0 ? 'frontClip' : 'rearClip';
    mesh.rotation.y = -Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bodyGroup.add(mesh);
  });

  // Sculpted seamless muscular front fenders & wide rear mid-engine haunches
  ([-1, 1] as const).forEach(sideSign => {
    const frontFlank = new THREE.Mesh(
      createFlankSkinGeo({
        zStart: doorFrontZ,
        zEnd: noseZ,
        yBottom: sillBottomY + 0.015,
        yTopFn: frontYTopFn,
        xProfileFn: (z, v) => {
          const frontHaunch = z > 0.78 && z < 1.72 ? 0.022 * Math.sin(((z - 0.78) / 0.94) * Math.PI) : 0;
          const noseTaper = z > 1.74 ? -0.14 * Math.pow((z - 1.74) / (noseZ - 1.74), 1.65) : 0;
          return outerX + defaultBodyBarrel(v, barrelBulge) + frontHaunch + noseTaper;
        },
        archCenterZ: halfWB,
        archCenterY: 0.34,
        archRadius: wheelR + 0.052,
        sideSign
      }),
      paintMat
    );
    frontFlank.castShadow = true;
    frontFlank.receiveShadow = true;
    bodyGroup.add(frontFlank);

    const rearFlank = new THREE.Mesh(
      createFlankSkinGeo({
        zStart: tailZ,
        zEnd: doorRearZ,
        yBottom: sillBottomY + 0.015,
        yTopFn: rearYTopFn,
        xProfileFn: (z, v) => {
          const haunch = z > -1.62 && z < -0.58 ? 0.036 * Math.sin(((z + 1.62) / 1.04) * Math.PI) : 0;
          const tailTaper = z < -1.64 ? -0.11 * Math.pow((-1.64 - z) / (Math.abs(tailZ) - 1.64), 1.65) : 0;
          return outerX + defaultBodyBarrel(v, barrelBulge) + haunch + tailTaper;
        },
        archCenterZ: -halfWB,
        archCenterY: 0.34,
        archRadius: wheelR + 0.052,
        sideSign
      }),
      paintMat
    );
    rearFlank.castShadow = true;
    rearFlank.receiveShadow = true;
    bodyGroup.add(rearFlank);

    // Contoured fender & quarter shoulder caps (full muscular width, zero wheel-well gaps!)
    const frontDeckSide = new THREE.Mesh(
      createContouredDeckStripGeo({
        zStart: doorFrontZ + 0.14,
        zEnd: noseZ - 0.02,
        xInner: 0.60,
        xOuterFn: (z) => frontXOutFn(z) - 0.004,
        yTopFn: (z) => frontYTopFn(z) - 0.004,
        yBottom: 0.46,
        sideSign,
        edgeDrop: 0.014
      }),
      paintMat
    );
    frontDeckSide.castShadow = true;
    frontDeckSide.receiveShadow = true;
    bodyGroup.add(frontDeckSide);

    const rearDeckSide = new THREE.Mesh(
      createContouredDeckStripGeo({
        zStart: tailZ + 0.02,
        zEnd: doorRearZ,
        xInner: 0.64,
        xOuterFn: (z) => rearXOutFn(z) - 0.004,
        yTopFn: (z) => rearYTopFn(z) - 0.004,
        yBottom: 0.46,
        sideSign,
        edgeDrop: 0.014
      }),
      paintMat
    );
    rearDeckSide.castShadow = true;
    rearDeckSide.receiveShadow = true;
    bodyGroup.add(rearDeckSide);
  });

  ctx.buildCockpitTubAndSills(bodyGroup, paintMat, trimDarkMat, {
    doorFrontZ,
    doorRearZ,
    bodyWidth: 1.74,
    sillBottomY,
    beltY,
    seatX: 0.33
  });

  // 2. Dark Wheel Well Liners, Muscular Arches, Iconic Deep Side Air Intake Ducts & Side Skirts
  const archGeo = createWheelArchFlareGeo(wheelR + 0.032, wheelR + 0.070, 0.056, 0.08);
  [-halfWB, halfWB].forEach(wz => {
    const wellLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelR + 0.05, wheelR + 0.05, 1.72, 22, 1, false, 0, Math.PI),
      trimDarkMat
    );
    wellLiner.rotation.z = Math.PI / 2;
    wellLiner.position.set(0, 0.34, wz);
    bodyGroup.add(wellLiner);

    [-0.90, 0.90].forEach(wx => {
      const flare = new THREE.Mesh(archGeo, paintMat);
      flare.position.set(wx, 0.34, wz);
      bodyGroup.add(flare);
    });
  });

  ([-1, 1] as const).forEach(side => {
    // Full-bodied sculpted aero side skirt connecting front & rear arches
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.082, 1.88), paintMat);
    skirt.position.set(side * 0.895, 0.19, -0.02);
    skirt.castShadow = true;
    bodyGroup.add(skirt);

    const skirtLip = new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.026, 1.90), glossBlackMat);
    skirtLip.position.set(side * 0.90, 0.142, -0.02);
    bodyGroup.add(skirtLip);

    // Subtle crisp mid-body character crease running door -> side air intake (photo #1!)
    const sideCrease = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.016, 1.04), paintMat);
    sideCrease.position.set(side * 0.946, 0.52, 0.18);
    bodyGroup.add(sideCrease);

    // Iconic DEEP NA1 NSX Trapezoidal Side Air Intake Scoop behind the coupe door (photo #1!)
    const scoopShape = new THREE.Shape();
    scoopShape.moveTo(0.24, 0.13);   // Tall leading edge right behind door
    scoopShape.lineTo(0.24, -0.13);
    scoopShape.lineTo(-0.24, -0.08); // Tapered trailing edge toward rear arch
    scoopShape.lineTo(-0.24, 0.11);
    scoopShape.closePath();

    const scoopSurround = new THREE.Mesh(
      new THREE.ExtrudeGeometry(scoopShape, {
        depth: 0.055,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 2
      }),
      paintMat
    );
    scoopSurround.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    scoopSurround.position.set(side * 0.915, 0.51, -0.58);
    scoopSurround.castShadow = true;
    bodyGroup.add(scoopSurround);

    const cavityShape = new THREE.Shape();
    cavityShape.moveTo(0.19, 0.10);
    cavityShape.lineTo(0.19, -0.10);
    cavityShape.lineTo(-0.18, -0.06);
    cavityShape.lineTo(-0.18, 0.08);
    cavityShape.closePath();
    const scoopCavity = new THREE.Mesh(
      new THREE.ExtrudeGeometry(cavityShape, { depth: 0.045, bevelEnabled: false }),
      grilleCoreMat
    );
    scoopCavity.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    scoopCavity.position.set(side * 0.942, 0.51, -0.58);
    bodyGroup.add(scoopCavity);

    // Sharp vertical trailing intake vane inside scoop mouth
    const scoopVane = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.21, 0.022), paintMat);
    scoopVane.position.set(side * 0.980, 0.51, -0.53);
    scoopVane.rotation.z = -side * 0.06;
    bodyGroup.add(scoopVane);

    // Amber side marker right behind the front wheel arch (exact photo #1 position!)
    const repeater = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.030, 0.076), amberMat);
    repeater.position.set(side * 0.950, 0.54, 0.78);
    bodyGroup.add(repeater);
  });

  // Rounded rectangular fuel filler flap on left rear quarter (exact photo #1 position!)
  const fuelCap = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.105, 0.14), paintMat);
  fuelCap.position.set(0.958, 0.67, -1.00);
  bodyGroup.add(fuelCap);

  // Subtle dark fuel door seam outline
  const fuelSeam = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.118, 0.155), trimDarkMat);
  fuelSeam.position.set(0.954, 0.67, -1.00);
  bodyGroup.add(fuelSeam);

  // Signature slim whip antenna tucked cleanly on rear-left quarter fender beside the spoiler base
  const antennaBase = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.03, 10), glossBlackMat);
  antennaBase.position.set(0.75, 0.77, -1.58);
  bodyGroup.add(antennaBase);
  const antennaWhip = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.40, 6), glossBlackMat);
  antennaWhip.position.set(0.75, 0.96, -1.60);
  antennaWhip.rotation.x = -0.10;
  bodyGroup.add(antennaWhip);

  // 3. Sleek Low Teardrop Gloss-Black Fighter-Jet Canopy Roof & Fastback Engine Hatch Glass!
  const roofCap = new THREE.Mesh(
    createSculptedRoofGeo({
      width: 1.24,
      length: 0.76,
      thickness: 0.044,
      crown: 0.032,
      frontTaper: 0.085,
      rearTaper: 0.080,
      sideDrop: 0.020,
      endDrop: 0.022
    }),
    glossBlackMat
  );
  roofCap.name = 'roofCap';
  roofCap.position.set(0, roofY + 0.008, -0.095);
  roofCap.castShadow = true;
  roofCap.receiveShadow = true;
  bodyGroup.add(roofCap);

  // Sleek ~27° compound-curved front windshield + flush curved A-pillars (matches real NA1 silhouette!)
  const wsMat = glassTintMat.clone();
  wsMat.side = THREE.DoubleSide;
  buildCurvedNSXWindshield(bodyGroup, wsMat, glossBlackMat, {
    zBot: 0.94,
    yBot: beltY - 0.008,
    hwBot: 0.79,
    zTop: 0.25,
    yTop: roofY - 0.006,
    hwTop: 0.575,
    bowY: 0.022,
    bowZ: 0.068
  });

  // Seamless teardrop fastback glass canopy + flush lofted quarter glass & curved C-pillar border
  buildCurvedNSXRearCanopy(bodyGroup, rearEngineGlassMat.clone(), glassTintMat, glossBlackMat, {
    zRoof: -0.44,
    yRoofCenter: roofY + 0.000,
    yRoofEdge: roofY - 0.018,
    halfWRoof: 0.568,
    zDeckCenter: -1.44,
    yDeckEdge: beltY + 0.004,
    halfWDeck: 0.715,
    bPillarBottomZ: -0.30,
    bPillarTopZ: -0.28,
    bPillarBottomX: outerX - 0.022,
    bPillarTopX: roofHW - 0.04,
    beltY,
    roofY
  });

  bodyGroup.add(ctx.createCornerShards('windshieldShards', [
    { pos: [-0.56, 0.86, 0.82], rot: [0.6, 0, -0.3] },
    { pos: [0.56, 0.86, 0.82], rot: [0.6, 0, 0.3] },
    { pos: [-0.48, 1.08, 0.32], rot: [-2.4, 0, 0.3] },
    { pos: [0.48, 1.08, 0.32], rot: [-2.4, 0, -0.3] }
  ]));
  bodyGroup.add(ctx.createCornerShards('rearShards', [
    { pos: [-0.52, 0.86, -1.26], rot: [-0.7, 0, -0.25] },
    { pos: [0.52, 0.86, -1.26], rot: [-0.7, 0, 0.25] },
    { pos: [-0.46, 1.08, -0.60], rot: [2.3, 0, 0.25] },
    { pos: [0.46, 1.08, -0.60], rot: [2.3, 0, -0.25] }
  ]));
  ctx.addWindshieldWipers(bodyGroup, trimDarkMat, beltY + 0.018, 0.93, 1.14);
  ctx.addGlassShatterPool(bodyGroup);

  const rearView = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.044, 0.024), trimDarkMat);
  rearView.position.set(0, roofY - 0.055, 0.26);
  bodyGroup.add(rearView);

  // Gloss-black swept B pillars (curved A- & C-pillars built flush above)
  const qTilt = Math.atan2(outerX - roofHW, roofY - beltY);

  ([-1, 1] as const).forEach(side => {
    bodyGroup.add(createPillarBetween(
      [side * (outerX - 0.03), beltY - 0.02, -0.30],
      [side * (roofHW - 0.04), roofY - 0.028, -0.26],
      0.048, 0.092, glossBlackMat, 'bPillar'
    ));
  });

  // 4. Low-Slung Sport Cockpit (Red & Charcoal Bucket Seats — tucked cleanly inside low canopy!)
  const seatBackMat = new THREE.MeshStandardMaterial({ color: variant === 'red' ? 0x991B1B : 0x1E293B, roughness: 0.68 });
  const seatBolsterMat = new THREE.MeshStandardMaterial({ color: 0x161B22, roughness: 0.70 });
  [-0.33, 0.33].forEach(sx => {
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.40, 0.11), seatBackMat);
    back.position.set(sx, 0.69, -0.14);
    back.rotation.x = -0.30;
    bodyGroup.add(back);
    const hr = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.075), seatBolsterMat);
    hr.position.set(sx, 0.92, -0.22);
    bodyGroup.add(hr);
  });
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.021, 8, 16), trimDarkMat);
  steeringWheel.position.set(0.33, 0.82, 0.36);
  steeringWheel.rotation.x = -0.52;
  bodyGroup.add(steeringWheel);

  // 5. Flush Sculpted Hinged Coupe Doors (`doorFL` / `doorFR`)
  // True slant height along qTilt so door glass & topBar reach 100% flush into the low black roof rail!
  const glassH = (roofY - beltY - 0.010) / Math.cos(qTilt);
  const winShape = new THREE.Shape();
  winShape.moveTo(0.12, 0);
  winShape.quadraticCurveTo(-0.08, glassH * 0.68, -0.39, glassH - 0.010);
  winShape.lineTo(-doorLen + 0.01, glassH - 0.010);
  winShape.lineTo(-doorLen + 0.01, 0);
  winShape.closePath();
  const winGeo = new THREE.ExtrudeGeometry(winShape, { depth: 0.022, bevelEnabled: false });
  winGeo.translate(0, 0, -0.011);

  // Gloss-black front triangular mirror sail plate closing the A-pillar corner seamlessly
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0.16, -0.01);
  sailShape.lineTo(-0.06, -0.01);
  sailShape.lineTo(0.02, 0.13);
  sailShape.closePath();
  const sailGeo = new THREE.ExtrudeGeometry(sailShape, { depth: 0.030, bevelEnabled: false });
  sailGeo.translate(0, 0, -0.015);

  ([
    { name: 'doorFL', sign: 1 as const },
    { name: 'doorFR', sign: -1 as const }
  ]).forEach(({ name, sign }) => {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(sign * outerX, sillTopY, doorFrontZ);

    const outerSkin = new THREE.Mesh(createMatchedDoorSkinGeo(doorLen, doorH, barrelBulge, sign), paintMat);
    outerSkin.castShadow = true;
    outerSkin.receiveShadow = true;
    pivot.add(outerSkin);

    const innerCard = new THREE.Mesh(new THREE.BoxGeometry(0.042, doorH - 0.04, doorLen - 0.04), trimDarkMat);
    innerCard.position.set(-sign * 0.038, doorH * 0.5, -doorLen * 0.5);
    pivot.add(innerCard);

    const handleGrp = createSculptedHandle(sign, glossBlackMat, trimDarkMat, 0.90);
    handleGrp.position.set(sign * 0.038, doorH - 0.08, -doorLen + 0.14);
    pivot.add(handleGrp);

    const windowHolder = new THREE.Group();
    windowHolder.position.set(-sign * 0.015, doorH, 0);
    windowHolder.rotation.z = sign * qTilt;

    const glassPane = new THREE.Mesh(winGeo, glassTintMat.clone());
    glassPane.name = name === 'doorFL' ? 'doorFLGlass' : 'doorFRGlass';
    glassPane.rotation.y = -Math.PI / 2;
    (glassPane.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
    windowHolder.add(glassPane);

    windowHolder.add(ctx.createCornerShards(
      name === 'doorFL' ? 'doorFLShards' : 'doorFRShards',
      [
        { pos: [0, 0.05, -0.14], rot: [0.3, 0, 0.15] },
        { pos: [0, 0.05, -doorLen + 0.14], rot: [-0.3, 0, -0.15] },
        { pos: [0, glassH - 0.07, -doorLen + 0.12], rot: [-2.4, 0, 0.15] }
      ]
    ));

    const sailMesh = new THREE.Mesh(sailGeo, glossBlackMat);
    sailMesh.rotation.y = -Math.PI / 2;
    windowHolder.add(sailMesh);

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.036, doorLen - 0.36), glossBlackMat);
    topBar.position.set(0, glassH - 0.012, -(0.39 + doorLen) * 0.5 + 0.01);
    windowHolder.add(topBar);
    pivot.add(windowHolder);

    // Body-colored aero side mirrors mounted cleanly on door corner (photo #1!)
    const mirrorGrp = createAeroMirror(sign, paintMat, paintMat, 1.0);
    mirrorGrp.position.set(sign * 0.01, doorH + 0.005, -0.16);
    pivot.add(mirrorGrp);

    bodyGroup.add(pivot);
  });

  // 6. Full, Confident Supercar Front Bumper, Lip, Vent & Iconic POP-UP Headlights!
  const frontBumper = new THREE.Mesh(createWrapBumperGeo(0.86, 0.30, 0.24, 0.095, 1), paintMat);
  frontBumper.name = 'frontBumper';
  frontBumper.position.set(0, 0.33, 2.11);
  frontBumper.castShadow = true;
  bodyGroup.add(frontBumper);

  const frontLip = new THREE.Mesh(createWrapBumperGeo(0.87, 0.055, 0.25, 0.105, 1), glossBlackMat);
  frontLip.position.set(0, 0.165, 2.12);
  bodyGroup.add(frontLip);

  // Wide low black central front intake
  const mainIntake = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.115, 0.08), grilleCoreMat);
  mainIntake.position.set(0, 0.26, 2.275);
  bodyGroup.add(mainIntake);

  // Shared exact hood surface parameters so bonnet, pop-up headlight lids, hood vent & nose badge align 100% flush!
  const nsxHoodCowlZ = 0.90;
  const nsxHoodLen = 1.30;
  const nsxHoodDropY = beltY - noseY; // 0.22m
  const nsxHoodW = 1.50;
  const nsxHoodTaper = 0.10;
  const nsxHoodCrown = 0.056;
  const nsxHoodWaterfall = 0.068;
  const nsxHoodShoulderDrop = 0.014;
  const nsxHoodPowerDome = 0.018;
  const nsxHoodTwinCrease = 0.014;
  const nsxHoodOffsetY = 0.022;
  const nsxHoodCornerPull = 0.065;

  const evalNsxHoodY = (wx: number, wz: number): number => {
    const halfW = nsxHoodW * 0.5;
    const vRaw = Math.max(0, Math.min(1, (wz - nsxHoodCowlZ) / nsxHoodLen));
    const uApprox = Math.max(-1, Math.min(1, wx / (halfW * (1 - nsxHoodTaper * Math.pow(vRaw, 1.8)))));
    const v = Math.max(0, Math.min(1, (wz - nsxHoodCowlZ + nsxHoodCornerPull * uApprox * uApprox * Math.pow(vRaw, 1.35)) / nsxHoodLen));
    const u = Math.max(-1, Math.min(1, wx / (halfW * (1 - nsxHoodTaper * Math.pow(v, 1.8)))));
    const linearY = -nsxHoodDropY * Math.pow(v, 1.05);
    const arch = nsxHoodCrown * Math.sin(v * Math.PI);
    const nose = v > 0.65 ? -nsxHoodWaterfall * Math.pow((v - 0.65) / 0.35, 1.85) : 0;
    const sDrop = -nsxHoodShoulderDrop * Math.pow(Math.abs(u), 2.25) * (0.30 + 0.70 * v);
    const dome = nsxHoodPowerDome * Math.exp(-Math.pow(u / 0.45, 2)) * Math.sin(Math.pow(v, 0.85) * Math.PI);
    const crease = nsxHoodTwinCrease * Math.exp(-Math.pow((Math.abs(u) - 0.40) / 0.085, 2)) * Math.sin(v * Math.PI);
    return beltY + nsxHoodOffsetY + linearY + arch + nose + sDrop + dome + crease;
  };

  // Sculpted metallic Honda "H" emblem badge resting flush on the curved front bonnet nose
  const badgeZ = 2.02;
  const badgeY = evalNsxHoodY(0, badgeZ);
  const badgePitch = Math.atan2(evalNsxHoodY(0, badgeZ - 0.04) - evalNsxHoodY(0, badgeZ + 0.04), 0.08);
  const badgeGrp = new THREE.Group();
  badgeGrp.position.set(0, badgeY + 0.004, badgeZ);
  badgeGrp.rotation.x = badgePitch;
  const badgeBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.068, 0.006, 0.056),
    new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.25, metalness: 0.4 })
  );
  const badgeRing = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.004, 0.062), ctx.metalChrome);
  badgeRing.position.y = -0.001;
  const hLeft = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.008, 0.036), ctx.metalChrome);
  hLeft.position.set(-0.015, 0.002, 0);
  const hRight = hLeft.clone();
  hRight.position.x = 0.015;
  const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.008, 0.008), ctx.metalChrome);
  hBar.position.set(0, 0.002, 0.002);
  badgeGrp.add(badgeRing, badgeBack, hLeft, hRight, hBar);
  bodyGroup.add(badgeGrp);

  // Iconic horizontal center splitter vane & side mesh intakes inside bumper mouth
  const intakeVane = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.014, 0.09), glossBlackMat);
  intakeVane.position.set(0, 0.258, 2.285);
  bodyGroup.add(intakeVane);

  // Subtle windshield wiper blades resting cleanly along cowl base
  ([-0.26, 0.22] as const).forEach((wx) => {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.014, 0.020), glossBlackMat);
    wiper.position.set(wx, beltY + 0.024, 0.90);
    wiper.rotation.y = -0.09;
    bodyGroup.add(wiper);
  });

  // Twin subtle hood windshield-washer spray nozzles
  ([-0.22, 0.22] as const).forEach((nx) => {
    const nz = 1.24;
    const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.010, 0.028), glossBlackMat);
    nozzle.position.set(nx, evalNsxHoodY(nx, nz) + 0.004, nz);
    bodyGroup.add(nozzle);
  });

  // Iconic NA1 POP-UP Rectangular Twin-Lens Headlights (100% FLUSH with exact bonnet surface when closed!)
  const podZRear = 1.56;
  const podZFront = 1.84;
  const podLen = podZFront - podZRear; // 0.28m
  const podW = 0.275;
  const podZMid = 0.5 * (podZRear + podZFront);

  ([-0.505, 0.505] as const).forEach((lx, idx) => {
    const side = Math.sign(lx);
    const podYRear = evalNsxHoodY(lx, podZRear);
    const podYFront = evalNsxHoodY(lx, podZFront);
    const podSlopeX = Math.atan2(podYRear - podYFront, podLen);
    // Match exact local transverse curvature of the hood across the lid width!
    const yInner = evalNsxHoodY(lx - side * (podW * 0.48), podZMid);
    const yOuter = evalNsxHoodY(lx + side * (podW * 0.48), podZMid);
    const crossRoll = Math.atan2(yOuter - yInner, podW * 0.96) * side;

    // Hairline dark panel-gap seam outline inlaid flush into the bonnet (zero raised bump!)
    const seamHolder = new THREE.Group();
    seamHolder.position.set(lx, podYRear - 0.001, podZRear);
    seamHolder.rotation.set(podSlopeX, 0, crossRoll);

    const seamFrame = new THREE.Mesh(new THREE.BoxGeometry(podW + 0.014, 0.005, podLen + 0.014), glossBlackMat);
    seamFrame.position.set(0, -0.002, podLen * 0.5);
    seamHolder.add(seamFrame);
    bodyGroup.add(seamHolder);

    // Rear-hinged pop-up headlight pod: closed = flush with bonnet curve, open = lifts cleanly via [L]
    const popupGrp = new THREE.Group();
    popupGrp.name = `popupHeadlight_${idx}`;
    popupGrp.position.set(lx, podYRear + 0.001, podZRear);
    popupGrp.rotation.set(podSlopeX, 0, crossRoll);
    popupGrp.userData.popupLiftAngle = 0.72;

    // Ultra-flush painted top cover lid matching exact hood slope & thickness (zero protruding wedge!)
    const lid = new THREE.Mesh(new THREE.BoxGeometry(podW, 0.009, podLen), paintMat);
    lid.position.set(0, -0.0015, podLen * 0.5);
    lid.castShadow = false;
    lid.receiveShadow = true;
    popupGrp.add(lid);

    // Gloss-black side cheeks & projector housing tucked COMPLETELY beneath the lid when closed
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(podW - 0.018, 0.082, 0.185), glossBlackMat);
    shroud.name = `headlightBezel_${idx}`;
    shroud.position.set(0, -0.056, podLen * 0.5 + 0.008);
    popupGrp.add(shroud);

    // Twin rectangular projector lamps aiming straight ahead (+Z) when popped open
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(podW - 0.050, 0.058, 0.024), headlightMat.clone());
    lamp.name = `headlight_${idx}`;
    lamp.position.set(0, -0.054, podLen * 0.5 + 0.095);
    popupGrp.add(lamp);

    const divider = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.062, 0.030), glossBlackMat);
    divider.position.set(0, -0.054, podLen * 0.5 + 0.097);
    popupGrp.add(divider);

    bodyGroup.add(popupGrp);

    // Framed amber turn-signal lamps with dark bezel trim on front bumper
    const signalBezel = new THREE.Mesh(new THREE.BoxGeometry(0.268, 0.058, 0.056), glossBlackMat);
    signalBezel.position.set(lx * 1.04, 0.435, 2.248);
    signalBezel.rotation.y = side * 0.12;
    bodyGroup.add(signalBezel);

    const signal = new THREE.Mesh(new THREE.BoxGeometry(0.244, 0.042, 0.062), amberMat.clone());
    signal.name = `headlightBlinker_${idx}`;
    signal.position.set(lx * 1.04, 0.435, 2.252);
    signal.rotation.y = side * 0.12;
    bodyGroup.add(signal);

    // Recessed fog lamp bezels + crisp clear lens + reflector
    const fogBezel = new THREE.Mesh(new THREE.BoxGeometry(0.132, 0.068, 0.052), glossBlackMat);
    fogBezel.position.set(lx * 0.71, 0.255, 2.290);
    bodyGroup.add(fogBezel);
    const fog = new THREE.Mesh(new THREE.BoxGeometry(0.106, 0.048, 0.058), reverseWhiteMat);
    fog.position.set(lx * 0.71, 0.255, 2.294);
    bodyGroup.add(fog);
  });

  // 7. Signature Full-Width NA1 NSX Taillight Bar, Muscular Arch Spoiler & Dual Exhausts
  const rearBumper = new THREE.Mesh(createWrapBumperGeo(0.82, 0.30, 0.26, 0.072, -1), paintMat);
  rearBumper.name = 'rearBumper';
  rearBumper.position.set(0, 0.35, -2.02 - tailExt);
  rearBumper.castShadow = true;
  bodyGroup.add(rearBumper);

  const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.15, 0.10), glossBlackMat);
  rearDiffuser.position.set(0, 0.25, -2.16 - tailExt);
  bodyGroup.add(rearDiffuser);

  const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.36, 0.10), paintMat);
  rearFascia.position.set(0, 0.60, -2.06 - tailExt);
  rearFascia.castShadow = true;
  rearFascia.receiveShadow = true;
  bodyGroup.add(rearFascia);

  // Full-width smoked crimson taillight bar spanning the entire rear end
  const fullTailBar = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.145, 0.050), tailBarMat);
  fullTailBar.position.set(0, 0.605, -2.11 - tailExt);
  bodyGroup.add(fullTailBar);

  const rearEmblem = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.044, 0.015), ctx.metalChrome);
  rearEmblem.position.set(0, 0.605, -2.138 - tailExt);
  bodyGroup.add(rearEmblem);

  ([-0.56, 0.56] as const).forEach((lx, idx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.092, 0.056), brakeMat.clone());
    tl.name = `taillight_${idx}`;
    tl.position.set(lx, 0.605, -2.114 - tailExt);
    bodyGroup.add(tl);

    const revInner = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.054, 0.057), reverseWhiteMat);
    revInner.position.set(Math.sign(lx) * 0.24, 0.605, -2.114 - tailExt);
    bodyGroup.add(revInner);
  });

  // Sculpted Integrated NA1 Rear Hoop Spoiler (stretched cleanly along the extended rear haunches!)
  const buttressLen = 0.51 + tailExt;
  const buttressShape = new THREE.Shape();
  buttressShape.moveTo(0.0, 0.0);               // Leading edge resting flush on rear quarter shoulder (z = -1.56)
  buttressShape.quadraticCurveTo(0.28, 0.145, buttressLen, 0.150); // Swept upward wedge flowing into wing top edge
  buttressShape.lineTo(buttressLen, -0.015);    // Clean vertical rear face above outer taillight corner
  buttressShape.lineTo(0.0, -0.030);            // Base seated deeply into quarter fender body (zero seam gap!)
  buttressShape.closePath();
  const buttressGeo = new THREE.ExtrudeGeometry(buttressShape, {
    depth: 0.088,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.016,
    bevelSegments: 3
  });
  buttressGeo.translate(0, 0, -0.044);

  ([-1, 1] as const).forEach((side) => {
    const buttress = new THREE.Mesh(buttressGeo, paintMat);
    buttress.name = 'spoilerButtress';
    // Local +X rotated by +PI/2 points toward -Z (rear of car)
    buttress.rotation.y = Math.PI / 2;
    buttress.position.set(side * 0.775, 0.728, -1.56);
    buttress.castShadow = true;
    buttress.receiveShadow = true;
    bodyGroup.add(buttress);
  });

  // Slim sculpted airfoil wing blade spanning between the buttress tops (clean see-through gap above deck!)
  const bladeProfile = new THREE.Shape();
  bladeProfile.moveTo(0.0, 0.012);              // Rounded leading edge
  bladeProfile.quadraticCurveTo(0.11, 0.028, 0.24, 0.020); // Upper aero camber
  bladeProfile.lineTo(0.24, -0.012);            // Crisp trailing edge
  bladeProfile.quadraticCurveTo(0.11, -0.008, 0.0, -0.010); // Smooth underside arch
  bladeProfile.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(bladeProfile, {
    depth: 1.56,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.008,
    bevelSegments: 2
  });
  bladeGeo.translate(0, 0, -0.78);
  const wingBlade = new THREE.Mesh(bladeGeo, paintMat);
  wingBlade.name = 'spoilerBlade';
  wingBlade.rotation.y = Math.PI / 2;
  wingBlade.position.set(0, 0.866, -1.86 - tailExt);
  wingBlade.castShadow = true;
  wingBlade.receiveShadow = true;
  bodyGroup.add(wingBlade);

  // Recessed full-width crimson LED high-mount brake strip inside trailing underside edge (photo #1!)
  const highMountStop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.018, 0.026), brakeMat.clone());
  highMountStop.position.set(0, 0.860, -2.10 - tailExt);
  bodyGroup.add(highMountStop);

  // Dual oval chrome exhaust tips tucked in rear diffuser
  [-0.50, 0.50].forEach(ex => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.22, 14), ctx.metalChrome);
    pipe.rotation.x = Math.PI / 2;
    pipe.scale.set(1.38, 1.0, 0.86);
    pipe.position.set(ex, 0.205, -2.18 - tailExt);
    bodyGroup.add(pipe);
  });

  // Mid-engine C30A V6 sits behind the cockpit (z = -0.96), NOT in the front trunk!
  ctx.addVehicleSmokePool(bodyGroup, 0.80, -0.96);
  ctx.addVehiclePlates(bodyGroup, 'NSX-91NA', [0, 0.275, 2.325], [0, 0.35, -2.23 - tailExt]);

  // 8. Long, Full, Sculpted Front Bonnet (`hoodPivot`) with NSX-R Recessed Vent (photo #2!)
  ctx.buildEngineBayAndHood(bodyGroup, paintMat, trimDarkMat, {
    cowlZ: 0.90,
    cowlY: beltY,
    noseZ: 2.16,
    noseY: noseY,
    bayFloorY: 0.34,
    bayWidth: 1.22,
    hoodWidth: 1.40,
    fenderX: 0.77,
    fenderW: 0.22,
    curvedHood: true
  });
  // Replace generic front engine-bay props with an authentic mid-engine NSX front trunk ("frunk") & radiator bay!
  const frontRemove: THREE.Object3D[] = [];
  bodyGroup.traverse((obj) => {
    if (obj !== bodyGroup && (obj.name.startsWith('engine') || obj.name === 'frontCowl')) {
      if (obj.name !== 'engineHatchPivot' && !obj.name.startsWith('engineHatchStrut_')) {
        frontRemove.push(obj);
      }
    }
  });
  frontRemove.forEach((o) => {
    if (o.name === 'frontCowl') {
      o.position.y -= 0.08;
    } else if (o.parent) {
      o.parent.remove(o);
    }
  });

  // Molded matte-charcoal front cargo liner, radiator duct & compact brake/washer canisters
  const frunkFloor = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.04, 0.92), trimDarkMat);
  frunkFloor.position.set(0, 0.42, 1.50);
  bodyGroup.add(frunkFloor);
  const frunkSpareCover = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.30, 0.06, 18), glossBlackMat);
  frunkSpareCover.position.set(0, 0.46, 1.48);
  bodyGroup.add(frunkSpareCover);
  const radShroud = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.22), trimDarkMat);
  radShroud.position.set(0, 0.47, 1.92);
  radShroud.rotation.x = 0.25;
  bodyGroup.add(radShroud);
  const brakeBooster = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.10, 14), glossBlackMat);
  brakeBooster.rotation.x = Math.PI / 2;
  brakeBooster.position.set(0.38, 0.54, 1.12);
  bodyGroup.add(brakeBooster);
  const washerTank = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.16), new THREE.MeshStandardMaterial({ color: 0xE2E8F0, roughness: 0.45 }));
  washerTank.position.set(-0.40, 0.50, 1.24);
  bodyGroup.add(washerTank);
  const washerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.018, 10), new THREE.MeshStandardMaterial({ color: 0x2563EB, roughness: 0.4 }));
  washerCap.position.set(-0.40, 0.558, 1.24);
  bodyGroup.add(washerCap);
  const hoodPivotObj = bodyGroup.getObjectByName('hoodPivot');
  const oldHood = hoodPivotObj?.getObjectByName('hoodPanel') as THREE.Mesh | undefined;
  if (oldHood) {
    oldHood.geometry.dispose();
    oldHood.geometry = createSculptedHoodGeo({
      hoodLen: nsxHoodLen,
      dropY: nsxHoodDropY,
      hoodWidth: nsxHoodW,
      widthTaper: nsxHoodTaper,
      crownArch: nsxHoodCrown,
      noseWaterfall: nsxHoodWaterfall,
      shoulderDrop: nsxHoodShoulderDrop,
      powerDome: nsxHoodPowerDome,
      twinCrease: nsxHoodTwinCrease
    });
    oldHood.position.y = nsxHoodOffsetY;
  }
  // NSX-R style flush recessed front radiator exhaust duct with louvered slats (exact hood slope!)
  if (hoodPivotObj) {
    const ventZ = 1.56;
    const ventLen = 0.30;
    const ventW = 0.46;
    const ventY = evalNsxHoodY(0, ventZ) - beltY;
    const ventSlope = Math.atan2(
      evalNsxHoodY(0, ventZ - ventLen * 0.5) - evalNsxHoodY(0, ventZ + ventLen * 0.5),
      ventLen
    );
    const ventGrp = new THREE.Group();
    ventGrp.position.set(0, ventY + 0.002, ventZ - nsxHoodCowlZ);
    ventGrp.rotation.x = ventSlope;

    const ventFrame = new THREE.Mesh(new THREE.BoxGeometry(ventW + 0.032, 0.008, ventLen + 0.028), glossBlackMat);
    ventGrp.add(ventFrame);
    const ventCore = new THREE.Mesh(new THREE.BoxGeometry(ventW, 0.010, ventLen), grilleCoreMat);
    ventCore.position.y = 0.001;
    ventGrp.add(ventCore);
    // 5 sleek angled carbon/black aero exhaust louvers inside the duct
    for (let l = -2; l <= 2; l++) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(ventW - 0.018, 0.006, 0.026), glossBlackMat);
      louver.position.set(0, 0.006, l * 0.052);
      louver.rotation.x = -0.24;
      ventGrp.add(louver);
    }
    hoodPivotObj.add(ventGrp);
  }

  // 9. Highly Detailed Mid/Rear-Engine C30A 3.0L DOHC V6 VTEC Bay (exposed when glass hatch opens!)
  const engBlockDarkMat = new THREE.MeshStandardMaterial({ color: 0x1E293B, roughness: 0.58, metalness: 0.35 });
  const engAlumMat = new THREE.MeshStandardMaterial({ color: 0xCBD5E1, roughness: 0.30, metalness: 0.80 });
  const hoseMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.78 });

  // Recessed dark engine bay tub + raised perimeter weather-seal rails
  const engDeckFloor = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.05, 0.94), trimDarkMat);
  engDeckFloor.position.set(0, 0.56, -0.96);
  bodyGroup.add(engDeckFloor);

  ([-0.63, 0.63] as const).forEach((sx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.14, 0.92), glossBlackMat);
    rail.position.set(sx, 0.69, -0.96);
    bodyGroup.add(rail);
  });
  const frontBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.16, 0.06), glossBlackMat);
  frontBulkhead.position.set(0, 0.69, -0.50);
  bodyGroup.add(frontBulkhead);
  const rearBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.12, 0.06), glossBlackMat);
  rearBulkhead.position.set(0, 0.69, -1.40);
  bodyGroup.add(rearBulkhead);

  // Transverse V6 block & lower crankcase
  const v6Block = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.15, 0.54), engBlockDarkMat);
  v6Block.position.set(0, 0.64, -0.96);
  bodyGroup.add(v6Block);

  // Twin Iconic Formula Red DOHC VTEC Valve Covers (front & rear banks of the transverse V6!)
  ([-0.79, -1.13] as const).forEach((bz) => {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.15), valveCoverRedMat);
    bank.position.set(0, 0.725, bz);
    bank.castShadow = true;
    bodyGroup.add(bank);

    // Polished silver raised DOHC VTEC rib fins along each valve cover
    ([-0.032, 0, 0.032] as const).forEach((rz) => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.008, 0.010), engAlumMat);
      fin.position.set(0, 0.758, bz + rz);
      bodyGroup.add(fin);
    });

    // 3 individual ignition coil packs per bank (6 total V6 coils!)
    ([-0.17, 0, 0.17] as const).forEach((cx) => {
      const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 0.022, 8), glossBlackMat);
      coil.position.set(cx, 0.764, bz);
      bodyGroup.add(coil);
    });
  });

  // Aluminum oil filler cap on rear bank
  const oilCap = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.024, 12), engAlumMat);
  oilCap.position.set(0.22, 0.764, -0.79);
  bodyGroup.add(oilCap);

  // Cast-silver central 6-runner V6 Intake Plenum between the twin red banks
  const v6Plenum = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.068, 0.18), engAlumMat);
  v6Plenum.position.set(0, 0.742, -0.96);
  v6Plenum.castShadow = true;
  bodyGroup.add(v6Plenum);

  // 6 sculpted cast intake runner ribs across top of plenum
  ([-0.21, -0.126, -0.042, 0.042, 0.126, 0.21] as const).forEach((rx) => {
    const runner = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.195, 10), engAlumMat);
    runner.rotation.x = Math.PI / 2;
    runner.position.set(rx, 0.774, -0.96);
    bodyGroup.add(runner);
  });

  // Throttle body & ribbed black intake snorkel feeding from the right quarter side air scoop!
  const throttleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.09, 12), engAlumMat);
  throttleBody.rotation.z = Math.PI / 2;
  throttleBody.position.set(-0.31, 0.742, -0.96);
  bodyGroup.add(throttleBody);

  const intakeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.040, 0.24, 10), hoseMat);
  intakeTube.rotation.z = Math.PI / 2;
  intakeTube.position.set(-0.46, 0.73, -0.92);
  bodyGroup.add(intakeTube);

  const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.12, 0.26), glossBlackMat);
  airbox.position.set(-0.50, 0.68, -0.74);
  bodyGroup.add(airbox);

  // Brushed aluminum coolant expansion tank + radiator hoses on driver side
  const coolantTank = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.11, 14), engAlumMat);
  coolantTank.position.set(0.46, 0.69, -0.82);
  bodyGroup.add(coolantTank);
  const coolantCap = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.018, 10), glossBlackMat);
  coolantCap.position.set(0.46, 0.752, -0.82);
  bodyGroup.add(coolantCap);

  const coolantHoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.42, 0.71, -0.82),
    new THREE.Vector3(0.36, 0.73, -0.94),
    new THREE.Vector3(0.28, 0.72, -1.04)
  ]);
  bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(coolantHoseCurve, 10, 0.012, 6, false), hoseMat));

  // Fuse/relay box & red alternator bracket detail
  const relayBox = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.22), glossBlackMat);
  relayBox.position.set(0.48, 0.67, -1.14);
  bodyGroup.add(relayBox);
  const redCap = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.024, 0.04), valveCoverRedMat);
  redCap.position.set(0.48, 0.725, -1.10);
  bodyGroup.add(redCap);

  // Signature twin-tube polished rear suspension strut tower brace
  const strutBrace = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.028, 0.044), ctx.metalChrome);
  strutBrace.position.set(0, 0.735, -1.28);
  bodyGroup.add(strutBrace);
  ([-0.55, 0.55] as const).forEach((tx) => {
    const towerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.036, 12), engAlumMat);
    towerCap.position.set(tx, 0.725, -1.28);
    bodyGroup.add(towerCap);
  });

  const trunkPivot = new THREE.Group();
  trunkPivot.name = 'trunkPivot';
  trunkPivot.position.set(0, beltY + 0.005, -1.36);

  const rearDeckLid = new THREE.Mesh(
    createSculptedRoofGeo({
      width: 1.42,
      length: 0.74 + tailExt,
      thickness: 0.048,
      crown: 0.020,
      frontTaper: 0.02,
      rearTaper: 0.06,
      sideDrop: 0.015,
      endDrop: 0.018
    }),
    paintMat
  );
  rearDeckLid.position.set(0, -0.020, -0.35 - tailExt * 0.5);
  rearDeckLid.rotation.x = 0.072;
  rearDeckLid.castShadow = true;
  rearDeckLid.receiveShadow = true;
  trunkPivot.add(rearDeckLid);

  // Subtle dark intake louvers along rear deck leading edge
  const deckVent = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.022, 0.20), grilleCoreMat);
  deckVent.position.set(0, 0.008, -0.22);
  deckVent.rotation.x = 0.072;
  trunkPivot.add(deckVent);

  bodyGroup.add(trunkPivot);

  ctx.addVehicleUnderShadow(root, 2.04, 4.52 + tailExt);

  // Classic 5-spoke deep-dish motorsport alloys with gold brake calipers (photo #1!)
  ctx.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
    trackHalfWidth: 0.91,
    halfWheelBase: halfWB,
    tireRadius: wheelR,
    tireWidth: 0.26,
    spokeCount: 5,
    coilColor: 0xEAB308,
    rimMat
  });

  // Tuck front/rear strut tops cleanly under the low curved NSX fenders
  bodyGroup.children.forEach((child) => {
    const m = child as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    if (m.geometry.type === 'CylinderGeometry' && m.material === ctx.metalChrome) {
      const params = (m.geometry as THREE.CylinderGeometry).parameters;
      if (Math.abs(params.height - 0.36) < 0.01) {
        m.position.y -= 0.14;
        m.scale.y = 0.60;
      }
    } else if (m.geometry.type === 'CylinderGeometry' && m.position.y > 0.52 && Math.abs(m.position.z) > 1.0 && Math.abs(m.position.x) > 0.6) {
      const params = (m.geometry as THREE.CylinderGeometry).parameters;
      if (Math.abs(params.height - 0.22) < 0.01) {
        m.position.y -= 0.11;
        m.scale.y = 0.64;
      }
    }
  });

  return root;
}

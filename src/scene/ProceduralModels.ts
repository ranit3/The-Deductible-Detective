import * as THREE from 'three';
import { Textures } from './Textures';

/**
 * LAYER 2: PROCEDURAL MODELING LIBRARY
 * Generates organic parametric geometry for:
 *  - Trees: root-flared curved trunks, recursive forked limbs, displaced AO-shaded oak canopies,
 *           and multi-tier drooping scalloped pine bough whorls (zero basic cones/balls)
 *  - NPCs: sculpted anatomical heads, swept hair shells, lofted torsos, muscular tapered limbs,
 *          and contoured shoe silhouettes
 *  - Cars: true helical TubeGeometry coil springs, dished tapered alloy spokes, chamfered
 *          brake calipers, and articulated aero windshield wipers
 *
 * Pure Three.js math only (100% headless Node/tsx safe — zero DOM calls).
 */

function pHash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Builds a swept, smoothly tapering tubular branch/trunk loft with optional buttress root flare.
 */
function buildTaperedBranchGeo(
  points: THREE.Vector3[],
  startRadius: number,
  endRadius: number,
  radialSegs: number = 8,
  rootFlare: boolean = false
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  const rings = Math.max(4, points.length * 3);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const upRef = new THREE.Vector3(0, 0, 1);

  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const pt = curve.getPoint(t);
    curve.getTangent(t, tangent).normalize();

    if (Math.abs(tangent.dot(upRef)) > 0.92) {
      normal.set(1, 0, 0);
    } else {
      normal.copy(upRef);
    }
    binormal.crossVectors(tangent, normal).normalize();
    normal.crossVectors(binormal, tangent).normalize();

    const flare = rootFlare && t < 0.22 ? 1.0 + Math.pow(1.0 - t / 0.22, 2.0) * 0.65 : 1.0;
    const rad = (startRadius + (endRadius - startRadius) * t) * flare;

    for (let s = 0; s <= radialSegs; s++) {
      const a = (s / radialSegs) * Math.PI * 2;
      const lobe = rootFlare && t < 0.26 ? 1.0 + Math.sin(a * 4.0) * 0.14 * (1.0 - t / 0.26) : 1.0;
      const ca = Math.cos(a) * rad * lobe;
      const sa = Math.sin(a) * rad * lobe;
      positions.push(
        pt.x + normal.x * ca + binormal.x * sa,
        pt.y + normal.y * ca + binormal.y * sa,
        pt.z + normal.z * ca + binormal.z * sa
      );
      uvs.push(s / radialSegs, t * 2.5);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * (radialSegs + 1) + s;
      const b = a + 1;
      const c = a + (radialSegs + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Displaced organic foliage canopy lobe with vertical/radial ambient-occlusion vertex coloring.
 */
function createDisplacedCanopyLobe(
  radius: number,
  seed: number,
  colorDark: THREE.Color,
  colorMid: THREE.Color,
  colorLight: THREE.Color
): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(radius, 1);
  const geo = base.index ? base.toNonIndexed() : base;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);

    const n =
      Math.sin(vx * 3.1 + seed * 2.3) *
      Math.cos(vz * 2.9 - seed * 1.7) * 0.16 +
      Math.sin(vy * 4.2 + seed * 4.1) * 0.10;
    const scale = 1.0 + n;
    vx *= scale * 1.08;
    vy *= scale * 0.80; // Slight natural broadleaf crown flattening
    vz *= scale * 1.08;
    pos.setXYZ(i, vx, vy, vz);

    const hT = Math.max(0, Math.min(1, (vy / (radius * 0.82)) * 0.5 + 0.5));
    const rT = Math.max(0, Math.min(1, Math.hypot(vx, vz) / (radius * 1.15)));
    tmp.copy(colorDark).lerp(colorMid, Math.min(1, hT * 0.85 + rT * 0.35));
    tmp.lerp(colorLight, Math.max(0, hT - 0.42) * 1.35);
    const jitter = 0.90 + pHash(i + seed * 11, seed * 3) * 0.18;
    colors[i * 3] = tmp.r * jitter;
    colors[i * 3 + 1] = tmp.g * jitter;
    colors[i * 3 + 2] = tmp.b * jitter;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Procedural Oak Tree: curved root-flared trunk + recursive forked limbs + displaced AO leaf lobes.
 */
export function createProceduralOak(barkMat: THREE.Material, seed: number = 1): THREE.Group {
  const root = new THREE.Group();
  root.name = 'ProceduralOakTree';

  // 1. Curved root-flared main trunk
  const trunkPts = [
    new THREE.Vector3(0, -0.05, 0),
    new THREE.Vector3(Math.sin(seed) * 0.08, 0.72, Math.cos(seed * 1.4) * 0.06),
    new THREE.Vector3(-Math.sin(seed * 0.7) * 0.10, 1.55, Math.sin(seed * 1.1) * 0.09),
    new THREE.Vector3(Math.cos(seed * 1.3) * 0.06, 2.28, -Math.cos(seed * 0.9) * 0.05)
  ];
  const trunkGeo = buildTaperedBranchGeo(trunkPts, 0.31, 0.16, 9, true);
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  root.add(trunk);

  const forkOrigin = trunkPts[trunkPts.length - 1];
  const folTex = Textures.createFoliageTexture(2, 2);
  const foliageMat = Textures.buildPBRMaterial(
    { vertexColors: true, roughness: 0.84, metalness: 0.02 },
    folTex,
    { normalStrength: 1.9, minRough: 0.70, maxRough: 0.94 }
  );
  const cDark = new THREE.Color(0x1f4722);
  const cMid = new THREE.Color(0x3a702e);
  const cLight = new THREE.Color(0x679e3c);

  // 2. Primary ascending limbs + secondary forked twigs + canopy clusters at tips
  const limbs = 4;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + pHash(i, seed) * 0.55;
    const reach = 1.05 + pHash(seed, i + 2) * 0.45;
    const lift = 0.95 + pHash(i + 5, seed) * 0.42;

    const midPt = new THREE.Vector3(
      forkOrigin.x + Math.cos(a) * reach * 0.55,
      forkOrigin.y + lift * 0.52,
      forkOrigin.z + Math.sin(a) * reach * 0.55
    );
    const tipPt = new THREE.Vector3(
      forkOrigin.x + Math.cos(a) * reach,
      forkOrigin.y + lift,
      forkOrigin.z + Math.sin(a) * reach
    );

    const limbMesh = new THREE.Mesh(
      buildTaperedBranchGeo([forkOrigin.clone().add(new THREE.Vector3(0, -0.18, 0)), midPt, tipPt], 0.125, 0.055, 6),
      barkMat
    );
    limbMesh.castShadow = true;
    root.add(limbMesh);

    // Secondary forked sub-branch
    const subA = a + (i % 2 === 0 ? 0.55 : -0.55);
    const subTip = new THREE.Vector3(
      midPt.x + Math.cos(subA) * 0.72,
      midPt.y + 0.62,
      midPt.z + Math.sin(subA) * 0.72
    );
    const twigMesh = new THREE.Mesh(
      buildTaperedBranchGeo([midPt, subTip], 0.068, 0.032, 5),
      barkMat
    );
    twigMesh.castShadow = true;
    root.add(twigMesh);

    // Displaced foliage clusters anchored right on limb tips
    const lobeGeo = createDisplacedCanopyLobe(0.86 + pHash(i, seed + 7) * 0.28, seed * 10 + i, cDark, cMid, cLight);
    const lobe = new THREE.Mesh(lobeGeo, foliageMat);
    lobe.position.copy(tipPt).add(new THREE.Vector3(0, 0.25, 0));
    lobe.rotation.y = a;
    lobe.castShadow = true;
    lobe.receiveShadow = true;
    root.add(lobe);

    const subLobeGeo = createDisplacedCanopyLobe(0.68, seed * 17 + i * 3, cDark, cMid, cLight);
    const subLobe = new THREE.Mesh(subLobeGeo, foliageMat);
    subLobe.position.copy(subTip).add(new THREE.Vector3(0, 0.20, 0));
    subLobe.castShadow = true;
    subLobe.receiveShadow = true;
    root.add(subLobe);
  }

  // Lush central crowning canopy dome tying all limbs together
  const crownGeo = createDisplacedCanopyLobe(1.18, seed * 23, cDark, cMid, cLight);
  const crown = new THREE.Mesh(crownGeo, foliageMat);
  crown.position.set(forkOrigin.x, forkOrigin.y + 1.48, forkOrigin.z);
  crown.castShadow = true;
  crown.receiveShadow = true;
  root.add(crown);

  return root;
}

/**
 * Procedural Pine Tree: curved root-flared trunk + multi-tier drooping V-creased scalloped boughs (zero cones).
 */
export function createProceduralPine(barkMat: THREE.Material, seed: number = 1): THREE.Group {
  const root = new THREE.Group();
  root.name = 'ProceduralPineTree';

  const height = 5.6 + pHash(seed, 3.1) * 0.7;
  const trunkPts = [
    new THREE.Vector3(0, -0.05, 0),
    new THREE.Vector3(Math.sin(seed * 1.2) * 0.06, height * 0.3, Math.cos(seed) * 0.05),
    new THREE.Vector3(-Math.sin(seed * 0.9) * 0.07, height * 0.62, Math.sin(seed * 1.5) * 0.06),
    new THREE.Vector3(0, height * 0.92, 0)
  ];
  const trunk = new THREE.Mesh(buildTaperedBranchGeo(trunkPts, 0.24, 0.04, 8, true), barkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  root.add(trunk);

  const folPos: number[] = [];
  const folCol: number[] = [];
  const folIdx: number[] = [];
  const cInner = new THREE.Color(0x112d1a);
  const cMid = new THREE.Color(0x1e4d29);
  const cTip = new THREE.Color(0x377237);
  const tmp = new THREE.Color();

  const tiers = 7;
  let vCursor = 0;

  for (let tier = 0; tier < tiers; tier++) {
    const t = tier / (tiers - 1);
    const tierY = height * (0.24 + t * 0.66);
    const bendX = Math.sin(t * 2.1 + seed) * 0.06;
    const bendZ = Math.cos(t * 1.8 + seed) * 0.05;
    const tierRadius = 1.95 - t * 1.48;
    const boughs = Math.max(5, Math.round(9 - t * 3.5));

    for (let b = 0; b < boughs; b++) {
      const a = (b / boughs) * Math.PI * 2 + tier * 0.62 + seed * 0.8;
      const bLen = tierRadius * (0.85 + pHash(tier * 13 + b, seed + 2) * 0.32);
      const bWidth = bLen * 0.44;
      const droop = (0.34 - t * 0.16) * bLen;

      const dirX = Math.cos(a);
      const dirZ = Math.sin(a);
      const sideX = -dirZ;
      const sideZ = dirX;
      const rowStart = vCursor;
      const segs = 3;

      for (let sl = 0; sl <= segs; sl++) {
        const lt = sl / segs;
        const dist = lt * bLen;
        const archY = -droop * Math.sin(lt * Math.PI * 0.72) + Math.pow(lt, 3) * 0.12 * bLen;
        const w = bWidth * Math.sin(Math.max(0.08, lt) * Math.PI * 0.85) * (1.0 - lt * 0.35);

        const cx = bendX + dirX * dist;
        const cy = tierY + archY;
        const cz = bendZ + dirZ * dist;
        const jitter = (pHash(tier * 31 + b, sl * 7 + seed) - 0.5) * 0.09;

        folPos.push(cx - sideX * w, cy - w * 0.22 + jitter, cz - sideZ * w);
        folPos.push(cx, cy + 0.075, cz);
        folPos.push(cx + sideX * w, cy - w * 0.22 - jitter, cz + sideZ * w);

        tmp.copy(cInner).lerp(cMid, Math.min(1, lt * 1.4)).lerp(cTip, Math.max(0, lt - 0.35) * 1.3);
        const tint = 0.86 + pHash(b, tier + seed) * 0.24;
        for (let k = 0; k < 3; k++) {
          const shade = k === 1 ? 1.06 : 0.90;
          folCol.push(tmp.r * shade * tint, tmp.g * shade * tint, tmp.b * shade * tint);
        }
        vCursor += 3;
      }

      for (let sl = 0; sl < segs; sl++) {
        const r0 = rowStart + sl * 3;
        const r1 = r0 + 3;
        folIdx.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
        folIdx.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
      }
    }
  }

  // Natural spire leader cluster at summit
  const topY = height * 0.92;
  const crownBase = vCursor;
  folPos.push(0, topY + 0.62, 0);
  folCol.push(cTip.r, cTip.g, cTip.b);
  vCursor++;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    folPos.push(Math.cos(a) * 0.32, topY - 0.16, Math.sin(a) * 0.32);
    folCol.push(cMid.r, cMid.g, cMid.b);
    vCursor++;
  }
  for (let k = 0; k < 5; k++) {
    folIdx.push(crownBase, crownBase + 1 + k, crownBase + 1 + ((k + 1) % 5));
  }

  const folGeo = new THREE.BufferGeometry();
  folGeo.setAttribute('position', new THREE.Float32BufferAttribute(folPos, 3));
  folGeo.setAttribute('color', new THREE.Float32BufferAttribute(folCol, 3));
  folGeo.setIndex(folIdx);
  folGeo.computeVertexNormals();

  const pineFolTex = Textures.createFoliageTexture(2, 2);
  const folMesh = new THREE.Mesh(
    folGeo,
    Textures.buildPBRMaterial(
      { vertexColors: true, roughness: 0.82, side: THREE.DoubleSide },
      pineFolTex,
      { normalStrength: 1.8, minRough: 0.70, maxRough: 0.94 }
    )
  );
  folMesh.castShadow = true;
  folMesh.receiveShadow = true;
  root.add(folMesh);

  return root;
}

// ============================================================================
// PROCEDURAL AUTOMOTIVE HARDWARE (shared across all cars in ModelLoader)
// ============================================================================

/**
 * True 3D helical suspension coil spring along a CatmullRomCurve3 helix.
 */
export function createHelicalCoilSpringGeo(
  coilRadius: number = 0.056,
  height: number = 0.22,
  turns: number = 5.0,
  wireRadius: number = 0.011
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const segs = Math.round(turns * 8);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * coilRadius, (t - 0.5) * height, Math.sin(a) * coilRadius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, segs, wireRadius, 5, false);
}

/**
 * Sculpted, tapered, beveled alloy wheel spoke geometry (replaces flat BoxGeometry spokes).
 */
export function createSculptedAlloySpokeGeo(
  spokeLength: number,
  rootWidth: number,
  tipWidth: number
): THREE.BufferGeometry {
  const halfL = spokeLength * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-rootWidth * 0.5, -halfL);
  shape.lineTo(rootWidth * 0.5, -halfL);
  shape.lineTo(tipWidth * 0.5, halfL);
  shape.lineTo(-tipWidth * 0.5, halfL);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 1
  });
  // Center on X thickness, rotate so spoke extends radially along Y & width along Z (matching original spoke orientation)
  geo.translate(0, 0, -0.011);
  geo.rotateY(Math.PI / 2);
  return geo;
}

/**
 * Curved multi-piston brake caliper housing hugging the outer rotor circumference.
 */
export function createSculptedCaliperGeo(tireRadius: number): THREE.BufferGeometry {
  const innerR = tireRadius * 0.42;
  const outerR = tireRadius * 0.58;
  const halfAng = 0.34;
  const shape = new THREE.Shape();
  const segs = 6;
  shape.moveTo(Math.cos(-halfAng) * innerR, Math.sin(-halfAng) * innerR);
  for (let i = 0; i <= segs; i++) {
    const a = -halfAng + (halfAng * 2 * i) / segs;
    shape.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
  }
  for (let i = segs; i >= 0; i--) {
    const a = -halfAng + (halfAng * 2 * i) / segs;
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.064,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.008,
    bevelSegments: 1
  });
  geo.translate(0, 0, -0.032);
  geo.rotateY(Math.PI / 2);
  return geo;
}

/**
 * Articulated aero windshield wiper assembly (pivot base, angled arm, arched blade spine).
 */
export function createAeroWiperBladeGroup(span: number, mat: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.022, 6), mat);
  grp.add(pivot);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(span * 0.24, 0.012, 0.016), mat);
  arm.position.set(span * 0.11, 0.012, -0.004);
  arm.rotation.z = 0.09;
  grp.add(arm);

  const bladePts = [
    new THREE.Vector3(span * 0.02, 0.018, -0.008),
    new THREE.Vector3(span * 0.21, 0.026, -0.004),
    new THREE.Vector3(span * 0.40, 0.016, -0.010)
  ];
  const bladeGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bladePts), 6, 0.009, 4, false);
  const blade = new THREE.Mesh(bladeGeo, mat);
  grp.add(blade);
  return grp;
}

// ============================================================================
// PROCEDURAL ANATOMICAL NPC GEOMETRY (shared across all walking city NPCs)
// ============================================================================

/**
 * Anatomical sculpted low-poly human head: tapered jawline, chin, subtle cheekbones, brow & occipital skull.
 */
export function createSculptedHeadGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.105, 16, 14);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / 0.105; // -1 chin -> +1 crown
    const nz = z / 0.105;

    // Slight natural skull elongation
    x *= 0.90;
    y *= 1.09;
    z *= 0.96;

    // Taper lower jaw & project chin softly forward
    if (ny < 0.0) {
      const jawT = Math.min(1, -ny);
      x *= 1.0 - jawT * 0.26;
      if (nz > 0.1) z += jawT * 0.012 * (1.0 - jawT * 0.35);
      else z *= 1.0 - jawT * 0.22;
    }

    // Subtle brow ridge & cheekbone definition
    if (ny > 0.15 && ny < 0.45 && nz > 0.4) {
      z += 0.006 * (1.0 - Math.abs(ny - 0.30) * 6.0);
    }
    if (ny > -0.25 && ny < 0.10 && nz > 0.2) {
      x *= 1.05;
    }

    // Slight occipital fullness at back of head
    if (ny > 0.0 && nz < -0.3) {
      z -= 0.008 * Math.sin(Math.min(1, ny) * Math.PI);
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Swept procedural hair shell with layered volume and tapered nape (zero boxy back-hair slab).
 */
export function createSculptedHairGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.111, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const angle = Math.atan2(z, x);
    // Keep front hairline swept high above forehead, drape lower gracefully down the back nape
    const isBack = z < 0.02;
    if (isBack && y < 0.02) {
      y -= (0.02 - z) * 0.42;
      x *= 0.92;
    }
    // Organic swept hair tuft ridge modulation
    const ridge = Math.sin(angle * 7.0 + y * 14.0) * 0.0045;
    x *= 0.94 + ridge;
    y *= 1.03;
    z *= 0.98 + ridge;

    // Slight side sweep volume at crown
    if (y > 0.06 && z > 0) {
      y += 0.010 * Math.cos(x * 18.0);
      z += 0.006;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Multi-station elliptical lofted human torso with anatomical shoulders, chest, tapered waist & lumbar curve.
 */
export function createTailoredTorsoGeo(): THREE.BufferGeometry {
  const stations: Array<{ y: number; rx: number; rz: number; zShift: number }> = [
    { y: -0.18, rx: 0.148, rz: 0.096, zShift: -0.004 }, // Lower hem / hip flare
    { y: -0.06, rx: 0.136, rz: 0.088, zShift: 0.000 },  // Waist taper
    { y: 0.05,  rx: 0.145, rz: 0.095, zShift: 0.008 },  // Ribcage / abdomen
    { y: 0.19,  rx: 0.168, rz: 0.106, zShift: 0.012 },  // Pectoral / upper chest
    { y: 0.30,  rx: 0.180, rz: 0.094, zShift: -0.002 }, // Broad shoulder line
    { y: 0.355, rx: 0.088, rz: 0.064, zShift: -0.004 }  // Neckline collar ring
  ];
  const segs = 16;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < stations.length; r++) {
    const st = stations[r];
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Slight squared tailoring at upper shoulders & flat back crease
      const backFlat = sa < 0 ? 0.88 : 1.04;
      positions.push(ca * st.rx, st.y, sa * st.rz * backFlat + st.zShift);
    }
  }

  for (let r = 0; r < stations.length - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * (segs + 1) + s;
      const b = a + 1;
      const c = a + (segs + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Cap bottom & top neatly
  const botCenter = positions.length / 3;
  positions.push(0, stations[0].y, stations[0].zShift);
  for (let s = 0; s < segs; s++) {
    indices.push(botCenter, s, s + 1);
  }
  const topStart = (stations.length - 1) * (segs + 1);
  const topCenter = positions.length / 3;
  positions.push(0, stations[stations.length - 1].y, stations[stations.length - 1].zShift);
  for (let s = 0; s < segs; s++) {
    indices.push(topCenter, topStart + s + 1, topStart + s);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tapered muscular anatomical limb loft (for arms: deltoid->bicep->wrist; legs: quad->knee->ankle).
 */
export function createSculptedLimbGeo(
  topR: number,
  midR: number,
  botR: number,
  length: number
): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, -length * 0.52),
    new THREE.Vector2(botR * 0.92, -length * 0.48),
    new THREE.Vector2(botR, -length * 0.38),
    new THREE.Vector2(midR * 1.04, -length * 0.06),
    new THREE.Vector2(midR, length * 0.16),
    new THREE.Vector2(topR, length * 0.42),
    new THREE.Vector2(topR * 0.88, length * 0.50),
    new THREE.Vector2(0.0, length * 0.52)
  ];
  return new THREE.LatheGeometry(profile, 10);
}

/**
 * Contoured low-poly sneaker/oxford shoe geometry (flat sole, rounded toe box, raised heel counter).
 */
export function createContouredShoeGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Side profile along Z (mapped via rotateY)
  shape.moveTo(-0.075, -0.028); // Heel sole back
  shape.lineTo(0.115, -0.028);  // Toe sole front
  shape.quadraticCurveTo(0.128, -0.012, 0.110, 0.010); // Rounded toe box
  shape.quadraticCurveTo(0.055, 0.022, 0.018, 0.042);  // Instep slope
  shape.lineTo(-0.055, 0.042);  // Ankle collar
  shape.quadraticCurveTo(-0.082, 0.026, -0.075, -0.028); // Heel counter
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.072,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.008,
    bevelSegments: 1
  });
  geo.translate(0, 0, -0.036);
  // Map shape X (back->front) to +Z world forward
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/**
 * Ergonomic rounded briefcase or courier backpack with beveled corners & arched handle.
 */
export function createBeveledPackGeo(w: number, h: number, d: number, r: number = 0.024): THREE.BufferGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 1
  });
  geo.translate(0, 0, -d * 0.5);
  return geo;
}

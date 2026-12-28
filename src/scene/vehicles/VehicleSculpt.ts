import * as THREE from 'three';

/**
 * Shared parametric automotive sculpting & finishing geometry library.
 * Used across all car models so bodies read as smooth, continuous clearcoat sheetmetal
 * with flush doors, exact gap-free pillars, rounded roofs, and wrap-around bumpers.
 */

export interface SculptedRoofOptions {
  width: number;
  length: number;
  thickness?: number;
  crown?: number;
  frontTaper?: number;
  rearTaper?: number;
  sideDrop?: number;
  endDrop?: number;
  nx?: number;
  nz?: number;
}

/**
 * Smooth convex-crowned automotive roof shell with tapered nose/tail and rounded eaves.
 */
/**
 * Assigns seamless box-projected UVs from vertex positions & normals so custom sculpted
 * automotive panels cleanly sample procedural normal, roughness, and flake textures.
 */
export function applyBoxProjectedUVs(geo: THREE.BufferGeometry, uvScale: number = 0.85): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (!pos || !norm) return geo;

  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));

    if (ay >= ax && ay >= az) {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = z * uvScale;
    } else if (ax >= az) {
      uvs[i * 2] = z * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    } else {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

export function createSculptedRoofGeo(opts: SculptedRoofOptions): THREE.BufferGeometry {
  const {
    width,
    length,
    thickness = 0.055,
    crown = 0.042,
    frontTaper = 0.06,
    rearTaper = 0.045,
    sideDrop = 0.028,
    endDrop = 0.024,
    nx = 10,
    nz = 8
  } = opts;
  const cols = nx + 1;
  const rows = nz + 1;
  const gridCount = cols * rows;
  const hw = width * 0.5;
  const hl = length * 0.5;

  const positions: number[] = [];
  const indices: number[] = [];

  const evalPt = (i: number, j: number, isBot: boolean): [number, number, number] => {
    const u = (i / nx) * 2 - 1;
    const v = (j / nz) * 2 - 1; // -1 rear -> +1 front
    const taper = v > 0
      ? 1 - frontTaper * Math.pow(v, 1.65)
      : 1 - rearTaper * Math.pow(-v, 1.85);
    const x = u * hw * taper;
    const z = v * hl * (1 - 0.032 * u * u);
    const c = crown * (1 - u * u * 0.80) * (1 - v * v * 0.48);
    const sd = -sideDrop * Math.pow(Math.abs(u), 2.5);
    const ed = -endDrop * Math.pow(Math.abs(v), 2.8);
    const y = (isBot ? -thickness : 0) + c + sd + ed;
    return [x, y, z];
  };

  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) positions.push(...evalPt(i, j, false));
  }
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) positions.push(...evalPt(i, j, true));
  }

  const topIdx = (i: number, j: number) => j * cols + i;
  const botIdx = (i: number, j: number) => gridCount + j * cols + i;

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = topIdx(i, j), b = topIdx(i + 1, j), c = topIdx(i + 1, j + 1), d = topIdx(i, j + 1);
      indices.push(a, d, b, b, d, c);
      const ba = botIdx(i, j), bb = botIdx(i + 1, j), bc = botIdx(i + 1, j + 1), bd = botIdx(i, j + 1);
      indices.push(ba, bb, bd, bb, bc, bd);
    }
  }
  for (let i = 0; i < nx; i++) {
    indices.push(topIdx(i, nz), botIdx(i, nz), topIdx(i + 1, nz), topIdx(i + 1, nz), botIdx(i, nz), botIdx(i + 1, nz));
    indices.push(topIdx(i, 0), topIdx(i + 1, 0), botIdx(i, 0), topIdx(i + 1, 0), botIdx(i + 1, 0), botIdx(i, 0));
  }
  for (let j = 0; j < nz; j++) {
    indices.push(topIdx(0, j), botIdx(0, j), topIdx(0, j + 1), topIdx(0, j + 1), botIdx(0, j), botIdx(0, j + 1));
    indices.push(topIdx(nx, j), topIdx(nx, j + 1), botIdx(nx, j), topIdx(nx, j + 1), botIdx(nx, j + 1), botIdx(nx, j));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return applyBoxProjectedUVs(geo, 0.85);
}

/**
 * Computes an exact rounded automotive pillar connecting beltline point `p0` to roof point `p1`
 * with zero gaps or mis-angled corners.
 */
export function createPillarBetween(
  p0: [number, number, number],
  p1: [number, number, number],
  widthX: number,
  depthZ: number,
  mat: THREE.Material,
  name: string
): THREE.Mesh {
  const v0 = new THREE.Vector3(...p0);
  const v1 = new THREE.Vector3(...p1);
  const mid = v0.clone().add(v1).multiplyScalar(0.5);
  const dir = v1.clone().sub(v0);
  const len = dir.length();

  // Slightly rounded capsule-like rectangular profile via ExtrudeGeometry with bevel
  const hw = widthX * 0.5;
  const hd = depthZ * 0.5;
  const r = Math.min(hw, hd) * 0.45;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: len,
    bevelEnabled: false,
    curveSegments: 3
  });
  geo.translate(0, 0, -len * 0.5);
  // Rotate so extrusion axis (+Z) maps to +Y before quaternion alignment
  geo.rotateX(-Math.PI / 2);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.position.copy(mid);
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize()
  );
  mesh.quaternion.copy(quat);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Curved bowed windshield or rear hatch window pane spanning exact coordinates.
 */
export function createCurvedGlassPaneGeo(
  zBot: number,
  yBot: number,
  zTop: number,
  yTop: number,
  halfWBot: number,
  halfWTop: number,
  bow: number = 0.048,
  nx: number = 14,
  ny: number = 6
): THREE.BufferGeometry {
  const cols = nx + 1;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    const y = yBot + (yTop - yBot) * v;
    const zBase = zBot + (zTop - zBot) * v;
    const hw = halfWBot + (halfWTop - halfWBot) * v;
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1;
      const x = u * hw;
      positions.push(x, y, zBase + bow * (1 - u * u));
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * cols + i;
      const b = j * cols + (i + 1);
      const c = (j + 1) * cols + (i + 1);
      const d = (j + 1) * cols + i;
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Default smooth tumblehome cross-section bulge for automotive body sides.
 * v=0 is rocker bottom, v=1 is beltline window sill.
 * Gives tucked-in lower sills, full barrel mid-body, subtle crisp shoulder line, and beltline tuck.
 */
export function defaultBodyBarrel(v: number, bulge: number = 0.056): number {
  const mainBarrel = bulge * Math.sin(v * Math.PI);
  const lowerTuck = -bulge * 0.48 * Math.pow(1 - v, 2.2);
  const shoulder = bulge * 0.24 * Math.exp(-Math.pow((v - 0.80) / 0.12, 2));
  const beltTuck = -bulge * 0.26 * Math.pow(v, 3.0);
  return mainBarrel + lowerTuck + shoulder + beltTuck;
}

export interface FlankSkinOptions {
  zStart: number;
  zEnd: number;
  yBottom: number;
  yTopFn: (z: number) => number;
  xProfileFn: (z: number, v: number) => number;
  archCenterZ: number;
  archCenterY: number;
  archRadius: number;
  archFlare?: number;
  sideSign: 1 | -1;
  nz?: number;
  ny?: number;
}

/**
 * Sculpted convex tumblehome front fender or rear quarter flank skin with exact circular wheel-arch cutout.
 */
export function createFlankSkinGeo(opts: FlankSkinOptions): THREE.BufferGeometry {
  const {
    zStart,
    zEnd,
    yBottom,
    yTopFn,
    xProfileFn,
    archCenterZ,
    archCenterY,
    archRadius,
    archFlare = 0.032,
    sideSign,
    nz = 16,
    ny = 7
  } = opts;
  const cols = nz + 1;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    for (let i = 0; i <= nz; i++) {
      const u = i / nz;
      const z = zStart + (zEnd - zStart) * u;
      const yTop = yTopFn(z);
      let y = yBottom + (yTop - yBottom) * v;

      const dz = z - archCenterZ;
      let flare = 0;
      if (Math.abs(dz) < archRadius) {
        const archY = archCenterY + Math.sqrt(Math.max(0, archRadius * archRadius - dz * dz));
        if (y < archY) y = archY;
        const prox = 1 - Math.abs(dz) / archRadius;
        flare = archFlare * prox * Math.sin(Math.pow(v, 0.7) * Math.PI);
      }

      const x = sideSign * (xProfileFn(z, v) + flare);
      positions.push(x, y, z);
    }
  }

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nz; i++) {
      const a = j * cols + i;
      const b = j * cols + (i + 1);
      const c = (j + 1) * cols + (i + 1);
      const d = (j + 1) * cols + i;
      if (sideSign > 0) {
        indices.push(a, d, b, b, d, c);
      } else {
        indices.push(a, b, d, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return applyBoxProjectedUVs(geo, 0.85);
}

/**
 * Curved outer door skin using the exact same barrel cross-section as `createFlankSkinGeo`
 * so closed doors are 100% flush with fenders & quarter panels.
 */
export function createMatchedDoorSkinGeo(
  doorLen: number,
  doorH: number,
  bulge: number,
  sideSign: 1 | -1,
  nz: number = 8,
  ny: number = 6
): THREE.BufferGeometry {
  const cols = nz + 1;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    const y = 0.008 + (doorH - 0.012) * v;
    const xOff = defaultBodyBarrel(v, bulge);
    for (let i = 0; i <= nz; i++) {
      const u = i / nz;
      const z = -u * doorLen;
      positions.push(sideSign * xOff, y, z);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nz; i++) {
      const a = j * cols + i;
      const b = j * cols + (i + 1);
      const c = (j + 1) * cols + (i + 1);
      const d = (j + 1) * cols + i;
      if (sideSign > 0) {
        indices.push(a, b, d, b, c, d);
      } else {
        indices.push(a, d, b, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return applyBoxProjectedUVs(geo, 0.85);
}

export interface SculptedHoodOptions {
  hoodLen: number;
  dropY: number;
  hoodWidth: number;
  widthTaper?: number;
  crownArch?: number;
  noseWaterfall?: number;
  shoulderDrop?: number;
  powerDome?: number;
  twinCrease?: number;
  cornerPullback?: number;
  thickness?: number;
}

/**
 * Closed smooth-normal sculpted bonnet with convex camber, twin creases, and rounded waterfall nose.
 */
export function createSculptedHoodGeo(opts: SculptedHoodOptions): THREE.BufferGeometry {
  const {
    hoodLen,
    dropY,
    hoodWidth,
    widthTaper = 0.09,
    crownArch = 0.032,
    noseWaterfall = 0.062,
    shoulderDrop = 0.048,
    powerDome = 0.024,
    twinCrease = 0.010,
    cornerPullback = 0.065,
    thickness = 0.038
  } = opts;
  const nx = 12;
  const nz = 10;
  const halfW = hoodWidth * 0.5;
  const cols = nx + 1;
  const rows = nz + 1;
  const gridCount = cols * rows;

  const positions: number[] = [];
  const indices: number[] = [];

  const evalPt = (i: number, j: number, isBot: boolean): [number, number, number] => {
    const u = (i / nx) * 2 - 1;
    const v = j / nz;
    const x = u * halfW * (1 - widthTaper * Math.pow(v, 1.8));
    const z = v * hoodLen - cornerPullback * u * u * Math.pow(v, 1.35);
    const linearY = -dropY * Math.pow(v, 1.05);
    const arch = crownArch * Math.sin(v * Math.PI);
    const nose = v > 0.65 ? -noseWaterfall * Math.pow((v - 0.65) / 0.35, 1.85) : 0;
    const sDrop = -shoulderDrop * Math.pow(Math.abs(u), 2.25) * (0.30 + 0.70 * v);
    const dome = powerDome * Math.exp(-Math.pow(u / 0.45, 2)) * Math.sin(Math.pow(v, 0.85) * Math.PI);
    const crease = twinCrease * Math.exp(-Math.pow((Math.abs(u) - 0.40) / 0.085, 2)) * Math.sin(v * Math.PI);
    const y = linearY + arch + nose + sDrop + dome + crease - (isBot ? thickness : 0);
    return [x, y, z];
  };

  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) positions.push(...evalPt(i, j, false));
  }
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) positions.push(...evalPt(i, j, true));
  }

  const topIdx = (i: number, j: number) => j * cols + i;
  const botIdx = (i: number, j: number) => gridCount + j * cols + i;

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = topIdx(i, j), b = topIdx(i + 1, j), c = topIdx(i + 1, j + 1), d = topIdx(i, j + 1);
      indices.push(a, d, b, b, d, c);
      const ba = botIdx(i, j), bb = botIdx(i + 1, j), bc = botIdx(i + 1, j + 1), bd = botIdx(i, j + 1);
      indices.push(ba, bb, bd, bb, bc, bd);
    }
  }
  for (let i = 0; i < nx; i++) {
    indices.push(topIdx(i, nz), botIdx(i, nz), topIdx(i + 1, nz), topIdx(i + 1, nz), botIdx(i, nz), botIdx(i + 1, nz));
    indices.push(topIdx(i, 0), topIdx(i + 1, 0), botIdx(i, 0), topIdx(i + 1, 0), botIdx(i + 1, 0), botIdx(i, 0));
  }
  for (let j = 0; j < nz; j++) {
    indices.push(topIdx(0, j), botIdx(0, j), topIdx(0, j + 1), topIdx(0, j + 1), botIdx(0, j), botIdx(0, j + 1));
    indices.push(topIdx(nx, j), topIdx(nx, j + 1), botIdx(nx, j), topIdx(nx, j + 1), botIdx(nx, j + 1), botIdx(nx, j));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return applyBoxProjectedUVs(geo, 0.85);
}

/**
 * Smooth beveled wrap-around bumper / lower apron / diffuser geometry.
 */
export function createWrapBumperGeo(
  halfWidth: number,
  height: number,
  depth: number,
  curvePullback: number,
  dirSign: 1 | -1
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = Math.max(0.1, halfWidth - 0.03);
  const d = depth * 0.5;
  if (dirSign > 0) {
    shape.moveTo(-hw, -d);
    shape.quadraticCurveTo(-hw, d * 0.45, -hw * 0.80, d * 0.88);
    shape.quadraticCurveTo(0, d + curvePullback, hw * 0.80, d * 0.88);
    shape.quadraticCurveTo(hw, d * 0.45, hw, -d);
    shape.closePath();
  } else {
    shape.moveTo(-hw, d);
    shape.quadraticCurveTo(-hw, -d * 0.45, -hw * 0.80, -d * 0.88);
    shape.quadraticCurveTo(0, -d - curvePullback, hw * 0.80, -d * 0.88);
    shape.quadraticCurveTo(hw, -d * 0.45, hw, d);
    shape.closePath();
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.03, height - 0.035),
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 3
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, (height - 0.035) * 0.5, 0);
  return geo;
}

/**
 * Beveled circular wheel-arch eyebrow flare molding wrapping tightly around tires.
 */
export function createWheelArchFlareGeo(
  innerR: number,
  outerR: number,
  depth: number,
  arcExtra: number = 0.18
): THREE.BufferGeometry {
  const startAngle = -arcExtra;
  const endAngle = Math.PI + arcExtra;
  const segs = 16;
  const shape = new THREE.Shape();

  shape.moveTo(Math.cos(startAngle) * innerR, Math.sin(startAngle) * innerR);
  for (let i = 1; i <= segs; i++) {
    const a = startAngle + (endAngle - startAngle) * (i / segs);
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startAngle + (endAngle - startAngle) * (i / segs);
    shape.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 1
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(Math.PI / 2);
  return geo;
}

/**
 * Sculpted aerodynamic wing mirror assembly on an angled mounting stalk with mirror glass face.
 */
export function createAeroMirror(
  side: number,
  stemMat: THREE.Material,
  capMat: THREE.Material,
  scale: number = 1.0
): THREE.Group {
  const grp = new THREE.Group();
  const s = side >= 0 ? 1 : -1;

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.04 * scale, 0.07 * scale, 0.11 * scale), stemMat);
  base.position.set(s * 0.015 * scale, 0.015 * scale, 0);
  grp.add(base);

  const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.11 * scale, 0.028 * scale, 0.048 * scale), stemMat);
  stalk.position.set(s * 0.065 * scale, 0.032 * scale, -0.015 * scale);
  stalk.rotation.z = s * 0.24;
  stalk.rotation.y = -s * 0.14;
  grp.add(stalk);

  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.072 * scale, 10, 8), capMat);
  cap.scale.set(1.22, 0.78, 1.08);
  cap.position.set(s * 0.135 * scale, 0.062 * scale, -0.028 * scale);
  cap.rotation.y = -s * 0.14;
  cap.castShadow = false;
  grp.add(cap);

  const mirrorGlass = new THREE.Mesh(
    new THREE.CircleGeometry(0.056 * scale, 8),
    new THREE.MeshStandardMaterial({ color: 0xCBD5E1, metalness: 0.96, roughness: 0.06 })
  );
  mirrorGlass.scale.set(1.18, 0.74, 1.0);
  mirrorGlass.position.set(s * 0.135 * scale, 0.062 * scale, -0.098 * scale);
  mirrorGlass.rotation.y = Math.PI - s * 0.14;
  grp.add(mirrorGlass);

  return grp;
}

/**
 * Rounded automotive pull-handle sitting in a dark recessed pocket.
 */
export function createSculptedHandle(
  side: number,
  handleMat: THREE.Material,
  pocketMat: THREE.Material,
  scale: number = 1.0
): THREE.Group {
  const grp = new THREE.Group();
  const s = side >= 0 ? 1 : -1;

  const pocket = new THREE.Mesh(
    new THREE.BoxGeometry(0.018 * scale, 0.055 * scale, 0.15 * scale),
    pocketMat
  );
  grp.add(pocket);

  const bar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.015 * scale, 0.13 * scale, 4, 8),
    handleMat
  );
  bar.rotation.x = Math.PI / 2;
  bar.position.x = s * 0.018 * scale;
  grp.add(bar);

  return grp;
}

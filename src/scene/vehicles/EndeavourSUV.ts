import * as THREE from 'three';
import { VehicleBuilderContext } from './VehicleContext';
import { Textures } from '../Textures';
import {
  applyBoxProjectedUVs,
  createPillarBetween,
  createSculptedHandle,
  createWheelArchFlareGeo
} from './VehicleSculpt';

export type EndeavourVariant = 'black' | 'red' | 'pearl';

/**
 * Builds a smooth convex-crowned roof mesh with rounded front/rear taper, side bevels,
 * and a real panoramic sunroof cutout opening in the center.
 */
function createCurvedRoofGeometry(width: number, height: number, length: number): THREE.BufferGeometry {
  const nx = 12;
  const nz = 12;
  const cols = nx + 1;
  const rows = nz + 1;
  const gridCount = cols * rows;
  const hw = width * 0.5;
  const hl = length * 0.5;

  // Sunroof opening in grid coordinates: i in [2, 10) (width ~1.09m), j in [3, 9) (length ~1.36m)
  const holeI0 = 2, holeI1 = 10;
  const holeJ0 = 3, holeJ1 = 9;
  const inHole = (i: number, j: number) => i >= holeI0 && i < holeI1 && j >= holeJ0 && j < holeJ1;

  const positions: number[] = [];
  const indices: number[] = [];

  const evalPt = (i: number, j: number, isBot: boolean): [number, number, number] => {
    const u = (i / nx) * 2 - 1;
    const v = (j / nz) * 2 - 1;
    const xTaper = 1.0 - 0.045 * Math.pow(Math.abs(v), 2.2);
    const x = u * hw * xTaper;
    const z = v * hl;
    const crown = 0.040 * (1 - u * u * 0.85) * (1 - v * v * 0.45);
    const edgeDrop = -0.026 * Math.pow(Math.abs(u), 2.4);
    const endDrop = -0.024 * Math.pow(Math.abs(v), 2.8);
    const y = isBot ? -height * 0.5 : height * 0.5 + crown + edgeDrop + endDrop;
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
      if (inHole(i, j)) continue;
      const a = topIdx(i, j), b = topIdx(i + 1, j), c = topIdx(i + 1, j + 1), d = topIdx(i, j + 1);
      indices.push(a, d, b, b, d, c);
      const ba = botIdx(i, j), bb = botIdx(i + 1, j), bc = botIdx(i + 1, j + 1), bd = botIdx(i, j + 1);
      indices.push(ba, bb, bd, bb, bc, bd);
    }
  }

  // Outer perimeter walls
  for (let i = 0; i < nx; i++) {
    indices.push(topIdx(i, nz), botIdx(i, nz), topIdx(i + 1, nz), topIdx(i + 1, nz), botIdx(i, nz), botIdx(i + 1, nz));
    indices.push(topIdx(i, 0), topIdx(i + 1, 0), botIdx(i, 0), topIdx(i + 1, 0), botIdx(i + 1, 0), botIdx(i, 0));
  }
  for (let j = 0; j < nz; j++) {
    indices.push(topIdx(0, j), botIdx(0, j), topIdx(0, j + 1), topIdx(0, j + 1), botIdx(0, j), botIdx(0, j + 1));
    indices.push(topIdx(nx, j), topIdx(nx, j + 1), botIdx(nx, j), topIdx(nx, j + 1), botIdx(nx, j + 1), botIdx(nx, j));
  }

  // Inner sunroof cutout walls
  for (let i = holeI0; i < holeI1; i++) {
    // Front edge of hole (normal -Z)
    indices.push(topIdx(i, holeJ1), topIdx(i + 1, holeJ1), botIdx(i, holeJ1), topIdx(i + 1, holeJ1), botIdx(i + 1, holeJ1), botIdx(i, holeJ1));
    // Rear edge of hole (normal +Z)
    indices.push(topIdx(i, holeJ0), botIdx(i, holeJ0), topIdx(i + 1, holeJ0), topIdx(i + 1, holeJ0), botIdx(i, holeJ0), botIdx(i + 1, holeJ0));
  }
  for (let j = holeJ0; j < holeJ1; j++) {
    // Left edge of hole (normal +X)
    indices.push(topIdx(holeI0, j), topIdx(holeI0, j + 1), botIdx(holeI0, j), topIdx(holeI0, j + 1), botIdx(holeI0, j + 1), botIdx(holeI0, j));
    // Right edge of hole (normal -X)
    indices.push(topIdx(holeI1, j), botIdx(holeI1, j), topIdx(holeI1, j + 1), topIdx(holeI1, j + 1), botIdx(holeI1, j), botIdx(holeI1, j + 1));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return applyBoxProjectedUVs(geo, 0.78);
}

/**
 * Builds sculpted rounded fender/quarter shoulder flare panels so body sides curve smoothly
 * around the wheel arches instead of ending in sharp rectangular slab corners.
 */
function createCurvedShoulderSkin(
  zStart: number,
  zEnd: number,
  yBottom: number,
  yTop: number,
  xBase: number,
  archCenterZ: number,
  archRadius: number,
  sideSign: number
): THREE.BufferGeometry {
  const nz = 20;
  const ny = 6;
  const cols = nz + 1;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    const yBase = yBottom + (yTop - yBottom) * v;
    const sideCurve = 0.058 * Math.sin(v * Math.PI) - 0.048 * Math.pow(1 - v, 2);

    for (let i = 0; i <= nz; i++) {
      const u = i / nz;
      const z = zStart + (zEnd - zStart) * u;
      const dz = z - archCenterZ;
      let y = yBase;
      let archFlare = 0;
      if (Math.abs(dz) < archRadius) {
        const archY = 0.44 + Math.sqrt(Math.max(0, archRadius * archRadius - dz * dz));
        if (y < archY) y = archY;
        const flareProx = 1.0 - Math.abs(dz) / archRadius;
        archFlare = 0.045 * flareProx * (1.0 - Math.abs(v - 0.35));
      }
      const endTaper = (u < 0.14 || u > 0.86)
        ? -0.042 * Math.pow((u < 0.14 ? (0.14 - u) : (u - 0.86)) / 0.14, 1.5)
        : 0;
      const x = sideSign * (xBase + sideCurve + archFlare + endTaper);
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
  return applyBoxProjectedUVs(geo, 0.78);
}

/**
 * Creates a smoothly curved wrap-around bumper geometry with beveled edges.
 */
function createWrapBumperGeometry(
  halfWidth: number,
  height: number,
  depth: number,
  curvePullback: number,
  dirSign: 1 | -1
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = halfWidth - 0.04;
  const d = depth * 0.5;
  if (dirSign > 0) {
    shape.moveTo(-hw, -d);
    shape.quadraticCurveTo(-hw, d * 0.5, -hw * 0.84, d * 0.88);
    shape.quadraticCurveTo(0, d + curvePullback, hw * 0.84, d * 0.88);
    shape.quadraticCurveTo(hw, d * 0.5, hw, -d);
    shape.closePath();
  } else {
    shape.moveTo(-hw, d);
    shape.quadraticCurveTo(-hw, -d * 0.5, -hw * 0.84, -d * 0.88);
    shape.quadraticCurveTo(0, -d - curvePullback, hw * 0.84, -d * 0.88);
    shape.quadraticCurveTo(hw, -d * 0.5, hw, d);
    shape.closePath();
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height - 0.04,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.035,
    bevelSegments: 3
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, (height - 0.04) * 0.5, 0);
  return geo;
}

/**
 * Creates a beveled aerodynamic roof rail following a smooth fore-aft profile.
 */
function createSweptRoofRailGeometry(length: number, height: number, width: number): THREE.BufferGeometry {
  const hl = length * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hl, 0);
  shape.quadraticCurveTo(-hl + 0.14, height, -hl + 0.30, height);
  shape.lineTo(hl - 0.30, height);
  shape.quadraticCurveTo(hl - 0.12, height, hl, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 2
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(Math.PI / 2);
  return geo;
}

/**
 * Creates a smooth convex door outer skin that blends into the curved front/rear flanks.
 */
function createCurvedDoorSkinGeometry(
  doorLen: number,
  doorH: number,
  sideSign: number
): THREE.BufferGeometry {
  const nz = 12;
  const ny = 6;
  const cols = nz + 1;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    const y = 0.02 + (doorH - 0.03) * v;
    const bulge = 0.045 * Math.sin(v * Math.PI) - 0.022 * Math.pow(1 - v, 2);
    for (let i = 0; i <= nz; i++) {
      const u = i / nz;
      const z = -u * doorLen;
      const x = sideSign * (0.042 + bulge);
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
 * Creates a beveled aerodynamic airfoil rear tailgate spoiler (replaces flat shelf box).
 */
function createAirfoilSpoilerGeo(width: number, chord: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.045);
  shape.quadraticCurveTo(-chord * 0.45, 0.075, -chord, 0.032);
  shape.quadraticCurveTo(-chord * 1.02, 0.010, -chord * 0.90, 0.002);
  shape.quadraticCurveTo(-chord * 0.35, -0.012, 0, 0.0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - 0.06,
    bevelEnabled: true,
    bevelThickness: 0.030,
    bevelSize: 0.018,
    bevelSegments: 2
  });
  geo.translate(0, 0, -(width - 0.06) * 0.5);
  geo.rotateY(-Math.PI / 2);
  return applyBoxProjectedUVs(geo, 0.85);
}

/**
 * Creates a contoured beveled tailgate liftgate outer skin with crisp horizontal character crease.
 */
function createSculptedTailgateGeo(width: number, height: number): THREE.BufferGeometry {
  const hw = width * 0.5 - 0.04;
  const hh = height * 0.5 - 0.03;
  const shape = new THREE.Shape();
  const r = 0.065;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw - 0.03, hh - r);
  shape.quadraticCurveTo(hw - 0.03, hh, hw - 0.03 - r, hh);
  shape.lineTo(-hw + 0.03 + r, hh);
  shape.quadraticCurveTo(-hw + 0.03, hh, -hw + 0.03, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.095,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.032,
    bevelSegments: 3
  });
  geo.translate(0, 0, -0.0475);
  return applyBoxProjectedUVs(geo, 0.82);
}

/**
 * Full-Size Ford Endeavour (Everest) 7-Seater Body-on-Frame SUV:
 *  - Commanding IRL proportions (~5.02m long × 2.08m wide × 1.92m tall, 0.44m tires, 2580 kg)
 *  - Sculpted clamshell curved bonnet, convex tumblehome flanks & rounded wheel arches
 *  - Prominent hexagonal 3-horizontal-slat grille + blue oval badge + swept projector LED headlamps
 *  - Lower silver bash-guard valence wrapping around corner fog lamp pods (dark gunmetal on Sport)
 *  - Front fender side vent badge, chrome door handles, flush roof rails & wrap-around red/white taillights
 */
export function createCarEndeavourSUV(
  ctx: VehicleBuilderContext,
  variant: EndeavourVariant = 'black'
): THREE.Group {
  const root = new THREE.Group();
  const isSport = variant === 'black';
  const colorMap: Record<EndeavourVariant, number> = {
    black: 0x0F172A,
    red: 0x991B1B,
    pearl: 0xF8FAFC
  };

  const {
    paintMat,
    trimDarkMat,
    claddingMat,
    glassTintMat,
    headlightMat,
    brakeMat,
    amberMat
  } = ctx.createVehicleMaterials(colorMap[variant]);

  // Rich automotive PBR finish on paintMat (preserve physical clearcoat from ModelLoader)
  paintMat.metalness = isSport ? 0.58 : 0.48;
  const physPaint = paintMat as THREE.MeshPhysicalMaterial;
  if ('clearcoat' in physPaint) {
    physPaint.clearcoat = 1.0;
    physPaint.clearcoatRoughness = isSport ? 0.06 : 0.08;
    physPaint.envMapIntensity = 1.55;
  }

  const texMetal = Textures.createBrushedMetalTexture(2, 2);
  const texLeather = Textures.createLeatherTexture(3, 3);
  const texQuilted = Textures.createQuiltedLeatherTexture(2, 2);

  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x090D16,
    roughness: 0.14,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.5
  });
  const satinGunmetalMat = Textures.buildPBRMaterial(
    { color: 0x94A3B8, roughness: 0.25, metalness: 0.78 },
    texMetal,
    { normalStrength: 0.9, minRough: 0.18, maxRough: 0.36 }
  );
  const chromeMat = ctx.metalChrome;
  const silverSkidMat = Textures.buildPBRMaterial(
    { color: 0xCBD5E1, roughness: 0.32, metalness: 0.74 },
    texMetal,
    { normalStrength: 1.1, minRough: 0.24, maxRough: 0.44 }
  );
  const ovalBlueMat = new THREE.MeshPhysicalMaterial({
    color: 0x1D4ED8,
    roughness: 0.20,
    metalness: 0.45,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05
  });
  const smokedLensMat = new THREE.MeshPhysicalMaterial({
    color: 0x1B0A0D,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.6
  });
  const ledRedSigMat = new THREE.MeshStandardMaterial({
    color: 0xEF4444,
    emissive: 0xDC2626,
    emissiveIntensity: 1.15,
    roughness: 0.16
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xFFFFFF,
    emissive: 0xE0F2FE,
    emissiveIntensity: 1.15,
    roughness: 0.12
  });
  const reverseWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xF8FAFC,
    emissive: 0xE2E8F0,
    emissiveIntensity: 0.55,
    roughness: 0.18
  });

  const accentTrimMat = isSport ? satinGunmetalMat : chromeMat;
  const grilleSlatMat = isSport ? satinGunmetalMat : chromeMat;
  const bashGuardMat = isSport ? glossBlackMat : silverSkidMat;
  const alloyRimMat = isSport ? glossBlackMat : chromeMat;

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'carBody';
  root.add(bodyGroup);

  const doorFrontZ = 0.88;
  const doorRearZ = -0.24;
  const halfWB = 1.48;
  const beltY = 1.18;
  const sillBottomY = 0.40;
  const roofY = 1.82;

  // 1. Commanding Full-Size Rounded Front & Rear Lower Clips
  // Note: ExtrudeGeometry bevelSize (0.045) expands front face to ~2.385m so proud grille/lights at 2.41..2.50m never bury inside!
  const lowerFrontShape = new THREE.Shape();
  lowerFrontShape.moveTo(2.26, sillBottomY);
  lowerFrontShape.quadraticCurveTo(2.38, 0.56, 2.34, 0.98);
  lowerFrontShape.quadraticCurveTo(2.28, 1.06, 2.18, 0.80);
  lowerFrontShape.lineTo(1.16, 0.80);
  lowerFrontShape.lineTo(1.10, beltY);
  lowerFrontShape.lineTo(0.88, beltY);
  lowerFrontShape.lineTo(0.88, sillBottomY);
  lowerFrontShape.lineTo(0.95, sillBottomY);
  lowerFrontShape.absarc(halfWB, 0.44, 0.53, Math.PI, 0, true);
  lowerFrontShape.lineTo(2.26, sillBottomY);

  const lowerRearShape = new THREE.Shape();
  lowerRearShape.moveTo(-0.24, beltY);
  lowerRearShape.lineTo(-1.32, beltY);
  lowerRearShape.quadraticCurveTo(-1.54, beltY + 0.04, -1.62, 0.66);
  lowerRearShape.lineTo(-2.30, 0.64);
  lowerRearShape.quadraticCurveTo(-2.40, 0.52, -2.30, sillBottomY);
  lowerRearShape.lineTo(-2.01, sillBottomY);
  lowerRearShape.absarc(-halfWB, 0.44, 0.53, Math.PI, 0, true);
  lowerRearShape.lineTo(-0.24, sillBottomY);
  lowerRearShape.closePath();

  [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.94,
      bevelEnabled: true,
      bevelThickness: 0.075,
      bevelSize: 0.045,
      bevelSegments: 3
    });
    geo.translate(0, 0, -0.97);
    const mesh = new THREE.Mesh(geo, paintMat);
    mesh.name = idx === 0 ? 'frontClip' : 'rearClip';
    mesh.rotation.y = -Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bodyGroup.add(mesh);
  });

  // Sculpted curved flank skins wrapping wider 2.16m stance so wide 0.30m tires sit tucked cleanly inside!
  [-1, 1].forEach(side => {
    const frontFlank = new THREE.Mesh(
      createCurvedShoulderSkin(0.88, 2.38, sillBottomY + 0.02, beltY - 0.04, 1.07, halfWB, 0.525, side),
      paintMat
    );
    frontFlank.castShadow = true;
    frontFlank.receiveShadow = true;
    bodyGroup.add(frontFlank);

    const rearFlank = new THREE.Mesh(
      createCurvedShoulderSkin(-2.34, -0.24, sillBottomY + 0.02, beltY, 1.07, -halfWB, 0.525, side),
      paintMat
    );
    rearFlank.castShadow = true;
    rearFlank.receiveShadow = true;
    bodyGroup.add(rearFlank);
  });

  ctx.buildCockpitTubAndSills(bodyGroup, paintMat, trimDarkMat, {
    doorFrontZ,
    doorRearZ,
    bodyWidth: 2.12,
    sillBottomY,
    beltY,
    seatX: 0.37
  });

  // 2. Smooth Wheel Well Liners, Beveled Sculpted Arch Flares, Fender Side Vents & Side Steps
  const flareGeo = createWheelArchFlareGeo(0.505, 0.585, 0.125, 0.14);
  [-halfWB, halfWB].forEach(wz => {
    const wellLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.535, 0.535, 2.08, 18, 1, false, 0, Math.PI),
      trimDarkMat
    );
    wellLiner.rotation.z = Math.PI / 2;
    wellLiner.position.set(0, 0.44, wz);
    bodyGroup.add(wellLiner);

    [-1.08, 1.08].forEach(wx => {
      const flare = new THREE.Mesh(flareGeo, isSport ? glossBlackMat : claddingMat);
      flare.position.set(wx, 0.44, wz);
      flare.castShadow = true;
      flare.receiveShadow = true;
      bodyGroup.add(flare);

      const archLip = new THREE.Mesh(
        new THREE.TorusGeometry(0.535, 0.042, 10, 22, Math.PI),
        paintMat
      );
      archLip.rotation.y = Math.PI / 2;
      archLip.scale.set(1.0, 1.0, 0.78);
      archLip.position.set(wx + Math.sign(wx) * 0.015, 0.46, wz);
      bodyGroup.add(archLip);
    });
  });

  [-1.08, 1.08].forEach(sx => {
    const sign = Math.sign(sx);
    // Wide Endeavour side running board with molded tread edge
    const stepBoard = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.055, 1.88), claddingMat);
    stepBoard.position.set(sx, 0.35, -0.04);
    stepBoard.castShadow = true;
    bodyGroup.add(stepBoard);

    const stepEdge = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.042, 1.82), isSport ? glossBlackMat : silverSkidMat);
    stepEdge.position.set(sx + sign * 0.095, 0.35, -0.04);
    bodyGroup.add(stepEdge);

    // Sculpted rear passenger door pull handle + recessed pocket
    const rearHandleGrp = createSculptedHandle(sign, isSport ? paintMat : chromeMat, glossBlackMat, 1.10);
    rearHandleGrp.position.set(sx + sign * 0.02, 1.02, -0.88);
    bodyGroup.add(rearHandleGrp);

    // Signature Ford Endeavour sculpted front fender side vent badge behind front wheel arch
    const ventBezel = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.115, 0.27), accentTrimMat);
    ventBezel.position.set(sx - sign * 0.005, 0.98, 0.96);
    bodyGroup.add(ventBezel);

    const ventMesh = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.072, 0.20), trimDarkMat);
    ventMesh.position.set(sx - sign * 0.002, 0.98, 0.96);
    bodyGroup.add(ventMesh);

    const ventBar = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.016, 0.20), accentTrimMat);
    ventBar.position.set(sx, 0.98, 0.96);
    bodyGroup.add(ventBar);

    // Sleek window beltline chrome/gunmetal trim along rear door + quarter
    const beltTrim = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.030, 1.84), accentTrimMat);
    beltTrim.position.set(sx - sign * 0.035, beltY, -1.16);
    bodyGroup.add(beltTrim);

    // Flush lower shoulder body cladding closing the side gap between front/rear wheel arches
    const skirtTrim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 1.86), claddingMat);
    skirtTrim.position.set(sx - sign * 0.015, 0.45, -0.02);
    bodyGroup.add(skirtTrim);
  });

  // 3. Tumblehome Aerodynamic Greenhouse, Taller Curved Roof, Flush Rails & Raked D-Pillars
  const windshieldShape = new THREE.Shape();
  windshieldShape.moveTo(1.12, beltY - 0.02);
  windshieldShape.lineTo(0.64, roofY);
  windshieldShape.lineTo(0.56, roofY);
  windshieldShape.lineTo(1.04, beltY - 0.02);
  windshieldShape.closePath();

  const rearGlassShape = new THREE.Shape();
  rearGlassShape.moveTo(-0.24, beltY);
  rearGlassShape.lineTo(-0.24, roofY);
  rearGlassShape.lineTo(-1.98, roofY);
  rearGlassShape.lineTo(-2.06, beltY + 0.06);
  rearGlassShape.closePath();

  [windshieldShape, rearGlassShape].forEach((gs, idx) => {
    const geo = new THREE.ExtrudeGeometry(gs, {
      depth: 1.62,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 2
    });
    geo.translate(0, 0, -0.81);
    const mesh = new THREE.Mesh(geo, glassTintMat);
    if (idx === 0) mesh.name = 'windshieldGlass';
    mesh.rotation.y = -Math.PI / 2;
    bodyGroup.add(mesh);
  });

  bodyGroup.add(ctx.createCornerShards('windshieldShards', [
    { pos: [-0.72, beltY + 0.08, 0.98], rot: [0.6, 0, -0.3] },
    { pos: [0.72, beltY + 0.08, 0.98], rot: [0.6, 0, 0.3] },
    { pos: [-0.66, roofY - 0.10, 0.70], rot: [-2.4, 0, 0.3] },
    { pos: [0.66, roofY - 0.10, 0.70], rot: [-2.4, 0, -0.3] }
  ]));
  ctx.addWindshieldWipers(bodyGroup, trimDarkMat, beltY - 0.01, 1.13, 1.54);
  ctx.addGlassShatterPool(bodyGroup);

  const suvRearView = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.03), trimDarkMat);
  suvRearView.position.set(0, roofY - 0.08, 0.66);
  bodyGroup.add(suvRearView);

  // Curved convex roof cap (taller & longer than regular SUV!)
  const roofCap = new THREE.Mesh(createCurvedRoofGeometry(1.64, 0.09, 2.72), paintMat);
  roofCap.name = 'roofCap';
  roofCap.position.set(0, roofY + 0.02, -0.66);
  roofCap.castShadow = true;
  roofCap.receiveShadow = true;
  bodyGroup.add(roofCap);

  // Panoramic Dual-Panel Moonroof (real cutout opening + gloss-black weatherstrip frame + center bow + tilted front glass)
  const sunroofGlassMat = new THREE.MeshStandardMaterial({
    color: 0x0F172A,
    roughness: 0.05,
    metalness: 0.35,
    envMapIntensity: 1.65,
    transparent: true,
    opacity: 0.62
  });
  const srCenterZ = -0.66;
  const srY = roofY + 0.082;

  // Gloss-black perimeter weatherstrip frame around the 1.09m x 1.36m roof cutout
  [-0.545, 0.545].forEach(sx => {
    const sideSeal = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.022, 1.38), glossBlackMat);
    sideSeal.position.set(sx, srY - 0.005, srCenterZ);
    bodyGroup.add(sideSeal);
  });
  [-1.34, 0.02].forEach(sz => {
    const endSeal = new THREE.Mesh(new THREE.BoxGeometry(1.13, 0.022, 0.045), glossBlackMat);
    endSeal.position.set(0, srY - 0.005, sz);
    bodyGroup.add(endSeal);
  });

  // Center structural B-bow divider between front sliding panel & rear fixed glass
  const srDivider = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.026, 0.06), glossBlackMat);
  srDivider.position.set(0, srY, srCenterZ);
  bodyGroup.add(srDivider);

  // Front sliding glass panel (slightly tilted upward at rear edge in vent position)
  const srFrontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.02, 0.64), sunroofGlassMat);
  srFrontGlass.position.set(0, srY + 0.012, srCenterZ + 0.34);
  srFrontGlass.rotation.x = 0.032;
  bodyGroup.add(srFrontGlass);

  // Rear fixed panoramic glass panel
  const srRearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.02, 0.64), sunroofGlassMat);
  srRearGlass.position.set(0, srY + 0.004, srCenterZ - 0.34);
  bodyGroup.add(srRearGlass);

  // Flush low-profile swept Endeavour roof rails
  const railGeo = createSweptRoofRailGeometry(2.26, 0.045, 0.038);
  [-0.70, 0.70].forEach(rx => {
    const rail = new THREE.Mesh(railGeo, isSport ? glossBlackMat : silverSkidMat);
    rail.position.set(rx, roofY + 0.055, -0.68);
    bodyGroup.add(rail);
  });

  const sharkFin = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 4), isSport ? glossBlackMat : paintMat);
  sharkFin.rotation.x = -0.52;
  sharkFin.position.set(0, roofY + 0.115, -1.72);
  bodyGroup.add(sharkFin);

  // Inward-tumbled A, B, C, and sculpted forward-raked D Pillars (flush with roofCap eaves & glass!)
  ([-1, 1] as const).forEach(side => {
    bodyGroup.add(createPillarBetween(
      [side * 0.96, beltY - 0.02, 1.08],
      [side * 0.77, roofY - 0.01, 0.62],
      0.088, 0.105, paintMat, 'aPillar'
    ));
    bodyGroup.add(createPillarBetween(
      [side * 0.96, beltY - 0.02, -0.22],
      [side * 0.78, roofY - 0.01, -0.22],
      0.078, 0.14, glossBlackMat, 'bPillar'
    ));
    bodyGroup.add(createPillarBetween(
      [side * 0.96, beltY - 0.02, -1.16],
      [side * 0.78, roofY - 0.01, -1.16],
      0.082, 0.14, glossBlackMat, 'cPillar'
    ));
    bodyGroup.add(createPillarBetween(
      [side * 0.96, beltY - 0.02, -2.18],
      [side * 0.77, roofY - 0.01, -1.94],
      0.115, 0.21, paintMat, 'dPillar'
    ));
    // Solid upper rear quarter deck seal closing the gap under rear window
    const qDeck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 1.98), paintMat);
    qDeck.position.set(side * 0.92, beltY - 0.015, -1.24);
    bodyGroup.add(qDeck);
  });

  // 4. Endeavour Luxury Quilted Saddle-Brown Leather Interior (procedural PBR leather + brushed aluminum)
  const brownLeatherMat = Textures.buildPBRMaterial(
    { color: 0x864c24, roughness: 0.48, metalness: 0.04 },
    texLeather,
    { normalStrength: 1.6, minRough: 0.42, maxRough: 0.70 }
  );
  const darkBrownLeatherMat = Textures.buildPBRMaterial(
    { color: 0x522c16, roughness: 0.52, metalness: 0.04 },
    texLeather,
    { normalStrength: 1.6, minRough: 0.46, maxRough: 0.74 }
  );
  const tanStitchMat = Textures.buildPBRMaterial(
    { color: 0xc98e59, roughness: 0.55, metalness: 0.02 },
    texQuilted,
    { normalStrength: 2.2, minRough: 0.48, maxRough: 0.78 }
  );
  const brushedAlumMat = Textures.buildPBRMaterial(
    { color: 0xcbd5e1, roughness: 0.28, metalness: 0.80 },
    texMetal,
    { normalStrength: 0.9, minRough: 0.18, maxRough: 0.38 }
  );
  const pianoBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.12,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04
  });
  const dashScreenMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0284c7,
    emissiveIntensity: 0.55,
    roughness: 0.18
  });

  // Front Bucket Seats (Saddle Brown Leather + Dark Bolsters + Headrests)
  [-0.37, 0.37].forEach(sx => {
    const seatGroup = new THREE.Group();
    seatGroup.name = sx > 0 ? 'driverSeat' : 'passengerSeat';

    const baseCushion = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.48), brownLeatherMat);
    baseCushion.position.set(sx, 0.63, 0.24);
    seatGroup.add(baseCushion);

    [-0.21, 0.21].forEach(bx => {
      const thighBolster = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.15, 0.46), darkBrownLeatherMat);
      thighBolster.position.set(sx + bx, 0.66, 0.24);
      seatGroup.add(thighBolster);
    });

    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.14), brownLeatherMat);
    seatBack.position.set(sx, 1.00, 0.01);
    seatBack.rotation.x = -0.15;
    seatGroup.add(seatBack);

    const backInsert = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.44, 0.02), tanStitchMat);
    backInsert.position.set(sx, 1.01, 0.08);
    backInsert.rotation.x = -0.15;
    seatGroup.add(backInsert);

    [-0.20, 0.20].forEach(bx => {
      const sideBolster = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 0.17), darkBrownLeatherMat);
      sideBolster.position.set(sx + bx, 0.99, 0.03);
      sideBolster.rotation.x = -0.15;
      seatGroup.add(sideBolster);
    });

    // Chrome headrest posts + sculpted brown leather headrest
    [-0.08, 0.08].forEach(px => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6), chromeMat);
      post.position.set(sx + px, 1.32, -0.04);
      seatGroup.add(post);
    });
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.17, 0.11), brownLeatherMat);
    headrest.position.set(sx, 1.42, -0.04);
    headrest.rotation.x = -0.10;
    seatGroup.add(headrest);

    bodyGroup.add(seatGroup);
  });

  // 2nd-Row Brown Leather Bench Seats (visible through rear doors, quarter glass & moonroof)
  const rearBenchCushion = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.13, 0.46), brownLeatherMat);
  rearBenchCushion.position.set(0, 0.65, -0.76);
  bodyGroup.add(rearBenchCushion);

  const rearBenchBack = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.56, 0.14), brownLeatherMat);
  rearBenchBack.position.set(0, 1.00, -0.98);
  rearBenchBack.rotation.x = -0.16;
  bodyGroup.add(rearBenchBack);

  [-0.44, 0, 0.44].forEach(rx => {
    const rInsert = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.40, 0.02), tanStitchMat);
    rInsert.position.set(rx, 1.00, -0.91);
    rInsert.rotation.x = -0.16;
    bodyGroup.add(rInsert);

    const rHeadrest = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.10), darkBrownLeatherMat);
    rHeadrest.position.set(rx, 1.34, -1.03);
    bodyGroup.add(rHeadrest);
  });

  // Detailed Brown Leather Dashboard, Instrument Binnacle & Center Stack
  const dashGroup = new THREE.Group();
  dashGroup.name = 'endeavourDashboard';

  // Upper stitched dark brown leather dash pad
  const dashTopPad = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.09, 0.34), darkBrownLeatherMat);
  dashTopPad.position.set(0, 1.18, 0.72);
  dashGroup.add(dashTopPad);

  // Lower saddle-brown leather dash & passenger glovebox
  const dashLower = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.34, 0.24), brownLeatherMat);
  dashLower.position.set(0, 0.96, 0.70);
  dashGroup.add(dashLower);

  const gloveboxDoor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.03), darkBrownLeatherMat);
  gloveboxDoor.position.set(-0.48, 0.94, 0.58);
  dashGroup.add(gloveboxDoor);

  const gloveboxLatch = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.02), brushedAlumMat);
  gloveboxLatch.position.set(-0.34, 1.01, 0.565);
  dashGroup.add(gloveboxLatch);

  // Brushed aluminum horizontal dash accent strip
  const dashTrimStrip = new THREE.Mesh(new THREE.BoxGeometry(1.80, 0.028, 0.025), brushedAlumMat);
  dashTrimStrip.position.set(0, 1.12, 0.57);
  dashGroup.add(dashTrimStrip);

  // Driver Instrument Cluster Binnacle & Twin Chrome-Ringed Gauges
  const gaugeHood = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.18), darkBrownLeatherMat);
  gaugeHood.position.set(0.37, 1.21, 0.65);
  dashGroup.add(gaugeHood);

  const clusterBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.03), pianoBlackMat);
  clusterBack.position.set(0.37, 1.14, 0.59);
  dashGroup.add(clusterBack);

  [-0.10, 0.10].forEach(gx => {
    const dialRing = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.006, 6, 16), brushedAlumMat);
    dialRing.position.set(0.37 + gx, 1.14, 0.574);
    dashGroup.add(dialRing);
  });
  const midClusterScreen = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.02), dashScreenMat);
  midClusterScreen.position.set(0.37, 1.14, 0.575);
  dashGroup.add(midClusterScreen);

  // Center Infotainment Stack (Piano Black Fascia + SYNC Screen + Air Vents + Rotary Dials)
  const centerFascia = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.05), pianoBlackMat);
  centerFascia.position.set(0, 1.01, 0.575);
  dashGroup.add(centerFascia);

  [-0.195, 0.195].forEach(vx => {
    const fasciaSpear = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.39, 0.055), brushedAlumMat);
    fasciaSpear.position.set(vx, 1.01, 0.575);
    dashGroup.add(fasciaSpear);
  });

  const navScreen = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.02), dashScreenMat);
  navScreen.position.set(0, 1.09, 0.55);
  dashGroup.add(navScreen);

  // Center & Outer HVAC Air Vents
  [-0.155, 0.155, -0.78, 0.78].forEach(vx => {
    const ventFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.025), brushedAlumMat);
    ventFrame.position.set(vx, 1.09, 0.56);
    dashGroup.add(ventFrame);
    const ventCore = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.10, 0.028), pianoBlackMat);
    ventCore.position.set(vx, 1.09, 0.558);
    dashGroup.add(ventCore);
  });

  // Climate Rotary Knobs
  [-0.09, 0, 0.09].forEach(kx => {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.025, 12), brushedAlumMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, 0.93, 0.545);
    dashGroup.add(knob);
  });

  // Center Console Tunnel, Leather Armrest, Shifter & Terrain Dial
  const consoleBase = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.24, 0.68), brownLeatherMat);
  consoleBase.position.set(0, 0.68, 0.26);
  dashGroup.add(consoleBase);

  const consoleTop = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.42), brushedAlumMat);
  consoleTop.position.set(0, 0.805, 0.36);
  dashGroup.add(consoleTop);

  const shifterBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.08, 8), darkBrownLeatherMat);
  shifterBoot.position.set(0.05, 0.85, 0.42);
  dashGroup.add(shifterBoot);

  const shifterKnob = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.045, 0.065), brushedAlumMat);
  shifterKnob.position.set(0.05, 0.90, 0.42);
  dashGroup.add(shifterKnob);

  const terrainDial = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 12), brushedAlumMat);
  terrainDial.position.set(-0.06, 0.825, 0.34);
  dashGroup.add(terrainDial);

  const centerArmrest = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.30), brownLeatherMat);
  centerArmrest.position.set(0, 0.84, 0.02);
  dashGroup.add(centerArmrest);

  bodyGroup.add(dashGroup);

  // Detailed 3-Spoke Brown Leather Steering Wheel & Column
  const steeringGroup = new THREE.Group();
  steeringGroup.position.set(0.37, 1.24, 0.50);
  steeringGroup.rotation.x = -0.42;

  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 18), darkBrownLeatherMat);
  steeringGroup.add(steeringWheel);

  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), darkBrownLeatherMat);
  wheelHub.rotation.x = Math.PI / 2;
  steeringGroup.add(wheelHub);

  const wheelEmblem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.044, 12), brushedAlumMat);
  wheelEmblem.rotation.x = Math.PI / 2;
  steeringGroup.add(wheelEmblem);

  [-0.095, 0.095].forEach(sx => {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.028, 0.02), brushedAlumMat);
    spoke.position.set(sx, 0, 0);
    steeringGroup.add(spoke);
  });
  const bottomSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.02), brushedAlumMat);
  bottomSpoke.position.set(0, -0.095, 0);
  steeringGroup.add(bottomSpoke);

  const steeringColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.18, 10), darkBrownLeatherMat);
  steeringColumn.rotation.x = Math.PI / 2;
  steeringColumn.position.set(0, 0, 0.10);
  steeringGroup.add(steeringColumn);

  bodyGroup.add(steeringGroup);

  ctx.buildHingedCarDoors(bodyGroup, paintMat, trimDarkMat, glassTintMat, {
    doorFrontZ,
    doorRearZ,
    outerX: 1.04,
    sillTopY: 0.50,
    beltY,
    roofY,
    roofHalfWidth: 0.82,
    aPillarSlopeDX: 0.22,
    handleMat: chromeMat,
    moldingMat: accentTrimMat,
    moldingYOffset: 0.66,
    moldingHeight: 0.026,
    claddingMat,
    claddingHeight: 0.15,
    roundMirror: true,
    mirrorMat: isSport ? glossBlackMat : chromeMat
  });

  // Add sculpted convex outer door skins + brown leather door cards inside hinged front doors
  const doorH = beltY - 0.50;
  (['doorFL', 'doorFR'] as const).forEach(doorName => {
    const doorPivot = bodyGroup.getObjectByName(doorName);
    if (!doorPivot) return;
    const isLeft = doorName === 'doorFL';
    const innerSign = isLeft ? -1 : 1;
    const outerSign = isLeft ? 1 : -1;
    const doorLen = doorFrontZ - doorRearZ;

    const outerSkin = new THREE.Mesh(createCurvedDoorSkinGeometry(doorLen, doorH, outerSign), paintMat);
    outerSkin.castShadow = true;
    outerSkin.receiveShadow = true;
    doorPivot.add(outerSkin);

    const leatherCard = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, doorH - 0.14, doorLen - 0.14),
      brownLeatherMat
    );
    leatherCard.position.set(innerSign * 0.082, doorH * 0.5, -doorLen * 0.5);
    doorPivot.add(leatherCard);

    const doorArmrest = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, 0.065, doorLen * 0.52),
      darkBrownLeatherMat
    );
    doorArmrest.position.set(innerSign * 0.10, doorH * 0.56, -doorLen * 0.52);
    doorPivot.add(doorArmrest);

    const innerHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 0.028, 0.12),
      brushedAlumMat
    );
    innerHandle.position.set(innerSign * 0.092, doorH * 0.78, -doorLen * 0.35);
    doorPivot.add(innerHandle);
  });

  // 5. Long Clamshell Curved Bonnet & Engine Bay
  ctx.buildEngineBayAndHood(bodyGroup, paintMat, trimDarkMat, {
    cowlZ: 1.12,
    cowlY: beltY,
    noseZ: 2.38,
    noseY: 1.04,
    bayFloorY: 0.84,
    bayWidth: 1.48,
    hoodWidth: 1.54,
    fenderX: 0.88,
    fenderW: 0.32,
    curvedHood: true
  });

  // Solid Enclosed Rear Cargo Bay & Quarter Walls (fully seals interior cargo side walls — zero hollow gap!)
  const cargoFloor = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.10, 1.38), trimDarkMat);
  cargoFloor.position.set(0, 0.64, -1.68);
  bodyGroup.add(cargoFloor);

  const cargoBag = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.26, 0.40), claddingMat);
  cargoBag.position.set(-0.24, 0.80, -1.84);
  bodyGroup.add(cargoBag);

  [-0.94, 0.94].forEach(qx => {
    const qWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 1.24), paintMat);
    qWall.position.set(qx, 0.90, -1.78);
    qWall.castShadow = true;
    bodyGroup.add(qWall);

    const innerCargoLiner = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.58, 1.24), trimDarkMat);
    innerCargoLiner.position.set(qx - Math.sign(qx) * 0.15, 0.90, -1.78);
    bodyGroup.add(innerCargoLiner);
  });

  // 6. Sleek Refined Hexagonal Honeycomb Endeavour Front Grille
  const grilleMeshTex = Textures.createGrilleMeshTexture(6, 3);
  const grilleBackingOpts: THREE.MeshStandardMaterialParameters = {
    color: grilleMeshTex ? 0xFFFFFF : 0x0A0E16,
    roughness: 0.72,
    metalness: 0.25
  };
  if (grilleMeshTex) grilleBackingOpts.map = grilleMeshTex;
  const grilleBackingMat = new THREE.MeshStandardMaterial(grilleBackingOpts);
  const grilleGroup = new THREE.Group();
  grilleGroup.position.set(0, 0.89, 2.415);
  grilleGroup.rotation.x = -0.10;

  // Deep matte honeycomb backing (sleeker tapered hex shape)
  const hexOuter = new THREE.Shape();
  hexOuter.moveTo(-0.56, 0.175);
  hexOuter.lineTo(0.56, 0.175);
  hexOuter.lineTo(0.47, -0.175);
  hexOuter.lineTo(-0.47, -0.175);
  hexOuter.closePath();

  const hexHole = new THREE.Path();
  hexHole.moveTo(-0.505, 0.135);
  hexHole.lineTo(0.505, 0.135);
  hexHole.lineTo(0.425, -0.135);
  hexHole.lineTo(-0.425, -0.135);
  hexHole.closePath();
  hexOuter.holes.push(hexHole);

  const grilleBackingGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.52, 0.145);
      s.lineTo(0.52, 0.145);
      s.lineTo(0.44, -0.145);
      s.lineTo(-0.44, -0.145);
      s.closePath();
      return s;
    })(),
    { depth: 0.055, bevelEnabled: false }
  );
  grilleBackingGeo.translate(0, 0, -0.025);
  grilleGroup.add(new THREE.Mesh(grilleBackingGeo, grilleBackingMat));

  const hexFrameGeo = new THREE.ExtrudeGeometry(hexOuter, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 2
  });
  hexFrameGeo.translate(0, 0, -0.015);
  grilleGroup.add(new THREE.Mesh(hexFrameGeo, accentTrimMat));

  // 3 Refined Horizontal Endeavour Grille Slats + Compact Blue Oval Emblem
  [0.068, 0.0, -0.068].forEach((sy, idx) => {
    const w = idx === 2 ? 0.90 : 0.99;
    const slat = new THREE.Mesh(new THREE.BoxGeometry(w, 0.028, 0.072), grilleSlatMat);
    slat.position.set(0, sy, 0.024);
    grilleGroup.add(slat);
  });

  const ovalRing = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.036, 18), chromeMat);
  ovalRing.rotation.x = Math.PI / 2;
  ovalRing.scale.set(1.52, 0.72, 1);
  ovalRing.position.set(0, 0.005, 0.052);
  grilleGroup.add(ovalRing);

  const ovalCore = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.050, 0.039, 18), ovalBlueMat);
  ovalCore.rotation.x = Math.PI / 2;
  ovalCore.scale.set(1.48, 0.68, 1);
  ovalCore.position.set(0, 0.005, 0.054);
  grilleGroup.add(ovalCore);

  bodyGroup.add(grilleGroup);

  // Sleek Dark-Housing Swept-Back Projector Headlights + C-Clamp DRLs + Corner Fog Lamp Pods
  [-0.77, 0.77].forEach((lx, idx) => {
    const side = Math.sign(lx);
    const lampHousing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.13), glossBlackMat);
    lampHousing.name = `headlightBezel_${idx}`;
    lampHousing.position.set(lx, 0.915, 2.35);
    lampHousing.rotation.y = side * 0.24;
    lampHousing.rotation.z = -side * 0.05;
    bodyGroup.add(lampHousing);

    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.065, 0.14), headlightMat.clone());
    lamp.name = `headlight_${idx}`;
    lamp.position.set(lx, 0.922, 2.365);
    lamp.rotation.y = side * 0.24;
    lamp.rotation.z = -side * 0.05;
    bodyGroup.add(lamp);

    // Twin projector rings inside dark headlamp housing
    [-0.08, 0.07].forEach(px => {
      const proj = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.006, 8, 14), chromeMat);
      proj.position.set(lx + px, 0.924, 2.435 - Math.abs(px) * 0.14);
      proj.rotation.y = side * 0.24;
      bodyGroup.add(proj);
    });

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.022, 0.145), drlMat);
    drl.position.set(lx, 0.865, 2.365);
    drl.rotation.y = side * 0.24;
    drl.rotation.z = -side * 0.05;
    bodyGroup.add(drl);

    // Signature wrapping corner fog-lamp shroud nestled flush into curved bumper
    const fogSurround = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.17, 0.11), bashGuardMat);
    fogSurround.position.set(lx * 0.96, 0.53, 2.40);
    fogSurround.rotation.y = side * 0.26;
    bodyGroup.add(fogSurround);

    const fogPocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.12), trimDarkMat);
    fogPocket.position.set(lx * 0.97, 0.53, 2.408);
    fogPocket.rotation.y = side * 0.26;
    bodyGroup.add(fogPocket);

    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.13, 12), amberMat.clone());
    fog.name = `headlightBlinker_${idx}`;
    fog.rotation.x = Math.PI / 2;
    fog.position.set(lx * 0.97, 0.53, 2.415);
    bodyGroup.add(fog);
  });

  // Prominent Wrap-Around Curved Front Bumper + Distinctive Endeavour Chin Skid Bash Plate
  const frontBumper = new THREE.Mesh(
    createWrapBumperGeometry(1.02, 0.22, 0.18, 0.075, 1),
    paintMat
  );
  frontBumper.name = 'frontBumper';
  frontBumper.position.set(0, 0.52, 2.35);
  frontBumper.castShadow = true;
  bodyGroup.add(frontBumper);

  const frontBashPlate = new THREE.Mesh(
    createWrapBumperGeometry(0.66, 0.15, 0.14, 0.04, 1),
    bashGuardMat
  );
  frontBashPlate.position.set(0, 0.42, 2.39);
  bodyGroup.add(frontBashPlate);

  const lowerGrille = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 0.17), glossBlackMat);
  lowerGrille.position.set(0, 0.52, 2.43);
  bodyGroup.add(lowerGrille);

  // Curved Wrap-Around Rear Bumper + Corner Horizontal Red Reflectors
  const rearBumper = new THREE.Mesh(
    createWrapBumperGeometry(1.02, 0.23, 0.17, 0.065, -1),
    paintMat
  );
  rearBumper.name = 'rearBumper';
  rearBumper.position.set(0, 0.50, -2.33);
  rearBumper.castShadow = true;
  bodyGroup.add(rearBumper);
  ctx.addVehicleSmokePool(bodyGroup, 1.18, 1.82);

  const rearSkid = new THREE.Mesh(
    createWrapBumperGeometry(0.63, 0.11, 0.13, 0.035, -1),
    bashGuardMat
  );
  rearSkid.position.set(0, 0.39, -2.35);
  bodyGroup.add(rearSkid);

  [-0.82, 0.82].forEach(rx => {
    const reflector = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.05), brakeMat);
    reflector.position.set(rx, 0.53, -2.42);
    reflector.rotation.y = -Math.sign(rx) * 0.14;
    bodyGroup.add(reflector);
  });

  // 7. Sculpted Smoked Wrap-Around LED Taillights, Connecting Garnish & Airfoil Tailgate Hatch
  [-0.78, 0.78].forEach((lx, idx) => {
    const side = Math.sign(lx);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.19, 0.14), smokedLensMat);
    housing.position.set(lx, 1.03, -2.31);
    housing.rotation.y = -side * 0.24;
    bodyGroup.add(housing);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.125, 0.145), brakeMat.clone());
    tl.name = `taillight_${idx}`;
    tl.position.set(lx, 1.03, -2.318);
    tl.rotation.y = -side * 0.24;
    bodyGroup.add(tl);

    // Bright C-shaped LED light-guide signature bars (top, outer edge, bottom)
    const sigTop = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.022, 0.028), ledRedSigMat);
    sigTop.position.set(lx, 1.08, -2.385);
    sigTop.rotation.y = -side * 0.24;
    bodyGroup.add(sigTop);

    const sigBot = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.022, 0.028), ledRedSigMat);
    sigBot.position.set(lx, 0.98, -2.385);
    sigBot.rotation.y = -side * 0.24;
    bodyGroup.add(sigBot);

    const sigSide = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.12, 0.028), ledRedSigMat);
    sigSide.position.set(lx + side * 0.21, 1.03, -2.355);
    sigSide.rotation.y = -side * 0.24;
    bodyGroup.add(sigSide);

    const reverseBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.032), reverseWhiteMat);
    reverseBar.position.set(lx - side * 0.06, 1.03, -2.388);
    reverseBar.rotation.y = -side * 0.24;
    bodyGroup.add(reverseBar);
  });

  // Gloss-black connecting tailgate bridge tying both taillights seamlessly across the rear
  const rearBridge = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.085, 0.05), glossBlackMat);
  rearBridge.position.set(0, 1.03, -2.36);
  bodyGroup.add(rearBridge);

  const plateMap: Record<EndeavourVariant, string> = {
    black: 'MH-43-SP',
    red: 'ED-772R',
    pearl: 'ED-901P'
  };
  const plateMat = ctx.addVehiclePlates(bodyGroup, plateMap[variant], [0, 0.60, 2.535], null);

  const trunkPivot = new THREE.Group();
  trunkPivot.name = 'trunkPivot';
  trunkPivot.position.set(0, roofY - 0.02, -1.98);

  // Dark ceramic frit rear window border frame + tinted flush liftgate glass
  const rearGlassFrame = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.64, 0.052), glossBlackMat);
  rearGlassFrame.position.set(0, -0.29, -0.158);
  rearGlassFrame.rotation.x = 0.46;
  trunkPivot.add(rearGlassFrame);

  const tailgateGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 0.056), glassTintMat);
  tailgateGlass.name = 'rearGlass';
  tailgateGlass.position.set(0, -0.29, -0.16);
  tailgateGlass.rotation.x = 0.46;
  trunkPivot.add(tailgateGlass);

  const rearWiper = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.024, 0.03), trimDarkMat);
  rearWiper.position.set(-0.08, -0.52, -0.305);
  rearWiper.rotation.z = 0.05;
  trunkPivot.add(rearWiper);

  trunkPivot.add(ctx.createCornerShards('rearShards', [
    { pos: [-0.60, -0.52, -0.26], rot: [-0.5, 0, -0.3] },
    { pos: [0.60, -0.52, -0.26], rot: [-0.5, 0, 0.3] },
    { pos: [-0.60, -0.12, -0.06], rot: [2.2, 0, 0.3] },
    { pos: [0.60, -0.12, -0.06], rot: [2.2, 0, -0.3] }
  ]));

  // Sculpted beveled liftgate panel (replaces flat rectangular box)
  const tailgatePanel = new THREE.Mesh(createSculptedTailgateGeo(1.76, 0.58), paintMat);
  tailgatePanel.position.set(0, -0.88, -0.32);
  tailgatePanel.castShadow = true;
  tailgatePanel.receiveShadow = true;
  trunkPivot.add(tailgatePanel);

  // Subtle recessed license-plate bezel cove
  const platePocket = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.20, 0.028), glossBlackMat);
  platePocket.position.set(0, -0.92, -0.375);
  trunkPivot.add(platePocket);

  // Wide chrome/gunmetal "ENDEAVOUR" tailgate garnish spear + crisp blue oval badge
  const tailgateGarnish = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.058, 0.048), accentTrimMat);
  tailgateGarnish.position.set(0, -0.75, -0.382);
  trunkPivot.add(tailgateGarnish);

  const rearEmblemRing = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.032, 18), chromeMat);
  rearEmblemRing.rotation.x = Math.PI / 2;
  rearEmblemRing.scale.set(1.50, 0.72, 1);
  rearEmblemRing.position.set(0, -0.64, -0.384);
  trunkPivot.add(rearEmblemRing);

  const rearEmblemCore = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.050, 0.036, 18), ovalBlueMat);
  rearEmblemCore.rotation.x = Math.PI / 2;
  rearEmblemCore.scale.set(1.44, 0.66, 1);
  rearEmblemCore.position.set(0, -0.64, -0.386);
  trunkPivot.add(rearEmblemCore);

  const tailgatePlate = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.14, 0.028), plateMat);
  tailgatePlate.position.set(0, -0.92, -0.39);
  trunkPivot.add(tailgatePlate);

  // Sleek Beveled Airfoil Roof Spoiler with recessed high-mount LED stop lamp
  const roofSpoiler = new THREE.Mesh(createAirfoilSpoilerGeo(1.56, 0.34), paintMat);
  roofSpoiler.position.set(0, 0.015, 0.02);
  roofSpoiler.castShadow = true;
  trunkPivot.add(roofSpoiler);

  const highStop = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.024, 0.045), ledRedSigMat);
  highStop.position.set(0, 0.04, -0.305);
  trunkPivot.add(highStop);

  bodyGroup.add(trunkPivot);

  // Sculpted beveled twin exhaust finishers inside lower skid diffuser
  [-0.68, 0.68].forEach(ex => {
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.014, 8, 16), isSport ? glossBlackMat : chromeMat);
    bezel.position.set(ex, 0.36, -2.47);
    bodyGroup.add(bezel);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.22, 12), trimDarkMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.36, -2.37);
    bodyGroup.add(pipe);
  });

  // 8. Soft Underbody Contact Shadow
  ctx.addVehicleUnderShadow(root, 2.45, 5.15);

  // 9. 4 Full-Size 10-Spoke Alloy Wheels (r = 0.44m, width = 0.30m)
  ctx.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
    trackHalfWidth: 1.05,
    halfWheelBase: halfWB,
    tireRadius: 0.44,
    tireWidth: 0.30,
    spokeCount: 10,
    coilColor: isSport ? 0xEF4444 : 0x38BDF8,
    rimMat: alloyRimMat
  });

  return root;
}

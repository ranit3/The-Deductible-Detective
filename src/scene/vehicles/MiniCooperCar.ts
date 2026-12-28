import * as THREE from 'three';
import { VehicleBuilderContext } from './VehicleContext';
import { Textures } from '../Textures';
import { createPillarBetween } from './VehicleSculpt';

export type MiniCooperVariant = 'sunny' | 'sage';

/**
 * Creates a smooth convex-crowned Mini Cooper roof shell with rounded eaves and tapered front/rear profile.
 */
function createMiniRoofGeometry(width: number, thickness: number, length: number): THREE.BufferGeometry {
  const nx = 16;
  const nz = 14;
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
    // Taper gently narrower toward windshield top (+1) and rear spoiler (-1)
    const frontTaper = v > 0 ? 1 - 0.065 * Math.pow(v, 1.6) : 1 - 0.045 * Math.pow(-v, 1.8);
    const x = u * hw * frontTaper;
    const z = v * hl * (1 - 0.03 * u * u);
    const crown = 0.038 * (1 - u * u * 0.82) * (1 - v * v * 0.52);
    const sideDrop = -0.024 * Math.pow(Math.abs(u), 2.5);
    const endDrop = -0.022 * Math.pow(Math.abs(v), 2.8);
    const y = (isBot ? -thickness : 0) + crown + sideDrop + endDrop;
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
  return geo;
}

/**
 * Builds the signature Mini Cooper curved clamshell bonnet that wraps smoothly down
 * over the front nose and fenders with twin subtle power bulges and zero boxy step.
 */
function createMiniClamshellHoodGeometry(
  hoodLen: number,
  cowlY: number,
  noseY: number,
  hoodWidth: number
): THREE.BufferGeometry {
  const nx = 20;
  const nz = 16;
  const thickness = 0.036;
  const halfW = hoodWidth * 0.5;
  const cols = nx + 1;
  const rows = nz + 1;
  const gridCount = cols * rows;

  const positions: number[] = [];
  const indices: number[] = [];

  const evalPt = (i: number, j: number, isBot: boolean): [number, number, number] => {
    const u = (i / nx) * 2 - 1; // -1 .. +1 across width
    const v = j / nz;           // 0 (cowl) .. 1 (front lip)
    const widthTaper = 1 - 0.16 * Math.pow(v, 1.85);
    const x = u * halfW * widthTaper;
    const cornerPullback = 0.075 * u * u * Math.pow(v, 1.35);
    const z = v * hoodLen - cornerPullback;

    const dropY = cowlY - noseY;
    const baseY = -dropY * Math.pow(v, 1.32); // Holds high & proud over the front axle, curves smoothly at nose!
    const crownArch = 0.042 * Math.sin(v * Math.PI);
    const noseWaterfall = v > 0.72 ? -0.078 * Math.pow((v - 0.72) / 0.28, 1.75) : 0;
    const clamshellWrap = -0.056 * Math.pow(Math.abs(u), 2.35) * (0.25 + 0.75 * (1 - 0.20 * v));
    const centerDome = 0.018 * Math.exp(-Math.pow(u / 0.48, 2)) * Math.sin(v * Math.PI);
    const twinRibs = 0.009 * Math.exp(-Math.pow((Math.abs(u) - 0.42) / 0.09, 2)) * Math.sin(v * Math.PI);
    const y = baseY + crownArch + noseWaterfall + clamshellWrap + centerDome + twinRibs - (isBot ? thickness : 0);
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
  return geo;
}

/**
 * Builds sculpted convex-tumblehome front fender or rear quarter flank skin with exact circular wheel-arch cutout.
 */
function createMiniFlankSkinGeometry(opts: {
  zStart: number;
  zEnd: number;
  yBottom: number;
  yTopFn: (z: number) => number;
  xProfileFn: (z: number, v: number) => number;
  archCenterZ: number;
  archCenterY: number;
  archRadius: number;
  sideSign: 1 | -1;
}): THREE.BufferGeometry {
  const { zStart, zEnd, yBottom, yTopFn, xProfileFn, archCenterZ, archCenterY, archRadius, sideSign } = opts;
  const nz = 26;
  const ny = 10;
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
      let archFlare = 0;
      if (Math.abs(dz) < archRadius) {
        const archY = archCenterY + Math.sqrt(Math.max(0, archRadius * archRadius - dz * dz));
        if (y < archY) y = archY;
        const prox = 1 - Math.abs(dz) / archRadius;
        archFlare = 0.028 * prox * Math.sin(v * Math.PI);
      }

      const x = sideSign * (xProfileFn(z, v) + archFlare);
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
  return geo;
}

/**
 * Builds sculpted curved outer door skin matching the exact tumblehome barrel profile of the flanks.
 */
function createMiniDoorSkinGeometry(doorLen: number, doorH: number, sideSign: 1 | -1): THREE.BufferGeometry {
  const nz = 14;
  const ny = 8;
  const cols = nz + 1;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    const y = 0.015 + (doorH - 0.02) * v;
    const barrel = 0.048 * Math.sin(v * Math.PI) - 0.024 * Math.pow(1 - v, 2) - 0.018 * Math.pow(v, 2);
    for (let i = 0; i <= nz; i++) {
      const u = i / nz;
      const z = -u * doorLen;
      const x = sideSign * (0.012 + barrel);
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
  return geo;
}

/**
 * Builds the iconic Mini Cooper ~218-degree beveled satin-black wheel arch eyebrow molding.
 */
function createMiniWheelArchGeometry(innerR: number, outerR: number, depth: number): THREE.BufferGeometry {
  const startAngle = -0.34;
  const endAngle = Math.PI + 0.34;
  const segs = 28;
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
    bevelThickness: 0.014,
    bevelSize: 0.011,
    bevelSegments: 2
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(Math.PI / 2);
  return geo;
}

/**
 * Builds a smoothly curved wrap-around bumper geometry with beveled edges.
 */
function createWrapBumperGeometry(
  halfWidth: number,
  height: number,
  depth: number,
  curvePullback: number,
  dirSign: 1 | -1
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = halfWidth - 0.03;
  const d = depth * 0.5;
  if (dirSign > 0) {
    shape.moveTo(-hw, -d);
    shape.quadraticCurveTo(-hw, d * 0.5, -hw * 0.80, d * 0.88);
    shape.quadraticCurveTo(0, d + curvePullback, hw * 0.80, d * 0.88);
    shape.quadraticCurveTo(hw, d * 0.5, hw, -d);
    shape.closePath();
  } else {
    shape.moveTo(-hw, d);
    shape.quadraticCurveTo(-hw, -d * 0.5, -hw * 0.80, -d * 0.88);
    shape.quadraticCurveTo(0, -d - curvePullback, hw * 0.80, -d * 0.88);
    shape.quadraticCurveTo(hw, -d * 0.5, hw, d);
    shape.closePath();
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.03, height - 0.03),
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 3
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, (height - 0.03) * 0.5, 0);
  return geo;
}

/**
 * Builds a gently curved automotive windshield glass pane that wraps smoothly into the A-pillars.
 */
function createCurvedWindshieldGeometry(
  zBot: number,
  yBot: number,
  zTop: number,
  yTop: number,
  halfWBot: number,
  halfWTop: number,
  bowSign: 1 | -1 = 1
): THREE.BufferGeometry {
  const nx = 14;
  const ny = 6;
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
      const bow = bowSign * 0.042 * (1 - u * u);
      positions.push(x, y, zBase + bow);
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
 * Builds a sculpted pleated convertible soft-top stack that sits neatly behind the rear headrests when open.
 */
function createFoldedSoftTopStackGeometry(width: number, depth: number): THREE.BufferGeometry {
  const nx = 16;
  const nz = 12;
  const cols = nx + 1;
  const rows = nz + 1;
  const gridCount = cols * rows;
  const hw = width * 0.5;
  const positions: number[] = [];
  const indices: number[] = [];

  const evalPt = (i: number, j: number, isBot: boolean): [number, number, number] => {
    const u = (i / nx) * 2 - 1;
    const v = j / nz; // 0 (front edge) .. 1 (rear edge)
    const x = u * hw * (1 - 0.08 * v * v);
    const z = -v * depth;
    const sideTuck = -0.032 * Math.pow(Math.abs(u), 2.2);
    const foldPleats = 0.016 * Math.abs(Math.sin(v * Math.PI * 3.0));
    const arch = 0.095 * Math.sin(Math.pow(v, 0.85) * Math.PI) * (1 - 0.18 * u * u);
    const y = isBot ? 0.0 : arch + foldPleats + sideTuck;
    return [x, Math.max(0, y), z];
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
      indices.push(a, b, d, b, c, d);
      const ba = botIdx(i, j), bb = botIdx(i + 1, j), bc = botIdx(i + 1, j + 1), bd = botIdx(i, j + 1);
      indices.push(ba, bd, bb, bb, bd, bc);
    }
  }
  for (let i = 0; i < nx; i++) {
    indices.push(topIdx(i, nz), topIdx(i + 1, nz), botIdx(i, nz), topIdx(i + 1, nz), botIdx(i + 1, nz), botIdx(i, nz));
    indices.push(topIdx(i, 0), botIdx(i, 0), topIdx(i + 1, 0), topIdx(i + 1, 0), botIdx(i, 0), botIdx(i + 1, 0));
  }
  for (let j = 0; j < nz; j++) {
    indices.push(topIdx(0, j), topIdx(0, j + 1), botIdx(0, j), topIdx(0, j + 1), botIdx(0, j + 1), botIdx(0, j));
    indices.push(topIdx(nx, j), botIdx(nx, j), topIdx(nx, j + 1), topIdx(nx, j + 1), botIdx(nx, j), botIdx(nx, j + 1));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted Mini Cooper S / Cabrio with curved clamshell bonnet, convex tumblehome flanks,
 * iconic sloped oval LED halo headlamps, hexagonal horizontal-slat grille, continuous wheel-arch trim,
 * side scuttles, detailed interior with roll-over hoops, and an articulated retractable convertible roof (`roofPivot`).
 */
export function createCarMiniCooper(
  ctx: VehicleBuilderContext,
  variant: MiniCooperVariant = 'sunny'
): THREE.Group {
  const root = new THREE.Group();

  const colorMap: Record<MiniCooperVariant, number> = {
    sunny: 0xEAB308, // Rich saturated Sunny / Volcanic Yellow (reads vividly under bright sky IBL)
    sage: 0x6B9382   // British Sage Green Metallic
  };

  const {
    trimDarkMat,
    glassTintMat,
    headlightMat,
    brakeMat,
    amberMat
  } = ctx.createVehicleMaterials(colorMap[variant]);

  // Physical automotive clearcoat paint with metallic flake micro-normal & roughness maps
  const miniFlake = Textures.createMetallicFlakeBumpTexture(8, 8);
  const miniTrimTex = Textures.createAutoTrimBumpTexture(6, 6);
  const miniFabric = Textures.createFabricTexture(4, 4);
  const miniLeather = Textures.createLeatherTexture(3, 3);
  const miniMetal = Textures.createBrushedMetalTexture(2, 2);

  const miniPaintNrm = Textures.createNormalMapFromTexture(miniFlake, 0.40);
  const miniPaintRgh = Textures.createRoughnessMapFromTexture(miniFlake, 0.22, 0.36, true);
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: colorMap[variant],
    roughness: miniPaintRgh ? 1.0 : 0.24,
    metalness: 0.38,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    reflectivity: 0.92,
    envMapIntensity: 1.48,
    ...(miniPaintNrm ? { normalMap: miniPaintNrm, normalScale: new THREE.Vector2(0.55, 0.55) } : {}),
    ...(miniPaintRgh ? { roughnessMap: miniPaintRgh } : {})
  });

  // Deep satin charcoal-black trim for wheel arches, rocker skirts & valences
  const miniTrimMat = Textures.buildPBRMaterial(
    { color: 0x151820, roughness: 0.62, metalness: 0.14 },
    miniTrimTex,
    { useAlbedo: false, normalStrength: 1.5, minRough: 0.56, maxRough: 0.84 }
  );

  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x0A0D14,
    roughness: 0.14,
    metalness: 0.30,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.45
  });

  // Closed roof finish: woven soft-top fabric on Sunny Convertible, glossy clearcoat white roof on Sage
  const roofMat = variant === 'sunny'
    ? Textures.buildPBRMaterial(
        { color: 0x15181F, roughness: 0.72, metalness: 0.06 },
        miniFabric,
        { normalStrength: 1.6, minRough: 0.68, maxRough: 0.92 }
      )
    : new THREE.MeshPhysicalMaterial({
        color: 0xF1F5F9,
        roughness: 0.18,
        metalness: 0.18,
        clearcoat: 0.95,
        clearcoatRoughness: 0.07,
        envMapIntensity: 1.38
      });

  const softTopFoldMat = Textures.buildPBRMaterial(
    { color: 0x15181F, roughness: 0.76, metalness: 0.05 },
    miniFabric,
    { normalStrength: 1.6, minRough: 0.70, maxRough: 0.94 }
  );

  const mirrorCapMat = variant === 'sunny' ? glossBlackMat : roofMat;

  const rimMat = Textures.buildPBRMaterial(
    {
      color: variant === 'sunny' ? 0x141821 : 0xD1D5DB,
      roughness: variant === 'sunny' ? 0.18 : 0.20,
      metalness: variant === 'sunny' ? 0.68 : 0.90
    },
    miniMetal,
    { normalStrength: 0.8, minRough: variant === 'sunny' ? 0.16 : 0.14, maxRough: variant === 'sunny' ? 0.32 : 0.30 }
  );

  const drlHaloMat = new THREE.MeshStandardMaterial({
    color: 0xFFFFFF,
    emissive: 0xF8FAFC,
    emissiveIntensity: 1.55,
    roughness: 0.12
  });

  const badgeRedMat = new THREE.MeshStandardMaterial({
    color: 0xDC2626,
    emissive: 0x991B1B,
    emissiveIntensity: 0.35,
    roughness: 0.25
  });

  const reverseWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xF8FAFC,
    emissive: 0xE2E8F0,
    emissiveIntensity: 0.35,
    roughness: 0.18
  });

  const leatherSeatMat = Textures.buildPBRMaterial(
    { color: 0x1E232D, roughness: 0.56, metalness: 0.06 },
    miniLeather,
    { normalStrength: 1.5, minRough: 0.48, maxRough: 0.76 }
  );
  const leatherBolsterMat = Textures.buildPBRMaterial(
    { color: 0x12151C, roughness: 0.62, metalness: 0.08 },
    miniLeather,
    { normalStrength: 1.5, minRough: 0.52, maxRough: 0.80 }
  );
  const brushedAlumMat = Textures.buildPBRMaterial(
    { color: 0xCBD5E1, roughness: 0.26, metalness: 0.82 },
    miniMetal,
    { normalStrength: 0.9, minRough: 0.18, maxRough: 0.36 }
  );

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'carBody';
  root.add(bodyGroup);

  const halfWB = 1.22;
  const wheelR = 0.34;
  const trackHalfWidth = 0.785;
  const doorFrontZ = 0.62;
  const doorRearZ = -0.56;
  const doorLen = doorFrontZ - doorRearZ;
  const sillBottomY = 0.20;
  const sillTopY = 0.235;
  const beltY = 0.83;
  const roofY = 1.37;
  const outerX = 0.825;
  const roofHalfWidth = 0.615;

  // --- 1. CENTRAL STRUCTURAL FRONT & REAR CORES + SCULPTED CONVEX BODY FLANK SKINS ---
  // Full proud F56 Mini front core seals completely behind fenders, clamshell hood & headlights (zero hollow gap!)
  const lowerFrontShape = new THREE.Shape();
  lowerFrontShape.moveTo(1.88, sillBottomY);
  lowerFrontShape.quadraticCurveTo(1.96, 0.30, 1.94, 0.50);
  lowerFrontShape.quadraticCurveTo(1.90, 0.64, 1.72, 0.69);
  lowerFrontShape.quadraticCurveTo(1.38, 0.79, 0.62, beltY - 0.01);
  lowerFrontShape.lineTo(0.62, sillBottomY);
  lowerFrontShape.lineTo(0.82, sillBottomY);
  lowerFrontShape.absarc(halfWB, 0.33, wheelR + 0.045, Math.PI, 0, true);
  lowerFrontShape.lineTo(1.88, sillBottomY);

  // Low-floor rear passenger/boot tub (keeps rear windows & cabin open with NO solid green wall behind seats!)
  const lowerRearShape = new THREE.Shape();
  lowerRearShape.moveTo(-0.56, 0.48);
  lowerRearShape.lineTo(-1.46, 0.48);
  lowerRearShape.lineTo(-1.54, beltY - 0.04);
  lowerRearShape.lineTo(-1.66, 0.74);
  lowerRearShape.lineTo(-1.74, 0.44);
  lowerRearShape.quadraticCurveTo(-1.80, 0.34, -1.76, 0.22);
  lowerRearShape.lineTo(-1.60, sillBottomY);
  lowerRearShape.absarc(-halfWB, 0.33, wheelR + 0.045, Math.PI, 0, true);
  lowerRearShape.lineTo(-0.56, sillBottomY);
  lowerRearShape.closePath();

  [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.46,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.035,
      bevelSegments: 3,
      curveSegments: 20
    });
    geo.translate(0, 0, -0.73);
    const mesh = new THREE.Mesh(geo, paintMat);
    mesh.name = idx === 0 ? 'frontClip' : 'rearClip';
    mesh.rotation.y = -Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bodyGroup.add(mesh);
  });

  // Sculpted convex front fender & rear quarter panel skins (full muscular F56 shoulder over front axle!)
  ([-1, 1] as const).forEach(sideSign => {
    const frontFlank = new THREE.Mesh(
      createMiniFlankSkinGeometry({
        zStart: doorFrontZ,
        zEnd: 1.94,
        yBottom: sillBottomY + 0.015,
        yTopFn: (z) => {
          if (z <= 1.28) return beltY; // Proud high shoulder level across entire front wheel arch!
          const t = Math.max(0, Math.min(1, (z - 1.28) / (1.94 - 1.28)));
          return beltY - 0.19 * Math.pow(t, 1.55);
        },
        xProfileFn: (z, v) => {
          const barrel = 0.048 * Math.sin(v * Math.PI) - 0.024 * Math.pow(1 - v, 2) - 0.018 * Math.pow(v, 2);
          const noseTaper = z > 1.52 ? -0.095 * Math.pow((z - 1.52) / 0.42, 1.55) : 0;
          return outerX + barrel + noseTaper;
        },
        archCenterZ: halfWB,
        archCenterY: 0.33,
        archRadius: wheelR + 0.055,
        sideSign
      }),
      paintMat
    );
    frontFlank.castShadow = true;
    frontFlank.receiveShadow = true;
    bodyGroup.add(frontFlank);

    const rearFlank = new THREE.Mesh(
      createMiniFlankSkinGeometry({
        zStart: -1.78,
        zEnd: doorRearZ,
        yBottom: sillBottomY + 0.015,
        yTopFn: (z) => {
          if (z >= -1.36) return beltY;
          const t = (-1.36 - z) / 0.42;
          return beltY - 0.11 * Math.pow(t, 1.5);
        },
        xProfileFn: (z, v) => {
          const barrel = 0.048 * Math.sin(v * Math.PI) - 0.024 * Math.pow(1 - v, 2) - 0.018 * Math.pow(v, 2);
          const tailTaper = z < -1.36 ? -0.11 * Math.pow((-1.36 - z) / 0.42, 1.60) : 0;
          return outerX + barrel + tailTaper;
        },
        archCenterZ: -halfWB,
        archCenterY: 0.33,
        archRadius: wheelR + 0.055,
        sideSign
      }),
      paintMat
    );
    rearFlank.castShadow = true;
    rearFlank.receiveShadow = true;
    bodyGroup.add(rearFlank);
  });

  // --- 2. COCKPIT TUB, SILLS & DETAILED MINI INTERIOR CABIN (visible when roof opens!) ---
  ctx.buildCockpitTubAndSills(bodyGroup, paintMat, trimDarkMat, {
    doorFrontZ,
    doorRearZ,
    bodyWidth: 1.62,
    sillBottomY,
    beltY,
    seatX: 0.31
  });

  // Sculpted front sport bucket seats (bolsters + headrests)
  [-0.31, 0.31].forEach(sx => {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.44), leatherSeatMat);
    cushion.position.set(sx, 0.39, 0.06);
    bodyGroup.add(cushion);

    [-0.19, 0.19].forEach(bx => {
      const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.42), leatherBolsterMat);
      bolster.position.set(sx + bx, 0.42, 0.06);
      bodyGroup.add(bolster);
    });

    const back = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.12), leatherSeatMat);
    back.rotation.x = -0.18;
    back.position.set(sx, 0.68, -0.14);
    bodyGroup.add(back);

    [-0.18, 0.18].forEach(bx => {
      const sideB = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.44, 0.15), leatherBolsterMat);
      sideB.rotation.x = -0.18;
      sideB.position.set(sx + bx, 0.68, -0.12);
      bodyGroup.add(sideB);
    });

    [-0.07, 0.07].forEach(px => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.10, 6), ctx.metalChrome);
      post.position.set(sx + px, 0.94, -0.20);
      bodyGroup.add(post);
    });

    const hRest = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.095), leatherBolsterMat);
    hRest.rotation.x = -0.12;
    hRest.position.set(sx, 1.03, -0.21);
    bodyGroup.add(hRest);
  });

  // Rear bench seat, headrests & convertible twin brushed-aluminum roll-over hoops
  const rearCushion = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.16, 0.42), leatherSeatMat);
  rearCushion.position.set(0, 0.38, -0.66);
  bodyGroup.add(rearCushion);
  const rearBack = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.42, 0.13), leatherSeatMat);
  rearBack.rotation.x = -0.22;
  rearBack.position.set(0, 0.63, -0.86);
  bodyGroup.add(rearBack);

  [-0.34, 0.34].forEach(hx => {
    const rRest = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.14, 0.09), leatherBolsterMat);
    rRest.position.set(hx, 0.89, -0.92);
    bodyGroup.add(rRest);

    // Convertible safety roll-over hoop behind rear headrests
    const rollHoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.022, 8, 16, Math.PI),
      brushedAlumMat
    );
    rollHoop.position.set(hx, 0.86, -1.00);
    bodyGroup.add(rollHoop);
  });

  // Rear luggage boot floor (visible when tailgate opens)
  const bootFloor = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.06, 0.46), leatherBolsterMat);
  bootFloor.position.set(0, 0.44, -1.44);
  bodyGroup.add(bootFloor);

  // Sculpted Mini Dashboard, Iconic Circular Center OLED Gauge & 3-Spoke Steering Wheel
  const dashUpper = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 0.32), leatherBolsterMat);
  dashUpper.position.set(0, 0.82, 0.56);
  bodyGroup.add(dashUpper);

  const dashTrim = new THREE.Mesh(new THREE.BoxGeometry(1.40, 0.04, 0.03), brushedAlumMat);
  dashTrim.position.set(0, 0.76, 0.42);
  bodyGroup.add(dashTrim);

  const dashBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.035, 24), glossBlackMat);
  dashBezel.rotation.x = Math.PI / 2 - 0.18;
  dashBezel.position.set(0, 0.79, 0.44);
  bodyGroup.add(dashBezel);

  const dashRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.008, 8, 24), brushedAlumMat);
  dashRing.rotation.x = -0.18;
  dashRing.position.set(0, 0.795, 0.422);
  bodyGroup.add(dashRing);

  const dashScreen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.122, 0.122, 0.038, 24),
    new THREE.MeshStandardMaterial({
      color: 0x0EA5E9,
      emissive: 0x0284C7,
      emissiveIntensity: 0.75,
      roughness: 0.12
    })
  );
  dashScreen.rotation.x = Math.PI / 2 - 0.18;
  dashScreen.position.set(0, 0.79, 0.44);
  bodyGroup.add(dashScreen);

  // Driver gauge pod & 3-spoke steering wheel
  const driverPod = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.04, 16), glossBlackMat);
  driverPod.rotation.x = Math.PI / 2 - 0.15;
  driverPod.position.set(0.31, 0.82, 0.44);
  bodyGroup.add(driverPod);

  const steerGroup = new THREE.Group();
  steerGroup.position.set(0.31, 0.84, 0.34);
  steerGroup.rotation.x = -0.40;
  const steerRim = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.021, 8, 18), leatherBolsterMat);
  steerGroup.add(steerRim);
  const steerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.032, 12), leatherBolsterMat);
  steerHub.rotation.x = Math.PI / 2;
  steerGroup.add(steerHub);
  [-0.08, 0.08].forEach(sx => {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.016), brushedAlumMat);
    spoke.position.set(sx, 0, 0);
    steerGroup.add(spoke);
  });
  const botSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.09, 0.016), brushedAlumMat);
  botSpoke.position.set(0, -0.08, 0);
  steerGroup.add(botSpoke);
  bodyGroup.add(steerGroup);

  // --- 3. CONTINUOUS SATIN-BLACK WHEEL ARCH EYEBROWS, ROCKER SKIRTS, CHIN APRON & BELTLINE TRIM ---
  const archGeo = createMiniWheelArchGeometry(wheelR + 0.036, wheelR + 0.098, 0.068);
  [-halfWB, halfWB].forEach(wz => {
    const wellLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelR + 0.048, wheelR + 0.048, 1.56, 22, 1, false, 0, Math.PI),
      trimDarkMat
    );
    wellLiner.rotation.z = Math.PI / 2;
    wellLiner.position.set(0, 0.33, wz);
    bodyGroup.add(wellLiner);

    [-0.818, 0.818].forEach(wx => {
      const flare = new THREE.Mesh(archGeo, miniTrimMat);
      flare.position.set(wx, 0.33, wz);
      flare.castShadow = true;
      bodyGroup.add(flare);
    });
  });

  // Lower black side rocker skirts connecting front & rear wheel arches smoothly
  [-0.818, 0.818].forEach(sx => {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 1.66), miniTrimMat);
    skirt.position.set(sx, 0.21, 0);
    skirt.castShadow = true;
    bodyGroup.add(skirt);

    // Chrome/gloss beltline finisher along rear quarter
    const rearBelt = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, 0.022, 1.06),
      variant === 'sunny' ? glossBlackMat : ctx.metalChrome
    );
    rearBelt.position.set(sx - Math.sign(sx) * 0.012, beltY + 0.005, -1.08);
    bodyGroup.add(rearBelt);

    // Signature Mini side scuttle repeater vent behind front wheel arch
    const sign = Math.sign(sx);
    const scuttleBase = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.068, 0.16), glossBlackMat);
    scuttleBase.position.set(sx + sign * 0.018, 0.72, 0.74);
    scuttleBase.rotation.z = -sign * 0.08;
    bodyGroup.add(scuttleBase);

    const scuttleAmber = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.026, 0.065), amberMat);
    scuttleAmber.position.set(sx + sign * 0.019, 0.72, 0.75);
    bodyGroup.add(scuttleAmber);
  });

  // Wrap-around curved front & rear painted bumper beams + lower black aprons
  const frontBumper = new THREE.Mesh(
    createWrapBumperGeometry(0.80, 0.25, 0.22, 0.085, 1),
    paintMat
  );
  frontBumper.name = 'frontBumper';
  frontBumper.position.set(0, 0.35, 1.88);
  frontBumper.castShadow = true;
  bodyGroup.add(frontBumper);

  const frontChinApron = new THREE.Mesh(
    createWrapBumperGeometry(0.81, 0.078, 0.21, 0.072, 1),
    miniTrimMat
  );
  frontChinApron.position.set(0, 0.205, 1.89);
  bodyGroup.add(frontChinApron);

  const rearBumper = new THREE.Mesh(
    createWrapBumperGeometry(0.76, 0.21, 0.17, 0.065, -1),
    paintMat
  );
  rearBumper.name = 'rearBumper';
  rearBumper.position.set(0, 0.34, -1.74);
  rearBumper.castShadow = true;
  bodyGroup.add(rearBumper);

  const rearDiffuserApron = new THREE.Mesh(
    createWrapBumperGeometry(0.76, 0.095, 0.16, 0.055, -1),
    miniTrimMat
  );
  rearDiffuserApron.position.set(0, 0.22, -1.75);
  bodyGroup.add(rearDiffuserApron);

  // Rear corner red reflectors & twin center chrome exhaust tips
  [-0.56, 0.56].forEach(rx => {
    const refl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.032, 0.03), brakeMat);
    refl.position.set(rx, 0.29, -1.815);
    refl.rotation.y = -Math.sign(rx) * 0.18;
    bodyGroup.add(refl);
  });

  [-0.062, 0.062].forEach(ex => {
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.11, 14), ctx.metalChrome);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(ex, 0.22, -1.825);
    bodyGroup.add(tip);

    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.115, 12), trimDarkMat);
    bore.rotation.x = Math.PI / 2;
    bore.position.set(ex, 0.22, -1.827);
    bodyGroup.add(bore);
  });

  // --- 4. HINGED SCULPTED FRAMELESS MINI DOORS & AERO MIRRORS ---
  const doorH = beltY - sillTopY;
  const glassH = roofY - beltY;
  const tiltRad = Math.atan2(outerX - roofHalfWidth - 0.02, glassH);

  const winShape = new THREE.Shape();
  winShape.moveTo(-0.02, 0);
  winShape.lineTo(-0.36, glassH - 0.01);
  winShape.lineTo(-doorLen + 0.02, glassH - 0.01);
  winShape.lineTo(-doorLen + 0.02, 0);
  winShape.closePath();

  const winGeo = new THREE.ExtrudeGeometry(winShape, { depth: 0.024, bevelEnabled: false });
  winGeo.translate(0, 0, -0.012);

  const doorSides: Array<{ name: 'doorFL' | 'doorFR'; sign: 1 | -1 }> = [
    { name: 'doorFL', sign: 1 },
    { name: 'doorFR', sign: -1 }
  ];

  doorSides.forEach(({ name, sign }) => {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(sign * outerX, sillTopY, doorFrontZ);

    // Sculpted convex outer door skin matching front/rear flank curvature seamlessly
    const outerSkin = new THREE.Mesh(createMiniDoorSkinGeometry(doorLen, doorH, sign), paintMat);
    outerSkin.castShadow = true;
    outerSkin.receiveShadow = true;
    pivot.add(outerSkin);

    // Inner structural door frame, dark card & Mini oval door armrest
    const innerCard = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, doorH - 0.04, doorLen - 0.04),
      leatherBolsterMat
    );
    innerCard.position.set(-sign * 0.032, doorH * 0.5, -doorLen * 0.5);
    pivot.add(innerCard);

    const armrest = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, 0.055, doorLen * 0.50),
      leatherSeatMat
    );
    armrest.position.set(-sign * 0.062, doorH * 0.54, -doorLen * 0.52);
    pivot.add(armrest);

    // Lower satin-black rocker trim strip on bottom of door
    const doorSkirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.045, doorLen - 0.01),
      miniTrimMat
    );
    doorSkirt.position.set(sign * 0.004, 0.02, -doorLen * 0.5);
    pivot.add(doorSkirt);

    // Continuous beltline trim along top of door
    const beltTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 0.022, doorLen),
      variant === 'sunny' ? glossBlackMat : ctx.metalChrome
    );
    beltTrim.position.set(-sign * 0.002, doorH + 0.004, -doorLen * 0.5);
    pivot.add(beltTrim);

    // Sculpted chrome/gloss Mini pull door handle
    const handleMat = variant === 'sunny' ? glossBlackMat : ctx.metalChrome;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.036, 0.155), handleMat);
    handle.position.set(sign * 0.048, doorH - 0.11, -doorLen + 0.19);
    pivot.add(handle);

    // Frameless Door Glass (rolls down cleanly when convertible roof opens)
    const windowDrop = new THREE.Group();
    windowDrop.name = 'doorWindowDrop';
    windowDrop.position.set(-sign * 0.012, doorH, 0);

    const windowHolder = new THREE.Group();
    windowHolder.rotation.z = sign * tiltRad;

    const glassPane = new THREE.Mesh(winGeo, glassTintMat.clone());
    glassPane.name = name === 'doorFL' ? 'doorFLGlass' : 'doorFRGlass';
    glassPane.rotation.y = -Math.PI / 2;
    windowHolder.add(glassPane);

    const doorShards = ctx.createCornerShards(
      name === 'doorFL' ? 'doorFLShards' : 'doorFRShards',
      [
        { pos: [0, 0.05, -0.14], rot: [0.3, 0, 0.15] },
        { pos: [0, 0.05, -doorLen + 0.14], rot: [-0.3, 0, -0.15] },
        { pos: [0, glassH - 0.07, -doorLen + 0.12], rot: [-2.4, 0, 0.15] }
      ]
    );
    windowHolder.add(doorShards);

    windowDrop.add(windowHolder);
    pivot.add(windowDrop);

    // Iconic Mini rounded teardrop wing mirror on gloss-black stalk
    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.045), glossBlackMat);
    mirrorStem.position.set(sign * 0.055, doorH + 0.038, -0.14);
    mirrorStem.rotation.z = sign * 0.18;
    pivot.add(mirrorStem);

    const mirrorCap = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 12), mirrorCapMat);
    mirrorCap.scale.set(1.15, 0.85, 1.25);
    mirrorCap.position.set(sign * 0.135, doorH + 0.07, -0.16);
    mirrorCap.castShadow = true;
    pivot.add(mirrorCap);

    bodyGroup.add(pivot);
  });

  // Circular Fuel Filler Cap with dark recessed ring on right rear quarter panel
  const fuelRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.068, 0.008, 6, 18),
    glossBlackMat
  );
  fuelRing.rotation.y = Math.PI / 2;
  fuelRing.position.set(outerX + 0.021, 0.72, -1.04);
  bodyGroup.add(fuelRing);
  const fuelCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.062, 0.016, 18),
    variant === 'sunny' ? paintMat : ctx.metalChrome
  );
  fuelCap.rotation.z = Math.PI / 2;
  fuelCap.position.set(outerX + 0.018, 0.72, -1.04);
  bodyGroup.add(fuelCap);

  // --- 5. ENGINE BAY & TRUE PROUD F56 CLAMSHELL CURVED HOOD (`hoodPivot`) ---
  const cowlZ = 0.72;
  const cowlY = 0.84;
  const noseZ = 1.94;
  const noseY = 0.64;
  const hoodLen = noseZ - cowlZ; // Generous 1.22m bold Mini Cooper bonnet!
  const bayFloorY = 0.40;
  const bayMidZ = 0.5 * (cowlZ + noseZ);

  const bayPan = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.04, hoodLen - 0.12), trimDarkMat);
  bayPan.name = 'engineBayPan';
  bayPan.position.set(0, bayFloorY, bayMidZ - 0.04);
  bodyGroup.add(bayPan);

  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.085, 0.40), ctx.metalIron);
  engineBlock.name = 'engineBlock';
  engineBlock.position.set(0, bayFloorY + 0.055, bayMidZ - 0.06);
  bodyGroup.add(engineBlock);

  const valveCover = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.028, 0.30), ctx.metalChrome);
  valveCover.name = 'engineValveCover';
  valveCover.position.set(0, bayFloorY + 0.11, bayMidZ - 0.06);
  bodyGroup.add(valveCover);

  const oilCap = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.018, 8), ctx.brass);
  oilCap.name = 'engineOilCap';
  oilCap.position.set(0.08, bayFloorY + 0.132, bayMidZ + 0.02);
  bodyGroup.add(oilCap);

  const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.05), trimDarkMat);
  radiator.name = 'engineRadiator';
  radiator.position.set(0, bayFloorY + 0.055, noseZ - 0.18);
  bodyGroup.add(radiator);

  const battery = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.085, 0.14), trimDarkMat);
  battery.name = 'engineBattery';
  battery.position.set(-0.36, bayFloorY + 0.055, cowlZ + 0.18);
  bodyGroup.add(battery);

  const hoodPivot = new THREE.Group();
  hoodPivot.name = 'hoodPivot';
  hoodPivot.position.set(0, cowlY, cowlZ);

  const hoodPanel = new THREE.Mesh(
    createMiniClamshellHoodGeometry(hoodLen, cowlY, noseY, 1.62),
    paintMat
  );
  hoodPanel.name = 'hoodPanel';
  hoodPanel.castShadow = true;
  hoodPanel.receiveShadow = true;
  hoodPivot.add(hoodPanel);

  // Twin black windshield cowl air-intake vents at base of hood (signature Mini detail!)
  [-0.33, 0.33].forEach(vx => {
    const cowlVent = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.018, 0.075), miniTrimMat);
    cowlVent.position.set(vx, 0.002, 0.075);
    cowlVent.rotation.x = 0.22;
    hoodPivot.add(cowlVent);
  });

  // Winged MINI hood emblem right above the front nose lip
  const emblemCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.014, 16), ctx.metalChrome);
  emblemCenter.rotation.x = Math.PI / 2 - 0.36;
  emblemCenter.position.set(0, noseY - cowlY - 0.015, hoodLen - 0.06);
  hoodPivot.add(emblemCenter);

  const emblemWings = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.014, 0.012), ctx.metalChrome);
  emblemWings.rotation.x = -0.36;
  emblemWings.position.set(0, noseY - cowlY - 0.015, hoodLen - 0.06);
  hoodPivot.add(emblemWings);

  bodyGroup.add(hoodPivot);

  // --- 6. SIGNATURE MINI FRONT FASCIA (Hexagonal Honeycomb Grille, Recessed Oval LED Halos, Fog Pods) ---
  // Proudly mounted at z=1.935 so the dark honeycomb mesh sits cleanly IN FRONT of the curved bumper face
  // with zero yellow bumper bleed-through!
  const grilleMeshTex = Textures.createGrilleMeshTexture(5, 2);
  const grilleCoreOpts: THREE.MeshStandardMaterialParameters = {
    color: grilleMeshTex ? 0xFFFFFF : 0x0A0E14,
    roughness: 0.72,
    metalness: 0.25
  };
  if (grilleMeshTex) grilleCoreOpts.map = grilleMeshTex;
  const grilleCoreMat = new THREE.MeshStandardMaterial(grilleCoreOpts);

  const grilleGroup = new THREE.Group();
  grilleGroup.position.set(0, 0.495, 2.025);
  grilleGroup.rotation.x = -0.06;
  grilleGroup.scale.set(0.98, 0.80, 1.0);

  const hexOuter = new THREE.Shape();
  hexOuter.moveTo(-0.41, 0.112);
  hexOuter.lineTo(0.41, 0.112);
  hexOuter.lineTo(0.47, 0.0);
  hexOuter.lineTo(0.38, -0.112);
  hexOuter.lineTo(-0.38, -0.112);
  hexOuter.lineTo(-0.47, 0.0);
  hexOuter.closePath();

  const hexHole = new THREE.Path();
  hexHole.moveTo(-0.365, 0.084);
  hexHole.lineTo(0.365, 0.084);
  hexHole.lineTo(0.418, 0.0);
  hexHole.lineTo(0.335, -0.084);
  hexHole.lineTo(-0.335, -0.084);
  hexHole.lineTo(-0.418, 0.0);
  hexHole.closePath();
  hexOuter.holes.push(hexHole);

  const grilleBackingShape = new THREE.Shape();
  grilleBackingShape.moveTo(-0.39, 0.095);
  grilleBackingShape.lineTo(0.39, 0.095);
  grilleBackingShape.lineTo(0.44, 0.0);
  grilleBackingShape.lineTo(0.36, -0.095);
  grilleBackingShape.lineTo(-0.36, -0.095);
  grilleBackingShape.lineTo(-0.44, 0.0);
  grilleBackingShape.closePath();

  const grilleBacking = new THREE.Mesh(
    new THREE.ExtrudeGeometry(grilleBackingShape, { depth: 0.055, bevelEnabled: false }),
    grilleCoreMat
  );
  grilleBacking.position.z = -0.025;
  grilleGroup.add(grilleBacking);

  const grilleRing = new THREE.Mesh(
    new THREE.ExtrudeGeometry(hexOuter, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.011,
      bevelSize: 0.009,
      bevelSegments: 2
    }),
    variant === 'sunny' ? glossBlackMat : ctx.metalChrome
  );
  grilleRing.position.z = -0.006;
  grilleGroup.add(grilleRing);

  // Horizontal grille slats (chrome on Sage; glossy black slats + red S badge on Sunny)
  if (variant === 'sunny') {
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.048, 0.052), glossBlackMat);
    midBar.position.set(0, -0.005, 0.026);
    grilleGroup.add(midBar);

    const upperSlat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.014, 0.045), glossBlackMat);
    upperSlat.position.set(0, 0.052, 0.028);
    grilleGroup.add(upperSlat);

    const sBadge = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.036, 0.018), badgeRedMat);
    sBadge.position.set(0.24, 0.052, 0.052);
    grilleGroup.add(sBadge);
  } else {
    [-0.045, 0.0, 0.045].forEach((sy, idx) => {
      const slatW = idx === 1 ? 0.82 : 0.74;
      const slat = new THREE.Mesh(new THREE.BoxGeometry(slatW, 0.016, 0.046), ctx.metalChrome);
      slat.position.set(0, sy, 0.028);
      grilleGroup.add(slat);
    });
  }
  bodyGroup.add(grilleGroup);

  // Lower bumper air intake grille & lip (flush proud of bumper apron)
  const lowerMouth = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.088, 0.075), grilleCoreMat);
  lowerMouth.position.set(0, 0.258, 2.005);
  bodyGroup.add(lowerMouth);

  const lowerMouthLip = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 0.016, 0.08),
    variant === 'sunny' ? glossBlackMat : ctx.metalChrome
  );
  lowerMouthLip.position.set(0, 0.214, 2.010);
  bodyGroup.add(lowerMouthLip);

  // Iconic Sloped Oval Mini Cooper LED Halo Headlights (nested solidly INSIDE clamshell fender corners!)
  ([-0.555, 0.555] as const).forEach((lx, idx) => {
    const side = Math.sign(lx);

    // Chrome oval outer ring bezel seated flush into the front fender curve
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.018, 10, 26), ctx.metalChrome);
    bezel.name = `headlightBezel_${idx}`;
    bezel.position.set(lx, 0.675, 1.815);
    bezel.rotation.set(-0.36, side * 0.26, 0);
    bezel.scale.set(0.92, 1.14, 1.0);
    bodyGroup.add(bezel);

    // Deep dark recessed headlamp bowl tucked cleanly INSIDE the fender body (zero floating stalks!)
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.104, 0.11, 22), glossBlackMat);
    bowl.position.set(lx - side * 0.014, 0.660, 1.775);
    bowl.rotation.set(Math.PI / 2 - 0.36, 0, -side * 0.26);
    bowl.scale.set(0.91, 1.0, 1.12);
    bodyGroup.add(bowl);

    // Glowing white circular LED DRL halo ring
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.011, 8, 24), drlHaloMat);
    halo.position.set(lx + side * 0.002, 0.680, 1.825);
    halo.rotation.set(-0.36, side * 0.26, 0);
    halo.scale.set(0.92, 1.12, 1.0);
    bodyGroup.add(halo);

    // Central projector LED lamp (`headlight_0` / `headlight_1`)
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 12), headlightMat.clone());
    lamp.name = `headlight_${idx}`;
    lamp.position.set(lx + side * 0.004, 0.680, 1.832);
    lamp.scale.set(1.0, 1.0, 0.55);
    bodyGroup.add(lamp);

    // Lower bumper corner fog / blinker pod (`headlightBlinker_0` / `headlightBlinker_1`)
    const fogHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.06, 14), glossBlackMat);
    fogHousing.rotation.x = Math.PI / 2;
    fogHousing.rotation.z = -side * 0.24;
    fogHousing.position.set(lx * 1.02, 0.28, 1.945);
    bodyGroup.add(fogHousing);

    const fogLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.066, 12), amberMat.clone());
    fogLamp.name = `headlightBlinker_${idx}`;
    fogLamp.rotation.x = Math.PI / 2;
    fogLamp.rotation.z = -side * 0.24;
    fogLamp.position.set(lx * 1.02, 0.28, 1.950);
    bodyGroup.add(fogLamp);
  });

  // --- 7. PERMANENT RAKING WINDSHIELD, GLOSS-BLACK A-PILLARS & INTERIOR MIRROR ---
  const windshield = new THREE.Mesh(
    createCurvedWindshieldGeometry(0.72, beltY, 0.24, roofY, 0.64, 0.57),
    glassTintMat.clone()
  );
  windshield.name = 'windshieldGlass';
  (windshield.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  bodyGroup.add(windshield);

  bodyGroup.add(ctx.createCornerShards('windshieldShards', [
    { pos: [-0.48, beltY + 0.08, 0.68], rot: [0.6, 0, -0.3] },
    { pos: [0.48, beltY + 0.08, 0.68], rot: [0.6, 0, 0.3] },
    { pos: [-0.44, roofY - 0.08, 0.32], rot: [-2.4, 0, 0.3] },
    { pos: [0.44, roofY - 0.08, 0.32], rot: [-2.4, 0, -0.3] }
  ]));

  // Gloss-black A-pillars connecting beltline corners straight underneath roof header bar (zero gaps!)
  [-1, 1].forEach(side => {
    const aPillar = createPillarBetween(
      [side * 0.72, beltY - 0.02, 0.70],
      [side * 0.57, roofY - 0.015, 0.25],
      0.064,
      0.068,
      glossBlackMat,
      'aPillar'
    );
    bodyGroup.add(aPillar);
  });

  const headerRail = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.045, 0.075), glossBlackMat);
  headerRail.position.set(0, roofY - 0.01, 0.25);
  headerRail.castShadow = true;
  bodyGroup.add(headerRail);

  const rearViewMirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.048, 0.028), glossBlackMat);
  rearViewMirror.position.set(0, roofY - 0.075, 0.34);
  bodyGroup.add(rearViewMirror);

  // --- 8. RETRACTABLE CONVERTIBLE / FLOATING ROOF (`roofPivot`) & REAR GREENHOUSE ---
  // `roofPivot` slides backward & tilts when open (preserving all DrivableCar & test invariants),
  // while `roofCanopy` and `roofRearGreenhouse` tuck neatly into `roofFoldedStack` on the rear deck!
  const roofPivot = new THREE.Group();
  roofPivot.name = 'roofPivot';
  roofPivot.position.set(0, roofY + 0.015, 0.18);
  bodyGroup.add(roofPivot);

  const roofCanopy = new THREE.Group();
  roofCanopy.name = 'roofCanopy';
  roofPivot.add(roofCanopy);

  const roofCap = new THREE.Mesh(createMiniRoofGeometry(1.24, 0.045, 1.40), roofMat);
  roofCap.name = 'roofCap';
  roofCap.position.set(0, 0.01, -0.54);
  roofCap.castShadow = true;
  roofCap.receiveShadow = true;
  roofCanopy.add(roofCap);

  if (variant === 'sunny') {
    // Subtle convertible soft-top transverse tension bows
    [-0.22, -0.58, -0.92].forEach(bz => {
      const bow = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.012, 0.032), glossBlackMat);
      bow.position.set(0, 0.035, bz);
      roofCanopy.add(bow);
    });
  } else {
    // Dual-pane panoramic glass sunroof sitting cleanly ABOVE roofCap crown (ZERO Z-fighting!)
    const panoFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.018, 0.96), glossBlackMat);
    panoFrame.position.set(0, 0.046, -0.46);
    roofCanopy.add(panoFrame);

    const panoGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.014, 0.88),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.62, transparent: true, opacity: 0.86 })
    );
    panoGlass.position.set(0, 0.052, -0.46);
    roofCanopy.add(panoGlass);

    const panoCross = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.016, 0.045), glossBlackMat);
    panoCross.position.set(0, 0.054, -0.44);
    roofCanopy.add(panoCross);
  }

  // Rear roof spoiler lip & high-mount 3rd brake light
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.038, 0.13), roofMat);
  spoiler.position.set(0, 0.005, -1.24);
  roofCanopy.add(spoiler);

  const highStop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 0.025), brakeMat);
  highStop.position.set(0, 0.01, -1.305);
  roofCanopy.add(highStop);

  // Rear whip antenna mounted at trailing edge of roof
  const antennaBase = new THREE.Mesh(new THREE.ConeGeometry(0.030, 0.04, 10), glossBlackMat);
  antennaBase.position.set(0, 0.038, -1.14);
  roofCanopy.add(antennaBase);
  const antennaWhip = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.007, 0.22, 6), glossBlackMat);
  antennaWhip.rotation.x = -0.24;
  antennaWhip.position.set(0, 0.145, -1.17);
  roofCanopy.add(antennaWhip);

  // Rear Greenhouse Group (anchored at beltY so B/C-pillars, quarter glass & rear window fold cleanly down)
  const roofRearGreenhouse = new THREE.Group();
  roofRearGreenhouse.name = 'roofRearGreenhouse';
  roofRearGreenhouse.position.set(0, beltY, 0);
  bodyGroup.add(roofRearGreenhouse);

  const qGlassShape = new THREE.Shape();
  qGlassShape.moveTo(-0.56, 0);
  qGlassShape.lineTo(-0.56, glassH - 0.01);
  qGlassShape.lineTo(-1.04, glassH - 0.01);
  qGlassShape.lineTo(-1.32, 0);
  qGlassShape.closePath();

  const qGlassGeo = new THREE.ExtrudeGeometry(qGlassShape, { depth: 0.022, bevelEnabled: false });
  qGlassGeo.translate(0, 0, -0.011);

  const qTilt = Math.atan2(0.81 - roofHalfWidth, glassH);
  [-1, 1].forEach(side => {
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.052, glassH + 0.02, 0.085), glossBlackMat);
    bPillar.name = 'bPillar';
    bPillar.position.set(side * 0.71, glassH * 0.5, -0.56);
    bPillar.rotation.z = side * qTilt;
    roofRearGreenhouse.add(bPillar);

    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.065, glassH + 0.08, 0.125), glossBlackMat);
    cPillar.name = 'cPillar';
    cPillar.position.set(side * 0.69, glassH * 0.5, -1.21);
    cPillar.rotation.x = 0.44;
    cPillar.rotation.z = side * (qTilt * 0.92);
    cPillar.castShadow = true;
    roofRearGreenhouse.add(cPillar);

    const qHolder = new THREE.Group();
    qHolder.position.set(side * 0.805, 0, 0);
    qHolder.rotation.z = side * qTilt;

    const qGlass = new THREE.Mesh(qGlassGeo, glassTintMat);
    qGlass.rotation.y = -Math.PI / 2;
    qHolder.add(qGlass);
    roofRearGreenhouse.add(qHolder);
  });

  // Sloped rear hatch glass (`rearGlass`) + shards + rear wiper
  const rearGlass = new THREE.Mesh(
    createCurvedWindshieldGeometry(-1.46, 0.01, -1.06, glassH - 0.01, 0.58, 0.54, -1),
    glassTintMat.clone()
  );
  rearGlass.name = 'rearGlass';
  (rearGlass.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  roofRearGreenhouse.add(rearGlass);

  roofRearGreenhouse.add(ctx.createCornerShards('rearShards', [
    { pos: [-0.46, 0.08, -1.40], rot: [-0.5, 0, -0.3] },
    { pos: [0.46, 0.08, -1.40], rot: [-0.5, 0, 0.3] },
    { pos: [-0.42, glassH - 0.08, -1.12], rot: [2.2, 0, 0.3] },
    { pos: [0.42, glassH - 0.08, -1.12], rot: [2.2, 0, -0.3] }
  ]));

  const rearWiper = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.018, 0.022), trimDarkMat);
  rearWiper.position.set(-0.06, 0.04, -1.48);
  rearWiper.rotation.z = 0.08;
  roofRearGreenhouse.add(rearWiper);

  // Folded Convertible Soft-Top Stack (hidden when roof closed, unfurls behind rear seats when open!)
  const roofFoldedStack = new THREE.Group();
  roofFoldedStack.name = 'roofFoldedStack';
  roofFoldedStack.position.set(0, 0.85, -1.06);
  roofFoldedStack.visible = false;

  const foldedBundle = new THREE.Mesh(createFoldedSoftTopStackGeometry(1.18, 0.42), softTopFoldMat);
  foldedBundle.castShadow = true;
  foldedBundle.receiveShadow = true;
  roofFoldedStack.add(foldedBundle);

  // Side convertible linkage arms tucked neatly beside the folded soft-top
  [-0.57, 0.57].forEach(lx => {
    const linkArm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.34), glossBlackMat);
    linkArm.position.set(lx, 0.045, -0.20);
    roofFoldedStack.add(linkArm);
  });
  bodyGroup.add(roofFoldedStack);

  // --- 9. OPENABLE REAR TAILGATE (`trunkPivot`) & VERTICAL OVAL LED TAILLIGHTS ---
  const trunkPivot = new THREE.Group();
  trunkPivot.name = 'trunkPivot';
  trunkPivot.position.set(0, beltY - 0.02, -1.56);
  bodyGroup.add(trunkPivot);

  const tailgatePanel = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.38, 0.085), paintMat);
  tailgatePanel.position.set(0, -0.20, -0.17);
  tailgatePanel.rotation.x = 0.14;
  tailgatePanel.castShadow = true;
  trunkPivot.add(tailgatePanel);

  // Gloss-black / chrome Mini tailgate grab handle bar + winged emblem
  const tailgateBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.045, 0.04),
    variant === 'sunny' ? glossBlackMat : ctx.metalChrome
  );
  tailgateBar.position.set(0, -0.14, -0.215);
  trunkPivot.add(tailgateBar);

  const rearEmblem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.014, 14), ctx.metalChrome);
  rearEmblem.rotation.x = Math.PI / 2;
  rearEmblem.position.set(0, -0.075, -0.21);
  trunkPivot.add(rearEmblem);
  const rearWings = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.014, 0.012), ctx.metalChrome);
  rearWings.position.set(0, -0.075, -0.21);
  trunkPivot.add(rearWings);

  // Plates (front on bumper beam cleanly below grille, rear mounted on tailgate!)
  const plateMat = ctx.addVehiclePlates(bodyGroup, 'MINI-S', [0, 0.315, 2.065], null);
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.026), plateMat);
  rearPlate.position.set(0, -0.245, -0.22);
  trunkPivot.add(rearPlate);

  // Signature Mini Vertical Rounded-Oval LED Taillights (`taillight_0` & `taillight_1`)
  ([-0.64, 0.64] as const).forEach((tx, idx) => {
    const side = Math.sign(tx);

    const bezel = new THREE.Mesh(
      new THREE.TorusGeometry(0.095, 0.018, 8, 22),
      variant === 'sunny' ? glossBlackMat : ctx.metalChrome
    );
    bezel.position.set(tx, 0.62, -1.69);
    bezel.rotation.set(0.10, -side * 0.24, 0);
    bezel.scale.set(0.76, 1.28, 1.0);
    bodyGroup.add(bezel);

    const tlBacking = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.036, 18), glossBlackMat);
    tlBacking.position.set(tx, 0.62, -1.682);
    tlBacking.rotation.set(Math.PI / 2 + 0.10, 0, side * 0.24);
    tlBacking.scale.set(0.74, 1.0, 1.24);
    bodyGroup.add(tlBacking);

    const tl = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.042, 18), brakeMat.clone());
    tl.name = `taillight_${idx}`;
    tl.position.set(tx, 0.62, -1.695);
    tl.rotation.set(Math.PI / 2 + 0.10, 0, side * 0.24);
    tl.scale.set(0.72, 1.0, 1.22);
    bodyGroup.add(tl);

    // Inner amber indicator & white reverse strip (Union-Jack inspired accent)
    const turnBar = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.026, 0.046), amberMat);
    turnBar.position.set(tx - side * 0.004, 0.62, -1.70);
    turnBar.rotation.y = -side * 0.24;
    bodyGroup.add(turnBar);

    const revBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.024, 0.046), reverseWhiteMat);
    revBar.position.set(tx - side * 0.004, 0.56, -1.695);
    revBar.rotation.y = -side * 0.24;
    bodyGroup.add(revBar);
  });

  // --- 10. WIPERS, SHATTER & SMOKE POOLS, MULTI-SPOKE ALLOY WHEELS ---
  ctx.addWindshieldWipers(bodyGroup, trimDarkMat, beltY + 0.012, 0.73, 1.04);
  ctx.addGlassShatterPool(bodyGroup);
  ctx.addVehicleSmokePool(bodyGroup, 0.72, 1.38);

  ctx.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
    trackHalfWidth,
    halfWheelBase: halfWB,
    tireRadius: wheelR,
    tireWidth: 0.21,
    spokeCount: 10,
    coilColor: 0xDC2626,
    rimMat
  });

  // Add clean outer rim lip ring & MINI center cap ring (matching upgraded ModelLoader wheels)
  ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'].forEach(wName => {
    const wheelPivot = root.getObjectByName(wName);
    if (!wheelPivot) return;
    const sign = wName.endsWith('L') ? 1 : -1;
    const miniCap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.048, 14), glossBlackMat);
    miniCap.rotation.z = Math.PI / 2;
    miniCap.position.x = sign * (0.21 * 0.355);
    wheelPivot.add(miniCap);
  });

  ctx.addVehicleUnderShadow(root, 1.88, 3.78);
  return root;
}

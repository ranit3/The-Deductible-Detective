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

export type SedanVariant = 'red' | 'navy' | 'cream' | 'silver';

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
    nz = 14,
    edgeDrop = 0.012
  } = opts;

  const positions: number[] = [];
  const indices: number[] = [];

  // Per slice: 0 = inner-top, 1 = outer-top (slightly beveled down), 2 = outer-bot, 3 = inner-bot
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
    // Top (+Y)
    pushTri(b + 0, n + 0, b + 1);
    pushTri(b + 1, n + 0, n + 1);
    // Outer (+X)
    pushTri(b + 1, n + 1, b + 2);
    pushTri(n + 1, n + 2, b + 2);
    // Bottom (-Y)
    pushTri(b + 3, b + 2, n + 3);
    pushTri(b + 2, n + 2, n + 3);
    // Inner (-X)
    pushTri(b + 0, b + 3, n + 0);
    pushTri(b + 3, n + 3, n + 0);
  }
  // End cap at zStart (-Z)
  pushTri(0, 1, 3);
  pushTri(1, 2, 3);
  // End cap at zEnd (+Z)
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
 * Sculpted Modern Fastback Sport Sedan (Red Sport, Navy Patrol, Cream Town, Silver Executive)
 * with continuous tumblehome flanks, crowned roof, gap-free swept pillars, wrap-around bumpers,
 * honeycomb grille, LED projector headlamps, flush hinged doors, and deep-dish alloy wheels.
 */
export function createCarSedan(
  ctx: VehicleBuilderContext,
  variant: SedanVariant = 'red'
): THREE.Group {
  const root = new THREE.Group();
  const colorMap: Record<SedanVariant, number> = {
    red: 0xC81E24,
    navy: 0x1B3678,
    cream: 0xD48A18,
    silver: 0x8F9CAA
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

  const glossBlackMat = new THREE.MeshStandardMaterial({
    color: 0x0A0E16,
    roughness: 0.14,
    metalness: 0.32
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xFFFFFF,
    emissive: 0xE0F2FE,
    emissiveIntensity: 1.4,
    roughness: 0.10
  });
  const reverseWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xF8FAFC,
    emissive: 0xE2E8F0,
    emissiveIntensity: 0.35,
    roughness: 0.15
  });
  const grilleTex = Textures.createGrilleMeshTexture(5, 2);
  const grilleCoreOpts: THREE.MeshStandardMaterialParameters = {
    color: grilleTex ? 0xFFFFFF : 0x0B0F17,
    roughness: 0.68,
    metalness: 0.28
  };
  if (grilleTex) grilleCoreOpts.map = grilleTex;
  const grilleCoreMat = new THREE.MeshStandardMaterial(grilleCoreOpts);

  const rimMat = new THREE.MeshStandardMaterial({
    color: variant === 'red' ? 0x1E293B : 0xDCE3EC,
    roughness: 0.20,
    metalness: 0.88
  });

  const cabinRoofMat = variant === 'red'
    ? new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.16, metalness: 0.30 })
    : paintMat;

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'carBody';
  root.add(bodyGroup);

  const halfWB = 1.22;
  const wheelR = 0.34;
  const sillBottomY = 0.22;
  const sillTopY = 0.26;
  const beltY = 0.86;
  const roofY = 1.35;
  const doorFrontZ = 0.78;
  const doorRearZ = -0.18;
  const doorLen = doorFrontZ - doorRearZ;
  const doorH = beltY - sillTopY;
  const outerX = 0.885;
  const barrelBulge = 0.056;
  const roofHW = 0.66;

  // 1. Narrower Structural Inner Core + Seamless Sculpted Convex Flank Skins
  const lowerFrontShape = new THREE.Shape();
  lowerFrontShape.moveTo(1.98, sillBottomY);
  lowerFrontShape.quadraticCurveTo(2.08, 0.36, 2.04, 0.56);
  lowerFrontShape.quadraticCurveTo(1.98, 0.65, 1.88, 0.50);
  lowerFrontShape.lineTo(1.06, 0.50);
  lowerFrontShape.lineTo(1.02, beltY - 0.01);
  lowerFrontShape.lineTo(0.78, beltY);
  lowerFrontShape.lineTo(0.78, sillBottomY);
  lowerFrontShape.lineTo(0.84, sillBottomY);
  lowerFrontShape.absarc(halfWB, 0.34, wheelR + 0.05, Math.PI, 0, true);
  lowerFrontShape.lineTo(1.98, sillBottomY);

  const lowerRearShape = new THREE.Shape();
  lowerRearShape.moveTo(-0.18, beltY - 0.045);
  lowerRearShape.lineTo(-1.34, beltY - 0.045);
  lowerRearShape.lineTo(-1.38, 0.56);
  lowerRearShape.lineTo(-1.90, 0.56);
  lowerRearShape.quadraticCurveTo(-2.06, 0.56, -2.04, 0.36);
  lowerRearShape.lineTo(-1.94, sillBottomY);
  lowerRearShape.lineTo(-1.60, sillBottomY);
  lowerRearShape.absarc(-halfWB, 0.34, wheelR + 0.05, Math.PI, 0, true);
  lowerRearShape.lineTo(-0.18, sillBottomY);
  lowerRearShape.closePath();

  [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.48,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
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

  // Sculpted front fenders & rear quarter panels (identical cross-section to hinged doors)
  ([-1, 1] as const).forEach(sideSign => {
    const frontFlank = new THREE.Mesh(
      createFlankSkinGeo({
        zStart: doorFrontZ,
        zEnd: 2.04,
        yBottom: sillBottomY + 0.02,
        yTopFn: (z) => {
          const t = Math.max(0, Math.min(1, (z - 1.00) / (2.04 - 1.00)));
          return beltY - 0.22 * Math.pow(t, 1.35);
        },
        xProfileFn: (z, v) => {
          const noseTaper = z > 1.56 ? -0.15 * Math.pow((z - 1.56) / 0.48, 1.65) : 0;
          return outerX + defaultBodyBarrel(v, barrelBulge) + noseTaper;
        },
        archCenterZ: halfWB,
        archCenterY: 0.34,
        archRadius: wheelR + 0.055,
        sideSign
      }),
      paintMat
    );
    frontFlank.castShadow = true;
    frontFlank.receiveShadow = true;
    bodyGroup.add(frontFlank);

    const rearFlank = new THREE.Mesh(
      createFlankSkinGeo({
        zStart: -1.98,
        zEnd: doorRearZ,
        yBottom: sillBottomY + 0.02,
        yTopFn: (z) => {
          if (z >= -1.36) return beltY;
          const t = (-1.36 - z) / 0.62;
          return beltY - 0.09 * Math.pow(t, 1.3);
        },
        xProfileFn: (z, v) => {
          const tailTaper = z < -1.56 ? -0.13 * Math.pow((-1.56 - z) / 0.42, 1.6) : 0;
          return outerX + defaultBodyBarrel(v, barrelBulge) + tailTaper;
        },
        archCenterZ: -halfWB,
        archCenterY: 0.34,
        archRadius: wheelR + 0.055,
        sideSign
      }),
      paintMat
    );
    rearFlank.castShadow = true;
    rearFlank.receiveShadow = true;
    bodyGroup.add(rearFlank);
  });

  ctx.buildCockpitTubAndSills(bodyGroup, paintMat, trimDarkMat, {
    doorFrontZ,
    doorRearZ,
    bodyWidth: 1.72,
    sillBottomY,
    beltY,
    seatX: 0.32
  });

  // 2. Dark Wheel Well Liners, Beveled Arch Flares, Rocker Skirts & Chrome Side Trim
  const archGeo = createWheelArchFlareGeo(wheelR + 0.036, wheelR + 0.074, 0.056, 0.06);
  [-halfWB, halfWB].forEach(wz => {
    const wellLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelR + 0.05, wheelR + 0.05, 1.70, 22, 1, false, 0, Math.PI),
      trimDarkMat
    );
    wellLiner.rotation.z = Math.PI / 2;
    wellLiner.position.set(0, 0.34, wz);
    bodyGroup.add(wellLiner);

    [-0.885, 0.885].forEach(wx => {
      const flare = new THREE.Mesh(archGeo, variant === 'red' ? claddingMat : paintMat);
      flare.position.set(wx, 0.34, wz);
      bodyGroup.add(flare);
    });
  });

  const goldStripeMat = variant === 'navy'
    ? new THREE.MeshStandardMaterial({ color: 0xFBBF24, roughness: 0.26, metalness: 0.72 })
    : undefined;

  ([-1, 1] as const).forEach(side => {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.075, 1.62), variant === 'red' ? glossBlackMat : claddingMat);
    skirt.position.set(side * 0.875, 0.23, 0);
    skirt.castShadow = true;
    bodyGroup.add(skirt);

    const rearBeltTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, 0.022, 1.10),
      variant === 'red' ? glossBlackMat : ctx.metalChrome
    );
    rearBeltTrim.position.set(side * 0.885, beltY + 0.004, -0.73);
    bodyGroup.add(rearBeltTrim);

    const rearHandle = createSculptedHandle(side, variant === 'red' ? glossBlackMat : ctx.metalChrome, trimDarkMat, 0.95);
    rearHandle.position.set(side * 0.912, 0.74, -0.68);
    bodyGroup.add(rearHandle);

    const repeater = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.095), amberMat);
    repeater.position.set(side * 0.922, 0.70, 0.94);
    bodyGroup.add(repeater);

    if (goldStripeMat) {
      const rearStripe = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.075, 1.24), goldStripeMat);
      rearStripe.position.set(side * 0.925, 0.64, -0.82);
      bodyGroup.add(rearStripe);
      const frontStripe = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.075, 0.56), goldStripeMat);
      frontStripe.position.set(side * 0.925, 0.64, 1.10);
      bodyGroup.add(frontStripe);
    }
  });

  const fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.015, 18), paintMat);
  fuelCap.rotation.z = Math.PI / 2;
  fuelCap.position.set(0.91, 0.73, -1.28);
  bodyGroup.add(fuelCap);

  // 3. Crowned Fastback Roof, Curved Bowed Windshields & Gap-Free Swept Pillars
  const roofCap = new THREE.Mesh(
    createSculptedRoofGeo({
      width: 1.36,
      length: 1.36,
      thickness: 0.055,
      crown: 0.044,
      frontTaper: 0.065,
      rearTaper: 0.065
    }),
    cabinRoofMat
  );
  roofCap.name = 'roofCap';
  roofCap.position.set(0, roofY + 0.015, -0.10);
  roofCap.castShadow = true;
  roofCap.receiveShadow = true;
  bodyGroup.add(roofCap);

  const windshieldGlass = new THREE.Mesh(
    createCurvedGlassPaneGeo(1.04, beltY - 0.01, 0.54, roofY, 0.74, 0.61, 0.055),
    glassTintMat.clone()
  );
  windshieldGlass.name = 'windshieldGlass';
  (windshieldGlass.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
  bodyGroup.add(windshieldGlass);

  const rearGlass = new THREE.Mesh(
    createCurvedGlassPaneGeo(-1.38, beltY, -0.74, roofY, 0.72, 0.60, -0.05),
    glassTintMat.clone()
  );
  rearGlass.name = 'rearGlass';
  (rearGlass.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
  bodyGroup.add(rearGlass);

  bodyGroup.add(ctx.createCornerShards('windshieldShards', [
    { pos: [-0.60, 0.94, 0.96], rot: [0.6, 0, -0.3] },
    { pos: [0.60, 0.94, 0.96], rot: [0.6, 0, 0.3] },
    { pos: [-0.52, 1.26, 0.62], rot: [-2.4, 0, 0.3] },
    { pos: [0.52, 1.26, 0.62], rot: [-2.4, 0, -0.3] }
  ]));
  bodyGroup.add(ctx.createCornerShards('rearShards', [
    { pos: [-0.56, 0.94, -1.26], rot: [-0.7, 0, -0.25] },
    { pos: [0.56, 0.94, -1.26], rot: [-0.7, 0, 0.25] },
    { pos: [-0.50, 1.26, -0.82], rot: [2.3, 0, 0.25] },
    { pos: [0.50, 1.26, -0.82], rot: [2.3, 0, -0.25] }
  ]));
  ctx.addWindshieldWipers(bodyGroup, trimDarkMat, beltY + 0.02, 1.03, 1.22);
  ctx.addGlassShatterPool(bodyGroup);

  const rearView = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.05, 0.028), trimDarkMat);
  rearView.position.set(0, roofY - 0.07, 0.56);
  bodyGroup.add(rearView);

  // Rear quarter side glass panes + gap-free tucked C/A/B pillars
  const qShape = new THREE.Shape();
  qShape.moveTo(-0.18, 0);
  qShape.lineTo(-0.18, roofY - beltY - 0.02);
  qShape.lineTo(-0.74, roofY - beltY - 0.02);
  qShape.lineTo(-1.18, 0);
  qShape.closePath();
  const qGeo = new THREE.ExtrudeGeometry(qShape, { depth: 0.022, bevelEnabled: false });
  qGeo.translate(0, 0, -0.011);

  const qTilt = Math.atan2(outerX - roofHW, roofY - beltY);
  ([-1, 1] as const).forEach(side => {
    bodyGroup.add(createPillarBetween(
      [side * (outerX - 0.045), beltY - 0.02, 0.96],
      [side * (roofHW - 0.075), roofY - 0.048, 0.50],
      0.056, 0.064, cabinRoofMat, 'aPillar'
    ));
    bodyGroup.add(createPillarBetween(
      [side * (outerX - 0.025), beltY - 0.02, -0.18],
      [side * (roofHW - 0.045), roofY - 0.032, -0.16],
      0.050, 0.095, glossBlackMat, 'bPillar'
    ));
    bodyGroup.add(createPillarBetween(
      [side * (outerX - 0.065), beltY - 0.02, -1.29],
      [side * (roofHW - 0.075), roofY - 0.048, -0.73],
      0.062, 0.095, cabinRoofMat, 'cPillar'
    ));

    const qHolder = new THREE.Group();
    qHolder.position.set(side * (outerX - 0.02), beltY, 0);
    qHolder.rotation.z = side * qTilt;
    const qGlass = new THREE.Mesh(qGeo, glassTintMat);
    qGlass.rotation.y = -Math.PI / 2;
    qHolder.add(qGlass);
    bodyGroup.add(qHolder);

    // Contoured rear quarter shoulder deck sealing the wheel-well gap beside trunk lid
    const rearDeckSide = new THREE.Mesh(
      createContouredDeckStripGeo({
        zStart: -1.97,
        zEnd: -1.26,
        xInner: 0.65,
        xOuterFn: (z) => {
          const tailTaper = z < -1.56 ? -0.13 * Math.pow((-1.56 - z) / 0.42, 1.6) : 0;
          return outerX + defaultBodyBarrel(1.0, barrelBulge) + tailTaper - 0.004;
        },
        yTopFn: (z) => {
          if (z >= -1.36) return beltY - 0.006;
          const t = (-1.36 - z) / 0.62;
          return beltY - 0.006 - 0.09 * Math.pow(t, 1.3);
        },
        yBottom: 0.50,
        sideSign: side,
        edgeDrop: 0.012
      }),
      paintMat
    );
    rearDeckSide.castShadow = true;
    rearDeckSide.receiveShadow = true;
    bodyGroup.add(rearDeckSide);

    // Contoured front fender shoulder cap sealing the top gap beside hood
    const frontDeckSide = new THREE.Mesh(
      createContouredDeckStripGeo({
        zStart: 0.96,
        zEnd: 2.02,
        xInner: 0.62,
        xOuterFn: (z) => {
          const noseTaper = z > 1.56 ? -0.15 * Math.pow((z - 1.56) / 0.48, 1.65) : 0;
          return outerX + defaultBodyBarrel(1.0, barrelBulge) + noseTaper - 0.004;
        },
        yTopFn: (z) => {
          const t = Math.max(0, Math.min(1, (z - 1.00) / (2.04 - 1.00)));
          return beltY - 0.006 - 0.22 * Math.pow(t, 1.35);
        },
        yBottom: 0.48,
        sideSign: side,
        edgeDrop: 0.012
      }),
      paintMat
    );
    frontDeckSide.castShadow = true;
    frontDeckSide.receiveShadow = true;
    bodyGroup.add(frontDeckSide);
  });

  // Dark interior rear parcel shelf right behind the rear glass (no red shelf wall showing through)
  const parcelShelf = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.04, 0.62), trimDarkMat);
  parcelShelf.position.set(0, beltY + 0.005, -1.04);
  bodyGroup.add(parcelShelf);

  // 4. Interior Seats, Dashboard Trim & Steering Wheel
  const seatMat = new THREE.MeshStandardMaterial({ color: variant === 'red' ? 0x1E2430 : 0x2A2E37, roughness: 0.6 });
  [-0.32, 0.32].forEach(sx => {
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.48, 0.12), seatMat);
    back.position.set(sx, 0.86, -0.04);
    back.rotation.x = -0.18;
    bodyGroup.add(back);
    const hr = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.09), seatMat);
    hr.position.set(sx, 1.15, -0.10);
    bodyGroup.add(hr);
  });
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.024, 8, 16), trimDarkMat);
  steeringWheel.position.set(0.32, 0.96, 0.48);
  steeringWheel.rotation.x = -0.45;
  bodyGroup.add(steeringWheel);

  // 5. Flush Sculpted Hinged Front Doors (exact matching tumblehome curve!)
  const glassH = roofY - beltY;
  const winShape = new THREE.Shape();
  winShape.moveTo(-0.04, 0);
  winShape.lineTo(-0.26, glassH - 0.01);
  winShape.lineTo(-doorLen + 0.03, glassH - 0.01);
  winShape.lineTo(-doorLen + 0.03, 0);
  winShape.closePath();
  const winGeo = new THREE.ExtrudeGeometry(winShape, { depth: 0.024, bevelEnabled: false });
  winGeo.translate(0, 0, -0.012);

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

    const innerCard = new THREE.Mesh(new THREE.BoxGeometry(0.045, doorH - 0.04, doorLen - 0.04), trimDarkMat);
    innerCard.position.set(-sign * 0.038, doorH * 0.5, -doorLen * 0.5);
    pivot.add(innerCard);

    const doorSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.052, doorLen - 0.01), variant === 'red' ? glossBlackMat : claddingMat);
    doorSkirt.position.set(-sign * 0.004, 0.02, -doorLen * 0.5);
    pivot.add(doorSkirt);

    const beltBar = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, doorLen), variant === 'red' ? glossBlackMat : ctx.metalChrome);
    beltBar.position.set(0, doorH + 0.004, -doorLen * 0.5);
    pivot.add(beltBar);

    const handleGrp = createSculptedHandle(sign, variant === 'red' ? glossBlackMat : ctx.metalChrome, trimDarkMat, 0.95);
    handleGrp.position.set(sign * 0.038, doorH - 0.12, -doorLen + 0.19);
    pivot.add(handleGrp);

    if (goldStripeMat) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.075, doorLen - 0.01), goldStripeMat);
      stripe.position.set(sign * 0.045, doorH * 0.62, -doorLen * 0.5);
      pivot.add(stripe);
    }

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

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.036, doorLen - 0.24), glossBlackMat);
    topBar.position.set(0, glassH - 0.018, -(0.26 + doorLen) * 0.5 + 0.02);
    windowHolder.add(topBar);

    pivot.add(windowHolder);

    const mirrorGrp = createAeroMirror(sign, glossBlackMat, variant === 'red' ? glossBlackMat : paintMat, 1.0);
    mirrorGrp.position.set(sign * 0.01, doorH + 0.01, -0.17);
    pivot.add(mirrorGrp);

    bodyGroup.add(pivot);
  });

  // 6. Sculpted Wrap-Around Bumpers, Honeycomb Grille & Multi-Element LED Projector Headlights
  const frontBumper = new THREE.Mesh(createWrapBumperGeo(0.90, 0.26, 0.20, 0.085, 1), paintMat);
  frontBumper.name = 'frontBumper';
  frontBumper.position.set(0, 0.36, 1.99);
  frontBumper.castShadow = true;
  bodyGroup.add(frontBumper);

  const frontSplitter = new THREE.Mesh(createWrapBumperGeo(0.91, 0.06, 0.19, 0.075, 1), glossBlackMat);
  frontSplitter.position.set(0, 0.215, 2.01);
  bodyGroup.add(frontSplitter);

  const rearBumper = new THREE.Mesh(createWrapBumperGeo(0.805, 0.28, 0.26, 0.068, -1), paintMat);
  rearBumper.name = 'rearBumper';
  rearBumper.position.set(0, 0.37, -1.87);
  rearBumper.castShadow = true;
  bodyGroup.add(rearBumper);

  const rearDiffuser = new THREE.Mesh(createWrapBumperGeo(0.76, 0.085, 0.22, 0.055, -1), glossBlackMat);
  rearDiffuser.position.set(0, 0.23, -1.89);
  bodyGroup.add(rearDiffuser);

  // Solid painted rear vertical tail fascia sealing trunk cavity & framing flush taillights
  const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(1.47, 0.34, 0.09), paintMat);
  rearFascia.position.set(0, 0.60, -1.93);
  rearFascia.castShadow = true;
  rearFascia.receiveShadow = true;
  bodyGroup.add(rearFascia);

  // Sleek gloss-black full-width trunk garnish bar linking both taillights
  const tailGarnish = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.042, 0.035), glossBlackMat);
  tailGarnish.position.set(0, 0.67, -1.978);
  bodyGroup.add(tailGarnish);

  // Sleek trapezoidal honeycomb grille framed in chrome / gloss black
  const grilleGroup = new THREE.Group();
  grilleGroup.position.set(0, 0.52, 2.09);
  grilleGroup.rotation.x = -0.12;

  const gShape = new THREE.Shape();
  gShape.moveTo(-0.42, 0.105);
  gShape.lineTo(0.42, 0.105);
  gShape.lineTo(0.36, -0.105);
  gShape.lineTo(-0.36, -0.105);
  gShape.closePath();

  const gBack = new THREE.Mesh(new THREE.ExtrudeGeometry(gShape, { depth: 0.055, bevelEnabled: false }), grilleCoreMat);
  gBack.position.z = -0.02;
  grilleGroup.add(gBack);

  const gRingShape = gShape.clone();
  const gHole = new THREE.Path();
  gHole.moveTo(-0.38, 0.08);
  gHole.lineTo(0.38, 0.08);
  gHole.lineTo(0.325, -0.08);
  gHole.lineTo(-0.325, -0.08);
  gHole.closePath();
  gRingShape.holes.push(gHole);
  grilleGroup.add(new THREE.Mesh(
    new THREE.ExtrudeGeometry(gRingShape, { depth: 0.048, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 }),
    variant === 'red' ? glossBlackMat : ctx.metalChrome
  ));

  const midChrome = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.018, 0.05), ctx.metalChrome);
  midChrome.position.set(0, 0.015, 0.03);
  grilleGroup.add(midChrome);
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.025, 16), ctx.metalChrome);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(0, 0.015, 0.05);
  grilleGroup.add(badge);
  bodyGroup.add(grilleGroup);

  // Lower bumper air intake
  const lowerIntake = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.085, 0.08), grilleCoreMat);
  lowerIntake.position.set(0, 0.275, 2.095);
  bodyGroup.add(lowerIntake);

  // Swept-back dark-housing twin-projector LED headlamps + glowing DRL blade
  ([-0.63, 0.63] as const).forEach((lx, idx) => {
    const side = Math.sign(lx);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.115, 0.12), glossBlackMat);
    housing.name = `headlightBezel_${idx}`;
    housing.position.set(lx, 0.565, 2.03);
    housing.rotation.y = side * 0.24;
    housing.rotation.z = -side * 0.06;
    bodyGroup.add(housing);

    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.065, 0.13), headlightMat.clone());
    lamp.name = `headlight_${idx}`;
    lamp.position.set(lx, 0.57, 2.04);
    lamp.rotation.y = side * 0.24;
    lamp.rotation.z = -side * 0.06;
    bodyGroup.add(lamp);

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.020, 0.135), drlMat);
    drl.position.set(lx, 0.525, 2.042);
    drl.rotation.y = side * 0.24;
    drl.rotation.z = -side * 0.06;
    bodyGroup.add(drl);

    const fog = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.048, 0.08), amberMat.clone());
    fog.name = `headlightBlinker_${idx}`;
    fog.position.set(lx * 1.02, 0.30, 2.065);
    fog.rotation.y = side * 0.26;
    bodyGroup.add(fog);
  });

  // 7. Flush-Mounted Rear LED Taillights & Dual Exhaust Tips
  ([-0.52, 0.52] as const).forEach((lx, idx) => {
    const side = Math.sign(lx);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.115, 0.045), glossBlackMat);
    housing.position.set(lx, 0.655, -1.968);
    housing.rotation.y = -side * 0.08;
    bodyGroup.add(housing);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.068, 0.052), brakeMat.clone());
    tl.name = `taillight_${idx}`;
    tl.position.set(lx, 0.67, -1.972);
    tl.rotation.y = -side * 0.08;
    bodyGroup.add(tl);

    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.026, 0.055), reverseWhiteMat);
    rev.position.set(lx - side * 0.055, 0.622, -1.972);
    rev.rotation.y = -side * 0.08;
    bodyGroup.add(rev);
  });

  [-0.50, 0.50].forEach(ex => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.18, 14), ctx.metalChrome);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.23, -1.99);
    bodyGroup.add(pipe);
  });

  ctx.addVehicleSmokePool(bodyGroup, 0.86, 1.55);
  const plateMap: Record<SedanVariant, string> = { navy: 'AGY-001', red: 'PR-084F', cream: 'CL-209B', silver: 'EX-412K' };
  ctx.addVehiclePlates(bodyGroup, plateMap[variant], [0, 0.34, 2.185], [0, 0.45, -2.085]);

  // 8. Engine Bay + Curved Sculpted Bonnet (`hoodPivot`)
  ctx.buildEngineBayAndHood(bodyGroup, paintMat, trimDarkMat, {
    cowlZ: 1.04,
    cowlY: beltY,
    noseZ: 2.02,
    noseY: 0.66,
    bayFloorY: 0.50,
    bayWidth: 1.24,
    hoodWidth: 1.38,
    fenderX: 0.78,
    fenderW: 0.22,
    curvedHood: true
  });
  // Swap hoodPanel to use our higher-res smooth sculpted bonnet matching the nose curve
  const oldHood = bodyGroup.getObjectByName('hoodPivot')?.getObjectByName('hoodPanel') as THREE.Mesh | undefined;
  if (oldHood) {
    oldHood.geometry.dispose();
    oldHood.geometry = createSculptedHoodGeo({
      hoodLen: 0.98,
      dropY: beltY - 0.66,
      hoodWidth: 1.44,
      widthTaper: 0.12,
      crownArch: 0.032,
      noseWaterfall: 0.056,
      shoulderDrop: 0.045,
      powerDome: 0.025,
      twinCrease: 0.011
    });
  }

  // 9. Recessed Trunk Bay & Sculpted Openable Trunk Lid (`trunkPivot`)
  const trunkFloor = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.05, 0.58), trimDarkMat);
  trunkFloor.position.set(0, 0.58, -1.66);
  bodyGroup.add(trunkFloor);
  const trunkSpare = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 14), ctx.carTire);
  trunkSpare.position.set(-0.22, 0.64, -1.66);
  bodyGroup.add(trunkSpare);
  const trunkCase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.26), ctx.woodTrim);
  trunkCase.position.set(0.26, 0.68, -1.66);
  bodyGroup.add(trunkCase);

  const trunkPivot = new THREE.Group();
  trunkPivot.name = 'trunkPivot';
  trunkPivot.position.set(0, beltY - 0.005, -1.32);

  // Positive rotation.x tilts the rear (-Z) edge DOWN cleanly to meet rearFascia with zero gap!
  const trunkLid = new THREE.Mesh(
    createSculptedRoofGeo({ width: 1.48, length: 0.68, thickness: 0.052, crown: 0.022, frontTaper: 0.02, rearTaper: 0.06, sideDrop: 0.016, endDrop: 0.020 }),
    paintMat
  );
  trunkLid.position.set(0, -0.022, -0.33);
  trunkLid.rotation.x = 0.095;
  trunkLid.castShadow = true;
  trunkLid.receiveShadow = true;
  trunkPivot.add(trunkLid);

  // Subtle trailing edge trunk lip drop so closed seam stays sealed from low rear angles
  const trunkLipDrop = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.08, 0.045), paintMat);
  trunkLipDrop.position.set(0, -0.085, -0.65);
  trunkPivot.add(trunkLipDrop);

  if (variant === 'red') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.036, 0.11), glossBlackMat);
    lip.position.set(0, -0.032, -0.625);
    lip.rotation.x = 0.06;
    trunkPivot.add(lip);
  }
  bodyGroup.add(trunkPivot);

  // Patrol variant lightbar & whip antenna
  if (variant === 'navy') {
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.20), glossBlackMat);
    barBase.position.set(0, roofY + 0.06, -0.06);
    bodyGroup.add(barBase);
    const podL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.085, 0.17), new THREE.MeshStandardMaterial({ color: 0xF59E0B, emissive: 0xFBBF24, emissiveIntensity: 1.1 }));
    podL.position.set(-0.24, roofY + 0.105, -0.06);
    bodyGroup.add(podL);
    const podR = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.085, 0.17), new THREE.MeshStandardMaterial({ color: 0x0284C7, emissive: 0x38BDF8, emissiveIntensity: 1.1 }));
    podR.position.set(0.24, roofY + 0.105, -0.06);
    bodyGroup.add(podR);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.010, 0.55, 6), glossBlackMat);
    antenna.position.set(0, roofY + 0.26, -0.66);
    antenna.rotation.x = -0.22;
    bodyGroup.add(antenna);
  } else {
    const sharkFin = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.11, 4), cabinRoofMat);
    sharkFin.rotation.x = -0.5;
    sharkFin.position.set(0, roofY + 0.085, -0.60);
    bodyGroup.add(sharkFin);
  }

  ctx.addVehicleUnderShadow(root, 2.05, 4.35);

  ctx.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
    trackHalfWidth: 0.90,
    halfWheelBase: halfWB,
    tireRadius: wheelR,
    tireWidth: 0.24,
    spokeCount: 10,
    coilColor: 0xEF4444,
    rimMat
  });

  return root;
}

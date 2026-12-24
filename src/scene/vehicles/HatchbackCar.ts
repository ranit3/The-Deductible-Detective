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

export type HatchbackVariant = 'mint' | 'yellow' | 'coral';

/**
 * Sculpted Modern Compact City Hatchback (Mint, Yellow, Coral)
 * with smooth convex tumblehome flanks, crowned contrast floating roof, gap-free gloss-black pillars,
 * curved hood, wrap-around bumpers, honeycomb intake, LED halo headlights, and alloy wheels.
 */
export function createCarHatchback(
  ctx: VehicleBuilderContext,
  variant: HatchbackVariant = 'mint'
): THREE.Group {
  const root = new THREE.Group();
  const colorMap: Record<HatchbackVariant, number> = {
    mint: 0x0FA698,
    yellow: 0xE5A909,
    coral: 0xEA6818
  };
  const roofColorMap: Record<HatchbackVariant, number> = {
    mint: 0xF1F5F9,
    yellow: 0x0F172A,
    coral: 0xFEF3C7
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

  const roofMat = new THREE.MeshStandardMaterial({
    color: roofColorMap[variant],
    roughness: 0.16,
    metalness: 0.26
  });
  const glossBlackMat = new THREE.MeshStandardMaterial({
    color: 0x0A0E16,
    roughness: 0.14,
    metalness: 0.32
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xFFFFFF,
    emissive: 0xF8FAFC,
    emissiveIntensity: 1.45,
    roughness: 0.10
  });
  const grilleTex = Textures.createGrilleMeshTexture(4, 2);
  const grilleCoreOpts: THREE.MeshStandardMaterialParameters = {
    color: grilleTex ? 0xFFFFFF : 0x0B0F17,
    roughness: 0.68,
    metalness: 0.25
  };
  if (grilleTex) grilleCoreOpts.map = grilleTex;
  const grilleCoreMat = new THREE.MeshStandardMaterial(grilleCoreOpts);
  const rimMat = new THREE.MeshStandardMaterial({
    color: variant === 'yellow' ? 0x1E293B : 0xE2E8F0,
    roughness: 0.20,
    metalness: 0.88
  });

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'carBody';
  root.add(bodyGroup);

  const halfWB = 0.98;
  const wheelR = 0.30;
  const sillBottomY = 0.21;
  const sillTopY = 0.25;
  const beltY = 0.81;
  const roofY = 1.33;
  const doorFrontZ = 0.58;
  const doorRearZ = -0.44;
  const doorLen = doorFrontZ - doorRearZ;
  const doorH = beltY - sillTopY;
  const outerX = 0.785;
  const barrelBulge = 0.050;
  const roofHW = 0.605;

  // 1. Structural Inner Core + Smooth Convex Flank Skins
  const lowerFrontShape = new THREE.Shape();
  lowerFrontShape.moveTo(1.52, sillBottomY);
  lowerFrontShape.quadraticCurveTo(1.64, 0.36, 1.58, 0.56);
  lowerFrontShape.lineTo(1.48, 0.44);
  lowerFrontShape.lineTo(0.84, 0.44);
  lowerFrontShape.lineTo(0.80, beltY - 0.01);
  lowerFrontShape.lineTo(0.58, beltY);
  lowerFrontShape.lineTo(0.58, sillBottomY);
  lowerFrontShape.lineTo(0.64, sillBottomY);
  lowerFrontShape.absarc(halfWB, 0.30, wheelR + 0.045, Math.PI, 0, true);
  lowerFrontShape.lineTo(1.52, sillBottomY);

  const lowerRearShape = new THREE.Shape();
  lowerRearShape.moveTo(-0.44, beltY);
  lowerRearShape.lineTo(-1.12, beltY);
  lowerRearShape.lineTo(-1.16, 0.48);
  lowerRearShape.lineTo(-1.48, 0.48);
  lowerRearShape.quadraticCurveTo(-1.58, 0.42, -1.52, sillBottomY);
  lowerRearShape.lineTo(-1.32, sillBottomY);
  lowerRearShape.absarc(-halfWB, 0.30, wheelR + 0.045, Math.PI, 0, true);
  lowerRearShape.lineTo(-0.44, sillBottomY);
  lowerRearShape.closePath();

  [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.28,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 3
    });
    geo.translate(0, 0, -0.64);
    const mesh = new THREE.Mesh(geo, paintMat);
    mesh.name = idx === 0 ? 'frontClip' : 'rearClip';
    mesh.rotation.y = -Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bodyGroup.add(mesh);
  });

  ([-1, 1] as const).forEach(sideSign => {
    const frontFlank = new THREE.Mesh(
      createFlankSkinGeo({
        zStart: doorFrontZ,
        zEnd: 1.58,
        yBottom: sillBottomY + 0.02,
        yTopFn: (z) => {
          const t = Math.max(0, Math.min(1, (z - 0.72) / (1.58 - 0.72)));
          return beltY - 0.22 * Math.pow(t, 1.3);
        },
        xProfileFn: (z, v) => {
          const noseTaper = z > 1.18 ? -0.14 * Math.pow((z - 1.18) / 0.40, 1.6) : 0;
          return outerX + defaultBodyBarrel(v, barrelBulge) + noseTaper;
        },
        archCenterZ: halfWB,
        archCenterY: 0.30,
        archRadius: wheelR + 0.05,
        sideSign
      }),
      paintMat
    );
    frontFlank.castShadow = true;
    frontFlank.receiveShadow = true;
    bodyGroup.add(frontFlank);

    const rearFlank = new THREE.Mesh(
      createFlankSkinGeo({
        zStart: -1.52,
        zEnd: doorRearZ,
        yBottom: sillBottomY + 0.02,
        yTopFn: (z) => {
          if (z >= -1.16) return beltY;
          const t = (-1.16 - z) / 0.36;
          return beltY - 0.10 * Math.pow(t, 1.4);
        },
        xProfileFn: (z, v) => {
          const tailTaper = z < -1.20 ? -0.12 * Math.pow((-1.20 - z) / 0.32, 1.6) : 0;
          return outerX + defaultBodyBarrel(v, barrelBulge) + tailTaper;
        },
        archCenterZ: -halfWB,
        archCenterY: 0.30,
        archRadius: wheelR + 0.05,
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
    bodyWidth: 1.54,
    sillBottomY,
    beltY,
    seatX: 0.27
  });

  // 2. Dark Wheel Well Liners, Beveled Arch Flares & Rocker Skirts
  const archGeo = createWheelArchFlareGeo(wheelR + 0.032, wheelR + 0.068, 0.052, 0.08);
  [-halfWB, halfWB].forEach(wz => {
    const wellLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelR + 0.045, wheelR + 0.045, 1.50, 20, 1, false, 0, Math.PI),
      trimDarkMat
    );
    wellLiner.rotation.z = Math.PI / 2;
    wellLiner.position.set(0, 0.30, wz);
    bodyGroup.add(wellLiner);

    [-0.785, 0.785].forEach(wx => {
      const flare = new THREE.Mesh(archGeo, claddingMat);
      flare.position.set(wx, 0.30, wz);
      bodyGroup.add(flare);
    });
  });

  ([-1, 1] as const).forEach(side => {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.07, 1.32), claddingMat);
    skirt.position.set(side * 0.775, 0.22, 0);
    bodyGroup.add(skirt);

    const rearBelt = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.020, 0.86), glossBlackMat);
    rearBelt.position.set(side * 0.785, beltY + 0.004, -0.84);
    bodyGroup.add(rearBelt);
  });

  // 3. Crowned Floating Contrast Roof, Curved Windshields & Gap-Free Pillars
  const roofCap = new THREE.Mesh(
    createSculptedRoofGeo({
      width: 1.24,
      length: 1.32,
      thickness: 0.052,
      crown: 0.042,
      frontTaper: 0.065,
      rearTaper: 0.045
    }),
    roofMat
  );
  roofCap.name = 'roofCap';
  roofCap.position.set(0, roofY + 0.014, -0.32);
  roofCap.castShadow = true;
  roofCap.receiveShadow = true;
  bodyGroup.add(roofCap);

  const windshieldGlass = new THREE.Mesh(
    createCurvedGlassPaneGeo(0.78, beltY - 0.01, 0.30, roofY, 0.65, 0.56, 0.045),
    glassTintMat.clone()
  );
  windshieldGlass.name = 'windshieldGlass';
  (windshieldGlass.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
  bodyGroup.add(windshieldGlass);

  bodyGroup.add(ctx.createCornerShards('windshieldShards', [
    { pos: [-0.52, 0.89, 0.72], rot: [0.6, 0, -0.3] },
    { pos: [0.52, 0.89, 0.72], rot: [0.6, 0, 0.3] },
    { pos: [-0.46, 1.22, 0.36], rot: [-2.4, 0, 0.3] },
    { pos: [0.46, 1.22, 0.36], rot: [-2.4, 0, -0.3] }
  ]));
  ctx.addWindshieldWipers(bodyGroup, trimDarkMat, beltY + 0.02, 0.78, 1.04);
  ctx.addGlassShatterPool(bodyGroup);

  const hatchRearView = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.046, 0.026), trimDarkMat);
  hatchRearView.position.set(0, roofY - 0.07, 0.30);
  bodyGroup.add(hatchRearView);

  const qShape = new THREE.Shape();
  qShape.moveTo(-0.44, 0);
  qShape.lineTo(-0.44, roofY - beltY - 0.01);
  qShape.lineTo(-0.92, roofY - beltY - 0.01);
  qShape.lineTo(-1.14, 0);
  qShape.closePath();
  const qGeo = new THREE.ExtrudeGeometry(qShape, { depth: 0.022, bevelEnabled: false });
  qGeo.translate(0, 0, -0.011);

  const qTilt = Math.atan2(outerX - roofHW, roofY - beltY);
  ([-1, 1] as const).forEach(side => {
    bodyGroup.add(createPillarBetween(
      [side * (outerX - 0.04), beltY - 0.02, 0.76],
      [side * (roofHW - 0.06), roofY - 0.030, 0.28],
      0.056, 0.065, glossBlackMat, 'aPillar'
    ));
    bodyGroup.add(createPillarBetween(
      [side * (outerX - 0.02), beltY - 0.02, -0.44],
      [side * (roofHW - 0.04), roofY - 0.024, -0.42],
      0.048, 0.088, glossBlackMat, 'bPillar'
    ));
    bodyGroup.add(createPillarBetween(
      [side * (outerX - 0.04), beltY - 0.02, -1.24],
      [side * (roofHW - 0.06), roofY - 0.030, -0.90],
      0.065, 0.11, paintMat, 'cPillar'
    ));

    const qHolder = new THREE.Group();
    qHolder.position.set(side * (outerX - 0.02), beltY, 0);
    qHolder.rotation.z = side * qTilt;
    const qGlass = new THREE.Mesh(qGeo, glassTintMat);
    qGlass.rotation.y = -Math.PI / 2;
    qHolder.add(qGlass);
    bodyGroup.add(qHolder);
  });

  // 4. Interior Seats & Steering Wheel
  [-0.27, 0.27].forEach(sx => {
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.44, 0.11), trimDarkMat);
    back.position.set(sx, 0.86, -0.22);
    back.rotation.x = -0.16;
    bodyGroup.add(back);
    const hr = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.13, 0.08), trimDarkMat);
    hr.position.set(sx, 1.12, -0.27);
    bodyGroup.add(hr);
  });
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 8, 16), trimDarkMat);
  steeringWheel.position.set(0.27, 0.94, 0.30);
  steeringWheel.rotation.x = -0.45;
  bodyGroup.add(steeringWheel);

  // 5. Flush Sculpted Hinged Doors
  const glassH = roofY - beltY;
  const winShape = new THREE.Shape();
  winShape.moveTo(-0.04, 0);
  winShape.lineTo(-0.28, glassH - 0.01);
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

    const innerCard = new THREE.Mesh(new THREE.BoxGeometry(0.04, doorH - 0.04, doorLen - 0.04), trimDarkMat);
    innerCard.position.set(-sign * 0.035, doorH * 0.5, -doorLen * 0.5);
    pivot.add(innerCard);

    const doorSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.046, doorLen - 0.01), claddingMat);
    doorSkirt.position.set(-sign * 0.004, 0.018, -doorLen * 0.5);
    pivot.add(doorSkirt);

    const beltBar = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.020, doorLen), glossBlackMat);
    beltBar.position.set(0, doorH + 0.004, -doorLen * 0.5);
    pivot.add(beltBar);

    const handleGrp = createSculptedHandle(sign, glossBlackMat, trimDarkMat, 0.90);
    handleGrp.position.set(sign * 0.034, doorH - 0.11, -doorLen + 0.18);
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

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.032, doorLen - 0.26), glossBlackMat);
    topBar.position.set(0, glassH - 0.016, -(0.28 + doorLen) * 0.5 + 0.02);
    windowHolder.add(topBar);
    pivot.add(windowHolder);

    const mirrorGrp = createAeroMirror(sign, glossBlackMat, roofMat, 0.92);
    mirrorGrp.position.set(sign * 0.01, doorH + 0.01, -0.16);
    pivot.add(mirrorGrp);

    bodyGroup.add(pivot);
  });

  // 6. Sculpted Front Bumpers, Honeycomb Intake & Friendly Modern LED Halo Headlights
  const frontBumper = new THREE.Mesh(createWrapBumperGeo(0.80, 0.23, 0.19, 0.075, 1), paintMat);
  frontBumper.name = 'frontBumper';
  frontBumper.position.set(0, 0.34, 1.53);
  frontBumper.castShadow = true;
  bodyGroup.add(frontBumper);

  const frontLip = new THREE.Mesh(createWrapBumperGeo(0.80, 0.055, 0.18, 0.068, 1), claddingMat);
  frontLip.position.set(0, 0.205, 1.55);
  bodyGroup.add(frontLip);

  const rearBumper = new THREE.Mesh(createWrapBumperGeo(0.74, 0.22, 0.16, 0.065, -1), paintMat);
  rearBumper.name = 'rearBumper';
  rearBumper.position.set(0, 0.32, -1.52);
  rearBumper.castShadow = true;
  bodyGroup.add(rearBumper);

  const rearDiffuser = new THREE.Mesh(createWrapBumperGeo(0.70, 0.075, 0.15, 0.055, -1), claddingMat);
  rearDiffuser.position.set(0, 0.21, -1.54);
  bodyGroup.add(rearDiffuser);

  const lowerIntake = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.11, 0.075), grilleCoreMat);
  lowerIntake.position.set(0, 0.30, 1.635);
  bodyGroup.add(lowerIntake);

  const upperSlot = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.055, 0.07), glossBlackMat);
  upperSlot.position.set(0, 0.51, 1.61);
  bodyGroup.add(upperSlot);

  const emblem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 16), ctx.metalChrome);
  emblem.rotation.x = Math.PI / 2;
  emblem.position.set(0, 0.51, 1.645);
  bodyGroup.add(emblem);

  // Sculpted rounded-modern LED halo headlights seated flush and unobstructed
  ([-0.49, 0.49] as const).forEach((lx, idx) => {
    const side = Math.sign(lx);

    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.100, 0.017, 10, 24), ctx.metalChrome);
    bezel.name = `headlightBezel_${idx}`;
    bezel.position.set(lx, 0.55, 1.628);
    bezel.rotation.set(-0.32, side * 0.24, 0);
    bodyGroup.add(bezel);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.090, 0.12, 20), glossBlackMat);
    bowl.position.set(lx - side * 0.006, 0.538, 1.578);
    bowl.rotation.set(Math.PI / 2 - 0.32, 0, -side * 0.24);
    bodyGroup.add(bowl);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.080, 0.009, 8, 22), drlMat);
    halo.position.set(lx, 0.555, 1.642);
    halo.rotation.set(-0.32, side * 0.24, 0);
    bodyGroup.add(halo);

    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 10), headlightMat.clone());
    lamp.name = `headlight_${idx}`;
    lamp.position.set(lx, 0.555, 1.646);
    lamp.scale.set(1.0, 1.0, 0.55);
    bodyGroup.add(lamp);

    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.06, 12), amberMat.clone());
    fog.name = `headlightBlinker_${idx}`;
    fog.rotation.x = Math.PI / 2;
    fog.position.set(lx * 1.04, 0.30, 1.62);
    bodyGroup.add(fog);
  });

  // 7. Curved Sculpted Hood (`hoodPivot`) & Engine Bay
  ctx.buildEngineBayAndHood(bodyGroup, paintMat, trimDarkMat, {
    cowlZ: 0.78,
    cowlY: beltY,
    noseZ: 1.54,
    noseY: 0.61,
    bayFloorY: 0.45,
    bayWidth: 1.04,
    hoodWidth: 1.12,
    fenderX: 0.66,
    fenderW: 0.20,
    curvedHood: true
  });
  const oldHood = bodyGroup.getObjectByName('hoodPivot')?.getObjectByName('hoodPanel') as THREE.Mesh | undefined;
  if (oldHood) {
    oldHood.geometry.dispose();
    oldHood.geometry = createSculptedHoodGeo({
      hoodLen: 0.76,
      dropY: beltY - 0.61,
      hoodWidth: 1.24,
      widthTaper: 0.14,
      crownArch: 0.028,
      noseWaterfall: 0.052,
      shoulderDrop: 0.044,
      powerDome: 0.020,
      twinCrease: 0.008
    });
  }

  // 8. Recessed Boot Floor & Sculpted Rear Hatch (`trunkPivot`)
  const bootFloor = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.05, 0.48), trimDarkMat);
  bootFloor.position.set(0, 0.48, -1.28);
  bodyGroup.add(bootFloor);
  const bootBag = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.28), ctx.woodTrim);
  bootBag.position.set(0.08, 0.58, -1.26);
  bodyGroup.add(bootBag);

  ctx.addVehicleSmokePool(bodyGroup, 0.82, 1.18);
  const plateMap: Record<HatchbackVariant, string> = { mint: 'CT-108M', yellow: 'PK-332Y', coral: 'EC-645B' };
  const plateMat = ctx.addVehiclePlates(bodyGroup, plateMap[variant], [0, 0.30, 1.715], null);

  const hatchPivot = new THREE.Group();
  hatchPivot.name = 'trunkPivot';
  hatchPivot.position.set(0, roofY, -0.94);

  const hatchGlass = new THREE.Mesh(
    createCurvedGlassPaneGeo(-0.54, beltY - roofY, -0.02, -0.02, 0.56, 0.54, -0.035),
    glassTintMat.clone()
  );
  hatchGlass.name = 'rearGlass';
  (hatchGlass.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
  hatchPivot.add(hatchGlass);

  hatchPivot.add(ctx.createCornerShards('rearShards', [
    { pos: [-0.44, -0.44, -0.46], rot: [-0.6, 0, -0.3] },
    { pos: [0.44, -0.44, -0.46], rot: [-0.6, 0, 0.3] },
    { pos: [-0.44, -0.10, -0.14], rot: [2.2, 0, 0.3] },
    { pos: [0.44, -0.10, -0.14], rot: [2.2, 0, -0.3] }
  ]));

  const hatchLower = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.34, 0.08), paintMat);
  hatchLower.position.set(0, -0.68, -0.56);
  hatchLower.castShadow = true;
  hatchPivot.add(hatchLower);

  const hatchSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.048, 0.18), variant === 'yellow' ? glossBlackMat : roofMat);
  hatchSpoiler.position.set(0, 0.015, -0.08);
  hatchSpoiler.rotation.x = 0.10;
  hatchPivot.add(hatchSpoiler);

  const highStop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 0.025), brakeMat);
  highStop.position.set(0, 0.02, -0.17);
  hatchPivot.add(highStop);

  const rearWiper = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.022, 0.025), trimDarkMat);
  rearWiper.position.set(0.08, -0.50, -0.53);
  rearWiper.rotation.z = 0.16;
  hatchPivot.add(rearWiper);

  const hatchPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.125, 0.028), plateMat);
  hatchPlate.position.set(0, -0.75, -0.605);
  hatchPivot.add(hatchPlate);

  bodyGroup.add(hatchPivot);

  // Wrap-around vertical LED taillights
  ([-0.61, 0.61] as const).forEach((lx, idx) => {
    const side = Math.sign(lx);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.085), glossBlackMat);
    housing.position.set(lx, 0.65, -1.52);
    housing.rotation.y = -side * 0.22;
    bodyGroup.add(housing);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.22, 0.095), brakeMat.clone());
    tl.name = `taillight_${idx}`;
    tl.position.set(lx, 0.65, -1.53);
    tl.rotation.y = -side * 0.22;
    bodyGroup.add(tl);
  });

  const singlePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.18, 12), ctx.metalChrome);
  singlePipe.rotation.x = Math.PI / 2;
  singlePipe.position.set(-0.40, 0.215, -1.57);
  bodyGroup.add(singlePipe);

  const roofAntenna = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.010, 0.22, 6), glossBlackMat);
  roofAntenna.position.set(0, roofY + 0.13, -0.82);
  roofAntenna.rotation.x = -0.32;
  bodyGroup.add(roofAntenna);

  ctx.addVehicleUnderShadow(root, 1.82, 3.45);

  ctx.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
    trackHalfWidth: 0.78,
    halfWheelBase: halfWB,
    tireRadius: wheelR,
    tireWidth: 0.20,
    spokeCount: 8,
    coilColor: 0x38BDF8,
    rimMat
  });

  return root;
}

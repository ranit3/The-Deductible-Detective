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

export type RuggedSUVVariant = 'green' | 'white' | 'charcoal';

/**
 * Sculpted Modern Rugged 4x4 SUV (Highland Trail Green, Urban White, Dockside Charcoal)
 * with continuous tumblehome flanks, crowned contrast/body roof, gap-free swept A/B/C/D pillars,
 * beveled wheel-arch flares, honeycomb grille, LED projector headlamps, wrap-around bumpers & alloy wheels.
 */
export function createCarRuggedSUV(
  ctx: VehicleBuilderContext,
  variant: RuggedSUVVariant = 'green'
): THREE.Group {
  const root = new THREE.Group();
  const colorMap: Record<RuggedSUVVariant, number> = {
    green: 0x166A38,
    white: 0xE8EEF4,
    charcoal: 0x2B3646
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
    roughness: 0.16,
    metalness: 0.30
  });
  const roofMat = variant === 'white'
    ? glossBlackMat
    : (variant === 'green'
      ? new THREE.MeshStandardMaterial({ color: 0xF1F5F9, roughness: 0.18, metalness: 0.20 })
      : paintMat);
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xFFFFFF,
    emissive: 0xE0F2FE,
    emissiveIntensity: 1.4,
    roughness: 0.10
  });
  const skidMat = new THREE.MeshStandardMaterial({
    color: 0xCBD5E1,
    roughness: 0.30,
    metalness: 0.72
  });
  const grilleTex = Textures.createGrilleMeshTexture(5, 3);
  const grilleCoreOpts: THREE.MeshStandardMaterialParameters = {
    color: grilleTex ? 0xFFFFFF : 0x0B0F17,
    roughness: 0.70,
    metalness: 0.26
  };
  if (grilleTex) grilleCoreOpts.map = grilleTex;
  const grilleCoreMat = new THREE.MeshStandardMaterial(grilleCoreOpts);
  const rimMat = new THREE.MeshStandardMaterial({
    color: variant === 'white' ? 0x1E293B : 0xCBD5E1,
    roughness: 0.22,
    metalness: 0.85
  });

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'carBody';
  root.add(bodyGroup);

  const halfWB = 1.34;
  const wheelR = 0.41;
  const sillBottomY = 0.35;
  const sillTopY = 0.42;
  const beltY = 1.09;
  const roofY = 1.69;
  const doorFrontZ = 0.82;
  const doorRearZ = -0.18;
  const doorLen = doorFrontZ - doorRearZ;
  const doorH = beltY - sillTopY;
  const outerX = 0.96;
  const barrelBulge = 0.056;
  const roofHW = 0.75;

  // 1. Inner Structural Core + Smooth Convex Flank Skins
  const lowerFrontShape = new THREE.Shape();
  lowerFrontShape.moveTo(2.12, sillBottomY);
  lowerFrontShape.quadraticCurveTo(2.22, 0.56, 2.18, 0.90);
  lowerFrontShape.lineTo(2.08, 0.74);
  lowerFrontShape.lineTo(1.14, 0.74);
  lowerFrontShape.lineTo(1.08, beltY);
  lowerFrontShape.lineTo(0.82, beltY);
  lowerFrontShape.lineTo(0.82, sillBottomY);
  lowerFrontShape.lineTo(0.85, sillBottomY);
  lowerFrontShape.absarc(halfWB, 0.41, wheelR + 0.06, Math.PI, 0, true);
  lowerFrontShape.lineTo(2.12, sillBottomY);

  const lowerRearShape = new THREE.Shape();
  lowerRearShape.moveTo(-0.18, beltY);
  lowerRearShape.lineTo(-1.32, beltY);
  lowerRearShape.lineTo(-1.36, 0.58);
  lowerRearShape.lineTo(-2.02, 0.58);
  lowerRearShape.quadraticCurveTo(-2.14, 0.50, -2.06, sillBottomY);
  lowerRearShape.lineTo(-1.84, sillBottomY);
  lowerRearShape.absarc(-halfWB, 0.41, wheelR + 0.06, Math.PI, 0, true);
  lowerRearShape.lineTo(-0.18, sillBottomY);
  lowerRearShape.closePath();

  [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.62,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.045,
      bevelSegments: 3
    });
    geo.translate(0, 0, -0.81);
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
        zEnd: 2.16,
        yBottom: sillBottomY + 0.02,
        yTopFn: (z) => {
          const t = Math.max(0, Math.min(1, (z - 1.10) / (2.16 - 1.10)));
          return beltY - 0.14 * Math.pow(t, 1.45);
        },
        xProfileFn: (z, v) => {
          const noseTaper = z > 1.72 ? -0.11 * Math.pow((z - 1.72) / 0.44, 1.6) : 0;
          return outerX + defaultBodyBarrel(v, barrelBulge) + noseTaper;
        },
        archCenterZ: halfWB,
        archCenterY: 0.41,
        archRadius: wheelR + 0.065,
        sideSign
      }),
      paintMat
    );
    frontFlank.castShadow = true;
    frontFlank.receiveShadow = true;
    bodyGroup.add(frontFlank);

    const rearFlank = new THREE.Mesh(
      createFlankSkinGeo({
        zStart: -2.08,
        zEnd: doorRearZ,
        yBottom: sillBottomY + 0.02,
        yTopFn: () => beltY,
        xProfileFn: (z, v) => {
          const tailTaper = z < -1.72 ? -0.10 * Math.pow((-1.72 - z) / 0.36, 1.6) : 0;
          return outerX + defaultBodyBarrel(v, barrelBulge) + tailTaper;
        },
        archCenterZ: -halfWB,
        archCenterY: 0.41,
        archRadius: wheelR + 0.065,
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
    bodyWidth: 1.88,
    sillBottomY,
    beltY,
    seatX: 0.35
  });

  // 2. Wheel Well Liners, Heavy Beveled Arch Flares, Continuous Cladding & Running Boards
  const archGeo = createWheelArchFlareGeo(wheelR + 0.042, wheelR + 0.095, 0.072, 0.14);
  [-halfWB, halfWB].forEach(wz => {
    const wellLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelR + 0.06, wheelR + 0.06, 1.86, 22, 1, false, 0, Math.PI),
      trimDarkMat
    );
    wellLiner.rotation.z = Math.PI / 2;
    wellLiner.position.set(0, 0.41, wz);
    bodyGroup.add(wellLiner);

    [-0.96, 0.96].forEach(wx => {
      const flare = new THREE.Mesh(archGeo, claddingMat);
      flare.position.set(wx, 0.41, wz);
      bodyGroup.add(flare);
    });
  });

  ([-1, 1] as const).forEach(side => {
    const stepBoard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 1.68), claddingMat);
    stepBoard.position.set(side * 0.98, 0.31, 0);
    stepBoard.castShadow = true;
    bodyGroup.add(stepBoard);

    const stepStrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 1.64), skidMat);
    stepStrip.position.set(side * 1.055, 0.31, 0);
    bodyGroup.add(stepStrip);

    // Continuous rear lower armor strip lining up cleanly with door armor & wheel arch
    const rearArmor = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 0.72), claddingMat);
    rearArmor.position.set(side * 0.965, 0.49, -0.54);
    bodyGroup.add(rearArmor);

    const rearHandle = createSculptedHandle(side, glossBlackMat, trimDarkMat, 1.0);
    rearHandle.position.set(side * 0.995, 0.94, -0.76);
    bodyGroup.add(rearHandle);

    const rearBelt = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 1.62), glossBlackMat);
    rearBelt.position.set(side * 0.96, beltY + 0.005, -0.98);
    bodyGroup.add(rearBelt);
  });

  // 3. Crowned 2-Box Roof, Bowed Windshields & Gap-Free Swept Pillars
  const roofCap = new THREE.Mesh(
    createSculptedRoofGeo({
      width: 1.54,
      length: 2.48,
      thickness: 0.072,
      crown: 0.042,
      frontTaper: 0.045,
      rearTaper: 0.035,
      sideDrop: 0.024,
      endDrop: 0.022
    }),
    roofMat
  );
  roofCap.name = 'roofCap';
  roofCap.position.set(0, roofY + 0.022, -0.58);
  roofCap.castShadow = true;
  roofCap.receiveShadow = true;
  bodyGroup.add(roofCap);

  const windshieldGlass = new THREE.Mesh(
    createCurvedGlassPaneGeo(1.08, beltY - 0.01, 0.62, roofY, 0.80, 0.71, 0.05),
    glassTintMat.clone()
  );
  windshieldGlass.name = 'windshieldGlass';
  (windshieldGlass.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
  bodyGroup.add(windshieldGlass);

  bodyGroup.add(ctx.createCornerShards('windshieldShards', [
    { pos: [-0.66, 1.17, 0.98], rot: [0.6, 0, -0.3] },
    { pos: [0.66, 1.17, 0.98], rot: [0.6, 0, 0.3] },
    { pos: [-0.60, 1.58, 0.68], rot: [-2.4, 0, 0.3] },
    { pos: [0.60, 1.58, 0.68], rot: [-2.4, 0, -0.3] }
  ]));
  ctx.addWindshieldWipers(bodyGroup, trimDarkMat, beltY + 0.02, 1.07, 1.40);
  ctx.addGlassShatterPool(bodyGroup);

  const suvRearView = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.055, 0.028), trimDarkMat);
  suvRearView.position.set(0, roofY - 0.08, 0.64);
  bodyGroup.add(suvRearView);

  const qShape = new THREE.Shape();
  qShape.moveTo(-0.18, 0);
  qShape.lineTo(-0.18, roofY - beltY - 0.01);
  qShape.lineTo(-1.76, roofY - beltY - 0.01);
  qShape.lineTo(-1.86, 0);
  qShape.closePath();
  const qGeo = new THREE.ExtrudeGeometry(qShape, { depth: 0.024, bevelEnabled: false });
  qGeo.translate(0, 0, -0.012);
  const qTilt = Math.atan2(outerX - roofHW, roofY - beltY);

  ([-1, 1] as const).forEach(side => {
    bodyGroup.add(createPillarBetween(
      [side * (outerX - 0.05), beltY - 0.02, 1.02],
      [side * (roofHW - 0.06), roofY - 0.028, 0.60],
      0.074, 0.088, roofMat, 'aPillar'
    ));
    bodyGroup.add(createPillarBetween(
      [side * (outerX - 0.02), beltY - 0.02, -0.18],
      [side * (roofHW - 0.04), roofY - 0.022, -0.18],
      0.064, 0.115, glossBlackMat, 'bPillar'
    ));
    bodyGroup.add(createPillarBetween(
      [side * (outerX - 0.02), beltY - 0.02, -1.02],
      [side * (roofHW - 0.04), roofY - 0.022, -1.02],
      0.064, 0.115, glossBlackMat, 'cPillar'
    ));
    bodyGroup.add(createPillarBetween(
      [side * (outerX - 0.04), beltY - 0.02, -1.94],
      [side * (roofHW - 0.06), roofY - 0.028, -1.75],
      0.088, 0.13, roofMat, 'dPillar'
    ));

    const qHolder = new THREE.Group();
    qHolder.position.set(side * (outerX - 0.02), beltY, 0);
    qHolder.rotation.z = side * qTilt;
    const qGlass = new THREE.Mesh(qGeo, glassTintMat);
    qGlass.rotation.y = -Math.PI / 2;
    qHolder.add(qGlass);
    bodyGroup.add(qHolder);
  });

  // 4. Elevated Interior Seats & Steering Wheel
  [-0.35, 0.35].forEach(sx => {
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.13), trimDarkMat);
    back.position.set(sx, 1.18, 0.04);
    back.rotation.x = -0.14;
    bodyGroup.add(back);
    const hr = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.10), trimDarkMat);
    hr.position.set(sx, 1.50, -0.02);
    bodyGroup.add(hr);
  });
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.026, 8, 16), trimDarkMat);
  steeringWheel.position.set(0.35, 1.24, 0.56);
  steeringWheel.rotation.x = -0.42;
  bodyGroup.add(steeringWheel);

  // 5. Flush Sculpted Hinged Doors
  const glassH = roofY - beltY;
  const winShape = new THREE.Shape();
  winShape.moveTo(-0.04, 0);
  winShape.lineTo(-0.24, glassH - 0.01);
  winShape.lineTo(-doorLen + 0.03, glassH - 0.01);
  winShape.lineTo(-doorLen + 0.03, 0);
  winShape.closePath();
  const winGeo = new THREE.ExtrudeGeometry(winShape, { depth: 0.026, bevelEnabled: false });
  winGeo.translate(0, 0, -0.013);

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

    const innerCard = new THREE.Mesh(new THREE.BoxGeometry(0.05, doorH - 0.04, doorLen - 0.04), trimDarkMat);
    innerCard.position.set(-sign * 0.04, doorH * 0.5, -doorLen * 0.5);
    pivot.add(innerCard);

    const doorArmor = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.16, doorLen - 0.01), claddingMat);
    doorArmor.position.set(sign * 0.022, 0.08, -doorLen * 0.5);
    pivot.add(doorArmor);

    const beltBar = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, doorLen), glossBlackMat);
    beltBar.position.set(0, doorH + 0.005, -doorLen * 0.5);
    pivot.add(beltBar);

    const handleGrp = createSculptedHandle(sign, glossBlackMat, trimDarkMat, 1.0);
    handleGrp.position.set(sign * 0.038, doorH - 0.14, -doorLen + 0.20);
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

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.038, doorLen - 0.22), glossBlackMat);
    topBar.position.set(0, glassH - 0.019, -(0.24 + doorLen) * 0.5 + 0.02);
    windowHolder.add(topBar);
    pivot.add(windowHolder);

    const mirrorGrp = createAeroMirror(sign, glossBlackMat, variant === 'white' ? glossBlackMat : paintMat, 1.06);
    mirrorGrp.position.set(sign * 0.015, doorH + 0.01, -0.18);
    pivot.add(mirrorGrp);

    bodyGroup.add(pivot);
  });

  // 6. Roof Rails, Crossbars & Trim-Specific Expedition Gear
  [-0.62, 0.62].forEach(rx => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 2.02), variant === 'white' ? glossBlackMat : skidMat);
    rail.position.set(rx, roofY + 0.07, -0.60);
    bodyGroup.add(rail);
  });
  [-1.25, 0.05].forEach(rz => {
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.032, 0.065), glossBlackMat);
    crossbar.position.set(0, roofY + 0.095, rz);
    bodyGroup.add(crossbar);
  });

  if (variant === 'green' || variant === 'charcoal') {
    const basketFrame = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.06, 1.32), glossBlackMat);
    basketFrame.position.set(0, roofY + 0.135, -0.62);
    basketFrame.castShadow = true;
    bodyGroup.add(basketFrame);

    const lightBarHousing = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.058, 0.08), glossBlackMat);
    lightBarHousing.position.set(0, roofY + 0.11, 0.36);
    bodyGroup.add(lightBarHousing);

    const lightBarGlow = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.032, 0.03), drlMat);
    lightBarGlow.position.set(0, roofY + 0.11, 0.40);
    bodyGroup.add(lightBarGlow);
  } else {
    const sunroof = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.025, 1.24), glassTintMat);
    sunroof.position.set(0, roofY + 0.058, -0.42);
    bodyGroup.add(sunroof);
  }

  // 7. Curved Sculpted Hood (`hoodPivot`) & Engine Bay
  ctx.buildEngineBayAndHood(bodyGroup, paintMat, trimDarkMat, {
    cowlZ: 1.08,
    cowlY: beltY,
    noseZ: 2.16,
    noseY: 0.96,
    bayFloorY: 0.78,
    bayWidth: 1.36,
    hoodWidth: 1.44,
    fenderX: 0.84,
    fenderW: 0.24,
    curvedHood: true
  });
  const oldHood = bodyGroup.getObjectByName('hoodPivot')?.getObjectByName('hoodPanel') as THREE.Mesh | undefined;
  if (oldHood) {
    oldHood.geometry.dispose();
    oldHood.geometry = createSculptedHoodGeo({
      hoodLen: 1.08,
      dropY: beltY - 0.96,
      hoodWidth: 1.56,
      widthTaper: 0.08,
      crownArch: 0.030,
      noseWaterfall: 0.052,
      shoulderDrop: 0.042,
      powerDome: 0.028,
      twinCrease: 0.012
    });
  }

  // 8. Recessed Cargo Bay
  const cargoFloor = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.06, 0.78), trimDarkMat);
  cargoFloor.position.set(0, 0.60, -1.72);
  bodyGroup.add(cargoFloor);
  const cargoCrate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.36), ctx.woodTrim);
  cargoCrate.position.set(-0.28, 0.77, -1.68);
  bodyGroup.add(cargoCrate);
  const cargoBag = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.20, 0.32), claddingMat);
  cargoBag.position.set(0.30, 0.73, -1.68);
  bodyGroup.add(cargoBag);

  // 9. Sculpted Front Grille, LED Halo Headlamps, Wrap-Around Bumpers & Skid Plates
  const grilleGroup = new THREE.Group();
  grilleGroup.position.set(0, 0.77, 2.225);
  grilleGroup.rotation.x = -0.06;

  const gBack = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.31, 0.05), grilleCoreMat);
  grilleGroup.add(gBack);

  const gTopBar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.032, 0.07), claddingMat);
  gTopBar.position.y = 0.16;
  grilleGroup.add(gTopBar);
  const gBotBar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.032, 0.07), claddingMat);
  gBotBar.position.y = -0.16;
  grilleGroup.add(gBotBar);

  [-0.36, -0.18, 0, 0.18, 0.36].forEach(gx => {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.28, 0.068), variant === 'white' ? glossBlackMat : skidMat);
    slat.position.set(gx, 0, 0.015);
    grilleGroup.add(slat);
  });
  bodyGroup.add(grilleGroup);

  ([-0.71, 0.71] as const).forEach((lx, idx) => {
    const side = Math.sign(lx);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.19, 0.12), glossBlackMat);
    housing.name = `headlightBezel_${idx}`;
    housing.position.set(lx, 0.78, 2.19);
    housing.rotation.y = side * 0.16;
    bodyGroup.add(housing);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.011, 8, 20), drlMat);
    halo.position.set(lx, 0.78, 2.25);
    halo.rotation.y = side * 0.16;
    bodyGroup.add(halo);

    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), headlightMat.clone());
    lamp.name = `headlight_${idx}`;
    lamp.position.set(lx, 0.78, 2.255);
    lamp.scale.set(1.0, 1.0, 0.55);
    bodyGroup.add(lamp);

    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 12), amberMat.clone());
    fog.name = `headlightBlinker_${idx}`;
    fog.rotation.x = Math.PI / 2;
    fog.position.set(lx * 0.98, 0.45, 2.255);
    bodyGroup.add(fog);
  });

  const frontBumper = new THREE.Mesh(createWrapBumperGeo(0.94, 0.24, 0.20, 0.08, 1), claddingMat);
  frontBumper.name = 'frontBumper';
  frontBumper.position.set(0, 0.45, 2.18);
  frontBumper.castShadow = true;
  bodyGroup.add(frontBumper);

  const frontSkid = new THREE.Mesh(createWrapBumperGeo(0.56, 0.14, 0.16, 0.05, 1), skidMat);
  frontSkid.position.set(0, 0.35, 2.22);
  bodyGroup.add(frontSkid);

  const rearBumper = new THREE.Mesh(createWrapBumperGeo(0.94, 0.24, 0.19, 0.07, -1), claddingMat);
  rearBumper.name = 'rearBumper';
  rearBumper.position.set(0, 0.45, -2.09);
  rearBumper.castShadow = true;
  bodyGroup.add(rearBumper);

  const rearSkid = new THREE.Mesh(createWrapBumperGeo(0.56, 0.13, 0.15, 0.045, -1), skidMat);
  rearSkid.position.set(0, 0.35, -2.12);
  bodyGroup.add(rearSkid);

  ctx.addVehicleSmokePool(bodyGroup, 1.08, 1.65);

  // 10. Rear Tailgate (`trunkPivot`) & Wrap-Around Vertical LED Taillights
  ([-0.75, 0.75] as const).forEach((lx, idx) => {
    const side = Math.sign(lx);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.10), glossBlackMat);
    housing.position.set(lx, 0.84, -2.09);
    housing.rotation.y = -side * 0.18;
    bodyGroup.add(housing);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.27, 0.11), brakeMat.clone());
    tl.name = `taillight_${idx}`;
    tl.position.set(lx, 0.84, -2.10);
    tl.rotation.y = -side * 0.18;
    bodyGroup.add(tl);
  });

  const plateMap: Record<RuggedSUVVariant, string> = { green: 'TR-774G', white: 'UR-519W', charcoal: 'SV-903X' };
  const plateMat = ctx.addVehiclePlates(bodyGroup, plateMap[variant], [0, 0.45, 2.33], null);

  const suvTrunkPivot = new THREE.Group();
  suvTrunkPivot.name = 'trunkPivot';
  suvTrunkPivot.position.set(0, roofY, -1.78);

  const tailgateGlass = new THREE.Mesh(
    createCurvedGlassPaneGeo(-0.28, beltY - roofY, -0.02, -0.02, 0.68, 0.65, -0.03),
    glassTintMat.clone()
  );
  tailgateGlass.name = 'rearGlass';
  (tailgateGlass.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
  suvTrunkPivot.add(tailgateGlass);

  suvTrunkPivot.add(ctx.createCornerShards('rearShards', [
    { pos: [-0.56, -0.52, -0.24], rot: [-0.5, 0, -0.3] },
    { pos: [0.56, -0.52, -0.24], rot: [-0.5, 0, 0.3] },
    { pos: [-0.56, -0.12, -0.06], rot: [2.2, 0, 0.3] },
    { pos: [0.56, -0.12, -0.06], rot: [2.2, 0, -0.3] }
  ]));

  const tailgatePanel = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.52, 0.08), paintMat);
  tailgatePanel.position.set(0, -0.84, -0.28);
  tailgatePanel.castShadow = true;
  suvTrunkPivot.add(tailgatePanel);

  const tailgatePlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.03), plateMat);
  tailgatePlate.position.set(variant === 'white' ? 0 : -0.44, -0.96, -0.34);
  suvTrunkPivot.add(tailgatePlate);

  if (variant === 'green' || variant === 'charcoal') {
    const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.21, 22), ctx.carTire);
    spareTire.rotation.x = Math.PI / 2;
    spareTire.position.set(0, -0.80, -0.44);
    spareTire.castShadow = true;
    suvTrunkPivot.add(spareTire);

    const spareCover = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.23, 20), glossBlackMat);
    spareCover.rotation.x = Math.PI / 2;
    spareCover.position.set(0, -0.80, -0.445);
    suvTrunkPivot.add(spareCover);
  } else {
    const roofSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 0.22), glossBlackMat);
    roofSpoiler.position.set(0, 0.015, -0.08);
    suvTrunkPivot.add(roofSpoiler);
  }
  bodyGroup.add(suvTrunkPivot);

  [-0.60, 0.60].forEach(ex => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.22, 12), skidMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.34, -2.16);
    bodyGroup.add(pipe);
  });

  ctx.addVehicleUnderShadow(root, 2.28, 4.72);

  ctx.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
    trackHalfWidth: 0.96,
    halfWheelBase: halfWB,
    tireRadius: wheelR,
    tireWidth: 0.28,
    spokeCount: 8,
    coilColor: 0xF59E0B,
    rimMat
  });

  return root;
}

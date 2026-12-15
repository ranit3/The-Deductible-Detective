import * as THREE from 'three';
import { VehicleBuilderContext } from './VehicleContext';

export type RuggedSUVVariant = 'green' | 'white' | 'charcoal';

/**
 * Rugged Trail / Urban 2-Box SUV (Highland Trail Green, Urban White, Dockside Charcoal).
 */
export function createCarRuggedSUV(
  ctx: VehicleBuilderContext,
  variant: RuggedSUVVariant = 'green'
): THREE.Group {
  const root = new THREE.Group();
  const colorMap: Record<RuggedSUVVariant, number> = {
    green: 0x15803D,
    white: 0xF1F5F9,
    charcoal: 0x334155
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

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'carBody';
  root.add(bodyGroup);

  const doorFrontZ = 0.82;
  const doorRearZ = -0.16;

  // 1. Tall Rugged Front & Rear Lower Chassis Sections
  const lowerFrontShape = new THREE.Shape();
  lowerFrontShape.moveTo(2.14, 0.36);
  lowerFrontShape.lineTo(2.24, 0.64);
  lowerFrontShape.lineTo(2.18, 0.96);
  lowerFrontShape.lineTo(2.10, 0.74);
  lowerFrontShape.lineTo(1.14, 0.74);
  lowerFrontShape.lineTo(1.08, 1.08);
  lowerFrontShape.lineTo(0.84, 1.08);
  lowerFrontShape.lineTo(0.84, 0.36);
  lowerFrontShape.lineTo(0.85, 0.36);
  lowerFrontShape.absarc(1.34, 0.41, 0.49, Math.PI, 0, true);
  lowerFrontShape.lineTo(2.14, 0.36);

  const lowerRearShape = new THREE.Shape();
  lowerRearShape.moveTo(-0.20, 1.08);
  lowerRearShape.lineTo(-1.32, 1.08);
  lowerRearShape.lineTo(-1.36, 0.58);
  lowerRearShape.lineTo(-2.06, 0.58);
  lowerRearShape.lineTo(-2.14, 0.56);
  lowerRearShape.lineTo(-2.06, 0.36);
  lowerRearShape.lineTo(-1.82, 0.36);
  lowerRearShape.absarc(-1.34, 0.41, 0.49, Math.PI, 0, true);
  lowerRearShape.lineTo(-0.20, 0.36);
  lowerRearShape.closePath();

  [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.84,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.05,
      bevelSegments: 2
    });
    geo.translate(0, 0, -0.92);
    const mesh = new THREE.Mesh(geo, paintMat);
    mesh.name = idx === 0 ? 'frontClip' : 'rearClip';
    mesh.rotation.y = -Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bodyGroup.add(mesh);
  });

  ctx.buildCockpitTubAndSills(bodyGroup, paintMat, trimDarkMat, {
    doorFrontZ,
    doorRearZ,
    bodyWidth: 1.94,
    sillBottomY: 0.36,
    beltY: 1.08,
    seatX: 0.35
  });

  // 2. Heavy Wheel Well Liners, Matte Fender Flares & Side Running Boards
  [-1.34, 1.34].forEach(wz => {
    const wellLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.50, 0.50, 1.92, 16, 1, false, 0, Math.PI),
      trimDarkMat
    );
    wellLiner.rotation.z = Math.PI / 2;
    wellLiner.position.set(0, 0.41, wz);
    bodyGroup.add(wellLiner);

    [-0.96, 0.96].forEach(wx => {
      const flare = new THREE.Mesh(
        new THREE.TorusGeometry(0.49, 0.055, 6, 14, Math.PI),
        claddingMat
      );
      flare.rotation.y = Math.PI / 2;
      flare.position.set(wx, 0.41, wz);
      bodyGroup.add(flare);
    });
  });

  [-0.98, 0.98].forEach(sx => {
    const stepBoard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 1.62), claddingMat);
    stepBoard.position.set(sx, 0.32, 0.0);
    stepBoard.castShadow = true;
    bodyGroup.add(stepBoard);

    const rearArmor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.66), claddingMat);
    rearArmor.position.set(sx - Math.sign(sx) * 0.02, 0.52, -0.52);
    bodyGroup.add(rearArmor);

    const rearHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.18), trimDarkMat);
    rearHandle.position.set(sx, 0.92, -0.74);
    bodyGroup.add(rearHandle);
  });

  // 3. Tall 2-Box SUV Greenhouse & Roofline
  const roofMat = variant === 'white'
    ? new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.22, metalness: 0.35 })
    : paintMat;

  const windshieldShape = new THREE.Shape();
  windshieldShape.moveTo(1.10, 1.06);
  windshieldShape.lineTo(0.62, 1.66);
  windshieldShape.lineTo(0.54, 1.66);
  windshieldShape.lineTo(1.02, 1.06);
  windshieldShape.closePath();

  const rearGlassShape = new THREE.Shape();
  rearGlassShape.moveTo(-0.16, 1.06);
  rearGlassShape.lineTo(-0.16, 1.66);
  rearGlassShape.lineTo(-1.76, 1.66);
  rearGlassShape.lineTo(-1.76, 1.06);
  rearGlassShape.closePath();

  [windshieldShape, rearGlassShape].forEach((gs, idx) => {
    const geo = new THREE.ExtrudeGeometry(gs, {
      depth: 1.54,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 1
    });
    geo.translate(0, 0, -0.77);
    const mesh = new THREE.Mesh(geo, glassTintMat);
    if (idx === 0) mesh.name = 'windshieldGlass';
    mesh.rotation.y = -Math.PI / 2;
    bodyGroup.add(mesh);
  });

  bodyGroup.add(ctx.createCornerShards('windshieldShards', [
    { pos: [-0.68, 1.15, 0.98], rot: [0.6, 0, -0.3] },
    { pos: [0.68, 1.15, 0.98], rot: [0.6, 0, 0.3] },
    { pos: [-0.62, 1.56, 0.68], rot: [-2.4, 0, 0.3] },
    { pos: [0.62, 1.56, 0.68], rot: [-2.4, 0, -0.3] }
  ]));
  ctx.addWindshieldWipers(bodyGroup, trimDarkMat, 1.11, 1.07, 1.42);
  ctx.addGlassShatterPool(bodyGroup);

  const suvRearView = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.03), trimDarkMat);
  suvRearView.position.set(0, 1.58, 0.64);
  bodyGroup.add(suvRearView);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.09, 2.46), roofMat);
  roofCap.name = 'roofCap';
  roofCap.position.set(0, 1.69, -0.58);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  [-0.78, 0.78].forEach(px => {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.76, 0.10), roofMat);
    aPillar.name = 'aPillar';
    aPillar.position.set(px, 1.36, 0.85);
    aPillar.rotation.x = -0.68;
    bodyGroup.add(aPillar);

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.14), trimDarkMat);
    bPillar.name = 'bPillar';
    bPillar.position.set(px, 1.36, -0.14);
    bodyGroup.add(bPillar);

    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.14), trimDarkMat);
    cPillar.name = 'cPillar';
    cPillar.position.set(px, 1.36, -0.98);
    bodyGroup.add(cPillar);

    const dPillar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.64, 0.15), roofMat);
    dPillar.name = 'dPillar';
    dPillar.position.set(px, 1.375, -1.80);
    dPillar.rotation.x = 0.42;
    bodyGroup.add(dPillar);
  });

  // 4. Elevated SUV Cockpit Interior & Hinged Openable Doors
  [-0.35, 0.35].forEach(sx => {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.50, 0.14), trimDarkMat);
    seatBack.position.set(sx, 1.24, 0.06);
    seatBack.rotation.x = -0.14;
    bodyGroup.add(seatBack);
  });
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.028, 6, 12), trimDarkMat);
  steeringWheel.position.set(0.35, 1.24, 0.56);
  steeringWheel.rotation.x = -0.42;
  bodyGroup.add(steeringWheel);

  ctx.buildHingedCarDoors(bodyGroup, paintMat, trimDarkMat, glassTintMat, {
    doorFrontZ,
    doorRearZ,
    outerX: 0.98,
    sillTopY: 0.47,
    beltY: 1.08,
    roofY: 1.66,
    roofHalfWidth: 0.78,
    aPillarSlopeDX: 0.20,
    handleMat: trimDarkMat,
    claddingMat,
    claddingHeight: 0.22
  });

  // 5. Roof Rails, Crossbars & Trim-Specific Roof Gear
  [-0.64, 0.64].forEach(rx => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 2.05), ctx.metalChrome);
    rail.position.set(rx, 1.77, -0.62);
    bodyGroup.add(rail);
  });
  [-1.25, 0.05].forEach(rz => {
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.04, 0.08), trimDarkMat);
    crossbar.position.set(0, 1.79, rz);
    bodyGroup.add(crossbar);
  });

  if (variant === 'green' || variant === 'charcoal') {
    const basketFrame = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.08, 1.38), trimDarkMat);
    basketFrame.position.set(0, 1.84, -0.62);
    basketFrame.castShadow = true;
    bodyGroup.add(basketFrame);

    const lightBarHousing = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.08, 0.10), trimDarkMat);
    lightBarHousing.position.set(0, 1.81, 0.36);
    bodyGroup.add(lightBarHousing);

    const lightBarGlow = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.04), headlightMat);
    lightBarGlow.position.set(0, 1.81, 0.41);
    bodyGroup.add(lightBarGlow);
  } else if (variant === 'white') {
    const sunroof = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.03, 1.25), glassTintMat);
    sunroof.position.set(0, 1.74, -0.42);
    bodyGroup.add(sunroof);
  }

  ctx.buildEngineBayAndHood(bodyGroup, paintMat, trimDarkMat, {
    cowlZ: 1.10,
    cowlY: 1.08,
    noseZ: 2.16,
    noseY: 0.99,
    bayFloorY: 0.78,
    bayWidth: 1.36,
    hoodWidth: 1.38,
    fenderX: 0.82,
    fenderW: 0.30,
    curvedHood: true
  });

  // Recessed SUV Cargo Bay
  const cargoFloor = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.06, 0.78), trimDarkMat);
  cargoFloor.position.set(0, 0.60, -1.72);
  bodyGroup.add(cargoFloor);

  const cargoCrate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.36), ctx.woodTrim);
  cargoCrate.position.set(-0.28, 0.77, -1.68);
  bodyGroup.add(cargoCrate);

  const cargoBag = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.20, 0.32), claddingMat);
  cargoBag.position.set(0.30, 0.73, -1.68);
  bodyGroup.add(cargoBag);

  [-0.82, 0.82].forEach(qx => {
    const qWall = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.50, 0.78), paintMat);
    qWall.position.set(qx, 0.83, -1.72);
    qWall.castShadow = true;
    bodyGroup.add(qWall);
  });

  // 6. Bold SUV Front Grille, Rectangular LED Headlights & Aluminum Skid Plate
  const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.42, 0.09), claddingMat);
  grilleFrame.position.set(0, 0.78, 2.24);
  bodyGroup.add(grilleFrame);

  for (let gx = -0.36; gx <= 0.36; gx += 0.18) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.11), ctx.metalChrome);
    slat.position.set(gx, 0.78, 2.25);
    bodyGroup.add(slat);
  }

  [-0.74, 0.74].forEach((lx, idx) => {
    const lampHousing = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.18, 0.10), trimDarkMat);
    lampHousing.name = `headlightBezel_${idx}`;
    lampHousing.position.set(lx, 0.80, 2.22);
    bodyGroup.add(lampHousing);

    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.12), headlightMat.clone());
    lamp.name = `headlight_${idx}`;
    lamp.position.set(lx, 0.80, 2.23);
    bodyGroup.add(lamp);

    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 10), amberMat.clone());
    fog.name = `headlightBlinker_${idx}`;
    fog.rotation.x = Math.PI / 2;
    fog.position.set(lx, 0.48, 2.25);
    bodyGroup.add(fog);
  });

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.20, 0.16), claddingMat);
  frontBumper.name = 'frontBumper';
  frontBumper.position.set(0, 0.46, 2.24);
  frontBumper.castShadow = true;
  bodyGroup.add(frontBumper);

  const frontSkid = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 0.14), ctx.metalChrome);
  frontSkid.position.set(0, 0.36, 2.25);
  bodyGroup.add(frontSkid);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.22, 0.16), claddingMat);
  rearBumper.name = 'rearBumper';
  rearBumper.position.set(0, 0.46, -2.14);
  rearBumper.castShadow = true;
  bodyGroup.add(rearBumper);
  ctx.addVehicleSmokePool(bodyGroup, 1.08, 1.65);

  const rearSkid = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 0.14), ctx.metalChrome);
  rearSkid.position.set(0, 0.36, -2.15);
  bodyGroup.add(rearSkid);

  // 7. Rear Tailgate
  [-0.78, 0.78].forEach((lx, idx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.36, 0.10), brakeMat.clone());
    tl.name = `taillight_${idx}`;
    tl.position.set(lx, 0.84, -2.14);
    bodyGroup.add(tl);
  });

  const plateMap: Record<RuggedSUVVariant, string> = { green: 'TR-774G', white: 'UR-519W', charcoal: 'SV-903X' };
  const plateMat = ctx.addVehiclePlates(bodyGroup, plateMap[variant], [0, 0.46, 2.33], null);

  const suvTrunkPivot = new THREE.Group();
  suvTrunkPivot.name = 'trunkPivot';
  suvTrunkPivot.position.set(0, 1.68, -1.78);

  const tailgateGlass = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.62, 0.04), glassTintMat);
  tailgateGlass.name = 'rearGlass';
  tailgateGlass.position.set(0, -0.30, -0.14);
  tailgateGlass.rotation.x = 0.45;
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
    const spareTire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 0.22, 18),
      ctx.carTire
    );
    spareTire.rotation.x = Math.PI / 2;
    spareTire.position.set(0, -0.80, -0.44);
    spareTire.castShadow = true;
    suvTrunkPivot.add(spareTire);

    const spareHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.20, 0.20, 0.24, 14),
      ctx.metalChrome
    );
    spareHub.rotation.x = Math.PI / 2;
    spareHub.position.set(0, -0.80, -0.44);
    suvTrunkPivot.add(spareHub);
  } else if (variant === 'white') {
    const roofSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.07, 0.24), roofMat);
    roofSpoiler.position.set(0, 0.01, -0.08);
    suvTrunkPivot.add(roofSpoiler);
  }
  bodyGroup.add(suvTrunkPivot);

  [-0.62, 0.62].forEach(ex => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 10), ctx.metalChrome);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.34, -2.16);
    bodyGroup.add(pipe);
  });

  // 8. Soft Underbody Contact Shadow
  ctx.addVehicleUnderShadow(root, 2.3, 4.7);

  // 9. 4 Chunky 6-Spoke Off-Road/SUV Wheels
  ctx.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
    trackHalfWidth: 0.98,
    halfWheelBase: 1.34,
    tireRadius: 0.41,
    tireWidth: 0.28,
    spokeCount: 6,
    coilColor: 0xF59E0B
  });

  return root;
}

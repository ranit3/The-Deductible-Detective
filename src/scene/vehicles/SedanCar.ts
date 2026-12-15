import * as THREE from 'three';
import { VehicleBuilderContext } from './VehicleContext';

export type SedanVariant = 'red' | 'navy' | 'cream' | 'silver';

/**
 * Classic 3-Box Fastback Sedan (Red Sport, Navy Patrol, Cream Town, Silver Executive).
 */
export function createCarSedan(
  ctx: VehicleBuilderContext,
  variant: SedanVariant = 'red'
): THREE.Group {
  const root = new THREE.Group();
  const colorMap: Record<SedanVariant, number> = {
    red: 0xDC2626,
    navy: 0x1E3A8A,
    cream: 0xD97706,
    silver: 0x94A3B8
  };
  const {
    paintMat,
    trimDarkMat,
    glassTintMat,
    headlightMat,
    brakeMat,
    amberMat
  } = ctx.createVehicleMaterials(colorMap[variant]);

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'carBody';
  root.add(bodyGroup);

  const doorFrontZ = 0.78;
  const doorRearZ = -0.16;

  // 1. Sculpted Front & Rear Lower Chassis Sections (recessed engine bay, doorway & trunk bay)
  const lowerFrontShape = new THREE.Shape();
  lowerFrontShape.moveTo(2.02, 0.24);
  lowerFrontShape.lineTo(2.10, 0.50);
  lowerFrontShape.lineTo(2.02, 0.64);
  lowerFrontShape.lineTo(1.94, 0.46);
  lowerFrontShape.lineTo(1.06, 0.46);
  lowerFrontShape.lineTo(1.02, 0.84);
  lowerFrontShape.lineTo(0.80, 0.85);
  lowerFrontShape.lineTo(0.80, 0.24);
  lowerFrontShape.lineTo(0.81, 0.24);
  lowerFrontShape.absarc(1.22, 0.30, 0.41, Math.PI, 0, true);
  lowerFrontShape.lineTo(2.02, 0.24);

  const lowerRearShape = new THREE.Shape();
  lowerRearShape.moveTo(-0.19, 0.85);
  lowerRearShape.lineTo(-1.34, 0.86);
  lowerRearShape.lineTo(-1.38, 0.56);
  lowerRearShape.lineTo(-1.94, 0.56);
  lowerRearShape.lineTo(-1.98, 0.78);
  lowerRearShape.lineTo(-2.02, 0.78);
  lowerRearShape.lineTo(-2.06, 0.42);
  lowerRearShape.lineTo(-1.98, 0.24);
  lowerRearShape.lineTo(-1.62, 0.24);
  lowerRearShape.absarc(-1.22, 0.30, 0.41, Math.PI, 0, true);
  lowerRearShape.lineTo(-0.19, 0.24);
  lowerRearShape.closePath();

  [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.70,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.05,
      bevelSegments: 2
    });
    geo.translate(0, 0, -0.85);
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
    bodyWidth: 1.80,
    sillBottomY: 0.24,
    beltY: 0.85,
    seatX: 0.32
  });

  // 2. Dark Wheel Well Liners & Flared Fender Lips
  [-1.22, 1.22].forEach(wz => {
    const wellLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 1.78, 16, 1, false, 0, Math.PI),
      trimDarkMat
    );
    wellLiner.rotation.z = Math.PI / 2;
    wellLiner.position.set(0, 0.30, wz);
    bodyGroup.add(wellLiner);

    [-0.89, 0.89].forEach(wx => {
      const flare = new THREE.Mesh(
        new THREE.TorusGeometry(0.41, 0.045, 6, 14, Math.PI),
        trimDarkMat
      );
      flare.rotation.y = Math.PI / 2;
      flare.position.set(wx, 0.30, wz);
      bodyGroup.add(flare);
    });
  });

  // 3. Tapered Fastback Cabin Roof & Glass Greenhouse
  const cabinMat = variant === 'red'
    ? new THREE.MeshStandardMaterial({ color: 0xFEF2F2, roughness: 0.25, metalness: 0.2 })
    : paintMat;

  const windshieldShape = new THREE.Shape();
  windshieldShape.moveTo(1.06, 0.82);
  windshieldShape.lineTo(0.56, 1.32);
  windshieldShape.lineTo(0.48, 1.32);
  windshieldShape.lineTo(0.98, 0.82);
  windshieldShape.closePath();

  const rearGlassShape = new THREE.Shape();
  rearGlassShape.moveTo(-0.16, 0.82);
  rearGlassShape.lineTo(-0.16, 1.32);
  rearGlassShape.lineTo(-0.72, 1.32);
  rearGlassShape.lineTo(-1.38, 0.82);
  rearGlassShape.closePath();

  [windshieldShape, rearGlassShape].forEach((gs, idx) => {
    const geo = new THREE.ExtrudeGeometry(gs, {
      depth: 1.36,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 1
    });
    geo.translate(0, 0, -0.68);
    const mesh = new THREE.Mesh(geo, glassTintMat);
    mesh.name = idx === 0 ? 'windshieldGlass' : 'rearGlass';
    mesh.rotation.y = -Math.PI / 2;
    bodyGroup.add(mesh);
  });

  bodyGroup.add(ctx.createCornerShards('windshieldShards', [
    { pos: [-0.60, 0.90, 0.96], rot: [0.6, 0, -0.3] },
    { pos: [0.60, 0.90, 0.96], rot: [0.6, 0, 0.3] },
    { pos: [-0.54, 1.24, 0.62], rot: [-2.4, 0, 0.3] },
    { pos: [0.54, 1.24, 0.62], rot: [-2.4, 0, -0.3] }
  ]));
  bodyGroup.add(ctx.createCornerShards('rearShards', [
    { pos: [-0.58, 0.90, -1.26], rot: [-0.7, 0, -0.25] },
    { pos: [0.58, 0.90, -1.26], rot: [-0.7, 0, 0.25] },
    { pos: [-0.52, 1.24, -0.80], rot: [2.3, 0, 0.25] },
    { pos: [0.52, 1.24, -0.80], rot: [2.3, 0, -0.25] }
  ]));
  ctx.addWindshieldWipers(bodyGroup, trimDarkMat, 0.87, 1.03, 1.24);
  ctx.addGlassShatterPool(bodyGroup);

  const rearView = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.055, 0.03), trimDarkMat);
  rearView.position.set(0, 1.25, 0.56);
  bodyGroup.add(rearView);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 1.32), cabinMat);
  roofCap.name = 'roofCap';
  roofCap.position.set(0, 1.35, -0.08);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  [-0.69, 0.69].forEach(px => {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.68, 0.09), cabinMat);
    aPillar.name = 'aPillar';
    aPillar.position.set(px, 1.09, 0.80);
    aPillar.rotation.x = -0.785;
    bodyGroup.add(aPillar);

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.50, 0.12), trimDarkMat);
    bPillar.name = 'bPillar';
    bPillar.position.set(px, 1.08, -0.14);
    bodyGroup.add(bPillar);

    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.12), cabinMat);
    cPillar.name = 'cPillar';
    cPillar.position.set(px, 1.09, -1.03);
    cPillar.rotation.x = 0.912;
    bodyGroup.add(cPillar);
  });

  // 4. Visible Cockpit Interior
  [-0.32, 0.32].forEach(sx => {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.12), trimDarkMat);
    seatBack.position.set(sx, 0.95, -0.02);
    seatBack.rotation.x = -0.18;
    bodyGroup.add(seatBack);
  });
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 6, 12), trimDarkMat);
  steeringWheel.position.set(0.32, 0.98, 0.48);
  steeringWheel.rotation.x = -0.45;
  bodyGroup.add(steeringWheel);

  // 5. Rear Side Trim & Hinged Openable Front Doors
  const goldStripeMat = variant === 'navy'
    ? new THREE.MeshStandardMaterial({ color: 0xFBBF24, roughness: 0.3, metalness: 0.65 })
    : undefined;

  [-0.91, 0.91].forEach(sx => {
    const rearMolding = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.64), ctx.metalChrome);
    rearMolding.position.set(sx, 0.56, -0.50);
    bodyGroup.add(rearMolding);

    const rearHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.16), ctx.metalChrome);
    rearHandle.position.set(sx, 0.74, -0.68);
    bodyGroup.add(rearHandle);

    if (goldStripeMat) {
      const rearStripe = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 1.32), goldStripeMat);
      rearStripe.position.set(sx, 0.63, -0.84);
      bodyGroup.add(rearStripe);

      const frontStripe = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 0.62), goldStripeMat);
      frontStripe.position.set(sx, 0.63, 1.12);
      bodyGroup.add(frontStripe);
    }
  });

  ctx.buildHingedCarDoors(bodyGroup, paintMat, trimDarkMat, glassTintMat, {
    doorFrontZ,
    doorRearZ,
    outerX: 0.90,
    sillTopY: 0.35,
    beltY: 0.85,
    roofY: 1.32,
    roofHalfWidth: 0.69,
    aPillarSlopeDX: 0.22,
    moldingMat: ctx.metalChrome,
    moldingYOffset: 0.21,
    goldStripeMat
  });

  // 6. Front End: Slatted Radiator Grille + Emblem, Dual Headlights, Chrome Bumper, License Plate
  const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.28, 0.08), ctx.metalChrome);
  grilleFrame.position.set(0, 0.52, 2.09);
  bodyGroup.add(grilleFrame);

  const grilleCore = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 0.10), trimDarkMat);
  grilleCore.position.set(0, 0.52, 2.09);
  bodyGroup.add(grilleCore);

  const grilleBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.03, 12), ctx.metalChrome);
  grilleBadge.rotation.x = Math.PI / 2;
  grilleBadge.position.set(0, 0.52, 2.14);
  bodyGroup.add(grilleBadge);

  [-0.90, 0.90].forEach(sx => {
    const repeater = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.09), amberMat);
    repeater.position.set(sx, 0.66, 0.94);
    bodyGroup.add(repeater);
  });
  const fuelCap = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.14, 0.16), trimDarkMat);
  fuelCap.position.set(0.90, 0.72, -1.26);
  bodyGroup.add(fuelCap);

  [-0.68, 0.68].forEach((lx, idx) => {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.08, 14), ctx.metalChrome);
    bezel.name = `headlightBezel_${idx}`;
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(lx, 0.57, 2.11);
    bodyGroup.add(bezel);

    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.10, 14), headlightMat.clone());
    lamp.name = `headlight_${idx}`;
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(lx, 0.57, 2.12);
    bodyGroup.add(lamp);

    const blinker = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.08), amberMat.clone());
    blinker.name = `headlightBlinker_${idx}`;
    blinker.position.set(lx + (lx > 0 ? 0.13 : -0.13), 0.57, 2.08);
    bodyGroup.add(blinker);
  });

  [-2.07, 2.13].forEach(bz => {
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.12, 0.12), ctx.metalChrome);
    bumper.name = bz < 0 ? 'rearBumper' : 'frontBumper';
    bumper.position.set(0, 0.32, bz);
    bumper.castShadow = true;
    bodyGroup.add(bumper);
  });
  ctx.addVehicleSmokePool(bodyGroup, 0.86, 1.55);

  const plateMap: Record<SedanVariant, string> = { navy: 'AGY-001', red: 'PR-084F', cream: 'CL-209B', silver: 'EX-412K' };
  ctx.addVehiclePlates(bodyGroup, plateMap[variant], [0, 0.34, 2.19], [0, 0.54, -2.07]);

  // 7. Rear End: Tail Lamp Housing, Brake Lights & Dual Chrome Exhaust Pipes
  const tailPanel = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.22, 0.06), trimDarkMat);
  tailPanel.position.set(0, 0.56, -2.05);
  bodyGroup.add(tailPanel);

  [-0.64, 0.64].forEach((lx, idx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), brakeMat.clone());
    tl.name = `taillight_${idx}`;
    tl.position.set(lx, 0.56, -2.06);
    bodyGroup.add(tl);

    const rev = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.085), ctx.metalChrome);
    rev.position.set(lx + (lx > 0 ? -0.10 : 0.10), 0.51, -2.06);
    bodyGroup.add(rev);
  });

  [-0.52, -0.38].forEach(ex => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 10), ctx.metalChrome);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.22, -2.08);
    bodyGroup.add(pipe);
  });

  ctx.buildEngineBayAndHood(bodyGroup, paintMat, trimDarkMat, {
    cowlZ: 1.06,
    cowlY: 0.85,
    noseZ: 2.02,
    noseY: 0.67,
    bayFloorY: 0.50,
    bayWidth: 1.24,
    hoodWidth: 1.28,
    fenderX: 0.76,
    fenderW: 0.28
  });

  // Recessed Sedan Trunk Bay, Rear Quarter Rails & Hinged Trunk Lid
  const trunkFloor = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.05, 0.58), trimDarkMat);
  trunkFloor.position.set(0, 0.58, -1.66);
  bodyGroup.add(trunkFloor);

  const trunkSpare = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 14), ctx.carTire);
  trunkSpare.position.set(-0.22, 0.64, -1.66);
  bodyGroup.add(trunkSpare);

  const trunkCase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.26), ctx.woodTrim);
  trunkCase.position.set(0.26, 0.68, -1.66);
  bodyGroup.add(trunkCase);

  [-0.76, 0.76].forEach(qx => {
    const qRail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.64), paintMat);
    qRail.position.set(qx, 0.70, -1.66);
    qRail.rotation.x = -0.07;
    qRail.castShadow = true;
    bodyGroup.add(qRail);
  });

  const trunkPivot = new THREE.Group();
  trunkPivot.name = 'trunkPivot';
  trunkPivot.position.set(0, 0.85, -1.34);

  const trunkLid = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.055, 0.67), paintMat);
  trunkLid.position.set(0, -0.03, -0.33);
  trunkLid.rotation.x = -0.07;
  trunkLid.castShadow = true;
  trunkLid.receiveShadow = true;
  trunkPivot.add(trunkLid);

  const trunkTrim = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.035, 0.04), ctx.metalChrome);
  trunkTrim.position.set(0, -0.05, -0.66);
  trunkPivot.add(trunkTrim);

  if (variant === 'red') {
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.05, 0.24), trimDarkMat);
    spoiler.position.set(0, 0.07, -0.56);
    [-0.55, 0.55].forEach(sx => {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.14), trimDarkMat);
      strut.position.set(sx, 0.0, -0.56);
      trunkPivot.add(strut);
    });
    trunkPivot.add(spoiler);
  }
  bodyGroup.add(trunkPivot);

  // 8. Variant Trim
  if (variant === 'navy') {
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.22), ctx.metalChrome);
    barBase.position.set(0, 1.40, -0.05);
    bodyGroup.add(barBase);

    const podL = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.11, 0.20),
      new THREE.MeshStandardMaterial({ color: 0xF59E0B, emissive: 0xFBBF24, emissiveIntensity: 0.9 })
    );
    podL.position.set(-0.26, 1.46, -0.05);
    bodyGroup.add(podL);

    const podR = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.11, 0.20),
      new THREE.MeshStandardMaterial({ color: 0x0284C7, emissive: 0x38BDF8, emissiveIntensity: 0.9 })
    );
    podR.position.set(0.26, 1.46, -0.05);
    bodyGroup.add(podR);

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, 0.85, 6), ctx.metalChrome);
    antenna.position.set(-0.72, 1.24, -1.65);
    antenna.rotation.x = -0.15;
    bodyGroup.add(antenna);
  }

  // 9. Soft Underbody Ambient Contact Shadow
  ctx.addVehicleUnderShadow(root, 2.1, 4.4);

  // 10. 4 Articulated 5-Spoke Deep-Dish Alloy Wheels + Visible Coilover Struts
  ctx.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
    trackHalfWidth: 0.92,
    halfWheelBase: 1.22,
    tireRadius: 0.34,
    tireWidth: 0.24,
    spokeCount: 5,
    coilColor: 0xEF4444
  });

  return root;
}

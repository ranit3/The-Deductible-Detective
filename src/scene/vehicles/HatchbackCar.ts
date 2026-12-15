import * as THREE from 'three';
import { VehicleBuilderContext } from './VehicleContext';

export type HatchbackVariant = 'mint' | 'yellow' | 'coral';

/**
 * Sculpted Compact Small Hatchback / City Car (Mint, Yellow, Coral).
 */
export function createCarHatchback(
  ctx: VehicleBuilderContext,
  variant: HatchbackVariant = 'mint'
): THREE.Group {
  const root = new THREE.Group();
  const colorMap: Record<HatchbackVariant, number> = {
    mint: 0x14B8A6,
    yellow: 0xEAB308,
    coral: 0xF97316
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

  const doorFrontZ = 0.58;
  const doorRearZ = -0.44;

  // 1. Compact Short-Overhang Front & Rear Lower Body
  const lowerFrontShape = new THREE.Shape();
  lowerFrontShape.moveTo(1.56, 0.22);
  lowerFrontShape.lineTo(1.64, 0.44);
  lowerFrontShape.lineTo(1.56, 0.58);
  lowerFrontShape.lineTo(1.50, 0.41);
  lowerFrontShape.lineTo(0.84, 0.41);
  lowerFrontShape.lineTo(0.80, 0.79);
  lowerFrontShape.lineTo(0.61, 0.80);
  lowerFrontShape.lineTo(0.61, 0.22);
  lowerFrontShape.lineTo(0.62, 0.22);
  lowerFrontShape.absarc(0.98, 0.28, 0.36, Math.PI, 0, true);
  lowerFrontShape.lineTo(1.56, 0.22);

  const lowerRearShape = new THREE.Shape();
  lowerRearShape.moveTo(-0.48, 0.81);
  lowerRearShape.lineTo(-1.08, 0.81);
  lowerRearShape.lineTo(-1.12, 0.46);
  lowerRearShape.lineTo(-1.54, 0.46);
  lowerRearShape.lineTo(-1.58, 0.62);
  lowerRearShape.lineTo(-1.56, 0.26);
  lowerRearShape.lineTo(-1.34, 0.22);
  lowerRearShape.absarc(-0.98, 0.28, 0.36, Math.PI, 0, true);
  lowerRearShape.lineTo(-0.48, 0.22);
  lowerRearShape.closePath();

  [lowerFrontShape, lowerRearShape].forEach((shape, idx) => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1.48,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2
    });
    geo.translate(0, 0, -0.74);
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
    bodyWidth: 1.56,
    sillBottomY: 0.22,
    beltY: 0.80,
    seatX: 0.27
  });

  // 2. Compact Wheel Well Liners & Subtle Fender Trim
  [-0.98, 0.98].forEach(wz => {
    const wellLiner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.37, 0.37, 1.56, 16, 1, false, 0, Math.PI),
      trimDarkMat
    );
    wellLiner.rotation.z = Math.PI / 2;
    wellLiner.position.set(0, 0.28, wz);
    bodyGroup.add(wellLiner);

    [-0.78, 0.78].forEach(wx => {
      const flare = new THREE.Mesh(
        new THREE.TorusGeometry(0.36, 0.038, 6, 14, Math.PI),
        trimDarkMat
      );
      flare.rotation.y = Math.PI / 2;
      flare.position.set(wx, 0.28, wz);
      bodyGroup.add(flare);
    });
  });

  // 3. Tall Bubble-Roof Hatchback Greenhouse
  const roofColorMap: Record<HatchbackVariant, number> = {
    mint: 0xF8FAFC,
    yellow: 0x0F172A,
    coral: 0xFEF3C7
  };
  const roofMat = new THREE.MeshStandardMaterial({
    color: roofColorMap[variant],
    roughness: 0.24,
    metalness: 0.25
  });

  const windshieldShape = new THREE.Shape();
  windshieldShape.moveTo(0.80, 0.78);
  windshieldShape.lineTo(0.28, 1.32);
  windshieldShape.lineTo(0.20, 1.32);
  windshieldShape.lineTo(0.72, 0.78);
  windshieldShape.closePath();

  const rearGlassShape = new THREE.Shape();
  rearGlassShape.moveTo(-0.44, 0.78);
  rearGlassShape.lineTo(-0.44, 1.32);
  rearGlassShape.lineTo(-0.92, 1.32);
  rearGlassShape.lineTo(-0.94, 0.78);
  rearGlassShape.closePath();

  [windshieldShape, rearGlassShape].forEach((gs, idx) => {
    const geo = new THREE.ExtrudeGeometry(gs, {
      depth: 1.24,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 1
    });
    geo.translate(0, 0, -0.62);
    const mesh = new THREE.Mesh(geo, glassTintMat);
    if (idx === 0) mesh.name = 'windshieldGlass';
    mesh.rotation.y = -Math.PI / 2;
    bodyGroup.add(mesh);
  });

  bodyGroup.add(ctx.createCornerShards('windshieldShards', [
    { pos: [-0.54, 0.88, 0.72], rot: [0.6, 0, -0.3] },
    { pos: [0.54, 0.88, 0.72], rot: [0.6, 0, 0.3] },
    { pos: [-0.48, 1.22, 0.36], rot: [-2.4, 0, 0.3] },
    { pos: [0.48, 1.22, 0.36], rot: [-2.4, 0, -0.3] }
  ]));
  ctx.addWindshieldWipers(bodyGroup, trimDarkMat, 0.82, 0.78, 1.08);
  ctx.addGlassShatterPool(bodyGroup);

  const hatchRearView = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.03), trimDarkMat);
  hatchRearView.position.set(0, 1.24, 0.28);
  bodyGroup.add(hatchRearView);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.08, 1.24), roofMat);
  roofCap.name = 'roofCap';
  roofCap.position.set(0, 1.35, -0.32);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  [-0.63, 0.63].forEach(px => {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.73, 0.08), trimDarkMat);
    aPillar.name = 'aPillar';
    aPillar.position.set(px, 1.065, 0.55);
    aPillar.rotation.x = -0.756;
    bodyGroup.add(aPillar);

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.54, 0.11), trimDarkMat);
    bPillar.name = 'bPillar';
    bPillar.position.set(px, 1.06, -0.42);
    bodyGroup.add(bPillar);

    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.73, 0.15), paintMat);
    cPillar.name = 'cPillar';
    cPillar.position.set(px, 1.065, -1.17);
    cPillar.rotation.x = 0.756;
    bodyGroup.add(cPillar);
  });

  // 4. Compact Interior & Hinged Openable Hatchback Doors
  [-0.27, 0.27].forEach(sx => {
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.11), trimDarkMat);
    seatBack.position.set(sx, 0.94, -0.22);
    seatBack.rotation.x = -0.16;
    bodyGroup.add(seatBack);
  });
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.024, 6, 12), trimDarkMat);
  steeringWheel.position.set(0.27, 0.95, 0.30);
  steeringWheel.rotation.x = -0.45;
  bodyGroup.add(steeringWheel);

  ctx.buildHingedCarDoors(bodyGroup, paintMat, trimDarkMat, glassTintMat, {
    doorFrontZ,
    doorRearZ,
    outerX: 0.78,
    sillTopY: 0.33,
    beltY: 0.80,
    roofY: 1.32,
    roofHalfWidth: 0.63,
    aPillarSlopeDX: 0.28,
    moldingMat: trimDarkMat,
    moldingYOffset: 0.16,
    moldingHeight: 0.05,
    roundMirror: true,
    mirrorMat: roofMat
  });

  // 5. Friendly Hatchback Front Face
  const lowerGrille = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.18, 0.08), trimDarkMat);
  lowerGrille.name = 'frontBumper';
  lowerGrille.position.set(0, 0.38, 1.63);
  bodyGroup.add(lowerGrille);

  const upperSlot = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.08), trimDarkMat);
  upperSlot.position.set(0, 0.56, 1.61);
  bodyGroup.add(upperSlot);

  [-0.55, 0.55].forEach((lx, idx) => {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.08, 14), ctx.metalChrome);
    bezel.name = `headlightBezel_${idx}`;
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(lx, 0.56, 1.61);
    bodyGroup.add(bezel);

    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.10, 14), headlightMat.clone());
    lamp.name = `headlight_${idx}`;
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(lx, 0.56, 1.62);
    bodyGroup.add(lamp);

    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 10), amberMat.clone());
    fog.name = `headlightBlinker_${idx}`;
    fog.rotation.x = Math.PI / 2;
    fog.position.set(lx + (lx > 0 ? 0.05 : -0.05), 0.37, 1.63);
    bodyGroup.add(fog);
  });

  ctx.buildEngineBayAndHood(bodyGroup, paintMat, trimDarkMat, {
    cowlZ: 0.82,
    cowlY: 0.80,
    noseZ: 1.54,
    noseY: 0.62,
    bayFloorY: 0.45,
    bayWidth: 1.04,
    hoodWidth: 1.08,
    fenderX: 0.66,
    fenderW: 0.24
  });

  // Recessed Hatchback Boot Floor
  const bootFloor = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.05, 0.48), trimDarkMat);
  bootFloor.position.set(0, 0.48, -1.28);
  bodyGroup.add(bootFloor);

  const bootBag = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.28), ctx.woodTrim);
  bootBag.position.set(0.08, 0.58, -1.26);
  bodyGroup.add(bootBag);

  [-0.65, 0.65].forEach(qx => {
    const qWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.48), paintMat);
    qWall.position.set(qx, 0.64, -1.28);
    qWall.castShadow = true;
    bodyGroup.add(qWall);
  });

  // 6. Rear Hatchback Door
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.10), trimDarkMat);
  rearBumper.name = 'rearBumper';
  rearBumper.position.set(0, 0.30, -1.58);
  bodyGroup.add(rearBumper);
  ctx.addVehicleSmokePool(bodyGroup, 0.82, 1.18);

  const plateMap: Record<HatchbackVariant, string> = { mint: 'CT-108M', yellow: 'PK-332Y', coral: 'EC-645B' };
  const plateMat = ctx.addVehiclePlates(bodyGroup, plateMap[variant], [0, 0.30, 1.68], null);

  const hatchPivot = new THREE.Group();
  hatchPivot.name = 'trunkPivot';
  hatchPivot.position.set(0, 1.35, -0.94);

  const hatchGlass = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.68, 0.04), glassTintMat);
  hatchGlass.name = 'rearGlass';
  hatchGlass.position.set(0, -0.26, -0.28);
  hatchGlass.rotation.x = 0.72;
  hatchPivot.add(hatchGlass);

  hatchPivot.add(ctx.createCornerShards('rearShards', [
    { pos: [-0.44, -0.44, -0.46], rot: [-0.6, 0, -0.3] },
    { pos: [0.44, -0.44, -0.46], rot: [-0.6, 0, 0.3] },
    { pos: [-0.44, -0.10, -0.14], rot: [2.2, 0, 0.3] },
    { pos: [0.44, -0.10, -0.14], rot: [2.2, 0, -0.3] }
  ]));

  const hatchLower = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.34, 0.07), paintMat);
  hatchLower.position.set(0, -0.68, -0.56);
  hatchLower.castShadow = true;
  hatchPivot.add(hatchLower);

  const hatchSpoiler = new THREE.Mesh(
    new THREE.BoxGeometry(1.26, 0.06, 0.22),
    variant === 'yellow' ? trimDarkMat : roofMat
  );
  hatchSpoiler.position.set(0, 0.01, -0.08);
  hatchSpoiler.rotation.x = 0.12;
  hatchPivot.add(hatchSpoiler);

  const rearWiper = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.03), trimDarkMat);
  rearWiper.position.set(0.08, -0.50, -0.52);
  rearWiper.rotation.z = 0.18;
  hatchPivot.add(rearWiper);

  const hatchPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.03), plateMat);
  hatchPlate.position.set(0, -0.76, -0.61);
  hatchPivot.add(hatchPlate);

  bodyGroup.add(hatchPivot);

  [-0.64, 0.64].forEach((lx, idx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.30, 0.09), brakeMat.clone());
    tl.name = `taillight_${idx}`;
    tl.position.set(lx, 0.66, -1.57);
    bodyGroup.add(tl);
  });

  const singlePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.20, 10), ctx.metalChrome);
  singlePipe.rotation.x = Math.PI / 2;
  singlePipe.position.set(-0.42, 0.22, -1.60);
  bodyGroup.add(singlePipe);

  const roofAntenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.26, 6), trimDarkMat);
  roofAntenna.position.set(0, 1.48, -0.82);
  roofAntenna.rotation.x = -0.38;
  bodyGroup.add(roofAntenna);

  // 7. Soft Underbody Contact Shadow
  ctx.addVehicleUnderShadow(root, 1.85, 3.5);

  // 8. 4 Compact 4-Spoke Alloy Wheels
  ctx.buildVehicleWheelAssemblies(root, bodyGroup, trimDarkMat, {
    trackHalfWidth: 0.82,
    halfWheelBase: 0.98,
    tireRadius: 0.30,
    tireWidth: 0.21,
    spokeCount: 4,
    coilColor: 0x38BDF8
  });

  return root;
}

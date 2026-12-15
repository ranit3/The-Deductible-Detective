import * as THREE from 'three';

export interface VehicleMaterials {
  paintMat: THREE.MeshStandardMaterial;
  trimDarkMat: THREE.MeshStandardMaterial;
  claddingMat: THREE.MeshStandardMaterial;
  glassTintMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  brakeMat: THREE.MeshStandardMaterial;
  amberMat: THREE.MeshStandardMaterial;
}

export interface VehicleBuilderContext {
  metalChrome: THREE.Material;
  metalIron: THREE.Material;
  woodTrim: THREE.Material;
  carTire: THREE.Material;
  brass: THREE.Material;

  createVehicleMaterials(paintHex: number): VehicleMaterials;
  createCornerShards(
    name: string,
    corners: Array<{ pos: [number, number, number]; rot: [number, number, number] }>
  ): THREE.Group;
  addGlassShatterPool(bodyGroup: THREE.Group): void;
  addWindshieldWipers(bodyGroup: THREE.Group, trimDarkMat: THREE.Material, y: number, z: number, span: number): void;
  addVehicleSmokePool(bodyGroup: THREE.Group, y: number, z: number): void;
  addVehicleUnderShadow(root: THREE.Group, width: number, length: number): void;
  addVehiclePlates(
    bodyGroup: THREE.Group,
    plateCode: string,
    frontPos: [number, number, number],
    rearPos: [number, number, number] | null
  ): THREE.MeshStandardMaterial;
  buildCockpitTubAndSills(
    bodyGroup: THREE.Group,
    paintMat: THREE.Material,
    trimDarkMat: THREE.Material,
    opts: {
      doorFrontZ: number;
      doorRearZ: number;
      bodyWidth: number;
      sillBottomY: number;
      beltY: number;
      seatX: number;
    }
  ): void;
  buildHingedCarDoors(
    bodyGroup: THREE.Group,
    paintMat: THREE.Material,
    trimDarkMat: THREE.Material,
    glassTintMat: THREE.Material,
    opts: {
      doorFrontZ: number;
      doorRearZ: number;
      outerX: number;
      sillTopY: number;
      beltY: number;
      roofY: number;
      roofHalfWidth: number;
      aPillarSlopeDX: number;
      handleMat?: THREE.Material;
      moldingMat?: THREE.Material;
      moldingYOffset?: number;
      moldingHeight?: number;
      claddingMat?: THREE.Material;
      claddingHeight?: number;
      goldStripeMat?: THREE.Material;
      roundMirror?: boolean;
      mirrorMat?: THREE.Material;
    }
  ): void;
  buildEngineBayAndHood(
    bodyGroup: THREE.Group,
    paintMat: THREE.Material,
    trimDarkMat: THREE.Material,
    opts: {
      cowlZ: number;
      cowlY: number;
      noseZ: number;
      noseY: number;
      bayFloorY: number;
      bayWidth: number;
      hoodWidth: number;
      fenderX: number;
      fenderW: number;
      curvedHood?: boolean;
    }
  ): void;
  buildVehicleWheelAssemblies(
    root: THREE.Group,
    bodyGroup: THREE.Group,
    trimDarkMat: THREE.Material,
    opts: {
      trackHalfWidth: number;
      halfWheelBase: number;
      tireRadius: number;
      tireWidth: number;
      spokeCount: number;
      coilColor: number;
      rimMat?: THREE.Material;
    }
  ): void;
}

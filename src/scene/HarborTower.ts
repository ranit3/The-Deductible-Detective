import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { BoundingBox2D } from './PlayerCharacter';
import type { HeliLandingPad } from './vehicles/Helicopter';
import { Textures } from './Textures';

/**
 * HARBOR TOWER — 10-STORY CORPORATE/APARTMENT TOWER WITH ROOFTOP HELIPAD
 *
 * Built on the combined South Harbor plots LOT_S1 + LOT_S2
 *   (x in [-51.0, -18.0], z in [-65.0, -52.5], facing South Harbor Loop road at +Z).
 * Features:
 *  - Exported Blender Atlanta corporate tower GLB (harbor_tower.glb)
 *  - Ground-floor lobby entrance with glowing elevator trigger ([E] Take Elevator to Roof)
 *  - Solid rooftop deck at y = 34.12m with yellow H helipad, safety railings & blinking beacons
 *  - Rooftop elevator penthouse trigger ([E] Take Elevator to Lobby)
 *  - Helicopter landing pad bounds for parked & player-flown landings
 */
export class HarborTower {
  public readonly group: THREE.Group;
  public readonly cx: number = -34.5;
  public readonly cz: number = -59.0;
  public readonly width: number = 22.0;
  public readonly depth: number = 13.0;
  public readonly roofY: number = 34.12;
  public readonly deckHalfW: number = 11.4;
  public readonly deckHalfD: number = 6.9;

  public readonly buildingCollider: BoundingBox2D;
  public readonly penthouseCollider: BoundingBox2D;
  public readonly helipad: HeliLandingPad;
  public readonly padCenter: THREE.Vector3;
  public readonly lobbyDoorPos: THREE.Vector3;
  public readonly roofDoorPos: THREE.Vector3;

  private beaconMats: THREE.MeshStandardMaterial[] = [];
  private beaconTimer: number = 0;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'harborTowerGroup';
    this.group.position.set(this.cx, 0, this.cz);

    // Solid building footprint collider (ground level only — rooftop stays walkable!)
    this.buildingCollider = {
      minX: this.cx - this.width * 0.5,
      maxX: this.cx + this.width * 0.5,
      minZ: this.cz - this.depth * 0.5,
      maxZ: this.cz + this.depth * 0.5
    };

    // Rooftop elevator penthouse collider (on east end x = cx + 8.8)
    this.penthouseCollider = {
      minX: this.cx + 6.9,
      maxX: this.cx + 10.7,
      minZ: this.cz - 2.6,
      maxZ: this.cz + 2.6
    };

    // Helipad landing surface slightly west of penthouse so rotor disc clears penthouse cleanly
    const padX = this.cx - 2.0;
    const padZ = this.cz;
    this.padCenter = new THREE.Vector3(padX, this.roofY, padZ);
    this.helipad = {
      minX: this.cx - this.deckHalfW,
      maxX: this.cx + this.deckHalfW,
      minZ: this.cz - this.deckHalfD,
      maxZ: this.cz + this.deckHalfD,
      y: this.roofY
    };

    // Ground lobby door trigger (just in front of +Z entrance canopy)
    this.lobbyDoorPos = new THREE.Vector3(this.cx, 0.08, this.cz + this.depth * 0.5 + 1.85);
    // Rooftop elevator door trigger (west face of east penthouse)
    this.roofDoorPos = new THREE.Vector3(this.cx + 5.7, this.roofY, this.cz);

    this.buildPlazaBase();
    this.buildMarkerRings();
    this.loadGLB();
  }

  private buildPlazaBase(): void {
    // Landscaped concrete & granite courtyard spanning combined LOT_S1 + LOT_S2
    const plazaMat = Textures.buildPBRMaterial(
      { color: 0xc8d0da, roughness: 0.78 },
      Textures.createGraniteRockTexture(6, 3),
      { normalStrength: 1.6, minRough: 0.68, maxRough: 0.92 }
    );
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(33.2, 0.14, 14.8), plazaMat);
    plaza.position.set(0, 0.04, 0.6);
    plaza.receiveShadow = true;
    this.group.add(plaza);

    // Side walkway hedges flanking the tower lobby apron
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x2f5e3b, roughness: 0.92 });
    const planterMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.78 });
    [-13.8, 13.8].forEach((ox) => {
      const planter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.52, 10.6), planterMat);
      planter.position.set(ox, 0.30, 0.0);
      planter.castShadow = true;
      planter.receiveShadow = true;
      this.group.add(planter);

      const hedge = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.72, 9.8), hedgeMat);
      hedge.position.set(ox, 0.85, 0.0);
      hedge.castShadow = true;
      this.group.add(hedge);
    });

    // Subtle rooftop welcome sign post near entrance
    const signTex = Textures.createTrailSignTexture('HARBOR TOWER', 'ELEVATOR TO ROOF • HELIPAD', '#38BDF8');
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 1.1),
      new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide })
    );
    sign.position.set(0, 4.45, this.depth * 0.5 + 1.55);
    this.group.add(sign);
  }

  private buildMarkerRings(): void {
    const ringGeo = new THREE.RingGeometry(0.95, 1.18, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const lobbyRing = new THREE.Mesh(ringGeo, ringMat);
    lobbyRing.position.set(0, 0.14, this.depth * 0.5 + 1.85);
    this.group.add(lobbyRing);

    const roofRing = new THREE.Mesh(ringGeo, ringMat);
    roofRing.position.set(5.7, this.roofY + 0.04, 0);
    this.group.add(roofRing);
  }

  private loadGLB(): void {
    if (typeof window === 'undefined' || !window.location?.origin) return;
    const loader = new GLTFLoader();
    loader.load(
      '/models/buildings/harbor_tower.glb',
      (gltf) => {
        const root = gltf.scene;
        this.beaconMats.length = 0;
        root.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const n = mesh.name || '';
          const isGlass = n.toLowerCase().includes('glass') || n.toLowerCase().includes('windows');
          mesh.castShadow = !isGlass && !n.includes('Beacon') && !n.includes('Glow') && !n.includes('HeliRing');
          mesh.receiveShadow = !n.includes('Beacon') && !n.includes('Glow');

          if (n.startsWith('HT_Beacon_') && !n.includes('Base')) {
            const bm = ((mesh.material as THREE.MeshStandardMaterial).clone());
            mesh.material = bm;
            this.beaconMats.push(bm);
          } else if (mesh.material && (mesh.material as THREE.MeshStandardMaterial).envMapIntensity !== undefined) {
            (mesh.material as THREE.MeshStandardMaterial).envMapIntensity = isGlass ? 1.55 : 1.05;
          }
        });
        this.group.add(root);
      },
      undefined,
      () => {
        // Fallback silhouette box if GLB fails to load
        const fb = new THREE.Mesh(
          new THREE.BoxGeometry(this.width, this.roofY, this.depth),
          new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 })
        );
        fb.position.y = this.roofY * 0.5;
        this.group.add(fb);
      }
    );
  }

  public isPointOnRoofDeck(x: number, z: number): boolean {
    return (
      x >= this.cx - this.deckHalfW &&
      x <= this.cx + this.deckHalfW &&
      z >= this.cz - this.deckHalfD &&
      z <= this.cz + this.deckHalfD
    );
  }

  /**
   * Clamps player walking position inside the roof deck perimeter railings when on the roof.
   */
  public clampPlayerToRoof(pos: THREE.Vector3): void {
    const pad = 0.55;
    pos.x = Math.max(this.cx - this.deckHalfW + pad, Math.min(this.cx + this.deckHalfW - pad, pos.x));
    pos.z = Math.max(this.cz - this.deckHalfD + pad, Math.min(this.cz + this.deckHalfD - pad, pos.z));
    // Also keep out of rooftop elevator penthouse box
    if (
      pos.x > this.penthouseCollider.minX - 0.35 &&
      pos.x < this.penthouseCollider.maxX + 0.35 &&
      pos.z > this.penthouseCollider.minZ - 0.35 &&
      pos.z < this.penthouseCollider.maxZ + 0.35
    ) {
      pos.x = this.penthouseCollider.minX - 0.35;
    }
  }

  public isNearLobbyDoor(pos: THREE.Vector3): boolean {
    if (pos.y > 4.0) return false;
    return Math.hypot(pos.x - this.lobbyDoorPos.x, pos.z - this.lobbyDoorPos.z) < 3.4;
  }

  public isNearRoofDoor(pos: THREE.Vector3): boolean {
    if (Math.abs(pos.y - this.roofY) > 3.5) return false;
    return Math.hypot(pos.x - this.roofDoorPos.x, pos.z - this.roofDoorPos.z) < 3.0;
  }

  public update(delta: number): void {
    if (this.beaconMats.length === 0) return;
    this.beaconTimer += delta;
    const pulse = 0.5 + 0.5 * Math.sin(this.beaconTimer * 3.8);
    const intensity = 1.4 + pulse * 5.2;
    for (let i = 0; i < this.beaconMats.length; i++) {
      this.beaconMats[i].emissiveIntensity = i % 2 === 0 ? intensity : 6.6 - pulse * 5.2;
    }
  }
}

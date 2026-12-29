import * as THREE from 'three';
import { PlayerNetState } from '../logic/multiplayerTypes';
import { SnapshotBuffer } from '../network/SnapshotBuffer';
import { Textures } from './Textures';

/**
 * LAYER 2: REMOTE PARTNER DETECTIVE AVATAR
 * Renders the second player in a 2-player online room with a distinct burgundy/oxblood
 * wool field jacket, crisp floating nametag sprite, articulated walk/run/jump/aim/melee/
 * sit/sleep animations, and smooth 60 FPS network interpolation.
 */
export class RemotePlayer {
  public readonly group: THREE.Group;
  private readonly scene: THREE.Scene;

  private torsoPivot: THREE.Group;
  private headGroup: THREE.Group;
  private leftArmPivot: THREE.Group;
  private rightArmPivot: THREE.Group;
  private leftForearmPivot: THREE.Group;
  private rightForearmPivot: THREE.Group;
  private leftLegPivot: THREE.Group;
  private rightLegPivot: THREE.Group;
  private leftShinPivot: THREE.Group;
  private rightShinPivot: THREE.Group;
  private pistolGroup: THREE.Group;
  private nametagSprite: THREE.Sprite;
  private nametagCanvas: HTMLCanvasElement;
  private nametagTex: THREE.CanvasTexture;
  private shadowDisc: THREE.Mesh;

  // Target network state (interpolated smoothly each frame)
  private hasInitialState = false;
  private readonly remoteBuffer = new SnapshotBuffer({ renderDelayMs: 100, maxExtrapMs: 250 });
  public readonly position = new THREE.Vector3(1.4, 0.10, -2.5);
  private readonly targetPos = new THREE.Vector3(1.4, 0.10, -2.5);
  private currentYaw = 0;
  private targetYaw = 0;
  private currentSpeed = 0;
  private isGrounded = true;
  private isRunning = false;
  private isPistolEquipped = false;
  private isAiming = false;
  private housePoseMode: PlayerNetState['housePoseMode'] = 'none';
  private meleeType: PlayerNetState['meleeType'] = 'none';
  public activeCarId: string | null = null;
  public activeCarBodyType: string | null = null;

  private walkCycle = 0;
  private idleCycle = 0;
  private meleeTimer = 0;
  private prevMeleeType: PlayerNetState['meleeType'] = 'none';

  // Active temporary tracer flashes for remote gunfire
  private tracers: Array<{ line: THREE.Line; life: number; maxLife: number }> = [];
  private disposed = false;

  constructor(scene: THREE.Scene, displayName: string = 'Partner') {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'RemotePlayer2';
    this.group.visible = false;
    this.group.userData.ignoreBullet = true;

    const texFabric = Textures.createFabricTexture(3, 3);
    const texDenim = Textures.createDenimTexture(3, 3);
    const texLeather = Textures.createLeatherTexture(2, 2);
    const texHair = Textures.createHairTexture(3, 2);
    const texMetal = Textures.createBrushedMetalTexture(2, 2);

    // Distinct Partner Palette: Rich Burgundy / Oxblood field jacket + warm gold pocket square
    const matJacket = Textures.buildPBRMaterial(
      { color: 0x6B2737, roughness: 0.74, metalness: 0.05 },
      texFabric,
      { normalStrength: 1.4, minRough: 0.70, maxRough: 0.92 }
    );
    const matJacketDark = Textures.buildPBRMaterial(
      { color: 0x431823, roughness: 0.80, metalness: 0.06 },
      texFabric,
      { normalStrength: 1.4, minRough: 0.74, maxRough: 0.95 }
    );
    const matAccent = Textures.buildPBRMaterial(
      { color: 0xF59E0B, roughness: 0.50, metalness: 0.14 },
      texFabric,
      { normalStrength: 1.1, minRough: 0.46, maxRough: 0.74 }
    );
    const matTee = Textures.buildPBRMaterial(
      { color: 0xF1F5F9, roughness: 0.84, metalness: 0.02 },
      texFabric,
      { normalStrength: 1.2, minRough: 0.78, maxRough: 0.96 }
    );
    const matJeans = Textures.buildPBRMaterial(
      { color: 0x1F2937, roughness: 0.86, metalness: 0.03 },
      texDenim,
      { normalStrength: 1.6, minRough: 0.78, maxRough: 0.98 }
    );
    const matLeather = Textures.buildPBRMaterial(
      { color: 0x111827, roughness: 0.42, metalness: 0.14 },
      texLeather,
      { normalStrength: 1.5, minRough: 0.36, maxRough: 0.62 }
    );
    const matSkin = new THREE.MeshStandardMaterial({ color: 0xD9A47D, roughness: 0.56, metalness: 0.02 });
    const matHair = Textures.buildPBRMaterial(
      { color: 0x1F1612, roughness: 0.82, metalness: 0.04 },
      texHair,
      { normalStrength: 1.5, minRough: 0.68, maxRough: 0.92 }
    );
    const matMetal = Textures.buildPBRMaterial(
      { color: 0x94A3B8, roughness: 0.25, metalness: 0.85 },
      texMetal,
      { normalStrength: 0.9, minRough: 0.18, maxRough: 0.38 }
    );
    const matSole = new THREE.MeshStandardMaterial({ color: 0xE2E8F0, roughness: 0.58 });
    const matGlasses = new THREE.MeshStandardMaterial({ color: 0x0F172A, roughness: 0.22, metalness: 0.72 });

    // Grounded contact shadow disc
    this.shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.28, 18),
      new THREE.MeshBasicMaterial({ color: 0x090D16, transparent: true, opacity: 0.30, depthWrite: false })
    );
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.015;
    this.group.add(this.shadowDisc);

    // Pelvis
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.122, 0.14, 14), matJeans);
    pelvis.scale.set(1.06, 1.0, 0.70);
    pelvis.position.set(0, 0.67, 0);
    pelvis.castShadow = true;
    this.group.add(pelvis);

    // Torso
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.72, 0);

    const teeGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.04),
        new THREE.Vector2(0.122, -0.04),
        new THREE.Vector2(0.126, 0.08),
        new THREE.Vector2(0.144, 0.24),
        new THREE.Vector2(0.136, 0.34),
        new THREE.Vector2(0.068, 0.38),
        new THREE.Vector2(0.0, 0.38)
      ],
      16
    );
    teeGeo.scale(1.02, 1.0, 0.64);
    const teeMesh = new THREE.Mesh(teeGeo, matTee);
    teeMesh.castShadow = true;
    this.torsoPivot.add(teeMesh);

    const jacketGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.144, -0.155),
        new THREE.Vector2(0.138, -0.02),
        new THREE.Vector2(0.148, 0.12),
        new THREE.Vector2(0.160, 0.27),
        new THREE.Vector2(0.144, 0.345),
        new THREE.Vector2(0.086, 0.368)
      ],
      22,
      0.29,
      Math.PI * 2 - 0.58
    );
    jacketGeo.scale(1.03, 1.0, 0.67);
    const jacketShellMat = matJacket.clone();
    jacketShellMat.side = THREE.DoubleSide;
    const jacketShell = new THREE.Mesh(jacketGeo, jacketShellMat);
    jacketShell.castShadow = true;
    this.torsoPivot.add(jacketShell);

    // Collar + gold pocket square
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.017, 8, 16, Math.PI * 1.55), matJacketDark);
    collar.rotation.set(Math.PI / 2, 0, Math.PI * 0.72);
    collar.position.set(0, 0.36, -0.004);
    this.torsoPivot.add(collar);

    const pocketSquare = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.016, 0.010), matAccent);
    pocketSquare.position.set(0.093, 0.228, 0.090);
    pocketSquare.rotation.set(0, -0.58, -0.10);
    this.torsoPivot.add(pocketSquare);

    // Head
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.38, 0);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.050, 0.085, 12), matSkin);
    neck.position.set(0, 0.025, 0);
    this.headGroup.add(neck);

    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.086, 18, 14), matSkin);
    skull.scale.set(0.94, 1.12, 1.0);
    skull.position.set(0, 0.112, 0.002);
    skull.castShadow = true;
    this.headGroup.add(skull);

    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.090, 18, 12, Math.PI * 0.94, Math.PI * 1.12, Math.PI * 0.2, Math.PI * 0.56),
      matHair
    );
    hairBack.scale.set(0.98, 1.05, 1.06);
    hairBack.position.set(0, 0.106, -0.016);
    this.headGroup.add(hairBack);

    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.076, 16, 10), matHair);
    hairTop.scale.set(1.12, 0.44, 1.18);
    hairTop.position.set(0, 0.174, 0.010);
    hairTop.castShadow = true;
    this.headGroup.add(hairTop);

    // Dark aviator shades
    ([-0.028, 0.028] as const).forEach((ex) => {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.016, 0.008), matGlasses);
      lens.position.set(ex, 0.115, 0.082);
      this.headGroup.add(lens);
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.005, 0.008), matMetal);
    bridge.position.set(0, 0.119, 0.083);
    this.headGroup.add(bridge);

    this.torsoPivot.add(this.headGroup);

    // Arms
    const buildArm = (side: -1 | 1) => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.172, 0.295, -0.004);
      const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.053, 12, 10), matJacket);
      deltoid.castShadow = true;
      arm.add(deltoid);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.041, 0.205, 12), matJacket);
      upper.position.y = -0.105;
      upper.castShadow = true;
      arm.add(upper);

      const forearm = new THREE.Group();
      forearm.position.set(0, -0.205, 0);
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.041, 10, 8), matJacket);
      forearm.add(elbow);
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.031, 0.175, 12), matJacket);
      lower.position.y = -0.088;
      lower.castShadow = true;
      forearm.add(lower);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.072, 0.028), matSkin);
      hand.position.y = -0.205;
      forearm.add(hand);
      arm.add(forearm);
      return { arm, forearm };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    this.leftArmPivot = leftArm.arm;
    this.leftForearmPivot = leftArm.forearm;
    this.rightArmPivot = rightArm.arm;
    this.rightForearmPivot = rightArm.forearm;
    this.torsoPivot.add(this.leftArmPivot);
    this.torsoPivot.add(this.rightArmPivot);

    // Compact 9mm pistol prop on right hand (visible when partner equips pistol)
    this.pistolGroup = new THREE.Group();
    const gunSlide = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.030, 0.145), matMetal);
    gunSlide.position.set(0, 0.015, 0.055);
    const gunGrip = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.068, 0.034), matLeather);
    gunGrip.position.set(0, -0.025, 0.005);
    gunGrip.rotation.x = 0.22;
    this.pistolGroup.add(gunSlide, gunGrip);
    this.pistolGroup.position.set(0, -0.22, 0.035);
    this.pistolGroup.visible = false;
    this.rightForearmPivot.add(this.pistolGroup);

    this.group.add(this.torsoPivot);

    // Legs
    const buildLeg = (side: -1 | 1) => {
      const leg = new THREE.Group();
      leg.position.set(side * 0.074, 0.64, 0);
      const hip = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), matJeans);
      leg.add(hip);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.050, 0.30, 12), matJeans);
      thigh.position.y = -0.15;
      thigh.castShadow = true;
      leg.add(thigh);

      const shin = new THREE.Group();
      shin.position.set(0, -0.30, 0);
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), matJeans);
      shin.add(knee);
      const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.038, 0.28, 12), matJeans);
      calf.position.y = -0.14;
      calf.castShadow = true;
      shin.add(calf);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.062, 0.175), matLeather);
      shoe.position.set(0, -0.295, 0.038);
      shoe.castShadow = true;
      shin.add(shoe);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.020, 0.180), matSole);
      sole.position.set(0, -0.330, 0.038);
      shin.add(sole);

      leg.add(shin);
      return { leg, shin };
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);
    this.leftLegPivot = leftLeg.leg;
    this.leftShinPivot = leftLeg.shin;
    this.rightLegPivot = rightLeg.leg;
    this.rightShinPivot = rightLeg.shin;
    this.group.add(this.leftLegPivot);
    this.group.add(this.rightLegPivot);

    // Floating crisp nametag sprite above head
    this.nametagCanvas = document.createElement('canvas');
    this.nametagCanvas.width = 256;
    this.nametagCanvas.height = 64;
    this.nametagTex = new THREE.CanvasTexture(this.nametagCanvas);
    this.nametagTex.colorSpace = THREE.SRGBColorSpace;
    const tagMat = new THREE.SpriteMaterial({
      map: this.nametagTex,
      transparent: true,
      depthTest: false
    });
    this.nametagSprite = new THREE.Sprite(tagMat);
    this.nametagSprite.position.set(0, 1.72, 0);
    this.nametagSprite.scale.set(1.45, 0.36, 1);
    this.nametagSprite.renderOrder = 20;
    this.group.add(this.nametagSprite);

    this.setDisplayName(displayName);
    this.group.traverse((obj) => {
      obj.userData.ignoreBullet = true;
    });
    scene.add(this.group);
  }

  public setDisplayName(name: string): void {
    const ctx = this.nametagCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 64);

    // Pill background
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    const rx = 18;
    const ry = 10;
    const rw = 220;
    const rh = 44;
    const rad = 22;
    ctx.beginPath();
    ctx.moveTo(rx + rad, ry);
    ctx.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
    ctx.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
    ctx.arcTo(rx, ry + rh, rx, ry, rad);
    ctx.arcTo(rx, ry, rx + rw, ry, rad);
    ctx.closePath();
    ctx.fill();

    // Accent border + live dot
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.90)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#22C55E';
    ctx.beginPath();
    ctx.arc(42, 32, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 22px Nunito, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.slice(0, 14), 134, 33);

    this.nametagTex.needsUpdate = true;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
    if (!visible) {
      this.hasInitialState = false;
      this.remoteBuffer.clear();
      this.activeCarId = null;
      this.activeCarBodyType = null;
    }
  }

  public applyNetworkState(state: PlayerNetState): void {
    this.targetPos.set(state.x, state.y, state.z);
    this.targetYaw = state.yaw;
    this.remoteBuffer.push({
      tMs: performance.now(),
      x: state.x,
      y: state.y,
      z: state.z,
      heading: state.yaw,
      speed: state.speed
    });
    this.currentSpeed = state.speed;
    this.isGrounded = state.isGrounded;
    this.isRunning = state.isRunning;
    this.isPistolEquipped = state.isPistolEquipped;
    this.isAiming = state.isAiming;
    this.housePoseMode = state.housePoseMode;
    this.meleeType = state.meleeType;
    this.activeCarId = state.activeCarId;
    this.activeCarBodyType = state.activeCarBodyType;

    if (state.meleeType !== 'none' && state.meleeType !== this.prevMeleeType) {
      this.meleeTimer = 0.36;
    }
    this.prevMeleeType = state.meleeType;

    if (!this.hasInitialState) {
      this.hasInitialState = true;
      this.position.copy(this.targetPos);
      this.currentYaw = this.targetYaw;
      this.group.position.copy(this.position);
      this.group.rotation.y = this.currentYaw;
    }
  }

  /**
   * Renders a brief glowing bullet tracer fired by the remote player.
   */
  public spawnBulletTracer(
    origin: [number, number, number],
    end: [number, number, number]
  ): void {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(origin[0], origin[1], origin[2]),
      new THREE.Vector3(end[0], end[1], end[2])
    ]);
    const mat = new THREE.LineBasicMaterial({
      color: 0xFDE047,
      transparent: true,
      opacity: 0.92
    });
    const line = new THREE.Line(geo, mat);
    line.userData.ignoreBullet = true;
    this.scene.add(line);
    this.tracers.push({ line, life: 0, maxLife: 0.14 });
  }

  public update(delta: number, isConnected: boolean): void {
    // Update active tracers even if partner momentarily hides
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life += delta;
      if (t.life >= t.maxLife) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (t.line.material as THREE.LineBasicMaterial).opacity = 1 - t.life / t.maxLife;
      }
    }

    if (!isConnected || !this.hasInitialState) {
      this.group.visible = false;
      return;
    }

    // Phase P6: 100 ms render-delay interpolation + <= 250 ms dead-reckoning for jitter-free movement
    const sampled = this.remoteBuffer.sample(performance.now());
    if (sampled) {
      this.position.set(sampled.x, sampled.y, sampled.z);
      this.currentYaw = sampled.heading;
    } else {
      const lerpT = Math.min(1, delta * 14);
      if (this.position.distanceToSquared(this.targetPos) > 18 * 18) {
        this.position.copy(this.targetPos);
      } else {
        this.position.lerp(this.targetPos, lerpT);
      }
      let dYaw = this.targetYaw - this.currentYaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      this.currentYaw += dYaw * Math.min(1, delta * 15);
    }

    this.group.position.copy(this.position);
    this.group.rotation.y = this.currentYaw;

    // Hide avatar body when sitting inside an enclosed 4-wheeler; keep visible on bikes
    const inEnclosedCar =
      this.activeCarId !== null &&
      this.activeCarBodyType !== 'motorcycle' &&
      this.activeCarBodyType !== 'sportbike';
    this.group.visible = !inEnclosedCar;
    if (inEnclosedCar) return;

    this.pistolGroup.visible = this.isPistolEquipped;
    this.shadowDisc.visible = this.activeCarId === null && this.housePoseMode !== 'sleep';
    this.nametagSprite.position.y = this.housePoseMode === 'sleep' ? 0.95 : 1.72;

    // Animate skeleton
    this.idleCycle += delta * 2.2;
    if (this.meleeTimer > 0) this.meleeTimer = Math.max(0, this.meleeTimer - delta);

    const onBike = this.activeCarId !== null;
    if (onBike) {
      this.torsoPivot.position.y = 0.72;
      this.torsoPivot.rotation.set(this.activeCarBodyType === 'sportbike' ? 0.56 : 0.24, 0, 0);
      this.leftLegPivot.rotation.set(-0.92, 0, -0.14);
      this.rightLegPivot.rotation.set(-0.92, 0, 0.14);
      this.leftShinPivot.rotation.x = 1.05;
      this.rightShinPivot.rotation.x = 1.05;
      this.leftArmPivot.rotation.set(-1.12, 0, -0.18);
      this.rightArmPivot.rotation.set(-1.12, 0, 0.18);
      this.leftForearmPivot.rotation.x = -0.35;
      this.rightForearmPivot.rotation.x = -0.35;
      return;
    }

    if (this.housePoseMode === 'sleep') {
      this.torsoPivot.position.y = 0.68;
      this.torsoPivot.rotation.set(-Math.PI * 0.48, 0, 0);
      this.leftLegPivot.rotation.set(-Math.PI * 0.46, 0, 0);
      this.rightLegPivot.rotation.set(-Math.PI * 0.46, 0, 0);
      this.leftShinPivot.rotation.x = 0.08;
      this.rightShinPivot.rotation.x = 0.08;
      this.leftArmPivot.rotation.set(-0.15, 0, -0.22);
      this.rightArmPivot.rotation.set(-0.15, 0, 0.22);
      return;
    }

    if (this.housePoseMode === 'sit') {
      this.torsoPivot.position.y = 0.68;
      this.torsoPivot.rotation.set(-0.06, 0, 0);
      this.leftLegPivot.rotation.set(-1.42, 0, -0.05);
      this.rightLegPivot.rotation.set(-1.42, 0, 0.05);
      this.leftShinPivot.rotation.x = 1.42;
      this.rightShinPivot.rotation.x = 1.42;
      this.leftArmPivot.rotation.set(-0.42, 0, -0.12);
      this.rightArmPivot.rotation.set(-0.42, 0, 0.12);
      this.leftForearmPivot.rotation.x = -0.58;
      this.rightForearmPivot.rotation.x = -0.58;
      return;
    }

    // Standard locomotion (idle / walk / run / jump)
    const speedNorm = Math.min(1, this.currentSpeed / (this.isRunning ? 6.4 : 3.4));
    if (speedNorm > 0.08 && this.isGrounded) {
      this.walkCycle += delta * (this.isRunning ? 13.5 : 8.5) * Math.max(0.45, speedNorm);
      const swing = Math.sin(this.walkCycle) * (this.isRunning ? 0.82 : 0.50) * speedNorm;
      this.leftLegPivot.rotation.set(swing, 0, 0);
      this.rightLegPivot.rotation.set(-swing, 0, 0);
      this.leftShinPivot.rotation.x = Math.max(0, -Math.cos(this.walkCycle)) * (this.isRunning ? 0.95 : 0.55) * speedNorm;
      this.rightShinPivot.rotation.x = Math.max(0, Math.cos(this.walkCycle)) * (this.isRunning ? 0.95 : 0.55) * speedNorm;
      this.leftArmPivot.rotation.set(-swing * 0.72, 0, -0.05);
      this.leftForearmPivot.rotation.x = -0.22 - Math.max(0, swing) * 0.3;
      if (!this.isPistolEquipped) {
        this.rightArmPivot.rotation.set(swing * 0.72, 0, 0.05);
        this.rightForearmPivot.rotation.x = -0.22 - Math.max(0, -swing) * 0.3;
      }
      this.torsoPivot.position.y = 0.72 + Math.abs(Math.sin(this.walkCycle)) * (this.isRunning ? 0.045 : 0.022) * speedNorm;
      this.torsoPivot.rotation.set(this.isRunning ? 0.14 : 0.05, Math.sin(this.walkCycle) * 0.06, 0);
    } else if (!this.isGrounded) {
      this.leftLegPivot.rotation.set(-0.35, 0, 0);
      this.rightLegPivot.rotation.set(0.28, 0, 0);
      this.leftShinPivot.rotation.x = 0.55;
      this.rightShinPivot.rotation.x = 0.38;
      this.leftArmPivot.rotation.set(-0.45, 0, -0.22);
      if (!this.isPistolEquipped) this.rightArmPivot.rotation.set(-0.32, 0, 0.22);
      this.torsoPivot.position.y = 0.74;
      this.torsoPivot.rotation.set(0.08, 0, 0);
    } else {
      const breathe = Math.sin(this.idleCycle) * 0.012;
      this.torsoPivot.position.y = 0.72 + breathe;
      this.torsoPivot.rotation.set(0, 0, 0);
      this.leftLegPivot.rotation.set(0, 0, 0);
      this.rightLegPivot.rotation.set(0, 0, 0);
      this.leftShinPivot.rotation.x = 0;
      this.rightShinPivot.rotation.x = 0;
      this.leftArmPivot.rotation.set(breathe * 2, 0, -0.05);
      this.leftForearmPivot.rotation.x = -0.10;
      if (!this.isPistolEquipped) {
        this.rightArmPivot.rotation.set(-breathe * 2, 0, 0.05);
        this.rightForearmPivot.rotation.x = -0.10;
      }
    }

    if (this.isPistolEquipped) {
      const aimRaise = this.isAiming ? -1.48 : -1.02;
      this.rightArmPivot.rotation.set(aimRaise, 0, 0.04);
      this.rightForearmPivot.rotation.x = this.isAiming ? -0.05 : -0.45;
    }

    if (this.meleeTimer > 0) {
      const p = 1 - this.meleeTimer / 0.36;
      const snap = Math.sin(p * Math.PI);
      if (this.meleeType === 'kick') {
        this.rightLegPivot.rotation.x = -1.25 * snap;
        this.rightShinPivot.rotation.x = 0.15;
      } else {
        this.rightArmPivot.rotation.x = -1.52 * snap;
        this.rightForearmPivot.rotation.x = -0.1;
        this.torsoPivot.rotation.y = -0.35 * snap;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const t of this.tracers) {
      this.scene.remove(t.line);
      t.line.geometry.dispose();
      (t.line.material as THREE.Material).dispose();
    }
    this.tracers = [];
    this.nametagTex.dispose();
    this.scene.remove(this.group);
  }
}

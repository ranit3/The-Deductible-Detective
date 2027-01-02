import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WORLD_BOUNDS } from '../MountainOffroad';

export interface HeliControlsState {
  w: boolean;
  s: boolean;
  a: boolean;
  d: boolean;
  q: boolean;
  e: boolean;
  space: boolean;
  shift: boolean;
  c: boolean;
}

export interface HeliLandingPad {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
}

/**
 * DRIVABLE / FLYABLE UTILITY HELICOPTER (Bell 206-style rigged GLB)
 *
 * Physics model:
 *  - Spooling main/tail rotor RPM (0..1) with variable blade-blur discs & nav/strobe lights
 *  - Collective lift with gentle hover-hold + ground-effect cushion near terrain/helipads
 *  - Cyclic pitch (W/S) & roll bank (A/D) converting tilt vector directly into world thrust
 *  - Pedal yaw torque (Q/E) with angular damping
 *  - Soft self-leveling stability assist so flight feels responsive and GTA-smooth on keyboard
 *  - Landing skid contact on terrain, roads, hills, and rooftop helipads
 */
export class Helicopter {
  public readonly id: string;
  public readonly name: string;
  public readonly group: THREE.Group;
  private readonly visualPivot: THREE.Group;
  private mainRotor: THREE.Object3D | null = null;
  private tailRotor: THREE.Object3D | null = null;
  private mainBlurMat: THREE.MeshStandardMaterial | null = null;
  private tailBlurMat: THREE.MeshStandardMaterial | null = null;
  private strobeMesh: THREE.Mesh | null = null;
  private strobeMat: THREE.MeshStandardMaterial | null = null;
  private landingLightMat: THREE.MeshStandardMaterial | null = null;
  private landingBeam: THREE.SpotLight | null = null;
  private navMats: THREE.MeshStandardMaterial[] = [];

  public position: THREE.Vector3;
  public velocity: THREE.Vector3 = new THREE.Vector3();
  public heading: number; // yaw around +Y (0 = +Z forward)
  public yawVel: number = 0;
  public pitch: number = 0; // + = nose down forward
  public roll: number = 0;  // + = bank right
  public rotorRpm: number = 0; // 0..1
  public mainRotorAngle: number = 0;
  public tailRotorAngle: number = 0;
  public collectiveLoad: number = 0; // 0..1 for audio modulation
  public isOccupied: boolean = false;
  public isGrounded: boolean = true;
  public landingLightsOn: boolean = false;
  public groundY: number = 0;
  public altitudeAgl: number = 0;
  private strobeTimer: number = 0;
  private readonly keys: HeliControlsState = {
    w: false, s: false, a: false, d: false,
    q: false, e: false, space: false, shift: false, c: false
  };
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;
  private keyupHandler: ((e: KeyboardEvent) => void) | null = null;

  // Tuned Bell-style executive helicopter constants
  public static readonly MAX_ALTITUDE = 135;
  public static readonly MAX_HORIZ_SPEED = 36; // ~130 km/h
  public static readonly MAX_CLIMB_SPEED = 11.5;
  public static readonly MAX_DESCEND_SPEED = 9.0;
  public static readonly MAX_PITCH = 0.36; // ~20.6°
  public static readonly MAX_ROLL = 0.44;  // ~25.2°
  public static readonly EXIT_OFFSET = 2.65;
  public static readonly INTERACT_RADIUS = 5.4;

  constructor(opts: { id: string; name: string; position: THREE.Vector3; heading?: number }) {
    this.id = opts.id;
    this.name = opts.name;
    this.position = opts.position.clone();
    this.groundY = this.position.y;
    this.heading = opts.heading ?? 0;

    this.group = new THREE.Group();
    this.group.name = `helicopter_${this.id}`;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;

    this.visualPivot = new THREE.Group();
    this.visualPivot.name = 'heliVisualPivot';
    this.group.add(this.visualPivot);

    // Light placeholder shadow disc until GLB streams in
    const ph = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.4, 0.25, 10),
      new THREE.MeshStandardMaterial({ color: 0x2f5241, roughness: 0.5 })
    );
    ph.position.y = 0.6;
    this.visualPivot.add(ph);

    this.loadGLB();
    this.bindInput();
  }

  private static glbPromise: Promise<THREE.Group> | null = null;

  private loadGLB(): void {
    if (typeof window === 'undefined' || !window.location?.origin) return;
    if (!Helicopter.glbPromise) {
      const loader = new GLTFLoader();
      Helicopter.glbPromise = new Promise<THREE.Group>((resolve, reject) => {
        loader.load('/models/vehicles/helicopter.glb', (gltf) => resolve(gltf.scene), undefined, reject);
      });
    }
    Helicopter.glbPromise
      .then((src) => {
        const clone = src.clone(true);
        this.navMats.length = 0;
        clone.traverse((obj) => {
          if (obj.name === 'mainRotor') this.mainRotor = obj;
          else if (obj.name === 'tailRotor') this.tailRotor = obj;
          else if (obj.name === 'strobeLight_tail' && (obj as THREE.Mesh).isMesh) {
            this.strobeMesh = obj as THREE.Mesh;
            const srcMat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
            this.strobeMat = srcMat && typeof srcMat.clone === 'function' ? srcMat.clone() : srcMat;
            (obj as THREE.Mesh).material = this.strobeMat;
          } else if (obj.name === 'landingLight' && (obj as THREE.Mesh).isMesh) {
            this.landingLightMat = ((obj as THREE.Mesh).material as THREE.MeshStandardMaterial).clone();
            (obj as THREE.Mesh).material = this.landingLightMat;
          } else if ((obj.name === 'navLight_red' || obj.name === 'navLight_green') && (obj as THREE.Mesh).isMesh) {
            const nm = ((obj as THREE.Mesh).material as THREE.MeshStandardMaterial).clone();
            (obj as THREE.Mesh).material = nm;
            this.navMats.push(nm);
          } else if (obj.name === 'mainRotorBlur' && (obj as THREE.Mesh).isMesh) {
            const m = new THREE.MeshStandardMaterial({
              color: 0x16191e,
              roughness: 0.75,
              metalness: 0.1,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide
            });
            (obj as THREE.Mesh).material = m;
            (obj as THREE.Mesh).castShadow = false;
            this.mainBlurMat = m;
          } else if (obj.name === 'tailRotorBlur' && (obj as THREE.Mesh).isMesh) {
            const m = new THREE.MeshStandardMaterial({
              color: 0x16191e,
              roughness: 0.75,
              metalness: 0.1,
              transparent: true,
              opacity: 0,
              depthWrite: false,
              side: THREE.DoubleSide
            });
            (obj as THREE.Mesh).material = m;
            (obj as THREE.Mesh).castShadow = false;
            this.tailBlurMat = m;
          }

          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            const n = mesh.name;
            const isFx = n.includes('Blur') || n.includes('Light');
            mesh.castShadow = !isFx;
            mesh.receiveShadow = !isFx;
            if (!isFx && mesh.material && (mesh.material as THREE.MeshStandardMaterial).envMapIntensity !== undefined) {
              (mesh.material as THREE.MeshStandardMaterial).envMapIntensity = 1.35;
            }
          }
        });

        while (this.visualPivot.children.length > 0) {
          this.visualPivot.remove(this.visualPivot.children[0]);
        }
        this.visualPivot.add(clone);

        // Toggleable nose searchlight beam (disabled in daylight unless toggled via H)
        const beam = new THREE.SpotLight(0xfff4d6, 0, 55, Math.PI / 7, 0.55, 1.3);
        beam.position.set(0, 0.45, 1.9);
        beam.target.position.set(0, -14, 24);
        this.visualPivot.add(beam);
        this.visualPivot.add(beam.target);
        this.landingBeam = beam;
      })
      .catch(() => {
        // Keep placeholder if GLB fails to load
      });
  }

  private bindInput(): void {
    if (typeof window === 'undefined') return;
    this.keydownHandler = (e: KeyboardEvent) => {
      if (!this.isOccupied) return;
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') this.keys.w = true;
      else if (k === 's' || k === 'arrowdown') this.keys.s = true;
      else if (k === 'a' || k === 'arrowleft') this.keys.a = true;
      else if (k === 'd' || k === 'arrowright') this.keys.d = true;
      else if (k === 'q') this.keys.q = true;
      else if (k === 'e') this.keys.e = true;
      else if (k === ' ') {
        this.keys.space = true;
        e.preventDefault();
      } else if (k === 'shift') this.keys.shift = true;
      else if (k === 'c') this.keys.c = true;
      else if (k === 'h') {
        this.landingLightsOn = !this.landingLightsOn;
      }
    };
    this.keyupHandler = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') this.keys.w = false;
      else if (k === 's' || k === 'arrowdown') this.keys.s = false;
      else if (k === 'a' || k === 'arrowleft') this.keys.a = false;
      else if (k === 'd' || k === 'arrowright') this.keys.d = false;
      else if (k === 'q') this.keys.q = false;
      else if (k === 'e') this.keys.e = false;
      else if (k === ' ') this.keys.space = false;
      else if (k === 'shift') this.keys.shift = false;
      else if (k === 'c') this.keys.c = false;
    };
    window.addEventListener('keydown', this.keydownHandler);
    window.addEventListener('keyup', this.keyupHandler);
  }

  public dispose(): void {
    if (this.keydownHandler) window.removeEventListener('keydown', this.keydownHandler);
    if (this.keyupHandler) window.removeEventListener('keyup', this.keyupHandler);
  }

  public setOccupied(occupied: boolean): void {
    this.isOccupied = occupied;
    if (!occupied) {
      this.keys.w = this.keys.s = this.keys.a = this.keys.d = false;
      this.keys.q = this.keys.e = this.keys.space = this.keys.shift = this.keys.c = false;
    }
  }

  public getSpeedKmh(): number {
    return Math.hypot(this.velocity.x, this.velocity.z) * 3.6;
  }

  public canExitSafely(): boolean {
    return this.isGrounded || this.altitudeAgl < 2.6;
  }

  public getExitPosition(): THREE.Vector3 {
    const cosH = Math.cos(this.heading);
    const sinH = Math.sin(this.heading);
    return new THREE.Vector3(
      this.position.x + Helicopter.EXIT_OFFSET * cosH,
      this.groundY,
      this.position.z - Helicopter.EXIT_OFFSET * sinH
    );
  }

  public update(
    delta: number,
    getGroundHeight: (x: number, z: number, currentY?: number) => number,
    pads: HeliLandingPad[] = []
  ): void {
    const dt = Math.min(delta, 0.05);

    // 1. Spool turbine & rotor RPM up smoothly when occupied, down when parked
    const targetRpm = this.isOccupied ? 1.0 : 0.0;
    const spoolRate = this.isOccupied ? 0.52 : 0.24;
    this.rotorRpm += Math.max(-spoolRate * dt, Math.min(spoolRate * dt, targetRpm - this.rotorRpm));
    this.rotorRpm = Math.max(0, Math.min(1, this.rotorRpm));

    // Spin rotors & fade motion-blur discs with RPM
    const mainSpinSpeed = 28.0 * this.rotorRpm * this.rotorRpm;
    const tailSpinSpeed = 68.0 * this.rotorRpm;
    this.mainRotorAngle += mainSpinSpeed * dt;
    this.tailRotorAngle += tailSpinSpeed * dt;
    if (this.mainRotor) this.mainRotor.rotation.y = this.mainRotorAngle;
    if (this.tailRotor) this.tailRotor.rotation.x = this.tailRotorAngle;
    if (this.mainBlurMat) this.mainBlurMat.opacity = Math.max(0, Math.min(0.46, (this.rotorRpm - 0.34) * 0.72));
    if (this.tailBlurMat) this.tailBlurMat.opacity = Math.max(0, Math.min(0.42, (this.rotorRpm - 0.34) * 0.65));

    // Aviation strobe blink & nav/landing lights
    this.strobeTimer += dt;
    if (this.strobeMat) {
      const pulse = this.strobeTimer % 1.15;
      const flash = this.rotorRpm > 0.08 && ((pulse > 0.0 && pulse < 0.09) || (pulse > 0.16 && pulse < 0.23));
      this.strobeMat.emissiveIntensity = flash ? 8.5 : 0.35;
    }
    const navIntensity = this.isOccupied || this.rotorRpm > 0.08 ? 4.2 : 1.0;
    for (let i = 0; i < this.navMats.length; i++) {
      this.navMats[i].emissiveIntensity = navIntensity;
    }
    if (this.landingBeam) {
      this.landingBeam.intensity = this.landingLightsOn ? 55 : 0;
    }
    if (this.landingLightMat) {
      this.landingLightMat.emissiveIntensity = this.landingLightsOn ? 6.5 : 0.5;
    }

    // 2. Sample exact surface height beneath skids (terrain OR elevated helipad!)
    let surfY = getGroundHeight(this.position.x, this.position.z, this.position.y);
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (this.position.x >= p.minX && this.position.x <= p.maxX && this.position.z >= p.minZ && this.position.z <= p.maxZ) {
        if (this.position.y >= p.y - 1.4 && p.y > surfY) {
          surfY = p.y;
        }
      }
    }
    this.groundY = surfY;
    this.altitudeAgl = Math.max(0, this.position.y - surfY);

    // 3. Flight Controls & Physics (collective lift, cyclic tilt thrust, yaw torque, air drag)
    const liftAuth = Math.max(0, (this.rotorRpm - 0.52) / 0.48); // lifts off cleanly past 52% RPM
    let collectiveCmd = 0;
    let pitchCmd = 0;
    let rollCmd = 0;
    let yawCmd = 0;

    if (this.isOccupied) {
      if (this.keys.space) collectiveCmd += 1;
      if (this.keys.shift || this.keys.c) collectiveCmd -= 1;
      if (this.keys.w) pitchCmd += 1;
      if (this.keys.s) pitchCmd -= 1;
      if (this.keys.d) rollCmd += 1;
      if (this.keys.a) rollCmd -= 1;
      if (this.keys.q) yawCmd += 1;
      if (this.keys.e) yawCmd -= 1;
    }

    // Audio collective load tracks climb demand + cyclic maneuvering + hover base
    const maneuverLoad = Math.min(1, Math.hypot(pitchCmd, rollCmd) * 0.45 + Math.abs(yawCmd) * 0.25);
    const targetLoad = this.isOccupied
      ? Math.max(0.22, Math.min(1.0, 0.42 + collectiveCmd * 0.45 + maneuverLoad * 0.35))
      : 0;
    this.collectiveLoad += (targetLoad - this.collectiveLoad) * Math.min(1, 6 * dt);

    // Smooth pedal yaw torque (works when airborne or light on skids)
    const targetYawVel = yawCmd * 1.45 * liftAuth;
    this.yawVel += (targetYawVel - this.yawVel) * Math.min(1, 5.2 * dt);
    this.heading += this.yawVel * dt;

    // Cyclic pitch & roll targets (auto-level gently when keys released!)
    const canTilt = !this.isGrounded && liftAuth > 0.2;
    const targetPitch = canTilt ? pitchCmd * Helicopter.MAX_PITCH : 0;
    const targetRoll = canTilt ? rollCmd * Helicopter.MAX_ROLL : 0;
    this.pitch += (targetPitch - this.pitch) * Math.min(1, (pitchCmd !== 0 ? 4.8 : 3.2) * dt);
    this.roll += (targetRoll - this.roll) * Math.min(1, (rollCmd !== 0 ? 4.8 : 3.2) * dt);

    // Ground-effect cushion when hovering < 4.5 m above surface
    const groundEffect = this.altitudeAgl < 4.5 ? (1.0 - this.altitudeAgl / 4.5) * 0.16 : 0;

    // Vertical acceleration: hover-assist stabilizes Vy near 0 when collectiveCmd === 0 and spooled up!
    if (this.isOccupied && liftAuth > 0.12) {
      const targetVy = collectiveCmd > 0
        ? collectiveCmd * Helicopter.MAX_CLIMB_SPEED * liftAuth * (1 + groundEffect)
        : collectiveCmd < 0
          ? collectiveCmd * Helicopter.MAX_DESCEND_SPEED
          : (this.isGrounded ? 0 : 0);
      const vyResp = collectiveCmd !== 0 ? 3.8 : 2.6;
      this.velocity.y += (targetVy - this.velocity.y) * Math.min(1, vyResp * dt);
    } else {
      // Gravity settles parked/unoccupied helicopter gently onto ground/helipad
      this.velocity.y -= 12.5 * dt;
    }

    // Cyclic horizontal thrust along local heading & right vector
    const fwdX = Math.sin(this.heading);
    const fwdZ = Math.cos(this.heading);
    const rightX = -Math.cos(this.heading);
    const rightZ = Math.sin(this.heading);

    if (!this.isGrounded && liftAuth > 0.2) {
      const thrustMag = 24.0 * liftAuth;
      this.velocity.x += (fwdX * Math.sin(this.pitch) + rightX * Math.sin(this.roll)) * thrustMag * dt;
      this.velocity.z += (fwdZ * Math.sin(this.pitch) + rightZ * Math.sin(this.roll)) * thrustMag * dt;
    }

    // Quadratic-style aerodynamic drag + gentle ground skid friction
    const drag = this.isGrounded ? 5.5 : 0.72;
    const damp = Math.max(0, 1 - drag * dt);
    this.velocity.x *= damp;
    this.velocity.z *= damp;
    const hSpd = Math.hypot(this.velocity.x, this.velocity.z);
    if (hSpd > Helicopter.MAX_HORIZ_SPEED) {
      const s = Helicopter.MAX_HORIZ_SPEED / hSpd;
      this.velocity.x *= s;
      this.velocity.z *= s;
    }

    // Integrate position & clamp inside navigable world bounds + altitude ceiling
    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;
    this.position.z += this.velocity.z * dt;

    const pad = 12;
    if (this.position.x < WORLD_BOUNDS.minX + pad) { this.position.x = WORLD_BOUNDS.minX + pad; this.velocity.x = 0; }
    if (this.position.x > WORLD_BOUNDS.maxX - pad) { this.position.x = WORLD_BOUNDS.maxX - pad; this.velocity.x = 0; }
    if (this.position.z < WORLD_BOUNDS.minZ + pad) { this.position.z = WORLD_BOUNDS.minZ + pad; this.velocity.z = 0; }
    if (this.position.z > WORLD_BOUNDS.maxZ - pad) { this.position.z = WORLD_BOUNDS.maxZ - pad; this.velocity.z = 0; }

    if (this.position.y > Helicopter.MAX_ALTITUDE) {
      this.position.y = Helicopter.MAX_ALTITUDE;
      if (this.velocity.y > 0) this.velocity.y = 0;
    }

    // Ground / Helipad landing skid contact
    if (this.position.y <= surfY) {
      const hardImpact = -this.velocity.y;
      this.position.y = surfY;
      if (hardImpact > 6.5) {
        // Gentle suspension bounce on rough touchdown
        this.velocity.y = Math.min(2.6, hardImpact * 0.25);
        this.isGrounded = false;
      } else {
        this.velocity.y = 0;
        this.isGrounded = true;
      }
      this.pitch *= Math.max(0, 1 - 10 * dt);
      this.roll *= Math.max(0, 1 - 10 * dt);
    } else if (this.position.y > surfY + 0.14) {
      this.isGrounded = false;
    }

    // Apply transform (YXZ order: heading yaw, pitch nose down around +X, roll bank around +Z)
    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
    this.visualPivot.rotation.set(this.pitch, 0, -this.roll, 'YXZ');
    this.altitudeAgl = Math.max(0, this.position.y - surfY);
  }

  /**
   * Computes a smooth trailing GTA-style chase camera behind the helicopter.
   */
  public getChaseCameraPose(): { camPos: THREE.Vector3; target: THREE.Vector3 } {
    const spd = Math.hypot(this.velocity.x, this.velocity.z);
    const dist = 13.5 + Math.min(5.5, spd * 0.16);
    const height = 4.6 + Math.min(2.2, spd * 0.05);
    const fwdX = Math.sin(this.heading);
    const fwdZ = Math.cos(this.heading);
    const camPos = new THREE.Vector3(
      this.position.x - fwdX * dist,
      Math.max(this.groundY + 1.4, this.position.y + height - this.pitch * 3.0),
      this.position.z - fwdZ * dist
    );
    const target = new THREE.Vector3(
      this.position.x + fwdX * 3.2,
      this.position.y + 1.9,
      this.position.z + fwdZ * 3.2
    );
    return { camPos, target };
  }
}

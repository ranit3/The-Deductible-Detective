import * as THREE from 'three';
import { BoundingBox2D } from './PlayerCharacter';

export interface CarConfig {
  id: string;
  name: string;
  model: THREE.Group;
  position: [number, number, number];
  heading: number; // Radians: 0 faces +Z, Math.PI faces -Z, Math.PI/2 faces +X
}

/**
 * LAYER 2: DRIVABLE TOWN VEHICLE
 * Arcade Ackermann steering, 4-wheel rotation, articulated front steering knuckles,
 * brake light illumination, terrain elevation sampling, and AABB collision response.
 */
export class DrivableCar {
  public id: string;
  public name: string;
  public group: THREE.Group;
  public position: THREE.Vector3;
  public heading: number;
  public speed: number = 0; // m/s signed along forward direction
  public steerAngle: number = 0;
  public isOccupied: boolean = false;

  // Tuned driving parameters
  public readonly maxForwardSpeed = 14.5; // ~52 km/h
  public readonly maxReverseSpeed = -5.5;
  public readonly acceleration = 13.5;
  public readonly reverseAccel = 9.0;
  public readonly brakeDecel = 24.0;
  public readonly rollingDrag = 4.2;
  public readonly maxSteerAngle = 0.52;

  private wheelRadius = 0.34;
  private wheels: THREE.Object3D[] = [];
  private steerFL: THREE.Object3D | null = null;
  private steerFR: THREE.Object3D | null = null;
  private carBody: THREE.Object3D | null = null;
  private taillightMats: THREE.MeshStandardMaterial[] = [];

  private keys = { w: false, s: false, a: false, d: false, space: false };

  constructor(config: CarConfig) {
    this.id = config.id;
    this.name = config.name;
    this.group = config.model;
    this.position = new THREE.Vector3(...config.position);
    this.heading = config.heading;

    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
    this.group.userData = { carId: this.id, carName: this.name };

    // Locate articulated sub-parts created by ModelLoader
    this.group.traverse((child) => {
      if (child.name === 'carBody') this.carBody = child;
      else if (child.name === 'steerFL') this.steerFL = child;
      else if (child.name === 'steerFR') this.steerFR = child;
      else if (child.name.startsWith('wheel')) this.wheels.push(child);
      else if (child.name.startsWith('taillight') && (child as THREE.Mesh).isMesh) {
        const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (mat) this.taillightMats.push(mat);
      }
    });

    this.bindInput();
  }

  private bindInput() {
    if (typeof window === 'undefined') return;

    window.addEventListener('keydown', (e) => {
      if (!this.isOccupied) return;
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': this.keys.w = true; break;
        case 'KeyS': case 'ArrowDown': this.keys.s = true; break;
        case 'KeyA': case 'ArrowLeft': this.keys.a = true; break;
        case 'KeyD': case 'ArrowRight': this.keys.d = true; break;
        case 'Space': this.keys.space = true; break;
      }
    });

    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': this.keys.w = false; break;
        case 'KeyS': case 'ArrowDown': this.keys.s = false; break;
        case 'KeyA': case 'ArrowLeft': this.keys.a = false; break;
        case 'KeyD': case 'ArrowRight': this.keys.d = false; break;
        case 'Space': this.keys.space = false; break;
      }
    });
  }

  public setOccupied(occupied: boolean) {
    this.isOccupied = occupied;
    if (!occupied) {
      this.keys = { w: false, s: false, a: false, d: false, space: false };
    }
  }

  public setInputs(w: boolean, s: boolean, a: boolean, d: boolean, space: boolean = false) {
    this.keys = { w, s, a, d, space };
  }

  /**
   * Forward unit vector in horizontal XZ plane
   */
  public getForwardDirection(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)).normalize();
  }

  /**
   * Driver-side left unit vector (for exiting vehicle safely)
   */
  public getExitPosition(): THREE.Vector3 {
    // Left vector in Three.js (+Y up × Forward): (cos(h), 0, -sin(h))
    const left = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));
    return this.position.clone().addScaledVector(left, 1.75);
  }

  /**
   * Dynamic axis-aligned bounding box for when other entities walk around the parked car
   */
  public getCollider(): BoundingBox2D {
    const absCos = Math.abs(Math.cos(this.heading));
    const absSin = Math.abs(Math.sin(this.heading));
    const halfW = absCos * 0.95 + absSin * 1.95;
    const halfD = absSin * 0.95 + absCos * 1.95;
    return {
      minX: this.position.x - halfW,
      maxX: this.position.x + halfW,
      minZ: this.position.z - halfD,
      maxZ: this.position.z + halfD,
      maxY: 2.0
    };
  }

  public getSpeedKmh(): number {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  public update(
    delta: number,
    colliders: BoundingBox2D[] = [],
    getGroundHeight?: (x: number, z: number, currentY?: number) => number
  ) {
    const isBrakingOrReversing = this.isOccupied && (this.keys.space || (this.keys.s && this.speed > 0.2) || this.keys.s);

    // 1. Update Speed / Acceleration / Braking
    if (this.isOccupied) {
      if (this.keys.space) {
        // Handbrake stop
        if (Math.abs(this.speed) <= this.brakeDecel * delta) {
          this.speed = 0;
        } else {
          this.speed -= Math.sign(this.speed) * this.brakeDecel * delta;
        }
      } else if (this.keys.w) {
        this.speed = Math.min(this.maxForwardSpeed, this.speed + this.acceleration * delta);
      } else if (this.keys.s) {
        const decel = this.speed > 0 ? this.brakeDecel : this.reverseAccel;
        this.speed = Math.max(this.maxReverseSpeed, this.speed - decel * delta);
      } else {
        // Rolling coasting friction
        if (Math.abs(this.speed) <= this.rollingDrag * delta) {
          this.speed = 0;
        } else {
          this.speed -= Math.sign(this.speed) * this.rollingDrag * delta;
        }
      }

      // 2. Smooth Front Wheel Steering (A: +steerAngle Left, D: -steerAngle Right)
      const steerInput = (this.keys.a ? 1 : 0) - (this.keys.d ? 1 : 0);
      const targetSteer = steerInput * this.maxSteerAngle;
      const steerLerp = Math.min(1.0, 10.0 * delta);
      this.steerAngle += (targetSteer - this.steerAngle) * steerLerp;
    } else {
      // Unoccupied vehicle gently coasts to rest
      if (Math.abs(this.speed) <= this.rollingDrag * 2 * delta) {
        this.speed = 0;
      } else {
        this.speed -= Math.sign(this.speed) * this.rollingDrag * 2 * delta;
      }
      this.steerAngle *= Math.max(0, 1 - 8 * delta);
    }

    // 3. Apply Ackermann Turning while moving
    if (Math.abs(this.speed) > 0.15) {
      const turnRate = (this.speed / 2.3) * Math.tan(this.steerAngle);
      this.heading += turnRate * delta;
    }

    // 4. Integrate XZ Movement & Resolve Town Collisions
    if (Math.abs(this.speed) > 0.01) {
      const forward = this.getForwardDirection();
      let nextX = this.position.x + forward.x * this.speed * delta;
      let nextZ = this.position.z + forward.z * this.speed * delta;

      const carRadius = 1.28;
      for (const b of colliders) {
        // Ignore high rooftop colliders
        if (b.minY !== undefined && b.minY > 1.8) continue;

        const minX = b.minX - carRadius;
        const maxX = b.maxX + carRadius;
        const minZ = b.minZ - carRadius;
        const maxZ = b.maxZ + carRadius;

        if (nextX > minX && nextX < maxX && nextZ > minZ && nextZ < maxZ) {
          const dL = nextX - minX, dR = maxX - nextX;
          const dB = nextZ - minZ, dT = maxZ - nextZ;
          const minD = Math.min(dL, dR, dB, dT);

          if (minD === dL) nextX = minX;
          else if (minD === dR) nextX = maxX;
          else if (minD === dB) nextZ = minZ;
          else nextZ = maxZ;

          // Dampen speed on bumper impact
          this.speed *= 0.45;
        }
      }

      // Clamp to town road bounds
      this.position.x = Math.max(-29, Math.min(29, nextX));
      this.position.z = Math.max(-22, Math.min(22, nextZ));
    }

    // 5. Snap tires smoothly to road / sidewalk / lawn surface
    const groundY = getGroundHeight ? getGroundHeight(this.position.x, this.position.z, 0) : 0.03;
    this.position.y += (groundY - this.position.y) * Math.min(1.0, 14.0 * delta);

    // 6. Update Visual Mesh Transform & Wheel Animations
    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;

    if (this.steerFL) this.steerFL.rotation.y = this.steerAngle;
    if (this.steerFR) this.steerFR.rotation.y = this.steerAngle;

    const wheelSpinDelta = (this.speed * delta) / this.wheelRadius;
    for (const w of this.wheels) {
      w.rotation.x += wheelSpinDelta;
    }

    // Dynamic Suspension Squat (accel), Brake Dive, and Body Roll (cornering)
    if (this.carBody) {
      const targetPitch = this.isOccupied
        ? (this.keys.space || (this.keys.s && this.speed > 0.3) ? 0.042 : (this.keys.w ? -0.028 : 0))
        : 0;
      const targetRoll = (this.steerAngle * this.speed) * 0.012;
      const suspLerp = Math.min(1.0, 9.0 * delta);
      this.carBody.rotation.x += (targetPitch - this.carBody.rotation.x) * suspLerp;
      this.carBody.rotation.z += (targetRoll - this.carBody.rotation.z) * suspLerp;
    }

    // Brake light glow
    for (const mat of this.taillightMats) {
      mat.emissiveIntensity = isBrakingOrReversing ? 1.8 : 0.25;
    }
  }
}

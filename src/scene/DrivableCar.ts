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
 * LAYER 2: DRIVABLE TOWN VEHICLE WITH 4-CORNER SPRING-DAMPER SUSPENSION
 * Implements:
 *  - Independent 4-wheel terrain contact sampling (FL, FR, RL, RR)
 *  - Hooke's Law spring + viscous damper ODE for vertical heave, pitch, and body roll
 *  - Weight transfer squat on acceleration, nose-dive on braking, outward roll in corners
 *  - Independent wheel hub vertical travel over speed bumps and curbs
 *  - Ackermann steering & AABB collision sliding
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

  // Exposed suspension state for telemetry & testing
  public suspPitch: number = 0;
  public suspRoll: number = 0;
  public heaveVel: number = 0;

  // Tuned driving parameters
  public readonly maxForwardSpeed = 16.0; // ~58 km/h
  public readonly maxReverseSpeed = -6.0;
  public readonly acceleration = 14.0;
  public readonly reverseAccel = 9.5;
  public readonly brakeDecel = 25.0;
  public readonly rollingDrag = 3.8;
  public readonly maxSteerAngle = 0.52;

  // Spring-damper suspension constants (2nd-order underdamped response)
  private readonly springK = 145.0;
  private readonly damperC = 16.0;
  private readonly pitchK = 115.0;
  private readonly pitchC = 14.0;
  private readonly rollK = 125.0;
  private readonly rollC = 14.5;

  private pitchVel: number = 0;
  private rollVel: number = 0;
  private prevSpeed: number = 0;

  private wheelRadius = 0.34;
  private wheels: THREE.Object3D[] = [];
  private wheelHubs: {
    FL: THREE.Object3D | null;
    FR: THREE.Object3D | null;
    RL: THREE.Object3D | null;
    RR: THREE.Object3D | null;
  } = { FL: null, FR: null, RL: null, RR: null };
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

    // Locate articulated suspension & steering parts created by ModelLoader
    this.group.traverse((child) => {
      if (child.name === 'carBody') this.carBody = child;
      else if (child.name === 'steerFL') this.steerFL = child;
      else if (child.name === 'steerFR') this.steerFR = child;
      else if (child.name === 'wheelHubFL') this.wheelHubs.FL = child;
      else if (child.name === 'wheelHubFR') this.wheelHubs.FR = child;
      else if (child.name === 'wheelHubRL') this.wheelHubs.RL = child;
      else if (child.name === 'wheelHubRR') this.wheelHubs.RR = child;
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

  public getForwardDirection(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)).normalize();
  }

  public getExitPosition(): THREE.Vector3 {
    const left = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));
    return this.position.clone().addScaledVector(left, 1.75);
  }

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

  /**
   * Projects local car coordinates (lx, lz) into world (x, z)
   */
  private localToWorldXZ(lx: number, lz: number): [number, number] {
    const c = Math.cos(this.heading);
    const s = Math.sin(this.heading);
    return [
      this.position.x + lx * c + lz * s,
      this.position.z - lx * s + lz * c
    ];
  }

  public update(
    delta: number,
    colliders: BoundingBox2D[] = [],
    getGroundHeight?: (x: number, z: number, currentY?: number) => number
  ) {
    const dt = Math.min(delta, 0.05);
    const isBrakingOrReversing = this.isOccupied && (this.keys.space || (this.keys.s && this.speed > 0.2) || this.keys.s);
    this.prevSpeed = this.speed;

    // 1. Update Speed / Acceleration / Braking
    if (this.isOccupied) {
      if (this.keys.space) {
        if (Math.abs(this.speed) <= this.brakeDecel * dt) {
          this.speed = 0;
        } else {
          this.speed -= Math.sign(this.speed) * this.brakeDecel * dt;
        }
      } else if (this.keys.w) {
        this.speed = Math.min(this.maxForwardSpeed, this.speed + this.acceleration * dt);
      } else if (this.keys.s) {
        const decel = this.speed > 0 ? this.brakeDecel : this.reverseAccel;
        this.speed = Math.max(this.maxReverseSpeed, this.speed - decel * dt);
      } else {
        if (Math.abs(this.speed) <= this.rollingDrag * dt) {
          this.speed = 0;
        } else {
          this.speed -= Math.sign(this.speed) * this.rollingDrag * dt;
        }
      }

      // Smooth Front Wheel Steering (A: +steerAngle Left, D: -steerAngle Right)
      const steerInput = (this.keys.a ? 1 : 0) - (this.keys.d ? 1 : 0);
      const targetSteer = steerInput * this.maxSteerAngle;
      this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1.0, 10.0 * dt);
    } else {
      if (Math.abs(this.speed) <= this.rollingDrag * 2 * dt) {
        this.speed = 0;
      } else {
        this.speed -= Math.sign(this.speed) * this.rollingDrag * 2 * dt;
      }
      this.steerAngle *= Math.max(0, 1 - 8 * dt);
    }

    // 2. Apply Ackermann Turning while moving
    let yawRate = 0;
    if (Math.abs(this.speed) > 0.15) {
      yawRate = (this.speed / 2.44) * Math.tan(this.steerAngle);
      this.heading += yawRate * dt;
    }

    // 3. Integrate XZ Movement & Resolve Town Collisions
    if (Math.abs(this.speed) > 0.01) {
      const forward = this.getForwardDirection();
      let nextX = this.position.x + forward.x * this.speed * dt;
      let nextZ = this.position.z + forward.z * this.speed * dt;

      const carRadius = 1.28;
      for (const b of colliders) {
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

          this.speed *= 0.45;
        }
      }

      // Expanded town road circuit bounds
      this.position.x = Math.max(-39, Math.min(39, nextX));
      this.position.z = Math.max(-35, Math.min(32, nextZ));
    }

    // 4. Independent 4-Corner Terrain Sampling & Spring-Damper Suspension ODE
    const sampleCorner = (lx: number, lz: number): number => {
      if (!getGroundHeight) return 0.03;
      const [wx, wz] = this.localToWorldXZ(lx, lz);
      return getGroundHeight(wx, wz, 0);
    };

    const hFL = sampleCorner(-0.92, 1.22);
    const hFR = sampleCorner(0.92, 1.22);
    const hRL = sampleCorner(-0.92, -1.22);
    const hRR = sampleCorner(0.92, -1.22);

    const avgGroundY = 0.25 * (hFL + hFR + hRL + hRR);
    const frontAvgH = 0.5 * (hFL + hFR);
    const rearAvgH = 0.5 * (hRL + hRR);
    const negXAvgH = 0.5 * (hFL + hRL);
    const posXAvgH = 0.5 * (hFR + hRR);

    // Longitudinal & lateral G-load transfer
    const longAccel = dt > 0.0001 ? (this.speed - this.prevSpeed) / dt : 0;
    const latAccel = this.speed * yawRate;

    const terrainPitch = (rearAvgH - frontAvgH) / 2.44;
    const weightTransferPitch = -longAccel * 0.0038; // Squat on accel, dive on brake
    const targetPitch = Math.max(-0.18, Math.min(0.18, terrainPitch + weightTransferPitch));

    const terrainRoll = (posXAvgH - negXAvgH) / 1.84;
    const cornerRoll = latAccel * 0.0042; // Outward lean in corners
    const targetRoll = Math.max(-0.18, Math.min(0.18, terrainRoll + cornerRoll));

    // Sub-step spring-damper integration (2 substeps for crisp high-stiffness stability)
    const subSteps = 2;
    const subDt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      const heaveForce = this.springK * (avgGroundY - this.position.y) - this.damperC * this.heaveVel;
      this.heaveVel += heaveForce * subDt;
      this.position.y += this.heaveVel * subDt;

      const pitchForce = this.pitchK * (targetPitch - this.suspPitch) - this.pitchC * this.pitchVel;
      this.pitchVel += pitchForce * subDt;
      this.suspPitch += this.pitchVel * subDt;

      const rollForce = this.rollK * (targetRoll - this.suspRoll) - this.rollC * this.rollVel;
      this.rollVel += rollForce * subDt;
      this.suspRoll += this.rollVel * subDt;
    }

    // Clamp chassis floor clearance so underbody never bottoms through pavement
    if (this.position.y < avgGroundY - 0.08) {
      this.position.y = avgGroundY - 0.08;
      if (this.heaveVel < 0) this.heaveVel *= -0.25;
    }

    // 5. Update Visual Chassis, Independent Wheel Travel & Steering
    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;

    if (this.carBody) {
      this.carBody.rotation.x = this.suspPitch;
      this.carBody.rotation.z = this.suspRoll;
    }

    // Keep each tire planted on its own local elevation while body bounces on springs
    const setWheelTravel = (hub: THREE.Object3D | null, cornerH: number) => {
      if (!hub) return;
      const travelOffset = Math.max(-0.12, Math.min(0.16, cornerH - this.position.y));
      hub.position.y = this.wheelRadius + travelOffset;
    };
    setWheelTravel(this.wheelHubs.FL, hFL);
    setWheelTravel(this.wheelHubs.FR, hFR);
    setWheelTravel(this.wheelHubs.RL, hRL);
    setWheelTravel(this.wheelHubs.RR, hRR);

    if (this.steerFL) this.steerFL.rotation.y = this.steerAngle;
    if (this.steerFR) this.steerFR.rotation.y = this.steerAngle;

    const wheelSpinDelta = (this.speed * dt) / this.wheelRadius;
    for (const w of this.wheels) {
      w.rotation.x += wheelSpinDelta;
    }

    for (const mat of this.taillightMats) {
      mat.emissiveIntensity = isBrakingOrReversing ? 1.8 : 0.25;
    }
  }
}

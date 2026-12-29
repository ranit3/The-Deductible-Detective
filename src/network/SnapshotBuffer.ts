/**
 * PHASE P6: 100 MS RENDER-DELAY INTERPOLATION BUFFER & DEAD-RECKONING
 * Eliminates network jitter by interpolating between the two snapshots bracketing
 * `now - renderDelayMs`, and extrapolates forward by velocity (clamped to <= 250 ms)
 * during brief packet drops so remote cars and players never stutter or freeze.
 */

export interface TimedTransformSample {
  tMs: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class SnapshotBuffer {
  private readonly samples: TimedTransformSample[] = [];
  private readonly maxSamples: number;
  public readonly renderDelayMs: number;
  public readonly maxExtrapMs: number;

  constructor(opts?: {
    maxSamples?: number;
    renderDelayMs?: number;
    maxExtrapMs?: number;
  }) {
    this.maxSamples = opts?.maxSamples ?? 10;
    this.renderDelayMs = opts?.renderDelayMs ?? 100;
    this.maxExtrapMs = opts?.maxExtrapMs ?? 250;
  }

  public push(sample: TimedTransformSample): void {
    // Drop stale out-of-order packets
    const n = this.samples.length;
    if (n > 0 && sample.tMs < this.samples[n - 1].tMs) {
      return;
    }
    // Snap cleanly on teleports (> 20 m) so buffer never smears across the map
    if (n > 0) {
      const last = this.samples[n - 1];
      const dSq =
        (sample.x - last.x) ** 2 +
        (sample.y - last.y) ** 2 +
        (sample.z - last.z) ** 2;
      if (dSq > 20 * 20) {
        this.samples.length = 0;
      }
    }
    this.samples.push(sample);
    while (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
  }

  /**
   * Returns interpolated (or briefly dead-reckoned) transform at `nowMs - renderDelayMs`.
   */
  public sample(nowMs: number): TimedTransformSample | null {
    const n = this.samples.length;
    if (n === 0) return null;
    if (n === 1) return { ...this.samples[0] };

    const targetT = nowMs - this.renderDelayMs;

    // Older than oldest buffered sample -> clamp to oldest
    if (targetT <= this.samples[0].tMs) {
      return { ...this.samples[0] };
    }

    // Newer than newest sample -> dead-reckon forward clamped to maxExtrapMs (<= 250 ms)
    const latest = this.samples[n - 1];
    if (targetT >= latest.tMs) {
      const dtSec = Math.min(this.maxExtrapMs, targetT - latest.tMs) * 0.001;
      const fx = Math.sin(latest.heading) * latest.speed * dtSec;
      const fz = Math.cos(latest.heading) * latest.speed * dtSec;
      return {
        tMs: targetT,
        x: latest.x + fx,
        y: latest.y,
        z: latest.z + fz,
        heading: latest.heading,
        speed: latest.speed
      };
    }

    // Find bracketing pair [a, b] where a.tMs <= targetT <= b.tMs
    for (let i = n - 2; i >= 0; i--) {
      const a = this.samples[i];
      const b = this.samples[i + 1];
      if (targetT >= a.tMs && targetT <= b.tMs) {
        const span = b.tMs - a.tMs;
        const t = span > 0.001 ? (targetT - a.tMs) / span : 1;
        return {
          tMs: targetT,
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
          heading: lerpAngle(a.heading, b.heading, t),
          speed: a.speed + (b.speed - a.speed) * t
        };
      }
    }

    return { ...latest };
  }

  public clear(): void {
    this.samples.length = 0;
  }

  public size(): number {
    return this.samples.length;
  }
}

import { Matrix4, Vector2, Vector3, Vector4 } from 'three';
import { LOOP, TAU, TRAIL_SLOTS } from './config';
import { closeUp, mix, phaseAt, smooth, World } from './world';

/** Eleven trips round the ring buffer per loop, so even the trail repeats. */
const TRAIL_STEP = LOOP / (TRAIL_SLOTS * 11);
/** Wing length in the wide shot, and beside the hero's face. */
const SCALE = 0.52;
const SCALE_NEAR = 0.33;

/** Follows a closed path of whole-number harmonics, and leaves it when someone calls. */
export class Butterfly {
  readonly pos = new Vector3();
  readonly matrix = new Matrix4();
  readonly flap = new Vector2();
  readonly trail = Array.from({ length: TRAIL_SLOTS }, () => new Vector4(0, -9, 0, 99));
  glow = 1;
  /** Narrows the flight path on tall screens. */
  spread = 1;
  /** Set by input: where to go, and until when. */
  readonly call = new Vector3();
  callUntil = -1;
  orbitCall = false;
  private pull = 0;
  private readonly callPos = new Vector3();
  private readonly fwd = new Vector3(0, 0, 1);
  private readonly last = new Vector3();
  private slot = 0;
  private since = 0;

  /** Must match introPath in shaders/common.ts. */
  static intro(t: number): Vector3 {
    const a = -TAU / 3 + 2.7 + t * 1.28;
    const r = mix(mix(7.6, 2.7, smooth(0, 5, t)), 1.45, smooth(6, 11.5, t));
    const y = mix(5.6, 0.6, smooth(0, 5, t)) + 2.75 * smooth(5.5, 11.5, t)
      + 0.12 * Math.sin(t * 5.1) + 0.07 * Math.sin(t * 8.7);
    return new Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
  }

  private static loop(phi: number, yaw: number, world: World, spread: number): Vector3 {
    const az = phi + yaw;
    const x = (1.9 * Math.sin(phi * 5) + 0.5 * Math.sin(phi * 11 + 1)) * spread;
    const y = 2.2 + 0.5 * Math.sin(phi * 7 + 0.5) + 0.16 * Math.sin(phi * 19);
    const z = 1.75 + 0.9 * Math.cos(phi * 5 + 0.4);
    const p = new Vector3(Math.cos(az) * x + Math.sin(az) * z, y, -Math.sin(az) * x + Math.cos(az) * z);
    const k = closeUp(phi);
    if (k > 0) {
      const h = world.head(0, phi, true);
      const q = h.c.clone()
        .addScaledVector(h.r, 0.46 * spread * Math.sin(phi * 8 + 0.6) + 0.06 * Math.sin(phi * 21))
        .addScaledVector(h.u, 0.3 + 0.2 * Math.sin(phi * 13))
        .addScaledVector(h.n, 0.42 + 0.14 * Math.cos(phi * 8));
      p.lerp(q, k);
    }
    return p;
  }

  private path(t: number, yaw: number, world: World): Vector3 {
    const w = smooth(12.8, 16.5, t);
    if (w <= 0) return Butterfly.intro(t);
    const l = Butterfly.loop(phaseAt(t), yaw, world, this.spread);
    return w >= 1 ? l : Butterfly.intro(t).lerp(l, w);
  }

  update(t: number, dt: number, yaw: number, eye: Vector3, world: World): void {
    const phi = phaseAt(t);
    const base = this.path(t, yaw, world);
    const called = t < this.callUntil && t > 9;
    this.pull += ((called ? 1 : 0) - this.pull) * (1 - Math.exp(-dt * (called ? 2.6 : 1.3)));
    if (this.pull < 0.002 && !called) {
      this.pull = 0;
      this.callPos.copy(base);
    } else {
      const c = this.call.clone();
      const s = this.orbitCall ? 0.62 : 0.26;
      c.x += Math.sin(phi * 21) * s;
      c.z += Math.cos(phi * 21) * s;
      c.y += Math.sin(phi * 34) * 0.12 + (this.orbitCall ? 0.22 : 0);
      this.callPos.lerp(c, 1 - Math.exp(-dt * 3.2));
    }
    this.pos.copy(base).lerp(this.callPos, this.pull);

    // Heading comes from the path itself, so it is the same on every lap.
    let vel: Vector3;
    if (this.pull === 0) vel = this.path(t + 0.03, yaw, world).sub(this.path(t - 0.03, yaw, world)).divideScalar(0.06);
    else vel = this.pos.clone().sub(this.last).divideScalar(Math.max(dt, 1e-3));
    this.last.copy(this.pos);
    if (vel.lengthSq() > 1e-4) {
      const d = vel.clone().normalize();
      if (this.pull === 0) this.fwd.copy(d);
      else this.fwd.lerp(d, 1 - Math.exp(-dt * 5)).normalize();
    }

    // Bank so the wings stay readable from the lens.
    const toEye = eye.clone().sub(this.pos).normalize();
    const up = new Vector3(0, 0.62, 0).addScaledVector(toEye, 0.85);
    const f = this.fwd.clone();
    f.y = f.y * 0.5 + 0.35;
    up.addScaledVector(f, -up.dot(f) / f.lengthSq()).normalize();
    f.normalize();
    const size = mix(SCALE, SCALE_NEAR, closeUp(phi) * smooth(15, 17, t));
    const right = f.clone().cross(up).negate();
    this.matrix.makeBasis(right.multiplyScalar(size), up.multiplyScalar(size), f.multiplyScalar(size));
    this.matrix.setPosition(this.pos);

    // Beats and glides.
    const beat = (p: number): number => {
      const amp = 0.62 + 0.3 * Math.sin(p * 5 + 1) + 0.08 * Math.sin(p * 13);
      return 0.3 + 0.82 * amp * Math.sin(p * 158 + 0.8 * Math.sin(p * 9));
    };
    this.flap.set(beat(phi), beat(phi - 0.0105));
    this.glow = smooth(0, 0.9, t);

    this.since += dt;
    for (const s of this.trail) s.w += dt;
    if (this.since > TRAIL_STEP) {
      this.since %= TRAIL_STEP;
      const s = this.trail[this.slot++ % TRAIL_SLOTS]!;
      s.set(this.pos.x, this.pos.y - 0.05, this.pos.z, 0);
    }
  }

  reset(): void {
    this.pull = 0;
    this.callUntil = -1;
    this.slot = 0;
    this.since = 0;
    for (const s of this.trail) s.w = 99;
  }
}

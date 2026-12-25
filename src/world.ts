import { Vector3, Vector4 } from 'three';
import {
  BASE_FLOWERS, CUE, GOLDEN_ANGLE, LOOP, LOOP_ORIGIN, NUM_FLOWERS, PLANTABLE, TAU,
} from './config';

export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Unwrapped loop phase: zero when the intro hands over. */
export const phaseAt = (t: number): number => ((t - LOOP_ORIGIN) / LOOP) * TAU;
/** 0 through the wide orbit, 1 during the close-up. */
export const closeUp = (phi: number): number => {
  const p = ((phi % TAU) + TAU) % TAU;
  return smooth(2.35, 3.25, p) * (1 - smooth(4.35, 5.3, p));
};

function mulberry(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Flower {
  offset: number;
  plantedAt: number | null;
  rebloomAt: number;
  pulseAt: number;
  pulse: number;
}

export interface HeadPose { c: Vector3; n: Vector3; r: Vector3; u: Vector3; R: number }

/** Flower state, plus CPU mirrors of the few shader functions that picking and the camera need. */
export class World {
  readonly f0 = Array.from({ length: NUM_FLOWERS }, () => new Vector4());
  readonly f1 = Array.from({ length: NUM_FLOWERS }, () => new Vector4());
  readonly f2 = Array.from({ length: NUM_FLOWERS }, () => new Vector4());
  readonly f3 = Array.from({ length: NUM_FLOWERS }, () => new Vector4(0, 1, 0, 0));
  readonly brush = new Vector4();
  gust = 0;
  sun = 0;
  private readonly flowers: Flower[] = [];
  private nextSlot = 0;
  /** Slots in use, so the GPU never processes a flower nobody planted. */
  get count(): number {
    return BASE_FLOWERS + Math.min(this.nextSlot, PLANTABLE);
  }
  private readonly rnd = mulberry(1597);

  constructor() {
    for (let i = 0; i < NUM_FLOWERS; i++) {
      const hero = i === 0;
      const r = hero ? 0 : 0.72 * Math.sqrt(i) + 0.36;
      const a = i * GOLDEN_ANGLE + 0.9;
      const rand = this.rnd();
      this.f0[i]!.set(
        Math.sin(a) * r, Math.cos(a) * r,
        hero ? 2.72 : mix(2.15, 0.95, clamp((r - 1.08) / 2.15)) + (this.rnd() - 0.5) * 0.42, rand,
      );
      const amber = this.rnd();
      this.f1[i]!.set(
        hero ? 1.06 : 0.68 + this.rnd() * 0.2, 0,
        hero ? 0.2 : 0.16 + this.rnd() * 0.3,
        hero ? 0 : amber > 0.8 ? 0.55 : amber * 0.25,
      );
      this.flowers.push({
        offset: hero ? 0.1 : (this.rnd() - 0.5) * 1.15,
        plantedAt: null, rebloomAt: -99, pulseAt: -99, pulse: 0,
      });
    }
  }

  reset(): void {
    for (const f of this.flowers) {
      f.plantedAt = null;
      f.rebloomAt = f.pulseAt = -99;
    }
    this.nextSlot = 0;
  }

  wind(x: number, z: number, phi: number): [number, number] {
    const g = 0.6 + 0.3 * Math.sin(phi * 3 + x * 0.35) + 0.15 * Math.sin(phi * 7 - z * 0.5);
    const a = Math.sin(phi * 11 - x * 0.9 - z * 0.45);
    const b = Math.sin(phi * 17 - x * 0.5 + z * 1.1 + 1.3);
    const k = g * (0.45 + 0.55 * a);
    const dx = x - this.brush.x;
    const dz = z - this.brush.y;
    const e = Math.exp(-(dx * dx + dz * dz) * 0.55);
    const s = 1 + this.gust;
    return [
      (0.62 * k - 0.08 * b + this.brush.z * e) * s,
      (0.36 * k + 0.12 * b + this.brush.w * e) * s,
    ];
  }

  head(i: number, phi: number, still = false): HeadPose {
    const a = this.f0[i]!, b = this.f1[i]!, g = this.f2[i]!.x, hs = this.f3[i]!.y;
    const h = a.z * g;
    const [wx, wz] = still ? [0, 0] : this.wind(a.x, a.y, phi);
    const sx = Math.sin(b.y), sz = Math.cos(b.y), ct = Math.cos(b.z);
    const n = new Vector3(sx * ct + wx * 0.17, Math.sin(b.z) - 0.051 * Math.abs(wx), sz * ct + wz * 0.17).normalize();
    const r = new Vector3(0, 1, 0).cross(n).normalize();
    const u = n.clone().cross(r);
    const c = new Vector3(
      a.x + wx * 0.13 * h + sx * 0.22 * b.x * g,
      h - 0.06 * b.x * g,
      a.y + wz * 0.13 * h + sz * 0.22 * b.x * g,
    ).addScaledVector(n, 0.16 * b.x * hs);
    return { c, n, r, u, R: 0.35 * b.x * hs };
  }

  visible(i: number): boolean {
    return this.f2[i]!.x > 0.3 && this.f2[i]!.z > 0.5;
  }

  private free(x: number, z: number): boolean {
    return this.f0.every((f, i) => (i >= BASE_FLOWERS && this.flowers[i]!.plantedAt === null)
      || Math.hypot(f.x - x, f.y - z) >= 0.5);
  }

  /** Plants a seed at the nearest open ground, searching outward on a golden spiral. */
  plant(px: number, pz: number, t: number): number {
    let x = px;
    let z = pz;
    for (let k = 1; k < 90 && !this.free(x, z); k++) {
      const r = 0.12 * Math.sqrt(k);
      x = px + Math.cos(k * GOLDEN_ANGLE) * r;
      z = pz + Math.sin(k * GOLDEN_ANGLE) * r;
    }
    const i = BASE_FLOWERS + (this.nextSlot++ % PLANTABLE);
    const r = Math.hypot(x, z);
    this.f0[i]!.set(x, z, mix(1.75, 0.85, clamp(r / 6)) + this.rnd() * 0.35, this.rnd());
    this.flowers[i]!.plantedAt = t;
    this.flowers[i]!.pulseAt = -99;
    return i;
  }

  pulse(i: number, t: number, strength: number): void {
    this.flowers[i]!.pulseAt = t;
    this.flowers[i]!.pulse = strength;
  }

  rebloom(i: number, t: number): void {
    this.flowers[i]!.rebloomAt = t;
  }

  update(t: number): void {
    for (let i = 0; i < NUM_FLOWERS; i++) {
      const f = this.flowers[i]!;
      const g = this.f2[i]!;
      const e = this.f3[i]!;
      if (i < BASE_FLOWERS) {
        g.set(
          1,
          clamp((t - CUE.stem - CUE.stemStep * i) / CUE.stemSpan),
          clamp((t - CUE.disc - CUE.discStep * i) / CUE.discSpan),
          clamp((t - CUE.petal - CUE.petalStep * i) / CUE.petalSpan),
        );
        e.y = 1;
      } else if (f.plantedAt === null) {
        g.set(0, 0, 0, 0);
        e.y = 0;
      } else {
        const a = t - f.plantedAt;
        const up = smooth(0.15, 3.4, a);
        g.set(up, 1, clamp((a - 2) / 1.8), clamp((a - 3.4) / 3.2));
        e.y = smooth(0.9, 4, a);
      }
      // A touched flower folds back toward a bud, then blooms open again.
      const rb = t - f.rebloomAt;
      if (rb < 2.6) g.w *= 1 - 0.78 * smooth(0, 0.35, rb) * (1 - smooth(0.5, 2.6, rb));
      const pa = t - f.pulseAt;
      e.x = pa < 2.4 ? f.pulse * Math.exp(-pa * 1.9) * smooth(0, 0.06, pa) : 0;
      e.z = pa * 0.95 - 0.1;
      // Heliotropism: heads track the viewer the way real ones track the sun.
      this.f1[i]!.y = this.sun + f.offset;
    }
  }
}

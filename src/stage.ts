import {
  AdditiveBlending, BufferGeometry, DoubleSide, GLSL3, InstancedBufferGeometry, Mesh, Points,
  RawShaderMaterial, Scene, Vector2, Vector3, Vector4, type IUniform, type Object3D, type PerspectiveCamera,
} from 'three';
import { BASE_FLOWERS, INTRO_END, MAX_BURSTS, NUM_FLOWERS, SPARKLE_SLOTS, TRAIL_SLOTS, type Quality } from './config';
import type { Butterfly } from './butterfly';
import * as flora from './shaders/flora';
import * as spirit from './shaders/spirit';
import type { World } from './world';

type Uniforms = Record<string, IUniform>;

/** A geometry with no attributes: only an index, and vertex shaders that know what to do with it. */
function sheet(su: number, sv: number, instances: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  const idx: number[] = [];
  const w = su + 1;
  for (let y = 0; y < sv; y++) {
    for (let x = 0; x < su; x++) {
      const a = y * w + x;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }
  g.setIndex(idx);
  g.instanceCount = instances;
  return g;
}

export class Stage {
  readonly scene = new Scene();
  readonly bursts = Array.from({ length: MAX_BURSTS }, () => new Vector4(0, 0, 0, 99));
  /** Finger sparkles, aged the same way as the pollen bursts. */
  readonly sparkles = Array.from({ length: SPARKLE_SLOTS }, () => new Vector4(0, 0, 0, 99));
  private sparkleSlot = 0;
  private burst = 0;
  private readonly flowerSheets: [InstancedBufferGeometry, number][] = [];
  private readonly grass: InstancedBufferGeometry;
  private readonly seeds: InstancedBufferGeometry;
  private readonly u: Uniforms;
  private readonly dust: Points;
  private readonly key = new Vector3();

  constructor(q: Quality, world: World, bf: Butterfly) {
    this.u = {
      uF0: { value: world.f0 }, uF1: { value: world.f1 }, uF2: { value: world.f2 }, uF3: { value: world.f3 },
      uPhi: { value: 0 }, uTime: { value: 0 }, uSeeds: { value: q.seeds }, uPetal: { value: new Vector2(...q.petal) }, uBlades: { value: q.blades },
      uBrush: { value: world.brush }, uGust: { value: 0 }, uPx: { value: 500 },
      uEye: { value: new Vector3() }, uKey: { value: this.key }, uBf: { value: new Vector4() },
      uBfM: { value: bf.matrix }, uFlap: { value: bf.flap },
      uMotes: { value: q.motes }, uTrail: { value: bf.trail }, uBurst: { value: this.bursts }, uSparkle: { value: this.sparkles }, uAmbient: { value: 0 },
    };
    this.scene.matrixWorldAutoUpdate = false;

    this.grass = sheet(1, 3, q.blades);
    this.mesh(this.grass, flora.GRASS_VERT, flora.GRASS_FRAG);
    this.mesh(sheet(7, 22, NUM_FLOWERS), flora.STEM_VERT, flora.PLAIN_FRAG, 1);
    this.mesh(sheet(6, 10, NUM_FLOWERS * 6), flora.LEAF_VERT, flora.LEAF_FRAG, 6);
    this.mesh(sheet(20, 14, NUM_FLOWERS), flora.DISC_VERT, flora.PLAIN_FRAG, 1);
    this.mesh(sheet(...q.petal, NUM_FLOWERS * 68), flora.PETAL_VERT, flora.PETAL_FRAG, 68);
    this.seeds = new InstancedBufferGeometry();
    this.seeds.setDrawRange(0, 15);
    this.mesh(this.seeds, flora.SEED_VERT, flora.PLAIN_FRAG);
    this.mesh(sheet(30, 8, 4), spirit.WING_VERT, spirit.WING_FRAG);
    this.mesh(sheet(6, 12, 3), spirit.BODY_VERT, flora.PLAIN_FRAG);
    this.dust = this.points(q.dust, spirit.DUST_VERT);
    this.points(SPARKLE_SLOTS, spirit.SPARKLE_VERT);
    this.points(q.motes + TRAIL_SLOTS * 12 + MAX_BURSTS * 150, spirit.MOTE_VERT);
  }

  private add<T extends Object3D>(o: T): T {
    o.frustumCulled = false;
    this.scene.add(o);
    return o;
  }

  private mesh(g: InstancedBufferGeometry, vertexShader: string, fragmentShader: string, perFlower = 0): void {
    if (perFlower) this.flowerSheets.push([g, perFlower]);
    this.add(new Mesh(g, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader, fragmentShader, uniforms: this.u, side: DoubleSide,
    })));
  }

  private points(count: number, vertexShader: string): Points {
    const g = new BufferGeometry();
    g.setDrawRange(0, count);
    return this.add(new Points(g, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader, fragmentShader: spirit.POINT_FRAG, uniforms: this.u,
      transparent: true, blending: AdditiveBlending, depthWrite: false,
    })));
  }

  /** For slow machines: a sparser lattice, same garden. */
  lighten(): void {
    this.u.uBlades!.value = this.grass.instanceCount = Math.round(this.grass.instanceCount * 0.45);
    this.u.uSeeds!.value = 233;
  }

  pollen(at: Vector3): void {
    this.bursts[this.burst++ % MAX_BURSTS]!.set(at.x, at.y, at.z, 0);
  }

  /** A short-lived sparkle at a touch point, for finger movement. */
  sparkle(at: Vector3): void {
    this.sparkles[this.sparkleSlot++ % SPARKLE_SLOTS]!.set(at.x, at.y, at.z, 0);
  }

  update(t: number, dt: number, phi: number, camera: PerspectiveCamera, az: number, bf: Butterfly, world: World, rows: number): void {
    const u = this.u;
    for (const [g, per] of this.flowerSheets) g.instanceCount = world.count * per;
    this.seeds.instanceCount = world.count * (u.uSeeds!.value as number);
    for (const b of this.bursts) b.w += dt;
    for (const s of this.sparkles) s.w += dt;
    u.uPhi!.value = phi;
    u.uTime!.value = Math.min(t, 60);
    u.uGust!.value = world.gust;
    u.uPx!.value = rows / Math.tan((camera.fov * Math.PI) / 360);
    u.uAmbient!.value = Math.min(1, Math.max(0, (t - 9) / 6));
    (u.uEye!.value as Vector3).copy(camera.position);
    this.key.set(-0.5, 0.62, 0.72).normalize().applyAxisAngle(new Vector3(0, 1, 0), az);
    (u.uBf!.value as Vector4).set(bf.pos.x, bf.pos.y, bf.pos.z, bf.glow);
    this.dust.visible = t < INTRO_END + BASE_FLOWERS * 0.1;
  }
}

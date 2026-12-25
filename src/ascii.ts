import {
  BufferGeometry, Camera, GLSL3, HalfFloatType, LinearFilter, Mesh, NearestFilter, NoBlending, RawShaderMaterial,
  Scene, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderTarget, type IUniform, type WebGLRenderer,
} from 'three';
import { ATLAS_COLS, ATLAS_ROWS, CELL_ASPECT, GLYPHS, glyphShapes, MAX_SEGMENTS } from './glyphs';
import { BAKE_FRAG, CELL_FRAG, COMPOSE_FRAG, DOWN_FRAG, SCREEN_VERT, UP_FRAG } from './shaders/ascii';

const TILE_W = 48;
const TILE_H = Math.round(TILE_W * CELL_ASPECT);
/** Scene pixels per character cell. */
const SUB_X = 4;
const SUB_Y = 6;
const LEVELS = 4;

const target = (w: number, h: number, linear: boolean, depth = false, samples = 0): WebGLRenderTarget =>
  new WebGLRenderTarget(w, h, {
    type: HalfFloatType, depthBuffer: depth, samples, generateMipmaps: false,
    minFilter: linear ? LinearFilter : NearestFilter, magFilter: linear ? LinearFilter : NearestFilter,
  });

/** 3D scene -> one glyph per cell -> light. */
export class AsciiRenderer {
  cols = 1;
  rows = 1;
  fade = 1;
  readonly sceneTarget = target(4, 4, true, true, 4);
  private readonly cells = target(1, 1, false);
  private readonly down: WebGLRenderTarget[] = [];
  private readonly up: WebGLRenderTarget[] = [];
  private readonly atlas = new WebGLRenderTarget(TILE_W * ATLAS_COLS, TILE_H * ATLAS_ROWS, {
    type: UnsignedByteType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter,
  });
  private readonly quad: Mesh;
  private readonly flat = new Scene();
  private readonly cam = new Camera();
  private readonly mBake: RawShaderMaterial;
  private readonly mCell: RawShaderMaterial;
  private readonly mDown: RawShaderMaterial;
  private readonly mUp: RawShaderMaterial;
  private readonly mCompose: RawShaderMaterial;

  constructor(private readonly gl: WebGLRenderer) {
    const g = new BufferGeometry();
    g.setDrawRange(0, 3);
    this.quad = new Mesh(g);
    this.quad.frustumCulled = false;
    this.flat.add(this.quad);
    const mat = (fragmentShader: string, uniforms: Record<string, IUniform>): RawShaderMaterial =>
      new RawShaderMaterial({
        glslVersion: GLSL3, vertexShader: SCREEN_VERT, fragmentShader, uniforms,
        depthTest: false, depthWrite: false, blending: NoBlending,
      });
    for (let i = 0; i < LEVELS; i++) {
      this.down.push(target(1, 1, true));
      this.up.push(target(1, 1, true));
    }
    const s = glyphShapes();
    const shapes = Array.from({ length: GLYPHS.length * 2 }, (_, i) => new Vector3(s[i * 3], s[i * 3 + 1], s[i * 3 + 2]));
    this.mBake = mat(BAKE_FRAG, {
      uSeg: { value: Array.from({ length: MAX_SEGMENTS }, () => new Vector4()) }, uCount: { value: 0 },
    });
    this.mCell = mat(CELL_FRAG, {
      uScene: { value: this.sceneTarget.texture }, uGrid: { value: new Vector2() }, uShape: { value: shapes },
    });
    this.mDown = mat(DOWN_FRAG, { uSrc: { value: null }, uTexel: { value: new Vector2() } });
    this.mUp = mat(UP_FRAG, { uSrc: { value: null }, uAdd: { value: null }, uTexel: { value: new Vector2() } });
    this.mCompose = mat(COMPOSE_FRAG, {
      uCells: { value: this.cells.texture }, uAtlas: { value: this.atlas.texture }, uBloom: { value: this.up[0]!.texture },
      uCell: { value: new Vector2() }, uRes: { value: new Vector2() }, uFade: { value: 1 },
    });
    this.bake();
  }

  /** Also called after a lost context comes back. */
  bake(): void {
    const seg = this.mBake.uniforms.uSeg!.value as Vector4[];
    this.gl.setRenderTarget(this.atlas);
    this.gl.clear();
    GLYPHS.forEach((glyph, i) => {
      seg.forEach((v, k) => v.set(...(glyph[k] ?? [0, 0, 0, 0])));
      this.mBake.uniforms.uCount!.value = glyph.length;
      this.mBake.uniformsNeedUpdate = true;
      this.atlas.viewport.set((i % ATLAS_COLS) * TILE_W, Math.floor(i / ATLAS_COLS) * TILE_H, TILE_W, TILE_H);
      this.pass(this.mBake, this.atlas);
    });
    this.gl.setRenderTarget(null);
  }

  /** Width and height in device pixels. */
  resize(w: number, h: number, cellW: number): void {
    const cw = Math.max(4, Math.round(cellW));
    const ch = Math.round(cw * CELL_ASPECT);
    this.cols = Math.ceil(w / cw);
    this.rows = Math.ceil(h / ch);
    const sw = this.cols * SUB_X;
    const sh = this.rows * SUB_Y;
    this.sceneTarget.setSize(sw, sh);
    this.cells.setSize(this.cols, this.rows);
    for (let i = 0; i < LEVELS; i++) {
      const k = 2 ** (i + 1);
      const a = Math.max(2, Math.ceil(sw / k));
      const b = Math.max(2, Math.ceil(sh / k));
      this.down[i]!.setSize(a, b);
      this.up[i]!.setSize(a, b);
    }
    (this.mCell.uniforms.uGrid!.value as Vector2).set(this.cols, this.rows);
    (this.mCompose.uniforms.uCell!.value as Vector2).set(cw, ch);
    // The grid overhangs the screen slightly; bloom has to use the same extent.
    (this.mCompose.uniforms.uRes!.value as Vector2).set(this.cols * cw, this.rows * ch);
  }

  /** Aspect of the full character grid, including the overhang. */
  get gridAspect(): number {
    return this.cols / (this.rows * CELL_ASPECT);
  }

  private pass(m: RawShaderMaterial, to: WebGLRenderTarget | null): void {
    this.quad.material = m;
    this.gl.setRenderTarget(to);
    this.gl.render(this.flat, this.cam);
  }

  render(scene: Scene, camera: Camera): void {
    const gl = this.gl;
    gl.setRenderTarget(this.sceneTarget);
    gl.clear();
    gl.render(scene, camera);
    this.pass(this.mCell, this.cells);

    let src = this.sceneTarget;
    for (const d of this.down) {
      this.mDown.uniforms.uSrc!.value = src.texture;
      (this.mDown.uniforms.uTexel!.value as Vector2).set(1 / src.width, 1 / src.height);
      this.pass(this.mDown, d);
      src = d;
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      this.mUp.uniforms.uSrc!.value = src.texture;
      this.mUp.uniforms.uAdd!.value = this.down[i]!.texture;
      (this.mUp.uniforms.uTexel!.value as Vector2).set(1 / src.width, 1 / src.height);
      this.pass(this.mUp, this.up[i]!);
      src = this.up[i]!;
    }
    this.mCompose.uniforms.uFade!.value = this.fade;
    this.pass(this.mCompose, null);
  }
}

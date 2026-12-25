/**
 * A stroke font drawn from arithmetic. Each glyph is a set of polylines on a
 * 5 x 7 lattice (digits are alternating x and y, y up). Strokes are baked into a
 * signed distance atlas by a shader, and their coverage is measured in six
 * regions so the renderer can choose a character by shape, not just brightness.
 */
const SRC: ReadonlyArray<readonly [string, string]> = [
  [' ', ''],
  ['.', '2020'],
  [',', '2110'],
  ["'", '2624'],
  ['`', '1625'],
  ['-', '1333'],
  ['_', '0040'],
  ['=', '0242 0444'],
  ['~', '02143244'],
  [':', '2121 2424'],
  [';', '2110 2424'],
  ['+', '0343 2125'],
  ['*', '2125 0244 0442'],
  ['/', '0046'],
  ['\\', '0640'],
  ['|', '2026'],
  ['(', '36141230'],
  [')', '16343210'],
  ['<', '450341'],
  ['>', '054301'],
  ['^', '042644'],
  ['"', '1614 3634'],
  ['!', '2622 2020'],
  ['v', '042044'],
  ['o', '103041433414030110'],
  ['c', '4130100103143443'],
  ['x', '0044 0440'],
  ['s', '43341403123241301001'],
  ['z', '04440040'],
  ['n', '0004 0314344340'],
  ['u', '0401103041 4440'],
  ['r', '0004 03143443'],
  ['t', '26213041 0444'],
  ['Y', '0623 4623 2320'],
  ['T', '0646 2620'],
  ['L', '060040'],
  ['J', '4641301001'],
  ['7', '064620'],
  ['V', '062046'],
  ['A', '002640 1232'],
  ['X', '0046 0640'],
  ['H', '0006 4046 0343'],
  ['M', '0006234640'],
  ['W', '0600234046'],
  ['K', '0006 4603 0340'],
  ['E', '46060040 0333'],
  ['F', '460600 0333'],
  ['U', '060110304146'],
  ['C', '4536160501103041'],
  ['D', '00063645413000'],
  ['B', '00063645443303 3342413000'],
  ['S', '453616050413334241301001'],
  ['0', '103041453616050110 1135'],
  ['8', '163645443313040516 133342413010010213'],
  ['%', '0046 0515160605 3040413130'],
  ['#', '1016 3036 0242 0444'],
  ['&', '4014152635340201102042'],
  ['$', '453616050413334241301001 2026'],
  ['@', '342413223234 324345361605011040'],
];

export type Segment = readonly [number, number, number, number];

/** Cell height divided by cell width. */
export const CELL_ASPECT = 1.7;
export const ATLAS_COLS = 8;

const mapX = (d: number): number => 0.17 + (d / 4) * 0.66;
const mapY = (d: number): number => 0.23 + (d / 6) * (CELL_ASPECT - 0.46);

function parse(src: string): Segment[] {
  const out: Segment[] = [];
  for (const line of src.split(' ')) {
    const n = [...line].map(Number);
    for (let i = 0; i + 3 < n.length; i += 2) {
      out.push([mapX(n[i]!), mapY(n[i + 1]!), mapX(n[i + 2]!), mapY(n[i + 3]!)]);
    }
  }
  return out;
}

export const GLYPHS: Segment[][] = SRC.map(([, strokes]) => parse(strokes));
export const ATLAS_ROWS = Math.ceil(GLYPHS.length / ATLAS_COLS);
export const MAX_SEGMENTS = Math.max(...GLYPHS.map((g) => g.length));

export function segmentDistance(x: number, y: number, [ax, ay, bx, by]: Segment): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

/** Six coverages per glyph, laid out as two vec3s: left column then right, bottom to top. */
export function glyphShapes(): Float32Array {
  const out = new Float32Array(GLYPHS.length * 6);
  const N = 10;
  GLYPHS.forEach((segs, g) => {
    for (let r = 0; r < 6; r++) {
      const col = r < 3 ? 0 : 1;
      const row = r % 3;
      let sum = 0;
      for (let i = 0; i < N * N; i++) {
        const x = (col + ((i % N) + 0.5) / N) / 2;
        const y = ((row + (Math.floor(i / N) + 0.5) / N) / 3) * CELL_ASPECT;
        const d = segs.reduce((m, s) => Math.min(m, segmentDistance(x, y, s)), 9);
        sum += Math.min(1, Math.max(0, 1 - (d - 0.06) / 0.1));
      }
      out[g * 6 + r] = sum / (N * N);
    }
  });
  const max = [0, 1, 2, 3, 4, 5].map((r) => {
    let m = 0;
    for (let g = 0; g < GLYPHS.length; g++) m = Math.max(m, out[g * 6 + r]!);
    return m;
  });
  for (let i = 0; i < out.length; i++) out[i]! /= max[i % 6]!;
  return out;
}

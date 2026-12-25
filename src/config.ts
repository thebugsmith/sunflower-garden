/** Every shared constant lives here: TypeScript and GLSL read the same numbers. */

export const TAU = Math.PI * 2;
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Flowers present after the intro. Slot 0 is the hero. */
export const BASE_FLOWERS = 16;
/** Extra slots, recycled oldest-first, for flowers the visitor plants. */
export const PLANTABLE = 8;
export const NUM_FLOWERS = BASE_FLOWERS + PLANTABLE;

/** Seconds in one seamless loop. All ambient motion uses whole cycles of it. */
export const LOOP = 48;
/** Intro time at which loop phase is zero. */
export const LOOP_ORIGIN = 16;
/** When the intro is fully over and dust can be retired. */
export const INTRO_END = 14;

export const MEADOW_RADIUS = 7.0;

/** Intro choreography, in seconds. */
export const CUE = {
  meadow: 1.0,
  meadowSpan: 3.2,
  stem: 3.2,
  stemStep: 0.14,
  stemSpan: 2.4,
  disc: 5.0,
  discStep: 0.16,
  discSpan: 2.2,
  petal: 6.6,
  petalStep: 0.2,
  petalSpan: 2.8,
} as const;

export const SPARKLE_SLOTS = 64;
export const TRAIL_SLOTS = 64;
export const MAX_BURSTS = 6;

export interface Quality {
  seeds: number;
  blades: number;
  dust: number;
  motes: number;
  maxDpr: number;
  /** Petal mesh divisions, across and along. */
  petal: [number, number];
}

export function pickQuality(): Quality {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  return coarse && small
    ? { seeds: 233, blades: 5200, dust: 14000, motes: 800, maxDpr: 2, petal: [4, 7] }
    : { seeds: 377, blades: 11000, dust: 32000, motes: 1600, maxDpr: 2, petal: [6, 9] };
}

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** The same constants as GLSL defines. */
export const GLSL_DEFINES = /* glsl */ `
#define TAU 6.28318530718
#define PI 3.14159265359
#define GA ${GOLDEN_ANGLE}
#define NF ${NUM_FLOWERS}
#define NB ${BASE_FLOWERS}
#define MEADOW_R ${f(MEADOW_RADIUS)}
#define TRAIL ${TRAIL_SLOTS}
#define BURSTS ${MAX_BURSTS}
#define NSPARK ${SPARKLE_SLOTS}
#define C_MEADOW ${f(CUE.meadow)}
#define C_MEADOW_D ${f(CUE.meadowSpan)}
#define C_STEM ${f(CUE.stem)}
#define C_STEM_S ${f(CUE.stemStep)}
#define C_STEM_D ${f(CUE.stemSpan)}
#define C_DISC ${f(CUE.disc)}
#define C_DISC_S ${f(CUE.discStep)}
#define C_DISC_D ${f(CUE.discSpan)}
#define C_PETAL ${f(CUE.petal)}
#define C_PETAL_S ${f(CUE.petalStep)}
#define C_PETAL_D ${f(CUE.petalSpan)}
`;
